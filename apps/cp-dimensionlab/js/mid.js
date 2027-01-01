// 3D (our world, plus a step along W) and 4D (tesseract projections and 3D slices of 4D things).
'use strict';

// 4×4 rotation kept as a matrix; rotate4 turns it in the (i, j) plane
function rot4(M, i, j, a) { const c = Math.cos(a), s = Math.sin(a); for (let k = 0; k < 4; k++) { const u = M[i][k], v = M[j][k]; M[i][k] = u * c - v * s; M[j][k] = u * s + v * c; } }
const eye4 = () => [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
const mul4 = (M, p) => [0, 1, 2, 3].map(r => M[r][0] * p[0] + M[r][1] * p[1] + M[r][2] * p[2] + M[r][3] * p[3]);
const AXIS_COL = [[255, 110, 110], [110, 255, 140], [110, 160, 255], [255, 200, 80]];

// =====================================================================================
//  3D — the world you know. Plus: a sealed glass case, a passing hypersphere, a tesseract's shadow.
// =====================================================================================
(() => {
  const R = 14, CASE = { x: 6, z: 6, h: 1.1, y: 2.4 };
  const PILLARS = [[-7, -6, 1.2], [0, -9, 1.0], [9, -4, 0.9]];
  const SHADOW = [-6, 2.3, 5];
  const st = { x: 0, z: -6, yaw: 0, pitch: -0.12, w: 0, lifted: false, gem: false, inCase: false, vis: null, M: eye4() };
  const cube4 = hypercube(4);
  function canDrop() {
    const dx = Math.abs(st.x - CASE.x), dz = Math.abs(st.z - CASE.z), h = CASE.h;
    if (dx < h + 0.4 && dz < h + 0.4 && !(dx < h - 0.4 && dz < h - 0.4)) return 'Can\'t land inside the glass wall';
    for (const [px, pz, r] of PILLARS) if (Math.abs(st.x - px) < r + 0.4 && Math.abs(st.z - pz) < r + 0.4) return 'Can\'t land inside a pillar';
    return null;
  }
  function toggleW() {
    if (!st.lifted) { st.lifted = true; sfx('whoosh'); floatText(W / 2, H * 0.32, 'You stepped 1 metre along W — out of our 3D world', '#c9b8ff', 17); return; }
    const why = canDrop(); if (why) { sfx('no'); floatText(W / 2, H * 0.32, why, '#ffb4b4', 15); return; }
    st.lifted = false; sfx('down');
    st.inCase = Math.abs(st.x - CASE.x) < CASE.h && Math.abs(st.z - CASE.z) < CASE.h;
    if (st.inCase) floatText(W / 2, H * 0.32, 'You\'re inside the sealed case. Not a scratch on the glass.', '#7dff9a', 17);
  }
  function collide() {
    const r = 0.35;
    st.x = clamp(st.x, -R + r, R - r); st.z = clamp(st.z, -R + r, R - r);
    if (st.w > 0.4) return;
    const push = (x0, z0, x1, z1) => {              // push the player out of a box
      if (st.x > x0 - r && st.x < x1 + r && st.z > z0 - r && st.z < z1 + r) {
        const o = [st.x - (x0 - r), (x1 + r) - st.x, st.z - (z0 - r), (z1 + r) - st.z], m = Math.min(...o);
        if (m === o[0]) st.x = x0 - r; else if (m === o[1]) st.x = x1 + r; else if (m === o[2]) st.z = z0 - r; else st.z = z1 + r;
      }
    };
    for (const [px, pz, w] of PILLARS) push(px - w, pz - w, px + w, pz + w);
    const h = CASE.h;
    if (st.inCase) { st.x = clamp(st.x, CASE.x - h + r, CASE.x + h - r); st.z = clamp(st.z, CASE.z - h + r, CASE.z + h - r); }
    else push(CASE.x - h, CASE.z - h, CASE.x + h, CASE.z + h);
  }
  dim({
    id: 'd3', n: 3, label: '3D', name: 'Our world', blurb: 'Length, width and height. Now try what a 4D being could do to it.',
    keys: '<b>W/A/S/D</b> walk · <b>←/→</b> turn (or move the cursor to the edge / drag) · <b>U</b> step along W · <b>X</b> hypersphere' + KEY_TAIL,
    tests: [['gem', 'Take the gem out of the sealed glass case', 'A 4D being could step around the glass'], ['touch', 'Touch the hypersphere (X)'], ['shadow', 'Walk up to the tesseract\'s shadow']],
    facts: () => facts('WHAT\'S NEW HERE', [
      '3D adds <b>height</b>. Now things can go over and under, tie knots, and have tunnels through them.',
      'Your eyes see a <b>2D picture</b> — the screen. Your brain rebuilds the 3D from it, like a Flatlander rebuilds 2D from a strip.',
      'A box with no door is sealed to us. A 4D being steps one bit along a <b>4th direction, W</b>, walks "beside" our whole world, and steps back inside the box.',
      'A 4D ball (hypersphere) passing through our world: a ball that appears from nothing, grows, shrinks and vanishes.',
      'The wire thing is a <b>tesseract\'s shadow</b> — what a 4D cube looks like squashed into 3D, the way a cube drawing on paper is a 2D shadow of a cube.',
    ], [['Directions', '3'], ['Cube', '8 corners · 12 edges · 6 faces'], ['Ball volume', '4π/3 ≈ 4.19'], ['Knots possible?', 'yes — only in 3D']]),
    enter() { st.vis = null; },
    demo(v) { if (v === 'lift') { st.lifted = true; st.w = 1; } else st.vis = { x: st.x + Math.sin(st.yaw) * 5, z: st.z + Math.cos(st.yaw) * 5, w: -0.4 }; },
    update(dt) {
      let turn = ((keys.ArrowRight) ? 1 : 0) - ((keys.ArrowLeft) ? 1 : 0);
      if (mouse.inside && !mouse.down) { if (mouse.x < W * 0.05) turn -= 0.8; if (mouse.x > W * 0.95) turn += 0.8; }
      st.yaw += turn * 2 * dt;
      st.pitch = clamp(st.pitch + (((keys.ArrowUp) ? 1 : 0) - ((keys.ArrowDown) ? 1 : 0)) * 1.4 * dt, -1.2, 1.2);
      const f = ((keys.w) ? 1 : 0) - ((keys.s) ? 1 : 0), sd = ((keys.d) ? 1 : 0) - ((keys.a) ? 1 : 0);
      const sp = 4.5 * dt, sy = Math.sin(st.yaw), cy = Math.cos(st.yaw);
      st.x += (sy * f + cy * sd) * sp; st.z += (cy * f - sy * sd) * sp;
      st.w = clamp(st.w + (st.lifted ? 1 : -1) * dt * 1.6, 0, 1);
      if (!st.lifted && st.w < 0.4 && st.w > 0) st.inCase = Math.abs(st.x - CASE.x) < CASE.h && Math.abs(st.z - CASE.z) < CASE.h;
      collide();
      if (st.w < 0.05 && !st.gem && st.inCase && Math.hypot(st.x - CASE.x, st.z - CASE.z) < 0.9) { st.gem = true; sfx('gem'); pass('gem'); floatText(W / 2, H * 0.32, 'GEM TAKEN! The case is still sealed. (Press U to step out.)', '#7dff9a', 16); }
      if (Math.hypot(st.x - SHADOW[0], st.z - SHADOW[2]) < 2.4) pass('shadow');
      if (!still) { rot4(st.M, 0, 3, dt * 0.5); rot4(st.M, 1, 2, dt * 0.3); }
      if (st.vis) {
        st.vis.w += dt * 0.45; const Rr = 1.7; st.vis.r = st.vis.w * st.vis.w < Rr * Rr ? Math.sqrt(Rr * Rr - st.vis.w * st.vis.w) : 0;
        if (st.vis.r > 0 && st.w < 0.4 && Math.hypot(st.x - st.vis.x, st.z - st.vis.z) < st.vis.r + 0.45) pass('touch');
        if (st.vis.w > Rr + 0.3) st.vis = null;
      }
    },
    draw() {
      const sky = X.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#0b1020'); sky.addColorStop(1, '#141a2c'); X.fillStyle = sky; X.fillRect(0, 0, W, H);
      R3.begin({ x: st.x, y: 1.6, z: st.z, yaw: st.yaw, pitch: st.pitch, f: 0.8 });
      const ga = 1 - 0.75 * st.w;               // stepping along W leaves the whole 3D world behind as a thin ghost
      const T4 = 4;
      for (let i = -R; i < R; i += T4) for (let j = -R; j < R; j += T4) {
        const odd = ((i + j) / T4) & 1;
        R3.poly([[i, 0, j], [i + T4, 0, j], [i + T4, 0, j + T4], [i, 0, j + T4]], odd ? [52, 58, 80] : [38, 43, 60], { shade: false, alpha: ga, bias: 0.5, stroke: `rgba(90,100,140,${0.5 * ga})`, lw: 1 });
      }
      for (let a = -R; a < R; a += 4) {
        const wall = (p) => R3.poly(p, [118, 128, 168], { alpha: ga, stroke: `rgba(40,46,70,${ga})`, lw: 1.5 });
        wall([[a, 0, R], [a + 4, 0, R], [a + 4, 4, R], [a, 4, R]]); wall([[a + 4, 0, -R], [a, 0, -R], [a, 4, -R], [a + 4, 4, -R]]);
        wall([[R, 0, a + 4], [R, 0, a], [R, 4, a], [R, 4, a + 4]]); wall([[-R, 0, a], [-R, 0, a + 4], [-R, 4, a + 4], [-R, 4, a]]);
      }
      for (const [px, pz, w] of PILLARS) R3.box(px - w, 0, pz - w, px + w, 3.2, pz + w, [170, 140, 220], { alpha: ga, stroke: `rgba(30,20,50,${0.6 * ga})`, lw: 1 });
      // glass case + the gem
      const h = CASE.h, cx = CASE.x, cz = CASE.z, cyy = CASE.y;
      R3.box(cx - h, 0, cz - h, cx + h, cyy, cz + h, [140, 220, 255], { alpha: 0.16 * ga, shade: false, stroke: `rgba(170,235,255,${0.8 * ga})`, lw: 1.5 });
      R3.box(cx - h - 0.1, 0, cz - h - 0.1, cx + h + 0.1, 0.25, cz + h + 0.1, [90, 100, 130], { alpha: ga });
      if (!st.gem) {
        const gc = [cx, 1.1 + Math.sin(T * 2) * 0.08, cz], s = 0.32, a = T * 1.4;
        const ring = [0, 1, 2, 3].map(i => [gc[0] + Math.cos(a + i * Math.PI / 2) * s, gc[1], gc[2] + Math.sin(a + i * Math.PI / 2) * s]);
        for (let i = 0; i < 4; i++) { const p = ring[i], q = ring[(i + 1) % 4]; R3.poly([[gc[0], gc[1] + s * 1.4, gc[2]], p, q], [90, 255, 230], { alpha: ga }); R3.poly([[gc[0], gc[1] - s * 1.4, gc[2]], q, p], [60, 200, 190], { alpha: ga }); }
      }
      // tesseract shadow (perspective from 4D into 3D)
      const P = cube4.V.map(v => { const p = mul4(st.M, v), k = 2.6 / (3.2 - p[3]); return [SHADOW[0] + p[0] * k * 0.75, SHADOW[1] + p[1] * k * 0.75, SHADOW[2] + p[2] * k * 0.75]; });
      for (const [a, b, ax] of cube4.E) R3.line(P[a], P[b], AXIS_COL[ax], 2.5, ga);
      R3.box(SHADOW[0] - 0.6, 0, SHADOW[2] - 0.6, SHADOW[0] + 0.6, 0.5, SHADOW[2] + 0.6, [80, 90, 120], { alpha: ga });
      if (st.vis && st.vis.r > 0) R3.sphere([st.vis.x, 1.6, st.vis.z], st.vis.r, [255, 200, 90], 0.95, 1);
      R3.flush();
      if (st.gem) { X.fillStyle = '#5affe6'; X.beginPath(); X.moveTo(W - 60, H - 120); X.lineTo(W - 48, H - 104); X.lineTo(W - 60, H - 88); X.lineTo(W - 72, H - 104); X.fill(); label('gem', W - 60, H - 72, '#5affe6', 11); }
      if (st.w > 0.2) {
        X.fillStyle = `rgba(90,60,160,${0.18 * st.w})`; X.fillRect(0, 0, W, H);
        label('You are 1 step along W. Our whole 3D world is a thin slice beside you — walls can\'t stop you.  U = step back in', W / 2, H - 70, `rgba(201,184,255,${st.w})`, 14, 'center', 600);
      }
      // a small crosshair
      X.strokeStyle = 'rgba(255,255,255,.4)'; X.lineWidth = 1; X.beginPath(); X.moveTo(W / 2 - 6, H / 2); X.lineTo(W / 2 + 6, H / 2); X.moveTo(W / 2, H / 2 - 6); X.lineTo(W / 2, H / 2 + 6); X.stroke();
    },
    keydown(k) {
      if (k === 'u') toggleW();
      if (k === 'x' && !st.vis) { st.vis = { x: st.x + Math.sin(st.yaw) * 4.5, z: st.z + Math.cos(st.yaw) * 4.5, w: -1.9, r: 0 }; sfx('whoosh'); }
    },
    mousemove(x, y, dx, dy) { if (mouse.down) { st.yaw += dx * 0.005; st.pitch = clamp(st.pitch - dy * 0.004, -1.2, 1.2); } },
  });
})();

// =====================================================================================
//  4D — projections you can turn inside out, and 3D slices you can move along W.
// =====================================================================================
(() => {
  const s5 = Math.sqrt(5);
  const SH = {
    tesseract: Object.assign(hypercube(4), { name: 'Tesseract (4D cube)', f: [16, 32, 24, 8], cell: 'cubes' }),
    '16-cell': Object.assign(orthoplex(4), { name: '16-cell (4D diamond)', f: [8, 24, 32, 16], cell: 'tetrahedra' }),
    '24-cell': (() => {
      const V = []; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) for (const a of [1, -1]) for (const b of [1, -1]) { const p = [0, 0, 0, 0]; p[i] = a; p[j] = b; V.push(p); }
      const E = []; for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) { const d = V[i].reduce((s, v, k) => s + (v - V[j][k]) ** 2, 0); if (Math.abs(d - 2) < 1e-6) E.push([i, j, E.length % 4]); }
      return { V: V.map(p => p.map(v => v * 1.2)), E, m: 4, name: '24-cell (only exists in 4D!)', f: [24, 96, 96, 24], cell: 'octahedra' };
    })(),
    '5-cell': { V: [[1, 1, 1, -1 / s5], [1, -1, -1, -1 / s5], [-1, 1, -1, -1 / s5], [-1, -1, 1, -1 / s5], [0, 0, 0, 4 / s5]].map(p => p.map(v => v * 1.2)), E: [[0, 1, 0], [0, 2, 1], [0, 3, 2], [0, 4, 3], [1, 2, 3], [1, 3, 1], [1, 4, 2], [2, 3, 0], [2, 4, 0], [3, 4, 1]], m: 4, name: '5-cell (4D triangle)', f: [5, 10, 10, 5], cell: 'tetrahedra' },
  };
  // tesseract squares: two free axes, the other two fixed at ±1 → 24 squares, each a loop of 4 vertex ids
  const SQUARES = [];
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
    const o = [0, 1, 2, 3].filter(k => k !== i && k !== j);
    for (const a of [0, 1]) for (const b of [0, 1]) {
      const base = (a << o[0]) | (b << o[1]);
      SQUARES.push([base, base | 1 << i, base | 1 << i | 1 << j, base | 1 << j]);
    }
  }
  const st = { mode: 'proj', shape: 'tesseract', M: eye4(), spin4: false, turned: 0, w: 0, camYaw: 0.5, camPitch: -0.35, sawSphere: false, gemFound: false, gemS: null };
  const GEM = { p: [-3.7, 0.3, 0], w: 2.2 }, HS = { p: [3.7, 0, 0], r: 1.6 };
  function tools() {
    const t = [['Projection', () => { st.mode = 'proj'; tools(); }, st.mode === 'proj'], ['Slice (W)', () => { st.mode = 'slice'; tools(); }, st.mode === 'slice']];
    if (st.mode === 'proj') { for (const k in SH) t.push([k, () => { st.shape = k; tools(); setFacts(cur.facts()); }, st.shape === k]); t.push(['4D spin', () => { st.spin4 = !st.spin4; tools(); }, st.spin4]); }
    setTools(t);
    $('keys').innerHTML = st.mode === 'proj'
      ? '<b>drag</b> = turn in the W directions · <b>right-drag</b> = normal turn · <b>Q/E R/F T/G</b> XW YW ZW turns · <b>Tab</b> slice mode' + KEY_TAIL
      : '<b>↑/↓</b> or <b>Q/E</b> or <b>scroll</b> = move along W · <b>drag</b> = look around · <b>click</b> things · <b>Tab</b> projection' + KEY_TAIL;
  }
  function turnW(i, a) { rot4(st.M, i, 3, a); st.turned += Math.abs(a); if (st.turned > Math.PI) { if (!isDone(cur, 'inside')) floatText(W / 2, H * 0.2, 'It turned inside out! The inside cube swapped with the outside one.', '#7dff9a', 16); pass('inside'); } }
  dim({
    id: 'd4', n: 4, label: '4D', name: 'Hyperspace', blurb: 'A fourth direction, W, at right angles to all three of ours. We can only see its shadows and slices.',
    tests: [['inside', 'Turn the tesseract inside out (drag)', 'Turning in a W plane swaps inside and outside'], ['vanish', 'Slide along W until the hypersphere vanishes'], ['gem', 'Find the gem hiding somewhere along W']],
    facts: () => {
      const s = SH[st.shape];
      return facts('WHAT\'S NEW HERE', [
        'A new direction <b>W</b>, at 90° to left-right, up-down <i>and</i> forward-back at once. You can\'t point to it — but maths works perfectly there.',
        '<b>Projection</b>: the shadow of a 4D shape in 3D (then on your screen). A tesseract\'s shadow looks like a cube inside a cube; turning it in a W plane makes it flow <b>inside out</b>.',
        '<b>Slice</b>: our 3D world is one slice, W = 0. Slide along W and 4D things grow, change shape and vanish — just like the sphere did in Flatland.',
        'Weird 4D facts: knots fall apart in 4D (there\'s room to pass the string through itself), and you could take your heart out without cutting skin.',
        'The <b>24-cell</b> is a perfect shape that has no match in any other dimension.',
      ], [['Shape', s.name], ['corners', s.f[0]], ['edges', s.f[1]], ['faces', s.f[2]], [s.cell, s.f[3]], ['4D ball volume', 'π²/2 ≈ 4.93']]);
    },
    enter() { tools(); },
    demo(v) { if (v === 'slice') { st.mode = 'slice'; st.w = 0.6; tools(); } else { turnW(0, 0.7); turnW(1, 0.4); } },
    update(dt) {
      if (st.mode === 'proj') {
        if (!still) rot4(st.M, 0, 2, dt * 0.25);
        if (st.spin4 && !still) { turnW(0, dt * 0.5); turnW(2, dt * 0.3); }
        const k = (a, b) => ((keys[a] ? 1 : 0) - (keys[b] ? 1 : 0)) * dt * 1.2;
        if (k('e', 'q')) turnW(0, k('e', 'q')); if (k('r', 'f')) turnW(1, k('r', 'f')); if (k('t', 'g')) turnW(2, k('t', 'g'));
      } else {
        const v = ((keys.ArrowUp || keys.e) ? 1 : 0) - ((keys.ArrowDown || keys.q) ? 1 : 0);
        st.w = clamp(st.w + v * dt * 0.9, -3, 3);
        if (!still) { rot4(st.M, 0, 3, dt * 0.18); rot4(st.M, 1, 2, dt * 0.2); st.camYaw += dt * 0.05; }
        if (Math.abs(st.w) < HS.r) st.sawSphere = true;
        if (st.sawSphere && Math.abs(st.w) > HS.r + 0.02) pass('vanish');
      }
    },
    draw() {
      const g = X.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W * 0.7); g.addColorStop(0, '#141032'); g.addColorStop(1, '#04040a'); X.fillStyle = g; X.fillRect(0, 0, W, H);
      const dist = st.mode === "slice" ? 10 : 8.5, cp = Math.cos(st.camPitch);
      const cam = { x: -Math.sin(st.camYaw) * dist * cp, y: -Math.sin(st.camPitch) * dist, z: -Math.cos(st.camYaw) * dist * cp, yaw: st.camYaw, pitch: st.camPitch, f: 0.85, cx: midX() };
      R3.begin(cam);
      if (st.mode === 'proj') {
        const s = SH[st.shape];
        const P = s.V.map(v => { const p = mul4(st.M, v), k = 3 / (3.6 - p[3]); return { q: [p[0] * k * 1.6, p[1] * k * 1.6, p[2] * k * 1.6], w: p[3] }; });
        for (const [a, b] of s.E) {
          const w = (P[a].w + P[b].w) / 2, t = clamp((w + 1.6) / 3.2, 0, 1);
          R3.line(P[a].q, P[b].q, [lerp(90, 255, t), lerp(170, 150, t), lerp(255, 70, t)], 2.6, 0.95);
        }
        for (const p of P) { const t = clamp((p.w + 1.6) / 3.2, 0, 1); R3.dot(p.q, 3.5, [lerp(150, 255, t), lerp(210, 200, t), 255], 0.9); }
        R3.flush();
        label('colour = position along W:  blue = far side (−W)   orange = near side (+W)', W / 2, H - 112, '#8a93a8', 12);
        label(`turned through W: ${(st.turned * 180 / Math.PI).toFixed(0)}°`, W / 2, H - 130, st.turned > Math.PI ? '#7dff9a' : '#6b7488', 12);
      } else {
        for (let i = -6; i <= 6; i += 2) { R3.line([i, -2.4, -6], [i, -2.4, 6], [60, 60, 110], 1, 0.4, 30); R3.line([-6, -2.4, i], [6, -2.4, i], [60, 60, 110], 1, 0.4, 30); }
        // tesseract slice: each of its 24 squares crosses the hyperplane W = w in (at most) one segment
        const V = hypercube(4).V.map(v => mul4(st.M, v.map(c => c * 1.3)));
        const pts = [];
        for (const sq of SQUARES) {
          const hit = [];
          for (let i = 0; i < 4; i++) {
            const a = V[sq[i]], b = V[sq[(i + 1) % 4]], da = a[3] - st.w, db = b[3] - st.w;
            if (da * db < 0) { const t = da / (da - db); hit.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
          }
          if (hit.length >= 2) { R3.line(hit[0], hit[1], [120, 220, 255], 2.6, 0.95); pts.push(hit[0], hit[1]); }
        }
        for (const p of pts) R3.dot(p, 2.5, [220, 245, 255], 0.9);
        const hr = Math.abs(st.w) < HS.r ? Math.sqrt(HS.r * HS.r - st.w * st.w) : 0;
        if (hr > 0) R3.sphere(HS.p, hr, [255, 170, 80], 1, 1);
        const gd = Math.abs(st.w - GEM.w), gs = gd < 0.45 ? 1 - gd / 0.45 : 0;
        st.gemS = null;
        if (gs > 0) {
          const s = 0.55 * gs, c = GEM.p, a = T * 1.2;
          const ring = [0, 1, 2, 3].map(i => [c[0] + Math.cos(a + i * Math.PI / 2) * s, c[1], c[2] + Math.sin(a + i * Math.PI / 2) * s]);
          for (let i = 0; i < 4; i++) { const p = ring[i], q = ring[(i + 1) % 4]; R3.poly([[c[0], c[1] + s * 1.5, c[2]], p, q], [90, 255, 200]); R3.poly([[c[0], c[1] - s * 1.5, c[2]], q, p], [60, 190, 160]); }
          st.gemS = R3.screen(c);
        }
        R3.flush();
        const tag = (p, t, col) => { const s = R3.screen(p); if (s) label(t, s[0], s[1] - 70, col, 12, 'center', 600); };
        tag([0, 1.2, 0], 'slice of a tesseract', '#9ad8ff');
        tag(HS.p, hr > 0 ? 'slice of a hypersphere' : '(the hypersphere is gone — nothing at this W)', '#ffbf80');
        if (st.gemS && st.gemFound) tag(GEM.p, 'the 4D gem', '#7dffd0');
        // W slider
        const bx = 52, by0 = H * 0.46, by1 = H * 0.84, wy = lerp(by1, by0, (st.w + 3) / 6);
        X.strokeStyle = '#3a3f66'; X.lineWidth = 6; X.lineCap = 'round'; X.beginPath(); X.moveTo(bx, by0); X.lineTo(bx, by1); X.stroke(); X.lineCap = 'butt';
        X.fillStyle = '#c9b8ff'; X.beginPath(); X.arc(bx, wy, 10, 0, TAU); X.fill();
        label('W', bx, by0 - 16, '#c9b8ff', 16, 'center', 800); label(`W = ${st.w.toFixed(2)}`, bx, by1 + 26, '#c9b8ff', 13, 'center', 600);
        label('← our world (W = 0)', bx + 18, lerp(by1, by0, 0.5) + 4, '#6b7488', 11, 'left');
        X.fillStyle = '#6b7488'; X.fillRect(bx - 12, lerp(by1, by0, 0.5) - 1, 24, 2);
      }
    },
    keydown(k, e) {
      if (k === 'Tab') { st.mode = st.mode === 'proj' ? 'slice' : 'proj'; tools(); sfx('blip'); }
      if (st.mode === 'proj' && '1234'.includes(k)) { st.shape = Object.keys(SH)[+k - 1]; tools(); setFacts(cur.facts()); }
    },
    mousedown(x, y) {
      if (st.mode === 'slice' && st.gemS && Math.hypot(x - st.gemS[0], y - st.gemS[1]) < 45) {
        st.gemFound = true; sfx('gem'); pass('gem'); floatText(x, y - 30, `Found! It was hiding at W = ${GEM.w}`, '#7dffd0', 16);
      }
    },
    mousemove(x, y, dx, dy, e) {
      if (!mouse.down) return;
      if (st.mode === 'proj' && mouse.btn === 0 && !e.shiftKey) { turnW(0, dx * 0.008); turnW(1, dy * 0.008); }
      else if (st.mode === 'proj') { rot4(st.M, 0, 2, dx * 0.008); rot4(st.M, 1, 2, dy * 0.008); }
      else { st.camYaw += dx * 0.006; st.camPitch = clamp(st.camPitch - dy * 0.004, -1.2, 0.4); }
    },
    wheel(dy) { if (st.mode === 'slice') st.w = clamp(st.w - dy * 0.0025, -3, 3); },
  });
})();
