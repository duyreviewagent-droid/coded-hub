// The playroom activities. Each one gets an `api` from main.js (win, oops, demo, hint, speak, say…) and builds
// itself inside api.stage. Nothing can be failed: a wrong tap just wiggles and lets you try again. Every
// activity shows what to do: a hand demonstrates the move on the first go (and again if nothing happens),
// Hoppy's bubble shows the target, and a real voice says the command word.
import { S, DRUM, note, hit, sound, hasSound, A } from './audio.js';
import { LETTERS, NUMBERS, COUNT_THINGS, COLORS, COLOR_THINGS, SHAPES, ANIMALS, FARM, VEHICLES, MATCH_PICS, PUZZLE_PICS, TUNES, ABC_SONG, FRUITS, SORT_ANIMALS, SORT_VEHICLES, pic } from './data.js';

const shapeSvg = (s, fill, cls = '', extra = '') => `<svg class="${cls}" viewBox="-4 -4 108 108"><path d="${s.d}" fill="${fill}" ${extra}/></svg>`;
// painted wooden shape: colour + real wood grain + soft bevel
const woodShape = (s, cls = '') => `<svg class="${cls}" viewBox="-4 -4 108 108"><defs><pattern id="wg-${s.id}" patternUnits="userSpaceOnUse" width="110" height="110"><image href="img/tex/oak_veneer_01.jpg" width="110" height="110" preserveAspectRatio="xMidYMid slice"/></pattern>
  <linearGradient id="bv-${s.id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient></defs>
  <path d="${s.d}" fill="${s.color}"/><path d="${s.d}" fill="url(#wg-${s.id})" style="mix-blend-mode:multiply" opacity=".55"/><path d="${s.d}" fill="url(#bv-${s.id})"/><path d="${s.d}" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="2.5"/></svg>`;
const balloon = (c, inner, i = 0) => `<button class="balloon" style="--c:${c.hex};--k:${c.dark};--i:${i}"><span class="bl">${inner}</span><i></i></button>`;
function popEl(api, b, color) {
  const r = b.getBoundingClientRect();
  api.burst(r.left + r.width / 2, r.top + r.height / 2, 26, color ? [color, '#fff', color] : undefined);
  b.classList.add('popped');
}
function autoTap(api, target, ms = 900) { if (api.auto) api.after(ms, () => target && target.isConnected && target.click()); }
const sayThing = (api, item) => api.sayAny(item.voice || 'w-' + item.id, 'w-' + item.id, 'animal-' + item.id);
/** Drag helper: makes `el` draggable; onDrop(x, y) returns true if it was accepted, otherwise it springs back. */
function draggable(el, onDrop, onPick) {
  let sx = 0, sy = 0, on = false;
  el.style.touchAction = 'none';
  el.addEventListener('pointerdown', e => { on = true; sx = e.clientX; sy = e.clientY; el.setPointerCapture(e.pointerId); el.classList.add('drag'); onPick && onPick(); });
  el.addEventListener('pointermove', e => { if (on) { el.dx = e.clientX - sx; el.dy = e.clientY - sy; el.style.transform = `translate(${el.dx}px,${el.dy}px) scale(1.08)`; } });
  const up = e => {
    if (!on) return; on = false; el.classList.remove('drag');
    const moved = Math.hypot(e.clientX - sx, e.clientY - sy) > 12;
    if (!(moved && onDrop(e.clientX, e.clientY))) { el.dx = el.dy = 0; el.style.transform = ''; }
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}
const inside = (el, x, y, pad = 24) => { const r = el.getBoundingClientRect(); return x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad; };
/** Flies `el` onto `target` and resolves when it lands. */
function flyTo(api, el, target, scale) {
  const pr = el.getBoundingClientRect(), hr = target.getBoundingClientRect();
  const dx = (el.dx || 0) + hr.left + hr.width / 2 - (pr.left + pr.width / 2), dy = (el.dy || 0) + hr.top + hr.height / 2 - (pr.top + pr.height / 2);
  el.style.transition = 'transform .35s cubic-bezier(.3,1.4,.6,1)';
  el.style.transform = `translate(${dx}px,${dy}px) scale(${scale ?? (hr.width / pr.width).toFixed(3)})`;
  return new Promise(r => api.after(370, r));
}

// ===================================================================================== ABC
function abc(api) {
  const root = api.el(`<div class="abc">
    <div class="strip">${LETTERS.map((L, i) => `<button class="lt" data-i="${i}">${api.letter(L.l)}</button>`).join('')}</div>
    <div class="abcmain"><button class="arrow prev">◀</button><div class="card"></div><button class="arrow next">▶</button></div>
    <button class="sing">🎵 <span>ABC song</span></button></div>`);
  api.stage.appendChild(root);
  const card = root.querySelector('.card'), strip = [...root.querySelectorAll('.lt')];
  let i = 0, wi = 0, seen = new Set(), singing = false, songTimers = [];
  function show(n, quiet, word = 0) {
    i = (n + 26) % 26; wi = word; const L = LETTERS[i], W = L.words[wi];
    const name = W.name.replace(new RegExp(L.l, 'i'), m => `<b>${m}</b>`);
    card.innerHTML = `<div class="bigl">${L.l}<span>${L.l.toLowerCase()}</span></div><div class="pic">${pic(W.id)}</div><div class="word">${name}</div>
      <div class="dots">${L.words.map((_, k) => `<i class="${k === wi ? 'on' : ''}"></i>`).join('')}</div>`;
    card.classList.remove('in'); void card.offsetWidth; card.classList.add('in');
    strip.forEach((b, k) => b.classList.toggle('on', k === i));
    if (quiet) return;
    note('chime', [60, 62, 64, 67, 69, 72, 74, 76, 79, 81][i % 10] + 12, undefined, 0.5);
    api.sayList([`letter-${L.l.toLowerCase()}`, W.voice]);
    seen.add(i * 2 + wi);
    if (seen.size % 6 === 0 && !singing && !seen.has('w' + seen.size)) { seen.add('w' + seen.size); api.after(1600, () => api.win(card, { text: `${L.l}!` })); }
  }
  // tap the picture to see the letter's other word; tap the letter to hear it again
  card.addEventListener('click', e => {
    if (e.target.closest('.pic')) { show(i, false, (wi + 1) % LETTERS[i].words.length); card.querySelector('.pic').classList.add('boing'); }
    else show(i, false, wi);
  });
  root.querySelector('.prev').onclick = () => show(i - 1);
  root.querySelector('.next').onclick = () => show(i + 1);
  strip.forEach(b => b.onclick = () => show(+b.dataset.i));
  const singBtn = root.querySelector('.sing');
  singBtn.onclick = () => singing ? stopSong() : sing();
  function stopSong() { singing = false; singBtn.classList.remove('on'); root.classList.remove('singing'); api.music('play'); songTimers.forEach(clearTimeout); songTimers = []; card.classList.remove('party'); }
  function sing() {
    singing = true; singBtn.classList.add('on'); root.classList.add('singing'); api.music(null);
    let t = 600; const beat = 470;
    ABC_SONG.forEach(([l, m, b], k) => {
      const at = t;
      songTimers.push(setTimeout(() => {
        if (!api.live() || !singing) return;
        note('xylo', m + 12, undefined, 0.5); note('piano', m - 12, undefined, 0.25);
        if (k % 2 === 0) hit('shaker', 0.25);
        if (l && l !== '*') show(LETTERS.findIndex(x => x.l === l), true);
        if (l === '*') { strip.forEach(b => b.classList.add('on')); card.classList.add('party'); if (k % 2) api.burst(innerWidth * (0.2 + Math.random() * 0.6), innerHeight * 0.4, 12); }
      }, at));
      t += b * beat;
    });
    songTimers.push(setTimeout(() => { if (!api.live() || !singing) return; stopSong(); show(0, true); api.win(card, { big: true, text: 'A B C!' }); }, t + 300));
  }
  show(0, true); api.speak(`<span class="bub-big">A B C</span>`);
  api.after(700, () => api.demo(root.querySelector('.next')));
  return {
    key(e) { const k = e.key.toUpperCase(); const n = LETTERS.findIndex(x => x.l === k); if (n >= 0 && e.key.length === 1) { if (singing) stopSong(); show(n); return; } if (e.key === 'ArrowRight') return show(i + 1); if (e.key === 'ArrowLeft') return show(i - 1); return false; },
    stop() { singing = false; songTimers.forEach(clearTimeout); },
  };
}

// ===================================================================================== LETTER HUNT
function hunt(api) {
  const root = api.el(`<div class="sky-game"><div class="balloons"></div></div>`); api.stage.appendChild(root);
  const box = root.querySelector('.balloons');
  let streak = 0, rounds = 0;
  function round() {
    const n = api.big ? 4 : (streak >= 3 ? 3 : 2);
    const picks = api.sample(LETTERS, n), target = picks[0];
    const matchCase = api.big && Math.random() < 0.45;     // big kids: find little "a" for big "A"
    const show = l => matchCase ? l.toLowerCase() : api.letter(l);
    api.speak(`<span class="bub-big">${api.letter(target.l)}</span>${matchCase ? '<span class="bub-sm">→ ' + target.l.toLowerCase() + '</span>' : ''}${pic(target.words[0].id, 'cut', 'bub-ph')}`);
    api.sayList(['cmd-find', `letter-${target.l.toLowerCase()}`]);
    box.innerHTML = '';
    const cols = api.shuffle(COLORS.slice(0, 7));
    api.shuffle(picks).forEach((L, k) => {
      const b = api.el(balloon(cols[k], show(L.l), k)); box.appendChild(b);
      b.onclick = async () => {
        if (b.classList.contains('popped')) return;
        if (L !== target) { streak = 0; api.oops(b); return; }
        S.pop(); popEl(api, b, cols[k].hex); streak++;
        box.querySelectorAll('.balloon').forEach(x => x !== b && x.classList.add('away'));
        if (await api.win(b, { sayId: `letter-${L.l.toLowerCase()}`, text: `${target.l}!` })) api.after(400, round);
      };
      if (L === target) { if (rounds++ === 0) api.after(1400, () => api.demo(b)); api.hint(b); autoTap(api, b, 1800); }
    });
  }
  round();
}

// ===================================================================================== COUNTING
function count(api) {
  const root = api.el(`<div class="count"><div class="tally">0</div><div class="field"></div><div class="answers"></div></div>`); api.stage.appendChild(root);
  const field = root.querySelector('.field'), tally = root.querySelector('.tally'), answers = root.querySelector('.answers');
  let last = 0, rounds = 0;
  function round() {
    const max = api.big ? 10 : 5;
    let n; do n = 1 + api.rand(max); while (n === last); last = n;
    const thing = api.pick(COUNT_THINGS);
    field.innerHTML = ''; answers.innerHTML = ''; tally.textContent = ''; tally.className = 'tally';
    api.speak(`<span class="bub-big">1 2 3</span>`); api.say('cmd-count');
    const cols = Math.ceil(Math.sqrt(n * 1.8)), rows = Math.ceil(n / cols);
    const cells = api.shuffle(Array.from({ length: cols * rows }, (_, k) => k)).slice(0, n);
    let counted = 0;
    cells.forEach((c, k) => {
      const x = ((c % cols) + 0.5) / cols * 100, y = (Math.floor(c / cols) + 0.5) / rows * 100;
      const it = api.el(`<button class="thing" style="left:${x + (Math.random() - 0.5) * 30 / cols}%;top:${y + (Math.random() - 0.5) * 30 / rows}%;--d:${k * 70}ms;--r:${(Math.random() - 0.5) * 24}deg">${pic(thing)}<b></b></button>`);
      field.appendChild(it);
      it.onclick = () => {
        if (it.classList.contains('done')) { S.boing(); return; }
        counted++; it.classList.add('done'); it.querySelector('b').textContent = counted;
        tally.textContent = counted; tally.classList.remove('bump'); void tally.offsetWidth; tally.classList.add('bump');
        S.chime(counted - 1); api.say(`num-${counted}`);
        const r = it.getBoundingClientRect(); api.burst(r.left + r.width / 2, r.top + r.height / 2, 8);
        const left = field.querySelector('.thing:not(.done)');
        if (left) { api.hint(left, 6000); autoTap(api, left, 700); }
        else api.after(900, () => finished(n));
      };
    });
    const first = field.querySelector('.thing'); api.hint(first, 6000); autoTap(api, first, 1200);
    if (rounds++ === 0) api.after(1200, () => api.demo(first));
  }
  async function finished(n) {
    tally.classList.add('final');
    if (!api.big) { if (await api.win(tally, { sayId: `num-${n}`, text: `${n}!` })) api.after(500, round); return; }
    api.speak(`<span class="bub-big">?</span>`); api.say('howmany');
    tally.textContent = '?';
    const opts = new Set([n]); while (opts.size < 3) { const o = n + api.pick([-2, -1, 1, 2]); if (o >= 1 && o <= 10) opts.add(o); }
    api.shuffle([...opts]).forEach(o => {
      const b = api.el(`<button class="ans">${o}</button>`); answers.appendChild(b);
      b.onclick = async () => {
        if (o !== n) { api.oops(b); return; }
        tally.textContent = n; answers.querySelectorAll('.ans').forEach(x => x.disabled = true); b.classList.add('right');
        if (await api.win(b, { sayId: `num-${n}`, text: `${n}!` })) api.after(500, round);
      };
      if (o === n) { api.hint(b); autoTap(api, b); }
    });
  }
  round();
  return { key(e) { if (/^[0-9]$/.test(e.key)) { const t = root.querySelector('.thing:not(.done)'); if (t) { t.click(); return; } const b = [...answers.children].find(x => x.textContent === (e.key === '0' ? '10' : e.key)); if (b) { b.click(); return; } } return false; } };
}

// ===================================================================================== COLOURS
function colors(api) {
  const root = api.el(`<div class="sky-game"><div class="balloons many"></div></div>`); api.stage.appendChild(root);
  const box = root.querySelector('.balloons');
  let last = null, rounds = 0;
  function round() {
    const pal = COLORS.slice(0, api.big ? 10 : 6);
    let target; do target = api.pick(pal); while (target === last); last = target;
    const others = api.sample(pal.filter(c => c !== target), api.big ? 3 : 2);
    const want = 3, list = api.shuffle([...Array(want).fill(target), ...others.flatMap(c => api.big ? [c, c] : [c])]);
    const thing = COLOR_THINGS[target.id] ? api.pick(COLOR_THINGS[target.id]) : null;
    api.speak(`<span class="splash" style="--c:${target.hex};--k:${target.dark}"></span>${thing ? pic(thing, 'cut', 'bub-ph') : ''}<span class="bub-sm">${target.name}</span>`);
    api.sayList(['cmd-pop', `color-${target.id}`]);
    box.innerHTML = ''; let got = 0;
    list.forEach((c, k) => {
      const b = api.el(balloon(c, '', k)); b.dataset.c = c.id; box.appendChild(b);
      b.onclick = async () => {
        if (b.classList.contains('popped')) return;
        if (c !== target) { api.oops(b); api.say(`color-${c.id}`); return; }
        got++; S.pop(0.85 + got * 0.12); S.chime(got * 2); popEl(api, b, c.hex);
        if (got < want) { const nx = box.querySelector(`.balloon[data-c="${target.id}"]:not(.popped)`); api.hint(nx); autoTap(api, nx, 600); return; }
        box.querySelectorAll('.balloon:not(.popped)').forEach(x => x.classList.add('away'));
        if (await api.win(b, { sayId: `color-${target.id}`, text: target.name.toUpperCase() + '!' })) api.after(400, round);
      };
    });
    const first = box.querySelector(`.balloon[data-c="${target.id}"]`); api.hint(first); autoTap(api, first, 1500);
    if (rounds++ === 0) api.after(1500, () => api.demo(first));
  }
  round();
}

// ===================================================================================== SHAPES
function shapes(api) {
  const root = api.el(`<div class="shapes"><div class="tray"></div><div class="board"></div></div>`); api.stage.appendChild(root);
  const tray = root.querySelector('.tray'), board = root.querySelector('.board');
  let queue = [], piece = null, cur = null, set = [], rounds = 0;
  function round() {
    set = api.sample(SHAPES.slice(0, api.big ? 9 : 5), api.big ? 4 : 3);
    board.innerHTML = '';
    set.forEach(s => board.appendChild(api.el(`<button class="hole" data-id="${s.id}">${shapeSvg(s, 'rgba(40,22,6,.62)', '', 'stroke="rgba(0,0,0,.35)" stroke-width="3"')}</button>`)));
    board.querySelectorAll('.hole').forEach(h => h.onclick = () => tryDrop(h));
    queue = api.shuffle(set); next();
  }
  function next() {
    tray.innerHTML = ''; cur = queue.shift(); if (!cur) return;
    api.speak(shapeSvg(cur, cur.color, 'bub-shape')); api.sayAny(`shape-${cur.id}`, 'cmd-put');
    piece = api.el(`<div class="piece">${woodShape(cur)}</div>`);
    tray.appendChild(piece); S.slide();
    const hole = board.querySelector(`.hole[data-id="${cur.id}"]`); api.hint(hole, 8000);
    if (rounds++ === 0) api.after(1000, () => api.demo(piece, { to: hole }));
    if (api.auto) api.after(1300, () => tryDrop(hole));
    draggable(piece, (x, y) => { const h = [...board.querySelectorAll('.hole:not(.full)')].find(h => inside(h, x, y)); if (h) { tryDrop(h); return true; } return false; });
  }
  async function tryDrop(h) {
    if (!cur || !piece || h.classList.contains('full')) return;
    if (h.dataset.id !== cur.id) { piece.dx = piece.dy = 0; piece.style.transform = ''; api.oops(h); return; }
    const done = cur; cur = null; h.classList.add('full');
    await flyTo(api, piece, h);
    h.innerHTML = woodShape(done); h.classList.add('snap');
    S.thunk(); api.say(`shape-${done.id}`);
    const r = h.getBoundingClientRect(); api.burst(r.left + r.width / 2, r.top + r.height / 2, 16, [done.color, '#fff']);
    if (queue.length) { api.after(600, next); return; }
    tray.innerHTML = '';
    if (await api.win(board, { text: 'ALL HOME!' })) api.after(600, round);
  }
  round();
}

// ===================================================================================== ANIMALS & VEHICLES (sound boards)
function soundBoard(kind) {
  return api => {
    const all = kind === 'animals' ? ANIMALS : VEHICLES;
    const root = api.el(`<div class="animals"><div class="modes"><button class="mode on" data-m="play">🔊 <span>Listen</span></button><button class="mode" data-m="guess">❓ <span>Guess</span></button></div><div class="farm"></div><button class="again" title="Hear it again">🔊</button></div>`);
    api.stage.appendChild(root);
    const farm = root.querySelector('.farm'), again = root.querySelector('.again');
    let mode = 'play', target = null, taps = 0, guesses = 0;
    const list = () => (kind === 'animals' ? (api.big ? all : all.filter(a => FARM.includes(a.id))) : (api.big ? all : all.slice(0, 8))).filter(a => !A.ready || hasSound(a.id));
    function noise(a, card) {
      const d = sound(a.id) || 1.2;
      card?.classList.remove('shake'); void card?.offsetWidth; card?.classList.add('shake');
      if (card) { const say = api.el(`<span class="says">${a.says}!</span>`); card.appendChild(say); api.after(Math.max(1500, d * 1000), () => say.remove()); }
      api.after(Math.min(2600, d * 1000 + 250), () => sayThing(api, a));
    }
    function explore() {
      root.classList.remove('guessing'); farm.innerHTML = ''; target = null;
      api.speak(`<span class="bub-big">👆🔊</span>`); api.say('cmd-listen');
      list().forEach((a, k) => {
        const c = api.el(`<button class="animal" style="--d:${k * 40}ms">${pic(a.id, 'card', 'ap')}<span class="an">${a.name}</span></button>`);
        c.onclick = () => { noise(a, c); if (++taps % 8 === 0) api.after(1800, () => api.win(c, { text: kind === 'animals' ? 'WILD!' : 'VROOM!' })); };
        farm.appendChild(c);
      });
      api.after(1200, () => api.demo(farm.children[0]));
    }
    function guess() {
      root.classList.add('guessing'); farm.innerHTML = '';
      const opts = api.sample(list(), api.big ? 4 : 3); target = opts[0];
      api.speak(`<span class="bub-big">🔊 ❓</span>`);
      const said = api.say('cmd-which') || api.say('cmd-listen');
      api.after(said ? 1000 : 400, () => target && sound(target.id));
      api.shuffle(opts).forEach(a => {
        const c = api.el(`<button class="animal big">${pic(a.id, 'card', 'ap')}<span class="an">${a.name}</span></button>`); farm.appendChild(c);
        c.onclick = async () => {
          if (mode !== 'guess' || !target) return;
          if (a !== target) { api.oops(c); return; }
          const t = target; target = null; noise(t, c);
          if (await api.win(c, { text: t.says.toUpperCase() + '!' }) && mode === 'guess') api.after(1400, guess);
        };
        if (a === target) { api.hint(c, 9000); autoTap(api, c, 2600); if (guesses++ === 0) api.after(2600, () => api.demo(c)); }
      });
    }
    again.onclick = () => { if (target) sound(target.id); };
    root.querySelectorAll('.mode').forEach(b => b.onclick = () => {
      mode = b.dataset.m; root.querySelectorAll('.mode').forEach(x => x.classList.toggle('on', x === b)); S.click();
      mode === 'play' ? explore() : guess();
    });
    explore();
    if (api.auto) api.after(300, () => root.querySelector('[data-m=guess]').click());
  };
}

// ===================================================================================== MUSIC
const BAR_COLORS = ['#e8322e', '#ff8a1c', '#ffd21f', '#36b44a', '#17b5a2', '#2f7de1', '#8e4fd8', '#ff79b0'];
const SCALE = [60, 62, 64, 65, 67, 69, 71, 72];
const INSTRUMENTS = [
  { id: 'xylo', name: 'Xylophone', pic: '🎶', oct: 12 }, { id: 'piano', name: 'Piano', pic: '🎹', oct: 0 }, { id: 'glock', name: 'Bells', pic: '🔔', oct: 12 },
  { id: 'marimba', name: 'Marimba', pic: '🪵', oct: 0 }, { id: 'chime', name: 'Chimes', pic: '✨', oct: 0 },
];
function music(api) {
  const PADS = [['kick', '🥁', 'Drum'], ['snare', '🪘', 'Snare'], ['clap', '👏', 'Clap'], ['tamb', '🪇', 'Tambourine'], ['triangle', '🔺', 'Triangle'], ['shaker', '🧂', 'Shaker'], ['cowbell', '🔔', 'Cowbell'], ['cymbal', '💥', 'Cymbal'], ['bongo', '🪘', 'Bongo'], ['wood', '🪵', 'Wood block'], ['whistle', '🚂', 'Train whistle'], ['gong', '🟡', 'Gong']];
  const root = api.el(`<div class="music">
    <div class="tunes">${TUNES.map((t, i) => `<button class="tune" data-i="${i}">${pic(t.pic, 'cut', 'tpic')}<span>${t.name}</span></button>`).join('')}</div>
    <div class="instr">${INSTRUMENTS.map((m, i) => `<button class="ins${i ? '' : ' on'}" data-i="${i}"><b>${m.pic}</b>${m.name}</button>`).join('')}</div>
    <div class="xylo" data-ins="xylo">${SCALE.map((m, i) => `<button class="bar" data-i="${i}" style="--c:${BAR_COLORS[i]};--h:${100 - i * 6}%"><i></i><i></i></button>`).join('')}</div>
    <div class="drums">${PADS.slice(0, api.big ? 12 : 8).map(([d, p, n]) => `<button class="pad" data-d="${d}" title="${n}">${p}</button>`).join('')}</div></div>`);
  api.stage.appendChild(root);
  const bars = [...root.querySelectorAll('.bar')], xylo = root.querySelector('.xylo');
  let down = false, tune = null, pos = 0, ins = INSTRUMENTS[0];
  const hitBar = (i, from) => {
    note(ins.id, SCALE[i] + ins.oct, undefined, 0.75, undefined, 0.4);
    const b = bars[i]; b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit');
    if (from !== 'auto' && tune && i === tune.notes[pos]) {
      pos++; b.classList.remove('glow');
      if (pos >= tune.notes.length) return finish();
      bars[tune.notes[pos]].classList.add('glow');
    }
  };
  bars.forEach((b, i) => {
    b.addEventListener('pointerdown', e => { down = true; hitBar(i); e.preventDefault(); });
    b.addEventListener('pointerenter', () => { if (down) hitBar(i); });
  });
  const upAll = () => down = false; addEventListener('pointerup', upAll);
  root.querySelectorAll('.pad').forEach(p => p.addEventListener('pointerdown', () => { DRUM[p.dataset.d](); p.classList.remove('hit'); void p.offsetWidth; p.classList.add('hit'); }));
  root.querySelectorAll('.ins').forEach(b => b.onclick = () => {
    ins = INSTRUMENTS[+b.dataset.i]; root.querySelectorAll('.ins').forEach(x => x.classList.toggle('on', x === b));
    xylo.dataset.ins = ins.id; [0, 2, 4, 7].forEach((n, k) => setTimeout(() => note(ins.id, SCALE[n] + ins.oct, undefined, 0.6), k * 110));
  });
  root.querySelectorAll('.tune').forEach(t => t.onclick = () => {
    const nt = TUNES[+t.dataset.i];
    bars.forEach(b => b.classList.remove('glow'));
    root.querySelectorAll('.tune').forEach(x => x.classList.toggle('on', x === t && tune !== nt));
    if (tune === nt) { tune = null; api.speak(''); return; }
    tune = nt; pos = 0; S.click(); api.say('cmd-play');
    api.speak(`${pic(nt.pic, 'cut', 'bub-ph')}<span class="bub-sm">👆 ✨</span>`);
    bars[tune.notes[0]].classList.add('glow');
    api.after(500, () => tune && api.demo(bars[tune.notes[0]]));
    if (api.auto) tune.notes.forEach((n, k) => api.after(900 + k * 260, () => hitBar(n)));
  });
  async function finish() {
    const t = tune; tune = null; root.querySelectorAll('.tune').forEach(x => x.classList.remove('on'));
    api.after(600, () => t.notes.forEach((n, k) => api.after(k * 330, () => { hitBar(n, 'auto'); if (k % 2 === 0) hit('shaker', 0.3); })));
    await api.win(xylo, { big: true, text: '🎵 BRAVO! 🎵' });
  }
  api.speak(`<span class="bub-big">🎵</span>`);
  api.after(800, () => api.demo(bars[2]));
  if (api.auto) api.after(1500, () => root.querySelector('.tune').click());
  const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8'], KEYS2 = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k'];
  return {
    key(e) { let i = KEYS.indexOf(e.key); if (i < 0) i = KEYS2.indexOf(e.key.toLowerCase()); if (i >= 0) { hitBar(i); return; } if (e.key === ' ') { DRUM.kick(); return; } return false; },
    stop() { removeEventListener('pointerup', upAll); },
  };
}

// ===================================================================================== DRAW
function draw(api) {
  const CRAYONS = ['#d92b2b', '#f07d1a', '#f5c518', '#2e9e44', '#2569c9', '#7a3fc0', '#f06aa5', '#7a4a26', '#26262e', 'rainbow'];
  const STAMPS = ['ladybug', 'butterfly', 'flower', 'strawberry', 'apple', 'fish', 'teddy', 'balloon', 'cat', 'dog'];
  const root = api.el(`<div class="draw">
    <div class="tools">${CRAYONS.map(c => `<button class="crayon${c === 'rainbow' ? ' rainbow' : ''}" data-c="${c}" style="--c:${c}"></button>`).join('')}
      <div class="sep"></div>${STAMPS.map(s => `<button class="stampb" data-s="${s}">${pic(s)}</button>`).join('')}</div>
    <div class="paper"><canvas></canvas></div>
    <div class="side"><button class="size" data-z="9" title="Thin">●</button><button class="size" data-z="22" title="Thick">⬤</button><button class="clear" title="Clean">🧽</button><button class="donebtn" title="Done">✔</button></div></div>`);
  api.stage.appendChild(root);
  const cv = root.querySelector('canvas'), c = cv.getContext('2d'), paper = root.querySelector('.paper');
  const stampImgs = {}; for (const s of STAMPS) { const im = new Image(); im.src = `img/cut/${s}.webp`; stampImgs[s] = im; }
  let color = '#2569c9', stamp = null, size = 9, hue = 0, last = null, inked = 0;
  // real-looking paper: warm white with fibre noise
  function paperFill(w, h) {
    c.fillStyle = '#fbf8f0'; c.fillRect(0, 0, w, h);
    for (let k = 0; k < w * h / 60; k++) { c.fillStyle = `rgba(120,100,70,${Math.random() * 0.05})`; c.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1); }
  }
  function fit() {
    const r = paper.getBoundingClientRect(), d = devicePixelRatio || 1;
    const old = cv.width ? c.getImageData(0, 0, cv.width, cv.height) : null;
    cv.width = r.width * d; cv.height = r.height * d; c.setTransform(d, 0, 0, d, 0, 0);
    paperFill(r.width, r.height); if (old) c.putImageData(old, 0, 0);
  }
  requestAnimationFrame(fit); addEventListener('resize', fit);
  const select = b => { root.querySelectorAll('.crayon,.stampb').forEach(x => x.classList.toggle('on', x === b)); S.click(); };
  root.querySelectorAll('.crayon').forEach(b => b.onclick = () => { color = b.dataset.c; stamp = null; select(b); });
  root.querySelectorAll('.stampb').forEach(b => b.onclick = () => { stamp = b.dataset.s; select(b); });
  root.querySelectorAll('.size').forEach(b => b.onclick = () => { size = +b.dataset.z; root.querySelectorAll('.size').forEach(x => x.classList.toggle('on', x === b)); S.click(); });
  root.querySelector('.crayon[data-c="#2569c9"]').classList.add('on'); root.querySelector('.size[data-z="9"]').classList.add('on');
  root.querySelector('.clear').onclick = () => { S.whoosh(); paper.classList.add('wipe'); api.after(350, () => { const r = paper.getBoundingClientRect(); paperFill(r.width, r.height); paper.classList.remove('wipe'); inked = 0; }); };
  root.querySelector('.donebtn').onclick = async () => {
    if (inked < 3) { api.oops(root.querySelector('.donebtn')); api.demo(paper, { kind: 'scribble' }); return; }
    paper.classList.add('framed'); S.tada();
    if (await api.win(paper, { big: true, text: 'BEAUTIFUL!' })) api.after(1600, () => { paper.classList.remove('framed'); root.querySelector('.clear').click(); });
  };
  const pt = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId); const p = pt(e); inked++;
    if (stamp) {
      const im = stampImgs[stamp], s = size > 14 ? 130 : 90, k = s / Math.max(im.width || 1, im.height || 1);
      c.save(); c.globalAlpha = 1; c.translate(p.x, p.y); c.rotate((Math.random() - 0.5) * 0.4);
      c.shadowColor = 'rgba(0,0,0,.25)'; c.shadowBlur = 6; c.shadowOffsetY = 3;
      c.drawImage(im, -im.width * k / 2, -im.height * k / 2, im.width * k, im.height * k); c.restore();
      S.stamp(); return;
    }
    last = p; line(p, p);
  });
  cv.addEventListener('pointermove', e => { if (!last || !(e.buttons & 1)) return; const p = pt(e); line(last, p); last = p; });
  const end = () => { last = null; };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  // waxy crayon: a few rough, slightly transparent passes with paper showing through
  function line(a, b) {
    const col = color === 'rainbow' ? `hsl(${hue = (hue + 3) % 360},85%,52%)` : color;
    c.strokeStyle = col; c.lineCap = 'round'; c.lineJoin = 'round';
    for (let k = 0; k < 3; k++) {
      const j = size * 0.18;
      c.globalAlpha = 0.38; c.lineWidth = size * (0.75 + Math.random() * 0.3);
      c.beginPath(); c.moveTo(a.x + (Math.random() - 0.5) * j, a.y + (Math.random() - 0.5) * j); c.lineTo(b.x + (Math.random() - 0.5) * j, b.y + (Math.random() - 0.5) * j); c.stroke();
    }
    c.globalAlpha = 1; S.scribble();
  }
  if (api.auto) api.after(400, () => { for (let k = 0; k < 40; k++) { const a = { x: 100 + k * 12, y: 200 + Math.sin(k / 4) * 80 }; line(a, { x: a.x + 12, y: 200 + Math.sin((k + 1) / 4) * 80 }); } inked = 5; api.after(500, () => root.querySelector('.donebtn').click()); });
  api.speak(`<span class="bub-big">🖍️</span>`); api.say('cmd-draw');
  api.after(900, () => api.demo(paper, { kind: 'scribble' }));
  return { stop() { removeEventListener('resize', fit); } };
}

// ===================================================================================== MATCH
function match(api) {
  const root = api.el(`<div class="match"><div class="cards"></div></div>`); api.stage.appendChild(root);
  const grid = root.querySelector('.cards');
  let wins = 0;
  function round() {
    const pairs = api.big ? 6 : (wins >= 2 ? 3 : 2);
    const pics = api.sample(MATCH_PICS, pairs), deck = api.shuffle([...pics, ...pics]);
    grid.innerHTML = ''; grid.style.setProperty('--cols', deck.length <= 4 ? 2 : deck.length <= 6 ? 3 : 4);
    api.speak(`<span class="bub-pair">${pic(pics[0], 'card', 'bub-card')}${pic(pics[0], 'card', 'bub-card')}</span>`); api.say('cmd-match');
    let open = [], left = pairs, lock = false;
    deck.forEach((p, k) => {
      const card = api.el(`<button class="mcard" data-p="${p}" style="--d:${k * 60}ms"><span class="back"></span><span class="front">${pic(p, 'card')}</span></button>`);
      grid.appendChild(card);
      card.onclick = () => {
        if (lock || card.classList.contains('up')) return;
        card.classList.add('up'); S.flip(); open.push(card);
        if (open.length < 2) return;
        lock = true;
        const [a, b] = open; open = [];
        if (a.dataset.p === b.dataset.p) {
          api.after(400, async () => {
            a.classList.add('got'); b.classList.add('got'); S.sparkle(); S.chime(pairs - left + 3);
            sayThing(api, { id: a.dataset.p });
            const r = b.getBoundingClientRect(); api.burst(r.left + r.width / 2, r.top + r.height / 2, 14);
            lock = false;
            if (--left === 0) { wins++; if (await api.win(grid, { text: 'MATCHED!' })) api.after(700, round); }
          });
        } else api.after(1100, () => { a.classList.remove('up'); b.classList.remove('up'); S.flip(); lock = false; });
      };
    });
    const cards = [...grid.children];
    if (wins === 0) { const pair = cards.filter(c => c.dataset.p === pics[0]); api.after(1200, () => api.demo(pair[0]).then(() => api.demo(pair[1]))); }
    if (api.auto) pics.forEach((p, k) => cards.filter(c => c.dataset.p === p).forEach((c, j) => api.after(3600 + k * 900 + j * 250, () => c.click())));
  }
  round();
}

// ===================================================================================== BUBBLES
function bubbles(api) {
  const root = api.el(`<div class="bubbles"></div>`); api.stage.appendChild(root);
  const list = []; let raf = 0, spawnT = 0, pops = 0, alive = true; const born = performance.now();
  const KINDS = [
    () => { const L = api.pick(LETTERS); return { html: api.letter(L.l), say: `letter-${L.l.toLowerCase()}`, big: pic(L.words[0].id) }; },
    () => { const n = api.pick(NUMBERS.slice(0, api.big ? 10 : 5)); return { html: n, say: `num-${n}`, big: n }; },
    () => { const s = api.pick(SHAPES.slice(0, 5)); return { html: woodShape(s), say: `shape-${s.id}`, big: woodShape(s) }; },
    () => { const a = api.pick(ANIMALS); return { html: pic(a.id), say: null, big: pic(a.id), animal: a }; },
    () => { const p = api.pick(COUNT_THINGS); return { html: pic(p), say: 'w-' + p, big: pic(p) }; },
  ];
  function spawn(content) {
    const k = content || api.pick(KINDS)();
    const W = root.clientWidth, H = root.clientHeight, r = 55 + Math.random() * 40;
    const b = api.el(`<button class="bub" style="width:${r * 2}px;height:${r * 2}px;font-size:${r * 0.9}px"><span class="bin">${k.html}</span></button>`);
    root.appendChild(b);
    const o = { b, k, r, x: r + Math.random() * (W - 2 * r), y: list.length < 6 && !content && performance.now() - born < 500 ? H * (0.35 + Math.random() * 0.6) : H + r, vy: 0.8 + Math.random() * 0.9, ph: Math.random() * 6, dead: false };
    list.push(o);
    b.addEventListener('pointerdown', () => pop(o));
  }
  function pop(o) {
    if (o.dead) return; o.dead = true;
    S.pop(1.5 - o.r / 110); const rc = o.b.getBoundingClientRect();
    api.burst(rc.left + rc.width / 2, rc.top + rc.height / 2, 14, ['#bde9ff', '#ffffff', '#ffd6f5', '#d6ffe0']);
    o.b.classList.add('burst'); setTimeout(() => o.b.remove(), 260);
    const show = api.el(`<div class="bubshow" style="left:${rc.left + rc.width / 2}px;top:${rc.top + rc.height / 2}px">${o.k.big}</div>`);
    document.body.appendChild(show); setTimeout(() => show.remove(), 1300);
    if (o.k.animal) { sound(o.k.animal.id, 0.8, 1, 2); } else if (o.k.say) api.say(o.k.say);
    if (++pops % 15 === 0) api.win(show, { text: 'POP POP!' });
  }
  for (let k = 0; k < 6; k++) spawn();
  let lt = performance.now();
  function frame(t) {
    if (!alive) return;
    const dt = Math.min(3, (t - lt) / 16.7); lt = t;
    spawnT -= dt; if (spawnT <= 0 && list.filter(o => !o.dead).length < 12) { spawn(); spawnT = 40 + Math.random() * 50; }
    for (const o of list) { if (o.dead) continue; o.y -= o.vy * dt; o.ph += 0.02 * dt; o.b.style.transform = `translate(${o.x - o.r + Math.sin(o.ph) * 18}px,${o.y - o.r}px)`; if (o.y < -o.r - 20) { o.dead = true; o.b.remove(); } }
    for (let i = list.length - 1; i >= 0; i--) if (list[i].dead && !list[i].b.isConnected) list.splice(i, 1);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  api.speak(`<span class="bub-big">🫧👆</span>`); api.say('cmd-pop');
  api.after(900, () => { const o = list.find(x => !x.dead && x.y < root.clientHeight * 0.8); if (o) api.demo(o.b); });
  if (api.auto) for (let k = 0; k < 30; k++) api.after(1500 + k * 600, () => { const o = list.find(x => !x.dead); if (o) pop(o); });
  return {
    key(e) {
      const k = e.key.toUpperCase(); const L = LETTERS.find(x => x.l === k);
      if (L && e.key.length === 1) { spawn({ html: api.letter(L.l), say: `letter-${k.toLowerCase()}`, big: pic(L.words[0].id) }); S.chime(LETTERS.indexOf(L)); return; }
      if (/^[1-9]$/.test(e.key)) { spawn({ html: e.key, say: `num-${e.key}`, big: e.key }); S.chime(+e.key); return; }
      return false;
    },
    stop() { alive = false; cancelAnimationFrame(raf); },
  };
}

// ===================================================================================== PHOTO PUZZLE
function puzzle(api) {
  const root = api.el(`<div class="puzzle"><div class="pboard"></div><div class="ptray"></div></div>`); api.stage.appendChild(root);
  const board = root.querySelector('.pboard'), tray = root.querySelector('.ptray');
  let wins = 0, last = null;
  function round() {
    let p; do p = api.pick(PUZZLE_PICS); while (p === last); last = p;
    const [cols, rows] = api.big ? (wins >= 2 ? [3, 3] : [3, 2]) : (wins >= 2 ? [3, 2] : [2, 2]);
    const url = `img/card/${p}.jpg`;
    board.innerHTML = ''; tray.innerHTML = ''; board.style.setProperty('--cols', cols); board.style.setProperty('--rows', rows);
    board.style.setProperty('--img', `url(${url})`);
    api.speak(pic(p, 'card', 'bub-card')); api.say('cmd-puzzle') || api.say('cmd-put');
    const slots = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const s = api.el(`<div class="pslot" data-k="${y * cols + x}" style="--bx:${cols > 1 ? x / (cols - 1) * 100 : 0}%;--by:${rows > 1 ? y / (rows - 1) * 100 : 0}%"></div>`); board.appendChild(s); slots.push(s); }
    let placed = 0, selected = null;
    const pieces = api.shuffle(slots.map((_, k) => k)).map((k, j) => {
      const x = k % cols, y = Math.floor(k / cols);
      const el = api.el(`<div class="piece-p" data-k="${k}" style="--bx:${cols > 1 ? x / (cols - 1) * 100 : 0}%;--by:${rows > 1 ? y / (rows - 1) * 100 : 0}%;--cols:${cols};--rows:${rows};--img:url(${url});--rot:${(Math.random() - 0.5) * 14}deg;--d:${j * 70}ms"></div>`);
      tray.appendChild(el);
      const place = async slot => {
        if (slot.dataset.k !== el.dataset.k) { api.oops(el); el.dx = el.dy = 0; el.style.transform = ''; return false; }
        await flyTo(api, el, slot, 1); slot.classList.add('filled'); el.remove(); S.thunk(); placed++;
        const r = slot.getBoundingClientRect(); api.burst(r.left + r.width / 2, r.top + r.height / 2, 10);
        if (placed === pieces.length) {
          board.classList.add('done'); sayThing(api, { id: p }); S.sparkle();
          wins++; if (await api.win(board, { text: 'PUZZLE!' })) api.after(1000, () => { board.classList.remove('done'); round(); });
        }
        return true;
      };
      draggable(el, (cx, cy) => { const s = slots.find(s => !s.classList.contains('filled') && inside(s, cx, cy, 10)); if (!s) return false; place(s); return true; }, () => { selected = el; root.querySelectorAll('.piece-p').forEach(q => q.classList.toggle('sel', q === el)); });
      el.place = place;
      return el;
    });
    slots.forEach(s => s.addEventListener('click', () => { if (selected && selected.isConnected && !s.classList.contains('filled')) selected.place(s); }));
    if (wins === 0) api.after(1200, () => { const el = pieces[0]; api.demo(el, { to: slots[+el.dataset.k] }); });
    if (api.auto) pieces.forEach((el, j) => api.after(3000 + j * 600, () => el.isConnected && el.place(slots[+el.dataset.k])));
  }
  round();
}

// ===================================================================================== BIG & SMALL
function sizes(api) {
  const root = api.el(`<div class="sizes"><div class="row"></div></div>`); api.stage.appendChild(root);
  const row = root.querySelector('.row');
  let rounds = 0;
  function round() {
    const thing = api.pick(['elephant', 'bear', 'apple', 'dog', 'cat', 'car', 'ball', 'teddy', 'strawberry', 'penguin', 'turtle', 'duck', 'lion', 'bus', 'koala', 'pig']);
    const n = api.big ? 3 : 2, wantBig = Math.random() < 0.5;
    const scales = n === 2 ? [1, 0.42] : [1, 0.66, 0.36];
    api.speak(`<span class="sz"><i class="${wantBig ? 'on' : ''}"></i><i class="s ${wantBig ? '' : 'on'}"></i></span><span class="bub-sm">${wantBig ? 'BIG' : 'small'}</span>`);
    api.sayAny(wantBig ? 'cmd-big' : 'cmd-small', wantBig ? 'cmd-big' : 'cmd-little');
    row.innerHTML = '';
    let target = null;
    api.shuffle(scales.map((s, k) => k)).forEach(k => {
      const b = api.el(`<button class="szb" style="--s:${scales[k]}">${pic(thing)}</button>`); row.appendChild(b);
      const right = wantBig ? k === 0 : k === scales.length - 1;
      if (right) target = b;
      b.onclick = async () => {
        if (!right) { api.oops(b); return; }
        b.classList.add('chosen'); hit(wantBig ? 'timpani' : 'triangle', 0.6);
        if (await api.win(b, { sayId: wantBig ? 'cmd-big' : 'cmd-small', text: wantBig ? 'BIG!' : 'SMALL!' })) api.after(500, round);
      };
    });
    api.hint(target); autoTap(api, target, 1600);
    if (rounds++ === 0) api.after(1500, () => api.demo(target));
  }
  round();
}

// ===================================================================================== SORTING
function sort(api) {
  const root = api.el(`<div class="sort"><div class="incoming"></div><div class="bins"></div></div>`); api.stage.appendChild(root);
  const incoming = root.querySelector('.incoming'), binsEl = root.querySelector('.bins');
  const CATS = [{ id: 'fruit', name: 'Fruit', icon: 'apple', items: FRUITS }, { id: 'animals', name: 'Animals', icon: 'cow', items: SORT_ANIMALS }, { id: 'vehicles', name: 'Vehicles', icon: 'car', items: SORT_VEHICLES }];
  let rounds = 0;
  function round() {
    const cats = CATS.slice(0, api.big ? 3 : 2);
    binsEl.innerHTML = '';
    const bins = cats.map(c => { const b = api.el(`<button class="bin" data-c="${c.id}"><span class="bico">${pic(c.icon)}</span><span class="crate"></span><span class="bname">${c.name}</span></button>`); binsEl.appendChild(b); return b; });
    const queue = api.shuffle(cats.flatMap(c => api.sample(c.items, api.big ? 3 : 2).map(id => ({ id, cat: c.id }))));
    api.speak(`<span class="bub-row">${cats.map(c => pic(c.icon, 'cut', 'bub-mini')).join('')}</span>`); api.say('cmd-sort') || api.say('cmd-put');
    let item = null, el = null, first = true;
    const next = () => {
      incoming.innerHTML = ''; item = queue.shift();
      if (!item) { api.win(binsEl, { text: 'ALL SORTED!' }).then(ok => ok && api.after(600, round)); return; }
      el = api.el(`<div class="sitem">${pic(item.id)}</div>`); incoming.appendChild(el); S.slide();
      const right = bins.find(b => b.dataset.c === item.cat);
      api.hint(right, 8000);
      if (first && rounds === 1) api.after(900, () => api.demo(el, { to: right }));
      first = false;
      draggable(el, (x, y) => { const b = bins.find(b => inside(b, x, y, 10)); if (!b) return false; drop(b); return true; });
      if (api.auto) api.after(1300, () => drop(right));
    };
    const drop = async b => {
      if (!item || !el) return;
      if (b.dataset.c !== item.cat) { api.oops(b); el.dx = el.dy = 0; el.style.transform = ''; return; }
      const it = item; item = null;
      await flyTo(api, el, b.querySelector('.crate'), 0.4);
      el.remove(); hit('wood', 0.6); S.chime(queue.length); sayThing(api, { id: it.id });
      b.querySelector('.crate').appendChild(api.el(`<span class="inbin">${pic(it.id)}</span>`));
      api.after(700, next);
    };
    bins.forEach(b => b.addEventListener('click', () => drop(b)));
    rounds++; next();
  }
  round();
}

export const GAMES = [
  { id: 'abc', name: 'ABC', tile: '<b class="ti-abc"><i>A</i><i>B</i><i>C</i></b>', color: '#e85d5d', make: abc },
  { id: 'hunt', name: 'Letter Hunt', tile: 'balloon', color: '#3d97e8', make: hunt },
  { id: 'count', name: '123', tile: '<b class="ti-abc"><i>1</i><i>2</i><i>3</i></b>', color: '#43b65a', make: count },
  { id: 'colors', name: 'Colors', tile: '<b class="ti-paint"><i style="--c:#e8322e"></i><i style="--c:#ffd21f"></i><i style="--c:#2f7de1"></i></b>', color: '#a85fd6', make: colors },
  { id: 'shapes', name: 'Shapes', tile: `<b class="ti-shapes">${woodShape(SHAPES[2])}${woodShape(SHAPES[1])}${woodShape(SHAPES[0])}</b>`, color: '#f0973a', make: shapes },
  { id: 'animals', name: 'Animals', tile: 'cow', color: '#7cc33a', make: soundBoard('animals') },
  { id: 'vehicles', name: 'Vehicles', tile: 'firetruck', color: '#e8574d', make: soundBoard('vehicles') },
  { id: 'music', name: 'Music', tile: 'violin', color: '#ee6fa0', make: music, music: null },
  { id: 'draw', name: 'Draw', tile: '<b class="ti-crayons"><i style="--c:#d92b2b"></i><i style="--c:#f5c518"></i><i style="--c:#2569c9"></i><i style="--c:#2e9e44"></i></b>', color: '#f2bf2a', make: draw, music: 'calm' },
  { id: 'match', name: 'Match', tile: '<b class="ti-match"><img src="img/card/cat.jpg"><img src="img/card/cat.jpg"></b>', color: '#2fc4a0', make: match },
  { id: 'puzzle', name: 'Puzzle', tile: '<b class="ti-puzzle"><img src="img/card/lion.jpg"></b>', color: '#5b7be8', make: puzzle },
  { id: 'sizes', name: 'Big & Small', tile: '<b class="ti-sizes"><img src="img/cut/elephant.webp"><img src="img/cut/elephant.webp"></b>', color: '#c46bd8', make: sizes },
  { id: 'sort', name: 'Sorting', tile: '<b class="ti-sizes ti-sort"><img src="img/cut/apple.webp"><img src="img/cut/cow.webp"></b>', color: '#e0894a', make: sort },
  { id: 'bubbles', name: 'Bubbles', tile: '<b class="ti-bubble"></b>', color: '#5ab3ec', make: bubbles, music: 'calm' },
];
