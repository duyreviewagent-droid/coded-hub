// The Hunter-Legends — panels: inventory, the Merchant, the Blacksmith, the Mission Table, settings, loot labels,
// and real 3D icons (each item is rendered once by a small second renderer and cached as a picture).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RARITIES, R, KINDS, PERKS, baseOf, powerOf, score, statLines, salvageValue, upgradeCost, MAX_UP, INFUSIONS, INFUSE_COST, ROMAN, MATERIALS, matOf, dexKey, DEX_TOTAL, meleeModel, bowModel, artifactModel, armorKit, makeItem, rarityOdds, rollRarity } from './items.js';
import { Body } from './actors.js';
import { masonry } from './tex.js';
import { THEMES } from './dungeon.js';

const $ = id => document.getElementById(id);
let api = null;
const SLOTS = [['melee', 'Melee'], ['bow', 'Bow'], ['armor', 'Armor'], ['a1', 'Artifact 1'], ['a2', 'Artifact 2'], ['a3', 'Artifact 3']];

// ------------------------------------------------------------------ 3D icons ------------------------------------------------------------------
let TR = null, TS = null, TC = null, mannequin = null;
const iconCache = new Map();
function thumbSetup() {
  if (TR) return;
  const c = document.createElement('canvas'); c.width = c.height = 192;
  TR = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true, preserveDrawingBuffer: true });
  TR.setSize(192, 192, false); TR.outputColorSpace = THREE.SRGBColorSpace; TR.toneMapping = THREE.ACESFilmicToneMapping; TR.toneMappingExposure = 1.2;
  TS = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(TR); TS.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; TS.environmentIntensity = 0.7;
  const key = new THREE.DirectionalLight(0xfff0dc, 2.6); key.position.set(2, 3, 4); TS.add(key);
  const rim = new THREE.DirectionalLight(0x9ab8ff, 2.0); rim.position.set(-3, 1, -3); TS.add(rim);
  TS.add(new THREE.AmbientLight(0xffffff, 0.35));
  TC = new THREE.PerspectiveCamera(28, 1, 0.05, 50);
}
const iconKey = it => `${it.kind}|${it.base}|${it.mat || 'iron'}|${it.rarity}`;
export function icon(it) {
  if (!it) return '';
  const k = iconKey(it); if (iconCache.has(k)) return iconCache.get(k);
  thumbSetup();
  const g = new THREE.Group();
  if (it.kind === 'armor') {
    // a mannequin wearing it, framed from the chest up
    if (!mannequin) { mannequin = new Body({}); mannequin.mixer.update(0.3); }
    const kit = armorKit(it); mannequin.dress({ ...kit.dye, beard: false });
    const holders = kit.parts.map(p => mannequin.attach(p.bone, p.obj));
    mannequin.setSpeed(0); mannequin.update(0.016);
    g.add(mannequin.pivot); mannequin.pivot.rotation.y = 0.45;
    TS.add(g); g.updateMatrixWorld(true);
    TC.position.set(0.25, 1.45, 2.1); TC.lookAt(0, 1.22, 0);
    TR.render(TS, TC);
    const url = TR.domElement.toDataURL();
    for (const h of holders) h.parent.remove(h);
    g.remove(mannequin.pivot); TS.remove(g);
    iconCache.set(k, url); return url;
  }
  const m = it.kind === 'melee' ? meleeModel(it) : it.kind === 'bow' ? bowModel(it) : artifactModel(it);
  g.add(m);
  // the shared materials carry the game renderer's reflection map, which this renderer can't use
  m.traverse(o => { if (o.isMesh && o.material.envMap) { o.material = o.material.clone(); o.material.envMap = TS.environment; o.material.envMapIntensity = 1; } });
  if (it.kind === 'melee') m.rotation.set(0, 0.5, -Math.PI / 4);
  if (it.kind === 'bow') m.rotation.set(0, m.userData.cross ? 0.9 : 0.35, m.userData.cross ? 0.4 : Math.PI / 5);
  if (it.kind === 'artifact') m.rotation.set(0.3, 0.6, 0);
  TS.add(g); g.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const r = Math.max(s.x, s.y, s.z) * 0.5;
  TC.position.set(c.x, c.y, c.z + r / Math.tan(THREE.MathUtils.degToRad(14)) * (m.userData.cross ? 1.35 : 1.05)); TC.lookAt(c);
  TR.render(TS, TC);
  const url = TR.domElement.toDataURL();
  TS.remove(g);
  g.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  iconCache.set(k, url); return url;
}
export function armorDropModel(it) {   // what a dropped armor looks like on the floor
  const kit = armorKit(it), g = new THREE.Group();
  const c = new THREE.Color(kit.dye.top[1]);
  const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.42), new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 })); cloth.position.y = -0.24; g.add(cloth);
  let x = -0.1;
  for (const p of kit.parts) {
    if (p.bone === 'Spine2' && p.obj.isGroup) continue;   // the quiver
    const o = p.obj.clone(); o.position.set(x, -0.1, 0); o.rotation.set(p.bone === 'Head' ? 0 : -Math.PI / 2.5, 0, 0); x += 0.22; g.add(o);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function potionIcon() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(54, 70, 4, 64, 80, 40); gr.addColorStop(0, '#ff8a7a'); gr.addColorStop(0.5, '#c0141e'); gr.addColorStop(1, '#4a0408');
  g.fillStyle = gr; g.beginPath(); g.arc(64, 82, 36, 0, 7); g.fill();
  g.fillStyle = '#c8d8e0'; g.globalAlpha = 0.5; g.fillRect(52, 24, 24, 30); g.globalAlpha = 1;
  g.fillStyle = '#7a4a24'; g.fillRect(50, 14, 28, 14);
  g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 3; g.beginPath(); g.arc(64, 82, 36, 3.6, 4.6); g.stroke();
  return c.toDataURL();
}
function rollIcon() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.strokeStyle = '#e6d4a8'; g.lineWidth = 9; g.lineCap = 'round';
  g.beginPath(); g.arc(64, 64, 34, 0.6, 5.4); g.stroke();
  g.fillStyle = '#e6d4a8'; g.beginPath(); g.moveTo(98, 34); g.lineTo(104, 62); g.lineTo(78, 52); g.fill();
  return c.toDataURL();
}

// ------------------------------------------------------------------ modals ------------------------------------------------------------------
const MODALS = ['inv', 'shop', 'smith', 'missions', 'howto', 'settings', 'pause', 'dead', 'result', 'undo', 'dex'];
export function anyOpen() { return MODALS.some(m => !$(m).classList.contains('hidden')); }
export function closeAll() { for (const m of MODALS) $(m).classList.add('hidden'); }
export function open(name, keepOthers = false) {
  if (!keepOthers) closeAll();
  $(name).classList.remove('hidden');
  if (name === 'inv') renderInv();
  if (name === 'shop') renderShop();
  if (name === 'smith') renderSmith();
  if (name === 'missions') renderMissions();
  if (name === 'settings') renderSettings();
  if (name === 'undo') renderUndo();
  if (name === 'dex') renderDex();
  api && api.sfx.click();
}
export function refresh() { renderHudIcons(); }

export function init(a) {
  api = a;
  for (const m of MODALS) {
    const el = $(m);
    el.querySelectorAll('[data-close]').forEach(b => b.onclick = () => { const stacked = ['settings', 'howto', 'undo', 'dex'].includes(m) && !$('pause').classList.contains('hidden'); el.classList.add('hidden'); if (!stacked && !anyOpen()) api.onClose(); api.sfx.click(); });
    el.addEventListener('pointerdown', e => { if (e.target === el && !['dead', 'result', 'pause'].includes(m)) { el.classList.add('hidden'); if (!anyOpen()) api.onClose(); } });
  }
  // inventory tabs
  const tabs = [['all', 'All'], ['melee', 'Melee'], ['bow', 'Bows'], ['armor', 'Armor'], ['artifact', 'Artifacts']];
  $('invTabs').innerHTML = tabs.map(([k, n]) => `<span class="tab${k === 'all' ? ' on' : ''}" data-k="${k}">${n}</span>`).join('');
  $('invTabs').onclick = e => { const k = e.target.dataset.k; if (!k) return; inv.filter = k; [...$('invTabs').children].forEach(c => c.classList.toggle('on', c.dataset.k === k)); renderInv(); };
  $('sortBtn').onclick = () => { inv.sort = inv.sort === 'rarity' ? 'power' : inv.sort === 'power' ? 'new' : 'rarity'; $('sortBtn').textContent = 'Sort: ' + { rarity: 'Rarity', power: 'Power', new: 'Newest' }[inv.sort]; renderInv(); };
  $('salvTrash').onclick = () => bulkSalvage(0);
  $('salvCommon').onclick = () => bulkSalvage(1);
  renderHudIcons();
  $('potImg').src = potionIcon(); $('rollImg').src = rollIcon();
  api.setVolumes();
}
function renderHudIcons() {
  const S = api.save;
  const set = (id, uid) => { const it = uid ? S.inv.find(i => i.uid === uid) : null; const img = $(id).querySelector('img'); img.src = it ? icon(it) : ''; img.style.visibility = it ? 'visible' : 'hidden'; $(id).style.borderColor = it ? RARITIES[it.rarity].col : '#5a4020'; };
  set('sMel', S.eq.melee); set('sBow', S.eq.bow); set('sA1', S.eq.a1); set('sA2', S.eq.a2); set('sA3', S.eq.a3);
}

// ------------------------------------------------------------------ cards ------------------------------------------------------------------
function compareText(it) {
  const S = api.save;
  const slot = it.kind === 'artifact' ? null : it.kind;
  const cur = slot && S.eq[slot] ? S.inv.find(i => i.uid === S.eq[slot]) : null;
  if (!cur || cur.uid === it.uid) return '';
  const d = score(it) - score(cur);
  return `<span class="cmp ${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '▲' : '▼'} ${Math.abs(d)} vs equipped</span>`;
}
function cardHTML(it, withCompare = true) {
  const r = RARITIES[it.rarity], b = baseOf(it);
  const stats = statLines(it).map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
  const mt = matOf(it), perks = it.perks.map(p => p.mat ? `<div style="color:#${mt.col.toString(16).padStart(6, '0')}"><b>${mt.name}</b> — ${PERKS[p.id].t(p.v).replace('+-', '−').replace('--', '+')}</div>` : `<div><b>${PERKS[p.id].name}</b> — ${PERKS[p.id].t(p.v)}</div>`).join('');
  return `<div class="card${it.rarity === R.hunter ? ' hunter' : ''}" style="--c:${r.col}">
    <div class="img"><img src="${icon(it)}"></div>
    <div class="nm">${it.name}${it.up ? ` <span style="color:#8ff0ff">+${it.up}</span>` : ''}</div>
    <div class="rr">${r.name} ${it.kind === 'artifact' ? 'Artifact' : it.kind === 'bow' ? 'Bow' : it.kind === 'armor' ? 'Armor' : 'Melee'}</div>
    <div class="pw2">Power ${score(it)} · Level ${it.level}${withCompare ? compareText(it) : ''}</div>
    <table>${stats}</table>
    ${b.desc ? `<div class="desc">${b.desc}</div>` : ''}
    ${it.inf ? `<div class="perks" style="border-color:${INFUSIONS[it.inf.id].col}"><div style="color:${INFUSIONS[it.inf.id].col}"><b>${INFUSIONS[it.inf.id].name} ${ROMAN[it.inf.lvl]}</b> — ${INFUSIONS[it.inf.id].t(it.inf.lvl)}</div></div>` : ''}
    ${perks ? `<div class="perks">${perks}</div>` : (it.rarity === 0 ? '<div class="desc">Barely holds together.</div>' : '')}
  </div>`;
}
function cellHTML(it, sel = false) {
  const S = api.save, r = RARITIES[it.rarity];
  const equipped = Object.values(S.eq).includes(it.uid);
  return `<div class="cell${sel ? ' sel' : ''}${it.isNew ? ' new' : ''}${it.rarity === R.hunter ? ' hunter' : ''}" data-uid="${it.uid}" style="--c:${r.col}" title="${it.name}">
    <img src="${icon(it)}"><span class="pw" style="color:${r.col}">${score(it)}</span>${it.up ? `<span class="up">+${it.up}</span>` : ''}${equipped ? '<span class="eqd">E</span>' : ''}</div>`;
}
export function lootList(el, items) {
  el.innerHTML = items.length ? items.sort((a, b) => b.rarity - a.rarity).map(it => cellHTML(it)).join('') : '<div style="color:var(--dim)">No gear this time.</div>';
}

// ------------------------------------------------------------------ inventory ------------------------------------------------------------------
const inv = { filter: 'all', sort: 'rarity', sel: null, slot: null };
function sorted(list) {
  if (inv.sort === 'rarity') return list.sort((a, b) => b.rarity - a.rarity || score(b) - score(a));
  if (inv.sort === 'power') return list.sort((a, b) => score(b) - score(a));
  return list.sort((a, b) => b.uid - a.uid);
}
function renderInv() {
  const S = api.save;
  // equipped slots
  $('eqSlots').innerHTML = SLOTS.map(([k, n]) => { const it = S.eq[k] ? S.inv.find(i => i.uid === S.eq[k]) : null; return `<div class="eqslot${inv.slot === k ? ' sel' : ''}" data-slot="${k}" style="${it ? `border-color:${RARITIES[it.rarity].col}` : ''}">${it ? `<img src="${icon(it)}">` : ''}<div class="lb">${n}</div></div>`; }).join('');
  $('eqSlots').onclick = e => { const s = e.target.closest('.eqslot'); if (!s) return; inv.slot = s.dataset.slot; const uid = S.eq[inv.slot]; inv.sel = uid || null; inv.filter = inv.slot.startsWith('a') ? 'artifact' : inv.slot; [...$('invTabs').children].forEach(c => c.classList.toggle('on', c.dataset.k === inv.filter)); renderInv(); };
  const st = api.ST, H = api.H;
  $('heroStats').innerHTML = `
    <div><span>Hunter level</span><b>${S.level}</b></div>
    <div><span>Health</span><b>${st.maxHp}</b></div>
    <div><span>Defence</span><b>${Math.round(st.def * 100)}%</b></div>
    <div><span>Melee damage</span><b>${Math.round(st.mDmg)}</b></div>
    <div><span>Attack speed</span><b>${st.mSpd.toFixed(2)}/s</b></div>
    <div><span>Arrow damage</span><b>${Math.round(st.bDmg || 0)}</b></div>
    <div><span>Arrows</span><b>${H.arrows} / ${st.maxArrows}</b></div>
    <div><span>Move speed</span><b>${st.speed.toFixed(1)} m/s</b></div>
    <div><span>Diamonds</span><b class="dia">${S.diamonds}</b></div>
    <div><span>Monsters slain</span><b>${S.stats.kills}</b></div>
    <div><span>HUNTER items found</span><b style="color:var(--r-hunter)">${S.stats.hunter}</b></div>`;
  const list = sorted(S.inv.filter(i => inv.filter === 'all' || i.kind === inv.filter));
  $('invCount').textContent = `${S.inv.length} items`;
  $('invGrid').innerHTML = list.map(it => cellHTML(it, it.uid === inv.sel)).join('');
  $('invGrid').onclick = e => { const c = e.target.closest('.cell'); if (!c) return; inv.sel = +c.dataset.uid; const it = S.inv.find(i => i.uid === inv.sel); if (it) it.isNew = false; api.sfx.click(); renderInv(); };
  $('invGrid').ondblclick = e => { const c = e.target.closest('.cell'); if (!c) return; const it = S.inv.find(i => i.uid === +c.dataset.uid); if (it) equip(it); };
  renderDet();
}
function renderDet() {
  const S = api.save, it = S.inv.find(i => i.uid === inv.sel);
  if (!it) { $('invDet').innerHTML = '<div style="color:var(--dim);font-size:14px">Pick an item to see it. Double-click to equip.</div>'; return; }
  const equipped = Object.values(S.eq).includes(it.uid);
  let acts = '';
  if (it.kind === 'artifact') acts = [1, 2, 3].map(n => `<div class="btn small" data-a="eq${n}">Slot ${n}</div>`).join('');
  else acts = equipped ? '' : '<div class="btn small" data-a="eq">Equip</div>';
  if (equipped) acts += '<div class="btn small" data-a="uneq">Take off</div>';
  acts += equipped ? '' : `<div class="btn small red" data-a="salv">Salvage <span class="dia">${salvageValue(it)}</span></div>`;
  $('invDet').innerHTML = cardHTML(it) + `<div class="acts">${acts}</div>`;
  $('invDet').onclick = e => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    const act = a.dataset.a;
    if (act === 'eq') equip(it);
    if (act.startsWith('eq') && act.length === 3) equip(it, 'a' + act[2]);
    if (act === 'salv') salvage(it);
    if (act === 'uneq') { for (const k of Object.keys(S.eq)) if (S.eq[k] === it.uid) S.eq[k] = null; api.sfx.click(); api.toast(`Took off ${it.name}`, '#ccc', it.kind === 'melee' ? 'Bare hands: 1 damage' : ''); api.equipVisuals(); renderHudIcons(); renderInv(); api.persist(false); }
  };
}
function equip(it, slot) {
  const S = api.save;
  if (it.kind === 'artifact') {
    slot = slot || (inv.slot && inv.slot.startsWith('a') ? inv.slot : ['a1', 'a2', 'a3'].find(s => !S.eq[s]) || 'a1');
    for (const s of ['a1', 'a2', 'a3']) if (S.eq[s] === it.uid) S.eq[s] = null;
  } else slot = it.kind;
  S.eq[slot] = it.uid; it.isNew = false;
  api.sfx.clang();
  api.equipVisuals(); renderHudIcons(); renderInv(); api.persist(false);
}
function salvage(it) {
  const S = api.save; if (Object.values(S.eq).includes(it.uid)) return;
  const v = salvageValue(it); S.diamonds += v; S.inv.splice(S.inv.indexOf(it), 1); inv.sel = null; recordSalvage(it, v);
  api.sfx.salvage(); api.toast(`Salvaged ${it.name}`, '#8ff0ff', `+${v} diamonds`);
  renderInv(); api.persist(false);
}
// ------------------------------------------------------------------ the HUNTER-dex ------------------------------------------------------------------
const dex = { kind: 'melee', base: null };
function renderDex() {
  const S = api.save, D = S.dex || {};
  const bits = v => { let n = 0; for (let i = 0; i < 8; i++) if (v & (1 << i)) n++; return n; };
  const entries = Object.values(D).filter(v => v).length, slots = Object.values(D).reduce((a, v) => a + bits(v), 0);
  $('dexSum').innerHTML = `Items found <b>${entries}</b> / ${DEX_TOTAL} · with rarities <b>${slots}</b> / ${DEX_TOTAL * 8}`;
  const kinds = [['melee', 'Melee'], ['bow', 'Bows'], ['armor', 'Armor'], ['artifact', 'Artifacts']];
  $('dexTabs').innerHTML = kinds.map(([k, n]) => { const list = KINDS[k], tot = list.length * MATERIALS.length, got = list.reduce((a, b) => a + MATERIALS.filter(m => D[`${k}:${b.id}:${m.id}`]).length, 0); return `<div class="mtab${dex.kind === k ? ' on' : ''}" data-k="${k}"><b>${n}</b><span>${got} / ${tot}</span></div>`; }).join('');
  const list = KINDS[dex.kind]; if (!dex.base || !list.find(b => b.id === dex.base)) dex.base = list[0].id;
  $('dexBases').innerHTML = list.map(b => {
    const got = MATERIALS.filter(m => D[`${dex.kind}:${b.id}:${m.id}`]).length, any = MATERIALS.find(m => D[`${dex.kind}:${b.id}:${m.id}`]);
    const ic = any ? icon({ kind: dex.kind, base: b.id, mat: any.id, rarity: 31 - Math.clz32(D[`${dex.kind}:${b.id}:${any.id}`]) }) : '';
    return `<div class="dxb${dex.base === b.id ? ' on' : ''}${got ? '' : ' none'}" data-b="${b.id}">${ic ? `<img src="${ic}">` : '<span class="q">?</span>'}<div><b>${b.name}</b><span>${got} / ${MATERIALS.length}</span></div></div>`;
  }).join('');
  const b = list.find(x => x.id === dex.base);
  $('dexDet').innerHTML = `<div class="dxh"><b>${b.name}</b><span>${b.desc || (dex.kind === 'melee' ? `${b.dmg} damage · ${b.spd}/s · ${b.reach} m reach` : dex.kind === 'bow' ? `${b.dmg} damage · ${b.draw} s draw · ${b.shots} arrow${b.shots > 1 ? 's' : ''}` : dex.kind === 'armor' ? `${Math.round(b.def * 100)}% defence · +${b.hp} health` : '')}</span></div>
    <table class="dxt"><tr><th></th>${RARITIES.map(r => `<th style="color:${r.col}">${r.name}</th>`).join('')}</tr>
    ${MATERIALS.map(m => { const v = D[`${dex.kind}:${b.id}:${m.id}`] || 0; return `<tr class="${v ? '' : 'none'}"><td><i style="background:#${m.col.toString(16).padStart(6, '0')}"></i>${m.name} ${b.name}</td>${RARITIES.map((r, i) => `<td>${v & (1 << i) ? `<span class="pip" style="background:${r.col};box-shadow:0 0 6px ${r.col}"></span>` : '<span class="pip off"></span>'}</td>`).join('')}</tr>`; }).join('')}</table>`;
  $('dexTabs').onclick = e => { const t = e.target.closest('[data-k]'); if (!t) return; dex.kind = t.dataset.k; dex.base = null; api.sfx.click(); renderDex(); };
  $('dexBases').onclick = e => { const t = e.target.closest('[data-b]'); if (!t) return; dex.base = t.dataset.b; api.sfx.click(); renderDex(); };
}
// salvaged gear can be bought back for an hour (real time) from the pause menu, for the diamonds it gave
const UNDO_MS = 3600 * 1000;
function recordSalvage(it, v) {
  const S = api.save; S.salvaged = (S.salvaged || []).filter(r => Date.now() - r.t < UNDO_MS);
  S.salvaged.push({ item: JSON.parse(JSON.stringify(it)), v, t: Date.now() });
  if (S.salvaged.length > 80) S.salvaged.splice(0, S.salvaged.length - 80);
}
export function undoCount() { const S = api.save; return (S.salvaged || []).filter(r => Date.now() - r.t < UNDO_MS).length; }
function renderUndo() {
  const S = api.save; S.salvaged = (S.salvaged || []).filter(r => Date.now() - r.t < UNDO_MS);
  $('undoDia').textContent = S.diamonds;
  const list = S.salvaged.slice().reverse();
  $('undoList').innerHTML = list.length ? list.map((r, k) => {
    const it = r.item, R0 = RARITIES[it.rarity], mins = Math.max(1, Math.ceil((UNDO_MS - (Date.now() - r.t)) / 60000));
    return `<div class="urow" style="--c:${R0.col}"><img src="${icon(it)}"><div class="un"><b style="color:${R0.col}">${it.name}${it.up ? ' +' + it.up : ''}</b><span>${R0.name} · ${mins} min left to undo</span></div>
      <div class="btn small${S.diamonds < r.v ? ' dis' : ''}" data-k="${S.salvaged.length - 1 - k}">Undo · <span class="dia">${r.v}</span></div></div>`;
  }).join('') : '<div style="color:var(--dim);padding:20px">Nothing salvaged in the last hour.</div>';
  $('undoList').onclick = e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    const r = S.salvaged[+b.dataset.k]; if (!r) return;
    if (S.diamonds < r.v) { api.sfx.error(); api.toast('Not enough diamonds', '#ff8a6a', `Undoing this costs ${r.v}`); return; }
    S.diamonds -= r.v; r.item.isNew = true; S.inv.push(r.item); api.dexAdd(r.item); S.salvaged.splice(+b.dataset.k, 1);
    api.sfx.buy(); api.toast(`${r.item.name} is back`, RARITIES[r.item.rarity].col, 'Salvage undone'); api.persist(false); renderUndo(); renderHudIcons();
    if ($('pUndo')) $('pUndo').innerHTML = `Undo Salvage <span class="cnt">${undoCount()}</span>`;
  };
}
function bulkSalvage(maxR) {
  const S = api.save; let n = 0, v = 0;
  for (let i = S.inv.length - 1; i >= 0; i--) { const it = S.inv[i]; if (it.rarity <= maxR && !Object.values(S.eq).includes(it.uid)) { const iv = salvageValue(it); v += iv; S.inv.splice(i, 1); n++; recordSalvage(it, iv); } }
  if (!n) { api.sfx.error(); return; }
  S.diamonds += v; api.sfx.salvage(); api.toast(`Salvaged ${n} items`, '#8ff0ff', `+${v} diamonds`); renderInv(); api.persist(false);
}

// ------------------------------------------------------------------ merchant ------------------------------------------------------------------
const BOXES = [
  { kind: 'melee', name: 'Weapon Crate', desc: 'A random melee weapon.', base: 18, min: 0, luck: 0 },
  { kind: 'bow', name: 'Bowyer\'s Bundle', desc: 'A random bow or crossbow.', base: 18, min: 0, luck: 0 },
  { kind: 'armor', name: 'Armor Chest', desc: 'A random suit of armor.', base: 22, min: 0, luck: 0 },
  { kind: 'artifact', name: 'Relic Box', desc: 'A random artifact.', base: 26, min: 0, luck: 0 },
  { kind: 'any', name: 'Gilded Coffer', desc: 'Any gear. Uncommon or better.', base: 70, min: R.uncommon, luck: 0.6, needs: '1-8' },
  { kind: 'any', name: "Hunter's Reliquary", desc: 'Any gear. Rare or better, best HUNTER odds.', base: 220, min: R.rare, luck: 2.4 },
  { kind: 'arrows', name: 'Quiver Refill', desc: '+40 arrows.', base: 8, flat: true },
];
const boxPrice = b => b.flat ? b.base : Math.round(b.base * (1 + (api.save.level - 1) * 0.18));
function oddsBar(odds) {
  return `<div class="odds">${odds.map((p, i) => p > 0 ? `<div style="flex:${Math.max(p, 0.004)};background:${RARITIES[i].col}" title="${RARITIES[i].name} ${(p * 100).toFixed(2)}%"></div>` : '').join('')}</div>`
    + `<div class="oddsTxt">${odds.map((p, i) => p > 0 ? `<span style="color:${RARITIES[i].col}">${RARITIES[i].name} ${p * 100 < 0.1 ? (p * 100).toFixed(2) : (p * 100).toFixed(1)}%</span>` : '').filter(Boolean).join(' · ')}</div>`;
}
const BOX_ICON = { melee: { kind: 'melee', base: 'broadsword', rarity: R.rare }, bow: { kind: 'bow', base: 'longbow', rarity: R.rare }, armor: { kind: 'armor', base: 'plate', rarity: R.rare }, artifact: { kind: 'artifact', base: 'lantern', rarity: R.unique } };
function renderShop() {
  const S = api.save, luck = api.ST.lucky || 0;
  $('shopDia').textContent = S.diamonds;
  $('shopBoxes').innerHTML = BOXES.map((b, i) => {
    const ic = b.kind === 'any' ? icon({ kind: 'melee', base: 'scythe', rarity: b.min >= R.rare ? R.hunter : R.legendary }) : b.kind === 'arrows' ? icon({ kind: 'bow', base: 'shortbow', rarity: 1 }) : icon(BOX_ICON[b.kind]);
    const odds = b.kind === 'arrows' ? '' : oddsBar(rarityOdds(luck + b.luck, b.min, 0));
    const price = boxPrice(b), locked = b.needs && !(S.lv && S.lv[b.needs]);
    if (locked) return `<div class="box locked"><img src="${ic}" style="filter:grayscale(1) brightness(0.4)"><div class="bn">${b.name}</div><div class="bd">Locked — beat the first map (level ${b.needs}) to unlock.</div><div class="btn small dis">Locked</div></div>`;
    return `<div class="box"><img src="${ic}"><div class="bn">${b.name}</div><div class="bd">${b.desc}</div>${odds}<div class="btn small${S.diamonds < price ? ' dis' : ''}" data-i="${i}">Buy · <span class="dia">${price}</span></div></div>`;
  }).join('');
  $('shopBoxes').onclick = e => { const btn = e.target.closest('[data-i]'); if (!btn) return; buy(BOXES[+btn.dataset.i]); };
  $('rarTable').innerHTML = RARITIES.map(r => `<div style="--c:${r.col}"><b>${r.name}</b><br>×${r.mult} power<br>${r.perks} perk${r.perks === 1 ? '' : 's'}</div>`).join('');
}
function buy(b) {
  const S = api.save, price = boxPrice(b);
  if (b.needs && !(S.lv && S.lv[b.needs])) { api.sfx.error(); api.toast('Locked', '#ff8a6a', 'Beat the first map to unlock the Gilded Coffer'); return; }
  if (S.diamonds < price) { api.sfx.error(); return; }
  S.diamonds -= price;
  if (b.kind === 'arrows') { api.H.arrows = Math.min(api.ST.maxArrows, api.H.arrows + 40); api.sfx.arrowsPick(); api.toast('+40 arrows', '#e6d4a8'); renderShop(); return; }
  const kinds = ['melee', 'bow', 'armor', 'artifact'];
  const kind = b.kind === 'any' ? kinds[Math.floor(Math.random() * 4)] : b.kind;
  const rar = rollRarity((api.ST.lucky || 0) + b.luck, b.min, 0);
  const it = makeItem(kind, null, rar, S.level); it.isNew = true;
  S.inv.push(it); api.dexAdd(it);
  api.sfx.buy(); api.sfx.loot(it.rarity);
  api.toast(it.name, RARITIES[it.rarity].col, RARITIES[it.rarity].name + ' — bought', it.rarity === R.hunter);
  if (it.rarity === R.hunter) S.stats.hunter++;
  renderShop();
  // reveal
  const rv = document.createElement('div'); rv.className = 'modal'; rv.style.zIndex = 50;
  rv.innerHTML = `<div class="panel" style="width:360px;text-align:center"><div style="font:14px var(--head);letter-spacing:0.3em;color:var(--dim);margin-bottom:10px">YOU UNSEALED</div>${cardHTML(it)}<div class="acts" style="justify-content:center"><div class="btn small" data-a="eq">Equip</div><div class="btn small" data-a="ok">Keep</div></div></div>`;
  document.body.appendChild(rv);
  rv.onclick = e => { const a = e.target.closest('[data-a]'); if (!a) return; if (a.dataset.a === 'eq') equip(it); rv.remove(); renderShop(); };
  api.persist(false);
}

// ------------------------------------------------------------------ blacksmith ------------------------------------------------------------------
const smith = { sel: null };
function renderSmith() {
  const S = api.save;
  $('smithDia').textContent = S.diamonds; $('smithEmr').textContent = S.emeralds || 0;
  const list = S.inv.slice().sort((a, b) => b.rarity - a.rarity || score(b) - score(a));
  $('smithGrid').innerHTML = list.map(it => cellHTML(it, it.uid === smith.sel)).join('');
  $('smithGrid').onclick = e => { const c = e.target.closest('.cell'); if (!c) return; smith.sel = +c.dataset.uid; api.sfx.click(); renderSmith(); };
  const it = S.inv.find(i => i.uid === smith.sel);
  if (!it) { $('smithDet').innerHTML = '<div style="color:var(--dim)">Choose a piece of gear.</div>'; return; }
  const uc = upgradeCost(it), rc = Math.round(uc * 0.6 + 10), equipped = Object.values(S.eq).includes(it.uid);
  $('smithDet').innerHTML = cardHTML(it, false) + `<div class="acts">
    <div class="btn small${it.up >= MAX_UP || S.diamonds < uc ? ' dis' : ''}" data-a="up">${it.up >= MAX_UP ? 'Fully upgraded' : `Upgrade to +${it.up + 1} · <span class="dia">${uc}</span>`}</div>
    <div class="btn small${S.diamonds < rc || !it.perks.length ? ' dis' : ''}" data-a="re">Reforge perks · <span class="dia">${rc}</span></div>
    ${equipped ? '' : `<div class="btn small red" data-a="salv">Salvage <span class="dia">${salvageValue(it)}</span></div>`}</div>
    ${it.kind === 'melee' || it.kind === 'bow' ? `<div class="infuse"><div class="ih">Emerald infusion — give this weapon a type</div><div class="ig">${Object.entries(INFUSIONS).map(([id, F]) => {
      const cur = it.inf && it.inf.id === id, next = cur ? it.inf.lvl + 1 : 1, max = cur && it.inf.lvl >= 3, cost = INFUSE_COST[Math.min(3, next)];
      return `<div class="btn small inf${max || (S.emeralds || 0) < cost ? ' dis' : ''}${cur ? ' on' : ''}" data-a="inf" data-t="${id}" style="--ic:${F.col}" title="${F.t(Math.min(3, next))}">${F.name} ${max ? 'III · max' : `${ROMAN[next]} · <span class="emr">${cost}</span>`}</div>`;
    }).join('')}</div>${it.inf ? '<div class="desc">Changing to another type starts it again at I.</div>' : ''}</div>` : ''}
    <div class="acts"><div class="btn small${S.diamonds < 60 ? ' dis' : ''}" data-a="buyE">Buy an emerald · <span class="dia">60</span></div></div>`;
  $('smithDet').onclick = e => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    if (a.dataset.a === 'up') { if (S.diamonds < uc || it.up >= MAX_UP) return; S.diamonds -= uc; it.up++; api.sfx.clang(); api.toast(`${it.name} is now +${it.up}`, RARITIES[it.rarity].col, 'Upgraded'); api.recalc(); }
    if (a.dataset.a === 're') {
      if (S.diamonds < rc) return; S.diamonds -= rc;
      const fresh = makeItem(it.kind, it.base, it.rarity, it.level, it.mat);
      it.perks = fresh.perks.filter(p => p.id !== 'mark').concat(it.perks.filter(p => p.id === 'mark'));
      api.sfx.clang(); api.sfx.magic('spirit'); api.recalc();
    }
    if (a.dataset.a === 'salv') { salvage(it); smith.sel = null; }
    if (a.dataset.a === 'buyE') { if (S.diamonds < 60) return; S.diamonds -= 60; S.emeralds = (S.emeralds || 0) + 1; api.sfx.emerald(); }
    if (a.dataset.a === 'inf') {
      const id = a.dataset.t, cur = it.inf && it.inf.id === id, next = cur ? it.inf.lvl + 1 : 1, cost = INFUSE_COST[next];
      if (next > 3 || (S.emeralds || 0) < cost) return;
      S.emeralds -= cost; it.inf = { id, lvl: next };
      api.sfx.clang(); api.sfx.magic('spirit'); api.toast(`${it.name}: ${INFUSIONS[id].name} ${ROMAN[next]}`, INFUSIONS[id].col, 'Infused'); api.equipVisuals();
    }
    renderSmith(); renderHudIcons(); api.persist(false);
  };
}

// ------------------------------------------------------------------ missions ------------------------------------------------------------------
const artCache = {};
function missionArt(theme) {
  if (artCache[theme]) return artCache[theme];
  const T = THEMES[theme], t = masonry(T.wall[0], T.wall[1], 5, 128);
  const c = document.createElement('canvas'); c.width = 256; c.height = 160; const g = c.getContext('2d');
  g.fillStyle = g.createPattern(t.map.image, 'repeat'); g.fillRect(0, 0, 256, 160);
  const gr = g.createRadialGradient(128, 100, 10, 128, 90, 150); gr.addColorStop(0, `rgba(${theme === 'frost' ? '120,190,255' : theme === 'temple' ? '90,255,190' : theme === 'spire' ? '255,60,40' : '255,150,60'},0.55)`); gr.addColorStop(0.6, 'rgba(0,0,0,0.3)'); gr.addColorStop(1, 'rgba(0,0,0,0.85)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 160);
  // an archway silhouette
  g.fillStyle = 'rgba(0,0,0,0.75)'; g.beginPath(); g.moveTo(98, 160); g.lineTo(98, 86); g.arc(128, 86, 30, Math.PI, 0); g.lineTo(158, 160); g.fill();
  if (artCache) artCache[theme] = c.toDataURL();
  return artCache[theme];
}
// the map: three parchment maps, levels in order along a path. 1-8, 2-10 and 3-25 are boss levels.
const mapArt = {};
function nodePos(n) {
  const rows = n <= 10 ? 2 : 5, per = Math.ceil(n / rows), out = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / per), col = i % per, c = row % 2 ? per - 1 - col : col;
    const x = 9 + c / Math.max(1, per - 1) * 82, y = 86 - row / Math.max(1, rows - 1) * 70;
    out.push([x + Math.sin(i * 2.3) * 2.5, y + Math.cos(i * 1.7) * (rows > 2 ? 2.5 : 6)]);
  }
  return out;
}
function drawMapArt(mi) {
  if (mapArt[mi]) return mapArt[mi];
  const M = api.MAPS[mi], W = 900, H = 520, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  let seed = 11 + mi * 97; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const gr = g.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, W * 0.62);
  gr.addColorStop(0, mi === 1 ? '#e2e4dc' : mi === 2 ? '#e8d0c0' : '#ead8ac'); gr.addColorStop(1, mi === 1 ? '#7a8a90' : mi === 2 ? '#8a5a48' : '#9a7444');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(70,45,20,${R() * 0.07})`; g.fillRect(R() * W, R() * H, 1 + R() * 2, 1 + R() * 2); }
  for (let i = 0; i < 14; i++) { const x = R() * W, y = R() * H, r = 20 + R() * 70; const s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, 'rgba(90,60,25,0.12)'); s.addColorStop(1, 'rgba(90,60,25,0)'); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); }
  g.strokeStyle = 'rgba(60,35,15,0.55)'; g.lineWidth = 1.4;
  // sketched scenery: mountains, trees, and a river or two
  for (let i = 0; i < 26; i++) { const x = R() * W, y = 30 + R() * (H - 60), s = 12 + R() * 22; g.beginPath(); g.moveTo(x - s, y); g.lineTo(x, y - s * 1.2); g.lineTo(x + s, y); g.stroke(); g.beginPath(); g.moveTo(x, y - s * 1.2); g.lineTo(x + s * 0.3, y - s * 0.5); g.stroke(); }
  for (let i = 0; i < 60; i++) { const x = R() * W, y = R() * H; g.beginPath(); g.arc(x, y - 6, 4 + R() * 3, 0, 7); g.stroke(); g.beginPath(); g.moveTo(x, y - 2); g.lineTo(x, y + 4); g.stroke(); }
  g.strokeStyle = mi === 1 ? 'rgba(40,80,120,0.5)' : 'rgba(40,70,100,0.35)'; g.lineWidth = 3;
  for (let k = 0; k < (mi === 1 ? 3 : 1); k++) { g.beginPath(); let x = R() * W, y = 0; g.moveTo(x, y); while (y < H) { y += 20; x += (R() - 0.5) * 40; g.lineTo(x, y); } g.stroke(); }
  if (mi === 2) { g.fillStyle = 'rgba(50,20,15,0.7)'; g.fillRect(W - 120, 20, 26, 70); g.beginPath(); g.moveTo(W - 126, 22); g.lineTo(W - 107, -4); g.lineTo(W - 88, 22); g.fill(); }
  // the path between levels
  const P = nodePos(M.n).map(([x, y]) => [x / 100 * W, y / 100 * H]);
  g.strokeStyle = 'rgba(80,30,15,0.75)'; g.lineWidth = 3; g.setLineDash([9, 8]); g.beginPath();
  P.forEach(([x, y], i) => i ? g.quadraticCurveTo((P[i - 1][0] + x) / 2 + (i % 2 ? 18 : -18), (P[i - 1][1] + y) / 2 + (i % 2 ? -14 : 14), x, y) : g.moveTo(x, y)); g.stroke(); g.setLineDash([]);
  // compass and title
  g.font = 'italic 26px Georgia'; g.fillStyle = 'rgba(60,30,10,0.8)'; g.fillText(M.name, 24, 40);
  g.save(); g.translate(W - 60, H - 60); g.strokeStyle = 'rgba(60,30,10,0.6)'; g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, 30, 0, 7); g.stroke(); for (let k = 0; k < 4; k++) { g.rotate(Math.PI / 2); g.beginPath(); g.moveTo(0, -34); g.lineTo(6, 0); g.lineTo(-6, 0); g.closePath(); g.stroke(); } g.restore();
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.7); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(40,20,5,0.55)'); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  return (mapArt[mi] = c.toDataURL());
}
const mis = { map: 0, sel: 0, d: 0 };
function renderMissions() {
  const S = api.save, L = api.LEVELS, D = api.DIFFS, MP = api.MAPS; S.lv = S.lv || {};
  const mapOpen = mi => mi === 0 || !!S.lv['1-8'];
  const isOpen = i => { const v = L[i]; if (!mapOpen(v.map)) return false; if (v.n === 1) return true; return !!S.lv[L[i - 1].id]; };
  // start where the hunter left off: the first unbeaten open level of the last map played
  const lm = Math.min(Math.max(0, S.lastMission || 0), L.length - 1), last = L[lm]; mis.map = last.map;
  const pick = mi => { const idx = L.map((v, i) => i).filter(i => L[i].map === mi && isOpen(i)); return idx.find(i => !S.lv[L[i].id]) ?? idx[idx.length - 1] ?? L.findIndex(v => v.map === mi); };
  if (!mapOpen(mis.map)) mis.map = 0;
  mis.sel = pick(mis.map); mis.d = Math.min(S.lastDiff || 0, S.diffUnlocked);
  const draw = () => {
    $('mTabs').innerHTML = MP.map((m, i) => `<div class="mtab${i === mis.map ? ' on' : ''}${mapOpen(i) ? '' : ' lock'}" data-m="${i}"><b>Map ${i + 1}</b> ${m.name}<span>${mapOpen(i) ? `${L.filter(v => v.map === i && S.lv[v.id]).length} / ${m.n}` : 'Beat 1-8 to unlock'}</span></div>`).join('');
    const pos = nodePos(MP[mis.map].n);
    $('mapArea').style.backgroundImage = `url(${drawMapArt(mis.map)})`;
    $('mapArea').innerHTML = L.map((v, i) => [v, i]).filter(([v]) => v.map === mis.map).map(([v, i]) => {
      const [x, y] = pos[v.n - 1], open = isOpen(i), done = S.lv[v.id];
      return `<div class="node${open ? '' : ' lock'}${done ? ' done' : open ? ' next' : ''}${v.boss ? ' boss' : ''}${v.giant ? ' giant' : ''}${i === mis.sel ? ' sel' : ''}" data-i="${i}" style="left:${x}%;top:${y}%">
        <span class="id">${v.boss ? (v.giant ? '☠' : '☠') : v.id}</span>${done ? `<span class="best">${D[done - 1].name}</span>` : ''}${!open ? '<span class="lk"></span>' : ''}${v.boss ? `<span class="tag">${v.id} ${v.giant ? 'GIANT BOSS' : 'BOSS'}</span>` : ''}</div>`;
    }).join('');
    const v = L[mis.sel], open = isOpen(mis.sel), lvl = v.lvl + D[mis.d].add;
    const odds = rarityOdds(api.ST.lucky || 0, 0, D[mis.d].boost + v.lvl / 40);
    $('mInfo').innerHTML = `<div class="lvid">${v.id}${v.boss ? ` <span style="color:#ff7a5a">${v.giant ? 'GIANT BOSS' : 'BOSS'}</span>` : ''}</div><div class="lvname">${v.name}</div>
      <div class="lvdesc">${open ? v.desc : 'Locked — beat the level before it first.'}</div>
      <div class="lvstats">Enemy level <b>${lvl}</b> · your level <b>${S.level}</b>${lvl > S.level + 6 ? ' <span style="color:#ff6a5a">(dangerous!)</span>' : ''}<br>${v.boss ? `Boss: <b>${v.giant ? 'The Colossus' : api.bossName(v.boss)}</b> · ` : ''}Mini-bosses: <b>${v.minis}</b>${S.lv[v.id] ? `<br>Best: difficulty <b>${D[S.lv[v.id] - 1].name}</b>` : ''}</div>
      <div class="odds">${odds.map((p, i) => p > 0.0005 ? `<span style="color:${RARITIES[i].col}">${RARITIES[i].name} ${(p * 100).toFixed(p < 0.01 ? 2 : 1)}%</span>` : '').join(' ')}</div>`;
    $('mDiffs').innerHTML = D.map((d, i) => `<div class="d8${i === mis.d ? ' on' : ''}${i > S.diffUnlocked ? ' lock' : ''}" data-d="${i}" title="${i > S.diffUnlocked ? 'Beat a boss level on ' + D[i - 1].name + ' to unlock' : d.desc}">${d.name}</div>`).join('');
    $('mDiffT').textContent = `Difficulty ${D[mis.d].name} — ${D[mis.d].desc}`;
    $('mGo').classList.toggle('dis', !open);
    const ri = api.runInfo(); $('mCont').classList.toggle('hidden', !(ri && ri.R.mi === mis.sel)); if (ri && ri.R.mi === mis.sel) $('mCont').textContent = `Continue from checkpoint ${ri.R.cp + 1} (difficulty ${D[ri.R.diff].name})`;
  };
  draw();
  $('mTabs').onclick = e => { const t = e.target.closest('.mtab'); if (!t || t.classList.contains('lock')) { if (t) api.sfx.error(); return; } mis.map = +t.dataset.m; mis.sel = pick(mis.map); api.sfx.click(); draw(); };
  $('mapArea').onclick = e => { const n = e.target.closest('.node'); if (!n) return; mis.sel = +n.dataset.i; api.sfx.click(); draw(); };
  $('mapArea').ondblclick = e => { const n = e.target.closest('.node'); if (n && isOpen(+n.dataset.i)) api.startMission(+n.dataset.i, mis.d); };
  $('mDiffs').onclick = e => { const c = e.target.closest('.d8'); if (!c || c.classList.contains('lock')) return; mis.d = +c.dataset.d; api.sfx.click(); draw(); };
  $('mCont').onclick = () => api.continueRun();
  $('mGo').onclick = () => { if (isOpen(mis.sel)) api.startMission(mis.sel, mis.d); else api.sfx.error(); };
}

// ------------------------------------------------------------------ settings ------------------------------------------------------------------
function renderSettings() {
  const s = api.save.set;
  $('setMusic').value = s.music; $('setSfx').value = s.sfx; $('setQ').value = s.q; $('setShake').value = s.shake; $('setNums').value = s.nums; $('setFps').value = s.fps;
  $('setMusic').oninput = e => { s.music = +e.target.value; api.setVolumes(); };
  $('setSfx').oninput = e => { s.sfx = +e.target.value; api.setVolumes(); };
  $('setQ').onchange = e => { s.q = +e.target.value; api.applyQuality(); api.persist(false); };
  $('setShake').onchange = e => { s.shake = +e.target.value; api.persist(false); };
  $('setNums').onchange = e => { s.nums = +e.target.value; api.persist(false); };
  $('setFps').onchange = e => { s.fps = +e.target.value; api.persist(false); };
  $('setHit').value = s.hitbox || 0; $('setHit').onchange = e => { s.hitbox = +e.target.value; api.persist(false); };
}

// ------------------------------------------------------------------ world labels ------------------------------------------------------------------
const labels = new Set();
export function label(text, col, hunter = false) {
  const el = document.createElement('div'); el.className = 'lab' + (hunter ? ' hunter' : ''); el.style.setProperty('--c', col); el.textContent = text;
  $('labels').appendChild(el); labels.add(el); return el;
}
export function unlabel(el) { el.remove(); labels.delete(el); }
export function clearLabels() { for (const l of labels) l.remove(); labels.clear(); }
const tv = new THREE.Vector3();
export function updateLabels(camera, drops) {
  const H = api.H;
  for (const d of drops) {
    if (!d.label) continue;
    const dist = Math.hypot(d.pos.x - H.pos.x, d.pos.z - H.pos.z);
    if (dist > 16) { d.label.style.display = 'none'; continue; }
    d.label.style.display = '';
    tv.set(d.pos.x, (d.kind === 'gear' ? 0.9 : 1.3), d.pos.z).project(camera);
    d.label.style.transform = `translate(${(tv.x * 0.5 + 0.5) * innerWidth}px, ${(-tv.y * 0.5 + 0.5) * innerHeight}px) translate(-50%,-100%)`;
  }
}

// the parchment on the Mission Table
export function mapTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 290; const g = c.getContext('2d');
  const gr = g.createRadialGradient(256, 145, 30, 256, 145, 300); gr.addColorStop(0, '#e8d6a8'); gr.addColorStop(1, '#9a7a48');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 290);
  for (let i = 0; i < 2000; i++) { g.fillStyle = `rgba(80,50,20,${Math.random() * 0.06})`; g.fillRect(Math.random() * 512, Math.random() * 290, 2, 2); }
  g.strokeStyle = 'rgba(70,40,15,0.75)'; g.lineWidth = 2;
  const pts = [[70, 220], [150, 170], [240, 200], [330, 120], [430, 70]];
  g.setLineDash([6, 6]); g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); g.setLineDash([]);
  for (const [x, y] of pts) { g.fillStyle = '#7a1a10'; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); g.strokeStyle = '#3a1a08'; g.stroke(); }
  g.font = 'italic 18px Georgia'; g.fillStyle = 'rgba(60,30,10,0.85)'; g.fillText('The Hunter-Legends', 300, 260);
  for (let i = 0; i < 18; i++) { g.strokeStyle = 'rgba(70,40,15,0.35)'; g.beginPath(); const x = Math.random() * 512, y = Math.random() * 290; g.moveTo(x, y); g.lineTo(x + 10, y - 14); g.lineTo(x + 20, y); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
