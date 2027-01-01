// Pixel-Ball simulation: a 1000x1000 pixel world mined only by bouncing balls.
'use strict';

const WW = 1000, WH = 1000, TOTAL = WW * WH;
const CHS = 25, CHN = WW / CHS;

const materials = [
  { name: 'DIRT', hp: 2, value: 1, r: 150, g: 100, b: 62 },
  { name: 'CLAY', hp: 6, value: 2, r: 186, g: 108, b: 74 },
  { name: 'STONE', hp: 20, value: 5, r: 122, g: 122, b: 134 },
  { name: 'GRANITE', hp: 60, value: 12, r: 160, g: 112, b: 128 },
  { name: 'BASALT', hp: 120, value: 30, r: 72, g: 78, b: 104 },
  { name: 'OBSIDIAN', hp: 300, value: 80, r: 62, g: 34, b: 96 },
  { name: 'COPPER', hp: 10, value: 10, r: 230, g: 132, b: 60 },
  { name: 'SILVER', hp: 30, value: 30, r: 205, g: 215, b: 230 },
  { name: 'GOLD', hp: 90, value: 80, r: 255, g: 208, b: 40 },
  { name: 'RUBY', hp: 250, value: 200, r: 235, g: 40, b: 84 },
  { name: 'EMERALD', hp: 350, value: 500, r: 40, g: 225, b: 120 },
  { name: 'DIAMOND', hp: 600, value: 1200, r: 120, g: 240, b: 255 },
];
const matHP = materials.map(m => m.hp);

function clamp255(v) { return v < 0 ? 0 : v > 255 ? 255 : v | 0; }
function rgba(r, g, b) { return (0xFF000000 | (clamp255(b) << 16) | (clamp255(g) << 8) | clamp255(r)) >>> 0; }

function hash3(x, y, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
function rand01(x, y, s) { return (hash3(x, y, s) & 0xFFFFFF) / 16777216; }
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = rand01(xi, yi, s), b = rand01(xi + 1, yi, s);
  const c = rand01(xi, yi + 1, s), d = rand01(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, s, oct) {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let o = 0; o < oct; o++) { sum += amp * vnoise(x * f, y * f, s + o * 31); norm += amp; amp *= 0.5; f *= 2; }
  return sum / norm;
}
function shade(c, f) {
  const r = (c & 0xFF) * f, g = ((c >>> 8) & 0xFF) * f, b = ((c >>> 16) & 0xFF) * f;
  return (0xFF000000 | (Math.min(255, b | 0) << 16) | (Math.min(255, g | 0) << 8) | Math.min(255, r | 0)) >>> 0;
}

function fmtNum(v) {
  if (v < 1000) return String(Math.floor(v));
  const units = ['K', 'M', 'B', 'T', 'QA', 'QI', 'SX', 'SP'];
  let x = v, i = -1;
  while (x >= 1000 && i < units.length - 1) { x /= 1000; i++; }
  return x.toFixed(x < 10 ? 2 : x < 100 ? 1 : 0) + units[i];
}
function commas(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

class Disk {
  constructor(r) {
    this.r = r;
    const rr = r * r + r * 0.8;
    this.ext = []; this.cells = [];
    for (let dy = -r; dy <= r; dy++) {
      const w = Math.min(r, Math.floor(Math.sqrt(Math.max(0, rr - dy * dy))));
      this.ext.push(w);
      for (let dx = -w; dx <= w; dx++) this.cells.push(dx, dy);
    }
  }
}
const disks = []; for (let r = 0; r <= 48; r++) disks.push(new Disk(r));

const BASIC = 0, BOMB = 1, DRILL = 2, SEEKER = 3;
const ballColors = [[240, 240, 245], [245, 70, 70], [255, 160, 40], [70, 220, 255]];

const upgradeDefs = [
  { name: '+1 BALL', base: 20, growth: 1.45, maxLevel: 30, color: [235, 235, 240] },
  { name: 'SPEED', base: 50, growth: 1.9, maxLevel: 15, color: [120, 200, 255] },
  { name: 'POWER', base: 100, growth: 1.9, maxLevel: 30, color: [255, 110, 110] },
  { name: 'BALL SIZE', base: 60, growth: 3.2, maxLevel: 5, color: [200, 140, 255] },
  { name: 'PIXEL VALUE', base: 300, growth: 2.4, maxLevel: 30, color: [110, 230, 130] },
  { name: 'BOMB BALL', base: 1500, growth: 2.1, maxLevel: 8, color: [245, 70, 70] },
  { name: 'DRILL BALL', base: 6000, growth: 2.2, maxLevel: 8, color: [255, 160, 40] },
  { name: 'SEEKER BALL', base: 30000, growth: 2.5, maxLevel: 6, color: [70, 220, 255] },
];
const U = { ball: 0, speed: 1, power: 2, size: 3, value: 4, bomb: 5, drill: 6, seeker: 7 };

const SAVE_STATE = 'pixelball.state', SAVE_WORLD = 'pixelball.world';

class Game {
  constructor(seed, fresh) {
    this.hp = new Uint16Array(TOTAL);
    this.mat = new Uint8Array(TOTAL);
    this.base = new Uint32Array(TOTAL);
    this.pixBuf = new ArrayBuffer(TOTAL * 4);
    this.pix = new Uint32Array(this.pixBuf);
    this.chunk = new Int32Array(CHN * CHN);
    this.seed = seed;
    this.mined = 0; this.coins = 0; this.totalEarned = 0;
    this.levels = new Array(upgradeDefs.length).fill(0);
    this.balls = []; this.particles = [];
    this.playTime = 0; this.won = false; this.shake = 0; this.clock = 0;
    this.lastBreakSound = 0; this.lastBoom = 0;
    this.audio = null;
    this.rateBuckets = [0, 0, 0, 0, 0]; this.bucketIdx = 0; this.bucketT = 0; this.curBucket = 0;
    this.bMinX = Infinity; this.bMaxX = -Infinity; this.bMinY = Infinity; this.bMaxY = -Infinity;
    this.lastMined = -1;
    this.valueMult = 1; this.dmgBase = 1; this.radiusBase = 2; this.speedBase = 110;
    this.resetDirty(); this.markAllDirty();
    this.generate();
    this.recalc();
    if (fresh) {
      for (const [x, y] of [[499, 499], [500, 499], [499, 500], [500, 500]]) {
        const i = y * WW + x;
        this.mat[i] = 0;
        const c = this.base[i];
        this.base[i] = rgba(150 + (c & 7), 100 + ((c >>> 8) & 7), 62);
        this.destroy(i, true);
      }
    }
  }

  get coinRate() { return this.rateBuckets.reduce((a, b) => a + b, 0) / 5; }
  get hasMined() { return this.bMinX !== Infinity; }
  get endgame() { return TOTAL - this.mined <= TOTAL / 100; }

  resetDirty() { this.dx0 = WW; this.dy0 = WH; this.dx1 = -1; this.dy1 = -1; this.dirty = false; }
  markAllDirty() { this.dx0 = 0; this.dy0 = 0; this.dx1 = WW - 1; this.dy1 = WH - 1; this.dirty = true; }
  mark(i) {
    const x = i % WW, y = (i / WW) | 0;
    if (x < this.dx0) this.dx0 = x; if (x > this.dx1) this.dx1 = x;
    if (y < this.dy0) this.dy0 = y; if (y > this.dy1) this.dy1 = y;
    this.dirty = true;
  }

  generate() {
    const s = this.seed, mat = this.mat, hp = this.hp, base = this.base, pix = this.pix;
    for (let y = 0; y < WH; y++) {
      for (let x = 0; x < WW; x++) {
        const i = y * WW + x;
        const ddx = (x - 500) / 500, ddy = (y - 500) / 500;
        let d = Math.sqrt(ddx * ddx + ddy * ddy);
        d += (fbm(x / 90, y / 90, s, 4) - 0.5) * 0.35;
        let m = d < 0.28 ? 0 : d < 0.48 ? 1 : d < 0.66 ? 2 : d < 0.84 ? 3 : d < 1.02 ? 4 : 5;
        const ore = fbm(x / 13, y / 13, s + 100, 3);
        if (ore > 0.69) {
          const maxTier = d < 0.15 ? 0 : d < 0.35 ? 1 : d < 0.55 ? 2 : d < 0.75 ? 3 : d < 0.95 ? 4 : 5;
          const pick = vnoise(x / 45, y / 45, s + 7);
          const drop = pick < 0.45 ? 0 : (pick < 0.75 ? 1 : 2);
          m = 6 + Math.max(0, maxTier - drop);
        }
        mat[i] = m;
        const mm = materials[m];
        hp[i] = mm.hp;
        const t = fbm(x / 7, y / 7, s + 50, 2);
        let f = 0.76 + 0.46 * t;
        if (m >= 6 && hash3(x, y, s + 11) % 11 === 0) f += 0.35;
        const j = (hash3(x, y, s + 9) % 17) - 8;
        const c = rgba(Math.trunc(mm.r * f) + j, Math.trunc(mm.g * f) + j, Math.trunc(mm.b * f) + j);
        base[i] = c; pix[i] = c;
      }
    }
    this.chunk.fill(CHS * CHS);
    this.mined = 0;
    this.markAllDirty();
  }

  rebuildFromHP() {
    this.mined = 0;
    this.chunk.fill(0);
    for (let i = 0; i < TOTAL; i++) {
      const h = this.hp[i];
      if (h === 0) { this.pix[i] = this.emptyColor(i); this.mined++; this.trackBox(i); }
      else {
        this.chunk[(((i / WW) | 0) / CHS | 0) * CHN + ((i % WW) / CHS | 0)]++;
        const mx = matHP[this.mat[i]];
        this.pix[i] = h < mx ? shade(this.base[i], 0.4 + 0.6 * h / mx) : this.base[i];
      }
    }
    this.markAllDirty();
  }

  emptyColor(i) {
    const c = this.base[i];
    const r = c & 0xFF, g = (c >>> 8) & 0xFF, b = (c >>> 16) & 0xFF;
    const n = hash3(i, 7, 3) & 3;
    return rgba(10 + ((r / 10) | 0) + n, 9 + ((g / 10) | 0) + n, 20 + ((b / 9) | 0) + n);
  }

  recalc() {
    this.valueMult = Math.pow(1.3, this.levels[U.value]);
    const p = this.levels[U.power];
    this.dmgBase = 1 + p + ((p * p / 4) | 0);
    this.radiusBase = this.levels[U.size];
    this.speedBase = 60 * Math.pow(1.08, this.levels[U.speed]);
  }
  radius() { return this.radiusBase; }
  speed(k) { return k === DRILL ? this.speedBase * 0.8 : k === SEEKER ? this.speedBase * 1.15 : this.speedBase; }
  damageFor(k) { return k === DRILL ? this.dmgBase * 2 : this.dmgBase; }
  count(k) { let n = 0; for (const b of this.balls) if (b.kind === k) n++; return n; }

  cost(u) {
    if (u === U.ball && this.levels[u] === 0) return 4;
    const n = u === U.ball ? this.levels[u] - 1 : this.levels[u];
    return upgradeDefs[u].base * Math.pow(upgradeDefs[u].growth, n);
  }
  isMaxed(u) { return this.levels[u] >= upgradeDefs[u].maxLevel; }
  canBuy(u) { return !this.isMaxed(u) && this.coins >= this.cost(u); }
  buy(u) {
    if (!(u >= 0 && u < upgradeDefs.length) || !this.canBuy(u)) { this.audio && this.audio.deny(); return false; }
    this.coins -= this.cost(u);
    this.levels[u]++;
    this.recalc();
    if (u === U.ball) this.spawnBall(BASIC);
    else if (u === U.bomb) this.spawnBall(BOMB);
    else if (u === U.drill) this.spawnBall(DRILL);
    else if (u === U.seeker) this.spawnBall(SEEKER);
    this.audio && this.audio.buy();
    return true;
  }
  spawnBall(k) {
    let x = 500, y = 500;
    if (this.balls.length) { const o = this.balls[(Math.random() * this.balls.length) | 0]; x = o.x; y = o.y; }
    const a = Math.random() * 2 * Math.PI;
    const b = { x, y, dx: Math.cos(a), dy: Math.sin(a), kind: k, hits: 0, seekT: 0, target: -1, trail: [] };
    this.fixDir(b);
    this.balls.push(b);
  }

  damage(i, d) {
    const h = this.hp[i];
    if (h === 0) return 0;
    if (d >= h) { this.destroy(i, false); return 2; }
    const nh = h - d;
    this.hp[i] = nh;
    this.pix[i] = shade(this.base[i], 0.4 + 0.6 * nh / matHP[this.mat[i]]);
    this.mark(i);
    return 1;
  }

  destroy(i, quiet) {
    this.hp[i] = 0;
    const m = this.mat[i], col = this.base[i];
    this.pix[i] = this.emptyColor(i);
    this.mined++;
    this.chunk[(((i / WW) | 0) / CHS | 0) * CHN + ((i % WW) / CHS | 0)]--;
    this.trackBox(i);
    const v = materials[m].value * this.valueMult;
    this.coins += v; this.totalEarned += v; this.curBucket += v;
    this.mark(i);
    if (!quiet) {
      if (this.particles.length < 900 && Math.random() < (m >= 6 ? 0.8 : 0.22)) {
        this.particles.push({ x: i % WW + 0.5, y: ((i / WW) | 0) + 0.5, vx: Math.random() * 90 - 45,
          vy: -10 - Math.random() * 80, life: 0.35 + Math.random() * 0.55, color: col });
      }
      if (this.clock - this.lastBreakSound > 0.035) { this.lastBreakSound = this.clock; this.audio && this.audio.breakSound(m); }
    }
    if (this.mined >= TOTAL && !this.won) { this.won = true; this.audio && this.audio.win(); }
  }

  trackBox(i) {
    const x = i % WW, y = (i / WW) | 0;
    if (x < this.bMinX) this.bMinX = x; if (x > this.bMaxX) this.bMaxX = x;
    if (y < this.bMinY) this.bMinY = y; if (y > this.bMaxY) this.bMaxY = y;
    this.lastMined = i;
  }

  mineDisk(cx, cy, r, dmg, quiet) {
    const c = disks[Math.min(r, disks.length - 1)].cells;
    for (let k = 0; k < c.length; k += 2) {
      const x = cx + c[k], y = cy + c[k + 1];
      if (x < 0 || y < 0 || x >= WW || y >= WH) continue;
      const i = y * WW + x, h = this.hp[i];
      if (h === 0) continue;
      if (quiet && dmg >= h) this.destroy(i, true); else this.damage(i, dmg);
    }
  }

  explode(cx, cy, r) {
    const R = Math.min(40, 8 + r * 2);
    this.mineDisk(cx, cy, R, this.dmgBase * 4, false);
    this.shake = Math.max(this.shake, 0.18);
    if (this.clock - this.lastBoom > 0.12) { this.lastBoom = this.clock; this.audio && this.audio.boom(); }
    for (let n = 0; n < 18 && this.particles.length < 1100; n++) {
      const a = Math.random() * 2 * Math.PI, sp = 40 + Math.random() * 120;
      this.particles.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.3 + Math.random() * 0.4,
        color: rgba(255, 120 + ((Math.random() * 111) | 0), 40) });
    }
  }

  update(dt) {
    this.clock += dt;
    if (!this.won) this.playTime += dt;
    this.shake = Math.max(0, this.shake - dt);
    for (const b of this.balls) {
      this.updateBall(b, dt);
      b.trail.push([b.x, b.y]);
      if (b.trail.length > 5) b.trail.shift();
    }
    const ps = this.particles;
    let j = 0;
    while (j < ps.length) {
      const p = ps[j];
      p.life -= dt;
      if (p.life <= 0) { ps[j] = ps[ps.length - 1]; ps.pop(); continue; }
      p.vy += 260 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      j++;
    }
    this.bucketT += dt;
    if (this.bucketT >= 1) {
      this.rateBuckets[this.bucketIdx] = this.curBucket;
      this.bucketIdx = (this.bucketIdx + 1) % this.rateBuckets.length;
      this.curBucket = 0; this.bucketT -= 1;
    }
  }

  fixDir(b) {
    let dx = b.dx, dy = b.dy;
    if (Math.abs(dx) < 0.2) dx = dx < 0 ? -0.2 : 0.2;
    if (Math.abs(dy) < 0.2) dy = dy < 0 ? -0.2 : 0.2;
    const l = Math.sqrt(dx * dx + dy * dy);
    b.dx = dx / l; b.dy = dy / l;
  }
  jitter(b) {
    const a = Math.random() * 0.24 - 0.12, c = Math.cos(a), s = Math.sin(a);
    let dx = b.dx * c - b.dy * s, dy = b.dx * s + b.dy * c;
    if ((dx < 0) !== (b.dx < 0)) dx = -dx;
    if ((dy < 0) !== (b.dy < 0)) dy = -dy;
    b.dx = dx; b.dy = dy;
    this.fixDir(b);
  }

  updateBall(b, dt) {
    const r = this.radius(b.kind);
    const lo = 0.5, hi = WW - 0.5;
    b.x = Math.min(Math.max(b.x, lo), hi);
    b.y = Math.min(Math.max(b.y, lo), hi);
    if (b.kind === SEEKER || this.endgame) this.steer(b, dt);
    const disk = disks[r], dmg = this.damageFor(b.kind);
    const dist = this.speed(b.kind) * dt;
    const n = Math.max(1, Math.ceil(dist / 0.7));
    const st = dist / n;
    for (let k = 0; k < n; k++) {
      const nx = b.x + b.dx * st;
      const cx = Math.trunc(b.x), ncx = Math.trunc(nx);
      if (ncx !== cx) {
        if (ncx < 0 || ncx >= WW) { b.dx = -b.dx; this.jitter(b); }
        else if (this.edgeHit(ncx, Math.trunc(b.y), ncx > cx ? 1 : -1, 0, disk, dmg, b)) { b.dx = -b.dx; this.jitter(b); }
        else b.x = nx;
      } else b.x = nx;
      const ny = b.y + b.dy * st;
      const cy = Math.trunc(b.y), ncy = Math.trunc(ny);
      if (ncy !== cy) {
        if (ncy < 0 || ncy >= WH) { b.dy = -b.dy; this.jitter(b); }
        else if (this.edgeHit(Math.trunc(b.x), ncy, 0, ncy > cy ? 1 : -1, disk, dmg, b)) { b.dy = -b.dy; this.jitter(b); }
        else b.y = ny;
      } else b.y = ny;
    }
  }

  edgeHit(cx, cy, sx, sy, d, dmg, b) {
    const r = d.r;
    let any = false, survived = false;
    for (let k = 0; k <= 2 * r; k++) {
      const off = k - r, e = d.ext[k];
      const x = sx !== 0 ? cx + sx * e : cx + off;
      const y = sx !== 0 ? cy + off : cy + sy * e;
      if (x < 0 || y < 0 || x >= WW || y >= WH) continue;
      const i = y * WW + x;
      if (this.hp[i] !== 0) { any = true; if (this.damage(i, dmg) === 1) survived = true; }
    }
    if (!any) return false;
    b.hits++;
    if (b.kind === BOMB && b.hits % 10 === 0) this.explode(cx, cy, r);
    if (b.kind === DRILL && !survived) return false;
    return true;
  }

  steer(b, dt) {
    b.seekT -= dt;
    if (b.target < 0 || this.hp[b.target] === 0 || b.seekT <= 0) { b.target = this.findTarget(b.x, b.y); b.seekT = 1; }
    if (b.target < 0) return;
    const tx = b.target % WW + 0.5, ty = ((b.target / WW) | 0) + 0.5;
    let vx = tx - b.x, vy = ty - b.y;
    const l = Math.sqrt(vx * vx + vy * vy);
    if (l < 0.001) return;
    vx /= l; vy /= l;
    const k = Math.min(1, dt * 2.5);
    const dx = b.dx + (vx - b.dx) * k, dy = b.dy + (vy - b.dy) * k;
    const m = Math.sqrt(dx * dx + dy * dy);
    if (m > 0.001) { b.dx = dx / m; b.dy = dy / m; }
  }

  findTarget(x, y) {
    let best = -1, bestD = Infinity;
    for (let c = 0; c < this.chunk.length; c++) {
      if (this.chunk[c] <= 0) continue;
      const ccx = (c % CHN) * CHS + (CHS >> 1), ccy = ((c / CHN) | 0) * CHS + (CHS >> 1);
      const d = (ccx - x) * (ccx - x) + (ccy - y) * (ccy - y);
      if (d < bestD) { bestD = d; best = c; }
    }
    if (best < 0) return -1;
    const x0 = (best % CHN) * CHS, y0 = ((best / CHN) | 0) * CHS;
    let bi = -1; bestD = Infinity;
    for (let yy = y0; yy < y0 + CHS; yy++) for (let xx = x0; xx < x0 + CHS; xx++) {
      const i = yy * WW + xx;
      if (this.hp[i] !== 0) {
        const d = (xx - x) * (xx - x) + (yy - y) * (yy - y);
        if (d < bestD) { bestD = d; bi = i; }
      }
    }
    return bi;
  }

  // ---- Save / load (localStorage). World HP is run-length encoded + base64.
  save() {
    if (Game.noSave) return;
    const st = { seed: this.seed, coins: this.coins, totalEarned: this.totalEarned, levels: this.levels,
      playTime: this.playTime, won: this.won, version: 3,
      balls: this.balls.map(b => [b.x, b.y, b.dx, b.dy, b.kind]) };
    try {
      localStorage.setItem(SAVE_WORLD, encodeHP(this.hp));
      localStorage.setItem(SAVE_STATE, JSON.stringify(st));
    } catch (e) { console.warn('save failed', e); }
  }
  static load() {
    if (Game.noSave) return null;
    let st, hp;
    try {
      st = JSON.parse(localStorage.getItem(SAVE_STATE) || 'null');
      const w = localStorage.getItem(SAVE_WORLD);
      if (!st || st.version !== 3 || !w) return null;
      hp = decodeHP(w);
      if (!hp) return null;
    } catch (e) { return null; }
    const g = new Game(st.seed, false);
    g.hp.set(hp);
    g.rebuildFromHP();
    g.coins = st.coins; g.totalEarned = st.totalEarned;
    st.levels.forEach((v, k) => { if (k < g.levels.length) g.levels[k] = v; });
    g.playTime = st.playTime; g.won = st.won;
    g.recalc();
    for (const a of st.balls || []) if (a.length === 5)
      g.balls.push({ x: a[0], y: a[1], dx: a[2], dy: a[3], kind: a[4] | 0, hits: 0, seekT: 0, target: -1, trail: [] });
    return g;
  }
  static deleteSave() { try { localStorage.removeItem(SAVE_STATE); localStorage.removeItem(SAVE_WORLD); } catch (e) {} }
}
Game.noSave = /[?&]nosave/.test(location.search);

function encodeHP(hp) {
  const out = [];
  let i = 0;
  while (i < TOTAL) {
    const v = hp[i]; let n = 1;
    while (i + n < TOTAL && hp[i + n] === v && n < 65535) n++;
    out.push(v, n); i += n;
  }
  const u16 = Uint16Array.from(out);
  const bytes = new Uint8Array(u16.buffer);
  let s = '';
  for (let k = 0; k < bytes.length; k += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(k, k + 0x8000));
  return btoa(s);
}
function decodeHP(str) {
  const bin = atob(str);
  const bytes = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
  const u16 = new Uint16Array(bytes.buffer, 0, bytes.length >> 1);
  const hp = new Uint16Array(TOTAL);
  let p = 0;
  for (let k = 0; k + 1 < u16.length; k += 2) {
    const v = u16[k], n = u16[k + 1];
    if (p + n > TOTAL) return null;
    hp.fill(v, p, p + n); p += n;
  }
  return p === TOTAL ? hp : null;
}
