'use strict';
// PATH 1 — RESPOND. You say something. Then you live with it: dishes, inspection, laundry,
// trash, homework, dinner, verdict. ~30 minutes of chores at a normal pace.
function classifyReply(t) {
  const s = (t || '').toLowerCase().trim();
  if (!s) return 'silent';
  if (/(shut up|stfu|whatever|leave me alone|go away|\bidc\b|i don'?t care|no ?one asked|nobody asked|\bbruh\b|\bugh\b|annoying|\bhate\b|stupid|\bdumb\b|f+u+c+k|\bshit|\bdamn|\bcrap|\bhell\b|\bsmh\b|you do it|do it yourself|not my job)/.test(s)) return 'rude';
  if (/(sorry|apolog|my bad|forgive)/.test(s)) return 'sorry';
  if (/(^(y+e+s+|yeah|yep|yup|ya|ye|yea|of course|obviously|sure did|definitely)\b)|\bi did\b|already did|already done|they'?re done|all done|^done|i washed|i cleaned/.test(s)) return 'lie';
  if (/(^no\b|\bnope\b|not yet|\bnah\b|forgot|i'?ll do|i will|doing (it|them)|in a (min|sec)|later|5 min|five min|about to|gonna|going to|on it|coming)/.test(s)) return 'honest';
  if (/(love you|\bhi\b|hey mom|welcome (home|back)|how was (work|your day)|missed you)/.test(s)) return 'sweet';
  return 'weird';
}
function paintCanvas() {
  const cv = el('canvas', { width: 1280, height: 720, style: { position: 'absolute', inset: '0', width: '1280px', height: '720px' } });
  $('#scene').append(cv); return { cv, c: cv.getContext('2d') };
}
function objective(text, sub) { let o = $('#scene .objective'); if (!o) { o = el('div', { class: 'objective' }); $('#scene').append(o); } o.innerHTML = esc(text) + (sub ? `<small>${esc(sub)}</small>` : ''); return o; }
function hint(text) { let h = $('#scene .hint'); if (!h) { h = el('div', { class: 'hint' }); $('#scene').append(h); } h.textContent = text; h.style.display = text ? '' : 'none'; }
function clearScene() { $('#scene').innerHTML = ''; }

// ---------- doorway view (Mom standing in your bedroom door, backlit by the hallway) ----------
function drawDoorway(c, momIn = 1, t = 0) {
  const P = Paint, m = P.minuteNow();
  P.wall(c, 0, 0, 1280, 720, '#4e4b58');
  c.fillStyle = P.lin(c, 0, 0, 1280, 0, [[0, 'rgba(0,0,0,.5)'], [0.5, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.4)']]); c.fillRect(0, 0, 1280, 720);
  P.carpet(c, 0, 600, 1280, 120, '#5a544c');
  c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(0, 598, 1280, 6);
  // door frame + hallway
  const dx = 470, dw = 340, dy = 90, dh = 512;
  c.fillStyle = P.lin(c, dx, dy, dx, dy + dh, [[0, '#f3e2c4'], [1, '#c9a978']]); c.fillRect(dx, dy, dw, dh);
  P.wall(c, dx + 40, dy + 20, dw - 80, dh - 20, '#d9c29a');
  c.fillStyle = P.rad(c, dx + dw / 2, dy + 40, 10, 360, [[0, 'rgba(255,240,200,.9)'], [1, 'rgba(255,220,160,0)']]); c.fillRect(dx, dy, dw, dh);
  c.fillStyle = '#e6dccb'; c.fillRect(dx - 18, dy - 18, dw + 36, 18); c.fillRect(dx - 18, dy, 18, dh); c.fillRect(dx + dw, dy, 18, dh);
  // open door slab swung inward (left)
  c.fillStyle = P.lin(c, dx - 140, 0, dx, 0, [[0, '#8a8278'], [1, '#d8d0c4']]);
  c.beginPath(); c.moveTo(dx, dy); c.lineTo(dx - 150, dy - 30); c.lineTo(dx - 150, dy + dh + 50); c.lineTo(dx, dy + dh); c.fill();
  c.fillStyle = '#c9b27a'; c.beginPath(); c.arc(dx - 128, dy + dh / 2 + 20, 7, 0, 7); c.fill();
  // light spilling into the room
  c.fillStyle = 'rgba(255,225,170,.18)'; c.beginPath(); c.moveTo(dx, dy + dh); c.lineTo(dx + dw, dy + dh); c.lineTo(dx + dw + 220, 720); c.lineTo(dx - 120, 720); c.fill();
  if (momIn > 0) {
    // Mom: backlit silhouette with rim light, work clothes, bag on shoulder
    const mx = dx + dw / 2, my = dy + dh, s = 1;
    c.save(); c.globalAlpha = momIn;
    const body = P.lin(c, mx - 90, 0, mx + 90, 0, [[0, '#1a1418'], [0.5, '#2a2026'], [1, '#141014']]);
    c.fillStyle = body;
    c.beginPath(); c.moveTo(mx - 38, my); c.lineTo(mx - 34, my - 190); c.quadraticCurveTo(mx - 70, my - 230, mx - 66, my - 330); c.quadraticCurveTo(mx - 40, my - 372, mx, my - 372); c.quadraticCurveTo(mx + 40, my - 372, mx + 66, my - 330); c.quadraticCurveTo(mx + 70, my - 230, mx + 34, my - 190); c.lineTo(mx + 38, my); c.fill();
    // arms crossed
    c.fillStyle = '#231a20'; c.beginPath(); c.ellipse(mx, my - 270, 64, 20, 0.05, 0, 7); c.fill();
    // head + bun
    c.fillStyle = '#1c1518'; c.beginPath(); c.ellipse(mx, my - 410, 33, 42, 0, 0, 7); c.fill(); c.beginPath(); c.arc(mx + 4, my - 458, 17, 0, 7); c.fill();
    // bag strap
    c.strokeStyle = '#0c0a0c'; c.lineWidth = 6; c.beginPath(); c.moveTo(mx - 50, my - 360); c.lineTo(mx + 60, my - 220); c.stroke();
    c.fillStyle = '#100c0e'; P.rr(c, mx + 40, my - 250, 70, 60, 8); c.fill();
    // rim light
    c.strokeStyle = 'rgba(255,220,170,.55)'; c.lineWidth = 2;
    c.beginPath(); c.ellipse(mx, my - 410, 33, 42, 0, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
    c.beginPath(); c.moveTo(mx - 66, my - 330); c.quadraticCurveTo(mx - 40, my - 372, mx, my - 372); c.quadraticCurveTo(mx + 40, my - 372, mx + 66, my - 330); c.stroke();
    c.restore();
  }
  P.vignette(c, 1280, 720, 0.6); P.grain(c, 0, 0, 1280, 720, 0.05, 2);
}

Scenes.respond = {
  enter(o) {
    S.phase = 'respond'; showClock(true); showMood(true);
    onUpdate(g => { S.pathTime += g; });
    script(async () => {
      for (let i = S.chapter; i < R_CHAPTERS.length; i++) {
        S.chapter = i; save(true);
        clearScene(); Music.stop();
        await R_CHAPTERS[i]();
      }
    });
  },
};

// ---------------- chapter 0: the response ----------------
async function chResponse() {
  const { c } = paintCanvas();
  Ambience.start('bedroom');
  let fade = 0; onUpdate(g => { fade = Math.min(1, fade + g); drawDoorway(c, fade); });
  sfx('stepwood'); await wait(0.45); sfx('stepwood'); await wait(0.45); sfx('stepwood'); await wait(0.45); sfx('stepcarpet'); await wait(0.3); sfx('doorcreak');
  await wait(0.8);
  await say('mom', 'Hi. I\'m home. I asked you a question.\nDid you do the dishes?', { mood: 'sus' });
  const text = await askText('Answer Mom', { sub: 'Type anything. She\'s waiting.', placeholder: 'e.g. "yeah I did them"', button: 'Say it', allowEmpty: true });
  S.response = text; const type = classifyReply(text); S.rtype = type;
  if (text) await say('you', text, { mood: type === 'rude' ? 'annoyed' : 'neutral', voice: true });
  const q = `"${text.length > 60 ? text.slice(0, 57) + '…' : text}"`;
  if (type === 'lie') {
    await say('mom', 'Really.', { mood: 'sus' });
    await say('mom', 'Because I just walked past the kitchen, and the sink is full. The lasagna pan from Sunday is still in there.', { mood: 'annoyed' });
    if (S.flags.textedYes) { await say('mom', 'And you texted me "yes." I have it right here on my phone.', { mood: 'angry' }); addMood(-10, 'caught texting a lie'); }
    await say('mom', 'Don\'t lie to me. I hate it more than the dishes.', { mood: 'angry' });
    addMood(-15, 'lied'); S.flags.lied = true;
  } else if (type === 'honest') {
    await say('mom', '...Okay. Thank you for being honest.', { mood: 'neutral' });
    await say('mom', 'But I asked you this morning. And I asked you again at lunch.', { mood: 'annoyed' });
    if (S.flags.textedHonest || S.flags.textedDoing) { await say('mom', 'At least you were straight with me when I texted.', { mood: 'neutral' }); addMood(4, 'honest by text too'); }
    else addMood(2, 'honest');
  } else if (type === 'sorry') {
    await say('mom', 'I appreciate the apology.', { mood: 'neutral' });
    await say('mom', 'I\'d appreciate clean dishes more. But thank you.', { mood: 'neutral' });
    addMood(5, 'apologized');
  } else if (type === 'rude') {
    await say('mom', 'Excuse me?', { mood: 'shock' });
    await say('mom', 'You do NOT talk to me like that. I worked nine hours today.', { mood: 'furious' });
    await say('mom', 'Computer off. Now. And you\'re doing the dishes, your laundry, AND the trash.', { mood: 'angry' });
    addMood(-25, 'rude'); S.flags.rude = true;
    sfx('click'); toast('🖥️ Mom turned off your computer.', 'bad');
  } else if (type === 'sweet') {
    await say('mom', '...Hi. I love you too.', { mood: 'happy' });
    await say('mom', 'That\'s not what I asked, and you know it.', { mood: 'sus' });
    addMood(2, 'sweet talk (noted)');
  } else if (type === 'silent') {
    await say('mom', 'Hello? I\'m talking to you. Take the headphones off.', { mood: 'annoyed' });
    addMood(-6, 'ignored her');
  } else {
    await say('mom', q + '?', { mood: 'sus' });
    await say('mom', 'I have no idea what that means. I\'m going to take it as a no.', { mood: 'annoyed' });
    addMood(-3, 'confusing answer');
  }
  await say('mom', S.flags.rude ? 'Kitchen. Now.' : 'Come on. Kitchen. I\'ll show you what "done" looks like.', { mood: S.flags.rude ? 'angry' : 'neutral' });
  await fadeOut(); clearScene(); await fadeIn();
}

// ---------------- chapter 1: the dishes ----------------
const DISH_TYPES = {
  plate: { r: 150, spots: [3, 5], kinds: ['sauce', 'egg', 'grease', 'crumbs'], breaks: true },
  bowl: { r: 118, spots: [3, 4], kinds: ['cereal', 'rice', 'sauce'], breaks: true },
  mug: { r: 72, spots: [1, 2], kinds: ['coffee'], breaks: true },
  glass: { r: 60, spots: [1, 2], kinds: ['smudge'], breaks: true },
  utensils: { r: 140, spots: [4, 6], kinds: ['sauce', 'egg'], breaks: false },
  board: { r: 170, spots: [3, 5], kinds: ['crumbs', 'onion'], breaks: false },
  pan: { r: 210, spots: [9, 11], kinds: ['cheese', 'cheese', 'sauce', 'burnt'], breaks: true, boss: true },
  pot: { r: 160, spots: [4, 6], kinds: ['burnt', 'sauce', 'rice'], breaks: false },
};
const SPOT = {
  sauce: { col: [150, 50, 30], hp: 1, hard: false }, egg: { col: [230, 180, 40], hp: 1, hard: false }, grease: { col: [200, 170, 90], hp: 0.8, hard: false, gloss: 1 },
  crumbs: { col: [140, 100, 60], hp: 0.5, hard: false, dots: 1 }, cereal: { col: [220, 200, 160], hp: 0.8, hard: false }, rice: { col: [245, 240, 225], hp: 1.4, hard: true, dots: 1 },
  coffee: { col: [90, 50, 25], hp: 1, hard: false, ring: 1 }, smudge: { col: [200, 200, 205], hp: 0.6, hard: false }, cheese: { col: [200, 120, 30], hp: 2.2, hard: true },
  burnt: { col: [45, 28, 18], hp: 2.4, hard: true }, onion: { col: [235, 225, 200], hp: 0.6, hard: false, dots: 1 },
};
function makeDish(type, dirty = 1) {
  const T = DISH_TYPES[type];
  const d = { type, rot: rand(-0.3, 0.3), spots: [], soaked: false, color: pick(['#fbfaf7', '#f4f1ea', '#eef3f7']), mugCol: pick(['#b8322e', '#2e5b8a', '#e8e2d6', '#3a6a4a', '#d9a13a']) };
  const n = Math.max(1, Math.round(randi(T.spots[0], T.spots[1]) * dirty));
  for (let i = 0; i < n; i++) {
    const kind = pick(T.kinds), K = SPOT[kind];
    let x, y; const rr = type === 'mug' || type === 'glass' ? T.r * 0.55 : T.r * 0.7;
    if (type === 'pan' || type === 'board') { x = rand(-T.r * 0.75, T.r * 0.75); y = rand(-T.r * 0.45, T.r * 0.45); }
    else if (type === 'utensils') { x = rand(-110, 110); y = rand(-50, 50); }
    else { const a = rand(0, 6.28), r = Math.sqrt(Math.random()) * rr; x = Math.cos(a) * r; y = Math.sin(a) * r; }
    const r = type === 'mug' || type === 'glass' ? rand(18, 34) : K.dots ? rand(26, 40) : rand(20, 42) * (T.boss ? 1.3 : 1);
    const blobs = []; for (let j = 0; j < (K.dots ? 9 : 6); j++) blobs.push([rand(-r * .7, r * .7), rand(-r * .7, r * .7), rand(K.dots ? 3 : r * 0.35, K.dots ? 6 : r * 0.7)]);
    d.spots.push({ kind, x, y, r, hp: K.hp, max: K.hp, hard: K.hard, blobs });
  }
  return d;
}
function dishPath(c, d) {
  const T = DISH_TYPES[d.type]; c.beginPath();
  if (d.type === 'pan') Paint.rr(c, -T.r, -T.r * 0.62, T.r * 2, T.r * 1.24, 30);
  else if (d.type === 'board') Paint.rr(c, -T.r, -T.r * 0.55, T.r * 2, T.r * 1.1, 18);
  else if (d.type === 'utensils') c.rect(-150, -70, 300, 140);
  else c.arc(0, 0, T.r, 0, 7);
}
function drawDish(c, d, x, y, t = 0, opt = {}) {
  const P = Paint, T = DISH_TYPES[d.type];
  c.save(); c.translate(x, y); c.rotate(d.rot); if (opt.scale) c.scale(opt.scale, opt.scale);
  if (!opt.flat) { P.shadow(c, 18, 'rgba(0,0,0,.35)', 6, 10); }
  if (d.type === 'plate' || d.type === 'bowl') {
    const r = T.r;
    c.fillStyle = P.rad(c, -r * .3, -r * .3, r * .1, r * 1.1, [[0, '#ffffff'], [0.5, d.color], [1, P.shade(d.color.length === 7 ? d.color : '#f4f1ea', -40)]]);
    c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); P.noShadow(c);
    c.strokeStyle = 'rgba(40,70,120,.35)'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, r - 9, 0, 7); c.stroke();
    const inner = d.type === 'bowl' ? 0.62 : 0.68;
    c.fillStyle = P.rad(c, 0, 0, r * inner * 0.2, r * inner, d.type === 'bowl' ? [[0, '#fbfaf7'], [0.8, '#e2ded5'], [1, '#bdb8ae']] : [[0, '#fbfaf8'], [0.9, '#efece5'], [1, '#d6d2c8']]);
    c.beginPath(); c.arc(0, 0, r * inner, 0, 7); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, r - 4, Math.PI * 1.1, Math.PI * 1.45); c.stroke();
  } else if (d.type === 'mug') {
    const r = T.r; c.fillStyle = P.shade(d.mugCol, -20);
    P.rr(c, r - 6, -16, 48, 32, 12); c.fill();
    c.fillStyle = P.rad(c, -r * .3, -r * .3, 4, r * 1.1, [[0, P.shade(d.mugCol, 50)], [0.6, d.mugCol], [1, P.shade(d.mugCol, -50)]]); c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); P.noShadow(c);
    c.fillStyle = P.rad(c, 8, 8, 2, r * .85, [[0, '#f3efe8'], [0.8, '#d8d2c8'], [1, '#8a8378']]); c.beginPath(); c.arc(0, 0, r * 0.84, 0, 7); c.fill();
  } else if (d.type === 'glass') {
    const r = T.r; c.fillStyle = 'rgba(200,225,235,.35)'; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); P.noShadow(c);
    c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 4; c.stroke(); c.strokeStyle = 'rgba(150,190,210,.6)'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, r * .8, 0, 7); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.ellipse(-r * .35, -r * .35, r * .15, r * .35, 0.7, 0, 7); c.fill();
  } else if (d.type === 'pan') {
    const r = T.r; c.fillStyle = P.lin(c, -r, -r, r, r, [[0, 'rgba(255,200,140,.85)'], [0.5, 'rgba(230,150,90,.8)'], [1, 'rgba(160,90,50,.9)']]);
    P.rr(c, -r, -r * .62, r * 2, r * 1.24, 30); c.fill(); P.noShadow(c);
    c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 5; P.rr(c, -r + 14, -r * .62 + 14, r * 2 - 28, r * 1.24 - 28, 20); c.stroke();
    c.fillStyle = 'rgba(120,60,20,.25)'; P.rr(c, -r + 24, -r * .62 + 24, r * 2 - 48, r * 1.24 - 48, 16); c.fill();
  } else if (d.type === 'pot') {
    const r = T.r; c.fillStyle = '#2a2a2e'; P.rr(c, r - 10, -14, 150, 28, 10); c.fill();
    c.fillStyle = P.lin(c, -r, -r, r, r, [[0, '#e8ecef'], [0.4, '#9aa2a8'], [0.7, '#dfe3e6'], [1, '#7a8288']]); c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); P.noShadow(c);
    c.fillStyle = P.rad(c, 0, 0, 10, r * .88, [[0, '#b8bfc4'], [0.9, '#8e969c'], [1, '#5e666c']]); c.beginPath(); c.arc(0, 0, r * .88, 0, 7); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.2)'; for (let i = 1; i < 9; i++) { c.beginPath(); c.arc(0, 0, r * .1 * i, 0, 7); c.stroke(); }
  } else if (d.type === 'board') {
    P.noShadow(c); c.save(); Paint.rr(c, -T.r, -T.r * .55, T.r * 2, T.r * 1.1, 18); c.clip(); P.wood(c, -T.r, -T.r * .55, T.r * 2, T.r * 1.1, '#c9975e', '#8a5a2a', false, 13); c.restore();
    c.strokeStyle = 'rgba(60,30,10,.4)'; c.lineWidth = 2; Paint.rr(c, -T.r, -T.r * .55, T.r * 2, T.r * 1.1, 18); c.stroke();
  } else if (d.type === 'utensils') {
    P.noShadow(c);
    for (let i = 0; i < 5; i++) {
      c.save(); c.translate(0, -52 + i * 26); c.rotate((i - 2) * 0.04);
      c.fillStyle = P.lin(c, 0, -6, 0, 6, [[0, '#f2f4f5'], [0.5, '#a9b0b5'], [1, '#e1e5e7']]);
      P.rr(c, -140, -5, 190, 10, 5); c.fill();
      if (i % 2) { c.beginPath(); c.ellipse(80, 0, 36, 18, 0, 0, 7); c.fill(); }
      else { P.rr(c, 50, -12, 26, 24, 6); c.fill(); for (let k = 0; k < 4; k++) c.fillRect(74, -11 + k * 6.5, 50, 4); }
      c.restore();
    }
  }
  // grime
  c.save(); dishPath(c, d); c.clip();
  for (const s of d.spots) {
    if (s.hp <= 0) continue; const K = SPOT[s.kind], a = 0.2 + 0.8 * (s.hp / s.max);
    const [r, g, b] = K.col;
    if (K.ring) { c.strokeStyle = `rgba(${r},${g},${b},${a * 0.8})`; c.lineWidth = 6; c.beginPath(); c.arc(s.x * .2, s.y * .2, Math.min(52, s.r + 20), 0, 7); c.stroke(); continue; }
    for (const [bx, by, br] of s.blobs) {
      c.fillStyle = P.rad(c, s.x + bx, s.y + by, 0, br, [[0, `rgba(${r},${g},${b},${a})`], [0.7, `rgba(${r},${g},${b},${a * 0.75})`], [1, `rgba(${r},${g},${b},0)`]]);
      c.beginPath(); c.arc(s.x + bx, s.y + by, br, 0, 7); c.fill();
    }
    if (s.hard && !d.soaked) { c.strokeStyle = `rgba(0,0,0,${a * 0.25})`; c.lineWidth = 1; for (const [bx, by, br] of s.blobs.slice(0, 3)) { c.beginPath(); c.arc(s.x + bx, s.y + by, br * 0.6, 0.5, 2.5); c.stroke(); } }
    if (K.gloss) { c.fillStyle = `rgba(255,255,255,${a * 0.35})`; c.beginPath(); c.ellipse(s.x - s.r * .2, s.y - s.r * .2, s.r * .3, s.r * .12, -0.6, 0, 7); c.fill(); }
  }
  if (opt.wet) { c.fillStyle = 'rgba(180,215,235,.12)'; c.fillRect(-300, -300, 600, 600); for (let i = 0; i < 16; i++) { const a = i * 2.39, rr = (i * 37 % 100) / 100 * T.r * .8; c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.arc(Math.cos(a) * rr, Math.sin(a) * rr, 2 + i % 3, 0, 7); c.fill(); } }
  if (opt.soaking) { c.fillStyle = 'rgba(120,170,200,.28)'; c.fillRect(-300, -300, 600, 600); }
  c.restore();
  c.restore();
}
function dishClean(d) { return d.spots.every(s => s.hp <= 0); }

// The sink minigame. queue: array of dishes. Resolves when every dish is on the rack.
function dishGame(queue, { title = 'Wash the dishes', inspection = false } = {}) {
  return new Promise(resolve => {
    const run = G.run;
    const { cv, c } = paintCanvas(); cv.style.cursor = 'none';
    const total = queue.length; let done = 0, cur = null, state = 'next', soap = 25, soakT = 0, rinseT = 0, drag = null, falling = null;
    let sponge = { x: 640, y: 420, down: false, lx: 0, ly: 0 }, bubbles = [], particles = [], rack = [], lastMove = 0, vel = 0;
    let dogT = inspection ? 1e9 : 35 + rand(0, 15), dog = null, T0 = G.time, phoneBuzz = null, momHere = true, momT = 0;
    const btnSoak = el('button', { class: 'gbtn blue', style: { left: '560px', top: '640px' }, text: '🫧 Soak it (5s)' });
    const btnSoap = el('button', { class: 'gbtn', style: { left: '720px', top: '640px' }, text: '🧴 Soap' });
    $('#scene').append(btnSoak, btnSoap);
    btnSoap.onclick = () => { soap = Math.min(100, soap + 30); sfx('squirt'); after(0.15, () => sfx('drip')); for (let i = 0; i < 20; i++) bubbles.push({ x: rand(420, 860), y: rand(250, 590), r: rand(6, 20), life: rand(4, 9) }); };
    btnSoak.onclick = () => { if (state !== 'wash' || cur.soaked) return; state = 'soak'; soakT = 5; sfx('splash'); sfx('water'); };
    objective(title, `${done} / ${total} on the rack`);
    const nextDish = () => {
      if (!queue.length) { state = 'drain'; objective('Pull the plug', 'Click the drain to empty the sink.'); btnSoak.remove(); btnSoap.remove(); return; }
      cur = queue.shift(); cur.x = 640; cur.y = 420; state = 'wash';
      hint(DISH_TYPES[cur.type].boss ? 'The baked-on cheese won\'t budge until it soaks.' : 'Hold the mouse button and scrub the gunk. Soap helps.');
      if (DISH_TYPES[cur.type].boss && !S.flags.panLine) { S.flags.panLine = 1; caption('mom', 'That lasagna pan has been in there since Sunday. Soak it first or you\'ll be there all night.', { where: 'kitchen table' }); }
    };
    nextDish();
    const toLocal = (px, py) => { const dx = px - cur.x, dy = py - cur.y, a = -cur.rot; return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) }; };
    const onDish = (px, py) => { if (!cur) return false; const p = toLocal(px, py); const T = DISH_TYPES[cur.type]; if (cur.type === 'pan') return Math.abs(p.x) < T.r && Math.abs(p.y) < T.r * .62; if (cur.type === 'board') return Math.abs(p.x) < T.r && Math.abs(p.y) < T.r * .55; if (cur.type === 'utensils') return Math.abs(p.x) < 150 && Math.abs(p.y) < 70; return p.x * p.x + p.y * p.y < T.r * T.r; };
    cv.addEventListener('pointerdown', e => {
      const p = canvasPos(e, cv); sponge.down = true; sponge.lx = p.x; sponge.ly = p.y;
      if (state === 'clean' && onDish(p.x, p.y)) { drag = { ox: p.x - cur.x, oy: p.y - cur.y }; state = 'drag'; hint('Carry it to the drying rack on the right. Careful — wet dishes are slippery.'); }
      if (state === 'drain' && Math.hypot(p.x - 640, p.y - 520) < 60) { state = 'draining'; sfx('splash'); after(2.6, () => { if (run !== G.run) return; hint(''); objective('Done.', 'Every dish is washed.'); after(1.2, () => { cv.remove(); $('#scene').innerHTML = ''; resolve(); }); }); }
      if (phoneBuzz && Math.hypot(p.x - 1120, p.y - 250) < 50) { phoneBuzz = null; stat('checkedPhone'); caption('you', '(jayden: "yo did u survive 💀")', { voice: false }); if (momHere) { after(1, () => { caption('mom', 'Phone. Down. Please.', { where: 'kitchen table' }); addMood(-3, 'checked your phone'); }); } }
    });
    addEventListener('pointerup', up); function up(e) {
      sponge.down = false;
      if (run !== G.run) { removeEventListener('pointerup', up); return; }
      if (state === 'drag') {
        const p = canvasPos(e, cv);
        if (p.x > 930 && p.y > 170 && p.y < 620) {
          rack.push(cur); done++; stat('dishesWashed'); sfx(cur.type === 'glass' ? 'glassclink' : cur.type === 'utensils' || cur.type === 'pot' ? 'clink' : 'ceramic'); objective(title, `${done} / ${total} on the rack`); state = 'next'; after(0.4, nextDish);
        } else { cur.x = 640; cur.y = 420; state = 'clean'; hint('Drag it to the drying rack →'); }
      }
    }
    cv.addEventListener('pointermove', e => {
      const p = canvasPos(e, cv); const now = performance.now();
      const d = Math.hypot(p.x - sponge.lx, p.y - sponge.ly); const dt = Math.max(16, now - lastMove) / 1000; lastMove = now;
      vel = lerp(vel, d / dt, 0.3);
      sponge.x = p.x; sponge.y = p.y;
      if (state === 'wash' && sponge.down && onDish(p.x, p.y)) {
        const L = toLocal(p.x, p.y); let hit = false;
        for (const s of cur.spots) {
          if (s.hp <= 0) continue;
          if (Math.hypot(L.x - s.x, L.y - s.y) < s.r + 34) {
            const rate = 0.0006 * (soap > 5 ? 1.7 : 1) * (s.hard && !cur.soaked ? 0.12 : 1);
            s.hp -= d * rate; hit = true;
            if (s.hp <= 0) { sfx('pop'); }
          }
        }
        if (hit) { if (Math.random() < 0.35) sfx(Math.random() < 0.5 ? 'scrub' : 'squish'); if (soap > 5 && Math.random() < 0.5) bubbles.push({ x: p.x + rand(-20, 20), y: p.y + rand(-20, 20), r: rand(4, 12), life: rand(1, 3) }); soap = Math.max(0, soap - d * 0.004); }
        if (dishClean(cur)) { state = 'rinse'; rinseT = 1.1; sfx('water'); hint(''); }
      }
      if (state === 'drag') {
        cur.x = p.x - drag.ox; cur.y = p.y - drag.oy;
        const slippery = soap > 60 && DISH_TYPES[cur.type].breaks;
        if (slippery && vel > 2400) { // it slips
          state = 'fall'; falling = { t: 0, x: cur.x, y: cur.y, vy: 0, rot: 0 }; hint('');
        }
      }
      sponge.lx = p.x; sponge.ly = p.y;
    });
    const MOM_LINES = [
      ['Use HOT water. Not warm. Hot.', 'annoyed'], ['Don\'t forget the forks. Every single fork.', 'neutral'], ['If you rinse them right after you eat, they don\'t get like this.', 'annoyed'],
      ['Rinse properly. I don\'t want to taste soap in my coffee tomorrow.', 'neutral'], ['I\'m not asking for much. I\'m asking for dishes.', 'annoyed'], ['You\'re doing fine. Keep going.', 'neutral'],
      ['Who used four glasses today? Four.', 'sus'], ['When I was your age I did these every night. Every night.', 'neutral'], ['That rack is going to fall over if you stack it like that.', 'annoyed'],
    ];
    let lineT = 30, convo = inspection ? 99 : 0;
    onUpdate(async (g, rdt) => {
      if (run !== G.run) return;
      soap = Math.max(0, soap - g * 0.35);
      lineT -= g; if (lineT <= 0 && state !== 'drain' && !inspection) { lineT = rand(45, 75); const L = pick(MOM_LINES); caption('mom', L[0], { where: momHere ? 'kitchen table' : 'living room', far: !momHere }); }
      momT -= g; if (momT <= 0) { momT = rand(40, 80); momHere = !momHere; }
      if (state === 'soak') { soakT -= g; if (soakT <= 0) { cur.soaked = true; state = 'wash'; sfx('ding'); hint('Soaked. It should come off now.'); } }
      if (state === 'rinse') { rinseT -= g; if (rinseT <= 0) { state = 'clean'; sfx('sparkle'); hint('Clean! Drag it to the drying rack →'); } }
      if (state === 'fall') {
        falling.t += rdt; falling.vy += 2200 * rdt; cur.y += falling.vy * rdt; cur.rot += 6 * rdt;
        if (cur.y > 760) { sfx(DISH_TYPES[cur.type].breaks ? 'shatter' : 'clank'); stat('dishesBroken'); shakeStage(); for (let i = 0; i < 30; i++) particles.push({ x: cur.x, y: 700, vx: rand(-400, 400), vy: rand(-500, -100), life: rand(0.5, 1.2), col: cur.type === 'mug' ? cur.mugCol : '#f4f1ea' }); state = 'next';
          const saidMom = S.stats.dishesBroken > 1 ? 'Another one?! Those were your grandmother\'s!' : 'WHAT was that?! ...Did you just break a plate?';
          caption('mom', saidMom, { loud: true, where: momHere ? 'kitchen table' : 'living room' }); addMood(-5, 'broke a dish');
          done++; objective(title, `${done} / ${total} (1 broken)`); after(1.6, nextDish); }
      }
      // dog event
      dogT -= g; if (dogT <= 0 && !dog) { dog = { state: 'in', x: -80, t: 0 }; sfx('whine'); hint('Biscuit wants to "help". You could let him lick a plate clean… if Mom isn\'t looking.'); }
      if (dog) { dog.t += g; if (dog.state === 'in') { dog.x = Math.min(150, dog.x + g * 200); if (dog.x >= 150) dog.state = 'wait'; } if (dog.state === 'wait' && dog.t > 30) { dog.state = 'out'; } if (dog.state === 'out') { dog.x -= g * 200; if (dog.x < -120) dog = null; } }
      // conversation while washing (realistic small talk)
      if (convo === 0 && G.time - T0 > 25 && state === 'wash') { convo = 1; const r = await choose('Mom: "So how was school today?"', ['"Fine."', '"Actually kind of good — we did a lab in science."', '"Can we not right now?"'], { timer: 12, clear: true }); if (r === 1) { addMood(4, 'talked to her'); caption('mom', 'Oh yeah? What kind of lab?', { where: 'kitchen table' }); } else if (r === 2) { addMood(-3); caption('mom', 'Okay. Fine.', { where: 'kitchen table' }); } else caption('mom', '"Fine." Great. Love that for me.', { where: 'kitchen table' }); }
      if (convo === 1 && G.time - T0 > 50 && state === 'wash') { convo = 2; phoneBuzz = { t: 0 }; sfx('buzz'); after(18, () => { phoneBuzz = null; }); }
      if (convo === 2 && G.time - T0 > 80 && state === 'wash' && !inspection) { convo = 3; const r = await choose('Mom: "Did you at least eat something after school?"', ['"Chips."', '"I made a sandwich."', '"Not hungry."'], { timer: 12, clear: true }); caption('mom', r === 1 ? 'Good. That explains the plate with the crust on it.' : r === 0 ? 'Chips aren\'t food.' : 'You\'re always "not hungry" until nine at night.', { where: 'kitchen table' }); }
      for (const b of bubbles) b.life -= g; bubbles = bubbles.filter(b => b.life > 0).slice(-160);
      for (const p of particles) { p.x += p.vx * rdt; p.y += p.vy * rdt; p.vy += 1500 * rdt; p.life -= rdt; } particles = particles.filter(p => p.life > 0);
      draw();
    });
    cv.addEventListener('dblclick', () => {
      if (!(dog && dog.state === 'wait' && state === 'wash' && ['plate', 'bowl'].includes(cur.type))) return;
      // double-click the dog while a plate is in the sink: hand it down
      if (Math.hypot(sponge.x - dog.x, sponge.y - 620) > 110) return;
      dog.state = 'lick'; sfx('whine'); for (const s of cur.spots) s.hp = 0;
      stat('dogLicks'); S.flags.dogLick = true;
      if (momHere && Math.random() < 0.7) { caption('mom', 'Did you just let the DOG lick that plate?! Wash it again. With soap. Twice.', { loud: true, where: 'kitchen table' }); addMood(-8, 'the dog "helped"'); for (const s of cur.spots) { s.hp = s.max * 0.6; } }
      else toast('🐶 Biscuit licked it spotless. Nobody saw.');
      after(2, () => { if (dog) dog.state = 'out'; });
      if (dishClean(cur)) { state = 'rinse'; rinseT = 1.1; }
    });
    function draw() {
      const P = Paint, m = P.minuteNow();
      // wall + window
      P.wall(c, 0, 0, 1280, 170, '#d8cfbf');
      P.sky(c, 470, 0, 340, 150, m); c.fillStyle = 'rgba(40,60,40,.8)'; c.beginPath(); c.moveTo(470, 150); for (let x = 470; x <= 810; x += 20) c.lineTo(x, 118 + Math.sin(x * 0.05) * 10); c.lineTo(810, 150); c.fill();
      c.strokeStyle = '#f4f0e8'; c.lineWidth = 10; c.strokeRect(470, -5, 340, 155); c.beginPath(); c.moveTo(640, 0); c.lineTo(640, 150); c.stroke();
      P.tiles(c, 0, 150, 470, 40); P.tiles(c, 810, 150, 470, 40);
      // countertop
      P.granite(c, 0, 170, 1280, 550, '#3b3835');
      c.fillStyle = P.lin(c, 0, 170, 0, 260, [[0, 'rgba(0,0,0,.35)'], [1, 'rgba(0,0,0,0)']]); c.fillRect(0, 170, 1280, 90);
      c.fillStyle = P.rad(c, 640, 60, 50, 700, [[0, 'rgba(255,240,210,.18)'], [1, 'rgba(0,0,0,0)']]); c.fillRect(0, 170, 1280, 550);
      // sink basin
      c.fillStyle = '#2a2826'; P.rr(c, 372, 212, 536, 436, 34); c.fill();
      P.steel(c, 380, 220, 520, 420, 30);
      c.save(); P.rr(c, 380, 220, 520, 420, 30); c.clip();
      c.fillStyle = P.rad(c, 640, 430, 40, 330, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.45)']]); c.fillRect(380, 220, 520, 420);
      // water
      const level = state === 'draining' ? 0 : 1;
      c.fillStyle = `rgba(150,180,195,${0.35 * level})`; c.fillRect(380, 220, 520, 420);
      c.strokeStyle = `rgba(255,255,255,${0.12 * level})`; c.lineWidth = 2; for (let i = 0; i < 6; i++) { c.beginPath(); c.ellipse(640, 430, 60 + i * 45 + (G.time * 20 % 45), 40 + i * 32 + (G.time * 14 % 32), 0, 0, 7); c.stroke(); }
      // foam at edges proportional to soap
      for (let i = 0; i < soap * 1.2; i++) { const a = i * 2.39996, rx = 250 + (i % 7) * 4, ry = 200 + (i % 5) * 3; const x = 640 + Math.cos(a) * rx * rand(0.9, 1), y = 430 + Math.sin(a) * ry * rand(0.9, 1); c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.arc(x, y, 8 + (i % 4) * 3, 0, 7); c.fill(); }
      c.restore();
      P.steam(c, 640, 330, G.time, 4, 140);
      // drain
      c.fillStyle = P.rad(c, 640, 520, 4, 28, [[0, '#222'], [0.6, '#555'], [1, '#999']]); c.beginPath(); c.arc(640, 520, 26, 0, 7); c.fill();
      if (state === 'drain') { c.strokeStyle = `rgba(255,220,80,${0.5 + Math.sin(G.time * 6) * 0.4})`; c.lineWidth = 4; c.beginPath(); c.arc(640, 520, 38, 0, 7); c.stroke(); }
      if (state === 'draining') { c.strokeStyle = 'rgba(255,255,255,.4)'; c.lineWidth = 3; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(640, 520, 20 + i * 12, G.time * 8 + i, G.time * 8 + i + 2); c.stroke(); } }
      // faucet
      c.fillStyle = P.lin(c, 610, 0, 670, 0, [[0, '#8e969c'], [0.4, '#f4f6f7'], [1, '#6e767c']]); P.rr(c, 612, 150, 56, 80, 12); c.fill();
      P.rr(c, 626, 160, 28, 120, 10); c.fill();
      if (state === 'rinse') { c.fillStyle = P.lin(c, 630, 0, 650, 0, [[0, 'rgba(200,230,255,.3)'], [0.5, 'rgba(255,255,255,.8)'], [1, 'rgba(200,230,255,.3)']]); c.fillRect(632, 280, 16, 140); }
      // dish towel draped on the counter edge
      c.fillStyle = P.lin(c, 980, 600, 1130, 720, [[0, '#d8dfe6'], [1, '#98a4b0']]); c.beginPath(); c.moveTo(990, 598); c.lineTo(1130, 604); c.lineTo(1122, 720); c.lineTo(1000, 720); c.fill(); c.fillStyle = 'rgba(180,40,40,.6)'; c.fillRect(994, 628, 132, 6); c.fillRect(996, 640, 130, 3); P.grain(c, 990, 598, 140, 122, 0.1, 5);
      // window reflection on the counter
      c.fillStyle = 'rgba(255,255,255,.05)'; c.beginPath(); c.moveTo(470, 170); c.lineTo(810, 170); c.lineTo(900, 215); c.lineTo(380, 215); c.fill();
      if (Math.sin(G.time * 1.7) > 0.97) { c.fillStyle = 'rgba(200,230,255,.8)'; c.beginPath(); c.ellipse(640, 286, 3, 5, 0, 0, 7); c.fill(); }
      // soap bottle
      c.fillStyle = P.lin(c, 900, 0, 950, 0, [[0, '#2f8a4a'], [0.4, '#6fd08a'], [1, '#1f5a30']]); P.rr(c, 902, 190, 46, 90, 10); c.fill(); c.fillStyle = '#eee'; c.fillRect(915, 172, 20, 20); c.fillRect(930, 172, 26, 6);
      // dirty stack (left)
      const left = queue.length;
      for (let i = 0; i < Math.min(left, 10); i++) { c.fillStyle = P.lin(c, 90, 0, 330, 0, [[0, '#cfcac0'], [0.5, '#fbfaf7'], [1, '#bdb8ae']]); c.beginPath(); c.ellipse(210, 480 - i * 14, 130, 34, 0, 0, 7); c.fill(); c.strokeStyle = 'rgba(0,0,0,.15)'; c.stroke(); c.fillStyle = 'rgba(140,60,30,.35)'; c.beginPath(); c.ellipse(190 + (i * 37 % 60), 476 - i * 14, 30, 8, 0, 0, 7); c.fill(); }
      c.fillStyle = '#fff'; c.font = '600 16px system-ui'; c.textAlign = 'center'; c.fillText(left + ' left', 210, 560);
      // drying rack (right)
      c.strokeStyle = '#c9ced2'; c.lineWidth = 4; P.rr(c, 950, 280, 290, 260, 12); c.stroke();
      for (let i = 0; i < 12; i++) { c.beginPath(); c.moveTo(970 + i * 22, 300); c.lineTo(970 + i * 22, 520); c.stroke(); }
      rack.slice(-12).forEach((d, i) => { c.fillStyle = d.type === 'mug' ? d.mugCol : d.type === 'pot' || d.type === 'utensils' ? '#b8bfc4' : d.type === 'board' ? '#c9975e' : d.type === 'glass' ? 'rgba(200,225,235,.7)' : '#f4f1ea'; c.beginPath(); c.ellipse(982 + i * 22, 410, 9, 95, 0, 0, 7); c.fill(); c.strokeStyle = 'rgba(0,0,0,.2)'; c.lineWidth = 1; c.stroke(); c.lineWidth = 4; c.strokeStyle = '#c9ced2'; });
      c.fillStyle = 'rgba(255,255,255,.5)'; c.font = '14px system-ui'; c.fillText('drying rack', 1095, 565);
      // phone on counter
      if (phoneBuzz) { const sh = Math.sin(G.time * 60) * 2; c.fillStyle = '#111'; P.rr(c, 1085 + sh, 200, 70, 120, 10); c.fill(); c.fillStyle = '#3a78d8'; P.rr(c, 1090 + sh, 206, 60, 108, 7); c.fill(); c.fillStyle = '#fff'; c.font = '11px system-ui'; c.fillText('jayden', 1120 + sh, 250); }
      // current dish
      if (cur && state !== 'next' && state !== 'drain' && state !== 'draining') drawDish(c, cur, cur.x, cur.y, G.time, { wet: state === 'rinse' || state === 'clean' || state === 'drag', soaking: state === 'soak' });
      if (state === 'soak') { c.strokeStyle = '#7cf'; c.lineWidth = 8; c.beginPath(); c.arc(640, 420, 60, -Math.PI / 2, -Math.PI / 2 + (1 - soakT / 5) * 6.283); c.stroke(); c.fillStyle = '#fff'; c.font = '700 22px system-ui'; c.fillText(Math.ceil(soakT) + 's', 640, 428); }
      if (state === 'clean') { c.fillStyle = `rgba(255,255,255,${0.5 + Math.sin(G.time * 8) * 0.4})`; for (let i = 0; i < 5; i++) { const a = G.time * 2 + i * 1.3; const x = cur.x + Math.cos(a) * 110, y = cur.y + Math.sin(a) * 80; c.beginPath(); c.moveTo(x, y - 10); c.lineTo(x + 3, y); c.lineTo(x, y + 10); c.lineTo(x - 3, y); c.fill(); } }
      // bubbles
      for (const b of bubbles) { c.strokeStyle = `rgba(255,255,255,${Math.min(1, b.life) * 0.7})`; c.lineWidth = 1.5; c.beginPath(); c.arc(b.x, b.y, b.r, 0, 7); c.stroke(); c.fillStyle = `rgba(255,255,255,${Math.min(1, b.life) * 0.35})`; c.beginPath(); c.arc(b.x - b.r * .3, b.y - b.r * .3, b.r * .3, 0, 7); c.fill(); }
      for (const p of particles) { c.fillStyle = p.col; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x + 8, p.y + 3); c.lineTo(p.x + 2, p.y + 9); c.fill(); }
      // dog
      if (dog) { c.save(); c.translate(dog.x, 690); c.fillStyle = P.rad(c, 0, -40, 5, 90, [[0, '#d69a5a'], [1, '#7a4a20']]); c.beginPath(); c.ellipse(0, -30, 70, 60, 0, 0, 7); c.fill(); c.fillStyle = '#6a4018'; c.beginPath(); c.ellipse(-58, -40, 20, 40, 0.3, 0, 7); c.ellipse(58, -40, 20, 40, -0.3, 0, 7); c.fill(); c.fillStyle = '#111'; c.beginPath(); c.arc(-22, -50, 7, 0, 7); c.arc(22, -50, 7, 0, 7); c.ellipse(0, -18, 12, 8, 0, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(-24, -52, 2, 0, 7); c.arc(20, -52, 2, 0, 7); c.fill(); if (dog.state === 'lick') { c.fillStyle = '#e87a8a'; c.beginPath(); c.ellipse(0, 2, 10, 14 + Math.sin(G.time * 20) * 4, 0, 0, 7); c.fill(); } c.restore(); if (dog.state === 'wait') { c.fillStyle = '#fff'; c.font = '13px system-ui'; c.fillText('double-click Biscuit to hand him the plate', 250, 705); } }
      // soap meter
      c.fillStyle = '#0008'; P.rr(c, 900, 290, 12, 110, 6); c.fill(); c.fillStyle = '#7fd'; c.fillRect(902, 398 - soap * 1.06, 8, soap * 1.06);
      // Mom presence
      c.fillStyle = '#000a'; P.rr(c, 20, 640, 250, 60, 10); c.fill(); c.fillStyle = momHere ? '#ffb3cf' : '#8a8'; c.font = '600 15px system-ui'; c.textAlign = 'left'; c.fillText(momHere ? '👀 Mom is at the kitchen table' : '📺 Mom is in the living room', 34, 676); c.textAlign = 'center';
      // sponge cursor
      c.save(); c.translate(sponge.x, sponge.y); c.rotate(-0.25 + (sponge.down ? Math.sin(G.time * 30) * 0.08 : 0));
      P.shadow(c, 10, 'rgba(0,0,0,.4)', 4, 6); c.fillStyle = P.lin(c, 0, -30, 0, 30, [[0, '#ffe36a'], [1, '#e0b52a']]); P.rr(c, -44, -26, 88, 52, 10); c.fill(); P.noShadow(c);
      c.fillStyle = P.lin(c, 0, -30, 0, -10, [[0, '#3e8a3a'], [1, '#2a6a2a']]); P.rr(c, -44, -26, 88, 16, 8); c.fill();
      c.fillStyle = 'rgba(150,110,20,.35)'; for (let i = 0; i < 18; i++) { c.beginPath(); c.arc(-36 + (i * 17) % 72, -4 + (i * 11) % 26, 2, 0, 7); c.fill(); }
      c.restore();
      P.vignette(c, 1280, 720, 0.35);
    }
  });
}
async function chDishes() {
  const q = [];
  const types = ['plate', 'mug', 'pan'];
  for (const t of types) q.push(makeDish(t));
  Music.play(SONGS.chores); Ambience.start('kitchen');
  await say('mom', S.flags.rude ? 'Three things. A plate, your mug, and the lasagna pan. And don\'t even think about your phone.' : 'It\'s just three things. A plate, your mug, and the lasagna pan. Scrub, rinse, rack.', { mood: S.flags.rude ? 'angry' : 'neutral' });
  S.stats.dishStart = S.pathTime;
  await dishGame(q, { title: 'Wash every dish in the sink' });
  addMood(6, 'dishes done');
}
// ---------------- chapter 2: inspection ----------------
async function chInspect() {
  const { c } = paintCanvas();
  onUpdate(() => { const P = Paint; P.granite(c, 0, 0, 1280, 720, '#3b3835'); P.vignette(c, 1280, 720, 0.6); c.strokeStyle = '#c9ced2'; c.lineWidth = 5; P.rr(c, 340, 180, 600, 360, 16); c.stroke(); for (let i = 0; i < 20; i++) { c.fillStyle = i % 5 === 0 ? '#b8322e' : '#f4f1ea'; c.beginPath(); c.ellipse(370 + i * 28, 360, 11, 140, 0, 0, 7); c.fill(); c.strokeStyle = 'rgba(0,0,0,.2)'; c.lineWidth = 1; c.stroke(); } });
  await say('mom', 'Okay. Let me see.', { mood: 'sus' });
  sfx('clank'); await wait(1); sfx('clank'); await wait(0.8);
  Ambience.start('kitchen');
  const n = (S.flags.lied || S.flags.rude ? 2 : 1) + (S.flags.dogLick ? 1 : 0);
  const notes = ['This one still has egg on it.', 'There\'s a coffee ring in this mug. Look.', 'This fork has... what is that? Is that cheese?', 'You missed the whole bottom of this bowl.', 'This glass has a lip print on it.'];
  await say('mom', notes[0] + (n > 1 ? ' And this one.' : ''), { mood: 'annoyed' });
  if (S.flags.dogLick) await say('mom', 'And this plate smells like dog breath. I don\'t even want to know.', { mood: 'sus' });
  if (S.stats.dishesBroken) await say('mom', `And we\'re down ${S.stats.dishesBroken} dish${S.stats.dishesBroken > 1 ? 'es' : ''}. We\'ll talk about that.`, { mood: 'annoyed' });
  await say('mom', 'Redo these. Properly this time.', { mood: 'neutral' });
  const q = []; const t = ['plate', 'mug', 'utensils', 'bowl', 'glass']; for (let i = 0; i < n; i++) { const d = makeDish(t[i % t.length], 0.4); q.push(d); }
  clearScene(); addMood(-n, 'missed spots');
  await dishGame(q, { title: 'Redo the dishes Mom handed back', inspection: true });
  await say('mom', 'Better. Thank you.', { mood: 'neutral' });
  await say('mom', 'Now go fold your laundry. It\'s been sitting in the basket for three days. It\'s clean — it\'s just sad.', { mood: 'neutral' });
  await fadeOut(); clearScene(); await fadeIn();
}
// ---------------- chapter 3: laundry ----------------
const CLOTH = {
  tee: {
    steps: [
      [[-55, -150], [-30, -128], [0, -122], [30, -128], [55, -150], [150, -110], [185, -40], [120, -15], [110, -40], [110, 150], [-110, 150], [-110, -40], [-120, -15], [-185, -40], [-150, -110]],
      [[-40, -142], [0, -122], [30, -128], [55, -150], [150, -110], [185, -40], [120, -15], [110, -40], [110, 150], [-40, 150]],
      [[-40, -142], [40, -142], [40, 150], [-40, 150]],
      [[-40, 0], [40, 0], [40, 150], [-40, 150]],
    ],
    folds: [{ from: [-160, -60], to: [-10, -60], line: 'v', at: -40 }, { from: [160, -60], to: [10, -60], line: 'v', at: 40 }, { from: [0, 135], to: [0, -110], line: 'h', at: 0 }],
    layers: [[], [[[-40, -142], [30, -140], [30, 140], [-40, 150]]], [[[-40, -142], [30, -140], [30, 140], [-40, 150]], [[40, -142], [-30, -140], [-30, 140], [40, 150]]], [[[-40, 0], [40, 0], [40, 145], [-40, 145]]]],
  },
  pants: {
    steps: [
      [[-95, -170], [95, -170], [108, 170], [22, 170], [0, -40], [-22, 170], [-108, 170]],
      [[0, -170], [95, -170], [108, 170], [22, 170], [0, -40]],
      [[0, -170], [98, -170], [102, 0], [2, 0]],
      [[0, -170], [98, -170], [100, -85], [2, -85]],
    ],
    folds: [{ from: [-100, 60], to: [60, 60], line: 'v', at: 0 }, { from: [60, 160], to: [60, -120], line: 'h', at: 0 }, { from: [50, -10], to: [50, -160], line: 'h', at: -85 }],
    layers: [[], [[[0, -170], [95, -170], [104, 165], [30, 165]]], [[[2, -80], [98, -80], [100, 0], [2, 0]]], [[[2, -170], [98, -170], [100, -85], [2, -85]]]],
    pocket: [-60, -120],
  },
  towel: {
    steps: [
      [[-170, -110], [170, -110], [170, 110], [-170, 110]],
      [[-170, -110], [0, -110], [0, 110], [-170, 110]],
      [[-170, -110], [0, -110], [0, 0], [-170, 0]],
      [[-170, -110], [-85, -110], [-85, 0], [-170, 0]],
    ],
    folds: [{ from: [150, 0], to: [-120, 0], line: 'v', at: 0 }, { from: [-85, 95], to: [-85, -90], line: 'h', at: 0 }, { from: [-10, -55], to: [-160, -55], line: 'v', at: -85 }],
    layers: [[], [[[-170, -110], [-5, -110], [-5, 110], [-170, 110]]], [[[-170, -105], [0, -105], [0, 0], [-170, 0]]], [[[-170, -110], [-85, -110], [-85, 0], [-170, 0]]]],
  },
};
function clothPoly(c, pts) { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); }
function drawCloth(c, it, x, y, t) {
  const P = Paint, def = CLOTH[it.kind], st = it.step;
  c.save(); c.translate(x, y); c.rotate(it.rot || 0); c.scale(it.sc || 1, it.sc || 1);
  P.shadow(c, 14, 'rgba(0,0,0,.35)', 4, 8);
  clothPoly(c, def.steps[st]);
  c.fillStyle = P.lin(c, -150, -150, 150, 150, [[0, P.shade(it.col, 30)], [0.5, it.col], [1, P.shade(it.col, -30)]]); c.fill(); P.noShadow(c);
  c.save(); clothPoly(c, def.steps[st]); c.clip();
  if (it.kind === 'towel') { c.fillStyle = P.shade(it.col, -40); c.fillRect(-200, 60, 400, 22); c.fillRect(-200, -82, 400, 22); }
  if (it.kind === 'tee' && st === 0 && it.print) { c.fillStyle = 'rgba(255,255,255,.8)'; c.font = '900 30px system-ui'; c.textAlign = 'center'; const w = c.measureText(it.print).width; c.save(); c.scale(Math.min(1, 180 / w), 1); c.fillText(it.print, 0, 10); c.restore(); }
  if (it.kind === 'pants') { c.strokeStyle = 'rgba(255,220,150,.35)'; c.lineWidth = 2; c.setLineDash([5, 4]); clothPoly(c, def.steps[st]); c.stroke(); c.setLineDash([]); }
  // wrinkles
  c.strokeStyle = 'rgba(0,0,0,.12)'; c.lineWidth = 2; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(-100 + i * 37, -90 + (i * 53) % 160); c.quadraticCurveTo(-80 + i * 37, -60 + (i * 53) % 160, -60 + i * 37, -80 + (i * 53) % 160); c.stroke(); }
  // folded-over layers are a bit darker with a crease line
  for (const L of def.layers[st]) { clothPoly(c, L); c.fillStyle = 'rgba(0,0,0,.12)'; c.fill(); c.strokeStyle = 'rgba(255,255,255,.15)'; c.lineWidth = 2; c.stroke(); }
  Paint.grain(c, -220, -220, 440, 440, 0.12, 9);
  c.restore();
  if (it.kind === 'pants' && st === 0 && !it.pocketChecked) { c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 2; c.beginPath(); c.moveTo(-90, -140); c.quadraticCurveTo(-60, -100, -30, -140); c.stroke(); }
  c.restore();
}
function drawSock(c, s) {
  const P = Paint; c.save(); c.translate(s.x, s.y); c.rotate(s.rot);
  const L = s.crew ? 110 : 70;
  P.shadow(c, 8, 'rgba(0,0,0,.35)', 2, 5);
  c.beginPath(); c.moveTo(-22, -L); c.lineTo(22, -L); c.lineTo(22, 20); c.quadraticCurveTo(22, 40, 50, 42); c.lineTo(70, 44); c.quadraticCurveTo(92, 48, 90, 68); c.quadraticCurveTo(86, 84, 60, 82); c.lineTo(0, 80); c.quadraticCurveTo(-24, 78, -22, 50); c.closePath();
  c.fillStyle = P.lin(c, -30, 0, 30, 0, [[0, P.shade(s.col, -25)], [0.5, s.col], [1, P.shade(s.col, -30)]]); c.fill(); P.noShadow(c);
  c.save(); c.clip();
  if (s.pat === 'stripe') { c.fillStyle = s.col2; for (let i = 0; i < 5; i++) c.fillRect(-30, -L + 10 + i * 18, 60, 7); }
  if (s.pat === 'dots') { c.fillStyle = s.col2; for (let i = 0; i < 12; i++) { c.beginPath(); c.arc(-14 + (i % 3) * 14, -L + 12 + Math.floor(i / 3) * 22, 3.5, 0, 7); c.fill(); } }
  c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(-22, -L, 44, 12);
  c.fillStyle = s.heel || 'rgba(0,0,0,.12)'; c.beginPath(); c.arc(-4, 58, 22, 0, 7); c.fill(); c.beginPath(); c.arc(78, 64, 18, 0, 7); c.fill();
  Paint.grain(c, -40, -130, 140, 220, 0.14, 4);
  c.restore();
  if (s.sel) { c.strokeStyle = '#ffd24a'; c.lineWidth = 4; c.stroke(); }
  c.restore();
}
function laundryGame() {
  return new Promise(resolve => {
    const run = G.run; const { cv, c } = paintCanvas();
    const SOCKS = [['#f2f2f0', null, 'plain', 1], ['#1c1c20', null, 'plain', 1], ['#9a9aa0', '#eee', 'stripe', 1], ['#c0392b', '#fff', 'dots', 0], ['#2e5b8a', '#ffd24a', 'stripe', 1], ['#f2f2f0', '#c0392b', 'stripe', 0], ['#6a8a3a', null, 'plain', 0], ['#e8a0b8', '#fff', 'dots', 0], ['#1c1c20', '#888', 'stripe', 0]];
    const seq = ['tee', 'pants', 'towel', 'tee', 'socks', 'pants']; // laundry is exactly 6 items
    const prints = ['GYM', 'NASA', '', 'SUMMER CAMP 2024', 'BAND', ''];
    const cols = ['#2f5d8a', '#b8322e', '#e8e2d6', '#3a6a4a', '#222226', '#7a5a9a', '#d9a13a', '#5a5a60'];
    const pocketFinds = [['a crumpled $5 bill', 'money'], ['your missing earbud', 'earbud'], ['a note from Mia: "u owe me a pencil"', null], ['a gum wrapper', null], ['a receipt from the gas station', null]];
    let idx = 0, cur = null, socks = null, sel = null, dragS = null, pile = [], stackN = 0, anim = null, pocketI = 0;
    const next = () => {
      if (idx >= seq.length) { objective('All folded.', ''); hint(''); after(1.2, () => { if (run === G.run) { $('#scene').innerHTML = ''; resolve(); } }); cur = null; socks = null; return; }
      const k = seq[idx++];
      objective('Fold your laundry', `${idx} / ${seq.length}`);
      if (k === 'socks') {
        const n = 4; const chosen = shuffle(SOCKS.slice()).slice(0, n); socks = [];
        chosen.forEach((d, i) => { for (let j = 0; j < 2; j++) socks.push({ id: i, col: d[0], col2: d[1], pat: d[2], crew: d[3], x: rand(260, 1000), y: rand(220, 560), rot: rand(-2, 2) }); });
        cur = null; hint('Match the socks: click one, then its twin.');
      } else {
        cur = { kind: k, step: 0, col: pick(cols), rot: rand(-0.06, 0.06), print: k === 'tee' ? pick(prints) : '', x: 620, y: 380, pocketChecked: k !== 'pants' };
        hint(k === 'pants' ? 'Check the pockets first (click the pocket), then follow the arrows.' : 'Drag along each arrow to fold.');
      }
    };
    next();
    let press = null;
    cv.addEventListener('pointerdown', e => {
      const p = canvasPos(e, cv);
      if (socks) {
        for (let i = socks.length - 1; i >= 0; i--) { const s = socks[i]; if (Math.hypot(p.x - s.x - 30, p.y - s.y) < 60) {
          if (!sel) { sel = s; s.sel = true; sfx('tap'); }
          else if (sel === s) { s.sel = false; sel = null; }
          else if (sel.id === s.id) { sfx('rustle'); sfx('good'); socks = socks.filter(x => x !== s && x !== sel); sel = null; stackN++; stat('sockPairs'); if (!socks.length) { socks = null; after(0.5, next); } }
          else { sfx('wrong'); sel.sel = false; sel = null; stat('sockMiss'); if ((S.stats.sockMiss || 0) % 4 === 1) caption('mom', 'Those don\'t match. Look at them.', { where: 'hallway' }); }
          return; } }
        return;
      }
      if (!cur || anim) return;
      const lx = p.x - cur.x, ly = p.y - cur.y;
      if (!cur.pocketChecked && Math.hypot(lx - CLOTH.pants.pocket[0], ly - CLOTH.pants.pocket[1]) < 45) {
        cur.pocketChecked = true; const f = pocketFinds[pocketI++ % pocketFinds.length]; sfx('paper'); toast('Found ' + f[0]); if (f[1]) S.flags[f[1]] = true; hint('Now fold it.'); return;
      }
      if (!cur.pocketChecked) { hint('Mom always says: check the pockets first. Click the back pocket.'); sfx('wrong'); return; }
      const F = CLOTH[cur.kind].folds[cur.step];
      if (F && Math.hypot(lx - F.from[0], ly - F.from[1]) < 60) press = { x: p.x, y: p.y };
    });
    cv.addEventListener('pointerup', e => {
      if (!press || !cur) return; const p = canvasPos(e, cv);
      const F = CLOTH[cur.kind].folds[cur.step]; const ax = F.to[0] - F.from[0], ay = F.to[1] - F.from[1], L = Math.hypot(ax, ay);
      const proj = ((p.x - press.x) * ax + (p.y - press.y) * ay) / L; press = null;
      if (proj > L * 0.55) { sfx('fold'); sfx('rustle'); anim = { t: 0 }; }
      else { sfx('wrong'); hint('Drag all the way along the arrow.'); }
    });
    onUpdate((g, rdt) => {
      if (anim) { anim.t += rdt; if (anim.t > 0.22) { anim = null; cur.step++; if (cur.step >= CLOTH[cur.kind].steps.length - 1) { stat('clothesFolded'); pile.push(cur); stackN++; const done = cur; cur = null; after(0.35, next); } } }
      draw();
    });
    function draw() {
      const P = Paint;
      // bed: duvet with quilting and soft light
      c.fillStyle = '#2a2622'; c.fillRect(0, 0, 1280, 720);
      P.wood(c, 0, 0, 1280, 720, '#5a4030', '#2e2016', false, 31);
      P.wood(c, 40, 0, 1200, 40, '#4a3222', '#241810', true, 8);
      c.fillStyle = P.lin(c, 0, 0, 1280, 720, [[0, '#d2dae3'], [0.5, '#b4bfcc'], [1, '#8a96a6']]); P.rr(c, 60, 40, 1160, 700, 30); c.fill();
      // soft duvet folds: light ridges + shadow troughs
      for (let i = 0; i < 9; i++) { const y = 90 + i * 80; c.fillStyle = 'rgba(40,50,70,.10)'; c.beginPath(); c.moveTo(60, y + 16); c.bezierCurveTo(360, y + 4, 760, y + 36, 1220, y + 14); c.lineTo(1220, y + 34); c.bezierCurveTo(760, y + 56, 360, y + 24, 60, y + 36); c.fill(); c.strokeStyle = 'rgba(255,255,255,.28)'; c.lineWidth = 3; c.beginPath(); c.moveTo(60, y); c.bezierCurveTo(360, y - 12, 760, y + 20, 1220, y - 2); c.stroke(); }
      P.grain(c, 60, 40, 1160, 700, 0.1, 6);
      for (const px of [200, 560]) { P.shadow(c, 20, 'rgba(0,0,0,.25)', 0, 10); c.fillStyle = P.rad(c, px + 120, 80, 20, 240, [[0, '#ffffff'], [0.7, '#e6eaee'], [1, '#c4ccd4']]); P.rr(c, px, 44, 300, 130, 55); c.fill(); P.noShadow(c); c.strokeStyle = 'rgba(0,0,0,.08)'; c.lineWidth = 2; c.beginPath(); c.moveTo(px + 30, 110); c.quadraticCurveTo(px + 150, 96, px + 270, 112); c.stroke(); }
      P.glow(c, 1150, 60, 420, 'rgba(255,220,160,.12)');
      // laundry basket (left)
      c.fillStyle = P.lin(c, 0, 470, 0, 720, [[0, '#e8e2d6'], [1, '#b8b0a0']]); P.rr(c, 70, 470, 180, 230, 20); c.fill();
      c.strokeStyle = 'rgba(0,0,0,.15)'; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(80, 500 + i * 34); c.lineTo(240, 500 + i * 34); c.stroke(); }
      const left = seq.length - idx; for (let i = 0; i < left; i++) { const x = 110 + (i * 47) % 110, y = 492 - (i % 3) * 16, col = cols[i % cols.length]; c.save(); c.translate(x, y); c.rotate(i * 0.7); P.shadow(c, 6, 'rgba(0,0,0,.3)', 2, 3); c.fillStyle = P.rad(c, -10, -8, 4, 60, [[0, P.shade(col, 30)], [1, P.shade(col, -40)]]); c.beginPath(); c.moveTo(-50, 0); c.bezierCurveTo(-46, -30, -10, -28, 0, -20); c.bezierCurveTo(14, -32, 48, -24, 52, 2); c.bezierCurveTo(50, 26, 10, 30, 0, 22); c.bezierCurveTo(-18, 30, -52, 22, -50, 0); c.fill(); P.noShadow(c); c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-30, -6); c.quadraticCurveTo(-4, 4, 26, -10); c.moveTo(-20, 10); c.quadraticCurveTo(6, 16, 30, 8); c.stroke(); c.restore(); }
      // folded stack (right)
      pile.slice(-9).forEach((it, i) => { c.fillStyle = P.lin(c, 1030, 0, 1190, 0, [[0, P.shade(it.col, -20)], [0.5, it.col], [1, P.shade(it.col, -30)]]); P.rr(c, 1030, 600 - i * 24, 160, 26, 6); c.fill(); c.strokeStyle = 'rgba(0,0,0,.2)'; c.lineWidth = 1; c.stroke(); });
      c.fillStyle = '#223'; c.font = '600 15px system-ui'; c.textAlign = 'center'; c.fillText('folded: ' + (S.stats.clothesFolded || 0), 1110, 660);
      if (cur) {
        const a = anim ? anim.t / 0.22 : 0;
        drawCloth(c, Object.assign({}, cur, { sc: 1 - a * 0.08 }), cur.x, cur.y, G.time);
        const F = CLOTH[cur.kind].folds[cur.step];
        if (F && cur.pocketChecked && !anim) {
          c.save(); c.translate(cur.x, cur.y);
          c.setLineDash([10, 8]); c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 3; c.beginPath();
          if (F.line === 'v') { c.moveTo(F.at, -200); c.lineTo(F.at, 200); } else { c.moveTo(-200, F.at); c.lineTo(200, F.at); } c.stroke(); c.setLineDash([]);
          const k = (G.time * 0.8) % 1; const ax = lerp(F.from[0], F.to[0], k), ay = lerp(F.from[1], F.to[1], k);
          c.strokeStyle = '#ffd24a'; c.lineWidth = 6; c.lineCap = 'round'; c.beginPath(); c.moveTo(F.from[0], F.from[1]); c.lineTo(F.to[0], F.to[1]); c.stroke();
          const ang = Math.atan2(F.to[1] - F.from[1], F.to[0] - F.from[0]); c.fillStyle = '#ffd24a'; c.beginPath(); c.moveTo(F.to[0] + Math.cos(ang) * 16, F.to[1] + Math.sin(ang) * 16); c.lineTo(F.to[0] + Math.cos(ang + 2.4) * 18, F.to[1] + Math.sin(ang + 2.4) * 18); c.lineTo(F.to[0] + Math.cos(ang - 2.4) * 18, F.to[1] + Math.sin(ang - 2.4) * 18); c.fill();
          c.fillStyle = 'rgba(255,210,74,.9)'; c.beginPath(); c.arc(ax, ay, 9, 0, 7); c.fill();
          c.restore();
        }
        if (!cur.pocketChecked) { c.strokeStyle = `rgba(255,210,74,${0.5 + Math.sin(G.time * 6) * 0.4})`; c.lineWidth = 4; c.beginPath(); c.arc(cur.x + CLOTH.pants.pocket[0], cur.y + CLOTH.pants.pocket[1], 40, 0, 7); c.stroke(); }
      }
      if (socks) socks.forEach(s => drawSock(c, s));
      P.vignette(c, 1280, 720, 0.4);
    }
  });
}
async function chLaundry() {
  Music.play(SONGS.chores); Ambience.start('laundry');
  const { c } = paintCanvas();
  await wait(0.2); clearScene();
  await laundryGame();
  addMood(5, 'laundry folded');
  if (S.flags.money) await say('you', '(You found five bucks in your jeans. Nice.)', { mood: 'happy', voice: false });
  await say('mom', S.flags.rude ? 'Good. Trash next. Bag, curb, recycling. Go.' : 'Look at that. It fits in the drawer now. Okay — trash and recycling, and then you\'re almost free.', { mood: S.flags.rude ? 'annoyed' : 'happy' });
  await fadeOut(); clearScene(); await fadeIn();
}
// ---------------- chapter 4: trash ----------------
function drawPerson(c, x, y, t, o = {}) {
  const P = Paint, walk = o.walk ? Math.sin(t * 9) : 0;
  c.save(); c.translate(x, y); if (o.flip) c.scale(-1, 1);
  c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(0, 0, 34, 7, 0, 0, 7); c.fill();
  // legs
  c.strokeStyle = o.pants || '#2c3440'; c.lineWidth = 16; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-4, -80); c.lineTo(-4 + walk * 16, -8); c.moveTo(4, -80); c.lineTo(4 - walk * 16, -8); c.stroke();
  c.fillStyle = '#eee'; c.beginPath(); c.ellipse(-4 + walk * 16 + 6, -6, 13, 6, 0, 0, 7); c.ellipse(4 - walk * 16 + 6, -6, 13, 6, 0, 0, 7); c.fill();
  // torso (hoodie)
  c.fillStyle = P.lin(c, -26, 0, 26, 0, [[0, P.shade(o.shirt || '#2f5d48', -25)], [0.5, o.shirt || '#2f5d48'], [1, P.shade(o.shirt || '#2f5d48', -40)]]);
  P.rr(c, -24, -150, 48, 78, 16); c.fill();
  // arm (carrying)
  c.strokeStyle = P.shade(o.shirt || '#2f5d48', -15); c.lineWidth = 13; c.beginPath(); c.moveTo(10, -140); c.lineTo(22 - walk * 4, -95); c.lineTo(30, -70); c.stroke();
  // head
  c.fillStyle = P.rad(c, -4, -176, 2, 24, [[0, '#f0c8a4'], [1, '#c89872']]); c.beginPath(); c.ellipse(2, -172, 19, 22, 0, 0, 7); c.fill();
  c.fillStyle = o.hair || '#211a16'; c.beginPath(); c.ellipse(-2, -184, 20, 14, 0, Math.PI, 0); c.fill(); c.fillRect(-20, -186, 12, 16);
  c.fillStyle = '#2a1a10'; c.beginPath(); c.arc(12, -174, 2, 0, 7); c.fill();
  c.restore();
}
async function chTrash() {
  Music.play(SONGS.chores); Ambience.start('kitchen');
  // part A — tie and lift the bag
  await new Promise(resolve => {
    const run = G.run; const { cv, c } = paintCanvas();
    let ends = [{ x: 470, y: 330, tied: false }, { x: 810, y: 330, tied: false }], drag = null, knot = false, lift = 0, liftV = 0, ripped = false, spill = [], lastY = 0, lastT = 0, done = false;
    objective('Take out the kitchen trash', 'Drag both drawstrings to the middle to tie the bag.');
    cv.addEventListener('pointerdown', e => {
      const p = canvasPos(e, cv);
      if (spill.length) { const i = spill.findIndex(s => Math.hypot(s.x - p.x, s.y - p.y) < 40); if (i >= 0) { spill.splice(i, 1); sfx('bag'); if (!spill.length) { hint('Okay. Now lift it slowly.'); } } return; }
      if (!knot) { drag = ends.find(en => !en.tied && Math.hypot(en.x - p.x, en.y - p.y) < 45) || null; }
      else if (Math.hypot(p.x - 640, p.y - 330 + lift) < 60) { drag = 'bag'; lastY = p.y; lastT = performance.now(); }
    });
    cv.addEventListener('pointermove', e => {
      const p = canvasPos(e, cv); if (!drag) return;
      if (drag === 'bag') {
        const now = performance.now(); const vy = (lastY - p.y) / Math.max(1, now - lastT) * 1000; lastY = p.y; lastT = now;
        lift = clamp(330 - p.y, 0, 260);
        if (Math.random() < 0.15) sfx('bag');
        if (vy > 1400 && !ripped && lift > 40 && lift < 200) { ripped = true; drag = null; sfx('rip'); sfx('thud'); sfx('can'); shakeStage(); stat('bagRipped');
          for (let i = 0; i < 9; i++) spill.push({ x: rand(360, 920), y: rand(560, 690), k: i % 6 }); lift = 0;
          caption('mom', 'GENTLY! Oh my god. Pick it up. All of it.', { loud: true, where: 'living room' }); addMood(-4, 'ripped the bag'); hint('Click each piece of trash to pick it up.'); }
        if (lift >= 250 && !done) { done = true; drag = null; sfx('good'); hint(''); after(0.6, () => { if (run === G.run) { $('#scene').innerHTML = ''; resolve(); } }); }
      } else { drag.x = p.x; drag.y = p.y; if (Math.hypot(p.x - 640, p.y - 330) < 40) { drag.tied = true; drag.x = 640; drag.y = 330; drag = null; sfx('bag'); if (ends.every(en => en.tied)) { knot = true; hint('Pull the bag up and out. Slowly — it\'s heavy and the bag is cheap.'); objective('Take out the kitchen trash', 'Lift it out of the can.'); } } }
    });
    addEventListener('pointerup', () => { if (drag && drag !== 'bag') { drag = null; } if (drag === 'bag') drag = null; });
    onUpdate(() => {
      const P = Paint;
      P.tiles(c, 0, 0, 1280, 720, 90, 90, '#d9d4ca', '#a8a296');
      c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(0, 0, 1280, 720);
      // can
      c.fillStyle = P.lin(c, 380, 0, 900, 0, [[0, '#6e767c'], [0.4, '#d8dde0'], [0.6, '#aab1b6'], [1, '#5e666c']]); c.beginPath(); c.ellipse(640, 360, 280, 200, 0, 0, 7); c.fill();
      c.fillStyle = '#1a1a1c'; c.beginPath(); c.ellipse(640, 360, 250, 175, 0, 0, 7); c.fill();
      // bag interior with trash
      const bl = lift;
      c.save(); c.translate(0, -bl);
      c.fillStyle = P.rad(c, 600, 330, 20, 280, [[0, '#3a3c40'], [1, '#101114']]); c.beginPath(); c.ellipse(640, 360 + bl * 0.3, 240 - bl * .3, 168 - bl * .2, 0, 0, 7); c.fill();
      if (!knot) { const items = [[0, 520, 330, 0.3], [1, 680, 380, 1], [2, 600, 420, 2.2], [3, 740, 320, 0], [4, 560, 390, 0.6], [5, 700, 300, 2], [0, 640, 440, 1.4], [2, 470, 380, 0.4]]; for (const [k, x, y, r] of items) P.trash(c, x, y, k, r, 1.3); }
      c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 3; for (let i = 0; i < 8; i++) { c.beginPath(); c.moveTo(640 + Math.cos(i) * 60, 360 + Math.sin(i) * 40); c.lineTo(640 + Math.cos(i) * 220, 360 + Math.sin(i) * 150); c.stroke(); }
      if (knot) { c.fillStyle = '#2a2c30'; c.beginPath(); c.ellipse(640, 330, 36, 24, 0, 0, 7); c.fill(); c.fillStyle = '#e8e2d0'; c.beginPath(); c.ellipse(628, 318, 14, 9, -0.5, 0, 7); c.ellipse(652, 318, 14, 9, 0.5, 0, 7); c.fill(); }
      c.restore();
      if (!knot) for (const en of ends) { c.strokeStyle = '#e8e2d0'; c.lineWidth = 5; c.beginPath(); c.moveTo(en.tied ? 640 : en.x, en.tied ? 330 : en.y); c.lineTo(en.x < 640 ? 400 : 880, 360); c.stroke(); if (!en.tied) { c.fillStyle = '#e8e2d0'; c.beginPath(); c.arc(en.x, en.y, 14, 0, 7); c.fill(); c.strokeStyle = `rgba(255,210,74,${0.5 + Math.sin(G.time * 6) * .4})`; c.lineWidth = 3; c.beginPath(); c.arc(en.x, en.y, 26, 0, 7); c.stroke(); } }
      for (const s of spill) { P.trash(c, s.x, s.y, s.k, s.x * 0.01, 1.1); c.strokeStyle = `rgba(255,210,74,${0.3 + Math.sin(G.time * 5) * 0.2})`; c.lineWidth = 2; c.beginPath(); c.arc(s.x, s.y, 36, 0, 7); c.stroke(); }
      if (knot && !spill.length && lift < 250) { c.fillStyle = '#fff'; c.font = '600 18px system-ui'; c.textAlign = 'center'; c.fillText('↑ drag the knot up, slowly', 640, 250 - lift); }
      P.vignette(c, 1280, 720, 0.5);
    });
  });
  // part B — walk it to the curb (side view, late afternoon)
  await new Promise(resolve => {
    const run = G.run; const { cv, c } = paintCanvas();
    let px = 180, talked = false, busy = false, arrived = false; Ambience.start('outdoor'); sfx('doorcreak');
    objective('Walk the bag to the curb', 'Hold → / D, or hold the mouse on the right side of the screen.');
    const WORLD = 2400;
    onUpdate(async (g, rdt) => {
      const going = !busy && !arrived && (G.keys.ArrowRight || G.keys.KeyD || (G.mouse.down && G.mouse.x > 640));
      const back = !busy && !arrived && (G.keys.ArrowLeft || G.keys.KeyA);
      if (going) px += 170 * rdt; if (back) px -= 170 * rdt; px = clamp(px, 120, WORLD - 200);
      if ((going || back) && Math.floor(G.time * 3.2) !== Math.floor((G.time - rdt) * 3.2)) { sfx(px < 700 || px > 2000 ? 'stepconcrete' : 'stepgrass'); if (Math.random() < 0.3) sfx('bag'); }
      if (!talked && px > 1050) {
        talked = true; busy = true;
        await say('henderson', 'Oh! Hey there, neighbor! Taking out the trash? Good for you. Good for you.', { mood: 'happy' });
        await say('henderson', 'You know, I\'ve been fighting grubs in this lawn since March. Grubs. You know what grubs are?', { mood: 'neutral' });
        const r = await choose('Mr. Henderson is looking at you expectantly.', ['"Uh… bugs?"', '"Sorry Mr. Henderson, I have to finish my chores."', 'Nod slowly and say nothing.']);
        if (r === 0) { await say('henderson', 'BUGS! Exactly. Beetle larvae. My grandson, he doesn\'t know what a grub is. Kids these days.', { mood: 'happy' }); await say('henderson', 'Tell your mom I said hi. Tell her the grubs are winning.', { mood: 'neutral' }); S.flags.hendersonChat = 1; }
        else if (r === 1) { await say('henderson', 'Ha! Good kid. Go on, go on. Tell your mother I said hello.', { mood: 'happy' }); S.flags.hendersonPolite = 1; }
        else { await say('henderson', '...Right. Well. Okay then.', { mood: 'sus' }); }
        busy = false;
      }
      if (px > WORLD - 420 && !arrived) { arrived = true; hint(''); resolve(); }
      draw();
    });
    function draw() {
      const P = Paint, cam = clamp(px - 400, 0, WORLD - 1280), m = P.minuteNow();
      P.sky(c, 0, 0, 1280, 470, m);
      // far houses
      for (let i = 0; i < 9; i++) { const x = i * 330 - cam * 0.4; c.fillStyle = `rgba(60,55,70,${0.55})`; c.beginPath(); c.moveTo(x, 420); c.lineTo(x, 300); c.lineTo(x + 110, 240); c.lineTo(x + 220, 300); c.lineTo(x + 220, 420); c.fill(); c.fillStyle = 'rgba(255,210,140,.45)'; c.fillRect(x + 40, 330, 30, 30); c.fillRect(x + 150, 330, 30, 30); }
      c.save(); c.translate(-cam, 0);
      // your house (left)
      c.fillStyle = P.lin(c, 0, 200, 0, 520, [[0, '#b9ab96'], [1, '#8a7d6a']]); c.fillRect(-200, 200, 700, 320);
      c.fillStyle = '#5a3a2a'; c.beginPath(); c.moveTo(-240, 210); c.lineTo(150, 80); c.lineTo(540, 210); c.fill();
      c.fillStyle = '#3a2a22'; c.fillRect(300, 350, 90, 170); c.fillStyle = 'rgba(255,220,160,.8)'; c.fillRect(60, 300, 120, 90); c.fillStyle = 'rgba(255,220,160,.6)'; c.fillRect(410, 290, 60, 60);
      // lawn + driveway + sidewalk + street
      c.fillStyle = P.lin(c, 0, 520, 0, 720, [[0, '#4e7a3a'], [1, '#2e5424']]); c.fillRect(-200, 520, WORLD + 400, 200);
      c.fillStyle = '#8a8680'; c.fillRect(-200, 600, WORLD + 400, 60); c.fillStyle = 'rgba(0,0,0,.15)'; for (let x = -200; x < WORLD + 200; x += 90) c.fillRect(x, 600, 3, 60);
      c.fillStyle = '#3a3a3e'; c.fillRect(-200, 660, WORLD + 400, 60);
      // Henderson's fence + sprinkler + him
      c.fillStyle = '#e8e4dc'; for (let x = 900; x < 1500; x += 26) c.fillRect(x, 470, 16, 60); c.fillRect(900, 485, 600, 8);
      if (!talked || px < 1500) drawPerson(c, 1180, 598, G.time, { shirt: '#56693a', pants: '#6a5a40', hair: '#cfcfcf', flip: px < 1180 });
      c.strokeStyle = 'rgba(180,220,255,.6)'; c.lineWidth = 2; for (let i = 0; i < 12; i++) { const a = -Math.PI / 2 + Math.sin(G.time * 1.5) * 0.9 + (i - 6) * 0.03; c.beginPath(); c.moveTo(1320, 560); c.quadraticCurveTo(1320 + Math.cos(a) * 80, 560 + Math.sin(a) * 120, 1320 + Math.cos(a) * 160, 560); c.stroke(); }
      // bins at curb
      const bx = WORLD - 330;
      c.fillStyle = P.lin(c, bx, 0, bx + 90, 0, [[0, '#1f4a2a'], [0.5, '#3a7a4a'], [1, '#1a3a22']]); P.rr(c, bx, 470, 90, 135, 8); c.fill(); c.fillStyle = '#2a5a36'; c.fillRect(bx - 6, 462, 102, 16);
      c.fillStyle = P.lin(c, bx + 110, 0, bx + 200, 0, [[0, '#1a3a6a'], [0.5, '#2f5d9a'], [1, '#132a4a']]); P.rr(c, bx + 110, 470, 90, 135, 8); c.fill(); c.fillStyle = '#244a7a'; c.fillRect(bx + 104, 462, 102, 16);
      c.fillStyle = '#fff'; c.font = '700 12px system-ui'; c.textAlign = 'center'; c.fillText('♻', bx + 155, 540);
      // you + bag
      drawPerson(c, px, 628, G.time, { walk: G.keys.ArrowRight || G.keys.KeyD || G.keys.ArrowLeft || G.keys.KeyA || (G.mouse.down && G.mouse.x > 640) });
      c.fillStyle = P.rad(c, px + 30, 540, 5, 40, [[0, '#4a4c52'], [1, '#141518']]); c.beginPath(); c.ellipse(px + 34, 548, 26, 32, 0, 0, 7); c.fill();
      c.restore();
      P.vignette(c, 1280, 720, 0.45); P.grain(c, 0, 0, 1280, 720, 0.04, 8);
    }
  });
  // part C — bin + recycling sort
  clearScene();
  await new Promise(resolve => {
    const run = G.run; const { cv, c } = paintCanvas();
    const ITEMS = [
      ['soda can', 'r', '#c0232b'], ['pizza box (greasy)', 't', '#c9a060', 'Greasy cardboard can\'t be recycled — the oil ruins the paper.'], ['water bottle', 'r', '#9ad0f0'], ['plastic grocery bag', 't', '#f2f2f0', 'Plastic bags jam the sorting machines. Curbside, they\'re trash.'],
      ['cereal box', 'r', '#e8a030'], ['glass salsa jar', 'r', '#c0e0c0'], ['chip bag', 't', '#d8b030', 'Chip bags are mixed foil + plastic. Trash.'], ['newspaper', 'r', '#d8d4c8'],
      ['yogurt cup (rinsed)', 'r', '#f4f4f4'], ['used napkins', 't', '#f4eee4', 'Dirty paper napkins go in the trash.'], ['milk jug', 'r', '#f4f4f4'], ['AA battery', 'b', '#888', 'Batteries never go in either bin — they can start fires in the truck.'],
      ['aluminum foil (clean)', 'r', '#c8ccd0'], ['styrofoam cup', 't', '#f8f8f8', 'Styrofoam isn\'t accepted curbside. Trash.'],
    ];
    let q = shuffle(ITEMS.slice()), cur = null, drag = null, bagIn = false, lidOpen = false, bagDrag = null, right = 0, wrong = 0;
    objective('Throw the bag away', 'Click the green lid to open it, then drag the bag in.');
    const bag = { x: 640, y: 560 };
    const spawn = () => { cur = q.shift(); if (!cur) { hint(''); objective('Done.', `Sorted ${right}/${ITEMS.length} right`); after(1.4, () => { if (run === G.run) { $('#scene').innerHTML = ''; resolve(); } }); return; } drag = { x: 640, y: 560, item: cur }; };
    cv.addEventListener('pointerdown', e => {
      const p = canvasPos(e, cv);
      if (!bagIn) { if (!lidOpen && p.x > 260 && p.x < 520 && p.y > 150 && p.y < 230) { lidOpen = true; sfx('lid'); hint('Now drag the bag into the bin.'); } else if (lidOpen && Math.hypot(p.x - bag.x, p.y - bag.y) < 70) bagDrag = true; return; }
      if (drag && Math.hypot(p.x - drag.x, p.y - drag.y) < 80) drag.held = true;
    });
    cv.addEventListener('pointermove', e => { const p = canvasPos(e, cv); if (bagDrag) { bag.x = p.x; bag.y = p.y; } if (drag && drag.held) { drag.x = p.x; drag.y = p.y; } });
    addEventListener('pointerup', function up(e) {
      if (run !== G.run) { removeEventListener('pointerup', up); return; }
      const p = canvasPos(e, cv);
      if (bagDrag) { bagDrag = false; if (p.x > 260 && p.x < 520 && p.y < 460) { bagIn = true; sfx('thud'); after(0.4, () => sfx('lidclose')); lidOpen = false; stat('trashOut'); caption('mom', 'Recycling too, please! The box by the door!', { where: 'front porch', far: true }); objective('Sort the recycling', 'Drag each item: green = trash, blue = recycling. Some things go in neither.'); after(1.2, spawn); } else if (p.x > 760 && p.x < 1020 && p.y < 460) { sfx('wrong'); caption('henderson', 'That\'s the RECYCLING bin, kiddo! Green one!', { where: 'next door' }); bag.x = 640; bag.y = 560; } else { bag.x = 640; bag.y = 560; } }
      if (drag && drag.held) {
        drag.held = false; const it = drag.item; let bin = null;
        if (p.x > 260 && p.x < 520 && p.y < 460) bin = 't'; else if (p.x > 760 && p.x < 1020 && p.y < 460) bin = 'r'; else if (p.x > 1060 && p.y > 480) bin = 'b';
        if (!bin) { drag.x = 640; drag.y = 560; return; }
        sfx(/can|foil|battery/.test(it[0]) ? 'can' : /bottle|jar|jug/.test(it[0]) ? 'glassclink' : /box|paper|napkin|cereal/.test(it[0]) ? 'paper' : 'bag');
        if (bin === it[1]) { right++; sfx('good'); } else { wrong++; sfx('wrong'); if (it[3]) toast(it[3], 'bad'); else toast('That one\'s ' + (it[1] === 'r' ? 'recyclable.' : it[1] === 't' ? 'trash.' : 'special.'), 'bad'); }
        drag = null; after(0.4, spawn);
      }
    });
    onUpdate(() => {
      const P = Paint, m = P.minuteNow();
      P.sky(c, 0, 0, 1280, 300, m);
      c.fillStyle = 'rgba(50,45,60,.6)'; for (let i = 0; i < 5; i++) { c.fillRect(i * 280, 200, 220, 110); }
      c.fillStyle = '#8a8680'; c.fillRect(0, 300, 1280, 420); P.grain(c, 0, 300, 1280, 420, 0.1, 3);
      c.fillStyle = 'rgba(0,0,0,.12)'; for (let x = 0; x < 1280; x += 160) c.fillRect(x, 300, 4, 420);
      const bin = (x, col, lab, open) => {
        c.fillStyle = P.lin(c, x, 0, x + 260, 0, [[0, P.shade(col, -40)], [0.5, col], [1, P.shade(col, -50)]]); P.rr(c, x, 190, 260, 300, 14); c.fill();
        c.fillStyle = P.shade(col, -20); if (open) { c.save(); c.translate(x, 190); c.rotate(-1.2); P.rr(c, 0, -30, 270, 30, 8); c.fill(); c.restore(); c.fillStyle = '#111'; c.fillRect(x + 12, 196, 236, 20); } else P.rr(c, x - 6, 168, 272, 30, 8), c.fill();
        c.fillStyle = 'rgba(255,255,255,.85)'; c.font = '800 20px system-ui'; c.textAlign = 'center'; c.fillText(lab, x + 130, 360);
      };
      bin(260, '#2f6a3e', 'TRASH', lidOpen || (bagIn && drag));
      bin(760, '#2f5d9a', '♻ RECYCLING', bagIn && drag);
      c.fillStyle = '#5a4a3a'; P.rr(c, 1070, 520, 190, 150, 10); c.fill(); c.fillStyle = '#fff'; c.font = '600 14px system-ui'; c.fillText('bring back inside', 1165, 600);
      if (!bagIn) { c.fillStyle = P.rad(c, bag.x - 10, bag.y - 10, 5, 70, [[0, '#4a4c52'], [1, '#141518']]); c.beginPath(); c.ellipse(bag.x, bag.y, 60, 70, 0, 0, 7); c.fill(); c.fillStyle = '#e8e2d0'; c.beginPath(); c.ellipse(bag.x, bag.y - 70, 14, 9, 0, 0, 7); c.fill(); }
      if (drag) {
        const it = drag.item; c.save(); c.translate(drag.x, drag.y);
        P.shadow(c, 12, 'rgba(0,0,0,.4)', 3, 8); c.fillStyle = P.lin(c, -50, 0, 50, 0, [[0, P.shade(it[2].length === 7 ? it[2] : '#888888', -30)], [0.5, it[2]], [1, P.shade(it[2].length === 7 ? it[2] : '#888888', -40)]]);
        const n = it[0]; if (/can|battery/.test(n)) P.rr(c, -26, -50, 52, 100, 10); else if (/bottle|jug|jar/.test(n)) P.rr(c, -30, -60, 60, 120, 20); else if (/box|newspaper/.test(n)) c.rect(-70, -50, 140, 100); else if (/bag|napkin|foil/.test(n)) { c.beginPath(); c.ellipse(0, 0, 60, 40, 0.3, 0, 7); } else P.rr(c, -34, -40, 68, 80, 12);
        c.fill(); P.noShadow(c); c.restore();
        c.fillStyle = '#fff'; c.font = '700 18px system-ui'; c.textAlign = 'center'; c.fillText(it[0], drag.x, drag.y + 90);
        c.fillStyle = '#ddd'; c.font = '14px system-ui'; c.fillText(q.length + ' more', 640, 690);
      }
      P.vignette(c, 1280, 720, 0.4);
    });
  });
  addMood(4, 'trash + recycling');
  await say('mom', 'Thank you. Wash your hands. Then homework — I want to see it. Actually see it.', { mood: 'neutral' });
  await fadeOut(); clearScene(); await fadeIn();
}
// ---------------- chapter 5: homework ----------------
async function chHomework() {
  Music.stop();
  const P = [
    ['12 + 7 =', ['19'], 'Start at 12 and count up 7.'],
    ['25 + 30 =', ['55'], '2 tens plus 3 tens is 5 tens. Then add the 5.'],
    ['20 − 8 =', ['12'], 'Count back 8 from 20.'],
    ['6 × 3 =', ['18'], 'Three groups of 6. 6, 12…'],
    ['5 × 4 =', ['20'], 'Count by fives four times.'],
    ['10 ÷ 2 =', ['5'], 'Split 10 into two equal piles.'],
    ['Half of 16 =', ['8'], 'Split 16 into two equal piles.'],
    ['You have 3 dirty plates and 2 dirty cups. How many dishes is that?', ['5'], 'Add the plates and the cups together.'],
  ];
  const READ = {
    passage: 'Sam has a dog. The dog is named Max. Max is big and brown. Sam and Max go to the park. Max likes to run. Sam throws a red ball, and Max brings it back.',
    qs: [
      ['What is the dog\'s name?', ['Max', 'Sam', 'Biscuit'], 0],
      ['What color is Max?', ['Black', 'Brown', 'White'], 1],
      ['What color is the ball?', ['Blue', 'Green', 'Red'], 2],
    ],
  };
  Ambience.start('study');
  const box = el('div', { class: 'hw' }); $('#scene').append(el('div', { style: { position: 'absolute', inset: '0', background: 'radial-gradient(ellipse at 50% 40%, #6b4a32, #2a1a10)' } }), box);
  let correct = 0, streak = 0;
  for (let i = 0; i < P.length; i++) {
    const [q, ans, tip] = P[i]; let tries = 0;
    await new Promise(res => {
      box.innerHTML = '';
      box.append(el('h2', { text: 'Math Worksheet — pg. 47' }), el('div', { class: 'score', text: `${correct} ✓` }), el('div', { style: { color: '#555' }, text: `Problem ${i + 1} of ${P.length}` }), el('div', { class: 'q', text: q }));
      const inp = el('input', { placeholder: 'answer' }); const fb = el('div', { class: 'fb' });
      const check = () => {
        const v = inp.value.trim().toLowerCase().replace(/\s+/g, ' ').replace(/,/g, '');
        if (!v) return;
        if (ans.some(a => a.replace(/,/g, '') === v)) { correct++; streak++; sfx('pencil'); sfx('good'); fb.style.color = '#1a7a3a'; fb.textContent = '✓ Correct'; stat('hwRight'); if (streak === 4) { caption('mom', 'Look at you go.', { where: 'next to you' }); addMood(2); } setTimeout(res, 700); }
        else {
          tries++; streak = 0; sfx('wrong'); fb.style.color = '#c0392b'; fb.textContent = '✗ Not quite.'; inp.value = '';
          if (tries === 2) { caption('mom', tip, { where: 'next to you' }); }
          if (tries >= 4) { fb.textContent = 'Mom: "Skip it for now. We\'ll ask your teacher."'; stat('hwSkipped'); setTimeout(res, 1600); }
        }
      };
      inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') check(); });
      box.append(el('div', {}, inp, ' ', el('button', { class: 'gbtn', style: { position: 'static', marginLeft: '10px' }, text: 'Check', onclick: check })), fb);
      if (i === 0) box.append(el('p', { style: { color: '#666', marginTop: '30px' }, text: 'Type your answer and press Enter. Mom is sitting next to you with her tea.' }));
      setTimeout(() => inp.focus(), 50);
    });
    if (i === 3) await say('mom', 'Halfway. You\'re actually good at this when you\'re not on a screen, you know that?', { mood: 'happy' });
  }
  for (let i = 0; i < READ.qs.length; i++) {
    const [q, opts, a] = READ.qs[i];
    await new Promise(res => {
      box.innerHTML = '';
      box.append(el('h2', { text: 'Reading — Chapter 6' }), el('div', { class: 'passage', text: READ.passage }), el('div', { class: 'q', style: { fontSize: '21px' }, text: (i + 1) + '. ' + q }));
      const o = el('div', { class: 'opts' });
      if (i === 0) sfx('page');
      opts.forEach((t, k) => o.append(el('button', { text: String.fromCharCode(65 + k) + ') ' + t, onclick: () => { sfx('pencil'); if (k === a) { correct++; sfx('good'); } else { sfx('wrong'); } res(); } })));
      box.append(o);
    });
  }
  const tot = P.length + READ.qs.length; S.stats.hwScore = correct + '/' + tot;
  addMood(Math.round(correct / tot * 8), `homework ${correct}/${tot}`);
  $('#scene').innerHTML = '';
  await say('mom', correct >= tot - 2 ? 'That\'s really good. I mean it.' : 'Okay. Not perfect, but it\'s done. That\'s what matters tonight.', { mood: correct >= tot - 2 ? 'happy' : 'neutral' });
  await say('mom', 'Dinner in ten. Set the table — forks on the LEFT.', { mood: 'neutral' });
  await fadeOut(); clearScene(); await fadeIn();
}
// ---------------- chapter 6: dinner ----------------
function drawMomSeated(c, x, y, mood, look, t, who = 'mom') {
  const P = Paint, f = FACES[who];
  c.save(); c.translate(x, y);
  // torso: shoulders, chest, waist — lit from the pendant lamp above
  const cloth = P.lin(c, -110, 0, 110, 0, [[0, P.shade(f.shirt, -45)], [0.3, P.shade(f.shirt, 10)], [0.55, f.shirt], [1, P.shade(f.shirt, -55)]]);
  c.fillStyle = cloth;
  c.beginPath(); c.moveTo(-26, 0); c.quadraticCurveTo(-92, 6, -102, 40); c.quadraticCurveTo(-110, 120, -84, 230); c.lineTo(84, 230); c.quadraticCurveTo(110, 120, 102, 40); c.quadraticCurveTo(92, 6, 26, 0); c.closePath(); c.fill();
  c.fillStyle = P.lin(c, 0, 0, 0, 40, [[0, P.shade(f.skin, -30)], [1, f.skin]]); c.beginPath(); c.moveTo(-24, 0); c.lineTo(0, 38); c.lineTo(24, 0); c.fill(); // v-neck
  c.strokeStyle = '#e8d27a'; c.lineWidth = 1.5; c.beginPath(); c.arc(0, 4, 22, 0.3, Math.PI - 0.3); c.stroke(); c.fillStyle = '#e8d27a'; c.beginPath(); c.arc(0, 26, 3, 0, 7); c.fill();
  c.strokeStyle = 'rgba(0,0,0,.18)'; c.lineWidth = 2; c.beginPath(); c.moveTo(-60, 70); c.quadraticCurveTo(-50, 130, -62, 200); c.moveTo(60, 70); c.quadraticCurveTo(50, 130, 62, 200); c.stroke();
  // upper arms down the sides, forearms coming forward onto the table
  for (const s2 of [-1, 1]) {
    c.fillStyle = P.lin(c, s2 * 90, 0, s2 * 130, 0, [[0, P.shade(f.shirt, -10)], [1, P.shade(f.shirt, -60)]]);
    c.beginPath(); c.moveTo(s2 * 88, 30); c.quadraticCurveTo(s2 * 128, 60, s2 * 124, 170); c.lineTo(s2 * 96, 200); c.quadraticCurveTo(s2 * 92, 110, s2 * 84, 60); c.fill();
    c.fillStyle = P.lin(c, 0, 180, 0, 220, [[0, P.shade(f.shirt, -20)], [1, P.shade(f.shirt, -50)]]); c.beginPath(); c.ellipse(s2 * 96, 205, 44, 20, s2 * -0.25, 0, 7); c.fill();
    c.fillStyle = P.rad(c, s2 * 60, 212, 2, 30, [[0, P.shade(f.skin, 15)], [1, P.shade(f.skin, -35)]]); c.beginPath(); c.ellipse(s2 * 58, 216, 28, 13, s2 * -0.15, 0, 7); c.fill();
    c.strokeStyle = 'rgba(90,40,20,.3)'; c.lineWidth = 1; for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(s2 * (40 + k * 8), 210); c.lineTo(s2 * (40 + k * 8), 222); c.stroke(); }
  }
  P.grain(c, -130, 0, 260, 240, 0.025, 17);
  c.translate(-110, -190);
  drawFace(c, who, mood, 220, { nobg: true, look });
  c.restore();
}
async function chDinner() {
  Music.play(SONGS.dinner); Ambience.start('dining');
  const run = G.run; const { cv, c } = paintCanvas();
  const food = [];
  for (let i = 0; i < 6; i++) food.push({ k: 'broc', x: 540 + (i % 3) * 38, y: 560 + Math.floor(i / 3) * 34, bites: 1 });
  food.push({ k: 'chicken', x: 700, y: 590, bites: 5 }); food.push({ k: 'mash', x: 610, y: 640, bites: 4 }); food.push({ k: 'beans', x: 760, y: 650, bites: 3 });
  let gaze = 'you', gazeT = 6, dadHere = false, dragF = null, caught = 0, fed = 0, eaten = 0, lookMood = 'neutral', dogPeek = 0;
  objective('Eat dinner', 'Click food to eat it. Talk to your family. Biscuit is under the table…');
  hint('Click food to eat · drag broccoli off the table to Biscuit (only when Mom\'s not looking)');
  cv.addEventListener('pointerdown', e => {
    const p = canvasPos(e, cv);
    for (const f of food) if (f.bites > 0 && Math.hypot(p.x - f.x, p.y - f.y) < (f.k === 'broc' ? 20 : 34)) {
      if (f.k === 'broc') { dragF = { f, ox: f.x, oy: f.y, moved: false }; return; }
      f.bites--; eaten++; sfx('fork'); sfx(f.k === 'mash' ? 'squish' : 'chew'); return;
    }
  });
  cv.addEventListener('pointermove', e => { if (!dragF) return; const p = canvasPos(e, cv); dragF.f.x = p.x; dragF.f.y = p.y; dragF.moved = true; });
  addEventListener('pointerup', function up(e) {
    if (run !== G.run) { removeEventListener('pointerup', up); return; }
    if (!dragF) return; const f = dragF.f; const p = canvasPos(e, cv);
    if (!dragF.moved || Math.hypot(p.x - dragF.ox, p.y - dragF.oy) < 10) { f.x = dragF.ox; f.y = dragF.oy; f.bites = 0; eaten++; sfx('fork'); sfx('chew'); stat('broccoliEaten'); }
    else if (p.y > 690 || p.x < 200) {
      if (gaze === 'you') { caught++; f.x = dragF.ox; f.y = dragF.oy; caption('mom', caught > 1 ? 'AGAIN? I am looking right at you.' : 'I saw that. Eat your broccoli. Biscuit doesn\'t even like broccoli.', { where: 'across the table' }); addMood(-5, 'caught feeding the dog'); lookMood = 'sus'; }
      else { f.bites = 0; fed++; dogPeek = 1.5; sfx('pant'); sfx('chew'); stat('broccoliDog'); }
    } else { f.x = dragF.ox; f.y = dragF.oy; }
    dragF = null;
  });
  onUpdate(g => {
    gazeT -= g; if (gazeT <= 0) { const opts = dadHere ? ['you', 'you', 'phone', 'dad', 'away'] : ['you', 'you', 'phone', 'away']; gaze = pick(opts.filter(o => o !== gaze)); gazeT = gaze === 'you' ? rand(5, 9) : rand(2.5, 4.5); }
    dogPeek = Math.max(0, dogPeek - g);
    draw();
  });
  function draw() {
    const P = Paint, m = P.minuteNow();
    P.wall(c, 0, 0, 1280, 470, '#7a6a5a');
    c.fillStyle = P.lin(c, 0, 0, 0, 470, [[0, 'rgba(0,0,0,.4)'], [1, 'rgba(0,0,0,.05)']]); c.fillRect(0, 0, 1280, 470);
    P.sky(c, 900, 60, 260, 220, m); c.strokeStyle = '#efe8dc'; c.lineWidth = 10; c.strokeRect(900, 60, 260, 220); c.beginPath(); c.moveTo(1030, 60); c.lineTo(1030, 280); c.stroke();
    c.fillStyle = '#3a2e24'; c.fillRect(120, 90, 180, 130); c.fillStyle = P.lin(c, 130, 100, 290, 210, [[0, '#b8a27a'], [1, '#6a8aa8']]); c.fillRect(132, 102, 156, 106);
    // pendant lamp glow
    c.strokeStyle = '#222'; c.lineWidth = 2; c.beginPath(); c.moveTo(640, 0); c.lineTo(640, 60); c.stroke();
    c.fillStyle = '#2a2622'; c.beginPath(); c.moveTo(590, 100); c.lineTo(690, 100); c.lineTo(660, 60); c.lineTo(620, 60); c.fill();
    P.glow(c, 640, 150, 520, 'rgba(255,200,130,.28)');
    // chairs + people
    c.fillStyle = '#4a3222'; P.rr(c, 520, 150, 240, 280, 14); c.fill();
    if (gaze !== 'away') drawMomSeated(c, 640, 240, lookMood !== 'neutral' ? lookMood : moodName(S.mood) === 'furious' ? 'angry' : moodName(S.mood), gaze === 'you' ? 0 : gaze === 'dad' ? 1 : -0.6, G.time);
    if (gaze === 'phone') { c.fillStyle = '#111'; P.rr(c, 610, 400, 60, 90, 8); c.fill(); c.fillStyle = '#6ab'; P.rr(c, 614, 404, 52, 82, 6); c.fill(); }
    if (dadHere) { c.fillStyle = '#4a3222'; P.rr(c, 960, 190, 220, 260, 14); c.fill(); drawMomSeated(c, 1070, 280, 'happy', -1, G.time, 'dad'); }
    // table
    c.fillStyle = '#2a1a10'; c.beginPath(); c.moveTo(80, 470); c.lineTo(1200, 470); c.lineTo(1340, 720); c.lineTo(-60, 720); c.fill();
    c.save(); c.beginPath(); c.moveTo(90, 460); c.lineTo(1190, 460); c.lineTo(1330, 712); c.lineTo(-50, 712); c.clip(); P.wood(c, -60, 460, 1400, 260, '#6a4228', '#3a2210', false, 21); c.fillStyle = P.rad(c, 640, 460, 50, 700, [[0, 'rgba(255,210,150,.25)'], [1, 'rgba(0,0,0,.35)']]); c.fillRect(-60, 460, 1400, 260); c.restore();
    // table edge thickness + placemats
    c.fillStyle = P.lin(c, 0, 700, 0, 720, [[0, '#4a2c18'], [1, '#1e120a']]); c.fillRect(-60, 700, 1400, 20);
    c.fillStyle = 'rgba(230,220,200,.18)'; c.beginPath(); c.ellipse(650, 612, 300, 104, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(640, 496, 140, 34, 0, 0, 7); c.fill();
    // salt + pepper, napkin
    for (const [sx, col] of [[880, '#f4f4f0'], [910, '#3a3a3a']]) { c.fillStyle = P.lin(c, sx - 10, 0, sx + 10, 0, [[0, P.shade(col, -40)], [0.5, col], [1, P.shade(col, -50)]]); P.rr(c, sx - 10, 470, 20, 40, 6); c.fill(); c.fillStyle = '#c8ccd0'; c.fillRect(sx - 9, 466, 18, 6); }
    c.fillStyle = P.lin(c, 300, 600, 360, 700, [[0, '#e8e4dc'], [1, '#b8b2a6']]); c.beginPath(); c.moveTo(310, 600); c.lineTo(390, 590); c.lineTo(400, 700); c.lineTo(320, 710); c.fill();
    // Mom's plate + glass across
    c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(640, 500, 110, 26, 0, 0, 7); c.fill(); c.fillStyle = '#f4f1ea'; c.beginPath(); c.ellipse(640, 494, 100, 22, 0, 0, 7); c.fill();
    c.fillStyle = 'rgba(200,225,235,.35)'; P.rr(c, 760, 440, 30, 56, 6); c.fill(); c.fillStyle = 'rgba(160,200,230,.35)'; c.fillRect(762, 462, 26, 32); c.fillStyle = 'rgba(255,255,255,.6)'; c.fillRect(765, 444, 4, 48);
    c.fillStyle = 'rgba(200,225,235,.35)'; P.rr(c, 930, 560, 40, 76, 8); c.fill(); c.fillStyle = 'rgba(150,190,220,.35)'; c.fillRect(932, 590, 36, 44); c.fillStyle = 'rgba(255,255,255,.6)'; c.fillRect(936, 564, 5, 66);
    // your plate
    c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(650, 620, 250, 92, 0, 0, 7); c.fill();
    c.fillStyle = P.rad(c, 600, 590, 20, 250, [[0, '#ffffff'], [0.7, '#f1eee6'], [1, '#c8c3b8']]); c.beginPath(); c.ellipse(650, 610, 240, 88, 0, 0, 7); c.fill();
    c.strokeStyle = 'rgba(40,70,120,.3)'; c.lineWidth = 3; c.beginPath(); c.ellipse(650, 610, 220, 78, 0, 0, 7); c.stroke();
    for (const f of food) {
      if (f.bites <= 0) continue; const k = f.bites;
      if (f.k === 'broc') { c.fillStyle = '#6a9a4a'; c.fillRect(f.x - 3, f.y, 6, 14); for (let i = 0; i < 5; i++) { c.fillStyle = P.rad(c, f.x - 6 + i * 3, f.y - 6, 1, 10, [[0, '#6ab04a'], [1, '#2a5a1a']]); c.beginPath(); c.arc(f.x - 8 + i * 4, f.y - 4 - (i % 2) * 5, 8, 0, 7); c.fill(); } }
      else if (f.k === 'chicken') { c.fillStyle = P.rad(c, f.x - 10, f.y - 10, 4, 60, [[0, '#e8b060'], [1, '#9a5a22']]); c.beginPath(); c.ellipse(f.x, f.y, 26 + k * 8, 16 + k * 4, -0.2, 0, 7); c.fill(); c.strokeStyle = 'rgba(60,30,10,.5)'; c.lineWidth = 3; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(f.x - 30 + i * 18, f.y - 14); c.lineTo(f.x - 16 + i * 18, f.y + 14); c.stroke(); } }
      else if (f.k === 'mash') { c.fillStyle = P.rad(c, f.x - 6, f.y - 8, 2, 50, [[0, '#fffbe8'], [1, '#e0d4a8']]); c.beginPath(); c.ellipse(f.x, f.y, 22 + k * 8, 12 + k * 4, 0, 0, 7); c.fill(); if (k > 2) { c.fillStyle = '#ffe070'; c.fillRect(f.x - 8, f.y - 8, 14, 10); } }
      else if (f.k === 'beans') { c.strokeStyle = '#3a7a2a'; c.lineWidth = 5; c.lineCap = 'round'; for (let i = 0; i < k * 3; i++) { c.beginPath(); c.moveTo(f.x - 30 + i * 6, f.y - 8 + (i % 3) * 6); c.lineTo(f.x - 10 + i * 6, f.y + 2 + (i % 3) * 6); c.stroke(); } }
    }
    if (food.some(f => f.bites > 0)) P.steam(c, 690, 580, G.time, 4, 110);
    // fork
    c.fillStyle = P.lin(c, 0, 0, 30, 0, [[0, '#aab'], [0.5, '#fff'], [1, '#889']]); P.rr(c, 360, 560, 14, 130, 6); c.fill();
    // Biscuit peeking
    c.fillStyle = P.rad(c, 110, 700, 5, 90, [[0, '#d69a5a'], [1, '#6a4018']]); c.beginPath(); c.ellipse(110, 720 - dogPeek * 20, 70, 50, 0, Math.PI, 0); c.fill(); c.fillStyle = '#111'; c.beginPath(); c.arc(90, 690 - dogPeek * 20, 5, 0, 7); c.arc(130, 690 - dogPeek * 20, 5, 0, 7); c.fill();
    // gaze indicator
    c.fillStyle = '#000a'; P.rr(c, 20, 84, 300, 44, 10); c.fill(); c.fillStyle = gaze === 'you' ? '#ff8a9a' : '#9f9'; c.font = '600 16px system-ui'; c.textAlign = 'left';
    c.fillText(gaze === 'you' ? '👀 Mom is watching you' : gaze === 'phone' ? '📱 Mom is checking her phone' : gaze === 'dad' ? '🗣️ Mom is talking to Dad' : '🚰 Mom got up for water', 34, 112); c.textAlign = 'center';
    P.vignette(c, 1280, 720, 0.5);
  }
  const Q = async (title, opts, fx) => { const r = await choose(title, opts, { timer: 14, clear: true }); await fx(r); };
  await wait(6);
  await Q('Mom: "So. How was the rest of your day? Before the dishes."', ['"Okay. Kind of boring."', '"I watched a video about a dog trying a lemon."', '"You already asked me that."'], async r => { if (r === 1) { caption('mom', 'A lemon? Poor thing. Did he like it?', { where: 'across the table' }); addMood(2); } else if (r === 2) { caption('mom', 'I\'m allowed to ask twice. I\'m your mother.', { where: 'across the table' }); addMood(-2); } else caption('mom', 'Boring is fine. Boring is good.', { where: 'across the table' }); });
  await wait(14);
  sfx('door'); sfx('keys'); await wait(0.6); sfx('stepwood'); await wait(0.5); sfx('stepwood'); await wait(0.4); dadHere = true; sfx('thump');
  await say('dad', 'Sorry, sorry — traffic on the 5 was a parking lot. Something smells amazing. What\'d I miss?', { mood: 'happy' });
  await say('mom', 'Ask your child about the dishes.', { mood: moodName(S.mood) === 'happy' ? 'neutral' : 'annoyed' });
  await Q('Dad looks at you. "...The dishes?"', ['"I didn\'t do them. But I did them. Eventually. All of them."', '"How was work, Dad?"', '"The dog was involved. It\'s complicated."'], async r => { if (r === 0) { await say('dad', 'Ha! Well, eventually counts. Sometimes.', { mood: 'happy' }); addMood(3, 'owned it'); } else if (r === 1) { await say('dad', 'Nice deflection. I\'ve taught you well.', { mood: 'happy' }); await say('mom', 'Don\'t encourage it, Mike.', { mood: 'annoyed' }); } else { await say('dad', 'I don\'t want to know. Do I want to know?', { mood: 'sus' }); await say('mom', 'You don\'t.', { mood: 'annoyed' }); } });
  await wait(14);
  await say('dad', 'When I was your age I did the dishes every night AND mowed the lawn.', { mood: 'neutral' });
  await say('mom', 'You have never mowed a lawn in your life.', { mood: 'sus' });
  await Q('Everyone looks at you.', ['Laugh.', '"See? Dad gets it."', 'Keep eating and stay out of it.'], async r => { if (r === 0) { addMood(3, 'family laugh'); caption('dad', 'Okay, okay. Once. I mowed it once.', { where: 'right side' }); } else if (r === 1) { addMood(-2); caption('mom', 'Dad "gets it" because Dad also leaves his mugs in the sink.', { where: 'across the table' }); } });
  await wait(12);
  await Q('Mom: "Anything else due this week I should know about?"', ['"Just the math. Which we did."', '"A science project. Friday. I haven\'t started."', '"Nope."'], async r => { if (r === 1) { await say('mom', 'Thank you for telling me NOW and not Thursday night at ten.', { mood: 'neutral' }); addMood(4, 'honest about the project'); S.flags.project = 1; } else if (r === 2) { S.flags.nope = 1; } else addMood(1); });
  await wait(12);
  await Q('Dad: "Hey — are you still playing that jumping game? The cube one?"', ['"Geometry Dash. I almost beat the hard level."', '"It\'s not a jumping game, Dad."', '"Can we not talk about screens right now?"'], async r => { if (r === 0) { await say('dad', 'Show your mom sometime. She\'d love it.', { mood: 'happy' }); await say('mom', 'I would NOT love it.', { mood: 'sus' }); S.flags.gdTalk = 1; addMood(2); } else if (r === 1) caption('dad', 'It\'s a cube. It jumps. It\'s a jumping game.', { where: 'right side' }); else caption('mom', 'Good instinct.', { where: 'across the table' }); });
  hint('Finish your plate.');
  await until(() => food.every(f => f.bites <= 0));
  hint('');
  if (fed) toast(`🐶 Biscuit ate ${fed} broccoli florets. He did not enjoy them.`);
  await say('dad', 'You know the dishwasher works, right?', { mood: 'neutral' });
  await say('mom', 'It has been broken since JUNE, Mike.', { mood: 'annoyed' });
  await say('dad', '...I\'ll call someone this weekend.', { mood: 'sad' });
  addMood(3, 'ate everything');
  await fadeOut(); clearScene(); await fadeIn();
}
// ---------------- chapter 7: verdict ----------------
async function chVerdict() {
  Music.stop(); Ambience.start('bedroom');
  const { c } = paintCanvas();
  onUpdate(() => { drawDoorway(c, 1); });
  await say('mom', 'Okay. You did the dishes. Twice, technically. Laundry. Trash. Homework. Dinner.', { mood: 'neutral' });
  await say('mom', 'So. The computer. Convince me.', { mood: 'sus' });
  const plea = await askText('Convince Mom to give the computer back', { sub: 'Anything you want. Last chance.', placeholder: 'e.g. "I\'ll do the dishes every night this week"', button: 'Plead' });
  await say('you', plea, { mood: 'neutral' });
  const s = plea.toLowerCase(); const type = classifyReply(plea);
  if (/(promise|every (night|day)|from now on|i will|i'?ll|won'?t happen again|next time)/.test(s)) { await say('mom', 'A promise. I\'m writing that down. I\'m literally writing it down.', { mood: 'sus' }); addMood(8, 'made a promise'); }
  else if (type === 'rude') { await say('mom', 'You were doing so well.', { mood: 'sad' }); addMood(-20, 'rude again'); }
  else if (type === 'sorry') { await say('mom', 'I know you are. Me too — I shouldn\'t have yelled up the stairs.', { mood: 'neutral' }); addMood(8, 'apologized'); }
  else if (/(love|best mom|you'?re the best|thank)/.test(s)) { await say('mom', 'Flattery. Cheap. Effective, but cheap.', { mood: 'happy' }); addMood(6, 'sweet'); }
  else if (/(please|pls|plz|begging)/.test(s)) { await say('mom', 'Begging. Bold strategy.', { mood: 'sus' }); addMood(3); }
  else if (type === 'lie') { await say('mom', '...Yes. You did. Okay.', { mood: 'neutral' }); addMood(4); }
  else { await say('mom', '"' + (plea.length > 50 ? plea.slice(0, 47) + '…' : plea) + '." Okay. I\'m choosing to take that as a yes-I\'ll-do-better.', { mood: 'sus' }); addMood(1); }
  await wait(0.6);
  const m = S.mood; let id;
  if (m >= 78) id = 'momgd'; else if (m >= 55) id = 'fairdeal'; else if (m >= 30) id = 'grounded'; else id = 'router';
  const stats = [['Dishes washed', S.stats.dishesWashed || 0], ['Dishes broken', S.stats.dishesBroken || 0], ['Clothes folded', S.stats.clothesFolded || 0], ['Homework', S.stats.hwScore || '—'], ['Mom\'s mood', m + '/100']];
  if (id === 'momgd') {
    await say('mom', 'Fine. You get the computer back.', { mood: 'happy' });
    await say('mom', 'But first. Show me this cube game your father keeps talking about.', { mood: 'sus' });
    await fadeOut(); clearScene(); await fadeIn();
    await momPlaysGD();
    go('ending', { id, stats, text: 'You were so good today that Mom asked to try your game.\nShe got 3%. She has now played for forty minutes. She will not give the computer back.' });
  } else if (id === 'fairdeal') {
    await say('mom', 'Here\'s the deal. Computer back tomorrow after school. After the dishes. Deal?', { mood: 'neutral' });
    go('ending', { id, stats, text: 'Computer back tomorrow — after the dishes.\nHonestly? You earned it.' });
  } else if (id === 'grounded') {
    await say('mom', 'One week. No computer, and the phone lives on the kitchen counter after nine.', { mood: 'annoyed' });
    go('ending', { id, stats, text: 'Seven days. No computer. The phone sleeps in the kitchen.\n' + (S.flags.lied ? 'The lie didn\'t help.' : S.flags.rude ? 'What you said at the door didn\'t help.' : 'The sink will remember what you did.') });
  } else {
    await say('mom', 'You know what? The router is sleeping in my room tonight. And tomorrow. And the next day.', { mood: 'furious' });
    go('ending', { id, stats, text: 'The Wi-Fi router now lives under Mom\'s pillow.\nYou can hear it blinking through the wall.' });
  }
}
async function momPlaysGD() {
  const holder = el('div', { style: { position: 'absolute', left: '146px', top: '40px', width: '988px', height: '486px', border: '14px solid #111', borderRadius: '10px', overflow: 'hidden', boxShadow: '0 20px 60px #000c' } });
  const wrapGD = el('div', { style: { width: '1120px', height: '534px', transform: 'scale(0.857)', transformOrigin: '0 0' } });
  holder.append(wrapGD);
  $('#scene').append(el('div', { style: { position: 'absolute', inset: '0', background: 'radial-gradient(ellipse at 50% 30%, #2a3450, #07070b)' } }), holder);
  const lines = ['Okay, so I just… click? When do I click?', 'WHY did it do that', 'One more.', 'This is rigged. This game is rigged.', 'Okay THIS time. Don\'t talk to me.', 'Mike! MIKE! I got to three percent!'];
  let deaths = 0, doneP;
  const p = new Promise(r => doneP = r);
  GD.mount(wrapGD, { auto: { level: 0, onDie: n => { deaths++; caption('mom', lines[Math.min(lines.length - 1, deaths)], { where: 'at your computer' }); if (deaths >= 6) doneP(); } } });
  caption('mom', lines[0], { where: 'at your computer' });
  await p; await wait(2.5); GD.unmount();
}
const R_CHAPTERS = [chResponse, chDishes, chInspect, chLaundry, chTrash, chHomework, chDinner, chVerdict];
