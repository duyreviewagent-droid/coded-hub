'use strict';
// Title screen, ending screen, boot.
Scenes.title = {
  enter() {
    S = null; showClock(false); showMood(false);
    const t = el('div', { class: 'title' });
    const cv = el('canvas', { width: 1280, height: 720, style: { position: 'absolute', inset: '0' } });
    t.append(cv);
    const c = cv.getContext('2d');
    const draw = () => {
      const P = Paint;
      c.fillStyle = '#0b0a10'; c.fillRect(0, 0, 1280, 720);
      // a dark bedroom lit only by a monitor
      c.fillStyle = P.rad(c, 640, 330, 20, 700, [[0, '#2a3450'], [0.5, '#141622'], [1, '#07070b']]); c.fillRect(0, 0, 1280, 720);
      P.wood(c, 0, 560, 1280, 160, '#3a2a1e', '#1e140c', false, 5);
      c.fillStyle = P.lin(c, 0, 560, 0, 720, [[0, 'rgba(0,0,0,.2)'], [1, 'rgba(0,0,0,.8)']]); c.fillRect(0, 560, 1280, 160);
      c.fillStyle = '#050508'; P.rr(c, 420, 250, 440, 260, 8); c.fill();
      const fl = 0.85 + Math.sin(G.time * 3) * 0.03 + (Math.random() < 0.02 ? -0.1 : 0);
      c.fillStyle = P.lin(c, 430, 260, 850, 500, [[0, `rgba(80,130,255,${fl})`], [1, `rgba(30,60,160,${fl})`]]); c.fillRect(430, 260, 420, 240);
      c.fillStyle = '#111'; c.fillRect(620, 510, 40, 50); c.fillRect(560, 556, 160, 8);
      P.glow(c, 640, 380, 420, 'rgba(70,110,255,0.25)');
      // the silhouette of you in a chair
      c.fillStyle = '#040406'; c.beginPath(); c.ellipse(640, 560, 120, 150, 0, Math.PI, 0); c.fill(); c.beginPath(); c.arc(640, 420, 58, 0, 7); c.fill();
      // hallway light under the door on the right
      c.fillStyle = P.lin(c, 1100, 0, 1280, 0, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0)']]);
      c.fillStyle = '#16141a'; c.fillRect(1090, 150, 170, 410);
      c.fillStyle = `rgba(255,200,120,${0.5 + Math.sin(G.time * 0.7) * 0.15})`; c.fillRect(1090, 556, 170, 4);
      P.vignette(c, 1280, 720, 0.7); P.grain(c, 0, 0, 1280, 720, 0.06, (Math.random() * 5 | 0) + 1);
    };
    onUpdate(draw);
    const box = el('div', { style: { position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', marginTop: '-40px' } });
    box.append(el('h1', { text: 'smiualter-phone' }), el('div', { class: 'tag', text: 'It\'s 3:30. Mom gets home at 3:35. The dishes are still in the sink.' }));
    const sv = loadSave();
    if (sv) box.append(el('button', { class: 'tbtn', text: '▶  Continue', onclick: () => { AudioX.init(); S = sv; resume(); } }));
    box.append(el('button', { class: 'tbtn', text: sv ? 'New game' : '▶  Play', onclick: () => { AudioX.init(); clearSave(); S = newSave(); go('pc'); } }));
    if (Settings.reachedMom && Settings.momCheckpoint) box.append(el('button', { class: 'tbtn', text: '⏩  Skip to "I\'m home!"', onclick: () => { AudioX.init(); S = JSON.parse(JSON.stringify(Settings.momCheckpoint)); S.path = null; go('pc'); } }));
    const got = endingsGot(); const n = Object.keys(ENDINGS).filter(k => got[k]).length;
    const row = el('div', { class: 'trow' });
    row.append(el('button', { class: 'tbtn small', text: `🏆 Endings ${n}/${Object.keys(ENDINGS).length}`, onclick: () => showEndings(t) }));
    const snd = el('button', { class: 'tbtn small', text: 'Sound: ' + (Settings.sound ? 'on' : 'off'), onclick: () => { Settings.sound = !Settings.sound; saveSettings(); AudioX.applyVolume(); snd.textContent = 'Sound: ' + (Settings.sound ? 'on' : 'off'); } });
    const vo = el('button', { class: 'tbtn small', text: 'Voices: ' + (Settings.voice ? 'on' : 'off'), onclick: () => { Settings.voice = !Settings.voice; saveSettings(); vo.textContent = 'Voices: ' + (Settings.voice ? 'on' : 'off'); } });
    row.append(snd, vo); box.append(row);
    t.append(box, el('div', { class: 'tfoot', style: { position: 'absolute' }, text: 'Esc = pause · saves automatically every 30 seconds · each path is about 30 minutes' }));
    $('#scene').append(t);
  },
};
function showEndings(t) {
  const got = endingsGot();
  const ov = el('div', { style: { position: 'absolute', inset: '0', background: '#000e', zIndex: 5, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '14px' } });
  ov.append(el('h2', { text: 'Endings', style: { fontSize: '36px', margin: 0 } }));
  const list = el('div', { class: 'endlist' });
  for (const k in ENDINGS) { const e = ENDINGS[k]; list.append(el('div', { class: 'endcard' + (got[k] ? ' got' : '') }, el('b', { text: got[k] ? e.name : '???' }), `${e.path} path`, el('br'), got[k] ? e.desc : 'Not found yet.')); }
  ov.append(list, el('button', { class: 'tbtn small', text: 'Back', onclick: () => ov.remove() }));
  t.append(ov);
}
function resume() {
  if (S.phase === 'pc' || !S.path) { go('pc'); return; }
  go(S.path === 'respond' ? 'respond' : S.path === 'hide' ? 'hide' : 'phonepath', { resume: true });
}

// Shared ending screen. opts: {id, title?, text, stats: [[label, value]]}
Scenes.ending = {
  enter(o) {
    S.phase = 'ending'; showClock(false); showMood(false);
    const isNew = unlockEnding(o.id);
    clearSave();
    const E = ENDINGS[o.id];
    const d = el('div', { class: 'ending' });
    d.append(el('div', { class: 'etag', text: (isNew ? 'NEW ENDING · ' : 'ENDING · ') + E.path.toUpperCase() + ' PATH' }), el('h1', { text: E.name }));
    for (const p of (o.text || E.desc).split('\n')) d.append(el('p', { text: p }));
    const stats = el('div', { class: 'stats' });
    const tot = S.pcTime + S.pathTime;
    const base = [['Time played', fmtTime(tot)], ['Finished at', gameClockStr()]];
    for (const [l, v] of base.concat(o.stats || [])) stats.append(el('div', { class: 'stat' }, el('b', { text: String(v) }), l));
    d.append(stats);
    const got = endingsGot(); const n = Object.keys(ENDINGS).filter(k => got[k]).length;
    d.append(el('div', { style: { color: '#aaa' }, text: `${n} / ${Object.keys(ENDINGS).length} endings found` }));
    const row = el('div', { class: 'trow' });
    if (Settings.momCheckpoint) row.append(el('button', { class: 'tbtn', style: { width: '320px' }, text: '⏩ Try another choice', onclick: () => { S = JSON.parse(JSON.stringify(Settings.momCheckpoint)); S.path = null; go('pc'); } }));
    row.append(el('button', { class: 'tbtn', style: { width: '240px' }, text: 'Title screen', onclick: () => go('title') }));
    d.append(row);
    $('#scene').append(d);
    sfx('win');
  },
};

// ?scene=respond|hide|phone&chapter=N jumps straight in for testing
(function boot() {
  const sc = URLP.get('scene');
  if (sc) {
    S = newSave(); S.pcTime = MOM_ARRIVES; S.path = sc === 'phone' ? 'phone' : sc; S.chapter = +URLP.get('chapter') || 0; S.pathTime = +URLP.get('t') || 0;
    if (sc === 'pc') { S.path = null; S.pathTime = 0; S.pcTime = +URLP.get('t') || 0; go('pc'); return; }
    go(sc === 'phone' ? 'phonepath' : sc, { resume: true });
    return;
  }
  go('title');
})();
