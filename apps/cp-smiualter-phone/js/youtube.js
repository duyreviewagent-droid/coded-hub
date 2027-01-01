'use strict';
// Fake YouTube: every "video" is a procedural canvas animation with captions + sfx cues.
const VW = 640, VH = 360;
const V = {
  bg(c, a, b) { const g = c.createLinearGradient(0, 0, 0, VH); g.addColorStop(0, a); g.addColorStop(1, b || a); c.fillStyle = g; c.fillRect(0, 0, VW, VH); },
  txt(c, s, x, y, size = 40, col = '#fff', stroke = '#000', align = 'center') { c.font = `900 ${size}px system-ui`; c.textAlign = align; c.lineJoin = 'round'; if (stroke) { c.lineWidth = size / 6; c.strokeStyle = stroke; c.strokeText(s, x, y); } c.fillStyle = col; c.fillText(s, x, y); },
  circ(c, x, y, r, col) { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); },
  ell(c, x, y, rx, ry, col, rot = 0) { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, 7); c.fill(); },
  stick(c, x, y, s, t, col = '#fff', pose = 'walk') {
    c.strokeStyle = col; c.lineWidth = 4 * s; c.lineCap = 'round';
    const sw = pose === 'walk' ? Math.sin(t * 10) * 0.6 : pose === 'dance' ? Math.sin(t * 8) : 0;
    const arm = pose === 'dance' ? Math.sin(t * 8 + 1) * 1.2 : pose === 'cheer' ? -2.2 : sw;
    c.beginPath(); c.arc(x, y - 60 * s, 10 * s, 0, 7); c.stroke();
    c.beginPath(); c.moveTo(x, y - 50 * s); c.lineTo(x, y - 20 * s);
    c.moveTo(x, y - 20 * s); c.lineTo(x + Math.sin(sw) * 18 * s, y);
    c.moveTo(x, y - 20 * s); c.lineTo(x - Math.sin(sw) * 18 * s, y);
    c.moveTo(x, y - 44 * s); c.lineTo(x + Math.sin(arm) * 20 * s, y - 44 * s + Math.cos(arm) * 20 * s);
    c.moveTo(x, y - 44 * s); c.lineTo(x - Math.sin(arm) * 20 * s, y - 44 * s + Math.cos(-arm) * 20 * s);
    c.stroke();
  },
  cat(c, x, y, s, t, o = {}) {
    const col = o.col || '#f2a65a';
    c.save(); c.translate(x, y); c.scale(o.flip ? -s : s, s);
    c.strokeStyle = col; c.lineWidth = 8; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-40, -20); c.quadraticCurveTo(-70, -40 + Math.sin(t * 4) * 10, -60, -70); c.stroke();
    V.ell(c, -10, -25, 42, 24, col);
    c.fillStyle = col; for (const lx of [-35, -15, 10, 25]) c.fillRect(lx, -10, 9, 22);
    V.circ(c, 32, -48, 22, col);
    c.beginPath(); c.moveTo(18, -62); c.lineTo(20, -82); c.lineTo(32, -68); c.moveTo(40, -68); c.lineTo(50, -82); c.lineTo(50, -60); c.fill();
    const eye = o.shock ? 7 : 4;
    V.circ(c, 26, -50, eye, '#fff'); V.circ(c, 42, -50, eye, '#fff'); V.circ(c, 27, -50, eye * .5, '#111'); V.circ(c, 43, -50, eye * .5, '#111');
    V.circ(c, 35, -42, 3, '#e57');
    c.restore();
  },
  dog(c, x, y, s, t, o = {}) {
    c.save(); c.translate(x, y); c.scale(s, s);
    V.ell(c, 0, 0, 80, 70, '#c98a4a');
    V.ell(c, -70, -20, 22, 45, '#8a5a2a', 0.3); V.ell(c, 70, -20, 22, 45, '#8a5a2a', -0.3);
    V.ell(c, 0, 30, 40, 28, '#f2d2a8');
    if (o.pucker) { c.strokeStyle = '#111'; c.lineWidth = 5; c.beginPath(); c.moveTo(-40, -15); c.lineTo(-22, -8); c.lineTo(-40, -1); c.moveTo(40, -15); c.lineTo(22, -8); c.lineTo(40, -1); c.stroke(); V.circ(c, 0, 45, 6, '#5a1a1a'); }
    else { V.circ(c, -28, -10, 9, '#111'); V.circ(c, 28, -10, 9, '#111'); V.circ(c, -25, -13, 3, '#fff'); V.circ(c, 31, -13, 3, '#fff'); }
    V.ell(c, 0, 18, 13, 9, '#111');
    c.restore();
  },
};
const VIDEOS = [
  { id: 'cat', title: 'Cat vs. Cucumber (GONE WRONG) 😱', ch: 'PawsomeClips', chc: '#f2a65a', views: '14M', ago: '2 years ago', dur: 30, tag: 'Animals',
    caps: [[1, 'mittens is just vibing'], [7, 'wait for it...'], [12.6, '💀💀💀'], [17, 'SLOW-MO REPLAY'], [27, 'she is okay btw']],
    sfx: [[12.8, 'meow'], [12.9, 'boing'], [21.5, 'meow']],
    draw(c, t) {
      V.bg(c, '#f7e6c4', '#e0c79a'); c.fillStyle = '#b98a5a'; c.fillRect(0, 280, VW, 80);
      c.fillStyle = '#9ad'; c.fillRect(420, 250, 60, 30); // bowl
      const slow = t > 17 && t < 26; const tt = slow ? 12 + (t - 17) * 0.2 : t;
      const cx = 380, jump = tt > 12.8 ? Math.max(0, Math.sin(Math.min(1, (tt - 12.8) / 1.0) * Math.PI)) * 200 : 0;
      const shock = tt > 12.6 && tt < 14.5;
      V.cat(c, cx, 280 - jump, 1.2, tt, { shock });
      const ckx = tt < 8 ? -100 : Math.min(250, -100 + (tt - 8) * 120);
      V.ell(c, ckx, 270, 45, 12, '#2e8b3a', 0.05); V.ell(c, ckx + 30, 268, 6, 5, '#7c7');
      if (slow) { V.txt(c, 'SLOW-MO', 320, 60, 44, '#ff0'); c.fillStyle = '#0003'; c.fillRect(0, 0, VW, VH); }
      if (shock) V.txt(c, '!!!', cx + 40, 150 - jump, 60, '#f33');
    } },
  { id: 'gdhard', title: 'I Beat The HARDEST Level (Not Clickbait) (Clickbait)', ch: 'CubeGod99', chc: '#7dff5a', views: '3.1M', ago: '4 months ago', dur: 40, tag: 'Gaming',
    caps: [[1, 'ok this is attempt 9,812'], [10, 'the hard part is coming up'], [22, 'OMG OMG OMG'], [33, 'NOOOOOOOO'], [36, 'part 2 tomorrow maybe']],
    sfx: [[33.2, 'die']],
    draw(c, t) {
      V.bg(c, '#8b1a8b', '#2a0a4a'); const cam = t * 260;
      c.fillStyle = '#0006'; c.fillRect(0, 290, VW, 70); c.fillStyle = '#fff'; c.fillRect(0, 290, VW, 2);
      const alive = t < 33.2;
      for (let i = 0; i < 90; i++) { const x = 400 + i * 110 - cam; if (x < -40 || x > VW + 40) continue; c.fillStyle = '#000'; c.beginPath(); c.moveTo(x, 290); c.lineTo(x + 15, 262); c.lineTo(x + 30, 290); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke(); }
      const ph = ((cam - 400 + 60) % 110 + 110) % 110; const jy = ph < 80 ? Math.sin(ph / 80 * Math.PI) * 70 : 0;
      if (alive) { c.save(); c.translate(150, 272 - jy); c.rotate(ph / 80 * Math.PI); c.fillStyle = '#7dff5a'; c.fillRect(-16, -16, 32, 32); c.strokeStyle = '#000'; c.lineWidth = 3; c.strokeRect(-16, -16, 32, 32); c.restore(); }
      else for (let i = 0; i < 18; i++) { const a = i * 0.35, r = (t - 33.2) * 200; c.fillStyle = '#7dff5a'; c.fillRect(150 + Math.cos(a) * r, 272 - Math.sin(a) * r * 0.7 + (t - 33.2) ** 2 * 90, 7, 7); }
      const pct = Math.min(99, Math.floor(t / 33.2 * 99)); V.txt(c, pct + '%', 320, 40, 30);
      if (t > 22 && t < 33) { c.fillStyle = '#000'; c.fillRect(470, 200, 150, 110); c.fillStyle = '#fc9'; c.fillRect(480, 210, 130, 100); V.txt(c, t % 1 < .5 ? '😳' : '😱', 545, 280, 60, '#fff', null); }
    } },
  { id: 'rain', title: '10 Hours of Rain Sounds (but it\'s 40 seconds)', ch: 'SleepyTime', chc: '#5a7bd5', views: '88M', ago: '6 years ago', dur: 40, tag: 'Music',
    caps: [[2, '[gentle rain]'], [15, '[more rain]'], [30, '[rain intensifies]']], sfx: [[0.2, 'rain'], [4, 'rain'], [8, 'rain'], [12, 'rain'], [16, 'rain'], [20, 'rain'], [24, 'rain'], [28, 'rain'], [32, 'rain'], [36, 'rain']],
    draw(c, t) {
      V.bg(c, '#1d2b40', '#0b1220');
      c.fillStyle = '#2a3a55'; c.fillRect(120, 40, 400, 260); c.strokeStyle = '#6a4a2a'; c.lineWidth = 14; c.strokeRect(120, 40, 400, 260); c.beginPath(); c.moveTo(320, 40); c.lineTo(320, 300); c.moveTo(120, 170); c.lineTo(520, 170); c.stroke();
      c.strokeStyle = '#9bd3ff66'; c.lineWidth = 2;
      for (let i = 0; i < 120; i++) { const x = (i * 53.3) % VW, y = ((i * 97 + t * 500) % (VH + 40)) - 20; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 3, y + 14); c.stroke(); }
      for (let i = 0; i < 14; i++) { const x = 140 + (i * 83) % 360, y = 60 + ((i * 41 + t * 20 * (1 + i % 3)) % 230); V.ell(c, x, y, 3, 5, '#bfe4ff88'); }
    } },
  { id: 'slime', title: 'Satisfying Slime Compilation #47 (ASMR no talking)', ch: 'GooGlobal', chc: '#ff6ec7', views: '9.4M', ago: '1 year ago', dur: 36, tag: 'Comedy',
    caps: [[3, '✨ crunchy ✨'], [14, '✨ glossy ✨'], [26, '✨ why is it screaming ✨']], sfx: [[5, 'crunch'], [10, 'pop'], [16, 'squirt'], [22, 'pop'], [27, 'boing'], [31, 'crunch']],
    draw(c, t) {
      V.bg(c, '#fbe3f3', '#f5c6e6');
      const seg = Math.floor(t / 12), cols = [['#7df9ff', '#29c4d6'], ['#ff8ae2', '#d63aa9'], ['#c8ff6e', '#8ad61f']][seg % 3];
      const k = (t % 12) / 12, press = Math.max(0, Math.sin(t * 2.2));
      c.fillStyle = cols[0]; c.beginPath();
      for (let a = 0; a <= 6.3; a += 0.2) { const r = 110 + Math.sin(a * 3 + t * 2) * 12 + press * 30 * Math.cos(a * 2); const x = 320 + Math.cos(a) * r * (1 + press * .25), y = 220 + Math.sin(a) * r * (0.55 - press * .15); a ? c.lineTo(x, y) : c.moveTo(x, y); }
      c.fill(); V.ell(c, 280, 190, 40, 14, '#ffffff88', -0.2);
      V.ell(c, 320 + Math.sin(t) * 40, 120 + press * 70, 50, 34, '#f1c7a5'); for (let i = 0; i < 4; i++) V.ell(c, 285 + i * 24 + Math.sin(t) * 40, 150 + press * 70, 11, 18, '#f1c7a5');
      if (seg === 2) { V.circ(c, 300, 225, 8, '#111'); V.circ(c, 350, 225, 8, '#111'); V.ell(c, 325, 260, 16, 10 + Math.abs(Math.sin(t * 9)) * 8, '#5a1a1a'); }
    } },
  { id: 'cake', title: 'Minecraft But Every Block Is Cake 🍰', ch: 'BlockyBoi', chc: '#6ab04c', views: '22M', ago: '3 weeks ago', dur: 38, tag: 'Gaming',
    caps: [[1, 'guys every block is cake'], [9, 'im gonna eat the whole world'], [20, 'my stomach hurts'], [31, 'I ATE THE BEDROCK']], sfx: [[6, 'crunch'], [12, 'crunch'], [18, 'crunch'], [25, 'crunch'], [31, 'bad']],
    draw(c, t) {
      V.bg(c, '#8fd3ff', '#cdeeff'); const cam = t * 30;
      for (let i = -1; i < 18; i++) for (let j = 0; j < 4; j++) {
        const x = i * 40 - (cam % 40), bx = Math.floor(cam / 40) + i; const h = 5 + Math.round(Math.sin(bx * .5) * 1.5);
        const eaten = (bx * 7 + j) % 11 === 0 && t > 6;
        if (eaten) continue;
        const y = VH - (h - j) * 40; c.fillStyle = j === 0 ? '#fff4f8' : j === 1 ? '#ff9ec4' : '#c98a5a'; c.fillRect(x, y, 40, 40);
        c.fillStyle = '#e04a7a'; if (j === 0) for (let k = 0; k < 3; k++) c.fillRect(x + 6 + k * 12, y + 4, 5, 5);
        c.strokeStyle = '#0002'; c.strokeRect(x, y, 40, 40);
      }
      c.fillStyle = '#3aa0ff'; c.fillRect(300, 130, 24, 36); c.fillStyle = '#e9bf98'; c.fillRect(298, 104, 28, 28); c.fillStyle = '#4a2a1a'; c.fillRect(298, 104, 28, 8); c.fillStyle = '#2a2a6a'; c.fillRect(300, 166, 10, 30 + Math.sin(t * 10) * 3); c.fillRect(314, 166, 10, 30 - Math.sin(t * 10) * 3);
      if (t > 20) { c.fillStyle = '#3aa0ff'; c.fillRect(296, 130, 32 + (t - 20), 36); }
    } },
  { id: 'box', title: 'Unboxing a Box (There Was Another Box Inside)', ch: 'UnboxTherapy2', chc: '#e0a14a', views: '1.2M', ago: '5 days ago', dur: 36, tag: 'Comedy',
    caps: [[1, 'today we are unboxing: a box'], [8, 'another box...'], [16, 'ANOTHER BOX'], [26, 'what is this'], [31, 'a note??']], sfx: [[7, 'swoosh'], [15, 'swoosh'], [23, 'swoosh'], [29, 'pop']],
    draw(c, t) {
      V.bg(c, '#eee', '#ccc'); c.fillStyle = '#bba'; c.fillRect(0, 300, VW, 60);
      const n = Math.min(3, Math.floor(t / 7.5)), s = [1, 0.7, 0.45, 0.25][n];
      const open = (t % 7.5) / 7.5;
      c.fillStyle = '#c9954a'; c.fillRect(320 - 150 * s, 300 - 200 * s, 300 * s, 200 * s);
      c.fillStyle = '#b07a35'; c.save(); c.translate(320 - 150 * s, 300 - 200 * s); c.rotate(-open * 2); c.fillRect(0, -10 * s, 150 * s, 10 * s); c.restore();
      c.save(); c.translate(320 + 150 * s, 300 - 200 * s); c.rotate(open * 2); c.fillRect(-150 * s, -10 * s, 150 * s, 10 * s); c.restore();
      c.fillStyle = '#a8712c'; c.fillRect(318, 300 - 200 * s, 4, 200 * s);
      if (t > 29) { c.fillStyle = '#fff'; c.save(); c.translate(320, 190); c.rotate(-0.08); c.fillRect(-120, -60, 240, 120); V.txt(c, 'do the dishes', 0, 0, 26, '#c33', null); V.txt(c, '— mom', 60, 38, 18, '#555', null); c.restore(); }
      c.fillStyle = '#f1c7a5'; V.ell(c, 120 + Math.sin(t * 2) * 10, 330, 40, 20, '#f1c7a5'); V.ell(c, 520 - Math.sin(t * 2) * 10, 330, 40, 20, '#f1c7a5');
    } },
  { id: 'lofi', title: 'lofi beats to not do the dishes to 🎧', ch: 'ChillHop Cat', chc: '#9b6bd5', views: '41M', ago: 'LIVE', dur: 60, tag: 'Music', music: 'lofi',
    caps: [[5, 'chat: who else is avoiding chores rn'], [25, 'chat: my mom just got home 💀'], [45, 'chat: brb']],
    draw(c, t) {
      V.bg(c, '#2a1f4a', '#4a2f5a');
      c.fillStyle = '#1c1636'; c.fillRect(360, 30, 240, 200); c.fillStyle = '#ffb56b'; V.circ(c, 540, 80, 26, '#ffd9a0');
      c.strokeStyle = '#9bd3ff44'; c.lineWidth = 1.5; for (let i = 0; i < 40; i++) { const x = 360 + (i * 37) % 240, y = 30 + ((i * 71 + t * 90) % 200); c.beginPath(); c.moveTo(x, y); c.lineTo(x - 2, y + 9); c.stroke(); }
      c.strokeStyle = '#6a4a3a'; c.lineWidth = 10; c.strokeRect(360, 30, 240, 200);
      c.fillStyle = '#5a3a2a'; c.fillRect(0, 280, VW, 80);
      c.fillStyle = '#e9bf98'; V.circ(c, 200, 190 + Math.sin(t * 2.6) * 3, 36, '#e9bf98');
      c.fillStyle = '#2a1a4a'; c.beginPath(); c.arc(200, 180 + Math.sin(t * 2.6) * 3, 40, Math.PI, 0); c.fill();
      c.strokeStyle = '#ff6ec7'; c.lineWidth = 8; c.beginPath(); c.arc(200, 190 + Math.sin(t * 2.6) * 3, 44, Math.PI * 1.05, -0.05 * Math.PI); c.stroke();
      c.fillStyle = '#e05a8a'; c.fillRect(150, 226, 100, 60);
      c.fillStyle = '#fff8'; c.fillRect(260, 250, 60, 36); V.circ(c, 330, 262, 10, '#ffffff55');
      c.fillStyle = '#fff'; c.font = '14px system-ui'; c.textAlign = 'left'; c.fillText('● LIVE  12,408 watching', 16, 26);
    } },
  { id: 'moms', title: 'Top 5 Moms Who Came Home EARLY (Scary) 😨', ch: 'Mystery Mike', chc: '#555', views: '6.6M', ago: '11 months ago', dur: 36, tag: 'Comedy',
    caps: [[1, 'number 5...'], [8, 'number 4...'], [15, 'number 3...'], [22, 'number 2...'], [29, 'number 1 will shock you...'], [34, 'wait is that YOUR door?']],
    sfx: [[34, 'knock']],
    draw(c, t) {
      V.bg(c, '#101014', '#000'); const n = Math.min(5, Math.floor(t / 7));
      c.fillStyle = '#3a2a1a'; c.fillRect(250, 60, 140, 250); c.fillStyle = '#c9a24a'; V.circ(c, 370, 190, 8, '#c9a24a');
      const open = (t % 7) / 7; c.fillStyle = '#ffe9a8'; c.fillRect(250, 60, 140 * open * 0.5, 250);
      if (open > 0.3) { c.fillStyle = '#000'; V.circ(c, 280, 130, 18, '#000'); c.fillRect(266, 148, 28, 70); }
      V.txt(c, '#' + (5 - Math.min(4, n)), 100, 200, 90, '#f33');
      if (t > 33) { c.fillStyle = '#f002'; c.fillRect(0, 0, VW, VH); }
    } },
  { id: 'lemon', title: 'Dog Tries Lemon For The First Time 🍋', ch: 'Biscuit & Friends', chc: '#c98a4a', views: '31M', ago: '3 years ago', dur: 28, tag: 'Animals',
    caps: [[2, 'he\'s never had lemon before'], [9, '*sniff sniff*'], [13, '...'], [15, 'BETRAYAL'], [24, 'he wants more??']], sfx: [[14.5, 'whine'], [22, 'bark']],
    draw(c, t) {
      V.bg(c, '#dff5d0', '#b8e0a0');
      const pucker = t > 14.5 && t < 22; const sh = pucker ? Math.sin(t * 40) * 6 : 0;
      V.dog(c, 300 + sh, 210, 1.1, t, { pucker });
      const lx = t < 9 ? 600 - t * 20 : t < 14 ? 420 : 520; V.ell(c, lx, 290, 34, 24, '#ffe23a'); V.ell(c, lx + 30, 288, 6, 4, '#c9b21a');
      if (pucker) V.txt(c, 'O_O', 300, 70, 50, '#fff');
    } },
  { id: 'speedrun', title: 'Speedrunning Chores (any%) *WORLD RECORD*', ch: 'FastBoi', chc: '#ff4a4a', views: '870K', ago: '2 weeks ago', dur: 34, tag: 'Gaming',
    caps: [[1, 'any% chores, no glitches'], [6, 'dishes: frame perfect'], [14, 'laundry skip!!'], [22, 'trash clip'], [30, 'WR!!! mom still said redo it']],
    sfx: [[6, 'clank'], [8, 'clank'], [14, 'fold'], [22, 'thud'], [30, 'win']],
    draw(c, t) {
      V.bg(c, '#f5f0e6', '#e0d8c8'); c.fillStyle = '#aaa'; c.fillRect(0, 300, VW, 60);
      const st = [[80, 'SINK'], [320, 'LAUNDRY'], [560, 'TRASH']]; st.forEach(([x, n]) => { c.fillStyle = '#6a8ab5'; c.fillRect(x - 50, 200, 100, 100); V.txt(c, n, x, 190, 18, '#333', null); });
      const px = 80 + ((Math.sin(t * 1.4) + 1) / 2) * 480; V.stick(c, px, 300, 1.4, t * 3, '#222', 'walk');
      c.strokeStyle = '#2226'; c.lineWidth = 3; for (let i = 1; i < 5; i++) { c.beginPath(); c.moveTo(px - i * 18, 250); c.lineTo(px - i * 18 - 20, 250); c.stroke(); }
      c.fillStyle = '#000c'; c.fillRect(440, 14, 186, 44); c.fillStyle = '#7dff5a'; c.font = '700 28px ui-monospace,monospace'; c.textAlign = 'left'; c.fillText('0:' + String(Math.floor(t)).padStart(2, '0') + '.' + String(Math.floor(t * 100) % 100).padStart(2, '0'), 456, 46);
    } },
  { id: 'fruit', title: 'Ranking Every Fruit (Tier List) 🍎🍌🍇', ch: 'TierTalk', chc: '#3ab0a0', views: '2.2M', ago: '8 months ago', dur: 36, tag: 'Comedy',
    caps: [[2, 'mango: S tier obviously'], [9, 'banana: B, bruises too easy'], [16, 'grapes: A'], [23, 'cucumber: technically a fruit. F.'], [30, 'tomato: I refuse']],
    sfx: [[2, 'place'], [9, 'place'], [16, 'place'], [23, 'bad'], [30, 'pop']],
    draw(c, t) {
      V.bg(c, '#222', '#111');
      const tiers = [['S', '#ff7f7f'], ['A', '#ffbf7f'], ['B', '#ffdf7f'], ['C', '#bfff7f'], ['F', '#7fbfff']];
      tiers.forEach(([n, col], i) => { c.fillStyle = col; c.fillRect(20, 20 + i * 64, 70, 60); V.txt(c, n, 55, 64 + i * 64, 34, '#222', null); c.fillStyle = '#333'; c.fillRect(94, 20 + i * 64, 526, 60); });
      const items = [[2, 0, '#ffb13a'], [9, 2, '#ffe23a'], [16, 1, '#8a3ab0'], [23, 4, '#2e8b3a'], [30, 3, '#e33']];
      items.forEach(([at, tier, col], i) => { if (t < at) return; const k = Math.min(1, (t - at) / 0.6); const x = lerp(320, 130 + i * 70, k), y = lerp(-40, 50 + tier * 64, k); V.circ(c, x, y, 24, col); });
    } },
  { id: 'spag', title: 'I Built a Gaming PC Out of Spaghetti 🍝 (it works??)', ch: 'TechTommy', chc: '#e8c547', views: '5.5M', ago: '1 month ago', dur: 34, tag: 'Gaming',
    caps: [[1, 'step 1: boil 400 noodles'], [10, 'step 2: noodle motherboard'], [20, 'step 3: turn it on'], [24, 'IT BOOTED'], [29, 'it smells like marinara']], sfx: [[20, 'zip'], [24, 'win']],
    draw(c, t) {
      V.bg(c, '#fff7e6', '#f0e0c0');
      c.strokeStyle = '#f0c040'; c.lineWidth = 4;
      const n = Math.min(60, t * 3);
      for (let i = 0; i < n; i++) { c.beginPath(); const y = 80 + (i * 7) % 220; c.moveTo(220, y); c.bezierCurveTo(300, y + Math.sin(i) * 30, 340, y - Math.cos(i) * 30, 420, y); c.stroke(); }
      c.strokeStyle = '#c0301a'; c.lineWidth = 6; c.strokeRect(210, 70, 220, 240);
      if (t > 24) { c.fillStyle = t % 0.4 < 0.2 ? '#3f6' : '#0f3'; V.circ(c, 400, 290, 8, c.fillStyle); for (let i = 0; i < 6; i++) V.ell(c, 320 + Math.sin(t * 3 + i) * 80, 60 - ((t * 40 + i * 20) % 60), 8, 4, '#fff8'); }
    } },
];
const ADS = [
  { title: 'CRUNCHO — the cereal that yells back', dur: 14, draw(c, t) { V.bg(c, '#ffcc00', '#ff8800'); const s = 1 + Math.sin(t * 6) * 0.05; c.save(); c.translate(320, 180); c.scale(s, s); c.fillStyle = '#d62'; c.fillRect(-80, -110, 160, 220); V.txt(c, 'CRUNCHO', 0, -40, 34, '#fff'); V.txt(c, t % 1 < 0.5 ? 'AAAA!' : 'CRUNCH!', 0, 30, 30, '#ff0'); c.restore(); V.txt(c, 'Part of a balanced breakfast*', 320, 340, 16, '#fff', null); } },
  { title: 'Dish-O-Matic 3000 — never wash again', dur: 14, draw(c, t) { V.bg(c, '#dff', '#9cc'); c.fillStyle = '#bbb'; c.fillRect(220, 90, 200, 200); c.fillStyle = '#333'; c.fillRect(240, 110, 160, 110); for (let i = 0; i < 5; i++) V.circ(c, 260 + i * 30, 160 + Math.sin(t * 10 + i) * 20, 10, '#fff'); V.txt(c, 'DISH-O-MATIC 3000', 320, 60, 30, '#036'); V.txt(c, 'Ask your parents!', 320, 330, 22, '#036', null); } },
  { title: 'Raid: Shadow Snacks — play free now', dur: 14, draw(c, t) { V.bg(c, '#2a0a3a', '#000'); V.txt(c, 'LEVEL 1 → LEVEL 9999', 320, 90, 30, '#fc0'); for (let i = 0; i < 6; i++) V.stick(c, 120 + i * 80, 280, 1.2, t + i, pick(['#f55', '#5f5', '#55f', '#ff5']), 'dance'); V.txt(c, 'PLAY FREE*', 320, 330, 28, '#fff'); } },
];
const COMMENTS_GENERIC = [
  ['@dishdodger', 'who else is watching this instead of doing chores', '12K'], ['@xX_gamer_Xx', 'first', '3'], ['@momof3', 'my kid watches this instead of doing dishes', '8.1K'],
  ['@randomguy22', 'the algorithm brought me here at 3am', '2.4K'], ['@legitreviewer', 'this changed my life', '901'], ['@notabot', 'nice video! check my channel', '0'],
  ['@sleepyhead', 'pov: you said you\'d do it in 5 minutes', '5.6K'], ['@bigfan', 'bro uploaded and dipped', '1.1K'], ['@commenter', 'I\'m not crying you are', '44'],
];

// ---------- your channel: videos you make out of videos you watched ----------
function ytData() { S.yt = S.yt || { channel: null, color: '#2e8b57', watched: [], uploads: [], subs: 0 }; return S.yt; }
const USER_COMMENTS = [
  ['@realfan22', 'bro your reactions are so real 😭', 0], ['@quietlurker', '{ch} deserves more subs fr', 0], ['@dishdodger', 'watching this instead of chores again', 0],
  ['@mom_of_{ch}', 'Did you do the dishes before you made this?', 0], ['@crit_ic', 'mid tbh. still watched it twice', 0], ['@firstlol', 'first!!', 0], ['@editguy', 'the editing at 0:14 🔥', 0],
];
function makeUserVideo(u) {
  const srcs = u.src.map(id => VIDEOS.find(v => v.id === id)).filter(Boolean);
  const main = srcs[0] || VIDEOS[0];
  const dur = u.style === 'remix' ? Math.min(40, srcs.reduce((a, v) => a + 8, 0) + 8) : Math.min(main.dur, 36);
  const face = document.createElement('canvas'); face.width = face.height = 100;
  return {
    id: u.id, mine: true, title: u.title, ch: ytData().channel, chc: ytData().color, tag: 'Mine', dur,
    get views() { return fmtViews(u.views); }, get ago() { return agoStr(u.at); },
    caps: u.style === 'commentary' ? u.lines.map((l, i) => [2 + i * (dur / Math.max(1, u.lines.length)), l]) : (u.style === 'reaction' ? [[1, 'hey guys it\'s ' + ytData().channel + ' and today we\'re watching ' + main.title.slice(0, 30)]] : []),
    sfx: main.sfx ? main.sfx.filter(x => x[0] < dur) : [],
    draw(c, t) {
      if (u.style === 'remix') {
        const seg = Math.floor(t / 8), v = srcs[seg % srcs.length] || main, lt = (t % 8) + v.dur * 0.3;
        v.draw(c, Math.min(v.dur - .01, lt));
        if (t % 8 < 0.25) { c.fillStyle = 'rgba(255,255,255,.8)'; c.fillRect(0, 0, VW, VH); for (let i = 0; i < 12; i++) { c.fillStyle = `hsla(${i * 30},90%,60%,.5)`; c.fillRect(0, Math.random() * VH, VW, 6); } }
        V.txt(c, u.title.toUpperCase().slice(0, 28), VW / 2, 50, 32, '#ffe23a');
      } else {
        // source video shrunk into the frame, you in a face-cam box
        c.fillStyle = '#111'; c.fillRect(0, 0, VW, VH);
        c.save(); c.translate(u.style === 'reaction' ? 20 : 0, u.style === 'reaction' ? 20 : 0); const k = u.style === 'reaction' ? 0.72 : 1; c.scale(k, k);
        main.draw(c, Math.min(main.dur - .01, t)); c.restore();
        if (u.style === 'reaction') {
          const cap = (main.caps || []).filter(x => x[0] <= t).pop();
          const hype = cap && t - cap[0] < 2.5;
          const mood = hype ? (/!|💀|NO|SLOW|OMG|BETRAYAL|!!!/i.test(cap[1]) ? 'shock' : 'happy') : (Math.sin(t) > 0.6 ? 'happy' : 'neutral');
          const fx = face.getContext('2d'); fx.clearRect(0, 0, 100, 100); drawFace(fx, 'you', mood, 100);
          c.save(); c.shadowBlur = 16; c.shadowColor = '#000'; c.drawImage(face, 470, 190 + (hype ? Math.sin(t * 30) * 3 : 0), 160, 160); c.restore();
          c.strokeStyle = ytData().color; c.lineWidth = 4; c.strokeRect(470, 190, 160, 160);
          c.fillStyle = '#e33'; c.beginPath(); c.arc(484, 204, 5, 0, 7); c.fill();
          c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(470, 330, 160, 20); c.fillStyle = '#fff'; c.font = '700 12px system-ui'; c.textAlign = 'center'; c.fillText(ytData().channel, 550, 344);
        } else {
          c.fillStyle = 'rgba(0,0,0,.65)'; c.fillRect(0, 290, VW, 50); c.fillStyle = ytData().color; c.fillRect(0, 290, 8, 50);
          c.fillStyle = '#fff'; c.font = '800 16px system-ui'; c.textAlign = 'left'; c.fillText(ytData().channel + ' — commentary', 20, 312);
        }
        c.fillStyle = 'rgba(255,255,255,.6)'; c.font = '700 13px system-ui'; c.textAlign = 'left'; c.fillText('▶ ' + ytData().channel, 12, 22);
      }
    },
    comments: null, _u: u,
  };
}
function fmtViews(n) { n = Math.floor(n); return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.floor(n / 1e3) + 'K' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n); }
function agoStr(at) { const m = Math.max(0, Math.floor(((S ? S.pcTime + S.pathTime : 0) - at) / 60)); return m < 1 ? 'just now' : m + ' minute' + (m > 1 ? 's' : '') + ' ago'; }
function userVideos() { return ytData().uploads.map(makeUserVideo).reverse(); }
// uploads keep gaining views in the background, wherever you are in the game
onUpdateGlobal(g => { if (!S || !S.yt) return; for (const u of S.yt.uploads) { const age = (S.pcTime + S.pathTime) - u.at; u.views += g * u.rate * (1 + Math.min(4, age / 120)); if (u.views > u.nextSub) { S.yt.subs++; u.nextSub += randi(40, 160); } } });

const YT = (() => {
  let root = null, view = 'home', cur = null, playT = 0, playing = true, ad = null, adT = 0, cv = null, ctx = null, upnext = null, chip = 'All', q = '';
  let fired = {}, unsub = [], liked = {}, subbed = {};
  function mount(container) {
    root = container; unsub.push(onUpdate((g, rdt) => tick(rdt)));
    render();
  }
  function unmount() { unsub.forEach(f => f()); unsub = []; stopVideoMusic(); if (root) root.innerHTML = ''; root = null; cv = null; }
  function stopVideoMusic() { if (Music.playing && Music.playing.yt) Music.stop(); }
  function thumb(v, w, h) {
    const c = el('canvas', { width: VW, height: VH }); const x = c.getContext('2d');
    try { v.draw(x, v.dur * 0.42); } catch (e) {}
    x.fillStyle = '#0003'; x.fillRect(0, 0, VW, VH);
    const words = v.title.split(' ').slice(0, 3).join(' ').replace(/[()]/g, '').toUpperCase();
    V.txt(x, words, VW / 2, VH - 40, 50, '#ffe23a');
    return c;
  }
  function header() {
    const inp = el('input', { placeholder: 'Search', value: q });
    const doSearch = () => { q = inp.value.trim(); view = 'home'; render(); };
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') doSearch(); });
    return el('div', { class: 'yt-h' },
      el('div', { class: 'yt-logo', onclick: () => { q = ''; view = 'home'; stopVideoMusic(); render(); } }, el('i'), 'YouTube'),
      el('div', { class: 'yt-search' }, inp, el('button', { onclick: doSearch, text: '🔍' })),
      el('button', { class: 'yt-btn', text: '🎥 Create', onclick: () => { sfx('click'); view = ytData().channel ? 'studio' : 'setup'; stopVideoMusic(); render(); } }),
      el('div', { class: 'yt-av', style: { background: ytData().color, cursor: 'pointer' }, text: (ytData().channel || 'Y')[0].toUpperCase(), onclick: () => { if (ytData().channel) { view = 'channel'; stopVideoMusic(); render(); } } }));
  }
  function render() {
    if (!root) return;
    root.innerHTML = '';
    const yt = el('div', { class: 'yt' }, header());
    const main = el('div', { class: 'yt-main' });
    yt.append(main); root.append(yt);
    if (view === 'setup') return setupView(main);
    if (view === 'studio') return studioView(main);
    if (view === 'channel') return channelView(main);
    if (view === 'home') {
      const chips = el('div', { class: 'yt-chips' });
      for (const c of ['All', 'Gaming', 'Music', 'Animals', 'Comedy'].concat(ytData().uploads.length ? ['Mine'] : [])) chips.append(el('div', { class: 'yt-chip' + (chip === c ? ' on' : ''), text: c, onclick: () => { chip = c; render(); } }));
      main.append(chips);
      const ALL = userVideos().concat(VIDEOS);
      let list = ALL.filter(v => chip === 'All' || v.tag === chip);
      if (q) list = ALL.filter(v => (v.title + ' ' + v.ch).toLowerCase().includes(q.toLowerCase()));
      if (!list.length) { main.append(el('div', { style: { padding: '60px', textAlign: 'center', color: '#aaa', fontSize: '18px' } }, `No results for "${q}".`, el('br'), el('small', { text: 'Try searching something else. Or, like, doing the dishes.' }))); return; }
      const grid = el('div', { class: 'yt-grid' });
      for (const v of list) {
        grid.append(el('div', { class: 'yt-card', onclick: () => open(v) },
          el('div', { class: 'yt-dur' }, thumb(v), el('span', { text: v.ago === 'LIVE' ? 'LIVE' : fmtTime(v.dur) }), v.mine ? el('b', { class: 'yt-new', text: 'YOURS' }) : null),
          el('div', { class: 'yt-meta' }, el('div', { class: 'yt-ch', style: { background: v.chc }, text: v.ch[0] }),
            el('div', {}, el('div', { class: 'yt-tt', text: v.title }), el('div', { class: 'yt-sub', text: `${v.ch} · ${v.views} views · ${v.ago}` })))));
      }
      main.append(grid);
    } else {
      const v = cur;
      const wrap = el('div', { class: 'yt-watch' });
      const left = el('div', { class: 'yt-left' });
      cv = el('canvas', { width: VW, height: VH }); ctx = cv.getContext('2d');
      const player = el('div', { class: 'yt-player' }, cv);
      player.addEventListener('click', e => { if (e.target.closest('.yt-ad')) return; if (upnext) return; playing = !playing; sfx('click'); if (v.music) playing ? Music.resume() : Music.suspend(); });
      left.append(player);
      const likeBtn = el('button', { class: 'yt-btn' + (liked[v.id] ? ' on' : ''), text: '👍 ' + (liked[v.id] ? 'Liked' : 'Like'), onclick: () => { liked[v.id] = !liked[v.id]; sfx('pop'); render(); } });
      const subBtn = el('button', { class: 'yt-subbtn' + (subbed[v.ch] ? ' on' : ''), text: subbed[v.ch] ? 'Subscribed' : 'Subscribe', onclick: () => { subbed[v.ch] = !subbed[v.ch]; sfx('ding'); render(); } });
      left.append(el('div', { class: 'yt-title', text: v.title }),
        el('div', { class: 'yt-row' }, el('div', { class: 'yt-ch', style: { background: v.chc, width: '38px', height: '38px' }, text: v.ch[0] }),
          el('div', {}, el('div', { style: { fontWeight: 700 }, text: v.ch }), el('div', { class: 'yt-sub', text: (subbed[v.ch] ? '1 new subscriber (you)' : 'Lots of subscribers') })), subBtn,
          el('div', { style: { marginLeft: 'auto', display: 'flex', gap: '8px' } }, likeBtn, el('button', { class: 'yt-btn', text: '👎' }), el('button', { class: 'yt-btn', text: '↗ Share' }))),
        el('div', { class: 'yt-desc', text: `${v.views} views  ${v.ago}\nDon't forget to like and subscribe!! 🔔 Turn on notifications so you never miss a video (or a chore).` }),
        el('div', { style: { fontWeight: 700, margin: '10px 0' }, text: '💬 Comments' }));
      const coms = v.mine ? userComments(v) : (v.comments || shuffle(COMMENTS_GENERIC.slice()).slice(0, 6));
      v.comments = coms;
      for (const [n, t, l] of coms) left.append(el('div', { class: 'yt-com' }, el('div', { class: 'yt-ch', style: { background: '#' + ((n.length * 2654435761) >>> 8 & 0xffffff).toString(16).padStart(6, '0') }, text: n[1].toUpperCase() }), el('div', {}, el('div', { class: 'n', text: n }), el('div', { text: t }), el('div', { class: 'l', text: '👍 ' + l + '   Reply' }))));
      const right = el('div', { class: 'yt-right' });
      for (const o of userVideos().concat(VIDEOS).filter(x => x.id !== v.id).slice(0, 9)) {
        const tc = thumb(o);
        right.append(el('div', { class: 'yt-next', onclick: () => open(o) }, tc, el('div', {}, el('div', { class: 'yt-tt', text: o.title }), el('div', { class: 'yt-sub', text: o.ch }), el('div', { class: 'yt-sub', text: o.views + ' views' }))));
      }
      wrap.append(left, right); main.append(wrap);
      main.scrollTop = 0;
    }
  }
  function open(v) {
    stopVideoMusic();
    cur = v; view = 'watch'; playT = 0; playing = true; fired = {}; upnext = null;
    ad = !v.mine && Math.random() < 0.5 ? pick(ADS) : null; adT = 0;
    stat('ytVideos');
    if (!v.mine) { const d = ytData(); d.watched = [v.id].concat(d.watched.filter(x => x !== v.id)).slice(0, 12); }
    render();
    if (!ad && v.music) Music.play(Object.assign({ yt: true }, SONGS[v.music]));
  }
  function tick(rdt) {
    if (!root || view !== 'watch' || !cv) return;
    const v = cur;
    const player = cv.parentElement;
    if (playing && !upnext) {
      if (ad) { adT += rdt; if (adT >= ad.dur) endAd(); }
      else {
        playT += rdt; stat('ytSeconds', rdt);
        for (const [t, n] of v.sfx || []) if (playT >= t && !fired[t + n]) { fired[t + n] = 1; sfx(n); }
        if (playT >= v.dur) { playT = v.dur; startUpNext(); }
      }
    }
    // draw
    if (ad) ad.draw(ctx, adT); else v.draw(ctx, Math.min(playT, v.dur - 0.01));
    // overlay dom (built once per watch page, then only text/style updates)
    let ov = player.querySelector('.ov');
    if (!ov) {
      ov = el('div', { class: 'ov' });
      ov.innerHTML = '<div class="yt-adtag"></div><div class="yt-ad"></div><div class="yt-cap"></div><div class="yt-prog"><div></div></div><div class="yt-ctrl"><span class="pp"></span><span class="tm"></span><span style="margin-left:auto">⚙ ⛶</span></div><div class="yt-upnext"><div class="un1" style="color:#aaa;font-size:14px"></div><div class="un2" style="font-weight:700;max-width:500px;text-align:center"></div><div style="display:flex;gap:10px"><button class="yt-btn" data-a="cancel">Cancel</button><button class="yt-subbtn" data-a="play">Play now</button></div></div>';
      player.append(ov);
      ov.querySelector('.yt-ad').addEventListener('click', e => { e.stopPropagation(); if (ad && adT >= 5) { sfx('click'); endAd(); } });
      ov.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); if (!upnext) return; if (b.dataset.a === 'play') open(upnext.v); else upnext = null; }));
    }
    const q$ = s => ov.querySelector(s);
    const adLeft = ad ? Math.ceil(5 - adT) : 0;
    q$('.yt-adtag').style.display = ad ? '' : 'none';
    q$('.yt-ad').style.display = ad ? '' : 'none';
    if (ad) { q$('.yt-adtag').textContent = 'Ad · ' + fmtTime(ad.dur - adT); q$('.yt-ad').textContent = adLeft > 0 ? 'Skip in ' + adLeft : 'Skip Ad ▶|'; q$('.yt-ad').classList.toggle('ready', adLeft <= 0); }
    const cap = ad ? null : (v.caps || []).filter(c => c[0] <= playT).pop();
    const capOn = cap && playT - cap[0] < 5;
    q$('.yt-cap').style.display = capOn ? '' : 'none'; if (capOn) q$('.yt-cap').textContent = cap[1];
    const d = ad ? ad.dur : v.dur, tt = ad ? adT : playT;
    const bar = q$('.yt-prog div'); bar.style.width = (tt / d * 100) + '%'; bar.style.background = ad ? '#fc0' : '';
    q$('.pp').textContent = playing ? '❚❚' : '▶'; q$('.tm').textContent = fmtTime(tt) + ' / ' + fmtTime(d);
    q$('.yt-upnext').style.display = upnext ? '' : 'none';
    if (upnext) {
      q$('.un1').textContent = 'Up next in ' + Math.ceil(upnext.t); q$('.un2').textContent = upnext.v.title;
      upnext.t -= rdt; if (upnext.t <= 0) open(upnext.v);
    }
  }
  function endAd() { ad = null; if (cur.music) Music.play(Object.assign({ yt: true }, SONGS[cur.music])); }
  function startUpNext() { stopVideoMusic(); const i = Math.max(0, VIDEOS.findIndex(x => x.id === cur.id)); upnext = { v: VIDEOS[(i + 1 + randi(0, 3)) % VIDEOS.length], t: 5 }; }
  function userComments(v) {
    const u = v._u, n = Math.min(USER_COMMENTS.length, Math.floor(Math.log2(1 + u.views)));
    if (!n) return [['@nobody', 'No comments yet. Share it with your friends!', '0']];
    return USER_COMMENTS.slice(0, n).map(([a, b], i) => [a.replace('{ch}', ytData().channel.replace(/\s+/g, '')), b.replace('{ch}', ytData().channel), String(Math.floor(u.views / (8 + i * 5)))]);
  }
  // ----- name yourself -----
  function setupView(main) {
    const d = ytData();
    const COLORS = ['#e53935', '#2e8b57', '#1e88e5', '#8e24aa', '#fb8c00', '#00897b', '#d81b60', '#546e7a'];
    let col = d.color;
    const nameIn = el('input', { class: 'yt-field', placeholder: 'Your channel name', maxlength: 24, value: d.channel || '' });
    nameIn.addEventListener('keydown', e => e.stopPropagation());
    const sw = el('div', { style: { display: 'flex', gap: '8px', margin: '10px 0 18px' } });
    const drawSw = () => { sw.innerHTML = ''; COLORS.forEach(c => sw.append(el('div', { style: { width: '34px', height: '34px', borderRadius: '50%', background: c, cursor: 'pointer', outline: c === col ? '3px solid #fff' : 'none' }, onclick: () => { col = c; drawSw(); } }))); };
    drawSw();
    const err = el('div', { style: { color: '#f66', minHeight: '20px' } });
    main.append(el('div', { class: 'yt-card2' }, el('h2', { text: 'Create your channel' }), el('div', { class: 'yt-sub', text: 'What should people call you?' }), nameIn, el('div', { class: 'yt-sub', text: 'Pick a color' }), sw, err,
      el('button', { class: 'yt-subbtn', text: 'Create channel', onclick: () => {
        const n = nameIn.value.trim(); if (n.length < 2) { err.textContent = 'Name needs at least 2 characters.'; return; }
        d.channel = n; d.color = col; sfx('ding'); view = 'studio'; render();
      } })));
    setTimeout(() => nameIn.focus(), 30);
  }
  // ----- make a video from ones you watched -----
  function studioView(main) {
    const d = ytData();
    const pickSet = new Set(); let style = 'reaction';
    main.append(el('h2', { style: { margin: '0 0 4px' }, text: 'YouTube Studio — ' + d.channel }), el('div', { class: 'yt-sub', style: { marginBottom: '12px' }, text: d.subs + ' subscribers · ' + d.uploads.length + ' videos · ' }, el('a', { href: '#', style: { color: '#3ea6ff' }, text: 'view your channel', onclick: e => { e.preventDefault(); view = 'channel'; render(); } })));
    const watched = d.watched.map(id => VIDEOS.find(v => v.id === id)).filter(Boolean);
    if (!watched.length) { main.append(el('div', { class: 'yt-card2' }, el('h3', { text: 'Watch something first!' }), el('div', { class: 'yt-sub', text: 'Your videos are made out of videos you\'ve watched. Go watch one, then come back.' }), el('button', { class: 'yt-subbtn', text: 'Browse videos', onclick: () => { view = 'home'; render(); } }))); return; }
    const styles = [['reaction', '😮 Reaction', 'Your face-cam in the corner, reacting'], ['commentary', '🎙️ Commentary', 'Type what you say over it'], ['remix', '✂️ Remix', 'Fast cuts of several videos (pick 2+)']];
    const sRow = el('div', { style: { display: 'flex', gap: '10px', margin: '6px 0 14px' } });
    const linesBox = el('div', { style: { display: 'none' } });
    const drawStyles = () => { sRow.innerHTML = ''; styles.forEach(([id, lab, sub]) => sRow.append(el('div', { class: 'yt-style' + (style === id ? ' on' : ''), onclick: () => { style = id; drawStyles(); linesBox.style.display = style === 'commentary' ? '' : 'none'; } }, el('b', { text: lab }), el('div', { class: 'yt-sub', text: sub })))); };
    drawStyles();
    main.append(el('div', { style: { fontWeight: 700 }, text: '1. Pick a style' }), sRow, el('div', { style: { fontWeight: 700, marginBottom: '8px' }, text: '2. Pick from videos you watched' }));
    const grid = el('div', { class: 'yt-grid', style: { gridTemplateColumns: 'repeat(5,190px)', gap: '12px' } });
    for (const v of watched) {
      const card = el('div', { class: 'yt-card yt-pick' }, thumb(v), el('div', { class: 'yt-tt', style: { fontSize: '12px' }, text: v.title }));
      card.querySelector('canvas').style.cssText = 'width:190px;height:107px;border-radius:8px';
      card.onclick = () => { if (pickSet.has(v.id)) pickSet.delete(v.id); else { if (style !== 'remix') pickSet.clear(), grid.querySelectorAll('.yt-pick').forEach(x => x.classList.remove('on')); pickSet.add(v.id); } card.classList.toggle('on', pickSet.has(v.id)); sfx('tap'); };
      grid.append(card);
    }
    main.append(grid);
    const lineIns = [0, 1, 2].map(i => { const x = el('input', { class: 'yt-field', placeholder: ['What you say at the start…', 'In the middle…', 'At the end…'][i], maxlength: 60 }); x.addEventListener('keydown', e => e.stopPropagation()); return x; });
    linesBox.append(el('div', { style: { fontWeight: 700, margin: '14px 0 6px' }, text: 'Your commentary' }), ...lineIns);
    main.append(linesBox);
    const titleIn = el('input', { class: 'yt-field', placeholder: 'Title (e.g. "I REACTED to the cat video 😱")', maxlength: 70 }); titleIn.addEventListener('keydown', e => e.stopPropagation());
    const err = el('div', { style: { color: '#f66', minHeight: '20px' } });
    const bar = el('div', { class: 'yt-upbar' }, el('div'));
    main.append(el('div', { style: { fontWeight: 700, margin: '14px 0 6px' }, text: '3. Name it' }), titleIn, err, el('button', { class: 'yt-subbtn', style: { marginTop: '8px' }, text: '⬆ Upload', onclick: () => {
      const title = titleIn.value.trim();
      if (!pickSet.size) { err.textContent = 'Pick a video you watched.'; return; }
      if (style === 'remix' && pickSet.size < 2) { err.textContent = 'A remix needs at least 2 videos.'; return; }
      if (!title) { err.textContent = 'Give it a title.'; return; }
      const lines = lineIns.map(x => x.value.trim()).filter(Boolean);
      if (style === 'commentary' && !lines.length) { err.textContent = 'Type at least one line of commentary.'; return; }
      err.textContent = ''; main.append(bar); let k = 0; sfx('zip');
      const iv = setInterval(() => { k += 4; bar.firstChild.style.width = k + '%'; bar.dataset.l = k < 60 ? 'Uploading… ' + k + '%' : k < 100 ? 'Processing HD…' : 'Published!'; if (k >= 100) { clearInterval(iv);
        const u = { id: 'u' + Date.now(), title, style, src: [...pickSet], lines, at: S.pcTime + S.pathTime, views: 0, rate: style === 'reaction' ? rand(1.2, 2.4) : style === 'remix' ? rand(0.8, 1.8) : rand(0.6, 1.4), nextSub: randi(30, 90) };
        d.uploads.push(u); stat('ytUploads'); sfx('win'); toast('✅ Your video is live!', 'good');
        if (d.uploads.length === 1) Phone.receive('squad', 'wait is "' + d.channel + '" YOUR channel?? 💀💀', { from: 'jayden', delay: 20 });
        view = 'channel'; render(); } }, 80);
    } }));
  }
  function channelView(main) {
    const d = ytData();
    main.append(el('div', { class: 'yt-banner', style: { background: `linear-gradient(120deg, ${d.color}, #111)` } }),
      el('div', { class: 'yt-row', style: { margin: '14px 0 18px', gap: '16px' } }, el('div', { class: 'yt-ch', style: { background: d.color, width: '80px', height: '80px', fontSize: '34px' }, text: d.channel[0].toUpperCase() }),
        el('div', {}, el('div', { style: { fontSize: '26px', fontWeight: 800 }, text: d.channel }), el('div', { class: 'yt-sub', text: '@' + d.channel.replace(/\s+/g, '').toLowerCase() + ' · ' + d.subs + ' subscribers · ' + d.uploads.length + ' videos' })),
        el('button', { class: 'yt-btn', style: { marginLeft: 'auto' }, text: '🎥 Make another video', onclick: () => { view = 'studio'; render(); } }),
        el('button', { class: 'yt-btn', text: '✏️ Rename', onclick: () => { view = 'setup'; render(); } })));
    if (!d.uploads.length) { main.append(el('div', { class: 'yt-sub', text: 'No videos yet.' })); return; }
    const grid = el('div', { class: 'yt-grid' });
    for (const v of userVideos()) grid.append(el('div', { class: 'yt-card', onclick: () => open(v) }, el('div', { class: 'yt-dur' }, thumb(v), el('span', { text: fmtTime(v.dur) })), el('div', { class: 'yt-tt', style: { marginTop: '6px' }, text: v.title }), el('div', { class: 'yt-sub', text: v.views + ' views · ' + v.ago })));
    main.append(grid);
  }
  function pause() { playing = false; stopVideoMusic(); }
  return { mount, unmount, pause };
})();
