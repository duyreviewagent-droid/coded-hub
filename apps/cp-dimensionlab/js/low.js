// Low dimensions: −∞D … −1D (the "how empty" scale), 0D, 1D (Lineland) and 2D (Flatland).
'use strict';

// Γ(x) by Lanczos, with the reflection formula for x < ½ (poles return Infinity)
function gamma(x) {
  if (x < 0.5) { const s = Math.sin(Math.PI * x); if (Math.abs(s) < 1e-12) return Infinity; return Math.PI / (s * gamma(1 - x)); }
  const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  x -= 1; let a = c[0]; const t = x + g + 0.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return Math.sqrt(TAU) * Math.pow(t, x + 0.5) * Math.exp(-t) * a;
}
function ballVol(n) { const G = gamma(n / 2 + 1); return isFinite(G) ? Math.pow(Math.PI, n / 2) / G : 0; }

// slow drifting specks for the empty rooms
const SPECKS = Array.from({ length: 70 }, () => [Math.random(), Math.random(), Math.random() * 0.6 + 0.2, Math.random() * TAU]);
function drawVoid(bright = 1, tint = [80, 90, 140]) {
  const g = X.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.7);
  g.addColorStop(0, rgba([tint[0] * 0.12 * bright, tint[1] * 0.12 * bright, tint[2] * 0.12 * bright]));
  g.addColorStop(1, '#010103'); X.fillStyle = g; X.fillRect(0, 0, W, H);
  for (const s of SPECKS) {
    const x = ((s[0] + T * 0.004 * s[2]) % 1) * W, y = ((s[1] + Math.sin(T * 0.1 + s[3]) * 0.01) % 1) * H;
    X.fillStyle = rgba(tint, 0.12 * bright * (0.5 + 0.5 * Math.sin(T * s[2] + s[3]))); X.fillRect(x, y, 1.5, 1.5);
  }
}
function label(text, x, y, color = '#aab', size = 13, align = 'center', weight = 500) {
  X.font = `${weight} ${size}px -apple-system,sans-serif`; X.fillStyle = color; X.textAlign = align; X.fillText(text, x, y); X.textAlign = 'left';
}
function facts(title, paras, table) {
  let h = `<h4>${title}</h4>` + paras.map(p => `<p>${p}</p>`).join('');
  if (table) h += '<table>' + table.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('') + '</table>';
  return h;
}
const KEY_TAIL = ' · <b>H</b> hold still · <b>I</b> facts · <b>M</b> music · <b>P</b> pause · <b>Esc</b> lab';

// =====================================================================================
//  NEGATIVE DIMENSIONS — the meeting rule: two shapes of dimension a and b in a space of
//  dimension d usually meet in a shape of dimension a + b − d. When that is negative they
//  almost never meet, and −k means you must line up k numbers by hand to force it.
// =====================================================================================
function makeNeg(cfg) {
  const inf = cfg.dials === Infinity;
  const st = { dials: [], sel: 0, meets: 0, meetT: -1, locked: 0, scroll: 0, drag: false, spin: 0 };
  const newDial = () => { const t = 0.12 + Math.random() * 0.76; return { t, v: t > 0.5 ? t - 0.32 - Math.random() * 0.08 : t + 0.32 + Math.random() * 0.08, lock: false, flash: 0 }; };
  function reset() { st.dials = []; for (let i = 0; i < (inf ? 16 : cfg.dials); i++) st.dials.push(newDial()); st.sel = 0; st.locked = 0; st.scroll = 0; }
  function layout() {
    const x0 = Math.min(430, W * 0.3), x1 = W - Math.min(340, W * 0.24);
    const inset = !!cfg.scene;
    return { x0, x1, y0: inset ? H * 0.5 : H * 0.3, y1: H - 100, cx: (x0 + x1) / 2 };
  }
  function axisX(i, L) {
    if (inf) return L.cx + (i - st.scroll) * 78;
    const k = st.dials.length; if (k === 1) return L.cx;
    const span = Math.min(L.x1 - L.x0 - 60, k * 90); return L.cx - span / 2 + span * i / (k - 1);
  }
  const valY = (v, L) => L.y1 - v * (L.y1 - L.y0);
  function gap() { let s = 0; for (const d of st.dials) s += (d.v - d.t) ** 2; return Math.sqrt(s); }
  function lockCheck() {
    for (let i = 0; i < st.dials.length; i++) {
      const d = st.dials[i];
      if (!d.lock && Math.abs(d.v - d.t) < 0.018) {
        d.lock = true; d.v = d.t; d.flash = 1; st.locked++; sfx('gem'); pass('lock');
        if (inf) { if (st.locked >= 5) pass('lock5'); if (st.locked >= 20) pass('lock20'); while (st.dials.length < st.locked + 16) st.dials.push(newDial()); }
        const nxt = st.dials.findIndex(q => !q.lock);
        if (nxt >= 0 && i === st.sel) st.sel = nxt;
        if (!inf && st.locked === st.dials.length) {
          st.meetT = 0; st.meets++; sfx('portal'); pass('meet'); if (st.meets >= 3) pass('meet3');
          toast('THEY MET!', `You had to line up ${cfg.dials} number${cfg.dials > 1 ? 's' : ''} — that's what ${cfg.label} means`);
        }
      }
    }
  }
  function giveUp() {
    pass('giveup');
    toast('Correct — it never ends.', 'Two random points in ∞-dimensional space never meet. That is −∞D: infinitely empty.');
  }
  function drawScene(L) {
    const cam = { x: 0, y: 0, z: 0, yaw: st.spin, pitch: -0.38, cx: L.cx, cy: H * 0.26, fpx: H * 0.42 };
    const dist = 11; cam.x = -Math.sin(st.spin) * dist * Math.cos(0.38); cam.z = -Math.cos(st.spin) * dist * Math.cos(0.38); cam.y = dist * Math.sin(0.38);
    R3.begin(cam);
    for (let i = -4; i <= 4; i++) { R3.line([i, -2.2, -4], [i, -2.2, 4], [70, 80, 120], 1, 0.35, 50); R3.line([-4, -2.2, i], [4, -2.2, i], [70, 80, 120], 1, 0.35, 50); }
    const D = st.dials.map(d => (d.v - d.t) * 6), A = [255, 170, 60], B = [90, 190, 255];
    const meet = st.meetT >= 0;
    let a, b;
    if (cfg.scene === 'lines') {
      R3.line([-5, 0, 0], [5, 0, 0], A, 4); R3.line([0, D[0], -5], [0, D[0], 5], B, 4); a = [0, 0, 0]; b = [0, D[0], 0];
    } else if (cfg.scene === 'pointline') {
      R3.line([-5, 0, 0], [5, 0, 0], A, 4); b = [1.5, D[0], D[1]]; a = [1.5, 0, 0]; R3.sphere(b, 0.28, B, 1, 1);
    } else {
      a = [0, 0, 0]; b = [D[0], D[1], D[2]]; R3.sphere(a, 0.28, A, 1, 1); R3.sphere(b, 0.28, B, 1, 1);
    }
    if (!meet) { const n = 10; for (let i = 0; i < n; i += 2) R3.line(a.map((v, k) => lerp(v, b[k], i / n)), a.map((v, k) => lerp(v, b[k], (i + 1) / n)), [255, 255, 255], 1.2, 0.7); }
    else R3.sphere(a, 0.3 + st.meetT * 1.5, [255, 255, 200], clamp(1 - st.meetT, 0, 1) * 0.6, 1);
    R3.flush();
    label(cfg.sceneLabel, L.cx, H * 0.06 + 30, '#8a93a8', 13);
  }
  return {
    reset, tests: inf
      ? [['lock', 'Lock your first dial'], ['lock5', 'Lock 5 dials'], ['lock20', 'Lock 20 dials'], ['giveup', 'Figure out what happens (G)', 'You can never finish infinity']]
      : [[cfg.n === -1 ? 'nothing' : 'lock', cfg.n === -1 ? 'Click on the nothing' : 'Lock your first dial'], ['meet', cfg.meetText], ['meet3', 'Make them meet 3 times', 'New positions every time']],
    enter() { reset(); st.meets = 0; setTools(inf ? [['Give up (G)', giveUp]] : [['New positions', () => reset()]]); },
    update(dt) {
      if (!still) st.spin += dt * 0.25;
      const d = st.dials[st.sel];
      if (d && !d.lock) {
        const sp = (keys.Shift ? 0.06 : 0.35) * dt;
        if (keys.ArrowUp || keys.w) d.v = clamp(d.v + sp, 0, 1);
        if (keys.ArrowDown || keys.s) d.v = clamp(d.v - sp, 0, 1);
      }
      lockCheck();
      for (const q of st.dials) q.flash = Math.max(0, q.flash - dt * 1.5);
      if (st.meetT >= 0) { st.meetT += dt; if (st.meetT > 3) { st.meetT = -1; reset(); } }
      st.scroll = lerp(st.scroll, st.sel, 1 - Math.exp(-dt * 8));
    },
    draw() {
      drawVoid(cfg.bright, [110, 80, 170]);
      const L = layout();
      if (cfg.scene) drawScene(L);
      else {
        X.globalAlpha = 0.85;
        label(cfg.sceneLabel, L.cx, H * 0.14, '#c9b8ff', 18, 'center', 600);
        label(cfg.sceneSub, L.cx, H * 0.14 + 24, '#8a93a8', 13);
        X.globalAlpha = 1;
      }
      // parallel-coordinate dials: one axis per number you have to line up
      const vis = [];
      for (let i = 0; i < st.dials.length; i++) { const x = axisX(i, L); if (x > L.x0 - 40 && x < L.x1 + 40) vis.push([i, x]); }
      for (const [poly, col] of [['t', 'rgba(255,170,60,.55)'], ['v', 'rgba(90,190,255,.75)']]) {
        X.strokeStyle = col; X.lineWidth = 2; X.beginPath();
        vis.forEach(([i, x], k) => { const y = valY(st.dials[i][poly], L); k ? X.lineTo(x, y) : X.moveTo(x, y); }); X.stroke();
      }
      for (const [i, x] of vis) {
        const d = st.dials[i], fade = inf ? clamp(1 - Math.abs(x - L.cx) / ((L.x1 - L.x0) / 2 + 30), 0, 1) : 1;
        X.globalAlpha = 0.25 + 0.75 * fade;
        X.strokeStyle = d.lock ? '#7dff9a' : i === st.sel ? '#6ee7ff' : '#3a4258'; X.lineWidth = i === st.sel ? 3 : 2;
        X.beginPath(); X.moveTo(x, L.y0); X.lineTo(x, L.y1); X.stroke();
        const ty = valY(d.t, L), vy = valY(d.v, L);
        X.fillStyle = '#ffaa3c'; X.beginPath(); X.moveTo(x, ty - 8); X.lineTo(x + 8, ty); X.lineTo(x, ty + 8); X.lineTo(x - 8, ty); X.fill();
        X.fillStyle = d.lock ? '#7dff9a' : '#5abeff'; X.beginPath(); X.arc(x, vy, 7 + d.flash * 10, 0, TAU); X.fill();
        label(inf ? `#${i + 1}` : `dial ${i + 1}`, x, L.y1 + 20, d.lock ? '#7dff9a' : '#8a93a8', 12);
        X.globalAlpha = 1;
      }
      const remaining = inf ? '∞' : st.dials.length - st.locked;
      label(inf ? `Locked ${st.locked} · still to go: ∞` : `Distance between them: ${gap().toFixed(3)}   ·   dials left: ${remaining}`, L.cx, L.y1 + 50, '#c9d0de', 15, 'center', 600);
      label('◆ where they must be     ● where yours is', L.cx, L.y0 - 14, '#6b7488', 12);
      if (st.meetT >= 0) { X.fillStyle = `rgba(255,255,220,${0.25 * clamp(1 - st.meetT, 0, 1)})`; X.fillRect(0, 0, W, H); }
    },
    keydown(k) {
      if (k === 'ArrowLeft' || k === 'a') { st.sel = Math.max(0, st.sel - 1); sfx('blip'); }
      if (k === 'ArrowRight' || k === 'd') { st.sel = Math.min(st.dials.length - 1, st.sel + 1); if (inf && st.sel > st.dials.length - 10) st.dials.push(newDial()); sfx('blip'); }
      if (k === 'g' && inf) giveUp();
    },
    mousedown(x, y) {
      const L = layout();
      for (let i = 0; i < st.dials.length; i++) {
        const ax = axisX(i, L);
        if (Math.abs(x - ax) < 24 && y > L.y0 - 20 && y < L.y1 + 20) {
          st.sel = i; st.drag = true; if (!st.dials[i].lock) st.dials[i].v = clamp((L.y1 - y) / (L.y1 - L.y0), 0, 1); return;
        }
      }
      if (cfg.n === -1) { pass('nothing'); floatText(x, y, '∅  (you clicked the empty set)', '#c9b8ff', 16); sfx('no'); }
    },
    mousemove(x, y) { if (st.drag && mouse.down) { const L = layout(), d = st.dials[st.sel]; if (!d.lock) d.v = clamp((L.y1 - y) / (L.y1 - L.y0), 0, 1); } },
    mouseup() { st.drag = false; },
  };
}
function negDim(n, cfg) {
  const m = makeNeg(Object.assign({ n }, cfg));
  const V = ballVol(n);
  return dim(Object.assign(m, {
    id: 'n' + (n === -Infinity ? 'inf' : -n), n, label: n === -Infinity ? '−∞D' : `−${-n}D`, name: cfg.name, blurb: cfg.blurb,
    keys: '<b>←/→</b> pick a dial · <b>↑/↓</b> turn it (hold <b>Shift</b> = fine) · or <b>drag</b> a dial' + KEY_TAIL,
    facts: () => facts('WHAT\'S NEW HERE', cfg.facts, isFinite(n) ? [['Meeting rule', cfg.rule], ['Numbers to line up', String(-n)], ['Ball "volume" from the formula', (Math.abs(V) < 1e-12 ? '0' : V.toPrecision(4))]] : [['Numbers to line up', '∞'], ['Ball "volume"', 'undefined']]),
  }));
}

negDim(-Infinity, {
  name: 'Infinitely empty', dials: Infinity, objA: 'two points', objB: 'infinite space', bright: 0.35,
  blurb: 'Two points in a space with infinitely many directions. Line them up one direction at a time… forever.',
  sceneLabel: 'Two points in ∞-dimensional space', sceneSub: 'every dial is one more direction they could miss each other in',
  facts: [
    'Here the meeting rule gives 0 + 0 − ∞ = <b>−∞</b>. However many dials you lock, infinitely many are left, so the two points never meet.',
    'Mathematicians really use −∞ as a dimension: the <b>zero polynomial</b> is said to have degree −∞, and the <b>zero ring</b> has dimension −∞. Some books even give the empty set dimension −∞ instead of −1.',
    'Listen: the music here is a <b>Shepard tone</b> — it sounds like it falls forever but never gets lower.',
  ],
});
negDim(-10, {
  name: 'Superspace', dials: 10, meetText: 'Make the two points meet', objA: 'two points', objB: '10-D space', bright: 0.55,
  blurb: 'Two points in 10-D space: to make them touch you must match all ten numbers.',
  sceneLabel: 'Two points in 10-dimensional space', sceneSub: 'too many directions to draw, so each one is a dial', rule: '0 + 0 − 10 = −10',
  facts: [
    'Physicists use spaces where some directions count <b>negative</b>. In supersymmetry maths, "odd" directions are made of numbers where a·b = −b·a, and each one subtracts 1 from the dimension.',
    'A superspace with 2 ordinary and 12 odd directions has <b>superdimension 2 − 12 = −10</b>.',
    'The more negative the dimension, the emptier: Benoît Mandelbrot (the fractal guy) used negative dimensions to measure <i>how empty</i> an empty set is.',
  ],
});
negDim(-4, {
  name: 'Two points in 4D', dials: 4, meetText: 'Make the two points meet', objA: 'two points', objB: '4-D space', bright: 0.7,
  blurb: 'Even in 4D, two dust specks almost never sit in the same spot. Four numbers to line up.',
  sceneLabel: 'Two points in 4-dimensional space', sceneSub: 'x, y, z and w — four dials', rule: '0 + 0 − 4 = −4',
  facts: [
    'Every time you add a direction, it gets one step <b>harder</b> for two random things to meet. That\'s why the dimension keeps going down.',
    'Plug −4 into the ball-volume formula and you get exactly <b>0</b>: the formula has a "wall" (Γ is infinite) at every negative even number.',
    'Trick: a negative dimension isn\'t a place you could stand in. It\'s a <b>measure of how hard something is to happen</b>.',
  ],
});
negDim(-3, {
  name: 'Two points in 3D', dials: 3, meetText: 'Make the two points meet', objA: 'two points', objB: '3-D space', bright: 0.8, scene: 'points',
  blurb: 'Two specks in a room. They only touch if all three of x, y and z match.',
  sceneLabel: 'orange point and blue point in 3D — the dashed line is the gap', rule: '0 + 0 − 3 = −3',
  facts: [
    'Two points in 3D: 0 + 0 − 3 = <b>−3</b>. You need to match <b>3 numbers</b>. That\'s why two flies in a room basically never collide by accident.',
    'Weird fact: plug n = −3 into the formula for the volume of a ball and you get <b>−1/(2π²) ≈ −0.0507</b>. A <i>negative</i> volume!',
    'The dimensions on this side are "anti" versions: −3 is as far below nothing as 3D is above it.',
  ],
});
negDim(-2, {
  name: 'Point meets line', dials: 2, meetText: 'Make the dot land on the line', objA: 'a point', objB: 'a line', bright: 0.9, scene: 'pointline',
  blurb: 'A dot and a line in 3D. Slide the dot until it lands exactly on the line.',
  sceneLabel: 'the blue dot has to land on the orange line', rule: '0 + 1 − 3 = −2',
  facts: [
    'A point (0D) and a line (1D) in 3D: 0 + 1 − 3 = <b>−2</b>. Two numbers to line up.',
    'In physics, "ghost" particles in quantum calculations act like <b>negative directions</b>: they cancel the 2 fake ways a light wave could wiggle.',
    'The ball-volume formula at −2 gives exactly <b>0</b>.',
  ],
});
negDim(-1, {
  name: 'The empty set ∅', dials: 1, meetText: 'Make the two lines cross', objA: 'two lines', objB: '', bright: 1, scene: 'lines',
  blurb: 'One step below a point: nothing at all. Also: two lines in 3D usually miss each other.',
  sceneLabel: 'two lines in 3D — slide the blue one until they cross', rule: '1 + 1 − 3 = −1',
  facts: [
    '<b>−1 is the dimension of nothing</b> (the empty set ∅). A point is 0D; "no point at all" is one less.',
    'Every shape has exactly one empty part, the <b>nullitope</b>. A cube is: 1 nothing, 8 corners, 12 edges, 6 faces, 1 inside.',
    'Two lines in 3D: 1 + 1 − 3 = <b>−1</b>, so they usually miss (they\'re "skew"). You only need to fix 1 number to make them cross.',
    'Ball-volume formula at −1: <b>1/π ≈ 0.318</b>.',
  ],
});

// =====================================================================================
//  0D — one point. You are it.
// =====================================================================================
(() => {
  let hue = 190, shake = 0, tries = 0;
  dim({
    id: 'd0', n: 0, label: '0D', name: 'A single point', blurb: 'No length, no width, no height. There is exactly one place, and you are in it.',
    keys: '<b>arrows</b> try to move · <b>click</b> the point · <b>C</b> change yourself' + KEY_TAIL,
    tests: [['move', 'Try to move'], ['count', 'Count everything in the universe (click)'], ['change', 'Change yourself (C)', 'In 0D, change in time is the only thing that can happen']],
    facts: () => facts('WHAT\'S NEW HERE', [
      'A point has <b>no size at all</b>. There\'s nowhere to go, because "somewhere else" doesn\'t exist.',
      'Things can still <b>change</b> over time — a 0D universe can blink, change colour, or count. That\'s it.',
      'The 0-cube is a point: <b>1 corner</b>, and nothing else (well — plus the empty part from −1D).',
      'A 0D being\'s whole view of its world: one dot of colour, which is also itself.',
    ], [['Directions', '0'], ['Things that fit', '1'], ['Ball volume', '1']]),
    enter() { tries = 0; },
    update(dt) { shake = Math.max(0, shake - dt * 3); },
    draw() {
      drawVoid(0.6, [60, 120, 160]);
      const x = W / 2 + Math.sin(T * 70) * shake * 6, y = H / 2;
      const g = X.createRadialGradient(x, y, 0, x, y, 60); g.addColorStop(0, hsl(hue, 90, 70, 0.6)); g.addColorStop(1, hsl(hue, 90, 50, 0));
      X.fillStyle = g; X.beginPath(); X.arc(x, y, 60, 0, TAU); X.fill();
      X.fillStyle = hsl(hue, 100, 85); X.beginPath(); X.arc(x, y, 4 + Math.sin(T * 2) * 0.6, 0, TAU); X.fill();
      label('you  (and also: everything)', x, y + 46, '#8a93a8', 12);
      if (tries) label(`tried to move ${tries}×   ·   distance moved: 0`, W / 2, H - 70, '#6b7488', 13);
    },
    keydown(k) {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'w', 'a', 's', 'd'].includes(k)) {
        shake = 1; tries++; sfx('no'); pass('move');
        floatText(W / 2, H / 2 - 60, ['There is no direction to move in.', 'Left? Doesn\'t exist.', 'Nowhere else exists.', 'Still here. Always here.'][tries % 4], '#ffb4b4', 16);
      }
      if (k === 'c' || k === ' ') { hue = (hue + 67) % 360; sfx('blip'); pass('change'); floatText(W / 2, H / 2 - 60, 'You changed! (that\'s all a point can do)', hsl(hue, 90, 75), 15); }
    },
    mousedown(x, y) {
      if (Math.hypot(x - W / 2, y - H / 2) < 40) { pass('count'); sfx('gem'); floatText(W / 2, H / 2 - 60, 'Things in the universe: 1  (you)', '#7dff9a', 18); }
      else { sfx('no'); floatText(x, y, 'there is no "there"', '#8a93a8', 14); }
    },
  });
})();

// =====================================================================================
//  1D — Lineland. One direction. Nobody can ever pass anybody.
// =====================================================================================
(() => {
  const LEN = 120;
  const st = { p: 10, moved: 0, red: 36, redDir: 1, bumps: 0, touching: false, vis: null, eyeL: null, eyeR: null };
  const OTHERS = [{ x: 70, w: 1.4, col: [255, 210, 70], name: 'yellow' }, { x: 92, w: 3, col: [200, 120, 255], name: 'purple' }];
  function look(from, dir) {                // nearest thing seen in one direction → [colour, distance]
    let best = null;
    const things = [{ a: st.red, b: st.red + 2, col: [255, 80, 80] }, ...OTHERS.map(o => ({ a: o.x, b: o.x + o.w, col: o.col })), { a: -5, b: 0, col: [120, 130, 150] }, { a: LEN, b: LEN + 5, col: [120, 130, 150] }];
    if (st.vis && st.vis.half > 0) things.push({ a: st.vis.c - st.vis.half, b: st.vis.c + st.vis.half, col: [255, 240, 120] });
    for (const t of things) {
      const d = dir > 0 ? t.a - from : from - t.b;
      if (d >= -0.01 && (!best || d < best[1])) best = [t.col, Math.max(0, d)];
    }
    return best;
  }
  dim({
    id: 'd1', n: 1, label: '1D', name: 'Lineland', blurb: 'One direction: forward or back. Everyone lives on the same line, forever in the same order.',
    keys: '<b>←/→</b> move · <b>X</b> summon a 2D visitor' + KEY_TAIL,
    tests: [['move', 'Move 10 steps along the line'], ['bump', 'Try to get past the red guy (3 bumps)', 'There\'s no "around" in 1D'], ['visit', 'Watch a 2D visitor pass through (X)']],
    facts: () => facts('WHAT\'S NEW HERE', [
      'One direction appears: <b>length</b>. You can go forward and back, nothing else.',
      'Nobody can ever <b>pass</b> anybody. The order of everyone on the line can never change.',
      'Your eyes see a <b>single dot</b> each (a 0D picture). Lineland\'s haze makes far things dimmer, so brightness = distance.',
      'A circle from 2D passing through the line looks like a segment that <b>appears out of nowhere</b>, grows, shrinks and vanishes.',
    ], [['Directions', '1'], ['1-cube (segment)', '2 corners · 1 edge'], ['Ball (segment) "volume"', '2']]),
    enter() { st.vis = null; },
    demo() { st.vis = { c: st.p + 9, y: -3, half: 0 }; },
    update(dt) {
      let v = 0; if (keys.ArrowLeft || keys.a) v -= 9; if (keys.ArrowRight || keys.d) v += 9;
      const old = st.p; let np = clamp(st.p + v * dt, 0, LEN - 2);
      // the red guy patrols 30–48 and nobody can get through him
      st.red += st.redDir * 2.5 * dt; if (st.red > 48) st.redDir = -1; if (st.red < 30) st.redDir = 1;
      let touch = false;
      if (np < st.red && np + 2 > st.red) { np = st.red - 2; touch = v > 0; st.redDir = 1; }
      if (np > st.red && np < st.red + 2) { np = st.red + 2; touch = v < 0; st.redDir = -1; }
      for (const o of OTHERS) { if (np + 2 > o.x && np < o.x && v > 0) np = o.x - 2; if (np < o.x + o.w && np > o.x && v < 0) np = o.x + o.w; }
      if (touch && !st.touching) { st.bumps++; sfx('bump'); floatText(W / 2, H * 0.55 - 40, st.bumps < 3 ? 'BUMP! can\'t get past' : 'There is no way around. "Around" needs 2D.', '#ff8a8a', 15); if (st.bumps >= 3) pass('bump'); }
      st.touching = touch;
      st.moved += Math.abs(np - old); st.p = np; if (st.moved >= 10) pass('move');
      if (st.vis) { st.vis.y += dt * 1.1; const R = 6; st.vis.half = st.vis.y * st.vis.y < R * R ? Math.sqrt(R * R - st.vis.y * st.vis.y) : 0; if (st.vis.y > R + 1) { st.vis = null; pass('visit'); } }
    },
    draw() {
      drawVoid(0.7, [70, 110, 170]);
      const s = Math.min(16, W / 70), ly = H * 0.55, cx = W / 2 - (st.p + 1) * s;
      const sx = x => cx + x * s;
      // the 2D visitor: we can see the whole circle, Linelanders only see where it crosses their line
      if (st.vis) {
        const R = 6;
        X.setLineDash([5, 6]); X.strokeStyle = 'rgba(255,240,120,.35)'; X.lineWidth = 1.5;
        X.beginPath(); X.arc(sx(st.vis.c), ly - st.vis.y * s, R * s, 0, TAU); X.stroke(); X.setLineDash([]);
        label('a 2D circle (only you can see all of it)', sx(st.vis.c), ly - st.vis.y * s - R * s - 10, 'rgba(255,240,120,.6)', 12);
      }
      X.strokeStyle = '#2c3550'; X.lineWidth = 2; X.beginPath(); X.moveTo(sx(-5), ly); X.lineTo(sx(LEN + 5), ly); X.stroke();
      for (let i = 0; i <= LEN; i += 10) { X.fillStyle = '#3a4562'; X.fillRect(sx(i) - 0.5, ly + 8, 1, 6); label(String(i), sx(i), ly + 28, '#4a5572', 10); }
      const seg = (a, b, col, w = 7) => { X.strokeStyle = rgba(col); X.lineWidth = w; X.lineCap = 'round'; X.beginPath(); X.moveTo(sx(a), ly); X.lineTo(sx(b), ly); X.stroke(); X.lineCap = 'butt'; };
      seg(-5, 0, [90, 100, 120], 10); seg(LEN, LEN + 5, [90, 100, 120], 10);
      seg(st.red, st.red + 2, [255, 80, 80]); label('red guy', sx(st.red + 1), ly - 16, '#ff9a9a', 11);
      for (const o of OTHERS) { seg(o.x, o.x + o.w, o.col); label(o.name, sx(o.x + o.w / 2), ly - 16, rgba(o.col, 0.8), 11); }
      if (st.vis && st.vis.half > 0) seg(st.vis.c - st.vis.half, st.vis.c + st.vis.half, [255, 240, 120], 9);
      seg(st.p, st.p + 2, [90, 190, 255], 9); label('you', sx(st.p + 1), ly - 16, '#9ad8ff', 12, 'center', 700);
      // what you actually see: one dot per eye
      const by = H - 150, bw = 64;
      [[-1, 'left eye'], [1, 'right eye']].forEach(([dir, nm], k) => {
        const seen = look(dir < 0 ? st.p : st.p + 2, dir), x = W / 2 + (k ? 20 : -20 - bw);
        const fog = seen ? Math.exp(-seen[1] / 18) : 0, col = seen ? seen[0] : [0, 0, 0];
        X.fillStyle = rgba([lerp(25, col[0], fog), lerp(28, col[1], fog), lerp(36, col[2], fog)]);
        X.fillRect(x, by, bw, bw); X.strokeStyle = '#56607a'; X.strokeRect(x, by, bw, bw);
        label(nm, x + bw / 2, by + bw + 16, '#8a93a8', 11);
      });
      label('WHAT A LINELANDER SEES', W / 2, by - 10, '#6b7488', 11, 'center', 700);
    },
    keydown(k) { if (k === 'x' && !st.vis) { st.vis = { c: st.p + 9, y: -7, half: 0 }; sfx('whoosh'); } },
  });
})();

// =====================================================================================
//  2D — Flatland. A plane, a 1D eye, and a sealed house only a 3D being can get into.
// =====================================================================================
(() => {
  const reg = (cx, cz, r, n, rot, col, name) => ({ pts: Array.from({ length: n }, (_, i) => [cx + r * Math.sin(rot + i * TAU / n), cz + r * Math.cos(rot + i * TAU / n)]), c: [cx, cz], col, name, solid: true });
  const SHAPES = [
    reg(8, 7, 2.1, 4, Math.PI / 4, [90, 220, 160], 'green square'),
    reg(-10, 5, 2.1, 4, 0.3, [255, 190, 70], 'gold square'),
    reg(-8, -10, 2.4, 5, 0, [200, 120, 255], 'pentagon'),
    reg(12, -8, 2.6, 6, 0, [255, 110, 140], 'hexagon'),
    reg(3, 16, 1.6, 3, 0.4, [120, 170, 255], 'triangle'),
  ];
  const HOUSE = { c: [0, -12], h: 3.2, col: [230, 230, 240] };
  const B = 22;
  const segs = [];
  for (const s of SHAPES) s.pts.forEach((p, i) => segs.push([p, s.pts[(i + 1) % s.pts.length], s.col]));
  const hp = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [HOUSE.c[0] + a * HOUSE.h, HOUSE.c[1] + b * HOUSE.h]);
  hp.forEach((p, i) => segs.push([p, hp[(i + 1) % 4], HOUSE.col]));
  [[[-B, -B], [B, -B]], [[B, -B], [B, B]], [[B, B], [-B, B]], [[-B, B], [-B, -B]]].forEach(([a, b]) => segs.push([a, b, [110, 120, 140]]));
  const st = { x: 0, z: 0, a: 0, lift: 0, lifted: false, gem: false, around: SHAPES.map(() => ({ acc: 0, last: null })), vis: null };
  function segDist(px, pz, a, b) {
    const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz), 0, 1);
    const qx = a[0] + dx * t, qz = a[1] + dz * t; return [Math.hypot(px - qx, pz - qz), qx, qz];
  }
  function inPoly(px, pz, pts) { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > pz) !== (b[1] > pz) && px < (b[0] - a[0]) * (pz - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
  function rayHit(ox, oz, dx, dz) {
    let best = 1e9, col = null;
    for (const [a, b, c] of segs) {
      const ex = b[0] - a[0], ez = b[1] - a[1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
      const t = ((a[0] - ox) * ez - (a[1] - oz) * ex) / den, u = ((a[0] - ox) * dz - (a[1] - oz) * dx) / den;
      if (t > 0 && u >= 0 && u <= 1 && t < best) { best = t; col = c; }
    }
    if (st.vis && st.vis.r > 0) {
      const fx = ox - st.vis.x, fz = oz - st.vis.z, bq = fx * dx + fz * dz, cq = fx * fx + fz * fz - st.vis.r * st.vis.r, disc = bq * bq - cq;
      if (disc > 0) { const t = -bq - Math.sqrt(disc); if (t > 0 && t < best) { best = t; col = [255, 240, 120]; } }
    }
    if (!st.gem && Math.hypot(HOUSE.c[0] - ox, HOUSE.c[1] - oz) < 20) {
      const fx = ox - HOUSE.c[0], fz = oz - HOUSE.c[1], bq = fx * dx + fz * dz, cq = fx * fx + fz * fz - 0.25, disc = bq * bq - cq;
      if (disc > 0) { const t = -bq - Math.sqrt(disc); if (t > 0 && t < best) { best = t; col = [120, 255, 255]; } }
    }
    return [best, col];
  }
  function toggleLift() {
    if (!st.lifted) { st.lifted = true; sfx('whoosh'); floatText(W / 2, H * 0.3, 'A 3D hand lifts you OUT of Flatland', '#9ad8ff', 17); return; }
    for (const [a, b] of segs) if (segDist(st.x, st.z, a, b)[0] < 0.8) { sfx('no'); floatText(W / 2, H * 0.3, 'Can\'t land on a line — move a bit', '#ffb4b4', 15); return; }
    for (const s of SHAPES) if (inPoly(st.x, st.z, s.pts)) { sfx('no'); floatText(W / 2, H * 0.3, `Can't land inside the ${s.name} — it's solid`, '#ffb4b4', 15); return; }
    st.lifted = false; sfx('down');
    if (inPoly(st.x, st.z, hp)) floatText(W / 2, H * 0.3, 'You\'re inside the sealed house! No door needed.', '#7dff9a', 17);
  }
  dim({
    _st: st, id: 'd2', n: 2, label: '2D', name: 'Flatland', blurb: 'Length and width. You can finally go AROUND things — but you can never go over them.',
    keys: '<b>W/S</b> or <b>↑/↓</b> move · <b>A/D</b> or <b>←/→</b> turn · <b>U</b> lift into 3D / drop · <b>X</b> 3D visitor' + KEY_TAIL,
    tests: [['around', 'Walk all the way around a shape'], ['gem', 'Take the gem from the sealed house', 'Hint: no door. Think in 3D (U).'], ['touch', 'Touch the 3D visitor (X)']],
    facts: () => facts('WHAT\'S NEW HERE', [
      '2D adds <b>width</b>: now you can go <b>around</b> things, which was impossible in Lineland.',
      'Your eye sees a <b>1D picture</b> — the strip at the top. Flatlanders judge shapes by how the brightness fades along an edge.',
      'A square with no door is <b>perfectly sealed</b> to a Flatlander. A 3D being can just lift you up and drop you inside.',
      'A sphere passing through looks like a circle that <b>appears, grows, shrinks and vanishes</b> — from the 1884 book <i>Flatland</i> by Edwin Abbott.',
      'Fun fact: a 2D animal can\'t have a tube through its body — its gut would cut it into two pieces!',
    ], [['Directions', '2'], ['Square', '4 corners · 4 edges · 1 face'], ['Ball (disc) area', 'π ≈ 3.14']]),
    enter() { st.vis = null; if (st.lifted) { st.lifted = false; st.lift = 0; } },
    demo(v) { if (v === 'lift') { st.lifted = true; st.lift = 1; st.x = 0; st.z = -4; } else st.vis = { x: st.x, z: st.z + 5, y: 1.5, r: 0 }; },
    update(dt) {
      const turn = ((keys.ArrowRight || keys.d) ? 1 : 0) - ((keys.ArrowLeft || keys.a) ? 1 : 0);
      const mv = ((keys.ArrowUp || keys.w) ? 1 : 0) - ((keys.ArrowDown || keys.s) ? 1 : 0);
      st.a += turn * 2.6 * dt;
      st.x += Math.sin(st.a) * mv * 7 * dt; st.z += Math.cos(st.a) * mv * 7 * dt;
      st.x = clamp(st.x, -B + 0.7, B - 0.7); st.z = clamp(st.z, -B + 0.7, B - 0.7);
      st.lift = clamp(st.lift + (st.lifted ? 1 : -1) * dt * 1.8, 0, 1);
      if (!st.lifted && st.lift < 0.05) {
        for (let it = 0; it < 2; it++) for (const [a, b] of segs) {
          const [d, qx, qz] = segDist(st.x, st.z, a, b);
          if (d < 0.6 && d > 1e-6) { st.x = qx + (st.x - qx) / d * 0.6; st.z = qz + (st.z - qz) / d * 0.6; }
        }
        if (st.vis && st.vis.r > 0) {
          const d = Math.hypot(st.x - st.vis.x, st.z - st.vis.z);
          if (d < st.vis.r + 0.6) { pass('touch'); if (d > 1e-6) { st.x = st.vis.x + (st.x - st.vis.x) / d * (st.vis.r + 0.6); st.z = st.vis.z + (st.z - st.vis.z) / d * (st.vis.r + 0.6); } }
        }
        if (!st.gem && Math.hypot(st.x - HOUSE.c[0], st.z - HOUSE.c[1]) < 1.1) { st.gem = true; sfx('gem'); pass('gem'); floatText(W / 2, H * 0.3, 'Got it! Now you\'re locked in… lift out again (U)', '#7dff9a', 16); }
      }
      // going around a shape: add up how far round its centre you've turned while close to it
      SHAPES.forEach((s, i) => {
        const r = st.around[i], d = Math.hypot(st.x - s.c[0], st.z - s.c[1]);
        if (d > 6.5 || st.lift > 0.1) { r.acc = 0; r.last = null; return; }
        const ang = Math.atan2(st.z - s.c[1], st.x - s.c[0]);
        if (r.last != null) { let da = ang - r.last; if (da > Math.PI) da -= TAU; if (da < -Math.PI) da += TAU; r.acc += da; }
        r.last = ang;
        if (Math.abs(r.acc) > TAU) { pass('around'); r.acc = 0; floatText(W / 2, H * 0.3, `You went around the ${s.name}! (impossible in 1D)`, '#7dff9a', 16); }
      });
      if (st.vis) { st.vis.y -= dt * 0.55; const R = 3; st.vis.r = st.vis.y * st.vis.y < R * R ? Math.sqrt(R * R - st.vis.y * st.vis.y) : 0; if (st.vis.y < -R - 0.5) st.vis = null; }
    },
    draw() {
      X.fillStyle = '#06070c'; X.fillRect(0, 0, W, H);
      const t = st.lift, e = t * t * (3 - 2 * t);
      const pitch = lerp(-Math.PI / 2 + 0.0001, -0.62, e), back = lerp(0, 15, e), up = lerp(26, 11, e);
      R3.begin({ x: st.x, y: up, z: st.z - back, yaw: 0, pitch, f: 0.95 });
      R3.poly([[-B, 0, -B], [B, 0, -B], [B, 0, B], [-B, 0, B]], [20, 24, 36], { shade: false, bias: 1000 });
      for (let i = -B; i <= B; i += 4) { R3.line([i, 0, -B], [i, 0, B], [40, 48, 70], 1, 0.5, 900); R3.line([-B, 0, i], [B, 0, i], [40, 48, 70], 1, 0.5, 900); }
      for (const s of SHAPES) R3.poly(s.pts.map(p => [p[0], 0, p[1]]), s.col.map(c => c * 0.75), { shade: false, bias: 500, stroke: rgba(s.col), lw: 2 });
      for (const [a, b, c] of segs.slice(-8)) R3.line([a[0], 0, a[1]], [b[0], 0, b[1]], c, 3, 1, 480);
      if (!st.gem) { const s = 0.5 + Math.sin(T * 3) * 0.06; R3.poly([[0, 0, -s], [s, 0, 0], [0, 0, s], [-s, 0, 0]].map(p => [p[0] + HOUSE.c[0], 0, p[2] + HOUSE.c[1]]), [120, 255, 255], { shade: false, bias: 470, stroke: '#fff', lw: 1 }); }
      if (st.vis) {
        if (st.vis.r > 0) R3.poly(Array.from({ length: 36 }, (_, i) => [st.vis.x + Math.sin(i * TAU / 36) * st.vis.r, 0, st.vis.z + Math.cos(i * TAU / 36) * st.vis.r]), [255, 240, 120], { shade: false, bias: 460 });
        if (e > 0.05) R3.sphere([st.vis.x, st.vis.y, st.vis.z], 3, [255, 230, 110], 0.3 * e);
      }
      const ly = e * 2.8;
      if (e > 0.02) R3.poly([[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5]].map(p => [st.x + p[0] * 1.2, 0, st.z + p[2] * 1.2]), [0, 0, 0], { shade: false, alpha: 0.4 * e, bias: 300 });
      const tri = [[0, 1], [0.6, -0.6], [-0.6, -0.6]].map(([u, v]) => [st.x + Math.sin(st.a) * v + Math.cos(st.a) * u, ly, st.z + Math.cos(st.a) * v - Math.sin(st.a) * u]);
      R3.poly(tri, [90, 190, 255], { shade: false, bias: e > 0.02 ? 0 : 200, stroke: '#cfeeff', lw: 2 });
      if (st.gem) R3.sphere([st.x, ly + 0.3, st.z], 0.25, [120, 255, 255], 1);
      R3.flush();
      if (e > 0.3) label('3D VIEW — you are above Flatland. The Flatlanders can\'t see you at all.', W / 2, H - 92, `rgba(154,216,255,${e})`, 14, 'center', 600);
      // the 1D eye
      const sw = Math.min(560, W - 760 > 300 ? 560 : W * 0.45), sx = W / 2 - sw / 2, sy = 30, N = 200, fov = 1.75;
      X.fillStyle = '#000'; X.fillRect(sx - 2, sy - 2, sw + 4, 32);
      for (let i = 0; i < N; i++) {
        const ang = st.a - fov / 2 + fov * (i + 0.5) / N, [d, col] = rayHit(st.x, st.z, Math.sin(ang), Math.cos(ang));
        const fog = col && st.lift < 0.5 ? Math.exp(-d / 14) : 0, c = col || [0, 0, 0];
        X.fillStyle = rgba([lerp(22, c[0], fog), lerp(24, c[1], fog), lerp(30, c[2], fog)]);
        X.fillRect(sx + sw * i / N, sy, sw / N + 1, 28);
      }
      label(st.lift < 0.5 ? 'WHAT YOU SEE (a 1D picture)' : 'your 1D eye sees only fog — you\'re not in the plane any more', W / 2, sy + 46, '#6b7488', 11, 'center', 700);
    },
    keydown(k) {
      if (k === 'u') toggleLift();
      if (k === 'x' && !st.vis) { st.vis = { x: st.x + Math.sin(st.a) * 5.5, z: st.z + Math.cos(st.a) * 5.5, y: 3.4, r: 0 }; sfx('whoosh'); }
    },
  });
})();
