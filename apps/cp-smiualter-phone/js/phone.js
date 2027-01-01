'use strict';
// The phone: one component reused by the PC phase, the hide path and the phone path.
// Persistent state lives in S.phone so it survives saves.
const THREADS0 = () => ({
  squad: { name: 'the squad 🍕', av: '🍕', col: '#e07a1f', msgs: [
    { from: 'jayden', text: 'yo who is on rn' }, { from: 'mia', text: 'me. hiding from my brother' }, { from: 'jayden', text: 'did anyone beat back on rack yet' }], unread: 0 },
  mom: { name: 'Mom ❤️', av: '👩', col: '#c0487a', msgs: [{ from: 'mom', text: 'Have a good day at school sweetie! 💕' }, { from: 'me', text: 'ok' }], unread: 0 },
  dad: { name: 'Dad', av: '👨', col: '#3a6ea5', msgs: [{ from: 'dad', text: 'Working late tonight. Be good for your mother 👍' }], unread: 0 },
  grandma: { name: 'Grandma 🌸', av: '👵', col: '#8a6bb8', msgs: [{ from: 'grandma', text: 'Hello dear this is Grandma. Is this the text' }, { from: 'grandma', text: 'Love you' }], unread: 0 },
  family: { name: 'Family 🏠', av: '🏠', col: '#2aa6a0', msgs: [{ from: 'mom', text: 'Reminder: dishes are EVERYONE\'S job' }, { from: 'dad', text: '👍' }], unread: 0 },
});
const SENDER = { jayden: 'Jayden', mia: 'Mia', mom: 'Mom', dad: 'Dad', grandma: 'Grandma', karen: 'Mrs. Karen' };
function phoneState() {
  if (!S.phone) S.phone = { battery: 64, bright: 0.7, wifiOn: true, wifiPw: null, wifiDead: false, knownPw: {}, data: 500, dnd: false, threads: THREADS0(), likes: 0, posted: null, towerBest: 0, feedIdx: 0, charging: false, photosTaken: 0 };
  return S.phone;
}

const Phone = (() => {
  let root = null, scr = null, appBox = null, app = 'home', thread = null, ctxOpts = {}, unsub = [], notifT = null;
  let clip = null, clipT = 0, tower = null, clipNext = null;
  const handlers = {};
  let listener = null;
  function st() { return phoneState(); }
  function mount(container, opts = {}) {
    unmount();
    ctxOpts = opts; root = container;
    const ph = el('div', { class: 'phone' });
    scr = el('div', { class: 'pscreen' });
    ph.append(scr);
    scr.append(el('div', { class: 'pnotch' }), el('div', { class: 'pstatus' }));
    appBox = el('div', { class: 'papp' }); scr.append(appBox);
    scr.append(el('div', { class: 'phomebar', onclick: () => { sfx('tap'); openApp('home'); } }));
    root.append(ph);
    unsub.push(onUpdate((g, rdt) => tick(g, rdt)));
    unsub.push(onKey((e, d) => { if (!d) return; if (app === 'tower' && e.code === 'Space') towerTap(); if (app === 'cliptok' && (e.code === 'ArrowDown' || e.code === 'ArrowUp') && clipNext) clipNext(1); }));
    openApp(opts.app || 'home', opts.thread);
    statusBar();
  }
  function unmount() { unsub.forEach(f => f()); unsub = []; if (root) root.innerHTML = ''; root = null; scr = null; app = 'home'; }
  function isOpen() { return !!root; }
  function statusBar() {
    if (!scr) return; const p = st();
    const net = p.wifiOn ? '📶 Wi-Fi' : (p.data > 0 ? '📶 5G' : '📵');
    scr.querySelector('.pstatus').innerHTML = `<span>${gameClockStr().replace(/ [AP]M/, '')}</span><span class="r">${p.dnd ? '🌙' : ''}<span style="font-size:11px">${net}</span><span class="pbat ${p.battery < 20 ? 'low' : ''}"><div style="width:${p.battery}%"></div></span><span style="font-size:11px">${Math.floor(p.battery)}%${p.charging ? '⚡' : ''}</span></span>`;
  }
  // --------------- ticking ---------------
  let sbT = 0;
  function tick(g, rdt) {
    const p = st();
    if (p.charging) p.battery = Math.min(100, p.battery + g * 0.25);
    if (root && scr) {
      if (!p.charging) p.battery = Math.max(0, p.battery - g * 0.042 * (0.5 + p.bright) * (ctxOpts.drain || 1));
      scr.style.filter = `brightness(${0.45 + p.bright * 0.6})`;
      sbT += rdt; if (sbT > 0.5) { sbT = 0; statusBar(); }
      if (p.battery <= 0 && !p.charging) { if (!scr.querySelector('.pdead')) { scr.append(el('div', { class: 'pdead' }, el('div', { class: 'bigbat' }), 'Battery empty. Find a charger.')); if (ctxOpts.onDead) ctxOpts.onDead(); } return; }
      else { const d = scr.querySelector('.pdead'); if (d) d.remove(); }
      if (app === 'cliptok') drawClip(rdt);
      if (app === 'tower') towerTick(rdt);
      if (app === 'camera') drawCamera();
    }
  }
  // --------------- apps ---------------
  function openApp(name, arg) {
    app = name; if (!appBox) return;
    appBox.innerHTML = ''; appBox.style.background = '';
    if (name === 'home') home();
    else if (name === 'messages') messages();
    else if (name === 'thread') openThread(arg);
    else if (name === 'cliptok') cliptok();
    else if (name === 'tower') towerApp();
    else if (name === 'photos') photos();
    else if (name === 'camera') camera();
    else if (name === 'settings') settings();
    if (ctxOpts.onApp) ctxOpts.onApp(name);
  }
  function unreadTotal() { let n = 0; for (const k in st().threads) n += st().threads[k].unread; return n; }
  function home() {
    const d = new Date(); const h = el('div', { class: 'phome' });
    h.append(el('div', { class: 'pclockbig', text: gameClockStr().replace(/ [AP]M/, '') }), el('div', { class: 'pdate', text: d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) }));
    const grid = el('div', { class: 'pgrid' });
    const apps = [['messages', '💬', 'Messages', '#34c759'], ['cliptok', '🎵', 'ClipTok', '#111'], ['tower', '🧱', 'Tap Tower', '#ff9500'], ['photos', '🌄', 'Photos', '#fff'], ['camera', '📷', 'Camera', '#555'], ['settings', '⚙️', 'Settings', '#8e8e93']];
    for (const [id, ic, nm, col] of apps) {
      const badgeN = id === 'messages' ? unreadTotal() : 0;
      grid.append(el('div', { class: 'papp-ic', onclick: () => { sfx('tap'); openApp(id); } }, el('div', { class: 'i', style: { background: col } }, ic), nm, badgeN ? el('div', { class: 'badge', text: badgeN }) : null));
    }
    h.append(grid); appBox.append(h); appBox.style.paddingTop = '0';
  }
  function hdr(title, back = 'home') {
    appBox.style.paddingTop = '40px';
    return el('div', { class: 'phdr' }, el('span', { class: 'pback', text: '‹', onclick: () => { sfx('tap'); openApp(back); } }), title);
  }
  function messages() {
    appBox.append(hdr('Messages'));
    const list = el('div', { class: 'plist' });
    const ids = Object.keys(st().threads).sort((a, b) => (st().threads[b].last || 0) - (st().threads[a].last || 0));
    for (const id of ids) {
      const t = st().threads[id]; if (t.hidden) continue; const last = t.msgs[t.msgs.length - 1];
      list.append(el('div', { class: 'pthread', onclick: () => { sfx('tap'); openApp('thread', id); } },
        el('div', { class: 'av', style: { background: t.col } }, t.av),
        el('div', {}, el('div', { class: 'nm', text: t.name }), el('div', { class: 'pv', text: last ? (last.from === 'me' ? 'You: ' : '') + (last.img ? '📷 Photo' : last.text) : '' })),
        t.unread ? el('div', { class: 'dot' }) : null));
    }
    appBox.append(list);
  }
  function openThread(id) {
    thread = id; const t = st().threads[id]; t.unread = 0;
    appBox.append(hdr(t.name, 'messages'));
    const box = el('div', { class: 'pmsgs' });
    for (const m of t.msgs) box.append(bubble(m, id));
    if (t.typing) box.append(el('div', { class: 'bub them typing', text: '• • •' }));
    appBox.append(box);
    const rep = el('div', { class: 'preply' });
    if (t.replies) {
      const chips = el('div', { class: 'pchips' });
      t.replies.opts.forEach((o, i) => chips.append(el('div', { class: 'pchip', text: o, onclick: () => sendReply(id, o, i) })));
      rep.append(chips);
    }
    const inp = el('input', { placeholder: t.locked ? 'You can\'t reply to this' : 'iMessage', maxlength: 120 });
    if (t.locked) inp.disabled = true;
    const send = () => { const v = inp.value.trim(); if (!v) return; inp.value = ''; sendReply(id, v, -1); };
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') send(); });
    rep.append(el('div', { class: 'pinrow' }, inp, el('button', { text: '↑', onclick: send })));
    appBox.append(rep);
    setTimeout(() => { box.scrollTop = box.scrollHeight; }, 0);
    if (ctxOpts.onRead) ctxOpts.onRead(id);
  }
  function bubble(m, tid) {
    if (m.from === 'sys') return el('div', { class: 'bub sys', text: m.text });
    const mine = m.from === 'me';
    const b = el('div', { class: 'bub ' + (mine ? 'me' : 'them') });
    const t = st().threads[tid];
    if (!mine && (tid === 'squad' || tid === 'family')) b.append(el('div', { class: 'who', text: SENDER[m.from] || m.from }));
    if (m.img) { const c = el('canvas', { width: 240, height: 240, style: { width: '200px', height: '200px' } }); drawPhoto(c.getContext('2d'), m.img, 240); b.append(c); if (m.text) b.append(el('div', { text: m.text, style: { marginTop: '4px' } })); }
    else b.append(m.text);
    return b;
  }
  function sendReply(id, text, idx) {
    const t = st().threads[id]; if (t.locked) return;
    sfx('swoosh');
    t.msgs.push({ from: 'me', text }); t.last = G.time + 1e6;
    const r = t.replies; t.replies = null;
    if (app === 'thread' && thread === id) openApp('thread', id);
    stat('textsSent');
    if (listener) listener('sent', id);
    const h = r ? handlers[r.id] : handlers['default:' + id] || handlers.default;
    if (h) h(text, r ? idx : -1, id);
  }
  // push a message into a thread; notifies if the user isn't looking at it
  function receive(id, text, opts = {}) {
    const p = st(); const t = p.threads[id]; if (!t) return;
    const from = opts.from || id;
    const deliver = () => {
      t.typing = false;
      t.msgs.push({ from, text, img: opts.img }); t.last = G.time + 1e6 + t.msgs.length;
      if (t.hidden) t.hidden = false;
      if (opts.replies) t.replies = { id: opts.replies.id, opts: opts.replies.opts };
      const viewing = root && app === 'thread' && thread === id;
      if (viewing) openApp('thread', id);
      else { t.unread++; if (root && app === 'home') openApp('home'); }
      if (!p.dnd || opts.urgent) { if (viewing) sfx('msg'); else { sfx(root ? 'msg' : 'buzz'); banner(t, from, opts.img ? '📷 Photo' : text, id); } }
      if (listener) listener('msg', id, text, from);
    };
    const delay = opts.delay == null ? 1.2 : opts.delay;
    if (delay > 0) { t.typing = true; if (root && app === 'thread' && thread === id) openApp('thread', id); if (listener) listener('typing', id); after(delay, deliver); } else deliver();
  }
  function setReplies(id, rid, opts) { const t = st().threads[id]; t.replies = { id: rid, opts }; if (root && app === 'thread' && thread === id) openApp('thread', id); }
  function banner(t, from, text, id) {
    if (!scr) return;
    const old = scr.querySelector('.pnotif'); if (old) old.remove();
    const n = el('div', { class: 'pnotif', onclick: () => { n.remove(); openApp('thread', id); } }, el('div', { class: 'ni', style: { background: t.col } }, t.av), el('div', {}, el('b', { text: (id === 'squad' || id === 'family') ? `${t.name} · ${SENDER[from] || ''}` : t.name }), String(text).slice(0, 70)));
    scr.append(n); clearTimeout(notifT); notifT = setTimeout(() => n.remove(), 3500);
  }
  // --------------- ClipTok ---------------
  const CLIP_KINDS = ['dance', 'cat', 'cook', 'hack', 'pov', 'soap', 'gd', 'skate', 'trend', 'dog'];
  const CLIP_CAPS = {
    dance: ['new dance just dropped 🕺 #fyp', 'learn this in 5 seconds', 'my mom tried this 💀'],
    cat: ['he does this every day at 4pm', 'cat.exe has stopped working', 'rate my cat 1-10'],
    cook: ['1 minute pancakes 🥞', 'gordon would cry', 'how to make toast (advanced)'],
    hack: ['life hack: hide dishes in the oven ✅', 'this hack saves 3 hours', 'teachers HATE this'],
    pov: ['POV: you hear mom\'s car pull in', 'POV: "who used the last of the milk"', 'POV: you said "in 5 minutes" an hour ago'],
    soap: ['oddly satisfying 🧼', 'soap cutting ASMR', 'wait for the crunch'],
    gd: ['first try 😎 (attempt 4,000)', 'hardest level in the game', 'my hand is shaking'],
    skate: ['landed it first try', 'day 47 of learning kickflips', 'the ending 💀'],
    trend: ['tell me you haven\'t done the dishes without telling me', 'things my mom says 1/10', 'this is a sign to go outside'],
    dog: ['he heard the word "walk"', 'dog vs. vacuum round 12', 'good boy compilation'],
  };
  function newClip() {
    const i = st().feedIdx++;
    const kind = CLIP_KINDS[(i * 7 + 3) % CLIP_KINDS.length];
    return { kind, seed: i, cap: CLIP_CAPS[kind][i % CLIP_CAPS[kind].length], user: '@' + pick(['vibecheck', 'noodle.boi', 'kayla.xo', 'skaterdan', 'chefmike', 'cattok', 'lol.moments', 'gd.pro', 'momsays']), likes: randi(2, 900) + 'K', liked: false };
  }
  function cliptok() {
    appBox.style.paddingTop = '0';
    const p = st();
    const box = el('div', { class: 'cliptok' });
    const cv = el('canvas', { width: 316, height: 666, style: { width: '100%', height: '100%' } });
    box.append(cv);
    box.append(el('div', { class: 'cliptabs', html: 'Following &nbsp; <u>For You</u>' }));
    box.append(el('div', { class: 'clipdata' }));
    const ui = el('div', { class: 'clipui' });
    const heart = el('div', { class: 'h', text: '♥' });
    const likeN = el('div');
    heart.addEventListener('click', e => { e.stopPropagation(); if (!clip) return; clip.liked = !clip.liked; sfx('pop'); upd(); });
    ui.append(heart, likeN, el('div', { class: 'h', text: '💬' }), el('div', { text: randi(10, 999) }), el('div', { class: 'h', text: '↗' }));
    box.append(ui);
    const cap = el('div', { class: 'clipcap' }); box.append(cap);
    box.append(el('div', { class: 'cliphint', text: 'scroll / swipe / ↑↓ for next' }));
    appBox.append(box);
    const upd = () => { heart.classList.toggle('on', clip.liked); likeN.textContent = clip.likes; cap.innerHTML = `<b>${esc(clip.user)}</b>${esc(clip.cap)}`; const dd = box.querySelector('.clipdata'); dd.textContent = p.wifiOn ? '' : `Using mobile data · ${Math.max(0, Math.floor(p.data))} MB left`; };
    const next = dir => {
      if (!p.wifiOn) { if (p.data <= 0) return showNoData(box); p.data -= 25; }
      clip = newClip(); clipT = 0; sfx('swoosh'); stat('clipsWatched'); upd();
      if (!p.wifiOn && p.data <= 0) showNoData(box);
    };
    let wheelLock = 0;
    box.addEventListener('wheel', e => { e.preventDefault(); if (performance.now() < wheelLock) return; wheelLock = performance.now() + 500; if (e.deltaY > 0) next(1); });
    let sy = null; box.addEventListener('pointerdown', e => { sy = e.clientY; });
    box.addEventListener('pointerup', e => { if (sy != null && sy - e.clientY > 40) next(1); sy = null; });
    box.addEventListener('dblclick', () => { if (clip && !clip.liked) { clip.liked = true; sfx('pop'); upd(); } });
    clipNext = next;
    if (!p.wifiOn && p.data <= 0) { clip = newClip(); upd(); showNoData(box); }
    else { clip = newClip(); clipT = 0; upd(); if (!p.wifiOn) p.data -= 25; }
    box._cv = cv;
  }
  function showNoData(box) { if (box.querySelector('.nodata')) return; box.append(el('div', { class: 'nodata' }, el('div', { style: { fontSize: '50px' }, text: '📵' }), 'No internet connection.', el('small', { text: st().wifiDead ? 'The Wi-Fi is... gone?' : 'Connect to Wi-Fi in Settings.' }))); }
  function drawClip(rdt) {
    const box = appBox.querySelector('.cliptok'); if (!box || !clip) return; const cv = box._cv; const c = cv.getContext('2d');
    if (box.querySelector('.nodata')) return;
    clipT += rdt; const t = clipT, W = 316, H = 666, k = clip.kind, s = clip.seed;
    const hue = (s * 47) % 360;
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, `hsl(${hue},55%,45%)`); g.addColorStop(1, `hsl(${(hue + 60) % 360},55%,18%)`); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.save(); c.translate(-162, 140);
    if (k === 'dance') { c.fillStyle = '#0004'; c.fillRect(162, 380, W, 150); V.stick(c, 320, 420, 2.6, t, '#fff', 'dance'); }
    else if (k === 'cat') { V.cat(c, 330, 380, 1.6, t, { shock: Math.sin(t * 2) > 0.7 }); }
    else if (k === 'dog') { V.dog(c, 320, 300, 1.1 + Math.sin(t * 5) * 0.03, t, { pucker: Math.sin(t * 1.5) > 0.8 }); }
    else if (k === 'cook') { V.ell(c, 320, 330, 120, 30, '#333'); c.fillStyle = '#333'; c.fillRect(430, 322, 120, 14); const fy = Math.abs(Math.sin(t * 2.5)) * 140; V.ell(c, 320, 318 - fy, 70, 18, '#e8b25a'); }
    else if (k === 'hack') { V.txt(c, '✅ HACK #' + (s % 40 + 1), 320, 120, 36, '#7dff5a'); c.fillStyle = '#ccc'; c.fillRect(220, 200, 200, 180); c.fillStyle = '#222'; c.fillRect(235, 215, 170, 120); for (let i = 0; i < 4; i++) V.ell(c, 320, 330 - i * 14 - (t * 30 % 14), 60, 10, '#fff'); }
    else if (k === 'pov') { c.fillStyle = '#3a2a1a'; c.fillRect(230, 120, 180, 330); const o = Math.min(1, t / 3); c.fillStyle = '#ffe9a8'; c.fillRect(230, 120, 180 * o * 0.4, 330); if (o > 0.6) { V.circ(c, 270, 190, 22, '#000'); c.fillStyle = '#000'; c.fillRect(252, 212, 36, 100); } V.txt(c, 'POV', 320, 90, 40, '#fff'); }
    else if (k === 'soap') { c.fillStyle = `hsl(${hue},80%,70%)`; c.fillRect(220, 250, 200, 140); const cut = (t * 60) % 200; c.fillStyle = '#ddd'; c.fillRect(220 + cut, 200, 6, 220); for (let i = 0; i < 8; i++) c.fillRect(220 + (cut - i * 22), 250 + ((t * 80 + i * 30) % 160), 16, 5); }
    else if (k === 'gd') { c.fillStyle = '#0006'; c.fillRect(162, 400, W, 200); for (let i = 0; i < 6; i++) { const x = 162 + ((i * 90 - t * 200) % 540 + 540) % 540; c.fillStyle = '#000'; c.beginPath(); c.moveTo(x, 400); c.lineTo(x + 15, 370); c.lineTo(x + 30, 400); c.fill(); } const jy = Math.abs(Math.sin(t * 4.4)) * 70; c.fillStyle = '#7dff5a'; c.fillRect(260, 368 - jy, 32, 32); }
    else if (k === 'skate') { const x = 162 + ((t * 120) % 400); c.fillStyle = '#555'; c.fillRect(162, 420, W, 10); const air = Math.max(0, Math.sin(t * 2)) * 80; V.stick(c, x, 400 - air, 1.8, t, '#fff', 'walk'); c.fillStyle = '#c33'; c.fillRect(x - 30, 402 - air, 60, 8); }
    else if (k === 'trend') { V.txt(c, clip.cap.split(' ').slice(0, 4).join(' '), 320, 200, 26, '#fff'); V.txt(c, clip.cap.split(' ').slice(4, 9).join(' '), 320, 240, 26, '#fff'); const e = ['😭', '💀', '🙂', '😳'][Math.floor(t) % 4]; V.txt(c, e, 320, 380, 90, '#fff', null); }
    c.restore();
    // progress line
    c.fillStyle = '#fff5'; c.fillRect(0, H - 4, W, 4); c.fillStyle = '#fff'; c.fillRect(0, H - 4, W * ((t % 12) / 12), 4);
  }
  // --------------- Tap Tower ---------------
  function towerApp() {
    appBox.style.paddingTop = '0';
    const cv = el('canvas', { width: 316, height: 666, style: { width: '100%', height: '100%', cursor: 'pointer' } });
    appBox.append(cv);
    tower = { cv, blocks: [{ x: 58, w: 200 }], cur: null, dir: 1, speed: 160, over: false, score: 0, cam: 0, fall: [] };
    newBlock();
    cv.addEventListener('pointerdown', e => { e.stopPropagation(); towerTap(); });
  }
  function newBlock() { const top = tower.blocks[tower.blocks.length - 1]; tower.cur = { x: tower.dir > 0 ? -top.w : 316, w: top.w }; tower.speed = 150 + tower.score * 9; }
  function towerTap() {
    const T = tower; if (!T) return;
    if (T.over) { openApp('tower'); return; }
    const top = T.blocks[T.blocks.length - 1], c = T.cur;
    const l = Math.max(top.x, c.x), r = Math.min(top.x + top.w, c.x + c.w);
    if (r - l <= 2) { T.over = true; sfx('die'); T.fall.push({ x: c.x, w: c.w, y: T.blocks.length, vy: 0 }); const p = st(); if (T.score > p.towerBest) p.towerBest = T.score; return; }
    if (Math.abs(c.x - top.x) < 4) { sfx('win'); T.blocks.push({ x: top.x, w: top.w }); }
    else { sfx('place'); if (c.x < l) T.fall.push({ x: c.x, w: l - c.x, y: T.blocks.length, vy: 0 }); if (c.x + c.w > r) T.fall.push({ x: r, w: c.x + c.w - r, y: T.blocks.length, vy: 0 }); T.blocks.push({ x: l, w: r - l }); }
    T.score++; T.dir *= -1; newBlock(); stat('towerBlocks');
  }
  function towerTick(rdt) {
    const T = tower; if (!T) return; const c = T.cv.getContext('2d'); const W = 316, H = 666, BH = 30;
    if (!T.over) { T.cur.x += T.dir * T.speed * rdt; if (T.cur.x > W) T.dir = -1; if (T.cur.x + T.cur.w < 0) T.dir = 1; }
    T.cam = lerp(T.cam, Math.max(0, T.blocks.length - 12) * BH, 0.1);
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, `hsl(${200 + T.score * 4},60%,55%)`); g.addColorStop(1, `hsl(${240 + T.score * 4},50%,25%)`); c.fillStyle = g; c.fillRect(0, 0, W, H);
    const yOf = i => H - 60 - i * BH + T.cam;
    T.blocks.forEach((b, i) => { c.fillStyle = `hsl(${(i * 23) % 360},75%,60%)`; c.fillRect(b.x, yOf(i), b.w, BH - 2); });
    if (!T.over) { const i = T.blocks.length; c.fillStyle = `hsl(${(i * 23) % 360},75%,60%)`; c.fillRect(T.cur.x, yOf(i), T.cur.w, BH - 2); }
    for (const f of T.fall) { f.vy += 900 * rdt; f.dy = (f.dy || 0) + f.vy * rdt; c.fillStyle = '#fff8'; c.fillRect(f.x, yOf(f.y) + f.dy, f.w, BH - 2); }
    c.fillStyle = '#fff'; c.font = '900 48px system-ui'; c.textAlign = 'center'; c.fillText(T.score, W / 2, 110);
    c.font = '600 14px system-ui'; c.fillText('BEST ' + st().towerBest, W / 2, 134);
    if (T.over) { c.fillStyle = '#000a'; c.fillRect(0, 250, W, 140); c.fillStyle = '#fff'; c.font = '900 34px system-ui'; c.fillText('GAME OVER', W / 2, 305); c.font = '16px system-ui'; c.fillText('tap to try again', W / 2, 340); }
    else if (T.score === 0) { c.font = '16px system-ui'; c.fillText('tap to drop the block', W / 2, 180); }
  }
  // --------------- Photos ---------------
  const PHOTOS = [
    { id: 'biscuit', cap: 'March 3, 2026 · Biscuit\'s 10th birthday!!! 🎂🐶 best boy' },
    { id: 'selfie', cap: 'Sept 2 · first day back 😐' },
    { id: 'sink', cap: 'Sept 19 · the sink (do not look)' },
    { id: 'gd98', cap: 'Sept 20 · 98% 😭😭😭' },
    { id: 'beach', cap: 'July 14 · beach trip w/ fam' },
    { id: 'meme', cap: 'saved image' },
  ];
  function photos() {
    appBox.append(hdr('Photos'));
    const grid = el('div', { class: 'pphotos' });
    const list = PHOTOS.concat((st().extraPhotos || []).map(id => ({ id, cap: 'Just now' })));
    for (const ph of list) {
      const c = el('canvas', { width: 240, height: 240 }); drawPhoto(c.getContext('2d'), ph.id, 240);
      c.addEventListener('click', () => {
        const big = el('canvas', { width: 290, height: 290 }); drawPhoto(big.getContext('2d'), ph.id, 290);
        const ov = el('div', { class: 'pbigphoto', onclick: () => ov.remove() }, big, el('div', { text: ph.cap }), el('small', { text: 'tap to close', style: { color: '#666' } }));
        appBox.append(ov); sfx('tap'); if (ctxOpts.onPhoto) ctxOpts.onPhoto(ph.id);
      });
      grid.append(c);
    }
    appBox.append(grid);
  }
  function camera() {
    appBox.style.paddingTop = '0'; appBox.style.background = '#000';
    const cv = el('canvas', { width: 316, height: 520, style: { width: '100%', marginTop: '40px' } });
    appBox.append(cv);
    const shoot = el('div', { style: { width: '70px', height: '70px', borderRadius: '50%', border: '5px solid #fff', margin: '14px auto', background: '#fff3', cursor: 'pointer' } });
    shoot.addEventListener('click', () => {
      sfx('shutter'); scr.style.transition = 'none'; const fl = el('div', { style: { position: 'absolute', inset: '0', background: '#fff', zIndex: 50 } }); scr.append(fl); setTimeout(() => fl.remove(), 120);
      const p = st(); p.photosTaken++; if (ctxOpts.onShoot) ctxOpts.onShoot(); else toast('📸 Saved to Photos');
      p.extraPhotos = (p.extraPhotos || []).concat(ctxOpts.cameraSubject || 'room').slice(-6);
    });
    appBox.append(shoot);
    appBox._cam = cv;
  }
  function drawCamera() {
    const cv = appBox._cam; if (!cv) return; const c = cv.getContext('2d');
    drawPhoto(c, ctxOpts.cameraSubject || 'room', 316, 520, G.time);
    c.strokeStyle = '#fff6'; c.lineWidth = 1; for (let i = 1; i < 3; i++) { c.beginPath(); c.moveTo(316 * i / 3, 0); c.lineTo(316 * i / 3, 520); c.moveTo(0, 520 * i / 3); c.lineTo(316, 520 * i / 3); c.stroke(); }
  }
  // --------------- Settings ---------------
  function settings() {
    appBox.append(hdr('Settings'));
    const p = st(); const box = el('div', { class: 'pset' });
    const sw = (on, fn) => { const s = el('div', { class: 'sw' + (on ? ' on' : '') }); s.addEventListener('click', () => { sfx('tap'); fn(); openApp('settings'); }); return s; };
    const need = p.wifiPw && !p.knownPw[p.wifiPw];
    box.append(el('div', { class: 'prow' }, '📶 Wi-Fi', el('span', { style: { color: '#999', fontSize: '12px' }, text: p.wifiOn ? 'Connected' : (p.wifiDead ? 'No networks' : 'Not connected') })));
    if (!p.wifiDead) {
      box.append(el('div', { class: 'prow pnet', onclick: () => { if (p.wifiOn) return; if (need) pwPrompt(); else { p.wifiOn = true; sfx('good'); openApp('settings'); if (ctxOpts.onWifi) ctxOpts.onWifi(true); } } },
        (p.wifiOn ? '✓ ' : '') + 'HomeNet-5G', el('span', { style: { marginLeft: 'auto', color: '#999' }, text: need ? '🔒' : (p.wifiOn ? '' : 'tap to join') })));
    }
    box.append(el('div', { class: 'prow' }, '🔒 xfinitywifi_NEIGHBOR', el('span', { style: { marginLeft: 'auto', color: '#666' }, text: '🔒' })));
    box.append(el('div', { class: 'prow' }, '📡 Mobile data', el('span', { style: { marginLeft: 'auto', color: '#999', fontSize: '13px' }, text: Math.max(0, Math.floor(p.data)) + ' MB left' })));
    box.append(el('div', { class: 'prow' }, '🌙 Do Not Disturb', sw(p.dnd, () => { p.dnd = !p.dnd; })));
    const sl = el('input', { type: 'range', min: 5, max: 100, value: Math.round(p.bright * 100), style: { flex: 1 } });
    sl.addEventListener('input', () => { p.bright = sl.value / 100; });
    box.append(el('div', { class: 'prow' }, '☀️', sl));
    box.append(el('div', { class: 'prow' }, '🔋 Battery', el('span', { style: { marginLeft: 'auto', color: '#999' }, text: Math.floor(p.battery) + '%' + (p.charging ? ' (charging)' : '') })));
    if (ctxOpts.extraSettings) ctxOpts.extraSettings(box);
    appBox.append(box);
  }
  function pwPrompt() {
    const p = st();
    const inp = el('input', { placeholder: 'Password', style: { width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #444', background: '#111', color: '#fff', fontSize: '15px' } });
    const msg = el('div', { style: { color: '#f66', fontSize: '12px', minHeight: '16px' } });
    const ov = el('div', { class: 'pbigphoto', style: { justifyContent: 'flex-start', paddingTop: '120px' } }, el('b', { text: 'Enter the password for "HomeNet-5G"', style: { color: '#fff' } }), inp, msg);
    const tryIt = () => {
      const v = inp.value.trim().toLowerCase().replace(/\s+/g, '');
      stat('pwTries');
      if (v === p.wifiPw.toLowerCase()) { p.knownPw[p.wifiPw] = 1; p.wifiOn = true; sfx('good'); ov.remove(); openApp('settings'); if (ctxOpts.onWifi) ctxOpts.onWifi(true, true); }
      else { sfx('wrong'); msg.textContent = 'Incorrect password'; inp.value = ''; if (ctxOpts.onWrongPw) ctxOpts.onWrongPw(v); }
    };
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') tryIt(); });
    ov.append(el('div', { class: 'pbtnrow' }, el('button', { class: 'pbtn2 gray', text: 'Cancel', onclick: () => ov.remove() }), el('button', { class: 'pbtn2', text: 'Join', onclick: tryIt })));
    appBox.append(ov); setTimeout(() => inp.focus(), 30);
  }
  return {
    mount, unmount, isOpen, receive, setReplies, handlers, openApp, send: sendReply, bubble,
    get app() { return app; }, get thread() { return thread; },
    set listener(f) { listener = f; }, get listener() { return listener; },
    refresh() { if (root) openApp(app, thread); },
  };
})();

// Drawn "photos" (also used inside message bubbles and the camera)
function drawPhoto(c, id, W, H = W, t = 0) {
  c.save(); const s = W / 240; c.scale(s, H / 240 * (H === W ? 1 : 1));
  const sy = H / W; // for camera tall view we stretch background only
  const bg = (a, b) => { const g = c.createLinearGradient(0, 0, 0, 240 * sy); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(0, 0, 240, 240 * sy); };
  if (H !== W) { c.restore(); c.save(); c.scale(W / 240, W / 240); }
  if (id === 'biscuit') {
    bg('#ffe0ec', '#ffc2d8');
    c.fillStyle = '#fff'; c.fillRect(60, 150, 120, 60); c.fillStyle = '#ff9ec4'; c.fillRect(60, 150, 120, 14);
    c.fillStyle = '#ffd24a'; c.font = '900 34px system-ui'; c.textAlign = 'center'; c.fillText('10', 120, 145);
    c.fillStyle = '#ffae00'; c.beginPath(); c.ellipse(108, 108, 4, 7, 0, 0, 7); c.ellipse(132, 108, 4, 7, 0, 0, 7); c.fill();
    V.dog(c, 190, 100, 0.45, 0);
    c.fillStyle = '#c0487a'; c.font = '700 16px system-ui'; c.fillText('HAPPY BDAY BISCUIT', 120, 36);
    for (let i = 0; i < 16; i++) { c.fillStyle = `hsl(${i * 40},80%,60%)`; c.fillRect((i * 53) % 240, (i * 37) % 80 + 44, 5, 8); }
  } else if (id === 'selfie' || id === 'room') {
    bg('#3b3352', '#2a2438');
    c.fillStyle = '#1e1a2a'; c.fillRect(0, 170, 240, 70 * sy + 70);
    c.fillStyle = '#e05a8a'; c.fillRect(20, 40, 30, 70);
    const f = c.getTransform(); c.translate(60, 60 + Math.sin(t * 2) * 2); drawFace(c, 'you', id === 'room' ? 'neutral' : 'annoyed', 120); c.setTransform(f);
  } else if (id === 'sink' || id === 'sink2') {
    bg('#dfe6ea', '#b8c4cc');
    c.fillStyle = '#9aa6ae'; c.fillRect(20, 120, 200, 110);
    for (let i = 0; i < 14; i++) { c.fillStyle = ['#fff', '#eee', '#dde', '#f6e8d8'][i % 4]; c.beginPath(); c.ellipse(50 + (i * 37) % 150, 190 - Math.floor(i / 4) * 22, 36, 11, (i % 3 - 1) * 0.2, 0, 7); c.fill(); c.fillStyle = '#8a5a2a88'; c.beginPath(); c.arc(40 + (i * 37) % 150, 188 - Math.floor(i / 4) * 22, 5, 0, 7); c.fill(); }
    c.fillStyle = '#6a8a3a'; c.beginPath(); c.arc(170, 110, 12, 0, 7); c.fill();
    if (id === 'sink2') { c.fillStyle = '#c33'; c.font = '900 22px system-ui'; c.textAlign = 'center'; c.fillText('LOOK AT THIS', 120, 40); }
  } else if (id === 'gd98') {
    bg('#2f6bff', '#6a3de0'); c.fillStyle = '#0006'; c.fillRect(0, 180, 240, 60);
    c.fillStyle = '#7dff5a'; c.fillRect(20, 20, 196, 14); c.fillStyle = '#fff'; c.font = '900 40px system-ui'; c.textAlign = 'center'; c.fillText('98%', 120, 120);
    c.fillStyle = '#000'; c.beginPath(); c.moveTo(150, 180); c.lineTo(165, 150); c.lineTo(180, 180); c.fill();
  } else if (id === 'beach') {
    bg('#7fd0ff', '#dff4ff'); c.fillStyle = '#2a8ad6'; c.fillRect(0, 130, 240, 40); c.fillStyle = '#f4dca0'; c.fillRect(0, 170, 240, 70);
    V.circ(c, 200, 40, 20, '#ffe23a'); V.stick(c, 70, 200, 0.9, 0, '#333', 'cheer'); V.stick(c, 110, 200, 1, 0, '#333', 'stand'); V.stick(c, 145, 200, 0.7, 0, '#333', 'cheer');
  } else if (id === 'meme') {
    bg('#fff', '#eee'); c.fillStyle = '#000'; c.font = '700 15px system-ui'; c.textAlign = 'center';
    c.fillText('me: "I\'ll do it in 5 min"', 120, 40); c.fillText('5 hours later:', 120, 64);
    const f = c.getTransform(); c.translate(70, 90); drawFace(c, 'you', 'neutral', 100); c.setTransform(f);
  } else if (id === 'cat') {
    bg('#e8dcc8', '#c8b8a0'); c.fillStyle = '#8a6a4a'; c.fillRect(0, 170, 240, 70);
    V.cat(c, 130, 190, 1.3, 1, { col: '#9a9a9a' });
    c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.arc(40, 40, 60, 0, 7); c.fill();
  } else if (id === 'viral') {
    bg('#111', '#333'); const f = c.getTransform(); c.translate(70, 50); drawFace(c, 'you', 'happy', 100); c.setTransform(f);
    c.fillStyle = '#ff2d55'; c.font = '900 22px system-ui'; c.textAlign = 'center'; c.fillText('♥ ' + (S && S.phone ? S.phone.likes : 0), 120, 200);
  } else {
    bg('#333', '#111');
  }
  c.restore();
}
