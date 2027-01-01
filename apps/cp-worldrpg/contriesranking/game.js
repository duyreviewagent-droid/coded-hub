// ===== AUDIO ENGINE =====
let audioCtx = null;
let masterGain = null;
let musicEngine = null;
let musicOn = true;

function initAudio() {
    if (audioCtx) return;
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.7;
    masterGain.connect(audioCtx.destination);
}

function resumeAudio() {
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}

// ---- SFX helpers ----
function makeGain(vol, start, end, dur) {
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(vol, start);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, end), start + dur);
    g.connect(masterGain);
    return g;
}

function noiseBuffer(dur) {
    const buf = audioCtx.createBuffer(1, audioCtx.sampleRate * dur, audioCtx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
}

function playOsc(type, freq, startTime, dur, vol) {
    const osc = audioCtx.createOscillator();
    const g = makeGain(vol, startTime, 0.0001, dur);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    osc.connect(g);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.05);
}

function playNoise(startTime, dur, vol, lpFreq, hpFreq) {
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer(dur + 0.1);
    const g = makeGain(vol, startTime, 0.0001, dur);
    if (hpFreq) {
        const hp = audioCtx.createBiquadFilter();
        hp.type = 'highpass'; hp.frequency.value = hpFreq;
        src.connect(hp); hp.connect(g);
    } else if (lpFreq) {
        const lp = audioCtx.createBiquadFilter();
        lp.type = 'lowpass'; lp.frequency.value = lpFreq;
        src.connect(lp); lp.connect(g);
    } else {
        src.connect(g);
    }
    src.start(startTime);
    src.stop(startTime + dur + 0.1);
}

// ---- SFX ----
function sfxGroundAssault() {
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    // Rapid gunfire bursts
    for (let i = 0; i < 8; i++) {
        const bt = t + i * 0.07;
        playNoise(bt, 0.05, 0.5, null, 1500);
        playOsc('sawtooth', 120 + Math.random() * 60, bt, 0.04, 0.3);
    }
    // Explosion
    const et = t + 0.6;
    playNoise(et, 0.4, 0.8, 400);
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(80, et);
    osc.frequency.exponentialRampToValueAtTime(20, et + 0.4);
    g.gain.setValueAtTime(0.9, et);
    g.gain.exponentialRampToValueAtTime(0.0001, et + 0.5);
    osc.connect(g); g.connect(masterGain);
    osc.start(et); osc.stop(et + 0.55);
}

function sfxAirStrike() {
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    // Missile whistle descending
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1800, t);
    osc.frequency.exponentialRampToValueAtTime(180, t + 1.2);
    g.gain.setValueAtTime(0.3, t);
    g.gain.setValueAtTime(0.3, t + 1.0);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
    osc.connect(g); g.connect(masterGain);
    osc.start(t); osc.stop(t + 1.35);
    // Big explosion
    const et = t + 1.2;
    playNoise(et, 0.6, 1.0, 600);
    playOsc('sine', 60, et, 0.6, 1.0);
    playOsc('sine', 40, et + 0.05, 0.5, 0.8);
}

function sfxNavalAttack() {
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    // Cannon boom - deep rumble
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(70, t);
    osc.frequency.exponentialRampToValueAtTime(18, t + 0.8);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(1.2, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    osc.connect(g); g.connect(masterGain);
    osc.start(t); osc.stop(t + 0.95);
    // Water splash noise
    playNoise(t + 0.1, 0.5, 0.6, 1200);
    playNoise(t + 0.3, 0.3, 0.4, 800);
}

function sfxCyberAttack() {
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    // Glitchy electronic blips
    const freqs = [440, 880, 1760, 220, 1320, 660, 2640, 330, 1100, 550, 2200, 110];
    freqs.forEach((f, i) => {
        const bt = t + i * 0.04;
        playOsc('square', f, bt, 0.03, 0.2);
    });
    // Final electronic hum
    const ht = t + 0.5;
    playOsc('sawtooth', 55, ht, 0.3, 0.15);
    playNoise(ht, 0.2, 0.2, null, 3000);
}

function sfxEconomicSanctions() {
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    // Coins dropping
    const coinFreqs = [1200, 1400, 1100, 1600, 1300, 1050];
    coinFreqs.forEach((f, i) => {
        const bt = t + i * 0.12;
        playOsc('triangle', f, bt, 0.08, 0.4);
        playOsc('triangle', f * 1.5, bt + 0.01, 0.05, 0.2);
    });
    // Descending "market crash" tones
    const scale = [523, 494, 440, 415, 392, 349, 330, 294];
    scale.forEach((f, i) => {
        playOsc('sine', f, t + 0.7 + i * 0.1, 0.1, 0.2);
    });
}

function sfxNuclearStrike() {
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    // Building siren
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(80, t);
    osc.frequency.exponentialRampToValueAtTime(600, t + 1.5);
    g.gain.setValueAtTime(0.3, t);
    g.gain.setValueAtTime(0.5, t + 1.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.7);
    osc.connect(g); g.connect(masterGain);
    osc.start(t); osc.stop(t + 1.75);
    // MASSIVE explosion
    const et = t + 1.5;
    playNoise(et, 1.5, 1.5, 500);
    playOsc('sine', 30, et, 2.5, 1.5);
    playOsc('sine', 20, et + 0.1, 2.0, 1.2);
    playOsc('sine', 50, et + 0.05, 1.8, 1.0);
    // Radiation tick/hum
    const rt = et + 1.0;
    for (let i = 0; i < 5; i++) {
        playNoise(rt + i * 0.25, 0.05, 0.3, null, 4000);
    }
    playOsc('sine', 120, rt, 1.5, 0.1);
}

function sfxVictory() {
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    const notes = [261, 329, 392, 523, 659, 783];
    notes.forEach((f, i) => {
        const bt = t + i * 0.18;
        playOsc('square', f, bt, 0.25, 0.3);
        playOsc('sine', f, bt + 0.02, 0.25, 0.15);
    });
    // Final chord
    [523, 659, 783, 1046].forEach(f => playOsc('sine', f, t + 1.1, 0.8, 0.2));
}

function sfxDefeat() {
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    const notes = [392, 349, 330, 294, 261, 220, 196];
    notes.forEach((f, i) => {
        playOsc('sine', f, t + i * 0.25, 0.4, 0.25);
    });
    // Low final drone
    playOsc('sawtooth', 110, t + 1.8, 1.2, 0.1);
}

function sfxClick() {
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    playNoise(t, 0.04, 0.3, null, 2000);
}

function sfxHit() {
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    playNoise(t, 0.08, 0.4, 800);
    playOsc('sine', 180, t, 0.1, 0.3);
}

// ===== MUSIC ENGINE =====
class MusicEngine {
    constructor() {
        this.playing = false;
        this.gain = audioCtx.createGain();
        this.gain.gain.value = 0.18;
        this.gain.connect(masterGain);
        this.timeout = null;
        // D minor pentatonic melody notes (Hz) - military march feel
        this.BASS =   [73.4, 73.4, 87.3, 73.4, 65.4, 73.4, 87.3, 82.4]; // D2,D2,E2,D2,C2...
        this.MELODY = [
            [{ t:0, f:293.7,d:1 },{ t:1,f:329.6,d:0.5 },{ t:1.5,f:392,d:0.5 },{ t:2,f:440,d:1.5 }],
            [{ t:0, f:392,  d:0.5},{t:0.5,f:440,d:0.5 },{ t:1,f:523,d:1 },   { t:2,f:440,d:1.5 }],
            [{ t:0, f:349.2,d:1 },{ t:1,f:392, d:0.5 },{ t:1.5,f:329.6,d:0.5},{ t:2,f:293.7,d:2}],
            [{ t:0, f:261.6,d:0.5},{ t:0.5,f:293.7,d:0.5},{ t:1,f:349.2,d:1},{t:2,f:392,d:2}],
            [{ t:0, f:392,  d:0.5},{ t:0.5,f:349.2,d:0.5},{ t:1,f:293.7,d:1},{t:2,f:261.6,d:2}],
            [{ t:0, f:220,  d:1 },{ t:1,f:261.6,d:0.5},{ t:1.5,f:293.7,d:0.5},{ t:2,f:329.6,d:2}],
            [{ t:0, f:261.6,d:0.5},{ t:0.5,f:293.7,d:0.5},{ t:1,f:349.2,d:1},{t:2,f:392,d:2}],
            [{ t:0, f:293.7,d:0.5},{ t:0.5,f:349.2,d:0.5},{ t:1,f:392,d:1.5},{t:2.5,f:440,d:1.5}],
        ];
    }

    start() {
        this.playing = true;
        this._scheduleLoop(audioCtx.currentTime + 0.1);
    }

    _scheduleLoop(start) {
        if (!this.playing) return;
        const bpm = 112, beat = 60 / bpm, bar = beat * 4, bars = 8;
        const loopDur = bar * bars;

        for (let b = 0; b < bars; b++) {
            const bs = start + b * bar;
            this._bassDrum(bs); this._bassDrum(bs + beat * 2);
            this._snare(bs + beat); this._snare(bs + beat * 3);
            // Hi-hat 8ths
            for (let h = 0; h < 8; h++) this._hihat(bs + h * beat * 0.5, h % 2 === 0 ? 0.35 : 0.18);
            this._bass(bs, this.BASS[b], bar * 0.88);
            const mel = this.MELODY[b];
            mel.forEach(n => this._melody(bs + n.t * beat, n.f, n.d * beat * 0.85));
        }

        const msToNext = (start + loopDur - audioCtx.currentTime) * 1000 - 100;
        this.timeout = setTimeout(() => this._scheduleLoop(start + loopDur), Math.max(0, msToNext));
    }

    _bassDrum(t) {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(120, t);
        o.frequency.exponentialRampToValueAtTime(30, t + 0.22);
        g.gain.setValueAtTime(0.9, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
        o.connect(g); g.connect(this.gain);
        o.start(t); o.stop(t + 0.3);
    }

    _snare(t) {
        const src = audioCtx.createBufferSource();
        src.buffer = noiseBuffer(0.2);
        const hp = audioCtx.createBiquadFilter();
        hp.type = 'highpass'; hp.frequency.value = 1200;
        const g = audioCtx.createGain();
        g.gain.setValueAtTime(0.55, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
        src.connect(hp); hp.connect(g); g.connect(this.gain);
        src.start(t); src.stop(t + 0.22);
        // Snare tone
        const o = audioCtx.createOscillator();
        const og = audioCtx.createGain();
        o.type = 'triangle'; o.frequency.value = 220;
        og.gain.setValueAtTime(0.2, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
        o.connect(og); og.connect(this.gain);
        o.start(t); o.stop(t + 0.1);
    }

    _hihat(t, vol) {
        const src = audioCtx.createBufferSource();
        src.buffer = noiseBuffer(0.07);
        const hp = audioCtx.createBiquadFilter();
        hp.type = 'highpass'; hp.frequency.value = 8000;
        const g = audioCtx.createGain();
        g.gain.setValueAtTime(vol, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
        src.connect(hp); hp.connect(g); g.connect(this.gain);
        src.start(t); src.stop(t + 0.08);
    }

    _bass(t, freq, dur) {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = 'sawtooth'; o.frequency.value = freq;
        g.gain.setValueAtTime(0.35, t);
        g.gain.setValueAtTime(0.35, t + dur * 0.8);
        g.gain.linearRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(this.gain);
        o.start(t); o.stop(t + dur + 0.05);
    }

    _melody(t, freq, dur) {
        if (!freq) return;
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = 'square'; o.frequency.value = freq;
        g.gain.setValueAtTime(0.08, t);
        g.gain.setValueAtTime(0.08, t + dur * 0.7);
        g.gain.linearRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(this.gain);
        o.start(t); o.stop(t + dur + 0.01);
    }

    stop() {
        this.playing = false;
        if (this.timeout) clearTimeout(this.timeout);
        try { this.gain.gain.setValueAtTime(0, audioCtx.currentTime); } catch(e) {}
    }

    setVol(v) {
        if (audioCtx) this.gain.gain.setValueAtTime(v * 0.18, audioCtx.currentTime);
    }
}

// ===== GAME STATE =====
const GS = {
    player: null,    // { country, maxHP, currentHP, nuclearUsed, statuses }
    enemy:  null,
    turn: 1,
    busy: false,
    log: [],
    conquest: {
        defeated: [],    // array of { country, turns }
        totalTurns: 0,
        active: false
    }
};

// ===== DOM REFS =====
const $ = id => document.getElementById(id);
const screens = { select: $('select-screen'), battle: $('battle-screen'), result: $('result-screen') };

// ===== SCREEN MANAGEMENT =====
function showScreen(name) {
    Object.keys(screens).forEach(k => {
        screens[k].classList.toggle('hidden', k !== name);
        screens[k].classList.toggle('active', k === name);
    });
}

// ===== COUNTRY GRID =====
let selectedCountry = null;

function buildGrid() {
    const grid = $('country-grid');
    renderGrid(COUNTRIES);
    $('search-input').addEventListener('input', filterGrid);
    $('continent-filter').addEventListener('change', filterGrid);
}

function filterGrid() {
    const q = $('search-input').value.toLowerCase().trim();
    const cont = $('continent-filter').value;
    const filtered = COUNTRIES.filter(c =>
        (!q || c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)) &&
        (!cont || c.continent === cont)
    );
    renderGrid(filtered);
}

function renderGrid(list) {
    const grid = $('country-grid');
    grid.innerHTML = '';
    list.forEach(c => {
        const div = document.createElement('div');
        div.className = 'country-card' + (selectedCountry === c ? ' selected' : '');
        const pr = powerRating(c.stats);
        div.innerHTML = `<span class="flag">${c.flag}</span><span class="cname">${c.name}</span><span class="cpower">${tierLabel(pr)}</span>`;
        div.addEventListener('click', () => selectCountry(c, div));
        grid.appendChild(div);
    });
}

function selectCountry(country, el) {
    initAudio(); resumeAudio(); sfxClick();
    selectedCountry = country;
    document.querySelectorAll('.country-card').forEach(c => c.classList.remove('selected'));
    if (el) el.classList.add('selected');
    showSelectedPanel(country);
}

function showSelectedPanel(c) {
    const s = c.stats;
    const maxHP = calcMaxHP(s);
    const pr = powerRating(s);
    $('selected-info').innerHTML = `
        <div class="sel-flag">${c.flag}</div>
        <div class="sel-details">
            <h3>${c.name}</h3>
            <div class="sel-stats">
                <div class="sel-stat">HP <span>${maxHP}</span></div>
                <div class="sel-stat">Mil <span>${s.military}</span></div>
                <div class="sel-stat">Eco <span>${s.economy}</span></div>
                <div class="sel-stat">Air <span>${s.airForce}</span></div>
                <div class="sel-stat">Navy <span>${s.navy}</span></div>
                <div class="sel-stat">Cyber <span>${s.cyber}</span></div>
                ${s.nuclear > 0 ? `<div class="sel-stat">☢️ Nuke <span>${s.nuclear}</span></div>` : ''}
            </div>
        </div>`;
    $('selected-panel').classList.remove('hidden');
}

// ===== BATTLE INIT =====
function pickNextEnemy() {
    // Avoid player's own country and already-defeated countries this conquest run
    const skip = new Set([selectedCountry, ...GS.conquest.defeated.map(d => d.country)]);
    const pool = COUNTRIES.filter(c => !skip.has(c));
    // If all others defeated (legendary!), allow repeats but never player's own
    const finalPool = pool.length > 0 ? pool : COUNTRIES.filter(c => c !== selectedCountry);
    return finalPool[Math.floor(Math.random() * finalPool.length)];
}

function startBattle(continuing = false) {
    if (!selectedCountry) return;
    sfxClick();

    const enemy = pickNextEnemy();

    if (!continuing) {
        // Fresh campaign start
        GS.conquest = { defeated: [], totalTurns: 0, active: true };
        GS.player = {
            country: selectedCountry,
            maxHP: calcMaxHP(selectedCountry.stats),
            currentHP: calcMaxHP(selectedCountry.stats),
            nuclearUsed: false,
            statuses: []
        };
    } else {
        // Continuing conquest: heal 20% maxHP, clear statuses, recharge nuclear
        const healAmt = Math.floor(GS.player.maxHP * 0.20);
        const healed = Math.min(GS.player.maxHP, GS.player.currentHP + healAmt);
        GS.player.currentHP = healed;
        GS.player.nuclearUsed = false;
        GS.player.statuses = [];
    }

    GS.enemy = {
        country: enemy,
        maxHP: calcMaxHP(enemy.stats),
        currentHP: calcMaxHP(enemy.stats),
        nuclearUsed: false,
        statuses: []
    };
    GS.turn = 1;
    GS.busy = false;
    GS.log = [];

    // Setup battle UI
    $('player-flag').textContent = selectedCountry.flag;
    $('player-name').textContent = selectedCountry.name;
    $('enemy-flag').textContent = enemy.flag;
    $('enemy-name').textContent = enemy.name;

    renderStatPills('player-stats', selectedCountry.stats);
    renderStatPills('enemy-stats', enemy.stats);

    updateHPBar('player', GS.player.currentHP, GS.player.maxHP);
    updateHPBar('enemy',  GS.enemy.currentHP,  GS.enemy.maxHP);

    // Nuclear button
    const nukBtn = $('nuclear-btn');
    if (selectedCountry.stats.nuclear > 0) nukBtn.classList.remove('hidden');
    else nukBtn.classList.add('hidden');

    $('battle-log').innerHTML = '';
    $('explosion-zone').innerHTML = '';
    $('battle-status').textContent = 'Choose your attack!';
    $('turn-display').textContent = `TURN ${GS.turn}`;
    $('player-status').textContent = '';
    $('enemy-status').textContent = '';

    updateConquestBar();

    const streak = GS.conquest.defeated.length;
    if (continuing) {
        const healAmt = Math.floor(GS.player.maxHP * 0.20);
        addLog(`⚕️ Field medics restore ${healAmt} HP. Now: ${GS.player.currentHP}/${GS.player.maxHP}`, 'log-info');
        addLog(`🏆 Conquest #${streak + 1}: ${selectedCountry.name} vs ${enemy.name}!`, 'log-info');
    } else {
        addLog(`⚔️ ${selectedCountry.name} vs ${enemy.name} — Battle begins!`, 'log-info');
        addLog(`🌍 Your HP: ${GS.player.maxHP} | Enemy HP: ${GS.enemy.maxHP}`, 'log-info');
    }

    showScreen('battle');
    if (musicOn) startMusic();
}

function continueConquest() {
    startBattle(true);
}

function updateConquestBar() {
    const bar = $('conquest-bar');
    const n = GS.conquest.defeated.length;
    if (n === 0) {
        bar.classList.add('hidden');
    } else {
        bar.classList.remove('hidden');
        bar.textContent = `🏆 ${n} conquered`;
    }
}

function renderStatPills(id, stats) {
    $(id).innerHTML = `
        <span class="stat-pill">🪖 <b>${stats.military}</b></span>
        <span class="stat-pill">💰 <b>${stats.economy}</b></span>
        <span class="stat-pill">✈️ <b>${stats.airForce}</b></span>
        <span class="stat-pill">⚓ <b>${stats.navy}</b></span>
        <span class="stat-pill">💻 <b>${stats.cyber}</b></span>
        ${stats.nuclear > 0 ? `<span class="stat-pill">☢️ <b>${stats.nuclear}</b></span>` : ''}
    `;
}

// ===== DAMAGE CALCULATION =====
const ATTACK_CONFIG = {
    ground:   { stat: 'military',  icon: '💥', emoji: '🪖💥', label: 'Ground Assault',   sfx: sfxGroundAssault },
    air:      { stat: 'airForce',  icon: '✈️', emoji: '✈️💥', label: 'Air Strike',        sfx: sfxAirStrike    },
    naval:    { stat: 'navy',      icon: '⚓', emoji: '⚓💥', label: 'Naval Bombardment', sfx: sfxNavalAttack   },
    cyber:    { stat: 'cyber',     icon: '💻', emoji: '💻⚡', label: 'Cyber Attack',       sfx: sfxCyberAttack  },
    economic: { stat: 'economy',   icon: '💰', emoji: '📉💸', label: 'Economic Sanctions', sfx: sfxEconomicSanctions },
    nuclear:  { stat: 'nuclear',   icon: '☢️', emoji: '☢️🔥', label: 'Nuclear Strike',    sfx: sfxNuclearStrike }
};

function calcDamage(attackerObj, attackType, defenderObj) {
    const as = attackerObj.country.stats;
    const ds = defenderObj.country.stats;
    const maxHP = attackerObj.maxHP;

    if (attackType === 'nuclear') {
        if (as.nuclear === 0 || attackerObj.nuclearUsed) return 0;
        // Nuclear: 45-65% of enemy max HP
        return Math.floor(defenderObj.maxHP * (0.45 + Math.random() * 0.20));
    }

    const cfg = ATTACK_CONFIG[attackType];
    const attackStat = as[cfg.stat];
    const defenseStat = ds[cfg.stat];

    // Base damage: attacker stat scaled, reduced by defender
    let base = attackStat * 0.28 + 12;
    // Defense reduction (max 40% reduction)
    const defReduction = Math.min(0.4, defenseStat * 0.003);
    base *= (1 - defReduction);
    // Random factor ±22%
    base *= (0.78 + Math.random() * 0.44);

    // Clamp: min = 2% attacker maxHP, max = 38% defender maxHP
    const minDmg = Math.max(8, maxHP * 0.02);
    const maxDmg = defenderObj.maxHP * 0.38;
    return Math.floor(Math.max(minDmg, Math.min(maxDmg, base)));
}

// Status effects on damage
function applyStatusMods(attackerObj, damage) {
    let d = damage;
    // Guerrilla bonus: if attacker at <25% HP, ground attacks +20%
    if (attackerObj.currentHP < attackerObj.maxHP * 0.25) d *= 1.2;
    // Sanctioned: if attacker has economic sanction status
    if (attackerObj.statuses.includes('sanctioned')) d *= 0.8;
    return Math.floor(d);
}

// ===== PLAYER ATTACK =====
function playerAttack(type) {
    if (GS.busy) return;
    if (type === 'nuclear' && (GS.player.country.stats.nuclear === 0 || GS.player.nuclearUsed)) return;

    GS.busy = true;
    disableAttackButtons(true);
    resumeAudio();

    // Play SFX
    ATTACK_CONFIG[type].sfx();

    if (type === 'nuclear') {
        GS.player.nuclearUsed = true;
        triggerNukeFlash();
    }

    const dmg = applyStatusMods(GS.player, calcDamage(GS.player, type, GS.enemy));
    const cfg = ATTACK_CONFIG[type];

    // Animate
    showExplosion(cfg.emoji, false);
    setTimeout(() => shakeEl($('enemy-side')), 200);
    setTimeout(() => flashEl($('enemy-side')), 200);

    GS.enemy.currentHP = Math.max(0, GS.enemy.currentHP - dmg);
    updateHPBar('enemy', GS.enemy.currentHP, GS.enemy.maxHP);

    addLog(`${GS.player.country.flag} ${cfg.label}: ${GS.enemy.country.flag} ${GS.enemy.country.name} takes <b>${dmg}</b> damage!`, 'log-player');

    // Apply status effects
    if (type === 'economic') GS.enemy.statuses.push('sanctioned');
    if (type === 'cyber') GS.enemy.statuses.push('disrupted');
    updateStatusDisplay();

    $('battle-status').textContent = `${cfg.label}! −${dmg} HP`;

    setTimeout(() => {
        if (checkBattleEnd()) return;
        enemyTurn();
    }, type === 'nuclear' ? 2000 : 900);
}

// ===== ENEMY AI =====
function pickEnemyAttack() {
    const s = GS.enemy.country.stats;

    // Nuclear desperation
    if (s.nuclear > 0 && !GS.enemy.nuclearUsed && GS.enemy.currentHP < GS.enemy.maxHP * 0.28 && Math.random() < 0.65) {
        return 'nuclear';
    }

    // Weighted selection by stats
    const attacks = [
        { type: 'ground',   weight: s.military  },
        { type: 'air',      weight: s.airForce   },
        { type: 'naval',    weight: s.navy        },
        { type: 'cyber',    weight: s.cyber       },
        { type: 'economic', weight: s.economy     },
    ];

    // Remove disrupted attacks
    const available = attacks.filter(a => {
        if (GS.enemy.statuses.includes('disrupted') && a.type === 'cyber') return false;
        return true;
    });

    const total = available.reduce((sum, a) => sum + a.weight, 0);
    let rand = Math.random() * total;
    for (const a of available) {
        rand -= a.weight;
        if (rand <= 0) return a.type;
    }
    return 'ground';
}

function enemyTurn() {
    // Brief pause before enemy attacks
    setTimeout(() => {
        const type = pickEnemyAttack();
        const cfg = ATTACK_CONFIG[type];

        if (type === 'nuclear') {
            GS.enemy.nuclearUsed = true;
            triggerNukeFlash();
            ATTACK_CONFIG.nuclear.sfx();
        } else {
            cfg.sfx();
        }

        const dmg = applyStatusMods(GS.enemy, calcDamage(GS.enemy, type, GS.player));

        showExplosion(cfg.emoji, true);
        setTimeout(() => shakeEl($('player-side')), 200);
        setTimeout(() => flashEl($('player-side')), 200);

        GS.player.currentHP = Math.max(0, GS.player.currentHP - dmg);
        updateHPBar('player', GS.player.currentHP, GS.player.maxHP);

        addLog(`${GS.enemy.country.flag} ${cfg.label}: ${GS.player.country.flag} ${GS.player.country.name} takes <b>${dmg}</b> damage!`, 'log-enemy');

        if (type === 'economic') GS.player.statuses.push('sanctioned');
        if (type === 'cyber') GS.player.statuses.push('disrupted');
        updateStatusDisplay();

        // Clear old statuses (only keep 1 of each)
        GS.player.statuses = [...new Set(GS.player.statuses)].slice(0, 2);
        GS.enemy.statuses  = [...new Set(GS.enemy.statuses)].slice(0, 2);

        GS.turn++;
        $('turn-display').textContent = `TURN ${GS.turn}`;

        setTimeout(() => {
            if (!checkBattleEnd()) {
                $('battle-status').textContent = 'Choose your attack!';
                disableAttackButtons(false);
                // Hide nuclear if used
                if (GS.player.nuclearUsed) $('nuclear-btn').classList.add('hidden');
                GS.busy = false;
            }
        }, type === 'nuclear' ? 2000 : 700);
    }, 600);
}

// ===== BATTLE END CHECK =====
function checkBattleEnd() {
    if (GS.enemy.currentHP <= 0) {
        setTimeout(() => endBattle(true), 600);
        return true;
    }
    if (GS.player.currentHP <= 0) {
        setTimeout(() => endBattle(false), 600);
        return true;
    }
    return false;
}

function endBattle(playerWon) {
    stopMusic();
    if (playerWon) sfxVictory(); else sfxDefeat();
    disableAttackButtons(true);

    const thisTurns = GS.turn - 1;

    if (playerWon) {
        GS.conquest.defeated.push({ country: GS.enemy.country, turns: thisTurns });
    }
    GS.conquest.totalTurns += thisTurns;

    const streak = GS.conquest.defeated.length;
    const conqueredList = GS.conquest.defeated.map(d => `${d.country.flag} ${d.country.name}`).join(' → ');
    const totalBeforeThis = streak - (playerWon ? 1 : 0); // for defeat message

    const logMsg = playerWon
        ? `🏆 ${GS.player.country.flag} ${GS.player.country.name} wins! Conquest: ${streak} nation${streak !== 1 ? 's' : ''} defeated.`
        : `💀 ${GS.enemy.country.flag} ${GS.enemy.country.name} wins! Your conquest ends at ${totalBeforeThis} nation${totalBeforeThis !== 1 ? 's' : ''}.`;
    addLog(logMsg, 'log-victory');

    // Milestone messages
    if (playerWon && streak === 5)  addLog('🌟 UNSTOPPABLE — 5 countries conquered!', 'log-victory');
    if (playerWon && streak === 10) addLog('👑 WORLD DOMINATOR — 10 countries conquered!', 'log-victory');
    if (playerWon && streak === 20) addLog('🌍 SUPREME RULER — 20 countries conquered!', 'log-victory');
    if (playerWon && streak >= COUNTRIES.length - 1) addLog('☄️ GLOBAL CONQUEST COMPLETE — You rule the world!', 'log-victory');

    // Build result screen
    $('result-flag').textContent = playerWon ? GS.player.country.flag : GS.enemy.country.flag;

    if (playerWon) {
        $('result-title').textContent = streak >= 10 ? '👑 DOMINATION!' : 'VICTORY!';
        $('result-title').className = 'result-title victory';
        $('result-subtitle').textContent = `${GS.player.country.name} crushes ${GS.enemy.country.name}! ${streak} nation${streak !== 1 ? 's' : ''} conquered total.`;
    } else {
        $('result-title').textContent = totalBeforeThis > 0 ? `CONQUEST ENDED` : 'DEFEAT!';
        $('result-title').className = 'result-title defeat';
        $('result-subtitle').textContent = totalBeforeThis > 0
            ? `Stopped by ${GS.enemy.country.name} after conquering ${totalBeforeThis} nation${totalBeforeThis !== 1 ? 's' : ''}`
            : `${GS.enemy.country.name} defeats ${GS.player.country.name}!`;
    }

    const hpInfo = playerWon ? `${GS.player.currentHP} / ${GS.player.maxHP}` : `0 / ${GS.player.maxHP}`;
    $('result-recap').innerHTML = `
        <b>This battle turns:</b> ${thisTurns}<br>
        <b>Your HP remaining:</b> ${hpInfo}<br>
        <b>Total turns fought:</b> ${GS.conquest.totalTurns}<br>
        <b>Conquest chain (${streak}):</b> ${conqueredList || '—'}<br>
        <b>Nuclear used this battle:</b> ${GS.player.nuclearUsed ? '☢️ Yes' : 'No'}
    `;

    // Next enemy button: only when player won and there are more countries
    const nextBtn = $('next-enemy-btn');
    if (playerWon) {
        const healAmt = Math.floor(GS.player.maxHP * 0.20);
        nextBtn.textContent = `⚔️ NEXT ENEMY (+${healAmt} HP heal)`;
        nextBtn.classList.remove('hidden');
    } else {
        nextBtn.classList.add('hidden');
    }

    setTimeout(() => showScreen('result'), 800);
}

// ===== UI HELPERS =====
function updateHPBar(side, current, max) {
    const pct = Math.max(0, (current / max) * 100);
    const bar = $(`${side}-hp-bar`);
    const txt = $(`${side}-hp-text`);
    bar.style.width = pct + '%';
    txt.textContent = `${current} / ${max}`;
    bar.classList.remove('hp-yellow', 'hp-red');
    if (pct < 30) bar.classList.add('hp-red');
    else if (pct < 60) bar.classList.add('hp-yellow');
}

function addLog(msg, cls) {
    const log = $('battle-log');
    const div = document.createElement('div');
    div.className = cls; div.innerHTML = msg;
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
}

function showExplosion(emoji, fromEnemy) {
    const zone = $('explosion-zone');
    zone.innerHTML = '';
    const span = document.createElement('span');
    span.className = 'explosion-emoji';
    span.textContent = emoji;
    span.style.fontSize = '3rem';
    zone.appendChild(span);
    setTimeout(() => span.remove(), 1200);
}

function shakeEl(el) { el.classList.add('shake'); setTimeout(() => el.classList.remove('shake'), 500); }
function flashEl(el) { el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 400); }

function disableAttackButtons(disabled) {
    $('attack-row').querySelectorAll('.atk-btn').forEach(b => b.disabled = disabled);
}

function updateStatusDisplay() {
    const fmtStatus = statuses => statuses.map(s => ({
        sanctioned: '📉 Sanctioned', disrupted: '⚡ Disrupted'
    }[s] || s)).join(' ');
    $('player-status').textContent = fmtStatus(GS.player.statuses);
    $('enemy-status').textContent  = fmtStatus(GS.enemy.statuses);
}

function triggerNukeFlash() {
    const f = $('nuke-flash');
    f.classList.remove('hidden');
    setTimeout(() => f.classList.add('hidden'), 1500);
}

// ===== MUSIC =====
function startMusic() {
    initAudio(); resumeAudio();
    if (musicEngine) musicEngine.stop();
    musicEngine = new MusicEngine();
    musicEngine.start();
}

function stopMusic() {
    if (musicEngine) { musicEngine.stop(); musicEngine = null; }
}

function toggleMusic() {
    musicOn = !musicOn;
    $('music-btn').textContent = musicOn ? '🔊 Music' : '🔇 Music';
    if (musicOn) startMusic();
    else stopMusic();
}

// ===== INIT =====
document.addEventListener('DOMContentLoaded', () => {
    buildGrid();

    $('battle-btn').addEventListener('click', startBattle);

    // Attack buttons
    $('attack-row').querySelectorAll('.atk-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            if (!GS.busy) playerAttack(btn.dataset.attack);
        });
    });

    $('music-btn').addEventListener('click', toggleMusic);

    $('back-btn').addEventListener('click', () => {
        stopMusic();
        GS.conquest = { defeated: [], totalTurns: 0, active: false };
        showScreen('select');
        disableAttackButtons(false);
        GS.busy = false;
    });

    $('next-enemy-btn').addEventListener('click', () => {
        sfxClick();
        continueConquest();
    });

    $('rematch-btn').addEventListener('click', () => {
        // Fresh conquest restart with same country
        startBattle(false);
    });

    $('new-country-btn').addEventListener('click', () => {
        selectedCountry = null;
        $('selected-panel').classList.add('hidden');
        document.querySelectorAll('.country-card').forEach(c => c.classList.remove('selected'));
        $('search-input').value = '';
        $('continent-filter').value = '';
        renderGrid(COUNTRIES);
        showScreen('select');
    });

    // First user interaction = init audio
    document.addEventListener('click', () => { initAudio(); resumeAudio(); }, { once: true });
});
