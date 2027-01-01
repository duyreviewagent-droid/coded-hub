// The lab: a dial that runs from −∞D to ∞D. Pick a dimension and step in.
'use strict';
const HUB = (() => {
  let sel = 0, pos = 0, list = [];
  const views = {};
  function order() { list = DIMS.slice().sort((a, b) => a.n - b.n); }
  function total() { let d = 0, t = 0; for (const x of list) { d += doneCount(x); t += x.tests.length; } return [d, t]; }
  function preview(d, x, y, w, h) {
    const n = d.n, s = Math.min(w, h);
    if (d.preview) return d.preview(x, y, w, h);
    if (n < 0) {                                      // dials that don't line up
      const k = isFinite(n) ? Math.min(-n, 10) : 14, sp = w * 0.8 / Math.max(1, k - 1);
      X.strokeStyle = 'rgba(201,184,255,.35)'; X.lineWidth = 1.5;
      for (let i = 0; i < k; i++) { const ax = k === 1 ? x : x - w * 0.4 + i * sp; X.globalAlpha = isFinite(n) ? 1 : clamp(1 - Math.abs(ax - x) / (w * 0.45), 0, 1); X.beginPath(); X.moveTo(ax, y - h * 0.35); X.lineTo(ax, y + h * 0.35); X.stroke();
        X.fillStyle = '#ffaa3c'; X.fillRect(ax - 3, y + Math.sin(i * 2.1) * h * 0.25 - 3, 6, 6); X.fillStyle = '#5abeff'; X.beginPath(); X.arc(ax, y + Math.sin(i * 2.1 + 1.5 + T) * h * 0.25, 4, 0, TAU); X.fill(); }
      X.globalAlpha = 1; return;
    }
    if (n === 0) { const g = X.createRadialGradient(x, y, 0, x, y, s * 0.2); g.addColorStop(0, 'rgba(120,220,255,.7)'); g.addColorStop(1, 'rgba(120,220,255,0)'); X.fillStyle = g; X.beginPath(); X.arc(x, y, s * 0.2, 0, TAU); X.fill(); X.fillStyle = '#dff'; X.beginPath(); X.arc(x, y, 3, 0, TAU); X.fill(); return; }
    if (n === 1) { X.strokeStyle = '#2c3550'; X.lineWidth = 2; X.beginPath(); X.moveTo(x - w * 0.45, y); X.lineTo(x + w * 0.45, y); X.stroke(); X.lineWidth = 7; X.lineCap = 'round'; X.strokeStyle = '#5abeff'; const p = Math.sin(T) * w * 0.15; X.beginPath(); X.moveTo(x + p - 14, y); X.lineTo(x + p + 6, y); X.stroke(); X.strokeStyle = '#ff5050'; X.beginPath(); X.moveTo(x + w * 0.22, y); X.lineTo(x + w * 0.3, y); X.stroke(); X.lineCap = 'butt'; return; }
    if (n === 2) { [[-0.2, -0.1, 4, '#5adca0'], [0.2, 0.1, 5, '#c878ff'], [0, 0.22, 3, '#78aaff'], [0.22, -0.2, 6, '#ff6e8c']].forEach(([dx, dy, k, c], i) => { X.fillStyle = c; X.beginPath(); for (let j = 0; j < k; j++) { const a = j * TAU / k + T * 0.3 * (i % 2 ? 1 : -1); X.lineTo(x + dx * w + Math.cos(a) * s * 0.1, y + dy * h + Math.sin(a) * s * 0.1); } X.fill(); }); return; }
    if (n === Infinity) { for (let i = 0; i < 60; i++) { const a = i * 2.39996 + T * 0.4, r = (i / 60) * s * 0.42; X.strokeStyle = hsl((i * 6 + T * 50) % 360, 80, 65, 0.5); X.beginPath(); X.moveTo(x, y); X.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); X.stroke(); } return; }
    const nn = Math.min(n, 12);
    const key = n > 12 ? 'o' + n : 'c' + nn;
    if (!views[key]) views[key] = NView(n > 12 ? 'orthoplex' : 'cube', n > 12 ? n : nn);
    const v = views[key]; v.autoSpin(0.016 * 2); if (n === 3 || n === 4) { v.rot(0, 2, 0.006); v.rot(1, n - 1, 0.004); }
    v.draw(x, y, s * 0.4, 1, 1);
  }
  function card(d, x, y, w, h, focus) {
    const dc = doneCount(d), all = dc === d.tests.length;
    X.save();
    X.globalAlpha = focus;
    X.fillStyle = 'rgba(14,18,30,.92)'; X.strokeStyle = all ? 'rgba(125,255,154,.7)' : focus > 0.95 ? 'rgba(110,231,255,.8)' : 'rgba(255,255,255,.1)';
    X.lineWidth = focus > 0.95 ? 2 : 1;
    X.beginPath(); X.roundRect(x - w / 2, y - h / 2, w, h, 18); X.fill(); X.stroke();
    X.save(); X.beginPath(); X.roundRect(x - w / 2 + 8, y - h / 2 + 8, w - 16, h * 0.55, 12); X.clip();
    X.fillStyle = '#05060b'; X.fillRect(x - w / 2, y - h / 2, w, h);
    preview(d, x, y - h / 2 + 8 + h * 0.275, w - 16, h * 0.55);
    X.restore();
    const ty = y - h / 2 + h * 0.55 + 20;
    label(d.label, x, ty + h * 0.11, '#fff', Math.round(h * 0.11), 'center', 800);
    label(d.name, x, ty + h * 0.11 + 24, '#6ee7ff', Math.round(Math.max(11, h * 0.04)), 'center', 600);
    for (let i = 0; i < d.tests.length; i++) {
      const bx = x + (i - (d.tests.length - 1) / 2) * 18;
      X.fillStyle = isDone(d, d.tests[i][0]) ? '#7dff9a' : '#2a3044'; X.beginPath(); X.arc(bx, y + h / 2 - 22, 5, 0, TAU); X.fill();
    }
    X.restore();
  }
  function strip() {                                 // the number line along the bottom
    const x0 = 60, x1 = W - 60, y = H - 60, k = list.length;
    X.strokeStyle = '#2a3044'; X.lineWidth = 2; X.beginPath(); X.moveTo(x0, y); X.lineTo(x1, y); X.stroke();
    const pts = [];
    list.forEach((d, i) => {
      const x = x0 + (x1 - x0) * i / (k - 1), on = i === sel, all = doneCount(d) === d.tests.length;
      X.fillStyle = on ? '#6ee7ff' : all ? '#7dff9a' : doneCount(d) ? '#c9d0de' : '#3a4258';
      X.beginPath(); X.arc(x, y, on ? 7 : 4.5, 0, TAU); X.fill();
      const short = d.label.replace('D', '');
      label(short, x, y + 22, on ? '#fff' : '#6b7488', on ? 13 : 10, 'center', on ? 700 : 500);
      pts.push(x);
    });
    return pts;
  }
  let stripX = [];
  return {
    enter() { order(); const i = list.findIndex(d => d.id === save.lastDim); if (i >= 0) { sel = i; pos = i; } else if (sel === 0 && pos === 0) { sel = pos = list.findIndex(d => d.n === 0); } },
    draw(dt) {
      if (!list.length) order();
      pos = lerp(pos, sel, 1 - Math.exp(-dt * 9));
      const g = X.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, W * 0.75); g.addColorStop(0, '#11162a'); g.addColorStop(1, '#030308'); X.fillStyle = g; X.fillRect(0, 0, W, H);
      label('DIMENSION LAB', W / 2, 74, '#fff', 40, 'center', 800);
      const [d, t] = total();
      label(`from −∞D to ∞D  ·  tests passed ${d} / ${t}`, W / 2, 102, '#8a93a8', 15);
      const ch = Math.min(H * 0.58, 440), cw = ch * 0.78, cy = H * 0.5;
      const order2 = [];
      for (let i = Math.max(0, Math.floor(pos) - 4); i <= Math.min(list.length - 1, Math.ceil(pos) + 4); i++) order2.push(i);
      order2.sort((a, b) => Math.abs(b - pos) - Math.abs(a - pos));
      for (const i of order2) {
        const off = i - pos, sc = 1 / (1 + Math.abs(off) * 0.45), x = W / 2 + Math.sign(off) * (1 - Math.pow(0.62, Math.abs(off))) * cw * 2.2;
        if (x < -cw || x > W + cw) continue;
        X.save(); X.translate(x, cy); X.scale(sc, sc);
        card(list[i], 0, 0, cw, ch, clamp(1.15 - Math.abs(off) * 0.32, 0.15, 1));
        X.restore();
      }
      const cur0 = list[sel];
      if (cur0) label(cur0.blurb, W / 2, cy + ch / 2 + 34, '#a9b2c6', 14);
      label('←/→ pick a dimension  ·  Enter or click to step in  ·  M music', W / 2, cy + ch / 2 + 58, '#565f75', 12);
      stripX = strip();
    },
    keydown(k) {
      if (k === 'ArrowLeft' || k === 'a') { sel = Math.max(0, sel - 1); sfx('blip'); }
      if (k === 'ArrowRight' || k === 'd') { sel = Math.min(list.length - 1, sel + 1); sfx('blip'); }
      if (k === 'Home') sel = 0; if (k === 'End') sel = list.length - 1;
      if (k === 'Enter' || k === ' ') { save.lastDim = list[sel].id; enter(list[sel]); }
    },
    click(x, y) {
      if (y > H - 90) { let best = 0, bd = 1e9; stripX.forEach((sx, i) => { const dd = Math.abs(sx - x); if (dd < bd) { bd = dd; best = i; } }); sel = best; sfx('blip'); return; }
      const ch = Math.min(H * 0.58, 440), cw = ch * 0.78;
      if (Math.abs(x - W / 2) < cw / 2 && Math.abs(y - H * 0.5) < ch / 2) { save.lastDim = list[sel].id; enter(list[sel]); return; }
      if (x < W / 2) sel = Math.max(0, sel - 1); else sel = Math.min(list.length - 1, sel + 1);
      sfx('blip');
    },
    wheel(dy) { },
  };
})();
// the hub also scrolls with the wheel / trackpad
C.addEventListener('wheel', e => { if (!cur) { HUB._acc = (HUB._acc || 0) + e.deltaY + e.deltaX; if (Math.abs(HUB._acc) > 60) { HUB.keydown(HUB._acc > 0 ? 'ArrowRight' : 'ArrowLeft'); HUB._acc = 0; } } }, { passive: true });
// ?icon=1 draws the app icon (a tesseract in a rounded tile)
if (Q.get('icon') === '1') {
  const v = NView('cube', 4); v.rot(0, 3, 0.5); v.rot(1, 3, 0.35); v.rot(0, 2, 0.3);
  HUB.draw = () => {
    const s = Math.min(W, H); X.fillStyle = '#000'; X.fillRect(0, 0, W, H);
    const g = X.createLinearGradient(0, 0, s, s); g.addColorStop(0, '#2a1d6e'); g.addColorStop(1, '#071a3a');
    X.fillStyle = g; X.beginPath(); X.roundRect(s * 0.1, s * 0.1, s * 0.8, s * 0.8, s * 0.18); X.fill();
    const gl = X.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s * 0.4); gl.addColorStop(0, 'rgba(110,231,255,.35)'); gl.addColorStop(1, 'rgba(110,231,255,0)'); X.fillStyle = gl; X.fillRect(0, 0, s, s);
    v.draw(s / 2, s / 2, s * 0.3, 1, s * 0.008);
  };
}
boot();
