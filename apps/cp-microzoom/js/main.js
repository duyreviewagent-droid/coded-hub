'use strict';
// Boot: build the world, hook up mouse/keyboard/trackpad, preload the big pictures, show the title.

const Q = new URLSearchParams(location.search);
window.TIMERLOOP = Q.has('timerloop');

buildTree();
Z.cv = $('cv'); Z.c = Z.cv.getContext('2d');
resize();
const saved = Q.has('fresh') ? null : loadGame();
function startView() {
  const sv = saved && saved.view && W.nodes[saved.view.id];
  if (sv && !Q.has('go')) { const m = md(); setAnchor(sv, { x: Z.W / 2 + saved.view.x * m, y: Z.H / 2 + saved.view.y * m, r: saved.view.r * m }); }
  else { const n = W.nodes[Q.get('go')] || W.nodes.earth; setAnchor(n, { x: Z.W / 2, y: Z.H / 2, r: md() * (Q.has('fit') ? +Q.get('fit') : (n.fit || 0.36)) }); }
  clampCam(); reanchor();
}
startView();
$('discCount').textContent = UI.disc.size; $('photoCount').textContent = UI.photos.length;
$('bMusic').classList.toggle('off', !UI.musicOn); $('bSfx').classList.toggle('off', !UI.sfxOn);
AU_.music = UI.musicOn; AU_.sfx = UI.sfxOn;
window.addEventListener('resize', () => { resize(); buildLadder(); });

// ---------- per-frame ----------
let discTimer = 0;
Z.onFrame = dt => {
  if (!UI.started) return;
  updateHUD();
  stepTour(dt);
  discTimer += dt; if (discTimer > 0.25) { discTimer = 0; checkDiscoveries(); }
  MUSIC.update(Z.logW, Z.logWVel);
  if (performance.now() - UI.lastSave > 30000) { UI.lastSave = performance.now(); saveGame(true); }
  if (keys.size) keyMove(dt);
};
Z.onArrive = () => { SFX.arrive(); };
let limitT = 0;
Z.onLimit = a => {
  if (!UI.started || performance.now() - limitT < 5000) return;
  limitT = performance.now(); SFX.bump();
  const kids = a.kids.slice().sort((p, q) => q.size - p.size).slice(0, 3).map(k => '<b>' + k.name + '</b>');
  toast(kids.length ? `Nothing smaller right here — aim at ${kids.join(', ')} (the labels and glowing dots) to keep going` : `That's as close as you can get to <b>${a.name}</b>`);
};

// ---------- mouse / trackpad ----------
let drag = null, downAt = null, lastClick = 0;
const cv = Z.cv;
cv.addEventListener('wheel', e => {
  e.preventDefault(); if (!UI.started) return;
  stopTour(); if (Z.fly) { Z.fly = null; reanchor(); }
  let d = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
  d = clamp(d, -120, 120);
  Z.zoomQ = clamp(Z.zoomQ - d * (e.ctrlKey ? 0.012 : 0.0028), -2.5, 2.5);
  Z.zoomQF = { x: e.clientX, y: e.clientY };
  Z.zoomVel = 0;
}, { passive: false });
let gScale = 1;
window.addEventListener('gesturestart', e => { e.preventDefault(); gScale = 1; });
window.addEventListener('gesturechange', e => { e.preventDefault(); if (!UI.started) return; stopTour(); Z.fly = null; Z.zoomQ += Math.log(e.scale / gScale); Z.zoomQF = { x: e.clientX || Z.W / 2, y: e.clientY || Z.H / 2 }; gScale = e.scale; });
window.addEventListener('gestureend', e => e.preventDefault());
cv.addEventListener('pointerdown', e => {
  if (!UI.started) return;
  cv.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, moved: 0, t: performance.now(), vx: 0, vy: 0 };
  Z.panVel.x = Z.panVel.y = 0;
});
cv.addEventListener('pointermove', e => {
  Z.mouse.x = e.clientX; Z.mouse.y = e.clientY;
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.moved > 4) {
      if (Z.fly) { Z.fly = null; reanchor(); } stopTour();
      pan(dx, dy); cv.classList.add('drag');
      const now = performance.now(), ddt = Math.max(1, now - drag.t) / 1000;
      drag.vx = lerp(drag.vx, dx / ddt, 0.4); drag.vy = lerp(drag.vy, dy / ddt, 0.4); drag.t = now;
    }
    drag.x = e.clientX; drag.y = e.clientY;
    return;
  }
  hover(e.clientX, e.clientY);
});
cv.addEventListener('pointerup', e => {
  if (!drag) return;
  cv.classList.remove('drag');
  if (drag.moved <= 4) clickAt(e.clientX, e.clientY);
  else if (performance.now() - drag.t < 60) { Z.panVel.x = drag.vx; Z.panVel.y = drag.vy; }
  drag = null;
});
cv.addEventListener('pointerleave', () => { $('tip').style.display = 'none'; Z.hover = null; });
function hover(x, y) {
  if (!UI.started) return;
  const h = hitTest(x, y);
  if (h !== Z.hover) { Z.hover = h; if (h) SFX.tick(); }
  cv.classList.toggle('point', !!h);
  const tip = $('tip');
  if (h) { tip.innerHTML = `<b>${h.name}</b><small>${h.kind || ''} · ${fmtShort(h.size)}</small>`; tip.style.display = 'block'; tip.style.left = Math.min(x + 16, Z.W - 290) + 'px'; tip.style.top = (y + 18) + 'px'; }
  else tip.style.display = 'none';
}
function clickAt(x, y) {
  const now = performance.now(), dbl = now - lastClick < 320; lastClick = now;
  const h = hitTest(x, y);
  stopTour();
  if (dbl) {
    if (h) flyTo(h); else { Z.zoomFocus = { x, y }; Z.zoomVel = 2.2; }
    return;
  }
  if (h) { SFX.click(); openInfo(h); }
  else closeInfo();
}

// ---------- keyboard ----------
const keys = new Set();
function keyMove(dt) {
  let z = 0, px = 0, py = 0;
  if (keys.has('ArrowUp') || keys.has('w') || keys.has('=') || keys.has('+')) z += 1;
  if (keys.has('ArrowDown') || keys.has('s') || keys.has('-') || keys.has('_')) z -= 1;
  if (keys.has('ArrowLeft') || keys.has('a')) px += 1;
  if (keys.has('ArrowRight') || keys.has('d')) px -= 1;
  if (z) { if (Z.fly) { Z.fly = null; reanchor(); } stopTour(); zoomAt(Math.exp(z * 2.4 * dt), Z.W / 2, Z.H / 2); }
  if (px || py) { stopTour(); pan(px * 600 * dt, py * 600 * dt); }
}
window.addEventListener('keydown', e => {
  if (e.target === $('search')) {
    if (e.key === 'Escape') { $('search').value = ''; doSearch(''); $('search').blur(); }
    else if (e.key === 'Enter') pickResult(resSel);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); resSel = clamp(resSel + (e.key === 'ArrowDown' ? 1 : -1), 0, results.length - 1); $('results').querySelectorAll('div').forEach((d, i) => d.classList.toggle('sel', i === resSel)); }
    return;
  }
  if (e.metaKey || e.ctrlKey) return;
  if (!UI.started) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); begin(); } return; }
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 's', 'a', 'd', '=', '+', '-', '_'].includes(k)) { e.preventDefault(); keys.add(k); return; }
  switch (k) {
    case ' ': e.preventDefault(); SFX.click(); startTour(); break;
    case 'f': case '/': e.preventDefault(); $('search').focus(); break;
    case 'c': takePhoto(); break;
    case 'i': UI.info ? closeInfo() : openInfo(Z.cam.a); break;
    case 'm': toggleMusic(); break;
    case 'n': toggleSfx(); break;
    case 'p': Z.still = !Z.still; $('pausedTag').style.display = Z.still ? 'block' : 'none'; break;
    case 'h': case '?': openHelp(); break;
    case 'u': case 'Backspace': if (Z.cam.a.p) { stopTour(); flyTo(Z.cam.a.p); } else SFX.bump(); break;
    case 'Escape': if (!$('modal').classList.contains('hidden')) closeModal(); else if (UI.info) closeInfo(); else stopTour(); break;
  }
});
window.addEventListener('keyup', e => { keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key); });
window.addEventListener('blur', () => keys.clear());

// ---------- buttons ----------
function toggleMusic() { UI.musicOn = !UI.musicOn; MUSIC.setMusic(UI.musicOn); $('bMusic').classList.toggle('off', !UI.musicOn); saveGame(); }
function toggleSfx() { UI.sfxOn = !UI.sfxOn; MUSIC.setSfx(UI.sfxOn); $('bSfx').classList.toggle('off', !UI.sfxOn); saveGame(); }
$('bTour').onclick = () => { SFX.click(); startTour(); };
$('bPhoto').onclick = () => takePhoto();
$('bAlbum').onclick = openAlbum;
$('bCollect').onclick = openCollection;
$('bMusic').onclick = toggleMusic;
$('bSfx').onclick = toggleSfx;
$('bHelp').onclick = openHelp;
$('infoClose').onclick = closeInfo;
$('infoGo').onclick = () => { if (UI.info) { stopTour(); flyTo(UI.info); } };
$('infoSnap').onclick = () => { if (UI.info) takePhoto(UI.info); };
$('modalClose').onclick = closeModal;
$('modal').addEventListener('pointerdown', e => { if (e.target === $('modal')) closeModal(); });
$('search').addEventListener('input', e => doSearch(e.target.value));
$('search').addEventListener('blur', () => setTimeout(() => $('results').classList.remove('open'), 150));
document.querySelectorAll('button').forEach(b => b.addEventListener('mousedown', () => { if (UI.started && b.id !== 'bPhoto') SFX.tick(); }));

// ---------- preload the big pictures so zooming stays smooth ----------
const scratch = document.createElement('canvas'); scratch.width = scratch.height = 8;
const sc = scratch.getContext('2d');
const PRE = [];
PRE.push(() => earthTexture());
PRE.push(() => earthGlobe(W.nodes.earth, 1024));
for (const n of W.list) PRE.push(() => { try { n.draw(sc, 200, 0, n, { x: 0, y: 0, r: 200 }); } catch (e) { console.warn('draw', n.id, e); } });
PRE.push(() => earthGlobe(W.nodes.earth, 2048));
for (const n of W.list) PRE.push(() => { try { n.draw(sc, 600, 0, n, { x: 0, y: 0, r: 600 }); } catch (e) { } });
let preI = 0;
function preload() {
  const t0 = performance.now();
  while (preI < PRE.length && performance.now() - t0 < 60) PRE[preI++]();
  $('loadFill').style.width = (40 + preI / PRE.length * 60) + '%';
  if (preI >= PRE.length && $('startBtn').disabled) { $('startBtn').disabled = false; $('startBtn').textContent = saved && saved.view ? 'CONTINUE' : 'START'; }
  if (preI < PRE.length) setTimeout(preload, 0); else { $('loadBar').style.opacity = 0; freeTextures(); }
}

function begin() {
  if (UI.started || $('startBtn').disabled) return;
  UI.started = true;
  MUSIC.start(); MUSIC.setMusic(UI.musicOn); MUSIC.setSfx(UI.sfxOn);
  $('title').classList.add('gone'); $('hud').classList.remove('hidden'); setTimeout(() => $('title').style.display = 'none', 900);
  buildLadder(); UI.lastSave = performance.now();
  SFX.discover();
  if (!saved || !saved.view) setTimeout(() => toast('Scroll to zoom in · click anything to learn about it · Space = auto zoom'), 900);
}
$('startBtn').onclick = begin;

window.onPhotosReady = () => {
// ---------- test hooks ----------
// ?go=ID&fit=0.4  start at a node  ·  ?start=1 skip the title  ·  ?info=ID open its panel
// ?tour=1 start auto-zoom  ·  ?collect=1 / ?album=1 / ?help=1 open those
if (Q.has('start') || Q.has('selftest')) {
  while (preI < 2) PRE[preI++]();
  $('startBtn').disabled = false; begin();
  if (Q.has('info')) openInfo(W.nodes[Q.get('info')]);
  if (Q.has('tour')) startTour();
  if (Q.has('collect')) { W.list.forEach(n => UI.disc.add(n.id)); openCollection(); }
  if (Q.has('help')) openHelp();
}
if (Q.has('icon')) {
  // the app icon: a magnifying glass with the universe → Earth → a cell → an atom nested inside
  const S = 1024, ic = document.createElement('canvas'); ic.width = ic.height = S;
  ic.style.cssText = 'position:fixed;left:0;top:0;z-index:99;width:1024px;height:1024px';
  const g = ic.getContext('2d');
  const bg = g.createLinearGradient(0, 0, S, S); bg.addColorStop(0, '#16224a'); bg.addColorStop(1, '#05070f');
  g.fillStyle = bg; g.beginPath(); g.roundRect(40, 40, S - 80, S - 80, 200); g.fill();
  const cx = 450, cy = 450, R0 = 330;
  g.save(); g.translate(cx, cy);
  g.beginPath(); g.arc(0, 0, R0, 0, TAU); g.clip();
  g.fillStyle = '#000'; g.fillRect(-R0, -R0, R0 * 2, R0 * 2);
  const layer = (id, r, k) => { const n = W.nodes[id]; g.save(); g.beginPath(); g.arc(0, 0, r, 0, TAU); g.clip(); g.drawImage(renderPic(n, Math.round(r * 2 * k)), -r * k, -r * k, r * 2 * k, r * 2 * k); g.restore(); g.strokeStyle = 'rgba(140,220,255,0.8)'; g.lineWidth = 6; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); };
  layer('milkyWay', R0, 1.25); layer('earth', 225, 1.25); layer('cell', 140, 1.2); layer('carbon', 70, 1.6);
  g.restore();
  g.strokeStyle = '#d8e6f5'; g.lineWidth = 44; g.beginPath(); g.arc(cx, cy, R0 + 22, 0, TAU); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 10; g.beginPath(); g.arc(cx, cy, R0 + 30, 3.6, 4.6); g.stroke();
  g.lineCap = 'round'; g.strokeStyle = '#8a95a8'; g.lineWidth = 90; g.beginPath(); g.moveTo(cx + 270, cy + 270); g.lineTo(870, 870); g.stroke();
  g.strokeStyle = '#c8d2e0'; g.lineWidth = 30; g.beginPath(); g.moveTo(cx + 285, cy + 265); g.lineTo(860, 840); g.stroke();
  document.body.appendChild(ic);
  const out = document.createElement('pre'); out.id = 'iconData'; out.textContent = ic.toDataURL('image/png'); out.style.display = 'none'; document.body.appendChild(out);
}
if (Q.has('thumbs')) {
  // every object's picture in one sheet (for checking the art)
  const per = 10, sz = 140, list = W.list.slice(+(Q.get('from') || 0), +(Q.get('from') || 0) + 60);
  const sheet = document.createElement('canvas'); sheet.width = per * sz; sheet.height = Math.ceil(list.length / per) * (sz + 18);
  sheet.style.cssText = 'position:fixed;left:0;top:0;z-index:99;background:#111';
  const g = sheet.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, sheet.width, sheet.height);
  list.forEach((n, i) => { const x = (i % per) * sz, y = Math.floor(i / per) * (sz + 18); g.drawImage(renderPic(n, sz - 6), x + 3, y + 3); g.fillStyle = '#fff'; g.font = '11px sans-serif'; g.fillText(n.name.slice(0, 22), x + 4, y + sz + 10); });
  document.body.appendChild(sheet);
}
if (Q.has("prof")) { const s3 = document.createElement("script"); s3.src = "js/prof.js"; s3.onload = () => setTimeout(window.prof, 50); document.body.appendChild(s3); }
if (Q.has("selftest")) { const sc2 = document.createElement('script'); sc2.src = 'js/selftest.js'; sc2.onload = () => setTimeout(window.selftest, 50); document.body.appendChild(sc2); }
};
schedule();
// real photos first (they replace drawings), then build the big pictures
$('startBtn').textContent = 'Loading pictures…';
loadPhotos(() => { $('loadFill').style.width = (PHOTO.ready / Math.max(1, PHOTO.total) * 40) + '%'; }).then(() => {
  UI.thumbs.clear();
  if (!Q.has('nopre')) { $('startBtn').textContent = 'Loading…'; preload(); } else { $('startBtn').disabled = false; $('startBtn').textContent = 'START'; }
  if (window.onPhotosReady) window.onPhotosReady();
});
