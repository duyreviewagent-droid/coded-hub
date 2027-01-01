'use strict';
// "Geometry Dash" on the in-game PC. Physics is a pure fixed-step function so the
// level checker (tools/gdcheck.js) can prove every level is beatable.
const GDP = { B: 40, SPEED: 416, JV: 704, GRAV: 2816, PADV: 1000, ORBV: 720, DT: 1 / 240 };
const GD_CH = {
  s1: ['^'], s2: ['^^'], s3: ['^^^'],
  b1: ['#'], bb: ['##'],
  st2: ['.#', '##'],
  st3: ['..#', '.##', '###'],
  plat: ['#####'],
  platlong: ['#########'],
  platspk: ['....^....', '#########'],
  spkplat: ['..^^..', '######'],
  pad3: ['.....###', '.....###', 'P....###'],
  orbpit: ['...o...', '.......', '^^^^^^^'],
  orbwall: ['...o....', '......##', '......##'],
  tunnel: ['########', '........', '........'],
  hop: ['.#.', '...', '...'], // floating block overhead
  stairsdn: ['###.', '###.', '####'],
  pits: ['^^.^^'],
  jp: ['P...^^^^'],
  hi2: ['..##', '.###', '####'],
  orb2: ['..o...o...', '..........', '^^^^^^^^^^'],
  padorb: ['......o...', '..........', 'P...^^^^^^'],
  spkrow: ['^^...^^...^^'],
};
const GD_LEVELS = [
  { name: 'Bass Step', diff: 'Easy', face: '🙂', color: ['#2f6bff', '#6a3de0'], song: 'gd1',
    map: '14 s1 7 s1 7 s2 8 b1 7 bb 7 s1 5 s1 8 plat 6 s2 8 st2 7 s1 8 s2 6 s2 8 b1 4 b1 8 plat 5 s1 8 s3 10 st3 8 s2 8 s1 4 s1 4 s1 8 platspk 7 s2 8 b1 6 s3 8 bb 1 s2 8 s3 14' },
  { name: 'Back on Rack', diff: 'Normal', face: '😐', color: ['#1fae6a', '#136a8a'], song: 'gd2',
    map: '12 s2 6 s3 8 pad3 7 s1 5 s2 7 tunnel 4 s2 7 spkplat 7 s3 6 b1 3 s2 7 pad3 5 s3 7 platlong 6 s3 6 jp 7 st3 6 s3 6 s2 4 s3 8 hop 3 s2 6 platspk 6 s3 5 s3 14' },
  { name: 'Dishwater Depths', diff: 'Hard', face: '😈', color: ['#c2185b', '#4a148c'], song: 'gd3',
    map: '12 s3 6 orbpit 6 s2 4 s2 4 s3 7 pad3 4 orbpit 5 tunnel 3 s3 6 orbwall 5 s3 4 s2 6 jp 5 s3 6 orbpit 5 spkplat 5 s3 5 pits 6 orbpit 4 s3 6 platspk 5 s3 4 s3 14' },
  { name: 'Soap Opera', diff: 'Normal', face: '🫧', color: ['#00a6c0', '#1b3a8a'], song: 'gd4',
    map: '12 s2 6 st2 6 s3 7 pad3 6 s2 5 s1 3 s1 7 hi2 5 s3 6 platspk 6 spkplat 6 s3 5 jp 6 st3 6 s2 4 s2 4 s2 8 bb 2 s2 6 s3 14' },
  { name: 'Rinse Cycle', diff: 'Hard', face: '🌀', color: ['#e65100', '#6a1b9a'], song: 'gd2',
    map: '12 orbpit 5 s3 5 pad3 4 s3 5 orb2 5 tunnel 3 s2 5 spkrow 6 orbwall 5 s3 4 s3 6 padorb 5 platspk 4 s3 14' },
  { name: 'Dryer Lint', diff: 'Harder', face: '😤', color: ['#5d4037', '#263238'], song: 'gd5',
    map: '10 s3 4 s3 4 orb2 4 spkrow 5 pad3 3 orbpit 4 s3 4 jp 4 padorb 4 hi2 3 s3 5 orb2 4 s3 3 s3 14' },
  { name: 'Garbage Day', diff: 'Insane', face: '😡', color: ['#33691e', '#1b1b1b'], song: 'gd3',
    map: '10 spkrow 4 orb2 3 s3 3 orbpit 3 padorb 3 spkrow 4 orbwall 3 s3 3 s3 3 orb2 5 pits 4 jp 3 s3 14' },
  { name: 'Mom\'s Home', diff: 'Demon', face: '👹', color: ['#b71c1c', '#0a0000'], song: 'gd5',
    map: '10 orb2 3 spkrow 3 padorb 3 orbpit 4 s3 3 s3 3 orb2 3 spkrow 3 orbwall 3 pits 4 orbpit 4 s3 3 s3 3 orb2 4 spkrow 14' },
];
function gdBuild(map) {
  const objs = []; let col = 0;
  for (const tok of map.trim().split(/\s+/)) {
    if (/^\d+$/.test(tok)) { col += +tok; continue; }
    const ch = GD_CH[tok]; if (!ch) throw new Error('bad chunk ' + tok);
    const H = ch.length, W = ch[0].length;
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const t = ch[r][c]; if (t === '.') continue;
      objs.push({ t, x: (col + c) * GDP.B, y: (H - 1 - r) * GDP.B, id: objs.length });
    }
    col += W;
  }
  objs.sort((a, b) => a.x - b.x);
  return { objs, len: col * GDP.B };
}
function gdNew() { return { x: 0, y: 0, vy: 0, g: true, dead: false, done: false, buf: 0, used: {}, rot: 0 }; }
function gdStep(st, lv, held, pressed) {
  const { B, SPEED, JV, GRAV, PADV, ORBV, DT } = GDP;
  const prevY = st.y;
  st.x += SPEED * DT;
  if (st.buf > 0) st.buf -= DT;
  if (pressed) st.buf = 0.1;
  if (st.g && held) { st.vy = JV; st.g = false; st.jumped = true; }
  if (!st.g) { st.vy -= GRAV * DT; st.y += st.vy * DT; }
  let landed = false;
  const px0 = st.x + 2, px1 = st.x + 38;
  for (let i = lv.start || 0; i < lv.objs.length; i++) {
    const o = lv.objs[i];
    if (o.x > st.x + 60) break;
    if (o.x + B < st.x - 20) { lv.start = i; continue; }
    if (o.t === '#') {
      if (px1 > o.x && px0 < o.x + B && st.y + 38 > o.y && st.y < o.y + B) {
        if (prevY >= o.y + B - 10 && st.vy <= 0) { st.y = o.y + B; st.vy = 0; landed = true; }
        else { st.dead = true; return st; }
      }
    } else if (o.t === '^') {
      if (st.x + 33 > o.x + 14 && st.x + 7 < o.x + 26 && st.y + 32 > o.y && st.y + 6 < o.y + 20) { st.dead = true; return st; }
    } else if (o.t === 'P') {
      if (!st.used[o.id] && px1 > o.x + 4 && px0 < o.x + 36 && st.y < o.y + 10) { st.used[o.id] = 1; st.vy = PADV; st.g = false; st.y += 1; st.pad = true; st.padHit = true; }
    } else if (o.t === 'o') {
      if (!st.used[o.id] && st.buf > 0) {
        const cx = o.x + 20, cy = o.y + 20;
        const nx = clampN(cx, st.x, st.x + 40), ny = clampN(cy, st.y, st.y + 40);
        if ((cx - nx) ** 2 + (cy - ny) ** 2 < 26 * 26) { st.used[o.id] = 1; st.vy = ORBV; st.g = false; st.buf = 0; st.orb = true; }
      }
    }
  }
  if (st.y <= 0) { st.y = 0; if (st.vy < 0) st.vy = 0; if (!st.pad || st.vy <= 0) landed = true; }
  st.pad = false;
  if (landed) st.g = true;
  else if (st.g) {
    let sup = st.y === 0;
    if (!sup) for (let i = lv.start || 0; i < lv.objs.length; i++) {
      const o = lv.objs[i]; if (o.x > st.x + 45) break;
      if (o.t === '#' && o.y + B === st.y && px1 > o.x && px0 < o.x + B) { sup = true; break; }
    }
    if (!sup) st.g = false;
  }
  if (st.x > lv.len) st.done = true;
  return st;
}
function clampN(v, a, b) { return v < a ? a : v > b ? b : v; }

// ---------------- UI ----------------
const GD = (() => {
  let root = null, cv, ctx, mode = 'menu', lvIdx = 0, lv = null, st = null, attempts = 0, acc = 0;
  let trail = [], held = false, pressedQ = false, deadT = 0, parts = [], doneT = 0, unsub = [], cam = 0, bestThisRun = 0, auto = null;
  function data() { S.gd = S.gd || {}; S.gd.best = S.gd.best || []; S.gd.att = S.gd.att || []; for (let i = 0; i < GD_LEVELS.length; i++) { S.gd.best[i] = S.gd.best[i] || 0; S.gd.att[i] = S.gd.att[i] || 0; } return S.gd; }
  function cardPos(i) { return { x: 40 + (i % 4) * 264, y: 118 + Math.floor(i / 4) * 190 }; }
  function mount(container, opts = {}) {
    root = container; auto = opts.auto || null;
    cv = el('canvas', { width: 1120, height: 534, style: { width: '100%', height: '100%', cursor: 'pointer' } });
    ctx = cv.getContext('2d');
    root.append(cv);
    const down = e => { e.preventDefault(); AudioX.init(); onPress(canvasPos(e, cv)); };
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', e => { G.mouseIn = canvasPos(e, cv); });
    const up = () => { held = false; };
    addEventListener('pointerup', up);
    unsub.push(() => removeEventListener('pointerup', up));
    unsub.push(onKey((e, isDown) => {
      if (!['Space', 'ArrowUp', 'KeyW'].includes(e.code)) return;
      if (isDown) { if (!e.repeat) onPress(null); } else held = false;
    }));
    unsub.push(onUpdate((g, rdt) => update(rdt)));
    if (auto) startLevel(auto.level || 0); else mode = 'menu';
  }
  function unmount() { unsub.forEach(f => f()); unsub = []; if (root) root.innerHTML = ''; root = null; if (Music.playing && Music.playing.gd) Music.stop(); }
  function onPress(p) {
    if (mode === 'menu' && p) {
      for (let i = 0; i < GD_LEVELS.length; i++) { const { x, y } = cardPos(i); if (p.x > x && p.x < x + 240 && p.y > y && p.y < y + 170) { sfx('click'); startLevel(i); return; } }
      return;
    }
    if (mode === 'play') {
      if (p && p.x > 1060 && p.y < 50) { toMenu(); return; }
      if (auto) return;
      held = true; pressedQ = true;
    } else if (mode === 'done' && G.time - doneT > 1) toMenu();
  }
  function toMenu() { mode = 'menu'; Music.stop(); sfx('click'); }
  function startLevel(i) {
    lvIdx = i; lv = gdBuild(GD_LEVELS[i].map); mode = 'play'; attempts = 0; bestThisRun = 0; reset();
    const s = Object.assign({ gd: true }, SONGS[GD_LEVELS[i].song]); Music.play(s);
  }
  function reset() {
    st = gdNew(); trail = []; lv.start = 0; attempts++; acc = 0; parts = []; deadT = 0; cam = 0;
    if (!auto) { data().att[lvIdx]++; stat('gdAttempts'); }
    if (Music.playing && Music.playing.gd) { const s = Music.playing; Music.play(s); }
  }
  function update(rdt) {
    if (!root) return;
    if (mode === 'play') {
      if (st.dead) {
        deadT += rdt;
        for (const p of parts) { p.x += p.vx * rdt; p.y += p.vy * rdt; p.vy -= 900 * rdt; p.life -= rdt; }
        if (deadT > (auto ? 1.4 : 0.9)) { if (auto && auto.onDie) auto.onDie(attempts); reset(); }
      } else {
        acc += rdt;
        while (acc >= GDP.DT && !st.dead && !st.done) {
          acc -= GDP.DT;
          let h = held, pr = pressedQ; pressedQ = false;
          if (auto) { h = autoHold(); pr = false; }
          const wasG = st.g; st.jumped = false;
          gdStep(st, lv, h, pr);
          if (st.orb) { sfx('orb'); st.orb = false; } else if (st.padHit) { sfx('pad'); st.padHit = false; } else if (st.jumped) sfx('jump');
          if (!st.g) st.rot += 6.3 * GDP.DT; else st.rot = Math.round(st.rot / (Math.PI / 2)) * (Math.PI / 2);
        }
        if (st.dead) {
          sfx('die');
          for (let i = 0; i < 40; i++) parts.push({ x: st.x + 20, y: st.y + 20, vx: rand(-420, 420), vy: rand(-150, 620), life: rand(0.5, 1.1), col: i % 3 ? '#7dff5a' : '#5ad0ff' });
          const pct = Math.floor(st.x / lv.len * 100);
          if (!auto) { data().best[lvIdx] = Math.max(data().best[lvIdx], pct); }
          bestThisRun = Math.max(bestThisRun, pct);
        }
        if (st.done) {
          mode = 'done'; doneT = G.time; if (!auto) { data().best[lvIdx] = 100; stat('gdBeat'); }
          sfx('win'); Music.stop();
        }
        if (!st.dead) { trail.push({ x: st.x + 20, y: st.y + 20 }); if (trail.length > 14) trail.shift(); if (st.g && Math.random() < 0.6) parts.push({ x: st.x, y: st.y + 2, vx: -80, vy: rand(20, 90), life: 0.35, trail: true }); }
        for (const p of parts) { p.x += p.vx * rdt; p.y += p.vy * rdt; p.life -= rdt; }
        parts = parts.filter(p => p.life > 0);
      }
    }
    draw();
  }
  function autoHold() { // Mom's playstyle
    return Math.random() < 0.006; // taps at random moments, never when a spike is actually coming
  }
  const GROUND = 430;
  function draw() {
    const W = 1120, H = 534;
    const L = GD_LEVELS[lvIdx];
    const beat = Math.pow(1 - ((performance.now() / 1000 * (SONGS[L.song].bpm / 60)) % 1), 3);
    if (mode === 'menu') {
      const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0d1b4a'); g.addColorStop(1, '#2a0d4a');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      bgTiles(0, '#ffffff', performance.now() / 40);
      ctx.textAlign = 'center';
      glowText('GEOMETRY DASH', W / 2, 78, 54, '#ffe14d', '#ff9a00');
      const d = data();
      for (let i = 0; i < GD_LEVELS.length; i++) {
        const { x, y } = cardPos(i), lvl = GD_LEVELS[i];
        const hov = G.mouseIn && G.mouseIn.x > x && G.mouseIn.x < x + 240 && G.mouseIn.y > y && G.mouseIn.y < y + 170;
        const cg = ctx.createLinearGradient(x, y, x, y + 170); cg.addColorStop(0, lvl.color[0]); cg.addColorStop(1, lvl.color[1]);
        ctx.save(); ctx.shadowBlur = hov ? 24 : 10; ctx.shadowColor = lvl.color[0]; ctx.fillStyle = cg; roundRect(ctx, x, y, 240, 170, 16); ctx.fill(); ctx.restore();
        ctx.fillStyle = 'rgba(0,0,0,.35)'; roundRect(ctx, x, y, 240, 170, 16); ctx.fill();
        ctx.strokeStyle = hov ? '#fff' : 'rgba(255,255,255,.35)'; ctx.lineWidth = hov ? 3 : 2; roundRect(ctx, x, y, 240, 170, 16); ctx.stroke();
        ctx.font = '40px system-ui'; ctx.fillStyle = '#fff'; ctx.fillText(lvl.face, x + 120, y + 52);
        ctx.font = '800 20px system-ui'; ctx.fillText(lvl.name, x + 120, y + 86);
        ctx.fillStyle = ({ Easy: '#7dff5a', Normal: '#5ad0ff', Hard: '#ffd24a', Harder: '#ff8a3a', Insane: '#ff4ad2', Demon: '#ff3030' })[lvl.diff]; ctx.font = '800 14px system-ui'; ctx.fillText(lvl.diff.toUpperCase(), x + 120, y + 108);
        ctx.fillStyle = 'rgba(0,0,0,.5)'; roundRect(ctx, x + 20, y + 120, 200, 14, 7); ctx.fill();
        if (d.best[i]) { ctx.fillStyle = '#5ee08a'; roundRect(ctx, x + 20, y + 120, Math.max(14, 200 * d.best[i] / 100), 14, 7); ctx.fill(); }
        ctx.fillStyle = '#fff'; ctx.font = '700 11px system-ui'; ctx.fillText(d.best[i] + '%', x + 120, y + 131);
        ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = '12px system-ui'; ctx.fillText('Attempts: ' + d.att[i] + (d.best[i] >= 100 ? '  ★ complete' : ''), x + 120, y + 154);
      }
      ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = '14px system-ui'; ctx.fillText('Click / Space to jump · hold to keep jumping · click yellow rings in mid-air', W / 2, 518);
      return;
    }
    cam = st.x - 300;
    // background: level gradient that pulses with the music
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, L.color[0]); g.addColorStop(1, L.color[1]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = `rgba(255,255,255,${0.06 * beat})`; ctx.fillRect(0, 0, W, H);
    bgTiles(cam * 0.15, '#000000', 0);
    bgTiles(cam * 0.35, '#ffffff', 0, 0.05);
    // light rays from the top
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) { const x = ((i * 300 - cam * 0.1) % 1500 + 1500) % 1500 - 200; const rg = ctx.createLinearGradient(x, 0, x + 120, H); rg.addColorStop(0, 'rgba(255,255,255,.07)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = rg; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 80, 0); ctx.lineTo(x + 260, H); ctx.lineTo(x + 120, H); ctx.fill(); }
    ctx.restore();
    // ground: dark glossy floor with a glowing edge
    const gg = ctx.createLinearGradient(0, GROUND, 0, H); gg.addColorStop(0, shade(L.color[1], -30)); gg.addColorStop(1, '#000');
    ctx.fillStyle = gg; ctx.fillRect(0, GROUND, W, H - GROUND);
    ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.lineWidth = 2;
    for (let x = -(cam % 80); x < W; x += 80) { ctx.beginPath(); ctx.moveTo(x, GROUND); ctx.lineTo(x - 40, H); ctx.stroke(); }
    ctx.save(); ctx.shadowBlur = 18 + beat * 10; ctx.shadowColor = '#fff'; ctx.fillStyle = '#fff'; ctx.fillRect(0, GROUND - 1, W, 3); ctx.restore();
    const lg = ctx.createRadialGradient(300, GROUND, 10, 300, GROUND, 520); lg.addColorStop(0, 'rgba(255,255,255,.25)'); lg.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = lg; ctx.fillRect(0, GROUND, W, 40);
    // objects
    for (const o of lv.objs) {
      const sx = o.x - cam; if (sx < -50) continue; if (sx > W + 10) break;
      const sy = GROUND - o.y;
      if (o.t === '#') {
        const bg2 = ctx.createLinearGradient(sx, sy - 40, sx, sy); bg2.addColorStop(0, 'rgba(0,0,0,.55)'); bg2.addColorStop(1, 'rgba(0,0,0,.85)');
        ctx.fillStyle = bg2; ctx.fillRect(sx, sy - 40, 40, 40);
        ctx.save(); ctx.shadowBlur = 8; ctx.shadowColor = L.color[0]; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(sx + 1, sy - 39, 38, 38); ctx.restore();
        ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1; ctx.strokeRect(sx + 7, sy - 33, 26, 26); ctx.beginPath(); ctx.moveTo(sx + 7, sy - 33); ctx.lineTo(sx + 33, sy - 7); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.fillRect(sx + 2, sy - 38, 36, 5);
      } else if (o.t === '^') {
        const sg = ctx.createLinearGradient(sx, sy - 38, sx, sy); sg.addColorStop(0, '#444'); sg.addColorStop(1, '#000');
        ctx.save(); ctx.shadowBlur = 10; ctx.shadowColor = 'rgba(255,255,255,.6)';
        ctx.fillStyle = sg; ctx.beginPath(); ctx.moveTo(sx + 2, sy); ctx.lineTo(sx + 20, sy - 38); ctx.lineTo(sx + 38, sy); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
        ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.beginPath(); ctx.moveTo(sx + 20, sy - 34); ctx.lineTo(sx + 12, sy - 4); ctx.lineTo(sx + 20, sy - 4); ctx.fill();
      } else if (o.t === 'P') {
        ctx.save(); ctx.shadowBlur = 20; ctx.shadowColor = '#ffd24a'; ctx.fillStyle = '#ffd24a'; ctx.beginPath(); ctx.ellipse(sx + 20, sy - 3, 18, 7, 0, Math.PI, 0); ctx.fill(); ctx.restore();
        const pg = ctx.createLinearGradient(0, sy - 60, 0, sy); pg.addColorStop(0, 'rgba(255,210,74,0)'); pg.addColorStop(1, 'rgba(255,210,74,.45)'); ctx.fillStyle = pg; ctx.fillRect(sx + 4, sy - 60, 32, 57);
        for (let k = 0; k < 3; k++) { ctx.fillStyle = 'rgba(255,240,180,.8)'; ctx.fillRect(sx + 8 + k * 11, sy - 8 - ((performance.now() / 8 + k * 17) % 50), 3, 3); }
      } else if (o.t === 'o') {
        const used = st.used[o.id], pulse = 15 + Math.sin(performance.now() / 120) * 2;
        ctx.save(); ctx.shadowBlur = used ? 0 : 22; ctx.shadowColor = '#ffd24a';
        ctx.strokeStyle = used ? 'rgba(255,255,255,.3)' : '#ffd24a'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(sx + 20, sy - 20, pulse, 0, 7); ctx.stroke(); ctx.restore();
        const og = ctx.createRadialGradient(sx + 20, sy - 20, 2, sx + 20, sy - 20, pulse); og.addColorStop(0, used ? 'rgba(255,255,255,.1)' : 'rgba(255,250,200,.9)'); og.addColorStop(1, 'rgba(255,210,74,.1)'); ctx.fillStyle = og; ctx.beginPath(); ctx.arc(sx + 20, sy - 20, pulse - 3, 0, 7); ctx.fill();
        if (!used) { ctx.strokeStyle = 'rgba(255,210,74,.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx + 20, sy - 20, pulse + 8 + beat * 6, 0, 7); ctx.stroke(); }
      }
    }
    const endx = lv.len - cam; if (endx < W) { const eg = ctx.createLinearGradient(endx, 0, endx + 200, 0); eg.addColorStop(0, 'rgba(255,255,255,.6)'); eg.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = eg; ctx.fillRect(endx, 0, 200, GROUND); }
    // trail ribbon + particles
    if (!st.dead && trail.length > 1) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 1; i < trail.length; i++) { const a = i / trail.length; ctx.strokeStyle = `rgba(125,255,90,${a * 0.5})`; ctx.lineWidth = 14 * a; ctx.beginPath(); ctx.moveTo(trail[i - 1].x - cam, GROUND - trail[i - 1].y); ctx.lineTo(trail[i].x - cam, GROUND - trail[i].y); ctx.stroke(); } ctx.restore(); }
    for (const p of parts) { const s2 = p.trail ? 5 : 9; ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2)); ctx.fillStyle = p.trail ? '#fff' : (p.col || '#7dffb0'); ctx.shadowBlur = 8; ctx.shadowColor = p.col || '#7dffb0'; ctx.translate(p.x - cam, GROUND - p.y); ctx.rotate(p.life * 10); ctx.fillRect(-s2 / 2, -s2 / 2, s2, s2); ctx.restore(); }
    // player: glossy cube with a glow
    if (!st.dead) {
      const pc = auto ? '#ff8ab3' : '#7dff5a';
      ctx.save(); ctx.translate(st.x - cam + 20, GROUND - st.y - 20); ctx.rotate(st.rot);
      ctx.shadowBlur = 20; ctx.shadowColor = pc;
      const cg2 = ctx.createLinearGradient(-20, -20, 20, 20); cg2.addColorStop(0, '#fff'); cg2.addColorStop(0.25, pc); cg2.addColorStop(1, shade(pc, -60));
      ctx.fillStyle = cg2; ctx.fillRect(-20, -20, 40, 40); ctx.shadowBlur = 0;
      ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.strokeRect(-19, -19, 38, 38);
      const ig = ctx.createLinearGradient(-10, -10, 10, 10); ig.addColorStop(0, '#bff0ff'); ig.addColorStop(1, '#1a8ad0'); ctx.fillStyle = ig; ctx.fillRect(-10, -10, 20, 20); ctx.strokeRect(-10, -10, 20, 20);
      ctx.fillStyle = '#000'; ctx.fillRect(-7, -6, 5, 5); ctx.fillRect(3, -6, 5, 5); ctx.fillRect(-6, 3, 13, 3);
      ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillRect(-17, -17, 12, 4);
      ctx.restore();
    }
    if (st.dead && deadT < 0.15) { ctx.fillStyle = `rgba(255,255,255,${0.6 - deadT * 4})`; ctx.fillRect(0, 0, W, H); }
    // vignette
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.75); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.45)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    // HUD
    const pct = Math.min(100, Math.floor(st.x / lv.len * 100));
    ctx.fillStyle = 'rgba(0,0,0,.45)'; roundRect(ctx, W / 2 - 200, 14, 400, 16, 8); ctx.fill();
    ctx.fillStyle = '#7dff5a'; if (pct > 0) { roundRect(ctx, W / 2 - 200, 14, Math.max(16, 400 * pct / 100), 16, 8); ctx.fill(); }
    ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 2; roundRect(ctx, W / 2 - 200, 14, 400, 16, 8); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = '800 18px system-ui'; ctx.textAlign = 'left'; ctx.fillText(pct + '%', W / 2 + 212, 29);
    ctx.textAlign = 'center';
    if (st.x < 700) glowText('Attempt ' + attempts, 520 - cam, 200, 40, '#fff', 'rgba(255,255,255,.6)');
    ctx.fillStyle = 'rgba(0,0,0,.45)'; roundRect(ctx, 1064, 8, 46, 36, 8); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = '700 20px system-ui'; ctx.fillText('❚❚', 1087, 33);
    if (mode === 'done') {
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 60; i++) { const t = performance.now() / 1000 + i; ctx.fillStyle = `hsl(${i * 37 % 360},90%,60%)`; ctx.fillRect((i * 97) % W, (t * 120 + i * 53) % H, 6, 10); }
      glowText('LEVEL COMPLETE!', W / 2, 230, 64, '#ffe14d', '#ff9a00');
      ctx.fillStyle = '#fff'; ctx.font = '700 24px system-ui'; ctx.fillText('Attempts: ' + attempts, W / 2, 290);
      ctx.fillText('Click to continue', W / 2, 340);
    }
  }
  function glowText(t, x, y, size, col, glow) { ctx.save(); ctx.font = `900 ${size}px system-ui`; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = size / 6; ctx.strokeStyle = '#000'; ctx.strokeText(t, x, y); ctx.shadowBlur = 16; ctx.shadowColor = glow; const tg = ctx.createLinearGradient(0, y - size, 0, y); tg.addColorStop(0, '#fff'); tg.addColorStop(1, col); ctx.fillStyle = tg; ctx.fillText(t, x, y); ctx.restore(); }
  function bgTiles(off, col, spin, alpha = 0.08) { ctx.save(); ctx.globalAlpha = alpha; ctx.strokeStyle = col; ctx.lineWidth = 3; for (let i = 0; i < 16; i++) { const s2 = 60 + (i % 4) * 30; const x = ((i * 191 - off) % 1400 + 1400) % 1400 - 140, y = 30 + (i * 83) % 360; ctx.save(); ctx.translate(x, y); ctx.rotate(spin * 0.002 + i); ctx.strokeRect(-s2 / 2, -s2 / 2, s2, s2); ctx.restore(); } ctx.restore(); }
  function shade(hex, amt) { return Paint.shade(hex, amt); }
  return { mount, unmount, get mode() { return mode; }, get pct() { return st && lv ? Math.floor(st.x / lv.len * 100) : 0; } };
})();
function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
