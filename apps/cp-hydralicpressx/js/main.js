// hydralic-pressX-simulator — game wiring: renderer, camera, object loading, shattering + special effects,
// controls (keyboard + on-screen), HUD gauge, auto-crush, saving.
import * as THREE from '../vendor/three.module.js';
import { Sim, Body, BEH, H, forceCurve } from './deform.js';
import { Stage, CHAMBER_Y } from './scene.js';
import { FX } from './fx.js';
import { Audio } from './audio.js';
import { CATALOG, CATEGORIES, search, standIn } from './objects.js';

const Q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

// ---------------------------------------------------------------- renderer + world
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: Q.has('shot') });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1) * (+Q.get('res') || 1));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.prepend(renderer.domElement);
const stage = new Stage(renderer), scene = stage.scene;
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.02, 120);
const sim = new Sim();
const fx = new FX(stage);
const audio = new Audio();
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

// ---------------------------------------------------------------- camera (orbit)
const cam = { az: 0.3, el: 0.2, dist: 6.4, tgt: new THREE.Vector3(0, CHAMBER_Y - 0.1, 0), shake: 0, wantDist: 6.4, wantEl: 0.2, wantAz: 0.3, preset: null };
const VIEWS = { 1: [0.3, 0.2, 6.4], 2: [0, 0.1, 5.6], 3: [Math.PI / 2, 0.1, 5.6], 4: [0.3, 1.3, 5.6], 5: [0.18, 0.18, 3.6] };
function view(k) { const v = VIEWS[k]; if (!v) return; cam.wantAz = v[0]; cam.wantEl = v[1]; cam.wantDist = v[2]; }
let drag = null;
renderer.domElement.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; renderer.domElement.setPointerCapture(e.pointerId); });
renderer.domElement.addEventListener('pointermove', e => { if (!drag) return; cam.wantAz -= (e.clientX - drag.x) * 0.006; cam.wantEl = clamp(cam.wantEl + (e.clientY - drag.y) * 0.005, -0.15, 1.45); drag = { x: e.clientX, y: e.clientY }; });
renderer.domElement.addEventListener('pointerup', () => drag = null);
renderer.domElement.addEventListener('wheel', e => { e.preventDefault(); cam.wantDist = clamp(cam.wantDist * Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0012)), 1.6, 14); }, { passive: false });
function updateCamera(dt) {
  const k = 1 - Math.exp(-dt * 6);
  let da = cam.wantAz - cam.az; cam.az += da * k; cam.el += (cam.wantEl - cam.el) * k; cam.dist += (cam.wantDist - cam.dist) * k;
  const s = cam.shake; cam.shake = Math.max(0, cam.shake - dt * 2.5);
  const j = () => (Math.random() - 0.5) * s * 0.05;
  camera.position.set(cam.tgt.x + Math.sin(cam.az) * Math.cos(cam.el) * cam.dist + j(), cam.tgt.y + Math.sin(cam.el) * cam.dist + j(), cam.tgt.z + Math.cos(cam.az) * Math.cos(cam.el) * cam.dist + j());
  camera.lookAt(cam.tgt);
}

// ---------------------------------------------------------------- settings + save
const SAVE_KEY = 'hpx-save-v1';
const state = {
  count: 0, history: [], peak: {}, music: true, sfx: true, speed: 1, cap: 150, slowmo: false,
  enabled: { top: true, bottom: false, left: false, right: false, front: false, back: false, angle: false },
  yaw: 270, pitch: 40, last: 'Soda can',
};
try { Object.assign(state, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch { }
function save(flash = true) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ count: state.count, history: state.history.slice(0, 16), peak: state.peak, music: state.music, sfx: state.sfx, speed: state.speed, cap: state.cap, enabled: state.enabled, yaw: state.yaw, pitch: state.pitch, last: cur?.def?.standIn ? state.last : cur?.def?.name || state.last })); } catch { }
  if (flash) { const s = $('saved'); s.classList.remove('show'); void s.offsetWidth; s.classList.add('show'); }
}
setInterval(() => save(true), 30000);
addEventListener('beforeunload', () => save(false));

// ---------------------------------------------------------------- loading objects
let cur = null;    // { def, beh, meshes, realCm, flags, ... }
const objGroup = stage.chamber;

function disposeBody(b) { for (const pt of b.parts) { pt.mesh?.removeFromParent(); pt.geo?.dispose(); } }
function clearObject() {
  if (sim.main) disposeBody(sim.main);
  for (const b of sim.bodies) disposeBody(b);
  sim.main = null; sim.bodies = [];
  if (cur) for (const m of cur.mats) { const list = Array.isArray(m) ? m : [m]; for (const x of list) { for (const k of ['map', 'bumpMap', 'emissiveMap', 'roughnessMap']) x[k]?.dispose(); x.dispose(); } }
  fx.clear();
}

function loadObject(def) {
  clearObject();
  for (const p of sim.all) { p.h = p.home; p.cmd = 0; }
  auto = null;
  const beh = { ...BEH[def.beh], ...(def.tweak || {}) };
  const parts = def.build();
  const box = new THREE.Box3();
  for (const p of parts) { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox); }
  const size = box.getSize(new THREE.Vector3()), maxDim = Math.max(size.x, size.y, size.z);
  const k = 1 / maxDim, cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
  const mats = [], bodyParts = [];
  for (const p of parts) {
    const g = p.geo;
    g.translate(-cx, -box.min.y, -cz); g.scale(k, k, k); g.translate(0, -H + 0.0004, 0);
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count;
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    g.attributes.position.setUsage(THREE.DynamicDrawUsage); g.attributes.normal.setUsage(THREE.DynamicDrawUsage);
    const mesh = new THREE.Mesh(g, p.m);
    const glass = (Array.isArray(p.m) ? p.m[0] : p.m).userData.glass;
    mesh.castShadow = !glass; mesh.receiveShadow = true; mesh.frustumCulled = false;
    objGroup.add(mesh); mats.push(p.m);
    bodyParts.push({ p: g.attributes.position.array, extra: { geo: g, mesh, bruise: bruiseColor(p.m, def.beh) } });
  }
  const body = new Body(bodyParts, beh);
  sim.main = body;
  const realCm = def.cm;                                  // 1 chamber unit = realCm centimetres
  const dims = [size.x * k * realCm, size.y * k * realCm, size.z * k * realCm];
  sim.g = clamp(9.81 / (realCm / 100), 3, 140);
  fx.g = sim.g;
  cur = { def, beh, mats, realCm, dims, flags: {}, peak: 0, broken: false, timers: { spark: 0, smoke: 0, fire: 0, fizz: 0, cloud: 0 }, maxStrain: 0, counted: false, nozzle: null, t: 0 };
  // where squeeze-tubes / bottles squirt from
  if (def.nozzle) {
    const np = new THREE.Vector3(...def.nozzle).sub(new THREE.Vector3(cx, box.min.y, cz)).multiplyScalar(k); np.y += -H;
    let best = null, bd = 1e9;
    body.parts.forEach((pt, pi) => { for (let i = 0; i < pt.p.length; i += 3) { const d = (pt.p[i] - np.x) ** 2 + (pt.p[i + 1] - np.y) ** 2 + (pt.p[i + 2] - np.z) ** 2; if (d < bd) { bd = d; best = [pi, i]; } } });
    cur.nozzle = best;
  }
  sim.fragFy = 0;
  calibratePlates();
  const st = def.standIn ? `stand-in · ${def.shape}` : def.cat;
  $('objName').textContent = def.name;
  $('objInfo').innerHTML = `${fmtSize(dims)} · <b>${behLabel(def.beh)}</b> · ${st}`;
  $('objNote').textContent = def.standIn ? `Not in the catalog yet, so the press built a ${behLabel(def.beh).toLowerCase()} stand-in with its name printed on it.` : '';
  state.last = def.standIn ? state.last : def.name;
  if (!def.standIn) { state.history = [def.name, ...state.history.filter(n => n !== def.name)].slice(0, 16); renderRecent(); }
  audio.load();
  
}
function bruiseColor(m, behName) {
  const mm = Array.isArray(m) ? m[0] : m;
  if (mm.userData.bruise) return new THREE.Color(mm.userData.bruise);
  if (['soft', 'bread', 'clay', 'jelly'].includes(behName)) return new THREE.Color(0.55, 0.42, 0.35);
  if (behName === 'paper' || behName === 'plush' || behName === 'foam') return new THREE.Color(0.72, 0.7, 0.68);
  return null;
}
function fmtSize(d) {
  const f = v => v >= 100 ? (v / 100).toFixed(2) + ' m' : v >= 10 ? v.toFixed(0) + ' cm' : v.toFixed(1) + ' cm';
  return `${f(d[0])} × ${f(d[1])} × ${f(d[2])}`;
}
const BEH_LABEL = { metalShell: 'Thin metal', metalThick: 'Thick metal', metalSolid: 'Solid steel', softMetal: 'Soft metal', superHard: 'Ultra-hard metal', rubber: 'Rubber', pressurized: 'Pressurized', foam: 'Foam', bread: 'Bread / dough', plush: 'Plush', jelly: 'Jelly', soft: 'Soft & juicy', clay: 'Squishy solid', wax: 'Wax', plasticShell: 'Thin plastic', plasticHard: 'Hard plastic', paper: 'Paper / card', wood: 'Wood', glass: 'Glass', ceramic: 'Ceramic', stone: 'Stone', ice: 'Ice', gem: 'Gemstone', shellEgg: 'Eggshell', crisp: 'Crunchy' };
const behLabel = b => BEH_LABEL[b] || b;

// rest extents + yield force for every plate direction (the angle ram changes direction)
function calibratePlates() {
  const b = sim.main; if (!b || !cur) return;
  const plates = sim.all;
  const mx = plates.map(() => -1e9), mn = plates.map(() => 1e9);
  for (const pt of b.parts) { const r = pt.r; for (let i = 0; i < r.length; i += 3) plates.forEach((pl, k) => { const d = r[i] * pl.u[0] + r[i + 1] * pl.u[1] + r[i + 2] * pl.u[2]; if (d > mx[k]) mx[k] = d; if (d < mn[k]) mn[k] = d; }); }
  const [X, Y, Z] = cur.dims, A = [Y * Z, X * Z, X * Y];
  plates.forEach((pl, k) => {
    pl.restExt = Math.max(1e-3, mx[k] - mn[k]);
    const area = (Math.abs(pl.u[0]) * A[0] + Math.abs(pl.u[1]) * A[1] + Math.abs(pl.u[2]) * A[2]) * 0.75;
    pl.Fy = Math.max(1e-4, cur.beh.sigma * area * 0.0102 * (cur.def.hard || 1));
  });
  sim.fragFy = Math.max(...plates.map(p => p.Fy)) * 0.6;
}

// ---------------------------------------------------------------- breaking things
function shatter(opts = {}) {
  const b = sim.main; if (!b) return;
  const def = cur.def, beh = cur.beh;
  const N = opts.n || def.shards || { glass: 34, ceramic: 24, stone: 16, wood: 9, ice: 18, gem: 22, shellEgg: 18, crisp: 12, plasticHard: 12 }[def.beh] || 14;
  // seeds on the surface; wood splits into long splinters along its longest side
  const all = []; for (const pt of b.parts) for (let i = 0; i < pt.p.length; i += 3) all.push(pt.p[i], pt.p[i + 1], pt.p[i + 2]);
  const ex = b.extents(sim.all), size = [ex.hi[0] - ex.lo[0], ex.hi[1] - ex.lo[1], ex.hi[2] - ex.lo[2]];
  const long = size.indexOf(Math.max(...size)), W = [1, 1, 1]; if (def.splinter || def.beh === 'wood') W[long] = 0.18;
  const seeds = [];
  for (let i = 0; i < N; i++) { const j = Math.floor(Math.random() * all.length / 3) * 3; seeds.push([all[j] + (Math.random() - 0.5) * size[0] * 0.2, all[j + 1] + (Math.random() - 0.5) * size[1] * 0.2, all[j + 2] + (Math.random() - 0.5) * size[2] * 0.2]); }
  const center = [(ex.lo[0] + ex.hi[0]) / 2, (ex.lo[1] + ex.hi[1]) / 2, (ex.lo[2] + ex.hi[2]) / 2];
  const buckets = seeds.map(() => []);    // per seed: [{part, tris:[a,b,c,...]}]
  b.parts.forEach((pt, pi) => {
    const g = pt.geo, idx = g.index ? g.index.array : null, n = idx ? idx.length : pt.p.length / 3, p = pt.p;
    const multi = Array.isArray(pt.mesh.material), per = seeds.map(() => multi ? pt.mesh.material.map(() => []) : [[]]);
    const slot = t => { if (!multi) return 0; for (const gr of g.groups) if (t >= gr.start && t < gr.start + gr.count) return gr.materialIndex; return 0; };
    for (let t = 0; t < n; t += 3) {
      const a = idx ? idx[t] : t, bb = idx ? idx[t + 1] : t + 1, c = idx ? idx[t + 2] : t + 2;
      const x = (p[a * 3] + p[bb * 3] + p[c * 3]) / 3, y = (p[a * 3 + 1] + p[bb * 3 + 1] + p[c * 3 + 1]) / 3, z = (p[a * 3 + 2] + p[bb * 3 + 2] + p[c * 3 + 2]) / 3;
      let best = 0, bd = 1e9;
      for (let s = 0; s < seeds.length; s++) { const S = seeds[s], d = ((x - S[0]) * W[0]) ** 2 + ((y - S[1]) * W[1]) ** 2 + ((z - S[2]) * W[2]) ** 2; if (d < bd) { bd = d; best = s; } }
      per[best][slot(t)].push(a, bb, c);
    }
    per.forEach((slots, s) => slots.forEach((tris, mi) => { if (tris.length) buckets[s].push({ pt, tris, mi }); }));
  });
  const speed = (opts.speed || { glass: 1.6, ice: 1.2, gem: 2.2, ceramic: 1.1, stone: 0.7, wood: 0.6, shellEgg: 0.5, crisp: 0.6, plasticHard: 0.9, pressurized: 2.6, rubber: 2 }[def.beh] || 0.8) * Math.sqrt(sim.g / 20) * (def.explosive ? 3 : 1);
  for (const list of buckets) {
    if (!list.length) continue;
    const parts = [];
    for (const { pt, tris, mi } of list) {
      const map = new Map(), src = pt.geo.attributes, pos = [], nor = [], uv = [], col = [], idx = [];
      for (const v of tris) {
        let j = map.get(v);
        if (j === undefined) {
          j = map.size; map.set(v, j);
          pos.push(src.position.array[v * 3], src.position.array[v * 3 + 1], src.position.array[v * 3 + 2]);
          nor.push(src.normal.array[v * 3], src.normal.array[v * 3 + 1], src.normal.array[v * 3 + 2]);
          if (src.uv) uv.push(src.uv.array[v * 2], src.uv.array[v * 2 + 1]);
          col.push(src.color.array[v * 3], src.color.array[v * 3 + 1], src.color.array[v * 3 + 2]);
        }
        idx.push(j);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
      if (uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      const m = Array.isArray(pt.mesh.material) ? pt.mesh.material[mi] : pt.mesh.material;
      const mesh = new THREE.Mesh(g, m); mesh.castShadow = pt.mesh.castShadow; mesh.receiveShadow = true; mesh.frustumCulled = false;
      objGroup.add(mesh);
      parts.push({ p: g.attributes.position.array, extra: { geo: g, mesh, n: g.attributes.normal.array } });
    }
    const fb = new Body(parts, beh, { rigid: true, tag: 'frag' });
    const d = [fb.c[0] - center[0], fb.c[1] - center[1], fb.c[2] - center[2]], l = Math.hypot(...d) || 1;
    const s = speed * (0.4 + Math.random() * 0.9);
    fb.v = [d[0] / l * s + (Math.random() - 0.5) * s * 0.4, d[1] / l * s * 0.6 + Math.random() * s * 0.5, d[2] / l * s + (Math.random() - 0.5) * s * 0.4];
    fb.w = [(Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14];
    sim.bodies.push(fb);
  }
  disposeBody(b); sim.main = null;
  cur.broken = true;
  // dust + glints
  const dustC = def.dust || { stone: '#8a857c', ceramic: '#e8e4dc', wood: '#c8a070', crisp: '#c89a5a', shellEgg: '#f4ecdc' }[def.beh];
  if (def.beh === 'glass' || def.beh === 'ice' || def.beh === 'gem') for (let i = 0; i < 260; i++) { const v = fx.rndDir([0, 0.3, 0]), s = speed * (0.5 + Math.random() * 1.6); fx.glint(center, [v[0] * s, v[1] * s, v[2] * s]); }
  if (dustC) { for (let i = 0; i < 220; i++) { const v = fx.rndDir([0, 0.4, 0]), s = speed * (0.3 + Math.random()); fx.grit(center, [v[0] * s, v[1] * s, v[2] * s], dustC); } for (let i = 0; i < 10; i++) fx.cloud(center, fx.rndDir([0, 0.5, 0]).map(x => x * 0.5), dustC, { size: 0.25, life: 3, grow: 0.7, rise: 0.05, op: 0.35 }); }
  if (def.juiceBurst) { fx.burst(center, null, def.juice, def.juiceBurst, 1.4 * Math.sqrt(sim.g / 20)); if (def.juice2) fx.burst(center, null, def.juice2, def.juiceBurst * 0.6, 1.0 * Math.sqrt(sim.g / 20)); }
  if (def.glitter) for (let i = 0; i < 300; i++) { const v = fx.rndDir([0, 0.5, 0]); fx.glint(center, v.map(x => x * 0.8)); }
  audio.shatter(opts.sound || beh.sound, 1);
  if (def.explosive) audio.boom(0.9);
  cam.shake = Math.min(2, cam.shake + (def.explosive ? 2 : 0.8));
  toast(opts.msg || (def.beh === 'gem' ? 'IT SHATTERED' : 'SHATTERED'), 'red');
  countCrush();
}
function pop() {
  const def = cur.def;
  const b = sim.main; if (!b) return;
  const ex = b.extents(sim.all), center = [(ex.lo[0] + ex.hi[0]) / 2, (ex.lo[1] + ex.hi[1]) / 2, (ex.lo[2] + ex.hi[2]) / 2];
  audio.pop(def.beh === 'rubber' ? 0.8 : 1);
  if (def.juiceBurst || def.juice) fx.burst(center, [0, 0.2, 0], def.juice || '#9fd3ff', def.juiceBurst || 80, 2.2 * Math.sqrt(sim.g / 20));
  for (let i = 0; i < 14; i++) fx.cloud(center, fx.rndDir().map(x => x * 1.4), '#d8d8d8', { size: 0.12, life: 0.9, grow: 1.6, rise: 0.05, op: 0.25 });
  shatter({ n: def.beh === 'pressurized' ? 10 : 16, speed: def.beh === 'pressurized' ? 3 : 2.4, sound: 'plastic', msg: 'POP!' });
  cam.shake = 2;
}

// ---------------------------------------------------------------- per-frame effects driven by the squish
function emitPoint(b, axis) {
  // a vertex on the outside of the squeeze (where the juice would get forced out)
  let best = null, bd = -1;
  const ex = b.ext, c = [(ex.lo[0] + ex.hi[0]) / 2, (ex.lo[1] + ex.hi[1]) / 2, (ex.lo[2] + ex.hi[2]) / 2];
  for (let k = 0; k < 6; k++) {
    const pt = b.parts[Math.floor(Math.random() * b.parts.length)], i = Math.floor(Math.random() * pt.p.length / 3) * 3;
    const x = pt.p[i] - c[0], y = pt.p[i + 1] - c[1], z = pt.p[i + 2] - c[2];
    const along = x * axis[0] + y * axis[1] + z * axis[2];
    const px = x - axis[0] * along, py = y - axis[1] * along, pz = z - axis[2] * along, d = Math.hypot(px, py, pz);
    if (d > bd) { bd = d; best = [[pt.p[i], pt.p[i + 1], pt.p[i + 2]], d > 1e-5 ? [px / d, py / d, pz / d] : fx.rndDir()]; }
  }
  return best;
}
function vertexAt(n) { const pt = sim.main.parts[n[0]]; return [pt.p[n[1]], pt.p[n[1] + 1], pt.p[n[1] + 2]]; }
function effects(dt) {
  const def = cur.def, b = sim.main, T = cur.timers;
  const eps = Math.max(0, ...sim.all.map(p => p.eps));
  cur.maxStrain = Math.max(cur.maxStrain, eps);
  const pressing = sim.all.filter(p => p.contact && p.speed > 0);
  const axis = pressing[0]?.u || [0, 1, 0];
  const sg = Math.sqrt(sim.g / 20);
  if (b) {
    // brittle → shatter
    if (cur.beh.breakAt && eps >= cur.beh.breakAt) return shatter();
    if (def.pop && eps >= def.pop) return pop();
    // juice squeezed out while it's being compressed
    if (def.juice && eps > (def.juiceAt ?? 0.1) && sim.stats.deform > 0) {
      const n = Math.min(40, sim.stats.deform * 900 * (def.juiceRate || 1) + (Math.random() < 0.3 ? 1 : 0));
      for (let i = 0; i < n; i++) {
        if (cur.nozzle && Math.random() < 0.85) {
          const p = vertexAt(cur.nozzle), c = b.c.every(v => v === 0) ? [0, -H / 2, 0] : null; void c;
          const ex = b.ext, cen = [(ex.lo[0] + ex.hi[0]) / 2, (ex.lo[1] + ex.hi[1]) / 2, (ex.lo[2] + ex.hi[2]) / 2];
          const d = [p[0] - cen[0], p[1] - cen[1], p[2] - cen[2]], l = Math.hypot(...d) || 1, s = (2 + Math.random() * 1.5) * sg;
          fx.drop(p, [d[0] / l * s + (Math.random() - 0.5) * 0.2, d[1] / l * s + 0.3, d[2] / l * s + (Math.random() - 0.5) * 0.2], def.juice, def.paste ? 0.022 : 0.012);
        } else {
          const e = emitPoint(b, axis); if (!e) continue;
          const s = (0.5 + Math.random() * 1.6) * sg;
          const col = def.seeds && Math.random() < 0.12 ? def.seeds : def.juice;
          fx.drop(e[0], [e[1][0] * s + (Math.random() - 0.5) * 0.3, e[1][1] * s + Math.random() * 0.8 * sg, e[1][2] * s + (Math.random() - 0.5) * 0.3], col, 0.006 + Math.random() * 0.012);
        }
      }
      if (n > 3 && Math.random() < 0.25) audio.squirt(Math.min(1, n / 20));
    }
    // fizz (soda), cap pop
    if (def.fizz && eps > def.fizz && !cur.flags.fizz) { cur.flags.fizz = 1; T.fizz = 2.6; audio.pop(0.45); toast('PSSSHHT!', 'amber'); }
    if (def.popCap && eps > 0.3 && !cur.flags.cap) { cur.flags.cap = 1; audio.pop(0.5); toast('CAP POPPED', 'amber'); for (let i = 0; i < 60; i++) { const p = vertexAt(cur.nozzle); fx.drop(p, [(Math.random() - 0.5) * 0.6, (2.5 + Math.random() * 2) * sg, (Math.random() - 0.5) * 0.6], def.juice, 0.012); } }
    // aerosol / extinguisher burst
    if (def.burst && eps > def.burst && !cur.flags.burst) { cur.flags.burst = 1; T.cloud = def.cloud === '#ffffff' ? 5 : 3.5; audio.boom(0.9); cam.shake = 2; toast('BOOM!', 'red'); fx.flash = 1; }
    // batteries: sparks → smoke → fire
    if (def.sparks && eps > def.sparks && !cur.flags.sparks) { cur.flags.sparks = 1; T.spark = 3.5; toast('SHORT CIRCUIT', 'amber'); audio.crack(0.6); }
    if (def.smoke && eps > def.smoke && !cur.flags.smoke) { cur.flags.smoke = 1; T.smoke = 9; toast('THERMAL RUNAWAY', 'red'); }
    if (def.fire && eps > def.fire && !cur.flags.fire) { cur.flags.fire = 1; T.fire = 7; audio.boom(0.5); toast('FIRE!', 'red'); }
    if (def.crackScreen && eps > def.crackScreen && !cur.flags.screen) { cur.flags.screen = 1; crackScreens(); audio.crack(1); }
    if (def.glassCrack && eps > 0.05 && !cur.flags.glass) { cur.flags.glass = 1; for (const m of cur.mats.flat()) if (m.userData.glass) { m.roughness = 0.45; m.transmission = 0.6; } audio.shatter('glass', 0.7); const ex = b.ext; for (let i = 0; i < 160; i++) fx.glint([(ex.lo[0] + ex.hi[0]) / 2, ex.hi[1] - 0.05, 0], fx.rndDir([0, 0.5, 0]).map(x => x * 1.2)); }
    if (def.squeak && sim.stats.deform > 0.0005 && Math.random() < 0.04) audio.squeak();
    if (def.toy && eps > 0.15 && !cur.flags.toy) { cur.flags.toy = 1; audio.crack(0.7); }
    if (!cur.counted && eps > 0.5) countCrush();
  }
  // continuing emitters (run whether or not the object survives)
  const src = () => { if (sim.main) { const ex = sim.main.ext || sim.main.extents(sim.all); return [(ex.lo[0] + ex.hi[0]) / 2, ex.hi[1] - (ex.hi[1] - ex.lo[1]) * 0.2, (ex.lo[2] + ex.hi[2]) / 2]; } return [0, -H + 0.05, 0]; };
  if (T.fizz > 0) { T.fizz -= dt; const p = src(); for (let i = 0; i < 2; i++) { const v = fx.rndDir([0, 1.2, 0]), s = (1 + Math.random() * 2.5) * sg; fx.drop(p, v.map(x => x * s), Math.random() < 0.45 ? '#f4efe4' : (def.fizzColor || def.juice), 0.007); } }
  if (T.cloud > 0) { T.cloud -= dt; const p = src(); const n = Math.ceil(dt * 70 * Math.min(1, T.cloud)); fx.aerosol(p, axis.map(x => -x * 0.2).map((x, i) => i === 1 ? x + 0.6 : x), def.cloud, n); if (def.cloudColor2 && Math.random() < 0.3) fx.aerosol(p, [0, 0.6, 0], def.cloudColor2, 1); }
  if (T.spark > 0) { T.spark -= dt; if (Math.random() < 0.6) { fx.sparkShower(src(), 6 + Math.floor(Math.random() * 10), 2.5 * sg); audio.sparkle(4); } }
  if (T.smoke > 0) { T.smoke -= dt; if (Math.random() < 0.5) fx.smoke(src(), 1, '#4a4a4c'); }
  if (T.fire > 0) { T.fire -= dt; fx.fire(src(), 3); if (Math.random() < 0.3) fx.smoke(src(), 1, '#2a2a2c'); }
}
function crackScreens() {
  for (const m of cur.mats.flat()) {
    if (!m.emissiveMap) continue;
    const c = m.emissiveMap.image, g = c.getContext('2d'), w = c.width, h = c.height;
    const cx = w * (0.3 + Math.random() * 0.4), cy = h * (0.3 + Math.random() * 0.4);
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.4;
    for (let i = 0; i < 22; i++) { let x = cx, y = cy, a = Math.random() * 6.28; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 14; s++) { a += (Math.random() - 0.5) * 0.7; x += Math.cos(a) * 14; y += Math.sin(a) * 14; g.lineTo(x, y); } g.stroke(); }
    for (let r = 10; r < 70; r += 14) { g.beginPath(); for (let i = 0; i <= 18; i++) { const a = i / 18 * 6.28; g.lineTo(cx + Math.cos(a) * r * (0.8 + Math.random() * 0.4), cy + Math.sin(a) * r * (0.8 + Math.random() * 0.4)); } g.stroke(); }
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, 0, w, h);
    m.emissiveMap.needsUpdate = true; if (m.map && m.map !== m.emissiveMap) m.map.needsUpdate = true;
    m.emissiveIntensity = 0.6;
  }
  toast('SCREEN CRACKED', 'amber');
}
function countCrush() {
  if (cur.counted) return; cur.counted = true; state.count++;
  $('count').textContent = state.count;
}

// ---------------------------------------------------------------- mesh refresh (positions, normals, bruises)
function refreshMeshes() {
  const bodies = sim.main ? [sim.main, ...sim.bodies] : sim.bodies;
  for (const b of bodies) for (const pt of b.parts) {
    if (!pt.dirty) continue;
    pt.dirty = false;
    const g = pt.geo; g.attributes.position.needsUpdate = true;
    if (b.rigid && !pt.flat) { g.attributes.normal.needsUpdate = true; }
    else { g.computeVertexNormals(); }
    if (!b.rigid && pt.bruise) {
      const col = g.attributes.color.array, a = pt.a, br = pt.bruise;
      for (let i = 0; i < a.length; i++) { const t = Math.min(1, a[i] * 1.6); col[i * 3] = 1 + (br.r - 1) * t; col[i * 3 + 1] = 1 + (br.g - 1) * t; col[i * 3 + 2] = 1 + (br.b - 1) * t; }
      g.attributes.color.needsUpdate = true;
    }
  }
}

// ---------------------------------------------------------------- controls
const held = new Set();             // ram ids held down by keys/buttons
let pressAll = false, retractAll = false, auto = null;
const KEYMAP = { ArrowUp: 'top', ArrowDown: 'bottom', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'back', KeyS: 'front', KeyE: 'angle' };
function setEnabled(id, on) {
  if (id === 'top' && !on && !Object.entries(state.enabled).some(([k, v]) => v && k !== 'top')) return;
  state.enabled[id] = on;
  const pl = sim.plate(id); pl.enabled = on;
  if (on && id === 'angle') calibratePlates();
  renderRams();
}
function applyEnabled() { for (const [id, on] of Object.entries(state.enabled)) sim.plate(id).enabled = on; renderRams(); }

addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') { if (e.code === 'Escape') e.target.blur(); return; }
  if (!started) return;
  const id = KEYMAP[e.code];
  if (id) { e.preventDefault(); if (!state.enabled[id]) setEnabled(id, true); if (e.shiftKey) held.add('-' + id); else held.add(id); auto = null; return; }
  switch (e.code) {
    case 'Space': e.preventDefault(); pressAll = true; auto = null; break;
    case 'KeyR': retractAll = true; auto = null; break;
    case 'KeyA': startAuto(); break;
    case 'KeyN': randomObject(); break;
    case 'KeyX': loadObject(cur.def); break;
    case 'KeyT': setSlowmo(!state.slowmo); break;
    case 'KeyM': state.music = !state.music; audio.setMusic(state.music); renderToggles(); break;
    case 'Slash': case 'KeyF': e.preventDefault(); $('search').focus(); $('search').select(); break;
    case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': case 'Digit5': view(+e.code.slice(5)); break;
  }
});
addEventListener('keyup', e => {
  const id = KEYMAP[e.code];
  if (id) { held.delete(id); held.delete('-' + id); }
  if (e.code === 'Space') pressAll = false;
  if (e.code === 'KeyR') retractAll = false;
});
addEventListener('blur', () => { held.clear(); pressAll = retractAll = false; });

function holdButton(el, down, up) {
  el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add('down'); down(); });
  const end = () => { el.classList.remove('down'); up(); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
}

function startAuto() { auto = { phase: 'press', t: 0 }; audio.valve(); }
function plateCommands(dt) {
  for (const pl of sim.all) pl.cmd = 0;
  if (auto) {
    auto.t += dt;
    const act = sim.all.filter(p => p.enabled);
    if (auto.phase === 'press') {
      for (const p of act) p.cmd = 1;
      const done = act.every(p => p.stalled || p.bottomed) || (!sim.main && act.every(p => p.stalled || p.bottomed || p.h <= sim.minH(p) + 0.002));
      if (done) { auto.hold = (auto.hold || 0) + dt; if (auto.hold > 1.2) { auto.phase = 'retract'; audio.valve(); } } else auto.hold = 0;
      if (auto.t > 40) auto.phase = 'retract';
    } else {
      for (const p of act) p.cmd = -1;
      if (act.every(p => p.h >= p.home - 1e-4)) auto = null;
    }
    return;
  }
  for (const pl of sim.all) {
    if (!pl.enabled) continue;
    if (held.has(pl.id) || pressAll || ramBtnHeld.has(pl.id)) pl.cmd = 1;
    if (held.has('-' + pl.id) || retractAll) pl.cmd = -1;
  }
}
const ramBtnHeld = new Set();

// ---------------------------------------------------------------- UI
function toast(msg, color = '') {
  const t = document.createElement('div'); t.className = 'toast ' + color; t.textContent = msg;
  $('toasts').appendChild(t); setTimeout(() => t.remove(), 2200);
}
function setSlowmo(on) { state.slowmo = on; renderToggles(); }
function renderToggles() {
  $('bMusic').classList.toggle('on', state.music); $('bSfx').classList.toggle('on', state.sfx); $('bSlow').classList.toggle('on', state.slowmo);
  for (const b of document.querySelectorAll('#cap button')) b.classList.toggle('on', +b.dataset.t === state.cap);
  $('speed').value = state.speed; $('speedV').textContent = state.speed.toFixed(2).replace(/0$/, '') + '×';
}
function renderRams() {
  for (const b of document.querySelectorAll('.ram')) b.classList.toggle('on', !!state.enabled[b.dataset.r]);
  $('angleOpts').classList.toggle('hide', !state.enabled.angle);
}
function renderRecent() {
  $('recent').innerHTML = state.history.slice(0, 8).map(n => `<button data-n="${n}">${n}</button>`).join('');
}
function suggest() {
  const q = $('search').value, box = $('sugg');
  if (!q.trim()) { box.innerHTML = ''; box.classList.add('hide'); return; }
  const r = search(q, 7);
  box.innerHTML = r.map((x, i) => `<div class="s${i === 0 ? ' sel' : ''}" data-n="${x.obj.name}"><span>${x.obj.name}</span><em>${x.obj.cat}</em></div>`).join('') + `<div class="s gen" data-q="${q.replace(/"/g, '')}"><span>Build “${q.replace(/</g, '')}” anyway</span><em>stand-in</em></div>`;
  box.classList.remove('hide');
}
function pickByName(n) { const d = CATALOG.find(o => o.name === n); if (d) loadObject(d); }
function doSearch(q) {
  const r = search(q, 1);
  if (r.length && r[0].score >= 50) loadObject(r[0].obj);
  else loadObject(standIn(q));
  $('sugg').classList.add('hide'); $('search').blur();
}
function randomObject() { const pool = CATALOG.filter(o => o.name !== cur?.def?.name); loadObject(pool[Math.floor(Math.random() * pool.length)]); }

function buildUI() {
  const s = $('search');
  s.addEventListener('input', suggest);
  s.addEventListener('keydown', e => {
    const items = [...document.querySelectorAll('#sugg .s')], i = items.findIndex(x => x.classList.contains('sel'));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const j = clamp(i + (e.key === 'ArrowDown' ? 1 : -1), 0, items.length - 1); items.forEach((x, k) => x.classList.toggle('sel', k === j)); }
    if (e.key === 'Enter') { const sel = items[i]; if (sel?.dataset.n) { pickByName(sel.dataset.n); $('sugg').classList.add('hide'); s.blur(); } else if (s.value.trim()) doSearch(s.value); }
  });
  s.addEventListener('blur', () => setTimeout(() => $('sugg').classList.add('hide'), 150));
  s.addEventListener('focus', suggest);
  $('sugg').addEventListener('pointerdown', e => { const el = e.target.closest('.s'); if (!el) return; e.preventDefault(); if (el.dataset.n) pickByName(el.dataset.n); else loadObject(standIn(el.dataset.q)); $('sugg').classList.add('hide'); s.blur(); });
  $('bGo').onclick = () => { if (s.value.trim()) doSearch(s.value); };
  $('bRandom').onclick = () => { audio.click(); randomObject(); };
  $('bBrowse').onclick = () => { audio.click(); $('browse').classList.toggle('hide'); };
  $('browseClose').onclick = () => $('browse').classList.add('hide');
  $('browseList').innerHTML = CATEGORIES.map(c => `<h3>${c}</h3><div class="grid">${CATALOG.filter(o => o.cat === c).map(o => `<button data-n="${o.name}">${o.name}</button>`).join('')}</div>`).join('');
  $('browseList').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { pickByName(b.dataset.n); $('browse').classList.add('hide'); } });
  $('recent').addEventListener('click', e => { const b = e.target.closest('button'); if (b) pickByName(b.dataset.n); });
  // rams
  for (const b of document.querySelectorAll('.ram')) b.addEventListener('click', () => { audio.click(); setEnabled(b.dataset.r, !state.enabled[b.dataset.r]); });
  for (const b of document.querySelectorAll('[data-preset]')) b.addEventListener('click', () => {
    audio.click();
    const set = b.dataset.preset.split(',');
    for (const id of Object.keys(state.enabled)) setEnabled(id, set.includes(id));
  });
  const ang = () => {
    const y = state.yaw * Math.PI / 180, p = state.pitch * Math.PI / 180;
    const u = [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)];
    if (sim.angle.h < sim.angle.home - 1e-3) return;          // only re-aim a retracted ram
    sim.angle.setDir(u); stage.setAngle(new THREE.Vector3(...sim.angle.u)); calibratePlates();
    $('yawV').textContent = state.yaw + '°'; $('pitchV').textContent = state.pitch + '°';
  };
  $('yaw').value = state.yaw; $('pitch').value = state.pitch;
  $('yaw').oninput = e => { state.yaw = +e.target.value; ang(); };
  $('pitch').oninput = e => { state.pitch = +e.target.value; ang(); };
  ang();
  holdButton($('bPress'), () => { pressAll = true; auto = null; audio.valve(); }, () => { pressAll = false; });
  holdButton($('bRetract'), () => { retractAll = true; auto = null; audio.valve(); }, () => { retractAll = false; });
  $('bAuto').onclick = () => startAuto();
  $('bReset').onclick = () => { audio.click(); loadObject(cur.def); };
  $('bMusic').onclick = () => { state.music = !state.music; audio.setMusic(state.music); renderToggles(); };
  $('bSfx').onclick = () => { state.sfx = !state.sfx; audio.setSfx(state.sfx); renderToggles(); };
  $('bSlow').onclick = () => setSlowmo(!state.slowmo);
  for (const b of document.querySelectorAll('#cap button')) b.onclick = () => { audio.click(); state.cap = +b.dataset.t; sim.capacity = state.cap; renderToggles(); };
  $('speed').oninput = e => { state.speed = +e.target.value; sim.speedMul = state.speed; renderToggles(); };
  for (const b of document.querySelectorAll('[data-view]')) b.onclick = () => view(+b.dataset.view);
  $('bHelp').onclick = () => $('help').classList.toggle('hide');
  $('help').onclick = () => $('help').classList.add('hide');
  sim.capacity = state.cap; sim.speedMul = state.speed;
  $('count').textContent = state.count;
  applyEnabled(); renderToggles(); renderRecent();
}

// ---------------------------------------------------------------- HUD gauge
const gauge = $('gauge'), gg = gauge.getContext('2d');
let needle = 0;
function drawGauge(force, cap, stalled) {
  const W = gauge.width, Hh = gauge.height, cx = W / 2, cy = Hh * 0.56, R = W * 0.42;
  gg.clearRect(0, 0, W, Hh);
  const grd = gg.createRadialGradient(cx, cy - R * 0.4, R * 0.1, cx, cy, R * 1.15); grd.addColorStop(0, '#fbfaf5'); grd.addColorStop(1, '#d9d6cc');
  gg.fillStyle = '#1b1c1f'; gg.beginPath(); gg.arc(cx, cy, R * 1.12, 0, Math.PI * 2); gg.fill();
  gg.fillStyle = grd; gg.beginPath(); gg.arc(cx, cy, R, 0, Math.PI * 2); gg.fill();
  const a0 = Math.PI * 0.75, span = Math.PI * 1.5;
  gg.lineWidth = R * 0.08; gg.strokeStyle = 'rgba(200,20,20,.85)'; gg.beginPath(); gg.arc(cx, cy, R * 0.86, a0 + span * 0.85, a0 + span); gg.stroke();
  gg.strokeStyle = 'rgba(240,170,20,.8)'; gg.beginPath(); gg.arc(cx, cy, R * 0.86, a0 + span * 0.7, a0 + span * 0.85); gg.stroke();
  gg.fillStyle = '#222'; gg.strokeStyle = '#222';
  for (let i = 0; i <= 50; i++) {
    const a = a0 + span * i / 50, big = i % 10 === 0, r1 = R * (big ? 0.72 : 0.8);
    gg.lineWidth = big ? 3 : 1.2; gg.beginPath(); gg.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); gg.lineTo(cx + Math.cos(a) * R * 0.92, cy + Math.sin(a) * R * 0.92); gg.stroke();
    if (big) { gg.font = `700 ${R * 0.13}px "Avenir Next", sans-serif`; gg.textAlign = 'center'; gg.textBaseline = 'middle'; gg.fillText(fmtT(cap * i / 50), cx + Math.cos(a) * R * 0.56, cy + Math.sin(a) * R * 0.56); }
  }
  gg.font = `600 ${R * 0.11}px "Avenir Next", sans-serif`; gg.fillStyle = '#555'; gg.fillText('TONNES', cx, cy + R * 0.32);
  gg.fillText('HPX-7', cx, cy - R * 0.32);
  const target = clamp(force / cap, 0, 1.04) + (stalled ? (Math.random() - 0.5) * 0.012 : 0);
  needle += (target - needle) * 0.25;
  const a = a0 + span * needle;
  gg.save(); gg.shadowColor = 'rgba(0,0,0,.35)'; gg.shadowBlur = 6; gg.shadowOffsetY = 3;
  gg.strokeStyle = '#c4100e'; gg.lineWidth = R * 0.045; gg.lineCap = 'round'; gg.beginPath(); gg.moveTo(cx - Math.cos(a) * R * 0.15, cy - Math.sin(a) * R * 0.15); gg.lineTo(cx + Math.cos(a) * R * 0.86, cy + Math.sin(a) * R * 0.86); gg.stroke();
  gg.fillStyle = '#222'; gg.beginPath(); gg.arc(cx, cy, R * 0.09, 0, Math.PI * 2); gg.fill(); gg.restore();
  // glass glare
  const gl = gg.createLinearGradient(cx - R, cy - R, cx + R, cy + R); gl.addColorStop(0, 'rgba(255,255,255,.35)'); gl.addColorStop(0.45, 'rgba(255,255,255,0)'); gg.fillStyle = gl; gg.beginPath(); gg.arc(cx, cy, R, 0, Math.PI * 2); gg.fill();
  stage.drawPedGauge(needle);
}
function fmtT(t) { return t >= 1000 ? (t / 1000).toFixed(t % 1000 ? 1 : 0) + 'k' : t >= 10 ? Math.round(t) + '' : t.toFixed(1); }
function fmtForce(t) { return t < 0.01 ? `${(t * 1000).toFixed(1)} kg` : t < 1 ? `${Math.round(t * 1000)} kg` : t < 100 ? `${t.toFixed(1)} t` : `${Math.round(t).toLocaleString()} t`; }
let hudT = 0;
function hud(dt) {
  const plates = sim.all;
  const force = Math.max(0, ...plates.map(p => p.force));
  const stalled = plates.some(p => p.stalled), bottomed = plates.some(p => p.bottomed);
  const moving = plates.some(p => p.speed > 0), retracting = plates.some(p => p.speed < 0);
  const contact = plates.some(p => p.contact && p.enabled && (p.speed > 0 || p.cmd > 0));
  drawGauge(force, sim.capacity, stalled);
  if (cur) cur.peak = Math.max(cur.peak, force);
  hudT -= dt; if (hudT > 0) return; hudT = 0.08;
  $('force').textContent = fmtForce(force);
  $('psi').textContent = Math.round(force / sim.capacity * 10000).toLocaleString() + ' psi';
  $('peak').textContent = fmtForce(cur?.peak || 0);
  const eps = sim.main ? Math.max(0, ...plates.map(p => p.eps)) : 1;
  $('strain').textContent = sim.main ? Math.round(eps * 100) + '%' : cur?.broken ? 'broken' : '—';
  // thickness along the main pressing direction (top unless another ram is doing the work)
  const act = plates.find(p => p.enabled && p.contact) || sim.plate('top');
  let thick = '—';
  if (sim.main && sim.main.ext) { const k = plates.indexOf(act); thick = fmtLen((sim.main.ext.mx[k] - sim.main.ext.mn[k]) * cur.realCm); }
  $('thick').textContent = thick;
  let st = 'READY', cls = '';
  if (stalled) { st = 'STALLED — max force'; cls = 'red'; }
  else if (bottomed && sim.main) { st = 'FULLY CRUSHED'; cls = 'green'; }
  else if (contact) { st = 'PRESSING'; cls = 'amber'; }
  else if (moving) st = 'APPROACH';
  else if (retracting) st = 'RETRACTING';
  if (auto) st = 'AUTO · ' + st;
  $('status').textContent = st; $('status').className = cls;
  if (stalled && !hud.wasStalled) { audio.alarm(); toast(`${sim.capacity.toLocaleString()} t isn't enough — try a bigger press`, 'red'); }
  hud.wasStalled = stalled;
}
function fmtLen(cm) { return cm >= 100 ? (cm / 100).toFixed(2) + ' m' : cm >= 1 ? cm.toFixed(1) + ' cm' : (cm * 10).toFixed(1) + ' mm'; }

// ---------------------------------------------------------------- main loop
let last = performance.now(), started = false;
const prevContact = {};
function frame(now) {
  const rdt = Math.min(0.05, (now - last) / 1000); last = now;
  logic(rdt);
  updateCamera(rdt);
  renderer.render(scene, camera);
  if (!Q.has('shot')) requestAnimationFrame(frame);
}
function logic(rdt, quiet = false) {
  const dt = rdt * (state.slowmo ? 0.25 : 1);
  if (started && cur) {
    plateCommands(dt);
    const wasMain = !!sim.main;
    sim.step(dt);
    // contact clunks
    for (const p of sim.all) { const c = p.contact; if (c && !prevContact[p.id] && p.speed > 0) audio.clunk(clamp(p.speed / sim.approach, 0.25, 1) * (sim.main ? 1 : 0.4)); prevContact[p.id] = c; }
    if (wasMain && sim.main) audio.deform(cur.beh.sound, sim.stats.deform, dt);
    if (!sim.main && sim.stats.clamp > 0) audio.deform(cur.beh.sound === 'glass' ? 'tin' : 'crunch', sim.stats.clamp * 2, dt);
    if (sim.stats.fragHit > 1 && Math.random() < 0.3 && audio.ok()) audio.grain(cur.beh.sound === 'glass' ? 'tin' : 'plastic', audio.now, 0.4);
    if (sim.stats.impact > 0.6) audio.thud(Math.min(1, sim.stats.impact / 3));
    effects(dt);
    refreshMeshes();
    const hits = fx.update(dt, sim);
    if (hits.drop && Math.random() < 0.2) audio.drip();
    const moving = Math.max(0, ...sim.all.map(p => Math.abs(p.speed))) / sim.approach;
    const load = Math.max(0, ...sim.all.map(p => p.force)) / sim.capacity;
    audio.machine(Math.min(1, moving), Math.min(1, load), sim.all.some(p => p.stalled), cur.timers.fire > 0 ? 1 : 0, (cur.timers.fizz > 0 || cur.timers.cloud > 0) ? 1 : 0);
    hud(rdt);
  }
  stage.update(sim);
  // the motor shakes a little when it works hard
  stage.motor.position.y = 1.2 + (Math.random() - 0.5) * 0.004 * (sim.all.some(p => p.speed !== 0 || p.stalled) ? 1 : 0.2);
}

// ---------------------------------------------------------------- start
buildUI();
const firstDef = CATALOG.find(o => o.name === (Q.get('obj') || state.last)) || CATALOG[0];
loadObject(firstDef);
function start() {
  if (started) return; started = true;
  audio.music = state.music; audio.sfx = state.sfx; audio.start();
  document.body.classList.remove('intitle');
  const q = $('titleSearch').value.trim();
  if (q) doSearch(q);
}
$('bStart').onclick = start;
$('titleSearch').addEventListener('keydown', e => { if (e.key === 'Enter') start(); });
$('titleSearch').addEventListener('input', () => { const r = search($('titleSearch').value, 1); $('titleHint').textContent = $('titleSearch').value.trim() ? (r.length && r[0].score >= 50 ? `→ ${r[0].obj.name}` : '→ a stand-in will be built') : ''; });
if (Q.has('play') || Q.has('shot')) { started = true; document.body.classList.remove('intitle'); }
requestAnimationFrame(frame);

// test hooks (headless checks drive the sim through this)
window.HPX = { sim, stage, fx, audio, state, loadObject, search, standIn, CATALOG, shatter: () => shatter(), get cur() { return cur; }, // run game time without drawing (fast headless checks); keys: {press:[ids]|'all', retract:bool}
  tick(sec, o = {}) { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) { held.clear(); pressAll = !!o.all; retractAll = !!o.retract; for (const id of o.press || []) held.add(id); logic(1 / 60); } pressAll = retractAll = false; held.clear(); return HPX.info(); },
  info() { const p = {}; for (const pl of sim.all) p[pl.id] = { h: +pl.h.toFixed(3), eps: +pl.eps.toFixed(3), F: +pl.force.toFixed(3), c: pl.contact, st: pl.stalled, b: pl.bottomed }; return { name: cur.def.name, main: !!sim.main, frags: sim.bodies.length, drops: fx.d.length, broken: cur.broken, maxStrain: +cur.maxStrain.toFixed(3), status: $('status').textContent, plates: p }; },
  startAuto, held, setEnabled, view, cam };
