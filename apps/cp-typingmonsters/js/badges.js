// Badges, like Typing Club's: earned once per player, shown in My Stats, announced when won.
const Badges = (() => {
  const unitsCleared = (p) => { let n = 0; for (let u = 0; u < 60; u++) { let all = true; for (let l = u * 20 + 1; l <= u * 20 + 20; l++) if (!(p.stars[l] > 0)) { all = false; break; } if (all) n++; } return n; };
  const wins = (p, f) => p.history.filter(h => h.s > 0 && f(h)).length;
  const LIST = [
    ["first", "First Blood", "Beat your first monster.", (p) => wins(p, () => true) >= 1],
    ["flawless", "Flawless", "Finish a level with 100% accuracy.", (p, c) => c && c.won && c.acc >= 100],
    ["beyond", "Beyond Perfect", "Earn more than 5 stars on one level.", (p) => Object.values(p.stars).some(s => s > 5)],
    ["close", "Too Close", "Win with the monster less than 3 m away.", (p, c) => c && c.won && c.dist < 0.075],
    ["boss5", "Boss Hunter", "Beat 5 boss monsters.", (p) => wins(p, h => typeof h.l === "number" && levelSpec(h.l).boss) >= 5],
    ["boss50", "Boss Slayer", "Beat 50 boss monsters.", (p) => wins(p, h => typeof h.l === "number" && levelSpec(h.l).boss) >= 50],
    ["streak10", "On a Roll", "Win 10 levels in a row.", (p) => p.history.length >= 10 && p.history.slice(-10).every(h => h.s > 0)],
    ["creator", "Level Maker", "Make a custom level.", () => Store.data.custom.some(c => c.by === Store.data.current)],
    ...[20, 30, 40, 50, 60, 70, 80, 100, 120, 150].map(w => [`wpm${w}`, `${w} WPM`, `Win a level at ${w} WPM or faster.`, (p) => wins(p, h => h.wpm >= w) >= 1]),
    ...[1, 5, 10, 25, 50].map(u => [`unit${u}`, u === 1 ? "Unit Cleared" : `${u} Units`, `Clear every level in ${u === 1 ? "a unit" : u + " units"}.`, (p) => unitsCleared(p) >= u]),
    ...[100, 500, 1000, 5000].map(s => [`stars${s}`, `${s} Stars`, `Collect ${s} stars in total.`, (p) => Store.totalStars(p) >= s]),
    ["l1000", "The Thousandth", "Beat level 1000.", (p) => p.stars[1000] > 0],
  ];
  // returns badges newly earned by this run
  function check(ctx) {
    const p = Store.player(); p.badges = p.badges || {}; const got = [];
    for (const [id, name, , test] of LIST) if (!p.badges[id]) { let ok = false; try { ok = test(p, ctx); } catch (e) {} if (ok) { p.badges[id] = Date.now(); got.push(name); } }
    if (got.length) Store.save(); return got;
  }
  function html(p = Store.player()) {
    const b = p.badges || {};
    return `<div class="badges">${LIST.map(([id, name, how]) => `<div class="badge ${b[id] ? "on" : ""}" title="${how}"><div class="bi">${b[id] ? "★" : "?"}</div><b>${name}</b><span>${how}</span></div>`).join("")}</div>`;
  }
  return { check, html, count: (p = Store.player()) => Object.keys(p.badges || {}).length, total: LIST.length };
})();
