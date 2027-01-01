// Marble Run Simulator — the game: building, testing, camera, saving, UI.
import * as THREE from '../vendor/three.module.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';
import RAPIER from '../vendor/rapier.js';
import { CATALOG, ORDER, STEP, W, GX, GZ, MAXH, MR, compile, instance, overlaps, snap, sizeOf, cellX, cellZ, gridX, gridZ, inGrid } from './geom.js';
import { Sim } from './sim.js';
import { makeMaterials, pieceGroup, supportsMesh, buildRoom, MarbleFactory, MARBLE_STYLES } from './visual.js';
import { initAudio, sfx, rolling, motorOn, startMusic, settings as audioSettings, applyVolumes } from './audio.js';
import { DEMOS } from './demos.js';

const Q = new URLSearchParams(location.search);
const $ = s => document.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------- renderer / scene
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, Q.has('lq') ? 1 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a221c);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
const camera = new THREE.PerspectiveCamera(38, 1, 1, 3000);

const hemi = new THREE.HemisphereLight(0xfff2e0, 0x5a4030, 0.55); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
sun.position.set(-160, 190, -40); sun.target.position.set(0, 0, 0);
sun.castShadow = true;
sun.shadow.mapSize.set(Q.has('lq') ? 2048 : 4096, Q.has('lq') ? 2048 : 4096);
Object.assign(sun.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, near: 60, far: 600 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; sun.shadow.radius = 3;
scene.add(sun, sun.target);
const fill = new THREE.DirectionalLight(0xd8e4ff, 0.55); fill.position.set(140, 120, 160); scene.add(fill);
const lamp = new THREE.PointLight(0xffd9a0, 900, 400, 1.6); lamp.position.set(60, 150, 70); scene.add(lamp);

const M = makeMaterials(renderer);
const room = buildRoom(scene, M);
const marbleFactory = new MarbleFactory(M);

// ---------------------------------------------------------------- state
const SAVE = 'mrs.layout', BUILDS = 'mrs.builds', PREFS = 'mrs.prefs';
let pieces = [];
let prefs = { count: 5, style: 'cats', slow: false, follow: false };
try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREFS) || '{}')); } catch { }
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { } };

let mode = 'title';            // title | build | test
let tool = 'straight';         // piece type, or null for the hand (select / pick up)
let rot = 0, mir = 0, hBuild = 30, sizes = {}, manualRot = null;
let layout = compile([]);
let undoStack = [], redoStack = [];
let sim = null, simMarbles = new Map(), runOver = false, runTime = 0;
let titleSim = null;

// ---------------------------------------------------------------- piece meshes (kept in sync with `pieces`)
const piecesRoot = new THREE.Group(); scene.add(piecesRoot);
const meshByKey = new Map();
let supportGroup = null, portMarkers = new THREE.Group(); scene.add(portMarkers);
const keyOf = p => `${p.type}|${p.gx}|${p.gz}|${p.h}|${p.r}|${p.m}|${p.s ?? ''}`;
function syncMeshes() {
  layout = compile(pieces);
  const want = new Map();
  layout.insts.forEach((it, i) => want.set(keyOf(it.p) + '#' + (want.has(keyOf(it.p)) ? i : ''), it));
  for (const [k, g] of meshByKey) if (!want.has(k)) { piecesRoot.remove(g); dispose(g); meshByKey.delete(k); }
  for (const [k, it] of want) {
    if (!meshByKey.has(k)) { const g = pieceGroup(it, M); meshByKey.set(k, g); piecesRoot.add(g); }
    const g = meshByKey.get(k); g.userData.inst = it; g.userData.index = layout.insts.indexOf(it);
  }
  if (supportGroup) { scene.remove(supportGroup); dispose(supportGroup); }
  supportGroup = supportsMesh(layout, M); scene.add(supportGroup);
  rebuildMarkers();
  rebuildMagazines();
  updateCounts();
}
function dispose(g) { g.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
const arrowGeo = new THREE.ConeGeometry(0.7, 1.6, 14); arrowGeo.rotateZ(-Math.PI / 2);
const arrowMat = new THREE.MeshBasicMaterial({ color: 0x7dff9a, transparent: true, opacity: 0.85, depthWrite: false });
function rebuildMarkers() {
  portMarkers.clear();
  for (const it of layout.insts) for (const q of it.ports) {
    if (!q.open || q.kind !== 'out') continue;
    const a = new THREE.Mesh(arrowGeo, arrowMat);
    a.position.set(q.x + q.dx * 1.4, q.y + 2.6, q.z + q.dz * 1.4);
    a.rotation.y = Math.atan2(-q.dz, q.dx);
    a.userData.phase = Math.random() * 6;
    portMarkers.add(a);
  }
}
// marbles waiting in each start gate's magazine
const magRoot = new THREE.Group(); scene.add(magRoot);
function rebuildMagazines() {
  magRoot.clear();
  layout.insts.forEach((it, ii) => {
    if (it.p.type !== 'start') return;
    const e = it.loc.extras.find(x => x.type === 'magazine'), g = new THREE.Group();
    const n = Math.min(prefs.count, 8);
    for (let i = 0; i < n; i++) { const m = marbleFactory.make(prefs.style, i + ii * 3); m.position.set(0, i * (MR * 2 + 0.02), 0); g.add(m); }
    const p = it.X.pt([e.x, 1.21, e.z]); g.position.set(p[0], p[1], p[2]);
    g.userData.ii = ii;
    magRoot.add(g);
  });
}

// ---------------------------------------------------------------- undo / save
function snapshot() { undoStack.push(JSON.stringify(pieces)); if (undoStack.length > 200) undoStack.shift(); redoStack = []; }
function undo() { if (!undoStack.length) return toast('Nothing to undo'); redoStack.push(JSON.stringify(pieces)); pieces = JSON.parse(undoStack.pop()); syncMeshes(); sfx.ui(); saveLocal(); }
function redo() { if (!redoStack.length) return; undoStack.push(JSON.stringify(pieces)); pieces = JSON.parse(redoStack.pop()); syncMeshes(); sfx.ui(); saveLocal(); }
const NOSAVE = Q.has('demo') || Q.has('icon') || Q.has('marbles');      // test launches never overwrite your table
function saveLocal(flash = false) {
  if (NOSAVE) return;
  try { localStorage.setItem(SAVE, JSON.stringify({ v: 1, pieces })); } catch { }
  if (flash) { const s = $('#saved'); s.classList.remove('on'); void s.offsetWidth; s.classList.add('on'); }
}
setInterval(() => { if (mode !== 'title' && !Q.has('shot')) saveLocal(true); }, 30000);
function loadLocal() { try { const d = JSON.parse(localStorage.getItem(SAVE) || 'null'); if (d && Array.isArray(d.pieces)) return d.pieces; } catch { } return null; }
const builds = () => { try { return JSON.parse(localStorage.getItem(BUILDS) || '[]'); } catch { return []; } };
const setBuilds = b => { try { localStorage.setItem(BUILDS, JSON.stringify(b)); } catch { } };

// ---------------------------------------------------------------- camera
const cam = { tx: 0, ty: 6, tz: 6, yaw: 0.55, pitch: 0.72, dist: 175 };
const camNow = { ...cam };
function camPos(c) { return [c.tx + c.dist * Math.cos(c.pitch) * Math.sin(c.yaw), c.ty + c.dist * Math.sin(c.pitch), c.tz + c.dist * Math.cos(c.pitch) * Math.cos(c.yaw)]; }
function updateCamera(dt) {
  const k = 1 - Math.exp(-dt * 12);
  for (const key of ['tx', 'ty', 'tz', 'yaw', 'pitch', 'dist']) camNow[key] += (cam[key] - camNow[key]) * k;
  const p = camPos(camNow);
  camera.position.set(p[0], Math.max(p[1], -70), p[2]);
  camera.lookAt(camNow.tx, camNow.ty, camNow.tz);
}
function pan(dx, dz) {
  const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
  cam.tx = clamp(cam.tx + rx * dx + fx * dz, -110, 110); cam.tz = clamp(cam.tz + rz * dx + fz * dz, -90, 90);
}

// ---------------------------------------------------------------- input
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), keys = new Set();
let ptr = { x: 0, y: 0, down: -1, sx: 0, sy: 0, moved: false, inside: false };
let hover = null;           // { cell: [gx,gz], piece index }
let ghost = null, ghostGroup = null, ghostKey = '';
const hoverBox = new THREE.Box3Helper(new THREE.Box3(), 0xffd36b); hoverBox.visible = false; scene.add(hoverBox);
const footprint = new THREE.Group(); scene.add(footprint);
const footGeo = new THREE.PlaneGeometry(W - 0.3, W - 0.3); footGeo.rotateX(-Math.PI / 2);
const footOk = new THREE.MeshBasicMaterial({ color: 0x7dff9a, transparent: true, opacity: 0.18, depthWrite: false }), footBad = new THREE.MeshBasicMaterial({ color: 0xff6050, transparent: true, opacity: 0.22, depthWrite: false });
const dropLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineDashedMaterial({ color: 0xfff1c8, dashSize: 0.8, gapSize: 0.6, transparent: true, opacity: 0.6 }));
scene.add(dropLine);

function setMouse(e) { const r = canvas.getBoundingClientRect(); mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); }
function planeHit(y) {
  ray.setFromCamera(mouse, camera);
  const o = ray.ray.origin, d = ray.ray.direction;
  if (Math.abs(d.y) < 1e-4) return null;
  const t = (y - o.y) / d.y;
  return t > 0 ? [o.x + d.x * t, y, o.z + d.z * t] : null;
}
function pieceUnderMouse() {
  ray.setFromCamera(mouse, camera);
  const hits = ray.intersectObjects(piecesRoot.children, true);
  for (const h of hits) { let o = h.object; while (o && o.parent !== piecesRoot) o = o.parent; if (o) return o.userData.index; }
  return -1;
}

canvas.addEventListener('pointerdown', e => {
  initAudio(); startMusic();
  if (mode === 'title') return;
  try { canvas.setPointerCapture(e.pointerId); } catch { }
  ptr.down = e.button; ptr.sx = e.clientX; ptr.sy = e.clientY; ptr.x = e.clientX; ptr.y = e.clientY; ptr.moved = false; ptr.shift = e.shiftKey;
});
canvas.addEventListener('pointermove', e => {
  setMouse(e); ptr.inside = true;
  if (ptr.down >= 0) {
    const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
    if (Math.hypot(e.clientX - ptr.sx, e.clientY - ptr.sy) > 5) ptr.moved = true;
    if (ptr.moved) {
      if (ptr.down === 1 || (ptr.down === 2) || ptr.shift) pan(-dx * cam.dist * 0.0016, -dy * cam.dist * 0.0016);
      else { cam.yaw -= dx * 0.0055; cam.pitch = clamp(cam.pitch + dy * 0.0045, 0.06, 1.48); }
      if (mode === 'test') prefs.follow = false, updateTestHud();
    }
    ptr.x = e.clientX; ptr.y = e.clientY;
  }
});
canvas.addEventListener('pointerleave', () => { ptr.inside = false; });
canvas.addEventListener('pointerup', e => {
  const was = ptr.down; ptr.down = -1;
  if (ptr.moved || mode !== 'build') { if (mode === 'test' && !ptr.moved && was === 0) clickMarble(); return; }
  if (was === 0) primaryClick();
  if (was === 2) { const i = pieceUnderMouse(); if (i >= 0) removePiece(i); else if (tool) setTool(null); }
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  if (mode === 'title') return;
  const old = cam.dist, f = Math.exp(clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.01 : 0.0016));
  cam.dist = clamp(cam.dist * f, 16, 430);
  // zoom towards whatever is under the cursor
  if (mode === 'build') {
    const h = planeHit(hBuild * STEP) || planeHit(0);
    if (h && f < 1) { const k = 1 - cam.dist / old; cam.tx += (h[0] - cam.tx) * k * 0.8; cam.tz += (h[2] - cam.tz) * k * 0.8; cam.ty += (h[1] - cam.ty) * k * 0.5; }
  }
}, { passive: false });

window.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') { if (e.key === 'Escape') e.target.blur(); return; }
  initAudio(); startMusic();
  const k = e.key.toLowerCase();
  keys.add(k);
  if ((e.metaKey || e.ctrlKey) && k === 'z') { e.preventDefault(); if (mode === 'build') e.shiftKey ? redo() : undo(); return; }
  if ((e.metaKey || e.ctrlKey) && k === 'y') { e.preventDefault(); if (mode === 'build') redo(); return; }
  if (e.metaKey || e.ctrlKey) return;
  if (mode === 'title') { if (k === ' ' || k === 'enter') { e.preventDefault(); enterBuild(); } return; }
  if (closeModals(k)) return;
  if (k === ' ') { e.preventDefault(); mode === 'test' ? stopTest() : startTest(); return; }
  if (k === 'h' || k === '?') return toggleHelp();
  if (mode === 'test') {
    if (k === 'escape') stopTest();
    if (k === 'c') { prefs.follow = !prefs.follow; updateTestHud(); sfx.ui(); }
    if (k === 't') { prefs.slow = !prefs.slow; updateTestHud(); sfx.ui(); }
    return;
  }
  if (k === 'escape') return setTool(null);
  // turning or raising a snapped piece takes over from the snap on that cell
  const takeOver = () => { if (ghost) { rot = ghost.r; hBuild = ghost.h; manualRot = [ghost.gx, ghost.gz]; } };
  if (k === 'r') { takeOver(); rot = (rot + (e.shiftKey ? 3 : 1)) % 4; sfx.tick(0); }
  if (k === 'm' && tool && CATALOG[tool].mirror) { mir ^= 1; sfx.tick(0); }
  if (k === 'q' || k === 'pagedown') { takeOver(); hBuild = clamp(hBuild - (e.shiftKey ? 8 : 1), 0, MAXH); sfx.tick(0); }
  if (k === 'e' || k === 'pageup') { takeOver(); hBuild = clamp(hBuild + (e.shiftKey ? 8 : 1), 0, MAXH); sfx.tick(0); }
  if (k === '[' || k === ']') changeSize(k === ']' ? 1 : -1, e.shiftKey);
  if (k === 'delete' || k === 'backspace' || k === 'x') { const i = pieceUnderMouse(); if (i >= 0) removePiece(i); }
  const n = '1234567890'.indexOf(e.key);
  if (n >= 0 && ORDER[n]) setTool(ORDER[n]);
  if (k === '-' && ORDER[10]) setTool(ORDER[10]);
  if (k === '=' && ORDER[11]) setTool(ORDER[11]);
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());

function changeSize(d, big) {
  if (!tool || !CATALOG[tool].size) return;
  const S = CATALOG[tool].size, cur = sizes[tool] ?? (ghost ? sizeOf(ghost) : (S.def === 'auto' ? 20 : S.def));
  sizes[tool] = clamp(cur + d * (big ? 4 : 1), S.min, S.max);
  sfx.tick(0);
}

// ---------------------------------------------------------------- building
function setTool(t) {
  tool = t; manualRot = null;
  document.querySelectorAll('.card').forEach(c => c.classList.toggle('on', c.dataset.t === t));
  $('#hand').classList.toggle('on', !t);
  if (t) { const d = CATALOG[t]; if (!d.mirror) mir = 0; }
  ghostKey = '';
  sfx.ui();
}
function computeGhost() {
  if (!tool || mode !== 'build' || !ptr.inside || openModal()) return null;
  const hit = planeHit(hBuild * STEP);
  if (!hit) return null;
  const gx = gridX(hit[0]), gz = gridZ(hit[2]);
  if (!inGrid(gx, gz)) return null;
  let g = { type: tool, gx, gz, h: hBuild, r: rot, m: CATALOG[tool].mirror ? mir : 0 };
  const manual = manualRot && manualRot[0] === gx && manualRot[1] === gz;
  if (!manual) {
    const s = snap(layout.insts, tool, gx, gz, g.m);
    if (s) { g = { ...g, r: s.r, h: s.h, snapped: true }; }
  }
  if (sizes[tool] != null) g.s = sizes[tool];
  else if (CATALOG[tool].size?.def === 'auto') g.s = sizeOf({ ...g, s: null });
  return g;
}
function ghostState(g) {
  const it = instance(g);
  let why = '';
  if (!it.valid) { const low = [...it.cells.values()].some(c => c[0] < -0.05); why = low ? 'Too low — raise it with E' : 'Off the edge of the table'; }
  else if (layout.insts.some(o => overlaps(it, o))) why = 'Bumps into another piece';
  return { it, ok: !why, why };
}
function updateGhost() {
  const g = computeGhost();
  footprint.clear(); dropLine.visible = false;
  if (!g) { ghost = null; if (ghostGroup) ghostGroup.visible = false; return; }
  const st = ghostState(g);
  ghost = { ...g, ok: st.ok, why: st.why };
  const key = `${g.type}|${sizeOf(g)}|${g.m}|${st.ok}|${g.r}`;
  if (key !== ghostKey) {
    if (ghostGroup) { scene.remove(ghostGroup); dispose(ghostGroup); }
    ghostGroup = pieceGroup(st.it, M, st.ok ? M.ghostOk : M.ghostBad);
    scene.add(ghostGroup); ghostKey = key;
  }
  ghostGroup.visible = true;
  ghostGroup.position.set(st.it.X.ox, st.it.X.oy, st.it.X.oz);
  for (const [, c] of st.it.cells) {
    const f = new THREE.Mesh(footGeo, st.ok ? footOk : footBad);
    f.position.set(cellX(c[2]), 0.05, cellZ(c[3])); footprint.add(f);
  }
  const top = st.it.X.oy;
  dropLine.geometry.setFromPoints([new THREE.Vector3(st.it.X.ox, 0.05, st.it.X.oz), new THREE.Vector3(st.it.X.ox, top - 1, st.it.X.oz)]);
  dropLine.computeLineDistances(); dropLine.visible = top > 2;
}
function primaryClick() {
  if (!tool) {                      // hand tool: pick a piece up to move it
    const i = pieceUnderMouse();
    if (i < 0) return;
    const p = pieces[i];
    snapshot(); pieces.splice(i, 1); syncMeshes();
    setTool(p.type); rot = p.r; mir = p.m; hBuild = p.h; if (p.s != null) sizes[p.type] = p.s;
    manualRot = [p.gx, p.gz];
    sfx.remove(); return;
  }
  if (!ghost) return;
  if (!ghost.ok) { sfx.error(); toast(ghost.why); return; }
  snapshot();
  const p = { type: ghost.type, gx: ghost.gx, gz: ghost.gz, h: ghost.h, r: ghost.r, m: ghost.m };
  if (CATALOG[p.type].size) p.s = sizeOf(ghost);
  pieces.push(p); syncMeshes(); saveLocal();
  sfx.place();
  // the next piece should start where this one ends
  const it = layout.insts[layout.insts.length - 1], outs = it.ports.filter(q => q.kind === 'out');
  if (outs.length) hBuild = clamp(outs[0].h, 0, MAXH);
  rot = p.r; manualRot = null;
  if (p.type === 'start' && tool === 'start') setTool('straight');
}
function removePiece(i) {
  snapshot(); pieces.splice(i, 1); syncMeshes(); saveLocal(); sfx.remove();
}

// ---------------------------------------------------------------- testing
function marbleKind(i) { return marbleFactory.kindFor(prefs.style, i); }
function startTest() {
  if (mode !== 'build') return;
  if (!pieces.some(p => p.type === 'start')) { toast('Put down a Start Gate first — it holds the marbles'); sfx.error(); return; }
  closeAllModals();
  mode = 'test'; runOver = false; runTime = 0;
  if (ghostGroup) ghostGroup.visible = false; footprint.clear(); dropLine.visible = false; hoverBox.visible = false;
  portMarkers.visible = false; room.grid.visible = false;
  sim = new Sim(RAPIER, layout, { count: prefs.count, kind: marbleKind });
  simWall = performance.now();
  simMarbles.clear();
  document.body.classList.add('testing');
  updateTestHud(); updateCounts();
  sfx.clack(0, 1);
}
function stopTest() {
  if (mode !== 'test') return;
  mode = 'build';
  clearSimMarbles(simMarbles);
  sim.free(); sim = null;
  portMarkers.visible = true; room.grid.visible = true;
  document.body.classList.remove('testing');
  $('#result').classList.remove('on');
  rolling([]); motorOn(false);
  layout.insts.forEach(resetMoving);
  magRoot.children.forEach(g => g.children.forEach((m, i) => (m.visible = true)));
  sfx.ui();
}
function clearSimMarbles(map) { for (const [, g] of map) scene.remove(g); map.clear(); }
function resetMoving(it) {
  const g = meshForInst(it); if (!g) return;
  if (g.userData.blade) g.userData.blade.rotation.y = Math.PI - it.loc.beh.ang * Math.PI / 180;
}
function meshForInst(it) { for (const g of piecesRoot.children) if (g.userData.inst === it) return g; return null; }
function clickMarble() {
  if (!sim) return;
  ray.setFromCamera(mouse, camera);
  let best = null, bd = 4;
  for (const [id, g] of simMarbles) { const d = ray.ray.distanceToPoint(g.position); if (d < bd) { bd = d; best = id; } }
  if (best) { prefs.follow = true; followId = best; updateTestHud(); sfx.ui(); }
}
let followId = null;

// drive one sim (the real test, or the title-screen demo) and draw its marbles
const tmpV = new THREE.Vector3();
function driveSim(S, map, dt, insts, withSound) {
  S.step(dt);
  for (const m of S.marbles) {
    let g = map.get(m.id);
    if (m.state === 'gone') { if (g) { scene.remove(g); map.delete(m.id); } continue; }
    if (!g) { g = marbleFactory.make(prefs.style, m.idx); map.set(m.id, g); scene.add(g); }
    const t = m.body.translation(), q = m.body.rotation();
    g.position.set(t.x, t.y, t.z); g.quaternion.set(q.x, q.y, q.z, q.w);
  }
  // moving parts
  for (const sw of S.switches) { const g = meshForInst(insts[sw.ii]); if (g?.userData.blade) g.userData.blade.rotation.y = (sw.ang - sw.X.angle) / sw.X.m; }
  for (const L of S.lifts) { const g = meshForInst(insts[L.ii]); if (g?.userData.screw) g.userData.screw.rotation.y = -L.angle; }
  for (const st of S.starts) { const mg = magRoot.children.find(x => x.userData.ii === st.ii); if (mg) mg.children.forEach((m, i) => (m.visible = i < Math.min(8, st.left))); }
  // sound
  const evs = S.events.splice(0);
  if (!withSound) return;
  const camP = camera.position;
  const toCam = p => { tmpV.set(p[0], p[1], p[2]).project(camera); const d = camP.distanceTo(tmpV.set(p[0], p[1], p[2])); return { pan: clamp(tmpV.set(p[0], p[1], p[2]).project(camera).x * 0.8, -0.9, 0.9), near: clamp(70 / (40 + d), 0.05, 1.3) }; };
  for (const e of evs) {
    const { pan, near } = toCam(e.pos);
    if (e.type === 'hit') sfx.hit(e.mat, e.s, pan, near, e.kind);
    else if (e.type === 'note') sfx.note(e.k, e.v, pan, near);
    else if (e.type === 'switch') sfx.clack(pan, near);
    else if (e.type === 'release') sfx.tick(pan, near);
    else if (e.type === 'finish') { sfx.chime(e.n - 1, pan); }
    else if (e.type === 'liftin' || e.type === 'liftout') sfx.tick(pan, near * 0.7);
  }
  const list = [];
  for (const m of S.marbles) {
    if (m.state === 'gone' || m.state === 'lift' || !m.mat) continue;
    const { pan, near } = toCam(S.pos(m));
    list.push({ speed: m.speed, mat: m.mat, pan, near, steel: m.kind === 'steel', loud: m.speed * near });
  }
  list.sort((a, b) => b.loud - a.loud);
  rolling(list);
  motorOn(S.lifts.length > 0, 1);
}

// ---------------------------------------------------------------- HUD
function updateCounts() {
  const n = pieces.length, starts = pieces.filter(p => p.type === 'start').length;
  $('#count').textContent = `${n} piece${n === 1 ? '' : 's'}`;
  $('#mcount').textContent = prefs.count;
  $('#mstyle').textContent = MARBLE_STYLES.find(s => s.id === prefs.style)?.name || '';
}
function updateTestHud() {
  $('#bFollow').classList.toggle('on', !!prefs.follow);
  $('#bSlow').classList.toggle('on', !!prefs.slow);
  savePrefs();
}
function fmtT(t) { const m = Math.floor(t / 60), s = t - m * 60; return m ? `${m}:${s.toFixed(1).padStart(4, '0')}` : `${s.toFixed(1)} s`; }
function renderStats() {
  if (!sim) return;
  const s = sim.stats;
  $('#tTime').textContent = fmtT(runTime);
  $('#tFin').textContent = `${s.finished} / ${s.total}`;
  $('#tLost').textContent = s.lost;
  $('#tStuck').textContent = s.stuck;
  const rolling = sim.marbles.filter(m => m.state === 'roll' || m.state === 'lift').length;
  $('#tRoll').textContent = rolling;
  if (sim.done && !runOver && sim.stats.released > 0) {
    runOver = true;
    const all = s.finished === s.total && s.total > 0;
    $('#rTitle').textContent = all ? 'Perfect run!' : s.finished ? 'Run complete' : 'No marbles made it';
    $('#rText').innerHTML = `${s.finished} of ${s.total} marble${s.total === 1 ? '' : 's'} reached a finish cup${s.lost ? ` · ${s.lost} fell off` : ''}${s.stuck ? ` · ${s.stuck} got stuck` : ''}<br>Time: <b>${fmtT(runTime)}</b>`;
    $('#result').classList.add('on');
    if (all) sfx.fanfare();
  }
}

let toastT = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); toastT = 2.6; }
function infoPanel() {
  const el = $('#info');
  if (mode !== 'build') return;
  if (!tool) { el.innerHTML = `<b>Hand</b><span>Click a piece to pick it up and move it · right-click to delete</span>`; return; }
  const d = CATALOG[tool], g = ghost;
  const size = d.size ? `<span class="kv">${d.size.label}: <b>${g ? sizeOf(g) : sizes[tool] ?? d.size.def}${d.size.label === 'height' ? ` (${((g ? sizeOf(g) : 0) * STEP).toFixed(1)} cm)` : ''}</b> <kbd>[</kbd><kbd>]</kbd></span>` : '';
  const h = g ? g.h : hBuild;
  el.innerHTML = `<b>${d.name}</b><span>${d.blurb}</span>
    <div class="row"><span class="kv">height: <b>${(h * STEP).toFixed(1)} cm</b> <kbd>Q</kbd><kbd>E</kbd></span>${size}
    <span class="kv"><kbd>R</kbd> turn${d.mirror ? ' · <kbd>M</kbd> mirror' : ''}</span></div>
    ${g && g.snapped && g.ok ? '<div class="good">● Lines up with the track</div>' : ''}${g && !g.ok ? `<div class="bad">✕ ${g.why}</div>` : ''}`;
}

// ---------------------------------------------------------------- modals: builds, help, sound
const modals = ['#builds', '#help', '#sound'];
const openModal = () => modals.find(m => $(m).classList.contains('on'));
function closeAllModals() { modals.forEach(m => $(m).classList.remove('on')); }
function closeModals(k) { if (k === 'escape' && openModal()) { closeAllModals(); return true; } return false; }
function toggleHelp() { const on = !$('#help').classList.contains('on'); closeAllModals(); $('#help').classList.toggle('on', on); sfx.ui(); }
function showBuilds() {
  closeAllModals();
  const list = $('#buildList'); list.innerHTML = '';
  const mk = (name, sub, onLoad, onDel) => {
    const row = document.createElement('div'); row.className = 'brow';
    row.innerHTML = `<div><b></b><small></small></div><span></span>`;
    row.querySelector('b').textContent = name; row.querySelector('small').textContent = sub;
    const load = document.createElement('button'); load.textContent = 'Load'; load.onclick = onLoad; row.querySelector('span').append(load);
    if (onDel) { const del = document.createElement('button'); del.textContent = '✕'; del.className = 'ghost'; del.onclick = onDel; row.querySelector('span').append(del); }
    list.append(row);
  };
  const b = builds();
  if (!b.length) list.insertAdjacentHTML('beforeend', '<p class="muted">No saved builds yet — name this one and press Save.</p>');
  b.forEach((x, i) => mk(x.name, `${x.pieces.length} pieces · ${new Date(x.date).toLocaleDateString()}`, () => loadPieces(x.pieces, x.name), () => { const all = builds(); all.splice(i, 1); setBuilds(all); showBuilds(); }));
  list.insertAdjacentHTML('beforeend', '<h4>Example runs</h4>');
  DEMOS.forEach(d => mk(d.name, d.blurb, () => loadPieces(d.pieces, d.name)));
  $('#builds').classList.add('on');
  setTimeout(() => $('#bname').focus(), 30);
}
function loadPieces(p, name) {
  if (mode === 'test') stopTest();
  snapshot(); pieces = JSON.parse(JSON.stringify(p)); syncMeshes(); saveLocal(); closeAllModals();
  frameLayout(); toast(`Loaded “${name}” — press Space to test it`); sfx.place();
}
function frameLayout() {
  if (!layout.insts.length) { Object.assign(cam, { tx: 0, ty: 6, tz: 6, dist: 175 }); return; }
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y1 = 0;
  for (const it of layout.insts) for (const [, c] of it.cells) { x0 = Math.min(x0, cellX(c[2])); x1 = Math.max(x1, cellX(c[2])); z0 = Math.min(z0, cellZ(c[3])); z1 = Math.max(z1, cellZ(c[3])); y1 = Math.max(y1, c[1]); }
  Object.assign(cam, { tx: (x0 + x1) / 2, ty: y1 * 0.35, tz: (z0 + z1) / 2, dist: clamp(Math.max(x1 - x0, z1 - z0, y1 * 1.5) * 1.6 + 50, 60, 320) });
}

// ---------------------------------------------------------------- title screen
function titleDemo() {
  const demo = DEMOS.find(d => d.id === 'machine') || DEMOS[0];
  pieces = JSON.parse(JSON.stringify(demo.pieces)); syncMeshes();
  titleSim = new Sim(RAPIER, layout, { count: 8, kind: i => marbleFactory.kindFor('mixed', i), interval: 1.1 });
  frameLayout(); cam.dist *= 0.95; Object.assign(camNow, cam);
}
const titleMarbles = new Map();
function enterBuild(fresh = false) {
  if (mode !== 'title') return;
  initAudio(); startMusic(); sfx.ui();
  $('#title').classList.remove('on'); document.body.classList.remove('intitle');
  if (titleSim) { clearSimMarbles(titleMarbles); titleSim.free(); titleSim = null; }
  layout.insts.forEach(resetMoving);
  mode = 'build';
  pieces = fresh ? [] : (loadLocal() || []);
  undoStack = []; redoStack = [];
  syncMeshes(); frameLayout();
  if (!pieces.length) { setTool('start'); toast('Start with a Start Gate — click on the table to put it down'); }
}

// ---------------------------------------------------------------- piece thumbnails for the palette
function thumbnails() {
  const tr = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  tr.setSize(150, 110); tr.outputColorSpace = THREE.SRGBColorSpace; tr.toneMapping = THREE.ACESFilmicToneMapping;
  const ts = new THREE.Scene(); ts.environment = scene.environment;
  ts.add(new THREE.HemisphereLight(0xffffff, 0x665544, 1.2));
  const dl = new THREE.DirectionalLight(0xffffff, 2.2); dl.position.set(-40, 80, 50); ts.add(dl);
  const tc = new THREE.PerspectiveCamera(30, 150 / 110, 1, 1000);
  const out = {};
  for (const t of ORDER) {
    const it = instance({ type: t, gx: GX / 2, gz: GZ / 2, h: t === 'lift' ? 2 : 40, r: 0, m: 0, s: t === 'drop' ? 30 : t === 'lift' ? 26 : undefined });
    const g = pieceGroup(it, M);
    const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3()).length();
    ts.add(g);
    tc.position.set(c.x + sz * 0.75, c.y + sz * 0.62, c.z + sz * 1.05); tc.lookAt(c);
    tr.render(ts, tc);
    out[t] = tr.domElement.toDataURL();
    ts.remove(g); dispose(g);
  }
  tr.dispose();
  return out;
}
function buildPalette() {
  const th = thumbnails(), pal = $('#palette');
  ORDER.forEach((t, i) => {
    const d = CATALOG[t], c = document.createElement('button');
    c.className = 'card'; c.dataset.t = t; c.title = d.blurb;
    c.innerHTML = `<img src="${th[t]}" alt=""><span>${d.name}</span><i>${i < 10 ? (i + 1) % 10 : i === 10 ? '−' : i === 11 ? '=' : ''}</i>`;
    c.onclick = () => { initAudio(); setTool(t); };
    pal.append(c);
  });
}

// ---------------------------------------------------------------- buttons
function wire() {
  $('#bTest').onclick = () => { initAudio(); mode === 'test' ? stopTest() : startTest(); };
  $('#bUndo').onclick = () => undo(); $('#bRedo').onclick = () => redo();
  $('#bClear').onclick = () => { if (!pieces.length) return; if (confirm('Clear the whole table? (You can still Undo.)')) { snapshot(); pieces = []; syncMeshes(); saveLocal(); sfx.remove(); setTool('start'); } };
  $('#bBuilds').onclick = () => { sfx.ui(); showBuilds(); };
  $('#bHelp').onclick = () => toggleHelp();
  $('#bSound').onclick = () => { const on = !$('#sound').classList.contains('on'); closeAllModals(); $('#sound').classList.toggle('on', on); sfx.ui(); };
  $('#hand').onclick = () => setTool(null);
  $('#bView').onclick = () => { frameLayout(); sfx.ui(); };
  $('#bSave').onclick = () => {
    const name = $('#bname').value.trim() || `My run ${builds().length + 1}`;
    if (!pieces.length) return toast('Build something first!');
    const all = builds(), ex = all.findIndex(b => b.name === name);
    const rec = { name, pieces: JSON.parse(JSON.stringify(pieces)), date: Date.now() };
    if (ex >= 0) all[ex] = rec; else all.unshift(rec);
    setBuilds(all); $('#bname').value = ''; showBuilds(); toast(`Saved “${name}”`); sfx.place();
  };
  document.querySelectorAll('.close').forEach(b => b.onclick = () => { closeAllModals(); sfx.ui(); });
  $('#bFollow').onclick = () => { prefs.follow = !prefs.follow; updateTestHud(); sfx.ui(); };
  $('#bSlow').onclick = () => { prefs.slow = !prefs.slow; updateTestHud(); sfx.ui(); };
  $('#bAgain').onclick = () => { stopTest(); startTest(); };
  $('#bBack').onclick = () => stopTest();
  $('#mMinus').onclick = () => { prefs.count = clamp(prefs.count - 1, 1, 30); savePrefs(); updateCounts(); rebuildMagazines(); sfx.tick(0); };
  $('#mPlus').onclick = () => { prefs.count = clamp(prefs.count + 1, 1, 30); savePrefs(); updateCounts(); rebuildMagazines(); sfx.tick(0); };
  $('#mStyle').onclick = () => { const i = MARBLE_STYLES.findIndex(s => s.id === prefs.style); prefs.style = MARBLE_STYLES[(i + 1) % MARBLE_STYLES.length].id; savePrefs(); updateCounts(); rebuildMagazines(); sfx.tick(0); };
  // sound panel
  const vm = $('#vMusic'), vs = $('#vSfx'), mu = $('#vMute');
  vm.value = audioSettings.music; vs.value = audioSettings.sfx; mu.checked = audioSettings.muted;
  vm.oninput = () => { audioSettings.music = +vm.value; applyVolumes(); };
  vs.oninput = () => { audioSettings.sfx = +vs.value; applyVolumes(); };
  mu.onchange = () => { audioSettings.muted = mu.checked; applyVolumes(); };
  // title
  $('#tPlay').onclick = () => enterBuild(false);
  $('#tNew').onclick = () => { enterBuild(true); };
  $('#tDemo').onclick = () => { enterBuild(false); showBuilds(); };
  $('#tHelp').onclick = () => { enterBuild(false); toggleHelp(); };
  const hasSave = (loadLocal() || []).length > 0;
  $('#tPlay').textContent = hasSave ? 'Keep building' : 'Start building';
  $('#tNew').style.display = hasSave ? '' : 'none';
}

// ---------------------------------------------------------------- main loop
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
let last = performance.now(), titleT = 0, fpsN = 0, fpsAcc = 0, simWall = 0;
const fpsEl = Q.has('fps') ? Object.assign(document.body.appendChild(document.createElement('div')), { style: 'position:fixed;left:10px;top:10px;z-index:9;font:12px monospace;color:#9f9;background:#000a;padding:3px 6px;border-radius:4px' }) : null;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  // keyboard panning
  const sp = cam.dist * 0.9 * dt;
  if (mode !== 'title' && !openModal()) {
    if (keys.has('w') || keys.has('arrowup')) pan(0, sp);
    if (keys.has('s') || keys.has('arrowdown')) pan(0, -sp);
    if (keys.has('a') || keys.has('arrowleft')) pan(-sp, 0);
    if (keys.has('d') || keys.has('arrowright')) pan(sp, 0);
  }
  if (mode === 'icon') { updateCamera(1); camera.updateProjectionMatrix(); renderer.render(scene, camera); requestAnimationFrame(frame); return; }
  if (mode === 'title') {
    titleT += dt; cam.yaw += dt * 0.06;
    if (titleSim) { driveSim(titleSim, titleMarbles, dt, layout.insts, false); if (titleSim.t > 70) { clearSimMarbles(titleMarbles); titleSim.free(); titleSim = new Sim(RAPIER, layout, { count: 8, kind: i => marbleFactory.kindFor('mixed', i), interval: 1.1 }); } }
  }
  if (mode === 'build') {
    updateGhost();
    // hover highlight for deleting / picking up
    const i = ptr.inside && !openModal() && (!tool || keys.has('x')) ? pieceUnderMouse() : -1;
    const g = i >= 0 ? piecesRoot.children.find(c => c.userData.index === i) : null;
    if (g) { hoverBox.box.setFromObject(g); hoverBox.visible = true; } else hoverBox.visible = false;
    for (const a of portMarkers.children) { a.userData.phase += dt * 4; a.position.y += Math.sin(a.userData.phase) * 0.01; a.material.opacity = 0.55 + Math.sin(a.userData.phase) * 0.3; }
    infoPanel();
  }
  if (mode === 'test' && sim) {
    const k = prefs.slow ? 0.25 : 1;
    driveSim(sim, simMarbles, dt * k, layout.insts, true);
    if (!sim.done) runTime = sim.t;
    renderStats();
    if (prefs.follow) {
      let m = sim.marbles.find(x => x.id === followId && (x.state === 'roll' || x.state === 'lift'));
      if (!m) { const live = sim.marbles.filter(x => x.state === 'roll' || x.state === 'lift'); m = live[live.length - 1]; followId = m?.id; }
      if (m) { const p = sim.pos(m); cam.tx += (p[0] - cam.tx) * 0.12; cam.ty += (p[1] - cam.ty) * 0.12; cam.tz += (p[2] - cam.tz) * 0.12; cam.dist += (Math.min(cam.dist, 70) - cam.dist) * 0.03; }
    }
  }
  if (fpsEl) { fpsN++; fpsAcc += dt; if (fpsAcc > 0.5) { fpsEl.textContent = `${(fpsN / fpsAcc).toFixed(0)} fps · sim ${sim ? (sim.t / Math.max(0.001, (now - simWall) / 1000)).toFixed(2) + '× real time' : '—'}`; fpsN = 0; fpsAcc = 0; } }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('#toast').classList.remove('on'); }
  updateCamera(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- boot
await RAPIER.init();
resize();
buildPalette();
wire();
setTool('straight');
if (Q.has('build')) {
  mode = 'title'; enterBuild(false);
  if (Q.get('demo')) { const d = DEMOS.find(x => x.id === Q.get('demo')); if (d) { pieces = JSON.parse(JSON.stringify(d.pieces)); syncMeshes(); frameLayout(); } }
  if (Q.has('test')) setTimeout(() => { startTest(); if (Q.has('follow')) { prefs.follow = true; cam.dist = 30; updateTestHud(); } }, 300);
} else if (Q.has('marbles')) {
  // dev: every marble style lined up on the table
  mode = 'icon'; document.body.classList.remove('intitle'); document.body.classList.add('icon');
  ['cats', 'clear', 'swirl', 'steel', 'cats', 'clear'].forEach((st, i) => { const m = marbleFactory.make(st, i); m.position.set(-5 + i * 2, MR, 0); scene.add(m); });
  Object.assign(cam, { tx: 0, ty: 0.8, tz: 0, yaw: 0.3, pitch: 0.35, dist: 14 });
} else if (Q.has('icon')) {
  // app icon: a close-up of glass marbles on a wooden curve with the vortex funnel behind
  mode = 'icon';
  document.body.classList.remove('intitle'); document.body.classList.add('icon'); document.documentElement.style.background = 'transparent';
  pieces = [{ type: 'straight', gx: 11, gz: 9, h: 24, r: 0, m: 0, s: 1 }, { type: 'curve', gx: 12, gz: 9, h: 23, r: 0, m: 1, s: 1 }, { type: 'funnel', gx: 12, gz: 7, h: 30, r: 3, m: 0 }, { type: 'xylo', gx: 9, gz: 9, h: 30, r: 0, m: 0 }];
  syncMeshes(); portMarkers.visible = false; room.grid.visible = false;
  const it = layout.insts[1], path = it.paths[0];
  [[0.12, 'clear', 0], [0.5, 'swirl', 2], [0.88, 'cats', 0]].forEach(([u, st, i]) => {
    const k = Math.round(u * (path.pts.length - 1)), p = path.pts[k], b = path.B[k];
    const m = marbleFactory.make(st, i); m.position.set(p[0] + b[0] * 0.8, p[1] + b[1] * 0.8, p[2] + b[2] * 0.8); m.rotation.set(0.4 * i, 1.2 * i, 0.3); scene.add(m);
  });
  const c = path.pts[Math.round(path.pts.length / 2)];
  Object.assign(cam, { tx: c[0] - 0.3, ty: c[1] + 0.3, tz: c[2] - 0.3, yaw: 0.9, pitch: 0.95, dist: 13 });
  camera.fov = 34;
} else {
  titleDemo();
  $('#title').classList.add('on'); document.body.classList.add('intitle');
}
if (Q.has('cam')) { const [yaw, pitch, dist, tx, ty, tz] = Q.get('cam').split(',').map(Number); Object.assign(cam, { yaw, pitch, dist, ...(tx != null && !isNaN(tx) ? { tx, ty, tz } : {}) }); Object.assign(camNow, cam); }
Object.assign(camNow, cam);
window.__mrs = { screenOf(x, y, z) { const v = new THREE.Vector3(x, y, z).project(camera), r = canvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, cellX, cellZ, get ghost() { return ghost; }, get sim() { return sim; }, get layout() { return layout; }, get pieces() { return pieces; }, startTest, stopTest, cam, setTool, get mode() { return mode; } };
document.body.classList.add('ready');
requestAnimationFrame(frame);
