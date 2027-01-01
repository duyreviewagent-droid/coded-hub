'use strict';
// PATH 2 — HIDE UNDER THE BED. Mom searches the house on a 30-minute timeline.
// You manage breath, noise, dust, a spider, the dog, a vacuum and your own phone.
// However quiet you are, she finds you at 29:00. She always does.
const FIND_AT = 1740;
// where Mom is, over time (derived from the clock so a resumed save lands in the same place)
const MOM_LOC = [[0, 'entry'], [20, 'kitchen'], [45, 'hall'], [55, 'room'], [102, 'hall'], [115, 'kitchen'], [280, 'living'], [400, 'bath'], [460, 'hall'], [475, 'sit'], [560, 'hall'], [575, 'living'], [650, 'yard'], [790, 'kitchen'], [950, 'living'], [1150, 'hall'], [1168, 'vac'], [1270, 'hall'], [1290, 'pc'], [1392, 'hall'], [1402, 'living'], [1540, 'hall'], [1556, 'search'], [1705, 'kneel']];
const LOC_NAME = { entry: 'the front door', kitchen: 'the kitchen', hall: 'the upstairs hallway', room: 'YOUR ROOM', living: 'the living room', bath: 'the bathroom', sit: 'YOUR ROOM — on your bed', yard: 'the backyard', vac: 'YOUR ROOM — vacuuming', pc: 'YOUR ROOM — at your computer', search: 'YOUR ROOM — searching', kneel: 'right next to the bed' };
const LOC_EAR = { entry: 0.2, kitchen: 0.22, hall: 0.55, room: 1, living: 0.2, bath: 0.3, sit: 1.3, yard: 0.05, vac: 0.5, pc: 0.9, search: 1.1, kneel: 1.4 };
function momLocAt(t) { let l = MOM_LOC[0]; for (const e of MOM_LOC) if (t >= e[0]) l = e; return l; }
const HIDE_ITEMS = [
  { id: 'flashlight', x: 210, y: 630, name: 'Flashlight', desc: 'A tiny keychain flashlight. It still works!' },
  { id: 'sandwich', x: 990, y: 655, name: 'Old sandwich', desc: 'Ham and cheese. From… September? It\'s soft in a bad way.' },
  { id: 'chips', x: 1160, y: 600, name: 'Bag of chips', desc: 'Half a bag. Very, very crunchy.' },
  { id: 'gamekid', x: 430, y: 690, name: 'GameKid', desc: 'Your old handheld. The batteries have two bars left.' },
  { id: 'comic', x: 760, y: 615, name: 'Comic book', desc: 'CAPTAIN SPONGE #12. You never finished it.' },
  { id: 'note', x: 95, y: 565, name: 'A folded note', desc: 'It\'s in your handwriting.' },
  { id: 'remote', x: 1215, y: 690, name: 'TV remote', desc: 'THE TV remote. Mom has been looking for this since June.' },
  { id: 'lego', x: 560, y: 645, name: 'LEGO brick', desc: 'You found it by kneeling on it. Ow.' },
  { id: 'test', x: 650, y: 700, name: 'Old math test', desc: 'D+. "See me." Mom never saw this.' },
  { id: 'coins', x: 880, y: 565, name: '$1.35 in coins', desc: 'Rich.' },
  { id: 'charger', x: 330, y: 570, name: 'Phone charger', desc: 'There\'s an outlet by the headboard. Your phone can charge now.' },
];
function hideState() {
  if (!S.hide) S.hide = { noise: 0, susp: 0, breath: 100, got: {}, light: false, sneezes: 0, flinches: 0, ate: false, dogCalm: false, out: false, gkBest: 0 };
  return S.hide;
}
Scenes.hide = (() => {
  let cv, c, H, holding = false, qte = null, spider = null, dog = null, vac = null, ringing = null, over = null, heartT = 0, stepT = 0, lastHeard = 0, found = false, gk = null, clankT = 0, gdT = 0, phoneOv = null;
  const EVENTS = [
    [8, 'i1', () => caption('mom', 'Hello?? Did you hear me? I said I\'m home!', { where: 'downstairs', far: true })],
    [30, 'i2', () => caption('mom', 'Why is your backpack in the middle of the floor…', { where: 'kitchen', far: true })],
    [46, 'steps1', () => { stepsTo(); caption('mom', 'Sweetie?', { where: 'hallway' }); }],
    [60, 'r1', () => caption('mom', 'Your computer\'s still on. Where are you?', { where: 'your room' })],
    [80, 'r2', () => { caption('mom', 'Not in the closet…', { where: 'your room' }); sfx('creak'); }],
    [96, 'r3', () => caption('mom', 'Ugh. Fine.', { where: 'your room' })],
    [150, 'k1', () => caption('mom', 'I\'m not mad! I just want the dishes done!', { where: 'kitchen', far: true })],
    [225, 'sneeze1', () => startSneeze()],
    [300, 'karen', () => caption('mom', 'Hi Karen, it\'s me — is my kid at your house? …No? Okay. No, it\'s fine. Probably.', { where: 'living room, on the phone', far: true })],
    [360, 'ring', () => startRing()],
    [410, 'bath', () => { sfx('knock'); caption('mom', 'Are you in the bathroom? …Hello?', { where: 'bathroom door', far: true }); }],
    [462, 'steps2', () => stepsTo()],
    [478, 'sit1', () => { sfx('creak'); caption('mom', 'Okay. I\'m just going to sit here for a second.', { where: 'ON YOUR BED' }); }],
    [492, 'sit2', () => caption('mom', 'Mike, it\'s me. I can\'t find our kid. …No, the car\'s here, their shoes are here.', { where: 'on your bed, on the phone' })],
    [512, 'sit3', () => caption('mom', 'I KNOW they\'re thirteen. I\'m not calling anyone. I\'m just… annoyed.', { where: 'on your bed' })],
    [530, 'sit4', () => caption('mom', 'What? Did I check under the — Mike, they\'re not five.', { where: 'on your bed' })],
    [548, 'sit5', () => { caption('mom', 'Okay. Love you. Bye.', { where: 'on your bed' }); sfx('creak'); }],
    [610, 'spider', () => startSpider()],
    [660, 'yard1', () => caption('mom', 'SWEETIE?! ARE YOU OUT HERE?', { where: 'backyard', far: true })],
    [700, 'growl1', () => stomach()],
    [730, 'yard2', () => caption('henderson', 'Everything alright, Linda?', { where: 'next door', far: true })],
    [745, 'yard3', () => caption('mom', 'Have you seen my kid, Frank? About yay high, allergic to dishes?', { where: 'backyard', far: true })],
    [800, 'dish1', () => caption('mom', 'Fine. FINE. I\'ll do them myself.', { where: 'kitchen', far: true })],
    [880, 'dish2', () => caption('mom', 'Who puts a pan back in the sink with cheese still on it. Who does that.', { where: 'kitchen', far: true })],
    [965, 'dog', () => startDog()],
    [1045, 'cramp', () => startCramp()],
    [1100, 'text', () => { Phone.receive('mom', 'I know you\'re in this house. Your shoes are by the door.', { delay: 0 }); if (!phoneState().dnd) sfx('buzz'), addNoise(18, 'your phone buzzed'); }],
    [1152, 'steps3', () => stepsTo()],
    [1170, 'vac', () => startVac()],
    [1292, 'pc1', () => caption('mom', 'Let\'s see what\'s so important on here…', { where: 'at your computer' })],
    [1310, 'pc2', () => { caption('mom', 'Geometry… Dash. Okay. How hard can it be.', { where: 'at your computer' }); }],
    [1330, 'pc3', () => { sfx('die'); caption('mom', 'WHAT? I didn\'t even touch anything!', { where: 'at your computer' }); }],
    [1350, 'pc4', () => { sfx('die'); caption('mom', 'Why is this music so stressful.', { where: 'at your computer' }); }],
    [1372, 'pc5', () => { sfx('die'); caption('mom', 'Three percent. Unbelievable. I have a master\'s degree.', { where: 'at your computer' }); }],
    [1300, 'growl2', () => stomach()],
    [1420, 'sneeze2', () => startSneeze()],
    [1480, 'gma', () => caption('mom', 'Mom, no, I am NOT calling the police. They\'re somewhere in the house. I can FEEL it.', { where: 'living room, on the phone', far: true })],
    [1545, 'last', () => { stepsTo(); caption('mom', 'Okay. That\'s it. I\'m checking EVERYWHERE.', { where: 'hallway', loud: true }); }],
    [1575, 's1', () => { sfx('creak'); caption('mom', 'Closet.', { where: 'your room' }); }],
    [1610, 's2', () => caption('mom', 'Behind the curtains. Like a cartoon.', { where: 'your room' })],
    [1640, 's3', () => caption('mom', 'Laundry basket… no.', { where: 'your room' })],
    [1690, 's4', () => { caption('mom', '…', { where: 'your room' }); sfx('stepsoft'); }],
    [1712, 's5', () => caption('mom', 'Huh. There\'s only one place I haven\'t looked.', { where: 'right next to the bed' })],
  ];
  function stepsTo() { for (let i = 0; i < 6; i++) after(i * 0.45, () => sfx('step')); }
  function enter() {
    S.phase = 'hide'; H = hideState(); showClock(true); showMood(false); phoneState();
    found = false; qte = spider = dog = vac = ringing = over = gk = null; holding = false;
    ({ cv, c } = paintCanvas()); cv.style.cursor = 'none';
    Music.play(SONGS.stealth); Ambience.start('underbed');
    const ui = el('div', { id: 'hideui' });
    ui.innerHTML = `<div style="position:absolute;left:16px;bottom:14px;display:flex;gap:8px;z-index:20">
      <button class="gbtn gray" id="hPhone" style="position:static">📱 Phone</button><button class="gbtn gray" id="hOut" style="position:static;display:none">🚪 Crawl out</button></div>
      <div id="hInv" style="position:absolute;right:16px;bottom:14px;display:flex;gap:6px;z-index:20;flex-wrap:wrap;max-width:560px;justify-content:flex-end"></div>`;
    $('#scene').append(ui);
    $('#hPhone').onclick = openPhone; $('#hOut').onclick = crawlOut;
    renderInv(); registerHandlers();
    cv.addEventListener('pointerdown', onDown); cv.addEventListener('pointermove', onMove);
    onKey((e, d) => {
      if (e.code === 'Space') { holding = d && !over; if (d) e.preventDefault(); }
      if (d && qte) qteKey(e);
    });
    // fired events before a resume point are skipped
    for (const [t, id] of EVENTS) if (t < S.pathTime) S.fired['h_' + id] = 1;
    onUpdate(tick);
    if (S.pathTime < 1) script(async () => {
      await say('narrator', 'You slide under the bed on your stomach. It\'s dusty down here. And dark.', { auto: 5 });
      await say('narrator', 'Hold SPACE to hold your breath when she\'s close. Move your hand to feel around in the dark.', { auto: 7 });
    });
  }
  function exit() { if (phoneOv) { Phone.unmount(); phoneOv = null; } }
  function addNoise(n, why) { H.noise = Math.min(100, H.noise + n); if (why && n >= 15) toast('🔊 ' + why, 'bad'); }
  function renderInv() {
    const inv = $('#hInv'); if (!inv) return; inv.innerHTML = '';
    for (const it of HIDE_ITEMS) if (H.got[it.id] === 1 && !['lego', 'coins', 'charger'].includes(it.id)) {
      const lab = { flashlight: H.light ? '🔦 Light: ON' : '🔦 Light: off', sandwich: '🥪 Sandwich', chips: '🥔 Chips', gamekid: '🎮 GameKid', comic: '📕 Comic', note: '📝 Note', remote: '📺 Remote', test: '📄 Test' }[it.id];
      inv.append(el('button', { class: 'gbtn gray', style: { position: 'static', fontSize: '14px', padding: '7px 10px' }, text: lab, onclick: () => useItem(it.id) }));
    }
  }
  function useItem(id) {
    sfx('tap');
    if (id === 'flashlight') { H.light = !H.light; sfx('click'); renderInv(); return; }
    if (id === 'chips') { addNoise(34, 'CRUNCH'); sfx('crunch'); H.ate = true; toast('So loud. So worth it.'); return; }
    if (id === 'sandwich') { if (dog && dog.state === 'sniff') { dog.state = 'fed'; H.dogCalm = true; H.got.sandwich = 'used'; renderInv(); toast('🐶 Biscuit takes the sandwich and lies down next to you. Good boy.'); return; } panel('Old sandwich', 'It\'s from September. It smells like a basement.', [['Eat it anyway', () => { H.ate = 'sandwich'; H.got.sandwich = 'used'; renderInv(); toast('You regret this already.', 'bad'); }], ['Save it', null]]); return; }
    if (id === 'note') { panel('A note in your handwriting', '"If you\'re reading this, you\'re hiding from Mom again.\nShe always finds you. ALWAYS.\nJust do the dishes.\n— you, age 11"'); return; }
    if (id === 'test') { panel('Math test — Unit 3', 'D+\n\n"See me." — Mr. Patel\n\n(Mom has never seen this. Mom will never see this.)'); return; }
    if (id === 'remote') { panel('The TV remote', 'Mom tore the couch apart looking for this in June. She blamed Dad. Dad blamed Biscuit.\n\nIt was under your bed the whole time.'); return; }
    if (id === 'comic') { openComic(); return; }
    if (id === 'gamekid') { openGameKid(); return; }
  }
  function panel(title, text, btns) {
    over = el('div', { style: { position: 'absolute', left: '360px', top: '120px', width: '560px', background: '#f4efe4', color: '#2a2016', borderRadius: '8px', padding: '24px 28px', zIndex: 30, boxShadow: '0 20px 60px #000c', fontFamily: '"Bradley Hand","Segoe Print","Comic Sans MS",cursive', fontSize: '22px', whiteSpace: 'pre-wrap', lineHeight: 1.4 } }, el('b', { text: title, style: { display: 'block', marginBottom: '10px', fontFamily: 'system-ui' } }), text);
    const row = el('div', { style: { marginTop: '16px', display: 'flex', gap: '10px', fontFamily: 'system-ui' } });
    for (const [lab, fn] of btns || [['Close', null]]) row.append(el('button', { class: 'gbtn', style: { position: 'static' }, text: lab, onclick: () => { over.remove(); over = null; fn && fn(); } }));
    over.append(row); $('#scene').append(over);
  }
  function openComic() {
    const pages = [
      ['CAPTAIN SPONGE #12', 'Last time: Captain Sponge was trapped in the Sink of Doom by Doctor Grease!'],
      ['PAGE 1', '"You\'ll never scrub your way out of this one, Sponge!" cackled Doctor Grease.'],
      ['PAGE 2', '"Every mess can be cleaned," said Captain Sponge, "if you just START."'],
      ['PAGE 3', 'With one mighty squeeze of dish soap, the Captain blasted through the grease!'],
      ['PAGE 4', 'Doctor Grease fled down the drain. "I\'ll be back… at dinnertime!"'],
      ['THE END', 'Next issue: CAPTAIN SPONGE vs. THE LASAGNA PAN. (You feel strangely called out.)'],
    ];
    let i = 0;
    const show = () => { if (over) over.remove(); const [t, x] = pages[i]; over = el('div', { style: { position: 'absolute', left: '380px', top: '90px', width: '520px', height: '520px', background: 'linear-gradient(#fff8e0,#f0e0b8)', color: '#222', borderRadius: '6px', zIndex: 30, padding: '20px', boxShadow: '0 20px 60px #000c', border: '6px solid #222' } });
      const cvp = el('canvas', { width: 468, height: 300, style: { border: '3px solid #222', width: '468px', height: '300px' } }); const g = cvp.getContext('2d');
      g.fillStyle = ['#8fd3ff', '#c8e6c9', '#ffe0b2', '#ffcdd2', '#d1c4e9', '#fff9c4'][i]; g.fillRect(0, 0, 468, 300);
      g.fillStyle = '#ffe36a'; Paint.rr(g, 140 + i * 10, 110, 120, 80, 10); g.fill(); g.fillStyle = '#3e8a3a'; Paint.rr(g, 140 + i * 10, 110, 120, 24, 8); g.fill(); g.fillStyle = '#111'; g.beginPath(); g.arc(175 + i * 10, 155, 6, 0, 7); g.arc(225 + i * 10, 155, 6, 0, 7); g.fill(); g.fillStyle = '#c0392b'; g.fillRect(120 + i * 10, 100, 160, 10);
      if (i > 0 && i < 5) { g.fillStyle = '#6a5a2a'; g.beginPath(); g.ellipse(360, 180 - i * 8, 60, 50, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(345, 170 - i * 8, 8, 0, 7); g.arc(375, 170 - i * 8, 8, 0, 7); g.fill(); }
      if (i === 3) { g.fillStyle = 'rgba(255,255,255,.8)'; for (let k = 0; k < 20; k++) { g.beginPath(); g.arc(250 + k * 10, 150 + Math.sin(k) * 40, 10, 0, 7); g.fill(); } }
      over.append(el('div', { text: t, style: { font: '900 22px system-ui', marginBottom: '8px' } }), cvp, el('div', { text: x, style: { font: '600 18px "Comic Sans MS",system-ui', marginTop: '12px' } }));
      const row = el('div', { style: { position: 'absolute', bottom: '14px', left: '20px', right: '20px', display: 'flex', justifyContent: 'space-between' } });
      row.append(el('button', { class: 'gbtn gray', style: { position: 'static' }, text: 'Close', onclick: () => { over.remove(); over = null; } }), el('button', { class: 'gbtn', style: { position: 'static' }, text: i < pages.length - 1 ? 'Turn page ▶' : 'Done', onclick: () => { sfx('fold'); addNoise(4); if (i < pages.length - 1) { i++; show(); } else { over.remove(); over = null; S.flags.comic = 1; } } }));
      over.append(row); $('#scene').append(over); };
    show();
  }
  // GameKid: a tiny snake game on a green LCD. The sound switch matters.
  function openGameKid() {
    over = el('div', { style: { position: 'absolute', left: '440px', top: '70px', width: '400px', height: '580px', background: 'linear-gradient(145deg,#c8c4bc,#8e8a82)', borderRadius: '20px 20px 60px 20px', zIndex: 30, boxShadow: '0 20px 60px #000c', padding: '30px 40px' } });
    const scr = el('canvas', { width: 160, height: 144, style: { width: '320px', height: '288px', imageRendering: 'pixelated', border: '14px solid #3a3a44', borderRadius: '8px', boxSizing: 'content-box', marginLeft: '-14px' } });
    const g = scr.getContext('2d');
    let snd = true;
    const sndBtn = el('button', { class: 'gbtn gray', style: { position: 'static', fontSize: '13px' }, text: '🔊 Sound ON', onclick: () => { snd = !snd; sndBtn.textContent = snd ? '🔊 Sound ON' : '🔇 Sound off'; } });
    over.append(el('div', { text: 'GameKid', style: { font: 'italic 900 20px system-ui', color: '#2a2a6a', margin: '6px 0' } }), scr, el('div', { text: 'Arrow keys to steer', style: { margin: '14px 0 8px', color: '#333', font: '600 13px system-ui' } }), el('div', { style: { display: 'flex', gap: '8px' } }, sndBtn, el('button', { class: 'gbtn', style: { position: 'static', fontSize: '13px' }, text: 'Turn off', onclick: () => { over.remove(); over = null; gk = null; } })));
    $('#scene').append(over);
    gk = { g, snake: [[10, 9], [9, 9], [8, 9]], dir: [1, 0], food: [15, 5], t: 0, score: 0, dead: false, get snd() { return snd; } };
  }
  function gkTick(rdt) {
    if (!gk || !over) return; gk.t += rdt; const g = gk.g;
    if (gk.t > 0.14 && !gk.dead) {
      gk.t = 0; const h = gk.snake[0]; const n = [h[0] + gk.dir[0], h[1] + gk.dir[1]];
      if (n[0] < 0 || n[1] < 0 || n[0] >= 20 || n[1] >= 18 || gk.snake.some(s => s[0] === n[0] && s[1] === n[1])) { gk.dead = true; if (gk.snd) { sfx('die'); addNoise(22, 'GameKid: GAME OVER jingle'); } H.gkBest = Math.max(H.gkBest, gk.score); }
      else { gk.snake.unshift(n); if (n[0] === gk.food[0] && n[1] === gk.food[1]) { gk.score++; gk.food = [randi(0, 19), randi(0, 17)]; if (gk.snd) { sfx('pop'); addNoise(9, 'GameKid beep'); } } else gk.snake.pop(); }
    }
    g.fillStyle = '#9bbc0f'; g.fillRect(0, 0, 160, 144); g.fillStyle = '#306230';
    for (const s of gk.snake) g.fillRect(s[0] * 8, s[1] * 8, 7, 7);
    g.fillStyle = '#0f380f'; g.fillRect(gk.food[0] * 8 + 2, gk.food[1] * 8 + 2, 4, 4);
    g.font = '8px monospace'; g.fillText('SCORE ' + gk.score + '  BEST ' + H.gkBest, 2, 142);
    if (gk.dead) { g.fillStyle = '#0f380f'; g.font = 'bold 14px monospace'; g.fillText('GAME OVER', 40, 60); g.font = '8px monospace'; g.fillText('press SPACE… wait no', 30, 80); }
  }
  addEventListener('keydown', e => { if (!gk || G.scene !== 'hide') return; const D = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.code]; if (D && !(D[0] === -gk.dir[0] && D[1] === -gk.dir[1])) { gk.dir = D; e.preventDefault(); } if (gk.dead && e.code === 'Enter') { gk.snake = [[10, 9], [9, 9], [8, 9]]; gk.dir = [1, 0]; gk.dead = false; gk.score = 0; } });
  function openPhone() {
    if (phoneOv) { Phone.unmount(); phoneOv.remove(); phoneOv = null; return; }
    phoneOv = el('div', { class: 'phonewrap', style: { left: '470px', top: '14px', zIndex: 35 } });
    $('#scene').append(phoneOv);
    Phone.mount(phoneOv, { drain: 1 });
    phoneOv.append(el('button', { class: 'gbtn gray', style: { left: '350px', top: '300px', whiteSpace: 'nowrap' }, text: '⬇ Put away', onclick: openPhone }));
  }
  function registerHandlers() {
  Phone.handlers['default:mom'] = (text) => {
    const s = text.toLowerCase();
    if (G.scene !== 'hide') { Phone.receive('mom', 'We will talk when you come downstairs.', { delay: 3 }); return; }
    if (/bed|under|room|closet|upstairs/.test(s)) { Phone.receive('mom', '…Under the bed? Really?', { delay: 3 }); H.textedLocation = true; after(12, () => { if (!found) { S.pathTime = Math.max(S.pathTime, FIND_AT - 25); S.fired.h_last = 1; } }); return; }
    Phone.receive('mom', pick(['WHERE ARE YOU.', 'That is not an answer. Where are you?', 'I can hear your phone buzzing. I just don\'t know WHERE.', 'Come downstairs.']), { delay: 3 });
    addNoise(8);
  };
  Phone.handlers['default:squad'] = () => Phone.receive('squad', pick(['bro ur mom texted my mom 💀', 'r u actually under ur bed rn', 'stay strong soldier 🫡', 'lmaooo']), { from: pick(['jayden', 'mia']), delay: 3 });
  }
  function crawlOut() {
    if (found) return;
    script(async () => {
      const r = await choose('Crawl out from under the bed?', ['Yes. Face her.', 'No, stay hidden.']);
      if (r !== 0) return;
      H.out = true; found = true; Music.stop();
      await fadeOut(); drawFound(1, 'neutral'); await fadeIn();
      const loc = momLocAt(S.pathTime)[1];
      await say('narrator', loc === 'kitchen' || loc === 'living' || loc === 'yard' ? 'You walk downstairs. Mom is standing at the sink with yellow gloves on.' : 'You slide out from under the bed, covered in dust.', { auto: 6 });
      await say('mom', 'Oh my GOD. Where were you?!', { mood: 'shock' });
      await say('you', 'Under the bed. I\'m sorry. I\'ll do the dishes.', { mood: 'sad' });
      await say('mom', '…Under the bed. For ' + Math.max(1, Math.round(S.pathTime / 60)) + ' minutes.', { mood: 'sus' });
      await say('mom', S.pathTime > 800 ? 'I already did half of them. You\'re doing the other half. And drying. All of it.' : 'Okay. Thank you for coming out. Gloves are by the sink.', { mood: 'neutral' });
      go('ending', { id: 'surrender', stats: statsList() });
    });
  }
  function statsList() { return [['Time hidden', fmtTime(S.pathTime)], ['Mom\'s suspicion', Math.round(H.susp) + '%'], ['Sneezes', H.sneezes], ['Items found', Object.keys(H.got).length + '/' + HIDE_ITEMS.length]]; }
  // ---------------- QTEs ----------------
  function startSneeze() {
    const keys = shuffle('SNEZQWRT'.split('')).slice(0, 4);
    qte = { kind: 'sneeze', keys, i: 0, t: 6 };
    sfx('breath'); toast('👃 Your nose is tickling… hold it in!');
  }
  function startCramp() { qte = { kind: 'cramp', need: 12, n: 0, last: null, t: 8 }; toast('🦵 Leg cramp! Alternate A and D to stretch it out.'); }
  function qteKey(e) {
    if (qte.kind === 'sneeze') { const want = 'Key' + qte.keys[qte.i]; if (e.code === want) { qte.i++; sfx('tap'); if (qte.i >= qte.keys.length) { toast('…phew. Held it.', 'good'); qte = null; } } else if (/^Key/.test(e.code)) { qte.t -= 0.8; sfx('wrong'); } }
    else if (qte.kind === 'cramp') { if ((e.code === 'KeyA' || e.code === 'KeyD') && e.code !== qte.last) { qte.last = e.code; qte.n++; if (qte.n >= qte.need) { toast('Cramp gone.', 'good'); qte = null; } } }
  }
  function startRing() {
    if (phoneState().dnd) { toast('📵 Mom is calling you… but Do Not Disturb is on. Silence.', 'good'); S.flags.dndSaved = 1; return; }
    ringing = { t: 3.2 }; sfx('buzz');
  }
  function startSpider() { spider = { x: 640, y: 150, held: false, t: 0 }; toast('🕷️ Something with a lot of legs is coming down the bed frame…'); }
  function startDog() { dog = { x: -120, state: 'in', t: 0, pets: 0 }; sfx('whine'); toast('🐶 Biscuit squeezes under the skirt, sniffing. He found you.'); }
  function startVac() { vac = { t: 0, x: 900, dir: -1, depth: 0, scoot: 0, hit: false }; sfx('vacuum'); caption('mom', 'Might as well vacuum while I\'m up here.', { where: 'your room' }); }
  function stomach() { if (H.ate) return; addNoise(26, 'your stomach growled'); sfx('creak'); }
  // ---------------- input ----------------
  let hand = { x: 640, y: 600, vx: 0 }, lastMove = performance.now();
  function onMove(e) {
    const p = canvasPos(e, cv), now = performance.now(), dt = Math.max(1, now - lastMove) / 1000; lastMove = now;
    const sp = Math.hypot(p.x - hand.x, p.y - hand.y) / dt; hand.vx = lerp(hand.vx, sp, 0.3);
    hand.x = p.x; hand.y = p.y;
    if (hand.vx > 3200 && !over) { addNoise(0.6); }
    if (spider && spider.held) { spider.x = p.x; spider.y = p.y; if (sp > 1300) { addNoise(12, 'you flinched'); spider.held = false; } }
  }
  function onDown(e) {
    const p = canvasPos(e, cv);
    if (over) return;
    if (ringing && Math.hypot(p.x - 640, p.y - 420) < 110) { ringing = null; sfx('tap'); toast('Declined. Mom\'s call went to voicemail.', 'good'); return; }
    if (spider && Math.hypot(p.x - spider.x, p.y - spider.y) < 45) { spider.held = true; return; }
    if (dog && (dog.state === 'sniff') && Math.hypot(p.x - dog.x, p.y - 560) < 90) { dog.pets++; sfx('whine'); if (dog.pets >= 5) { dog.state = 'calm'; H.dogCalm = true; toast('Biscuit flops over for belly rubs. Quietly.', 'good'); } return; }
    const R = lightR();
    for (const it of HIDE_ITEMS) {
      if (H.got[it.id]) continue;
      if (Math.hypot(p.x - it.x, p.y - it.y) < 40 && Math.hypot(hand.x - it.x, hand.y - it.y) < R) {
        H.got[it.id] = 1; sfx(it.id === 'chips' ? 'bag' : it.id === 'comic' || it.id === 'note' || it.id === 'test' ? 'paper' : it.id === 'coins' ? 'can' : 'rustle'); stat('hideItems');
        if (it.id === 'lego') { addNoise(20, '"OW." (LEGO)'); }
        if (it.id === 'charger') { phoneState().charging = true; }
        if (it.id === 'flashlight') H.light = true;
        panel(it.name, it.desc); renderInv(); return;
      }
    }
    // dust bunnies
    if (Math.random() < 0.08) { toast('A cloud of dust. Your nose twitches.'); if (!qte && Math.random() < 0.5) startSneeze(); }
  }
  addEventListener('pointerup', () => { if (spider) { if (spider.held && (spider.x < 250 || spider.x > 1030)) { spider.done = true; toast('You gently set the spider down far away.', 'good'); } spider.held = false; } });
  function lightR() { return H.light ? 170 : 55; }
  // ---------------- tick ----------------
  function tick(g, rdt) {
    if (found) { return; }
    S.pathTime += g;
    const t = S.pathTime;
    for (const [et, id, fn] of EVENTS) if (t >= et && !S.fired['h_' + id]) { S.fired['h_' + id] = 1; fn(); }
    const [, loc] = momLocAt(t);
    if (t > 300) $('#hOut').style.display = '';
    // breath
    if (holding) { H.breath = Math.max(0, H.breath - g * 11); if (H.breath <= 0) { holding = false; sfx('gasp'); addNoise(38, 'you gasped for air'); H.breath = 10; } }
    else { H.breath = Math.min(100, H.breath + g * 18); H.noise += g * (H.breath < 50 ? 5 : 2.2); }
    if (!holding && H.breath < 40 && Math.random() < g) sfx('breath');
    H.noise = Math.max(0, H.noise - g * 14);
    // light leaks
    const ear = LOC_EAR[loc];
    if (ear >= 0.9 && (H.light || (phoneOv && phoneState().bright > 0.3))) { H.susp = Math.min(100, H.susp + g * 3 * (H.light ? 1 : phoneState().bright)); if (!S.flags.lightWarn) { S.flags.lightWarn = 1; toast('💡 She might see that light!', 'bad'); } }
    // hearing
    const heard = H.noise * ear;
    if (heard > 32 && G.time - lastHeard > 6) {
      lastHeard = G.time; H.susp = Math.min(100, H.susp + heard * 0.45);
      const lines = ear >= 0.9 ? ['…Hello?', 'Did you hear that?', 'I KNOW I heard something.', 'Biscuit? Was that you?'] : ['Is someone up there?', 'Hello?!', 'What was that?'];
      caption('mom', pick(lines), { where: LOC_NAME[loc] });
    }
    // QTE timers
    if (qte) { qte.t -= g; if (qte.t <= 0) { if (qte.kind === 'sneeze') { H.sneezes++; sfx('sneeze'); addNoise(85, 'AH-CHOO!'); shakeStage(); caption('mom', ear > 0.5 ? 'BLESS YOU. …Wait.' : 'Was that a sneeze??', { where: LOC_NAME[loc] }); } else { addNoise(30, 'you groaned (cramp)'); } qte = null; } }
    if (ringing) { ringing.t -= g; if (Math.random() < g * 3) sfx('buzz'); if (ringing.t <= 0) { ringing = null; sfx('ring'); addNoise(70, 'your ringtone!'); caption('mom', 'Is that your PHONE? Where is that coming from?!', { where: LOC_NAME[loc], loud: true }); } }
    if (spider && !spider.done) { spider.t += g; if (!spider.held) { spider.y += g * 22; spider.x += Math.sin(spider.t * 3) * g * 30; } if (spider.y > 610) { spider = null; H.flinches++; addNoise(45, '"EEK!" (spider)'); shakeStage(); } }
    if (spider && spider.done) spider = null;
    if (dog && dog.state === 'sniff' && Math.random() < g * 0.4) sfx('pant');
    if (dog) { dog.t += g; if (dog.state === 'in') { dog.x = Math.min(360, dog.x + g * 160); if (dog.x >= 360) dog.state = 'sniff'; } else if (dog.state === 'sniff' && dog.t > 14) { dog.state = 'bark'; sfx('bark'); addNoise(55, 'Biscuit barked at you'); after(1, () => sfx('bark')); } else if (dog.state === 'bark' && dog.t > 18) dog.state = 'out'; else if (dog.state === 'out') { dog.x -= g * 160; if (dog.x < -150) dog = null; } else if ((dog.state === 'fed' || dog.state === 'calm') && dog.t > 60) { dog.state = 'out'; } }
    if (vac) {
      vac.t += g; if (Math.floor(vac.t / 2.9) !== Math.floor((vac.t - g) / 2.9) && vac.t < 95) sfx('vacuum');
      vac.x += vac.dir * g * 260; if (vac.x < 140) vac.dir = 1; if (vac.x > 1140) vac.dir = -1;
      vac.depth = vac.t > 30 && vac.t < 70 ? Math.min(1, (vac.t - 30) / 10) : Math.max(0, vac.depth - g);
      if (G.keys.KeyS) vac.scoot = Math.min(1, vac.scoot + g * 0.5);
      // nozzle reaching in: items near it get sucked up
      for (const it of HIDE_ITEMS) if (!H.got[it.id] && vac.depth > 0.5 && Math.abs(it.x - vac.x) < 60 && it.y < 650 && !['remote'].includes(it.id)) { H.got[it.id] = 'lost'; sfx('zip'); toast('The vacuum ate your ' + it.name.toLowerCase() + '.'); }
      if (vac.depth > 0.9 && vac.scoot < 0.6 && !vac.hit && Math.abs(vac.x - 640) < 80) { vac.hit = true; addNoise(50, 'the nozzle bonked your head'); H.susp = Math.min(100, H.susp + 25); caption('mom', 'Something\'s stuck under— huh.', { where: 'your room' }); }
      if (vac.t > 100) vac = null;
    }
    // her footsteps: loud on your carpet, softer on the hallway floorboards
    const fp0 = feetPos(t, loc); stepT -= g;
    if (stepT <= 0) { stepT = 0.55; if (fp0 && fp0.mode === 'walk') sfx('stepcarpet'); else if (loc === 'hall') sfx('stepwood'); }
    if (loc === 'living' && Math.random() < g * 0.2) sfx('tv');
    if (loc === 'yard' && Math.random() < g * 0.15) sfx('chirp');
    if (loc === 'kitchen' && t > 800 && t < 950) { clankT -= g; if (clankT <= 0) { clankT = rand(1.5, 4); sfx('clank'); } }
    if (loc === 'pc') { gdT -= g; if (gdT <= 0) { gdT = 0.45; sfx('tap'); } }
    // heartbeat when she's close
    if (ear >= 0.9) { heartT -= g; if (heartT <= 0) { heartT = holding ? 0.6 : 0.8; sfx('heart'); } }
    gkTick(rdt);
    if (t >= FIND_AT) findYou();
    draw(t, loc);
  }
  // ---------------- drawing ----------------
  function feetPos(t, loc) {
    const walk = (pts, t0, T) => { const k = ((t - t0) / T) % 1; const n = pts.length; const f = k * n; const i = Math.floor(f); return lerp(pts[i % n], pts[(i + 1) % n], f - i); };
    if (loc === 'room') return { x: walk([1060, 320, 160, 700, 1060], 55, 47), mode: 'walk' };
    if (loc === 'sit') return { x: 640, mode: 'sit' };
    if (loc === 'vac') return { x: vac ? vac.x + 120 : 800, mode: 'walk' };
    if (loc === 'pc') return { x: 300, mode: 'chair' };
    if (loc === 'search') return { x: walk([1060, 160, 400, 900, 640, 200, 1000], 1556, 150), mode: 'walk' };
    if (loc === 'kneel') return { x: 640, mode: 'kneel' };
    return null;
  }
  function drawFeet(x, mode, t) {
    const P = Paint, base = 520;
    const legC = '#2e2a3a', shoe = '#1a1414';
    const step = mode === 'walk' ? Math.sin(t * 7) : 0;
    const leg = (lx, lift) => {
      const top = 350, ank = base - 30 - lift;
      // contact shadow first
      c.fillStyle = 'rgba(0,0,0,.45)'; c.beginPath(); c.ellipse(lx + 10, base + 2, 42 - lift, 6, 0, 0, 7); c.fill();
      // tapered dark-wash jeans with a seam and a rolled hem
      c.fillStyle = P.lin(c, lx - 22, 0, lx + 22, 0, [[0, '#141a2a'], [0.35, '#34405c'], [0.6, '#2a3450'], [1, '#101626']]);
      c.beginPath(); c.moveTo(lx - 22, top); c.lineTo(lx + 22, top); c.lineTo(lx + 16, ank - 6); c.lineTo(lx - 15, ank - 6); c.closePath(); c.fill();
      c.save(); c.clip(); P.grain(c, lx - 24, top, 48, ank - top, 0.18, 7); c.restore();
      c.strokeStyle = 'rgba(200,160,90,.35)'; c.lineWidth = 1; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(lx + 17, top); c.lineTo(lx + 12, ank - 8); c.stroke(); c.setLineDash([]);
      c.strokeStyle = 'rgba(255,255,255,.08)'; c.lineWidth = 2; for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(lx - 12, ank - 30 - k * 10); c.quadraticCurveTo(lx, ank - 24 - k * 10, lx + 12, ank - 30 - k * 10); c.stroke(); }
      c.fillStyle = P.lin(c, 0, ank - 10, 0, ank, [[0, '#3e4a68'], [1, '#222a40']]); P.rr(c, lx - 17, ank - 12, 34, 10, 3); c.fill();
      // ankle
      c.fillStyle = P.lin(c, lx - 12, 0, lx + 12, 0, [[0, '#b88a6a'], [0.5, '#e2b590'], [1, '#a87a5a']]); c.fillRect(lx - 11, ank - 3, 22, 16);
      // ballet flat: leather gradient, sole edge, toe highlight
      c.fillStyle = P.lin(c, 0, base - 22, 0, base, [[0, '#4a2a2a'], [0.6, shoe], [1, '#0a0606']]);
      c.beginPath(); c.moveTo(lx - 16, base - 16 - lift); c.quadraticCurveTo(lx - 20, base - lift, lx - 8, base - lift); c.lineTo(lx + 34, base - lift); c.quadraticCurveTo(lx + 46, base - 6 - lift, lx + 30, base - 16 - lift); c.quadraticCurveTo(lx + 10, base - 12 - lift, lx - 16, base - 16 - lift); c.fill();
      c.fillStyle = '#d8c8b0'; c.fillRect(lx - 10, base - 2 - lift, 44, 2);
      c.fillStyle = 'rgba(255,255,255,.25)'; c.beginPath(); c.ellipse(lx + 26, base - 11 - lift, 8, 2.5, -0.2, 0, 7); c.fill();
    };
    if (mode === 'walk') { leg(x - 26, Math.max(0, step) * 12); leg(x + 26, Math.max(0, -step) * 12); }
    else if (mode === 'sit') { leg(x - 30, 0); leg(x + 30, 0); }
    else if (mode === 'chair') { c.fillStyle = '#222'; for (const dx of [-70, 0, 70]) { c.beginPath(); c.arc(x + dx, 508, 10, 0, 7); c.fill(); } c.fillRect(x - 6, 400, 12, 100); leg(x - 20, 0); leg(x + 30, Math.abs(Math.sin(t * 5)) * 6); }
    else if (mode === 'kneel') { c.fillStyle = legC; c.beginPath(); c.ellipse(x - 50, 505, 60, 22, 0, 0, 7); c.ellipse(x + 50, 505, 60, 22, 0, 0, 7); c.fill(); c.fillStyle = '#d8b494'; c.beginPath(); c.ellipse(x - 150, 510, 34, 14, 0, 0, 7); c.ellipse(x + 150, 510, 34, 14, 0, 0, 7); c.fill(); }
  }
  function draw(t, loc) {
    const P = Paint, W = 1280;
    const sag = loc === 'sit' ? 40 : 0;
    // room seen through the gap (lit)
    c.fillStyle = '#000'; c.fillRect(0, 0, W, 720);
    const gy0 = 350 + sag * 0.5, gy1 = 530;
    c.save(); c.beginPath(); c.rect(40, gy0, 1200, gy1 - gy0); c.clip();
    P.carpet(c, 0, gy0, W, gy1 - gy0, '#7a6e5e');
    c.fillStyle = P.lin(c, 0, gy0, 0, gy1, [[0, 'rgba(255,230,190,.35)'], [1, 'rgba(0,0,0,.1)']]); c.fillRect(0, gy0, W, gy1 - gy0);
    // far wall base, door with hall light, desk legs, closet
    c.fillStyle = '#4e4b58'; c.fillRect(0, gy0, W, 40); c.fillStyle = '#e8e2d8'; c.fillRect(0, gy0 + 34, W, 8);
    c.fillStyle = 'rgba(255,220,160,.55)'; c.fillRect(980, gy0, 150, 44);
    c.fillStyle = '#2a2622'; c.fillRect(250, gy0, 14, 70); c.fillRect(470, gy0, 14, 70);
    c.fillStyle = '#6a5a4a'; c.fillRect(80, gy0, 120, 40);
    const fp = feetPos(t, loc); if (fp) drawFeet(fp.x, fp.mode, t);
    if (vac) { const vx = vac.x; c.fillStyle = '#b8322e'; P.rr(c, vx - 40, 400, 80, 110, 10); c.fill(); c.fillStyle = '#222'; c.fillRect(vx - 6, 360, 12, 50); if (vac.depth > 0) { c.fillStyle = '#333'; c.fillRect(vx - 60, 500, 120, 20 + vac.depth * 40); } }
    if (dog && dog.x > 0) { c.fillStyle = P.rad(c, dog.x - 20, 480, 5, 90, [[0, '#d69a5a'], [1, '#6a4018']]); c.beginPath(); c.ellipse(dog.x - 60, 490, 110, 50, 0, 0, 7); c.fill(); }
    c.restore();
    // bed skirt fringe and under-bed darkness
    c.fillStyle = P.lin(c, 0, 0, 0, gy0 + 10, [[0, '#0c0a0c'], [0.7, '#1c1a20'], [1, '#2a2630']]); c.fillRect(0, 0, W, gy0 + 6);
    for (let x = 0; x < W; x += 26) { c.fillStyle = `rgba(${60 + (x % 3) * 8},${56},${70},1)`; c.beginPath(); c.moveTo(x, gy0 - 20); c.quadraticCurveTo(x + 13, gy0 + 14 + Math.sin(x + G.time) * 2, x + 26, gy0 - 20); c.fill(); }
    // slats above (sag when she sits)
    for (let i = 0; i < 8; i++) { const y = 20 + i * 38 + sag * Math.sin((i / 7) * Math.PI); c.fillStyle = P.lin(c, 0, y, 0, y + 26, [[0, '#3a2a1e'], [1, '#1a120c']]); c.fillRect(0, y, W, 24); }
    if (sag) { c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(640, 180 + sag, 360, 60, 0, 0, 7); c.fill(); }
    // floor under the bed (dark carpet) — in front of the gap
    c.fillStyle = '#16120e'; c.fillRect(0, gy1, W, 720 - gy1); P.grain(c, 0, gy1, W, 720 - gy1, 0.2, 13);
    // dust motes in the light
    for (let i = 0; i < 30; i++) { const x = (i * 97 + G.time * 8) % 1200 + 40, y = gy0 + ((i * 53 + Math.sin(G.time + i) * 20) % (gy1 - gy0)); c.fillStyle = 'rgba(255,240,210,.35)'; c.fillRect(x, y, 2, 2); }
    // items (only visible in your hand's light)
    const R = lightR();
    for (const it of HIDE_ITEMS) { if (H.got[it.id]) continue; drawItem(it); }
    for (let i = 0; i < 14; i++) { const x = (i * 211) % 1200 + 40, y = 560 + (i * 67) % 150; c.fillStyle = 'rgba(150,140,130,.5)'; c.beginPath(); c.ellipse(x, y, 16, 8, i, 0, 7); c.fill(); }
    // darkness with a hole of light at the hand
    c.save();
    const lg = c.createRadialGradient(hand.x, hand.y, R * 0.2, hand.x, hand.y, R);
    lg.addColorStop(0, 'rgba(0,0,0,0)'); lg.addColorStop(1, 'rgba(0,0,0,0.94)');
    c.fillStyle = lg; c.beginPath(); c.rect(0, gy1, W, 720 - gy1); c.fill();
    c.restore();
    if (H.light) { c.fillStyle = P.lin(c, hand.x, hand.y, hand.x, gy1, [[0, 'rgba(255,245,200,.12)'], [1, 'rgba(255,245,200,0)']]); c.beginPath(); c.moveTo(hand.x - 20, hand.y); c.lineTo(hand.x - 160, gy1); c.lineTo(hand.x + 160, gy1); c.lineTo(hand.x + 20, hand.y); c.fill(); }
    // spider
    if (spider) { c.save(); c.translate(spider.x, spider.y); c.fillStyle = '#111'; c.beginPath(); c.ellipse(0, 0, 10, 13, 0, 0, 7); c.fill(); c.strokeStyle = '#111'; c.lineWidth = 2; for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const a = (i - 1.5) * 0.5 + Math.sin(G.time * 12 + i) * 0.15; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(s * 20, -10 + i * 6, s * 28 * Math.cos(a), 14 * Math.sin(a) + i * 5); c.stroke(); } c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -spider.y); c.stroke(); c.restore(); }
    // dog head under the bed with you
    if (dog && dog.x > 120) { c.save(); c.translate(dog.x, 600); c.scale(0.9, 0.9); drawFace(c, 'biscuit', dog.state === 'calm' || dog.state === 'fed' ? 'happy' : 'neutral', 150, { nobg: true }); c.restore(); if (dog.state === 'sniff') { c.fillStyle = '#fff'; c.font = '14px system-ui'; c.textAlign = 'center'; c.fillText('click to pet him (5x) — or give him something to eat', dog.x + 70, 580); } if (dog.state === 'bark') { c.fillStyle = '#fff'; c.font = '900 30px system-ui'; c.fillText('WOOF!', dog.x + 80, 590); } }
    // your hand
    c.save(); c.translate(hand.x, hand.y); c.fillStyle = P.rad(c, -4, -4, 2, 30, [[0, '#caa080'], [1, '#6a4a34']]); c.beginPath(); c.ellipse(0, 6, 18, 22, 0, 0, 7); c.fill(); for (let i = 0; i < 4; i++) { c.beginPath(); c.ellipse(-12 + i * 8, -16, 4, 10, 0, 0, 7); c.fill(); } c.restore();
    // HUD: breath + noise + where is Mom
    c.fillStyle = '#000b'; P.rr(c, 16, 16, 330, 118, 12); c.fill();
    c.fillStyle = '#ddd'; c.font = '600 14px system-ui'; c.textAlign = 'left';
    c.fillText('Breath' + (holding ? ' (holding)' : ' — hold SPACE'), 30, 40); c.fillStyle = '#333'; c.fillRect(30, 48, 300, 10); c.fillStyle = H.breath < 30 ? '#ff5d6c' : '#7cf'; c.fillRect(30, 48, 3 * H.breath, 10);
    c.fillStyle = '#ddd'; c.fillText('Noise', 30, 78); c.fillStyle = '#333'; c.fillRect(30, 86, 300, 10); c.fillStyle = H.noise > 45 ? '#ff5d6c' : '#e8c547'; c.fillRect(30, 86, 3 * Math.min(100, H.noise), 10);
    const ear = LOC_EAR[loc]; c.fillStyle = ear >= 0.9 ? '#ff8a9a' : ear >= 0.5 ? '#ffd24a' : '#9d9'; c.fillText('Mom: ' + LOC_NAME[loc], 30, 120);
    c.fillStyle = '#000b'; P.rr(c, 16, 142, 330, 30, 10); c.fill(); c.fillStyle = '#ccc'; c.fillText('Suspicion', 30, 162); c.fillStyle = '#333'; c.fillRect(110, 154, 220, 8); c.fillStyle = '#f96'; c.fillRect(110, 154, 2.2 * H.susp, 8);
    // QTE overlays
    if (qte) {
      c.fillStyle = '#000c'; P.rr(c, 440, 250, 400, 150, 16); c.fill(); c.textAlign = 'center';
      if (qte.kind === 'sneeze') { c.fillStyle = '#fff'; c.font = '700 20px system-ui'; c.fillText('Hold in the sneeze! Type:', 640, 285); qte.keys.forEach((k, i) => { c.fillStyle = i < qte.i ? '#5ee08a' : '#fff'; P.rr(c, 520 + i * 64, 305, 52, 52, 8); c.fill(); c.fillStyle = '#111'; c.font = '900 28px system-ui'; c.fillText(k, 546 + i * 64, 342); }); }
      else { c.fillStyle = '#fff'; c.font = '700 20px system-ui'; c.fillText('Cramp! Alternate A / D', 640, 290); c.fillStyle = '#333'; c.fillRect(480, 320, 320, 20); c.fillStyle = '#5ee08a'; c.fillRect(480, 320, 320 * qte.n / qte.need, 20); }
      c.fillStyle = '#ff5d6c'; c.fillRect(460, 385, 360 * Math.max(0, qte.t) / (qte.kind === 'sneeze' ? 6 : 8), 6);
    }
    if (ringing) { const sh = Math.sin(G.time * 50) * 4; c.fillStyle = '#111'; P.rr(c, 560 + sh, 300, 160, 240, 18); c.fill(); c.fillStyle = '#2a8a4a'; P.rr(c, 570 + sh, 312, 140, 216, 12); c.fill(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '700 18px system-ui'; c.fillText('Mom ❤️', 640 + sh, 360); c.fillText('calling…', 640 + sh, 386); c.fillStyle = '#e33'; c.beginPath(); c.arc(640 + sh, 460, 34, 0, 7); c.fill(); c.fillStyle = '#fff'; c.fillText('DECLINE', 640 + sh, 516); }
    if (vac && vac.depth > 0.2) { c.fillStyle = '#000c'; P.rr(c, 460, 200, 360, 60, 12); c.fill(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '700 18px system-ui'; c.fillText('The nozzle is coming under! HOLD S to scoot back', 640, 236); c.fillStyle = '#333'; c.fillRect(500, 246, 280, 6); c.fillStyle = '#5ee08a'; c.fillRect(500, 246, 280 * vac.scoot, 6); }
    P.vignette(c, W, 720, 0.55);
  }
  function drawItem(it) {
    const x = it.x, y = it.y, P = Paint;
    c.save(); c.translate(x, y);
    if (it.id === 'flashlight') { c.fillStyle = P.lin(c, 0, -6, 0, 6, [[0, '#888'], [1, '#333']]); P.rr(c, -22, -6, 44, 12, 4); c.fill(); }
    else if (it.id === 'sandwich') { c.fillStyle = '#d8b070'; c.beginPath(); c.moveTo(-30, 10); c.lineTo(30, 10); c.lineTo(0, -22); c.fill(); c.fillStyle = '#6a8a3a'; c.fillRect(-26, 4, 52, 4); }
    else if (it.id === 'chips') { c.fillStyle = P.lin(c, -24, 0, 24, 0, [[0, '#b8322e'], [0.5, '#ff6a5a'], [1, '#8a1a1a']]); P.rr(c, -24, -30, 48, 60, 6); c.fill(); }
    else if (it.id === 'gamekid') { c.fillStyle = '#b8b4ac'; P.rr(c, -22, -34, 44, 68, 6); c.fill(); c.fillStyle = '#6a7a3a'; c.fillRect(-15, -26, 30, 24); }
    else if (it.id === 'comic') { c.fillStyle = '#e8c54a'; c.fillRect(-26, -34, 52, 68); c.fillStyle = '#c0392b'; c.fillRect(-26, -34, 52, 14); }
    else if (it.id === 'note') { c.fillStyle = '#f4efe4'; c.rotate(0.3); c.fillRect(-18, -12, 36, 24); }
    else if (it.id === 'remote') { c.fillStyle = '#1c1c20'; c.rotate(0.4); P.rr(c, -10, -40, 20, 80, 6); c.fill(); c.fillStyle = '#c33'; c.beginPath(); c.arc(0, -30, 4, 0, 7); c.fill(); }
    else if (it.id === 'lego') { c.fillStyle = '#d62a2a'; c.fillRect(-14, -8, 28, 16); c.fillRect(-10, -13, 7, 6); c.fillRect(3, -13, 7, 6); }
    else if (it.id === 'test') { c.fillStyle = '#fff'; c.rotate(-0.2); c.fillRect(-30, -38, 60, 76); c.fillStyle = '#c33'; c.font = '700 16px system-ui'; c.fillText('D+', -24, -18); }
    else if (it.id === 'coins') { for (let i = 0; i < 4; i++) { c.fillStyle = i % 2 ? '#c9a24a' : '#b8b8b8'; c.beginPath(); c.arc(i * 12 - 18, (i % 2) * 6, 8, 0, 7); c.fill(); } }
    else if (it.id === 'charger') { c.strokeStyle = '#eee'; c.lineWidth = 3; c.beginPath(); c.moveTo(-30, 0); c.bezierCurveTo(-10, -20, 10, 20, 30, 0); c.stroke(); c.fillStyle = '#eee'; c.fillRect(24, -6, 14, 12); }
    c.restore();
  }
  function drawFound(k, mood) {
    // the bed skirt lifts: Mom's face, sideways, lit by the room behind her
    const P = Paint; c.fillStyle = '#000'; c.fillRect(0, 0, 1280, 720);
    c.fillStyle = P.lin(c, 0, 0, 0, 720, [[0, '#e8dcc6'], [1, '#8a7a66']]); c.fillRect(0, 720 - 720 * k, 1280, 720 * k);
    c.save(); c.translate(640, 380); c.rotate(-0.35); c.translate(-230, -230); drawFace(c, 'mom', mood, 460, { nobg: true }); c.restore();
    P.vignette(c, 1280, 720, 0.5);
  }
  function findYou() {
    if (found) return; found = true; Music.stop();
    if (phoneOv) { Phone.unmount(); phoneOv.remove(); phoneOv = null; }
    if (over) { over.remove(); over = null; }
    script(async () => {
      sfx('creak'); await wait(1.2);
      let k = 0; const u = onUpdate(g => { k = Math.min(1, k + g * 1.4); drawFound(k, 'sus'); });
      sfx('slam'); shakeStage();
      await wait(0.9);
      await say('mom', 'FOUND. YOU.', { mood: 'yell' });
      await say('mom', 'Under the BED? How long have you been under there?!', { mood: 'shock' });
      const ans = await askText('Say something to Mom', { sub: 'You\'re lying on your stomach in the dust. She\'s staring at you sideways.', placeholder: 'anything…', allowEmpty: true, button: 'Say it' });
      if (ans) await say('you', ans, { mood: 'sad' });
      const type = classifyReply(ans);
      let id = 'foundyou', text;
      if (H.got.remote) {
        const r = await choose('You\'re holding something.', ['Hand her the TV remote.', 'Keep it hidden.']);
        if (r === 0) {
          await say('mom', '…Is that the REMOTE?', { mood: 'shock' });
          await say('mom', 'I tore the couch apart for that. I blamed your FATHER. For a WEEK.', { mood: 'happy' });
          await say('mom', 'Okay. You\'re still drying every dish in this house. But… thank you.', { mood: 'happy' });
          id = 'remote'; text = 'You found the TV remote that had been missing since June.\nMom forgot to be mad for almost four whole minutes.';
        }
      }
      if (id === 'foundyou') {
        if (H.sneezes >= 2 || H.susp >= 75) { id = 'sneeze'; await say('mom', H.sneezes >= 2 ? 'You sneezed. Twice. I said "bless you" to an empty room like a crazy person.' : 'I heard you breathing the entire time. The ENTIRE time.', { mood: 'annoyed' }); text = H.sneezes >= 2 ? 'Your hiding spot was great. Your sinuses were not.' : 'Thirty minutes of heavy breathing. She heard every one.'; }
        else if (H.susp < 20 && H.dogCalm) { id = 'dustbunny'; await say('mom', 'I only found you because Biscuit has been lying next to this bed wagging for twenty minutes.', { mood: 'sus' }); text = 'Silent as a ghost. She only found you because the dog wouldn\'t stop wagging at the bed.'; }
        else if (type === 'rude') { await say('mom', 'Oh, we are going to have a LONG talk.', { mood: 'furious' }); }
        else if (type === 'sorry') { await say('mom', '…I know. Come out. You\'re covered in dust.', { mood: 'sad' }); }
      }
      await say('mom', S.pathTime > 900 ? 'I did the dishes. Myself. While you were down here. You\'re drying. All of them. Then the pans.' : 'Out. Now. The dishes aren\'t going to wash themselves. I checked.', { mood: 'annoyed' });
      if (H.ate === 'sandwich') await say('narrator', 'Your stomach makes a sound like a whale. That September sandwich is going to be a problem.', { auto: 5 });
      go('ending', { id, text, stats: statsList() });
    });
  }
  return { enter, exit };
})();
