// ===== GAME MANAGER =====
const G = {
    inGame: false,
    player: null,
    map: null,
    enemies: [],
    projectiles: [],
    particles: [],
    effects: [],
    killStreak: 0,
    streakTimer: 0,
    currentArea: 'land',
    currentMapType: 'home',
    landControl: { land:0, sea:0, air:0, lightning:0 },
    totalKills: 0,
    deathCount: 0,
    earthPct: 0.001,       // 0.001% → goal is 100%
    selectedCountry: null,
    earthVictoryShown: false,

    // ===== INIT =====
    init() {
        Input.init();
        buildTitleScreen();
        requestAnimationFrame(gameLoop);
    },

    // ===== START GAME =====
    start(country, fromSave) {
        this.selectedCountry = country;
        this.player = new Player(country);
        this.earthVictoryShown = false;
        if (fromSave) {
            applySave(fromSave);
        } else {
            this.earthPct = 0.001;
            this.landControl = { land:0, sea:0, air:0, lightning:0 };
            this.totalKills  = 0;
            this.deathCount  = 0;
        }
        this.enterMap('home', 'home');
        showScreen('game');
        this.inGame = true;
        this.updateHUD();
        // Autosave every 30 seconds
        if (this._saveInterval) clearInterval(this._saveInterval);
        this._saveInterval = setInterval(() => { if (this.inGame) saveGame(); }, 30000);
    },

    // ===== CHANGE COUNTRY (keep progress) =====
    changeCountry(country) {
        if (!this.player) return;
        this.selectedCountry = country;
        this.player.country = country;
        this.player.recompute();
        this.player.hp = Math.min(this.player.hp, this.player.maxHP);
        // Reassign starting ability if slot 0 is still country-derived
        const newAbility = getCountryAbility(country);
        if (!this.player.abilities[0] || !this.player.owned.has(this.player.abilities[0])) {
            this.player.abilities[0] = newAbility;
        }
        this.player.owned.add(newAbility);
        addLog(`🏳️ Now representing ${country.flag} ${country.name}`);
        this.updateHUD();
    },

    // ===== MAP TRANSITION =====
    enterMap(areaId, mapTypeId) {
        this.currentArea    = areaId;
        this.currentMapType = mapTypeId;
        this.enemies        = [];
        this.projectiles    = [];
        this.effects        = [];
        this.particles      = [];

        if (areaId === 'home') {
            this.map = generateHomeMap();
        } else {
            const seed = Date.now();
            this.map = generateMap(areaId, mapTypeId, this.player.level, seed);
            const playerCode = this.selectedCountry ? this.selectedCountry.code : '';
            this.enemies = spawnEnemies(this.map, this.player.level, playerCode);
        }
        this.player.x = this.map.spawnX;
        this.player.y = this.map.spawnY;
        this.player.moving = false;
        cam.offsetX = 0; cam.offsetY = 0;
        cam.targetOffX = 0; cam.targetOffY = 0;
        this.updateHUD();
        addLog(`Entered: ${areaId === 'home' ? '🏡 Home' : AREAS[areaId].name} — ${MAP_TYPES[mapTypeId].name}`);
        saveGame();
    },

    // ===== MAIN TICK =====
    tick(dt) {
        if (!this.player || !this.map) return;
        handleWASD();
        updateCamera(this.player);

        // Player movement from click
        if (Input.consumeClick()) {
            this.player.moveTo(Input.clickX, Input.clickY);
            // On mobile, cam snaps back to player
            if (isMobile()) { cam.targetOffX = 0; cam.targetOffY = 0; }
        }

        this.player.update(dt, this.map);

        // Portal check
        if (isPortal(this.map, this.player.x, this.player.y)) {
            if (this.currentArea === 'home') {
                openWorldMap();
            } else {
                this.enterMap('home', 'home');
            }
            return;
        }

        // Cabin check (home map only)
        if (this.currentArea === 'home' && isCabin(this.map, this.player.x, this.player.y)) {
            // Near cabin — show tooltip handled in HUD
        }

        // Enemy updates + auto attack
        this.enemies.forEach(e => {
            if (e.dead) return;
            const attacks = e.update(dt, this.player, this.map);
            if (attacks) {
                const dmg = this.player.takeDamage(e.rollDamage());
                if (dmg > 0) {
                    this.spawnDmgNum(this.player.x, this.player.y - 20, `-${fmt(dmg)}`, '#ff4444');
                    if (!this.player.isAlive()) this.handleDeath();
                }
            }
        });

        // Player auto-attack: fire projectiles at ALL enemies in range
        if (this.player.attackTimer <= 0) {
            const rangeW = this.player.range * TILE_SIZE;
            const px = this.player.x, py = this.player.y;
            const inRange = this.enemies.filter(e =>
                !e.dead && Math.hypot(e.x - px, e.y - py) < rangeW
            );
            if (inRange.length > 0) {
                this.player.attackTimer = this.player.attackCooldown;
                // Face nearest
                const nearest = inRange[0];
                this.player.dir = Math.atan2(nearest.y - py, nearest.x - px);
                // Fire one projectile at each enemy in range
                inRange.forEach(e => {
                    const dmg = this.player.rollDamage();
                    this.projectiles.push(new Projectile(px, py, e.x, e.y, 9, '#88ccff', dmg, true, 6, 0));
                });
            }
        }

        // Projectiles
        this.projectiles = this.projectiles.filter(p => {
            p.update(this.map);
            if (!p.alive) return false;
            // Collision
            if (p.player) {
                const hit = this.enemies.find(e => !e.dead && Math.hypot(e.x - p.x, e.y - p.y) < e.radius + p.radius);
                if (hit) {
                    const dmg = hit.takeDamage(p.damage);
                    this.spawnDmgNum(hit.x, hit.y - 20, fmt(dmg), '#ff9900');
                    if (p.freeze) { hit.frozen = true; hit.frozenTimer = p.freeze; }
                    if (hit.dead) this.killEnemy(hit);
                    return false;
                }
            }
            return true;
        });

        // Effects & particles
        this.effects = this.effects.filter(e => { e.update(dt); return e.alive; });
        this.particles = this.particles.filter(p => { p.update(dt); return p.alive; });

        // Kill streak decay
        if (this.streakTimer > 0) { this.streakTimer -= dt; if (this.streakTimer <= 0) { this.killStreak = 0; this.updateStreakUI(); } }

        // Clean up dead enemies
        this.enemies = this.enemies.filter(e => !(e.dead && e.deathTimer > 600));

        // RENDER
        this.render();
        this.updateHUD();
    },

    // ===== RENDER =====
    render() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const bg = AREAS[this.currentArea] || AREAS.land;
        ctx.fillStyle = bg.bgColor;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        renderMap(this.map);
        this.effects.forEach(e => e.render(ctx, cam.x, cam.y));
        this.enemies.forEach(e => e.render(ctx, cam.x, cam.y));
        this.player.render(ctx, cam.x, cam.y);
        this.projectiles.forEach(p => p.render(ctx, cam.x, cam.y));
        this.particles.forEach(p => p.render(ctx, cam.x, cam.y));

        // Minimap
        this.renderMinimap();
    },

    renderMinimap() {
        const sz = 100, off = 10;
        const mx = canvas.width - sz - off, my = canvas.height - sz - off - 70;
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(mx, my, sz, sz);
        ctx.strokeStyle = '#333';
        ctx.lineWidth = 1;
        ctx.strokeRect(mx, my, sz, sz);

        const map = this.map;
        const scaleX = sz / (map.W * TILE_SIZE), scaleY = sz / (map.H * TILE_SIZE);
        const sampleStep = 3;
        for (let ty = 0; ty < map.H; ty += sampleStep) {
            for (let tx = 0; tx < map.W; tx += sampleStep) {
                const info = TILE_INFO[map.tiles[ty][tx]];
                ctx.fillStyle = info.c;
                ctx.fillRect(mx + tx * TILE_SIZE * scaleX, my + ty * TILE_SIZE * scaleY,
                    sampleStep * TILE_SIZE * scaleX + 1, sampleStep * TILE_SIZE * scaleY + 1);
            }
        }
        // Enemies on minimap
        this.enemies.forEach(e => {
            if (e.dead) return;
            ctx.fillStyle = '#ff4444';
            ctx.fillRect(mx + e.x * scaleX - 1, my + e.y * scaleY - 1, 2.5, 2.5);
        });
        // Player dot
        ctx.fillStyle = '#4488ff';
        ctx.beginPath();
        ctx.arc(mx + this.player.x * scaleX, my + this.player.y * scaleY, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    },

    // ===== COMBAT HELPERS =====
    getNearestEnemy(range) {
        let best = null, bestD = range;
        this.enemies.forEach(e => {
            if (e.dead) return;
            const d = Math.hypot(e.x - this.player.x, e.y - this.player.y);
            if (d < bestD) { bestD = d; best = e; }
        });
        return best;
    },

    spawnDmgNum(x, y, text, color) {
        this.particles.push(new DamageNumber(x, y - Math.random() * 10, text, color));
    },

    killEnemy(e) {
        this.totalKills++;
        this.killStreak++;
        this.streakTimer = 5000;

        // XP
        const leveled = this.player.gainXP(e.xpReward);
        leveled.forEach(lv => this.showLevelUp(lv));

        // Coins
        const mapMult = MAP_TYPES[this.currentMapType]?.coinMult || 1;
        const coins = this.player.gainCoins(Math.floor(e.coinReward * mapMult));
        this.spawnDmgNum(e.x, e.y - 30, `+${fmtC(coins)}💰`, '#ffcc00');
        this.spawnDmgNum(e.x, e.y - 45, `+${fmt(e.xpReward)}XP`, '#aa88ff');

        // Area land control
        if (this.currentArea !== 'home') {
            const gain = (e.level / Math.max(1, this.player.level)) * 0.15;
            this.landControl[this.currentArea] = Math.min(100,
                (this.landControl[this.currentArea] || 0) + gain);

            // Earth territory: each kill grows your global control
            const mapMult = MAP_TYPES[this.currentMapType]?.coinMult || 1;
            const earthGain = 0.02 * Math.max(0.5, e.level / Math.max(1, this.player.level)) * mapMult;
            const prevEarth = this.earthPct;
            this.earthPct = Math.min(100, this.earthPct + earthGain);

            // Victory check
            if (prevEarth < 100 && this.earthPct >= 100 && !this.earthVictoryShown) {
                this.earthVictoryShown = true;
                setTimeout(() => this.showEarthVictory(), 500);
            }
        }

        // Death anim
        for (let i = 0; i < 6; i++) {
            const angle = (i / 6) * Math.PI * 2;
            this.particles.push({
                x: e.x + Math.cos(angle) * 10, y: e.y + Math.sin(angle) * 10,
                vx: Math.cos(angle) * 2, vy: Math.sin(angle) * 2 - 1,
                age: 0, maxAge: 600, color: (e.type && e.type.color) || '#ff6600',
                update(dt) { this.x += this.vx; this.y += this.vy; this.age += dt; },
                get alive() { return this.age < this.maxAge; },
                render(ctx, cx, cy) {
                    ctx.save(); ctx.globalAlpha = 1 - this.age / this.maxAge;
                    ctx.beginPath(); ctx.arc(this.x - cx, this.y - cy, 4, 0, Math.PI * 2);
                    ctx.fillStyle = this.color; ctx.fill(); ctx.restore();
                }
            });
        }

        this.updateStreakUI();
    },

    // ===== ABILITY SYSTEM =====
    triggerAbility(slot) {
        const id = this.player.abilities[slot];
        if (!id) return;
        if (this.player.cooldowns[slot] > 0) return;
        const adef = ABILITY_DEFS[id];
        if (!adef) return;

        this.player.cooldowns[slot] = adef.cd;
        const px = this.player.x, py = this.player.y;

        switch (adef.type) {
            case 'projectile': {
                const tx = Input.clickX || px + Math.cos(this.player.dir) * TILE_SIZE * 8;
                const ty = Input.clickY || py + Math.sin(this.player.dir) * TILE_SIZE * 8;
                const dmg = Math.floor(this.player.rollDamage() * adef.dmgMult);
                const proj = new Projectile(px, py, tx, ty, adef.projSpeed * 3, id === 'frostbolt' ? '#88ddff' : '#ff6600', dmg, true, 9, adef.freeze);
                this.projectiles.push(proj);
                break;
            }
            case 'aoe': {
                const r = (adef.radius || 3) * TILE_SIZE;
                this.effects.push(new AOEEffect(px, py, adef.radius || 3, id === 'thunder' ? '#ffee44' : id === 'cyclone' ? '#aaddff' : '#ff8800', 600));
                const hits = adef.hits || 1;
                for (let h = 0; h < hits; h++) {
                    setTimeout(() => {
                        this.enemies.forEach(e => {
                            if (e.dead) return;
                            if (Math.hypot(e.x - px, e.y - py) < r) {
                                const dmg = Math.floor(this.player.rollDamage() * adef.dmgMult);
                                const actual = e.takeDamage(dmg);
                                this.spawnDmgNum(e.x, e.y - 20, fmt(actual), '#ffee44');
                                if (e.dead) this.killEnemy(e);
                            }
                        });
                    }, h * 80);
                }
                break;
            }
            case 'buff': {
                this.player.shieldActive = true;
                this.player.shieldTimer = adef.duration;
                this.effects.push(new AOEEffect(px, py, 2, '#88ccff', 400));
                break;
            }
            case 'heal': {
                const healAmt = Math.floor(this.player.maxHP * adef.healPct);
                const actual = this.player.heal(healAmt);
                this.spawnDmgNum(px, py - 30, `+${fmt(actual)} HP`, '#44ff88');
                this.effects.push(new AOEEffect(px, py, 1.5, '#44ff88', 400));
                break;
            }
            case 'throwable': {
                const tx2 = Input.clickX || px + Math.cos(this.player.dir) * TILE_SIZE * 5;
                const ty2 = Input.clickY || py + Math.sin(this.player.dir) * TILE_SIZE * 5;
                const dmg2 = Math.floor(this.player.rollDamage() * adef.dmgMult);
                const aoeR = adef.radius || 2;
                setTimeout(() => {
                    this.effects.push(new AOEEffect(tx2, ty2, aoeR, '#ff8800', 600));
                    this.enemies.forEach(e => {
                        if (e.dead) return;
                        if (Math.hypot(e.x - tx2, e.y - ty2) < aoeR * TILE_SIZE) {
                            const a = e.takeDamage(dmg2);
                            this.spawnDmgNum(e.x, e.y - 20, fmt(a), '#ff9900');
                            if (e.dead) this.killEnemy(e);
                        }
                    });
                }, 400);
                const projG = new Projectile(px, py, tx2, ty2, 6, '#aa6600', 0, true, 6);
                this.projectiles.push(projG);
                break;
            }
            case 'dash': {
                const dx = Math.cos(this.player.dir), dy = Math.sin(this.player.dir);
                const dist = (adef.dashDist || 5) * TILE_SIZE;
                const steps = 20;
                for (let s = 0; s <= steps; s++) {
                    const frac = s / steps;
                    const nx = px + dx * dist * frac, ny = py + dy * dist * frac;
                    if (!isSolid(this.map, nx, ny)) { this.player.x = nx; this.player.y = ny; }
                    else break;
                }
                // Damage enemies along path
                this.enemies.forEach(e => {
                    if (e.dead) return;
                    if (Math.hypot(e.x - this.player.x, e.y - this.player.y) < 3 * TILE_SIZE) {
                        const dmg3 = Math.floor(this.player.rollDamage() * adef.dmgMult);
                        const a = e.takeDamage(dmg3);
                        this.spawnDmgNum(e.x, e.y - 20, fmt(a), '#aaddff');
                        if (e.dead) this.killEnemy(e);
                    }
                });
                this.effects.push(new AOEEffect(this.player.x, this.player.y, 2, '#88ccff', 400));
                break;
            }
        }
    },

    // ===== DEATH =====
    handleDeath() {
        this.inGame = false;
        this.deathCount++;

        // Lose 20% earth territory on death
        const earthBefore = this.earthPct;
        this.earthPct = Math.max(0.001, this.earthPct * 0.80);
        const earthLost = earthBefore - this.earthPct;

        const lvl = this.player.level;
        const area = AREAS[this.currentArea]?.name || 'Home';
        const countryLabel = this.selectedCountry
            ? `${this.selectedCountry.flag} ${this.selectedCountry.name}` : 'Unknown';
        document.getElementById('death-info').innerHTML =
            `${countryLabel} — <b>LV ${lvl}</b> in <b>${area}</b><br>
             Total kills: <b>${this.totalKills}</b> | Deaths: <b>${this.deathCount}</b><br>
             Coins: <b>${fmtC(this.player.coins)}</b> | Earth: <b>${this.earthPct.toFixed(3)}%</b>`;
        document.getElementById('earth-loss-notice').innerHTML =
            `⚠️ You lost territory! -${earthLost.toFixed(3)}% of Earth`;
        const cost = Math.floor(this.player.maxHP * 0.5);
        document.getElementById('btn-respawn-shop').textContent =
            `💰 Revive Here (${fmtC(cost)} coins)`;
        document.getElementById('btn-respawn-shop').disabled = this.player.coins < cost;
        showScreen('death');
    },

    // ===== EARTH VICTORY =====
    showEarthVictory() {
        this.inGame = false;
        const countryLabel = this.selectedCountry
            ? `${this.selectedCountry.flag} ${this.selectedCountry.name}` : 'Your nation';
        document.getElementById('victory-stats').innerHTML =
            `${countryLabel} achieved GLOBAL DOMINATION!<br>
             Level: <b>${fmt(this.player.level)}</b> | Total Kills: <b>${this.totalKills}</b><br>
             Coins Accumulated: <b>${fmtC(this.player.coins)}</b>`;
        showScreen('victory');
    },

    respawn() {
        if (!this.player) return;
        this.player.hp = this.player.maxHP;
        showScreen('game');
        this.inGame = true;
        this.enterMap('home', 'home');
        saveGame();
    },

    reviveInPlace() {
        if (!this.player) return;
        const cost = Math.floor(this.player.maxHP * 0.5);
        if (this.player.coins >= cost) {
            this.player.coins -= cost;
            this.player.hp = Math.floor(this.player.maxHP * 0.5);
            showScreen('game');
            this.inGame = true;
            saveGame();
        }
    },

    // ===== LEVEL UP =====
    showLevelUp(newLevel) {
        const stats = {
            hp:  fmt(this.player.maxHP),
            atk: `${fmt(this.player.atkMin)}-${fmt(this.player.atkMax)}`,
            def: fmt(this.player.def),
            rng: this.player.range.toFixed(1),
        };
        const el = document.getElementById('levelup-content');
        el.innerHTML = `
            <b>Level ${newLevel}!</b><br>
            <span class="stat-gain">❤️ HP: ${stats.hp}</span><br>
            <span class="stat-gain">⚔️ ATK: ${stats.atk}</span><br>
            <span class="stat-gain">🛡️ DEF: ${stats.def}</span><br>
            <span class="stat-gain">🎯 Range: ${stats.rng} tiles</span>
        `;
        document.getElementById('modal-levelup').classList.remove('hidden');
        this.inGame = false;
    },

    // ===== HUD =====
    updateHUD() {
        if (!this.player) return;
        const p = this.player;
        document.getElementById('hud-level').textContent = `LV ${fmt(p.level)}`;
        document.getElementById('hud-area-tag').textContent =
            `${AREAS[this.currentArea]?.name || 'Home'} • ${MAP_TYPES[this.currentMapType]?.name || ''}`;

        const xpPct = Math.min(100, (p.xp / p.xpNeeded) * 100);
        document.getElementById('xp-fill').style.width = xpPct + '%';
        document.getElementById('xp-text').textContent = `${fmt(p.xp)}/${fmt(p.xpNeeded)}`;

        const hpPct = Math.min(100, (p.hp / p.maxHP) * 100);
        document.getElementById('hp-fill').style.width = hpPct + '%';
        document.getElementById('hp-text').textContent = `${fmt(p.hp)}/${fmt(p.maxHP)}`;

        document.getElementById('coin-text').textContent = fmtC(p.coins);

        const lp = this.landControl[this.currentArea] || 0;
        document.getElementById('land-pct-text').textContent = lp.toFixed(1) + '%';

        const ep = this.earthPct || 0.001;
        document.getElementById('earth-pct-text').textContent =
            ep < 0.01 ? ep.toFixed(4) + '%' :
            ep < 1    ? ep.toFixed(3) + '%' :
            ep < 10   ? ep.toFixed(2) + '%' :
                        ep.toFixed(1) + '%';

        this.updateHotbar();
    },

    updateHotbar() {
        const p = this.player;
        const container = document.getElementById('hotbar-slots');
        const keys2 = ['Q','W','E','R','T'];
        let html = '';
        for (let i = 0; i < 5; i++) {
            const id = p.abilities[i];
            const cd = p.cooldowns[i];
            if (!id) {
                html += `<div class="hslot empty"><span class="slot-key">${keys2[i]}</span></div>`;
                continue;
            }
            const adef = ABILITY_DEFS[id];
            const onCD = cd > 0;
            const cdSec = (cd / 1000).toFixed(1);
            html += `<div class="hslot ${onCD ? 'on-cooldown' : ''}" onclick="G.triggerAbility(${i})" title="${adef.name}">
                <span class="slot-key">${keys2[i]}</span>
                <span class="slot-icon">${adef.icon}</span>
                ${onCD ? `<div class="cd-overlay">${cdSec}</div>` : ''}
            </div>`;
        }
        container.innerHTML = html;
    },

    updateStreakUI() {
        const el = document.getElementById('kill-streak');
        if (this.killStreak >= 3) {
            el.classList.remove('hidden');
            document.getElementById('streak-text').textContent = `${this.killStreak} kill streak`;
        } else {
            el.classList.add('hidden');
        }
    },
};

// ===== SAVE / LOAD =====
const SAVE_KEY = 'worldrpg_save_v1';

function saveGame() {
    if (!G.player) return;
    const data = {
        level:       G.player.level,
        xp:          G.player.xp,
        coins:       G.player.coins,
        hp:          G.player.hp,
        atkBonus:    G.player.atkBonus,
        defBonus:    G.player.defBonus,
        hpBonus:     G.player.hpBonus,
        abilities:   G.player.abilities,
        owned:       [...G.player.owned],
        earthPct:    G.earthPct,
        landControl: G.landControl,
        totalKills:  G.totalKills,
        deathCount:  G.deathCount,
        countryCode: G.selectedCountry ? G.selectedCountry.code : null,
        ts:          Date.now(),
    };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch(e) {}
}

function loadSave() {
    try {
        const raw = localStorage.getItem(SAVE_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch(e) { return null; }
}

function applySave(save) {
    if (!save || !G.player) return;
    G.player.level     = save.level   || 1;
    G.player.xp        = save.xp      || 0;
    G.player.xpNeeded  = xpForLevel(G.player.level);
    G.player.coins     = save.coins   || 1000;
    G.player.atkBonus  = save.atkBonus || 0;
    G.player.defBonus  = save.defBonus || 0;
    G.player.hpBonus   = save.hpBonus  || 0;
    if (save.abilities) G.player.abilities = save.abilities;
    if (save.owned)     G.player.owned = new Set(save.owned);
    G.earthPct         = save.earthPct     || 0.001;
    G.landControl      = save.landControl  || { land:0, sea:0, air:0, lightning:0 };
    G.totalKills       = save.totalKills   || 0;
    G.deathCount       = save.deathCount   || 0;
    G.player.recompute();
    G.player.hp = Math.min(save.hp || G.player.maxHP, G.player.maxHP);
}

// ===== SCREEN MANAGEMENT =====
function showScreen(name) {
    document.querySelectorAll('.screen').forEach(s => {
        s.classList.add('hidden');
        s.classList.remove('active');
    });
    const el = document.getElementById(`screen-${name}`);
    if (el) { el.classList.remove('hidden'); el.classList.add('active'); }
}

function addLog(msg) { console.log('[Game]', msg); }

// ===== TITLE SCREEN =====
function buildTitleScreen() {
    const save = loadSave();
    if (save) {
        const cBtn = document.getElementById('btn-continue');
        const info = document.getElementById('save-info');
        cBtn.style.display = '';
        const d = new Date(save.ts);
        const country = typeof COUNTRIES !== 'undefined' ? COUNTRIES.find(c => c.code === save.countryCode) : null;
        const flag = country ? country.flag + ' ' : '';
        info.style.display = '';
        info.textContent = `${flag}LV ${save.level || 1} • 🌍 ${(save.earthPct || 0.001).toFixed(3)}% • ${d.toLocaleDateString()}`;
        cBtn.addEventListener('click', () => {
            const cnt = country || (typeof COUNTRIES !== 'undefined' ? COUNTRIES[0] : _fallbackCountries()[0]);
            G.start(cnt, save);
        });
    }

    document.getElementById('btn-start').addEventListener('click', () => {
        showScreen('country');
        buildCountryScreenSelect();
    });
}

// ===== COUNTRY SELECT SCREEN (first launch) =====
let _selectedCountryTemp = null;

function buildCountryScreenSelect() {
    _selectedCountryTemp = null;
    const confirmBtn = document.getElementById('btn-confirm-country-screen');
    confirmBtn.disabled = true;
    document.getElementById('country-preview-screen').innerHTML =
        '<div class="preview-placeholder">← Select a country to see stats</div>';

    const allCountries = typeof COUNTRIES !== 'undefined' ? COUNTRIES : _fallbackCountries();
    renderCountryGrid('screen', allCountries, 'btn-confirm-country-screen', 'country-preview-screen');

    const search = document.getElementById('country-search-screen');
    search.value = '';
    search.oninput = () => {
        const q = search.value.toLowerCase();
        renderCountryGrid('screen',
            allCountries.filter(c => c.name.toLowerCase().includes(q) || c.continent.toLowerCase().includes(q)),
            'btn-confirm-country-screen', 'country-preview-screen');
    };

    confirmBtn.onclick = () => {
        if (!_selectedCountryTemp) return;
        G.start(_selectedCountryTemp);
    };
}

// ===== COUNTRY CHANGE OVERLAY (in-game) =====
function openCountryChange() {
    G.inGame = false;
    const overlay = document.getElementById('overlay-country');
    overlay.classList.remove('hidden');

    const confirmBtn = document.getElementById('btn-confirm-country-overlay');
    confirmBtn.disabled = true;
    document.getElementById('country-preview-overlay').innerHTML =
        '<div class="preview-placeholder">← Select a country to see stats</div>';

    const allCountries = typeof COUNTRIES !== 'undefined' ? COUNTRIES : _fallbackCountries();
    renderCountryGrid('overlay', allCountries, 'btn-confirm-country-overlay', 'country-preview-overlay');

    const search = document.getElementById('country-search-overlay');
    search.value = '';
    search.oninput = () => {
        const q = search.value.toLowerCase();
        renderCountryGrid('overlay',
            allCountries.filter(c => c.name.toLowerCase().includes(q) || c.continent.toLowerCase().includes(q)),
            'btn-confirm-country-overlay', 'country-preview-overlay');
    };

    confirmBtn.onclick = () => {
        if (!_selectedCountryTemp) return;
        overlay.classList.add('hidden');
        G.changeCountry(_selectedCountryTemp);
        G.inGame = true;
    };

    document.getElementById('close-country').onclick = () => {
        overlay.classList.add('hidden');
        G.inGame = true;
    };
}

function renderCountryGrid(suffix, countries, confirmBtnId, previewId) {
    const grid = document.getElementById('country-grid-' + suffix);
    grid.innerHTML = '';
    countries.forEach(c => {
        const pr = typeof powerRating !== 'undefined' ? powerRating(c.stats) : c.stats.military;
        const tier = typeof tierLabel !== 'undefined' ? tierLabel(pr) : '';
        const card = document.createElement('div');
        card.className = 'country-card' + (_selectedCountryTemp?.code === c.code ? ' selected' : '');
        card.innerHTML = `<span class="ccard-flag">${c.flag}</span>
            <span class="ccard-name">${c.name}</span>
            <span class="ccard-tier">${tier}</span>`;
        card.addEventListener('click', () => {
            _selectedCountryTemp = c;
            grid.querySelectorAll('.country-card').forEach(el => el.classList.remove('selected'));
            card.classList.add('selected');
            showCountryPreview(c, previewId);
            document.getElementById(confirmBtnId).disabled = false;
        });
        grid.appendChild(card);
    });
}

function showCountryPreview(c, previewId) {
    const cm = countryToGameStats(c);
    const ab = getCountryAbility(c);
    const abDef = ABILITY_DEFS[ab];
    const s = c.stats;
    const pr = typeof powerRating !== 'undefined' ? powerRating(s) : s.military;

    const hpBase  = Math.floor(calcHP(1) * cm.hpMult);
    const atkBase = `${Math.floor(calcAtk(1)[0] * cm.atkMult)}–${Math.floor(calcAtk(1)[1] * cm.atkMult)}`;
    const defBase = Math.floor(calcDef(1) * cm.defMult);
    const rng     = (calcRng(1) + cm.rangeBonus).toFixed(1);
    const spd     = (2.8 + cm.speedBonus).toFixed(1);

    const bar = (v, max) => {
        const pct = Math.round((v / max) * 100);
        return `<div class="stat-bar-wrap"><div class="stat-bar" style="width:${pct}%"></div></div>`;
    };

    document.getElementById(previewId).innerHTML = `
        <div class="preview-header">${c.flag} <strong>${c.name}</strong> <span class="preview-tier">${typeof tierLabel !== 'undefined' ? tierLabel(pr) : ''}</span></div>
        <div class="preview-continent">${c.continent}</div>
        <div class="preview-section">Real-world Stats</div>
        <div class="preview-stat">⚔️ Military <span>${s.military}</span>${bar(s.military,99)}</div>
        <div class="preview-stat">💰 Economy  <span>${s.economy}</span>${bar(s.economy,99)}</div>
        <div class="preview-stat">✈️ Air Force <span>${s.airForce}</span>${bar(s.airForce,99)}</div>
        <div class="preview-stat">⚓ Navy      <span>${s.navy}</span>${bar(s.navy,99)}</div>
        <div class="preview-stat">💻 Cyber     <span>${s.cyber}</span>${bar(s.cyber,99)}</div>
        ${s.nuclear > 0 ? `<div class="preview-stat">☢️ Nuclear   <span>${s.nuclear}</span>${bar(s.nuclear,100)}</div>` : ''}
        <div class="preview-section">Game Stats (LV 1)</div>
        <div class="preview-game">❤️ HP: <b>${hpBase}</b></div>
        <div class="preview-game">⚔️ ATK: <b>${atkBase}</b></div>
        <div class="preview-game">🛡️ DEF: <b>${defBase}</b></div>
        <div class="preview-game">🎯 Range: <b>${rng} tiles</b></div>
        <div class="preview-game">💨 Speed: <b>${spd}</b></div>
        <div class="preview-section">Starting Ability</div>
        <div class="preview-ability">${abDef.icon} <b>${abDef.name}</b> — ${abDef.desc}</div>
    `;
}

function _fallbackCountries() {
    return [
        { name:'United States', code:'US', flag:'🇺🇸', continent:'North America',
          stats:{ military:99, economy:99, population:72, nuclear:98, airForce:99, navy:99, cyber:99 }},
        { name:'China', code:'CN', flag:'🇨🇳', continent:'Asia',
          stats:{ military:90, economy:88, population:99, nuclear:50, airForce:82, navy:78, cyber:85 }},
        { name:'Russia', code:'RU', flag:'🇷🇺', continent:'Europe',
          stats:{ military:92, economy:55, population:50, nuclear:100, airForce:85, navy:70, cyber:80 }},
        { name:'United Kingdom', code:'GB', flag:'🇬🇧', continent:'Europe',
          stats:{ military:72, economy:78, population:48, nuclear:40, airForce:68, navy:72, cyber:76 }},
        { name:'France', code:'FR', flag:'🇫🇷', continent:'Europe',
          stats:{ military:70, economy:75, population:46, nuclear:45, airForce:68, navy:64, cyber:72 }},
    ];
}

// ===== WORLD MAP =====
function openWorldMap() {
    G.inGame = false;
    const overlay = document.getElementById('overlay-worldmap');
    overlay.classList.remove('hidden');
    const grid = document.getElementById('area-grid');
    grid.innerHTML = '';

    Object.entries(AREAS).forEach(([areaId, area]) => {
        const locked = G.player.level < area.unlockLevel;
        const lp = (G.landControl[areaId] || 0).toFixed(1);
        const card = document.createElement('div');
        card.className = 'area-card' + (locked ? ' locked' : '');
        const mapBtns = Object.entries(MAP_TYPES)
            .filter(([id]) => id !== 'home')
            .map(([id, mt]) => `<button class="mtbtn ${id === 'boss' ? 'boss' : ''}"
                onclick="enterMapFromWorld('${areaId}','${id}')"
                ${locked ? 'disabled' : ''}>${mt.icon} ${mt.name}</button>`).join('');
        card.innerHTML = `
            <div class="area-card-header"><span class="area-icon">${area.icon}</span>
                <span class="area-name">${area.name}</span></div>
            <div class="area-levels">Levels ${area.minLevel}+   Rec: LV ${area.recLevel}</div>
            <div class="area-pct">🗺️ Control: ${lp}%</div>
            ${locked ? `<div class="locked-badge">🔒 Unlock at LV ${area.unlockLevel}</div>` : mapBtns}
        `;
        grid.appendChild(card);
    });

    document.getElementById('close-worldmap').onclick = () => {
        overlay.classList.add('hidden');
        G.inGame = true;
    };
}

function enterMapFromWorld(areaId, mapTypeId) {
    document.getElementById('overlay-worldmap').classList.add('hidden');
    G.enterMap(areaId, mapTypeId);
    G.inGame = true;
}

// ===== SHOP =====
function openShop() {
    G.inGame = false;
    const overlay = document.getElementById('overlay-shop');
    overlay.classList.remove('hidden');
    document.getElementById('shop-coin-display').textContent = fmtC(G.player.coins);
    showShopTab('weapons');

    document.querySelectorAll('.stab').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.stab').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            showShopTab(btn.dataset.tab);
        });
    });

    document.getElementById('close-shop').onclick = () => {
        overlay.classList.add('hidden');
        G.inGame = true;
    };
}

function showShopTab(tabId) {
    const items = SHOP_ITEMS[tabId] || [];
    const container = document.getElementById('shop-items');
    container.innerHTML = '';
    items.forEach(item => {
        const canAfford = G.player.coins >= item.cost;
        const isOwned = item.abilityId && G.player.owned.has(item.abilityId);
        const div = document.createElement('div');
        div.className = `shop-item ${!canAfford && !isOwned ? 'cant-afford' : ''} ${isOwned ? 'owned' : ''}`;
        div.innerHTML = `
            <div class="si-icon">${item.icon}</div>
            <div class="si-name">${item.name}</div>
            <div class="si-desc">${item.desc}</div>
            <div class="si-cost">${isOwned ? '✅ Owned' : `💰 ${fmtC(item.cost)}`}</div>
        `;
        if (!isOwned && canAfford) {
            div.addEventListener('click', () => buyItem(item, tabId));
        }
        container.appendChild(div);
    });
}

function buyItem(item, tabId) {
    if (G.player.coins < item.cost) return;
    G.player.coins -= item.cost;
    G.player.owned.add(item.id); // track for aura rendering
    if (item.atkBonus)  G.player.atkBonus += item.atkBonus;
    if (item.defBonus)  G.player.defBonus += item.defBonus;
    if (item.hpBonus)   G.player.hpBonus  += item.hpBonus;
    if (item.abilityId) G.player.learnAbility(item.abilityId);
    if (item.healPct)   G.player.heal(Math.floor(G.player.maxHP * item.healPct));
    if (item.xpBoost)   { G.player.xpBoostMult = 1 + item.xpBoost; G.player.xpBoostTimer = 120000; }
    if (item.coinBoost) { G.player.coinBoostMult = 1 + item.coinBoost; G.player.coinBoostTimer = 120000; }
    G.player.recompute();
    document.getElementById('shop-coin-display').textContent = fmtC(G.player.coins);
    showShopTab(tabId); // refresh
}

// ===== CABIN EDITOR =====
function openCabin() {
    G.inGame = false;
    const overlay = document.getElementById('overlay-cabin');
    overlay.classList.remove('hidden');
    buildCabinEditor();
    document.getElementById('close-cabin').onclick = () => {
        overlay.classList.add('hidden');
        G.inGame = true;
    };
}

let selectedCabinTile = 'floor';
function buildCabinEditor() {
    // Palette
    const palette = document.getElementById('cabin-palette');
    palette.innerHTML = '';
    Object.entries(CABIN_TILE_DEFS).forEach(([key, def]) => {
        const shopDef = SHOP_ITEMS.cabin.find(si => si.cabinTile === key);
        const owned = !shopDef || G.player.owned.has('c' + Object.values(SHOP_ITEMS.cabin).indexOf(shopDef));
        const el = document.createElement('div');
        el.className = 'cpal-item' + (key === selectedCabinTile ? ' selected' : '');
        el.innerHTML = `<span class="cpal-icon">${def.icon || '·'}</span>${def.label}${shopDef ? `<span class="cpal-cost">💰${shopDef.cost}</span>` : ''}`;
        el.addEventListener('click', () => {
            selectedCabinTile = key;
            buildCabinEditor();
        });
        palette.appendChild(el);
    });

    // Grid
    const gridEl = document.getElementById('cabin-grid');
    gridEl.innerHTML = '';
    const grid = G.player.cabinGrid;
    for (let y = 0; y < grid.length; y++) {
        for (let x = 0; x < grid[y].length; x++) {
            const tileKey = grid[y][x];
            const def = CABIN_TILE_DEFS[tileKey] || CABIN_TILE_DEFS.floor;
            const cell = document.createElement('div');
            cell.className = 'cgrid-cell' + (def.solid ? ' solid-cell' : '');
            cell.style.background = def.color;
            cell.textContent = def.icon || '';
            cell.addEventListener('click', () => {
                // Don't overwrite door/border unless explicitly choosing empty
                if ((y === 0 || y === grid.length-1 || x === 0 || x === grid[y].length-1) && selectedCabinTile !== 'empty') return;
                grid[y][x] = selectedCabinTile;
                buildCabinEditor();
            });
            gridEl.appendChild(cell);
        }
    }

    // Info
    const selDef = CABIN_TILE_DEFS[selectedCabinTile];
    document.getElementById('cabin-info').textContent = selDef
        ? `Selected: ${selDef.icon || ''} ${selDef.label}. Click tiles to place.`
        : 'Select a tile from the palette.';
}

// ===== GAME BUTTONS =====
document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('btn-worldmap').addEventListener('click', openWorldMap);
    document.getElementById('btn-shop').addEventListener('click', openShop);
    document.getElementById('btn-cabin').addEventListener('click', openCabin);
    document.getElementById('btn-country').addEventListener('click', openCountryChange);
    document.getElementById('btn-home').addEventListener('click', () => {
        G.enterMap('home', 'home');
        G.inGame = true;
    });
    document.getElementById('btn-respawn').addEventListener('click', () => G.respawn());
    document.getElementById('btn-respawn-shop').addEventListener('click', () => G.reviveInPlace());
    document.getElementById('btn-levelup-ok').addEventListener('click', () => {
        document.getElementById('modal-levelup').classList.add('hidden');
        G.inGame = true;
    });
    document.getElementById('btn-victory-continue').addEventListener('click', () => {
        showScreen('game');
        G.inGame = true;
    });

    G.init();
});
