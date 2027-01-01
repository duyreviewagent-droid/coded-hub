// Voice Studio: a grown-up records their own voice saying letters, numbers, colours and so on.
// The game never makes up speech. When a line is recorded, Hoppy plays it; otherwise it just shows the
// picture, the word and a chime. Recording happens natively in the Mac app (AVAudioRecorder), and the
// files live in ~/Library/Application Support/Hoppy's Playroom/voice/<id>.m4a.
import { playClip, forgetClips } from './audio.js';
import { LETTERS, NUMBERS, COLORS, SHAPES, ANIMALS, VEHICLES, COUNT_THINGS } from './data.js';

export const canRecord = () => !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.voice);
let have = new Set();      // lines a grown-up recorded in the Voice Studio (these win)
let builtIn = new Set();   // real human recordings shipped with the game in web/voice/ (see voice/CREDITS.txt)
const stamp = {};
const clipUrl = id => `uservoice/${id}.m4a?v=${stamp[id] || 0}`;
const urlFor = id => have.has(id) ? clipUrl(id) : builtIn.has(id) ? `voice/${id}.m4a` : null;

export async function refresh() {
  try { const r = await fetch('voice/index.json', { cache: 'no-store' }); builtIn = new Set(await r.json()); } catch { }
  if (!canRecord()) return have;
  try { const r = await fetch('uservoice/index.json', { cache: 'no-store' }); have = new Set(await r.json()); } catch { }
  return have;
}
export const has = id => !!urlFor(id);
let seq = 0;
/** Plays the recording of `id` (the grown-up's own, else the built-in real voice). Returns true when something played. */
export function say(id) { const u = urlFor(id); if (!u) return false; seq++; playClip(u); return true; }
/** Plays the first available id out of a list. */
export function sayAny(...ids) { for (const id of ids) if (say(id)) return true; return false; }
/** Plays several lines one after another, e.g. "A" … "apple". */
export function sayList(ids, gap = 220) {
  const list = ids.filter(has); if (!list.length) return false;
  const my = ++seq;
  (async () => {
    for (const id of list) {
      if (my !== seq) return;
      const d = await playClip(urlFor(id));
      await new Promise(r => setTimeout(r, d * 1000 + gap));
    }
  })();
  return true;
}

/** A cheer: the grown-up's recorded cheers if any, otherwise the built-in ones. */
export function cheerId() {
  const mine = ['praise1', 'praise2', 'praise3', 'praise4'].filter(id => have.has(id));
  const list = mine.length ? mine : [...builtIn].filter(id => id.startsWith('praise-'));
  return list.length ? list[Math.floor(Math.random() * list.length)] : null;
}

export const GROUPS = [
  { name: 'Hello & cheers', lines: [
    ['hello', 'Hi! Let’s play!'], ['praise1', 'Great job!'], ['praise2', 'You did it!'], ['praise3', 'Wow, super!'], ['praise4', 'Yay!'],
    ['tryagain', 'Try again!'], ['sticker', 'You got a sticker!'], ['bedtime', 'Time for a rest. Bye-bye!'],
  ] },
  { name: 'Little instructions', lines: [
    ['cmd-find', 'Find…'], ['cmd-count', 'Count!'], ['howmany', 'How many?'], ['cmd-pop', 'Pop!'], ['cmd-put', 'Put it in!'], ['cmd-listen', 'Listen!'],
    ['cmd-which', 'Which one?'], ['cmd-match', 'Match!'], ['cmd-draw', 'Draw!'], ['cmd-play', 'Play!'], ['cmd-puzzle', 'Puzzle!'], ['cmd-sort', 'Sort!'],
    ['cmd-big', 'Big'], ['cmd-small', 'Small'],
  ] },
  { name: 'Letters', lines: LETTERS.map(L => [`letter-${L.l.toLowerCase()}`, `${L.l}  (just the letter name)`]) },
  { name: 'Words', lines: [...new Map([...LETTERS.flatMap(L => L.words.map(w => [w.voice, w.name])), ...COUNT_THINGS.map(id => ['w-' + id, id]), ...VEHICLES.map(v => [v.voice || 'w-' + v.id, v.name])]).entries()] },
  { name: 'Numbers', lines: NUMBERS.map(n => [`num-${n}`, String(n)]) },
  { name: 'Colours', lines: COLORS.map(c => [`color-${c.id}`, c.name]) },
  { name: 'Shapes', lines: SHAPES.map(s => [`shape-${s.id}`, s.name]) },
  { name: 'Animals', lines: ANIMALS.map(a => [`w-${a.id}`, a.name]) },
];

let rec = null, panel = null;
const post = m => window.webkit.messageHandlers.voice.postMessage(m);
window.voiceEvent = (ev, id) => {
  if (ev === 'recording') rec = id;
  if (ev === 'saved') { rec = null; have.add(id); stamp[id] = Date.now(); forgetClips(); }
  if (ev === 'deleted') { have.delete(id); forgetClips(); }
  if (ev === 'denied') { rec = null; alert('Hoppy needs the microphone to record. Turn it on in System Settings → Privacy & Security → Microphone.'); }
  if (ev === 'error') rec = null;
  render();
};

/** Draws the studio into `el` (inside the grown-ups' corner). */
export async function studio(el) {
  panel = el;
  if (!canRecord()) { el.innerHTML = `<p class="note">Voice Studio records your own voice. It works in the Mac app.</p>`; return; }
  await refresh(); render();
}
function render() {
  if (!panel || !panel.isConnected) return;
  const total = GROUPS.reduce((n, g) => n + g.lines.length, 0);
  panel.innerHTML = `<p class="note">Record your own voice and Hoppy will use it — letters, numbers, cheers and more. Click <b>●</b>, say the line, click <b>■</b>. Lines marked <em class="vbuilt">built-in voice</em> already have a real person’s recording; yours replaces it. Anything else shows the word with a chime. <b>${have.size}</b> of ${total} recorded. <a href="#" data-reveal>Show files</a></p>` +
    GROUPS.map(g => `<details class="vgroup"${g.name === 'Hello & cheers' ? ' open' : ''}><summary>${g.name} <span>${g.lines.filter(([id]) => have.has(id)).length}/${g.lines.length}</span></summary>` +
      g.lines.map(([id, text]) => {
        const on = rec === id;
        return `<div class="vline${have.has(id) ? ' done' : ''}${on ? ' rec' : ''}"><span class="vtext">${text}${builtIn.has(id) && !have.has(id) ? ' <em class="vbuilt">built-in voice</em>' : ''}</span>` +
          `<button data-rec="${id}" class="vbtn ${on ? 'stop' : 'rec'}" title="${on ? 'Stop' : 'Record'}">${on ? '■' : '●'}</button>` +
          `<button data-play="${id}" class="vbtn" ${have.has(id) ? '' : 'disabled'} title="Play">▶</button>` +
          `<button data-del="${id}" class="vbtn" ${have.has(id) ? '' : 'disabled'} title="Delete">✕</button></div>`;
      }).join('') + `</details>`).join('');
}
document.addEventListener('click', e => {
  if (!panel || !panel.contains(e.target)) return;
  const b = e.target.closest('[data-rec],[data-play],[data-del],[data-reveal]'); if (!b) return;
  e.preventDefault();
  if (b.dataset.reveal !== undefined) return post({ cmd: 'reveal' });
  if (b.dataset.play) return say(b.dataset.play);
  if (b.dataset.del) return post({ cmd: 'delete', id: b.dataset.del });
  const id = b.dataset.rec;
  if (rec === id) post({ cmd: 'stop' });
  else { if (rec) post({ cmd: 'stop' }); setTimeout(() => post({ cmd: 'record', id }), rec ? 150 : 0); }
});
