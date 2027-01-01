// Dorm side game: Rock-Paper-Scissors Minus One (가위바위보 하나 빼기). Throw two hands, see theirs, keep one.
// Best of three against another player for a personal bonus.
const H = { rock: '✊', paper: '✋', scissors: '✌️' };
const KO = { rock: '바위 (bawi)', paper: '보 (bo)', scissors: '가위 (gawi)' };
const beats = (a, b) => (a === 'rock' && b === 'scissors') || (a === 'scissors' && b === 'paper') || (a === 'paper' && b === 'rock');
const pad = n => String(n).padStart(3, '0');

export async function play(E) {
  const foe = E.state.alive[Math.floor(Math.random() * E.state.alive.length)];
  if (foe === undefined) return;
  const STAKE = 10000000;
  let me = 0, them = 0;
  const box = (html) => E.panel(`<div class="card" style="max-width:640px">${html}</div>`);
  const btns = (opts) => new Promise(r => { document.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { E.AU.sfx.click(); r(b.dataset.a); }); if (E.Q.has('auto')) r(opts[Math.floor(Math.random() * opts.length)]); });
  box(`<h2>ROCK-PAPER-SCISSORS MINUS ONE</h2><p style="color:#ffd0a0">가위바위보 하나 빼기 · <i>“Rock-paper-scissors, take one away”</i></p>
    <p>Player ${pad(foe)} challenges you. You each throw <b>two</b> hands. After seeing theirs, you each take one away. Best of three wins <b style="color:#ffd65a">₩${STAKE.toLocaleString('en-US')}</b>.</p>
    <button class="btn big" data-a="go">PLAY</button><button class="btn alt" data-a="no">NO THANKS</button>`);
  if (await btns(['go']) === 'no') { E.closePanel(); return; }
  while (me < 2 && them < 2) {
    // pick two (different) hands
    const picks = [];
    for (let k = 0; k < 2; k++) {
      box(`<h2>ROUND ${me + them + 1} · YOU ${me} – ${them} THEM</h2><p>Choose your ${k ? 'second' : 'first'} hand:</p>
        <div class="choices">${Object.keys(H).filter(h => !picks.includes(h)).map(h => `<div class="choice" data-a="${h}" style="width:120px;height:130px;font-size:60px">${H[h]}</div>`).join('')}</div>`);
      picks.push(await btns(Object.keys(H).filter(h => !picks.includes(h))));
    }
    const all = Object.keys(H); const theirs = all.sort(() => Math.random() - 0.5).slice(0, 2);
    E.hud.sub('<span class="ko">가위바위보!</span> <span class="ro">(Gawi bawi bo!)</span><br>“Rock, paper, scissors!”', 2);
    E.AU.sfx.marble();
    box(`<h2>YOU: ${H[picks[0]]} ${H[picks[1]]} &nbsp; · &nbsp; THEM: ${H[theirs[0]]} ${H[theirs[1]]}</h2>
      <p class="small">하나 빼기! (hana ppaegi!) — “Take one away!”</p><p>Which hand do you keep?</p>
      <div class="choices">${picks.map(h => `<div class="choice" data-a="${h}" style="width:120px;height:130px;font-size:60px">${H[h]}</div>`).join('')}</div>`);
    E.hud.sub('<span class="ko">하나 빼기 일!</span> <span class="ro">(Hana ppaegi il!)</span><br>“Take one away!”', 2.5);
    const keep = await btns(picks);
    // they keep whichever does best against your two, with some guessing
    const score = h => picks.reduce((a, p) => a + (beats(h, p) ? 1 : beats(p, h) ? -1 : 0), 0);
    let tk = theirs.slice().sort((a, b) => score(b) - score(a))[0]; if (Math.random() < 0.4) tk = theirs[Math.floor(Math.random() * 2)];
    const res = beats(keep, tk) ? 'win' : beats(tk, keep) ? 'lose' : 'draw';
    if (res === 'win') { me++; E.AU.sfx.win(); } else if (res === 'lose') { them++; E.AU.sfx.lose(); } else E.AU.sfx.beep(false);
    box(`<h1 style="font-size:70px">${H[keep]} &nbsp;vs&nbsp; ${H[tk]}</h1><p>${KO[keep]} vs ${KO[tk]}</p><h2>${res === 'win' ? 'YOU WIN THE ROUND' : res === 'lose' ? 'THEY WIN THE ROUND' : 'DRAW'}</h2><button class="btn" data-a="ok">OK</button>`);
    await btns(['ok']);
  }
  const won = me > them;
  E.state.bonus = (E.state.bonus || 0) + (won ? STAKE : 0);
  box(`<h2>${won ? 'YOU WON' : 'YOU LOST'}</h2><p>${won ? `Player ${pad(foe)} pays you ₩${STAKE.toLocaleString('en-US')}.` : 'Better luck next time.'}</p><p class="small">Your side winnings: ₩${(E.state.bonus || 0).toLocaleString('en-US')}</p><button class="btn big" data-a="ok">BACK</button>`);
  await btns(['ok']);
  E.closePanel();
}
