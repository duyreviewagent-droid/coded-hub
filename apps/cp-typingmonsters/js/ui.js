// Menus around the game: players, custom levels + editor + share codes, scoreboards and stats.
const UI = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const tap = (el, f) => (typeof el === "string" ? $(el) : el).addEventListener("click", () => { Sound.init(); Sound.click(); f(); });
  const D = () => Store.data;

  // ---------- players ----------
  function renderPlayers() {
    const box = $("plist"); box.innerHTML = "";
    for (const name of Object.keys(D().players)) {
      const p = D().players[name], row = document.createElement("div");
      row.className = "prow" + (name === D().current ? " on" : "");
      row.innerHTML = `<div><b>${esc(name)}</b><span>★ ${Store.totalStars(p)} · ${Store.cleared(p)} levels</span></div><div></div>`;
      const btns = row.lastChild;
      const mk = (label, f) => { const b = document.createElement("button"); b.className = "btn small"; b.textContent = label; tap(b, f); btns.appendChild(b); };
      if (name !== D().current) mk("Play as", () => { D().current = name; Store.save(); renderPlayers(); App.renderTitle(); });
      mk("Rename", () => { const to = prompt("New name for " + name, name); if (to && !Store.renamePlayer(name, to)) App.toast("That name is taken or empty."); renderPlayers(); App.renderTitle(); });
      if (Object.keys(D().players).length > 1) mk("Delete", () => { if (confirm(`Delete ${name} and all their stars?`)) { Store.removePlayer(name); renderPlayers(); App.renderTitle(); } });
      box.appendChild(row);
    }
  }
  tap("bPlayer", () => { renderPlayers(); $("players").classList.remove("hidden"); $("pName").value = ""; });
  tap("pAdd", () => { if (Store.addPlayer($("pName").value)) { $("pName").value = ""; renderPlayers(); App.renderTitle(); } else App.toast("Pick a new, unused name."); });
  $("pName").addEventListener("keydown", (e) => { if (e.key === "Enter") $("pAdd").click(); });
  tap("pClose", () => { $("players").classList.add("hidden"); App.renderTitle(); });

  // ---------- custom levels ----------
  function renderCustom() {
    const box = $("clist"); box.innerHTML = "";
    if (!D().custom.length) { box.innerHTML = `<div class="empty">No custom levels yet. Make one with <b>+ New level</b>, or paste a friend's share code with <b>Import code</b>.</div>`; return; }
    for (const c of [...D().custom].reverse()) {
      const st = Store.player().cstars[c.id] || 0, top = Store.board("C" + c.id)[0], el = document.createElement("div");
      el.className = "cl";
      el.innerHTML = `<h3>${esc(c.name)}</h3><div class="sub">by ${esc(c.by)} · ${c.wpm} WPM · ${c.acc}%${c.boss ? " · boss" : ""}${c.strict ? " · strict" : ""} · ${c.text.length} chars</div>
        <p>${esc(c.text.slice(0, 160))}${c.text.length > 160 ? "…" : ""}</p><div class="sub">${starHtml(st)} ${top ? ` · top: ${esc(top.name)} ${top.net} net` : ""}</div><div class="row" style="justify-content:flex-start"></div>`;
      const row = el.lastChild;
      const mk = (label, f, big) => { const b = document.createElement("button"); b.className = "btn small"; if (big) b.style.background = "linear-gradient(#8a3d1c,#561f0c)"; b.textContent = label; tap(b, f); row.appendChild(b); };
      mk("Play", () => App.startCustom(c), true);
      mk("Edit", () => openEditor(c));
      mk("Share code", () => { const code = Store.shareCode(c); (navigator.clipboard ? navigator.clipboard.writeText(code) : Promise.reject()).then(() => App.toast("Share code copied."), () => prompt("Copy this share code:", code)); });
      mk("Scoreboard", () => { App.show("boards"); openTab("level"); $("sLevel").value = "C" + c.id; renderLevelBoard(); });
      mk("Delete", () => { if (confirm(`Delete "${c.name}"?`)) { Store.deleteCustom(c.id); renderCustom(); } });
      box.appendChild(el);
    }
  }
  tap("cBack", () => App.show("title"));
  tap("cNew", () => openEditor(null));
  tap("cImport", () => { $("iCode").value = ""; $("iMsg").textContent = ""; $("importer").classList.remove("hidden"); });
  tap("iCancel", () => $("importer").classList.add("hidden"));
  tap("iGo", () => { const c = Store.fromCode($("iCode").value); if (!c) { $("iMsg").textContent = "That code didn't work. Make sure you copied all of it."; return; }
    $("importer").classList.add("hidden"); App.toast(`Imported "${c.name}".`); renderCustom(); });

  let editing = null, eSeed = 1;
  function openEditor(c) {
    editing = c; eSeed = c ? c.seed : Math.floor(Math.random() * 1e6);
    $("eHead").textContent = c ? "Edit level" : "New level";
    $("eName").value = c ? c.name : ""; $("eText").value = c ? c.text : "";
    $("eWpm").value = c ? c.wpm : 25; $("eAcc").value = c ? c.acc : 90; $("eRealm").value = c ? c.realm : 0;
    $("eBoss").checked = c ? c.boss : false; $("eStrict").checked = c ? c.strict : false;
    syncEditor(); $("editor").classList.remove("hidden"); $("eName").focus();
  }
  function syncEditor() {
    $("eWpmV").textContent = $("eWpm").value + " WPM"; $("eAccV").textContent = $("eAcc").value + "%";
    const t = Store.cleanText($("eText").value), secs = t.length / 5 / +$("eWpm").value * 60;
    $("eCount").textContent = t.length < 5 ? "Needs at least 5 characters." : `${t.length} characters · about ${Math.round(secs)} s at the speed goal`;
    if (window.Scene && Scene.preview) Scene.preview($("ePreview"), eSeed, $("eBoss").checked, +$("eRealm").value);
  }
  ["eWpm", "eAcc", "eText", "eRealm", "eBoss"].forEach(id => $(id).addEventListener("input", syncEditor));
  tap("eShuffle", () => { eSeed = Math.floor(Math.random() * 1e6); syncEditor(); });
  tap("eCancel", () => $("editor").classList.add("hidden"));
  function saveEditor() {
    const c = Store.saveCustom({ id: editing && editing.id, name: $("eName").value, text: $("eText").value, wpm: $("eWpm").value, acc: $("eAcc").value,
      realm: $("eRealm").value, seed: eSeed, boss: $("eBoss").checked, strict: $("eStrict").checked, by: editing && editing.by, created: editing && editing.created });
    if (!c) { App.toast("Add some text to type first."); return null; }
    $("editor").classList.add("hidden"); renderCustom(); return c;
  }
  tap("eSave", () => { if (saveEditor()) App.toast("Saved."); });
  tap("ePlay", () => { const c = saveEditor(); if (c) App.startCustom(c); });

  // ---------- scoreboards ----------
  let tab = "players";
  function openTab(t) { tab = t; document.querySelectorAll(".tab").forEach(b => b.classList.toggle("on", b.dataset.tab === t)); ["players", "level", "stats"].forEach(x => $("tab-" + x).classList.toggle("hidden", x !== t)); renderBoards(); }
  document.querySelectorAll(".tab").forEach(b => tap(b, () => openTab(b.dataset.tab)));
  tap("sBack", () => App.show("title"));
  const avg = (a) => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0;
  function renderBoards() {
    if (tab === "players") {
      const rows = Object.entries(D().players).map(([name, p]) => ({ name, stars: Store.totalStars(p), cleared: Store.cleared(p),
        best: Math.max(0, ...p.history.filter(h => h.s > 0).map(h => h.wpm)), recent: avg(p.history.slice(-20).map(h => h.wpm)), runs: p.history.length }))
        .sort((a, b) => b.stars - a.stars || b.best - a.best);
      $("tab-players").innerHTML = `<table class="board"><tr><th>#</th><th>PLAYER</th><th>STARS</th><th>LEVELS</th><th>BEST WPM</th><th>RECENT AVG</th><th>RUNS</th></tr>` +
        rows.map((r, i) => `<tr class="${r.name === D().current ? "me" : ""}"><td class="rk">${i + 1}</td><td>${esc(r.name)}</td><td>★ ${r.stars}</td><td>${r.cleared}</td><td>${r.best}</td><td>${r.recent}</td><td>${r.runs}</td></tr>`).join("") + "</table>" +
        `<p class="sub">Add more players from the title screen (top right) so everyone on this Mac can compete.</p>`;
    } else if (tab === "level") {
      const sel = $("sLevel"), keep = sel.value, opts = [];
      const played = new Set(); Object.values(D().players).forEach(p => Object.keys(p.stars).forEach(n => played.add(+n)));
      [...played].sort((a, b) => a - b).forEach(n => opts.push([`L${n}`, `Level ${n} · ${levelSpec(n).title}`]));
      D().custom.forEach(c => opts.push([`C${c.id}`, `Custom · ${c.name}`]));
      sel.innerHTML = opts.length ? opts.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("") : `<option value="">Finish a level first</option>`;
      if (keep && opts.some(o => o[0] === keep)) sel.value = keep;
      renderLevelBoard();
    } else renderStats();
  }
  function renderLevelBoard() {
    const b = Store.board($("sLevel").value);
    $("sLevelBoard").innerHTML = !b.length ? `<p class="sub">Nobody has beaten this one yet.</p>` : `<table class="board"><tr><th>#</th><th>PLAYER</th><th>NET WPM</th><th>WPM</th><th>ACCURACY</th><th>STARS</th><th>DATE</th></tr>` +
      b.map((e, i) => `<tr class="${e.name === D().current ? "me" : ""}"><td class="rk">${i + 1}</td><td>${esc(e.name)}</td><td><b>${e.net}</b></td><td>${e.wpm}</td><td>${e.acc}%</td><td>${starHtml(e.stars)}</td><td>${new Date(e.date).toLocaleDateString()}</td></tr>`).join("") + "</table>";
  }
  $("sLevel").addEventListener("change", renderLevelBoard);

  // ---------- my stats: key heat map, speed chart ----------
  function renderStats() {
    const p = Store.player(), h = p.history, wins = h.filter(x => x.s > 0);
    const rows = ["1234567890-", "qwertyuiop", "asdfghjkl;'", "zxcvbnm,./"];
    const heat = rows.map(r => `<div class="hr2">${[...r].map(c => { const k = p.keys[c]; if (!k || k[0] + k[1] < 5) return `<div class="hk" style="background:#3a332b;color:#8a806c">${esc(c)}</div>`;
      const miss = k[1] / (k[0] + k[1]), t = Math.min(1, miss / 0.12); const col = `rgb(${Math.round(90 + 165 * t)},${Math.round(200 - 140 * t)},${Math.round(90 - 40 * t)})`;
      return `<div class="hk" style="background:${col}" title="${esc(c)}: ${(miss * 100).toFixed(1)}% missed, ${Math.round(k[2] / Math.max(1, k[0]))} ms avg">${esc(c)}</div>`; }).join("")}</div>`).join("");
    const weak = Store.weakKeys(p, 6);
    $("tab-stats").innerHTML = `<div class="panel2"><div class="bigstats"><div><b>★ ${Store.totalStars(p)}</b><span>TOTAL STARS</span></div><div><b>${Store.cleared(p)}</b><span>LEVELS CLEARED</span></div>
      <div><b>${Math.max(0, ...wins.map(x => x.wpm))}</b><span>BEST WPM</span></div><div><b>${avg(h.slice(-20).map(x => x.wpm))}</b><span>AVG WPM (LAST 20)</span></div>
      <div><b>${avg(h.slice(-20).map(x => x.acc))}%</b><span>AVG ACCURACY</span></div><div><b>${h.length}</b><span>RUNS</span></div></div></div>
      <div class="statgrid" style="margin-top:18px"><div class="panel2"><h3>Keys you miss (green = clean, red = often missed)</h3><div class="heat">${heat}</div>
      <p class="sub">${weak ? `Weakest keys: <b>${weak.split("").join(" ")}</b>. "Problem Keys" lessons are built from these.` : "Play a few levels to see your weak keys."}</p></div>
      <div class="panel2"><h3>Speed over your last 100 runs</h3><canvas id="chart" width="480" height="220"></canvas></div></div>`;
    $("tab-stats").insertAdjacentHTML("beforeend", `<div class="panel2" style="margin-top:18px"><h3>Badges · ${Badges.count(p)} of ${Badges.total}</h3>${Badges.html(p)}</div>`);
    drawChart($("chart"), h.slice(-100));
  }
  function drawChart(cv, h) {
    const g = cv.getContext("2d"), W = cv.width, H = cv.height; g.clearRect(0, 0, W, H);
    g.strokeStyle = "#3e3226"; g.fillStyle = "#8a806c"; g.font = "11px sans-serif";
    const max = Math.max(20, ...h.map(x => x.wpm)) * 1.1;
    for (let i = 0; i <= 4; i++) { const y = H - 20 - (H - 30) * i / 4; g.beginPath(); g.moveTo(30, y); g.lineTo(W, y); g.stroke(); g.fillText(Math.round(max * i / 4), 2, y + 4); }
    if (h.length < 2) { g.fillText("Play a few levels to fill this in.", 120, H / 2); return; }
    const X = (i) => 30 + (W - 40) * i / (h.length - 1), Y = (v) => H - 20 - (H - 30) * v / max;
    g.strokeStyle = "#e08a3a"; g.lineWidth = 2; g.beginPath(); h.forEach((x, i) => i ? g.lineTo(X(i), Y(x.wpm)) : g.moveTo(X(i), Y(x.wpm))); g.stroke();
    h.forEach((x, i) => { g.fillStyle = x.s > 0 ? "#ffd36a" : "#b2240e"; g.beginPath(); g.arc(X(i), Y(x.wpm), 3, 0, 7); g.fill(); });
  }

  // first launch from the test hooks
  if (App.Q.get("screen")) App.show(App.Q.get("screen"));
  if (App.Q.get("tab")) openTab(App.Q.get("tab"));
  if (App.Q.get("edit")) setTimeout(() => { App.show("custom"); openEditor(null); }, 2500);
  return { renderCustom, renderBoards, openEditor };
})();
