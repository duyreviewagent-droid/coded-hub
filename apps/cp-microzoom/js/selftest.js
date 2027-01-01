'use strict';
// ?selftest=1 — drives the whole app headless and writes PASS/FAIL lines into <pre id="results">.
window.selftest = function () {
  const out = [], ok = (name, cond, extra = '') => out.push((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
  const finite = T => isFinite(T.x) && isFinite(T.y) && isFinite(T.r) && T.r > 0;
  const step = (sec) => { for (let t = 0; t < sec; t += 1 / 30) { stepFly(1 / 30); stepTour(1 / 30); render(); drawLabels(); } };
  const errs = []; window.addEventListener('error', e => errs.push(e.message));

  // 1. every object can be visited, drawn, picked and has facts
  let bad = [];
  for (const n of W.list) {
    try {
      setAnchor(n, { x: Z.W / 2, y: Z.H / 2, r: md() * (n.fit || 0.36) }); reanchor(); render(); drawLabels();
      const d = Z.drawn.find(e => e.n === n);
      if (!d || !finite(d.T)) bad.push(n.id + ':notdrawn');
      else if (Math.abs(d.T.x - Z.W / 2) > 2 || Math.abs(d.T.y - Z.H / 2) > 2) bad.push(n.id + ':offcentre');
      if (!n.facts || n.facts.length < 2 || !n.kind || !n.where) bad.push(n.id + ':info');
      openInfo(n);
    } catch (e) { bad.push(n.id + ':' + e.message); }
  }
  closeInfo();
  ok('visit, draw and open info for all ' + W.list.length + ' objects', !bad.length, bad.join(' '));

  // 2. sizes always shrink going down the tree, and children sit inside their parent's reach
  bad = W.list.filter(n => n.p && (n.size >= n.p.size || Math.hypot(n.x, n.y) > n.p.ext + 0.2)).map(n => n.id);
  ok('children are smaller than parents and inside them', !bad.length, bad.join(' '));

  // 3. fly from the edge of the universe to the Planck length and back
  setAnchor(W.root, { x: Z.W / 2, y: Z.H / 2, r: md() * 0.44 });
  flyTo(W.nodes.planck); step(10);
  ok('fly universe → Planck length', Z.cam.a === W.nodes.planck && !Z.fly && finite(Z.cam), Z.cam.a.id + ' w=' + viewWidthM().toExponential(2));
  flyTo(W.root); step(10);
  ok('fly Planck length → universe', Z.cam.a === W.root && finite(Z.cam), Z.cam.a.id);
  flyTo(W.nodes.tardigrade); step(10);
  ok('fly universe → tardigrade', Z.cam.a === W.nodes.tardigrade, Z.cam.a.id);
  flyTo(W.nodes.m87bh); step(10);
  ok('fly tardigrade → M87* black hole', Z.cam.a === W.nodes.m87bh, Z.cam.a.id);

  // 4. scroll-zooming in at the middle never produces bad numbers, all the way down
  setAnchor(W.nodes.person, { x: Z.W / 2, y: Z.H / 2, r: md() * 0.4 });
  let fine = true;
  for (let i = 0; i < 400; i++) { zoomAt(1.15, Z.W / 2, Z.H / 2); render(); if (!finite(Z.cam)) { fine = false; break; } }
  ok('scroll-zoom 400 steps into the person', fine, 'ended in ' + Z.cam.a.name + ', width ' + fmtShort(viewWidthM()));
  for (let i = 0; i < 700; i++) { zoomAt(1 / 1.15, Z.W / 2, Z.H / 2); render(); }
  ok('scroll-zoom back out stops at the universe', Z.cam.a === W.root && finite(Z.cam), Z.cam.a.id);

  // 5. zooming in at the pointer snaps onto a tiny thing near it (you can't miss the nucleus)
  setAnchor(W.nodes.carbon, { x: Z.W / 2, y: Z.H / 2, r: md() * 0.42 }); render();
  for (let i = 0; i < 260; i++) { zoomAt(1.12, Z.W / 2 + 25, Z.H / 2 + 18); render(); }
  ok('zooming near the atom\'s centre lands on the nucleus', ['cNucleus', 'proton', 'neutron', 'upQuark', 'downQuark', 'planck'].includes(Z.cam.a.id), Z.cam.a.id);

  // 6. the auto-zoom tour runs the whole chain
  setAnchor(W.root, { x: Z.W / 2, y: Z.H / 2, r: md() * 0.44 }); render();
  startTour();
  let secs = 0; while (UI.tour && secs < 400) { step(1); secs++; }
  ok('auto zoom tour reaches the Planck length', Z.cam.a === W.nodes.planck && !UI.tour, Math.round(secs) + ' s');

  // 7. search
  const s1 = (q, id) => { doSearch(q); const r = results[0]; ok('search "' + q + '" → ' + id, r && id.split('|').includes(r.id), r ? r.id : 'none'); };
  s1('earth', 'earth'); s1('water bear', 'tardigrade'); s1('black hole', 'm87bh|sgrA'); s1('dna', 'dna'); s1('quark', 'upQuark'); s1('mars', 'mars'); s1('bacteria', 'bacterium');
  doSearch('');

  // 8. photos + pictures
  const before = UI.photos.length; takePhoto(); takePhoto(W.nodes.saturn);
  ok('take 2 photos', UI.photos.length === before + 2 && UI.photos[0].img.startsWith('data:image/jpeg'));
  openAlbum(); closeModal(); openCollection(); closeModal(); openHelp(); closeModal();
  ok('album, collection and help open', true);

  // 9. discoveries count up as things come into view
  ok('discoveries recorded during the run', UI.disc.size > 60, UI.disc.size + ' / ' + W.list.length);
  ok('no script errors', !errs.length, errs.join(' | '));

  const pre = document.createElement('pre'); pre.id = 'results'; pre.textContent = out.join('\n'); document.body.appendChild(pre);
  console.log(out.join('\n'));
};
