// Construction Simulator — game flow, input, HUD, the foreman's radio, wind, the crane landings, saving.
import * as THREE from '../vendor/three.module.js';
import { Audio } from './audio.js';
import { Sky, PRESETS } from './sky.js';
import { City } from './city.js';
import { Site } from './site.js';
import { Player, LANYARD } from './player.js';
import { ViewModel } from './view.js';
import { GAMES, drawCraneGauge } from './tasks.js';
import { SHIFTS, buildShift, overtimeShift, TASK_INFO, nodePos, edgeInfo, pathLen, NX, NZ, BAY, X0, Z0 } from './shifts.js';

const Q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const isMac = !!window.webkit?.messageHandlers?.gp;
const V3 = THREE.Vector3;

// ------------------------------------------------------------------ storage (wrapped: private windows can throw)
const store = {
  get(k, d) { try { const v = localStorage.getItem('csim.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('csim.' + k, JSON.stringify(v)); } catch { } },
};
const S = Object.assign({ music: 0.34, sfx: 0.95, sens: 1, invY: false, voice: true, shadows: true, res: 1 }, store.get('settings', {}));
const SAVE = Object.assign({ unlocked: 0, stars: {}, best: {}, pay: 0, topped: false, overtime: 0, done: 0, falls: 0, catches: 0 }, store.get('save', {}));
if (Q.has('unlock')) { SAVE.unlocked = 7; SAVE.topped = true; }
function save(flash = true) { store.set('save', SAVE); store.set('settings', S); if (flash) { const s = $('saved'); s.style.opacity = 1; setTimeout(() => s.style.opacity = 0, 1200); } }
setInterval(() => save(screen !== 'title'), 30000);

// ------------------------------------------------------------------ renderer + world
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: Q.has('shot') || Q.has('icon') });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = S.shadows; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.autoClear = false;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, 1, 0.08, 40000); scene.add(camera);
const headlamp = new THREE.SpotLight(0xfff2dc, 0, 45, 0.42, 0.55, 1.4); headlamp.position.set(0, 0.15, 0); camera.add(headlamp); camera.add(headlamp.target); headlamp.target.position.set(0, -0.3, -1);
const sky = new Sky(scene), city = new City(scene), site = new Site(scene);
const view = new ViewModel(), audio = new Audio(), player = new Player();
audio.musicVol = S.music; audio.sfxVol = S.sfx; audio.music = S.music > 0; audio.sfx = S.sfx > 0;
const fxc = $('fx'), fx = fxc.getContext('2d');
let W = 1, H = 1;
function resize() {
  W = innerWidth; H = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5) * S.res); renderer.setSize(W, H, false);
  camera.aspect = W / H; camera.updateProjectionMatrix();
  const d = Math.min(devicePixelRatio, 2); fxc.width = W * d; fxc.height = H * d; fx.setTransform(d, 0, 0, d, 0, 0);
}
addEventListener('resize', resize); resize();

// ------------------------------------------------------------------ input
const keys = new Set(), pressed = new Set();
let lookDX = 0, lookDY = 0, mouseHeld = false, clicked = false, lastKey = null, locked = false, macLocked = false;
const K = c => keys.has(c), P = c => pressed.has(c);
addEventListener('keydown', e => {
  audio.start();
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if (!e.repeat) { pressed.add(e.code); lastKey = e.code; }
  keys.add(e.code);
  if (e.code === 'Escape') {
    if (screen === 'play') { unlock(); pause(); }
    else if (screen === 'pause') resume();
    else if (['shifts', 'howto', 'settings'].includes(screen)) back();
  }
  if (e.code === 'Enter' && screen === 'brief') go();
  if (e.code === 'Enter' && screen === 'title') $('bStart').click();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouseHeld = false; });
canvas.addEventListener('mousedown', e => { audio.start(); if (screen === 'play' && !locked && !macLocked) { askLock(); return; } if (e.button === 0) { mouseHeld = true; clicked = true; } });
addEventListener('mouseup', e => { if (e.button === 0) mouseHeld = false; });
addEventListener('mousemove', e => { if (locked) { lookDX += e.movementX; lookDY += e.movementY; } });
addEventListener('contextmenu', e => e.preventDefault());
window.__look = (dx, dy) => { if (macLocked) { lookDX += dx; lookDY += dy; } };
window.__mouse = (b, down) => { if (!macLocked || b !== 0) return; mouseHeld = down; if (down) clicked = true; };
window.__unlocked = () => { if (macLocked) { macLocked = false; mouseHeld = false; if (screen === 'play') pause(); } };
function askLock() {
  if (Q.has('nolock')) return;
  if (isMac) { window.webkit.messageHandlers.gp.postMessage('lock'); macLocked = true; $('clickto').classList.add('hide'); return; }
  canvas.requestPointerLock?.();
}
function unlock() { if (document.pointerLockElement) document.exitPointerLock(); if (macLocked) { macLocked = false; window.webkit?.messageHandlers?.gp?.postMessage('unlock'); } }
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if (locked) $('clickto').classList.add('hide');
  else if (screen === 'play') pause();
});
$('clickto').onclick = () => { audio.start(); askLock(); };

// ------------------------------------------------------------------ screens
let screen = 'title', prevScreen = 'title';
const SCREENS = ['title', 'shifts', 'brief', 'pause', 'result', 'ending', 'settings', 'howto'];
function show(name) {
  if (name !== screen) prevScreen = screen;
  screen = name;
  for (const s of SCREENS) $(s).classList.toggle('hide', s !== name);
  $('hud').classList.toggle('hide', !(name === 'play' || name === 'pause'));
  $('clickto').classList.toggle('hide', !(name === 'play' && !locked && !macLocked && !Q.has('nolock')));
}
function back() { audio.click(); show(prevScreen === 'pause' ? 'pause' : (G && prevScreen !== 'title' ? prevScreen : 'title')); if (screen === 'title') refreshTitle(); }
document.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { audio.start(); audio.click(); }));

function refreshTitle() {
  const next = Math.min(SAVE.unlocked, SHIFTS.length - 1);
  $('bStart').textContent = SAVE.done ? `CLOCK IN · ${SHIFTS[next].name.toUpperCase()}` : 'CLOCK IN';
  $('bOver').disabled = !SAVE.topped; $('bOver').textContent = SAVE.topped ? `OVERTIME · LEVEL ${SAVE.overtime + 1}` : 'OVERTIME 🔒 (top out first)';
  $('tStats').innerHTML = SAVE.done ? `Shifts worked: <b>${SAVE.done}</b> · Earned: <b>$${SAVE.pay.toLocaleString()}</b> · Harness saves: <b>${SAVE.catches}</b>` : '';
  audio.setMood('title');
}
$('bStart').onclick = () => openBrief(Math.min(SAVE.unlocked, SHIFTS.length - 1));
$('bShifts').onclick = () => { buildShiftGrid(); show('shifts'); };
$('bOver').onclick = () => openBrief(-1);
$('bHow').onclick = () => show('howto');
$('bSet').onclick = () => openSettings();
$('shBack').onclick = () => { show('title'); refreshTitle(); };
$('hDone').onclick = () => back();
function buildShiftGrid() {
  const g = $('shGrid'); g.innerHTML = '';
  SHIFTS.forEach((s, i) => {
    const b = document.createElement('button'); b.className = 'sh' + (i > SAVE.unlocked ? ' lock' : '');
    const st = SAVE.stars[i] || 0;
    b.innerHTML = `<b>${i + 1}. ${s.name}</b><span class="m">Floor ${s.floor} · ${s.floor * 4} m · ${weatherName(s)}</span><span class="m">${s.tasks.length} jobs${SAVE.best[i] != null ? ` · best ${fmt(SAVE.best[i])} left` : ''}</span><span class="st">${i > SAVE.unlocked ? '🔒' : '★'.repeat(st) + '☆'.repeat(3 - st)}</span>`;
    b.disabled = i > SAVE.unlocked; b.onclick = () => openBrief(i);
    g.appendChild(b);
  });
  if (SAVE.topped) { const b = document.createElement('button'); b.className = 'sh'; b.innerHTML = `<b>Overtime</b><span class="m">Endless shifts on the next tower</span><span class="m">Level ${SAVE.overtime + 1}</span><span class="st">∞</span>`; b.onclick = () => openBrief(-1); g.appendChild(b); }
}
function weatherName(s) { return { 'morning': 'Clear morning', 'late-morning': 'Bright, breezy', 'noon': 'High noon', 'afternoon': 'Gusty afternoon', 'rain': 'Rain', 'golden': 'Sunset', 'night': 'Night', 'dawn': 'Dawn, strong wind' }[s.time] || s.time; }
const fmt = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

// settings
function openSettings() {
  $('sMus').value = S.music; $('sSfx').value = S.sfx; $('sSens').value = S.sens; $('sInv').checked = S.invY; $('sVoice').checked = S.voice; $('sShadow').checked = S.shadows; $('sRes').value = S.res;
  const lab = () => { $('vMus').textContent = Math.round(S.music * 100); $('vSfx').textContent = Math.round(S.sfx * 100); $('vSens').textContent = S.sens.toFixed(2); $('vRes').textContent = Math.round(S.res * 100) + '%'; };
  lab();
  $('sMus').oninput = () => { S.music = +$('sMus').value; audio.setMusic(S.music); lab(); };
  $('sSfx').oninput = () => { S.sfx = +$('sSfx').value; audio.setSfx(S.sfx); lab(); };
  $('sSens').oninput = () => { S.sens = +$('sSens').value; lab(); };
  $('sInv').onchange = () => S.invY = $('sInv').checked;
  $('sVoice').onchange = () => S.voice = $('sVoice').checked;
  $('sShadow').onchange = () => { S.shadows = $('sShadow').checked; renderer.shadowMap.enabled = S.shadows; scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); }); };
  $('sRes').oninput = () => { S.res = +$('sRes').value; resize(); lab(); };
  show('settings');
}
$('sDone').onclick = () => { save(false); back(); };

// ------------------------------------------------------------------ setting the scene for a shift
let G = null;
let sceneKey = '';
function setupScene(def, L) {
  const preset = PRESETS[def.time];
  sky.apply(def.time, renderer);
  city.setNight(preset.night, preset);
  site.build(L, preset);
  site.rain.visible = !!def.rain;
  sky.follow(new V3(0, site.H - 4, 0));
  headlamp.intensity = preset.night >= 1 ? 60 : 0;
  sceneKey = def.name;
  return preset;
}
function shiftDef(idx) { return idx < 0 ? overtimeShift(SAVE.overtime + 1) : SHIFTS[idx]; }
function openBrief(idx) {
  const def = shiftDef(idx), L = buildShift(def, def.overtime || 0);
  const preset = setupScene(def, L);
  G = { idx, def, L, preset, state: 'brief', H: site.H, time: L.limit, limit: L.limit, strikes: 0, ti: 0, t: 0, mini: null, crane: null, radioQ: [], radioCur: null, said: {}, penalties: 0, shake: 0, fade: 0 };
  initWind();
  player.setWorld(L, site); player.reset(site.spawn, -Math.PI / 2);
  $('bName').textContent = (idx >= 0 ? `Shift ${idx + 1}: ` : '') + def.name;
  const wk = Math.round(G.wind.base * 3.6);
  $('bFacts').innerHTML = `<div><small>Floor</small><b>${def.floor}</b></div><div><small>Height</small><b>${site.H} m</b></div><div><small>Weather</small><b>${weatherName(def)}</b></div><div><small>Wind</small><b>${wk}–${Math.round(wk + G.wind.peak * 3.6)} km/h</b></div><div><small>Clock</small><b>${fmt(L.limit)}</b></div>`;
  $('bJobs').innerHTML = L.tasks.map(t => `<li>${TASK_INFO[t.type].icon} ${TASK_INFO[t.type].name}</li>`).join('');
  // type the foreman's lines in
  const R = $('bRadio'); R.textContent = '';
  const text = def.brief.map(s => '“' + s + '”').join('\n'); let k = 0;
  clearInterval(openBrief.iv); openBrief.iv = setInterval(() => { k += 2; R.textContent = text.slice(0, k); if (k >= text.length) clearInterval(openBrief.iv); }, 16);
  R.style.whiteSpace = 'pre-line';
  audio.radio(true); setTimeout(() => audio.radio(false), 1200);
  show('brief'); audio.setMood('quiet');
}
$('brBack').onclick = () => { show('title'); refreshTitle(); };
$('brGo').onclick = () => go();
function go() {
  if (!G) return;
  clearInterval(openBrief.iv);
  G.state = 'play'; show('play'); askLock();
  audio.start(); audio.setMood('work');
  radio(['Alright, let\'s get to work.', 'Clock\'s running. Go.', 'Let\'s see what you got.'][Math.floor(Math.random() * 3)]);
}
function pause() { if (!G || G.state === 'over') return; keys.clear(); mouseHeld = false; show('pause'); audio.weldOff(); }
function resume() { show('play'); askLock(); }
$('pRes').onclick = () => resume();
$('pRestart').onclick = () => { const i = G.idx; openBrief(i); };
$('pSet').onclick = () => openSettings();
$('pQuit').onclick = () => { G = null; audio.weldOff(); audio.craneOff(); show('title'); refreshTitle(); };

// ------------------------------------------------------------------ wind
function initWind() {
  const d = G.def, hk = Math.min(1, G.H / 284);
  G.wind = { dir: Math.random() * Math.PI * 2, base: (2.5 + d.wind * 9) * (0.75 + 0.5 * hk), peak: (5 + d.gusts * 14) * (0.8 + 0.4 * hk), gust: 0, phase: 'calm', t: 0, next: 9 + Math.random() * 5, gdir: 0, cur: 0, vec: new V3(), told: false };
}
function updateWind(dt) {
  const w = G.wind, d = G.def;
  w.t += dt; w.next -= dt;
  w.dir += Math.sin(G.t * 0.05) * dt * 0.03;
  if (w.phase === 'calm' && w.next <= 0) { w.phase = 'warn'; w.pt = 0; w.amp = w.peak * (0.65 + Math.random() * 0.55); w.gdir = (Math.random() - 0.5) * 1.0; audio.gustWarn(Math.min(1, w.amp / 14)); if (!w.told && player.mode === 'beam') { w.told = true; radio('Gust coming! Get low on that beam!', true); } }
  if (w.phase === 'warn') { w.pt += dt; if (w.pt > 1.4) { w.phase = 'gust'; w.pt = 0; w.hold = 1.2 + Math.random() * 1.6; } }
  if (w.phase === 'gust') {
    w.pt += dt; const rise = 0.8, hold = w.hold, fall = 2.2;
    w.gust = w.pt < rise ? w.amp * (w.pt / rise) : w.pt < rise + hold ? w.amp * (1 + 0.12 * Math.sin(w.pt * 9)) : Math.max(0, w.amp * (1 - (w.pt - rise - hold) / fall));
    if (w.pt > rise + hold + fall) { w.phase = 'calm'; w.gust = 0; w.next = (18 - 10 * d.gusts) * (0.7 + 0.6 * Math.random()); }
  }
  const base = w.base * (1 + 0.18 * Math.sin(G.t * 0.7) * Math.sin(G.t * 0.23 + 1));
  w.cur = base + w.gust;
  const a = w.dir + w.gdir * (w.gust / Math.max(1, w.amp || 1));
  w.vec.set(Math.cos(a) * w.cur, 0, Math.sin(a) * w.cur);
}

// ------------------------------------------------------------------ the foreman's radio
let voice = null;
function pickVoice() { try { const vs = speechSynthesis.getVoices(); voice = vs.find(v => /Fred|Ralph|Alex|Daniel|Aaron|Tom/i.test(v.name) && /en/i.test(v.lang)) || vs.find(v => /en[-_]US/i.test(v.lang)) || null; } catch { } }
try { speechSynthesis.onvoiceschanged = pickVoice; pickVoice(); } catch { }
function radio(text, urgent = false) {
  if (!G) return;
  if (urgent) G.radioQ.unshift(text); else G.radioQ.push(text);
  if (G.radioQ.length > 3) G.radioQ.length = 3;
}
function sayOnce(key, text, cooldown = 1e9) { const t = G.said[key]; if (t != null && G.t - t < cooldown) return; G.said[key] = G.t; radio(text); }
function updateRadio(dt) {
  if (G.radioCur) {
    G.radioCur.t -= dt;
    if (G.radioCur.t <= 0) { G.radioCur = null; audio.radio(false); $('sub').classList.add('hide'); }
    return;
  }
  const text = G.radioQ.shift(); if (!text) return;
  const dur = 1.6 + text.length * 0.058;
  G.radioCur = { text, t: dur };
  audio.radio(true);
  $('sub').innerHTML = `<b>FOREMAN:</b>${text}`; $('sub').classList.remove('hide');
  if (S.voice && window.speechSynthesis && !Q.has('mute')) {
    try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); if (voice) u.voice = voice; u.rate = 1.06; u.pitch = 0.82; u.volume = Math.min(1, S.sfx); speechSynthesis.speak(u); } catch { audio.mumble(dur - 0.5); }
  } else audio.mumble(Math.min(3, dur - 0.6));
}

// ------------------------------------------------------------------ messages, strikes, penalties
function big(text, small = '', sec = 1.8) { $('big').innerHTML = text + (small ? `<small>${small}</small>` : ''); $('big').classList.remove('hide'); clearTimeout(big.to); big.to = setTimeout(() => $('big').classList.add('hide'), sec * 1000); }
function penalty(sec) {
  G.time -= sec; G.penalties += sec;
  const p = $('pen'); p.textContent = `−${sec}s`; p.style.opacity = 1; clearTimeout(penalty.to); penalty.to = setTimeout(() => p.style.opacity = 0, 900);
}
function strike(why) {
  G.strikes++; audio.strike(); G.shake = 0.4;
  big(`Strike ${G.strikes}`, why, 2.4);
  if (G.strikes >= 3) { radio("That's three. Pack it up, you're done for the day.", true); setTimeout(() => G && G.state !== 'over' && fail('fired'), 1800); }
  else radio(G.strikes === 1 ? "That's one. Get it together." : "That's two. One more and you're going home.", true);
}

// ------------------------------------------------------------------ jobs
const curTask = () => G && G.L.tasks[G.ti];
function taskPos(T) { const n = nodePos(T.node.i, T.node.j); return new V3(n.x, G.H, n.z); }
function prepareCrane(T) {
  if (G.crane) return;
  site.attachLoad(T.edge, T.type === 'top' ? 'top' : 'beam');
  const E = edgeInfo(T.edge);
  site.crane.tgtSafeY = G.H + 14;
  site.crane.goTo(new V3(E.mid.x, G.H + 6.2, E.mid.z));
  G.crane = { T, E, phase: 'deliver', t: 0, told: false };
  audio.craneOn();
}
function craneReady() { const C = G.crane; if (!C) return false; const E = C.E, h = site.crane.hookPos; return !site.crane.moving && Math.hypot(h.x - E.mid.x, h.z - E.mid.z) < 0.6 && Math.abs(h.y - (G.H + 6.2)) < 0.5; }
function beginTask(T) {
  G.state = 'task'; player.mode = 'task'; player.beam = null;
  view.setTool(T.type);
  if (T.type === 'crane' || T.type === 'top') {
    const C = G.crane; C.phase = 'lower'; C.t = 0; C.amp = T.p.amp; C.off = 0; C.ph = Math.random() * 6; C.msg = null; C.focus = 0.8;
    site.crane.goTo(new V3(C.E.mid.x, G.H + 5.6, C.E.mid.z)); audio.craneOn();
    // step back off the column so the beam can come down in front of you
    const n = taskPos(T), dir = new V3(C.E.mid.x - n.x, 0, C.E.mid.z - n.z).normalize();
    player.pos.set(n.x - dir.x * 0.28, G.H, n.z - dir.z * 0.28); C.dir = dir; C.from = n;
  } else {
    G.mini = new GAMES[T.type](T.p, audio);
    G.focus = taskPos(T).add(player.forward.multiplyScalar(0.35)).add(new V3(0, -0.25, 0));
  }
}
function completeTask() {
  const T = curTask();
  audio.taskDone(); G.mini = null; view.setTool(null);
  G.state = 'play'; player.mode = 'free';
  G.ti++;
  const next = curTask();
  if (!next) return win();
  if (Math.random() < 0.55) radio(['Nice work.', 'Good. Next one.', 'That\'ll hold. Keep moving.', 'Inspector\'ll like that. Next.', 'Alright. Don\'t stop now.'][Math.floor(Math.random() * 5)]);
  big('✓ ' + TASK_INFO[T.type].name, `Next: ${TASK_INFO[next.type].name}`, 1.6);
}
function updateCraneTask(dt) {
  const C = G.crane, L = site.load, T = C.T, p = T.p;
  C.t += dt;
  if (C.msg) C.msg.t -= dt;
  const axis = C.E.axis === 'x' ? new V3(0, 0, 1) : new V3(1, 0, 0);   // sideways: what the wind pushes on
  if (C.phase === 'lower') {
    L.sway += (C.amp * 0.6 * Math.sin(C.t * 2) - L.sway) * dt * 2;
    if (!site.crane.moving && C.t > 0.5) { C.phase = 'swing'; C.t = 0; audio.craneOff(); radio(T.type === 'top' ? 'Easy… easy… this is the one everybody signed.' : 'Take the tag line. Tell me when.'); }
  } else if (C.phase === 'swing') {
    C.ph += dt * Math.PI * 2 / p.period * (1 + 0.1 * Math.sin(C.t * 0.6));
    const wa = Math.abs(G.wind.vec.dot(axis));
    C.amp += (p.amp * (0.85 + wa / 18) - C.amp) * dt * 0.4;
    C.off = C.amp * Math.sin(C.ph) + 0.12 * C.amp * Math.sin(C.ph * 2.7 + 1);
    L.sway = C.off; L.yawWob = 0.05 * Math.sin(C.ph * 0.7 + 2);
    if (Math.random() < dt * 0.5) audio.creak(0.3);
    if (P('Space') || clicked) {
      if (Math.abs(C.off) <= p.tol) { C.phase = 'land'; C.t = 0; C.off0 = C.off; audio.craneOn(); }
      else { C.phase = 'hit'; C.t = 0; C.off0 = C.off; }
    }
  } else if (C.phase === 'land') {
    const k = Math.min(1, C.t / 0.9);
    L.sway = C.off0 * (1 - k); L.yawWob *= 0.9; L.off.y = -3.0 * (1 - Math.pow(1 - k, 2));
    if (k >= 1 && !C.landed) {
      C.landed = true; audio.clang(1.1); audio.craneOff(); G.shake = 0.25;
      if (T.type === 'top') { L.landed = true; L.released = true; audio.airHorn(); radio('THAT\'S IT! SHE\'S TOPPED OUT!', true); }
      else { G.L.edges.set(T.edge, 'up'); site.refreshBeams(); site.dropLoad(); player.setWorld(G.L, site); }
      site.crane.tgtSafeY = null; site.crane.goTo(new V3(site.crane.base.x - 4, G.H + 16, site.crane.base.z + 10));
    }
    if (C.t > 1.6) { G.crane = null; completeTask(); }
  } else if (C.phase === 'hit') {
    const k = Math.min(1, C.t / 0.5);
    L.sway = C.off0; L.off.y = -2.6 * k * k;
    if (k >= 1 && !C.hitDone) { C.hitDone = true; audio.clang(1.4, 0.2); G.shake = 0.6; penalty(p.pen); strike('Swung the beam into a column'); C.msg = { text: 'BANG — MISSED THE SLOT', good: false, t: 1.4 }; }
    if (C.t > 0.5) L.off.y = -2.6 + Math.min(2.6, (C.t - 0.5) * 2.2);
    if (C.t > 1.6) { C.phase = 'swing'; C.t = 0; C.hitDone = false; L.off.y = 0; C.amp = p.amp * 1.25; }
  }
}

// ------------------------------------------------------------------ end of shift
function fail(why) {
  if (!G || G.state === 'over') return;
  G.state = 'over'; G.mini = null; view.setTool(null); unlock(); audio.weldOff(); audio.craneOff(); audio.setMood('quiet');
  const T = { time: ["Out of time", "The crane operator's gone home and the floor isn't finished. Tomorrow you'll be faster."], fired: ['Sent home', 'Three strikes. On the iron, mistakes get people hurt.'], fell: ['You fell', 'You weren\'t clipped in. 100% tie-off, every column, every time.'] }[why];
  $('rBig').textContent = T[0]; $('rBig').style.color = '#ff5a4a'; $('rWhy').textContent = T[1];
  $('rStars').textContent = '';
  const done = G.ti, tot = G.L.tasks.length;
  $('rLines').innerHTML = `<div><span>Jobs finished</span><b>${done} / ${tot}</b></div><div><span>Strikes</span><b>${G.strikes}</b></div><div><span>Seconds lost to mistakes</span><b>${Math.round(G.penalties)}</b></div>`;
  $('rNext').classList.add('hide'); $('rRetry').classList.remove('hide');
  if (why === 'fell') SAVE.falls++;
  save(false);
  setTimeout(() => show('result'), why === 'fell' ? 200 : 600);
}
function win() {
  G.state = 'over'; unlock(); audio.setMood('end'); audio.airHorn();
  const left = Math.max(0, G.time), stars = 1 + (G.strikes === 0 ? 1 : 0) + (left >= G.limit * 0.25 ? 1 : 0);
  const pay = Math.round(432 + G.def.floor * 6 + left * 1.5 - G.strikes * 50);
  SAVE.pay += pay; SAVE.done++;
  const idx = G.idx;
  if (idx >= 0) {
    SAVE.stars[idx] = Math.max(SAVE.stars[idx] || 0, stars);
    SAVE.best[idx] = Math.max(SAVE.best[idx] ?? 0, left);
    SAVE.unlocked = Math.max(SAVE.unlocked, Math.min(SHIFTS.length - 1, idx + 1));
  } else SAVE.overtime++;
  const topped = idx === SHIFTS.length - 1 && !SAVE.topped;
  if (idx === SHIFTS.length - 1) SAVE.topped = true;
  save(false);
  radio(['That\'s the floor. Good work up there.', 'Done. Go get a beer, you earned it.', 'Floor\'s finished. See you tomorrow, one higher.'][Math.floor(Math.random() * 3)], true);
  const lines = `<div><span>Time left on the clock</span><b>${fmt(left)}</b></div><div><span>Strikes</span><b>${G.strikes}</b></div><div><span>Seconds lost to mistakes</span><b>${Math.round(G.penalties)}</b></div><div><span>Pay for the shift</span><b>$${pay}</b></div><div><span>Total earned</span><b>$${SAVE.pay.toLocaleString()}</b></div>`;
  if (topped || (idx === SHIFTS.length - 1)) {
    $('eLines').innerHTML = lines;
    setTimeout(() => show('ending'), 3500);
    return;
  }
  $('rBig').textContent = 'Shift complete'; $('rBig').style.color = '#6fe08a';
  $('rWhy').textContent = `${G.def.name} · Floor ${G.def.floor}`;
  $('rStars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  $('rLines').innerHTML = lines + `<div><span>Stars</span><b>finished${G.strikes === 0 ? ' · no strikes' : ''}${left >= G.limit * 0.25 ? ' · fast' : ''}</b></div>`;
  $('rNext').classList.remove('hide');
  setTimeout(() => show('result'), 1600);
}
$('rRetry').onclick = () => openBrief(G.idx);
$('rNext').onclick = () => openBrief(G.idx < 0 ? -1 : Math.min(G.idx + 1, SHIFTS.length - 1));
$('rTitle').onclick = () => { G = null; show('title'); refreshTitle(); setupTitleScene(); };
$('eTitle').onclick = () => { G = null; show('title'); refreshTitle(); setupTitleScene(); };
$('eOver').onclick = () => openBrief(-1);

// ------------------------------------------------------------------ per-frame game logic
function playerEvents() {
  for (const e of player.events) {
    if (e.step) audio.step(e.step, e.hard);
    else if (e === 'clip') { audio.clip(); }
    else if (e === 'unclip') audio.unclip();
    else if (e === 'autounclip') audio.unclip();
    else if (e === 'taut') { audio.lanyardTaut(); big('', 'Lanyard\'s tight. Clip on at the next column <kbd>C</kbd>', 1.4); }
    else if (e === 'onbeam') { audio.step('beam', 1); if (!player.clip) sayOnce('tie', ['Tie off! Clip in before you step out there!', 'Hey! Where\'s your lanyard?', 'You\'re not clipped in, rookie.'][Math.floor(Math.random() * 3)], 30); }
    else if (e === 'slip') { audio.slip(); G.shake = 0.25; }
    else if (e === 'grab') { audio.grab(); G.shake = 0.3; }
    else if (e === 'climb') audio.climb();
    else if (e === 'climbed') { audio.step('beam', 1); big('', 'Back on the beam', 1); }
    else if (e === 'caught') { audio.harnessCatch(); G.shake = 0.8; SAVE.catches++; G.catchT = 0; strike('Your harness caught you'); }
    else if (e === 'thud') { audio.step('deck', 1); audio.tone({ f: 60, f2: 30, dur: 0.5, vol: 0.6 }); G.shake = 1; G.landT = 0; }
    else if (e === 'fall') { audio.fall(); audio.setMood('fall'); G.state = 'falling'; G.fallT = 0; G.landT = null; }
  }
}
let craneSoundOn = false;
function updateGame(dt) {
  G.t += dt;
  updateWind(dt); updateRadio(dt);
  const cur = curTask();
  const inTask = G.state === 'task';
  const lookLocked = inTask && G.mini;
  const inp = {
    f: K('KeyW') || K('ArrowUp'), b: K('KeyS') || K('ArrowDown'), l: K('KeyA') || K('ArrowLeft'), r: K('KeyD') || K('ArrowRight'),
    run: K('ShiftLeft') || K('ShiftRight'), crouch: K('KeyX') || K('ControlLeft') || K('ControlRight'), clipHeld: K('KeyC') && !inTask,
    grabPressed: P('Space') || clicked, look: lookLocked ? { dx: 0, dy: 0 } : { dx: lookDX, dy: lookDY }, sens: S.sens, invY: S.invY,
  };
  if (G.state === 'falling') { inp.look = { dx: 0, dy: 0 }; }
  player.update(dt, inp, G.wind.vec, G.def.diff + (G.def.overtime || 0) * 0.06, !!G.def.rain);
  playerEvents();
  // aim the camera at the job while working on it
  if (lookLocked && G.focus) aimAt(G.focus, dt, 5);
  // during a crane landing the view follows the swinging beam until you take over with the mouse
  if (inTask && G.crane && site.load) { if (Math.abs(lookDX) + Math.abs(lookDY) > 2) G.crane.focus = -1; if (G.crane.focus > -1 && G.crane.dir) { const f = G.crane.from; aimAt(new V3(f.x + G.crane.dir.x * 4.5, G.H + 2.3, f.z + G.crane.dir.z * 4.5), dt, 3); } }
  // the clock
  if (G.state !== 'falling') { G.time -= dt; if (G.time <= 0) { G.time = 0; if (G.state !== 'over') return fail('time'); } }
  if (G.time < 60 && !G.said.low) { G.said.low = G.t; radio('Sixty seconds! Move it!', true); }
  // harness catch: dangle, then the crew hauls you back up
  if (player.mode === 'caught') {
    G.catchT += dt;
    if (G.catchT > 2.6) G.fade = Math.min(1, (G.catchT - 2.6) / 0.6);
    if (G.catchT > 3.4) { player.rescue(); G.fade = 0; G.state = 'play'; radio('We got you. Shake it off and get back to work.'); }
  }
  if (G.state === 'falling') {
    G.fallT += dt;
    // all the way down: fade out in the last few metres, then the shift's over
    G.fade = Math.min(1, Math.max(0, 1 - (player.heightLeft() - 3) / 22, G.landT != null ? 1 : 0));
    if (G.landT != null) { G.landT += dt; if (G.landT > 0.8) fail('fell'); }
    if (G.fallT > 20) fail('fell');
  }
  // jobs
  if (cur && (cur.type === 'crane' || cur.type === 'top')) prepareCrane(cur);
  if (site.crane.moving !== craneSoundOn) { craneSoundOn = site.crane.moving; if (craneSoundOn) audio.craneOn(); else audio.craneOff(); }
  if (G.crane && G.crane.phase === 'deliver' && craneReady() && !G.crane.told) { G.crane.told = true; radio(cur.type === 'top' ? 'Last beam\'s on the hook. Flag and all.' : 'Beam\'s on the hook. Come land it.'); }
  let prompt = null;
  if (cur && G.state === 'play') {
    const tp = taskPos(cur);
    site.setMarker(tp);
    const d = Math.hypot(player.pos.x - tp.x, player.pos.z - tp.z);
    if (d < 1.25 && player.mode === 'free') {
      const isCrane = cur.type === 'crane' || cur.type === 'top';
      if (isCrane && !craneReady()) prompt = 'Crane is bringing the beam in…';
      else { prompt = `<kbd>E</kbd> ${TASK_INFO[cur.type].verb}`; if (P('KeyE')) beginTask(cur); }
    }
  } else site.setMarker(null);
  if (G.state === 'task') {
    site.setMarker(null);
    if (G.mini) {
      G.mini.update(dt, { space: P('Space'), spaceHeld: K('Space'), click: clicked, mouseHeld, mdx: lookDX, mdy: lookDY, key: lastKey });
      for (const e of G.mini.take()) { if (e.type === 'penalty') penalty(e.sec); else if (e.type === 'strike') strike(e.msg); else if (e.type === 'done') { completeTask(); break; } }
    } else if (G.crane) updateCraneTask(dt);
  }
  // anchors
  if (!prompt && (player.mode === 'free' || player.mode === 'beam')) {
    const a = player.nearAnchor();
    if (a && a !== player.clip) prompt = 'Hold <kbd>C</kbd> to clip in here';
  }
  G.prompt = prompt;
  // music pressure
  const press = Math.min(1, (1 - G.time / G.limit) * 0.55 + (G.time < 45 ? 0.35 : 0) + (player.mode === 'beam' ? 0.15 : 0) + (G.state === 'task' ? 0.15 : 0) + G.wind.gust / 40);
  audio.update(dt, { wind: G.wind.cur / 26, gust: G.wind.gust / 22, height: G.H, rain: G.def.rain ? 1 : 0, night: G.preset.night >= 1, city: 1, onSite: true, fear: player.mode === 'beam' ? Math.abs(player.theta) : player.mode === 'slip' || player.mode === 'hang' ? 1 : 0, intensity: press });
}
function aimAt(p, dt, k) {
  const e = player.eye(), d = p.clone().sub(e);
  const yaw = Math.atan2(-d.x, -d.z), pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
  let dy = ((yaw - player.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  player.yaw += dy * Math.min(1, dt * k); player.pitch += (pitch - player.pitch) * Math.min(1, dt * k);
}

// ------------------------------------------------------------------ HUD
const compass = $('compass').getContext('2d');
let hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).innerHTML = v; } }
function toggle(id, on) { const k = id + ':v'; if (hudCache[k] !== on) { hudCache[k] = on; $(id).classList.toggle('hide', !on); } }
function updateHUD() {
  if (!G) return;
  setText('hName', (G.idx >= 0 ? `Shift ${G.idx + 1} · ` : '') + G.def.name);
  setText('hFloor', `Floor ${G.def.floor} · ${G.H} m up`);
  setText('clock', fmt(G.time));
  $('clock').classList.toggle('low', G.time < 30);
  document.querySelectorAll('#strikes i').forEach((el, i) => el.classList.toggle('on', i < G.strikes));
  // jobs
  const cur = curTask();
  let jl = '';
  G.L.tasks.forEach((t, i) => {
    const info = TASK_INFO[t.type], st = i < G.ti ? 'done' : i === G.ti ? 'cur' : '';
    let dist = ''; if (i === G.ti) { const tp = taskPos(t); dist = `<em>${Math.round(Math.hypot(player.pos.x - tp.x, player.pos.z - tp.z))} m</em>`; }
    jl += `<div class="j ${st}"><span>${info.icon}</span><span>${info.name}</span>${dist}</div>`;
  });
  setText('jobList', jl);
  // wind
  const w = G.wind;
  setText('wSpeed', String(Math.round(w.cur * 3.6)));
  toggle('gust', w.phase === 'warn' || (w.phase === 'gust' && w.pt < 1.5));
  const c = compass; c.clearRect(0, 0, 108, 108);
  c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 2; c.beginPath(); c.arc(54, 54, 46, 0, 7); c.stroke();
  c.fillStyle = 'rgba(255,255,255,.6)'; c.font = '700 10px system-ui'; c.textAlign = 'center';
  const rel = a => a - (-player.yaw - Math.PI / 2);   // world angle → screen angle (up = where you look)
  [['N', -Math.PI / 2], ['E', 0], ['S', Math.PI / 2], ['W', Math.PI]].forEach(([n, a]) => { const r = rel(a) - Math.PI / 2; c.fillText(n, 54 + Math.cos(r) * 38, 58 + Math.sin(r) * 38); });
  const wa = Math.atan2(w.vec.z, w.vec.x), r = rel(wa) - Math.PI / 2, L = 12 + Math.min(1, w.cur / 25) * 22;
  c.save(); c.translate(54, 54); c.rotate(r);
  c.strokeStyle = w.phase === 'gust' ? '#ff5a4a' : '#f2c414'; c.fillStyle = c.strokeStyle; c.lineWidth = 4; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-L, 0); c.lineTo(L, 0); c.stroke(); c.beginPath(); c.moveTo(L + 6, 0); c.lineTo(L - 6, -7); c.lineTo(L - 6, 7); c.fill(); c.restore();
  // harness
  const hs = $('harness');
  const on = !!player.clip;
  const onBeam = player.mode === 'beam';
  const hk = on ? `on|${player.lanyardLen().toFixed(1)}` : `off|${onBeam}`;
  if (hudCache.harness !== hk) {
    hudCache.harness = hk;
    hs.className = on ? 'on' : 'off' + (onBeam ? ' warn' : '');
    hs.innerHTML = on ? `CLIPPED IN<small>lanyard ${player.lanyardLen().toFixed(1)} / ${LANYARD} m</small>` : `UNCLIPPED<small>hold <kbd>C</kbd> at a column</small>`;
  }
  updateArrow(cur);
  // prompt / clip ring
  toggle('prompt', !!G.prompt && G.state !== 'task'); if (G.prompt) setText('prompt', G.prompt);
  toggle('clipring', player.clipProgress > 0);
  if (player.clipProgress > 0) $('clipArc').setAttribute('stroke-dashoffset', String(138.2 * (1 - Math.min(1, player.clipProgress))));
  // balance
  toggle('bal', player.mode === 'beam');
  if (player.mode === 'beam') $('balKnob').style.left = (50 + Math.max(-1, Math.min(1, player.theta)) * 50) + '%';
  // slip / hang
  const sl = player.mode === 'slip', hg = player.mode === 'hang';
  toggle('grab', sl || hg);
  if (sl) { $('grabBar').style.width = Math.max(0, 100 * (1 - player.slipAge / player.slipT)) + '%'; setText('grabTxt', 'YOU\'RE SLIPPING'); }
  if (hg) { $('grabBar').style.width = Math.max(0, 100 * player.grip) + '%'; setText('grabTxt', `TAP SPACE TO CLIMB UP · ${Math.round(player.climb * 100)}%`); }
  toggle('cross', G.state === 'play' && player.mode === 'free' || player.mode === 'beam');
  // vignette
  const vig = player.mode === 'beam' ? Math.max(0, Math.abs(player.theta) - 0.45) * 1.6 : sl || hg ? 0.85 : player.mode === 'caught' ? 0.6 : 0;
  $('vig').style.opacity = Math.min(1, vig);
  $('fade').style.opacity = G.fade || 0;
}

// ------------------------------------------------------------------ the guide arrow
// Points at the next column on the walkable route to the current job (so it never sends you over thin air),
// floating above it when it's on screen, or pinned to the screen edge pointing the way when it isn't.
function waypoint(T) {
  const tp = taskPos(T);
  if (Math.hypot(player.pos.x - tp.x, player.pos.z - tp.z) < 1.5) return { p: tp, last: true };
  const i = Math.max(0, Math.min(NX, Math.round((player.pos.x - X0) / BAY))), j = Math.max(0, Math.min(NZ, Math.round((player.pos.z - Z0) / BAY)));
  const r = pathLen({ deck: G.L.deck, edges: G.L.edges }, { i, j }, T.node);
  const path = r.path || [T.node];
  const at = k => { const n = nodePos(path[k].i, path[k].j); return new V3(n.x, G.H, n.z); };
  let k = 0;
  if (path.length > 1 && (player.pos.distanceTo(at(0)) < 1.0 || player.pos.distanceTo(at(1)) < BAY - 0.2)) k = 1;
  return { p: at(k), last: k === path.length - 1, left: r.len };
}
function updateArrow(T) {
  const show = !!T && G.state === 'play' && (player.mode === 'free' || player.mode === 'beam');
  toggle('arrow', show); toggle('arrowLab', show);
  if (!show) return;
  const wp = waypoint(T), tp = taskPos(T);
  const total = Math.round(Math.hypot(player.pos.x - tp.x, player.pos.z - tp.z));
  const bob = Math.sin(performance.now() / 180) * 0.12;
  const v = wp.p.clone().add(new V3(0, (wp.last ? 2.4 : 1.6) + bob, 0)).project(camera);
  const ar = $('arrow'), lab = $('arrowLab');
  const behind = v.z > 1;
  let x = (v.x * 0.5 + 0.5) * W, y = (-v.y * 0.5 + 0.5) * H;
  const m = 70, onScreen = !behind && x > m && x < W - m && y > m && y < H - m;
  if (onScreen) {
    ar.style.transform = `translate(${x}px, ${y}px) rotate(180deg)`;     // pointing down at the spot
    lab.style.transform = `translate(${x}px, ${y - 64}px) translate(-50%, 0)`;
  } else {
    // pin to the edge, pointing toward it
    let dx = x - W / 2, dy = y - H / 2; if (behind) { dx = -dx; dy = -dy; if (Math.abs(dx) + Math.abs(dy) < 1) dy = H; }
    const s = Math.min((W / 2 - m) / Math.max(1e-3, Math.abs(dx)), (H / 2 - m) / Math.max(1e-3, Math.abs(dy)));
    x = W / 2 + dx * s; y = H / 2 + dy * s;
    const ang = Math.atan2(dy, dx) * 180 / Math.PI + 90;
    ar.style.transform = `translate(${x}px, ${y}px) rotate(${ang}deg)`;
    lab.style.transform = `translate(${x}px, ${y + 36}px) translate(-50%, 0)`;
  }
  setText('arrowLab', wp.last ? `${TASK_INFO[T.type].icon} ${total} m` : `${total} m`);
}

// ------------------------------------------------------------------ title backdrop
function setupTitleScene() {
  const idx = Math.min(SAVE.unlocked, SHIFTS.length - 1), def = SHIFTS[idx];
  setupScene(def, buildShift(def, 0));
  if (G) G = null;
}
let orbit = 0.6;
function updateTitle(dt) {
  orbit += dt * 0.035;
  const Hh = site.H, r = 62;
  camera.position.set(Math.cos(orbit) * r, Hh + 14 + Math.sin(orbit * 0.7) * 5, Math.sin(orbit) * r);
  camera.lookAt(0, Hh - 6, 0);
  audio.update(dt, { wind: 0.4, gust: 0.1 + 0.1 * Math.sin(orbit * 3), height: Hh, rain: site.rain.visible ? 1 : 0, night: site.night >= 1, city: 1, onSite: false, fear: 0, intensity: 0 });
}

// ------------------------------------------------------------------ main loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
  const playing = G && screen === 'play' && G.state !== 'brief' && G.state !== 'over';
  if (playing) updateGame(dt);
  else if (G && G.state === 'over') { updateRadio(dt); audio.update(dt, { wind: G.wind.cur / 26, gust: G.wind.gust / 22, height: G.H, rain: G.def.rain ? 1 : 0, night: G.preset.night >= 1, city: 1, onSite: true, fear: 0, intensity: 0.2 }); updateWind(dt); }
  else if (screen === 'title' || screen === 'shifts' || screen === 'howto' || screen === 'settings' || screen === 'brief') { if (!G || G.state === 'brief') updateTitle(dt); }
  sky.update(dt); city.update(dt);
  site.update(dt, camera, { windX: G ? G.wind.vec.x : 2, windZ: G ? G.wind.vec.z : 1, talking: G && !!G.radioCur });
  if (G && G.state !== 'brief') {
    // first-person camera
    const eye = player.eye();
    if (G.shake > 0) { G.shake -= dt; const s = G.shake * 0.05; eye.x += (Math.random() - 0.5) * s; eye.y += (Math.random() - 0.5) * s; eye.z += (Math.random() - 0.5) * s; }
    camera.position.copy(eye);
    camera.rotation.set(player.pitch, player.yaw, player.roll, 'YXZ');
    const fov = player.mode === 'fall' ? 95 : player.mode === 'slip' ? 82 : 72 - (player.mode === 'beam' && player.pitch < -0.8 ? 4 : 0);
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
    updateHUD();
    drawLanyard();
  }
  lookDX = lookDY = 0; pressed.clear(); clicked = false; lastKey = null;
  render(dt);
}
// the lanyard line from your back to the anchor
const lanGeo = new THREE.BufferGeometry(); lanGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Array(13 * 3).fill(0), 3));
const lanyard = new THREE.Line(lanGeo, new THREE.LineBasicMaterial({ color: 0xffb020 })); lanyard.frustumCulled = false; scene.add(lanyard);
function drawLanyard() {
  lanyard.visible = !!player.clip && G.state !== 'brief';
  if (!lanyard.visible) return;
  const a = player.clip.pos, e = player.eye(); const b = new V3(e.x, e.y - 0.55, e.z).addScaledVector(player.forward, -0.15);
  const p = lanGeo.attributes.position, len = a.distanceTo(b), slack = Math.max(0, LANYARD * 0.35 - len * 0.3);
  for (let i = 0; i <= 12; i++) { const t = i / 12; p.setXYZ(i, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * slack * 0.5, a.z + (b.z - a.z) * t); }
  p.needsUpdate = true;
}
function render(dt) {
  renderer.clear();
  renderer.render(scene, camera);
  const showArms = G && G.state !== 'brief' && G.state !== 'over' && screen === 'play' && !(G.mini && G.mini instanceof GAMES.weld);
  if (showArms) {
    view.update(dt, { player, aspect: W / H, task: G.state === 'task' ? curTask()?.type : null, busy: G.mini && G.mini.spin > 0, swing: G.mini?.swing || 0, clipping: player.clipProgress, sunColor: sky.sun.color, sunI: sky.sun.intensity, hemiI: sky.hemi.intensity, night: G.preset.night >= 1 });
    renderer.clearDepth(); renderer.render(view.scene, view.cam);
  }
  fx.clearRect(0, 0, W, H);
  if (G && G.state === 'task' && screen === 'play') {
    if (G.mini) G.mini.draw(fx, W, H);
    else if (G.crane) drawCraneGauge(fx, W, H, { amp: G.crane.amp || 1, tol: curTask().p.tol, off: site.load ? site.load.sway : 0, ready: G.crane.phase === 'swing', top: curTask().type === 'top', msg: G.crane.msg });
  }
}
if (Q.has('dbg')) setInterval(() => frame(performance.now()), 16);
else { const loop = now => { frame(now); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }

// ------------------------------------------------------------------ start
setupTitleScene(); refreshTitle(); show('title');
if (Q.has('shift')) {
  const n = +Q.get('shift'); openBrief(n === 0 ? -1 : n - 1);
  if (Q.has('go')) go();
  if (Q.has('at')) { const [i, j] = Q.get('at').split(',').map(Number); const p = nodePos(i, j); player.pos.set(p.x, site.H, p.z); }
  if (Q.has('yaw')) player.yaw = +Q.get('yaw') * Math.PI / 180;
  if (Q.has('pitch')) player.pitch = +Q.get('pitch') * Math.PI / 180;
}
// test hooks
window.CS = {
  get G() { return G; }, player, site, audio, sky, camera, renderer,
  teleport(i, j) { const p = nodePos(i, j); player.pos.set(p.x, site.H, p.z); player.mode = 'free'; player.beam = null; },
  toTask() { const T = curTask(); if (!T) return; this.teleport(T.node.i, T.node.j); },
  begin() { const T = curTask(); this.toTask(); if (T.type === 'crane' || T.type === 'top') { prepareCrane(T); site.crane.slew = Math.atan2(-(G.crane.E.mid.z - site.crane.base.z), G.crane.E.mid.x - site.crane.base.x); site.crane.rad = Math.hypot(G.crane.E.mid.x - site.crane.base.x, G.crane.E.mid.z - site.crane.base.z); site.crane.hookY = G.H + 6.2; } beginTask(T); },
  finish() { if (G.state === 'task') { if (G.crane) { G.crane.phase = 'land'; G.crane.t = 0; G.crane.off0 = 0; } else completeTask(); } },
  // run the game logic for sec seconds without drawing (software GL in tests is slow)
  sim(sec, each) { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) { if (G && G.state !== 'over' && G.state !== 'brief') updateGame(1 / 60); site.update(1 / 60, camera, { windX: 0, windZ: 0, talking: false }); if (each) each(i); lookDX = lookDY = 0; pressed.clear(); clicked = false; lastKey = null; } return G && { state: G.state, mode: player.mode, theta: +player.theta.toFixed(3), x: +player.pos.x.toFixed(2), z: +player.pos.z.toFixed(2), time: +G.time.toFixed(1), ti: G.ti, strikes: G.strikes }; },
  win, fail, key(code) { pressed.add(code); lastKey = code; },
  hold(code, on = true) { if (on) keys.add(code); else keys.delete(code); },
  look(dx, dy) { lookDX += dx; lookDY += dy; },
};
if (Q.has('icon')) drawIcon();
function drawIcon() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d');
  const sk = g.createLinearGradient(0, 0, 0, 1024); sk.addColorStop(0, '#2d5fa8'); sk.addColorStop(0.7, '#e8a86a'); sk.addColorStop(1, '#f2c47a');
  g.fillStyle = sk; g.fillRect(0, 0, 1024, 1024);
  g.fillStyle = 'rgba(40,50,70,.55)'; for (let i = 0; i < 26; i++) { const w = 30 + (i * 37) % 60, h = 120 + (i * 97) % 300; g.fillRect(i * 40 - 10, 1024 - h, w, h); }
  // beam
  g.fillStyle = '#7d3826'; g.fillRect(0, 640, 1024, 46); g.fillStyle = '#5e2a1c'; g.fillRect(0, 686, 1024, 14); g.fillRect(500, 686, 22, 160); g.fillRect(0, 846, 1024, 30);
  // ironworker silhouette
  g.fillStyle = '#16181c';
  g.beginPath(); g.ellipse(512, 330, 58, 62, 0, 0, 7); g.fill();
  g.fillStyle = '#f2c414'; g.beginPath(); g.ellipse(512, 300, 80, 46, 0, Math.PI, 0); g.fill(); g.fillRect(420, 296, 184, 18);
  g.fillStyle = '#ff7a1a'; g.beginPath(); g.moveTo(450, 395); g.lineTo(574, 395); g.lineTo(590, 545); g.lineTo(434, 545); g.fill();
  g.fillStyle = '#d9dcdc'; g.fillRect(440, 470, 144, 16);
  g.fillStyle = '#16181c'; g.fillRect(450, 545, 50, 95); g.fillRect(524, 545, 50, 95);
  g.save(); g.translate(462, 412); g.rotate(Math.PI + 0.22); g.fillRect(0, -16, 230, 32); g.restore();
  g.save(); g.translate(562, 412); g.rotate(-0.22); g.fillRect(0, -16, 230, 32); g.restore();
  g.fillStyle = '#f2c414'; g.font = '900 120px "Avenir Next", system-ui'; g.textAlign = 'center';
  window.__icon = c.toDataURL('image/png');
}
