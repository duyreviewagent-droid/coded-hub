// Mine a Mountain — everything you can find, buy and upgrade.
// Depth rules: `y` is world height in metres. The valley floor is ~0 m, the peak ~34 m, bedrock at -14 m.
// The deeper the rock, the rarer (and the harder) it gets.

export const RARITY = {
  common:    { name: 'Common',    color: '#c9c3b8' },
  uncommon:  { name: 'Uncommon',  color: '#6fd36a' },
  rare:      { name: 'Rare',      color: '#4fa8ff' },
  epic:      { name: 'Epic',      color: '#c374ff' },
  legendary: { name: 'Legendary', color: '#ffc531' },
};

// kind: how the piece is drawn (see world.js pieceGeometry)
// w(y): how likely a deposit at height y is this item (relative weight)
const band = (lo, hi, peak = 1, soft = 4) => y => {
  if (y < lo - soft || y > hi + soft) return 0;
  const a = Math.min(1, (y - (lo - soft)) / soft), b = Math.min(1, ((hi + soft) - y) / soft);
  return peak * Math.min(a, b);
};
export const ITEMS = [
  { id: 'coal',      name: 'Coal',             rarity: 'common',    value: 4,     kind: 'lump',    color: 0x1b1a19, fleck: 0x3a3836, rough: 0.55, metal: 0.1, w: band(-6, 40, 10), qty: [2, 5], desc: 'Black, sooty, burns hot. The bread and butter of every miner.' },
  { id: 'copper',    name: 'Copper Ore',       rarity: 'common',    value: 9,     kind: 'lump',    color: 0x5d4a3c, fleck: 0x2f9e7e, fleck2: 0xc8763c, rough: 0.7, metal: 0.3, w: band(-4, 30, 7), qty: [2, 4], desc: 'Malachite-green streaks and orange copper glints.' },
  { id: 'iron',      name: 'Iron Ore',         rarity: 'common',    value: 13,    kind: 'lump',    color: 0x6b3f2c, fleck: 0x9c5a3a, fleck2: 0x2d2a2a, rough: 0.8, metal: 0.35, w: band(-8, 26, 7), qty: [2, 4], desc: 'Heavy rust-red hematite. Smells like blood and rain.' },
  { id: 'quartz',    name: 'Quartz Crystal',   rarity: 'uncommon',  value: 26,    kind: 'crystal', color: 0xf2f0ec, rough: 0.08, metal: 0, glow: 0.04, w: band(-10, 36, 4), qty: [1, 4], desc: 'Clear six-sided points that ring when tapped.' },
  { id: 'silver',    name: 'Silver Ore',       rarity: 'uncommon',  value: 48,    kind: 'nugget',  color: 0xd9dde2, rough: 0.28, metal: 1, w: band(-10, 14, 3.2), qty: [1, 3], desc: 'Native silver wires twisted through the rock.' },
  { id: 'gold',      name: 'Gold Nugget',      rarity: 'rare',      value: 140,   kind: 'nugget',  color: 0xffc23a, rough: 0.22, metal: 1, w: band(-14, 8, 1.3), qty: [1, 3], desc: 'Fat, buttery, unmistakable. Gold fever is real.' },
  { id: 'amethyst',  name: 'Amethyst',         rarity: 'rare',      value: 210,   kind: 'crystal', color: 0x9b4fe0, rough: 0.06, metal: 0, glow: 0.08, w: band(-14, 6, 0.6), qty: [1, 3], desc: 'Violet quartz. Found lining hidden geodes.' },
  { id: 'fossil',    name: 'Ammonite Fossil',  rarity: 'rare',      value: 380,   kind: 'fossil',  color: 0xb59a74, rough: 0.75, metal: 0, w: band(2, 22, 0.9, 6), qty: [1, 1], desc: 'A sea creature, 200 million years old, on a mountain.' },
  { id: 'topaz',     name: 'Topaz',            rarity: 'epic',      value: 420,   kind: 'crystal', color: 0xffa23a, rough: 0.05, metal: 0, glow: 0.1, w: band(-14, 0, 0.35), qty: [1, 2], desc: 'Warm amber crystal, hard enough to scratch glass.' },
  { id: 'emerald',   name: 'Emerald',          rarity: 'epic',      value: 780,   kind: 'crystal', color: 0x18c26a, rough: 0.05, metal: 0, glow: 0.12, w: band(-14, -3, 0.28), qty: [1, 2], desc: 'Deep green beryl. Worth more than gold, gram for gram.' },
  { id: 'sapphire',  name: 'Sapphire',         rarity: 'epic',      value: 1050,  kind: 'crystal', color: 0x2350ff, rough: 0.04, metal: 0, glow: 0.12, w: band(-14, -5, 0.22), qty: [1, 2], desc: 'Cornflower blue corundum.' },
  { id: 'ruby',      name: 'Ruby',             rarity: 'epic',      value: 1300,  kind: 'crystal', color: 0xe0103a, rough: 0.04, metal: 0, glow: 0.14, w: band(-14, -7, 0.18), qty: [1, 2], desc: 'Pigeon-blood red. The king of gems.' },
  { id: 'trex',      name: 'Dinosaur Tooth',   rarity: 'legendary', value: 2600,  kind: 'tooth',   color: 0x8a6a48, rough: 0.6, metal: 0, w: band(-4, 10, 0.05, 4), qty: [1, 1], desc: 'A serrated tooth the size of a banana.' },
  { id: 'diamond',   name: 'Diamond',          rarity: 'legendary', value: 3600,  kind: 'diamond', color: 0xe8f6ff, rough: 0.0, metal: 0, glow: 0.2, w: band(-14, -9, 0.09, 3), qty: [1, 1], desc: 'Carbon squeezed for a billion years. Flawless.' },
  { id: 'meteorite', name: 'Meteorite',        rarity: 'legendary', value: 9000,  kind: 'meteor',  color: 0x3a3631, rough: 0.35, metal: 0.9, w: y => 0.012, qty: [1, 1], desc: 'Iron-nickel from space, pitted by its fall through the sky.' },
];
export const ITEM = Object.fromEntries(ITEMS.map(i => [i.id, i]));

// things lying around on the mountain's surface (found by looking around, not by digging)
export const RELICS = [
  { id: 'lantern',  name: "Old Miner's Lantern", rarity: 'uncommon', value: 60,   desc: 'Rusty, but the glass is still whole.' },
  { id: 'arrow',    name: 'Flint Arrowhead',     rarity: 'uncommon', value: 90,   desc: 'Knapped by hand thousands of years ago.' },
  { id: 'pan',      name: "Prospector's Gold Pan", rarity: 'rare',  value: 180,  desc: 'Dented steel pan. A few flakes still stuck in the ridges.' },
  { id: 'watch',    name: 'Lost Pocket Watch',   rarity: 'rare',     value: 450,  desc: 'Engraved "To W., 1898". It still ticks.' },
  { id: 'horn',     name: 'Ibex Horn',           rarity: 'rare',     value: 300,  desc: 'Ridged and curved, bleached by the sun.' },
  { id: 'chest',    name: 'Buried Strongbox',    rarity: 'legendary', value: 5000, desc: 'Padlocked. Heavy. Full of old gold coins.' },
];
export const RELIC = Object.fromEntries(RELICS.map(i => [i.id, i]));

export const PICKS = [
  { id: 'rusty',    name: 'Rusty Pickaxe',        price: 0,       power: 1,   radius: 1.05, speed: 1.0,  head: 0x5a4130, handle: 0x6b4a2b, desc: 'Found it in a ditch. It mostly works.' },
  { id: 'iron',     name: 'Iron Pickaxe',         price: 220,     power: 2,   radius: 1.1,  speed: 1.05, head: 0x7c7f84, handle: 0x7a5432, desc: 'Honest forged iron.' },
  { id: 'steel',    name: 'Steel Pickaxe',        price: 1400,    power: 4,   radius: 1.15, speed: 1.12, head: 0xb4b9c0, handle: 0x6a4527, desc: 'Drop-forged steel with a hickory handle.' },
  { id: 'tempered', name: 'Tempered Pickaxe',     price: 6500,    power: 7,   radius: 1.2,  speed: 1.2,  head: 0x4d5a6b, handle: 0x3b2a1e, desc: 'Heat-treated blue steel. Bites granite.' },
  { id: 'titanium', name: 'Titanium Pickaxe',     price: 26000,   power: 12,  radius: 1.28, speed: 1.32, head: 0xa9b2bb, handle: 0x222326, desc: 'Light as a feather, hard as a hammer.' },
  { id: 'carbide',  name: 'Carbide-Tipped Pick',  price: 95000,   power: 20,  radius: 1.36, speed: 1.45, head: 0x31343a, handle: 0xd8a429, desc: 'Tungsten carbide teeth. Basalt is butter.' },
  { id: 'diamond',  name: 'Diamond-Edge Pick',    price: 360000,  power: 34,  radius: 1.45, speed: 1.6,  head: 0xcfeaf7, handle: 0x15181c, desc: 'Industrial diamonds bonded to the edge.' },
  { id: 'hammer',   name: 'Pneumatic Jackhammer', price: 1400000, power: 60,  radius: 1.6,  speed: 2.2,  head: 0xd94a1e, handle: 0x222222, desc: 'Brrrrrrrrt. The mountain fears you.' },
];
export const PICK = Object.fromEntries(PICKS.map(p => [p.id, p]));

// upgrades: cost(level) = base * growth^level
export const UPGRADES = [
  { id: 'speed',  name: 'Stamina',        icon: 'speed',  base: 60,   growth: 1.75, max: 12, desc: lv => `Swing ${Math.round(lv * 10)}% faster` },
  { id: 'power',  name: 'Strong Arms',    icon: 'power',  base: 90,   growth: 1.9,  max: 12, desc: lv => `+${lv * 25}% hit strength` },
  { id: 'reach',  name: 'Wide Swings',    icon: 'reach',  base: 140,  growth: 2.0,  max: 8,  desc: lv => `Dig ${lv * 6}% wider` },
  { id: 'sense',  name: 'Headlamp & Ear', icon: 'sense',  base: 120,  growth: 1.85, max: 10, desc: lv => `Spot ores ${(3 + lv * 1.4).toFixed(1)} m through rock` },
  { id: 'luck',   name: 'Lucky Charm',    icon: 'luck',   base: 250,  growth: 2.1,  max: 10, desc: lv => `+${lv * 8}% extra finds per vein` },
  { id: 'haggle', name: 'Haggling',       icon: 'haggle', base: 200,  growth: 1.95, max: 10, desc: lv => `Sell for +${lv * 8}%` },
  { id: 'rubble', name: 'Rock Crusher',   icon: 'rubble', base: 80,   growth: 1.7,  max: 15, desc: lv => `Rubble pays +${lv * 30}%` },
  { id: 'blast',  name: 'Bigger Blasts',  icon: 'blast',  base: 400,  growth: 2.2,  max: 6,  desc: lv => `Dynamite radius ${(3 + lv * 0.45).toFixed(1)} m` },
];
export const UPG = Object.fromEntries(UPGRADES.map(u => [u.id, u]));
export const upgCost = (u, lv) => Math.round(u.base * Math.pow(u.growth, lv));

export const DYNAMITE_PRICE = 45;

// rock layers by height (with wavy strata). hardness = pickaxe power needed for one-hit digs.
export const ROCKS = [
  null,
  { id: 'soil',      name: 'Topsoil',   hard: 0.6, pay: 0.4, color: [0.36, 0.27, 0.19] },
  { id: 'granite',   name: 'Granite',   hard: 3,   pay: 1.3, color: [0.58, 0.56, 0.54] },
  { id: 'sandstone', name: 'Sandstone', hard: 1.6, pay: 0.9, color: [0.64, 0.52, 0.38] },
  { id: 'shale',     name: 'Shale',     hard: 4.5, pay: 1.8, color: [0.38, 0.39, 0.42] },
  { id: 'basalt',    name: 'Basalt',    hard: 9,   pay: 3.2, color: [0.21, 0.21, 0.22] },
  { id: 'gneiss',    name: 'Kimberlite', hard: 16, pay: 5.5, color: [0.22, 0.27, 0.27] },
  { id: 'bedrock',   name: 'Bedrock',   hard: 1e9, pay: 0,   color: [0.1, 0.1, 0.11] },
];

export const fmt = n => {
  n = Math.floor(n);
  if (n < 10000) return n.toLocaleString('en-US');
  const u = [['T', 1e12], ['B', 1e9], ['M', 1e6], ['K', 1e3]];
  for (const [s, v] of u) if (n >= v) return (n / v).toFixed(n / v < 100 ? 2 : 1).replace(/\.0+$/, '') + s;
  return String(n);
};
