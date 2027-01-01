// Tap Showdown — one button rhythm game. Space (or click / tap) on the beat; hold for long notes.
import { SONGS } from './songs.js';
import { compose, buildChart, renderSong, DIFFS } from './music.js';
import { ctx, player, sfx, analyser, unlock, loadSamples, crowdBed, cheer, applause, groan, setVolumes } from './audio.js';
import { Stage, STRIKE_Z, FAR_Z, NOTE_COLORS } from './stage.js';

const Q = new URLSearchParams(location.search);
const $ = s => document.querySelector(s);
const SAVE_KEY = 'tapshowdown.v1';
const save = (() => { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } })();
save.best ||= {}; save.set ||= {};
const S = Object.assign({ offset: 0, speed: 5, hitSounds: true, music: 0.9, sfx: 0.8, noFail: false }, save.set);
const persist = () => { if (Q.get('nosave')) return; save.set = S; try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { } };
const applySettings = () => { setVolumes(Q.get('mute') ? 0 : S.music, Q.get('mute') ? 0 : S.sfx); sfx.hitSounds = S.hitSounds; };
applySettings();

const RIVALS = {
  easy: { name: 'DJ Pebbles', acc: 0.74 }, normal: { name: 'Kid Tempo', acc: 0.88 },
  hard: { name: 'Vex Voltage', acc: 0.92 }, expert: { name: 'The Conductor', acc: 0.975 },
};
const DIFF_KEYS = Object.keys(DIFFS);
const WIN = { perfect: 0.045, great: 0.09, good: 0.14 };
const PTS = { perfect: 100, great: 70, good: 40 };
const ACC = { perfect: 1, great: 0.75, good: 0.45, miss: 0 };
const fmt = n => Math.round(n).toLocaleString('en-US');

const stage = new Stage($('#gl'));
let state = 'boot', G = null, sel = { song: 0, diff: 1 }, setIdx = 0;
const ui = $('#ui');

// ------------------------------------------------------------------ screens
function show(name, html) { state = name; ui.className = 'scr-' + name; ui.innerHTML = html || ''; $('#hud').classList.toggle('on', name === 'play' || name === 'pause'); }

function titleScreen() {
  stage.title = 'TAP SHOWDOWN'; stage.sub = 'ONE BUTTON · SIX SONGS · BEAT THE RIVAL';
  show('title', `<div class="title">
    <div class="logo"><span>TAP</span><b>SHOWDOWN</b></div>
    <div class="tag">Hit <kbd>SPACE</kbd> on the beat. Hold it for long notes. Out-play your rival in front of a sold-out crowd.</div>
    <div class="press">PRESS SPACE TO START</div></div>`);
}

function stars(n) { return '<i class="st">' + '★'.repeat(n) + '<s>' + '★'.repeat(5 - n) + '</s></i>'; }
function selectScreen() {
  const s = SONGS[sel.song], dk = DIFF_KEYS[sel.diff], best = save.best[s.id + ':' + dk];
  stage.title = s.title.toUpperCase(); stage.sub = s.artist.toUpperCase(); stage.setColors(s.colors[0], s.colors[1]);
  show('select', `<div class="select">
    <div class="list">${SONGS.map((x, i) => {
      const b = Math.max(0, ...DIFF_KEYS.map(d => save.best[x.id + ':' + d]?.score || 0));
      return `<div class="card ${i === sel.song ? 'on' : ''}" data-i="${i}" style="--c1:${x.colors[0]};--c2:${x.colors[1]}">
        <div class="g">${x.genre}</div><div class="t">${x.title}</div><div class="a">${x.artist}</div>
        <div class="m">${x.bpm} BPM ${stars(x.stars)}${b ? `<span class="pb">${fmt(b)}</span>` : ''}</div></div>`;
    }).join('')}</div>
    <div class="detail" style="--c1:${s.colors[0]};--c2:${s.colors[1]}">
      <div class="g">${s.genre} · ${s.bpm} BPM · ${Math.round(compose(s).length)}s</div>
      <div class="t">${s.title}</div><div class="a">${s.artist}</div>
      <div class="diffs">${DIFF_KEYS.map((d, i) => `<div class="dp ${i === sel.diff ? 'on' : ''}" data-d="${i}">${DIFFS[d].label}<small>${buildChart(s, d).length} notes</small></div>`).join('')}</div>
      <div class="vs"><span>SHOWDOWN VS</span><b>${RIVALS[dk].name}</b><small>${Math.round(RIVALS[dk].acc * 100)}% accuracy</small></div>
      <div class="best">${best ? `<div><span>BEST</span><b>${fmt(best.score)}</b></div><div><span>GRADE</span><b class="gr">${best.grade}</b></div><div><span>ACCURACY</span><b>${(best.acc * 100).toFixed(1)}%</b></div><div><span>COMBO</span><b>${best.combo}${best.fc ? ' FC' : ''}</b></div>` : '<div class="none">Not played yet</div>'}</div>
      <div class="go" data-go="1">PLAY <kbd>SPACE</kbd></div>
      <div class="hint"><kbd>↑</kbd><kbd>↓</kbd> song &nbsp; <kbd>←</kbd><kbd>→</kbd> difficulty &nbsp; <kbd>S</kbd> settings &nbsp; <kbd>Esc</kbd> back</div>
    </div></div>`);
  ui.querySelectorAll('.card').forEach(c => c.onclick = () => { sel.song = +c.dataset.i; sfx.move(); selectScreen(); queuePreview(); });
  ui.querySelectorAll('.dp').forEach(c => c.onclick = () => { sel.diff = +c.dataset.d; sfx.move(); selectScreen(); });
  ui.querySelector('.go').onclick = () => startSong();
  ui.querySelector('.card.on')?.scrollIntoView({ block: 'nearest' });
}

// song previews: render a short slice of the song's hook and loop it while browsing
const previews = {}; let prevTimer = 0, prevSong = null, prevLoop = 0;
function queuePreview() {
  clearTimeout(prevTimer); clearTimeout(prevLoop);
  prevTimer = setTimeout(async () => {
    const s = SONGS[sel.song]; if (state !== 'select' && state !== 'settings') return;
    if (prevSong === s.id && player.playing) return;
    const c = compose(s), m = c.marks[s.preview ?? 1], from = m.t, to = Math.min(m.t + c.bar * 8, c.length - 3);
    if (!previews[s.id]) previews[s.id] = renderSong(s, ctx, from, to);
    const stems = await previews[s.id];
    if (SONGS[sel.song] !== s || (state !== 'select' && state !== 'settings')) return;
    prevSong = s.id; player.play(stems, 0); player.tapStem(true);
    const loopIn = () => { prevLoop = setTimeout(() => { if (prevSong === s.id && (state === 'select' || state === 'settings')) { player.play(stems, 0); loopIn(); } }, (to - from) * 1000 - 50); };
    loopIn();
  }, 280);
}
function stopPreview() { clearTimeout(prevTimer); clearTimeout(prevLoop); prevSong = null; if (player.playing) player.fadeOut(0.4); }

const SETTINGS = [
  { k: 'offset', label: 'Audio / input offset', min: -200, max: 200, step: 5, fmt: v => (v > 0 ? '+' : '') + v + ' ms' },
  { k: 'speed', label: 'Note speed', min: 1, max: 10, step: 1, fmt: v => v },
  { k: 'hitSounds', label: 'Tap sounds', bool: 1 },
  { k: 'music', label: 'Music volume', min: 0, max: 1, step: 0.1, fmt: v => Math.round(v * 100) + '%' },
  { k: 'sfx', label: 'Effects & crowd volume', min: 0, max: 1, step: 0.1, fmt: v => Math.round(v * 100) + '%' },
  { k: 'noFail', label: 'No-fail mode', bool: 1 },
  { k: 'calib', label: 'Calibrate offset (tap along)', action: 1 },
  { k: 'back', label: 'Back', action: 1 },
];
function settingsScreen() {
  show('settings', `<div class="panel settings"><h2>SETTINGS</h2>${SETTINGS.map((o, i) => `<div class="row ${i === setIdx ? 'on' : ''}" data-i="${i}"><span>${o.label}</span><b>${o.action ? '›' : o.bool ? (S[o.k] ? 'ON' : 'OFF') : '‹ ' + o.fmt(S[o.k]) + ' ›'}</b></div>`).join('')}
    <div class="hint"><kbd>↑</kbd><kbd>↓</kbd> choose &nbsp; <kbd>←</kbd><kbd>→</kbd> change &nbsp; <kbd>Esc</kbd> back</div>
    <p class="note">If taps feel late even when they're on the beat (Bluetooth headphones!), run the calibration.</p></div>`);
  ui.querySelectorAll('.row').forEach(r => r.onclick = e => { setIdx = +r.dataset.i; const o = SETTINGS[setIdx]; if (o.action || o.bool) settingsKey('Enter'); else settingsKey(e.offsetX > r.clientWidth * 0.7 ? 'ArrowRight' : 'ArrowLeft'); });
}
function settingsKey(k) {
  const o = SETTINGS[setIdx];
  if (k === 'ArrowUp' || k === 'ArrowDown') { setIdx = (setIdx + (k === 'ArrowUp' ? -1 : 1) + SETTINGS.length) % SETTINGS.length; sfx.move(); }
  else if (k === 'Escape' || (o.k === 'back' && (k === 'Enter' || k === ' '))) { sfx.back(); persist(); selectScreen(); queuePreview(); return; }
  else if (o.k === 'calib' && (k === 'Enter' || k === ' ')) { sfx.select(); calibScreen(); return; }
  else if (o.bool && (k === 'Enter' || k === ' ' || k === 'ArrowLeft' || k === 'ArrowRight')) { S[o.k] = !S[o.k]; sfx.move(); }
  else if (!o.bool && !o.action && (k === 'ArrowLeft' || k === 'ArrowRight')) { S[o.k] = Math.round(Math.min(o.max, Math.max(o.min, S[o.k] + (k === 'ArrowLeft' ? -o.step : o.step))) * 100) / 100; sfx.move(); }
  applySettings(); persist(); settingsScreen();
}

// tap-along calibration: 16 metronome clicks, the median distance between your taps and the clicks becomes the offset
let CAL = null;
function heardAt(perf) {
  const ts = ctx.getOutputTimestamp ? ctx.getOutputTimestamp() : null;
  if (ts && ts.performanceTime > 0 && ts.contextTime > 0) return ts.contextTime + (perf - ts.performanceTime) / 1000;
  return ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0) - (performance.now() - perf) / 1000;
}
function calibScreen() {
  stopPreview();
  const bpm = 100, t0 = ctx.currentTime + 0.8, beats = [];
  for (let i = 0; i < 20; i++) { const t = t0 + i * 60 / bpm; beats.push(t); sfx.click(t, i % 4 === 0); }
  CAL = { beats, taps: [], bpm };
  show('calib', `<div class="panel calib"><h2>CALIBRATION</h2><p>Tap <kbd>SPACE</kbd> exactly on every click.</p><div class="metro"><i></i></div><div class="cres">Listening…</div><div class="hint"><kbd>Esc</kbd> cancel</div></div>`);
}
function calibTap(perf) {
  const h = heardAt(perf), b = CAL.beats.reduce((a, x) => Math.abs(x - h) < Math.abs(a - h) ? x : a);
  if (Math.abs(b - h) < 0.3 && b > CAL.beats[3]) CAL.taps.push(h - b);
  const m = ui.querySelector('.metro i'); if (m) { m.style.transform = 'scale(1.25)'; setTimeout(() => m.style.transform = '', 90); }
}
function calibUpdate() {
  if (!CAL) return;
  const now = heardAt(performance.now()), el = ui.querySelector('.metro');
  const ph = CAL.beats.reduce((a, b) => (now >= b ? b : a), -1);
  if (el) el.classList.toggle('beat', ph > 0 && now - ph < 0.1);
  const r = ui.querySelector('.cres');
  if (now > CAL.beats[CAL.beats.length - 1] + 0.5) {
    const t = CAL.taps.slice().sort((a, b) => a - b);
    if (t.length >= 6) {
      const med = t[Math.floor(t.length / 2)]; S.offset = Math.round(med * 1000 / 5) * 5; persist();
      r.innerHTML = `Offset set to <b>${S.offset > 0 ? '+' : ''}${S.offset} ms</b>. Press <kbd>SPACE</kbd> to go back.`;
    } else r.innerHTML = 'Not enough taps. Press <kbd>SPACE</kbd> to go back, then try again.';
    CAL.done = true;
  } else if (r) r.textContent = `${CAL.taps.length} taps…`;
}

// ------------------------------------------------------------------ the game
const rndSeed = s => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
async function startSong(retry) {
  const s = SONGS[sel.song], dk = DIFF_KEYS[sel.diff];
  stopPreview(); sfx.select(); unlock();
  show('loading', `<div class="loading"><div class="t">${s.title}</div><div class="a">${s.artist}</div><div class="lbar"><i></i></div><div class="m">Sound check…</div></div>`);
  stage.title = s.title.toUpperCase(); stage.sub = 'GET READY'; stage.setColors(s.colors[0], s.colors[1]);
  const t0 = performance.now(), bar = ui.querySelector('.lbar i');
  if (!s._stems) { for (const o of SONGS) if (o !== s) delete o._stems; s._stems = await renderSong(s, ctx, 0, Infinity, p => { if (bar) bar.style.width = (p * 100).toFixed(1) + '%'; }); }
  console.log('render', s.id, ctx.sampleRate, ctx.state, ctx.outputLatency, ctx.baseLatency, ((performance.now() - t0) / 1000).toFixed(2) + 's');
  const c = compose(s), chart = buildChart(s, dk);
  G = {
    s, dk, c, chart, judged: new Uint8Array(chart.length), res: new Array(chart.length), next: 0,
    score: 0, combo: 0, maxCombo: 0, mult: 1, counts: { perfect: 0, great: 0, good: 0, miss: 0 }, hype: 0.6,
    hold: null, pressed: false, rival: { score: 0, combo: 0, next: 0, rng: rndSeed(s.bpm * 977 + sel.diff * 31) },
    lead: 2.5 - S.speed * 0.17, auto: !!Q.get('auto'), secIdx: -1, failed: false, done: false, lastJudge: null, early: 0, holdTicks: 0,
    endT: chart.length ? Math.max(...chart.map(n => n.t + n.len)) + 2.2 : c.length,
  };
  show('play'); hudInit();
  player.play(s._stems, 0); player.tapStem(true);
  crowdBed(0.3);
}

function hudInit() {
  const s = G.s, r = RIVALS[G.dk];
  $('#hud').innerHTML = `
    <div class="top"><div class="prog"><i></i></div>
      <div class="sd"><div class="me"><span>YOU</span><b id="hs">0</b></div><div class="bar"><i id="hb"></i></div><div class="rv"><span>${r.name}</span><b id="rs">0</b></div></div></div>
    <div class="song"><b>${s.title}</b><span>${s.artist} · ${DIFFS[G.dk].label}</span></div>
    <div class="hype"><i id="hy"></i><span>CROWD</span></div>
    <div class="judge" id="jd"></div>
    <div class="combo" id="cb"><b></b><span></span></div>
    <div class="secname" id="sn"></div>`;
}

function judgeHit(n, i, dt) {
  const a = Math.abs(dt), j = a <= WIN.perfect ? 'perfect' : a <= WIN.great ? 'great' : 'good';
  G.judged[i] = 1; G.res[i] = j; G.counts[j]++;
  G.combo++; G.maxCombo = Math.max(G.maxCombo, G.combo); G.mult = Math.min(4, 1 + Math.floor(G.combo / 10));
  G.score += PTS[j] * G.mult;
  G.hype = Math.min(1, G.hype + (j === 'perfect' ? 0.022 : j === 'great' ? 0.016 : 0.006));
  player.tapStem(true); sfx.hit(j);
  const col = n.final ? NOTE_COLORS.final : NOTE_COLORS[n.sub];
  stage.hitFX(j, col);
  popJudge(j, dt);
  if (n.len > 0) G.hold = { n, i, col };
  if (G.combo > 0 && G.combo % 25 === 0) milestone();
}
function miss(i, ghost) {
  if (i != null) { G.judged[i] = 2; G.res[i] = 'miss'; G.counts.miss++; }
  if (G.combo >= 20) groan(Math.min(1, G.combo / 60));
  G.combo = 0; G.mult = 1;
  G.hype = Math.max(0, G.hype - (ghost ? 0.02 : 0.065));
  player.tapStem(false); sfx.miss(); stage.missFX();
  popJudge(ghost ? 'oops' : 'miss', 0);
  if (G.hype <= 0 && !S.noFail && !G.auto) fail();
}
function popJudge(j, dt) {
  const el = $('#jd'); if (!el) return;
  const label = { perfect: 'PERFECT', great: 'GREAT', good: 'GOOD', miss: 'MISS', oops: 'OFF BEAT' }[j];
  const ms = Math.round(dt * 1000);
  el.className = 'judge ' + j; el.innerHTML = `${label}${j !== 'miss' && j !== 'oops' && j !== 'perfect' ? `<small>${ms < 0 ? 'EARLY' : 'LATE'} ${Math.abs(ms)} ms</small>` : ''}`;
  void el.offsetWidth; el.classList.add('pop');
}
function milestone() {
  sfx.milestone(); cheer(0.8 + G.hype * 0.4); stage.pyro(G.combo % 50 === 0); if (G.combo % 50 === 0) sfx.pyro(); stage.flash = 0.8;
  const el = $('#sn'); el.textContent = G.combo + ' NOTE STREAK!'; el.className = 'secname pop';
}

function press(perf) {
  if (state !== 'play' || !G || G.done) return;
  G.pressed = true;
  const tp = player.at(perf) - S.offset / 1000;
  const ch = G.chart;
  for (let j = G.next; j < ch.length && ch[j].t <= tp + WIN.good; j++) {
    if (G.judged[j]) continue;
    if (ch[j].t >= tp - WIN.good) { judgeHit(ch[j], j, tp - ch[j].t); return; }
  }
  // tapping with no note nearby breaks your streak (stops button mashing), but small double-taps are forgiven
  const prev = G.lastHitT ?? -9; G.lastHitT = tp;
  if (tp - prev < 0.09) return;
  const near = ch.slice(G.next, G.next + 3).some(n => !G.judged[n.i] && n.t - tp < 0.45);
  if (near || G.combo > 0) miss(null, true); else sfx.ghost();
}
function release(perf) {
  if (!G) return; G.pressed = false;
  if (state !== 'play' || !G.hold) return;
  const tp = player.at(perf) - S.offset / 1000, h = G.hold;
  if (tp >= h.n.t + h.n.len - 0.16) holdDone(); else { G.hold = null; player.tapStem(false); setTimeout(() => G && player.tapStem(true), 250); }
}
function holdDone() { G.score += 50 * G.mult; sfx.holdEnd(); stage.hitFX('great', G.hold.col); G.hold = null; }

function fail() {
  G.failed = true; G.done = true; player.tapeStop(); groan(1.2); crowdBed(0.6);
  stage.sub = 'BOOED OFF STAGE';
  setTimeout(() => resultsScreen(), 2200);
}

function rivalStep(now) {
  const R = G.rival, acc = RIVALS[G.dk].acc, ch = G.chart;
  while (R.next < ch.length && ch[R.next].t <= now) {
    const n = ch[R.next++], r = R.rng(), e = 1 - acc;
    const j = r < e * 0.45 ? 'miss' : r < e * 1.1 ? 'good' : r < e * 3 ? 'great' : 'perfect';
    if (j === 'miss') { R.combo = 0; continue; }
    R.combo++; const m = Math.min(4, 1 + Math.floor(R.combo / 10));
    R.score += PTS[j] * m;
    if (n.len) (R.holds ||= []).push({ t0: n.t, t1: n.t + n.len, m, paid: 0 });
  }
  // the rival's long notes pay out while they are held, the same way yours do
  for (const h of R.holds || []) {
    if (h.done) continue;
    const upto = Math.min(now, h.t1), owe = Math.max(0, upto - h.t0) / G.c.beat * 30 * h.m;
    R.score += owe - h.paid; h.paid = owe;
    if (now >= h.t1) { R.score += 50 * h.m; h.done = true; }
  }
}

function playUpdate(dt) {
  const now = player.tick(), tj = now - S.offset / 1000, ch = G.chart, c = G.c;
  if (!G.done) {
    // autoplay (demo / tests)
    if (G.auto) {
      while (ch[G.next] && tj >= ch[G.next].t) { if (G.hold) holdDone(); if (!G.judged[G.next]) { G.pressed = true; judgeHit(ch[G.next], G.next, 0); } G.next++; }
      if (G.hold && tj >= G.hold.n.t + G.hold.n.len) { holdDone(); G.pressed = false; }
      if (!G.hold && G.pressed && (!ch[G.next + 1] || ch[G.next + 1].t - tj > 0.08)) G.pressed = false;
    }
    while (G.next < ch.length && (G.judged[G.next] || ch[G.next].t < tj - WIN.good)) { if (!G.judged[G.next]) miss(G.next); G.next++; }
    if (G.hold) {
      const h = G.hold, end = h.n.t + h.n.len;
      G.score += dt / c.beat * 30 * G.mult; G.hype = Math.min(1, G.hype + dt * 0.01);
      stage.holdFX(h.col);
      if (tj >= end) holdDone();
    }
    rivalStep(now);
    // sections: crowd + lights follow the song
    const si = c.marks.findLastIndex(m => now >= m.t);
    if (si !== G.secIdx) {
      G.secIdx = si;
      if (si >= 0) {
        const m = c.marks[si], el = $('#sn'); el.textContent = m.n.toUpperCase(); el.className = 'secname pop';
        stage.sub = m.n.toUpperCase();
        if (m.energy >= 1 && si > 0) { stage.flash = 1; if (G.hype > 0.45) { stage.pyro(true); sfx.pyro(); cheer(0.7 + G.hype * 0.5); } }
      }
    }
    if (now > G.endT) finish();
  }
  const mk = c.marks[Math.max(0, G.secIdx)], energy = G.secIdx < 0 ? 0.3 : mk.energy;
  crowdBed(G.done ? 0.6 : 0.1 + G.hype * 0.25);
  // notes on the runway
  const list = [], D = STRIKE_Z - FAR_Z, L = G.lead;
  for (let i = Math.max(0, G.next - 6); i < ch.length; i++) {
    const n = ch[i]; if (n.t - now > L + 0.1) break;
    const holding = G.hold && G.hold.i === i;
    if (G.judged[i] === 1 && !holding) continue;
    if (G.judged[i] === 2 && n.t < now - 0.35) continue;
    let z = STRIKE_Z - (n.t - now) / L * D;
    if (holding) z = STRIKE_Z;
    const zEnd = n.len ? STRIKE_Z - (n.t + n.len - now) / L * D : null;
    list.push({ z, zEnd, key: n.final ? 'final' : n.sub, held: holding });
  }
  stage.drawNotes(list);
  // HUD
  const p = Math.min(1, now / G.endT);
  $('.prog i').style.width = (p * 100).toFixed(2) + '%';
  $('#hs').textContent = fmt(G.score); $('#rs').textContent = fmt(G.rival.score);
  const tot = G.score + G.rival.score, share = tot ? G.score / tot : 0.5;
  $('#hb').style.width = (share * 100).toFixed(1) + '%';
  $('#hy').style.height = (G.hype * 100).toFixed(1) + '%'; $('#hy').style.background = `hsl(${G.hype * 120},90%,52%)`;
  const cb = $('#cb'); cb.querySelector('b').textContent = G.combo >= 3 ? G.combo : ''; cb.querySelector('span').textContent = G.mult > 1 ? '×' + G.mult : '';
  cb.className = 'combo m' + G.mult;
  stage.hype = G.hype;
  return { now, beat: now / c.beat, beatLen: c.beat, energy: G.done ? 0.5 : energy, lead: L, track: true, pressed: G.pressed || !!G.hold };
}

function finish() {
  G.done = true; crowdBed(0.7);
  const win = G.score >= G.rival.score;
  applause(1.1); if (win) { cheer(1.2); stage.confetti(); stage.pyro(true); sfx.pyro(); }
  setTimeout(() => resultsScreen(), 1800);
}

function grade() {
  if (G.failed) return 'F';
  const tot = G.chart.length || 1, acc = Object.entries(G.counts).reduce((a, [k, v]) => a + ACC[k] * v, 0) / tot;
  G.acc = acc;
  return G.counts.miss === 0 && acc >= 0.98 ? 'S+' : acc >= 0.95 ? 'S' : acc >= 0.88 ? 'A' : acc >= 0.78 ? 'B' : acc >= 0.65 ? 'C' : 'D';
}
function resultsScreen() {
  if (state !== 'play' && state !== 'pause') return;
  player.fadeOut(1.5);
  const gr = grade(), acc = G.acc ?? 0, win = !G.failed && G.score >= G.rival.score, key = G.s.id + ':' + G.dk, prev = save.best[key];
  const fc = !G.failed && G.counts.miss === 0;
  let nb = false;
  if (!G.failed && !G.auto && (!prev || G.score > prev.score)) { save.best[key] = { score: Math.round(G.score), grade: gr, acc, combo: G.maxCombo, fc }; nb = true; persist(); }
  stage.title = win ? 'WINNER' : G.failed ? 'BOOED OFF' : 'DEFEATED'; stage.sub = G.s.title.toUpperCase();
  show('results', `<div class="panel results ${win ? 'win' : 'lose'}">
    <div class="out">${G.failed ? 'THE CROWD BOOED YOU OFF STAGE' : win ? 'YOU WON THE SHOWDOWN!' : RIVALS[G.dk].name.toUpperCase() + ' WINS THE SHOWDOWN'}</div>
    <div class="rsong">${G.s.title} · ${DIFFS[G.dk].label}</div>
    <div class="big"><div class="grade g${gr.replace('+', 'p')}">${gr}</div>
      <div class="sc"><span>SCORE</span><b>${fmt(G.score)}</b>${nb ? '<em>NEW BEST!</em>' : ''}<small>${RIVALS[G.dk].name}: ${fmt(G.rival.score)}</small></div></div>
    <div class="stats"><div><span>ACCURACY</span><b>${(acc * 100).toFixed(1)}%</b></div><div><span>BEST STREAK</span><b>${G.maxCombo}${fc ? ' FC' : ''}</b></div>
      <div class="p"><span>PERFECT</span><b>${G.counts.perfect}</b></div><div class="gt"><span>GREAT</span><b>${G.counts.great}</b></div><div class="gd"><span>GOOD</span><b>${G.counts.good}</b></div><div class="ms"><span>MISS</span><b>${G.counts.miss}</b></div></div>
    <div class="btns"><div class="btn" data-a="retry"><kbd>R</kbd> Retry</div><div class="btn on" data-a="songs"><kbd>SPACE</kbd> Songs</div></div></div>`);
  ui.querySelector('[data-a=retry]').onclick = () => startSong(true);
  ui.querySelector('[data-a=songs]').onclick = () => { sfx.back(); selectScreen(); queuePreview(); };
}

function pause() {
  if (state !== 'play' || G.done) return;
  ctx.suspend(); G.pressed = false;
  show('pause', `<div class="panel pause"><h2>PAUSED</h2><div class="btn on" data-a="resume"><kbd>SPACE</kbd> Resume</div><div class="btn" data-a="restart"><kbd>R</kbd> Restart</div><div class="btn" data-a="quit"><kbd>Q</kbd> Quit to songs</div></div>`);
  ui.querySelector('[data-a=resume]').onclick = resume; ui.querySelector('[data-a=restart]').onclick = () => { ctx.resume(); player.stop(); startSong(true); };
  ui.querySelector('[data-a=quit]').onclick = quitSong;
}
function resume() { show('play'); ctx.resume().then(() => { player.est = null; }); }
function quitSong() { ctx.resume(); player.stop(); G = null; sfx.back(); selectScreen(); queuePreview(); }

// ------------------------------------------------------------------ input
const isTapKey = e => e.code === 'Space';
addEventListener('keydown', e => {
  if (e.metaKey) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  unlock();
  if (state === 'play') { if (isTapKey(e)) { if (!e.repeat) press(e.timeStamp); } else if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') pause(); return; }
  if (e.repeat && !e.key.startsWith('Arrow')) return;
  const k = e.key;
  if (state === 'title') { if (k === ' ' || k === 'Enter') { sfx.select(); crowdBed(0.35); cheer(0.5); selectScreen(); queuePreview(); } }
  else if (state === 'select') {
    if (k === 'ArrowUp' || k === 'ArrowDown') { sel.song = (sel.song + (k === 'ArrowUp' ? -1 : 1) + SONGS.length) % SONGS.length; sfx.move(); selectScreen(); queuePreview(); }
    else if (k === 'ArrowLeft' || k === 'ArrowRight') { sel.diff = Math.max(0, Math.min(3, sel.diff + (k === 'ArrowLeft' ? -1 : 1))); sfx.move(); selectScreen(); }
    else if (k === ' ' || k === 'Enter') startSong();
    else if (k === 's' || k === 'S') { sfx.select(); settingsScreen(); }
    else if (k === 'Escape') { sfx.back(); stopPreview(); titleScreen(); }
  }
  else if (state === 'settings') settingsKey(k);
  else if (state === 'calib') { if (k === ' ') { if (CAL?.done) { CAL = null; settingsScreen(); queuePreview(); } else calibTap(e.timeStamp); } else if (k === 'Escape') { CAL = null; sfx.back(); settingsScreen(); } }
  else if (state === 'pause') { if (k === ' ' || k === 'Escape' || k === 'Enter') resume(); else if (k === 'r' || k === 'R') { ctx.resume(); player.stop(); startSong(true); } else if (k === 'q' || k === 'Q') quitSong(); }
  else if (state === 'results') { if (k === 'r' || k === 'R') startSong(true); else if (k === ' ' || k === 'Enter' || k === 'Escape') { sfx.back(); selectScreen(); queuePreview(); } }
});
addEventListener('keyup', e => { if (isTapKey(e) && state === 'play') release(e.timeStamp); });
// click / trackpad tap / touch anywhere on the stage = the same as Space during a song
addEventListener('pointerdown', e => {
  unlock();
  if (state === 'play' && !e.target.closest('.btn')) { press(e.timeStamp); e.preventDefault(); }
  else if (state === 'title') { sfx.select(); crowdBed(0.35); cheer(0.5); selectScreen(); queuePreview(); }
  else if (state === 'calib') { if (CAL?.done) { CAL = null; settingsScreen(); } else calibTap(e.timeStamp); }
});
addEventListener('pointerup', e => { if (state === 'play') release(e.timeStamp); });
addEventListener('blur', () => { if (state === 'play') pause(); });
addEventListener('contextmenu', e => e.preventDefault());

// ------------------------------------------------------------------ loop
let last = performance.now();
function frame(t) {
  if (!Q.get('tick')) requestAnimationFrame(frame);
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  let st;
  if (state === 'play' && G) st = playUpdate(dt);
  else if (state === 'pause' && G) { st = { now: player.est, beat: player.est / G.c.beat, beatLen: G.c.beat, energy: 0.3, lead: G.lead, track: true }; }
  else {
    calibUpdate();
    const s = SONGS[sel.song];
    let beat = performance.now() / 1000 * (s.bpm / 60), energy = 0.35;
    if (player.playing && (state === 'select' || state === 'settings')) { const now = player.tick(); beat = now / (60 / s.bpm); energy = 0.75; }
    if (state === 'results') energy = G && !G.failed && G.score >= G.rival.score ? 0.9 : 0.4;
    stage.hype = state === 'results' ? (G && !G.failed ? 0.9 : 0.2) : 0.55;
    st = { beat, energy, menu: state !== 'results', track: false, now: 0 };
    stage.drawNotes([]);
  }
  st.analyser = analyser;
  stage.update(dt, st);
}

// ------------------------------------------------------------------ boot
(async () => {
  const fill = $('#lfill'), msg = $('#lmsg');
  let done = 0; const step = () => { done++; fill.style.width = (done / 8 * 100) + '%'; };
  try { await document.fonts.load('120px "Bebas Neue"'); await document.fonts.load('20px Oswald'); } catch { }
  step();
  await loadSamples(step);
  // pre-build the drum kits for the first song so the first preview is quick
  msg.textContent = 'Tuning instruments…';
  window.TS = { stage, SONGS, get G() { return G; }, get state() { return state; }, sel, S, startSong, player, ctx, renderSong, compose, buildChart };
  $('#loading').classList.add('gone'); setTimeout(() => $('#loading').style.display = 'none', 700);
  if (Q.get('log')) setInterval(() => console.log('state', state, G ? JSON.stringify({ t: +(player.est || 0).toFixed(2), counts: G.counts, score: Math.round(G.score), rival: Math.round(G.rival.score) }) : ''), 4000);
  if (Q.get('tick')) setInterval(() => frame(performance.now()), 16); else requestAnimationFrame(frame);
  titleScreen();
  if (Q.get('song')) { sel.song = Math.max(0, SONGS.findIndex(s => s.id === Q.get('song'))); sel.diff = Math.max(0, DIFF_KEYS.indexOf(Q.get('diff') || 'normal')); }
  if (Q.get('screen') === 'select') { selectScreen(); }
  if (Q.get('go')) startSong();
})().catch(e => { $('#lmsg').textContent = 'Error: ' + e.message; console.error(e); });
