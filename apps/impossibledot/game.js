// Consistency Check — you are the blue dot. Reach the green exit without touching a red dot.
(() => {
  const T = 40, COLS = 30, ROWS = 18, FW = COLS * T, FH = ROWS * T, HUD = 52, VW = FW, VH = FH + HUD;
  const PR = 10, ER = 9, KILL = 18, SPEED = 170;
  const canvas = document.getElementById('c'), ctx = canvas.getContext('2d');
  const Q = new URLSearchParams(location.search);
  const SAVE_KEY = 'impossibledot.v2';
  const C = {
    bg: '#0b0b0d', floorA: '#141417', floorB: '#151519', wall: '#08080a', edge: '#2b2b33', slab: '#1d1d23', slabEdge: '#3b3b46',
    text: '#d6d6dc', dim: '#74747f', faint: '#3a3a44', blue: '#4d8dff', red: '#e5484d', pink: '#ff6fb8', purple: '#a57cff', green: '#5fb98a', gold: '#d2a63c',
  };
  const FONT = '"SF Mono", ui-monospace, Menlo, Consolas, monospace';

  // ---------- save ----------
  let save = { unlocked: 1, best: {}, totalDeaths: 0, sound: true, music: true, seen: {}, set: {} };
  try { Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) {}
  const persist = () => { if (!Q.has('nosave')) try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} };
  const N = () => window.LEVELS.length;

  // ---------- view ----------
  let dpr = 1, scale = 1, offX = 0, offY = 0;
  function resize() {
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
    scale = Math.min(innerWidth / VW, innerHeight / VH);
    offX = (innerWidth - VW * scale) / 2; offY = (innerHeight - VH * scale) / 2;
  }
  addEventListener('resize', resize); resize();
  const toView = (cx, cy) => [(cx - offX) / scale, (cy - offY) / scale];

  // ---------- audio: recorded sounds + recorded music (see sounds/CREDITS.txt) ----------
  const SFX = { die: ['die_0', 'die_1'], coin: ['coin'], check: ['check'], clear: ['clear'], shift: ['shift_0', 'shift_1'], ui: ['ui'] };
  const SFX_VOL = { die: 0.7, coin: 0.45, check: 0.55, clear: 0.5, shift: 0.22, ui: 0.3 };
  const TRACKS = [
    { file: 'local_forecast_elevator', title: 'Local Forecast - Elevator' },
    { file: 'lobby_time', title: 'Lobby Time' },
    { file: 'bossa_antigua', title: 'Bossa Antigua' },
    { file: 'airport_lounge', title: 'Airport Lounge' },
    { file: 'wallpaper', title: 'Wallpaper' },
  ];
  const mute = Q.has('mute');
  let ac = null, sfxGain = null, musicGain = null, buffers = {}, trackIdx = Math.floor(Math.random() * TRACKS.length), trackSrc = null, nowPlaying = 0, trackLoading = false;
  function initAudio() {
    if (ac || mute) return;
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    sfxGain = ac.createGain(); sfxGain.gain.value = save.sound ? 1 : 0; sfxGain.connect(ac.destination);
    musicGain = ac.createGain(); musicGain.gain.value = save.music ? 0.42 : 0; musicGain.connect(ac.destination);
    for (const list of Object.values(SFX)) for (const n of list)
      fetch(`sounds/${n}.mp3`).then(r => r.arrayBuffer()).then(b => ac.decodeAudioData(b)).then(buf => { buffers[n] = buf; }).catch(() => {});
    playTrack(trackIdx);
  }
  function resumeAudio() { initAudio(); if (ac && ac.state === 'suspended') ac.resume(); }
  function play(kind, vol = 1) {
    if (!ac || !save.sound) return;
    const list = SFX[kind], buf = buffers[list[Math.floor(Math.random() * list.length)]];
    if (!buf) return;
    const s = ac.createBufferSource(), g = ac.createGain();
    s.buffer = buf; s.playbackRate.value = 0.94 + Math.random() * 0.12; g.gain.value = SFX_VOL[kind] * vol;
    s.connect(g).connect(sfxGain); s.start();
  }
  async function playTrack(i) {
    if (!ac || trackLoading) return;
    trackLoading = true;
    trackIdx = ((i % TRACKS.length) + TRACKS.length) % TRACKS.length;
    if (trackSrc) { trackSrc.onended = null; try { trackSrc.stop(); } catch (e) {} trackSrc = null; }
    try {
      const buf = await fetch(`sounds/music/${TRACKS[trackIdx].file}.mp3`).then(r => r.arrayBuffer()).then(b => ac.decodeAudioData(b));
      const s = ac.createBufferSource(); s.buffer = buf; s.connect(musicGain); s.start();
      s.onended = () => { if (trackSrc === s) playTrack(trackIdx + 1); };
      trackSrc = s; nowPlaying = 6;
    } catch (e) { window.__aerr = String(e && e.message || e).slice(0, 80); }
    trackLoading = false;
  }
  function setSound(on) { save.sound = on; persist(); if (sfxGain) sfxGain.gain.value = on ? 1 : 0; }
  function setMusic(on) { save.music = on; persist(); if (musicGain) musicGain.gain.setTargetAtTime(on ? 0.42 : 0, ac.currentTime, 0.1); }

  // ---------- level ----------
  let floorPath = null, L = null, levelIndex = 0, grid = [], checkpoints = [], goalTiles = new Set(), goalBox = null;
  let player = { x: 0, y: 0 }, spawn = [0, 0], coins = [], savedCoins = [], activeCheck = -1;
  let et = 0, levelTime = 0, levelDeaths = 0, dying = 0, particles = [], shake = 0, flash = 0, lastShift = 0, wallPrev = [];

  function groups(ch) { // connected groups of one tile char -> [{set, cx, cy, box}]
    const seen = new Set(), out = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (grid[r][c] !== ch || seen.has(r * COLS + c)) continue;
      const tiles = [], st = [[c, r]]; seen.add(r * COLS + c);
      while (st.length) {
        const [x, y] = st.pop(); tiles.push([x, y]);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < COLS && ny < ROWS && grid[ny][nx] === ch && !seen.has(ny * COLS + nx)) { seen.add(ny * COLS + nx); st.push([nx, ny]); }
        }
      }
      const xs = tiles.map(t => t[0]), ys = tiles.map(t => t[1]);
      const box = [Math.min(...xs) * T, Math.min(...ys) * T, (Math.max(...xs) + 1) * T, (Math.max(...ys) + 1) * T];
      out.push({ set: new Set(tiles.map(([x, y]) => y * COLS + x)), cx: (box[0] + box[2]) / 2, cy: (box[1] + box[3]) / 2, box });
    }
    return out;
  }

  function loadLevel(i) {
    levelIndex = i; L = window.LEVELS[i];
    grid = L.map.map(r => [...r]);
    const s = groups('S')[0];
    // every green area saves you: start, checkpoints and the far end
    checkpoints = [s, ...groups('C'), ...groups('G')];
    goalTiles = new Set(); grid.forEach((row, r) => row.forEach((ch, c) => { if (ch === 'G') goalTiles.add(r * COLS + c); }));
    goalBox = groups('G')[0];
    floorPath = new Path2D(); grid.forEach((row, r) => row.forEach((ch, c) => { if (ch !== '#') floorPath.rect(c * T, r * T, T, T); }));
    coins = L.coins.map(([x, y]) => ({ x: x * T, y: y * T, got: false }));
    savedCoins = coins.map(() => false); activeCheck = 0;
    spawn = [s.cx, s.cy]; player.x = spawn[0]; player.y = spawn[1];
    et = Number(Q.get('t')) || 0; levelTime = 0; levelDeaths = 0; dying = 0; particles = [];
    wallPrev = (L.walls || []).map(w => ({ solid: w.solid(et), pos: w.at(et), moving: false }));
    sucked = null; state = 'play'; banner = 2.4;
    // a new kind of danger gets a card the first time you reach it (level 20: swift dots)
    if (L.intro && !(save.seen || {})[L.intro] && !Q.has('nointro')) state = 'intro';
  }
  // cards for new kinds of dots: shown once, the first time you reach the level that brings them in
  const tri = u => { const v = ((u / (Math.PI * 2)) % 1 + 1) % 1; return v < 0.5 ? v * 4 - 1 : 3 - v * 4; }; // -1..1 back and forth
  const INTROS = {
    swift: { title: 'swift dots', key: 'pink',
      lines: ['pink dots kill you, same as red.', 'but they don’t go back and forth in a line.', 'they curve: loops, waves, the infinity sign.', 'watch the whole shape before you move.'],
      paths: [u => [Math.sin(u) * 140, Math.sin(2 * u) * 80], u => [Math.sin(2 * u + 1) * 60, Math.sin(3 * u) * 100]] },
    hole: { title: 'white holes', key: 'white',
      lines: ['the shiny white ball pulls you in.', 'see the circle of light around it?', 'step inside it, two blocks from the middle,', 'and you get sucked in. there is no getting out.'],
      paths: [() => [0, 0]], light: true },
    purple: { title: 'purple dots', key: 'purple',
      lines: ['purple dots kill you too.', 'they slide diagonally, corner to corner.', 'red only goes straight. purple cuts across.', 'line up with the gaps, not the dots.'],
      paths: [u => [tri(u) * 110, tri(u) * 110], u => [tri(u + 2) * 110, -tri(u + 2) * 110]] },
  };
  function endIntro() { save.seen = { ...(save.seen || {}), [L.intro]: true }; persist(); state = 'play'; banner = 2.4; play('ui'); }

  const tileAt = (c, r) => (c < 0 || r < 0 || c >= COLS || r >= ROWS) ? '#' : grid[r][c];
  function circleRect(x, y, rx, ry, rw, rh) { // overlap test, true if the player circle touches the rect
    const nx = Math.max(rx, Math.min(x, rx + rw)), ny = Math.max(ry, Math.min(y, ry + rh));
    return (nx - x) ** 2 + (ny - y) ** 2 < PR * PR - 0.01;
  }
  function wallRects(t) {
    return (L.walls || []).map(w => { const [x, y] = w.at(t); return { x: x * T, y: y * T, w: w.w * T, h: w.h * T, solid: w.solid(t), warn: w.warn(t), kind: w.kind }; });
  }
  function hitsWall(x, y, rects) {
    for (let r = Math.floor((y - PR) / T); r <= Math.floor((y + PR) / T); r++)
      for (let c = Math.floor((x - PR) / T); c <= Math.floor((x + PR) / T); c++)
        if (tileAt(c, r) === '#' && circleRect(x, y, c * T, r * T, T, T)) return true;
    for (const w of rects) if (w.solid && circleRect(x, y, w.x, w.y, w.w, w.h)) return true;
    return false;
  }
  function pushOut(w) { // shove the player out of a moving slab, shortest way
    const nx = Math.max(w.x, Math.min(player.x, w.x + w.w)), ny = Math.max(w.y, Math.min(player.y, w.y + w.h));
    const dx = player.x - nx, dy = player.y - ny, d = Math.hypot(dx, dy);
    if (d > 0) { player.x += dx / d * (PR - d + 0.05); player.y += dy / d * (PR - d + 0.05); return; }
    const opts = [[player.x - w.x, -1, 0], [w.x + w.w - player.x, 1, 0], [player.y - w.y, 0, -1], [w.y + w.h - player.y, 0, 1]].sort((a, b) => a[0] - b[0]);
    const [dist, sx, sy] = opts[0]; player.x += sx * (dist + PR + 0.05); player.y += sy * (dist + PR + 0.05);
  }
  const enemyPos = (e, t) => { const [x, y] = e(t); return [x * T, y * T]; };
  const tileKey = (x, y) => Math.floor(y / T) * COLS + Math.floor(x / T);
  const allCoins = () => coins.every(c => c.got);

  function die() {
    dying = 0.75; levelDeaths++; save.totalDeaths++; persist();
    shake = 5; flash = 1; play('die');
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * Math.PI * 2, s = 40 + Math.random() * 160;
      particles.push({ x: player.x, y: player.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.35 + Math.random() * 0.35, max: 0.7, col: C.blue, r: 1.5 + Math.random() * 1.5 });
    }
  }
  let sucked = null;
  const holePos = (h, t) => { const [x, y] = h.at(t); return [x * T, y * T]; };
  function respawn() { sucked = null;  coins.forEach((c, i) => c.got = savedCoins[i]); player.x = spawn[0]; player.y = spawn[1]; }
  function complete() {
    state = 'complete'; play('clear');
    const b = save.best[levelIndex];
    if (!b || levelDeaths < b.deaths || (levelDeaths === b.deaths && levelTime < b.time)) save.best[levelIndex] = { deaths: levelDeaths, time: levelTime };
    save.unlocked = Math.max(save.unlocked, Math.min(N(), levelIndex + 2));
    persist();
  }

  // ---------- input ----------
  const keys = new Set();
  const dirKeys = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
  addEventListener('keydown', e => {
    resumeAudio();
    if (e.metaKey || e.ctrlKey) return;
    if (dirKeys[e.code] || e.code === 'Space') e.preventDefault();
    keys.add(e.code);
    if (!e.repeat) onKey(e.code);
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); if (state === 'play') state = 'paused'; });

  let tutPage = 0, tutT0 = 0;
  let state = 'title', banner = 0, menuSel = 0, selSel = 0, pauseSel = 0, buttons = [], mouse = [-1, -1];
  const up = k => k === 'ArrowUp' || k === 'KeyW', down = k => k === 'ArrowDown' || k === 'KeyS', ok = k => k === 'Enter' || k === 'Space';
  function titleItems() {
    return [
      [save.unlocked > 1 ? `continue  ${String(Math.min(save.unlocked, N())).padStart(3, '0')}` : 'play', () => loadLevel(Math.min(save.unlocked, N()) - 1)],
      ['tutorial', () => { tutPage = 0; tutT0 = et; state = 'tutorial'; }],
      ['levels', () => { selSel = Math.min(save.unlocked, N()) - 1; state = 'select'; }],
      [`music  ${save.music ? 'on' : 'off'}`, () => setMusic(!save.music)],
      [`sound  ${save.sound ? 'on' : 'off'}`, () => setSound(!save.sound)],
      ['settings', () => openSettings('title')],
      ['credits', () => { state = 'credits'; }],
    ];
  }
  function pauseItems() {
    return [
      ['resume', () => { state = 'play'; }],
      ['restart', () => loadLevel(levelIndex)],
      ['levels', () => { selSel = levelIndex; state = 'select'; }],
      [`music  ${save.music ? 'on' : 'off'}`, () => setMusic(!save.music)],
      [`sound  ${save.sound ? 'on' : 'off'}`, () => setSound(!save.sound)],
      ['settings', () => openSettings('paused')],
      ['quit to title', () => { state = 'title'; }],
    ];
  }
  function onKey(k) {
    if (k === 'KeyM') { setMusic(!save.music); return; }
    if (k === 'KeyN') { playTrack(trackIdx + 1); return; }
    if (state === 'title') {
      const items = titleItems();
      if (up(k)) { menuSel = (menuSel + items.length - 1) % items.length; play('ui', 0.6); }
      if (down(k)) { menuSel = (menuSel + 1) % items.length; play('ui', 0.6); }
      if (ok(k)) { play('ui'); items[menuSel][1](); }
    } else if (state === 'select') {
      if (k === 'ArrowRight' || k === 'KeyD') selSel = Math.min(N() - 1, selSel + 1);
      if (k === 'ArrowLeft' || k === 'KeyA') selSel = Math.max(0, selSel - 1);
      if (down(k)) selSel = Math.min(N() - 1, selSel + 10);
      if (up(k)) selSel = Math.max(0, selSel - 10);
      if (ok(k)) { play('ui'); loadLevel(selSel); }
      if (k === 'Escape') state = 'title';
    } else if (state === 'settings') {
      const items = settingsItems();
      if (up(k)) { setSel = (setSel + items.length - 1) % items.length; play('ui', 0.6); }
      if (down(k)) { setSel = (setSel + 1) % items.length; play('ui', 0.6); }
      if (ok(k) || k === 'ArrowRight' || k === 'KeyD') { play('ui'); items[setSel][1](1); }
      if (k === 'ArrowLeft' || k === 'KeyA') { play('ui'); items[setSel][1](-1); }
      if (k === 'Escape') state = setFrom;
    } else if (state === 'intro') {
      if (ok(k) || k === 'Escape') endIntro();
    } else if (state === 'tutorial') {
      const flip = d => { const n = tutPage + d; if (n < 0) return; if (n >= TUT.length) { state = 'title'; return; } tutPage = n; tutT0 = et; play('ui', 0.6); };
      if (k === 'ArrowRight' || k === 'KeyD' || ok(k)) flip(1);
      if (k === 'ArrowLeft' || k === 'KeyA') flip(-1);
      if (k === 'Escape') state = 'title';
    } else if (state === 'credits') {
      if (ok(k) || k === 'Escape') state = 'title';
    } else if (state === 'play') {
      if (k === 'Escape' || k === 'KeyP') { state = 'paused'; pauseSel = 0; }
      if (k === 'KeyR') loadLevel(levelIndex);
    } else if (state === 'paused') {
      const items = pauseItems();
      if (up(k)) pauseSel = (pauseSel + items.length - 1) % items.length;
      if (down(k)) pauseSel = (pauseSel + 1) % items.length;
      if (ok(k)) { play('ui'); items[pauseSel][1](); }
      if (k === 'Escape' || k === 'KeyP') state = 'play';
      if (k === 'KeyR') loadLevel(levelIndex);
    } else if (state === 'complete') {
      if (ok(k)) nextLevel();
      if (k === 'KeyR') loadLevel(levelIndex);
      if (k === 'KeyL' || k === 'Escape') { selSel = levelIndex; state = 'select'; }
    } else if (state === 'won') {
      if (ok(k) || k === 'Escape') state = 'title';
    }
  }
  function nextLevel() { if (levelIndex + 1 < N()) loadLevel(levelIndex + 1); else { state = 'won'; } }
  canvas.addEventListener('mousemove', e => { mouse = toView(e.clientX, e.clientY); });
  canvas.addEventListener('mousedown', e => {
    resumeAudio();
    const [x, y] = toView(e.clientX, e.clientY);
    for (const b of buttons) if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) { play('ui'); b.fn(); return; }
  });

  // ---------- update ----------
  function wallSounds(t) {
    (L.walls || []).forEach((w, i) => {
      const p = wallPrev[i], solid = w.solid(t), pos = w.at(t);
      const moving = Math.abs(pos[0] - p.pos[0]) + Math.abs(pos[1] - p.pos[1]) > 0.01;
      if (((solid && !p.solid) || (moving && !p.moving)) && t - lastShift > 0.12) { play('shift', w.kind === 'door' ? 0.7 : 1); lastShift = t; }
      p.solid = solid; p.pos = pos; p.moving = moving;
    });
  }

  function update(dt) {
    for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; p.life -= dt; }
    particles = particles.filter(p => p.life > 0);
    shake = Math.max(0, shake - dt * 30); flash = Math.max(0, flash - dt * 2.5); banner = Math.max(0, banner - dt); nowPlaying = Math.max(0, nowPlaying - dt);
    if (state !== 'play') { if (state !== 'paused' && state !== 'complete' && !(state === 'settings' && setFrom === 'paused')) et += dt; return; }
    et += dt; levelTime += dt;
    wallSounds(et);
    if (dying > 0) { dying -= dt; if (dying <= 0) respawn(); return; }
    // white holes (level 75+): get within their light and you're pulled in, no escape
    if (sucked) {
      sucked.t += dt; const [hx, hy] = holePos(sucked.h, et), ddx = hx - player.x, ddy = hy - player.y, dd = Math.hypot(ddx, ddy), v = (90 + 700 * sucked.t) * dt;
      if (dd <= v + 2) { player.x = hx; player.y = hy; sucked = null; die(); return; }
      player.x += ddx / dd * v; player.y += ddy / dd * v; return;
    }
    for (const h of L.holes || []) { const [hx, hy] = holePos(h, et); if (Math.hypot(hx - player.x, hy - player.y) < h.r * T) { sucked = { h, t: 0 }; play('shift', 0.7); return; } }

    let dx = 0, dy = 0;
    for (const k of keys) if (dirKeys[k]) { dx += dirKeys[k][0]; dy += dirKeys[k][1]; }
    dx = Math.sign(dx); dy = Math.sign(dy);
    const len = Math.hypot(dx, dy) || 1, step = SPEED * dt / len;
    // move in small pieces so walls stop you flush and fast dots can't skip past you
    const n = Math.max(2, Math.ceil(SPEED * dt / 2));
    for (let i = 0; i < n; i++) {
      const tt = et - dt + dt * (i + 1) / n;
      const rects = wallRects(tt);
      for (const w of rects) {
        if (!w.solid || !circleRect(player.x, player.y, w.x, w.y, w.w, w.h)) continue;
        if (w.kind === 'door') { die(); return; }          // a wall appeared on top of you
        pushOut(w);
      }
      if (hitsWall(player.x, player.y, rects)) { die(); return; } // squashed between a slab and something solid
      if (dx) { const nx = player.x + dx * step / n; if (!hitsWall(nx, player.y, rects)) player.x = nx; }
      if (dy) { const ny = player.y + dy * step / n; if (!hitsWall(player.x, ny, rects)) player.y = ny; }
      for (const e of L.enemies) { const [ex, ey] = enemyPos(e, tt); if ((ex - player.x) ** 2 + (ey - player.y) ** 2 < KILL * KILL) { die(); return; } }
    }

    for (const c of coins) if (!c.got && Math.hypot(c.x - player.x, c.y - player.y) < PR + 9) { c.got = true; play('coin'); }

    const key = tileKey(player.x, player.y);
    // with every coin in hand, any green ends the level (no coins: only the far green, or you'd win on the spot)
    const onGreen = checkpoints.some(cp => cp.set.has(key));
    if (coins.length ? onGreen && allCoins() : goalTiles.has(key)) { complete(); return; }
    checkpoints.forEach((cp, i) => {
      if (cp.set.has(key) && activeCheck !== i) { activeCheck = i; spawn = [cp.cx, cp.cy]; play('check'); }
      if (cp.set.has(key)) savedCoins = coins.map(c => c.got);
    });
  }

  // ---------- draw ----------
  const fmtTime = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
  const pad2 = n => String(n).padStart(2, '0'), pad3 = n => String(n).padStart(3, '0');
  // every ball goes through here: its colour comes from the design, its shape from settings (the hitbox never changes)
  function dot(x, y, r, col, halo) {
    ctx.save(); ctx.shadowColor = col[0] === '#' ? hexA(col, 0.6) : halo; ctx.shadowBlur = 8; ctx.fillStyle = col;
    ctx.beginPath();
    const sh = S().shape;
    if (sh === 'square') { const h = r * 0.9; ctx.rect(x - h, y - h, h * 2, h * 2); }
    else if (sh === 'triangle') { const R = r * 1.45; for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + (i * Math.PI * 2) / 3; i ? ctx.lineTo(x + Math.cos(a) * R, y + Math.sin(a) * R * 0.9 + R * 0.12) : ctx.moveTo(x + Math.cos(a) * R, y + Math.sin(a) * R * 0.9 + R * 0.12); } ctx.closePath(); }
    else ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill(); ctx.restore();
  }
  function text(s, x, y, size, col = C.text, align = 'left', weight = 400, spacing = 0) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
    ctx.fillStyle = col; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }
  function menuList(items, x, y, sel, gap = 40) {
    items.forEach(([label, fn], i) => {
      const yy = y + i * gap, hover = mouse[0] >= x - 20 && mouse[0] <= x + 340 && Math.abs(mouse[1] - yy) < gap / 2;
      const on = i === sel || hover;
      text(label, x, yy, 20, on ? C.text : C.dim, 'left', on ? 500 : 400, 1);
      if (on) { ctx.fillStyle = C.blue; ctx.beginPath(); ctx.arc(x - 22, yy, 5, 0, Math.PI * 2); ctx.fill(); }
      buttons.push({ x: x - 30, y: yy - gap / 2, w: 370, h: gap, fn });
    });
  }
  function nowPlayingLine(x, y, align = 'left', alpha = 1) {
    if (!ac || !save.music) return;
    ctx.globalAlpha = alpha;
    text(`♪ ${TRACKS[trackIdx].title} — Kevin MacLeod`, x, y, 13, C.dim, align, 400, 0.5);
    ctx.globalAlpha = 1;
  }

  // a white hole: shiny core, and a soft circle of light 2 tiles out that marks where it pulls you in
  function drawHole(h) {
    const [x, y] = holePos(h, et), R = h.r * T;
    const g = ctx.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(0.6, 'rgba(255,255,255,0.07)'); g.addColorStop(1, 'rgba(255,255,255,0.02)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(255,255,255,${0.32 + 0.1 * Math.sin(et * 3)})`; ctx.lineWidth = 1.2; ctx.stroke();
    // slow inward swirl
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) { const a = -et * 1.6 + i * 2.09; ctx.beginPath(); ctx.arc(x, y, R * (0.35 + 0.2 * i), a, a + 1.6); ctx.stroke(); }
    ctx.save(); ctx.shadowColor = 'rgba(255,255,255,0.95)'; ctx.shadowBlur = 22;
    const c = ctx.createRadialGradient(x - 3, y - 3, 1, x, y, 12); c.addColorStop(0, '#ffffff'); c.addColorStop(0.7, '#e8e8f0'); c.addColorStop(1, '#b9b9c6');
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  function drawZone(ch, fill, edge, dashed = false) {
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (grid[r][c] === ch) { ctx.fillStyle = fill; ctx.fillRect(c * T, r * T, T, T); }
    ctx.strokeStyle = edge; ctx.lineWidth = 1.5; ctx.setLineDash(dashed ? [6, 6] : []); ctx.beginPath();
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (grid[r][c] === ch) {
      const x = c * T, y = r * T;
      if (tileAt(c, r - 1) !== ch) { ctx.moveTo(x, y + 0.75); ctx.lineTo(x + T, y + 0.75); }
      if (tileAt(c, r + 1) !== ch) { ctx.moveTo(x, y + T - 0.75); ctx.lineTo(x + T, y + T - 0.75); }
      if (tileAt(c - 1, r) !== ch) { ctx.moveTo(x + 0.75, y); ctx.lineTo(x + 0.75, y + T); }
      if (tileAt(c + 1, r) !== ch) { ctx.moveTo(x + T - 0.75, y); ctx.lineTo(x + T - 0.75, y + T); }
    }
    ctx.stroke(); ctx.setLineDash([]);
  }

  function drawField() {
    ctx.fillStyle = C.wall; ctx.fillRect(0, 0, FW, FH);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (grid[r][c] === '#') continue;
      ctx.fillStyle = (r + c) % 2 ? C.floorA : C.floorB; ctx.fillRect(c * T, r * T, T, T);
    }
    // green = saves you. Bright green = exit: the far end on coinless levels, every green once all coins are in hand
    const saveFill = 'rgba(95,185,138,0.07)', saveEdge = 'rgba(95,185,138,0.35)', exitFill = 'rgba(95,185,138,0.18)', exitEdge = 'rgba(95,185,138,0.85)';
    const allOpen = coins.length > 0 && allCoins(), left = coins.filter(c => !c.got).length;
    drawZone('S', allOpen ? exitFill : saveFill, allOpen ? exitEdge : saveEdge);
    drawZone('C', allOpen ? exitFill : saveFill, allOpen ? exitEdge : saveEdge);
    drawZone('G', allOpen || !coins.length ? exitFill : saveFill, allOpen || !coins.length ? exitEdge : saveEdge);
    if (left && goalBox) text(`${left} ◆ left`, goalBox.cx, goalBox.cy, 11, C.dim, 'center', 400, 1);
    // walls: a thin line where they meet the floor
    ctx.strokeStyle = C.edge; ctx.lineWidth = 1.5; ctx.beginPath();
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (grid[r][c] !== '#') continue;
      const x = c * T, y = r * T;
      if (r > 0 && tileAt(c, r - 1) !== '#') { ctx.moveTo(x, y + 0.75); ctx.lineTo(x + T, y + 0.75); }
      if (r < ROWS - 1 && tileAt(c, r + 1) !== '#') { ctx.moveTo(x, y + T - 0.75); ctx.lineTo(x + T, y + T - 0.75); }
      if (c > 0 && tileAt(c - 1, r) !== '#') { ctx.moveTo(x + 0.75, y); ctx.lineTo(x + 0.75, y + T); }
      if (c < COLS - 1 && tileAt(c + 1, r) !== '#') { ctx.moveTo(x + T - 0.75, y); ctx.lineTo(x + T - 0.75, y + T); }
    }
    ctx.stroke();

    // moving / appearing walls
    const blink = Math.sin(performance.now() / 55) > 0;
    ctx.save(); ctx.clip(floorPath); // slabs slide out of the walls, so only show the part over the floor
    for (const w of wallRects(et)) {
      if (w.solid) {
        ctx.fillStyle = C.slab; ctx.fillRect(w.x, w.y, w.w, w.h);
        ctx.strokeStyle = w.warn && blink ? 'rgba(229,72,77,0.8)' : C.slabEdge; ctx.lineWidth = 1.5;
        ctx.strokeRect(w.x + 0.75, w.y + 0.75, w.w - 1.5, w.h - 1.5);
        // hatching so slabs read as "machinery", not floor
        ctx.save(); ctx.beginPath(); ctx.rect(w.x, w.y, w.w, w.h); ctx.clip();
        ctx.strokeStyle = 'rgba(255,255,255,0.035)'; ctx.lineWidth = 1; ctx.beginPath();
        for (let k = -w.h; k < w.w; k += 10) { ctx.moveTo(w.x + k, w.y + w.h); ctx.lineTo(w.x + k + w.h, w.y); }
        ctx.stroke(); ctx.restore();
      } else {
        ctx.strokeStyle = w.warn ? (blink ? 'rgba(229,72,77,0.75)' : 'rgba(229,72,77,0.25)') : 'rgba(255,255,255,0.07)';
        ctx.lineWidth = 1; ctx.setLineDash([4, 5]); ctx.strokeRect(w.x + 1, w.y + 1, w.w - 2, w.h - 2); ctx.setLineDash([]);
      }
    }
    ctx.restore();

    for (const c of coins) if (!c.got) {
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(Math.PI / 4);
      ctx.shadowColor = 'rgba(210,166,60,0.6)'; ctx.shadowBlur = 8; ctx.fillStyle = C.gold; ctx.fillRect(-5.5, -5.5, 11, 11); ctx.restore();
    }
    for (const h of L.holes || []) drawHole(h);
    if (dying <= 0 || state !== 'play') { const sc = sucked ? Math.max(0.25, 1 - sucked.t * 1.4) : 1; dot(player.x, player.y, PR * sc, C.blue, 'rgba(77,141,255,0.7)'); }
    for (const e of L.enemies) { const [x, y] = enemyPos(e, et); if (e.swift) dot(x, y, ER, C.pink, 'rgba(255,111,184,0.6)'); else if (e.purple) dot(x, y, ER, C.purple, 'rgba(165,124,255,0.6)'); else dot(x, y, ER, C.red, 'rgba(229,72,77,0.55)'); }
    if (S().hitbox) drawHitboxes();
    for (const p of particles) { ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.max * 1.6)); ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
  }

  function drawHud() {
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, VW, HUD);
    ctx.fillStyle = '#1c1c22'; ctx.fillRect(0, HUD - 1, VW, 1);
    text(`${pad3(levelIndex + 1)}/${pad3(N())}`, 24, HUD / 2, 15, C.dim, 'left', 400, 1);
    text(L.name.toLowerCase(), 116, HUD / 2, 17, C.text, 'left', 500, 1);
    const fc = flash > 0 ? `rgba(229,72,77,${0.5 + flash * 0.5})` : C.text;
    text('deaths', VW / 2 - 8, HUD / 2, 13, C.dim, 'right', 400, 2);
    text(String(levelDeaths), VW / 2 + 4, HUD / 2, 19, fc, 'left', 600);
    if (coins.length) text(`◆ ${coins.filter(c => c.got).length}/${coins.length}`, VW - 200, HUD / 2, 15, C.gold, 'left', 400, 1);
    text(fmtTime(levelTime), VW - 24, HUD / 2, 15, C.dim, 'right', 400, 1);
  }
  function overlay(a = 0.78) { ctx.fillStyle = `rgba(8,8,10,${a})`; ctx.fillRect(0, 0, VW, VH); }

  // slow drifting dots behind the menus
  function menuBackdrop() {
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, VW, VH);
    ctx.strokeStyle = 'rgba(255,255,255,0.025)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = 0; x <= VW; x += T) { ctx.moveTo(x, 0); ctx.lineTo(x, VH); }
    for (let y = 0; y <= VH; y += T) { ctx.moveTo(0, y); ctx.lineTo(VW, y); }
    ctx.stroke();
    ctx.globalAlpha = 0.5;
    for (let i = 0; i < 14; i++) {
      const x = 880 + Math.cos(et * (0.15 + i * 0.013) + i * 2.1) * (60 + i * 15), y = VH / 2 + Math.sin(et * (0.2 + i * 0.011) + i * 1.3) * (90 + i * 15);
      dot(x, y, ER, C.red, 'rgba(229,72,77,0.4)');
    }
    ctx.globalAlpha = 1;
  }

  function drawTitle() {
    menuBackdrop();
    const x = 120;
    dot(x + 8, 210, PR, C.blue, 'rgba(77,141,255,0.7)');
    text('consistency check', x + 34, 210, 40, C.text, 'left', 600, 2);
    text('a game about patience.', x + 36, 254, 15, C.dim, 'left', 400, 1);
    menuList(titleItems(), x + 36, 340, menuSel);
    text('arrows / wasd  move     r  restart     esc  pause     m  music     n  next song', x, VH - 70, 12, C.faint, 'left', 400, 1);
    if (save.totalDeaths) text(`${save.totalDeaths} deaths so far`, x, VH - 44, 12, C.dim, 'left', 400, 1);
    nowPlayingLine(VW - 40, VH - 44, 'right');
  }

  function drawSelect() {
    menuBackdrop(); overlay(0.6);
    text('levels', 120, 96, 30, C.text, 'left', 600, 2);
    const cols = 10, w = 88, h = 46, gap = 8, x0 = 120, y0 = 140;
    for (let i = 0; i < N(); i++) {
      const x = x0 + (i % cols) * (w + gap), y = y0 + Math.floor(i / cols) * (h + gap);
      const locked = false, b = save.best[i], sel = selSel === i;
      const hover = mouse[0] >= x && mouse[0] <= x + w && mouse[1] >= y && mouse[1] <= y + h;
      ctx.fillStyle = sel || hover ? '#18181d' : '#111114'; ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = sel ? C.blue : hover ? C.slabEdge : b ? 'rgba(95,185,138,0.35)' : '#222229'; ctx.lineWidth = sel ? 1.5 : 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      text(pad3(i + 1), x + w / 2, y + h / 2 + 1, 16, locked ? C.faint : b ? C.green : C.text, 'center', 600, 1);
      if (!locked) buttons.push({ x, y, w, h, fn: () => loadLevel(i) });
    }
    // the highlighted level's name and best run, top right
    const i = selSel, b = save.best[i], locked = false;
    text(`${pad3(i + 1)}  ${locked ? 'locked' : window.LEVELS[i].name.toLowerCase()}`, x0 + cols * (w + gap) - gap, 82, 17, locked ? C.faint : C.text, 'right', 500, 1);
    text(b ? `best  ${b.deaths} deaths · ${fmtTime(b.time)}` : locked ? 'beat the one before it' : 'not cleared yet', x0 + cols * (w + gap) - gap, 108, 12, b ? C.green : C.dim, 'right', 400, 1);
    text('esc  back', 120, VH - 34, 12, C.faint, 'left', 400, 1);
    buttons.push({ x: 110, y: VH - 50, w: 120, h: 32, fn: () => { state = 'title'; } });
    text(`${save.totalDeaths} deaths total`, x0 + cols * (w + gap) - gap, VH - 34, 12, C.dim, 'right', 400, 1);
  }



  // ---------- settings ----------
  // designs: 4 more colour sets for the balls (you, red, swift, purple)
  const DESIGNS = [
    { name: 'classic', blue: '#4d8dff', red: '#e5484d', pink: '#ff6fb8', purple: '#a57cff' },
    { name: 'ocean', blue: '#3fd6c8', red: '#ff7a59', pink: '#ffd166', purple: '#6f9bff' },
    { name: 'forest', blue: '#a6e06b', red: '#e0563e', pink: '#f2a65a', purple: '#c792ea' },
    { name: 'sunset', blue: '#ffb347', red: '#d63c6b', pink: '#ff7eb3', purple: '#8a7dff' },
    { name: 'candy', blue: '#7cf0ff', red: '#ff4f81', pink: '#ffe066', purple: '#c38bff' },
  ];
  const CONTRASTS = ['normal', 'higher', 'lower'], SHAPES = ['circle', 'square', 'triangle'];
  function S() { return { hitbox: false, contrast: 'normal', design: 0, invert: false, shape: 'circle', ...(save.set || {}) }; }
  function hexA(h, a) { const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
  function applySettings() {
    const st = S(), d = DESIGNS[st.design] || DESIGNS[0];
    C.blue = d.blue; C.red = d.red; C.pink = d.pink; C.purple = d.purple;
    const f = [];
    if (st.contrast === 'higher') f.push('contrast(1.45) brightness(1.12)');
    if (st.contrast === 'lower') f.push('contrast(0.7) brightness(0.95)');
    if (st.invert) f.push('invert(1)');
    canvas.style.filter = f.join(' ');
  }
  function setOpt(k, v) { save.set = { ...S(), [k]: v }; persist(); applySettings(); }
  const cyc = (arr, v, d) => arr[(arr.indexOf(v) + d + arr.length) % arr.length];
  let setSel = 0, setFrom = 'title';
  function openSettings(from) { setFrom = from; setSel = 0; state = 'settings'; }
  function settingsItems() {
    const st = S();
    return [
      [`hitbox mode  ${st.hitbox ? 'on' : 'off'}`, () => setOpt('hitbox', !st.hitbox)],
      [`contrast  ${st.contrast}`, d => setOpt('contrast', cyc(CONTRASTS, st.contrast, d))],
      [`design  ${DESIGNS[st.design].name}`, d => setOpt('design', (st.design + d + DESIGNS.length) % DESIGNS.length)],
      [`invert colors  ${st.invert ? 'on' : 'off'}`, () => setOpt('invert', !st.invert)],
      [`shape  ${st.shape}`, d => setOpt('shape', cyc(SHAPES, st.shape, d))],
      ['back', () => { state = setFrom; }],
    ];
  }
  function drawSettings() {
    if (setFrom === 'paused' && L) drawPlay(); else menuBackdrop();
    overlay(0.86);
    text('settings', 120, 150, 30, C.text, 'left', 600, 2);
    const items = settingsItems();
    items.forEach(([label, fn], i) => { const yy = 230 + i * 44; buttons.push({ x: 90, y: yy - 22, w: 400, h: 44, fn: () => { setSel = i; fn(1); } }); });
    menuList(items.map(([l]) => [l, () => {}]), 156, 230, setSel, 44);
    buttons.splice(buttons.length - items.length, items.length); // keep the real handlers above
    text('↑ ↓ choose    ← → / enter change    esc back', 120, VH - 60, 12, C.faint, 'left', 400, 1);
    // preview: you, the three kinds of dot, a coin, with hitboxes when that's on
    const bx = 640, by = 200, bw = 440, bh = 300, st = S();
    ctx.fillStyle = '#121216'; ctx.fillRect(bx, by, bw, bh); ctx.strokeStyle = '#26262e'; ctx.lineWidth = 1; ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
    text('preview', bx + 18, by + 24, 12, C.faint, 'left', 400, 2);
    const items2 = [[C.blue, PR, 'you'], [C.red, ER, 'red'], [C.pink, ER, 'swift'], [C.purple, ER, 'purple']];
    items2.forEach(([col, r, l], i) => {
      const x = bx + 70 + i * 100, y = by + 140 + Math.sin(et * 2 + i) * 14;
      dot(x, y, r, col);
      if (st.hitbox) hitRing(x, y, i ? KILL - PR : PR);
      text(l, x, by + 220, 12, C.dim, 'center', 400, 1);
    });
    if (st.hitbox) text('touching rings = dead', bx + bw / 2, by + bh - 26, 12, 'rgba(120,255,200,0.8)', 'center', 400, 1);
  }
  function hitRing(x, y, r) { ctx.strokeStyle = '#7dffc8'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); ctx.fillStyle = '#7dffc8'; ctx.fillRect(x - 1, y - 1, 2, 2); }
  // hitbox mode in a level: your ring, every dot's ring, slab edges, coin pickup and white-hole edge
  function drawHitboxes() {
    hitRing(player.x, player.y, PR);
    for (const e of L.enemies) { const [x, y] = enemyPos(e, et); hitRing(x, y, KILL - PR); }
    for (const c of coins) if (!c.got) hitRing(c.x, c.y, 9);
    for (const h of L.holes || []) { const [x, y] = holePos(h, et); hitRing(x, y, h.r * T - PR); }
    ctx.strokeStyle = 'rgba(120,255,200,0.6)'; ctx.lineWidth = 1;
    for (const w of wallRects(et)) if (w.solid) ctx.strokeRect(w.x, w.y, w.w, w.h);
  }
  // ---------- tutorial: one idea per page, each with a small looping demo ----------
  const BX = 640, BY = 190, BW = 440, BH = 340; // demo box
  const lerpP = (a, b, k) => a + (b - a) * Math.max(0, Math.min(1, k));
  function coin(x, y) { ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4); ctx.shadowColor = 'rgba(210,166,60,0.6)'; ctx.shadowBlur = 8; ctx.fillStyle = C.gold; ctx.fillRect(-5.5, -5.5, 11, 11); ctx.restore(); }
  function green(x, y, w, h, bright) {
    ctx.fillStyle = bright ? 'rgba(95,185,138,0.2)' : 'rgba(95,185,138,0.07)'; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = bright ? 'rgba(95,185,138,0.9)' : 'rgba(95,185,138,0.35)'; ctx.lineWidth = 1.5; ctx.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5);
  }
  const blue = (x, y, a = 1) => { ctx.globalAlpha = a; dot(x, y, PR, C.blue, 'rgba(77,141,255,0.7)'); ctx.globalAlpha = 1; };
  const red = (x, y) => dot(x, y, ER, C.red, 'rgba(229,72,77,0.5)');
  function key(label, x, y, on, w = 44) {
    ctx.fillStyle = on ? 'rgba(77,141,255,0.25)' : '#111114'; ctx.fillRect(x, y, w, 40);
    ctx.strokeStyle = on ? C.blue : '#2a2a33'; ctx.lineWidth = 1.2; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, 39);
    text(label, x + w / 2, y + 21, 14, on ? C.text : C.dim, 'center', 500);
  }
  const TUT = [
    { title: 'move', lines: ['arrow keys or w a s d.', 'you are the blue dot.'], demo(t) {
      const u = (t % 4) / 4, side = Math.floor(u * 4), k = (u * 4) % 1, pts = [[120, 110], [320, 110], [320, 230], [120, 230]];
      const a = pts[side], b = pts[(side + 1) % 4];
      blue(BX + lerpP(a[0], b[0], k), BY + lerpP(a[1], b[1], k));
      const dirs = ['right', 'down', 'left', 'up'][side];
      key('↑', BX + 198, BY + 262, dirs === 'up'); key('←', BX + 150, BY + 290, dirs === 'left', 44); key('↓', BX + 198, BY + 290, dirs === 'down'); key('→', BX + 246, BY + 290, dirs === 'right');
    } },
    { title: 'red kills', lines: ['touch a red dot and you die.', 'some move, some sit still. watch first, then go.'], demo(t) {
      const u = t % 4, rx = BX + 220 + Math.cos((u / 4) * Math.PI * 2) * 170;
      red(rx, BY + 170); red(BX + 90, BY + 90); red(BX + 350, BY + 250);
      // wait below, cross while the red dot is on the far side
      const by = u < 1.3 ? BY + 290 : u < 2.3 ? lerpP(BY + 290, BY + 50, u - 1.3) : BY + 50;
      blue(BX + 300, by, u > 3.6 ? (4 - u) / 0.4 : 1);
    } },
    { title: 'coins', lines: ['some levels have gold coins.', 'you need every one of them before you can leave.'], demo(t) {
      const u = t % 5, cs = [[130, 170], [220, 100], [320, 230]], path = [[50, 170], ...cs, [400, 170]];
      const seg = Math.min(3, Math.floor(u / 1.1)), k = (u - seg * 1.1) / 1.1;
      const a = path[seg], b = path[seg + 1], x = lerpP(a[0], b[0], k), y = lerpP(a[1], b[1], k);
      const got = cs.map((c, i) => seg > i || (seg === i && k >= 1));
      cs.forEach((c, i) => { if (!got[i]) coin(BX + c[0], BY + c[1]); });
      blue(BX + x, BY + y);
      text(`◆ ${got.filter(Boolean).length}/3`, BX + BW - 20, BY + 24, 15, C.gold, 'right', 400, 1);
    } },
    { title: 'green saves you', lines: ['every green area is a save point:', 'the start, the pads, the far end.', 'touch one and it remembers where you are', 'and which coins you have.', 'die, and you come back to the last green.'], demo(t) {
      const u = t % 5.5;
      green(BX + 20, BY + 130, 70, 80, false); green(BX + 190, BY + 130, 60, 80, u > 1.4 && u < 2.0); green(BX + 350, BY + 130, 70, 80, false);
      const rx = BX + 300, ry = BY + 170 + Math.sin(t * 2.2) * 0; red(rx, ry);
      let x;
      if (u < 1.4) x = lerpP(55, 220, u / 1.4); else if (u < 2.4) x = 220; else if (u < 3.2) x = lerpP(220, 300 - 18, (u - 2.4) / 0.8); else x = 220;
      if (u >= 3.2 && u < 3.7) { text('died', rx, BY + 120, 12, C.red, 'center', 400, 1); blue(BX + x, BY + 170, (u - 3.2) / 0.5); }
      else blue(BX + x, BY + 170);
      if (u > 1.4 && u < 3.2) text('saved', BX + 220, BY + 230, 12, C.green, 'center', 400, 1);
    } },
    { title: 'getting out', lines: ['with every coin in hand, every green lights up.', 'touch any green and the level is done.', 'no coins? the far green is the way out.'], demo(t) {
      const u = t % 5, done = u > 2.2;
      green(BX + 20, BY + 130, 70, 80, done); green(BX + 190, BY + 30, 60, 60, done); green(BX + 350, BY + 130, 70, 80, done);
      const cs = [[150, 250], [300, 250]];
      let x, y;
      if (u < 1.1) { x = lerpP(55, 150, u / 1.1); y = lerpP(170, 250, u / 1.1); } else if (u < 2.2) { x = lerpP(150, 300, (u - 1.1) / 1.1); y = 250; }
      else { x = lerpP(300, 385, (u - 2.2) / 1); y = lerpP(250, 170, (u - 2.2) / 1); }
      if (u < 1.1) coin(BX + cs[0][0], BY + cs[0][1]); if (u < 2.2) coin(BX + cs[1][0], BY + cs[1][1]);
      blue(BX + x, BY + y);
      text(`◆ ${u < 1.1 ? 0 : u < 2.2 ? 1 : 2}/2`, BX + BW - 20, BY + 24, 15, C.gold, 'right', 400, 1);
      if (u > 3.2) text('cleared.', BX + BW / 2, BY + BH - 30, 18, C.green, 'center', 600, 2);
    } },
    { title: 'the map moves', lines: ['grey slabs slide out of the walls. they push you,', 'and pin you against a wall and you die.', 'doors appear and vanish. both flash red just before.'], demo(t) {
      // slab from the top
      const u = (t % 2.4) / 2.4, warn = u > 0.3 && u < 0.45 && Math.floor(t * 10) % 2;
      const k = u < 0.45 ? 0 : u < 0.55 ? (u - 0.45) / 0.1 : u < 0.75 ? 1 : 1 - (u - 0.75) / 0.25;
      ctx.save(); ctx.beginPath(); ctx.rect(BX, BY, BW, BH); ctx.clip();
      const sy = BY - 120 + k * 150;
      ctx.fillStyle = C.slab; ctx.fillRect(BX + 80, sy, 80, 120); ctx.strokeStyle = warn ? 'rgba(229,72,77,0.8)' : C.slabEdge; ctx.lineWidth = 1.5; ctx.strokeRect(BX + 80.75, sy + 0.75, 78.5, 118.5);
      // a door
      const v = (t % 3) / 3, solid = v < 0.5, dw = v > 0.8 && Math.floor(t * 10) % 2;
      if (solid) { ctx.fillStyle = C.slab; ctx.fillRect(BX + 300, BY + 40, 40, 260); }
      ctx.strokeStyle = dw ? 'rgba(229,72,77,0.8)' : solid ? C.slabEdge : 'rgba(255,255,255,0.08)'; ctx.setLineDash(solid ? [] : [5, 5]); ctx.strokeRect(BX + 300.75, BY + 40.75, 38.5, 258.5); ctx.setLineDash([]);
      ctx.restore();
      text('slab', BX + 120, BY + BH - 24, 12, C.dim, 'center', 400, 1); text('door', BX + 320, BY + BH - 14, 12, C.dim, 'center', 400, 1);
    } },
    { title: 'keys', lines: ['r restarts the level. esc pauses.', 'm turns the music on or off, n skips to the next song.', 'that’s it. good luck.'], demo() {
      [['r', 'restart'], ['esc', 'pause'], ['m', 'music'], ['n', 'next song']].forEach(([k, l], i) => { key(k, BX + 90, BY + 50 + i * 64, false, 60); text(l, BX + 170, BY + 71 + i * 64, 16, C.dim, 'left', 400, 1); });
    } },
  ];
  function drawTutorial() {
    menuBackdrop(); overlay(0.82);
    const pg = TUT[tutPage], t = et - tutT0;
    text('tutorial', 120, 110, 30, C.text, 'left', 600, 2);
    text(`${tutPage + 1}/${TUT.length}`, 120, 146, 13, C.dim, 'left', 400, 1);
    text(pg.title, 120, 230, 24, C.text, 'left', 600, 1);
    pg.lines.forEach((l, i) => text(l, 120, 280 + i * 30, 14, C.dim, 'left', 400, 0.3));
    ctx.fillStyle = '#121216'; ctx.fillRect(BX, BY, BW, BH);
    ctx.strokeStyle = '#26262e'; ctx.lineWidth = 1; ctx.strokeRect(BX + 0.5, BY + 0.5, BW - 1, BH - 1);
    pg.demo(t);
    // page dots
    TUT.forEach((_, i) => { ctx.fillStyle = i === tutPage ? C.blue : '#2a2a33'; ctx.beginPath(); ctx.arc(BX + BW / 2 - (TUT.length - 1) * 9 + i * 18, BY + BH + 36, 4, 0, Math.PI * 2); ctx.fill(); });
    const last = tutPage === TUT.length - 1;
    text('← back', 120, VH - 60, 13, tutPage ? C.dim : C.faint, 'left', 400, 1);
    text(last ? 'done →' : 'next →', VW - 120, VH - 60, 13, C.text, 'right', 500, 1);
    text('esc  menu', VW / 2, VH - 60, 12, C.faint, 'center', 400, 1);
    if (tutPage) buttons.push({ x: 110, y: VH - 80, w: 120, h: 40, fn: () => { tutPage--; tutT0 = et; } });
    buttons.push({ x: VW - 240, y: VH - 80, w: 130, h: 40, fn: () => { if (last) state = 'title'; else { tutPage++; tutT0 = et; } } });
  }

  function drawCredits() {
    menuBackdrop(); overlay(0.7);
    text('credits', 120, 110, 30, C.text, 'left', 600, 2);
    const lines = [
      ['music', C.text],
      ['"Local Forecast - Elevator", "Lobby Time", "Bossa Antigua", "Airport Lounge", "Wallpaper"', C.dim],
      ['Kevin MacLeod (incompetech.com)', C.dim],
      ['Licensed under Creative Commons: By Attribution 4.0 License', C.dim],
      ['http://creativecommons.org/licenses/by/4.0/', C.dim],
      ['', C.dim],
      ['sound effects (public domain / CC0)', C.text],
      ['Joseph Sardin — BigSoundBank (splashes, coins)', C.dim],
      ['"202 More Sound Effects" camera shutter — OpenGameArt', C.dim],
      ['"Scrapes" by Stendhal — OpenGameArt', C.dim],
      ['"Airplane Chime Sound Effect" — Wikimedia Commons', C.dim],
      ['"10 Book Page Flips" by starninjas — OpenGameArt', C.dim],
    ];
    lines.forEach(([s, col], i) => text(s, 120, 180 + i * 30, 15, col, 'left', 400, 0.5));
    text('esc  back', 120, VH - 50, 12, C.faint, 'left', 400, 1);
    buttons.push({ x: 110, y: VH - 66, w: 120, h: 32, fn: () => { state = 'title'; } });
  }

  function drawPlay() {
    drawHud();
    ctx.save(); ctx.translate(0, HUD);
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    drawField(); ctx.restore();
    if (flash > 0) { ctx.fillStyle = `rgba(229,72,77,${flash * 0.07})`; ctx.fillRect(0, HUD, VW, FH); }
    if (banner > 0 && state === 'play') {
      const a = Math.min(1, banner / 0.6, (2.4 - banner) / 0.3);
      ctx.globalAlpha = a; ctx.fillStyle = 'rgba(8,8,10,0.82)'; ctx.fillRect(0, VH / 2 - 56, VW, 112);
      text(`${pad3(levelIndex + 1)}  ${L.name.toLowerCase()}`, VW / 2, VH / 2 - 14, 30, C.text, 'center', 600, 2);
      text(L.hint, VW / 2, VH / 2 + 24, 15, C.dim, 'center', 400, 1);
      ctx.globalAlpha = 1;
    }
    if (nowPlaying > 0 && state === 'play') nowPlayingLine(VW - 24, VH - 16, 'right', Math.min(1, nowPlaying));
    if (state === 'intro') {
      overlay(0.86);
      const I = INTROS[L.intro], bx = 700, by = 200, bw = 380, bh = 280, mx = bx + bw / 2, my = by + bh / 2;
      const icol = I.key === 'white' ? '#ffffff' : C[I.key];
      text('new', 120, 190, 13, icol, 'left', 500, 3);
      text(I.title, 120, 236, 36, C.text, 'left', 600, 2);
      I.lines.forEach((l, i) => text(l, 120, 300 + i * 30, 15, C.dim, 'left', 400, 0.5));
      ctx.fillStyle = '#121216'; ctx.fillRect(bx, by, bw, bh); ctx.strokeStyle = '#26262e'; ctx.lineWidth = 1; ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
      // each dot's path as a faint trail, then the dot on it
      for (const path of I.paths) {
        ctx.strokeStyle = I.key === 'white' ? 'rgba(0,0,0,0)' : hexA(icol, 0.18); ctx.lineWidth = 2; ctx.beginPath();
        for (let k = 0; k <= 160; k++) { const [x, y] = path(k / 160 * Math.PI * 2); k ? ctx.lineTo(mx + x, my + y) : ctx.moveTo(mx + x, my + y); }
        ctx.stroke();
        const [x, y] = path(et * 1.1); dot(mx + x, my + y, ER, icol);
      }
      if (I.light) {
        drawHole({ r: 2, at: () => [mx / T, my / T] });
        // a dot wandering too close and getting pulled in
        const u = et % 3, px = u < 1.2 ? mx - 150 + u * 70 : null;
        if (px !== null) dot(px, my, PR, C.blue, 'rgba(77,141,255,0.7)'); else if (u < 1.7) { const k = (u - 1.2) / 0.5; dot(lerpP(mx - 66, mx, k * k), my, PR * (1 - k * 0.75), C.blue, 'rgba(77,141,255,0.7)'); }
      }
      text('enter  start', 120, VH - 90, 14, C.text, 'left', 500, 1);
      buttons.push({ x: 0, y: 0, w: VW, h: VH, fn: endIntro });
    }
    if (state === 'paused') {
      overlay();
      text('paused', 120, 200, 30, C.text, 'left', 600, 2);
      menuList(pauseItems(), 156, 270, pauseSel);
      nowPlayingLine(120, VH - 50);
    }
    if (state === 'complete') {
      overlay(0.72);
      text('cleared.', 120, 220, 40, C.green, 'left', 600, 2);
      text(`${levelDeaths} death${levelDeaths === 1 ? '' : 's'}    ${fmtTime(levelTime)}`, 122, 275, 18, C.text, 'left', 400, 1);
      const b = save.best[levelIndex];
      if (b) text(`best  ${b.deaths} deaths · ${fmtTime(b.time)}`, 122, 305, 13, C.dim, 'left', 400, 1);
      menuList([
        [levelIndex + 1 >= N() ? 'finish' : 'next level', nextLevel],
        ['replay', () => loadLevel(levelIndex)],
        ['levels', () => { selSel = levelIndex; state = 'select'; }],
      ], 158, 380, 0);
    }
  }

  function drawWon() {
    menuBackdrop(); overlay(0.6);
    text('that was all of them.', 120, 240, 36, C.text, 'left', 600, 2);
    text(`${save.totalDeaths} deaths, all told.`, 122, 300, 18, C.red, 'left', 400, 1);
    text('you could try it again with fewer.', 122, 335, 15, C.dim, 'left', 400, 1);
    menuList([['back to title', () => { state = 'title'; }]], 158, 420, 0);
  }

  function draw() {
    buttons = [];
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#060607'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offX, dpr * offY);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, VW, VH); ctx.clip();
    if (state === 'title') drawTitle();
    else if (state === 'select') drawSelect();
    else if (state === 'credits') drawCredits();
    else if (state === 'tutorial') drawTutorial();
    else if (state === 'settings') drawSettings();
    else if (state === 'won') drawWon();
    else drawPlay();
    ctx.restore();
    if (Q.has('log')) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#ff0'; ctx.font = '14px monospace'; ctx.textAlign = 'left'; ctx.fillText(`audio=${ac && ac.state} track=${trackSrc ? TRACKS[trackIdx].title : '-'} sfx=${Object.keys(buffers).length} err=${window.__aerr || ''}`, 60, 20); }
  }

  // ---------- loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    update(dt); draw();
    requestAnimationFrame(frame);
  }
  // test hooks: ?level=N jumps into a level, ?screen=select|credits|won, ?t=seconds advances the clock, ?hold=KeyD holds keys, ?mute=1
  applySettings();
  initAudio();
  if (Q.get('level')) { loadLevel(Math.max(0, Math.min(N() - 1, Number(Q.get('level')) - 1))); banner = Number(Q.get('banner') ?? 2.4); }
  if (Q.get('screen')) state = Q.get('screen');
  if (Q.get('tut')) tutPage = Number(Q.get('tut'));
  if (Q.get('hold')) Q.get('hold').split(',').forEach(k => keys.add(k));
  window.__game = { get state() { return state; }, get player() { return player; }, get deaths() { return levelDeaths; }, get track() { return trackSrc ? TRACKS[trackIdx].title : null; }, get sfxLoaded() { return Object.keys(buffers).length; }, loadLevel };
  if (Q.has('log')) setInterval(() => console.log(`state=${state} track=${window.__game.track} sfx=${Object.keys(buffers).length} audio=${ac && ac.state} deaths=${levelDeaths} p=${player.x.toFixed(0)},${player.y.toFixed(0)}`), 1000);
  requestAnimationFrame(frame);
})();
