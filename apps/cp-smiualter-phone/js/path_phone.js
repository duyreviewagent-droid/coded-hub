'use strict';
// PATH 3 — GO ON YOUR PHONE. You ignore her. She escalates for thirty minutes:
// texts, knocks, the Wi-Fi password, the family group chat, a butter knife in the lock.
const TAKE_AT = 1760;
function pdata() { if (!S.pdata || S.pdata.v !== 1) S.pdata = { v: 1, anger: 35, strikes: 0, cracked: 0, gma: 0, likes: 0, dare: false, posted: null, milestone: 0, promised: 0, knocks: 0 }; return S.pdata; }
Scenes.phonepath = (() => {
  let c, D, holder, hidden = false, door = 0, knock = null, sneaking = null, ended = false, countdown = null, vacT = 0;
  function anger(d, why) { D.anger = clamp(D.anger + d, 0, 100); S.mood = 100 - D.anger; renderMood(); if (why) toast((d > 0 ? '😠 Mom +' : '😌 Mom ') + d + ' · ' + why, d > 0 ? 'bad' : 'good'); }
  const EVENTS = [
    [4, 'y1', () => caption('mom', 'HELLO?! Did you HEAR me?!', { where: 'downstairs', loud: true })],
    [22, 'm1', () => Phone.receive('mom', 'I\'m home. Dishes. Now.', { replies: { id: 'pm1', opts: ['ok', 'in a minute', 'they\'re done', '👍'] } })],
    [60, 'sq1', () => Phone.receive('squad', 'my mom just got home too lmao', { from: 'jayden' })],
    [75, 'sq2', () => Phone.receive('squad', 'same. hiding in the bathroom', { from: 'mia' })],
    [95, 'y2', () => caption('mom', 'I can hear your phone making noises up there!', { where: 'downstairs', far: true })],
    [125, 'k1', () => startKnock(3.5)],
    [185, 'g1', () => Phone.receive('grandma', 'Hello sweetie. Your mother says you are ignoring her 🙂', {})],
    [200, 'g2', () => { Phone.receive('grandma', 'While I have you. How do I send a picture? I want to send you a picture of Mr. Whiskers', { replies: { id: 'gma', opts: shuffleKeep(GMA_STEPS[0]) } }); }],
    [245, 'm2', () => Phone.receive('mom', 'I am counting how many minutes this is taking.', {})],
    [300, 'wifi1', () => changeWifi('biscuit2016', 'I CHANGED THE WI-FI PASSWORD. GOOD LUCK!')],
    [340, 'sq3', () => Phone.receive('squad', 'wait why did u go offline', { from: 'mia' })],
    [365, 'fam1', () => Phone.receive('family', 'Linda what\'s the new wifi? Is it the dog one again?', { from: 'dad' })],
    [380, 'fam2', () => Phone.receive('family', 'Mike. Stop.', { from: 'mom' })],
    [430, 'k2', () => startKnock(2.4)],
    [470, 'gpw', () => Phone.receive('grandma', 'Also your mother uses that dog\'s name for ALL her passwords. I told her it\'s not safe!! 🙄', {})],
    [500, 'dare', () => { Phone.receive('squad', 'bet u cant get 1000 likes on ur cliptok before ur mom takes ur phone', { from: 'jayden' }); D.dare = true; after(3, () => Phone.receive('squad', 'use the camera app. post something. GO', { from: 'jayden' })); }],
    [560, 'vac', () => { caption('mom', 'Oh, don\'t mind me! Just VACUUMING! Because SOME of us do chores!', { where: 'outside your door', loud: true }); vacT = 30; }],
    [620, 'sink', () => Phone.receive('mom', 'Look at this.', { img: 'sink2' })],
    [640, 'sink2', () => Phone.receive('mom', 'LOOK AT IT.', {})],
    [720, 'fam3', () => Phone.receive('family', 'Some people in this house don\'t do their dishes 🙂', { from: 'mom' })],
    [735, 'fam4', () => Phone.receive('family', '😬', { from: 'dad' })],
    [760, 'fam5', () => Phone.receive('family', 'Who? Is it Mike', { from: 'grandma' })],
    [790, 'k3', () => startKnock(2)],
    [850, 'sq4', () => Phone.receive('squad', 'update: my mom took my phone. im on my ipad under a blanket', { from: 'mia' })],
    [905, 'wifi2', () => { if (phoneState().wifiOn) changeWifi('nomorewifi4u', 'HOW ARE YOU STILL ON THE WI-FI?! CHANGED IT AGAIN!'); else S.fired.pp_leak1 = S.fired.pp_leak2 = 1; }],
    [960, 'leak1', () => { if (phoneState().wifiPw === 'nomorewifi4u') { Phone.receive('family', 'Mike the new wifi is NoMoreWifi4U', { from: 'mom', delay: 0.5 }); after(16, () => { const t = phoneState().threads.family; const m = t.msgs.find(m => m.text === 'Mike the new wifi is NoMoreWifi4U'); if (m) { m.text = 'This message was deleted.'; m.from = 'sys'; Phone.refresh(); } Phone.receive('family', 'WRONG CHAT', { from: 'mom', delay: 0 }); }); } }],
    [1010, 'dad1', () => Phone.receive('dad', 'Buddy. Just do the dishes. Trust me on this one.', { replies: { id: 'pdad', opts: ['ok dad', 'never', 'can u do them for me', 'is she mad'] } })],
    [1085, 'karen', () => { if (D.posted) { Phone.receive('mom', 'Karen just sent me this. Is this YOU?', { img: 'viral' }); anger(8, 'Karen saw your video'); } }],
    [1150, 'k4', () => startKnock(1.8)],
    [1200, 'router', () => { const p = phoneState(); p.wifiDead = true; p.wifiOn = false; Phone.refresh(); toast('📵 Wi-Fi network disappeared.', 'bad'); caption('mom', 'The router is in my CAR now. Enjoy your data plan.', { where: 'downstairs', loud: true }); }],
    [1265, 'gcall', () => { if (D.gma >= 4) { Phone.receive('grandma', 'I\'m going to call your mother and tell her to go easy on you ❤️ you are my favorite. Don\'t tell your cousins', {}); after(8, () => caption('mom', 'Hi Mom. …Yes. …She WHAT? …Mom. MOM. Fine.', { where: 'downstairs, on the phone', far: true })); anger(-15, 'Grandma called Mom'); } }],
    [1320, 'count', () => { countdown = { n: 0, t: 0 }; Phone.receive('mom', 'I\'m counting to ten.', { delay: 0.5 }); }],
    [1420, 'knife', () => { sfx('knock'); caption('mom', 'I am unlocking this door with a BUTTER KNIFE.', { where: 'outside your door', loud: true }); }],
    [1440, 'knife2', () => { for (let i = 0; i < 6; i++) after(i * 0.6, () => sfx(i % 2 ? 'clink' : 'scrub')); after(4, () => sfx('unlock')); }],
    [1500, 'sq5', () => Phone.receive('squad', 'is she in yet', { from: 'jayden' })],
    [1515, 'sq6', () => Phone.receive('squad', 'type ur last words', { from: 'mia' })],
    [1580, 'last', () => caption('mom', 'LAST. CHANCE.', { where: 'outside your door', loud: true })],
    [1705, 'k5', () => startKnock(2.2, true)],
  ];
  const GMA_STEPS = [
    ['Open your Messages app first', 'Just take a picture of your screen', 'Ask Grandpa'],
    ['Tap the camera or + button next to where you type', 'Shake the phone', 'Say "Siri, send cat"'],
    ['Tap Photos and pick Mr. Whiskers', 'Take a new photo of the TV', 'Hold the power button'],
    ['Now tap the blue arrow to send it', 'Put the phone in rice', 'Turn it off and on again'],
  ];
  const GMA_WRONG = ['I did that and now I\'m looking at a picture of my own ear 👂', 'The phone is making a noise like a duck', 'Grandpa says he doesn\'t know either and also where is the remote', 'I think I just called someone named DAVID. I don\'t know a David'];
  const GMA_OK = ['Okay I\'m in the messages. It\'s very blue', 'I see a little camera!! Tapping it', 'I found him!! He\'s so handsome', ''];
  function registerHandlers() {
    Phone.handlers.pm1 = (text, idx) => {
      const t = classifyReply(text);
      if (idx === 2 || t === 'lie') { anger(12, 'lied by text'); Phone.receive('mom', 'I can SEE the sink from where I\'m standing.', { delay: 3 }); }
      else if (idx === 1 || t === 'honest') { D.promised = S.pathTime; anger(-3); Phone.receive('mom', 'A minute. I\'m timing it.', { delay: 3 }); }
      else if (idx === 3) { anger(4); Phone.receive('mom', 'Don\'t thumbs-up me.', { delay: 2.5 }); }
      else if (t === 'rude') { anger(20, 'rude text'); Phone.receive('mom', 'Excuse me??', { delay: 2 }); }
      else { D.promised = S.pathTime; Phone.receive('mom', 'Then come downstairs.', { delay: 3 }); }
    };
    Phone.handlers['default:mom'] = (text) => {
      const t = classifyReply(text);
      if (t === 'rude') { anger(15, 'rude text'); Phone.receive('mom', pick(['Keep it up.', 'I\'m screenshotting this for your father.', 'Wow.']), { delay: 2.5 }); }
      else if (t === 'lie') { anger(8, 'lie'); Phone.receive('mom', 'No they are not.', { delay: 2 }); }
      else if (t === 'sorry') { anger(-6, 'apologized'); Phone.receive('mom', 'Thank you. Now come down.', { delay: 3 }); }
      else if (t === 'honest') { D.promised = S.pathTime; anger(-2); Phone.receive('mom', 'Then do it.', { delay: 2.5 }); }
      else if (t === 'sweet') { anger(-3); Phone.receive('mom', 'Love you too. DISHES.', { delay: 2.5 }); }
      else Phone.receive('mom', pick(['What?', 'Use words.', 'Are you coming down or not?', 'I don\'t know what that means.']), { delay: 2.5 });
    };
    Phone.handlers.gma = (text, idx) => {
      const step = D.gma;
      if (text === GMA_STEPS[step][0]) { D.gma++; stat('gmaSteps');
        if (D.gma >= 4) { Phone.receive('grandma', 'Did it work??', { delay: 5 }); after(9, () => { Phone.receive('grandma', 'Mr. Whiskers says hello 🐱', { img: 'cat', delay: 0 }); toast('👵 Grandma sent her first photo ever.', 'good'); }); return; }
        Phone.receive('grandma', GMA_OK[step], { delay: rand(4, 7) });
        after(rand(35, 70), () => { if (G.scene === 'phonepath') Phone.receive('grandma', ['Okay now what', 'Now what do I do dear', 'What next? I\'m holding it with both hands'][step % 3], { replies: { id: 'gma', opts: shuffleKeep(GMA_STEPS[D.gma]) } }); });
      } else {
        Phone.receive('grandma', GMA_WRONG[randi(0, GMA_WRONG.length - 1)], { delay: rand(4, 8) });
        after(20, () => { if (G.scene === 'phonepath') Phone.receive('grandma', 'Let\'s try again. What do I do?', { replies: { id: 'gma', opts: shuffleKeep(GMA_STEPS[D.gma]) } }); });
      }
    };
    Phone.handlers.pdad = (text, idx) => {
      if (idx === 2) Phone.receive('dad', 'Absolutely not. I value my life.', { delay: 3 });
      else if (idx === 3) Phone.receive('dad', 'She changed the Wi-Fi password twice. So yes.', { delay: 3 });
      else if (idx === 1) Phone.receive('dad', 'Brave. Stupid, but brave.', { delay: 3 });
      else { Phone.receive('dad', '👍 go now while she\'s still at a 7', { delay: 3 }); D.promised = S.pathTime; }
    };
    Phone.handlers['default:squad'] = () => Phone.receive('squad', pick(['lmaooo', 'stay strong 🫡', 'she\'s gonna take it', 'W', 'ur so dead']), { from: pick(['jayden', 'mia']), delay: 2.5 });
    Phone.handlers['default:grandma'] = () => Phone.receive('grandma', pick(['I love you too sweetie', 'What does "lol" mean', 'Are you eating enough', '🌸🌸🌸']), { delay: 5 });
    Phone.handlers['default:dad'] = () => Phone.receive('dad', pick(['👍', 'In a meeting. Do the dishes.', 'lol']), { delay: 4 });
  }
  // the right answer is always GMA_STEPS[n][0]; the chips are shown shuffled and matched back by text
  function shuffleKeep(opts) { return shuffle(opts.slice()); }
  function changeWifi(pw, yell) {
    const p = phoneState(); p.wifiOn = false; p.wifiPw = pw; Phone.refresh();
    caption('mom', yell, { where: 'downstairs', loud: true }); toast('📶 Wi-Fi disconnected — the password changed.', 'bad'); sfx('bad');
  }
  function startKnock(warn, final) {
    if (ended) return;
    knock = { t: warn, phase: 'steps', final }; D.knocks++;
    sfx('stepwood'); after(0.45, () => sfx('stepwood')); after(0.9, () => sfx('stepwood')); after(Math.max(0.2, warn - 0.6), () => sfx('stepcarpet'));
    toast('👣 Footsteps on the stairs! (H to hide your phone)', 'bad');
  }
  function setHidden(h) { hidden = h; sfx('rustle'); holder.style.transform = h ? 'translateY(760px) rotate(8deg)' : ''; $('#pHide').textContent = h ? '📱 Take phone out (H)' : '📕 Hide phone (H)'; sfx('swoosh'); }
  function enter(o) {
    S.phase = 'phone'; D = pdata(); ended = false; hidden = false; knock = null; sneaking = null; countdown = null; door = 0;
    showClock(true); showMood(true); S.mood = 100 - D.anger; renderMood(); phoneState();
    ({ c } = paintCanvas());
    holder = el('div', { class: 'phonewrap', style: { left: '470px', top: '16px', transition: 'transform .35s ease' } });
    $('#scene').append(holder);
    registerHandlers();
    Phone.mount(holder, { drain: 1, onShoot: shoot, onWifi: (on, pw) => { if (pw) { D.cracked++; toast('🔓 Cracked it! Back online.', 'good'); stat('pwCracked'); if (D.cracked === 1) after(40, () => { if (phoneState().wifiOn) caption('mom', 'Wait — why is your phone still on the Wi-Fi…', { where: 'downstairs', far: true }); }); } } });
    const ui = el('div', {});
    ui.innerHTML = `<button class="gbtn" id="pHide" style="left:16px;bottom:16px">📕 Hide phone (H)</button><button class="gbtn blue" id="pCharge" style="left:16px;bottom:78px;display:none">🔌 Sneak to the charger</button><button class="gbtn gray" id="pDown" style="right:16px;bottom:16px;display:none">🍽️ Put the phone down and do the dishes</button>`;
    $('#scene').append(ui);
    $('#pHide').onclick = () => setHidden(!hidden);
    $('#pCharge').onclick = () => { if (sneaking || phoneState().charging) return; sneaking = { t: 4 }; setHidden(true); toast('You tiptoe to the desk…'); };
    $('#pDown').onclick = putDown;
    onKey((e, d) => { if (d && e.code === 'KeyH') setHidden(!hidden); });
    for (const [t, id] of EVENTS) if (t < S.pathTime) S.fired['pp_' + id] = 1;
    Music.play(SONGS.phone); Ambience.start('bedroom');
    onUpdate(tick);
    if (S.pathTime < 1) script(async () => { await say('narrator', 'You flop onto your bed and open your phone. She\'ll give up eventually. Right?', { auto: 5 }); });
  }
  function exit() { Phone.unmount(); }
  function shoot() {
    if (!D.dare || D.posted) { toast('📸 Saved to Photos'); return; }
    script(async () => {
      const r = await choose('Film something for ClipTok?', [{ label: '🎭 "POV: your mom just got home" skit', sub: 'Very relatable. Very risky.' }, { label: '🐶 Biscuit doing nothing', sub: 'Dogs always do numbers.' }, { label: '🕺 A dance in your room', sub: 'Quietly. Mom is downstairs.' }, 'Never mind']);
      if (r < 0 || r === 3) return;
      D.posted = ['pov', 'dog', 'dance'][r]; phoneState().posted = D.posted; stat('posted');
      if (r === 2) { sfx('thud'); caption('mom', 'WHAT is that thumping?!', { where: 'downstairs', far: true }); anger(3); }
      toast('✅ Posted to ClipTok!', 'good');
      Phone.receive('squad', 'YOOO it\'s posted 🔥', { from: 'jayden', delay: 4 });
    });
  }
  function putDown() {
    if (ended) return; ended = true;
    script(async () => {
      Phone.unmount(); holder.remove(); Music.stop();
      await fadeOut(); await fadeIn();
      await say('narrator', 'You put the phone face-down on your bed. You walk downstairs.', { auto: 5 });
      await say('mom', S.pathTime > 900 ? '…Are you — are you actually going to do them?' : 'Oh! Look who decided to join us.', { mood: 'shock' });
      await say('you', 'Yeah. Sorry. I\'ll do them.', { mood: 'sad' });
      await say('mom', 'I\'m going to sit down before I faint. Gloves are under the sink.', { mood: 'happy' });
      go('ending', { id: 'latenever', stats: stats(), text: S.pathTime > 900 ? 'After ' + Math.round(S.pathTime / 60) + ' minutes of war, you put the phone down and did the dishes.\nMom almost fainted.' : 'You put the phone down and did the dishes.\nMom almost fainted.' });
    });
  }
  function stats() { return [['Texts sent', S.stats.textsSent || 0], ['Clips watched', S.stats.clipsWatched || 0], ['Passwords cracked', D.cracked], ['Video likes', Math.floor(D.likes)], ['Times Mom caught you', D.strikes]]; }
  function tick(g, rdt) {
    if (ended) return;
    S.pathTime += g; const t = S.pathTime, p = phoneState();
    for (const [et, id, fn] of EVENTS) if (t >= et && !S.fired['pp_' + id]) { S.fired['pp_' + id] = 1; fn(); }
    if (t > 300) $('#pDown').style.display = '';
    if (p.battery < 25 && !p.charging) $('#pCharge').style.display = ''; else $('#pCharge').style.display = 'none';
    // unkept promises
    if (D.promised && t - D.promised > 75) { D.promised = 0; anger(8, 'you said you were coming'); Phone.receive('mom', 'You said you were coming. That was a while ago.', { delay: 0.5 }); }
    // background anger drift: she gets madder every minute you ignore her
    D.anger = clamp(D.anger + g * 0.012, 0, 100); if (Math.random() < g) { S.mood = 100 - D.anger; renderMood(); }
    // posted video likes
    if (D.posted) {
      const rate = { pov: 1.25, dog: 0.62, dance: 0.35 }[D.posted];
      D.likes += g * rate * (1 + Math.sin(t / 30) * 0.3);
      const ms = [50, 100, 250, 500, 1000, 2000]; if (D.likes >= ms[D.milestone]) { Phone.receive('squad', `ur video has ${ms[D.milestone]} likes 👀`, { from: pick(['jayden', 'mia']), delay: 0 }); D.milestone++; }
    }
    // sneaking to the charger
    if (sneaking) { sneaking.t -= g; if (Math.floor(sneaking.t / 0.6) !== Math.floor((sneaking.t + g) / 0.6)) sfx('stepcarpet'); if (sneaking.t <= 0) { sneaking = null; p.charging = true; sfx('unlock'); sfx('haptic'); toast('🔌 Plugged in. Charging.', 'good'); } }
    // vacuum outside door
    if (vacT > 0) { vacT -= g; if (Math.floor(vacT / 3) !== Math.floor((vacT + g) / 3)) sfx('vacuum'); }
    // countdown texts
    if (countdown) { countdown.t += g; if (countdown.t > 6) { countdown.t = 0; countdown.n++; Phone.receive('mom', countdown.n < 10 ? String(countdown.n) : '10. Okay.', { delay: 0 }); if (countdown.n >= 10) countdown = null; } }
    // knocks
    if (knock) {
      knock.t -= g;
      if (knock.phase === 'steps' && knock.t <= 0) { knock.phase = 'open'; knock.t = 5; sfx('doorcreak'); door = 1;
        const caught = !hidden || sneaking;
        if (caught) { D.strikes++; stat('caughtOnPhone'); anger(12, 'caught on your phone');
          caption('mom', knock.final ? 'Okay. I\'m done asking.' : pick(['I SEE you on that phone.', 'Are you KIDDING me right now?', 'Put. It. Down.']), { where: 'your doorway', loud: true }); }
        else { anger(2); caption('mom', pick(['…Are you reading? Since when do you read?', 'Why is it so quiet in here.', 'Hm. I\'ll be back.']), { where: 'your doorway' }); }
        if (knock.final) { knock = null; after(2.5, confiscate); }
      } else if (knock.phase === 'open' && knock.t <= 0) { knock = null; door = 0; sfx('door'); after(0.4, () => { sfx('stepwood'); after(0.45, () => sfx('stepwood')); }); }
    }
    if (t >= TAKE_AT) confiscate();
    draw(t);
  }
  function draw(t) {
    const P = Paint, m = P.minuteNow();
    P.wall(c, 0, 0, 1280, 720, '#5d5a66');
    c.fillStyle = P.lin(c, 0, 0, 1280, 0, [[0, 'rgba(0,0,0,.45)'], [0.5, 'rgba(0,0,0,.1)'], [1, 'rgba(0,0,0,.4)']]); c.fillRect(0, 0, 1280, 720);
    // window light (fades as it gets late)
    P.sky(c, 150, 70, 220, 200, m); c.strokeStyle = '#e8e4dc'; c.lineWidth = 8; c.strokeRect(150, 70, 220, 200);
    // desk + monitor (left) with the charger
    c.fillStyle = '#3a2a1e'; c.fillRect(20, 380, 380, 20); c.fillRect(40, 400, 16, 200); c.fillRect(360, 400, 16, 200);
    c.fillStyle = '#0d0d10'; P.rr(c, 80, 250, 260, 150, 6); c.fill(); c.fillStyle = P.lin(c, 90, 260, 330, 390, [[0, '#2f6bff'], [1, '#6a3de0']]); c.fillRect(90, 260, 240, 116);
    const p = phoneState();
    c.strokeStyle = '#eee'; c.lineWidth = 3; c.beginPath(); c.moveTo(360, 378); c.bezierCurveTo(390, 420, p.charging ? 520 : 380, p.charging ? 600 : 440, p.charging ? 600 : 370, p.charging ? 700 : 380); c.stroke();
    // door (right)
    const dx = 960, dw = 220;
    c.fillStyle = '#e6dccb'; c.fillRect(dx - 14, 110, dw + 28, 500);
    if (door) { c.fillStyle = P.lin(c, dx, 0, dx + dw, 0, [[0, '#f3e2c4'], [1, '#c9a978']]); c.fillRect(dx, 124, dw, 486); c.fillStyle = '#14101a'; c.beginPath(); c.ellipse(dx + dw / 2, 250, 38, 48, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(dx + dw / 2 - 70, 610); c.quadraticCurveTo(dx + dw / 2 - 80, 320, dx + dw / 2, 300); c.quadraticCurveTo(dx + dw / 2 + 80, 320, dx + dw / 2 + 70, 610); c.fill(); }
    else { c.fillStyle = P.lin(c, dx, 0, dx + dw, 0, [[0, '#cfc6b8'], [1, '#a89e90']]); c.fillRect(dx, 124, dw, 486); c.strokeStyle = 'rgba(0,0,0,.15)'; c.lineWidth = 3; c.strokeRect(dx + 24, 150, dw - 48, 190); c.strokeRect(dx + 24, 370, dw - 48, 210); c.fillStyle = '#c9b27a'; c.beginPath(); c.arc(dx + 24, 380, 9, 0, 7); c.fill();
      c.fillStyle = `rgba(255,210,140,${0.55 + (knock && knock.phase === 'steps' ? Math.sin(G.time * 12) * 0.3 : 0)})`; c.fillRect(dx, 606, dw, 4);
      if (knock && knock.phase === 'steps') { c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(dx + 60, 606, 40, 4); c.fillRect(dx + 120, 606, 40, 4); } }
    // bed / blanket / knees at the bottom
    c.fillStyle = P.lin(c, 0, 560, 0, 720, [[0, '#6a7890'], [1, '#3a4658']]); c.beginPath(); c.moveTo(0, 600); c.quadraticCurveTo(300, 540, 640, 590); c.quadraticCurveTo(980, 540, 1280, 600); c.lineTo(1280, 720); c.lineTo(0, 720); c.fill();
    P.grain(c, 0, 540, 1280, 180, 0.12, 5);
    // hands holding the phone (or a book when hidden)
    if (hidden) { c.fillStyle = P.lin(c, 480, 460, 800, 700, [[0, '#8a2a2a'], [1, '#5a1a1a']]); P.rr(c, 470, 470, 340, 250, 8); c.fill(); c.fillStyle = '#f4efe4'; c.fillRect(640, 480, 6, 240); c.fillStyle = '#e8c54a'; c.font = '700 22px Georgia'; c.textAlign = 'center'; c.fillText('Reading Is Fun', 555, 540); }
    if (hidden) { P.hand(c, 440, 520, 1, '#e2b590', 0.9); P.hand(c, 840, 520, -1, '#e2b590', 0.9); }
    else { P.hand(c, 420, 540, 1, '#e2b590', 0.95); P.hand(c, 860, 540, -1, '#e2b590', 0.95); }
    // warm screen glow on your hands/blanket
    if (!hidden) P.glow(c, 640, 360, 460, 'rgba(140,120,255,.10)');
    if (sneaking) { c.fillStyle = '#000a'; c.fillRect(0, 0, 1280, 720); c.fillStyle = '#fff'; c.font = '700 28px system-ui'; c.textAlign = 'center'; c.fillText('tiptoeing to the charger… ' + Math.ceil(sneaking.t), 640, 360); }
    // status panel
    c.fillStyle = '#000b'; P.rr(c, 16, 16, 300, 96, 12); c.fill(); c.fillStyle = '#ddd'; c.font = '600 15px system-ui'; c.textAlign = 'left';
    c.fillText('Caught on phone: ' + D.strikes, 30, 42); c.fillText('Wi-Fi: ' + (p.wifiOn ? 'connected' : p.wifiDead ? 'GONE' : 'locked 🔒'), 30, 66);
    c.fillText(D.posted ? `Your video: ♥ ${Math.floor(D.likes)}` : D.dare ? 'Dare: 1000 likes (Camera app)' : 'Mom is downstairs', 30, 90);
    P.vignette(c, 1280, 720, 0.45);
  }
  function confiscate() {
    if (ended) return; ended = true;
    script(async () => {
      Music.stop(); sfx('door'); door = 1; setHidden(false);
      await wait(0.8);
      caption('mom', 'Give it.', { where: 'your doorway' });
      await wait(1.2);
      holder.style.transform = 'translateX(600px) rotate(20deg)'; sfx('swoosh');
      await wait(0.8); Phone.unmount();
      const mood = D.anger > 70 ? 'furious' : D.anger > 45 ? 'angry' : 'annoyed';
      await say('mom', 'Thirty minutes. I have been asking you for THIRTY minutes.', { mood });
      let id = 'busted', text;
      if (D.gma >= 4) { await say('mom', 'And your grandmother called me. Your GRANDMOTHER. To tell me to "go easy on you."', { mood: 'annoyed' }); await say('mom', 'She says you taught her to send pictures. She sent me eleven pictures of the cat.', { mood: 'sus' }); await say('mom', '…That was sweet of you. You\'re still doing the dishes.', { mood: 'neutral' }); id = 'grandma'; text = 'You helped Grandma send her very first photo.\nGrandma called Mom. Grandma outranks Mom. You get your phone back tomorrow.'; }
      else if (D.likes >= 1000) { await say('mom', 'And apparently you\'re famous now? Karen\'s daughter showed me your video. ' + Math.floor(D.likes).toLocaleString() + ' likes.', { mood: 'sus' }); await say('mom', '…It was funny. I\'m still furious. Both things are true.', { mood: 'annoyed' }); id = 'viral'; text = Math.floor(D.likes).toLocaleString() + ' likes. Mom is furious.\nShe also showed the video to three coworkers.'; }
      else if (D.cracked >= 2) { await say('mom', 'And HOW did you get on the Wi-Fi? Twice?!', { mood: 'shock' }); await say('you', 'Your passwords are kind of easy, Mom.', { mood: 'neutral' }); await say('mom', 'They are going to be forty random characters. Forever.', { mood: 'angry' }); id = 'hacker'; text = 'You cracked every Wi-Fi password she made.\nThe new one is 40 random characters, written on a sticky note inside Mom\'s shoe.'; }
      else { await say('mom', 'You can visit it on the weekend.', { mood }); text = D.strikes >= 3 ? `She caught you on the phone ${D.strikes} times. The phone lives in her purse now.` : 'She took the phone. You can visit it on weekends.'; }
      await say('mom', 'Now. The dishes. They\'ve been waiting even longer than I have.', { mood: 'annoyed' });
      go('ending', { id, text, stats: stats() });
    });
  }
  return { enter, exit };
})();
