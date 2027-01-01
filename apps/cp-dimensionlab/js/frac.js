// Fractional dimensions: Cantor dust (0.63D), Koch snowflake (1.26D), Sierpinski triangle (1.58D),
// Sierpinski carpet (1.89D) and the Menger sponge (2.73D). Zoom forever, and measure the dimension by counting boxes.
'use strict';
const S3 = Math.sqrt(3);
const cmp = (T, m) => [T[0] * m[0] + T[2] * m[1], T[1] * m[0] + T[3] * m[1], T[0] * m[2] + T[2] * m[3], T[1] * m[2] + T[3] * m[3], T[0] * m[4] + T[2] * m[5] + T[4], T[1] * m[4] + T[3] * m[5] + T[5]];
const app = (T, x, y) => [T[0] * x + T[2] * y + T[4], T[1] * x + T[3] * y + T[5]];
const sc = (s, x, y) => [s, 0, 0, s, x, y];
const edgeT = (P, Q) => [Q[0] - P[0], Q[1] - P[1], -(Q[1] - P[1]), Q[0] - P[0], P[0], P[1]];

const FRACS = {
  cantor: { maps: [sc(1 / 3, 0, 0), sc(1 / 3, 2 / 3, 0)], r: 1 / 3, bb: [0, 0, 1, 0], c: [0.5, 0], span: 1.15 },
  koch: { maps: [sc(1 / 3, 0, 0), [1 / 6, S3 / 6, -S3 / 6, 1 / 6, 1 / 3, 0], [1 / 6, -S3 / 6, S3 / 6, 1 / 6, 0.5, S3 / 6], sc(1 / 3, 2 / 3, 0)], r: 1 / 3, bb: [0, -0.02, 1, 0.3], prim: 'seg',
    roots: [edgeT([0, 0], [1, 0]), edgeT([1, 0], [0.5, -S3 / 2]), edgeT([0.5, -S3 / 2], [0, 0])], c: [0.5, -0.29], span: 1.45, col: [130, 210, 255] },
  sierp: { maps: [sc(0.5, 0, 0), sc(0.5, 0.5, 0), sc(0.5, 0.25, S3 / 4)], r: 0.5, bb: [0, 0, 1, S3 / 2], prim: 'tri', c: [0.5, S3 / 4], span: 1.15, col: [255, 160, 90] },
  carpet: { maps: [], r: 1 / 3, bb: [0, 0, 1, 1], prim: 'sq', c: [0.5, 0.5], span: 1.2, col: [170, 130, 255] },
};
for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== 1 || j !== 1) FRACS.carpet.maps.push(sc(1 / 3, i / 3, j / 3));

// centres of all pieces at a given depth (in fractal units) — used for box counting
function pieceCentres(F, depth) {
  const out = [], cx = (F.bb[0] + F.bb[2]) / 2, cy = (F.bb[1] + F.bb[3]) / 2;
  const rec = (T, d) => { if (d === depth) { out.push(app(T, cx, cy)); return; } for (const m of F.maps) rec(cmp(T, m), d + 1); };
  rec([1, 0, 0, 1, 0, 0], 0); return out;
}

function makeFrac(key, info) {
  const F = FRACS[key];
  const st = { cx: F.c[0], cy: F.c[1], zoom: 1, level: 4, auto: false, drag: false, box: null, maxZoom: 1 };
  const MAXL = key === 'carpet' ? 5 : key === 'cantor' ? 12 : key === 'koch' ? 7 : 8;
  const px = () => Math.min(W - 700 > 400 ? W - 700 : W * 0.6, H * 0.78) / F.span * st.zoom;
  const S = () => { const s = px(); return [s, 0, 0, -s, W / 2 - st.cx * s, H / 2 + 20 + st.cy * s]; };
  function levelName() { return st.auto ? '∞ (as deep as the pixels go)' : String(st.level); }
  function setLevel(l) {
    if (l > MAXL) { if (!st.auto) { st.auto = true; pass('max'); floatText(W / 2, 120, 'Detail: ∞ — it keeps going as you zoom', '#7dff9a', 15); } }
    else { st.auto = false; st.level = clamp(l, 0, MAXL); }
    sfx('blip');
  }
  function startBox() {
    st.box = { k: 0, t: 0.01, res: [] }; sfx('blip');
  }
  function stepBox() {
    const b = st.box; b.k++;
    const K = key === 'cantor' ? 7 : 5; if (b.k > K) { b.done = true; pass('box'); return; }
    const g = Math.pow(F.r, b.k) * (key === 'sierp' ? 1 : 1);
    const depth = Math.min(b.k + 2, Math.floor(Math.log(70000) / Math.log(F.maps.length)));
    const set = new Set();
    for (const [x, y] of pieceCentres(F, depth)) set.add(Math.floor(x / g) + ',' + Math.floor((y - F.bb[1]) / g));
    b.cells = [...set].map(s => s.split(',').map(Number)); b.g = g;
    b.res.push([Math.log(1 / g), Math.log(set.size), set.size]);
    sfx('blip');
  }
  function slope(res) { const n = res.length; if (n < 2) return null; let sx = 0, sy = 0, sxx = 0, sxy = 0; for (const [x, y] of res) { sx += x; sy += y; sxx += x * x; sxy += x * y; } return (n * sxy - sx * sy) / (n * sxx - sx * sx); }

  function drawIFS() {
    const Sm = S(), thr = key === 'carpet' ? 2.5 : 1.5;
    const [vx0, vy0, vx1, vy1] = [-20, -20, W + 20, H + 20];
    let count = 0;
    const col = F.col;
    X.fillStyle = rgba(col); X.strokeStyle = rgba(col); X.lineWidth = 1.6;
    X.beginPath();
    const rec = (T, d) => {
      if (count > 160000) return;
      const pts = [app(T, F.bb[0], F.bb[1]), app(T, F.bb[2], F.bb[1]), app(T, F.bb[0], F.bb[3]), app(T, F.bb[2], F.bb[3])];
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 < vx0 || x0 > vx1 || y1 < vy0 || y0 > vy1) return;
      const size = Math.max(x1 - x0, y1 - y0);
      if ((st.auto && size < thr) || (!st.auto && d >= st.level) || d > 40) {
        count++;
        if (F.prim === 'seg') { const a = app(T, 0, 0), b = app(T, 1, 0); X.moveTo(a[0], a[1]); X.lineTo(b[0], b[1]); }
        else if (F.prim === 'tri') { const a = app(T, 0, 0), b = app(T, 1, 0), c = app(T, 0.5, S3 / 2); X.moveTo(a[0], a[1]); X.lineTo(b[0], b[1]); X.lineTo(c[0], c[1]); X.closePath(); }
        else { const a = app(T, 0, 0), b = app(T, 1, 0), c = app(T, 1, 1), e = app(T, 0, 1); X.moveTo(a[0], a[1]); X.lineTo(b[0], b[1]); X.lineTo(c[0], c[1]); X.lineTo(e[0], e[1]); X.closePath(); }
        return;
      }
      for (const m of F.maps) rec(cmp(T, m), d + 1);
    };
    for (const root of F.roots || [[1, 0, 0, 1, 0, 0]]) rec(cmp(Sm, root), 0);
    if (F.prim === 'seg') X.stroke(); else X.fill();
    return count;
  }
  function drawCantor() {
    const s = px(), ox = W / 2 - st.cx * s, top = H * 0.3;
    let rows = st.auto ? 30 : st.level + 1, count = 0;
    for (let k = 0; k < rows; k++) {
      const y = top + k * 26; if (y > H - 130) break;
      let any = false;
      X.fillStyle = hsl(200 - k * 12, 80, 62);
      const rec = (x0, w, d) => {
        if (x0 + w < -10 || x0 > W + 10) return;
        if (d === k || w < 1) { X.fillRect(x0, y, Math.max(w, 1), 14); any = true; count++; return; }
        rec(x0, w / 3, d + 1); rec(x0 + w * 2 / 3, w / 3, d + 1);
      };
      rec(ox, s, 0);
      if (st.auto && s * Math.pow(1 / 3, k) < 1) break;
      if (!any) break;
      label('step ' + k, Math.min(430, W * 0.3) - 14, y + 12, '#4a5572', 10, 'right');
    }
    return count;
  }
  function drawBox() {
    const b = st.box; if (!b || !b.cells) return;
    const Sm = S(), g = b.g;
    X.fillStyle = 'rgba(125,255,154,.18)'; X.strokeStyle = 'rgba(125,255,154,.6)'; X.lineWidth = 1;
    const off = F.bb[1];
    for (const [i, j] of b.cells) {
      if (key === 'cantor') { const s = px(), ox = W / 2 - st.cx * s; X.fillRect(ox + i * g * s, H * 0.3 - 8, g * s, (st.auto ? 30 : st.level + 1) * 26 + 4); X.strokeRect(ox + i * g * s, H * 0.3 - 8, g * s, (st.auto ? 30 : st.level + 1) * 26 + 4); continue; }
      const a = app(Sm, i * g, off + j * g), c = app(Sm, (i + 1) * g, off + (j + 1) * g);
      X.fillRect(Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.abs(c[0] - a[0]), Math.abs(c[1] - a[1]));
      if (Math.abs(c[0] - a[0]) > 4) X.strokeRect(Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.abs(c[0] - a[0]), Math.abs(c[1] - a[1]));
    }
  }
  function drawChart() {
    const b = st.box; if (!b || !b.res.length) return;
    const x0 = 30, y0 = H - 290, w = 220, h = 150;
    X.fillStyle = 'rgba(10,13,22,.85)'; X.fillRect(x0 - 10, y0 - 30, w + 20, h + 80);
    label('BOX COUNTING', x0, y0 - 12, '#8a93a8', 11, 'left', 700);
    const mx = b.res[b.res.length - 1][0] * 1.1 || 1, my = Math.max(...b.res.map(r => r[1])) * 1.1 || 1;
    X.strokeStyle = '#3a4258'; X.strokeRect(x0, y0, w, h);
    X.fillStyle = '#7dff9a';
    b.res.forEach(([lx, ly]) => { X.beginPath(); X.arc(x0 + lx / mx * w, y0 + h - ly / my * h, 4, 0, TAU); X.fill(); });
    const m = slope(b.res);
    if (m != null) { X.strokeStyle = 'rgba(125,255,154,.6)'; X.beginPath(); const r0 = b.res[0]; X.moveTo(x0 + r0[0] / mx * w, y0 + h - r0[1] / my * h); const r1 = b.res[b.res.length - 1]; X.lineTo(x0 + r1[0] / mx * w, y0 + h - (r0[1] + (r1[0] - r0[0]) * m) / my * h); X.stroke(); }
    const last = b.res[b.res.length - 1];
    label(`boxes ${(1 / b.g).toFixed(0)}× smaller → ${last[2].toLocaleString()} filled`, x0, y0 + h + 18, '#c9d0de', 12, 'left');
    label(m != null ? `slope = dimension ≈ ${m.toFixed(3)}` : 'smaller boxes…', x0, y0 + h + 36, '#7dff9a', 13, 'left', 700);
  }
  return dim({
    id: info.id, n: info.d, label: info.d.toFixed(2).replace(/0$/, '') + 'D', name: info.name, blurb: info.blurb, preview: info.preview,
    keys: '<b>scroll</b> zoom · <b>drag</b> move · <b>+/−</b> detail · <b>B</b> count boxes · <b>0</b> reset' + KEY_TAIL,
    tests: [['zoom', 'Zoom in 20× (it looks the same!)'], ['box', 'Measure the dimension by counting boxes (B)'], ['max', 'Turn detail up to ∞ (+)']],
    facts: () => facts('WHAT\'S NEW HERE', info.facts, [['Copies when you zoom', info.copies], ['Dimension', info.formula], ['Detail level', levelName()], ['Zoom', st.zoom.toFixed(1) + '×']]),
    enter() { setTools([['Count boxes (B)', startBox], ['Less detail (−)', () => { setLevel((st.auto ? MAXL : st.level) - 1); setFacts(cur.facts()); }], ['More detail (+)', () => { setLevel(st.auto ? MAXL + 1 : st.level + 1); setFacts(cur.facts()); }], ['Reset view (0)', () => { st.cx = F.c[0]; st.cy = F.c[1]; st.zoom = 1; }]]); },
    demo() { startBox(); for (let i = 0; i < 5; i++) stepBox(); },
    update(dt) {
      if (st.box && !st.box.done) { st.box.t -= dt; if (st.box.t <= 0) { st.box.t = 1.0; stepBox(); } }
      if (st.zoom >= 20 && !isDone(cur, 'zoom')) { pass('zoom'); }
      if (Math.floor(T * 2) !== st._ft) { st._ft = Math.floor(T * 2); setFacts(cur.facts()); }
    },
    draw() {
      const g = X.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W * 0.7); g.addColorStop(0, '#0d1424'); g.addColorStop(1, '#030308'); X.fillStyle = g; X.fillRect(0, 0, W, H);
      if (key === 'cantor') drawCantor(); else drawIFS();
      drawBox(); drawChart();
    },
    keydown(k) {
      if (k === '+' || k === '=' || k === ']') { setLevel(st.auto ? MAXL + 1 : st.level + 1); setFacts(cur.facts()); }
      if (k === '-' || k === '[') { setLevel((st.auto ? MAXL : st.level) - 1); setFacts(cur.facts()); }
      if (k === 'b') startBox();
      if (k === '0') { st.cx = F.c[0]; st.cy = F.c[1]; st.zoom = 1; }
    },
    mousedown() { st.drag = true; },
    mouseup() { st.drag = false; },
    mousemove(x, y, dx, dy) { if (st.drag && mouse.down) { const s = px(); st.cx -= dx / s; if (key !== 'cantor') st.cy += dy / s; } },
    wheel(dy, x, y) {
      const s0 = px(), fx = st.cx + (x - W / 2) / s0, fy = st.cy - (y - H / 2 - 20) / s0;
      st.zoom = clamp(st.zoom * Math.exp(-dy * 0.0025), 0.3, 1e7);
      const s1 = px(); st.cx = fx - (x - W / 2) / s1; if (key !== 'cantor') st.cy = fy + (y - H / 2 - 20) / s1;
    },
  });
}

// tiny previews for the hub cards
function fracPreview(key) {
  return (x, y, w, h) => {
    const F = FRACS[key], size = Math.min(w, h) * 0.8 / F.span;
    if (key === 'cantor') { for (let k = 0; k < 6; k++) { X.fillStyle = hsl(200 - k * 12, 80, 62); const rec = (x0, ww, d) => { if (d === k) { X.fillRect(x0, y - h * 0.3 + k * h * 0.12, Math.max(1, ww), h * 0.06); return; } rec(x0, ww / 3, d + 1); rec(x0 + ww * 2 / 3, ww / 3, d + 1); }; rec(x - w * 0.42, w * 0.84, 0); } return; }
    const Sm = [size, 0, 0, -size, x - F.c[0] * size, y + F.c[1] * size];
    X.fillStyle = rgba(F.col); X.strokeStyle = rgba(F.col); X.lineWidth = 1; X.beginPath();
    const L = key === 'carpet' ? 3 : 4;
    const rec = (T, d) => {
      if (d >= L) {
        if (F.prim === 'seg') { const a = app(T, 0, 0), b = app(T, 1, 0); X.moveTo(a[0], a[1]); X.lineTo(b[0], b[1]); }
        else if (F.prim === 'tri') { const a = app(T, 0, 0), b = app(T, 1, 0), c = app(T, 0.5, S3 / 2); X.moveTo(a[0], a[1]); X.lineTo(b[0], b[1]); X.lineTo(c[0], c[1]); X.closePath(); }
        else { const a = app(T, 0, 0), c = app(T, 1, 1); X.rect(Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.abs(c[0] - a[0]), Math.abs(c[1] - a[1])); }
        return;
      }
      for (const m of F.maps) rec(cmp(T, m), d + 1);
    };
    for (const root of F.roots || [[1, 0, 0, 1, 0, 0]]) rec(cmp(Sm, root), 0);
    if (F.prim === 'seg') X.stroke(); else X.fill();
  };
}

makeFrac('cantor', { id: 'fcantor', d: Math.log(2) / Math.log(3), name: 'Cantor dust', copies: '2 copies, each ⅓ size', formula: '3^D = 2 → D = log 2 / log 3 ≈ 0.631', preview: fracPreview('cantor'),
  blurb: 'Take a line. Remove the middle third. Do it again to every piece, forever. What\'s left is more than a point but less than a line.',
  facts: [
    'Dimensions don\'t have to be whole numbers! A shape\'s <b>fractal dimension</b> says how its "amount" grows when you zoom: zoom a line 3× and you need 3 copies (3¹); a square needs 9 (3²).',
    'Cantor dust: zoom 3× and you get <b>2</b> copies. So 3^D = 2, and D ≈ <b>0.631</b>.',
    'It has infinitely many points, but its total length is <b>0</b>. Georg Cantor described it in 1883.',
  ] });
makeFrac('koch', { id: 'fkoch', d: Math.log(4) / Math.log(3), name: 'Koch snowflake', copies: '4 copies, each ⅓ size', formula: '3^D = 4 → D ≈ 1.262', preview: fracPreview('koch'),
  blurb: 'Every straight bit grows a spike, and every spike grows spikes. A line so crinkly it\'s 1.26-dimensional.',
  facts: [
    'Each edge becomes <b>4 edges ⅓ as long</b>, so 3^D = 4 and D ≈ <b>1.262</b>.',
    'The snowflake\'s edge is <b>infinitely long</b>, but the snowflake has a normal, finite area.',
    'Real coastlines are like this! In 1967 Benoît Mandelbrot asked "How long is the coast of Britain?" — it depends on your ruler. Britain\'s coast is about <b>1.25-dimensional</b>.',
  ] });
makeFrac('sierp', { id: 'fsierp', d: Math.log(3) / Math.log(2), name: 'Sierpiński triangle', copies: '3 copies, each ½ size', formula: '2^D = 3 → D ≈ 1.585', preview: fracPreview('sierp'),
  blurb: 'Three half-size copies of itself, forever. It has no area at all, yet it\'s much more than a line.',
  facts: [
    'Zoom 2× and you get <b>3</b> copies: 2^D = 3, D ≈ <b>1.585</b>.',
    'Its area is <b>0</b> — every step removes a quarter of what\'s left.',
    'It hides in <b>Pascal\'s triangle</b>: colour in the odd numbers and this exact shape appears.',
  ] });
makeFrac('carpet', { id: 'fcarpet', d: Math.log(8) / Math.log(3), name: 'Sierpiński carpet', copies: '8 copies, each ⅓ size', formula: '3^D = 8 → D ≈ 1.893', preview: fracPreview('carpet'),
  blurb: 'Punch out the middle ninth of a square, forever. Almost 2D, but full of holes at every size.',
  facts: [
    '8 copies at ⅓ size: 3^D = 8, D ≈ <b>1.893</b>. Almost a full 2D square — but its area is <b>0</b>.',
    'It\'s "universal": <b>every possible curve</b> you could draw on paper fits inside it somewhere (bent, but unbroken).',
    'Phone and Wi-Fi antennas are sometimes shaped like fractals like this so they catch many wavelengths at once.',
  ] });

// =====================================================================================
//  Menger sponge — the 3D version, 2.727D
// =====================================================================================
(() => {
  const st = { level: 2, yaw: 0.7, pitch: -0.5, spun: 0, faces: null, box: null };
  function build(L) {
    const n = Math.pow(3, L), filled = new Set(), cubes = [];
    const solid = (x, y, z) => { for (let k = 0; k < L; k++) { const a = x % 3 === 1, b = y % 3 === 1, c = z % 3 === 1; if (a + b + c >= 2) return false; x = x / 3 | 0; y = y / 3 | 0; z = z / 3 | 0; } return true; };
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) if (solid(x, y, z)) { filled.add(x + ',' + y + ',' + z); cubes.push([x, y, z]); }
    const s = 3 / n, o = -1.5, faces = [];
    const has = (x, y, z) => filled.has(x + ',' + y + ',' + z);
    for (const [x, y, z] of cubes) {
      const X0 = o + x * s, Y0 = o + y * s, Z0 = o + z * s, X1 = X0 + s, Y1 = Y0 + s, Z1 = Z0 + s;
      const col = [lerp(120, 255, x / n), lerp(110, 200, y / n), lerp(255, 140, z / n)];
      if (!has(x, y, z - 1)) faces.push([[[X0, Y0, Z0], [X0, Y1, Z0], [X1, Y1, Z0], [X1, Y0, Z0]], col]);
      if (!has(x, y, z + 1)) faces.push([[[X1, Y0, Z1], [X1, Y1, Z1], [X0, Y1, Z1], [X0, Y0, Z1]], col]);
      if (!has(x - 1, y, z)) faces.push([[[X0, Y0, Z1], [X0, Y1, Z1], [X0, Y1, Z0], [X0, Y0, Z0]], col]);
      if (!has(x + 1, y, z)) faces.push([[[X1, Y0, Z0], [X1, Y1, Z0], [X1, Y1, Z1], [X1, Y0, Z1]], col]);
      if (!has(x, y - 1, z)) faces.push([[[X0, Y0, Z0], [X1, Y0, Z0], [X1, Y0, Z1], [X0, Y0, Z1]], col]);
      if (!has(x, y + 1, z)) faces.push([[[X0, Y1, Z1], [X1, Y1, Z1], [X1, Y1, Z0], [X0, Y1, Z0]], col]);
    }
    st.faces = faces; st.cubes = cubes.length;
  }
  const setL = l => { const nl = clamp(l, 0, 3); if (nl !== st.level) { st.level = nl; build(nl); sfx('blip'); if (nl === 3) pass('max'); setFacts(cur.facts()); } };
  dim({
    id: 'fmenger', n: Math.log(20) / Math.log(3), label: '2.73D', name: 'Menger sponge',
    blurb: 'A cube with holes punched through, then every smaller cube punched too — forever. Almost 3D, but it weighs nothing.',
    keys: '<b>drag</b> spin · <b>+/−</b> detail · <b>B</b> count boxes' + KEY_TAIL,
    tests: [['spin', 'Spin the sponge (drag)'], ['box', 'Count its boxes (B)'], ['max', 'Turn detail up to level 3 (+)']],
    preview(x, y, w, h) {
      const s = Math.min(w, h) * 0.12, a = T * 0.5;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== 1 || j !== 1) { X.fillStyle = hsl(260 + i * 15 + j * 10, 70, 65); X.fillRect(x + (i - 1.5) * s * 1.6 + Math.sin(a) * 2, y + (j - 1.5) * s * 1.6, s * 1.45, s * 1.45); }
    },
    facts: () => facts('WHAT\'S NEW HERE', [
      'Each cube becomes <b>20 cubes ⅓ the size</b> (the middle of each face and the very centre are removed). 3^D = 20, D ≈ <b>2.727</b>.',
      'Keep going forever and its <b>volume goes to 0</b> while its <b>surface area becomes infinite</b>.',
      'In 2014, people all over the world folded about <b>a million business cards</b> into giant Menger sponges (the MegaMenger).',
    ], [['Copies when you zoom', '20 copies, each ⅓ size'], ['Level', String(st.level)], ['Little cubes', (st.cubes || 0).toLocaleString()], ['Volume left', (Math.pow(20 / 27, st.level) * 100).toFixed(1) + '%']]),
    enter() { if (!st.faces) build(st.level); setTools([['Count boxes (B)', () => this.keydown('b')], ['Less detail (−)', () => setL(st.level - 1)], ['More detail (+)', () => setL(st.level + 1)]]); },
    update(dt) { if (!mouse.down && !still) st.yaw += dt * 0.15; if (st.box) { st.box.t += dt; if (st.box.t > 4 && !st.box.done) { st.box.done = true; pass('box'); } } },
    draw() {
      const g = X.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W * 0.7); g.addColorStop(0, '#16112a'); g.addColorStop(1, '#030308'); X.fillStyle = g; X.fillRect(0, 0, W, H);
      const d = 8, cp = Math.cos(st.pitch);
      R3.begin({ x: -Math.sin(st.yaw) * d * cp, y: -Math.sin(st.pitch) * d, z: -Math.cos(st.yaw) * d * cp, yaw: st.yaw, pitch: st.pitch, f: 1.0 });
      for (const [p, c] of st.faces) R3.poly(p, c, { cull: true, stroke: st.level < 3 ? 'rgba(0,0,0,.25)' : null, lw: 1 });
      R3.flush();
      if (st.box) {
        const x0 = 30, y0 = H - 290;
        X.fillStyle = 'rgba(10,13,22,.85)'; X.fillRect(x0 - 10, y0 - 30, 240, 190);
        label('BOX COUNTING', x0, y0 - 12, '#8a93a8', 11, 'left', 700);
        const rows = Math.min(5, 1 + Math.floor(st.box.t));
        for (let k = 1; k <= rows; k++) label(`boxes 1/${Math.pow(3, k)} wide → ${Math.pow(20, k).toLocaleString()} filled`, x0, y0 + 8 + k * 20, '#c9d0de', 12, 'left');
        if (rows >= 2) label(`each step: ×3 smaller, ×20 boxes → D = log 20 / log 3 ≈ 2.727`, x0, y0 + 138, '#7dff9a', 11, 'left', 700);
      }
    },
    keydown(k) {
      if (k === '+' || k === '=' || k === ']') setL(st.level + 1);
      if (k === '-' || k === '[') setL(st.level - 1);
      if (k === 'b') { st.box = { t: 0 }; sfx('blip'); }
    },
    mousemove(x, y, dx, dy) { if (mouse.down) { st.yaw += dx * 0.006; st.pitch = clamp(st.pitch - dy * 0.005, -1.4, 1.4); st.spun += Math.abs(dx) + Math.abs(dy); if (st.spun > 400) pass('spin'); } },
  });
})();
