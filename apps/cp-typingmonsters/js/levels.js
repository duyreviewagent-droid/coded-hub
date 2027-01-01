// The curriculum: 1000 fixed levels in 50 units of 20, then an endless Gauntlet (stars never run out).
// Levels 1-210 teach the keyboard (21 stages x 10 lessons). Levels 211-1000 are mastery units that
// rotate lesson types while the speed and accuracy goals climb a little every level.
const STAGES = [
  { name: "F and J", keys: "fj" }, { name: "D and K", keys: "dk" }, { name: "S and L", keys: "sl" },
  { name: "A and ;", keys: "a;" }, { name: "G and H", keys: "gh" }, { name: "E and I", keys: "ei" },
  { name: "R and U", keys: "ru" }, { name: "T and Y", keys: "ty" }, { name: "W and O", keys: "wo" },
  { name: "Q and P", keys: "qp" }, { name: "V and M", keys: "vm" }, { name: "B and N", keys: "bn" },
  { name: "C and ,", keys: "c," }, { name: "X and .", keys: "x." }, { name: "Z and /", keys: "z/" },
  { name: "Capitals", keys: "", caps: true }, { name: "' ? !", keys: "'?!" },
  { name: "Numbers 1-5", keys: "12345" }, { name: "Numbers 6-0", keys: "67890" },
  { name: "- ( ) : \"", keys: "-():\"" }, { name: "@ # $ % & *", keys: "@#$%&*" },
];
const TEACH = ["New Keys", "Drill", "Words", "Mixed Drill", "More Words", "Accuracy", "Phrases", "Speed Burst", "Review", "Boss"];
const MASTERY = ["Words", "Sentences", "Paragraph", "Accuracy", "Speed Burst", "Numbers", "Capitals", "Paragraph", "Punctuation", "Problem Keys",
  "Sentences", "Endurance", "Symbols", "Paragraph", "Accuracy", "Speed Burst", "Sentences", "Numbers", "Paragraph", "Boss"];
const TAUGHT = STAGES.length * TEACH.length;        // 210
const MAX_LEVEL = 1000;
const REALM_SIZE = 20;                               // one unit = 20 levels = one realm
const REALMS = ["Mossy Hollow", "Bone Marsh", "Ashen Ridge", "Frost Hollow", "Rust Mines", "Sunken Abbey", "Thornwood",
  "Glass Dunes", "Ember Deep", "Hollow Peaks", "Gloom Fen", "Iron Bog", "Pale Cliffs", "Black Orchard"];

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (r, a) => a[Math.floor(r() * a.length)];
const unitOf = (n) => Math.floor((n - 1) / REALM_SIZE);
function realmName(n) {
  const i = unitOf(n), base = REALMS[i % REALMS.length], lap = Math.floor(i / REALMS.length);
  return lap ? `${base} ${["", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"][lap] || "+" + lap}` : base;
}
function unitTitle(u) {
  const a = u * REALM_SIZE + 1;
  if (a > MAX_LEVEL) return `Endless ${u - MAX_LEVEL / REALM_SIZE + 1}`;
  if (a <= TAUGHT) { const s1 = Math.floor((a - 1) / TEACH.length), s2 = Math.min(STAGES.length - 1, Math.floor((a + REALM_SIZE - 2) / TEACH.length)); return `Learn ${STAGES[s1].name}${s2 !== s1 ? " · " + STAGES[s2].name : ""}`; }
  return ["Steady Hands", "Clean Strokes", "Long Roads", "Quick Feet", "Sharp Eyes", "Night Shift", "Iron Fingers", "Silent Keys"][u % 8];
}

// What a level asks of you. Goals climb smoothly; lesson type tweaks them.
function levelSpec(n) {
  const taught = n <= TAUGHT, endless = n > MAX_LEVEL;
  const stage = taught ? Math.floor((n - 1) / TEACH.length) : STAGES.length - 1;
  const kind = taught ? TEACH[(n - 1) % TEACH.length] : endless ? (n % 10 === 0 ? "Boss" : pick(rng(n), ["Paragraph", "Sentences", "Accuracy", "Speed Burst", "Endurance", "Numbers", "Symbols"])) : MASTERY[(n - TAUGHT - 1) % MASTERY.length];
  const p = taught ? (n - 1) / TAUGHT : Math.min(1, (n - TAUGHT) / (MAX_LEVEL - TAUGHT));
  let wpm = taught ? 8 + 30 * p : endless ? Math.min(140, 100 + (n - MAX_LEVEL) * 0.04) : 38 + 62 * Math.pow(p, 0.9);
  let acc = taught ? 85 + 5 * p : endless ? 97 : 90 + 7 * p;
  let len = taught ? 50 + stage * 6 : 180 + 180 * p;
  let penalty = 1;
  if (kind === "New Keys") { wpm *= 0.75; len *= 0.7; }
  if (kind === "Accuracy") { wpm *= 0.85; acc = Math.min(99, acc + 5); penalty = 3; }
  if (kind === "Speed Burst") { wpm *= 1.25; len *= 0.5; acc -= 3; }
  if (kind === "Endurance") { len *= 2.4; wpm *= 0.95; }
  if (kind === "Boss") { len *= 1.6; penalty = 1.5; }
  if (kind === "Review") len *= 1.3;
  const title = endless ? `Endless · ${kind}` : taught ? `${STAGES[stage].name} · ${kind}` : kind;
  return { n, stage, kind, wpm: Math.round(wpm), acc: Math.round(acc), len: Math.round(Math.min(900, len)), penalty, title, boss: kind === "Boss", realm: realmName(n), unit: unitOf(n), endless };
}

function unlockedKeys(stage) { let s = ""; for (let i = 0; i <= stage; i++) s += STAGES[i].keys; return s; }
function pseudoWord(r, keys, fresh) { const n = 2 + Math.floor(r() * 4); let w = ""; for (let i = 0; i < n; i++) w += r() < 0.45 && fresh ? pick(r, fresh) : pick(r, keys); return w; }
const letterWords = (keys) => WORDS.filter(w => [...w].every(c => keys.includes(c)));
const cap = (s) => s[0].toUpperCase() + s.slice(1);

const COUNTS = ["apples", "candles", "steps", "rocks", "friends", "minutes", "miles", "boxes", "coins", "eggs", "pages", "lanterns"];
function sentence(r, st) {
  let subj = pick(r, SUBJECTS);
  if (st >= 16 && r() < 0.3) subj = `${pick(r, PEOPLE)}'s ${pick(r, ["dog", "cat", "horse", "goat", "owl", "lantern", "boat", "map"])}`;
  else if (st >= 15 && r() < 0.25) subj = pick(r, PEOPLE);
  let s = `${subj} ${pick(r, VERBS)} ${pick(r, OBJECTS)}`;
  if (st >= 17 && r() < 0.5) s += ` with ${2 + Math.floor(r() * (st >= 18 ? 98 : 4))} ${pick(r, COUNTS)}`;
  else if (r() < 0.6) s += " " + pick(r, ENDINGS);
  if (st >= 18 && r() < 0.35) s += ` at ${1 + Math.floor(r() * 12)}${st >= 19 ? ":" + String(Math.floor(r() * 60)).padStart(2, "0") : ""}`;
  if (st >= 19 && r() < 0.3) s += ` (${pick(r, ["twice", "again", "slowly", "maybe", "of course"])})`;
  if (st >= 19 && r() < 0.25) s += pick(r, [" on a ten-minute walk", " in a half-built shed", " with a left-handed grip"]);
  if (st >= 20 && r() < 0.4) s += ` ${pick(r, ["for $" + (2 + Math.floor(r() * 90)), "with 100% focus", "& more", "as task #" + (1 + Math.floor(r() * 50)), "*twice*", "@ noon"])}`;
  s = st >= 15 ? cap(s) : s;
  const end = st >= 16 ? pick(r, [".", ".", ".", "!"]) : ".";
  if (st >= 16 && r() < 0.15) return `Have you seen ${pick(r, OBJECTS)}?`;
  if (st >= 19 && r() < 0.2) return `"${s}${end}" said ${pick(r, PEOPLE)}.`;
  return s + end;
}
function paragraph(r) {
  const fill = (t) => t.replace(/\{P\}/g, pick(r, PEOPLE)).replace(/\{Q\}/g, pick(r, PLACES));
  const mids = []; const n = 2 + Math.floor(r() * 3);
  while (mids.length < n) { const m = fill(pick(r, MIDDLES)); if (!mids.includes(m)) mids.push(m); }
  return [fill(pick(r, OPENERS)), ...mids, pick(r, CLOSERS)].join(" ");
}
function numberLine(r) {
  const a = 2 + Math.floor(r() * 97), b = 2 + Math.floor(r() * 30);
  return pick(r, [`There were ${a} ${pick(r, COUNTS)} and ${b} ${pick(r, COUNTS)} on the cart.`, `The train leaves at ${1 + Math.floor(r() * 12)}:${String(Math.floor(r() * 60)).padStart(2, "0")} from platform ${1 + Math.floor(r() * 9)}.`,
    `Room ${100 + Math.floor(r() * 400)} is on floor ${1 + Math.floor(r() * 9)}.`, `${pick(r, PEOPLE)} ran ${a} laps in ${b} minutes.`, `The year ${1900 + Math.floor(r() * 125)} had ${300 + Math.floor(r() * 66)} sunny days.`,
    `Order ${1000 + Math.floor(r() * 9000)}: ${a} jars, ${b} lids.`]);
}
function symbolLine(r) {
  const p = pick(r, PEOPLE).toLowerCase(), a = 2 + Math.floor(r() * 50), b = 2 + Math.floor(r() * 20);
  return pick(r, [`Email ${p}@${pick(r, ["farm", "mill", "harbor"])}.net (before 5:00).`, `(${a} + ${b}) * 2 = ${(a + b) * 2}`, `Save 25% on item #${a} & get ${b} free!`,
    `Price: $${a}.${String(b).padStart(2, "0")} - tax not included.`, `"Ready?" asked ${cap(p)}. "Almost!"`, `Use the key: ${p}_${a}-${b}`, `Score: ${a}/${a + b} = ${Math.round(a / (a + b) * 100)}%`]);
}
function wordLine(r, pool, count) { const out = []; for (let i = 0; i < count; i++) out.push(pick(r, pool)); return out.join(" "); }

// The text for level n. Fixed per level (except Problem Keys, built from the keys you miss most).
function levelText(n, weak = "") {
  const spec = levelSpec(n), r = rng(n * 7919 + 13), out = [];
  let length = 0; const push = (t) => { out.push(t); length += t.length + 1; };
  const k = spec.kind, st = spec.stage;
  if (n <= TAUGHT && st <= 14) {
    const all = unlockedKeys(st), keys = all.replace(/[,./;]/g, ""), fresh = STAGES[st].keys.replace(/[,./;]/g, "") || keys;
    const punct = all.replace(/[a-z]/g, ""), real = letterWords(keys);
    const newReal = real.filter(w => [...fresh].some(c => w.includes(c)));
    while (length < spec.len) {
      let t;
      if (k === "New Keys") t = r() < 0.6 ? pick(r, [...STAGES[st].keys]).repeat(2 + Math.floor(r() * 2)) : pseudoWord(r, STAGES[st].keys.replace(/[,./;]/g, "") || keys, fresh);
      else if (k === "Drill" || k === "Mixed Drill") t = r() < 0.35 ? pick(r, [...STAGES[st].keys]).repeat(2 + Math.floor(r() * 2)) : pseudoWord(r, keys, k === "Drill" ? fresh : "");
      else if ((k === "Words" || k === "More Words" || k === "Phrases") && real.length >= 6) t = newReal.length >= 3 && r() < 0.6 ? pick(r, newReal) : pick(r, real);
      else t = real.length >= 6 && r() < 0.6 ? pick(r, real) : pseudoWord(r, keys, fresh);
      if (punct && r() < 0.12) t += pick(r, [...punct]);
      push(t);
    }
  } else if (k === "Problem Keys" && weak) {
    const pool = WORDS.filter(w => [...weak].some(c => w.includes(c)));
    while (length < spec.len) push(pool.length > 5 ? pick(r, pool) : pick(r, WORDS));
  } else {
    while (length < spec.len) {
      if (k === "Paragraph" || k === "Endurance") push(paragraph(r));
      else if (k === "Numbers") push(r() < 0.6 ? numberLine(r) : sentence(r, st));
      else if (k === "Symbols") push(r() < 0.6 ? symbolLine(r) : sentence(r, st));
      else if (k === "Words") push(wordLine(r, WORDS, 6));
      else if (k === "Capitals") push(`${pick(r, PEOPLE)} met ${pick(r, PEOPLE)} at ${pick(r, PLACES).replace(/^the /, "The ")} on ${pick(r, ["Monday", "Tuesday", "Friday", "Sunday"])}.`);
      else if (k === "Punctuation") push(pick(r, [`Wait, is that ${pick(r, OBJECTS)}?`, `Yes! It's ${pick(r, OBJECTS)}.`, `"Hurry," said ${pick(r, PEOPLE)}, "it's late."`, `First, the map; then, the key.`, sentence(r, st)]));
      else push(sentence(r, st));
    }
  }
  return out.join(" ").replace(/\s+/g, " ").trim();
}

// Stars have no top. 1-5 as usual; once you have all 5, a flawless run adds one more, and every
// extra 0.25x of the speed goal past 1.6x adds another, forever.
function starsFor(spec, wpm, acc, won) {
  if (!won || acc < spec.acc) return 0;
  let s = 1 + (acc >= 96) + (acc >= 99) + (wpm >= spec.wpm * 1.3) + (wpm >= spec.wpm * 1.6);
  if (s === 5) s += (acc >= 100 ? 1 : 0) + Math.max(0, Math.floor((wpm / spec.wpm - 1.6) / 0.25 + 1e-9));
  return s;
}
// the next speed that earns another star (for the results card)
function nextSpeedGoal(spec, wpm) { const r = wpm / spec.wpm; if (r < 1.3) return Math.ceil(spec.wpm * 1.3); if (r < 1.6) return Math.ceil(spec.wpm * 1.6);
  return Math.ceil(spec.wpm * (1.6 + 0.25 * (Math.floor((r - 1.6) / 0.25 + 1e-9) + 1))); }
function starHtml(n) { const base = Math.min(5, n), extra = n - 5;
  return "<i>★</i>".repeat(base) + "<u>★</u>".repeat(5 - base) + (extra > 0 ? `<em>+${extra}</em>` : ""); }

if (typeof module !== "undefined") module.exports = { STAGES, TAUGHT, MAX_LEVEL, REALM_SIZE, levelSpec, levelText, starsFor, realmName, unitTitle };
