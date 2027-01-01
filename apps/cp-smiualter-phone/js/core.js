'use strict';
// ---------------------------------------------------------------------------
// core: stage scaling, main loop, timers, scenes, dialog/choice/captions,
// save/load, portraits. Everything else hangs off these helpers.
// ---------------------------------------------------------------------------
const $ = (s, r = document) => r.querySelector(s);
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const k in props) {
    const v = props[k];
    if (v == null) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v);
  }
  for (const c of kids.flat()) {
    if (c == null || c === false) continue;
    e.append(c.nodeType ? c : document.createTextNode(c));
  }
  return e;
}
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function fmtTime(sec) { sec = Math.max(0, Math.floor(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }

const URLP = new URLSearchParams(location.search);
const G = {
  speed: +URLP.get('speed') || 1,
  paused: false, run: 0, time: 0,
  updaters: new Set(), timers: [], keys: {}, scene: null, mouse: { x: 0, y: 0, down: false },
};
const SAVE_KEY = 'smiualter-phone-save-v1', END_KEY = 'smiualter-phone-endings-v1', SET_KEY = 'smiualter-phone-settings-v1';
const Settings = Object.assign({ sound: true, voice: true, music: true, reachedMom: false, momCheckpoint: null }, loadJSON(SET_KEY) || {});
function saveSettings() { saveJSON(SET_KEY, Settings); }
let S = null;

// ---------- stage scaling ----------
const stage = $('#stage');
function fit() {
  const s = Math.min(innerWidth / 1280, innerHeight / 720);
  stage.style.transform = `scale(${s})`;
  G.scale = s;
}
addEventListener('resize', fit); fit();
function stagePos(e) {
  const r = stage.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * 1280, y: (e.clientY - r.top) / r.height * 720 };
}
function canvasPos(e, cv) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * cv.width, y: (e.clientY - r.top) / r.height * cv.height };
}
addEventListener('pointermove', e => { const p = stagePos(e); G.mouse.x = p.x; G.mouse.y = p.y; });
addEventListener('pointerdown', () => { G.mouse.down = true; });
addEventListener('pointerup', () => { G.mouse.down = false; });

// ---------- main loop ----------
let lastT = performance.now();
function frame(now) {
  const rdt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  if (!G.paused) {
    const gdt = rdt * G.speed;
    G.time += gdt;
    for (const u of globalUpdaters) { try { u(gdt, rdt); } catch (err) { console.error(err); } }
    for (const u of [...G.updaters]) { try { u(gdt, rdt); } catch (err) { console.error(err); G.updaters.delete(u); } }
    for (let i = G.timers.length - 1; i >= 0; i--) {
      const t = G.timers[i];
      if (G.time >= t.at) { G.timers.splice(i, 1); if (t.run === G.run) t.fn(); }
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
const globalUpdaters = [];
function onUpdateGlobal(fn) { globalUpdaters.push(fn); }
function onUpdate(fn) { G.updaters.add(fn); const run = G.run; return () => G.updaters.delete(fn); }
function after(sec, fn) { G.timers.push({ at: G.time + sec, fn, run: G.run }); }
const NEVER = new Promise(() => {});
function wait(sec) { const run = G.run; return new Promise(res => after(sec, () => { if (run === G.run) res(); })); }
function alive(run) { if (run !== G.run) throw new Cancel(); }
class Cancel extends Error {}
// run an async script and silently swallow cancellation when the scene changes
function script(fn) { const run = G.run; fn(run).catch(e => { if (!(e instanceof Cancel)) console.error(e); }); }
// wait until predicate true (checked each frame)
function until(pred) { const run = G.run; return new Promise(res => { const u = () => { if (run !== G.run) { G.updaters.delete(u); return; } if (pred()) { G.updaters.delete(u); res(); } }; G.updaters.add(u); }); }

// ---------- scenes ----------
const Scenes = {};
function go(name, arg) {
  G.run++;
  G.updaters.clear(); G.timers.length = 0;
  if (G.scene && Scenes[G.scene].exit) try { Scenes[G.scene].exit(); } catch (e) { console.error(e); }
  if (window.Music) Music.stop();
  if (window.Ambience) Ambience.stop();
  if (window.speechSynthesis) try { speechSynthesis.cancel(); } catch (e) {}
  $('#scene').innerHTML = '';
  $('#captions').innerHTML = '';
  $('#toast').innerHTML = '';
  hideDialog(); $('#choice').classList.add('hidden'); $('#choice').innerHTML = '';
  G.scene = name;
  if (!Scenes[name]) { console.error('no scene ' + name); return; }
  Scenes[name].enter(arg);
}

// ---------- keyboard ----------
const keyHandlers = new Set();
addEventListener('keydown', e => {
  if (window.AudioX) AudioX.init();
  const inInput = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
  if (e.key === 'Escape') { togglePause(); e.preventDefault(); return; }
  if (inInput) return;
  G.keys[e.code] = true;
  if (G.paused) return;
  if ((e.code === 'Space' || e.code === 'Enter') && dialogState.open) { advanceDialog(); e.preventDefault(); return; }
  for (const h of [...keyHandlers]) h(e, true);
  if (e.code === 'Space') e.preventDefault();
});
addEventListener('keyup', e => { G.keys[e.code] = false; for (const h of [...keyHandlers]) h(e, false); });
function onKey(fn) { keyHandlers.add(fn); const run = G.run; const u = () => { if (run !== G.run) { keyHandlers.delete(fn); G.updaters.delete(u); } }; G.updaters.add(u); return () => keyHandlers.delete(fn); }
addEventListener('pointerdown', () => { if (window.AudioX) AudioX.init(); }, true);

// ---------- dialog ----------
const dialogState = { open: false, full: '', shown: 0, typer: null, res: null };
const NAMES = { mom: 'Mom', dad: 'Dad', grandma: 'Grandma', you: 'You', jayden: 'Jayden', mia: 'Mia', henderson: 'Mr. Henderson', biscuit: 'Biscuit', narrator: '' , karen: 'Mrs. Karen'};
function say(who, text, opts = {}) {
  const run = G.run;
  return new Promise(res => {
    const d = $('#dialog');
    d.classList.remove('hidden');
    $('#dname').textContent = opts.name || NAMES[who] || who;
    const fc = $('#dface'); const fx = fc.getContext('2d');
    fx.clearRect(0, 0, 120, 120);
    if (who && who !== 'narrator') { fc.style.display = ''; drawFace(fx, who, opts.mood || 'neutral', 120); } else fc.style.display = 'none';
    dialogState.open = true; dialogState.full = text; dialogState.shown = 0;
    dialogState.res = () => { if (run === G.run) res(); };
    $('#dtext').textContent = '';
    clearInterval(dialogState.typer);
    dialogState.typer = setInterval(() => {
      if (G.paused) return;
      dialogState.shown += 2;
      $('#dtext').textContent = text.slice(0, dialogState.shown);
      if (dialogState.shown % 6 === 0 && window.AudioX) AudioX.blip(who);
      if (dialogState.shown >= text.length) clearInterval(dialogState.typer);
    }, 28);
    if (opts.voice !== false) speak(text, who, opts);
    if (opts.auto) after(opts.auto, () => { if (dialogState.open && dialogState.full === text) advanceDialog(true); });
  });
}
function advanceDialog(force) {
  if (!dialogState.open) return;
  if (!force && dialogState.shown < dialogState.full.length) {
    dialogState.shown = dialogState.full.length; $('#dtext').textContent = dialogState.full; clearInterval(dialogState.typer); return;
  }
  clearInterval(dialogState.typer);
  hideDialog();
  const r = dialogState.res; dialogState.res = null; r && r();
}
function hideDialog() { $('#dialog').classList.add('hidden'); dialogState.open = false; clearInterval(dialogState.typer); }
$('#dialog').addEventListener('click', () => advanceDialog());
// convenience: a list of [who, text, mood] lines
async function talk(lines) { for (const l of lines) await say(l[0], l[1], { mood: l[2] }); }

// ---------- choice ----------
function choose(title, options, opts = {}) {
  const run = G.run;
  return new Promise(res => {
    const c = $('#choice'); c.innerHTML = ''; c.classList.remove('hidden');
    if (opts.clear) c.style.background = 'transparent'; else c.style.background = '';
    const box = el('div', { class: 'cbox' }, el('h2', { text: title }), opts.sub ? el('div', { class: 'sub', text: opts.sub }) : null);
    let done = false;
    const finish = i => { if (done) return; done = true; c.classList.add('hidden'); c.innerHTML = ''; if (window.AudioX) AudioX.sfx('click'); if (run === G.run) res(i); };
    options.forEach((o, i) => {
      const label = typeof o === 'string' ? o : o.label;
      const b = el('button', { class: 'copt', onclick: () => finish(i) }, label, typeof o === 'object' && o.sub ? el('small', { text: o.sub }) : null);
      box.append(b);
    });
    if (opts.timer) {
      const bar = el('div'); box.append(el('div', { class: 'ctimer' }, bar));
      const t0 = G.time;
      const u = () => { if (done || run !== G.run) { G.updaters.delete(u); return; } const k = 1 - (G.time - t0) / opts.timer; bar.style.width = (k * 100) + '%'; if (k <= 0) { G.updaters.delete(u); finish(-1); } };
      G.updaters.add(u);
    }
    c.append(box);
  });
}
function askText(title, opts = {}) {
  const run = G.run;
  return new Promise(res => {
    const c = $('#choice'); c.innerHTML = ''; c.classList.remove('hidden'); c.style.background = '';
    const inp = el('input', { class: 'tinput', placeholder: opts.placeholder || 'Type anything…', maxlength: 140 });
    const send = () => { const v = inp.value.trim(); if (!v && !opts.allowEmpty) { inp.focus(); return; } c.classList.add('hidden'); c.innerHTML = ''; if (run === G.run) res(v); };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') send(); e.stopPropagation(); });
    const box = el('div', { class: 'cbox' }, el('h2', { text: title }), opts.sub ? el('div', { class: 'sub', text: opts.sub }) : null, inp, el('button', { class: 'tsend', onclick: send, text: opts.button || 'Say it' }));
    c.append(box);
    setTimeout(() => inp.focus(), 50);
  });
}

// ---------- captions / toast ----------
function caption(who, text, opts = {}) {
  const box = $('#captions');
  const c = el('div', { class: 'cap' + (opts.far ? ' far' : '') + (opts.loud ? ' loud' : '') });
  c.innerHTML = (who ? `<b>${esc(opts.name || NAMES[who] || who)}${opts.where ? ' <span style="font-weight:400;color:#aaa">(' + esc(opts.where) + ')</span>' : ''}:</b> ` : '') + esc(text);
  box.append(c);
  while (box.children.length > 3) box.firstChild.remove();
  const dur = opts.dur || Math.max(3.5, text.length / 14);
  setTimeout(() => { c.classList.add('out'); setTimeout(() => c.remove(), 600); }, dur * 1000 / Math.max(1, G.speed > 4 ? 4 : 1));
  if (opts.voice !== false && who) speak(text, who, { volume: opts.far ? 0.55 : 1, loud: opts.loud });
}
function toast(text, kind = '') {
  const t = el('div', { class: 'tst ' + kind, text });
  $('#toast').append(t);
  setTimeout(() => t.remove(), 2200);
}
function flashSaved() { const s = $('#saved'); s.classList.add('on'); setTimeout(() => s.classList.remove('on'), 1300); }
function fadeOut() { $('#fade').classList.add('on'); return new Promise(r => setTimeout(r, 650)); }
function fadeIn() { $('#fade').classList.remove('on'); return new Promise(r => setTimeout(r, 650)); }
function shakeStage() { stage.classList.remove('shake'); void stage.offsetWidth; stage.classList.add('shake'); }

// ---------- speech ----------
let voiceCache = null;
function pickVoice(who) {
  if (!window.speechSynthesis) return null;
  if (!voiceCache) voiceCache = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang));
  if (!voiceCache.length) { voiceCache = null; return null; }
  const pref = {
    mom: ['Samantha', 'Karen', 'Moira', 'Google US English', 'Female', 'Zira', 'Victoria'],
    grandma: ['Moira', 'Tessa', 'Victoria', 'Samantha'],
    dad: ['Daniel', 'Alex', 'Fred', 'Google UK English Male', 'David', 'Male'],
    henderson: ['Fred', 'Daniel', 'Alex'],
    you: ['Samantha', 'Alex'], jayden: ['Alex', 'Daniel'], mia: ['Tessa', 'Samantha'], karen: ['Karen', 'Moira', 'Samantha'],
  }[who] || [];
  for (const p of pref) { const v = voiceCache.find(v => v.name.includes(p)); if (v) return v; }
  return voiceCache[0];
}
if (window.speechSynthesis) speechSynthesis.onvoiceschanged = () => { voiceCache = null; };
function speak(text, who, opts = {}) {
  if (!Settings.voice || !Settings.sound || !window.speechSynthesis || who === 'narrator' || who === 'biscuit' || !who) return;
  try {
    const u = new SpeechSynthesisUtterance(text.replace(/[*_~]/g, ''));
    const v = pickVoice(who); if (v) u.voice = v;
    const P = { mom: [1.12, 1.05], dad: [0.75, 1.0], grandma: [1.35, 0.85], you: [1.4, 1.1], jayden: [1.0, 1.15], mia: [1.3, 1.1], henderson: [0.6, 0.85], karen: [1.2, 1.0] }[who] || [1, 1];
    u.pitch = P[0] + (opts.loud ? 0.2 : 0); u.rate = P[1] + (opts.loud ? 0.1 : 0);
    u.volume = opts.volume == null ? 1 : opts.volume;
    if (opts.interrupt !== false) speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch (e) {}
}

// ---------- HUD: clock + mood ----------
const START_MIN = 15 * 60 + 30; // 3:30 PM
function gameClockStr() {
  const tot = S ? (S.pcTime + S.pathTime) : 0;
  let m = START_MIN + Math.floor(tot / 60);
  let h = Math.floor(m / 60) % 24; const mm = m % 60;
  const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
  return `${h}:${String(mm).padStart(2, '0')} ${ap}`;
}
function showClock(on) { $('#clock').classList.toggle('hidden', !on); }
function showMood(on) { $('#moodbox').classList.toggle('hidden', !on); if (on) renderMood(); }
function moodName(m) { return m >= 75 ? 'happy' : m >= 55 ? 'neutral' : m >= 35 ? 'annoyed' : m >= 15 ? 'angry' : 'furious'; }
function renderMood() {
  if (!S) return;
  const f = $('#moodface').getContext('2d'); f.clearRect(0, 0, 64, 64);
  drawFace(f, 'mom', moodName(S.mood), 64);
  const fill = $('#moodfill'); fill.style.width = S.mood + '%';
  fill.style.background = S.mood >= 60 ? '#5ee08a' : S.mood >= 35 ? '#e8c547' : '#ff5d6c';
}
function addMood(d, why) {
  if (!S) return;
  S.mood = clamp(S.mood + d, 0, 100);
  renderMood();
  const b = $('#moodbox'); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump');
  if (why) toast((d >= 0 ? 'Mom 😊 +' : 'Mom 😠 ') + d + ' · ' + why, d >= 0 ? 'good' : 'bad');
}
setInterval(() => { if (!$('#clock').classList.contains('hidden')) $('#clock').textContent = gameClockStr(); }, 250);

// ---------- save / endings ----------
function newSave() {
  return { v: 1, phase: 'pc', pcTime: 0, path: null, pathTime: 0, chapter: 0, flags: {}, fired: {}, mood: 50, stats: {}, response: '', rtype: '', phone: null, hide: null, pdata: {}, gd: {} };
}
function save(quiet) {
  if (!S || S.phase === 'ending') return;
  saveJSON(SAVE_KEY, S);
  if (!quiet) flashSaved();
}
function loadSave() { const s = loadJSON(SAVE_KEY); return s && s.v === 1 ? s : null; }
function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} }
setInterval(() => { if (S && !G.paused && S.phase !== 'ending' && G.scene !== 'title') save(); }, 30000);
function stat(k, d = 1) { if (!S) return; S.stats[k] = (S.stats[k] || 0) + d; }

const ENDINGS = {
  // respond path
  momgd: { path: 'Respond', name: 'Mom Plays Geometry Dash', desc: 'You were so good that Mom asked to try your game. She got 3%. She will not stop.' },
  fairdeal: { path: 'Respond', name: 'Fair Deal', desc: 'Computer back tomorrow. Honestly? You earned it.' },
  grounded: { path: 'Respond', name: 'Grounded (One Week)', desc: 'Seven days. No screens. The dishes will remember what you did.' },
  router: { path: 'Respond', name: 'The Router Sleeps in Mom\'s Room', desc: 'The Wi-Fi now lives under Mom\'s pillow. Forever.' },
  // hide path
  foundyou: { path: 'Hide', name: 'FOUND YOU', desc: 'Thirty minutes under a bed. She found you anyway. She always does.' },
  sneeze: { path: 'Hide', name: 'Gesundheit', desc: 'Your hiding spot was great. Your sinuses were not.' },
  remote: { path: 'Hide', name: 'Remote Hero', desc: 'You found the TV remote that has been missing for four months. Mom forgot to be mad.' },
  surrender: { path: 'Hide', name: 'White Flag', desc: 'You crawled out on your own. Weirdly, that helped.' },
  dustbunny: { path: 'Hide', name: 'One With the Dust', desc: 'Silent as a ghost. She only found you because the dog gave you up.' },
  // phone path
  busted: { path: 'Phone', name: 'Screen Time: 0', desc: 'She took the phone. You can visit it on weekends.' },
  viral: { path: 'Phone', name: 'Viral', desc: 'Your video blew up. Mom is furious and a little bit proud.' },
  grandma: { path: 'Phone', name: 'Grandma\'s Favorite', desc: 'You helped Grandma with her phone. Grandma called Mom. Grandma outranks Mom.' },
  latenever: { path: 'Phone', name: 'Better Late Than Never', desc: 'You put the phone down and did the dishes. Mom almost fainted.' },
  hacker: { path: 'Phone', name: 'Wi-Fi Hacker', desc: 'You cracked every password she made. She is changing them to 40 random characters.' },
};
function endingsGot() { return loadJSON(END_KEY) || {}; }
function unlockEnding(id) { const e = endingsGot(); const isNew = !e[id]; e[id] = Date.now(); saveJSON(END_KEY, e); return isNew; }

// ---------- pause ----------
function togglePause(force) {
  if (G.scene === 'title' || G.scene === 'ending') return;
  G.paused = force != null ? force : !G.paused;
  const p = $('#pause');
  if (!G.paused) { p.classList.add('hidden'); if (window.Music) Music.resume(); return; }
  if (window.Music) Music.suspend();
  if (window.speechSynthesis) speechSynthesis.cancel();
  p.innerHTML = '';
  const b = (t, fn) => el('button', { class: 'pbtn', onclick: fn, text: t });
  const sndBtn = b('Sound: ' + (Settings.sound ? 'ON' : 'OFF'), () => { Settings.sound = !Settings.sound; saveSettings(); AudioX.applyVolume(); sndBtn.textContent = 'Sound: ' + (Settings.sound ? 'ON' : 'OFF'); });
  const vBtn = b('Mom\'s voice: ' + (Settings.voice ? 'ON' : 'OFF'), () => { Settings.voice = !Settings.voice; saveSettings(); vBtn.textContent = 'Mom\'s voice: ' + (Settings.voice ? 'ON' : 'OFF'); });
  const mBtn = b('Music: ' + (Settings.music ? 'ON' : 'OFF'), () => { Settings.music = !Settings.music; saveSettings(); AudioX.applyVolume(); mBtn.textContent = 'Music: ' + (Settings.music ? 'ON' : 'OFF'); });
  p.append(el('div', { class: 'pbox' }, el('h2', { text: 'PAUSED' }),
    b('Resume', () => togglePause(false)), sndBtn, vBtn, mBtn,
    b('Save', () => { save(); }),
    b('Save & quit to title', () => { save(true); togglePause(false); go('title'); })));
  p.classList.remove('hidden');
}


// ---------- global UI foley: hover ticks, typing, the physical mouse ----------
let lastHover = null;
addEventListener('pointerover', e => {
  const t = e.target.closest && e.target.closest('button,.icon,.papp-ic,.yt-card,.yt-next,.pthread,.pcm-row,.copt,.pchip,.yt-chip,.yt-style');
  if (t && t !== lastHover) { lastHover = t; if (window.AudioX) AudioX.sfx('hover'); }
});
addEventListener('pointerdown', () => { if (G.scene === 'pc' && window.AudioX) AudioX.sfx('mouse'); }, true);
addEventListener('pointerup', () => { if (G.scene === 'pc' && window.AudioX) AudioX.sfx('mouseup'); }, true);
addEventListener('keydown', e => {
  if (!window.AudioX || e.repeat) return;
  const inp = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
  const onPhone = e.target && e.target.closest && e.target.closest('.phone');
  if (inp && onPhone) { AudioX.sfx('phonekey'); return; }
  if (inp && G.scene === 'respond' && e.target.closest('.hw')) { AudioX.sfx('pencil'); return; }
  if (G.scene === 'pc' || inp) AudioX.sfx(e.code === 'Space' ? 'space' : 'key');
}, true);
