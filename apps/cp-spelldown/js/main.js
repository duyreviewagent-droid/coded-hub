// SPELLDOWN — the page: title, solo game (runs right here), online lobbies, chat, and the studio choreography.
import { WORDS, TIER_NAMES, pickWord, isCorrect, wpmFor, timeFor, MAX_TIER, RANDOM, SPEED, SHORT_WORDS } from './words.js';
import { unlock, sfx, shush, setMood, getVol, setVol, speak, phraseLine, prefetchWord, prefetchPhrases, getVoiceLevel } from './audio.js';
import { Studio, lookFor, avatarSVG } from './studio.js';
import { createLocalServer } from './local.js';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const Q = new URLSearchParams(location.search);
const COLORS = ['#e4e4e7', '#1f1f24', '#b3261e', '#1e3a8a', '#0f766e', '#a16207', '#6d28d9', '#be185d', '#3f6212', '#c2410c'];
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
// big numbers get separators: 1,778 · 12,345
const fmt = n => typeof n === 'number' && isFinite(n) ? Math.round(n).toLocaleString('en-US') : (n ?? '—');
const avatar = (name, color, cls = 'av') => `<div class="${cls}">${avatarSVG(lookFor(name, color))}</div>`;

// ---------------------------------------------------------------- the studio
if (Q.has('shim')) window.requestAnimationFrame = f => setTimeout(() => f(performance.now()), 16);   // headless screenshots
const studio = new Studio($('#scene'), { lq: Q.has('lq') });
studio.voiceLevel = getVoiceLevel;
const SOLO_ID = -1;

// ---------------------------------------------------------------- screens, toast, profile
let screen = 'title';
if (window.SD_APP) document.body.classList.add('app');   // Mac app: leave room for the window buttons
function show(id) { screen = id; $$('.screen').forEach(s => s.classList.toggle('show', s.id === id)); }
let toastT = 0;
function toast(text, ms = 2600) { const t = $('#toast'); t.textContent = text; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms); }

const profile = load('sd.profile2', { name: '', color: COLORS[Math.floor(Math.random() * COLORS.length)] });
$('#nameIn').value = profile.name;
const myName = () => profile.name.trim() || 'YOU';

// ---------------------------------------------------------------- submit keybind (Enter always works too)
// Any key except letters and 1/2/3 (those spell and ask for hints), plus a few keys the game already uses.
const BLOCKED_CODES = new Set(['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3', 'Backspace', 'Tab', 'Escape', 'MetaLeft', 'MetaRight', 'ControlLeft', 'ControlRight', 'Fn']);
function keyLabel(code, key) {
  const names = { Space: 'Space', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift', AltLeft: 'Left Option', AltRight: 'Right Option', CapsLock: 'Caps Lock', Enter: 'Enter', NumpadEnter: 'Keypad Enter', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`' };
  if (names[code]) return names[code];
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad/.test(code)) return 'Keypad ' + code.slice(6);
  return key && key.length === 1 ? key.toUpperCase() : (key || code);
}
const keyAllowed = code => code && !/^Key[A-Z]$/.test(code) && !BLOCKED_CODES.has(code);
let submitCode = keyAllowed(profile.submitCode) ? profile.submitCode : 'Enter';
let bindingKey = false;
const submitName = () => keyLabel(submitCode, profile.submitKeyName);
function renderKeybind() {
  $('#keyBtn').textContent = bindingKey ? 'Press a key…' : submitName();
  $('#keyBtn').classList.toggle('listening', bindingKey);
  $('#keyNote').textContent = bindingKey ? 'not letters or 1/2/3 · Esc cancels' : submitCode === 'Enter' ? 'click to change' : '+ Enter also works';
}
$('#keyBtn').onclick = () => { sfx.click(); bindingKey = true; renderKeybind(); };
addEventListener('keydown', e => {
  if (!bindingKey) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (e.code === 'Escape') { bindingKey = false; renderKeybind(); return; }
  if (!keyAllowed(e.code)) { $('#keyNote').textContent = /^Key/.test(e.code) ? 'letters spell the word, pick another key' : `${keyLabel(e.code, e.key)} is already used, pick another`; sfx.wrong(); return; }
  submitCode = e.code; profile.submitCode = e.code; profile.submitKeyName = e.key === ' ' ? 'Space' : e.key;
  store('sd.profile2', profile);
  bindingKey = false; renderKeybind(); sfx.correct();
  $('#keyBtn').blur();
}, { capture: true });
renderKeybind();
function renderColors() { $('#colors').innerHTML = COLORS.map(c => `<button style="background:${c}" data-c="${c}" class="${c === profile.color ? 'on' : ''}" title="Outfit colour"></button>`).join(''); }
renderColors();
function titleCast() { if (mode !== 'online') studio.setPlayers([{ id: SOLO_ID, name: myName(), color: profile.color }], SOLO_ID); }
$('#colors').onclick = e => { const c = e.target.dataset.c; if (!c) return; profile.color = c; store('sd.profile2', profile); renderColors(); sfx.click(); titleCast(); sendProfile(); };
$('#nameIn').oninput = () => { profile.name = $('#nameIn').value.toUpperCase().replace(/[^A-Z0-9 _-]/g, '').slice(0, 14); $('#nameIn').value = profile.name; store('sd.profile2', profile); titleCast(); };
$('#nameIn').onchange = sendProfile;

const tierOpts = TIER_NAMES.slice(1).map((n, i) => `<option value="${i + 1}">Level ${i + 1} · ${n}</option>`).join('') + `<option value="0">Random · all ${WORDS.flat().length} words</option>`;
const tierLabel = (tier, random) => random === 'speed' ? 'SPEED MODE' : (random ? 'RANDOM · ' : '') + `LEVEL ${tier} · ${TIER_NAMES[tier].toUpperCase()}`;
$('#soloTier').innerHTML = tierOpts; $('#setTier').innerHTML = tierOpts;
const soloPrefs = load('sd.soloPrefs', { tier: 1, time: 20 });
$('#soloTier').value = soloPrefs.tier; $('#soloTime').value = soloPrefs.time;
$('#soloTier').onchange = $('#soloTime').onchange = () => store('sd.soloPrefs', { tier: +$('#soloTier').value, time: +$('#soloTime').value });

// ---------------------------------------------------------------- detail helpers
// times: "27 ms" under a second, "2.47s" under a minute, "10m 12s" (or "1h 02m") beyond
const secs = ms => {
  if (ms == null || !(ms >= 0)) return '—';
  if (ms < 1000) return Math.round(ms).toLocaleString('en-US') + ' ms';
  if (ms < 60000) return (ms / 1000).toFixed(2) + 's';
  const t = Math.round(ms / 1000), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = t % 60;
  return h ? `${h.toLocaleString('en-US')}h ${String(m).padStart(2, '0')}m` : `${m}m ${String(sec).padStart(2, '0')}s`;
};
const nowStamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const clockTime = () => { const d = new Date(); return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }); };
// what exactly went wrong in a miss, in plain words
function describeMiss(word, typed) {
  const w = word.toLowerCase(), t = (typed || '').toLowerCase();
  if (!t) return 'Ran out of time before typing anything';
  let i = 0; while (i < w.length && i < t.length && w[i] === t[i]) i++;
  const L = n => `letter ${n + 1}`;
  if (i === t.length && t.length < w.length) return `Stopped short: typed ${t.length} of ${w.length} letters, missing "${w.slice(i)}"`;
  if (i === w.length && t.length > w.length) return `Extra "${t.slice(i)}" on the end`;
  if (t[i] === w[i + 1] && t[i + 1] === w[i] && t.slice(i + 2) === w.slice(i + 2)) return `Swapped "${w[i]}${w[i + 1]}" → "${t[i]}${t[i + 1]}" at ${L(i)}`;
  if (t.slice(i) === w.slice(i + 1)) return `Left out the "${w[i]}" (${L(i)})`;
  if (t.slice(i + 1) === w.slice(i)) return `Extra "${t[i]}" at ${L(i)}`;
  if (t.length === w.length && t.slice(i + 1) === w.slice(i + 1)) return `${L(i)[0].toUpperCase() + L(i).slice(1)}: typed "${t[i]}", needed "${w[i]}"`;
  let diffs = 0; for (let k = 0; k < Math.max(w.length, t.length); k++) if (w[k] !== t[k]) diffs++;
  return `First mistake at ${L(i)} ("${t[i] ?? '∅'}" instead of "${w[i] ?? '∅'}"), ${diffs} letter${diffs === 1 ? '' : 's'} off overall`;
}

// ---------------------------------------------------------------- all-time records (kept on this computer)
const REC_KEY = 'sd.records';
function records() {
  const r = load(REC_KEY, null) || {};
  return { top: [], runs: [], words: 0, misses: 0, keys: 0, wpmSum: 0, typingMs: 0, ...r, runs: r.runs || (r.bestRun ? [r.bestRun] : []) };
}
// every finished word of mine goes in the totals; a correct one can enter the top 10.
// Returns 'all' for a new all-time fastest word, 'top' for a new top-10 entry.
function recordWord(t) {
  const r = records(), d = t.d || {};
  if (!t.ok) { if (t.typed) { r.misses++; r.keys += d.keys || 0; store(REC_KEY, r); } return null; }
  if (!(t.wpm > 0)) return null;
  r.words++; r.keys += d.keys || 0; r.wpmSum += t.wpm; r.typingMs += d.ms || 0;
  const prevBest = r.top[0] ? r.top[0].wpm : 0;
  const entry = { word: t.word, wpm: t.wpm, acc: t.acc, tier: t.tier, letters: t.word.length, ms: d.ms, react: d.react, keys: d.keys, good: d.good, fixes: d.fixes, mode: t.modeName, date: nowStamp() };
  r.top.push(entry); r.top.sort((a, b) => b.wpm - a.wpm); r.top = r.top.slice(0, 10);
  store(REC_KEY, r);
  return t.wpm > prevBest ? 'all' : r.top.includes(entry) ? 'top' : null;
}
// a finished speed run (10+ words) can enter the top-5 runs; returns true for a new best run
function recordRun(run) {
  if (run.words < 10) return false;
  const r = records(), prev = r.runs[0] ? r.runs[0].avg : 0;
  const entry = { ...run, date: nowStamp() };
  r.runs.push(entry); r.runs.sort((a, b) => b.avg - a.avg); r.runs = r.runs.slice(0, 5); r.bestRun = r.runs[0];
  store(REC_KEY, r);
  return run.avg > prev;
}
function renderRecords() {
  const r = records();
  const lvl = n => n ? `L${n} ${TIER_NAMES[n] || ''}` : '';
  const rows = r.top.length ? r.top.map((e, i) => `<tr><td>${i + 1}</td>
      <td class="w">${esc(e.word)}<small>${e.letters || e.word.length} letters${e.tier ? ' · ' + esc(lvl(e.tier)) : ''}</small></td>
      <td><b>${fmt(e.wpm)}</b> WPM<small>${fmt(e.wpm * 5)} CPM</small></td>
      <td>${e.acc ?? '—'}%<small>${e.keys != null ? `${e.good}/${e.keys} keys · ${e.fixes || 0} fix${e.fixes === 1 ? '' : 'es'}` : ''}</small></td>
      <td>${secs(e.ms)}<small>${e.react != null ? 'react ' + secs(e.react) : ''}</small></td>
      <td class="d">${esc(e.mode || '')}<small>${esc(e.date)}</small></td></tr>`).join('')
    : '<tr><td colspan="6" class="d">No records yet. Spell something fast.</td></tr>';
  const runs = r.runs.length ? r.runs.map((e, i) => `<tr><td>${i + 1}</td><td><b>${fmt(e.avg)}</b> WPM avg<small>best ${fmt(e.best)} WPM</small></td>
      <td>${fmt(e.words)} words<small>${e.misses ?? 0} missed · streak ${e.streak ?? '—'}</small></td><td>${e.acc ?? '—'}%<small>accuracy</small></td>
      <td>${e.secs != null ? Math.floor(e.secs / 60) + 'm ' + String(e.secs % 60).padStart(2, '0') + 's' : '—'}<small>run length</small></td><td class="d">Speed<small>${esc(e.date)}</small></td></tr>`).join('')
    : '<tr><td colspan="6" class="d">Spell 10+ words in one Speed Mode run to set one.</td></tr>';
  const avgAll = r.words ? Math.round(r.wpmSum / r.words) : 0;
  const accAll = r.top.length ? Math.round(r.top.reduce((a, e) => a + (e.acc || 0), 0) / r.top.length) : 0;
  $('#recBody').innerHTML = `<div class="rec-top">
      <div><b>${fmt(r.top[0] ? r.top[0].wpm : 0)}</b><span>FASTEST WORD · WPM</span><small>${r.top[0] ? `“${esc(r.top[0].word)}” in ${secs(r.top[0].ms)}` : 'none yet'}</small></div>
      <div><b>${r.runs[0] ? fmt(r.runs[0].avg) : '—'}</b><span>BEST SPEED RUN · AVG WPM</span><small>${r.runs[0] ? `${fmt(r.runs[0].words)} words, ${r.runs[0].acc}% accuracy` : '10+ words needed'}</small></div>
      <div><b>${fmt(avgAll)}</b><span>ALL-TIME AVERAGE · WPM</span><small>over ${fmt(r.words)} correct words</small></div>
      <div><b>${r.words + r.misses ? Math.round(100 * r.words / (r.words + r.misses)) : 0}%</b><span>WORDS RIGHT</span><small>${fmt(r.words)} right · ${fmt(r.misses)} missed</small></div>
      <div><b>${fmt(r.keys)}</b><span>KEYS TYPED</span><small>${secs(r.typingMs)} spent typing</small></div>
    </div>
    <h3>Fastest words</h3>
    <table class="rec-table"><tr><th>#</th><th>WORD</th><th>SPEED</th><th>ACCURACY</th><th>TYPING TIME</th><th>MODE · WHEN</th></tr>${rows}</table>
    <h3>Best speed runs</h3>
    <table class="rec-table"><tr><th>#</th><th>AVERAGE</th><th>WORDS</th><th>ACCURACY</th><th>LENGTH</th><th>WHEN</th></tr>${runs}</table>
    <div class="rec-note">Top-10 accuracy average ${accAll}%. WPM = letters ÷ 5 per minute from your first key to Enter; CPM = characters per minute; reaction = from when the word starts playing to your first key.</div>`;
}
$('#recordsBtn').onclick = () => { sfx.click(); renderRecords(); $('#records').classList.add('show'); };
$('#recClose').onclick = () => { sfx.click(); $('#records').classList.remove('show'); };
$('#records').onclick = e => { if (e.target.id === 'records') $('#records').classList.remove('show'); };

// ---------------------------------------------------------------- the in-game word tracker
let track = [];
function resetTrack() { track = []; renderTrack(); }
function addTrack(t) { track.unshift(t); if (track.length > 300) track.pop(); renderTrack(); }
function trackRow(t, n) {
  const d = t.d || {};
  const lvl = t.tier ? `L${t.tier} ${TIER_NAMES[t.tier]}` : '';
  const head = `<div class="l1"><span class="n">${n}</span><span class="mk">${t.ok ? '✓' : '✗'}</span><span class="w">${esc(t.word)}</span>
      ${t.ok ? `<span class="sp"><b>${fmt(t.wpm)}</b> wpm</span>` : `<span class="sp miss">${t.typed ? 'MISS' : 'TIME'}</span>`}${t.rec === 'all' ? '<u>RECORD</u>' : t.rec === 'top' ? '<u class="t">TOP 10</u>' : ''}</div>`;
  const who = mode === 'online' ? `<span class="who">${esc(t.name)}</span> · ` : '';
  const meta = `<div class="l2">${who}${esc(lvl)} · ${t.word.length} letters · ${esc(t.at)}</div>`;
  const parts = [];
  if (t.ok) parts.push(`${fmt(t.wpm * 5)} cpm`);
  if (d.ms != null && d.keys) parts.push(`typed in ${secs(d.ms)}`);
  if (d.react != null) parts.push(`reaction ${secs(d.react)}`);
  if (t.acc != null && (t.ok || t.typed)) parts.push(`${t.acc}% acc${d.keys ? ` (${d.good}/${d.keys} keys)` : ''}`);
  if (d.fixes) parts.push(`${d.fixes} backspace${d.fixes === 1 ? '' : 's'}`);
  if (d.left != null) parts.push(`${d.left.toFixed(1)}s left`);
  const stats = parts.length ? `<div class="l3">${parts.join(' · ')}</div>` : '';
  const why = t.ok ? '' : `<div class="l4">${t.typed ? `You typed <i>${esc(t.typed)}</i> — ` : ''}${esc(describeMiss(t.word, t.typed))}</div>`;
  return `<div class="tr ${t.ok ? 'ok' : 'bad'} ${t.mine ? 'mine' : ''}">${head}${meta}${stats}${why}</div>`;
}
// the results screen: every word of the game, oldest first
function wordLog() {
  const rows = track.slice().reverse().map((t, i) => {
    const d = t.d || {};
    return `<tr class="${t.ok ? 'ok' : 'bad'}"><td>${i + 1}</td><td class="w">${esc(t.word)}<small>L${t.tier || '?'} · ${t.word.length} letters</small></td>
      <td>${t.ok ? '✓' : '✗'}</td><td>${t.ok ? `<b>${fmt(t.wpm)}</b><small>${fmt(t.wpm * 5)} cpm</small>` : '—'}</td>
      <td>${t.typed || t.ok ? `${t.acc}%<small>${d.keys ? `${d.good}/${d.keys} keys` : ''}</small>` : '—'}</td>
      <td>${secs(d.keys ? d.ms : null)}<small>${d.react != null ? 'react ' + secs(d.react) : ''}</small></td><td>${d.fixes || 0}</td>
      <td class="note">${t.ok ? (t.rec === 'all' ? 'All-time record' : t.rec === 'top' ? 'Top 10 all time' : '') : esc((t.typed ? `“${t.typed}”: ` : '') + describeMiss(t.word, t.typed))}</td></tr>`;
  }).join('');
  return rows ? `<table class="log"><tr><th>#</th><th>WORD</th><th></th><th>WPM</th><th>ACCURACY</th><th>TYPING</th><th>BKSP</th><th>NOTES</th></tr>${rows}</table>` : '';
}
function renderTrack() {
  const done = track.length, ok = track.filter(t => t.ok).length;
  const html = track.map((t, i) => trackRow(t, done - i)).join('') || '<div class="tr empty">Every word in this game shows up here: speed, accuracy, typing time, reaction time, backspaces, and exactly what went wrong on a miss.</div>';
  for (const el of $$('.track-list')) el.innerHTML = html;
  const mine = track.filter(t => t.mine && t.ok);
  const avg = mine.length ? Math.round(mine.reduce((a, t) => a + t.wpm, 0) / mine.length) : 0;
  for (const el of $$('.track-count')) el.textContent = done ? `${ok}/${done} right${avg ? ` · ${fmt(avg)} avg` : ''}` : '';
}

function renderBest() {
  const b = load('sd.best', null);
  $('#soloBest').innerHTML = b ? `Best <b>${fmt(b.score)}</b> pts · <b>${fmt(b.wpm)}</b> WPM · <b>${fmt(b.words)}</b> words` : '3 lives. A new level every 5 words.';
  $('#continueBtn').classList.toggle('hidden', !load('sd.run', null));
  const r = records();
  $('#recordsBtn').textContent = r.top[0] ? `RECORDS · ${fmt(r.top[0].wpm)} WPM` : 'RECORDS';
}
renderBest();

// ---------------------------------------------------------------- sound buttons
function renderVol() { const v = getVol(); $('#musicBtn').classList.toggle('off', !v.music); $('#sfxBtn').classList.toggle('off', !v.sfx); }
renderVol();
$('#musicBtn').onclick = () => { unlock(); setVol('music', getVol().music ? 0 : 0.5); renderVol(); };
$('#sfxBtn').onclick = () => { unlock(); setVol('sfx', getVol().sfx ? 0 : 0.8); renderVol(); sfx.click(); };
$('#fsBtn').onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); };
let greeted = false;
function firstTouch() { unlock(); prefetchPhrases(); if (!greeted && screen === 'title') { greeted = true; setTimeout(() => speak([phraseLine('welcome')]), 300); } }
addEventListener('pointerdown', firstTouch, { capture: true });
addEventListener('keydown', firstTouch, { capture: true });

// ================================================================ the shared game view
// Both solo and online feed the same view: beginTurn(), typing(), showResult().
const view = { mine: false, pid: 0, entry: null, typed: '', firstKey: 0, lastKey: 0, keys: 0, goodKeys: 0, fixes: 0, t0: 0, lead: 0, time: 20, phase: 'idle', lastTick: -1, players: [], order: [], tier: 1, random: false, name: '' };
let mode = null;          // 'solo' | 'online'
let myId = 0;

function sizeTiles(n) {
  const w = $('.dock').clientWidth - 40;
  let ts = Math.min(64, Math.floor(w / Math.max(n, 1) - 7));
  if (ts < 32) { const rows = Math.ceil(n / Math.floor(w / 38)); ts = Math.max(24, Math.min(38, Math.floor(w / Math.ceil(n / rows) - 5))); }
  $('#tiles').style.setProperty('--ts', ts + 'px');
  $('#tiles').style.setProperty('--gap', Math.max(3, Math.min(7, ts / 9)) + 'px');
}
function renderTiles(text, caret) {
  const letters = text.split('');
  sizeTiles(letters.length + (caret ? 1 : 0));
  const el = $('#tiles');
  const have = el.querySelectorAll('.tile:not(.caret)').length;
  if (have > letters.length || el.querySelector('.ok,.bad')) el.innerHTML = '';
  el.querySelector('.caret')?.remove();
  for (let i = el.querySelectorAll('.tile').length; i < letters.length; i++) { const d = document.createElement('div'); d.className = 'tile'; d.textContent = letters[i]; el.appendChild(d); }
  if (caret) { const c = document.createElement('div'); c.className = 'tile caret'; el.appendChild(c); }
}
const mask = (e, s) => [e.word, ...(e.alts || [])].reduce((a, w) => a.replace(new RegExp(w, 'gi'), '_'.repeat(Math.min(w.length, 8))), s);

function speakTurn(entry, mine) {
  const w = entry.word, lines = [];
  if (view.random === 'speed') return speak([{ word: w, kind: 'w' }]);
  if (mode === 'online' && mine) lines.push(phraseLine('up'), { gap: 0.15 });
  lines.push(phraseLine('intro'), { word: w, kind: 'w' }, { gap: 0.55 }, { word: w, kind: 'w' });
  speak(lines);
}
function speakHint(kind) {
  const e = view.entry; if (!e) return;
  if (kind === 'word') speak([{ word: e.word, kind: 'w' }]);
  if (kind === 'def') { studio.tvState.hint = mask(e, e.def); speak([{ word: e.word, kind: 'd' }], null, { d: `${e.word}. ${e.def}` }); }
  if (kind === 'sent') { studio.tvState.hint = '“' + mask(e, e.sent) + '”'; speak([{ word: e.word, kind: 's' }, { gap: 0.35 }, { word: e.word, kind: 'w' }], null, { s: e.sent }); }
}

function beginTurn({ pid, name, entry, time, lead, mine, round, tier, late, random }) {
  Object.assign(view, { pid, entry, typed: '', firstKey: 0, lastKey: 0, keys: 0, goodKeys: 0, fixes: 0, t0: performance.now(), lead: lead * 1000, time, phase: 'turn', mine, lastTick: -1, tier, random, name });
  prefetchWord(entry.word);
  studio.setShot('game');
  studio.callUp(pid, late || (mode === 'solo' && studio.speakerId === pid));
  studio.setTV({ kind: 'listen', name: mode === 'solo' ? '' : name, level: tierLabel(tier, random), mine });
  $('#turnName').textContent = mine ? `Type the word · ${submitCode === 'Enter' ? 'Enter' : submitName() + ' or Enter'} to lock it in` : `${name} is spelling…`;
  $('#hints').classList.toggle('off', !mine);
  $('#tiles').innerHTML = '';
  $('#tiles').classList.toggle('waiting', !mine);
  renderTiles('', true);
  if (mode === 'online') $('#hudRound').textContent = `ROUND ${round}`;
  renderStrip();
  if (mine) { sfx.myTurn(); focusSpell(); } else sfx.otherTurn();
  if (!late) speakTurn(entry, mine);
  setMood('game');
}

function typing(text) {
  if (view.phase !== 'turn') return;
  const prev = view.typed;
  view.typed = text;
  if (text.length > prev.length) { sfx.key(); studio.typed(view.pid); } else if (text.length < prev.length) sfx.back();
  renderTiles(text, true);
}

function showResult({ ok, word, typed, wpm, acc, d, mine, name, pid }) {
  view.phase = 'reveal';
  setMood('game');
  shush();
  const t = (typed || '').toLowerCase(), w = word.toLowerCase();
  const el = $('#tiles');
  el.innerHTML = '';
  const shown = t.length ? t.split('') : ['?'];
  sizeTiles(Math.max(shown.length, 1));
  shown.forEach((ch, i) => { const d = document.createElement('div'); d.className = 'tile ' + (ok || ch === w[i] ? 'ok' : 'bad'); d.style.animationDelay = (i * 0.03) + 's'; d.textContent = ch; el.appendChild(d); });
  const speedMode = view.random === 'speed';
  const entryT = { word, ok, wpm, acc, typed: t, name, mine, d, tier: view.entry ? view.entry.tier : view.tier, at: clockTime(), modeName: speedMode ? 'Speed' : mode === 'online' ? (net.local ? 'Vs CPU' : 'Online') : view.random ? 'Random' : 'Solo' };
  entryT.rec = mine ? recordWord(entryT) : null;
  const rec = entryT.rec;
  addTrack(entryT);
  studio.react(pid, ok);
  studio.setTV({ kind: 'result', ok, wpm, acc, word, typed: t, timeup: !t, level: tierLabel(view.tier, view.random), rec });
  if (!speedMode) studio.setShot('reaction');
  if (rec === 'all') { sfx.levelUp(); toast(`NEW ALL-TIME RECORD · ${fmt(wpm)} WPM on “${word}”`, 3200); }
  if (ok) {
    sfx.correct();
    const pop = $('#wpmPop');
    const tag = rec === 'all' ? 'ALL-TIME RECORD' : rec === 'top' ? 'TOP 10' : wpm >= 300 ? 'INHUMAN' : wpm >= 200 ? 'BLAZING' : wpm >= 120 ? 'FAST' : wpm >= 60 ? 'SOLID' : 'CORRECT';
    pop.innerHTML = `${fmt(wpm)} WPM<small>${acc != null ? acc + '% ACC · ' : ''}${tag}</small>`;
    pop.classList.remove('go'); void pop.offsetWidth; pop.classList.add('go');
    if (rec === 'all') speak([phraseLine('best')]);
    else if (!speedMode) speak(mine && wpm >= 150 ? [phraseLine('correct'), { gap: 0.1 }, phraseLine('fast')] : [phraseLine('correct')]);
  } else {
    sfx.wrong();
    if (!speedMode) speak([phraseLine(t ? 'wrong' : 'timeup')]);
  }
  $('#turnName').textContent = ok ? `${name} got it` : `It's spelled ${word.toUpperCase()}`;
  $('#hints').classList.add('off');
  $('#timerFill').style.transform = 'scaleX(0)';
}

function renderStrip() {
  if (mode !== 'online') { $('#strip').innerHTML = ''; return; }
  const ps = view.order.map(id => view.players.find(p => p.id === id)).filter(Boolean);
  $('#strip').innerHTML = ps.map(p => `<div class="prow ${p.id === view.pid && view.phase !== 'idle' ? 'cur' : ''} ${p.out ? 'out' : ''} ${p.id === myId ? 'me' : ''}">
    ${avatar(p.name, p.color)}<div class="nm">${esc(p.name)}</div><div class="lv">${p.out ? 'OUT' : '■'.repeat(Math.max(0, p.lives))}</div></div>`).join('');
}

// the clock, the TV timer and ticking in the last 5 seconds
function frame() {
  requestAnimationFrame(frame);
  if (view.phase !== 'turn') return;
  const el = performance.now() - view.t0 - view.lead;
  const tv = studio.tvState;
  if (el > 0 && tv.kind === 'listen') { tv.kind = 'spell'; }
  if (!view.time) { $('#timerFill').style.transform = 'scaleX(1)'; tv.timeFrac = null; return; }
  const left = Math.max(0, view.time - Math.max(0, el) / 1000);
  $('#timerFill').style.transform = `scaleX(${left / view.time})`;
  tv.timeFrac = left / view.time; tv.secs = left;
  const low = left <= (view.random === 'speed' ? 3 : 5) && el > 0;
  $('#timer').classList.toggle('low', low);
  setMood(low ? 'tense' : 'game');
  const s = Math.ceil(left);
  if (low && s !== view.lastTick && s > 0) { view.lastTick = s; sfx.tick(s <= 2); }
  if (mode === 'solo' && left <= 0 && el > 0) solo.timeout();
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------- typing, walking and keys
// Keys are read straight from keydown (not through a text box), so no keystroke is ever lost to focus, and every key
// carries the time the OS saw it (e.timeStamp), not the time the page got round to it while drawing the studio.
const spellIn = $('#spellIn');
function focusSpell() { const a = document.activeElement; if (a && a.classList.contains('chat-in') && !a.value) a.blur(); }
const typingNow = () => screen === 'game' && view.mine && view.phase === 'turn';
function spellKey(e) {
  const now = performance.now(), k = e.key;
  const t = e.timeStamp > 0 && Math.abs(now - e.timeStamp) < 5000 ? e.timeStamp : now;   // same clock as performance.now()
  if (/^[a-zA-Z]$/.test(k) && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();
    if (e.repeat || view.typed.length >= 70) return;
    const ch = k.toLowerCase(), pos = view.typed.length;
    if (!view.firstKey) view.firstKey = t;
    view.lastKey = t;
    view.keys++;
    if (view.entry && view.entry.word.toLowerCase()[pos] === ch && view.typed === view.entry.word.toLowerCase().slice(0, pos)) view.goodKeys++;
    setTyped(view.typed + ch);
  } else if (k === 'Backspace') {
    e.preventDefault();
    // Option/Ctrl/Cmd+Backspace wipes the whole word, like in a typing test
    if (view.typed) view.fixes++;
    setTyped(e.altKey || e.ctrlKey || e.metaKey ? '' : view.typed.slice(0, -1));
  } else if (k === 'Enter' || e.code === submitCode) {
    e.preventDefault();
    if (!e.repeat) submit(t);
  } else if (k === '1' || k === '2' || k === '3') {
    e.preventDefault();
    askHint(['word', 'def', 'sent'][+k - 1]);
  }
}
function setTyped(text) {
  if (text === view.typed) return;
  typing(text);
  if (mode === 'online') net.send({ t: 'type', text });
}
$('#hints').onclick = e => { const b = e.target.closest('button'); if (b) { askHint(b.dataset.say); b.blur(); } };
function askHint(kind) { if (mode === 'online') net.send({ t: 'say', kind }); else speakHint(kind); }
function stats(enterT) {
  // n letters typed = n keystroke intervals from the first letter to Enter
  const ms = (enterT || performance.now()) - view.firstKey;
  const t = enterT || performance.now();
  const left = view.time ? Math.max(0, view.time - Math.max(0, t - view.t0 - view.lead) / 1000) : null;
  return {
    wpm: view.firstKey ? wpmFor(view.typed.length, ms) : 0, acc: view.keys ? Math.round(100 * view.goodKeys / view.keys) : 0, ms: Math.round(ms),
    d: { ms: Math.round(ms), react: view.firstKey ? Math.round(view.firstKey - view.t0) : null, keys: view.keys, good: view.goodKeys, fixes: view.fixes, left },
  };
}
function submit(enterT) {
  if (!view.typed) return;
  const st = stats(enterT);
  sfx.submit();
  if (mode === 'online') { net.send({ t: 'submit', text: view.typed, wpm: st.wpm, acc: st.acc, d: st.d }); view.phase = 'sent'; }
  else solo.submit(view.typed, st.wpm, st.acc, st.d);
}
$('#game').addEventListener('pointerup', e => { if (!e.target.closest('.chat, button, input, select') && typingNow()) focusSpell(); });
const WALK_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
addEventListener('keydown', e => {
  const inText = !!(e.target.matches && e.target.matches('input, select, textarea')) && e.target !== spellIn;
  if (typingNow() && !inText && e.key !== 'Tab' && e.key !== 'Escape') { spellKey(e); return; }
  if (e.key === 'Tab' && (screen === 'game' || screen === 'lobby') && mode === 'online') {
    e.preventDefault();
    const chatIn = $(`#${screen === 'game' ? 'chatGame' : 'chatLobby'} .chat-in`);
    if (document.activeElement === chatIn) { chatIn.blur(); if (screen === 'game' && view.mine) focusSpell(); } else chatIn.focus();
    return;
  }
  if (e.key === 'Escape' && screen === 'game' && mode === 'solo' && solo.speed) { solo.speedOver(); return; }
  if (e.key === 'Escape' && $('#records').classList.contains('show')) { $('#records').classList.remove('show'); return; }
  if (inText) { if (e.key === 'Escape') { e.target.blur(); if (screen === 'game') focusSpell(); } return; }
  if (WALK_KEYS.has(e.code) && (screen === 'title' || screen === 'lobby')) { studio.setKey(e.code, true); if (e.code.startsWith('Arrow')) e.preventDefault(); return; }
  if (e.key === 'm' || e.key === 'M') $('#musicBtn').click();
  if (e.key === 'Enter' && screen === 'title' && !e.repeat) { e.preventDefault(); $('#soloBtn').click(); }
});
addEventListener('keyup', e => studio.setKey(e.code, false));
addEventListener('blur', () => studio.keys.clear());

// ================================================================ SOLO
const SOLO_LEAD = 2.2, REVEAL_MS = 2800;
const solo = {
  s: null, timer: 0,
  start(resume, forceTier) {
    mode = 'solo'; document.body.classList.add('solo');
    const prefs = { tier: +$('#soloTier').value, time: +$('#soloTime').value };
    store('sd.soloPrefs', prefs);
    if (forceTier !== undefined) prefs.tier = forceTier;
    this.s = resume ? { ...resume, used: new Set(resume.used) } : { startTier: prefs.tier, tier: prefs.tier, time: prefs.time, lives: 3, score: 0, correct: 0, streak: 0, bestStreak: 0, wpms: [], accs: [], best: 0, missed: [], used: new Set(), turns: 0 };
    this.speed = this.s.startTier === SPEED;
    this.s.startedAt = performance.now();
    document.body.classList.toggle('speed', this.speed);
    resetTrack();
    if (resume && resume.track) { track = resume.track; renderTrack(); }
    view.players = [{ id: SOLO_ID, name: myName(), color: profile.color, lives: 3 }]; view.order = [SOLO_ID]; view.pid = SOLO_ID;
    myId = SOLO_ID;
    studio.setPlayers(view.players, SOLO_ID);
    studio.speakerId = null;
    show('game');
    this.hud();
    $('#tiles').innerHTML = ''; $('#turnName').textContent = ''; $('#hints').classList.add('off');
    studio.setShot('game');
    studio.callUp(SOLO_ID);           // walk up to the mic during the countdown
    speak([phraseLine('start')]);
    countdown(() => this.next());
  },
  hud() {
    const s = this.s;
    $('#hudRound').textContent = `WORD ${Math.max(1, s.turns)}`;
    $('#hudScore').textContent = this.speed ? `STREAK ${fmt(s.streak)}` : `${fmt(s.score)} PTS`;
    $('#hudLives').textContent = this.speed ? `BEST ${fmt(s.best)}` : '■'.repeat(s.lives) + '□'.repeat(Math.max(0, 3 - s.lives));
    $('#hudAvg').textContent = fmt(s.wpms.length ? s.wpms.reduce((a, b) => a + b, 0) / s.wpms.length : 0);
    $('#hudAcc').textContent = s.accs && s.accs.length ? Math.round(s.accs.reduce((a, b) => a + b, 0) / s.accs.length) + '%' : '—';
  },
  tierNow() { const s = this.s; return s.startTier === SPEED ? SPEED : s.startTier === RANDOM ? RANDOM : Math.min(MAX_TIER, s.startTier + Math.floor(s.correct / 5)); },
  next() {
    if (mode !== 'solo') return;
    const s = this.s, random = this.speed ? 'speed' : s.startTier === RANDOM;
    const e = pickWord(this.speed ? SPEED : random ? RANDOM : this.tierNow(), s.used);
    s.tier = random ? Math.max(s.tier || 0, e.tier) : e.tier;
    s.turns++;
    this.cur = e;
    // speed mode: short clock, the word is said once and the clock starts almost straight away
    this.time = this.speed ? 8 : timeFor(s.time, e.word);
    beginTurn({ pid: SOLO_ID, name: myName(), entry: e, time: this.time, lead: this.speed ? 0.75 : SOLO_LEAD, mine: true, round: s.turns, tier: e.tier, random });
    this.hud();
  },
  submit(typed, wpm, acc = 0, d = null) {
    const s = this.s, e = this.cur;
    if (view.phase !== 'turn' || !e) return;
    const ok = isCorrect(e, typed);
    if (typed) (s.accs = s.accs || []).push(acc);   // misses count toward accuracy too (a timeout with nothing typed doesn't)
    const secsLeft = this.time ? Math.max(0, this.time - Math.max(0, performance.now() - view.t0 - view.lead) / 1000) : 0;
    const prevTier = this.tierNow();
    if (ok) {
      s.correct++; s.streak++; s.bestStreak = Math.max(s.bestStreak || 0, s.streak); s.wpms.push(wpm); s.best = Math.max(s.best, wpm);
      s.score += e.tier * 100 + Math.round(wpm) + Math.round(secsLeft * 5) + Math.min(10, s.streak - 1) * 20;
    } else { if (!this.speed) s.lives--; s.streak = 0; s.missed.push({ word: e.word, typed }); }
    if (!d) d = typed ? stats().d : { keys: view.keys, good: view.goodKeys, fixes: view.fixes, left: 0 };   // timeouts
    showResult({ ok, word: e.word, typed, wpm, acc, d, mine: true, name: myName(), pid: SOLO_ID });
    this.hud();
    if (this.speed) { clearTimeout(this.timer); this.timer = setTimeout(() => this.next(), ok ? 450 : 1400); return; }   // endless
    const newTier = this.tierNow();
    clearTimeout(this.timer);
    if (s.lives <= 0) { this.timer = setTimeout(() => this.over(), REVEAL_MS + 400); return; }
    this.timer = setTimeout(() => {
      if (newTier > prevTier) { sfx.levelUp(); toast(`Level ${newTier} · ${TIER_NAMES[newTier]}`); speak([phraseLine('level')]); }
      this.next();
    }, REVEAL_MS + (ok ? 0 : 1000) + (newTier > prevTier ? 1400 : 0));
  },
  timeout() { if (view.phase === 'turn') this.submit(view.typed || '', 0, 0); },
  save(flash) {
    if (mode !== 'solo' || !this.s || this.s.lives <= 0) return;
    if (this.speed) return;   // speed runs aren't saved mid-run; they end when you stop
    store('sd.run', { ...this.s, used: [...this.s.used], track: track.slice(0, 60) });
    if (flash) { const el = $('#saved'); el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 1200); }
  },
  quit() { this.save(false); this.stop(); },
  stop() { clearTimeout(this.timer); view.phase = 'idle'; shush(); mode = null; document.body.classList.remove('solo', 'speed'); setMood('menu'); },
  speedOver() {
    const s = this.s;
    clearTimeout(this.timer); shush();
    view.phase = 'idle'; setMood('menu');
    const avg = s.wpms.length ? Math.round(s.wpms.reduce((a, b) => a + b, 0) / s.wpms.length) : 0;
    const accAvg = s.accs.length ? Math.round(s.accs.reduce((a, b) => a + b, 0) / s.accs.length) : 0;
    const runRec = recordRun({ avg, best: s.best, words: s.correct, misses: s.missed.length, acc: accAvg, streak: s.bestStreak || 0, secs: Math.round((performance.now() - (s.startedAt || performance.now())) / 1000) });
    studio.setTV({ kind: 'over', title: runRec ? 'NEW RECORD RUN' : 'SPEED RUN', sub: `${fmt(avg)} WPM AVERAGE · ${fmt(s.correct)} WORDS` });
    studio.setShot('wide');
    $('#resKicker').textContent = 'SPEED MODE';
    $('#resTitle').textContent = runRec ? 'New record run' : `${fmt(avg)} WPM average`;
    $('#resSub').textContent = s.correct < 10 ? 'Spell 10+ words in one run to set a run record' : `${fmt(s.correct)} words, best streak ${s.bestStreak || 0}`;
    $('#resStats').innerHTML = [['WORDS', s.correct], ['MISSES', s.missed.length], ['BEST WPM', s.best], ['AVG WPM', avg], ['ACCURACY', s.accs.length ? accAvg + '%' : '—'], ['BEST STREAK', s.bestStreak || 0]].map(([k, v]) => `<div><b>${typeof v === 'number' ? fmt(v) : v}</b><span>${k}</span></div>`).join('');
    $('#resTable').innerHTML = wordLog();
    $('#resMissed').innerHTML = '';
    $('#resNote').textContent = '';
    $('#againBtn').textContent = 'GO AGAIN';
    show('results');
    runRec ? sfx.win() : sfx.correct();
    if (runRec) speak([phraseLine('best')]);
  },
  over() {
    const s = this.s;
    localStorage.removeItem('sd.run');
    const avg = s.wpms.length ? Math.round(s.wpms.reduce((a, b) => a + b, 0) / s.wpms.length) : 0;
    const best = load('sd.best', { score: 0, wpm: 0, words: 0 });
    const newBest = s.score > best.score;
    store('sd.best', { score: Math.max(best.score, s.score), wpm: Math.max(best.wpm, s.best), words: Math.max(best.words, s.correct) });
    view.phase = 'idle';
    setMood('menu');
    studio.setTV({ kind: 'over', title: newBest ? 'NEW BEST' : 'GAME OVER', sub: `${fmt(s.score)} POINTS · ${fmt(s.correct)} WORDS` });
    studio.setShot('wide');
    if (newBest) studio.react(SOLO_ID, true);
    $('#resKicker').textContent = s.startTier === RANDOM ? 'RANDOM MODE' : 'SOLO';
    $('#resTitle').textContent = newBest ? 'New personal best' : 'Game over';
    $('#resSub').textContent = s.startTier === RANDOM ? `Toughest word you saw: Level ${s.tier} · ${TIER_NAMES[s.tier]}` : `You reached Level ${s.tier} · ${TIER_NAMES[s.tier]}`;
    const accAvg = s.accs && s.accs.length ? Math.round(s.accs.reduce((a, b) => a + b, 0) / s.accs.length) + '%' : '—';
    $('#resStats').innerHTML = [['SCORE', s.score], ['WORDS', s.correct], ['BEST WPM', s.best], ['AVG WPM', avg], ['ACCURACY', accAvg]].map(([k, v]) => `<div><b>${typeof v === 'number' ? fmt(v) : v}</b><span>${k}</span></div>`).join('');
    $('#resTable').innerHTML = wordLog();
    $('#resMissed').innerHTML = '';
    $('#resNote').textContent = '';
    $('#againBtn').textContent = 'PLAY AGAIN';
    show('results');
    newBest ? sfx.win() : sfx.lose();
    speak([phraseLine(newBest ? 'best' : 'over')]);
  },
};
setInterval(() => { if (mode === 'solo' && screen === 'game') solo.save(true); }, 30000);   // auto-save every 30 s

function countdown(done) {
  const cd = $('#countdown');
  cd.classList.add('show');
  let n = 3;
  const step = () => {
    if (n === 0) { cd.innerHTML = '<span>GO</span>'; if (view.phase !== 'turn') studio.setTV({ kind: 'countdown', n: 'GO' }); sfx.count(true); setTimeout(() => { cd.classList.remove('show'); done && done(); }, 450); return; }
    cd.innerHTML = `<span>${n}</span>`; if (view.phase !== 'turn') studio.setTV({ kind: 'countdown', n }); sfx.count(false); n--; setTimeout(step, 750);
  };
  step();
}

$('#soloBtn').onclick = () => { unlock(); sfx.click(); localStorage.removeItem('sd.run'); solo.start(); };
$('#randomBtn').onclick = () => { unlock(); sfx.click(); localStorage.removeItem('sd.run'); solo.start(null, RANDOM); };
$('#speedBtn').onclick = () => { unlock(); sfx.click(); solo.start(null, SPEED); };
$('#continueBtn').onclick = () => { unlock(); sfx.click(); const r = load('sd.run', null); if (r) solo.start(r); };

// ================================================================ ONLINE
function serverBase() {
  if (false) return location.origin;
  return (window.SD_SERVER || 'https://spelldown.onrender.com').replace(/\/$/, '');
}
const net = {
  ws: null, queue: [], local: null,   // local: VS CPU — the server's own lobby code running in this page (no internet)
  connect() {
    if (this.local) return;
    if (this.ws && this.ws.readyState <= 1) return;
    $('#netStatus').textContent = 'Connecting… (the server can take ~30 s to wake up)';
    const ws = this.ws = new WebSocket(serverBase().replace(/^http/, 'ws'));
    ws.onopen = () => { $('#netStatus').textContent = 'Connected'; sendProfile(); for (const m of this.queue) ws.send(JSON.stringify(m)); this.queue = []; };
    ws.onmessage = e => onMsg(JSON.parse(e.data));
    ws.onclose = () => { this.ws = null; if (mode === 'online') { toast('Lost connection to the server'); leaveOnline(); } $('#netStatus').textContent = 'Not connected'; };
    ws.onerror = () => { $('#netStatus').textContent = `Can't reach the server at ${serverBase()}`; };
  },
  send(m) { if (this.local) return this.local.send(m); if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); else { this.queue.push(m); this.connect(); } },
};
// VS CPU: a private lobby with computer spellers, all in the page. Online is only touched when you pick it.
function playCpu(n = 3) {
  if (net.ws) { net.ws.onclose = null; try { net.ws.close(); } catch {} net.ws = null; }
  net.queue = [];
  if (net.local) net.local.close();
  net.local = createLocalServer().connect(onMsg);
  document.body.classList.add('local');
  net.send({ t: 'profile', name: myName(), color: profile.color });
  net.send({ t: 'create', public: false });
  for (let i = 0; i < n; i++) net.send({ t: 'addbot' });
}
function sendProfile() { if (net.local) net.local.send({ t: 'profile', name: myName(), color: profile.color }); else if (net.ws && net.ws.readyState === 1) net.ws.send(JSON.stringify({ t: 'profile', name: myName(), color: profile.color })); }

$('#cpuBtn').onclick = () => { unlock(); sfx.click(); playCpu(+$('#cpuCount').value || 3); };
const goOnline = () => { if (net.local) { net.local.close(); net.local = null; document.body.classList.remove('local'); } };
$('#quickBtn').onclick = () => { unlock(); sfx.click(); goOnline(); net.send({ t: 'quick' }); };
$('#createBtn').onclick = () => { unlock(); sfx.click(); goOnline(); net.send({ t: 'create', public: false }); };
$('#joinBtn').onclick = () => { unlock(); const c = $('#codeIn').value.toUpperCase().replace(/[^A-Z]/g, ''); if (c.length !== 4) return toast('Lobby codes are 4 letters'); sfx.click(); goOnline(); net.send({ t: 'join', code: c }); };
$('#codeIn').onkeydown = e => { if (e.key === 'Enter') $('#joinBtn').click(); };
$('#lobbyList').onclick = e => { const r = e.target.closest('.row'); if (r) { unlock(); goOnline(); net.send({ t: 'join', code: r.dataset.code }); } };
setInterval(() => { if (screen === 'title' && net.ws && net.ws.readyState === 1) net.send({ t: 'list' }); }, 4000);
// share where I'm standing while walking around the lobby
let lastPos = '';
setInterval(() => {
  if (mode !== 'online' || screen !== 'lobby') return;
  const p = studio.myPos(); if (!p) return;
  const k = JSON.stringify(p); if (k === lastPos) return; lastPos = k;
  net.send({ t: 'pos', ...p });
}, 100);

for (const id of ['chatLobby', 'chatGame']) {
  const el = $('#' + id); el.appendChild($('#chatTpl').content.cloneNode(true));
  const inp = el.querySelector('.chat-in');
  el.querySelector('.tabs').onclick = e => {
    const b = e.target.closest('.tab'); if (!b) return;
    el.classList.toggle('words', b.dataset.tab === 'words');
    el.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t === b));
  };
  inp.onkeydown = e => {
    if (e.key === 'Enter') { const text = inp.value.trim(); if (text) net.send({ t: 'chat', text }); inp.value = ''; if (screen === 'game' && view.mine && view.phase === 'turn') focusSpell(); }
  };
}
function addChat(m) {
  const html = m.sys ? `<div class="m sys">${esc(m.text)}</div>` : `<div class="m"><b style="color:${esc(m.color === '#1f1f24' ? '#9a9aa3' : m.color)}">${esc(m.name)}</b>${esc(m.text)}</div>`;
  for (const log of $$('.chat-log')) { log.insertAdjacentHTML('beforeend', html); while (log.children.length > 80) log.firstChild.remove(); log.scrollTop = log.scrollHeight; }
}

let room = null;
function onMsg(m) {
  switch (m.t) {
    case 'hello': myId = m.id; break;
    case 'list':
      $('#lobbyList').innerHTML = m.rooms.length ? m.rooms.map(r => `<div class="row" data-code="${esc(r.code)}"><span><b>${esc(r.host || '?')}</b>'s lobby</span><span>${r.n}/20 · ${r.phase === 'lobby' ? 'waiting' : 'playing'}</span></div>`).join('') : '<div class="net-status">No public lobbies right now. Make one.</div>';
      break;
    case 'joined':
      mode = 'online'; document.body.classList.remove('solo');
      $$('.chat-log').forEach(l => l.innerHTML = '');
      history.replaceState(null, '', location.pathname + (false && !net.local ? '?room=' + m.code : location.search));
      sfx.join();
      studio.setPlayers([], myId);
      studio.setShot('lobby');
      show('lobby');
      break;
    case 'room': onRoom(m); break;
    case 'pos': studio.setRemote(m.id, m.x, m.z, m.yaw, m.moving); break;
    case 'start':
      view.order = m.order;
      resetTrack();
      show('game'); view.phase = 'idle';
      $('#tiles').innerHTML = ''; $('#turnName').textContent = 'Get ready…'; $('#hudScore').textContent = ''; $('#hints').classList.add('off');
      studio.speakerId = null;
      studio.setShot('wide');
      studio.order = m.order;
      studio.arrange();
      renderStrip();
      speak([phraseLine('start')]);
      countdown();
      break;
    case 'turn': {
      if (screen !== 'game') show('game');
      const e = { word: m.word, alts: [], def: m.def, sent: m.sent, tier: m.tier };
      beginTurn({ pid: m.pid, name: m.name, entry: e, time: m.time, lead: m.lead, mine: m.pid === myId, round: m.round, tier: m.tier, late: m.late, random: m.random });
      break;
    }
    case 'typing': if (m.pid !== myId && m.pid === view.pid) typing(m.text); break;
    case 'say': speakHint(m.kind); break;
    case 'result': {
      const p = view.players.find(q => q.id === m.pid);
      if (p) { p.lives = m.lives; p.out = m.out; }
      showResult({ ok: m.ok, word: m.word, typed: m.typed, wpm: m.wpm, acc: m.acc, d: m.d, mine: m.pid === myId, name: p ? p.name : '?', pid: m.pid });
      const sp = studio.people.get(m.pid); if (sp) sp.out = m.out;
      setTimeout(() => { if (view.phase === 'reveal') studio.setShot(m.out ? 'wide' : 'game'); }, 1800);
      if (m.out) setTimeout(() => { toast(m.pid === myId ? "You're out. Stick around and chat." : `${p ? p.name : '?'} is out`); if (m.pid === myId) sfx.lose(); speak([phraseLine('out')]); }, 900);
      renderStrip();
      break;
    }
    case 'over': onOver(m); break;
    case 'stopped': view.phase = 'idle'; shush(); studio.setShot('lobby'); show('lobby'); setMood('menu'); break;
    case 'chat': addChat(m); if (!m.sys && m.id !== myId) sfx.chat(); break;
    case 'error': toast(m.text); break;
    case 'kicked': toast('The host removed you from the lobby'); leaveOnline(); break;
  }
}

function onRoom(r) {
  const was = room;
  room = r;
  view.players = r.players;
  const me = r.players.find(p => p.id === myId);
  const host = r.hostId === myId;
  const fresh = new Set(r.players.filter(p => !studio.people.has(p.id)).map(p => p.id));
  studio.setPlayers(r.players, myId);
  // newcomers walk in from the side to where they were standing (or a free spot)
  r.players.forEach((p, i) => {
    if (!fresh.has(p.id)) return;
    const per = studio.people.get(p.id);
    if (r.phase === 'lobby') {
      const [hx, hz, yaw] = studio.homeSpot(i, r.players.length);
      const x = p.x ?? hx, z = p.z ?? hz;
      if (p.id === myId || (was == null)) per.place(x, z, p.yaw ?? yaw); else per.walkTo([[x, z]], p.yaw ?? yaw, () => per.set(p.bot ? 'watch' : 'idle'));
      if (p.bot) per.set('watch');
    }
  });
  $('#lobbyCode').textContent = r.code;
  $('#lobbyCount').textContent = `${r.players.length}/${r.max}`;
  $('#players').innerHTML = r.players.map(p => `<div class="prow ${p.id === myId ? 'me' : ''}">${avatar(p.name, p.color)}
      <div class="nm">${esc(p.name)}</div><div class="tg">${p.id === r.hostId ? 'HOST' : p.bot ? 'CPU' : p.id === myId ? 'YOU' : p.spec ? 'WATCHING' : ''}</div>
      ${host && p.id !== myId ? `<button class="kick" data-kick="${p.id}" title="Remove">✕</button>` : ''}</div>`).join('');
  const s = r.settings;
  $('#setLives').value = s.lives; $('#setTime').value = s.time; $('#setTier').value = s.tier; $('#setCpu').value = s.cpu; $('#setPublic').checked = r.public;
  $('#settings').classList.toggle('locked', !host);
  $('#startBtn').classList.toggle('hidden', !host);
  $('#waitHost').classList.toggle('hidden', host);
  $('#startBtn').textContent = r.players.length === 1 ? 'START (SOLO LOBBY)' : `START GAME · ${r.players.length}`;
  if (screen === 'lobby') studio.setTV({ kind: 'lobby', title: `${r.players.length} IN THE STUDIO`, sub: host ? 'Start when everyone is here' : 'Waiting for the host', code: r.code });
  if (was && r.players.length > was.players.length && r.phase === 'lobby') sfx.join();
  if (screen === 'game') { renderStrip(); studio.order = view.order; }
  if (r.phase === 'lobby' && (screen === 'game' || (screen === 'results' && was && was.phase !== 'lobby'))) {
    if (screen === 'results') $('#resNote').textContent = 'Back in the lobby. Press PLAY AGAIN.';
    else { show('lobby'); studio.setShot('lobby'); }
  }
  if (me && screen === 'game') { $('#hudLives').textContent = me.spec ? 'WATCHING' : me.out ? 'OUT' : '■'.repeat(me.lives); $('#hudAvg').textContent = fmt(me.avg); $('#hudAcc').textContent = me.acc ? me.acc + '%' : '—'; }
}
$('#players').onclick = e => { const k = e.target.dataset.kick; if (k) net.send({ t: 'kick', id: +k }); };
$('#settings').onchange = () => net.send({ t: 'settings', lives: +$('#setLives').value, time: +$('#setTime').value, tier: +$('#setTier').value, cpu: +$('#setCpu').value, public: $('#setPublic').checked });
$('#addBotBtn').onclick = () => { sfx.click(); net.send({ t: 'addbot' }); };
$('#startBtn').onclick = () => { unlock(); sfx.click(); net.send({ t: 'start' }); };
$('#leaveBtn').onclick = () => { sfx.click(); net.send({ t: 'leave' }); leaveOnline(); };
$('#copyBtn').onclick = async () => {
  const link = `${serverBase()}/?room=${room.code}`;
  try { await navigator.clipboard.writeText(link); toast('Invite link copied. Friends can also type code ' + room.code); }
  catch { prompt('Send this link to your friends:', link); }
};

function onOver(m) {
  view.phase = 'idle';
  setMood('menu');
  const win = m.winner === myId;
  const w = m.ranking.find(p => p.id === m.winner);
  if (w) studio.celebrate(w.id);
  studio.setShot(w ? 'reaction' : 'wide');
  studio.setTV({ kind: 'over', title: w ? `${w.name} WINS` : 'GAME OVER', sub: `${fmt(m.words)} WORDS SPELLED` });
  $('#resKicker').textContent = 'FINAL STANDINGS';
  $('#resTitle').textContent = win ? 'You win' : w ? `${w.name} wins` : 'Game over';
  $('#resSub').textContent = `${fmt(m.words)} words were spelled this game`;
  const me = m.ranking.find(p => p.id === myId);
  $('#resStats').innerHTML = me ? [['PLACE', '#' + me.place], ['WORDS', me.correct], ['BEST WPM', me.best], ['AVG WPM', me.avg], ['ACCURACY', me.acc ? me.acc + '%' : '—']].map(([k, v]) => `<div><b>${typeof v === 'number' ? fmt(v) : v}</b><span>${k}</span></div>`).join('') : '';
  $('#resTable').innerHTML = `<table><tr><th>#</th><th style="text-align:left">SPELLER</th><th>WORDS</th><th>BEST WPM</th><th>AVG WPM</th><th>ACC</th></tr>${m.ranking.map(p => `<tr class="${p.id === myId ? 'me' : ''}"><td>${p.place}</td><td style="text-align:left">${avatar(p.name, p.color)}${esc(p.name)}${p.bot ? ' <small style="opacity:.45">CPU</small>' : ''}</td><td>${fmt(p.correct)}</td><td>${fmt(p.best)}</td><td>${fmt(p.avg)}</td><td>${p.acc ? p.acc + '%' : '—'}</td></tr>`).join('')}</table>`;
  $('#resMissed').innerHTML = '';
  $('#resNote').textContent = 'Back to the lobby in a few seconds…';
  $('#againBtn').textContent = 'BACK TO LOBBY';
  setTimeout(() => { if (screen === 'game') show('results'); }, 2200);   // let the winner have their moment first
  win ? sfx.win() : sfx.lose();
  speak([phraseLine(win ? 'youwin' : 'win')]);
}

function leaveOnline() {
  if (net.local) { net.local.close(); net.local = null; document.body.classList.remove('local'); }
  mode = null; room = null; view.phase = 'idle'; shush(); setMood('menu');
  history.replaceState(null, '', location.pathname + (location.search.includes('room=') ? '' : location.search));
  goTitle();
}
function goTitle() {
  show('title'); renderBest();
  myId = SOLO_ID; studio.speakerId = null;
  titleCast();
  studio.setShot('title');
  studio.setTV({ kind: 'title' });
}

// ---------------------------------------------------------------- navigation buttons
$('#quitBtn').onclick = () => {
  sfx.click();
  if (mode === 'solo' && solo.speed) solo.speedOver();
  else if (mode === 'solo') { solo.quit(); goTitle(); toast('Run saved. Press Continue to keep going.'); }
  else if (mode === 'online') { net.send({ t: 'leave' }); leaveOnline(); }
};
$('#againBtn').onclick = () => {
  sfx.click();
  if (mode === 'online' && room) { show('lobby'); studio.setShot('lobby'); }
  else { localStorage.removeItem('sd.run'); solo.start(null, solo.s ? solo.s.startTier : undefined); }
};
$('#menuBtn').onclick = () => {
  sfx.click();
  if (mode === 'online') { net.send({ t: 'leave' }); leaveOnline(); }
  else { solo.stop(); goTitle(); }
};
addEventListener('resize', () => { if (screen === 'game') sizeTiles($('#tiles').children.length); });
addEventListener('beforeunload', () => solo.save(false));

goTitle();
{ const me = studio.people.get(SOLO_ID); if (me) { me.place(0.8, 0.6, 0.5); me.faceYaw = 0.5; } }
if (Q.get('room')) net.send({ t: 'join', code: Q.get('room') });
setMood('menu');

// ---------------------------------------------------------------- test hooks
window.__sd = { view, solo, net, onMsg, studio, get mode() { return mode; }, get room() { return room; } };
if (Q.get('solo')) solo.start(null, Q.has('tier') ? +Q.get('tier') : undefined);
if (Q.get('type')) { const iv = setInterval(() => { if (view.phase === 'turn') { clearInterval(iv); typing(Q.get('type')); } }, 100); }
if (Q.get('fake')) {
  const names = ['EDGAR', 'MARCUS', 'JADE', 'TYLER', 'NINA', 'DEV', 'CARMEN', 'OMAR', 'RILEY', 'SASHA', 'KAI', 'VICTOR', 'MAYA', 'DARIUS', 'ELENA', 'JONAH', 'PRIYA', 'LEO', 'ZOE', 'ANDRE'];
  const n = +(Q.get('n') || 20);
  const players = names.slice(0, n).map((nm, i) => ({ id: i + 1, name: nm, color: COLORS[(i * 3) % COLORS.length], bot: i > 3, lives: i % 5 === 3 ? 0 : 2 - (i % 3 === 1), out: false, spec: false, correct: 3, best: 70, avg: 55 }));
  onMsg({ t: 'hello', id: 1 }); onMsg({ t: 'joined', code: 'KXQV' });
  onMsg({ t: 'room', code: 'KXQV', public: true, hostId: 1, phase: 'lobby', settings: { lives: 2, time: 20, tier: 0, cpu: 1 }, round: 1, players, max: 20 });
  [['MARCUS', '#b3261e', 'ready when you are'], ['JADE', '#0f766e', 'random mode, lets go'], ['', '', 'TYLER joined'], ['EDGAR', '#e4e4e7', 'good luck']].forEach(([name, color, text]) => onMsg({ t: 'chat', id: 9, name, color, text, sys: !name }));
  if (Q.get('fake') === 'game') {
    onMsg({ t: 'start', order: players.map(p => p.id) });
    players.forEach((p, i) => { if (i % 5 === 3) { p.out = true; const sp = studio.people.get(p.id); if (sp) sp.out = true; } });
    studio.arrange();
    setTimeout(() => { onMsg({ t: 'turn', pid: 3, name: 'JADE', word: 'mischievous', def: 'Playfully causing trouble.', sent: 'The mischievous puppy stole my sock.', tier: 4, random: true, round: 3, time: 20, lead: 0, late: true }); onMsg({ t: 'typing', pid: 3, text: 'mischi' }); }, 3000);
  }
}
if (Q.get('icon')) {
  // app icon: a person at the mic in front of the glowing TV, taken from the studio itself
  document.querySelectorAll('.screen, .corner, #vignette').forEach(e => e.remove());
  studio.setShot('icon');
}
