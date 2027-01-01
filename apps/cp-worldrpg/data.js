// ===== NUMBER SYSTEM =====
// Supports formatting from 1 to 1 decillion (10^33)
const NUM_SFX = ['','K','M','B','T','Qa','Qi','Sx','Sp','Oc','No',
    'De','UDe','DDe','TDe','QaDe','QiDe','SxDe','SpDe','OcDe','NoDe',
    'Vi','UVi','DVi','TVi','QaVi','QiVi','SxVi','SpVi','OcVi','NoVi','Dc'];

function fmt(n) {
    if (n === undefined || n === null || isNaN(n)) return '0';
    if (n < 0) return '-' + fmt(-n);
    if (n < 1000) return Math.floor(n).toString();
    const mag = Math.min(Math.floor(Math.log10(n) / 3), NUM_SFX.length - 1);
    const val = n / Math.pow(1000, mag);
    return (val < 10 ? val.toFixed(2) : val < 100 ? val.toFixed(1) : Math.floor(val)) + NUM_SFX[mag];
}
function fmtC(n) { // comma format for coins display
    if (n < 1000) return Math.floor(n).toString();
    return fmt(n);
}

// ===== STAT SCALING =====
// Stats scale exponentially — reaches 1 decillion around level 550
const STAT_GROWTH = 1.14;   // per level multiplier
function scaleVal(base, level) {
    return base * Math.pow(STAT_GROWTH, level - 1);
}
function calcHP(level)   { return Math.max(10,  scaleVal(10, level)); }
function calcAtk(level)  { return [scaleVal(4,level), scaleVal(8,level)]; }  // [min, max] — base 4-8
function calcDef(level)  { return Math.max(4,  scaleVal(4, level)); }
function calcRng(level)  { return Math.max(3,  3 + (level - 1) * 0.02); }   // range in tiles
function xpForLevel(lv)  { return Math.floor(50 * lv * Math.pow(1.1, lv * 0.05)); }

// ===== TILE SYSTEM =====
const TILE_SIZE = 48;
const T = { GRASS:0, DIRT:1, PATH:2, TREE:3, ROCK:4, WATER:5, SAND:6,
    CLOUD:7, STORM:8, LIGHTNING_FLOOR:9, WALL:10, CABIN:11, DOOR:12,
    PORTAL:13, SHALLOW:14, LAVA:15, CRYSTAL:16, VOID:17, CABIN_FLOOR:18 };

const TILE_INFO = {
    [T.GRASS]:      { c:'#3d6b44', solid:false },
    [T.DIRT]:       { c:'#7a5a28', solid:false },
    [T.PATH]:       { c:'#8a7050', solid:false },
    [T.TREE]:       { c:'#1e4d18', solid:true,  deco:'🌲' },
    [T.ROCK]:       { c:'#555566', solid:true,  deco:'🪨' },
    [T.WATER]:      { c:'#145080', solid:true  },
    [T.SAND]:       { c:'#b89858', solid:false },
    [T.CLOUD]:      { c:'#c8dff0', solid:false },
    [T.STORM]:      { c:'#445058', solid:false },
    [T.LIGHTNING_FLOOR]:{ c:'#160a28', solid:false },
    [T.WALL]:       { c:'#606070', solid:true  },
    [T.CABIN]:      { c:'#7a4e28', solid:true  },
    [T.DOOR]:       { c:'#a06038', solid:false },
    [T.PORTAL]:     { c:'#5a18d0', solid:false, glow:true },
    [T.SHALLOW]:    { c:'#3a80b8', solid:false },
    [T.LAVA]:       { c:'#cc3300', solid:true  },
    [T.CRYSTAL]:    { c:'#44cc88', solid:true,  deco:'💎' },
    [T.VOID]:       { c:'#080810', solid:true  },
    [T.CABIN_FLOOR]:{ c:'#5a4030', solid:false },
};

// ===== AREAS =====
const AREAS = {
    land: {
        id:'land', name:'Land Area', icon:'🌿', color:'#3d6b44',
        minLevel:1, recLevel:1, unlockLevel:1,
        enemyTypes:['peasant','soldier','knight','general'],
        bgColor:'#2a4a2e',
    },
    sea: {
        id:'sea', name:'Sea Area', icon:'🌊', color:'#145080',
        minLevel:20, recLevel:30, unlockLevel:20,
        enemyTypes:['sailor','pirate','captain','admiral'],
        bgColor:'#0d2a4a',
    },
    air: {
        id:'air', name:'Air Area', icon:'☁️', color:'#5599cc',
        minLevel:100, recLevel:150, unlockLevel:100,
        enemyTypes:['scout','aviator','ace','bomber'],
        bgColor:'#1a3a5c',
    },
    lightning: {
        id:'lightning', name:'Lightning Area', icon:'⚡', color:'#7020b0',
        minLevel:400, recLevel:500, unlockLevel:400,
        enemyTypes:['sparker','striker','stormcaller','lightning_god'],
        bgColor:'#100820',
    },
};

// ===== MAP TYPES =====
const MAP_TYPES = {
    practice: { id:'practice', name:'Combat Practice', icon:'⚔️', enemyLevelMult:0.8, enemyCount:6,  coinMult:1.0, xpMult:1.0 },
    war:      { id:'war',      name:'War',              icon:'🏳️', enemyLevelMult:1.0, enemyCount:14, coinMult:1.5, xpMult:1.5 },
    elites:   { id:'elites',   name:'Elites',           icon:'🌟', enemyLevelMult:1.8, enemyCount:5,  coinMult:3.0, xpMult:2.5 },
    boss:     { id:'boss',     name:'Boss',             icon:'💀', enemyLevelMult:3.0, enemyCount:1,  coinMult:8.0, xpMult:5.0 },
    home:     { id:'home',     name:'Home',             icon:'🏡', enemyLevelMult:0,   enemyCount:0,  coinMult:0,   xpMult:0   },
};

// ===== ENEMY TYPES =====
const ENEMY_DEFS = {
    // Land
    peasant:    { name:'Peasant',       icon:'👨‍🌾', color:'#8b7040', hpMult:1.0, atkMult:1.0, defMult:1.0, xpMult:1.0 },
    soldier:    { name:'Soldier',       icon:'🪖',  color:'#606870', hpMult:1.5, atkMult:1.2, defMult:1.4, xpMult:2.0 },
    knight:     { name:'Knight',        icon:'⚔️',  color:'#888090', hpMult:2.5, atkMult:1.8, defMult:2.0, xpMult:4.0 },
    general:    { name:'General',       icon:'🎖️',  color:'#a08040', hpMult:5.0, atkMult:2.5, defMult:3.0, xpMult:8.0 },
    // Sea
    sailor:     { name:'Sailor',        icon:'⚓',  color:'#4477aa', hpMult:1.2, atkMult:1.0, defMult:0.9, xpMult:1.2 },
    pirate:     { name:'Pirate',        icon:'🏴‍☠️', color:'#222244', hpMult:1.8, atkMult:1.5, defMult:1.2, xpMult:2.5 },
    captain:    { name:'Captain',       icon:'🚢',  color:'#aa4422', hpMult:3.0, atkMult:2.0, defMult:1.8, xpMult:5.0 },
    admiral:    { name:'Admiral',       icon:'🌊',  color:'#224488', hpMult:6.0, atkMult:3.0, defMult:3.5, xpMult:10.0 },
    // Air
    scout:      { name:'Scout',         icon:'🛩️',  color:'#88aacc', hpMult:0.8, atkMult:1.2, defMult:0.8, xpMult:1.5 },
    aviator:    { name:'Aviator',       icon:'✈️',  color:'#aaccee', hpMult:1.4, atkMult:1.8, defMult:1.0, xpMult:3.0 },
    ace:        { name:'Ace Pilot',     icon:'🚀',  color:'#ccddff', hpMult:2.8, atkMult:2.5, defMult:1.5, xpMult:6.0 },
    bomber:     { name:'Bomber',        icon:'💣',  color:'#445566', hpMult:7.0, atkMult:4.0, defMult:2.5, xpMult:12.0 },
    // Lightning
    sparker:    { name:'Sparker',       icon:'⚡',  color:'#ddcc00', hpMult:1.5, atkMult:2.0, defMult:1.2, xpMult:2.0 },
    striker:    { name:'Striker',       icon:'🌩️',  color:'#9966ff', hpMult:3.0, atkMult:3.5, defMult:2.0, xpMult:5.0 },
    stormcaller:{ name:'Stormcaller',   icon:'🌪️',  color:'#6644cc', hpMult:6.0, atkMult:5.0, defMult:3.0, xpMult:10.0 },
    lightning_god:{ name:'Lightning God',icon:'☈',  color:'#ffff44', hpMult:15.0,atkMult:8.0, defMult:6.0, xpMult:20.0 },
};

// ===== ABILITIES =====
const ABILITY_DEFS = {
    fireball:   { name:'Fireball',      icon:'☄️',  color:'#ff6600',
        desc:'Fire a fireball dealing 3× attack damage.',
        stats:'Dmg: 3× ATK | Range: 7 tiles | Cooldown: 3s',
        cd:3000, type:'projectile', dmgMult:3.0, range:7, projSpeed:5, shopCost:0 },
    shield:     { name:'Iron Shield',   icon:'🛡️',  color:'#8899bb',
        desc:'Boost defense by 200% for 3 seconds.',
        stats:'DEF ×3 | Duration: 3s | Cooldown: 10s',
        cd:10000, type:'buff', defMult:3.0, duration:3000, shopCost:0 },
    thunder:    { name:'Thunder',       icon:'⚡',  color:'#ffee00',
        desc:'Strike all nearby enemies with lightning.',
        stats:'Dmg: 2.5× ATK | Radius: 3 tiles | Cooldown: 4s',
        cd:4000, type:'aoe', dmgMult:2.5, radius:3, shopCost:0 },
    dash:       { name:'Wind Dash',     icon:'💨',  color:'#88ccff',
        desc:'Dash through enemies dealing damage.',
        stats:'Dmg: 2× ATK | Distance: 5 tiles | Cooldown: 5s',
        cd:5000, type:'dash', dmgMult:2.0, dashDist:5, shopCost:0 },
    heal:       { name:'Nature Heal',   icon:'🌿',  color:'#44cc44',
        desc:'Restore 30% of max HP instantly.',
        stats:'Heal: 30% HP | Cooldown: 12s',
        cd:12000, type:'heal', healPct:0.30, shopCost:0 },
    grenade:    { name:'Grenade',       icon:'💣',  color:'#aa6600',
        desc:'Throw an explosive with 2-tile blast radius.',
        stats:'Dmg: 4× ATK | AOE: 2 tiles | Cooldown: 6s',
        cd:6000, type:'throwable', dmgMult:4.0, radius:2, shopCost:600 },
    cyclone:    { name:'Cyclone',       icon:'🌪️',  color:'#aaddff',
        desc:'Spin attack hitting all enemies nearby 5×.',
        stats:'Dmg: 1.5× ATK (×5 hits) | Cooldown: 4s',
        cd:4000, type:'aoe', dmgMult:1.5, hits:5, radius:2.5, shopCost:800 },
    frostbolt:  { name:'Frost Bolt',    icon:'❄️',  color:'#aaddff',
        desc:'Fire a slow projectile that freezes the target.',
        stats:'Dmg: 2× ATK | Freeze: 2s | Cooldown: 3.5s',
        cd:3500, type:'projectile', dmgMult:2.0, range:8, freeze:2000, projSpeed:4, shopCost:500 },
};

// ===== SHOP ITEMS =====
const SHOP_ITEMS = {
    weapons: [
        { id:'w1', name:'Short Sword',  icon:'🗡️',  desc:'+3 ATK',   atkBonus:3,  cost:80    },
        { id:'w2', name:'Long Sword',   icon:'⚔️',   desc:'+8 ATK',   atkBonus:8,  cost:300   },
        { id:'w3', name:'Battle Axe',   icon:'🪓',   desc:'+18 ATK',  atkBonus:18, cost:900   },
        { id:'w4', name:'War Hammer',   icon:'🔨',   desc:'+40 ATK',  atkBonus:40, cost:3000  },
        { id:'w5', name:'Dragon Blade', icon:'🐉',   desc:'+120 ATK', atkBonus:120,cost:15000 },
    ],
    armor: [
        { id:'a1', name:'Leather Armor',icon:'🧥',   desc:'+3 DEF, +20 HP',  defBonus:3,  hpBonus:20,  cost:80    },
        { id:'a2', name:'Chain Mail',   icon:'🪬',   desc:'+8 DEF, +60 HP',  defBonus:8,  hpBonus:60,  cost:350   },
        { id:'a3', name:'Plate Armor',  icon:'🛡️',   desc:'+20 DEF, +150 HP',defBonus:20, hpBonus:150, cost:1200  },
        { id:'a4', name:'Dragon Scale', icon:'🐉',   desc:'+60 DEF, +500 HP',defBonus:60, hpBonus:500, cost:8000  },
        { id:'a5', name:'God Armor',    icon:'👑',   desc:'+200 DEF, +2K HP',defBonus:200,hpBonus:2000,cost:50000 },
    ],
    abilities: [
        ...Object.entries(ABILITY_DEFS)
            .filter(([,d]) => d.shopCost > 0)
            .map(([id,d]) => ({ id:`ab_${id}`, name:d.name, icon:d.icon, desc:d.desc, abilityId:id, cost:d.shopCost }))
    ],
    cabin: [
        { id:'c1', name:'Wooden Wall',  icon:'🪵',   desc:'Basic defense wall',      cabinTile:'wall_wood',  defVal:10,  cost:15   },
        { id:'c2', name:'Stone Wall',   icon:'🧱',   desc:'Strong stone wall',       cabinTile:'wall_stone', defVal:40,  cost:60   },
        { id:'c3', name:'Archer Tower', icon:'🏹',   desc:'Shoots arrows at raiders',cabinTile:'tower',      defVal:80,  cost:250  },
        { id:'c4', name:'Spike Trap',   icon:'⚙️',   desc:'Damages raiders on contact',cabinTile:'trap',     defVal:50,  cost:150  },
        { id:'c5', name:'Rug',          icon:'🟥',   desc:'Decorative floor rug',    cabinTile:'rug',        defVal:0,   cost:25   },
        { id:'c6', name:'Fireplace',    icon:'🔥',   desc:'Cozy fireplace',          cabinTile:'fireplace',  defVal:0,   cost:50   },
        { id:'c7', name:'Flag',         icon:'🚩',   desc:'Claim your territory',    cabinTile:'flag',       defVal:0,   cost:10   },
        { id:'c8', name:'Chest',        icon:'📦',   desc:'Store extra coins',       cabinTile:'chest',      defVal:0,   cost:100  },
    ],
    potions: [
        { id:'p1', name:'Small Potion', icon:'🧪',   desc:'Restore 30% HP',  healPct:0.30, cost:50   },
        { id:'p2', name:'Large Potion', icon:'⚗️',   desc:'Restore 70% HP',  healPct:0.70, cost:150  },
        { id:'p3', name:'Elixir',       icon:'💊',   desc:'Full HP restore',  healPct:1.00, cost:400  },
        { id:'p4', name:'XP Boost',     icon:'⭐',   desc:'+25% XP for 2 min',xpBoost:0.25,cost:200  },
        { id:'p5', name:'Coin Boost',   icon:'💰',   desc:'+50% coins 2 min', coinBoost:0.5,cost:300  },
    ],
};

// ===== CABIN TILE TYPES =====
const CABIN_TILE_DEFS = {
    empty:       { icon:'',   color:'#2a1e14', label:'Empty',     solid:false },
    wall_wood:   { icon:'🪵', color:'#5a3820', label:'Wood Wall', solid:true  },
    wall_stone:  { icon:'🧱', color:'#445',    label:'Stone Wall',solid:true  },
    tower:       { icon:'🏹', color:'#334',    label:'Arch Tower',solid:true  },
    trap:        { icon:'⚙️', color:'#343',    label:'Spike Trap',solid:false },
    rug:         { icon:'🟥', color:'#502020', label:'Rug',        solid:false },
    fireplace:   { icon:'🔥', color:'#503010', label:'Fireplace',  solid:true  },
    flag:        { icon:'🚩', color:'#304030', label:'Flag',       solid:false },
    chest:       { icon:'📦', color:'#604020', label:'Chest',      solid:true  },
    bed:         { icon:'🛏️', color:'#3a2810', label:'Bed',        solid:true  },
    door:        { icon:'🚪', color:'#604828', label:'Door',       solid:false },
    floor:       { icon:'',   color:'#3a2810', label:'Floor',      solid:false },
};

// Pseudo-random for map gen (seeded)
function mkRand(seed) {
    let s = seed | 0;
    return () => { s = (s * 1664525 + 1013904223) & 0x7fffffff; return s / 0x7fffffff; };
}

// ===== COUNTRY → GAME STATS =====
function countryToGameStats(country) {
    const s = country.stats;
    return {
        hpMult:    0.7 + (s.military / 99) * 0.5 + (s.economy / 99) * 0.3,
        atkMult:   0.7 + (s.military / 99) * 0.4 + (s.airForce / 99) * 0.3,
        defMult:   0.7 + (s.navy / 99) * 0.4 + (s.military / 99) * 0.2,
        rangeBonus: Math.floor((s.airForce / 99) * 2 + (s.cyber / 99) * 1),
        speedBonus: (s.cyber / 99) * 0.5,
    };
}

function getCountryAbility(country) {
    const s = country.stats;
    if (s.nuclear >= 20)  return 'fireball';
    if (s.cyber >= 60)    return 'frostbolt';
    if (s.airForce >= 70) return 'thunder';
    if (s.navy >= 70)     return 'shield';
    if (s.economy >= 80)  return 'heal';
    return 'cyclone';
}

function getEnemyCountryPool(areaId, excludeCode) {
    if (typeof COUNTRIES === 'undefined') return [];
    const filters = {
        land:      c => typeof powerRating !== 'undefined' ? powerRating(c.stats) < 55 : true,
        sea:       c => c.stats.navy >= 15,
        air:       c => c.stats.airForce >= 20,
        lightning: c => typeof powerRating !== 'undefined' ? powerRating(c.stats) >= 40 : c.stats.military >= 50,
    };
    const f = filters[areaId] || (() => true);
    return COUNTRIES.filter(c => c.code !== excludeCode && f(c));
}
