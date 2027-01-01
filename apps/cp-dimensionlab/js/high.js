// High dimensions: 5D…12D, 24D, 26D (all drawn as true n-D shapes, squashed flat), then ∞D.
'use strict';

// ---------- an n-D shape drawer: rotate with an m×m matrix, then project with "Petrie" directions ----------
function NView(shape, n) {
  const self = { shape, n, B: null, geo: null, dirs: null, scale: 1, sampled: false, spun: 0 };
  self.build = function (shape) {
    self.shape = shape;
    const big = shape === 'cube' && n > 13;
    if (big) {                                        // 2^24 corners won't fit: draw a random handful and their neighbours
      const V = [], E = [];
      for (let i = 0; i < 1400; i++) { const p = Array.from({ length: n }, () => Math.random() < 0.5 ? -1 : 1); V.push(p);
        for (let k = 0; k < 2; k++) { const ax = Math.random() * n | 0, q = p.slice(); q[ax] = -q[ax]; V.push(q); E.push([V.length - 2 - k, V.length - 1, ax]); } }
      self.geo = { V, E, m: n }; self.sampled = true;
    } else { self.geo = shape === 'cube' ? hypercube(n) : shape === 'simplex' ? simplex(n) : orthoplex(n); self.sampled = false; }
    const m = self.geo.m;
    self.B = Array.from({ length: m }, (_, i) => Array.from({ length: m }, (_, j) => +(i === j)));
    const step = shape === 'simplex' ? TAU / m : Math.PI / m;
    self.dirs = Array.from({ length: m }, (_, k) => [Math.cos(k * step - Math.PI / 2), Math.sin(k * step - Math.PI / 2)]);
    let r = 0; for (const v of self.geo.V) { let x = 0, y = 0; for (let k = 0; k < m; k++) { x += v[k] * self.dirs[k][0]; y += v[k] * self.dirs[k][1]; } r = Math.max(r, Math.hypot(x, y)); }
    self.scale = 1 / (r || 1);
  };
  self.rot = function (i, j, a) { const B = self.B, m = B.length; i %= m; j %= m; if (i === j) return; const c = Math.cos(a), s = Math.sin(a); for (let k = 0; k < m; k++) { const u = B[i][k], v = B[j][k]; B[i][k] = u * c - v * s; B[j][k] = u * s + v * c; } };
  self.draw = function (cx, cy, R, alpha = 1, lw = 1.2) {
    const { V, E, m } = self.geo, B = self.B, D = self.dirs, P = new Float32Array(V.length * 2);
    // fold B into the 2D directions once: screen = (D^T B) v
    const ux = new Float32Array(m), uy = new Float32Array(m);
    for (let k = 0; k < m; k++) { let x = 0, y = 0; for (let r = 0; r < m; r++) { x += D[r][0] * B[r][k]; y += D[r][1] * B[r][k]; } ux[k] = x; uy[k] = y; }
    const s = R * self.scale;
    for (let i = 0; i < V.length; i++) { const v = V[i]; let x = 0, y = 0; for (let k = 0; k < m; k++) { x += v[k] * ux[k]; y += v[k] * uy[k]; } P[i * 2] = cx + x * s; P[i * 2 + 1] = cy + y * s; }
    const groups = Math.min(m, 12), many = E.length > 3000;
    X.lineWidth = many ? 0.7 : lw; X.globalAlpha = alpha * (many ? 0.35 : 0.85);
    for (let g = 0; g < groups; g++) {
      X.strokeStyle = hsl(Math.round(360 * g / groups), 85, 65); X.beginPath();
      for (const e of E) if (e[2] % groups === g) { X.moveTo(P[e[0] * 2], P[e[0] * 2 + 1]); X.lineTo(P[e[1] * 2], P[e[1] * 2 + 1]); }
      X.stroke();
    }
    X.globalAlpha = alpha; X.fillStyle = '#e8f4ff';
    const dot = V.length > 2000 ? 0.9 : V.length > 300 ? 1.4 : 2.6;
    for (let i = 0; i < V.length; i++) X.fillRect(P[i * 2] - dot, P[i * 2 + 1] - dot, dot * 2, dot * 2);
    X.globalAlpha = 1;
  };
  self.autoSpin = function (dt) { const m = self.B.length; for (let k = 0; k < Math.min(m, 6); k++) self.rot(k, (k * 3 + 1) % m, dt * 0.12 * Math.sin(T * 0.13 + k)); };
  self.build(shape);
  return self;
}

const SHAPE_NAMES = { cube: n => `${n}-cube (hypercube)`, simplex: n => `${n}-simplex (n-D triangle)`, cross: n => `${n}-orthoplex (n-D diamond)` };
function makeHyper(n, info) {
  let view = null, shape = 'cube';
  const setShape = s => { shape = s; view.build(s === 'cross' ? 'orthoplex' : s); tools(); setFacts(cur.facts()); if (s === 'simplex') pass('simplex'); if (s === 'cross') pass('cross'); };
  function tools() { setTools([['Hypercube (1)', () => setShape('cube'), shape === 'cube'], ['Simplex (2)', () => setShape('simplex'), shape === 'simplex'], ['Cross-polytope (3)', () => setShape('cross'), shape === 'cross']]); }
  return dim({
    id: 'd' + n, n, label: n + 'D', name: info.name, blurb: info.blurb,
    keys: '<b>drag</b> spin it through its ' + n + ' directions · <b>1/2/3</b> change shape' + KEY_TAIL,
    tests: [['spin', 'Spin it through the higher dimensions (drag)'], ['simplex', `See the ${n}-D triangle (simplex)`], ['cross', `See the ${n}-D diamond (cross-polytope)`]],
    facts() {
      const f = fvector(shape, n), rows = [['Shape', SHAPE_NAMES[shape](n)]];
      const big = v => v > 1e9 ? fmt(v) : v.toLocaleString('en-US');
      f.forEach((v, k) => { if (k < 4 || k === n - 1) rows.push([k === n - 1 ? `${n - 1}-D sides` : FACE_NAMES[k], big(v)]); });
      rows.push(['Corner-to-corner of the cube', '√' + n + ' ≈ ' + Math.sqrt(n).toFixed(3)]);
      rows.push(['Unit ball volume', ballVol(n).toPrecision(4)]);
      return facts('WHAT\'S NEW HERE', info.facts, rows);
    },
    enter() { if (!view) view = NView('cube', n); tools(); },
    update(dt) { if (!still) view.autoSpin(dt); },
    draw() {
      const g = X.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W * 0.7); g.addColorStop(0, '#120c26'); g.addColorStop(1, '#030308'); X.fillStyle = g; X.fillRect(0, 0, W, H);
      view.draw(W / 2, H / 2 + 10, Math.min(W * 0.27, H * 0.4));
      if (view.sampled) label(`showing ${view.geo.V.length.toLocaleString()} random corners of 2^${n} = ${Math.pow(2, n).toLocaleString('en-US')} — the rest won't fit in any computer screen`, W / 2, H - 62, '#8a93a8', 12);
      else label(`every corner and edge of the ${SHAPE_NAMES[shape](n)} — each colour is one of its directions`, W / 2, H - 62, '#8a93a8', 12);
    },
    keydown(k) { if (k === '1') setShape('cube'); if (k === '2') setShape('simplex'); if (k === '3') setShape('cross'); },
    mousemove(x, y, dx, dy) {
      if (!mouse.down) return;
      const m = view.B.length; view.rot(0, m - 1, dx * 0.006); view.rot(1, m - 2, dy * 0.006);
      view.spun += Math.abs(dx) + Math.abs(dy); if (view.spun > 600) pass('spin');
    },
  });
}

makeHyper(5, { name: 'The biggest ball', blurb: 'Five directions. Of every dimension, this is where a ball of radius 1 has the most room inside.', facts: [
  'Of all dimensions, the <b>5D ball</b> has the biggest volume: 8π²/15 ≈ <b>5.26</b>. After this, balls start <i>shrinking</i>!',
  'In 1921 Theodor Kaluza added a tiny curled-up <b>5th dimension</b> to Einstein\'s maths — and electricity and magnetism popped out of gravity\'s equations.',
  'The 5-cube has 32 corners. Every corner touches 5 edges, one per direction.' ] });
makeHyper(6, { name: 'Curled-up space', blurb: 'In string theory, six extra dimensions are curled up smaller than an atom at every point around you.', facts: [
  'String theory says that at every point of space, <b>6 extra dimensions</b> are curled into a tiny shape called a <b>Calabi–Yau</b> shape.',
  'The ball volume is π³/6 ≈ 5.17 — already smaller than in 5D.',
  'The 6-D cross-polytope has 12 corners — one on each end of 6 axes.' ] });
makeHyper(7, { name: 'Cross products', blurb: 'Seven directions — and a trick that only works here and in 3D.', facts: [
  'The <b>cross product</b> (two arrows → an arrow at right angles to both) only exists in <b>3D and 7D</b>. Nowhere else!',
  'In 1956 John Milnor found <b>"exotic" 7D spheres</b>: shapes that are spheres if you\'re allowed to bend, but not if they must stay smooth. There are 28 kinds.',
  'The 7-cube has 128 corners and 448 edges.' ] });
makeHyper(8, { name: 'The E8 packing', blurb: 'Stack 8D balls as tightly as possible and you get one of the most beautiful patterns in maths.', facts: [
  'The best way to stack balls in 8D is the <b>E8 lattice</b>: every ball touches 240 others. Maryna Viazovska proved it in 2016 and won the Fields Medal.',
  '<b>Octonions</b> are numbers with 8 parts. After 1, 2 (complex) and 4 (quaternions), 8 is the last size where you can still divide.',
  'The 8-cube: 256 corners, 1,024 edges.' ] });
makeHyper(9, { name: 'The box paradox', blurb: 'Put a ball in each corner of a box and squeeze one more ball in the middle. In 9D it touches the walls.', facts: [
  'Fill a box (side 4) with 2ⁿ balls of radius 1, one per corner, and fit a ball in the gap in the middle. Its radius is <b>√n − 1</b>.',
  'In 2D it\'s tiny (0.41). In <b>9D it\'s radius 2 — it touches the box\'s walls</b>, even though it\'s squeezed between all the others.',
  'The 9-cube has 512 corners — each one a ball in the paradox.' ] });
makeHyper(10, { name: 'Superstrings', blurb: 'Superstring theory only works in exactly ten dimensions: our 4 plus 6 curled up.', facts: [
  '<b>Superstring theory</b> only makes sense in exactly <b>10 dimensions</b> (9 of space, 1 of time).',
  'The box paradox gets worse: in 10D the middle ball pokes <b>outside the box</b>, even though the box contains it.',
  'Almost all of a high-dimensional orange is peel: in 10D, 65% of a ball\'s volume is in its outer tenth.' ] });
makeHyper(11, { name: 'M-theory', blurb: 'Eleven dimensions: the number that joins the five string theories into one.', facts: [
  'In 1995 Edward Witten showed the five string theories are parts of one bigger theory in <b>11 dimensions</b>, called <b>M-theory</b>.',
  'In 11D a unit ball fills only <b>0.09%</b> of the box around it — nearly all the box is corners.',
  'The 11-cube has 2,048 corners and 11,264 edges, all drawn here.' ] });
makeHyper(12, { name: 'All corners', blurb: 'Twelve directions. Almost every bit of a hypercube is now out in its corners.', facts: [
  'A 12-cube has <b>4,096 corners and 24,576 edges</b>. Every one is on screen right now.',
  'Pick two random corners and draw lines to them from the centre: the higher the dimension, the closer they get to <b>right angles</b>. High-dimensional space is mostly "sideways".',
  'F-theory, a cousin of string theory, uses 12 dimensions.' ] });
makeHyper(24, { name: 'The Leech lattice', blurb: 'Twenty-four dimensions hide one of the most perfect patterns in all of maths.', facts: [
  'The best packing of balls in 24D is the <b>Leech lattice</b>. Each ball touches <b>196,560</b> others! (Proved in 2016.)',
  'Its symmetries are connected to the "Monster", a symmetry group with about 8×10⁵³ elements.',
  'The 24-cube has 16,777,216 corners — far too many to draw, so you see a random sample.' ] });
makeHyper(26, { name: 'Bosonic strings', blurb: 'The first string theory needed 26 dimensions — no more, no less.', facts: [
  'The first string theory (bosonic strings) only works in <b>26 dimensions</b>. In any other number, the maths breaks.',
  'One reason: the strange sum 1 + 2 + 3 + 4 + … gets treated as <b>−1/12</b>, and only 26 makes things cancel.',
  'The 26-cube has 67,108,864 corners.' ] });

// =====================================================================================
//  ∞D — keep adding dimensions forever
// =====================================================================================
(() => {
  const st = { n: 1, rate: 1, view: null, vn: 0, cloud: null };
  const pow2 = n => n < 50 ? Math.pow(2, n).toLocaleString('en-US') : '10^' + Math.floor(n * Math.LOG10E * Math.LN2).toLocaleString('en-US');
  function makeCloud(n) {                            // a few hundred random corners: in huge n they blur into a Gaussian fuzz
    const pts = [], m = Math.min(n, 400), P = 900;
    for (let i = 0; i < P; i++) { let x = 0, y = 0; for (let k = 0; k < m; k++) { const s = Math.random() < 0.5 ? -1 : 1, a = Math.PI * k / m; x += s * Math.cos(a); y += s * Math.sin(a); } pts.push([x / Math.sqrt(m), y / Math.sqrt(m)]); }
    return pts;
  }
  const bars = () => { const L = Math.min(560, W - 760 > 380 ? 560 : W * 0.5); return { x: W / 2 - L / 2, y: H - 170, w: L, h: 90 }; };
  dim({
    id: 'dinf', n: Infinity, label: '∞D', name: 'Infinite dimensions', blurb: 'Hold → to keep adding dimensions. It speeds up. It never stops.',
    keys: '<b>hold →</b> add dimensions (faster and faster) · <b>←</b> go back · <b>click a bar</b> to check a ball' + KEY_TAIL,
    tests: [['n100', 'Reach 100 dimensions'], ['biggest', 'Find the dimension where a ball is biggest (click a bar)'], ['inf', 'Reach ∞']],
    facts: () => facts('WHAT\'S NEW HERE', [
      'You can always add one more direction, so there\'s no "last" dimension. Mathematicians use <b>infinite-dimensional spaces</b> all the time.',
      'Quantum physics lives in one: a single electron\'s state is a point in <b>Hilbert space</b>, which has infinitely many directions.',
      'Every sound is a point in ∞D too: each pure note is one direction, and a sound is how much of each note it has (that\'s how MP3s work).',
      'As n grows, a ball of radius 1 <b>shrinks to 0 volume</b>, while the diagonal of a cube (√n) grows forever.',
      'Listen: the music is a <b>Shepard tone</b> — it climbs forever but never gets higher.',
    ]),
    enter() { st.n = 1; st.rate = 1; st.vn = 0; },
    update(dt) {
      const up = keys.ArrowRight || keys.d || keys.ArrowUp, dn = keys.ArrowLeft || keys.a || keys.ArrowDown;
      if (up && isFinite(st.n)) { st.rate *= 1 + dt * 1.1; st.n += st.rate * dt; } else if (dn && isFinite(st.n)) { st.rate *= 1 + dt * 1.1; st.n = Math.max(1, st.n - st.rate * dt); } else st.rate = 1.5;
      if (st.n > 1e7 && isFinite(st.n)) { st.n = Infinity; sfx('portal'); pass('inf'); toast('∞ DIMENSIONS', 'Every direction at once. The ball has 0 volume, the cube\'s diagonal is infinitely long.'); }
      if (st.n >= 100) pass('n100');
      const n = isFinite(st.n) ? Math.floor(st.n) : 1e9;
      if (n !== st.vn) {
        st.vn = n;
        if (n >= 2 && n <= 10) { st.view = NView('cube', n); st.cloud = null; }
        else if (n > 10) { st.view = null; if (!st.cloud || n <= 400 || Math.random() < 0.1) st.cloud = makeCloud(n); }
        else st.view = null;
        if (n > 1 && n < 1000) sfx('blip');
      }
      if (st.view && !still) st.view.autoSpin(dt * 3);
    },
    draw() {
      const g = X.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W * 0.7); g.addColorStop(0, '#1c0d2c'); g.addColorStop(1, '#030308'); X.fillStyle = g; X.fillRect(0, 0, W, H);
      const n = st.n, ni = Math.floor(n), cx = W / 2, cy = H * 0.42, R = Math.min(W * 0.2, H * 0.27);
      if (!isFinite(n)) {
        for (let i = 0; i < 90; i++) { const a = i * 2.39996 + T * 0.2, r = (i / 90) * R * 1.3; X.strokeStyle = hsl((i * 4 + T * 60) % 360, 80, 65, 0.35); X.beginPath(); X.moveTo(cx, cy); X.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); X.stroke(); }
        label('∞', cx, cy + 50, '#fff', 150, 'center', 800);
      } else if (st.view) st.view.draw(cx, cy, R);
      else if (st.cloud) { X.fillStyle = 'rgba(220,200,255,.7)'; for (const [x, y] of st.cloud) X.fillRect(cx + x * R * 0.45 - 1, cy + y * R * 0.45 - 1, 2, 2); }
      else { X.strokeStyle = '#ffd27a'; X.lineWidth = 3; X.beginPath(); X.moveTo(cx - R, cy); X.lineTo(cx + R, cy); X.stroke(); }
      // the counter
      label(isFinite(n) ? ni.toLocaleString('en-US') + 'D' : '∞D', cx, H * 0.11, '#fff', 44, 'center', 800);
      const lines = isFinite(n) ? [
        `corners of the cube: 2^${ni.toLocaleString('en-US')} = ${pow2(ni)}`,
        `corner-to-corner: √${ni.toLocaleString('en-US')} ≈ ${fmt(Math.sqrt(ni))} times the side`,
        `unit ball volume: ${ni < 400 ? ballVol(ni).toPrecision(3) : '≈ 0'}${ni > 10 ? '   (it\'s a fuzzy cloud now: random corners pile up in the middle)' : ''}`,
      ] : ['corners: ∞ · diagonal: ∞ · ball volume: 0'];
      lines.forEach((t, i) => label(t, cx, H * 0.11 + 30 + i * 19, '#a9b2c6', 13));
      // ball volume by dimension
      const b = bars(), vmax = 5.3;
      label('VOLUME OF A BALL OF RADIUS 1, BY DIMENSION', b.x + b.w / 2, b.y - 8, '#6b7488', 11, 'center', 700);
      for (let k = 1; k <= 20; k++) {
        const v = ballVol(k), bw = b.w / 20, h = v / vmax * b.h, x = b.x + (k - 1) * bw;
        X.fillStyle = k === ni ? '#ffd27a' : hsl(250 - k * 6, 70, 62, 0.85); X.fillRect(x + 2, b.y + b.h - h, bw - 4, Math.max(1, h));
        label(String(k), x + bw / 2, b.y + b.h + 14, '#6b7488', 10);
      }
    },
    mousedown(x, y) {
      const b = bars();
      if (x >= b.x && x <= b.x + b.w && y >= b.y - 10 && y <= b.y + b.h + 20) {
        const k = 1 + Math.floor((x - b.x) / (b.w / 20)), v = ballVol(k);
        if (k === 5) { pass('biggest'); sfx('gem'); floatText(x, b.y - 24, `${k}D: ${v.toFixed(3)} — the biggest of all!`, '#7dff9a', 15); }
        else { sfx('blip'); floatText(x, b.y - 24, `${k}D: ${v.toFixed(3)}`, '#c9d0de', 14); }
      }
    },
    keydown(k) { if (k === 'r' && !isFinite(st.n)) { st.n = 1; st.vn = 0; } },
  });
})();
