window.prof = () => {
  const out = [], sc = document.createElement('canvas').getContext('2d');
  const time = f => { const t = performance.now(); f(); return performance.now() - t; };
  let tot = time(() => earthTexture()) + time(() => earthGlobe(W.nodes.earth, 1024)) + time(() => earthGlobe(W.nodes.earth, 2048));
  for (const r of [200, 600]) for (const n of W.list) { const d = time(() => n.draw(sc, r, 0, n, {})); tot += d; if (d > 40) out.push(n.id + '@' + r + ' ' + d.toFixed(0) + 'ms'); }
  const fr = [];
  for (const id of W.list.map(n => n.id)) {
    const n = W.nodes[id]; setAnchor(n, { x: Z.W / 2, y: Z.H / 2, r: md() * 0.4 }); reanchor(); render(); drawLabels();
    Z.c.getImageData(0, 0, 1, 1); const t = performance.now(); for (let k = 0; k < 6; k++) { Z.t += 0.016; render(); drawLabels(); Z.c.getImageData(0, 0, 1, 1); } const ms = (performance.now() - t) / 6;
    let worst = '';
    if (ms > 8) { const costs = Z.drawn.filter(d => d.a > 0.01).map(d => { const c = Z.c; c.save(); c.translate(d.T.x, d.T.y); c.getImageData(0, 0, 1, 1); const x = time(() => { for (let k = 0; k < 3; k++) d.n.draw(c, d.T.r, Z.t, d.n, d.T); c.getImageData(0, 0, 1, 1); }) / 3; c.restore(); return [x, d.n.id + ' r=' + d.T.r.toExponential(1)]; }).sort((a, b) => b[0] - a[0]).slice(0, 3); worst = costs.map(c => c[1] + ':' + c[0].toFixed(1)).join(', '); }
    if (ms > 8) fr.push(id + ' ' + ms.toFixed(1) + 'ms ' + worst); fr.max = Math.max(fr.max || 0, ms);
  }
  fr.push('slowest frame ' + (fr.max || 0).toFixed(1) + 'ms');
  const txt = 'total ' + tot.toFixed(0) + 'ms\n' + out.join('\n') + '\n' + fr.join('\n');
  localStorage.setItem('mzi.prof', txt);
};
