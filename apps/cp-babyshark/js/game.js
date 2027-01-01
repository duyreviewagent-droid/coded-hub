'use strict';
// Baby-Shark Adventure: the game itself (menus, play, dialogs, boss, shop, saving).
const cv = document.getElementById('game'), c = cv.getContext('2d');
const $ = id => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const H = 720;
let W = 1280, SCALE = 1, DPR = 1, vignette = null;
const dk = document.createElement('canvas'), dkc = dk.getContext('2d');
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(innerWidth * DPR); cv.height = Math.round(innerHeight * DPR);
  SCALE = cv.height / H; W = cv.width / SCALE;
  dk.width = Math.ceil(cv.width / 2); dk.height = Math.ceil(cv.height / 2);
  vignette = null;
}
addEventListener('resize', resize); resize();

// ---------- save ----------
const SAVE_KEY = 'bsa.save';
function defaults() { return { coins: 0, owned: ['classic'], skin: 'classic', unlocked: 1, stars: Array(16).fill(0), sing: false, music: 60, sfx: 85, rushBest: 0, cheered: 0, won: false, won2: false }; }
function loadSave() { try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s) { const o = Object.assign(defaults(), s); while (o.stars.length < 16) o.stars.push(0); return o; } } catch (e) { } return defaults(); }
let save = loadSave();
function store(flash) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { } if (flash) { $('saved').classList.add('on'); setTimeout(() => $('saved').classList.remove('on'), 1400); } }
setInterval(() => store(true), 30000);
SND.setVolumes(save.music / 100, save.sfx / 100);
const skinOf = id => ART.SKINS.find(s => s.id === id) || ART.SKINS[0];

// ---------- input ----------
const keys = new Set();
let spaceLock = false, mouse = { x: 0, y: 0, down: false };
const isKey = (...k) => k.some(x => keys.has(x));
addEventListener('keydown', e => {
  SND.init();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  const fresh = !keys.has(e.code); keys.add(e.code);
  if (!fresh) return;
  if (D && mode === 'play' && (e.code === 'Enter' || e.code === 'NumpadEnter')) { advance(); return; }
  if (mode === 'play') {
    if (e.code === 'Escape' || e.code === 'KeyP') pauseGame();
    if (e.code === 'KeyE' || e.code === 'KeyK') trySing();
  } else if (mode === 'pause') { if (e.code === 'Escape' || e.code === 'KeyP') resumeGame(); }
  else if (mode === 'title') { if (e.code === 'Enter' || e.code === 'Space') openMap(); }
  else if (mode === 'complete') { if (e.code === 'Enter') ($('bNext').style.display !== 'none' ? $('bNext') : $('bToMap')).click(); }
  else if (['map', 'shop', 'how', 'settings'].includes(mode) && e.code === 'Escape') back();
});
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'Space') spaceLock = false; });
addEventListener('blur', () => { keys.clear(); mouse.down = false; if (mode === 'play') pauseGame(); });
cv.addEventListener('mousedown', e => { SND.init(); mouse.down = true; mouseMove(e); });
addEventListener('mouseup', () => mouse.down = false);
addEventListener('mousemove', mouseMove);
function mouseMove(e) { mouse.x = e.clientX * DPR / SCALE; mouse.y = e.clientY * DPR / SCALE; }
document.addEventListener('pointerdown', () => SND.init(), { capture: true });

// ---------- menus ----------
let mode = 'title', prevMode = 'title';
const screens = ['title', 'map', 'shop', 'how', 'settings', 'pause', 'complete'];
function show(name) {
  for (const s of screens) $(s).classList.toggle('on', s === name);
  $('topbar').style.display = ['map', 'title'].includes(name) ? 'block' : 'none';
  $('coinTop').textContent = save.coins;
}
function setMode(m) { prevMode = mode; mode = m; show(m); }
function click() { SND.init(); SND.sfx('click'); }
function back() { click(); if (mode === 'map') goTitle(); else if (prevMode === 'map' || mode === 'shop' && prevMode !== 'title') openMap(); else goTitle(); }
function goTitle() { mode = 'title'; show('title'); SND.play('title'); menuScene(0); }
function openMap() { click(); mode = 'map'; show('map'); buildMap(); SND.play('title'); if (!MS || MS.theme !== 'reef') menuScene(0); }

$('bPlay').onclick = openMap;
$('bSkins').onclick = () => { click(); openShop('title'); };
$('bMapSkins').onclick = () => { click(); openShop('map'); };
$('bHow').onclick = () => { click(); prevMode = 'title'; mode = 'how'; show('how'); };
$('bHowBack').onclick = () => { click(); goTitle(); };
$('bSet').onclick = () => { click(); mode = 'settings'; show('settings'); $('volM').value = save.music; $('volS').value = save.sfx; };
$('bSetBack').onclick = () => { click(); store(); goTitle(); };
$('volM').oninput = e => { save.music = +e.target.value; SND.setVolumes(save.music / 100, save.sfx / 100); };
$('volS').oninput = e => { save.sfx = +e.target.value; SND.setVolumes(save.music / 100, save.sfx / 100); SND.sfx('coin'); };
$('bReset').onclick = () => { if (confirm('Start the whole adventure over? Your coins and skins will be reset.')) { save = defaults(); store(); goTitle(); } };
$('bMapBack').onclick = () => { click(); goTitle(); };
$('bShopBack').onclick = () => { click(); shopFrom === 'map' ? openMap() : goTitle(); };
$('bResume').onclick = () => { click(); resumeGame(); };
$('bRestart').onclick = () => { click(); startLevel(G.index); };
$('bQuit').onclick = () => { click(); G = null; openMap(); };
$('bAgain').onclick = () => { click(); startLevel(lastPlayed); };
$('bToMap').onclick = () => { click(); G = null; openMap(); };
$('bNext').onclick = () => { click(); startLevel(lastPlayed + 1); };
$('dialog').onclick = () => { advance(); };

function buildMap() {
  const box = $('levels'); box.innerHTML = '';
  const cards = [...WORLD.SPECS.map((s, i) => ({ s, i })), { s: WORLD.RUSH, i: 'rush' }];
  for (const { s, i } of cards) {
    const locked = i === 'rush' ? save.unlocked < 2 : i >= save.unlocked;
    const d = document.createElement('div'); d.className = 'card' + (locked ? ' locked' : '') + (i === 'rush' ? ' rush' : '') + (i !== 'rush' && i >= 6 ? ' part2' : '');
    const cn = document.createElement('canvas'); cn.width = 300; cn.height = 272; d.appendChild(cn);
    drawCard(cn, i);
    const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = s.name; d.appendChild(nm);
    if (i !== 'rush') {
      const n = document.createElement('div'); n.className = 'num'; n.textContent = i + 1; d.appendChild(n);
      const st = document.createElement('div'); st.className = 'stars'; st.textContent = '⭐'.repeat(save.stars[i]) + '☆'.repeat(3 - save.stars[i]); d.appendChild(st);
    } else if (save.rushBest) { const st = document.createElement('div'); st.className = 'stars'; st.style.fontSize = '17px'; st.textContent = '🏆 ' + save.rushBest; d.appendChild(st); }
    d.onclick = () => { if (locked) { SND.sfx('nope'); return; } click(); startLevel(i); };
    box.appendChild(d);
  }
}
function drawCard(cn, i) {
  const x = cn.getContext('2d'), spec = i === 'rush' ? WORLD.RUSH : WORLD.SPECS[i], th = WORLD.THEMES[spec.theme];
  x.scale(cn.width / 420, cn.height / 380);
  const g = x.createLinearGradient(0, 0, 0, 380); g.addColorStop(0, th.top); g.addColorStop(1, th.bot); x.fillStyle = g; x.fillRect(0, 0, 420, 380);
  x.fillStyle = th.far; x.globalAlpha = 0.6; x.beginPath(); x.moveTo(0, 380); for (let k = 0; k <= 420; k += 20) x.lineTo(k, 250 - 30 * Math.sin(k * 0.02 + i)); x.lineTo(420, 380); x.fill(); x.globalAlpha = 1;
  x.fillStyle = th.sand; x.beginPath(); x.moveTo(0, 380); for (let k = 0; k <= 420; k += 20) x.lineTo(k, 320 - 12 * Math.sin(k * 0.015 + i * 2)); x.lineTo(420, 380); x.fill();
  const t = 1.3;
  if (i === 'rush') { for (let k = 0; k < 9; k++) ART.coin(x, 60 + k * 40, 120 + Math.sin(k) * 40, 16, k); ART.shark(x, { x: 210, y: 220, s: 60, face: 1, t, skin: skinOf(save.skin) }); return; }
  const who = spec.friends[0].who;
  if (spec.theme === 'cave' || spec.theme === 'deep') { x.fillStyle = 'rgba(5,8,30,0.4)'; x.fillRect(0, 0, 420, 380); }
  if (spec.boss) ART.shark(x, { x: 230, y: 180, s: 90, face: -1, t, skin: ART.FAMILY[spec.boss.who], mood: 'grumpy' });
  else drawWho(x, who, 210, 190, 1.4, t, 1);
}

// Draws a character by name (friends, family, narrator)
function drawWho(x, who, px, py, k, t, face = 1, mood) {
  if (ART.FAMILY[who]) return ART.shark(x, { x: px, y: py, s: 55 * k * (who === 'daddy' || who === 'grandpa' ? 1.05 : 1), face, t, skin: ART.FAMILY[who], mood, mouth: mood === 'talk' ? 'sing' : undefined });
  switch (who) {
    case 'baby': return ART.shark(x, { x: px, y: py, s: 52 * k, face, t, skin: skinOf(save.skin), mouth: mood === 'talk' ? 'sing' : undefined });
    case 'turtle': return ART.turtle(x, px - 20 * k, py, 62 * k, t);
    case 'crab': return ART.crab(x, px, py + 10 * k, 58 * k, t);
    case 'octopus': return ART.octopus(x, px, py - 10 * k, 70 * k, t);
    case 'puffer': return ART.puffer(x, px, py + 15 * k, 58 * k, t);
    case 'seahorse': return ART.seahorse(x, px, py - 10 * k, 62 * k, t);
    case 'fish': return ART.fish(x, px, py, 45 * k, '#ff9f43', face, t);
    case 'narrator': return ART.pearl(x, px, py, 34 * k, t);
    case 'captain': return ART.shark(x, { x: px, y: py, s: 58 * k, face, t, skin: ART.FAMILY.boss, mouth: mood === 'talk' ? 'sing' : undefined });
    case 'dolly': return ART.dolphin(x, px, py, 48 * k, t, face);
    case 'wally': return ART.whale(x, px, py, 95 * k, t, face);
    case 'penny': return ART.penguin(x, px, py, 50 * k, t, face);
  }
}

let shopFrom = 'title', shopSel = null;
function openShop(from) { shopFrom = from; prevMode = mode; mode = 'shop'; show('shop'); SND.play('shop'); buildShop(); }
function buildShop() {
  $('coinShop').textContent = save.coins;
  const box = $('skins'); box.innerHTML = '';
  shopSel = shopSel || save.skin;
  for (const sk of ART.SKINS) {
    const owned = save.owned.includes(sk.id), on = save.skin === sk.id;
    const d = document.createElement('div'); d.className = 'skin' + (owned ? ' owned' : '') + (on ? ' on' : '') + (!owned && save.coins < sk.price ? ' poor' : '');
    const cn = document.createElement('canvas'); cn.width = 224; cn.height = 168; d.appendChild(cn);
    ART.shark(cn.getContext('2d'), { x: 118, y: 92, s: 52, face: 1, t: 0.5, skin: sk });
    d.insertAdjacentHTML('beforeend', `<div class="sn">${sk.name}</div><div class="pr">${on ? 'Wearing' : owned ? 'Wear' : '<span class="coinico ci"></span>' + sk.price}</div>`);
    d.onmouseenter = () => { shopSel = sk.id; };
    d.onclick = () => {
      shopSel = sk.id;
      if (owned) { save.skin = sk.id; SND.sfx('click'); }
      else if (save.coins >= sk.price) { save.coins -= sk.price; save.owned.push(sk.id); save.skin = sk.id; SND.sfx('buy'); burst(W / 2, 200, 30, 'confetti'); }
      else { SND.sfx('nope'); d.animate([{ transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(0)' }], { duration: 250 }); return; }
      store(); buildShop();
    };
    box.appendChild(d);
  }
}
function drawShopPreview(t) {
  const cn = $('bigSkin'), x = cn.getContext('2d');
  x.clearRect(0, 0, 600, 400);
  const sk = skinOf(shopSel || save.skin);
  const g = x.createRadialGradient(300, 210, 20, 300, 210, 260); g.addColorStop(0, 'rgba(255,255,255,0.25)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 600, 400);
  ART.shark(x, { x: 300, y: 215 + Math.sin(t * 2) * 10, s: 120, face: 1, t, skin: sk, tilt: Math.sin(t * 2 + 1) * 0.05, blink: (t % 3.5) < 0.12 });
  const owned = save.owned.includes(sk.id);
  $('skinName').textContent = sk.name + (owned ? '' : ` (${sk.price} coins)`);
}

// ---------- dialog ----------
// Characters talk while you keep swimming. Lines move on by themselves (ENTER or a click hurries them along).
let D = null;
const DQ = [];
function say(lines, onDone) { DQ.push({ lines, onDone }); if (!D) nextSay(); }
function nextSay() {
  const n = DQ.shift();
  if (!n) { D = null; $('dialog').classList.remove('on'); return; }
  D = { lines: n.lines, i: 0, shown: 0, onDone: n.onDone, tick: 0 };
  $('dialog').classList.remove('on'); void $('dialog').offsetWidth; $('dialog').classList.add('on');
  showLine();
}
function clearSay() { DQ.length = 0; D = null; $('dialog').classList.remove('on'); }
function showLine() { const [who, text] = D.lines[D.i]; $('dWho').textContent = WORLD.NAMES[who] || who; $('dTxt').textContent = ''; D.shown = 0; D.text = text; D.who = who; D.wait = 0; }
function advance() {
  if (!D) return;
  if (D.shown < D.text.length) { D.shown = D.text.length; $('dTxt').textContent = D.text; return; }
  D.i++;
  if (D.i >= D.lines.length) { const f = D.onDone; D = null; if (f) f(); if (!D) nextSay(); }
  else showLine();
}
function updateDialog(dt) {
  if (!D) return;
  if (D.shown < D.text.length) {
    const before = Math.floor(D.shown);
    D.shown = Math.min(D.text.length, D.shown + dt * 40);
    const now = Math.floor(D.shown);
    if (now !== before) { $('dTxt').textContent = D.text.slice(0, now); D.tick += now - before; if (D.tick >= 3) { D.tick = 0; SND.sfx('talk', WORLD.PITCH[D.who] || 70); } }
  } else {
    D.wait += dt;
    const hold = Q.has('auto') ? 0.4 : 1.6 + D.text.length * 0.035;
    $('dNext').style.width = Math.min(100, D.wait / hold * 100) + '%';
    if (D.wait > hold) { advance(); if (!D) return; }
  }
  if (D.shown < D.text.length) $('dNext').style.width = '0%';
  const p = $('portrait'), x = p.getContext('2d');
  x.clearRect(0, 0, 300, 300);
  const talking = D.shown < D.text.length;
  const B = G && G.boss, bossHappy = B && B.state === 'defeated' && B.happy;
  if (D.who === 'boss' || D.who === 'sulk') ART.shark(x, { x: 150, y: 165, s: 85, face: -1, t: performance.now() / 1000, skin: ART.FAMILY[D.who], mood: bossHappy ? 'happy' : 'grumpy', mouth: talking ? 'sing' : undefined });
  else drawWho(x, D.who, 150, 170, 1.75, performance.now() / 1000, 1, talking ? 'talk' : undefined);
}

// ---------- the play session ----------
let G = null, lastPlayed = 0;
const PS = 36; // baby shark size
function startLevel(i) {
  lastPlayed = i; END = null;
  clearSay();
  const L = WORLD.build(i);
  G = {
    index: i, L, t: 0, camX: 0, shake: 0,
    P: { x: 140, y: 340, vx: 0, vy: 0, face: 1, hp: 5, max: 5, inv: 0, cd: 0, meter: save.sing ? 0.5 : 0, singT: 0, open: 0, blinkT: 2 },
    bubbles: [], parts: [], texts: [], clouds: [],
    got: 0, freed: 0, cheered: 0, hits: 0, check: { x: 140, y: 340 }, oops: 0, boss: null, lock: false, pearl: null, rushT: 60, ended: false, hint: null,
  };
  mode = 'play'; show(null); $('topbar').style.display = 'none';
  SND.play(L.spec.song);
  MS = null;
  const intro = L.spec.intro;
  if (intro.length) say(intro, () => { if (L.spec.rush) setHint('Grab as many coins as you can in 60 seconds!', 3); });
  else if (L.spec.rush) setHint('Grab as many coins as you can in 60 seconds!', 3);
}
function setHint(text, t) { G.hint = { text, t }; $('hint').textContent = text; $('hint').style.display = 'block'; }
function pauseGame() { if (!G) return; mode = 'pause'; show('pause'); }
function resumeGame() { mode = 'play'; show(null); }

function text(x, y, str, col = '#fff', size = 30) { G.texts.push({ x, y, str, col, size, t: 0 }); }
function burst(x, y, n, kind, col) {
  const arr = G ? G.parts : menuParts;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 220;
    arr.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (kind === 'confetti' ? 120 : 0), life: 0.6 + Math.random() * 0.8, t: 0, kind, r: kind === 'bub' ? 3 + Math.random() * 7 : 4 + Math.random() * 6, col: col || ['#ffd23a', '#ff6b9d', '#6fe3ff', '#7eea7e', '#b28dff'][Math.floor(Math.random() * 5)], rot: Math.random() * 6 });
  }
}

const HAPPY = ['Yay! I feel better!', 'Thank you, Baby Shark!', "Let's be friends!", 'Doo doo doo!', "I'm happy now!", 'Wheee!', 'Bubbles are fun!'];
const GRUMP = ['Grrr!', 'Hmph!', 'Go away!', 'Grumble grumble!', 'No fun allowed!'];
const OUCH = ['Ouch!', 'Oopsie!', 'Bonk!'];
const pick = a => a[Math.floor(Math.random() * a.length)];
const dist = (a, b, x, y) => Math.hypot(a - x, b - y);

function hurt(fromX, word) {
  const P = G.P;
  if (P.inv > 0 || G.oops > 0 || Q.has('god')) return;
  P.hp--; P.inv = 1.6; G.hits++;
  P.vx = Math.sign(P.x - fromX || 1) * 420; P.vy = -120;
  G.shake = 0.35; SND.sfx('hurt');
  text(P.x, P.y - 50, word || pick(OUCH), '#ff6b9d', 34);
  burst(P.x, P.y, 10, 'star');
  if (P.hp <= 0) { G.oops = 2.2; SND.sfx('oops'); }
}

function trySing() {
  const P = G.P;
  if (!save.sing) { setHint('Meet Grandma Shark to learn how to sing!', 2.5); return; }
  if (P.meter < 1) { SND.sfx('nope'); setHint('Your music meter is not full yet. Keep swimming!', 2); return; }
  P.meter = 0; P.singT = 2.6; SND.sfx('sing');
  text(P.x, P.y - 60, 'Doo doo doo!', '#ffd23a', 36);
  for (const e of G.L.enemies) if (!e.gone && isMean(e) && Math.abs(e.x - P.x) < W) { e.state = 'dance'; e.st = 4.5; }
  for (const cl of G.clouds) { cl.pop = true; }
  if (G.boss && G.boss.state !== 'defeated' && G.boss.state !== 'enter') { G.boss.state = 'dance'; G.boss.st = 3.5; }
}
const isMean = e => ['patrol', 'chase', 'wind', 'dash', 'rest'].includes(e.state);

function shoot() {
  const P = G.P;
  P.cd = 0.3; P.open = 0.2;
  G.bubbles.push({ x: P.x + P.face * 40, y: P.y + 8, vx: P.face * 650 + P.vx * 0.3, vy: P.vy * 0.2, life: 1.15, r: 15, t: 0 });
  SND.sfx('bubble');
}

function update(dt) {
  if (mode !== 'play' || !G) return;
  const L = G.L, P = G.P;
  G.t += dt;
  updateDialog(dt);
  if (!G || mode !== 'play') return;
  if (G.hint) { G.hint.t -= dt; if (G.hint.t <= 0) { G.hint = null; $('hint').style.display = 'none'; } }
  // animations keep going during dialog
  for (const f of L.friends) f.t += dt;

  // ---- player ----
  if (G.oops > 0) {
    G.oops -= dt; P.vx *= 0.9; P.vy = -40;
    P.y = Math.max(L.ceil(P.x) + 40, P.y + P.vy * dt);
    if (G.oops <= 0) {
      P.x = G.check.x; P.y = G.check.y; P.vx = P.vy = 0; P.hp = P.max; P.inv = 2;
      for (const e of L.enemies) if (Math.abs(e.x - P.x) < 600 && isMean(e)) { e.x = e.hx; e.y = e.hy; e.state = 'patrol'; }
      G.clouds.length = 0;
      text(P.x, P.y - 60, "Let's try again!", '#fff', 32);
      SND.sfx('splash');
    }
  } else {
    let ax = 0, ay = 0;
    if (isKey('ArrowLeft', 'KeyA')) ax -= 1;
    if (isKey('ArrowRight', 'KeyD')) ax += 1;
    if (isKey('ArrowUp', 'KeyW')) ay -= 1;
    if (isKey('ArrowDown', 'KeyS')) ay += 1;
    if (Q.has('auto')) [ax, ay] = autoPilot();
    if (mouse.down && !ax && !ay) {
      const mx = mouse.x + G.camX, my = mouse.y, dx = mx - P.x, dy = my - P.y, d = Math.hypot(dx, dy);
      if (d > 30) { ax = dx / d; ay = dy / d; }
    }
    const m = Math.hypot(ax, ay); if (m > 1) { ax /= m; ay /= m; }
    P.vx += ax * 1700 * dt; P.vy += ay * 1700 * dt;
    const drag = L.th.slip ? 1.3 : 3.2;
    P.vx -= P.vx * Math.min(1, drag * dt); P.vy -= P.vy * Math.min(1, drag * dt);
    for (const v of L.vents) if (v.push && Math.abs(v.x - P.x) < 50 && P.y < v.y && P.y > v.y - 560) { P.vy -= 1500 * dt; if (Math.random() < dt * 6) G.parts.push({ x: P.x, y: P.y + 20, vx: 0, vy: -120, life: 1, t: 0, kind: 'bub', r: 4 }); }
    const sp = Math.hypot(P.vx, P.vy); if (sp > 340) { P.vx *= 340 / sp; P.vy *= 340 / sp; }
    if (Math.abs(ax) > 0.1) P.face = Math.sign(ax);
    if (!ax && !ay) P.vy += Math.sin(G.t * 2) * 10 * dt;
    P.x += P.vx * dt; P.y += P.vy * dt;
    const minX = G.lock ? G.lockX + 50 : 40, maxX = L.spec.rush ? 1e12 : L.len - 40;
    if (P.x < minX) { P.x = minX; P.vx = 0; } if (P.x > maxX) { P.x = maxX; P.vx = 0; }
    const top = L.ceil(P.x) + 34, bot = L.floor(P.x) - 30;
    if (P.y < top) { P.y = top; P.vy = Math.max(0, P.vy); } if (P.y > bot) { P.y = bot; P.vy = Math.min(0, P.vy); }
    P.cd -= dt;
    const fire = isKey('Space', 'KeyJ', 'KeyF') && !spaceLock || Q.has('auto') && G.autoFire;
    if (fire && P.cd <= 0) shoot();
    if (save.sing && P.meter < 1) { P.meter = Math.min(1, P.meter + dt / 14); if (P.meter >= 1) { SND.sfx('checkpoint'); text(P.x, P.y - 60, 'Press E to sing!', '#ffd23a', 28); } }
    if (Q.has('auto') && P.meter >= 1 && L.enemies.some(e => isMean(e) && Math.abs(e.x - P.x) < 400)) trySing();
  }
  P.inv -= dt; P.singT -= dt; P.open -= dt; P.blinkT -= dt; if (P.blinkT < -0.12) P.blinkT = 2 + Math.random() * 3;
  if (Math.random() < dt * 2.5) G.parts.push({ x: P.x - P.face * 40, y: P.y, vx: -P.face * 20, vy: -40, life: 1.5, t: 0, kind: 'bub', r: 2 + Math.random() * 4 });
  if (P.singT > 0 && Math.random() < dt * 8) G.parts.push({ x: P.x + (Math.random() - 0.5) * 60, y: P.y - 30, vx: (Math.random() - 0.5) * 60, vy: -80, life: 1.4, t: 0, kind: 'note', r: 14, col: pick(['#ffd23a', '#ff6b9d', '#6fe3ff', '#ffffff']) });

  // ---- camera ----
  if (L.arena && !G.lock && P.x > L.arena) startBoss();
  let target = P.x - W * 0.38 + P.face * 50;
  if (G.lock) target = G.lockX;
  G.camX += (target - G.camX) * Math.min(1, dt * (G.lock ? 2 : 4));
  if (!L.spec.rush) G.camX = Math.max(0, Math.min(L.len - W, G.camX)); else G.camX = Math.max(0, G.camX);
  G.shake = Math.max(0, G.shake - dt);

  // ---- bubbles ----
  for (const b of G.bubbles) {
    b.t += dt; b.life -= dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= Math.pow(0.35, dt); b.vy -= 40 * dt;
    if (b.y < L.ceil(b.x) + 20 || b.y > L.floor(b.x) - 10) b.life = 0;
    for (const e of L.enemies) {
      if (b.life <= 0 || e.gone || !(isMean(e) || e.state === 'dance')) continue;
      if (dist(b.x, b.y, e.x, e.y) < e.s * 0.8 + b.r) { b.life = 0; bubbleHit(e); }
    }
    for (const n of L.nets) if (!n.freed && b.life > 0 && dist(b.x, b.y, n.x, n.y) < 55) { b.life = 0; freeNet(n); }
    for (const cl of G.clouds) if (!cl.pop && b.life > 0 && dist(b.x, b.y, cl.x, cl.y) < cl.r + b.r) { b.life = 0; cl.pop = true; }
    const B = G.boss;
    if (B && b.life > 0 && !['enter', 'defeated'].includes(B.state) && dist(b.x, b.y, B.x, B.y) < B.s * 0.85) { b.life = 0; bossHit(B); }
    if (b.life <= 0) { SND.sfx('pop'); burst(b.x, b.y, 6, 'bub'); }
  }
  G.bubbles = G.bubbles.filter(b => b.life > 0);

  // ---- enemies ----
  const spd = 0.85 + Math.min(10, typeof G.index === 'number' ? G.index : 2) * 0.04;
  for (const e of L.enemies) {
    if (e.gone || Math.abs(e.x - P.x) > W + 400 && e.state !== 'happy') continue;
    updateEnemy(e, dt, spd);
  }
  if (G.boss) updateBoss(G.boss, dt);
  for (const cl of G.clouds) {
    cl.t += dt; cl.x += cl.vx * dt; cl.y += cl.vy * dt; cl.life -= dt;
    if (cl.pop) { cl.life = 0; burst(cl.x, cl.y, 14, 'confetti'); SND.sfx('pop'); continue; }
    if (dist(cl.x, cl.y, P.x, P.y) < cl.r + 22) { cl.pop = true; hurt(cl.x, 'Bleh!'); }
  }
  G.clouds = G.clouds.filter(cl => cl.life > 0);

  // ---- hazards ----
  for (const u of L.urchins) if (Math.abs(u.x - P.x) < 80 && dist(u.x, u.y - 14, P.x, P.y) < 46) hurt(u.x);
  for (const j of L.jellies) { j.y = j.y0 + Math.sin(G.t * 1.1 + j.ph) * 70; if (Math.abs(j.x - P.x) < 80 && dist(j.x, j.y, P.x, P.y) < 44) hurt(j.x, 'Tickle!'); }

  // ---- nets, hearts, coins ----
  for (const n of L.nets) {
    n.t += dt;
    if (!n.freed && dist(n.x, n.y, P.x, P.y) < 60) freeNet(n);
    if (n.freed) { n.fx += 160 * dt * n.dir; n.fy -= 60 * dt; n.ft += dt; }
  }
  for (const h of L.hearts) if (!h.taken && dist(h.x, h.y, P.x, P.y) < 46) { h.taken = true; P.hp = Math.min(P.max, P.hp + 1); SND.sfx('heart'); text(h.x, h.y - 30, '+1 ❤', '#ff6b9d'); burst(h.x, h.y, 12, 'heart'); }
  for (const co of L.coins) {
    if (co.taken) continue;
    co.t += dt;
    if (co.drop) { co.drop -= dt; co.x += co.vx * dt; co.y += co.vy * dt; co.vx *= 0.96; co.vy += 120 * dt; co.y = Math.min(co.y, L.floor(co.x) - 16); if (co.drop <= 0) co.drop = 0; }
    if (Math.abs(co.x - P.x) > 200) continue;
    const d = dist(co.x, co.y, P.x, P.y);
    if (d < 115 && !co.drop) co.mag = true;
    if (co.mag) { const k = Math.min(1, dt * 9); co.x += (P.x - co.x) * k; co.y += (P.y - co.y) * k; }
    if (d < 32) {
      co.taken = true; save.coins += co.v; G.got += co.v;
      SND.sfx(co.v > 1 ? 'gem' : 'coin');
      burst(co.x, co.y, co.v > 1 ? 12 : 4, 'spark', co.v > 1 ? '#6fe3ff' : '#ffd23a');
      if (co.v > 1) text(co.x, co.y - 30, '+' + co.v, '#6fe3ff');
    }
  }
  // ---- friends & checkpoints ----
  for (const f of L.friends) {
    if (!f.met && Math.abs(f.x - P.x) < 190) {
      f.met = true; G.check = { x: f.x, y: 330 };
      SND.sfx('checkpoint');
      say(f.lines.map(l => [f.who, l]), () => {
        if (f.unlock === 'sing' && !save.sing) { save.sing = true; P.meter = 1; store(); setHint('Press E to sing! 🎵', 4); }
        if (f.who === 'daddy' && G.index === 0) setHint('Press SPACE to blow bubbles!', 4);
      });
    }
  }
  for (const cp of L.checkpoints) if (!cp.on && P.x > cp.x) { cp.on = true; G.check = { x: cp.x, y: 330 }; SND.sfx('checkpoint'); text(cp.x, cp.y - 150, 'Checkpoint!', '#7eea7e'); burst(cp.x, cp.y - 120, 16, 'confetti'); }

  // ---- pearl / end ----
  if (G.pearl) {
    const p = G.pearl; p.t += dt; p.y += (p.ty - p.y) * Math.min(1, dt * 2);
    if (!p.taken && dist(p.x, p.y, P.x, P.y) < 60) {
      p.taken = true; SND.sfx('win'); burst(p.x, p.y, 40, 'confetti');
      say(G.L.spec.boss.got, startEnding);
    }
  }
  if (!L.spec.rush && !L.spec.boss && P.x > L.len - 150 && !G.ended) finishLevel();
  if (L.spec.rush) {
    G.rushT -= dt;
    if (L.genX < P.x + 2600) WORLD.extendRush(L, L.genX + 1600);
    if (Math.random() < dt) { const cut = G.camX - 900; L.coins = L.coins.filter(co => co.x > cut || !co.taken && co.x > cut - 2000); L.deco = L.deco.filter(d => d.x > cut - 400 || d.type === 'sign'); L.enemies = L.enemies.filter(e => e.x > cut || e.state === 'happy'); }
    if (G.rushT <= 0 && !G.ended) finishLevel();
  }
  updateParts(dt);
}

function updateParts(dt) {
  for (const p of G.parts) {
    p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.kind === 'bub') { p.vy -= 30 * dt; p.x += Math.sin(p.t * 6 + p.r) * 20 * dt; }
    else if (p.kind === 'confetti') { p.vy += 260 * dt; p.vx *= 0.97; p.rot += dt * 8; }
    else { p.vx *= 0.92; p.vy *= 0.92; }
  }
  G.parts = G.parts.filter(p => p.t < p.life);
  for (const tx of G.texts) { tx.t += dt; tx.y -= 40 * dt; }
  G.texts = G.texts.filter(tx => tx.t < 1.6);
}

function bubbleHit(e) {
  e.hp--;
  if (e.hp > 0) { e.flash = 1; e.vx = Math.sign(e.x - G.P.x) * 300; SND.sfx('pop'); text(e.x, e.y - 50, 'Hmph! One more!', '#fff', 24); return; }
  e.state = 'bubbled'; e.st = 0; e.vx = 0; e.vy = 0; SND.sfx('trap');
}
function freeNet(n) {
  n.freed = true; n.fx = n.x; n.fy = n.y; n.ft = 0; n.dir = Math.random() < 0.5 ? -1 : 1;
  G.freed++; SND.sfx('free');
  text(n.x, n.y - 60, 'Thank you!', '#7eea7e', 30);
  burst(n.x, n.y, 16, 'heart');
  for (let i = 0; i < 4; i++) dropCoin(n.x, n.y);
}
function dropCoin(x, y) {
  const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, sp = 150 + Math.random() * 150;
  G.L.coins.push({ x, y, v: 1, taken: false, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drop: 0.45, mag: false, t: 0 });
}

function updateEnemy(e, dt, spd) {
  const P = G.P;
  e.t += dt; e.st += dt; e.flash = Math.max(0, e.flash - dt * 3);
  const dx = P.x - e.x, dy = P.y - e.y, d = Math.hypot(dx, dy);
  const L = G.L;
  const toward = (tx, ty, v, k = 2.5) => {
    const ddx = tx - e.x, ddy = ty - e.y, dd = Math.hypot(ddx, ddy) || 1;
    e.vx += ((ddx / dd) * v - e.vx) * Math.min(1, dt * k); e.vy += ((ddy / dd) * v - e.vy) * Math.min(1, dt * k);
  };
  const mean = isMean(e);
  switch (e.state) {
    case 'patrol':
      toward(e.hx + Math.sin(e.t * 0.5) * 200, e.hy + Math.sin(e.t * 0.9) * 60, 80 * spd);
      e.cool -= dt;
      if (d < (e.type === 'speedy' ? 470 : 380) && G.oops <= 0) {
        if (e.type === 'speedy') { if (e.cool <= 0) { e.state = 'wind'; e.st = 0; SND.sfx('warn'); } }
        else { e.state = 'chase'; if (!e.said) { e.said = true; text(e.x, e.y - 60, pick(GRUMP), '#d0d8ff', 26); } }
      }
      break;
    case 'chase':
      toward(P.x, P.y, (e.type === 'hammer' ? 120 : 150) * spd);
      if (d > 650 || G.oops > 0) e.state = 'patrol';
      break;
    case 'wind':
      e.vx *= 0.9; e.vy *= 0.9;
      e.face = Math.sign(dx) || e.face;
      if (e.st > 0.75) { e.state = 'dash'; e.st = 0; const k = 540 * spd / (d || 1); e.vx = dx * k; e.vy = dy * k * 0.7; SND.sfx('zoom'); }
      break;
    case 'dash':
      if (e.st > 0.8) { e.state = 'rest'; e.st = 0; }
      break;
    case 'rest':
      e.vx *= 0.94; e.vy *= 0.94;
      if (e.st > 1.2) { e.state = 'patrol'; e.cool = 1.5; e.hx = e.x; e.hy = Math.max(180, Math.min(L.floor(e.x) - 100, e.y)); }
      break;
    case 'dance':
      e.vx *= 0.9; e.vy *= 0.9;
      if (e.st > 0) e.st -= 2 * dt; // st counts down while dancing
      if (e.st <= 0) { e.state = 'patrol'; e.st = 0; }
      break;
    case 'bubbled':
      e.vx = Math.sin(e.st * 6) * 20; e.vy = -70;
      if (e.st > 1.3) {
        e.state = 'happy'; e.st = 0; SND.sfx('pop'); SND.sfx('happy');
        burst(e.x, e.y, 20, 'bub'); burst(e.x, e.y, 12, 'heart');
        text(e.x, e.y - 60, pick(HAPPY), '#ffe680', 28);
        for (let i = 0; i < 3; i++) dropCoin(e.x, e.y);
        G.cheered++; save.cheered++;
        e.face = Math.sign(e.x - P.x) || 1;
      }
      break;
    case 'happy':
      e.vx += (e.face * 200 - e.vx) * Math.min(1, dt * 2); e.vy += (-30 - e.vy) * Math.min(1, dt * 2);
      if (e.st > 4) e.gone = true;
      break;
  }
  e.x += e.vx * dt; e.y += e.vy * dt;
  const top = L.ceil(e.x) + 50, bot = L.floor(e.x) - 50;
  if (e.state !== 'happy' && e.state !== 'bubbled') e.y = Math.max(top, Math.min(bot, e.y)); else e.y = Math.max(top - 20, e.y);
  if (e.state !== 'wind' && Math.abs(e.vx) > 8) e.face = Math.sign(e.vx);
  if (mean && G.oops <= 0 && d < e.s * 0.8 + 24) hurt(e.x);
}

// ---------- boss ----------
function startBoss() {
  G.lock = true; G.lockX = Math.max(G.L.arena - 200, G.L.len - W);
  const cfg = G.L.spec.boss;
  const B = { cfg, x: G.L.len + 250, y: 340, s: cfg.who === 'sulk' ? 112 : 105, hp: cfg.hp, max: cfg.hp, state: 'enter', st: 0, t: 0, face: -1, vx: 0, vy: 0, flash: 0, atk: 0, happy: false };
  G.boss = B;
  SND.sfx('grr'); G.shake = 0.6;
}
function bossHit(B) {
  B.hp--; B.flash = 1; SND.sfx('pop'); G.shake = 0.15;
  if (B.t - (B.lastTalk || -9) > 1.5 && (B.lastTalk = B.t)) text(B.x, B.y - 120, pick(['Hmph!', 'Grr!', 'Stop that!', 'Hee... I mean GRR!', 'Bubbles tickle!']), '#fff', 30);
  burst(B.x, B.y, 10, 'bub');
  if (B.hp <= 0) {
    B.state = 'defeated'; B.st = 0; B.vx = 0; B.vy = 0;
    for (const e of G.L.enemies) if (isMean(e) || e.state === 'dance') { e.state = 'bubbled'; e.st = 0; }
    G.clouds.forEach(cl => cl.pop = true);
    SND.stop(); SND.sfx('trap');
  }
}
function updateBoss(B, dt) {
  const P = G.P, cx = G.lockX + W / 2;
  B.t += dt; B.st += dt; B.flash = Math.max(0, B.flash - dt * 3);
  const toward = (tx, ty, v, k = 2) => { const dx = tx - B.x, dy = ty - B.y, d = Math.hypot(dx, dy) || 1; B.vx += (dx / d * v - B.vx) * Math.min(1, dt * k); B.vy += (dy / d * v - B.vy) * Math.min(1, dt * k); };
  switch (B.state) {
    case 'enter':
      toward(G.lockX + W - 260, 340, 220);
      if (B.x < G.lockX + W - 240) {
        B.state = 'talk'; B.vx = B.vy = 0;
        say(B.cfg.intro, () => { B.state = 'swim'; B.st = 0; SND.sfx('grr'); setHint(B.cfg.hint, 4); });
      }
      break;
    case 'talk': break;
    case 'swim':
      toward(cx + Math.cos(B.t * 0.6) * (W * 0.3), 330 + Math.sin(B.t * 1.2) * 140, 170 * B.cfg.speed);
      if (B.st > 2.6 - (1 - B.hp / B.max) * 0.8) {
        B.st = 0; B.atk++;
        const r = B.atk % 3;
        if (r === 1) { B.state = 'wind'; SND.sfx('warn'); }
        else if (r === 2) { B.state = 'puff'; }
        else if (B.hp < B.max * 0.65 && G.L.enemies.filter(e => isMean(e)).length < 2) { B.state = 'call'; }
        else { B.state = 'wind'; SND.sfx('warn'); }
      }
      break;
    case 'wind':
      B.vx *= 0.9; B.vy *= 0.9; B.face = Math.sign(P.x - B.x) || -1;
      if (B.st > 0.9) { B.state = 'dash'; B.st = 0; B.vx = B.face * 600 * B.cfg.speed; B.vy = (P.y - B.y) * 0.9; SND.sfx('zoom'); SND.sfx('grr'); }
      break;
    case 'dash':
      B.vy *= 0.97;
      if (B.st > 1.5 || B.x < G.lockX + 120 && B.vx < 0 || B.x > G.lockX + W - 120 && B.vx > 0) { B.state = 'swim'; B.st = 0; B.vx *= 0.3; }
      break;
    case 'puff':
      B.vx *= 0.9; B.vy *= 0.9; B.face = Math.sign(P.x - B.x) || -1;
      if (B.st > 0.5 && !B.puffed) {
        B.puffed = true; SND.sfx('grr');
        const n = B.hp < B.max / 2 ? 5 : 3, base = Math.atan2(P.y - B.y, P.x - B.x);
        for (let i = 0; i < n; i++) { const a = base + (i - (n - 1) / 2) * 0.32; G.clouds.push({ x: B.x + B.face * 90, y: B.y, vx: Math.cos(a) * 150, vy: Math.sin(a) * 150, r: 30, t: 0, life: 6 }); }
      }
      if (B.st > 1.3) { B.state = 'swim'; B.st = 0; B.puffed = false; }
      break;
    case 'call':
      B.vx *= 0.9; B.vy *= 0.9;
      if (B.st > 0.6 && !B.called) {
        B.called = true; text(B.x, B.y - 130, 'Gang, help me!', '#d0d8ff', 30); SND.sfx('grr');
        for (const side of [0, 1]) { const e = WORLD.makeEnemy('grump', G.lockX + (side ? W + 60 : -60), 200 + Math.random() * 300); e.state = 'chase'; G.L.enemies.push(e); }
      }
      if (B.st > 1.2) { B.state = 'swim'; B.st = 0; B.called = false; }
      break;
    case 'dance':
      B.vx *= 0.9; B.vy *= 0.9;
      if (B.st > 0) B.st -= 2 * dt; else { B.state = 'swim'; B.st = 0; }
      break;
    case 'defeated':
      B.vx *= 0.9; B.vy += ((300 - B.y) * 0.8 - B.vy) * Math.min(1, dt * 2);
      toward(cx + 120, 320, 60, 1);
      if (B.st > 1.6 && !B.talked) {
        B.talked = true; B.happy = true; SND.sfx('happy'); burst(B.x, B.y, 30, 'heart');
        say(B.cfg.sorry, () => {
          G.pearl = { x: B.x - 140, y: B.y, ty: 360, t: 0, kind: B.cfg.prize }; SND.play('party'); setHint(B.cfg.grab, 4);
          G.L.enemies.forEach(e => { if (e.state !== 'happy') { e.state = 'happy'; e.st = 0; } });
        });
      }
      break;
  }
  if (B.state !== 'enter' && B.state !== 'defeated' && B.state !== 'talk') {
    B.x = Math.max(G.lockX + 80, Math.min(G.lockX + W - 80, B.x)); B.y = Math.max(140, Math.min(G.L.floor(B.x) - 90, B.y));
  }
  B.x += B.vx * dt; B.y += B.vy * dt;
  if (Math.abs(B.vx) > 15 && B.state !== 'wind' && B.state !== 'puff') B.face = Math.sign(B.vx);
  if (!['enter', 'talk', 'dance', 'defeated'].includes(B.state) && G.oops <= 0 && dist(B.x, B.y, P.x, P.y) < B.s * 0.8 + 20) hurt(B.x, 'Bonk!');
}

// ---------- finishing ----------
function finishLevel() {
  G.ended = true; clearSay();
  const L = G.L, i = G.index;
  SND.sfx('win');
  if (L.spec.rush) {
    const best = save.rushBest; save.rushBest = Math.max(save.rushBest, G.got); store(true);
    setTimeout(() => {
      mode = 'complete'; show('complete');
      $('cTitle').textContent = "Time's Up!";
      setStars(G.got >= 150 ? 3 : G.got >= 90 ? 2 : 1);
      $('cCoins').textContent = `You grabbed ${G.got} coins!`;
      $('cFish').textContent = G.got > best ? '🏆 New best!' : `🏆 Best: ${save.rushBest}`;
      $('cGrump').textContent = `😊 Grumpy sharks cheered up: ${G.cheered}`;
      $('bNext').style.display = 'none'; $('bAgain').style.display = '';
      SND.play('title');
    }, 600);
    return;
  }
  const nets = L.nets.length, coinFrac = G.got / Math.max(1, L.totalCoins);
  let stars = 1 + (nets ? (G.freed >= nets ? 1 : 0) : (G.hits <= 2 ? 1 : 0)) + (coinFrac >= 0.8 ? 1 : 0);
  save.stars[i] = Math.max(save.stars[i], stars);
  save.unlocked = Math.max(save.unlocked, Math.min(WORLD.SPECS.length, i + 2));
  store(true);
  setTimeout(() => {
    mode = 'complete'; show('complete');
    $('cTitle').textContent = L.spec.name + ' is saved!';
    setStars(stars);
    $('cCoins').textContent = `Coins: ${G.got}` + (coinFrac >= 0.8 ? ' ⭐' : ` (get ${Math.ceil(L.totalCoins * 0.8)} for a star)`);
    $('cFish').textContent = nets ? `🐟 Fish freed: ${G.freed} / ${nets}` + (G.freed >= nets ? ' ⭐' : '') : `❤️ Bumps: ${G.hits}` + (G.hits <= 2 ? ' ⭐' : '');
    $('cGrump').textContent = `😊 Grumpy sharks cheered up: ${G.cheered}`;
    $('bNext').style.display = i < WORLD.SPECS.length - 1 ? '' : 'none'; $('bAgain').style.display = '';
    SND.play('title');
  }, 700);
}
function setStars(n) {
  const sp = $('starsBig').children;
  for (let k = 0; k < 3; k++) { sp[k].classList.remove('lit'); setTimeout(() => { if (k < n) { sp[k].classList.add('lit'); SND.sfx('coin'); } }, 300 + k * 350); }
}

// ---------- ending ----------
let END = null;
function startEnding() {
  const i = G.index, two = G.L.spec.boss.ending === 2;
  save.stars[i] = Math.max(save.stars[i], 1 + (G.hits <= 2 ? 1 : 0) + (G.got / Math.max(1, G.L.totalCoins) >= 0.8 ? 1 : 0));
  save.unlocked = Math.max(save.unlocked, Math.min(WORLD.SPECS.length, i + 2));
  const key = two ? 'won2' : 'won', bonus = two ? 300 : 250, firstWin = !save[key];
  if (firstWin) { save[key] = true; save.coins += bonus; }
  store(true);
  const L = WORLD.build(3); L.th = WORLD.THEMES.party; L.lightsOn = true;
  END = { L, t: 0, firstWin, stars: save.stars[i], two };
  clearSay();
  G = null; mode = 'ending'; show(null); $('hint').style.display = 'none';
  SND.play('party');
  setTimeout(() => {
    if (mode !== 'ending') return;
    mode = 'complete'; show('complete'); $('topbar').style.display = 'none';
    $('cTitle').textContent = two ? 'The whole ocean is singing!' : 'Coral City is happy again!';
    setStars(END.stars);
    $('cCoins').textContent = END.firstWin ? `🎁 Hero bonus: ${bonus} coins!` : 'Doo doo doo! You did it again!';
    $('cFish').textContent = two ? 'Sir Sulkalot sings with everyone now.' : "Captain Grumpfin is everyone's friend now. A new adventure is waiting!";
    $('cGrump').textContent = `😊 Sharks cheered up in total: ${save.cheered}`;
    $('bNext').style.display = two ? 'none' : ''; $('bAgain').style.display = 'none';
  }, 7000);
}

// ---------- autopilot for testing (?auto=1) ----------
function autoPilot() {
  const P = G.P, L = G.L;
  let ty = 330, ax = 1;
  const foe = L.enemies.filter(e => isMean(e) && e.x > P.x - 100 && e.x < P.x + 520).sort((a, b) => a.x - b.x)[0] || (G.boss && !['enter', 'talk', 'defeated'].includes(G.boss.state) ? G.boss : null);
  G.autoFire = !!foe;
  if (foe) { ty = foe.y; ax = foe.x > P.x + 200 ? 0.3 : foe.x > P.x ? -0.4 : 1; P.face = Math.sign(foe.x - P.x) || 1; }
  else {
    const co = L.coins.filter(c => !c.taken && c.x > P.x && c.x < P.x + 300)[0];
    if (co) ty = co.y;
    const n = L.nets.find(n => !n.freed && n.x > P.x - 50 && n.x < P.x + 400); if (n) ty = n.y;
  }
  if (G.pearl) { const dx = G.pearl.x - P.x, dy = G.pearl.y - P.y, d = Math.hypot(dx, dy) || 1; return [dx / d, dy / d]; }
  for (const u of L.urchins) if (u.x > P.x - 60 && u.x < P.x + 200) ty = Math.min(ty, u.y - 150);
  for (const j of L.jellies) if (j.x > P.x - 60 && j.x < P.x + 220 && Math.abs(j.y - ty) < 120) ty = j.y > 360 ? j.y - 160 : j.y + 160;
  for (const cl of G.clouds) if (Math.abs(cl.x - P.x) < 200 && Math.abs(cl.y - P.y) < 90) ty = cl.y > P.y ? P.y - 150 : P.y + 150;
  return [ax, Math.max(-1, Math.min(1, (ty - P.y) / 60))];
}

// ---------- menu background scene ----------
let MS = null, menuParts = [];
function menuScene(i) { MS = { L: WORLD.build(i), cam: 0, t: 0, theme: WORLD.SPECS[i].theme, fish: Array.from({ length: 9 }, (_, k) => ({ x: Math.random() * 1600, y: 140 + Math.random() * 380, col: ['#ff9f43', '#4d96ff', '#ff6b9d', '#3ccf6e', '#ffd93d'][k % 5], v: 50 + Math.random() * 60, ph: Math.random() * 6 })) }; }

// ---------- rendering ----------
function render() {
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (mode === 'ending' || (mode === 'complete' && END && !G)) return renderEnding();
  if (G && (mode === 'play' || mode === 'pause' || mode === 'complete')) return renderPlay();
  renderMenu();
}

function renderMenu() {
  if (!MS) menuScene(0);
  const dt = 1 / 60; MS.t += dt; MS.cam += 25 * dt;
  const L = MS.L, t = MS.t;
  if (MS.cam > L.len - W - 10) MS.cam = 0;
  c.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  c.translate(-MS.cam, 0);
  WORLD.drawBack(c, L, MS.cam, W, t);
  for (const d of L.deco) if (d.x > MS.cam - 300 && d.x < MS.cam + W + 300) WORLD.drawDeco(c, d, t, L);
  for (const f of MS.fish) {
    f.x += f.v * dt; if (f.x > MS.cam + W + 100) { f.x = MS.cam - 100 - Math.random() * 300; f.y = 140 + Math.random() * 380; }
    if (f.x < MS.cam - 500) f.x = MS.cam + Math.random() * W;
    ART.fish(c, f.x, f.y + Math.sin(t * 1.5 + f.ph) * 20, 18, f.col, 1, t + f.ph);
  }
  const bx = MS.cam + W * 0.5 + Math.sin(t * 0.5) * W * 0.28, by = 572 + Math.sin(t * 0.9) * 22;
  const face = Math.cos(t * 0.5) >= 0 ? 1 : -1;
  if (mode !== 'shop') {
    ART.shark(c, { x: bx, y: by, s: 62, face, t, skin: skinOf(save.skin), tilt: Math.cos(t * 0.9) * 0.15 * face, blink: (t % 4) < 0.12, swim: 9 });
    if (Math.random() < 0.15) menuParts.push({ x: bx - face * 60, y: by, vx: 0, vy: -50, life: 2, t: 0, kind: 'bub', r: 3 + Math.random() * 5 });
  }
  for (const p of menuParts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.kind === 'confetti') p.vy += 260 * dt; }
  menuParts = menuParts.filter(p => p.t < p.life);
  c.save(); c.translate(MS.cam, 0); drawParts(menuParts, t); c.restore();
  WORLD.drawFront(c, L, MS.cam, W, t);
  c.setTransform(1, 0, 0, 1, 0, 0);
  drawVignette();
  if (mode === 'shop') drawShopPreview(t);
}

function renderEnding() {
  END.t += 1 / 60;
  const L = END.L, t = END.t, cam = 2600;
  c.setTransform(SCALE, 0, 0, SCALE, 0, 0); c.translate(-cam, 0);
  WORLD.drawBack(c, L, cam, W, t);
  for (const d of L.deco) if (d.x > cam - 300 && d.x < cam + W + 300) WORLD.drawDeco(c, d, t, L);
  const cx = cam + W / 2;
  (END.two ? ART.conch : ART.pearl)(c, cx, 150 + Math.sin(t * 1.5) * 10, 34, t);
  if (END.two) ART.whale(c, cam + W * 0.82, 250 + Math.sin(t) * 10, 110, t, -1);
  const cast = END.two ? ['grandpa', 'penny', 'turtle', 'dolly', 'mommy', 'baby', 'daddy', 'captain', 'crab', 'seahorse'] : ['grandpa', 'grandma', 'turtle', 'octopus', 'mommy', 'baby', 'daddy', 'puffer', 'crab', 'seahorse'];
  cast.forEach((who, k) => {
    const x = cx + (k - 4.5) * Math.min(150, W / 10.5), y = 420 + Math.sin(t * 5 + k) * 18;
    c.save(); c.translate(x, y); c.rotate(Math.sin(t * 5 + k) * 0.12); drawWho(c, who, 0, 0, who === 'baby' ? 1.0 : 0.85, t, k < 5 ? 1 : -1, who === 'baby' || k % 2 ? 'talk' : undefined); c.restore();
  });
  ART.shark(c, { x: cx + Math.sin(t * 0.7) * W * 0.3, y: 270 + Math.sin(t * 1.3) * 30, s: 80, face: Math.cos(t * 0.7) >= 0 ? 1 : -1, t, skin: END.two ? ART.FAMILY.sulk : ART.FAMILY.boss, mood: 'happy', dance: true, mouth: 'sing' });
  if (Math.random() < 0.5) menuParts.push({ x: Math.random() * W, y: -20, vx: (Math.random() - 0.5) * 40, vy: 80, life: 8, t: 0, kind: 'confetti', r: 5 + Math.random() * 4, col: pick(['#ffd23a', '#ff6b9d', '#6fe3ff', '#7eea7e', '#b28dff']), rot: Math.random() * 6 });
  for (const p of menuParts) { p.t += 1 / 60; p.x += p.vx / 60; p.y += p.vy / 60; p.rot += 0.1; }
  menuParts = menuParts.filter(p => p.t < p.life && p.y < H + 20);
  c.save(); c.translate(cam, 0); drawParts(menuParts, t); c.restore();
  WORLD.drawFront(c, L, cam, W, t);
  c.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  if (mode === 'ending') {
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '64px "Arial Rounded MT Bold", ui-rounded, system-ui';
    c.lineWidth = 10; c.strokeStyle = '#8a4f00'; const msg = END.two ? 'The ocean is singing again!' : 'Coral City is saved!';
    c.strokeText(msg, W / 2, 600 + Math.sin(t * 2) * 6);
    c.fillStyle = '#ffd23a'; c.fillText(msg, W / 2, 600 + Math.sin(t * 2) * 6);
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
  drawVignette();
}

function renderPlay() {
  const L = G.L, P = G.P, t = G.t;
  const sx = G.shake > 0 ? (Math.random() - 0.5) * 16 * G.shake : 0, sy = G.shake > 0 ? (Math.random() - 0.5) * 16 * G.shake : 0;
  const cam = G.camX;
  c.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  c.translate(-cam + sx, sy);
  WORLD.drawBack(c, L, cam, W, t);
  const inView = (x, m = 300) => x > cam - m && x < cam + W + m;
  for (const d of L.deco) if (inView(d.x, d.type === 'wreck' ? 800 : 300)) WORLD.drawDeco(c, d, t, L);
  // checkpoints
  for (const cp of L.checkpoints) if (inView(cp.x)) {
    c.fillStyle = '#e8e0d0'; c.fillRect(cp.x - 4, cp.y - 150, 8, 150);
    const fy = cp.on ? cp.y - 150 : cp.y - 50;
    c.fillStyle = cp.on ? '#2fbf5a' : '#ff6b6b';
    c.beginPath(); c.moveTo(cp.x + 4, fy); c.quadraticCurveTo(cp.x + 40, fy + 10 + Math.sin(t * 5) * 6, cp.x + 70, fy + 20); c.lineTo(cp.x + 4, fy + 40); c.fill();
  }
  // gate
  if (!L.spec.rush && !L.spec.boss && inView(L.len - 100)) {
    const gx = L.len - 110, gy = L.floor(gx);
    c.lineWidth = 34; c.lineCap = 'round'; c.strokeStyle = '#ff7b9c';
    c.beginPath(); c.moveTo(gx - 90, gy + 10); c.lineTo(gx - 90, gy - 260); c.quadraticCurveTo(gx, gy - 400, gx + 90, gy - 260); c.lineTo(gx + 90, gy + 10); c.stroke();
    c.lineWidth = 12; c.strokeStyle = '#ffc0d0'; c.stroke();
    for (let k = 0; k < 8; k++) { const a = t * 1.5 + k * 0.8; ART.star(c, gx + Math.cos(a) * 70, gy - 180 + Math.sin(a) * 110, 8, 5, 0.45); c.fillStyle = '#ffe680'; c.fill(); }
    c.font = '36px "Arial Rounded MT Bold", ui-rounded, system-ui'; c.textAlign = 'center'; c.fillStyle = '#fff'; c.fillText('➜', gx, gy - 170 + Math.sin(t * 4) * 6);
  }
  for (const h of L.hearts) if (!h.taken && inView(h.x)) { ART.bubble(c, h.x, h.y + Math.sin(t * 2 + h.x) * 6, 30); ART.heartIcon(c, h.x, h.y + Math.sin(t * 2 + h.x) * 6, 15, true); }
  for (const u of L.urchins) if (inView(u.x)) ART.urchin(c, u.x, u.y, u.s, t);
  for (const co of L.coins) if (!co.taken && inView(co.x, 50)) ART.coin(c, co.x, co.y + (co.mag || co.drop ? 0 : Math.sin(t * 2 + co.x * 0.01) * 4), co.v > 1 ? 20 : 14, t + co.x * 0.01, co.v > 1);
  for (const n of L.nets) if (inView(n.x)) drawNet(n, t);
  for (const j of L.jellies) if (inView(j.x)) ART.jelly(c, j.x, j.y, j.s, t + j.ph);
  for (const f of L.friends) if (inView(f.x)) {
    const face = P.x < f.x ? -1 : 1;
    drawWho(c, f.who, f.x, f.y + Math.sin(f.t * 1.6) * 8, ['turtle', 'crab', 'octopus', 'puffer', 'seahorse'].includes(f.who) ? 1.0 : 1.0, f.t, face, D && D.who === f.who && D.shown < D.text.length ? 'talk' : undefined);
    if (!f.met) bang(f.x, f.y - 100, '#7eea7e', '!');
  }
  for (const e of L.enemies) if (!e.gone && inView(e.x)) drawEnemy(e, t);
  if (G.boss) drawBoss(G.boss, t);
  for (const cl of G.clouds) ART.cloud(c, cl.x, cl.y, cl.r, cl.t);
  if (G.pearl && !G.pearl.taken) (G.pearl.kind === 'conch' ? ART.conch : ART.pearl)(c, G.pearl.x, G.pearl.y + Math.sin(G.pearl.t * 2) * 8, 28, G.pearl.t);
  // player
  const blink = P.blinkT < 0;
  if (!(P.inv > 0 && Math.floor(P.inv * 12) % 2 === 0 && G.oops <= 0)) {
    ART.shark(c, { x: P.x, y: P.y, s: PS, face: P.face, t, tilt: Math.max(-0.4, Math.min(0.4, P.vy * 0.0014)) * (G.oops > 0 ? 0 : 1) + (G.oops > 0 ? Math.sin(t * 8) * 0.3 : 0), skin: skinOf(save.skin),
      mood: G.oops > 0 ? 'dizzy' : 'happy', mouth: P.singT > 0 ? 'sing' : P.open > 0 ? 'open' : undefined, blink, swim: 7 + Math.hypot(P.vx, P.vy) / 35, lookX: 0.6, lookY: P.vy / 340 });
  }
  if (G.oops > 0) for (let k = 0; k < 3; k++) { const a = t * 4 + k * 2.1; ART.star(c, P.x + Math.cos(a) * 40, P.y - 50 + Math.sin(a) * 10, 9, 5, 0.45); c.fillStyle = '#ffe680'; c.fill(); }
  for (const b of G.bubbles) ART.bubble(c, b.x, b.y + Math.sin(b.t * 10) * 2, b.r * (1 + Math.sin(b.t * 14) * 0.06));
  drawParts(G.parts, t);
  for (const tx of G.texts) {
    const a = Math.min(1, (1.6 - tx.t) * 2);
    c.globalAlpha = a; c.font = `${tx.size}px "Arial Rounded MT Bold", ui-rounded, system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 6; c.strokeStyle = 'rgba(0,30,70,0.8)'; c.strokeText(tx.str, tx.x, tx.y);
    c.fillStyle = tx.col; c.fillText(tx.str, tx.x, tx.y);
    c.globalAlpha = 1;
  }
  WORLD.drawFront(c, L, cam, W, t);
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (L.th.dark) drawDark(cam);
  drawVignette();
  c.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  drawHUD();
  if (G.oops > 0) {
    c.textAlign = 'center'; c.font = '60px "Arial Rounded MT Bold", ui-rounded, system-ui';
    c.lineWidth = 10; c.strokeStyle = '#7a2a50'; c.strokeText('Oh no! Try again!', W / 2, 300); c.fillStyle = '#ff9fd0'; c.fillText('Oh no! Try again!', W / 2, 300);
  }
}

function bang(x, y, col, ch) {
  const b = Math.sin(G.t * 6) * 5;
  ART.ell(c, x, y + b, 20, 20); c.fillStyle = col; c.fill(); c.lineWidth = 4; c.strokeStyle = '#fff'; c.stroke();
  c.fillStyle = '#fff'; c.font = '28px "Arial Rounded MT Bold", ui-rounded, system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ch, x, y + b + 1);
}

function drawNet(n, t) {
  if (n.freed) {
    if (n.ft < 3) ART.fish(c, n.fx, n.fy, 20, n.col, n.dir, t * 1.5);
    return;
  }
  const y = n.y + Math.sin(t * 1.5 + n.t) * 6;
  c.strokeStyle = '#5a8a3a'; c.lineWidth = 4; c.beginPath(); c.moveTo(n.x, y - 50); c.lineTo(n.x, n.y - 80 - (n.y - 80 - G.L.ceil(n.x)) - 10); c.stroke();
  ART.fish(c, n.x + Math.sin(t * 3 + n.t) * 6, y, 20, n.col, Math.sin(t + n.t) > 0 ? 1 : -1, t * 2, { sad: true });
  c.save(); c.beginPath(); c.arc(n.x, y, 46, 0, Math.PI * 2); c.clip();
  c.strokeStyle = 'rgba(230,220,180,0.85)'; c.lineWidth = 3;
  for (let k = -60; k <= 60; k += 16) { c.beginPath(); c.moveTo(n.x + k - 60, y - 60); c.lineTo(n.x + k + 60, y + 60); c.stroke(); c.beginPath(); c.moveTo(n.x + k + 60, y - 60); c.lineTo(n.x + k - 60, y + 60); c.stroke(); }
  c.restore();
  c.beginPath(); c.arc(n.x, y, 46, 0, Math.PI * 2); c.strokeStyle = '#b08a4a'; c.lineWidth = 5; c.stroke();
  if (Math.sin(t * 3 + n.t) > 0.6) { c.font = '22px "Arial Rounded MT Bold", ui-rounded, system-ui'; c.textAlign = 'center'; c.lineWidth = 5; c.strokeStyle = 'rgba(0,30,70,0.8)'; c.strokeText('Help!', n.x, y - 64); c.fillStyle = '#fff'; c.fillText('Help!', n.x, y - 64); }
}

function drawEnemy(e, t) {
  const skin = ART.FAMILY[e.type === 'grump' ? 'grump' : e.type];
  const shake = e.state === 'wind' ? Math.sin(t * 60) * 4 : 0;
  if (e.state === 'bubbled') {
    ART.shark(c, { x: e.x, y: e.y, s: e.s * 0.7, face: e.face, t: t * 0.3, skin, mood: 'dizzy', tilt: Math.sin(e.st * 4) * 0.3, hammer: e.type === 'hammer' });
    ART.bubble(c, e.x, e.y, e.s * 1.35 * (1 + Math.sin(e.st * 10) * 0.04));
    return;
  }
  const happy = e.state === 'happy', dance = e.state === 'dance';
  ART.shark(c, { x: e.x + shake, y: e.y, s: e.s, face: e.face, t, skin, mood: happy ? 'happy' : dance ? 'happy' : 'grumpy', mouth: dance ? 'sing' : undefined, dance, flash: e.flash, hammer: e.type === 'hammer', alpha: happy ? Math.max(0, Math.min(1, (4 - e.st) / 1.2)) : 1, tilt: e.state === 'dash' ? Math.atan2(e.vy, Math.abs(e.vx)) * 0.4 : 0 });
  if (happy && e.st < 2) { ART.heartIcon(c, e.x, e.y - e.s - 20 - e.st * 20, 10, true); }
  if (dance) for (let k = 0; k < 2; k++) ART.note(c, e.x + Math.sin(t * 3 + k * 3) * 40, e.y - e.s - 20 + Math.cos(t * 3 + k) * 10, 12, '#ffe680');
  if (e.state === 'wind') bang(e.x, e.y - e.s - 30, '#ff9d1c', '!');
  if (e.type === 'hammer' && e.hp > 1 && !happy && !dance) { for (let k = 0; k < 2; k++) { ART.heartIcon(c, e.x - 10 + k * 20, e.y - e.s - 18, 7, k < e.hp, '#8a9bff'); } }
}

function drawBoss(B, t) {
  const shake = B.state === 'wind' ? Math.sin(t * 60) * 5 : 0;
  const mood = B.happy ? 'happy' : B.state === 'defeated' ? 'dizzy' : B.state === 'dance' ? 'happy' : 'grumpy';
  ART.shark(c, { x: B.x + shake, y: B.y, s: B.s, face: B.face, t, skin: ART.FAMILY[B.cfg.who], mood, flash: B.flash, dance: B.state === 'dance', mouth: B.state === 'puff' ? 'open' : B.state === 'dance' ? 'sing' : undefined, tilt: B.state === 'dash' ? Math.atan2(B.vy, Math.abs(B.vx)) * 0.4 : 0 });
  if (B.state === 'wind') bang(B.x, B.y - B.s - 50, '#ff9d1c', '!');
  if (B.state === 'dance') for (let k = 0; k < 3; k++) ART.note(c, B.x + Math.sin(t * 3 + k * 2) * 90, B.y - B.s - 30 + Math.cos(t * 3 + k) * 14, 16, '#ffe680');
  if (B.happy) { const k = (t * 0.6) % 1; ART.heartIcon(c, B.x + 30, B.y - B.s - 20 - k * 60, 14 * (1 - k * 0.5), true); }
}

function drawParts(arr, t) {
  for (const p of arr) {
    const k = p.t / p.life, a = 1 - k;
    if (p.kind === 'bub') ART.bubble(c, p.x, p.y, p.r, Math.min(1, a * 1.5));
    else if (p.kind === 'spark' || p.kind === 'star') { c.globalAlpha = a; ART.star(c, p.x, p.y, p.r * (1 - k * 0.5) * (p.kind === 'star' ? 1.4 : 1), 4, 0.35); c.fillStyle = p.kind === 'star' ? '#ffe680' : p.col; c.fill(); c.globalAlpha = 1; }
    else if (p.kind === 'heart') { c.globalAlpha = a; ART.heartIcon(c, p.x, p.y, p.r * 1.2, true, '#ff6b9d'); c.globalAlpha = 1; }
    else if (p.kind === 'note') { c.globalAlpha = a; ART.note(c, p.x, p.y, p.r, p.col); c.globalAlpha = 1; }
    else if (p.kind === 'confetti') { c.save(); c.globalAlpha = Math.min(1, a * 2); c.translate(p.x, p.y); c.rotate(p.rot); c.fillStyle = p.col; c.fillRect(-p.r, -p.r * 0.4, p.r * 2, p.r * 0.8); c.restore(); }
  }
}

function drawDark(cam) {
  const x = dkc, k = SCALE / 2, P = G.P, L = G.L;
  x.globalCompositeOperation = 'source-over';
  x.clearRect(0, 0, dk.width, dk.height);
  x.fillStyle = 'rgba(4,6,24,0.88)'; x.fillRect(0, 0, dk.width, dk.height);
  x.globalCompositeOperation = 'destination-out';
  const hole = (wx, wy, r, s = 1) => {
    const sx = (wx - cam) * k, sy = wy * k, rr = r * k;
    if (sx < -rr || sx > dk.width + rr) return;
    const g = x.createRadialGradient(sx, sy, 0, sx, sy, rr); g.addColorStop(0, `rgba(0,0,0,${s})`); g.addColorStop(0.55, `rgba(0,0,0,${s * 0.7})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(sx - rr, sy - rr, rr * 2, rr * 2);
  };
  hole(P.x, P.y, 290 + (P.singT > 0 ? 80 : 0));
  for (const d of L.lights) hole(d.x, d.y - d.s * 0.5, d.s * 3.2, 0.9);
  for (const d of L.deco) if (d.type === 'shroom') hole(d.x, d.y - d.s, d.s * 3, 0.6);
  for (const j of L.jellies) hole(j.x, j.y, 120, 0.85);
  for (const f of L.friends) hole(f.x, f.y, 170, 0.8);
  for (const n of L.nets) if (!n.freed) hole(n.x, n.y, 90, 0.5);
  for (const e of L.enemies) if (!e.gone && Math.abs(e.x - P.x) < W) hole(e.x, e.y, 80, 0.45);
  for (const co of L.coins) if (!co.taken && co.v > 1) hole(co.x, co.y, 60, 0.6);
  c.drawImage(dk, 0, 0, cv.width, cv.height);
}

function drawVignette() {
  if (!vignette) {
    vignette = document.createElement('canvas'); vignette.width = cv.width; vignette.height = cv.height;
    const v = vignette.getContext('2d'), g = v.createRadialGradient(cv.width / 2, cv.height / 2, cv.height * 0.35, cv.width / 2, cv.height / 2, Math.hypot(cv.width, cv.height) * 0.6);
    g.addColorStop(0, 'rgba(0,10,40,0)'); g.addColorStop(1, 'rgba(0,10,40,0.45)');
    v.fillStyle = g; v.fillRect(0, 0, cv.width, cv.height);
  }
  c.drawImage(vignette, 0, 0);
}

function pill(x, y, w, h) { c.beginPath(); c.roundRect(x, y, w, h, h / 2); c.fillStyle = 'rgba(0,30,70,0.5)'; c.fill(); }
function drawHUD() {
  const P = G.P, L = G.L, f = '"Arial Rounded MT Bold", ui-rounded, system-ui';
  c.textBaseline = 'middle';
  // hearts
  pill(14, 14, 44 * P.max + 18, 56);
  for (let k = 0; k < P.max; k++) ART.heartIcon(c, 46 + k * 44, 43, 15 + (k < P.hp && P.hp <= 2 ? Math.sin(G.t * 8) * 1.5 : 0), k < P.hp);
  // sing meter
  if (save.sing) {
    pill(14, 78, 250, 44);
    ART.note(c, 40, 106, 16, P.meter >= 1 ? '#ffd23a' : '#fff');
    c.beginPath(); c.roundRect(64, 91, 184, 18, 9); c.fillStyle = 'rgba(255,255,255,0.2)'; c.fill();
    if (P.meter > 0) { c.beginPath(); c.roundRect(64, 91, 184 * P.meter, 18, 9); const g = c.createLinearGradient(64, 0, 248, 0); g.addColorStop(0, '#ff6b9d'); g.addColorStop(0.5, '#ffd23a'); g.addColorStop(1, '#6fe3ff'); c.fillStyle = g; c.fill(); }
    if (P.meter >= 1) { c.font = `18px ${f}`; c.fillStyle = '#fff'; c.textAlign = 'center'; c.globalAlpha = 0.6 + 0.4 * Math.sin(G.t * 6); c.fillText('press E!', 156, 101); c.globalAlpha = 1; }
  }
  // coins
  c.font = `34px ${f}`; c.textAlign = 'right';
  const ct = String(save.coins), cw = c.measureText(ct).width;
  pill(W - cw - 96, 14, cw + 82, 56);
  ART.coin(c, W - cw - 62, 42, 18, 0.3);
  c.fillStyle = '#fff'; c.fillText(ct, W - 24, 44);
  // fish freed / timer
  if (L.nets.length) {
    c.font = `26px ${f}`;
    const s = `${G.freed}/${L.nets.length}`, sw = c.measureText(s).width;
    pill(W - sw - 90, 78, sw + 76, 44);
    ART.fish(c, W - sw - 58, 100, 13, '#ff9f43', 1, G.t);
    c.fillStyle = '#fff'; c.fillText(s, W - 24, 101);
  }
  // place name + progress
  c.textAlign = 'center';
  if (L.spec.rush) {
    c.font = `44px ${f}`; c.lineWidth = 8; c.strokeStyle = 'rgba(0,30,70,0.7)';
    const s = Math.max(0, Math.ceil(G.rushT)) + 's';
    c.strokeText(s, W / 2, 46); c.fillStyle = G.rushT < 10 ? '#ff9fd0' : '#fff'; c.fillText(s, W / 2, 46);
  } else if (G.boss && G.boss.state !== 'enter') {
    const B = G.boss, bw = Math.min(520, W * 0.4);
    c.font = `24px ${f}`; c.lineWidth = 6; c.strokeStyle = 'rgba(0,30,70,0.8)'; c.strokeText(B.cfg.name, W / 2, 30); c.fillStyle = '#fff'; c.fillText(B.cfg.name, W / 2, 30);
    c.beginPath(); c.roundRect(W / 2 - bw / 2, 48, bw, 22, 11); c.fillStyle = 'rgba(0,30,70,0.6)'; c.fill();
    if (B.hp > 0) { c.beginPath(); c.roundRect(W / 2 - bw / 2 + 3, 51, (bw - 6) * B.hp / B.max, 16, 8); c.fillStyle = '#8a9bff'; c.fill(); }
    c.font = `16px ${f}`; c.fillStyle = '#fff'; c.fillText(B.hp > 0 ? 'Grumpy meter' : 'Happy!', W / 2, 60);
  } else {
    const bw = Math.min(420, W * 0.32), x0 = W / 2 - bw / 2;
    c.font = `22px ${f}`; c.lineWidth = 6; c.strokeStyle = 'rgba(0,30,70,0.8)'; c.strokeText(L.spec.name, W / 2, 28); c.fillStyle = '#fff'; c.fillText(L.spec.name, W / 2, 28);
    c.beginPath(); c.roundRect(x0, 46, bw, 12, 6); c.fillStyle = 'rgba(0,30,70,0.5)'; c.fill();
    const k = Math.max(0, Math.min(1, P.x / L.len));
    c.beginPath(); c.roundRect(x0, 46, bw * k, 12, 6); c.fillStyle = '#ffd23a'; c.fill();
    ART.shark(c, { x: x0 + bw * k, y: 52, s: 11, face: 1, t: G.t, skin: skinOf(save.skin) });
    ART.star(c, x0 + bw + 14, 52, 12, 5, 0.45); c.fillStyle = '#ffd23a'; c.fill();
  }
}

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (Q.has('dbg')) { frame.n = (frame.n || 0) + 1; if (frame.n % 30 === 0) { $('hint').style.display = 'block'; $('hint').textContent = 'frames ' + frame.n + ' px ' + c.getImageData(cv.width >> 1, cv.height >> 1, 1, 1).data.join(','); } }
  try { update(dt); render(); } catch (err) { console.error(err && err.stack || err); if (Q.has('dbg')) $('hint').style.display = 'block', $('hint').textContent = String(err && err.stack || err).slice(0, 300); }
  if (!Q.has('dbg')) requestAnimationFrame(frame);
}

// ---------- start ----------
if (Q.has('icon')) drawIcon();
else {
  menuScene(0); show('title'); SND.play('title');
  if (Q.has('level')) { const n = Q.get('level'); startLevel(n === 'rush' ? 'rush' : Math.max(0, Math.min(WORLD.SPECS.length - 1, +n - 1))); }
  if (Q.has('coins')) { save.coins = +Q.get('coins'); }
  if (Q.has('shop')) openShop('title');
  if (Q.has('map')) openMap();
  requestAnimationFrame(frame);
  if (Q.has('dbg')) setInterval(() => frame(performance.now()), 50); // locked-screen testing: rAF is paused there
}
window.__bs = { get G() { return G; }, get save() { return save; }, get mode() { return mode; }, startLevel, advance, get D() { return D; } };

// App icon: ?icon=1 draws a 1024x1024 icon; window.__icon holds a PNG data URL.
function drawIcon() {
  cv.style.display = 'none';
  const ic = document.createElement('canvas'); ic.width = ic.height = 1024; const x = ic.getContext('2d');
  x.beginPath(); x.roundRect(100, 100, 824, 824, 185); x.clip();
  const g = x.createLinearGradient(0, 100, 0, 924); g.addColorStop(0, '#7fe6ff'); g.addColorStop(1, '#1667b8'); x.fillStyle = g; x.fillRect(0, 0, 1024, 1024);
  x.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 5; k++) { const gg = x.createLinearGradient(0, 100, 0, 900); gg.addColorStop(0, 'rgba(255,255,230,0.18)'); gg.addColorStop(1, 'rgba(255,255,230,0)'); x.fillStyle = gg; x.beginPath(); x.moveTo(150 + k * 170, 100); x.lineTo(220 + k * 170, 100); x.lineTo(330 + k * 170, 924); x.lineTo(240 + k * 170, 924); x.fill(); }
  x.globalCompositeOperation = 'source-over';
  x.fillStyle = '#f3d79c'; x.beginPath(); x.moveTo(100, 924); for (let k = 100; k <= 924; k += 20) x.lineTo(k, 820 - 25 * Math.sin(k * 0.01)); x.lineTo(924, 924); x.fill();
  [[200, 830, '#ff6f91'], [820, 820, '#ffc75f']].forEach(([cx, cy, col]) => { x.strokeStyle = col; x.lineCap = 'round'; x.lineWidth = 22; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx - 20, cy - 110); x.moveTo(cx - 10, cy - 60); x.lineTo(cx + 40, cy - 130); x.stroke(); });
  ART.coin(x, 250, 280, 44, 0.2); ART.coin(x, 790, 250, 36, 0.6); ART.coin(x, 840, 600, 30, 0.1);
  ART.bubble(x, 760, 380, 40); ART.bubble(x, 830, 460, 22); ART.bubble(x, 220, 640, 30);
  ART.shark(x, { x: 500, y: 540, s: 230, face: 1, t: 0.3, skin: ART.SKINS[0], tilt: -0.12 });
  window.__icon = ic.toDataURL('image/png');
  document.body.appendChild(ic); ic.style.cssText = 'position:fixed;inset:0;margin:auto;width:512px;height:512px';
}
