// LEAVES-rolling — roll for a tree, plant it in the garden, let it grow leaves, shake them down,
// rake them up, sell them, and spend the money on upgrades and more rolls.
import * as THREE from 'three';
import { createWorld, YARD } from './world.js';
import { Tree, WIND, tileImage, rng } from './tree.js';
import { Fallen } from './leaves.js';
import * as D from './data.js';
import * as SND from './audio.js';

const Q = new URLSearchParams(location.search);
const FRESH = Q.has('fresh'), MANUAL = Q.has('manual');
const $ = id => document.getElementById(id);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const fmt$ = n => '$' + (n < 1e4 ? Math.floor(n).toLocaleString('en-US') : n < 1e6 ? (n / 1e3).toFixed(n < 1e5 ? 1 : 0) + 'K' : n < 1e9 ? (n / 1e6).toFixed(2) + 'M' : (n / 1e9).toFixed(2) + 'B');

// ---------- save ----------
const KEY = 'leavesrolling.save.v1';
const save = (() => { if (FRESH) return {}; try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
save.money ??= 40; save.rolls ??= 0; save.upg ??= {}; save.trees ??= []; save.tray ??= []; save.bag ??= { n: 0, v: 0 };
save.fallen ??= []; save.book ??= {}; save.stats ??= { leaves: 0, earned: 0, rolled: 0, shakes: 0 };
save.music ??= 0.6; save.sfx ??= 1; save.quality ??= 2; save.fast ??= false;
for (const u of D.UPGRADES) save.upg[u.id] ??= 0;
const L = id => save.upg[id];

// ---------- world ----------
const W = createWorld($('gl'), save.quality, p => { $('loadbar').style.width = (p * 100).toFixed(0) + '%'; });
const { scene, camera, renderer } = W;
const fallen = new Fallen(scene);
const trees = [];
const soilTex = (() => { const t = new THREE.TextureLoader().load('assets/tex/forest_ground_04_diff.jpg'); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })();
const soilAlpha = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 10, 64, 64, 64); gr.addColorStop(0, '#fff'); gr.addColorStop(0.6, '#ddd'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
const soilMat = new THREE.MeshStandardMaterial({ map: soilTex, alphaMap: soilAlpha, transparent: true, depthWrite: false, roughness: 1, color: 0xb8a890, polygonOffset: true, polygonOffsetFactor: -2 });
function addTree(o) {
  const t = new Tree(scene, o);
  t.soil = new THREE.Mesh(new THREE.CircleGeometry(1.0, 40).rotateX(-Math.PI / 2), soilMat);
  t.soil.position.set(t.x, 0.09, t.z); t.soil.receiveShadow = true; t.soil.renderOrder = 2; scene.add(t.soil);
  t.shakeCd = 0;
  trees.push(t); return t;
}
function removeTree(t) { t.dispose(scene); scene.remove(t.soil); trees.splice(trees.indexOf(t), 1); }
const speed = () => D.growthSpeed(L('fert'));
const maxTrees = () => 3 + L('yard');
const colorsOf = (sp, variant) => (D.variantById(variant).colors || D.speciesById(sp).colors).map(c => new THREE.Color(c));
const leafPrice = info => D.leafValue(info.sp, info.variant, L('polish'));

// ---------- state ----------
const G = {
  state: 'loading', t: 0, tool: 'rake', placing: null, ghost: null,
  yaw: 0.6, pitch: 0.42, dist: 16, target: new THREE.Vector3(0, 1.4, 0), yawV: 0,
  mouse: new THREE.Vector2(), mx: 0, my: 0, down: false, raking: false, orbiting: false, lastRake: null,
  hover: null, saveT: 0, breezeT: 0, blowerT: 0, gust: 0, rolling: null,
};
const keys = new Set();

// ---------- camera ----------
function updateCamera(dt) {
  const k = (keys.has('KeyQ') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyE') || keys.has('ArrowRight') ? 1 : 0);
  G.yaw += k * 1.3 * dt;
  if (G.state === 'title') G.yaw += dt * 0.05;
  G.pitch = clamp(G.pitch + ((keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0)) * 0.8 * dt, 0.1, 1.25);
  // WASD walks the point you're looking at round the garden
  const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0), s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  if (f || s) {
    const fx = -Math.sin(G.yaw), fz = -Math.cos(G.yaw), v = 6 * dt;
    G.target.x += (fx * f - fz * s) * v; G.target.z += (fz * f + fx * s) * v;
    const r = Math.hypot(G.target.x, G.target.z); if (r > 8) { G.target.x *= 8 / r; G.target.z *= 8 / r; }
  }
  const d = G.dist;
  camera.position.set(G.target.x + Math.sin(G.yaw) * Math.cos(G.pitch) * d, G.target.y + Math.sin(G.pitch) * d, G.target.z + Math.cos(G.yaw) * Math.cos(G.pitch) * d);
  camera.lookAt(G.target);
}

// ---------- input ----------
const ray = new THREE.Raycaster(), groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitP = new THREE.Vector3();
function pick(e) {
  G.mx = e.clientX; G.my = e.clientY;
  G.mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(G.mouse, camera);
}
function treeUnder() {
  let best = null, bt = 1e9;
  for (const t of trees) { const d = t.hit(ray.ray); if (d !== null && d < bt) { bt = d; best = t; } }
  return best;
}
function groundUnder() { return ray.ray.intersectPlane(groundPlane, hitP) ? hitP.clone() : null; }
function crateUnder() {
  if (!W.crate) return false;
  const c = W.crate.position, p = new THREE.Vector3(); ray.ray.closestPointToPoint(new THREE.Vector3(c.x, 0.4, c.z), p);
  return p.distanceTo(new THREE.Vector3(c.x, 0.4, c.z)) < 0.7;
}
const canvas = $('gl');
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  if (G.state !== 'play') return;
  pick(e); canvas.setPointerCapture(e.pointerId);
  if (e.button === 2 || e.button === 1 || e.altKey) { G.orbiting = true; return; }
  G.down = true;
  if (G.placing) { tryPlant(); return; }
  if (crateUnder()) { sellAll(); return; }
  const t = treeUnder();
  if (t) { if (G.tool === 'dig') digUp(t); else shakeTree(t); G.down = false; return; }
  const g = groundUnder();
  if (!g || Math.hypot(g.x, g.z) > 13) { G.orbiting = true; G.down = false; return; }   // grabbed the sky: turn the view instead
  G.raking = G.tool === 'rake'; G.lastRake = null;
});
addEventListener('pointerup', () => { G.down = false; G.raking = false; G.orbiting = false; });
canvas.addEventListener('pointermove', e => {
  const dx = e.clientX - G.mx, dy = e.clientY - G.my;
  pick(e);
  if (G.orbiting) { G.yaw -= dx * 0.005; G.pitch = clamp(G.pitch + dy * 0.004, 0.1, 1.25); }
});
canvas.addEventListener('wheel', e => { G.dist = clamp(G.dist * Math.exp(e.deltaY * 0.0012), 4, 20); e.preventDefault(); }, { passive: false });
addEventListener('keydown', e => {
  if (e.metaKey) return;
  if (G.state === 'title') { start(); return; }
  if (e.code === 'KeyP' || (e.code === 'Escape' && !G.placing && !G.rolling)) { togglePause(); return; }
  if (G.state !== 'play') return;
  if (G.rolling) { if (e.code === 'Space' || e.code === 'Enter') skipRoll(); return; }
  keys.add(e.code);
  if (e.code === 'Escape') cancelPlace();
  if (e.code === 'KeyR' && !e.repeat) doRoll();
  if (e.code === 'KeyU') toggleSide('upgp');
  if (e.code === 'KeyB') toggleSide('bookp');
  if (e.code === 'Digit1') setTool('rake');
  if (e.code === 'Digit2') setTool('dig');
  if (e.code === 'KeyM') { save.music = save.music > 0 ? 0 : 0.6; SND.setMusic(save.music); syncSettings(); }
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

// ---------- shaking and raking ----------
function shakeTree(t) {
  if (t.shakeCd > 0) return;
  t.shakeCd = 0.45; t.shake = 1;
  save.stats.shakes++;
  const pan = clamp((t.x - camera.position.x) * 0.05, -0.6, 0.6);
  SND.shake(0.6 + t.scale * 0.6, pan);
  const dropped = t.release(1);
  dropSprigs(t, dropped);
  if (t.growth < 0.15) toast('Still a sapling — let it grow first');
  else if (!dropped.length && t.capacity()) toast('Nothing ripe yet — the leaves are still growing');
}
const tmpV = new THREE.Vector3();
function dropSprigs(t, idx) {
  const cols = t.cols;
  for (const i of idx) {
    t.sprigWorld(i, tmpV);
    for (let k = 0; k < D.LEAVES_PER_SPRIG; k++) fallen.spawn(tmpV.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.5)), t.spId, t.variant, cols);
  }
}
fallen.onLand = (x, z) => SND.leafLand(clamp((x - camera.position.x) * 0.04, -0.6, 0.6));
function rakeAt(p, dt) {
  const r = D.rakeRadius(L('rake'));
  const moved = G.lastRake ? p.distanceTo(G.lastRake) / Math.max(dt, 1e-3) : 0;
  G.lastRake = p.clone();
  SND.rake(moved);
  const got = fallen.rake(p.x, p.z, r, 0.5);
  if (got.length) {
    let v = 0; for (const g of got) v += leafPrice(g);
    save.bag.n += got.length; save.bag.v += v; save.stats.leaves += got.length;
    SND.collect(got.length);
    floatText(`+${got.length} leaf${got.length > 1 ? 's' : ''}`, G.mx, G.my - 20);
  }
}
function sellAll() {
  if (save.bag.n <= 0) { SND.nope(); toast('Your bag is empty — rake up some leaves first'); return; }
  const v = save.bag.v;
  save.money += v; save.stats.earned += v; save.bag = { n: 0, v: 0 };
  SND.sell(v);
  const r = $('sell').getBoundingClientRect();
  floatText('+' + fmt$(v), r.left + r.width / 2 - 30, r.top - 6, 'money');
  writeSave();
}
$('sell').addEventListener('click', sellAll);

// ---------- planting ----------
const ghost = new THREE.Group(); scene.add(ghost); ghost.visible = false;
const ghostRing = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.05, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x9cff6a, transparent: true, opacity: 0.85, depthWrite: false }));
ghostRing.position.y = 0.1; ghost.add(ghostRing);
const ghostSoil = new THREE.Mesh(new THREE.CircleGeometry(1.0, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: soilTex, alphaMap: soilAlpha, transparent: true, opacity: 0.55, depthWrite: false }));
ghostSoil.position.y = 0.09; ghost.add(ghostSoil);
const rakeRing = new THREE.Mesh(new THREE.RingGeometry(0.96, 1.0, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false }));
rakeRing.position.y = 0.12; scene.add(rakeRing);
function placeOk(p) {
  if (!p || Math.hypot(p.x, p.z) > YARD) return 'Too far out — plant inside the lawn';
  for (const t of trees) if (Math.hypot(t.x - p.x, t.z - p.z) < 3.0) return 'Too close to another tree';
  for (const pr of W.props) if (Math.hypot(pr.x - p.x, pr.z - p.z) < pr.r + 0.9) return 'Something is in the way';
  return null;
}
function beginPlace(i) {
  if (trees.length >= maxTrees()) { SND.nope(); toast(`Your yard is full (${trees.length}/${maxTrees()}) — buy Bigger Yard or dig a tree up`); return; }
  G.placing = { i }; setTool('rake'); renderTray(); hint();
}
function cancelPlace() { G.placing = null; ghost.visible = false; renderTray(); hint(); }
function tryPlant() {
  const p = groundUnder(), why = placeOk(p);
  if (why) { SND.nope(); toast(why); return; }
  const s = save.tray.splice(G.placing.i, 1)[0];
  addTree({ sp: s.sp, variant: s.variant, x: p.x, z: p.z, rot: Math.random() * 6.28, seed: s.seed || (Math.random() * 1e9 | 0), growth: 0 });
  SND.plant();
  G.placing = null; ghost.visible = false; G.down = false;
  renderTray(); hint(); writeSave();
}
function digUp(t) {
  if (!confirm(`Dig up the ${t.sp.name}? It goes back to your tray as a sapling (it will have to grow again).`)) return;
  save.tray.push({ sp: t.spId, variant: t.variant, seed: t.seed });
  // whatever was ripe drops as it comes out
  dropSprigs(t, t.release(1));
  removeTree(t); SND.digUp(); renderTray(); writeSave();
}
const SAP_REFUND = [12, 35, 90, 260, 900, 3800, 20000];
function compost(i) {
  const s = save.tray[i], sp = D.speciesById(s.sp), v = Math.round(SAP_REFUND[sp.r] * D.variantById(s.variant).mult);
  if (!confirm(`Sell this ${D.variantById(s.variant).name} ${sp.name} sapling for ${fmt$(v)}?`)) return;
  save.tray.splice(i, 1); save.money += v; SND.sell(v); renderTray(); writeSave();
}

// ---------- rolling ----------
const rollPrice = () => D.rollCost(save.rolls, L('cheap'));
const cardHTML = r => {
  const sp = D.speciesById(r.sp), R = D.RARITIES[sp.r], V = D.variantById(r.variant);
  return `<div class="card" style="border-bottom-color:${R.color}"><img src="${leafIcon(r.sp, r.variant)}"><b>${sp.name}</b><div class="rr" style="color:${R.color === '#ffffff' ? '#777' : R.color}">${R.name}</div>${V.name ? `<div class="vv">${V.name.toUpperCase()}</div>` : ''}</div>`;
};
const iconCache = {};
function leafIcon(sp, variant = 'normal') {
  const k = sp + variant; if (iconCache[k]) return iconCache[k];
  const S = D.speciesById(sp), c = (D.variantById(variant).colors || S.colors)[0];
  return (iconCache[k] = tileImage(S.leaf, false, c, 128));
}
function doRoll() {
  if (G.rolling || G.state !== 'play') return;
  const cost = rollPrice();
  if (save.money < cost) { SND.nope(); toast(`A roll costs ${fmt$(cost)} — sell some leaves first`); return; }
  save.money -= cost; save.rolls++; save.stats.rolled++;
  cancelPlace();
  for (const p of ['upgp', 'bookp', 'odds']) $(p).classList.remove('show');
  const res = D.roll(L('luck')); res.seed = Math.random() * 1e9 | 0;
  // the reel: random fillers with the result at a fixed slot
  const N = 52, AT = 45, cards = [];
  for (let i = 0; i < N; i++) cards.push(i === AT ? res : D.roll(L('luck')));
  const strip = $('strip'); strip.innerHTML = cards.map(cardHTML).join('');
  $('result').classList.remove('show'); $('skip').style.display = '';
  $('reel').classList.add('show');
  const CW = 140, win = $('window').clientWidth;
  const endX = -(AT * CW + 65 - win / 2) + (Math.random() - 0.5) * 90;
  G.rolling = { res, t: 0, dur: save.fast ? 1.4 : 4.6, endX, lastCard: -1, done: false };
  strip.style.transform = 'translateX(0px)';
  updateRollUI(); writeSave();
}
function updateRoll(dt) {
  const R = G.rolling; if (!R || R.done) return;
  R.t += dt;
  const u = Math.min(1, R.t / R.dur), e = 1 - Math.pow(1 - u, 4);   // fast, then slowing to a crawl
  const x = R.endX * e;
  $('strip').style.transform = `translateX(${x}px)`;
  const card = Math.floor((-x + $('window').clientWidth / 2) / 140);
  if (card !== R.lastCard) { R.lastCard = card; SND.reelTick(card); }
  if (u >= 1) finishRoll();
}
function skipRoll() { if (G.rolling && !G.rolling.done) { G.rolling.t = G.rolling.dur; updateRoll(0); } }
function finishRoll() {
  const R = G.rolling; R.done = true;
  const sp = D.speciesById(R.res.sp), Rr = D.RARITIES[sp.r], V = D.variantById(R.res.variant);
  const isNew = !save.book[sp.id];
  save.book[sp.id] ??= {}; save.book[sp.id][V.id] = (save.book[sp.id][V.id] || 0) + 1;
  SND.reveal(sp.r, V.id);
  $('skip').style.display = 'none';
  $('rr').textContent = (V.name ? V.name + ' ' : '') + Rr.name; $('rr').style.color = Rr.color === '#ffffff' ? '#666' : Rr.color;
  $('rname').innerHTML = sp.name + (isNew ? '<span class="new">NEW</span>' : '');
  $('rlatin').textContent = sp.latin;
  const T = D.TIER[sp.r];
  $('rstats').innerHTML = `${fmt$(D.leafValue(sp.id, V.id, L('polish')))} a leaf · ${T.sprigs * D.LEAVES_PER_SPRIG} leaves when full grown<br>grows up in ${Math.round(T.grow / speed())} s · leaves regrow in ${Math.round(T.regrow / speed())} s`;
  $('plantnow').style.display = trees.length < maxTrees() ? '' : 'none';
  $('result').classList.add('show');
  save.tray.push(R.res);
  renderTray(); renderBook(); writeSave();
}
function closeRoll(plant) {
  $('reel').classList.remove('show');
  G.rolling = null;
  if (plant) beginPlace(save.tray.length - 1);
}
$('plantnow').addEventListener('click', () => closeRoll(true));
$('totray').addEventListener('click', () => closeRoll(false));
$('reel').addEventListener('pointerdown', e => { if (e.target.closest('#result')) return; if (G.rolling && !G.rolling.done) skipRoll(); });
$('roll').addEventListener('click', doRoll);
$('oddsbtn').addEventListener('click', () => { $('odds').classList.toggle('show'); renderOdds(); });
function renderOdds() {
  const o = D.odds(L('luck'));
  $('odds').innerHTML = D.RARITIES.map((r, i) => `<div><span style="color:${r.color === '#ffffff' ? '#777' : r.color};font-weight:700">${r.name}</span><span>${(o[i] * 100).toFixed(o[i] < 0.01 ? 3 : 1)}%</span></div>`).join('') +
    `<div style="margin-top:6px;color:#6d7762"><span>Autumn / Golden colour</span><span>${(D.VARIANTS[1].chance * (1 + L('luck') * 0.08) * 100).toFixed(0)}% / ${(D.VARIANTS[2].chance * (1 + L('luck') * 0.15) * 100).toFixed(1)}%</span></div>`;
}

// ---------- panels ----------
function toggleSide(id) { for (const p of ['upgp', 'bookp']) $(p).classList.toggle('show', p === id ? !$(p).classList.contains('show') : false); renderUpg(); renderBook(); }
$('upgbtn').addEventListener('click', () => toggleSide('upgp'));
$('bookbtn').addEventListener('click', () => toggleSide('bookp'));
$('pausebtn').addEventListener('click', togglePause);
function renderUpg() {
  if (!$('upgp').classList.contains('show')) return;
  $('upglist').innerHTML = D.UPGRADES.map(u => {
    const l = L(u.id), max = l >= u.max, c = D.upgradeCost(u, l);
    return `<div class="upg"><b>${u.name}<span class="lv">${l}/${u.max}</span></b><button data-u="${u.id}" ${max || save.money < c ? 'disabled' : ''}>${max ? 'MAX' : fmt$(c)}</button><div class="d">${u.desc}</div><div class="fx">${u.fx(l)}${max ? '' : ' → ' + u.fx(l + 1)}</div></div>`;
  }).join('');
}
$('upglist').addEventListener('click', e => {
  const b = e.target.closest('button[data-u]'); if (!b) return;
  const u = D.UPGRADES.find(x => x.id === b.dataset.u), l = L(u.id), c = D.upgradeCost(u, l);
  if (l >= u.max || save.money < c) { SND.nope(); return; }
  save.money -= c; save.upg[u.id]++; SND.buy();
  if (u.id === 'yard') toast(`Room for ${maxTrees()} trees now`);
  renderUpg(); updateRollUI(); writeSave();
});
function renderBook() {
  if (!$('bookp').classList.contains('show')) return;
  const found = D.SPECIES.filter(s => save.book[s.id]).length;
  $('bookn').textContent = `${found}/${D.SPECIES.length}`;
  $('booklist').innerHTML = D.SPECIES.map(s => {
    const b = save.book[s.id], R = D.RARITIES[s.r];
    if (!b) return `<div class="bk unk" style="border-top-color:${R.color}"><img src="${leafIcon(s.id)}"><b>???</b><i>${R.name}</i></div>`;
    const vs = ['autumn', 'golden'].filter(v => b[v]).map(v => D.variantById(v).name).join(' · ');
    return `<div class="bk" style="border-top-color:${R.color}"><img src="${leafIcon(s.id, b.golden ? 'golden' : 'normal')}"><b>${s.name}</b><i>${s.latin}</i><div class="vs">${R.name}${vs ? ' · ' + vs : ''} · rolled ${Object.values(b).reduce((a, c) => a + c, 0)}×</div></div>`;
  }).join('');
}
function renderTray() {
  $('traylist').innerHTML = save.tray.map((s, i) => {
    const sp = D.speciesById(s.sp), R = D.RARITIES[sp.r], V = D.variantById(s.variant);
    return `<div class="sap ${G.placing && G.placing.i === i ? 'sel' : ''}" data-i="${i}" style="border-bottom:3px solid ${R.color}" title="Click to plant"><span class="x" data-x="${i}" title="Sell sapling">✕</span><img src="${leafIcon(s.sp, s.variant)}">${V.name ? V.name + ' ' : ''}${sp.name}</div>`;
  }).join('');
  $('trayempty').style.display = save.tray.length ? 'none' : '';
}
$('traylist').addEventListener('click', e => {
  const x = e.target.closest('[data-x]'); if (x) { compost(+x.dataset.x); return; }
  const c = e.target.closest('.sap'); if (!c) return;
  if (G.placing && G.placing.i === +c.dataset.i) cancelPlace(); else beginPlace(+c.dataset.i);
});
function setTool(t) { G.tool = t; document.querySelectorAll('#toolbtns button').forEach(b => b.classList.toggle('on', b.dataset.tool === t)); hint(); }
document.querySelectorAll('#toolbtns button').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));
function hint() {
  $('hint').innerHTML = G.placing ? 'Click the lawn to plant it · <kbd>Esc</kbd> cancel'
    : G.tool === 'dig' ? 'Click a tree to dig it up (back to your tray)'
      : 'Click a tree to <b>shake</b> it · drag on the grass to <b>rake</b><br>Click the crate or <b>Sell</b> to cash in · right-drag / <kbd>Q</kbd><kbd>E</kbd> turn';
}
let toastT = 0;
function toast(s) { $('toast').textContent = s; $('toast').classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('show'), 2600); }
function floatText(s, x, y, cls = '') { const d = document.createElement('div'); d.className = 'float ' + cls; d.textContent = s; d.style.left = x + 'px'; d.style.top = y + 'px'; document.body.appendChild(d); setTimeout(() => d.remove(), 1400); }
function updateRollUI() {
  const c = rollPrice();
  $('rollcost').textContent = fmt$(c);
  $('roll').disabled = save.money < c;
}
function hud() {
  $('cash').textContent = fmt$(save.money);
  $('bagn').textContent = save.bag.n.toLocaleString('en-US');
  $('bagv').textContent = fmt$(save.bag.v);
  $('sell').disabled = save.bag.n <= 0;
  $('yardline').textContent = `Yard: ${trees.length}/${maxTrees()} trees · ${fallen.resting} leaves on the lawn`;
  updateRollUI();
  if (G.t % 0.5 < 0.02) renderUpg();
}
function tooltip() {
  const tip = $('tip');
  const t = G.state === 'play' && !G.rolling && !G.orbiting && !G.placing ? G.hover : null;
  if (!t) { tip.style.display = 'none'; return; }
  const R = D.RARITIES[t.sp.r], V = D.variantById(t.variant), ripe = t.ripeCount();
  tip.innerHTML = `<div class="r" style="color:${R.color === '#ffffff' ? '#666' : R.color}">${V.name ? V.name + ' · ' : ''}${R.name}</div><b>${t.sp.name}</b><br>` +
    (t.growth < 1 ? `Growing ${(t.growth * 100).toFixed(0)}%<div class="bar"><div style="width:${t.growth * 100}%"></div></div>` : 'Full grown<br>') +
    `${ripe} ripe sprig${ripe === 1 ? '' : 's'} (${ripe * D.LEAVES_PER_SPRIG} leaves) · ${fmt$(D.leafValue(t.spId, t.variant, L('polish')))} each<br><span style="color:#6d7762">${G.tool === 'dig' ? 'click to dig up' : 'click to shake'}</span>`;
  tip.style.display = 'block';
  tip.style.left = Math.min(innerWidth - 230, G.mx + 18) + 'px'; tip.style.top = Math.min(innerHeight - 140, G.my + 14) + 'px';
}

// ---------- pause / settings ----------
function togglePause() {
  if (G.state === 'play') { G.state = 'pause'; keys.clear(); $('pause').classList.add('show'); SND.pause(true); writeSave(); }
  else if (G.state === 'pause') { G.state = 'play'; $('pause').classList.remove('show'); SND.pause(false); }
}
$('resume').addEventListener('click', togglePause);
$('wipe').addEventListener('click', () => { if (confirm('Start over? Your garden, money and upgrades will be wiped.')) { try { localStorage.removeItem(KEY); } catch { } location.reload(); } });
function syncSettings() { $('vmusic').value = save.music; $('vsfx').value = save.sfx; $('vq').value = save.quality; $('vfast').checked = save.fast; }
$('vmusic').addEventListener('input', e => { save.music = +e.target.value; SND.setMusic(save.music); });
$('vsfx').addEventListener('input', e => { save.sfx = +e.target.value; SND.setSfx(save.sfx); });
$('vq').addEventListener('change', e => { save.quality = +e.target.value; W.buildComposer(save.quality); });
$('vfast').addEventListener('change', e => { save.fast = e.target.checked; });

function writeSave(flash) {
  save.trees = trees.map(t => t.toSave());
  save.fallen = fallen.toSave();
  save.at = Date.now();
  if (!FRESH) try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { }
  if (flash) { const s = $('saved'); s.classList.remove('show'); void s.offsetWidth; s.classList.add('show'); }
}

// ---------- the loop ----------
function step(dt) {
  if (G.state === 'pause') return;
  G.t += dt;
  WIND.time.value = G.t;
  G.gust = Math.max(0, G.gust - dt * 0.5);
  const wind = 0.7 + 0.35 * Math.sin(G.t * 0.21) + 0.2 * Math.sin(G.t * 0.67 + 1) + G.gust * 2;
  WIND.wind.value = wind;
  const sp = speed();
  let canopy = 0;
  for (const t of trees) {
    t.update(dt, sp);
    t.shakeCd = Math.max(0, t.shakeCd - dt);
    canopy += t.capacity() / 30;
    // left alone, ripe sprigs let go by themselves now and then
    if (t.growth >= 1 && fallen.count < fallen.max - 200 && Math.random() < dt * 0.6) dropSprigs(t, t.release(0.02));
  }
  fallen.update(dt, wind - 0.7, G.t);
  if (G.state === 'play') {
    updateRoll(dt);
    // automatic helpers from upgrades
    if (L('breeze')) { G.breezeT += dt; if (G.breezeT > D.breezeEvery(L('breeze'))) { G.breezeT = 0; G.gust = 1; SND.gust(); for (const t of trees) { t.shake = 0.7; dropSprigs(t, t.release(0.6)); } } }
    if (L('blower')) {
      G.blowerT += dt;
      if (G.blowerT > D.blowerEvery(L('blower')) && fallen.resting > 0 && W.crate) {
        G.blowerT = 0; SND.blower();
        const got = fallen.blowAll(W.crate.position.x, W.crate.position.z);
        let v = 0; for (const g of got) v += leafPrice(g);
        save.bag.n += got.length; save.bag.v += v; save.stats.leaves += got.length;
      }
    }
    // the cursor: what's under it
    G.hover = G.orbiting ? null : treeUnder();
    const g = groundUnder();
    const r = D.rakeRadius(L('rake'));
    rakeRing.visible = !!g && !G.placing && !G.hover && G.tool === 'rake' && !G.rolling && Math.hypot(g.x, g.z) < 12.5;
    if (g) { rakeRing.position.set(g.x, 0.12, g.z); rakeRing.scale.setScalar(r); rakeRing.material.opacity = G.raking ? 0.8 : 0.4; }
    if (G.raking && g) rakeAt(g, dt);
    if (G.placing) {
      ghost.visible = !!g;
      if (g) { ghost.position.set(g.x, 0, g.z); ghostRing.material.color.set(placeOk(g) ? 0xff6a5a : 0x9cff6a); }
    }
    canvas.style.cursor = G.orbiting ? 'grabbing' : G.placing ? 'copy' : G.hover ? (G.tool === 'dig' ? 'crosshair' : 'pointer') : crateUnder() && save.bag.n ? 'pointer' : 'default';
    save.time = (save.time || 0) + dt;
    G.saveT += dt; if (G.saveT >= 30) { G.saveT = 0; writeSave(true); }
  }
  updateCamera(dt);
  SND.ambience(wind, canopy);
  hud(); tooltip();
  if (Q.has('dbg')) { let d = $('dbg'); if (!d) { d = document.createElement('div'); d.id = 'dbg'; d.style.cssText = 'position:fixed;top:120px;left:20px;color:#0f0;font:12px monospace;z-index:30;text-shadow:0 0 3px #000'; document.body.appendChild(d); } d.textContent = `${SND.debugInfo()} fps ${(1 / dtS).toFixed(0)} pr ${renderer.getPixelRatio()} calls ${renderer.info.render.calls} leaves ${fallen.count}`; }
}
let last = performance.now(), dtS = 1 / 60;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.1); last = now;
  dtS = lerp(dtS, dt, 0.1);
  if (G.state !== 'loading' && !MANUAL) { step(Math.min(dt, 1 / 20)); W.render(G.t); perf(dt); }
}
// if frames keep coming slow, render fewer pixels (never below a normal screen's sharpness)
let perfT = 0, perfN = 0, perfS = 0;
function perf(dt) {
  if (G.state !== 'play' || dt > 0.09) return;
  perfS += dt; perfN++; perfT += dt;
  if (perfT < 2.5) return;
  const avg = perfS / perfN; perfT = perfS = perfN = 0;
  const pr = renderer.getPixelRatio();
  if (avg > 1 / 45 && pr > 1) { renderer.setPixelRatio(Math.max(1, pr - 0.25)); W.resize(); }
}

// ---------- start ----------
function start() {
  if (G.state !== 'title') return;
  SND.init(); SND.setMusic(save.music); SND.setSfx(save.sfx); SND.start();
  G.state = 'play';
  $('title').classList.add('gone'); document.body.classList.add('playing');
  hint(); renderTray();
  if (!trees.length && !save.tray.length && save.rolls === 0) setTimeout(() => toast('Press ROLL to get your first tree'), 800);
  if (G.welcome) setTimeout(() => toast(G.welcome), 600);
}
$('title').addEventListener('click', start);

function restore() {
  for (const o of save.trees) addTree(o);
  for (const f of save.fallen) fallen.spawn(new THREE.Vector3(f[0], 0, f[1]), f[2], f[3], colorsOf(f[2], f[3]), { rest: true });
  // time passes while you're away: trees keep growing (up to 8 hours' worth)
  if (save.at) {
    const away = clamp((Date.now() - save.at) / 1000, 0, 8 * 3600);
    if (away > 60) {
      const before = trees.reduce((a, t) => a + t.ripeCount(), 0);
      for (let s = 0; s < away; s += 5) for (const t of trees) t.update(Math.min(5, away - s), speed());
      const after = trees.reduce((a, t) => a + t.ripeCount(), 0);
      if (after > before) G.welcome = `While you were away your trees grew ${((after - before) * D.LEAVES_PER_SPRIG).toLocaleString('en-US')} leaves`;
    }
  }
}

// test hooks
window.LR = {
  G, save, trees, fallen, W, V3: THREE.Vector3, step, render: () => W.render(G.t), start, D, addTree, shakeTree, rakeAt, sellAll, doRoll, skipRoll, closeRoll, beginPlace,
  // plant one of every species in a ring (for looking at them)
  showcase(growth = 1, variant = 'normal') {
    while (trees.length) removeTree(trees[0]);
    D.SPECIES.forEach((s, i) => { const a = i / D.SPECIES.length * Math.PI * 2; addTree({ sp: s.id, variant, x: Math.cos(a) * 7.5, z: Math.sin(a) * 7.5, rot: i, seed: 1000 + i, growth }); });
  },
  // a typical garden: four trees, leaves on the lawn
  demo() {
    while (trees.length) removeTree(trees[0]);
    [['oak', -3.5, -2.5], ['rmaple', 3.8, -1.8], ['cherry', -1.0, 3.6], ['birch', 4.2, 4.6]].forEach(([sp, x, z], i) => addTree({ sp, variant: 'normal', x, z, rot: i * 1.3, seed: 300 + i, growth: 1 }));
    for (const t of trees) for (let i = 0; i < 24; i++) { const a = Math.random() * 6.28, d = Math.random() * 3.2; fallen.spawn(new THREE.Vector3(t.x + Math.cos(a) * d, 0, t.z + Math.sin(a) * d), t.spId, t.variant, t.cols, { rest: true }); }
  },
  cam(yaw, pitch, dist, tx = 0, ty = 1.4, tz = 0) { G.yaw = yaw; G.pitch = pitch; G.dist = dist; G.target.set(tx, ty, tz); updateCamera(0); },
};

syncSettings();
W.ready.then(() => {
  restore();
  G.state = 'title';
  document.body.classList.add('ready');
  hud(); updateCamera(0);
  if (Q.has('auto')) start();
  if (Q.has('showcase')) LR.showcase(+(Q.get('showcase')) || 1, Q.get('variant') || 'normal');
  if (Q.has('demo')) LR.demo();
  if (Q.has('solo')) { while (trees.length) removeTree(trees[0]); const t = addTree({ sp: Q.get('solo'), variant: Q.get('variant') || 'normal', x: 0, z: 0, rot: 0.5, seed: 321, growth: 1 }); for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, d = 0.6 + Math.random() * 3; fallen.spawn(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d), t.spId, t.variant, t.cols, { rest: true }); } }
  if (Q.has('cam')) { const c = Q.get('cam').split(',').map(Number); LR.cam(...c); }
  if (Q.has('money')) save.money = +Q.get('money');
  if (Q.has('rollshot')) setTimeout(() => { doRoll(); if (Q.get('rollshot') === 'end') setTimeout(skipRoll, 300); }, 1500);
  if (Q.has('panel')) toggleSide(Q.get('panel'));
  if (Q.has('nohud')) document.querySelectorAll('.hud,#tip').forEach(e => e.style.display = 'none');
  requestAnimationFrame(t => { last = t; frame(t); });
}).catch(e => { console.error(e); $('loadtext').textContent = 'Could not load: ' + e.message; });
