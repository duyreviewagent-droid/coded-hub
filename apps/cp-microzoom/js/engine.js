'use strict';
// The zoom engine. Everything lives in one tree (universe → ... → Planck length). Each thing knows its real
// size in metres and where it sits inside its parent (in parent radii). The camera is pinned to one "anchor"
// node and every other position is worked out relative to it, so you can go from 10^27 m to 10^-35 m
// without running out of number precision.
const W = { nodes: {}, list: [], root: null };

function N(id, parent, x, y, o) {
  o.id = id; o.parentId = parent; o.x = x; o.y = y;
  W.nodes[id] = o; W.list.push(o);
  return o;
}
function buildTree() {
  for (const n of W.list) n.kids = [];
  for (const n of W.list) {
    if (!n.parentId) { W.root = n; n.p = null; continue; }
    n.p = W.nodes[n.parentId];
    if (!n.p) throw new Error('missing parent ' + n.parentId + ' for ' + n.id);
    n.p.kids.push(n);
  }
  for (const n of W.list) {
    n.kids.sort((a, b) => b.size - a.size);
    let d = 0, m = n; while (m.p) { d++; m = m.p; } n.depth = d;
    if (!n.zone) { let m2 = n; while (m2 && !m2.zone) m2 = m2.p; n.zoneI = m2 ? m2.zone : 'space'; } else n.zoneI = n.zone;
    n.ext = n.ext || 1.25;
    if (!n.draw) n.draw = (c, r) => ball(c, 0, 0, r, [150, 150, 150], [230, 230, 230], [40, 40, 40]);
  }
}

const Z = {
  ancT: new Map(),
  cv: null, c: null, W: 800, H: 600, dpr: 1, t: 0, dt: 0,
  cam: { a: null, x: 0, y: 0, r: 100 },
  fly: null, drawn: [], zoomQ: 0, zoomQF: null, labelsShown: new Map(), hover: null, mouse: { x: -1, y: -1, in: false },
  zoomVel: 0, zoomFocus: null, panVel: { x: 0, y: 0 }, lastLogW: 0, logW: 0, logWVel: 0,
  onArrive: null, onFrame: null, still: false,
};
const md = () => Math.min(Z.W, Z.H);

function tUp(T, n) { const r = T.r * n.p.size / n.size; return { x: T.x - n.x * r, y: T.y - n.y * r, r }; }
function KTr(T, k) { return T.r * k.size / k.p.size; }
function tDown(T, k) { return { x: T.x + k.x * T.r, y: T.y + k.y * T.r, r: T.r * k.size / k.p.size }; }

// where a node is on screen right now
function transformOf(target) {
  const chain = new Map();
  let n = Z.cam.a, T = { x: Z.cam.x, y: Z.cam.y, r: Z.cam.r };
  chain.set(n, T);
  while (n.p) { T = tUp(T, n); n = n.p; chain.set(n, T); }
  const path = []; let m = target;
  while (!chain.has(m)) { path.push(m); m = m.p; }
  let TT = chain.get(m);
  for (let i = path.length - 1; i >= 0; i--) TT = tDown(TT, path[i]);
  return TT;
}
function setAnchor(n, T) { Z.cam.a = n; Z.cam.x = T.x; Z.cam.y = T.y; Z.cam.r = T.r; }

// keep the camera pinned to the smallest thing that holds the middle of the screen
function reanchor() {
  const cam = Z.cam, m = md(), cx = Z.W / 2, cy = Z.H / 2;
  for (let guard = 0; guard < 300; guard++) {
    const a = cam.a; let moved = false;
    for (const k of a.kids) {
      const T = tDown(cam, k);
      if (T.r > m * 0.5 && Math.hypot(T.x - cx, T.y - cy) < T.r * 0.9) { setAnchor(k, T); moved = true; break; }
    }
    if (moved) continue;
    if (a.p && (cam.r < m * 0.3 || Math.hypot(cam.x - cx, cam.y - cy) > cam.r * 1.05)) { setAnchor(a.p, tUp(cam, a)); continue; }
    break;
  }
}

// how far in you're allowed to go on this anchor (must be able to reach its smallest child)
function maxR(a) {
  let lim = md() * (a.maxZoom || 6);
  for (const k of a.kids) lim = Math.max(lim, md() * 0.8 * a.size / k.size);
  return lim;
}
function clampCam() {
  const cam = Z.cam, m = md();
  if (cam.a === W.root) {
    const minR = m * 0.42;
    if (cam.r < minR) { Z.zoomQ = Math.max(Z.zoomQ, 0); const k = minR / cam.r; cam.x = Z.W / 2 + (cam.x - Z.W / 2) * k; cam.y = Z.H / 2 + (cam.y - Z.H / 2) * k; cam.r = minR; }
    const lim = cam.r * 0.9;
    cam.x = clamp(cam.x, Z.W / 2 - lim, Z.W / 2 + lim); cam.y = clamp(cam.y, Z.H / 2 - lim, Z.H / 2 + lim);
  }
  const lim = maxR(cam.a);
  if (cam.r > lim) {
    const k = lim / cam.r, f = Z.zoomFocus || { x: Z.W / 2, y: Z.H / 2 };
    cam.x = f.x + (cam.x - f.x) * k; cam.y = f.y + (cam.y - f.y) * k; cam.r = lim; Z.zoomVel = Math.min(Z.zoomVel, 0); Z.zoomQ = Math.min(Z.zoomQ, 0);
    if (Z.onLimit && !Z.fly) Z.onLimit(cam.a);
  }
}

// zoom by factor k around screen point (fx, fy); snaps onto a tiny thing near the pointer so you can't miss it
function zoomAt(k, fx, fy) {
  let f = { x: fx, y: fy };
  if (k > 1) {
    let best = null, bd = 90;
    for (const d of Z.drawn) {
      if (d.T.r > 14 || d.T.r < 0.0) continue;
      const dist = Math.hypot(d.T.x - fx, d.T.y - fy);
      if (dist < bd && (d.n.marker || d.T.r > 1.5)) { bd = dist; best = d; }
    }
    if (best) {
      // slide the tiny thing towards the pointer while zooming, so you can't miss it (smooth: scaled by how much we zoom)
      const T = transformOf(best.n), al = clamp(Math.log(k) * 3, 0, 0.6);
      const nx = T.x + (fx - T.x) * al, ny = T.y + (fy - T.y) * al; // where it should end up after this step
      f = { x: (nx - T.x * k) / (1 - k), y: (ny - T.y * k) / (1 - k) };
    }
  }
  const cam = Z.cam;
  cam.x = f.x + (cam.x - f.x) * k; cam.y = f.y + (cam.y - f.y) * k; cam.r *= k;
  Z.zoomFocus = f;
  clampCam(); reanchor(); clampCam();
}
function pan(dx, dy) { Z.cam.x += dx; Z.cam.y += dy; clampCam(); reanchor(); }

// ---------- fly-to: zoom out until both fit, then glide in ----------
function flyTo(n, opts = {}) {
  if (!n) return;
  Z.zoomQ = 0; Z.zoomVel = 0;
  const T = transformOf(n), m = md(), C = { x: Z.W / 2, y: Z.H / 2 };
  setAnchor(n, T);
  const r1 = m * (opts.fit || n.fit || 0.36);
  const D = Math.hypot(T.x - C.x, T.y - C.y);
  const f = Math.max(1, D / (m * 0.35));
  const lr0 = Math.log(T.r), lrA = lr0 - Math.log(f), lr1 = Math.log(r1);
  const decA = Math.log10(f), decB = Math.abs(lr1 - lrA) / Math.LN10;
  const speed = opts.speed || 1;
  const dA = decA > 0.01 ? (0.35 + decA * 0.13) / speed : 0;
  const dB = (0.55 + decB * 0.13) / speed;
  const total = Math.min(dA + dB, opts.cap || 7);
  Z.fly = { n, T0: T, f, lr0, lrA, lr1, dA: dA / (dA + dB), total, t: 0, offA: { x: (T.x - C.x) / f, y: (T.y - C.y) / f }, cb: opts.cb, linear: opts.linear };
  if (typeof SFX !== "undefined") SFX.whoosh(total, lr1 > lr0);
}
function stepFly(dt) {
  const F = Z.fly; if (!F) return;
  F.t += dt;
  let s = clamp(F.t / F.total, 0, 1);
  const u = F.linear ? (s < 0.5 ? 2 * s * s : 1 - Math.pow(-2 * s + 2, 2) / 2) : smooth(s);
  const C = { x: Z.W / 2, y: Z.H / 2 };
  let lr, ox, oy;
  if (u < F.dA) {
    const p = u / F.dA;
    lr = lerp(F.lr0, F.lrA, p);
    const k = Math.exp(lr - F.lr0);
    ox = (F.T0.x - C.x) * k; oy = (F.T0.y - C.y) * k;
  } else {
    const p = F.dA >= 1 ? 1 : (u - F.dA) / (1 - F.dA);
    lr = lerp(F.lrA, F.lr1, p);
    const w = 1 - Math.pow(1 - p, 2.2);
    ox = F.offA.x * (1 - w); oy = F.offA.y * (1 - w);
  }
  Z.cam.a = F.n; Z.cam.r = Math.exp(lr); Z.cam.x = C.x + ox; Z.cam.y = C.y + oy;
  if (s >= 1) { Z.fly = null; reanchor(); if (F.cb) F.cb(); if (Z.onArrive) Z.onArrive(F.n); }
}

// ---------- drawing ----------
function covers(T, k = 1) {
  const R = T.r * k;
  for (const [px, py] of [[0, 0], [Z.W, 0], [0, Z.H], [Z.W, Z.H]]) if (Math.hypot(px - T.x, py - T.y) > R) return false;
  return true;
}
function visible(T, ext) {
  const R = T.r * ext;
  return T.x + R > 0 && T.x - R < Z.W && T.y + R > 0 && T.y - R < Z.H;
}
function render() {
  const c = Z.c, cam = Z.cam;
  c.setTransform(Z.dpr, 0, 0, Z.dpr, 0, 0);
  // start from the lowest ancestor that already fills the whole screen
  let n = cam.a, T = { x: cam.x, y: cam.y, r: cam.r };
  const anc = [[n, T]];
  while (n.p) { T = tUp(T, n); n = n.p; anc.push([n, T]); }
  let start = anc[anc.length - 1];
  for (const [an, at] of anc) { if (an.opaque !== false && an.bg && covers(at, an.coverK || 0.97)) { start = [an, at]; break; } }
  const sn = start[0];
  c.fillStyle = sn.bg || '#000'; c.fillRect(0, 0, Z.W, Z.H);
  if (typeof Backdrop !== "undefined") Backdrop.draw(c, sn);
  Z.drawn = [];
  // ancestors use the transforms worked out upwards from the anchor (exact), not re-derived downwards
  Z.ancT = new Map(anc);
  drawNode(sn, start[1], 0);
}
function drawNode(n, T, depth) {
  if (!visible(T, n.ext)) return;
  if (T.r < 0.25) { if (n.marker) Z.drawn.push({ n, T, a: 0 }); return; }
  let a = clamp((T.r - 0.6) / 4, 0, 1);
  if (n.lens) a = Math.min(a, clamp((T.r / md() - 0.05) / 0.2, 0, 1));
  if (n.maxR) a = Math.min(a, clamp(2 - T.r / (md() * n.maxR), 0, 1));
  if (n.fadeIn) a = Math.min(a, clamp((T.r / md() - n.fadeIn[0]) / (n.fadeIn[1] - n.fadeIn[0]), 0, 1));
  if (a <= 0.01) { Z.drawn.push({ n, T, a: 0 }); for (const k of n.kids) drawNode(k, Z.ancT.get(k) || tDown(T, k), depth + 1); return; }
  // skip own painting when an opaque child already covers the whole screen
  let hidden = false;
  for (const k of n.kids) {
    if (k.opaque === false || !k.bg) continue;
    if (k.lens && KTr(T, k) < md() * 0.25) continue;
    const KT = tDown(T, k);
    if (KT.r > Z.W && covers(KT, k.coverK || 0.97)) { hidden = true; break; }
  }
  if (!hidden) {
    const c = Z.c;
    // canvas maths is only single precision: far-off or gigantic things can't be drawn, so fill instead
    const huge = T.r > 4e6 || Math.abs(T.x) > 2e6 || Math.abs(T.y) > 2e6;
    if (huge) { if (covers(T, 0.9)) { c.save(); c.globalAlpha = a; c.fillStyle = n.bg || '#000'; c.fillRect(0, 0, Z.W, Z.H); c.restore(); } }
    else { c.save(); c.translate(T.x, T.y); c.globalAlpha = a; n.draw(c, T.r, Z.t, n, T); c.restore(); }
  }
  Z.drawn.push({ n, T, a });
  if (depth > 60) return;
  for (const k of n.kids) drawNode(k, Z.ancT.get(k) || tDown(T, k), depth + 1);
}

// labels + hover ring, drawn on top
function drawLabels() {
  if (typeof UI !== 'undefined' && !UI.started) return;
  const c = Z.c, m = md(), boxes = [];
  const items = [];
  for (const d of Z.drawn) {
    const r = d.T.r;
    if (d.n.nolabel || d.n === W.root) continue;
    if (r >= 7 && r < m * 0.3 && (d.a > 0.5 || d.n.lens)) items.push({ d, pri: r, dot: false });
    else if (r < 7 && d.n.marker && d.n.p) {
      const pT = Z.drawn.find(e => e.n === d.n.p);
      if (pT && pT.T.r > m * 0.18 && pT.T.r < m * 40) items.push({ d, pri: 3 + Math.log10(d.n.size), dot: true });
    }
  }
  // labels that were showing last frame win ties, so they don't flicker on and off
  for (const it of items) if (Z.labelsShown.has(it.d.n.id)) it.pri += 1e6;
  items.sort((a, b) => b.pri - a.pri);
  const shown = new Map();
  c.save(); c.textAlign = 'center'; c.textBaseline = 'top';
  let count = 0;
  for (const it of items) {
    if (count > 26) break;
    const { n, T } = it.d;
    const fs = it.dot ? 12 : clamp(10 + T.r * 0.04, 12, 17);
    c.font = `${it.dot ? 500 : 600} ${fs}px -apple-system, "SF Pro Text", "Helvetica Neue", sans-serif`;
    const tw = c.measureText(n.name).width;
    const y = it.dot ? T.y + 7 : T.y + Math.min(T.r * (n.labelK || 1.02), m * 0.42) + 6;
    const box = [T.x - tw / 2 - 4, y - 2, tw + 8, fs + 4];
    if (box[1] > Z.H || box[0] > Z.W || box[0] + box[2] < 0 || box[1] + box[3] < 0) continue;
    if (boxes.some(b => b[0] < box[0] + box[2] && box[0] < b[0] + b[2] && b[1] < box[1] + box[3] && box[1] < b[1] + b[3])) continue;
    boxes.push(box); count++;
    const fade = Math.min(1, (Z.labelsShown.get(n.id) || 0) + Z.dt * 4); shown.set(n.id, fade);
    c.globalAlpha = fade;
    if (it.dot) {
      const pulse = 0.6 + 0.4 * Math.sin(Z.t * 3 + n.depth);
      c.fillStyle = `rgba(140,220,255,${0.5 + 0.4 * pulse})`; c.beginPath(); c.arc(T.x, T.y, 3, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(140,220,255,0.5)'; c.lineWidth = 1; c.beginPath(); c.arc(T.x, T.y, 6 + 2 * pulse, 0, TAU); c.stroke();
    }
    c.fillStyle = 'rgba(0,0,0,0.55)';
    c.beginPath(); c.roundRect ? c.roundRect(box[0], box[1], box[2], box[3], 5) : c.rect(...box); c.fill();
    c.fillStyle = it.dot ? '#bfe9ff' : '#fff';
    c.fillText(n.name, T.x, y);
  }
  c.globalAlpha = 1; Z.labelsShown = shown;
  // hover ring
  const h = Z.hover;
  if (h && !Z.fly) {
    const T = transformOf(h), rr = Math.max(T.r * Math.min(h.hitK || 1, 1.1), 9);
    c.strokeStyle = 'rgba(120,220,255,0.9)'; c.lineWidth = 2; c.setLineDash([6, 5]); c.lineDashOffset = -Z.t * 20;
    c.beginPath(); c.arc(T.x, T.y, rr + 4, 0, TAU); c.stroke(); c.setLineDash([]);
  }
  c.restore();
}

function hitTest(x, y) {
  let best = null, bestR = Infinity;
  for (const d of Z.drawn) {
    if ((d.n === W.root && Z.drawn.length > 1) || d.T.r > md() * 1.6) continue;
    const r = d.T.r * (d.n.hitK || 1), dist = Math.hypot(d.T.x - x, d.T.y - y);
    const tiny = d.T.r < 7 && d.n.marker;
    if ((tiny && dist < 12) || (d.T.r >= 5 && dist < r)) {
      const score = tiny ? 6 : d.T.r;
      if (score < bestR) { bestR = score; best = d.n; }
    }
  }
  return best;
}

function viewWidthM() { return Z.cam.a.size * Z.W / (2 * Z.cam.r); }

// ---------- loop ----------
function resize() {
  Z.dpr = Math.min(window.devicePixelRatio || 1, 2);
  const oldW = Z.W, oldH = Z.H;
  Z.W = window.innerWidth; Z.H = window.innerHeight;
  Z.cv.width = Z.W * Z.dpr; Z.cv.height = Z.H * Z.dpr;
  Z.cam.x += (Z.W - oldW) / 2; Z.cam.y += (Z.H - oldH) / 2;
}
let lastT = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000 || 0.016); lastT = now;
  Z.dt = dt; if (!Z.still) Z.t += dt;
  stepFly(dt);
  if (!Z.fly) {
    if (Math.abs(Z.zoomQ) > 1e-4) {
      const f = Z.zoomQF || { x: Z.W / 2, y: Z.H / 2 }, step = Z.zoomQ * (1 - Math.exp(-dt * 16));
      Z.zoomQ -= step; zoomAt(Math.exp(step), f.x, f.y);
    } else Z.zoomQ = 0;
    if (Math.abs(Z.zoomVel) > 0.0005) {
      const f = Z.zoomFocus || { x: Z.W / 2, y: Z.H / 2 };
      zoomAt(Math.exp(Z.zoomVel * dt), f.x, f.y);
      Z.zoomVel *= Math.pow(0.02, dt);
    } else Z.zoomVel = 0;
    if (Math.abs(Z.panVel.x) + Math.abs(Z.panVel.y) > 1) { pan(Z.panVel.x * dt, Z.panVel.y * dt); Z.panVel.x *= Math.pow(0.004, dt); Z.panVel.y *= Math.pow(0.004, dt); }
  }
  const lw = Math.log10(viewWidthM());
  Z.logWVel = lerp(Z.logWVel, (lw - Z.logW) / dt, 0.15); Z.logW = lw;
  render();
  drawLabels();
  if (Z.onFrame) Z.onFrame(dt);
  schedule();
}
// watchdog: requestAnimationFrame stops in a hidden window / locked screen, so keep going on a timer
let lastReal = performance.now(), rafPending = false;
setInterval(() => { if (performance.now() - lastReal > 400) frame(performance.now()); }, 100);
function schedule() {
  lastReal = performance.now();
  if (window.TIMERLOOP) setTimeout(() => frame(performance.now()), 16);
  else if (!rafPending) { rafPending = true; requestAnimationFrame(t => { rafPending = false; frame(t); }); }
}
