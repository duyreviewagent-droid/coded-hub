'use strict';
// Phase 1: five real minutes on the PC. Then Mom comes home.
const MOM_ARRIVES = 300;
Scenes.pc = (() => {
  let screenEl, winEl, curApp = null, phoneOv = null, momStarted = false;
  function enter() {
    S.phase = 'pc'; momStarted = false; curApp = null;
    showClock(false); showMood(false);
    phoneState();
    const room = el('div', { class: 'room' });
    const rcv = el('canvas', { width: 1280, height: 720, style: { position: 'absolute', inset: '0' } });
    room.append(rcv);
    const paintRoom = () => drawRoom(rcv.getContext('2d'));
    paintRoom(); let rT = 0; onUpdate(g => { rT += g; if (rT > 20) { rT = 0; paintRoom(); } });
    const mon = el('div', { class: 'monitor' }, el('div', { class: 'led' }));
    screenEl = el('div', { class: 'screen' });
    mon.append(screenEl);
    const desk = el('div', { class: 'desk' }, el('div', { id: 'deskPhone', onclick: openPhone }, el('div', { class: 'dpglass' })));
    room.append(mon, desk, el('div', { class: 'screenglow' }));
    $('#scene').append(room);
    desktop(); registerHandlers();
    Phone.listener = (kind, id) => { if (curApp === 'msg') PCMsg.refresh(); if (kind === 'msg' && !Phone.isOpen() && !(curApp === 'msg' && PCMsg.viewing === id)) { const d = $('#deskPhone'); if (d) { d.classList.remove('notif'); void d.offsetWidth; d.classList.add('notif'); } } };
    onUpdate(g => {
      if (momStarted) return;
      S.pcTime += g;
      for (const ev of EVENTS) if (S.pcTime >= ev.t && !S.fired['pc_' + ev.id]) { S.fired['pc_' + ev.id] = 1; ev.fn(); }
      if (S.pcTime >= MOM_ARRIVES) momArrives();
    });
    Music.play(SONGS.menu); Ambience.start('pc');
    if (S.pcTime < 1) script(async () => {
      await say('narrator', 'It\'s 3:30 PM. School\'s out. Mom\'s at work.\nThe computer is right there.', { auto: 6 });
      await say('narrator', 'Use your mouse. Watch some YouTube. Play some Geometry Dash. Check your phone.\nWhat could go wrong?', { auto: 7 });
    });
  }
  const EVENTS = [
    { t: 25, id: 'sq1', fn: () => Phone.receive('squad', 'ok i\'m about to beat bass step watch', { from: 'jayden' }) },
    { t: 40, id: 'sq2', fn: () => Phone.receive('squad', 'jayden ur on attempt 400', { from: 'mia' }) },
    { t: 75, id: 'mom1', fn: () => Phone.receive('mom', 'Leaving work in a bit. Did you do the dishes like I asked? 🍽️', { replies: { id: 'pcMom', opts: ['yes 👍', 'not yet', 'doing them now', 'what dishes'] } }) },
    { t: 130, id: 'sq3', fn: () => Phone.receive('squad', 'has anyone seen the lofi dishes video lmaooo', { from: 'mia' }) },
    { t: 170, id: 'sq4', fn: () => Phone.receive('squad', 'my mom just got home and asked about the dishes 💀 pray for me', { from: 'jayden' }) },
    { t: 215, id: 'mom2', fn: () => { if (!S.flags.pcMomReplied) Phone.receive('mom', 'Hello?? I can see you read that.', {}); } },
    { t: 250, id: 'sq5', fn: () => Phone.receive('squad', 'wait what time does ur mom get home', { from: 'mia' }) },
    { t: 284, id: 'car', fn: () => { sfx('car'); toast('🚗 …was that a car in the driveway?'); } },
    { t: 294, id: 'keys', fn: () => { sfx('keys'); } },
  ];
  function registerHandlers() {
  Phone.handlers.pcMom = (text, idx) => {
    S.flags.pcMomReplied = true;
    const t = text.toLowerCase();
    if (idx === 0 || /\b(yes|yeah|yep|ya|done|did)\b/.test(t)) { S.flags.textedYes = true; Phone.receive('mom', 'Good 😊 Love you. Home soon.', { delay: 2.5 }); }
    else if (idx === 1 || /not yet|later|no/.test(t)) { S.flags.textedHonest = true; Phone.receive('mom', 'Please have them done before I get home.', { delay: 2.5 }); }
    else if (idx === 2 || /now|doing/.test(t)) { S.flags.textedDoing = true; Phone.receive('mom', 'Thank you sweetie ❤️', { delay: 2.5 }); }
    else { S.flags.textedWhat = true; Phone.receive('mom', 'The ones in the SINK.', { delay: 2 }); }
  };
  Phone.handlers['default:squad'] = () => { Phone.receive('squad', pick(['lol', 'fr', 'real', '💀', 'W', 'ok but did u see that cat video']), { from: pick(['jayden', 'mia']), delay: 2 }); };
  }
  function desktop() {
    screenEl.innerHTML = '';
    const d = el('div', { class: 'desktop' }, el('div', { class: 'wmark', text: 'smiualter-phone' }));
    const icons = [
      ['yt', 'YouTube', '▶', '#f00'], ['gd', 'Geometry Dash', '■', '#7dff5a'], ['msg', 'Messages', '💬', '#34c759'], ['files', 'File Explorer', '📁', '#e8b84a'], ['hw', 'homework.docx', '📄', '#2b579a'], ['bin', 'Recycle Bin', '🗑️', '#667'], ['set', 'Settings', '⚙️', '#5a6270'],
    ];
    icons.forEach(([id, name, ic, col], i) => {
      const icon = el('div', { class: 'icon', style: { left: (16 + Math.floor(i / 5) * 104) + 'px', top: (12 + (i % 5) * 100) + 'px' }, ondblclick: () => openWin(id), onclick: e => { if (e.detail === 1) setTimeout(() => {}, 0); } },
        el('div', { class: 'ic', style: { background: col, color: id === 'gd' ? '#062' : '#fff' } }, ic), name);
      icon.addEventListener('click', () => openWin(id)); // single click is fine too — it's a game
      d.append(icon);
    });
    screenEl.append(d);
    const pin = (id, ic, tip) => el('div', { class: 'tb-pin', title: tip, text: ic, onclick: () => openWin(id) });
    const tb = el('div', { class: 'taskbar' }, el('div', { class: 'tb-start', text: '⊞', title: 'Settings', onclick: () => openWin('set') }), pin('files', '📁', 'File Explorer'), pin('yt', '🌐', 'YouTube'), pin('set', '⚙️', 'Settings'), el('div', { id: 'tbApps', style: { display: 'flex', gap: '4px', marginLeft: '6px' } }), el('div', { class: 'tb-user', id: 'tbUser' }), el('div', { class: 'tb-clock', id: 'tbClock' }));
    screenEl.append(tb);
    winEl = el('div'); screenEl.append(winEl);
    PCSettings.apply(screenEl);
    onUpdate(() => { const c = $('#tbClock'); if (c) c.innerHTML = gameClockStr() + '<br>' + new Date().toLocaleDateString(); });
  }
  function closeWin() {
    if (curApp === 'yt') YT.unmount(); if (curApp === 'gd') GD.unmount(); if (curApp === 'msg') PCMsg.unmount(); if (curApp === 'files') PCFiles.unmount(); if (curApp === 'set') PCSettings.unmount();
    if (curApp) sfx('winclose');
    winEl.innerHTML = ''; curApp = null; $('#tbApps').innerHTML = '';
    if (!Music.playing) Music.play(SONGS.menu);
  }
  function openWin(id) {
    if (momStarted) return;
    sfx('click');
    if (curApp === id) return;
    closeWin();
    const titles = { files: 'File Explorer', set: 'Settings', msg: 'Messages', yt: 'YouTube — Browser', gd: 'Geometry Dash', hw: 'homework.docx — Word', bin: 'Recycle Bin' };
    const body = el('div', { class: 'wbody' });
    const w = el('div', { class: 'win' }, el('div', { class: 'tbar' }, titles[id], el('div', { class: 'x', text: '✕', onclick: () => { sfx('click'); closeWin(); } })), body);
    winEl.append(w); curApp = id; sfx('winopen');
    $('#tbApps').append(el('div', { class: 'tb-app', text: titles[id].split(' —')[0] }));
    Music.stop();
    if (id === 'msg') { PCMsg.mount(body); Music.play(SONGS.menu); }
    else if (id === 'files') PCFiles.mount(body, () => screenEl);
    else if (id === 'set') { PCSettings.mount(body, screenEl); Music.play(SONGS.menu); }
    else if (id === 'yt') YT.mount(body);
    else if (id === 'gd') GD.mount(body);
    else if (id === 'hw') body.append(el('div', { class: 'notepad', text: 'HOMEWORK — due TOMORROW\n\n1. Math worksheet (pg. 47, all of it)\n2. Read chapter 6\n3. Science: label the parts of a cell\n\nChores (from Mom):\n- DISHES!!!!!!!\n- take out trash\n- fold your laundry\n\n\n\n(i\'ll do it later)' }));
    else if (id === 'bin') { PCFiles.mount(body, () => screenEl, 'bin'); curApp = 'files'; }
  }
  function openPhone() {
    if (momStarted || phoneOv) return;
    sfx('tap'); $('#deskPhone').classList.remove('notif');
    phoneOv = el('div', { style: { position: 'absolute', inset: '0', background: '#000a', zIndex: 30 } });
    const holder = el('div', { class: 'phonewrap', style: { left: '470px', top: '14px' } });
    phoneOv.append(holder, el('div', { style: { position: 'absolute', left: '830px', top: '330px', color: '#ccc', fontSize: '15px' }, text: '← click outside the phone to put it down' }));
    phoneOv.addEventListener('pointerdown', e => { if (e.target === phoneOv) closePhone(); });
    $('#scene').append(phoneOv);
    Phone.mount(holder, { drain: 0.4 });
  }
  function closePhone() { if (!phoneOv) return; Phone.unmount(); phoneOv.remove(); phoneOv = null; sfx('tap'); }
  function momArrives() {
    momStarted = true;
    closePhone(); closeWin(); Music.stop();
    S.pcTime = MOM_ARRIVES;
    Settings.reachedMom = true;
    Settings.momCheckpoint = JSON.parse(JSON.stringify(S)); saveSettings();
    save(true);
    script(async () => {
      sfx('slam'); shakeStage();
      sfx('keys'); await wait(0.5); sfx('thump'); await wait(0.4); sfx('stepwood'); await wait(0.4); sfx('stepwood'); await wait(0.4); sfx('stepwood');
      caption('mom', 'DID YOU DO THE DISHES? I\'M HOME!', { loud: true, where: 'downstairs', dur: 5 });
      shakeStage();
      await wait(3.2);
      await pathChoice();
    });
  }
  async function pathChoice() {
    const opts = [
      { label: '💬  Respond', sub: 'Say anything you want. Anything.' },
      { label: '🛏️  Hide under your bed', sub: 'She can\'t make you do dishes if she can\'t find you.' },
      { label: '📱  Go on your phone', sub: 'Just… ignore it. It\'ll pass. Right?' },
    ];
    let i = await choose('Mom is home. What do you do?', opts, { timer: 25, sub: '"DID YOU DO THE DISHES?"' });
    if (i < 0) {
      caption('mom', 'HELLOOO?! I SAID, DID YOU DO THE DISHES?!', { loud: true, where: 'downstairs' }); shakeStage(); sfx('slam');
      await wait(2);
      i = await choose('Mom is waiting. What do you do?', opts);
    }
    S.path = ['respond', 'hide', 'phone'][i];
    S.pathTime = 0; S.chapter = 0; S.fired = Object.assign({}, S.fired);
    save(true);
    await fadeOut();
    go(S.path === 'respond' ? 'respond' : S.path === 'hide' ? 'hide' : 'phonepath');
    fadeIn();
  }
  // the bedroom around the monitor: wall, window light that follows the clock, desk, keyboard, mouse, can
  function drawRoom(c) {
    const P = Paint, W = 1280, H = 720, minute = P.minuteNow();
    P.wall(c, 0, 0, W, 640, '#5d5a66');
    c.fillStyle = P.lin(c, 0, 0, 0, 640, [[0, 'rgba(0,0,0,.35)'], [1, 'rgba(0,0,0,0)']]); c.fillRect(0, 0, W, 640);
    // window on the left edge, poster on the right edge (mostly hidden behind the monitor)
    P.sky(c, -40, 40, 100, 300, minute); c.strokeStyle = '#e8e4dc'; c.lineWidth = 8; c.strokeRect(-40, 40, 100, 300); c.beginPath(); c.moveTo(-40, 190); c.lineTo(60, 190); c.stroke();
    c.fillStyle = P.lin(c, 60, 0, 300, 0, [[0, 'rgba(255,230,190,.18)'], [1, 'rgba(255,230,190,0)']]); c.fillRect(60, 40, 260, 600);
    c.fillStyle = '#1c2a4a'; c.fillRect(1222, 70, 70, 190); c.fillStyle = P.lin(c, 1222, 70, 1292, 260, [[0, '#e05a8a'], [1, '#3b2a8a']]); c.fillRect(1228, 76, 60, 178);
    P.shadow(c, 12, 'rgba(0,0,0,.5)', -4, 6); c.fillStyle = 'transparent'; P.noShadow(c);
    // desk surface (wood, receding) + edge
    P.wood(c, 0, 634, W, 86, '#6e4a30', '#3e2616', false, 9);
    c.fillStyle = P.lin(c, 0, 634, 0, 660, [[0, 'rgba(255,255,255,.12)'], [1, 'rgba(0,0,0,0)']]); c.fillRect(0, 634, W, 26);
    c.fillStyle = P.rad(c, 640, 634, 50, 700, [[0, 'rgba(140,170,255,.22)'], [1, 'rgba(0,0,0,0)']]); c.fillRect(0, 634, W, 86); // monitor spill
    // monitor stand neck shadow
    c.fillStyle = 'rgba(0,0,0,.45)'; c.beginPath(); c.ellipse(640, 646, 160, 10, 0, 0, 7); c.fill();
    // keyboard
    P.shadow(c, 10, 'rgba(0,0,0,.6)', 0, 6); c.fillStyle = '#16161b'; P.rr(c, 380, 650, 470, 58, 7); c.fill(); P.noShadow(c);
    c.fillStyle = P.lin(c, 0, 650, 0, 708, [[0, '#2a2a31'], [1, '#101014']]); P.rr(c, 382, 652, 466, 54, 6); c.fill();
    for (let r = 0; r < 4; r++) for (let k = 0; k < 17; k++) {
      const kx = 390 + k * 26.8 + (r === 3 && k > 4 && k < 11 ? 0 : 0), ky = 657 + r * 12.2;
      if (r === 3 && k > 4 && k < 11) { if (k === 5) { c.fillStyle = '#2c2c34'; P.rr(c, kx, ky, 26.8 * 6 - 3, 10, 2); c.fill(); } continue; }
      c.fillStyle = P.lin(c, 0, ky, 0, ky + 10, [[0, '#34343d'], [1, '#22222a']]); P.rr(c, kx, ky, 23.5, 10, 2); c.fill();
    }
    c.fillStyle = 'rgba(120,80,255,.25)'; c.fillRect(384, 704, 462, 3);
    // mousepad + mouse
    c.fillStyle = '#1b1d22'; P.rr(c, 868, 648, 150, 66, 8); c.fill();
    P.shadow(c, 8, 'rgba(0,0,0,.6)', 2, 5); c.fillStyle = P.rad(c, 925, 664, 2, 34, [[0, '#4a4a55'], [1, '#141418']]); c.beginPath(); c.ellipse(930, 682, 18, 27, 0, 0, 7); c.fill(); P.noShadow(c);
    c.strokeStyle = '#000a'; c.lineWidth = 1; c.beginPath(); c.moveTo(930, 656); c.lineTo(930, 672); c.stroke();
    c.fillStyle = '#7a4aff'; c.fillRect(928, 660, 4, 7);
    // soda can
    P.shadow(c, 8, 'rgba(0,0,0,.6)', 3, 5);
    c.fillStyle = P.lin(c, 200, 0, 240, 0, [[0, '#6a0e14'], [0.3, '#e0343c'], [0.55, '#ff8a8a'], [0.7, '#c0232b'], [1, '#5a0a10']]); c.fillRect(200, 646, 40, 60); P.noShadow(c);
    c.fillStyle = P.lin(c, 200, 0, 240, 0, [[0, '#777'], [0.5, '#eee'], [1, '#666']]); c.fillRect(200, 642, 40, 6); c.fillRect(200, 704, 40, 3);
    c.fillStyle = '#fff'; c.font = '700 11px system-ui'; c.save(); c.translate(221, 690); c.rotate(-Math.PI / 2); c.fillText('FIZZ', 0, 0); c.restore();
    P.grain(c, 0, 0, W, H, 0.04, 21);
  }
  function exit() { if (curApp === 'yt') YT.unmount(); if (curApp === 'gd') GD.unmount(); if (curApp === 'files') PCFiles.unmount(); if (curApp === 'set') PCSettings.unmount(); if (phoneOv) { Phone.unmount(); phoneOv = null; } Phone.listener = null; curApp = null; }
  return { enter, exit, pathChoice };
})();

// Desktop Messages app: the same conversations as the phone, with a keyboard.
const PCMsg = (() => {
  let root = null, sel = 'squad', draft = '';
  function mount(body) { root = body; render(); }
  function unmount() { root = null; }
  function render() {
    if (!root) return;
    const P = phoneState();
    const inpOld = root.querySelector('.pcm-in'); if (inpOld) draft = inpOld.value;
    const hadFocus = inpOld && document.activeElement === inpOld;
    root.innerHTML = '';
    const wrap = el('div', { class: 'pcm' });
    const side = el('div', { class: 'pcm-side' }, el('div', { class: 'pcm-h', text: 'Messages' }));
    const ids = Object.keys(P.threads).sort((a, b) => (P.threads[b].last || 0) - (P.threads[a].last || 0));
    for (const id of ids) {
      const t = P.threads[id]; if (t.hidden) continue; const last = t.msgs[t.msgs.length - 1];
      side.append(el('div', { class: 'pcm-row' + (id === sel ? ' on' : ''), onclick: () => { sel = id; draft = ''; sfx('tap'); render(); } },
        el('div', { class: 'av', style: { background: t.col }, text: t.av }),
        el('div', { style: { minWidth: 0, flex: 1 } }, el('div', { class: 'nm', text: t.name }), el('div', { class: 'pv', text: t.typing ? 'typing…' : last ? (last.from === 'me' ? 'You: ' : '') + (last.img ? '📷 Photo' : last.text) : '' })),
        t.unread && id !== sel ? el('div', { class: 'dot' }) : null));
    }
    const t = P.threads[sel]; t.unread = 0;
    const main = el('div', { class: 'pcm-main' }, el('div', { class: 'pcm-top' }, el('div', { class: 'av', style: { background: t.col }, text: t.av }), el('b', { text: t.name }), el('span', { class: 'pcm-sub', text: sel === 'squad' ? 'Jayden, Mia' : sel === 'family' ? 'Mom, Dad, Grandma' : 'iMessage' })));
    const box = el('div', { class: 'pcm-msgs' });
    for (const m of t.msgs) box.append(Phone.bubble(m, sel));
    if (t.typing) box.append(el('div', { class: 'bub them typing', text: '• • •' }));
    main.append(box);
    const rep = el('div', { class: 'pcm-rep' });
    if (t.replies) { const chips = el('div', { class: 'pchips' }); t.replies.opts.forEach((o, i) => chips.append(el('div', { class: 'pchip', text: o, onclick: () => Phone.send(sel, o, i) }))); rep.append(chips); }
    const inp = el('input', { class: 'pcm-in', placeholder: 'Message ' + t.name, maxlength: 160, value: draft });
    const send = () => { const v = inp.value.trim(); if (!v) return; draft = ''; inp.value = ''; Phone.send(sel, v, -1); };
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') send(); });
    rep.append(el('div', { class: 'pinrow' }, inp, el('button', { text: '↑', onclick: send })));
    main.append(rep);
    wrap.append(side, main); root.append(wrap);
    box.scrollTop = box.scrollHeight;
    if (hadFocus) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  }
  return { mount, unmount, refresh: render, get viewing() { return root ? sel : null; } };
})();

// ---------------- Settings ----------------
function pcset() { S.pcset = S.pcset || { wall: 'bloom', bright: 100, night: false, accent: '#3a8bff', name: 'You', updated: false }; return S.pcset; }
const WALLS = {
  bloom: { name: 'Bloom', css: '' },
  sunset: { name: 'Sunset lake', css: 'linear-gradient(180deg,#2b1e4a 0%,#8a3a6a 38%,#f08a4a 58%,#3a2a40 60%,#1a1428 100%)' },
  forest: { name: 'Forest', css: 'radial-gradient(ellipse at 50% 20%,#cfe8c0 0%,#6a9a5a 30%,#2a4a2a 70%,#14241a 100%)' },
  night: { name: 'Night city', css: 'linear-gradient(180deg,#05060f 0%,#10183a 55%,#2a2050 70%,#0a0a14 100%)' },
  biscuit: { name: 'Biscuit', photo: 'biscuit' },
  gd: { name: 'Geometry Dash', photo: 'gd98' },
  solid: { name: 'Solid slate', css: '#2a2f38' },
};
function photoURL(id, w = 480, h = 300) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.save(); const s = Math.max(w, h) / 240; x.translate((w - 240 * s) / 2, (h - 240 * s) / 2); drawPhoto(x, id, 240 * s); x.restore(); return c.toDataURL('image/jpeg', 0.85); }
const PCSettings = (() => {
  let root = null, scr = null, page = 'display';
  function apply(screen) {
    const p = pcset(); scr = screen || scr; if (!scr) return;
    scr.style.filter = `brightness(${p.bright / 100})` + (p.night ? ' sepia(.35) saturate(1.15) hue-rotate(-12deg)' : '');
    const d = scr.querySelector('.desktop'); if (d) { const W = WALLS[p.wall] || WALLS.bloom; d.classList.toggle('plainwall', p.wall !== 'bloom'); d.style.background = W.photo ? `center/cover url(${photoURL(W.photo, 1120, 600)})` : W.css; }
    const u = scr.querySelector('#tbUser'); if (u) u.textContent = '👤 ' + p.name;
    document.documentElement.style.setProperty('--accent', p.accent);
  }
  function mount(body, screen) { root = body; scr = screen; render(); }
  function unmount() { root = null; }
  function render() {
    if (!root) return; root.innerHTML = '';
    const p = pcset();
    const pages = [['display', '🖥️', 'Display'], ['sound', '🔊', 'Sound'], ['personal', '🎨', 'Personalization'], ['accounts', '👤', 'Accounts'], ['time', '🕒', 'Time & language'], ['update', '🔄', 'Windows Update'], ['about', 'ℹ️', 'About']];
    const side = el('div', { class: 'ws-side' }, el('div', { class: 'ws-me' }, el('div', { class: 'ws-av', style: { background: p.accent }, text: p.name[0].toUpperCase() }), el('div', {}, el('b', { text: p.name }), el('div', { class: 'ws-dim', text: 'Local account' }))));
    for (const [id, ic, nm] of pages) side.append(el('div', { class: 'ws-nav' + (page === id ? ' on' : ''), onclick: () => { page = id; sfx('tap'); render(); } }, el('span', { text: ic }), nm));
    const main = el('div', { class: 'ws-main' });
    const card = (title, sub, ctrl) => el('div', { class: 'ws-card' }, el('div', {}, el('div', { class: 'ws-t', text: title }), sub ? el('div', { class: 'ws-dim', text: sub }) : null), ctrl || null);
    const toggle = (on, fn) => { const t = el('div', { class: 'ws-tog' + (on ? ' on' : '') }); t.onclick = () => { fn(); sfx('click'); render(); }; return t; };
    const slider = (val, min, max, fn) => { const r = el('input', { type: 'range', min, max, value: val, class: 'ws-range' }); r.oninput = () => fn(+r.value); return r; };
    if (page === 'display') {
      main.append(el('h1', { text: 'Display' }),
        card('Brightness', 'Change the brightness of the built-in display', slider(p.bright, 30, 100, v => { p.bright = v; apply(); })),
        card('Night light', 'Use warmer colors to help block blue light', toggle(p.night, () => { p.night = !p.night; apply(); })),
        card('Display resolution', '1920 × 1080 (Recommended)', el('div', { class: 'ws-dim', text: '▾' })),
        card('Refresh rate', '60 Hz', el('div', { class: 'ws-dim', text: '▾' })));
    } else if (page === 'sound') {
      main.append(el('h1', { text: 'Sound' }),
        card('Volume', 'Speakers (Realtek High Definition Audio)', slider(Math.round((Settings.volume == null ? 1 : Settings.volume) * 100), 0, 100, v => { Settings.volume = v / 100; saveSettings(); AudioX.applyVolume(); })),
        card('Mute', Settings.sound ? 'Sound is on' : 'Everything is muted', toggle(!Settings.sound, () => { Settings.sound = !Settings.sound; saveSettings(); AudioX.applyVolume(); })),
        card('Music', 'Background music in games and menus', toggle(Settings.music, () => { Settings.music = !Settings.music; saveSettings(); AudioX.applyVolume(); })),
        card('Voices', 'Read people\'s lines out loud', toggle(Settings.voice, () => { Settings.voice = !Settings.voice; saveSettings(); })),
        card('Test your speakers', '', el('button', { class: 'ws-btn', text: '▶ Play test sound', onclick: () => sfx('ding') })));
    } else if (page === 'personal') {
      const grid = el('div', { class: 'ws-walls' });
      for (const k in WALLS) { const W = WALLS[k]; const th = el('div', { class: 'ws-wall' + (p.wall === k ? ' on' : ''), style: { background: W.photo ? `center/cover url(${photoURL(W.photo, 240, 150)})` : (W.css || 'radial-gradient(ellipse 40% 55% at 58% 52%,#9ec5ff 0,#4d8ef0 18%,rgba(40,90,210,.0) 45%),radial-gradient(ellipse 60% 70% at 52% 60%,#2b64d8 0,#173e9e 45%,#07122e 100%)') }, onclick: () => { p.wall = k; sfx('click'); apply(); render(); } }, el('span', { text: W.name })); grid.append(th); }
      const acc = el('div', { style: { display: 'flex', gap: '8px' } });
      for (const col of ['#3a8bff', '#e53935', '#2e8b57', '#8e24aa', '#fb8c00', '#00897b', '#d81b60']) acc.append(el('div', { class: 'ws-sw' + (p.accent === col ? ' on' : ''), style: { background: col }, onclick: () => { p.accent = col; sfx('click'); apply(); render(); } }));
      main.append(el('h1', { text: 'Personalization' }), el('div', { class: 'ws-t', style: { margin: '6px 0 10px' }, text: 'Background' }), grid, card('Accent color', 'Shows on your account picture and buttons', acc));
    } else if (page === 'accounts') {
      const inp = el('input', { class: 'ws-in', value: p.name, maxlength: 20 });
      inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') save(); });
      const save = () => { const v = inp.value.trim(); if (!v) return; p.name = v; sfx('ding'); toast('Account name changed to ' + v, 'good'); apply(); render(); };
      main.append(el('h1', { text: 'Your info' }), card('Account name', 'This is the name shown on this PC', el('div', { style: { display: 'flex', gap: '8px' } }, inp, el('button', { class: 'ws-btn', text: 'Save', onclick: save }))),
        card('Account type', 'Standard user · Administrator: Mom', null), card('Parental controls', 'Managed by Mom. Screen time: "until I get home"', null));
    } else if (page === 'time') {
      main.append(el('h1', { text: 'Date & time' }), card('Current time', gameClockStr() + ' · ' + new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }), null),
        card('Set time automatically', 'Locked by your administrator (Mom)', el('button', { class: 'ws-btn', text: 'Change', onclick: () => { sfx('wrong'); toast('Nice try. Mom locked the clock after last time.', 'bad'); } })),
        card('Time zone', '(UTC-08:00) Pacific Time', null));
    } else if (page === 'update') {
      main.append(el('h1', { text: 'Windows Update' }));
      if (p.updated) main.append(card('You\'re up to date', 'Last checked: just now', el('div', { text: '✅' })));
      else main.append(card('Updates available', 'Feature update · 2026-09 Cumulative Update · 4.2 GB', el('button', { class: 'ws-btn', text: 'Restart now', onclick: () => fakeUpdate() })));
      main.append(card('Pause updates', 'Pause for 1 week', el('button', { class: 'ws-btn', text: 'Pause', onclick: () => { sfx('click'); toast('Updates paused. They will be back.'); } })));
    } else if (page === 'about') {
      main.append(el('h1', { text: 'About' }), card('Device name', 'FAMILY-PC (please do not install anything — Mom)', null), card('Processor', 'Intel Core i5 @ 3.1 GHz', null), card('Installed RAM', '8.00 GB (7.8 GB usable, 6.9 GB used by YouTube)', null), card('Storage', '512 GB SSD · 38 GB free (mostly Geometry Dash replays)', null), card('Windows edition', 'Windows 11 Home', null));
    }
    root.append(el('div', { class: 'ws' }, side, main));
  }
  function fakeUpdate() {
    if (!scr) return; sfx('click');
    const ov = el('div', { class: 'ws-updating' }, el('div', { class: 'ws-spin' }), el('div', { class: 'ws-up1', text: 'Working on updates  0%' }), el('div', { class: 'ws-up2', text: 'Don\'t turn off your PC. This will take a while.' }));
    scr.append(ov); let k = 0;
    const iv = setInterval(() => { if (!document.body.contains(ov)) { clearInterval(iv); return; } k += k < 30 ? 3 : k < 80 ? 1 : 4; ov.querySelector('.ws-up1').textContent = 'Working on updates  ' + Math.min(100, k) + '%'; if (k >= 100) { clearInterval(iv); pcset().updated = true; sfx('ding'); ov.remove(); render(); toast('Update complete. Nothing looks different.'); } }, 120);
  }
  return { mount, unmount, apply };
})();

// ---------------- File Explorer ----------------
function pcfiles() { S.files = S.files || { notes: [], binEmptied: false }; return S.files; }
const DOCS = [
  { name: 'homework.docx', icon: '📄', text: 'HOMEWORK — due TOMORROW\n\n1. Math worksheet (pg. 47, all of it)\n2. Read chapter 6\n3. Science: label the parts of a cell\n\nChores (from Mom):\n- DISHES!!!!!!!\n- take out trash\n- fold your laundry\n\n\n(i\'ll do it later)' },
  { name: 'diary_DO_NOT_OPEN.txt', icon: '📝', text: 'Sept 14\nJayden says he beat Back on Rack. He did not. I watched.\n\nSept 17\nMom asked about the dishes 4 times. I counted.\n\nSept 20\n98% on Bass Step. I threw my mouse. It still works.\n\nSept 21\nIf Mom is reading this: hi. I love you. Please close this file.' },
  { name: 'excuses_for_mom.txt', icon: '📝', text: 'EXCUSES (ranked)\n1. "I was about to" (works 40%)\n2. "The water was cold" (works 10%)\n3. "Biscuit needed me" (works 60%, use sparingly)\n4. "I did them, they just got dirty again" (never works)\n5. Hide under the bed (untested)' },
  { name: 'science_project_ideas.txt', icon: '📝', text: '- does music make plants grow (too slow)\n- how long can a dish soak before it becomes soup\n- volcano (everyone does volcano)\n- which dish soap makes the most bubbles  ← ask mom for soap' },
];
const DOWNLOADS = [
  { name: 'GeometryDash_Setup.exe', icon: '⚙️', kind: 'exe', msg: ['Geometry Dash', 'Geometry Dash is already installed on this PC.'] },
  { name: 'free_vbucks_generator.exe', icon: '⚠️', kind: 'virus' },
  { name: 'cat_meme.png', icon: '🖼️', kind: 'img', img: 'meme' },
  { name: 'math_answers_REAL_2026.pdf', icon: '📕', kind: 'txt', text: 'Nice try.\n\nThese are not the answers. Show your work.\n\n— Mr. Patel' },
  { name: 'lofi_beats.mp3', icon: '🎵', kind: 'music', song: 'lofi' },
];
const PICTURES = [['biscuit', "Biscuit_10th_bday.jpg"], ['selfie', 'first_day_back.jpg'], ['sink', 'the_sink_do_not_look.jpg'], ['gd98', 'Screenshot_98percent.png'], ['beach', 'beach_trip.jpg'], ['cat', 'grandmas_cat.jpg'], ['meme', 'meme.png']];
const MUSIC = [['lofi', 'lofi beats to not do dishes to'], ['gd1', 'Bass Step (GD OST)'], ['gd4', 'Soap Opera (GD OST)'], ['dinner', 'family dinner piano'], ['chores', 'chore montage']];
const BIN = ['report_card_REAL_final.pdf', 'why_i_deserve_a_new_phone.pptx', 'chores_list_from_mom.txt', 'chores_list_from_mom (2).txt', 'chores_list_from_mom (3).txt', 'old_drawings'];
const PCFiles = (() => {
  let root = null, getScr = null, loc = 'home', open = null, playing = null, vidUpd = null;
  function mount(body, scrFn, start) { root = body; getScr = scrFn; loc = start || 'home'; open = null; render(); }
  function unmount() { root = null; if (vidUpd) vidUpd(); vidUpd = null; if (playing) { Music.stop(); playing = null; } }
  const PLACES = [['home', '🏠', 'Home'], ['desktop', '🖥️', 'Desktop'], ['docs', '📄', 'Documents'], ['downloads', '⬇️', 'Downloads'], ['pictures', '🖼️', 'Pictures'], ['videos', '🎬', 'Videos'], ['music', '🎵', 'Music'], ['bin', '🗑️', 'Recycle Bin']];
  function items() {
    const F = pcfiles();
    if (loc === 'home') return PLACES.slice(1).map(([id, ic, nm]) => ({ name: nm, icon: ic, kind: 'folder', to: id }));
    if (loc === 'desktop') return [['YouTube.lnk', '▶', 'yt'], ['Geometry Dash.lnk', '■', 'gd'], ['Messages.lnk', '💬', 'msg'], ['homework.docx', '📄', null]].map(([n, i, app]) => app ? { name: n, icon: i, kind: 'app', app } : Object.assign({ icon: i, kind: 'txt' }, DOCS[0]));
    if (loc === 'docs') return DOCS.map(d => Object.assign({ kind: 'txt' }, d)).concat(F.notes.map((n, i) => ({ name: n.name, icon: '📝', kind: 'note', idx: i }))).concat([{ name: '+ New text document', icon: '➕', kind: 'new' }]);
    if (loc === 'downloads') return DOWNLOADS;
    if (loc === 'pictures') return PICTURES.map(([img, name]) => ({ name, icon: '🖼️', kind: 'img', img })).concat(((S.phone && S.phone.extraPhotos) || []).map((img, i) => ({ name: `IMG_20260922_${1500 + i}.jpg`, icon: '🖼️', kind: 'img', img })));
    if (loc === 'videos') { const up = (S.yt && S.yt.uploads) || []; const w = ((S.yt && S.yt.watched) || []).slice(0, 4); return up.map(u => ({ name: u.title.replace(/[^\w ]+/g, '').trim().slice(0, 30) + '.mp4', icon: '🎬', kind: 'video', uid: u.id })).concat(w.map(id => ({ name: 'saved_' + id + '.mp4', icon: '🎬', kind: 'video', vid: id }))); }
    if (loc === 'music') return MUSIC.map(([song, name]) => ({ name: name + '.mp3', icon: '🎵', kind: 'music', song }));
    if (loc === 'bin') return F.binEmptied ? [] : BIN.map(n => ({ name: n, icon: n.includes('.') ? '📄' : '📁', kind: 'binitem' }));
    return [];
  }
  function render() {
    if (!root) return; root.innerHTML = '';
    if (vidUpd) { vidUpd(); vidUpd = null; }
    const title = (PLACES.find(p => p[0] === loc) || [0, 0, 'Home'])[2];
    const back = el('button', { class: 'fe-nb', text: '←', onclick: () => { sfx('tap'); if (open) { open = null; } else loc = 'home'; render(); } });
    const top = el('div', { class: 'fe-top' }, back, el('button', { class: 'fe-nb', text: '→' }), el('button', { class: 'fe-nb', text: '↑', onclick: () => { loc = 'home'; open = null; render(); } }),
      el('div', { class: 'fe-path', text: '🖥️ This PC  ›  ' + title + (open ? '  ›  ' + open.name : '') }), el('input', { class: 'fe-search', placeholder: 'Search ' + title }));
    const side = el('div', { class: 'fe-side' });
    for (const [id, ic, nm] of PLACES) side.append(el('div', { class: 'fe-nav' + (loc === id && !open ? ' on' : ''), onclick: () => { loc = id; open = null; sfx('tap'); render(); } }, el('span', { text: ic }), nm));
    side.append(el('div', { class: 'fe-disk' }, el('div', { text: '💽 Local Disk (C:)' }), el('div', { class: 'fe-bar' }, el('div')), el('div', { class: 'fe-dim', text: '38.1 GB free of 476 GB' })));
    const main = el('div', { class: 'fe-main' });
    if (open) viewer(main, open);
    else {
      const list = items();
      if (loc === 'bin') main.append(el('div', { class: 'fe-ribbon' }, el('button', { class: 'ws-btn', text: '🗑️ Empty Recycle Bin', onclick: () => { if (pcfiles().binEmptied) return; pcfiles().binEmptied = true; sfx('paper'); sfx('rustle'); toast('Recycle Bin emptied. The report card is gone forever.'); render(); } })));
      if (!list.length) main.append(el('div', { class: 'fe-empty', text: loc === 'bin' ? 'Recycle Bin is empty.' : 'This folder is empty.' }));
      const grid = el('div', { class: 'fe-grid' });
      for (const it of list) {
        const cell = el('div', { class: 'fe-item', title: it.name }, it.kind === 'img' ? el('img', { class: 'fe-thumb', src: photoURL(it.img, 160, 110) }) : el('div', { class: 'fe-ic', text: it.icon }), el('div', { class: 'fe-nm', text: it.name }));
        cell.onclick = () => activate(it);
        grid.append(cell);
      }
      main.append(grid);
      main.append(el('div', { class: 'fe-status', text: list.length + ' item' + (list.length === 1 ? '' : 's') }));
    }
    root.append(el('div', { class: 'fe' }, top, el('div', { class: 'fe-body' }, side, main)));
  }
  function activate(it) {
    sfx('tap');
    if (it.kind === 'folder') { loc = it.to; render(); return; }
    if (it.kind === 'app') { const i = document.querySelectorAll('.icon'); const map = { yt: 0, gd: 1, msg: 2 }; if (i[map[it.app]]) i[map[it.app]].click(); return; }
    if (it.kind === 'virus') { dialog('Windows Security', '🛡️ Threat blocked\n\n"free_vbucks_generator.exe" was quarantined.\nTrojan:Win32/NotRealVBucks\n\n(Mom gets an email when this happens.)', 'bad'); stat('virusClicks'); return; }
    if (it.kind === 'exe') { dialog(it.msg[0], it.msg[1]); return; }
    if (it.kind === 'binitem') { dialog('Recycle Bin', '"' + it.name + '" is in the Recycle Bin.\nRestore it? …No. Some things should stay deleted.'); return; }
    if (it.kind === 'new') { const F = pcfiles(); F.notes.push({ name: 'New Text Document' + (F.notes.length ? ' (' + (F.notes.length + 1) + ')' : '') + '.txt', text: '' }); open = { kind: 'note', idx: F.notes.length - 1, name: F.notes[F.notes.length - 1].name }; sfx('pop'); render(); return; }
    open = it; render();
  }
  function dialog(title, text, kind) {
    const scr = getScr(); if (!scr) return; sfx(kind === 'bad' ? 'bad' : 'ding');
    const ov = el('div', { class: 'fe-dlg-bg' }, el('div', { class: 'fe-dlg' }, el('div', { class: 'fe-dlg-t', text: title }), el('div', { class: 'fe-dlg-b', text }), el('button', { class: 'ws-btn', text: 'OK', onclick: () => { ov.remove(); sfx('click'); } })));
    scr.append(ov);
  }
  function viewer(main, it) {
    if (it.kind === 'txt') main.append(el('div', { class: 'notepad fe-note', text: it.text }));
    else if (it.kind === 'note') {
      const F = pcfiles(), n = F.notes[it.idx];
      const nameIn = el('input', { class: 'ws-in', value: n.name, style: { marginBottom: '8px', width: '340px' } });
      const ta = el('textarea', { class: 'fe-ta', placeholder: 'Type here… it saves automatically.' }); ta.value = n.text;
      for (const x of [nameIn, ta]) x.addEventListener('keydown', e => e.stopPropagation());
      nameIn.oninput = () => { n.name = nameIn.value || 'Untitled.txt'; it.name = n.name; };
      ta.oninput = () => { n.text = ta.value; };
      main.append(el('div', { class: 'fe-pad' }, nameIn, ta, el('div', { class: 'fe-dim', text: 'Notepad · saved' })));
      setTimeout(() => ta.focus(), 30);
    } else if (it.kind === 'img') {
      main.append(el('div', { class: 'fe-photo' }, el('img', { src: photoURL(it.img, 720, 440) }), el('div', { class: 'fe-dim', text: it.name })));
    } else if (it.kind === 'music') {
      playing = it.song; Music.play(Object.assign({}, SONGS[it.song]));
      main.append(el('div', { class: 'fe-player' }, el('div', { class: 'fe-art', text: '🎵' }), el('b', { text: it.name.replace('.mp3', '') }), el('div', { class: 'fe-dim', text: 'Media Player · now playing' }),
        el('div', { style: { display: 'flex', gap: '8px', marginTop: '12px' } }, el('button', { class: 'ws-btn', text: '⏸ Stop', onclick: () => { Music.stop(); playing = null; sfx('click'); } }))));
    } else if (it.kind === 'video') {
      const v = it.uid ? userVideos().find(x => x.id === it.uid) : VIDEOS.find(x => x.id === it.vid);
      if (!v) { main.append(el('div', { class: 'fe-empty', text: 'This file is corrupted.' })); return; }
      const cv = el('canvas', { width: VW, height: VH, class: 'fe-video' }); const x = cv.getContext('2d');
      let t = 0; const bar = el('div', { class: 'fe-vbar' }, el('div'));
      main.append(el('div', { class: 'fe-photo' }, cv, bar, el('div', { class: 'fe-dim', text: it.name + ' · Media Player' })));
      if (v.music) Music.play(Object.assign({}, SONGS[v.music]));
      const fired = {};
      vidUpd = onUpdate((g, rdt) => { if (!root) return; t = (t + rdt) % v.dur; v.draw(x, t); bar.firstChild.style.width = (t / v.dur * 100) + '%'; for (const [tt, n] of v.sfx || []) { if (t >= tt && !fired[tt + n]) { fired[tt + n] = 1; sfx(n); } if (t < tt) delete fired[tt + n]; } });
    }
  }
  return { mount, unmount };
})();
