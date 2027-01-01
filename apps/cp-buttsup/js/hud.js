// The 2D overlay (port of HUD.swift) plus the touch controls, drawn on a canvas over the 3D view.
const FONT = '"Avenir Next", "Avenir", "Helvetica Neue", Helvetica, Arial, sans-serif';
const HEAVY = 800, BOLD = 700, DEMI = 600, REG = 500;
const SHIRTS = ['rgb(217,31,31)', 'rgb(250,199,26)', 'rgb(38,115,230)', 'rgb(51,158,77)'];
const PEACH = 'rgb(255,158,128)';
const GOLD = 'rgb(255,230,77)';

export class HUD {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.mode = 'title';
    this.toast = ''; this.toastSub = ''; this.toastColor = '#fff'; this.toastUntil = 0; this.toastStart = 0;
    this.savedUntil = 0;
    this.helpVisible = false;
    this.results = null; this.resultsAt = 0;
    this.buttons = [];
    this.stick = null;         // { bx, by, kx, ky } while a finger is on the joystick
    this.actionPressed = false;
    this.w = 1; this.h = 1;
  }

  setMode(m) { this.mode = m; this.results = null; if (m === 'title') this.toastUntil = 0; }
  showToast(t, sub = '', color = '#fff', duration = 2, now = 0) { this.toast = t; this.toastSub = sub; this.toastColor = color; this.toastUntil = now + duration; this.toastStart = now; }
  flashSaved(now) { this.savedUntil = now + 1.4; }
  toggleHelp() { this.helpVisible = !this.helpVisible; }
  showResults(r) { this.results = r; this.resultsAt = performance.now() / 1000; }

  /** Joystick zone and action button geometry (CSS px). */
  stickHome() { return { x: 130, y: this.h - 150 }; }
  inStickZone(x, y) { return x < this.w * 0.36 && y > this.h * 0.42; }
  actionButton() { return { x: this.w - 130, y: this.h - 150, r: 64 }; }
  hit(x, y) {
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const b = this.buttons[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.id;
    }
    return null;
  }

  font(weight, size) { return `${weight} ${size}px ${FONT}`; }
  text(t, x, y, size, weight = DEMI, color = '#fff', align = 'center', shadow = 2) {
    const c = this.ctx;
    c.font = this.font(weight, size);
    c.textAlign = align;
    c.textBaseline = 'middle';
    if (shadow) { c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillText(t, x + shadow * 0.75, y + shadow); }
    c.fillStyle = color;
    c.fillText(t, x, y);
  }
  rrect(x, y, w, h, r, fill, stroke = null, lw = 1.5) {
    const c = this.ctx;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
  }
  panel(cx, cy, w, h, alpha = 0.45) { this.rrect(cx - w / 2, cy - h / 2, w, h, 14, `rgba(5,5,5,${alpha})`, 'rgba(255,255,255,0.12)'); }
  button(id, x, y, w, h, label, { size = 18, weight = BOLD, color = '#fff', fill = 'rgba(0,0,0,0.45)' } = {}) {
    this.rrect(x, y, w, h, Math.min(h / 2, 14), fill, 'rgba(255,255,255,0.35)', 2);
    this.text(label, x + w / 2, y + h / 2 + 1, size, weight, color, 'center', 0);
    this.buttons.push({ id, x, y, w, h });
  }
  iconButton(id, cx, cy, kind, on = true) {
    const c = this.ctx, r = 22;
    c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2);
    c.fillStyle = 'rgba(0,0,0,0.42)'; c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 2; c.stroke();
    c.fillStyle = '#fff'; c.strokeStyle = '#fff';
    if (kind === 'pause') { c.fillRect(cx - 7, cy - 9, 5, 18); c.fillRect(cx + 2, cy - 9, 5, 18); }
    else if (kind === 'help') this.text('?', cx, cy + 1, 24, HEAVY, '#fff', 'center', 0);
    else if (kind === 'music') {
      this.text('♪', cx, cy + 1, 24, HEAVY, on ? '#fff' : 'rgba(255,255,255,0.4)', 'center', 0);
      if (!on) { c.strokeStyle = 'rgb(255,90,80)'; c.lineWidth = 3; c.beginPath(); c.moveTo(cx - 11, cy - 11); c.lineTo(cx + 11, cy + 11); c.stroke(); }
    }
    this.buttons.push({ id, x: cx - r - 4, y: cy - r - 4, w: 2 * r + 8, h: 2 * r + 8 });
  }

  draw(st, now, w, h) {
    this.w = w; this.h = h;
    const c = this.ctx;
    c.clearRect(0, 0, w, h);
    this.buttons = [];
    if (st.demo !== (this.mode === 'title')) this.setMode(st.demo ? 'title' : 'play');

    if (this.mode === 'title') this.drawTitle(st, now, w, h);
    else this.drawPlay(st, now, w, h);

    // toast
    if (now < this.toastUntil && this.toast) {
      const a = Math.min(1, (this.toastUntil - now) * 3);
      const age = now - this.toastStart;
      const sc = age < 0.18 ? 1.35 - 0.35 * (age / 0.18) : 1;
      c.save();
      c.globalAlpha = a;
      c.translate(w / 2, h * 0.38);
      c.scale(sc, sc);
      let size = 64;
      c.font = this.font(HEAVY, size);
      const tw = c.measureText(this.toast).width;
      if (tw > w * 0.9) size = Math.floor(size * w * 0.9 / tw);
      this.text(this.toast, 0, 0, size, HEAVY, this.toastColor, 'center', 4);
      if (this.toastSub) {
        let ss = 20;
        c.font = this.font(DEMI, ss);
        const sw = c.measureText(this.toastSub).width;
        if (sw > w * 0.85) ss = Math.floor(ss * w * 0.85 / sw);
        this.text(this.toastSub, 0, 52, ss, DEMI, '#fff', 'center', 2);
      }
      c.restore();
    }
    if (now < this.savedUntil) {
      c.globalAlpha = Math.min(1, (this.savedUntil - now) * 2);
      this.text('SAVED', w - 30, h - 24, 13, BOLD, 'rgb(153,255,153)', 'right', 2);
      c.globalAlpha = 1;
    }
    if (st.paused && this.mode === 'play') this.drawPause(st, w, h);
    if (this.helpVisible) this.drawHelp(st, w, h);
  }

  drawTitle(st, now, w, h) {
    const c = this.ctx;
    const sc = Math.min(1, w / 1100) * (1 + 0.015 * (1 - Math.cos(now * Math.PI / 0.9)));
    c.save();
    c.translate(w / 2, h * 0.32);
    c.scale(sc, sc);
    const T = 'BUTTS UP';
    const layers = [[0, 10, 'rgb(89,20,26)'], [0, 6, 'rgb(140,31,36)'], [-3, 0, 'rgb(13,13,13)'], [3, 0, 'rgb(13,13,13)'], [0, -3, 'rgb(13,13,13)'], [0, 3, 'rgb(13,13,13)']];
    for (const [dx, dy, col] of layers) this.text(T, dx, dy, 120, HEAVY, col, 'center', 0);
    this.text(T, 0, 0, 120, HEAVY, PEACH, 'center', 0);
    this.text(T, 0, -3, 120, HEAVY, 'rgba(255,217,199,0.35)', 'center', 0);
    this.text('the schoolyard wall game', 0, 90, 24, BOLD, '#fff', 'center', 2);
    c.restore();

    c.globalAlpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.cos(now * Math.PI / 0.6));
    this.text(st.touch ? 'TAP TO PLAY' : 'PRESS SPACE OR CLICK TO PLAY', w / 2, h * 0.66, 26, HEAVY, 'rgb(255,230,77)', 'center', 2);
    c.globalAlpha = 1;
    const names = ['EASY', 'NORMAL', 'HARD'];
    const cols = ['rgb(128,255,128)', '#fff', 'rgb(255,128,102)'];
    const dy = h * 0.66 + 46;
    this.button('diffL', w / 2 - 150, dy - 24, 52, 48, '◀', { size: 20 });
    this.button('diffR', w / 2 + 98, dy - 24, 52, 48, '▶', { size: 20 });
    this.text(names[st.difficulty], w / 2, dy, 22, BOLD, cols[st.difficulty], 'center', 2);
    if (!st.touch) this.text('(← → to change)', w / 2, dy + 36, 14, REG, 'rgba(255,255,255,0.75)', 'center', 2);
    const s = st.stats;
    const line = s.games > 0
      ? `Games ${s.games}   ·   Wins ${s.wins}   ·   Best score ${s.bestScore}   ·   Butts hit ${s.buttHits}   ·   Times butts-up ${s.timesButtsUp}` + (st.touch ? '' : '      H = how to play')
      : (st.touch ? 'Tap ? for how to play' : 'H = how to play    ·    M = music    ·    ESC = pause');
    this.text(line, w / 2, h - 40, 14, REG, 'rgb(230,230,230)', 'center', 2);
    this.iconButton('help', w - 42, 42, 'help');
    this.iconButton('music', w - 96, 42, 'music', st.musicOn);
  }

  drawPlay(st, now, w, h) {
    const over = st.phase === 'matchOver';
    if (!over) {
      // name tags
      for (let i = 0; i < 4; i++) {
        const t = st.tags[i];
        if (!t || !t.visible) continue;
        const word = 'BUT'.slice(0, st.letters[i]);
        this.text(word ? `${st.names[i]}  ${word}` : st.names[i], t.x, t.y - 9, 14, HEAVY, i === 0 ? GOLD : '#fff', 'center', 1.5);
        if (i === st.up) this.text('▼', t.x, t.y - 32 - 4 * Math.sin(now * 8), 18, HEAVY, 'rgb(255,217,51)', 'center', 1.5);
      }
      // scoreboard
      const bx = 30, by = 30;
      this.rrect(bx - 14, by - 14, 360, 164, 14, 'rgba(5,5,5,0.45)', 'rgba(255,255,255,0.12)');
      this.text("B · U · T  — three letters and you're butts up", bx, by, 11, REG, 'rgb(217,217,217)', 'left', 0);
      for (let i = 0; i < 4; i++) {
        const y = by + 30 + i * 32;
        const c = this.ctx;
        c.beginPath(); c.arc(bx + 7, y, 7, 0, Math.PI * 2); c.fillStyle = SHIRTS[i]; c.fill();
        c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 1.5; c.stroke();
        this.text(st.names[i], bx + 24, y, 17, BOLD, i === st.up ? 'rgb(255,230,77)' : '#fff', 'left', 2);
        for (let j = 0; j < 3; j++) this.text('BUT'[j], bx + 150 + j * 28, y, 20, HEAVY, st.letters[i] > j ? 'rgb(255,64,51)' : 'rgba(255,255,255,0.3)', 'center', 0);
        if (st.buttsUps[i] > 0) this.text(`BUTTS-UP ×${st.buttsUps[i]}`, bx + 240, y, 13, DEMI, PEACH, 'left', 0);
      }
    }
    // round and score
    this.text(over ? 'FULL TIME' : `ROUND ${st.round} / ${st.maxRounds}`, w - 30, 92, 16, BOLD, 'rgb(230,230,230)', 'right', 2);
    this.text(`${st.score}`, w - 30, 126, 34, HEAVY, '#fff', 'right', 2);
    this.text('SCORE', w - 30, 152, 11, DEMI, 'rgb(204,204,204)', 'right', 2);
    this.iconButton('pause', w - 42, 42, 'pause');
    this.iconButton('music', w - 96, 42, 'music', st.musicOn);
    this.iconButton('help', w - 150, 42, 'help');

    // touch controls
    if (st.touch && st.stickActive) this.drawTouch(st, w, h);

    // prompt
    if (st.prompt) {
      const c = this.ctx;
      let size = 18;
      c.font = this.font(DEMI, size);
      const maxW = st.touch ? w - 2 * 230 : w - 80;
      let tw = c.measureText(st.prompt).width;
      if (tw > maxW) { size = Math.max(12, Math.floor(size * maxW / tw)); c.font = this.font(DEMI, size); tw = c.measureText(st.prompt).width; }
      const bw = tw + 36;
      this.rrect(w / 2 - bw / 2, h - 44 - 17, bw, 34, 17, 'rgba(0,0,0,0.5)');
      this.text(st.prompt, w / 2, h - 44, size, DEMI, st.promptColor, 'center', 0);
    }
    if (st.charging) {
      const c = this.ctx, px = w / 2, py = h - 104;
      this.rrect(px - 160, py - 9, 320, 18, 9, 'rgba(0,0,0,0.55)', 'rgba(255,255,255,0.5)');
      const p = Math.max(0.02, st.power);
      c.fillStyle = st.power < 0.5 ? 'rgb(102,230,102)' : (st.power < 0.85 ? 'rgb(255,204,51)' : 'rgb(255,77,51)');
      c.beginPath(); c.roundRect(px - 158, py - 7, 316 * p, 14, 7); c.fill();
      this.text(st.power > 0.85 ? 'MAX POWER — WOBBLY!' : 'POWER', px, py - 20, 13, HEAVY, '#fff', 'center', 2);
    }
    if (over && this.results) this.drawResults(st, w, h);
  }

  drawTouch(st, w, h) {
    const c = this.ctx;
    const s = this.stick;
    const home = this.stickHome();
    const bx = s ? s.bx : home.x, by = s ? s.by : home.y;
    const R = 66;
    c.beginPath(); c.arc(bx, by, R, 0, Math.PI * 2);
    c.fillStyle = 'rgba(0,0,0,0.28)'; c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 2.5; c.stroke();
    c.beginPath(); c.arc(bx, by, R * 0.92, 0, Math.PI * 2);
    c.setLineDash([4, 6]); c.strokeStyle = 'rgba(255,214,10,0.35)'; c.lineWidth = 2; c.stroke(); c.setLineDash([]);
    const kx = s ? s.kx : bx, ky = s ? s.ky : by;
    c.beginPath(); c.arc(kx, ky, 30, 0, Math.PI * 2);
    c.fillStyle = s ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.45)'; c.fill();
    if (!s) this.text(st.phase === 'buttsUp' ? 'DODGE' : 'MOVE', bx, by + R + 16, 12, HEAVY, 'rgba(255,255,255,0.7)', 'center', 1);
    else if (Math.hypot(kx - bx, ky - by) > R * 0.9) this.text('SPRINT', bx, by - R - 14, 12, HEAVY, 'rgb(255,214,10)', 'center', 1);

    const a = this.actionButton();
    const live = !!st.action;
    c.beginPath(); c.arc(a.x, a.y, a.r, 0, Math.PI * 2);
    c.fillStyle = live ? (this.actionPressed ? 'rgba(255,200,40,0.75)' : 'rgba(255,170,30,0.5)') : 'rgba(0,0,0,0.25)';
    c.fill();
    c.strokeStyle = live ? 'rgba(255,255,255,0.8)' : 'rgba(255,255,255,0.3)'; c.lineWidth = 3; c.stroke();
    this.text(st.action || '•', a.x, a.y + 1, st.action.length > 6 ? 15 : 18, HEAVY, live ? '#fff' : 'rgba(255,255,255,0.4)', 'center', 1.5);
  }

  drawPause(st, w, h) {
    const c = this.ctx;
    c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(0, 0, w, h);
    this.text('PAUSED', w / 2, h / 2 - 50, 64, HEAVY, '#fff', 'center', 3);
    this.text(st.touch ? 'Tap anywhere to carry on' : 'SPACE to carry on  ·  R to restart  ·  H for help', w / 2, h / 2 + 10, 18, DEMI, 'rgb(230,230,230)', 'center', 2);
    this.button('resume', w / 2 - 250, h / 2 + 50, 150, 52, 'RESUME', { size: 18 });
    this.button('restart', w / 2 - 75, h / 2 + 50, 150, 52, 'RESTART', { size: 18 });
    this.button('title', w / 2 + 100, h / 2 + 50, 150, 52, 'QUIT', { size: 18 });
    this.iconButton('pause', w - 42, 42, 'pause');
    this.iconButton('music', w - 96, 42, 'music', st.musicOn);
    this.iconButton('help', w - 150, 42, 'help');
  }

  drawHelp(st, w, h) {
    const cx = w / 2, cy = h / 2;
    const ph = 500;
    this.panel(cx, cy, 680, ph, 0.82);
    const touch = st.touch;
    const lines = [
      ['HOW TO PLAY BUTTS UP', 26, HEAVY, PEACH],
      ['Everyone takes turns throwing the tennis ball at the brick wall.', 15, REG, '#fff'],
      ['The next kid along has to catch the rebound — one bounce is allowed.', 15, REG, '#fff'],
      ['Throw from behind the white line, and hit the wall ABOVE the painted line.', 15, REG, '#fff'],
      ["Drop it, fumble it or let it bounce twice and you're ON: race to touch", 15, REG, '#fff'],
      ['the wall before someone grabs the ball and hits the wall with it.', 15, REG, '#fff'],
      ["Every mistake is a letter. B … U … T … and you're BUTTS UP:", 15, REG, '#fff'],
      ['face the wall while everyone else gets one throw at your butt.', 15, REG, '#fff'],
      ['Five butts-ups end the match. Fewest butts-ups wins.', 15, BOLD, 'rgb(255,230,102)'],
      ['', 10, REG, '#fff'],
      ...(touch ? [
        ['Left stick  move      push it to the edge  sprint', 15, DEMI, '#fff'],
        ['Touch the wall to aim · hold to power up · release to throw', 15, DEMI, '#fff'],
        ['Tap anywhere (or the big button) to catch', 15, DEMI, '#fff'],
        ['Stick left / right  dodge while you\'re butts up      Tap to close', 15, DEMI, '#fff'],
      ] : [
        ['WASD / arrows  move      SHIFT  sprint', 15, DEMI, '#fff'],
        ['Mouse  aim      SPACE / click  catch · hold and release to throw', 15, DEMI, '#fff'],
        ["A / D  shuffle to dodge while you're butts up", 15, DEMI, '#fff'],
        ['ESC  pause      M  music      H  this help', 15, DEMI, '#fff'],
      ]),
    ];
    let y = cy - ph / 2 + 45;
    for (const [t, s, f, col] of lines) {
      if (t) this.text(t, cx, y, s, f, col, 'center', 0);
      y += s > 20 ? 42 : 29;
    }
    this.buttons.push({ id: 'help', x: 0, y: 0, w, h });
  }

  drawResults(st, w, h) {
    const r = this.results;
    const c = this.ctx;
    const age = performance.now() / 1000 - this.resultsAt;
    const k = Math.min(1, age / 0.3);
    c.save();
    c.globalAlpha = k;
    c.translate(w / 2, h / 2);
    c.scale(0.6 + 0.4 * k, 0.6 + 0.4 * k);
    this.panel(0, 0, 560, 400, 0.72);
    const head = r.place === 1 ? 'YOU WIN!' : ['', '', '2ND PLACE', '3RD PLACE', 'LAST PLACE'][r.place];
    this.text(head, 0, -145, 54, HEAVY, r.place === 1 ? 'rgb(255,217,64)' : PEACH, 'center', 3);
    this.text('BUTTS-UPS', 90, -92, 12, DEMI, 'rgb(204,204,204)', 'center', 0);
    this.text('BUTTS HIT', 190, -92, 12, DEMI, 'rgb(204,204,204)', 'center', 0);
    r.order.forEach((i, rank) => {
      const y = -58 + rank * 40;
      this.text(`${rank + 1}.`, -200, y, 22, HEAVY, 'rgb(217,217,217)', 'right', 2);
      c.beginPath(); c.arc(-175, y, 8, 0, Math.PI * 2); c.fillStyle = SHIRTS[i]; c.fill(); c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 1.5; c.stroke();
      this.text(r.names[i], -155, y, 22, BOLD, i === 0 ? GOLD : '#fff', 'left', 2);
      this.text(`${r.buttsUps[i]}`, 90, y, 22, HEAVY, PEACH, 'center', 2);
      this.text(`${r.hits[i]}`, 190, y, 22, HEAVY, '#fff', 'center', 2);
    });
    const best = r.score >= r.best && r.score > 0 ? '   NEW BEST!' : `   ·   BEST ${r.best}`;
    this.text(`YOUR SCORE  ${r.score}${best}`, 0, 125, 20, BOLD, '#fff', 'center', 2);
    c.globalAlpha = k * (0.4 + 0.6 * (0.5 + 0.5 * Math.cos(age * Math.PI / 0.6)));
    if (st.phaseT > 2.5) this.text(st.touch ? 'TAP to play again' : 'SPACE / CLICK to play again  ·  ESC for the title', 0, 165, 16, DEMI, 'rgb(255,230,77)', 'center', 2);
    c.restore();
    if (k >= 1) this.button('title', w / 2 - 70, h / 2 + 225, 140, 44, 'TITLE', { size: 16 });
  }
}
