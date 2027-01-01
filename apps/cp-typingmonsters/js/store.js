// Everything that is saved: players (stars, bests, key stats, history), scoreboards, custom levels, settings.
const Store = (() => {
  const KEY = "typingmonsters.v2", OLD = "typingmonsters.v1";
  const blankPlayer = () => ({ stars: {}, best: {}, cstars: {}, keys: {}, history: [], created: Date.now() });
  let d = { v: 2, players: { "Player 1": blankPlayer() }, current: "Player 1", custom: [], boards: {}, music: true, sfx: true };

  function load(fresh) {
    if (fresh) return;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) { const x = JSON.parse(raw); if (x && x.players && Object.keys(x.players).length) d = Object.assign(d, x); }
      else { const old = JSON.parse(localStorage.getItem(OLD) || "null");                 // bring over stars from the first version
        if (old && old.stars) { const p = d.players["Player 1"]; p.stars = old.stars || {}; p.best = old.best || {}; d.music = old.music !== false; d.sfx = old.sfx !== false; } }
    } catch (e) {}
    for (const n in d.players) d.players[n] = Object.assign(blankPlayer(), d.players[n]);
    if (!d.players[d.current]) d.current = Object.keys(d.players)[0];
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(d)); return true; } catch (e) { return false; } }

  const player = () => d.players[d.current];
  const totalStars = (p = player()) => Object.values(p.stars).reduce((a, b) => a + b, 0) + Object.values(p.cstars).reduce((a, b) => a + b, 0);
  const frontier = (p = player()) => { let n = 1; while (p.stars[n] > 0) n++; return n; };
  const cleared = (p = player()) => Object.values(p.stars).filter(s => s > 0).length;
  function cleanName(s) { return String(s || "").replace(/[^\w .'-]/g, "").trim().slice(0, 16); }
  function addPlayer(name) { name = cleanName(name); if (!name || d.players[name]) return false; d.players[name] = blankPlayer(); d.current = name; save(); return true; }
  function renamePlayer(from, to) {
    to = cleanName(to); if (!to || d.players[to] || !d.players[from]) return false;
    d.players[to] = d.players[from]; delete d.players[from]; if (d.current === from) d.current = to;
    for (const k in d.boards) d.boards[k].forEach(e => { if (e.name === from) e.name = to; });
    save(); return true;
  }
  function removePlayer(name) {
    if (!d.players[name] || Object.keys(d.players).length < 2) return false;
    delete d.players[name]; for (const k in d.boards) d.boards[k] = d.boards[k].filter(e => e.name !== name);
    if (d.current === name) d.current = Object.keys(d.players)[0]; save(); return true;
  }

  // One finished run. keyLog: {char: [hits, misses, totalMs]}. Returns the player's place on that level's board.
  function recordRun({ board, level, customId, wpm, acc, stars, finished, keyLog }) {
    const p = player();
    if (level) { if (stars > (p.stars[level] || 0)) p.stars[level] = stars; if (finished && wpm > (p.best[level] || 0)) p.best[level] = wpm; }
    if (customId) { if (stars > (p.cstars[customId] || 0)) p.cstars[customId] = stars; }
    for (const c in keyLog) { const k = p.keys[c] || (p.keys[c] = [0, 0, 0]); k[0] += keyLog[c][0]; k[1] += keyLog[c][1]; k[2] += keyLog[c][2]; }
    p.history.push({ t: Date.now(), l: level || "C", wpm, acc, s: stars }); if (p.history.length > 600) p.history.splice(0, p.history.length - 600);
    let place = 0;
    if (finished && stars > 0) {
      const b = d.boards[board] || (d.boards[board] = []), net = Math.round(wpm * acc) / 100;
      const mine = b.find(e => e.name === d.current);
      if (!mine) b.push({ name: d.current, wpm, acc, stars, net, date: Date.now() });
      else if (net > mine.net) Object.assign(mine, { wpm, acc, stars, net, date: Date.now() });
      b.sort((a, c) => c.net - a.net); if (b.length > 25) b.length = 25;
      place = b.findIndex(e => e.name === d.current) + 1;
    }
    save(); return place;
  }
  const board = (key) => d.boards[key] || [];
  // keys you miss most (needs a few tries of each key before it counts)
  function weakKeys(p = player(), count = 4) {
    return Object.entries(p.keys).filter(([c, k]) => /[a-z]/.test(c) && k[0] + k[1] >= 8).map(([c, k]) => [c, k[1] / (k[0] + k[1]) + (k[2] / Math.max(1, k[0])) / 4000])
      .sort((a, b) => b[1] - a[1]).slice(0, count).map(x => x[0]).join("");
  }

  // custom levels
  function cleanText(t) {
    return String(t || "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/…/g, "...")
      .replace(/\s+/g, " ").replace(/[^\x20-\x7e]/g, "").trim().slice(0, 3000);
  }
  function saveCustom(lv) {
    const c = { id: lv.id || "c" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), name: cleanName(lv.name) || "My level", text: cleanText(lv.text),
      wpm: Math.max(5, Math.min(200, +lv.wpm || 25)), acc: Math.max(50, Math.min(100, +lv.acc || 90)), realm: Math.max(0, Math.min(5, +lv.realm || 0)),
      seed: Math.floor(+lv.seed || Math.random() * 1e6), boss: !!lv.boss, strict: !!lv.strict, by: lv.by || d.current, created: lv.created || Date.now() };
    if (c.text.length < 5) return null;
    const i = d.custom.findIndex(x => x.id === c.id); if (i >= 0) d.custom[i] = c; else d.custom.push(c);
    save(); return c;
  }
  function deleteCustom(id) { d.custom = d.custom.filter(c => c.id !== id); delete d.boards["C" + id]; save(); }
  function shareCode(c) { const o = { n: c.name, t: c.text, w: c.wpm, a: c.acc, r: c.realm, s: c.seed, b: c.boss ? 1 : 0, x: c.strict ? 1 : 0, by: c.by };
    return "TM1-" + btoa(unescape(encodeURIComponent(JSON.stringify(o)))); }
  function fromCode(code) {
    try { const s = String(code).trim().replace(/^TM1-/, ""); const o = JSON.parse(decodeURIComponent(escape(atob(s))));
      return saveCustom({ name: o.n, text: o.t, wpm: o.w, acc: o.a, realm: o.r, seed: o.s, boss: o.b, strict: o.x, by: cleanName(o.by) || "a friend" }); } catch (e) { return null; }
  }

  return { load, save, get data() { return d; }, player, totalStars, frontier, cleared, addPlayer, renamePlayer, removePlayer, recordRun, board, weakKeys,
    saveCustom, deleteCustom, shareCode, fromCode, cleanText, cleanName };
})();
