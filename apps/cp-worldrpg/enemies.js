// ===== ENEMY =====
const ENEMY_RADIUS = 13;
const ENEMY_SPEED  = 1.6;
const CHASE_RANGE  = 7  * TILE_SIZE;
const ATTACK_RANGE = 1.4 * TILE_SIZE;
const AI = { IDLE:0, WANDER:1, CHASE:2, ATTACK:3 };

class Enemy {
    constructor(def, level, x, y) {
        this.type  = def;   // ENEMY_DEF object (icon, color, name, etc.)
        this.level = level;
        this.x = x; this.y = y;
        this.radius = ENEMY_RADIUS + (def.hpMult > 3 ? 5 : 0);

        this.maxHP = Math.floor(calcHP(level) * def.hpMult);
        this.hp    = this.maxHP;
        this.atkMin = Math.floor(calcAtk(level)[0] * def.atkMult);
        this.atkMax = Math.floor(calcAtk(level)[1] * def.atkMult);
        this.def    = Math.floor(calcDef(level) * def.defMult); // defense stat
        this.speed  = ENEMY_SPEED * (def.hpMult < 1.5 ? 1.2 : def.hpMult > 4 ? 0.7 : 1.0);

        this.state = AI.WANDER;
        this.wanderTargetX = x;
        this.wanderTargetY = y;
        this.wanderTimer = 0;
        this.attackTimer = 0;
        this.attackCooldown = 1200 + Math.random() * 500;
        this.dir = 0;
        this.hitFlash = 0;
        this.dead = false;
        this.deathTimer = 0;
        this.xpReward   = Math.floor(xpForLevel(level) * 0.08 * def.xpMult);
        this.coinReward = Math.floor(5 * level * def.xpMult * (1 + level * 0.05));
        this.bossGlow = def.hpMult >= 8;
        this.countryDef = null; // set by spawnEnemies for country skin
    }

    update(dt, player, map) {
        if (this.dead) { this.deathTimer += dt; return; }
        if (this.hitFlash > 0) this.hitFlash -= dt;
        if (this.attackTimer > 0) this.attackTimer = Math.max(0, this.attackTimer - dt);

        const dist = Math.hypot(player.x - this.x, player.y - this.y);

        if (dist < CHASE_RANGE) {
            this.state = dist < ATTACK_RANGE ? AI.ATTACK : AI.CHASE;
        } else {
            this.state = AI.WANDER;
        }

        if (this.state === AI.ATTACK) {
            if (this.attackTimer <= 0) {
                this.attackTimer = this.attackCooldown;
                return true; // signals attack
            }
        } else if (this.state === AI.CHASE) {
            this._moveTo(player.x, player.y, dt, map);
        } else {
            // Wander
            this.wanderTimer -= dt;
            if (this.wanderTimer <= 0) {
                this.wanderTimer = 1500 + Math.random() * 2000;
                const angle = Math.random() * Math.PI * 2;
                const dist2 = TILE_SIZE * (2 + Math.random() * 4);
                this.wanderTargetX = this.x + Math.cos(angle) * dist2;
                this.wanderTargetY = this.y + Math.sin(angle) * dist2;
            }
            this._moveTo(this.wanderTargetX, this.wanderTargetY, dt, map);
        }
        return false;
    }

    _moveTo(tx, ty, dt, map) {
        const dx = tx - this.x, dy = ty - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist < this.speed) return;
        const nx = dx / dist, ny = dy / dist;
        this.dir = Math.atan2(dy, dx);
        const spd = this.speed * (dt / 16);
        const newX = this.x + nx * spd, newY = this.y + ny * spd;
        if (!isSolid(map, newX, this.y)) this.x = newX;
        if (!isSolid(map, this.x, newY)) this.y = newY;
    }

    takeDamage(amount) {
        const dmg = Math.max(1, amount - this.def * 0.25);
        this.hp = Math.max(0, this.hp - dmg);
        this.hitFlash = 180;
        if (this.hp <= 0) this.dead = true;
        return dmg;
    }

    rollDamage() {
        return this.atkMin + Math.floor(Math.random() * (this.atkMax - this.atkMin + 1));
    }

    render(ctx, camX, camY) {
        const sx = this.x - camX, sy = this.y - camY;
        const r  = this.radius;

        // Off-screen cull
        if (sx < -r * 2 || sy < -r * 2 || sx > ctx.canvas.width + r * 2 || sy > ctx.canvas.height + r * 2) return;

        const flash = this.hitFlash > 0;

        // Death fade
        if (this.dead) {
            ctx.save();
            ctx.globalAlpha = Math.max(0, 1 - this.deathTimer / 500);
        }

        // Boss glow
        if (this.bossGlow) {
            ctx.save();
            ctx.beginPath(); ctx.arc(sx, sy, r + 10, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(255,100,0,0.4)'; ctx.lineWidth = 4; ctx.stroke();
            ctx.restore();
        }

        // Body
        ctx.save();
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        const baseColor = this.type.color || '#cc4444';
        const grad = ctx.createRadialGradient(sx - r*0.3, sy - r*0.3, 1, sx, sy, r);
        grad.addColorStop(0, flash ? '#ffffff' : shiftColor(baseColor, 60));
        grad.addColorStop(1, flash ? '#ff8888' : baseColor);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.strokeStyle = flash ? '#ffffff' : shiftColor(baseColor, 30);
        ctx.lineWidth = 2;
        ctx.stroke();

        // Icon: country flag if available, else enemy type icon
        ctx.font = `${r * 0.9}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(this.countryDef ? this.countryDef.flag : this.type.icon, sx, sy);
        ctx.restore();

        if (this.dead) { ctx.restore(); return; }

        // Country name label
        if (this.countryDef) {
            ctx.fillStyle = 'rgba(255,255,255,0.75)';
            ctx.font = '7px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(this.countryDef.name.slice(0, 12), sx, sy + r + 5);
        }

        // HP bar
        const bw = 32, bh = 4;
        const bx = sx - bw/2, by = sy - r - 10;
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = this.hp / this.maxHP > 0.5 ? '#ff3333' : '#ff8800';
        ctx.fillRect(bx, by, bw * (this.hp / this.maxHP), bh);

        // Level badge
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.beginPath();
        const lbx = sx + r - 4, lby = sy - r - 4;
        ctx.fillRect(lbx - 14, lby - 7, 28, 12);
        ctx.fillStyle = levelColor(this.level);
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`LV${fmt(this.level)}`, lbx, lby + 1);
    }
}

function shiftColor(hex, amount) {
    const r = parseInt(hex.slice(1,3), 16), g = parseInt(hex.slice(3,5), 16), b = parseInt(hex.slice(5,7), 16);
    const clamp = v => Math.max(0, Math.min(255, v));
    return `rgb(${clamp(r+amount)},${clamp(g+amount)},${clamp(b+amount)})`;
}

function levelColor(lv) {
    if (lv < 10)  return '#aaaaaa';
    if (lv < 30)  return '#44cc44';
    if (lv < 80)  return '#44aaff';
    if (lv < 200) return '#cc44ff';
    if (lv < 500) return '#ffaa00';
    return '#ff4400';
}

function spawnEnemies(map, playerLevel, playerCountryCode) {
    const area = AREAS[map.areaId];
    const mapType = MAP_TYPES[map.mapTypeId];
    if (!area || !mapType || mapType.enemyCount === 0) return [];

    const enemies = [];
    const types = area.enemyTypes;

    // Build country pool for enemy skins
    const countryPool = getEnemyCountryPool(map.areaId, playerCountryCode || '');

    for (const sp of map.enemySpawns) {
        const levelMult = mapType.enemyLevelMult;
        const variance = playerLevel * 0.3;
        const enemyLevel = Math.max(1, Math.floor(playerLevel * levelMult + (Math.random() - 0.5) * variance));

        const typeIdx = Math.min(types.length - 1,
            Math.floor((enemyLevel / (playerLevel * levelMult + 1)) * types.length));
        const typeKey = types[Math.min(typeIdx, types.length - 1)];
        const def = ENEMY_DEFS[typeKey] || ENEMY_DEFS['soldier'];

        const enemy = new Enemy(def, enemyLevel, sp.x, sp.y);

        // Assign country skin
        if (countryPool.length > 0) {
            enemy.countryDef = countryPool[Math.floor(Math.random() * countryPool.length)];
        }

        enemies.push(enemy);
    }

    // Boss: make last enemy significantly stronger
    if (map.mapTypeId === 'boss' && enemies.length > 0) {
        const boss = enemies[enemies.length - 1];
        boss.radius += 8;
        boss.bossGlow = true;
    }

    return enemies;
}

// ===== PROJECTILE =====
class Projectile {
    constructor(x, y, targetX, targetY, speed, color, damage, ownedByPlayer, radius, freeze) {
        this.x = x; this.y = y;
        const dx = targetX - x, dy = targetY - y;
        const dist = Math.hypot(dx, dy) || 1;
        this.vx = (dx / dist) * speed;
        this.vy = (dy / dist) * speed;
        this.color = color;
        this.damage = damage;
        this.player = ownedByPlayer;
        this.radius = radius || 7;
        this.freeze = freeze || 0;
        this.alive = true;
        this.trail = [];
        this.maxTrail = 6;
    }

    update(map) {
        this.trail.push({ x: this.x, y: this.y });
        if (this.trail.length > this.maxTrail) this.trail.shift();
        this.x += this.vx; this.y += this.vy;
        if (isSolid(map, this.x, this.y)) this.alive = false;
    }

    render(ctx, camX, camY) {
        const sx = this.x - camX, sy = this.y - camY;
        // Trail
        for (let i = 0; i < this.trail.length; i++) {
            const alpha = i / this.trail.length * 0.5;
            ctx.beginPath();
            ctx.arc(this.trail[i].x - camX, this.trail[i].y - camY, this.radius * (i / this.trail.length), 0, Math.PI * 2);
            ctx.fillStyle = this.color + Math.floor(alpha * 255).toString(16).padStart(2, '0');
            ctx.fill();
        }
        // Head
        ctx.beginPath();
        ctx.arc(sx, sy, this.radius, 0, Math.PI * 2);
        const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, this.radius);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(1, this.color);
        ctx.fillStyle = grad;
        ctx.fill();
        // Glow
        ctx.shadowColor = this.color;
        ctx.shadowBlur = 10;
        ctx.fill();
        ctx.shadowBlur = 0;
    }
}

// ===== DAMAGE NUMBER PARTICLE =====
class DamageNumber {
    constructor(x, y, text, color) {
        this.x = x; this.y = y;
        this.text = text; this.color = color;
        this.age = 0; this.maxAge = 1200;
        this.vy = -1.2;
    }
    update(dt) { this.age += dt; this.y += this.vy * (dt / 16); }
    get alive() { return this.age < this.maxAge; }
    render(ctx, camX, camY) {
        const alpha = 1 - this.age / this.maxAge;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `bold ${12 + (this.color === '#ffff00' ? 4 : 0)}px sans-serif`;
        ctx.fillStyle = this.color;
        ctx.textAlign = 'center';
        ctx.fillText(this.text, this.x - camX, this.y - camY);
        ctx.restore();
    }
}
