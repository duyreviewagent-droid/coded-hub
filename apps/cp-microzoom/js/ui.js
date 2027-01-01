'use strict';
// Everything on top of the zoom: the powers-of-ten ladder, scale bar, info panel, search,
// collection, photo album, auto-zoom tour, saving and the moving starfield behind space scenes.

const $ = id => document.getElementById(id);
const CHAIN = ['universe', 'laniakea', 'virgoSC', 'localGroup', 'milkyWay', 'neighborhood', 'solarNeighbors', 'oort', 'solarSystem', 'inner', 'earthMoon', 'earth', 'plains', 'county', 'city', 'park', 'lawn', 'person', 'hand', 'skin', 'tissue', 'cell', 'nucleus', 'chromosome', 'dna', 'carbon', 'cNucleus', 'proton', 'upQuark', 'planck'];
const LADDER = [['universe', 'Universe'], ['laniakea', 'Supercluster'], ['localGroup', 'Galaxy group'], ['milkyWay', 'Galaxy'], ['solarNeighbors', 'Nearby stars'], ['oort', 'Oort cloud'], ['solarSystem', 'Solar System'], ['sun', 'Star'], ['earth', 'Planet'], ['city', 'City'], ['park', 'Park'], ['person', 'Person'], ['ant', 'Insect'], ['tardigrade', 'Water bear'], ['cell', 'Cell'], ['bacterium', 'Bacterium'], ['virus', 'Virus'], ['dna', 'DNA'], ['carbon', 'Atom'], ['cNucleus', 'Nucleus'], ['proton', 'Proton'], ['upQuark', 'Quark'], ['planck', 'Planck length']];
const COMPARE = {
  27: 'the whole observable universe', 26: 'the biggest structures in the universe', 25: 'giant walls of galaxies', 24: 'superclusters of galaxies', 23: 'groups and clusters of galaxies',
  22: 'the gap between big galaxies', 21: 'a whole galaxy', 20: 'small dwarf galaxies', 19: 'a big chunk of a spiral arm', 18: 'star clusters and nebulae',
  17: 'the distance to the nearest stars', 16: 'the Oort cloud of comets', 15: 'the edge of the Sun\'s influence', 14: 'the whole Solar System', 13: 'the Kuiper Belt',
  12: 'the orbits of the giant planets', 11: 'the orbits of the inner planets', 10: 'the Sun and nearby space', 9: 'the Sun, or the Moon\'s orbit', 8: 'Jupiter, or the Earth–Moon gap',
  7: 'a planet like Earth', 6: 'a country', 5: 'a big region of farmland', 4: 'a small city', 3: 'a neighbourhood',
  2: 'a city park', 1: 'a garden or a blue whale', 0: 'a person', '-1': 'a hand or a flower', '-2': 'a bee or a gold ring',
  '-3': 'an ant or a grain of sand', '-4': 'a hair, a dust mite or a water bear', '-5': 'a cell', '-6': 'bacteria and chromosomes', '-7': 'viruses',
  '-8': 'ribosomes and big proteins', '-9': 'DNA and small proteins', '-10': 'single atoms', '-11': 'the electron cloud of an atom', '-12': 'the inside of an atom (almost empty!)',
  '-13': 'empty space inside an atom', '-14': 'a big atomic nucleus', '-15': 'protons and neutrons', '-16': 'the inside of a proton', '-17': 'quarks and gluons',
  '-18': 'the smallest sizes ever measured',
};
const LOGMAX = 27, LOGMIN = -35;

const UI = {
  disc: new Set(), photos: [], info: null, tour: null, hoverPrev: null, tipFor: null,
  musicOn: true, sfxOn: true, lastSave: 0, started: false, thumbs: new Map(),
};

// ---------- save / load ----------
function saveGame(flash) {
  try {
    const cam = Z.cam, m = md();
    localStorage.setItem('mzi.save', JSON.stringify({
      disc: [...UI.disc], music: UI.musicOn, sfx: UI.sfxOn,
      view: { id: cam.a.id, x: (cam.x - Z.W / 2) / m, y: (cam.y - Z.H / 2) / m, r: cam.r / m },
    }));
    if (flash) { $('saved').classList.add('show'); setTimeout(() => $('saved').classList.remove('show'), 1200); }
  } catch (e) { }
}
function loadGame() {
  try {
    const s = JSON.parse(localStorage.getItem('mzi.save') || 'null');
    if (s) { (s.disc || []).forEach(id => W.nodes[id] && UI.disc.add(id)); UI.musicOn = s.music !== false; UI.sfxOn = s.sfx !== false; }
    UI.photos = JSON.parse(localStorage.getItem('mzi.photos') || '[]');
    return s;
  } catch (e) { return null; }
}
function savePhotos() {
  for (let tries = 0; tries < 30; tries++) {
    try { localStorage.setItem('mzi.photos', JSON.stringify(UI.photos)); return true; }
    catch (e) { if (!UI.photos.length) return false; UI.photos.pop(); }
  }
  return false;
}

// ---------- thumbnails ("pictures" of every object) ----------
function renderPic(n, px, t = 2) {
  const cv = document.createElement('canvas'); cv.width = cv.height = px;
  const c = cv.getContext('2d');
  const scene = !!n.bg && n.zoneI !== 'space';
  c.fillStyle = n.zoneI === 'space' || n.zoneI === 'quantum' ? '#03040a' : (n.zoneI === 'micro' ? '#0d1420' : '#0b1410');
  c.fillRect(0, 0, px, px);
  const k = scene ? 0.5 : (n.picK || (n.ext > 2 ? 0.42 / Math.min(n.ext, 2.6) : 0.4));
  c.translate(px / 2, px / 2);
  // the thing itself plus what's inside it (tiny marked things become dots)
  const tree = (m, x, y, r, depth) => {
    c.save(); c.translate(x, y);
    try { m.draw(c, r, t, m, { x, y, r }); } catch (e) { console.warn(m.id, e); }
    c.restore();
    if (depth > 1) return;
    for (const kid of m.kids) {
      const kr = r * kid.size / m.size, kx = x + kid.x * r, ky = y + kid.y * r;
      if (kr >= 2) tree(kid, kx, ky, kr, depth + 1);
      else if (kid.marker && depth === 0 && Math.abs(kx) < px / 2 && Math.abs(ky) < px / 2) { c.fillStyle = 'rgba(160,225,255,0.95)'; c.beginPath(); c.arc(kx, ky, Math.max(1.6, px / 90), 0, TAU); c.fill(); }
    }
  };
  tree(n, 0, 0, px * k, 0);
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (scene) { c.globalCompositeOperation = 'destination-in'; c.beginPath(); c.arc(px / 2, px / 2, px * 0.5, 0, TAU); c.fill(); c.globalCompositeOperation = 'destination-over'; c.fillStyle = '#05080f'; c.fillRect(0, 0, px, px); }
  return cv;
}
function thumb(n) { if (!UI.thumbs.has(n.id)) UI.thumbs.set(n.id, renderPic(n, 160)); return UI.thumbs.get(n.id); }

// ---------- HUD per frame ----------
function ladderY(lw) { const el = $('ladder'); return (LOGMAX - lw) / (LOGMAX - LOGMIN) * el.clientHeight; }
function buildLadder() {
  const el = $('ladder');
  el.querySelectorAll('.lad,.ladTick').forEach(e => e.remove());
  for (let p = 25; p >= -35; p -= 5) { const d = document.createElement('div'); d.className = 'ladTick'; d.style.top = ladderY(p) + 'px'; el.appendChild(d); }
  let lastY = -99;
  for (const [id, label] of LADDER) {
    const n = W.nodes[id]; if (!n) continue;
    const y = ladderY(Math.log10(n.size / (n.fit || 0.36) * 0.5 * (Z.W / md())));
    const d = document.createElement('div'); d.className = 'lad' + (y - lastY < 15 ? ' small' : '');
    if (y - lastY >= 15) lastY = y;
    d.style.top = y + 'px'; d.innerHTML = `<i></i><span>${label}</span>`; d.title = n.name;
    d.onclick = () => { stopTour(); SFX.click(); flyTo(n); };
    el.appendChild(d);
  }
}
function niceBar(maxPx) {
  const mpp = viewWidthM() / Z.W, target = mpp * maxPx;
  const e = Math.floor(Math.log10(target)); let v = Math.pow(10, e);
  for (const k of [5, 2, 1]) if (k * Math.pow(10, e) <= target) { v = k * Math.pow(10, e); break; }
  return { px: v / mpp, m: v };
}
let crumbKey = '';
function updateHUD() {
  const lw = Math.log10(viewWidthM());
  $('ladMarker').style.top = clamp(ladderY(lw), 0, $('ladder').clientHeight) + 'px';
  $('ladPow').textContent = '10' + sup(Math.round(lw)) + ' m';
  $('roWidth').textContent = 'Screen width: ' + fmtShort(viewWidthM());
  $('roPow').textContent = '≈ 10' + sup(Math.round(lw)) + ' m';
  const ce = Math.round(lw);
  $('compare').textContent = ce <= -33 ? 'The Planck length — the smallest size that makes sense in physics' : ce < -18 ? 'Far below anything ever measured — heading for the Planck length' : 'About the size of ' + (COMPARE[ce] || COMPARE[clamp(ce, -18, 27)]);
  const bar = niceBar(170);
  $('sbLine').style.width = bar.px + 'px'; $('sbText').textContent = fmtShort(bar.m);
  // breadcrumbs: the chain of things you're inside
  const chain = []; let n = Z.cam.a; while (n) { chain.unshift(n); n = n.p; }
  const key = chain.map(n => n.id).join('/');
  if (key !== crumbKey) {
    crumbKey = key;
    const show = chain.length > 5 ? [chain[0], null, ...chain.slice(-3)] : chain;
    $('crumbs').innerHTML = show.map((n, i) => n ? `<a data-id="${n.id}" class="${i === show.length - 1 ? 'cur' : ''}">${n.name}</a>` : '<i>…</i>').join(' <i>›</i> ');
    $('crumbs').querySelectorAll('a').forEach(a => a.onclick = () => { stopTour(); SFX.click(); flyTo(W.nodes[a.dataset.id]); });
  }
}

// ---------- discoveries ----------
let toastT = 0;
function toast(msg) { const t = $('toast'); t.innerHTML = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); }
function checkDiscoveries() {
  const m = md();
  for (const d of Z.drawn) {
    if (UI.disc.has(d.n.id) || d.a < 1) continue;
    if (d.T.r > m * 0.12 && d.T.r < m * 3 && Math.abs(d.T.x - Z.W / 2) < Z.W * 0.45 && Math.abs(d.T.y - Z.H / 2) < Z.H * 0.45) discover(d.n);
  }
}
function discover(n) {
  if (UI.disc.has(n.id)) return;
  UI.disc.add(n.id);
  $('discCount').textContent = UI.disc.size;
  if (UI.started && !Q.has('selftest')) { SFX.discover(); toast(`✨ New discovery: <b>${n.name}</b> &nbsp;(${UI.disc.size} / ${W.list.length})`); }
}

// ---------- info panel ----------
function openInfo(n) {
  UI.info = n; discover(n);
  const pic = $('infoPic'), c = pic.getContext('2d');
  c.clearRect(0, 0, pic.width, pic.height); c.drawImage(renderPic(n, 520, Z.t), 0, 0);
  $('infoKind').textContent = n.kind || '';
  $('infoName').textContent = n.name;
  $('infoSize').textContent = (n.size <= 1.01e-18 && n.id !== 'planck' ? 'Smaller than ' : 'Size: ') + fmtLen(n.size) + '  ·  ' + sci(n.size);
  const cred = typeof CREDITS !== 'undefined' && CREDITS.find(c => c.id === n.id || (n.id === 'pond' && c.id === 'aerial') || (['plains', 'county', 'city', 'park'].includes(n.id) && c.id === 'aerial') || (GLOBE[n.id] && c.id === 'planet-textures'));
  $('infoWhere').textContent = (n.where || '') + (cred ? `  📷 Real image: ${cred.author} (${cred.license})` : '');
  $('infoFacts').innerHTML = (n.facts || []).map(f => `<li>${f}</li>`).join('');
  let cmp = '';
  if (n.p) { const k = n.p.size / n.size; cmp = `You could line up <b>${k >= 1e4 ? '10' + sup(Math.round(Math.log10(k))) : nice(k)}</b> of these across ${n.p.name}.`; }
  const person = 1.7, rel = person / n.size;
  if (n.id !== 'person') cmp += rel > 1 ? ` A person is <b>${rel >= 1e4 ? '10' + sup(Math.round(Math.log10(rel))) : nice(rel)}×</b> bigger.` : ` It's <b>${1 / rel >= 1e4 ? '10' + sup(Math.round(Math.log10(1 / rel))) : nice(1 / rel)}×</b> bigger than a person.`;
  $('infoCompare').innerHTML = cmp;
  $('infoParent').innerHTML = ''; $('infoKids').innerHTML = '';
  if (n.p) $('infoParent').appendChild(chip(n.p));
  for (const k of n.kids) $('infoKids').appendChild(chip(k));
  $('infoKidsLabel').style.display = n.kids.length ? '' : 'none';
  $('info').classList.remove('closed');
  SFX.open();
}
function chip(n) { const b = document.createElement('button'); b.textContent = n.name; b.onclick = () => { stopTour(); openInfo(n); flyTo(n); }; return b; }
function closeInfo() { if (!UI.info) return; UI.info = null; $('info').classList.add('closed'); SFX.close(); }

// ---------- search ----------
let results = [], resSel = 0;
function doSearch(q) {
  q = q.trim().toLowerCase();
  const box = $('results');
  if (!q) { box.classList.remove('open'); results = []; return; }
  const score = n => {
    const nm = n.name.toLowerCase();
    if (nm === q) return 100; if (nm.startsWith(q)) return 80; if (nm.includes(q)) return 60;
    if ((n.aka || []).some(a => a === q)) return 70; if ((n.aka || []).some(a => a.startsWith(q))) return 50; if ((n.aka || []).some(a => a.includes(q))) return 35;
    if ((n.kind || '').toLowerCase().includes(q)) return 25;
    if ((n.facts || []).some(f => f.toLowerCase().includes(q))) return 10;
    return 0;
  };
  results = W.list.map(n => [score(n), n]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0] || b[1].size - a[1].size).slice(0, 12).map(x => x[1]);
  resSel = 0;
  box.innerHTML = results.length ? results.map((n, i) => `<div data-i="${i}" class="${i ? '' : 'sel'}"><span>${n.name}</span><small>${fmtShort(n.size)}</small></div>`).join('') : '<div><span>Nothing found — try "atom", "cell", "planet"…</span></div>';
  box.classList.add('open');
  box.querySelectorAll('div[data-i]').forEach(d => d.onmousedown = e => { e.preventDefault(); pickResult(+d.dataset.i); });
}
function pickResult(i) {
  const n = results[i]; if (!n) return;
  $('search').value = ''; $('results').classList.remove('open'); $('search').blur();
  stopTour(); flyTo(n, { cb: () => openInfo(n) }); SFX.click();
}

// ---------- modals: collection, album, help ----------
function openModal(title, sub, body) { $('modalTitle').textContent = title; $('modalSub').innerHTML = sub; $('modalBody').innerHTML = ''; $('modalBody').appendChild(body); $('modal').classList.remove('hidden'); SFX.open(); }
function closeModal() { if ($('modal').classList.contains('hidden')) return; $('modal').classList.add('hidden'); SFX.close(); }
function openCollection() {
  const grid = document.createElement('div'); grid.className = 'grid';
  const groups = [['space', '🌌 Space'], ['earth', '🌍 Earth'], ['micro', '🔬 Microscopic'], ['quantum', '⚛️ Quantum']];
  for (const [z, label] of groups) {
    const list = W.list.filter(n => n.zoneI === z).sort((a, b) => b.size - a.size);
    const head = document.createElement('div'); head.className = 'secHead'; head.textContent = `${label} — ${list.filter(n => UI.disc.has(n.id)).length} / ${list.length}`; grid.appendChild(head);
    for (const n of list) {
      const card = document.createElement('div'), got = UI.disc.has(n.id);
      card.className = 'card' + (got ? '' : ' locked');
      if (got) { const cv = thumb(n); const img = document.createElement('canvas'); img.width = img.height = 160; img.getContext('2d').drawImage(cv, 0, 0); card.appendChild(img); }
      else { const img = document.createElement('canvas'); img.width = img.height = 160; const g = img.getContext('2d'); g.fillStyle = '#0a0f1a'; g.fillRect(0, 0, 160, 160); g.fillStyle = 'rgba(150,190,255,0.3)'; g.font = '700 64px -apple-system'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 80, 84); card.appendChild(img); }
      card.insertAdjacentHTML('beforeend', `<div class="nm">${got ? n.name : '???'}</div><div class="sz">${fmtShort(n.size)}</div>`);
      if (got) card.onclick = () => { closeModal(); stopTour(); flyTo(n, { cb: () => openInfo(n) }); };
      grid.appendChild(card);
    }
  }
  openModal('📚 Collection', `You've found <b>${UI.disc.size}</b> of <b>${W.list.length}</b> things. Zoom around to find the rest — every one has its own picture and facts.`, grid);
}
function openAlbum() {
  const wrap = document.createElement('div');
  if (!UI.photos.length) { wrap.innerHTML = '<p style="font-size:15px;color:#cde">No pictures yet. Press <b>C</b> or the 📷 button to take a picture of whatever is on screen, or use "Save picture" on anything you click.</p>'; }
  const grid = document.createElement('div'); grid.className = 'grid photos'; wrap.appendChild(grid);
  UI.photos.forEach((p, i) => {
    const card = document.createElement('div'); card.className = 'card';
    card.innerHTML = `<img src="${p.img}"><div class="nm">${p.name}</div><div class="sz">${p.scale}</div>`;
    card.onclick = () => viewPhoto(i);
    grid.appendChild(card);
  });
  openModal('🖼️ Your pictures', `${UI.photos.length} picture${UI.photos.length === 1 ? '' : 's'} — click one to look closer or fly back there.`, wrap);
}
function viewPhoto(i) {
  const p = UI.photos[i]; if (!p) return;
  const wrap = document.createElement('div');
  wrap.innerHTML = `<img id="bigPhoto" src="${p.img}"><div class="row" style="display:flex;gap:8px;margin-top:12px"><button id="phGo">🔍 Go there</button><button id="phDl">💾 Save to Downloads</button><button id="phBack">← All pictures</button><button id="phDel">🗑️ Delete</button></div>`;
  openModal(p.name, p.scale + ' · ' + new Date(p.time).toLocaleString(), wrap);
  $('phBack').onclick = openAlbum;
  $('phDel').onclick = () => { UI.photos.splice(i, 1); savePhotos(); $('photoCount').textContent = UI.photos.length; openAlbum(); };
  const mac = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.savePhoto;
  if (mac) $('phDl').textContent = '💾 Save to Pictures';
  $('phDl').onclick = () => {
    const nm = p.name.replace(/[^a-z0-9 ]+/gi, '-');
    if (mac) { mac.postMessage({ name: nm, data: p.img }); toast('💾 Saved to Pictures › Microscopic-Zoom-In'); return; }
    const a = document.createElement('a'); a.href = p.img; a.download = nm + '.jpg'; a.click();
  };
  $('phGo').onclick = () => {
    closeModal(); const n = W.nodes[p.view && p.view.id]; if (!n) return;
    stopTour(); flyTo(n, { fit: p.view.r, cb: () => { const m = md(); Z.cam.x = Z.W / 2 + p.view.x * m; Z.cam.y = Z.H / 2 + p.view.y * m; reanchor(); } });
  };
}
function openHelp() {
  const d = document.createElement('div'); d.className = 'helpGrid';
  const rows = [['Scroll / pinch', 'Zoom in and out (towards your pointer)'], ['Drag', 'Move around'], ['Click', 'Learn about anything — every object has a picture and facts'], ['Double-click', 'Fly into the thing you clicked'], ['↑ / ↓ or W / S', 'Zoom in / out'], ['← / → or A / D', 'Move sideways'], ['U or Backspace', 'Zoom out to whatever this is part of'], ['Space', 'Auto zoom: glide all the way to the Planck length (or back out to the universe)'], ['F or /', 'Search for anything'], ['C', 'Take a picture'], ['I', 'Info about what\'s in the middle of the screen'], ['M / N', 'Music on/off · Sound effects on/off'], ['P', 'Hold everything still'], ['Esc', 'Close panels'], ['Left ladder', 'Click a step to jump there. The glowing line shows your scale.']];
  d.innerHTML = rows.map(([k, v]) => `<b>${k}</b><span>${v}</span>`).join('');
  const wrap = document.createElement('div'); wrap.appendChild(d);
  if (typeof CREDITS !== 'undefined' && CREDITS.length) {
    const cr = document.createElement('div'); cr.className = 'credits';
    const esc = t => String(t || '').replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]).replace(/<[^>]*>/g, '');
    cr.innerHTML = '<h3>Picture credits</h3><p>The pictures are real photos, microscope images, telescope images and maps. Thank you to everyone who shared them:</p>' +
      CREDITS.slice().sort((a, b) => String(a.id).localeCompare(b.id)).map(c => `<div><b>${esc(c.title || c.id)}</b> — ${esc(c.author)} · <i>${esc(c.license)}</i></div>`).join('') +
      '<p>Atoms, nuclei, quarks and the Planck length can\'t be photographed — those are scientific illustrations made for this app.</p>';
    wrap.appendChild(cr);
  }
  openModal('How to explore', 'Every step down the ladder is 10× smaller. The whole trip is 62 steps.', wrap);
}

// ---------- photos ----------
function takePhoto(n) {
  const w = 640, h = 400, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  let name, scale;
  if (n) { g.fillStyle = '#03050a'; g.fillRect(0, 0, w, h); g.drawImage(renderPic(n, 400, Z.t), (w - 400) / 2, 0); name = n.name; scale = fmtShort(n.size); }
  else {
    const src = Z.cv, sw = src.width, sh = src.height, k = Math.max(w / sw, h / sh);
    g.drawImage(src, (w - sw * k) / 2, (h - sh * k) / 2, sw * k, sh * k);
    const hv = UI.info || Z.cam.a; name = hv.name; scale = 'Screen width ' + fmtShort(viewWidthM());
  }
  g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(0, h - 30, w, 30);
  g.fillStyle = '#fff'; g.font = '600 15px -apple-system, sans-serif'; g.textBaseline = 'middle'; g.fillText(name + '  ·  ' + scale, 12, h - 15);
  const cam = Z.cam, m = md();
  const target = n || cam.a;
  const view = n ? { id: n.id, x: 0, y: 0, r: n.fit || 0.36 } : { id: cam.a.id, x: (cam.x - Z.W / 2) / m, y: (cam.y - Z.H / 2) / m, r: cam.r / m };
  UI.photos.unshift({ img: cv.toDataURL('image/jpeg', 0.82), name, scale, time: Date.now(), view, id: target.id });
  const ok = savePhotos();
  $('photoCount').textContent = UI.photos.length;
  SFX.shutter();
  $('flash').classList.add('on'); requestAnimationFrame(() => setTimeout(() => $('flash').classList.remove('on'), 30));
  toast(ok ? `📷 Picture saved: <b>${name}</b>` : '📷 Album is full — delete some pictures');
}

// ---------- auto-zoom tour ----------
function startTour() {
  if (UI.tour) { stopTour(); return; }
  closeInfo();
  const lw = Math.log10(viewWidthM());
  // find where on the chain we are
  let idx = 0, best = 1e9;
  CHAIN.forEach((id, i) => { const n = W.nodes[id], d = Math.abs(Math.log10(n.size / (n.fit || 0.36) * 0.5 * Z.W / md()) - lw); if (d < best) { best = d; idx = i; } });
  const down = idx < CHAIN.length - 1 && (lw > -5 || idx === 0);
  UI.tour = { dir: down ? 1 : -1, i: idx, wait: 0.2 };
  $('bTour').textContent = '■ Stop';
  // first make sure we're actually on the chain
  flyTo(W.nodes[CHAIN[idx]], { speed: 0.8 });
}
function stopTour() { if (!UI.tour) return; UI.tour = null; $('bTour').textContent = '▶ Auto Zoom'; $('caption').classList.remove('show'); }
function stepTour(dt) {
  const T = UI.tour; if (!T || Z.fly) return;
  T.wait -= dt; if (T.wait > 0) return;
  const ni = T.i + T.dir;
  if (ni < 0 || ni >= CHAIN.length) { const n = W.nodes[CHAIN[T.i]]; stopTour(); openInfo(n); return; }
  T.i = ni;
  const n = W.nodes[CHAIN[ni]];
  const gap = Math.abs(Math.log10(n.size / n.p?.size || 1));
  flyTo(n, { speed: 0.55, linear: true, cap: 9, cb: () => { caption(n); T.wait = 1.6; } });
  void gap;
}
let capT = 0;
function caption(n) { $('capName').textContent = n.name; $('capKind').textContent = (n.kind || '') + ' · ' + fmtShort(n.size); $('caption').classList.add('show'); clearTimeout(capT); capT = setTimeout(() => $('caption').classList.remove('show'), 2200); }

// ---------- moving starfield behind space (and drifting specks in the micro world) ----------
const Backdrop = (() => {
  const R = rng(99), stars = [];
  for (let i = 0; i < 420; i++) stars.push({ a: R() * TAU, p: R(), b: 0.4 + R() * 0.6, c: R() });
  return {
    draw(c, sn) {
      const z = sn.zoneI, lw = Z.logW;
      if (z !== 'space' && z !== 'quantum' && z !== 'micro') return;
      if (z === 'micro' && sn.bg && sn.opaque !== false) return;
      const m = Math.hypot(Z.W, Z.H) * 0.55, cx = Z.W / 2, cy = Z.H / 2;
      const ph = -lw * 0.5;
      for (const s of stars) {
        const u = ((s.p + ph) % 1 + 1) % 1, rr = m * (Math.pow(2, u * 5) - 1) / 31;
        const x = cx + Math.cos(s.a) * rr, y = cy + Math.sin(s.a) * rr;
        const a = s.b * Math.min(1, u * 3) * (z === 'space' ? 0.85 : 0.35);
        const sz = (0.6 + u * 1.6) * (z === 'space' ? 1 : 1.6);
        c.fillStyle = z === 'space' ? (s.c < 0.15 ? `rgba(170,200,255,${a})` : s.c > 0.9 ? `rgba(255,210,170,${a})` : `rgba(255,255,255,${a})`) : z === 'quantum' ? `rgba(200,140,255,${a})` : `rgba(160,220,255,${a})`;
        c.fillRect(x, y, sz, sz);
        // streaks while zooming fast
        const v = Z.logWVel;
        if (Math.abs(v) > 1.2 && z === 'space') { c.strokeStyle = c.fillStyle; c.lineWidth = sz * 0.7; const k = clamp(-v * 0.04, -0.3, 0.3); c.beginPath(); c.moveTo(x, y); c.lineTo(x - (x - cx) * k, y - (y - cy) * k); c.stroke(); }
      }
    }
  };
})();
