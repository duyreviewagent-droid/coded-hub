// ===== PLAYER =====
class Player {
    constructor(country) {
        this.x = 0; this.y = 0;
        this.level = 1;
        this.xp = 0;
        this.xpNeeded = xpForLevel(1);
        this.coins = 1000;
        this.radius = 14;
        this.speed = 2.8;

        // Country skin
        this.country = country || null;

        // Base stats (before equipment)
        this.baseHP  = 10;
        this.baseAtkMin = 2;
        this.baseAtkMax = 4;
        this.baseDef = 4;
        this.baseRange = 3;

        // Equipment bonuses
        this.atkBonus = 0;
        this.defBonus = 0;
        this.hpBonus  = 0;

        // Computed stats
        this.maxHP = 10;
        this.hp    = 10;
        this.atkMin = 2;
        this.atkMax = 4;
        this.def    = 4;
        this.range  = 3;
        this.recompute();

        // Abilities [5 slots]
        const startAbility = country ? getCountryAbility(country) : 'cyclone';
        this.abilities = [startAbility, null, null, null, null];
        this.cooldowns  = [0, 0, 0, 0, 0];

        // Movement
        this.targetX = null; this.targetY = null;
        this.moving = false;
        this.dir = 0; // angle radians

        // Combat
        this.attackTimer = 0;
        this.attackCooldown = 800; // ms between auto-attacks
        this.shieldActive = false;
        this.shieldTimer = 0;
        this.frozen = false;
        this.frozenTimer = 0;
        this.invincible = 0;

        // Boosts
        this.xpBoostTimer = 0;
        this.xpBoostMult = 1;
        this.coinBoostTimer = 0;
        this.coinBoostMult = 1;

        // Land ownership per area (0-100%)
        this.landPct = { land:0, sea:0, air:0, lightning:0 };

        // Purchased items / owned abilities
        this.owned = new Set([startAbility || 'cyclone']);
        this.inventory = []; // equipped items
        this.cabinGrid = buildDefaultCabin();

        // Visual
        this.hitFlash = 0;
        this.levelUpParticles = [];
    }

    recompute() {
        const L = this.level;
        const cm = this.country ? countryToGameStats(this.country) : null;
        const hm = cm ? cm.hpMult : 1;
        const am = cm ? cm.atkMult : 1;
        const dm = cm ? cm.defMult : 1;
        const rb = cm ? cm.rangeBonus : 0;
        const sb = cm ? cm.speedBonus : 0;
        this.maxHP  = Math.floor(calcHP(L) * hm)  + this.hpBonus;
        this.atkMin = Math.floor(calcAtk(L)[0] * am) + this.atkBonus;
        this.atkMax = Math.floor(calcAtk(L)[1] * am) + this.atkBonus;
        this.def    = Math.floor(calcDef(L) * dm) + this.defBonus;
        this.range  = calcRng(L) + rb;
        this.speed  = 2.8 + sb;
    }

    moveTo(wx, wy) {
        this.targetX = wx; this.targetY = wy;
        this.moving = true;
    }

    update(dt, map) {
        // Timers
        if (this.shieldTimer > 0) { this.shieldTimer -= dt; if (this.shieldTimer <= 0) this.shieldActive = false; }
        if (this.frozenTimer > 0) { this.frozenTimer -= dt; if (this.frozenTimer <= 0) this.frozen = false; }
        if (this.invincible > 0) this.invincible -= dt;
        if (this.hitFlash > 0) this.hitFlash -= dt;
        if (this.xpBoostTimer > 0) { this.xpBoostTimer -= dt; if (this.xpBoostTimer <= 0) this.xpBoostMult = 1; }
        if (this.coinBoostTimer > 0) { this.coinBoostTimer -= dt; if (this.coinBoostTimer <= 0) this.coinBoostMult = 1; }
        for (let i = 0; i < 5; i++) { if (this.cooldowns[i] > 0) this.cooldowns[i] = Math.max(0, this.cooldowns[i] - dt); }
        if (this.attackTimer > 0) this.attackTimer = Math.max(0, this.attackTimer - dt);

        // Movement
        if (this.moving && this.targetX !== null && !this.frozen) {
            const dx = this.targetX - this.x, dy = this.targetY - this.y;
            const dist = Math.hypot(dx, dy);
            if (dist < this.speed * 1.5) {
                this.moving = false;
            } else {
                const nx = dx / dist, ny = dy / dist;
                this.dir = Math.atan2(dy, dx);
                const newX = this.x + nx * this.speed * (dt / 16);
                const newY = this.y + ny * this.speed * (dt / 16);
                // Collision: slide along walls
                if (!isSolid(map, newX, this.y)) this.x = newX;
                if (!isSolid(map, this.x, newY)) this.y = newY;
            }
        }
    }

    rollDamage() {
        return this.atkMin + Math.floor(Math.random() * (this.atkMax - this.atkMin + 1));
    }

    takeDamage(amount) {
        if (this.invincible > 0) return 0;
        const effectiveDef = this.shieldActive ? this.def * 3 : this.def;
        const dmg = Math.max(1, amount - Math.floor(effectiveDef * 0.5));
        this.hp = Math.max(0, this.hp - dmg);
        this.hitFlash = 200;
        this.invincible = 400;
        return dmg;
    }

    heal(amount) {
        const prev = this.hp;
        this.hp = Math.min(this.maxHP, this.hp + amount);
        return this.hp - prev;
    }

    gainXP(amount) {
        const boosted = Math.floor(amount * this.xpBoostMult);
        this.xp += boosted;
        const leveled = [];
        while (this.xp >= this.xpNeeded) {
            this.xp -= this.xpNeeded;
            this.level++;
            this.xpNeeded = xpForLevel(this.level);
            this.recompute();
            this.hp = Math.min(this.maxHP, this.hp + Math.floor(this.maxHP * 0.3));
            leveled.push(this.level);
        }
        return leveled;
    }

    gainCoins(amount) {
        const boosted = Math.floor(amount * this.coinBoostMult);
        this.coins += boosted;
        return boosted;
    }

    learnAbility(abilityId) {
        this.owned.add(abilityId);
        // Assign to first empty slot
        for (let i = 0; i < 5; i++) {
            if (!this.abilities[i]) { this.abilities[i] = abilityId; break; }
        }
    }

    isAlive() { return this.hp > 0; }

    render(ctx, camX, camY) {
        const sx = this.x - camX, sy = this.y - camY;
        const r = this.radius;

        // Shield aura
        if (this.shieldActive) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(sx, sy, r + 8, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(136,200,255,0.6)';
            ctx.lineWidth = 3;
            ctx.stroke();
            ctx.restore();
        }

        // Body
        ctx.save();
        const flash = this.hitFlash > 0;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        const grad = ctx.createRadialGradient(sx - r*0.3, sy - r*0.3, 1, sx, sy, r);
        grad.addColorStop(0, flash ? '#ff8888' : '#6699ff');
        grad.addColorStop(1, flash ? '#aa2222' : '#2244aa');
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.strokeStyle = flash ? '#ff4444' : '#88aaff';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Country flag or direction indicator
        if (this.country) {
            ctx.font = `${r * 0.9}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(this.country.flag, sx, sy);
        } else {
            const dirX = sx + Math.cos(this.dir) * (r * 0.65);
            const dirY = sy + Math.sin(this.dir) * (r * 0.65);
            ctx.beginPath();
            ctx.arc(dirX, dirY, 4, 0, Math.PI * 2);
            ctx.fillStyle = '#fff';
            ctx.fill();
        }
        ctx.restore();

        // HP bar
        const bw = 36, bh = 5;
        const bx = sx - bw/2, by = sy - r - 12;
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = this.hp / this.maxHP > 0.5 ? '#22cc44' : this.hp / this.maxHP > 0.25 ? '#ffaa00' : '#ff3333';
        ctx.fillRect(bx, by, bw * (this.hp / this.maxHP), bh);

        // Country name / YOU label
        ctx.fillStyle = '#aaccff';
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(this.country ? this.country.name.slice(0,10) : 'YOU', sx, by - 3);

        // Equipment auras
        this._renderAura(ctx, sx, sy);
    }

    _renderAura(ctx, sx, sy) {
        const t = Date.now() / 1000;
        const r = this.radius;

        // --- ARMOR RING (innermost, tight spin) ---
        const armorIds = ['a1','a2','a3','a4','a5'];
        let armorTier = 0;
        armorIds.forEach((id, i) => { if (this.owned.has(id)) armorTier = i + 1; });

        if (armorTier > 0) {
            const ringR = r + 7;
            const segs  = armorTier * 3 + 3;
            const speed = 0.7 + armorTier * 0.18;
            const colors = ['#4488cc','#44ccee','#aa66ff','#ff7733','#ffcc00'];
            ctx.save();
            ctx.lineWidth = 1 + armorTier * 0.45;
            ctx.lineCap = 'round';
            for (let i = 0; i < segs; i++) {
                const a1 = t * speed + (i / segs) * Math.PI * 2;
                const a2 = a1 + (Math.PI * 2 / segs) * 0.52;
                ctx.beginPath();
                ctx.arc(sx, sy, ringR, a1, a2);
                ctx.strokeStyle = colors[armorTier - 1];
                ctx.globalAlpha = 0.8;
                ctx.stroke();
            }
            // God Armor: pulsing outer halo
            if (armorTier >= 5) {
                ctx.globalAlpha = 0.25 + 0.2 * Math.sin(t * 4);
                ctx.beginPath();
                ctx.arc(sx, sy, ringR + 6, 0, Math.PI * 2);
                ctx.strokeStyle = '#ffeeaa';
                ctx.lineWidth = 2;
                ctx.stroke();
            }
            ctx.restore();
        }

        // --- WEAPON ICONS (mid orbit) ---
        const ownedWeapons = SHOP_ITEMS.weapons.filter(w => this.owned.has(w.id));
        if (ownedWeapons.length > 0) {
            const topTier  = ownedWeapons.length;
            const count    = Math.min(topTier, 3);
            const orbitR   = r + 19;
            const speed    = 0.8 + topTier * 0.22;
            const topIcon  = ownedWeapons[topTier - 1].icon;
            const glowClrs = ['#8899ff','#ffee44','#ff8800','#ff4400','#ff0044'];
            const gColor   = glowClrs[Math.min(topTier - 1, glowClrs.length - 1)];
            ctx.save();
            for (let i = 0; i < count; i++) {
                const angle = t * speed + (i / count) * Math.PI * 2;
                const ox = sx + Math.cos(angle) * orbitR;
                const oy = sy + Math.sin(angle) * orbitR;
                // Glow ball behind icon
                ctx.globalAlpha = 0.55;
                ctx.beginPath();
                ctx.arc(ox, oy, 7, 0, Math.PI * 2);
                ctx.fillStyle = gColor;
                ctx.fill();
                // Icon
                ctx.globalAlpha = 1;
                ctx.font = '11px sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(topIcon, ox, oy);
            }
            ctx.restore();
        }

        // --- ABILITY ORBS (outer orbit, counter-spin) ---
        const equipped = this.abilities.filter(id => id !== null);
        if (equipped.length > 0) {
            const orbitR = r + 30;
            ctx.save();
            equipped.forEach((abilId, i) => {
                const adef = ABILITY_DEFS[abilId];
                if (!adef) return;
                const angle = -t * 0.85 + (i / equipped.length) * Math.PI * 2;
                const ox = sx + Math.cos(angle) * orbitR;
                const oy = sy + Math.sin(angle) * orbitR;
                const pulse = 0.5 + 0.4 * Math.sin(t * 2.8 + i * 1.4);
                // Glowing orb
                ctx.globalAlpha = pulse;
                ctx.beginPath();
                ctx.arc(ox, oy, 7, 0, Math.PI * 2);
                ctx.fillStyle = adef.color || '#88aaff';
                ctx.fill();
                // Ability icon
                ctx.globalAlpha = 1;
                ctx.font = '9px sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(adef.icon, ox, oy);
            });
            ctx.restore();
        }
    }
}

// ===== DEFAULT CABIN LAYOUT =====
function buildDefaultCabin() {
    const G = 12, rows = 8;
    const grid = [];
    for (let y = 0; y < rows; y++) {
        grid[y] = [];
        for (let x = 0; x < G; x++) {
            if (y === 0 || y === rows-1 || x === 0 || x === G-1) grid[y][x] = 'wall_wood';
            else if (x === 6 && y === rows-1) grid[y][x] = 'door';
            else grid[y][x] = 'floor';
        }
    }
    // Default furniture
    grid[1][1] = 'bed';
    grid[1][2] = 'chest';
    grid[1][G-2] = 'fireplace';
    grid[rows-2][1] = 'rug';
    return grid;
}
