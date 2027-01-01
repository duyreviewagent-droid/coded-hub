// LEAVES-rolling — what can come out of a roll, what it's worth, and what you can buy.
// Plain data (no three.js), so node can simulate the economy.

export const RARITIES = [
  { name: 'Common', color: '#b9c0b2', weight: 55 },
  { name: 'Uncommon', color: '#5fd16a', weight: 25 },
  { name: 'Rare', color: '#3f9bff', weight: 12 },
  { name: 'Epic', color: '#b45cff', weight: 5.5 },
  { name: 'Legendary', color: '#ffb02e', weight: 2 },
  { name: 'Mythic', color: '#ff3d5a', weight: 0.45 },
  { name: 'Secret', color: '#ffffff', weight: 0.05 },
];

// per rarity: price of one fallen leaf, sprigs on a full-grown tree, seconds for a picked sprig to grow back,
// seconds from sapling to full size
export const TIER = [
  { value: 1, sprigs: 70, regrow: 60, grow: 70 },
  { value: 3, sprigs: 80, regrow: 66, grow: 130 },
  { value: 8, sprigs: 90, regrow: 72, grow: 210 },
  { value: 22, sprigs: 100, regrow: 80, grow: 330 },
  { value: 70, sprigs: 110, regrow: 90, grow: 480 },
  { value: 260, sprigs: 120, regrow: 100, grow: 700 },
  { value: 1300, sprigs: 130, regrow: 110, grow: 900 },
];
export const LEAVES_PER_SPRIG = 2;   // a picked sprig drops this many leaves to rake up

// Real trees. `leaf` = shape drawn in the leaf atlas, `bark` = bark look, form = how it branches.
//   colors: [summer leaf colour, second colour mixed in]
export const SPECIES = [
  { id: 'birch', name: 'Silver Birch', latin: 'Betula pendula', r: 0, leaf: 'birch', bark: 'birch', colors: ['#6f9a3a', '#86ad45'], form: 'birch' },
  { id: 'oak', name: 'English Oak', latin: 'Quercus robur', r: 0, leaf: 'oak', bark: 'brown', colors: ['#4f7a2c', '#5f8a33'], form: 'oak' },
  { id: 'linden', name: 'Small-leaved Lime', latin: 'Tilia cordata', r: 0, leaf: 'heart', bark: 'brown', colors: ['#5d8d34', '#76a140'], form: 'round' },
  { id: 'smaple', name: 'Sugar Maple', latin: 'Acer saccharum', r: 1, leaf: 'maple', bark: 'brown', colors: ['#5a8a2e', '#c9a12c'], form: 'round' },
  { id: 'willow', name: 'Weeping Willow', latin: 'Salix babylonica', r: 1, leaf: 'willow', bark: 'willow', colors: ['#88a83e', '#a1b84e'], form: 'weeping' },
  { id: 'beech', name: 'European Beech', latin: 'Fagus sylvatica', r: 1, leaf: 'oval', bark: 'beech', colors: ['#3f6d24', '#567f2c'], form: 'oak' },
  { id: 'rmaple', name: 'Red Maple', latin: 'Acer rubrum', r: 2, leaf: 'maple', bark: 'brown', colors: ['#b8321f', '#d4542a'], form: 'round' },
  { id: 'ginkgo', name: 'Ginkgo', latin: 'Ginkgo biloba', r: 2, leaf: 'fan', bark: 'brown', colors: ['#e3b62b', '#c9c23a'], form: 'upright' },
  { id: 'aspen', name: 'Quaking Aspen', latin: 'Populus tremuloides', r: 2, leaf: 'round', bark: 'birch', colors: ['#d7c13a', '#a8b540'], form: 'birch' },
  { id: 'jmaple', name: 'Japanese Maple', latin: 'Acer palmatum', r: 3, leaf: 'fine', bark: 'beech', colors: ['#a3141f', '#d22a2a'], form: 'spread' },
  { id: 'cherry', name: 'Cherry Blossom', latin: 'Prunus serrulata', r: 3, leaf: 'blossom', bark: 'cherry', colors: ['#f4b6c8', '#fbd3df'], form: 'spread' },
  { id: 'jacaranda', name: 'Jacaranda', latin: 'Jacaranda mimosifolia', r: 4, leaf: 'bells', bark: 'brown', colors: ['#8b6ad8', '#a487e6'], form: 'spread' },
  { id: 'eucalyptus', name: 'Rainbow Eucalyptus', latin: 'Eucalyptus deglupta', r: 4, leaf: 'lance', bark: 'rainbow', colors: ['#5f8f4a', '#77a35a'], form: 'upright' },
  { id: 'dragon', name: 'Dragon Blood Tree', latin: 'Dracaena cinnabari', r: 5, leaf: 'sword', bark: 'dragon', colors: ['#3e6b34', '#4f7d3d'], form: 'umbrella' },
  { id: 'bristlecone', name: 'Methuselah Bristlecone', latin: 'Pinus longaeva', r: 6, leaf: 'needle', bark: 'bristle', colors: ['#3d5f43', '#4b7550'], form: 'gnarled' },
];

// a roll can also come out as a rarer colour of the same tree
export const VARIANTS = [
  { id: 'normal', name: '', mult: 1, chance: 0 },
  { id: 'autumn', name: 'Autumn', mult: 2, chance: 0.08, colors: ['#d4651c', '#e9a326'] },
  { id: 'golden', name: 'Golden', mult: 6, chance: 0.012, colors: ['#ffd24a', '#ffe58a'] },
];

export const UPGRADES = [
  { id: 'fert', name: 'Fertilizer', desc: 'Trees grow and regrow leaves faster', base: 90, k: 1.75, max: 10, fx: l => `+${l * 20}% speed` },
  { id: 'polish', name: 'Leaf Polish', desc: 'Every leaf sells for more', base: 140, k: 1.85, max: 15, fx: l => `+${l * 25}% price` },
  { id: 'yard', name: 'Bigger Yard', desc: 'Room for one more tree', base: 250, k: 2.3, max: 9, fx: l => `${3 + l} trees` },
  { id: 'rake', name: 'Wider Rake', desc: 'Rake up leaves in a wider sweep', base: 60, k: 1.7, max: 8, fx: l => `${rakeRadius(l).toFixed(2)} m sweep` },
  { id: 'luck', name: 'Four-leaf Clover', desc: 'Rarer trees come out of rolls', base: 220, k: 2.15, max: 10, fx: l => `×${luckMult(l, 4).toFixed(1)} Legendary odds` },
  { id: 'cheap', name: 'Bulk Seeds', desc: 'Rolls cost less', base: 350, k: 2.4, max: 6, fx: l => `−${Math.round((1 - 0.9 ** l) * 100)}% roll price` },
  { id: 'breeze', name: 'Breeze Machine', desc: 'A gust shakes every tree now and then', base: 500, k: 2.25, max: 8, fx: l => l ? `every ${breezeEvery(l)} s` : 'off' },
  { id: 'blower', name: 'Leaf Blower', desc: 'Blows fallen leaves into your bag by itself', base: 900, k: 2.4, max: 8, fx: l => l ? `every ${blowerEvery(l)} s` : 'off' },
];
export const rakeRadius = l => 0.75 + l * 0.3;
export const luckMult = (l, r) => Math.pow(1 + 0.3 * l, r * 0.5);
export const breezeEvery = l => Math.max(6, 42 - l * 4.5);
export const blowerEvery = l => Math.max(4, 32 - l * 3.5);
export const upgradeCost = (u, l) => Math.round(u.base * Math.pow(u.k, l));
export const rollCost = (rolls, cheap) => Math.round(40 * Math.pow(1.16, rolls) * Math.pow(0.9, cheap));
export const growthSpeed = fert => 1 + fert * 0.2;
export const priceMult = polish => 1 + polish * 0.25;

// one roll: rarity first (luck tilts it), then a species of that rarity, then maybe a variant
export function roll(luck, rnd = Math.random) {
  const w = RARITIES.map((r, i) => r.weight * luckMult(luck, i));
  let x = rnd() * w.reduce((a, b) => a + b), r = 0;
  while (x > w[r] && r < w.length - 1) { x -= w[r]; r++; }
  const pool = SPECIES.filter(s => s.r === r);
  const sp = pool[Math.floor(rnd() * pool.length)];
  const v = rnd();
  const variant = v < VARIANTS[2].chance * (1 + luck * 0.15) ? 'golden' : v < (VARIANTS[1].chance + VARIANTS[2].chance) * (1 + luck * 0.08) ? 'autumn' : 'normal';
  return { sp: sp.id, variant };
}
export const speciesById = id => SPECIES.find(s => s.id === id);
export const variantById = id => VARIANTS.find(v => v.id === id);
// price of one leaf of this tree
export const leafValue = (sp, variant, polish) => TIER[speciesById(sp).r].value * variantById(variant).mult * priceMult(polish);
export const odds = luck => { const w = RARITIES.map((r, i) => r.weight * luckMult(luck, i)), s = w.reduce((a, b) => a + b); return w.map(x => x / s); };
