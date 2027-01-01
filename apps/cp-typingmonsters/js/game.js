// Typing-Monsters: screens, the typing loop, the monster chase, stars and saving.
const App = (() => {
  const $ = (id) => document.getElementById(id);
  const Q = new URLSearchParams(location.search);
  Store.load(Q.get("fresh") === "1");
  const D = () => Store.data;
  if (Q.get("unlock")) for (let i = 1; i < +Q.get("unlock"); i++) Store.player().stars[i] = Store.player().stars[i] || 3;
  function writeSave(show) {
    Store.save();
    if (show) { $("saved").classList.add("on"); setTimeout(() => $("saved").classList.remove("on"), 1100); }
  }
  setInterval(() => writeSave(true), 30000);
  addEventListener("beforeunload", () => writeSave(false));
  Sound.setPrefs(D().music, D().sfx);
  let toastT = 0;
  function toast(msg) { const t = $("toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2200); }

  // ---------- screens ----------
  let screen = "title";
  const SCREENS = ["title", "map", "custom", "boards", "game"];
  function show(id) {
    screen = id;
    for (const s of SCREENS) $(s).classList.toggle("hidden", s !== id);
    for (const o of ["pause", "result", "players", "editor", "importer"]) $(o).classList.add("hidden");
    if (id !== "game") { Sound.music("menu"); view.monster = null; paused = false; }
    if (id === "title") renderTitle();
    if (id === "map") renderMap();
    if (window.UI) { if (id === "custom") UI.renderCustom(); if (id === "boards") UI.renderBoards(); }
  }
  function renderTitle() {
    $("bPlayer").textContent = `${D().current} ▾`;
    $("tStars").textContent = Store.totalStars();
    const f = Store.frontier(); $("tNext").textContent = `Next: Level ${f} · ${levelSpec(f).title}`;
  }
  function prefsLabels() { $("bMusic").textContent = "Music: " + (Sound.musicOn ? "on" : "off"); $("bSfx").textContent = "Sound: " + (Sound.sfxOn ? "on" : "off"); }
  prefsLabels();
  const tap = (id, f) => $(id).addEventListener("click", () => { Sound.init(); Sound.click(); f(); });
  tap("bPlay", () => startLevel(Store.frontier()));
  tap("bMap", () => { mapUnit = unitOf(Store.frontier()); show("map"); });
  tap("bCustom", () => show("custom"));
  tap("bBoards", () => show("boards"));
  tap("bMusic", () => { D().music = Sound.toggleMusic(); prefsLabels(); writeSave(); });
  tap("bSfx", () => { D().sfx = Sound.toggleSfx(); prefsLabels(); writeSave(); });
  tap("mBack", () => show("title"));
  tap("mPrev", () => { mapUnit = Math.max(0, mapUnit - 1); renderMap(); });
  tap("mNext", () => { mapUnit++; renderMap(); });
  tap("pResume", () => resume());
  tap("pRetry", () => retry());
  tap("pMap", () => backToList());
  tap("rRetry", () => retry());
  tap("rNext", () => nextLevel());
  tap("rMap", () => backToList());

  // ---------- level map: units on the left, that unit's 20 lessons on the right ----------
  let mapUnit = 0;
  const unitLocked = () => false;                                     // every level is open: play in any order
  function renderMap() {
    const p = Store.player(), f = Store.frontier(), a = mapUnit * REALM_SIZE + 1;
    $("mRealm").textContent = `Unit ${mapUnit + 1} · ${unitTitle(mapUnit)}`;
    $("mRange").textContent = `${realmName(a)} · Levels ${a}–${a + REALM_SIZE - 1}`;
    $("mStars").textContent = Store.totalStars();
    $("mPrev").style.visibility = mapUnit ? "visible" : "hidden";
    $("mNext").style.visibility = unitLocked(mapUnit + 1) ? "hidden" : "visible";
    let us = 0; for (let n = a; n < a + REALM_SIZE; n++) us += p.stars[n] || 0;
    $("mUnitStars").textContent = `★ ${us} in this unit`;
    const units = $("units"); units.innerHTML = "";
    const last = Math.max(MAX_LEVEL / REALM_SIZE + 5, unitOf(f) + 2, mapUnit + 2);
    for (let u = 0; u < last; u++) {
      const el = document.createElement("div"), lock = unitLocked(u); let st = 0, done = 0;
      for (let n = u * REALM_SIZE + 1; n <= (u + 1) * REALM_SIZE; n++) { st += p.stars[n] || 0; if (p.stars[n] > 0) done++; }
      el.className = "unit" + (u === mapUnit ? " on" : "") + (lock ? " locked" : "");
      el.innerHTML = `<div><b>${u + 1}. ${unitTitle(u)}</b><br><span>${realmName(u * REALM_SIZE + 1)}</span></div><span>${lock ? "🔒" : `${done}/20 · ★${st}`}</span>`;
      if (!lock) el.addEventListener("click", () => { Sound.click(); mapUnit = u; renderMap(); });
      units.appendChild(el);
      if (u === mapUnit) requestAnimationFrame(() => el.scrollIntoView({ block: "nearest" }));
    }
    const grid = $("grid"); grid.innerHTML = "";
    for (let n = a; n < a + REALM_SIZE; n++) {
      const sp = levelSpec(n), st = p.stars[n] || 0, el = document.createElement("div"), open = true;
      el.className = "lv" + (sp.boss ? " boss" : "") + (open ? "" : " locked") + (n === f ? " next" : "");
      el.innerHTML = `<div class="n">${n}</div><div class="t">${sp.title}</div><div class="w">${open ? `${sp.wpm} WPM · ${sp.acc}%${p.best[n] ? ` · best ${p.best[n]}` : ""}` : "Locked"}</div><div class="s">${starHtml(st)}</div>`;
      if (open) el.addEventListener("click", () => { Sound.init(); Sound.click(); startLevel(n); });
      grid.appendChild(el);
    }
  }

  // ---------- keyboard picture (keys go down when you press them; it never shows you where to go) ----------
  const ROWS = [["`", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "=", ["delete", 84]],
    [["tab", 70], "q", "w", "e", "r", "t", "y", "u", "i", "o", "p", "[", "]", ["\\", 60]],
    [["caps", 84], "a", "s", "d", "f", "g", "h", "j", "k", "l", ";", "'", ["return", 98]],
    [["shift", 112], "z", "x", "c", "v", "b", "n", "m", ",", ".", "/", ["shift", 122]],
    [["", 60], ["", 60], ["", 72], ["", 330], ["", 72], ["", 60], ["", 60]]];
  const SHIFTED = { "~": "`", "!": "1", "@": "2", "#": "3", "$": "4", "%": "5", "^": "6", "&": "7", "*": "8", "(": "9", ")": "0", "_": "-", "+": "=", "{": "[", "}": "]", "|": "\\", ":": ";", "\"": "'", "<": ",", ">": ".", "?": "/" };
  const keyEls = {};
  (function buildKb() {
    const kb = $("kb");
    ROWS.forEach((row, ri) => { const r = document.createElement("div"); r.className = "kr";
      row.forEach((k, ki) => { const [label, w] = Array.isArray(k) ? k : [k, 46]; const e = document.createElement("div"); e.className = "k"; e.style.width = w + "px"; e.textContent = label;
        const id = ri === 4 && ki === 3 ? " " : label === "shift" ? "shift" + ki : label === "delete" ? "Backspace" : label === "return" ? "Enter" : label;
        (keyEls[id] = keyEls[id] || []).push(e); r.appendChild(e); });
      kb.appendChild(r); });
  })();
  function pressKey(e, down) {
    let id = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (SHIFTED[e.key]) id = SHIFTED[e.key];
    if (e.key === "Shift") id = e.location === 2 ? "shift11" : "shift0";
    for (const el of keyEls[id] || []) el.classList.toggle("dn", down);
  }
  function fit() {
    const kbs = Math.max(0.55, Math.min(1, innerHeight * 0.32 / 300, innerWidth * 0.9 / 790));
    document.documentElement.style.setProperty("--kbs", kbs.toFixed(3));
    document.documentElement.style.setProperty("--ps", Math.max(0.7, Math.min(1, innerHeight / 900, innerWidth / 1150)).toFixed(3));
  }
  addEventListener("resize", fit); fit();

  // ---------- a run ----------
  const view = { realm: 0, monster: null, dist: 1, t: 0, dt: 0, danger: 0 };
  let run = null;
  function startLevel(n) {
    const spec = levelSpec(n);
    startRun(spec, levelText(n, Store.weakKeys()), { level: n, board: "L" + n, realm: unitOf(n), seed: n,
      head: `Level ${n} · ${spec.title}`, sub: `Unit ${spec.unit + 1} · ${spec.realm}${spec.boss ? " · BOSS" : ""}` });
  }
  function startCustom(c) {
    const spec = { kind: "Custom", wpm: c.wpm, acc: c.acc, penalty: c.strict ? 3 : 1, boss: c.boss, title: c.name };
    startRun(spec, c.text, { customId: c.id, board: "C" + c.id, realm: c.realm, seed: c.seed, head: `Custom · ${c.name}`, sub: `by ${c.by}${c.boss ? " · BOSS" : ""}${c.strict ? " · STRICT" : ""}` });
  }
  function startRun(spec, text, o) {
    Sound.init();
    run = { spec, text, o, pos: 0, correct: 0, wrong: 0, errAt: new Set(), done: new Uint8Array(text.length), state: "count", count: 3.2, t: 0, startT: 0, dist: 1, ended: false, keyLog: {}, lastKeyT: 0 };
    run.speed = 1 / ((text.length / 5) / spec.wpm * 60 * 1.12);
    if (Q.get("start")) run.dist = +Q.get("start");                    // test hook: start the monster closer      // at the goal speed you finish just before it reaches you
    view.realm = o.realm; view.monster = Scene.makeMonster(o.seed, spec.boss); view.dist = 1;
    $("gTitle").textContent = o.head; $("gRealm").textContent = o.sub;
    $("gGoal").textContent = `Beat ${spec.wpm} WPM · stay above ${spec.acc}% accuracy${spec.penalty > 1.5 ? " · mistakes hurt 3x" : ""}`;
    const t = $("text"); t.innerHTML = ""; t.style.transform = "translateY(0)";
    run.spans = [...text].map((ch) => { const s = document.createElement("span"); s.className = "c"; s.textContent = ch; t.appendChild(s); return s; });
    run.spans[0].classList.add("cur"); run.lineTop = 0;
    show("game"); Sound.music("game"); Sound.setDanger(0);
    $("count").textContent = "3"; $("count").classList.remove("hidden"); run.lastCount = 3; Sound.count(false);
    updateHud();
  }
  function retry() { if (!run) return; if (run.o.customId) { const c = D().custom.find(x => x.id === run.o.customId); if (c) return startCustom(c); } startLevel(run.o.level || 1); }
  function nextLevel() { if (!run) return; if (run.o.customId) return show("custom"); startLevel(run.o.level + 1); }
  function backToList() { if (run && run.o.customId) return show("custom"); mapUnit = unitOf(run ? run.o.level : 1); show("map"); }

  function elapsed() { return run.state === "count" ? 0 : Math.max(0.001, run.t - run.startT); }
  function wpmNow() { const m = elapsed() / 60; return m > 0.02 ? Math.round(run.correct / 5 / m) : 0; }
  function accNow() { const tot = run.correct + run.wrong; return tot ? Math.floor(run.correct / tot * 1000) / 10 : 100; }
  function updateHud() {
    $("gWpm").textContent = wpmNow(); $("gAcc").textContent = accNow().toFixed(accNow() === 100 ? 0 : 1);
    $("gHp").style.width = (100 * (1 - run.pos / run.text.length)) + "%";
    $("gDist").textContent = Math.max(0, Math.round(run.dist * 40)) + " m";
    $("gAcc").style.color = accNow() < run.spec.acc ? "#ff6a4a" : "";
  }
  function logKey(c, ok) {
    const k = c.toLowerCase(), L = run.keyLog[k] || (run.keyLog[k] = [0, 0, 0]);
    if (ok) { L[0]++; const gap = run.t - run.lastKeyT; if (run.pos > 0 && gap < 3) L[2] += Math.round(gap * 1000); run.lastKeyT = run.t; } else L[1]++;
  }

  function typeChar(ch) {
    if (!run || run.state !== "play") return;
    const want = run.text[run.pos], s = run.spans[run.pos], ok = ch === want;
    Sound.key(ch === " "); logKey(want, ok);
    s.classList.remove("cur");
    s.classList.remove("ok", "bad", "fixed");
    if (ok) {
      s.classList.add(run.errAt.has(run.pos) ? "fixed" : "ok"); run.correct++; run.done[run.pos] = 1;
      if (run.pos % 5 === 4) Scene.hit(view.monster, false);
    } else {
      // a mistake is marked and counted, the monster lunges, and you carry on with the next letter
      Sound.miss(); run.wrong++; s.classList.add("bad"); run.errAt.add(run.pos); run.done[run.pos] = 2;
      run.dist -= 0.012 * (run.spec.penalty || 1);
      Scene.lunge(view.monster);
      const p = $("panel"); p.classList.remove("shake"); void p.offsetWidth; p.classList.add("shake");
      if (run.dist <= 0) return finish(false);
    }
    run.pos++;
    if (run.pos >= run.text.length) return finish(true);
    run.spans[run.pos].classList.add("cur");
    scrollText();
    updateHud();
  }
  // Backspace: step back and retype. The mistake still counts toward accuracy (like Typing Club),
  // but a letter you fix shows amber instead of red.
  function backspace() {
    if (!run || run.state !== "play" || run.pos === 0) return;
    run.spans[run.pos].classList.remove("cur");
    run.pos--;
    if (run.done[run.pos] === 1) run.correct--;
    run.done[run.pos] = 0;
    const s = run.spans[run.pos]; s.classList.remove("ok", "bad", "fixed"); s.classList.add("cur");
    Sound.key(false); scrollText(); updateHud();
  }
  function scrollText() {
    const top = run.spans[run.pos].offsetTop;
    if (top !== run.lineTop) { run.lineTop = top; $("text").style.transform = `translateY(${-Math.max(0, top - 52)}px)`; }
  }

  function finish(typedAll) {
    if (run.ended) return; run.ended = true; run.state = "done";
    const wpm = wpmNow(), acc = accNow(), sp = run.spec, won = typedAll && acc >= sp.acc;
    const stars = starsFor(sp, wpm, acc, typedAll);
    const p = Store.player(), prev = run.o.level ? (p.stars[run.o.level] || 0) : (p.cstars[run.o.customId] || 0);
    const place = Store.recordRun({ board: run.o.board, level: run.o.level, customId: run.o.customId, wpm, acc, stars, finished: typedAll, keyLog: run.keyLog });
    const newBadges = Badges.check({ won, acc, wpm, stars, dist: run.dist, level: run.o.level });
    if (newBadges.length) setTimeout(() => toast("Badge earned: " + newBadges.join(", ")), typedAll ? 2600 : 2300);
    Sound.setDanger(0);
    if (typedAll) { Scene.kill(view.monster); Sound.roarDeath(); fadeMonster(); } else { view.monster.eat = 0.001; Sound.chomp(); setTimeout(() => { Scene.eaten(); Sound.lose(); }, 450); }
    setTimeout(() => {
      if (won) Sound.win();
      $("rHead").textContent = won ? (stars > 5 ? "Beyond perfect" : sp.boss ? "Boss slain" : "Monster slain") : typedAll ? "Too sloppy" : "You got eaten";
      $("rWhy").textContent = won ? (stars > prev && prev ? `New best: ${stars}★ (was ${prev}★)` : "") : typedAll ? `It escaped. You needed ${sp.acc}% accuracy and had ${acc}%.` : `It reached you with ${run.text.length - run.pos} letters to go. Type faster and cleaner.`;
      $("rWpm").textContent = wpm; $("rAcc").textContent = acc; $("rTime").textContent = Math.round(elapsed());
      $("rNeed").innerHTML = stars < 5 ? `Stars: beat it · 96% · 99% · ${Math.ceil(sp.wpm * 1.3)} WPM · ${Math.ceil(sp.wpm * 1.6)} WPM`
        : `No limit: next speed star at <b>${nextSpeedGoal(sp, wpm)} WPM</b>${acc < 100 ? " · +1 for a flawless run" : ""}`;
      const b = Store.board(run.o.board).slice(0, 3);
      $("rBoard").innerHTML = place ? `You're <b>#${place}</b> on this level's board. ` + b.map((e, i) => `${i + 1}. ${e.name} ${e.net} net`).join(" · ") : "";
      const box = $("rStars"); box.innerHTML = starHtml(0);
      const shown = Math.min(stars, 12);
      for (let i = 0; i < shown; i++) setTimeout(() => { box.innerHTML = starHtml(i + 1 === shown ? stars : i + 1); Sound.star(i); }, 350 + i * 260);
      $("rNext").classList.remove("hidden");
      $("rNext").textContent = run.o.customId ? "Custom levels ▶" : "Next ▶";
      $("result").classList.remove("hidden");
    }, typedAll ? 1300 : 1100);
  }
  function fadeMonster() { const m = view.monster; const f = () => { if (!m || m.alive <= 0) return; m.alive -= 0.04; setTimeout(f, 30); }; setTimeout(f, 200); }

  let paused = false;
  function pause() { if (screen !== "game" || !run || run.state === "done") return; paused = true; $("pause").classList.remove("hidden"); Sound.stopMusic(); }
  function resume() { paused = false; $("pause").classList.add("hidden"); Sound.music("game"); }

  // ---------- input ----------
  const typingInField = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || typingInField(e)) return;
    Sound.init();
    pressKey(e, true);
    if (e.key === " " || e.key === "'" || e.key === "/" || e.key === "Tab" || e.key === "Backspace") e.preventDefault();
    if (e.key === "Backspace" && screen === "game" && !paused) return backspace();   // held down = keeps deleting
    if (e.repeat) return;
    const overlayOpen = ["players", "editor", "importer"].some(o => !$(o).classList.contains("hidden"));
    if (e.key === "Escape") { if (overlayOpen) return ["players", "editor", "importer"].forEach(o => $(o).classList.add("hidden")); if (paused) resume(); else if (screen === "game") pause(); else if (screen !== "title") show("title"); return; }
    if (!$("result").classList.contains("hidden")) {
      if (e.key === "Enter") nextLevel(); else if (e.key === "r" || e.key === "R") retry(); else if (e.key === "m" || e.key === "M") backToList();
      return;
    }
    if (screen === "title" && e.key === "Enter" && !overlayOpen) return startLevel(Store.frontier());
    if (screen === "game" && !paused && e.key.length === 1) typeChar(e.key);
  });
  addEventListener("keyup", (e) => pressKey(e, false));
  addEventListener("blur", () => {
    for (const k in keyEls) keyEls[k].forEach(el => el.classList.remove("dn"));
    if (Q.get("auto") !== "1" && run && run.state === "play") pause();     // only mid-hunt, never during the countdown
  });

  // ---------- main loop (never lets one bad frame stop the game) ----------
  let last = performance.now(), lastFrame = 0;
  function step(fixed, skipDraw) {
    const now = performance.now();                      // one clock only, so time never runs backwards
    const dt = fixed || Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now; lastFrame = now;
    try {
      view.t += dt; view.dt = dt;
      if (screen === "game" && run && !paused) tick(dt);
      if (screen !== "game") view.danger = 0;
      view.stage = screen === "game" ? $("panel").getBoundingClientRect().top : 0;
      if (!skipDraw) Scene.draw(view);
    } catch (err) { console.error(err); }
    if (Q.get("auto") === "1") bot(dt);
  }
  function frame() { step(); requestAnimationFrame(frame); }
  // test mode: timers instead of rAF (rAF stops while the Mac is locked) and catch-up in fixed 1/60 s steps
  let simT = performance.now();
  if (Q.get("dbg") === "1") setInterval(() => { const n = performance.now(); let k = 0; while (simT < n && k++ < 240) { simT += 1000 / 60; step(1 / 60, simT < n); } simT = Math.max(simT, n - 100); }, 16);
  else requestAnimationFrame(frame);
  setInterval(() => { const n = performance.now(); if (Q.get("dbg") !== "1" && n - lastFrame > 400) step(); }, 250);   // keeps going if the window is hidden

  function tick(dt) {
    run.t += dt;
    if (run.state === "count") {
      run.count -= dt; const c = Math.ceil(run.count - 0.2);
      if (c !== run.lastCount) { run.lastCount = c; $("count").textContent = c > 0 ? c : "GO"; Sound.count(c <= 0); if (c <= 0) { run.state = "play"; run.startT = run.t; run.lastKeyT = run.t; Sound.growl(view.monster.boss ? 1.3 : 0.9); } }
    } else if (run.state === "play") {
      if (run.t - run.startT > 0.6) $("count").classList.add("hidden");
      if (Q.get("pose")) run.dist = +Q.get("pose"); else run.dist -= run.speed * dt;   // pose=0.3 holds the monster still (screenshots)
      view.monster.walking = true;
      run.stepPh = (run.stepPh || 0) + dt * 3 / Math.PI;                 // matches the 3D walk cycle (two steps per sway)
      if (run.stepPh >= 1) { run.stepPh -= 1; Sound.step(0.08 + Math.pow(1 - run.dist, 1.6) * 0.9, run.spec.boss); }
      run.breathT = (run.breathT || 0) - dt; if (run.dist < 0.45 && run.breathT <= 0) { run.breathT = 3 + Math.random(); Sound.breath(1 - run.dist / 0.45); }
      if (Math.random() < dt * (0.08 + (1 - run.dist) * 0.25)) Sound.growl(0.4 + (1 - run.dist) * 0.6);
      if (run.dist <= 0) { run.dist = 0; finish(false); }
      updateHud();
    }
    view.dist = run.dist;
    view.danger = run.state === "play" ? Math.max(0, (0.45 - run.dist) / 0.45) : 0;
    Sound.setDanger(1 - run.dist);
    if (view.monster) view.monster.mouth += ((run.state === "play" ? 0.15 + view.danger * 0.4 : 0.1) - view.monster.mouth) * Math.min(1, dt * 3);
  }

  // ---------- test hooks: ?auto=1 plays itself, ?level=N jumps in ----------
  let botWait = 0, botFix = false;
  function bot(dt) {
    if (screen === "title") { startLevel(+(Q.get("level") || Store.frontier())); return; }
    if (!run || screen !== "game") return;
    if (!$("result").classList.contains("hidden")) { botWait += dt; if (botWait > +(Q.get("hold") || 2.5)) { botWait = 0; nextLevel(); } return; }
    if (run.state !== "play") return;
    botWait += dt; const cps = (run.spec.wpm * +(Q.get("speed") || 1.5) * 5) / 60;
    while (botWait > 1 / cps) { botWait -= 1 / cps; if (botFix) { botFix = false; backspace(); } else if (Math.random() < +(Q.get("err") || 0.01)) { typeChar("~"); botFix = Q.get("fix") === "1" && Math.random() < 0.6; } else typeChar(run.text[run.pos]); if (run.state !== "play") break; }
  }

  setTimeout(() => {
    if (Q.get("level") && Q.get("auto") !== "1") startLevel(+Q.get("level"));
    if (Q.get("custom") === "demo") { const c = Store.saveCustom({ name: "Demo", text: "The quick brown fox jumps over the lazy dog.", wpm: 20, acc: 90, realm: 2, seed: 77 }); startCustom(c); }
  }, 0);
  show("title");

  return { show, startLevel, startCustom, toast, renderTitle, writeSave, Q, get run() { return run; }, get screen() { return screen; }, makeMonster: Scene.makeMonster };
})();
