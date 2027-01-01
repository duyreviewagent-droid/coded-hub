// The Hunter-Legends — loot. Eight rarities from Trash to HUNTER, four kinds of gear (melee, bow, armor,
// artifact), perks, names, prices in diamonds, and the 3D models that the hunter actually holds and wears.
import * as THREE from 'three';
import { metalTex, leatherTex } from './tex.js';

export const RARITIES = [
  { id: 'trash', name: 'Trash', col: '#8a7d6b', hex: 0x8a7d6b, mult: 0.7, perks: 0, w: 220, salvage: 1 },
  { id: 'common', name: 'Common', col: '#e4e4e0', hex: 0xe4e4e0, mult: 1.0, perks: 0, w: 380, salvage: 3 },
  { id: 'uncommon', name: 'Uncommon', col: '#5fd35f', hex: 0x5fd35f, mult: 1.15, perks: 1, w: 210, salvage: 6 },
  { id: 'rare', name: 'Rare', col: '#4aa3ff', hex: 0x4aa3ff, mult: 1.35, perks: 1, w: 110, salvage: 12 },
  { id: 'unique', name: 'Unique', col: '#b06bff', hex: 0xb06bff, mult: 1.6, perks: 2, w: 48, salvage: 25 },
  { id: 'legendary', name: 'Legendary', col: '#ffae2e', hex: 0xffae2e, mult: 1.95, perks: 3, w: 18, salvage: 60 },
  { id: 'mythic', name: 'Mythic', col: '#ff3f5e', hex: 0xff3f5e, mult: 2.4, perks: 3, w: 5, salvage: 150 },
  { id: 'hunter', name: 'HUNTER', col: '#ffd34a', hex: 0xffd34a, mult: 3.2, perks: 4, w: 0.4, salvage: 500 },
];
export const R = Object.fromEntries(RARITIES.map((r, i) => [r.id, i]));

// ---- base gear ----
// melee: dmg per hit, spd = swings per second, reach in metres, arc in degrees, style picks the animation set
export const MELEE = [
  { id: 'sword', name: 'Sword', dmg: 10, spd: 1.9, reach: 2.2, arc: 110, style: 'light' },
  { id: 'katana', name: 'Katana', dmg: 9, spd: 2.4, reach: 2.4, arc: 100, style: 'light' },
  { id: 'daggers', name: 'Twin Daggers', dmg: 6, spd: 3.4, reach: 1.7, arc: 90, style: 'light', dual: true },
  { id: 'axe', name: 'Axe', dmg: 15, spd: 1.35, reach: 2.2, arc: 120, style: 'heavy' },
  { id: 'broadsword', name: 'Broadsword', dmg: 20, spd: 1.0, reach: 2.6, arc: 150, style: 'heavy' },
  { id: 'hammer', name: 'War Hammer', dmg: 26, spd: 0.8, reach: 2.3, arc: 360, style: 'heavy', slam: true },
  { id: 'spear', name: 'Spear', dmg: 11, spd: 1.8, reach: 3.3, arc: 40, style: 'thrust' },
  { id: 'scythe', name: 'Scythe', dmg: 13, spd: 1.4, reach: 2.9, arc: 200, style: 'heavy' },
  { id: 'mace', name: 'Mace', dmg: 14, spd: 1.5, reach: 2.0, arc: 110, style: 'light', stun: true },
  // more bases, built from the same shapes at other sizes (shape = model, scale = [width, length])
  { id: 'rapier', name: 'Rapier', shape: 'sword', scale: [0.5, 1.15], dmg: 7, spd: 2.9, reach: 2.4, arc: 70, style: 'light' },
  { id: 'greatsword', name: 'Greatsword', shape: 'broadsword', scale: [1.15, 1.2], dmg: 24, spd: 0.85, reach: 2.9, arc: 160, style: 'heavy' },
  { id: 'cutlass', name: 'Cutlass', shape: 'katana', scale: [1.5, 0.85], dmg: 10, spd: 2.2, reach: 2.1, arc: 120, style: 'light' },
  { id: 'falchion', name: 'Falchion', shape: 'sword', scale: [1.6, 0.9], dmg: 12, spd: 1.8, reach: 2.1, arc: 115, style: 'light' },
  { id: 'cleaver', name: 'Cleaver', shape: 'axe', scale: [1.2, 0.7], dmg: 13, spd: 1.6, reach: 1.9, arc: 110, style: 'light' },
  { id: 'battleaxe', name: 'Battle Axe', shape: 'axe', scale: [1.35, 1.25], dmg: 19, spd: 1.1, reach: 2.5, arc: 140, style: 'heavy' },
  { id: 'halberd', name: 'Halberd', shape: 'spear', scale: [1.4, 1.05], dmg: 15, spd: 1.35, reach: 3.4, arc: 60, style: 'thrust' },
  { id: 'trident', name: 'Trident', shape: 'spear', scale: [1.8, 0.95], dmg: 12, spd: 1.6, reach: 3.1, arc: 50, style: 'thrust' },
  { id: 'glaive', name: 'Glaive', shape: 'scythe', scale: [0.7, 1.1], dmg: 14, spd: 1.5, reach: 3.0, arc: 170, style: 'heavy' },
  { id: 'maul', name: 'Maul', shape: 'hammer', scale: [1.3, 1.15], dmg: 31, spd: 0.7, reach: 2.4, arc: 360, style: 'heavy', slam: true },
  { id: 'warpick', name: 'War Pick', shape: 'hammer', scale: [0.75, 0.9], dmg: 18, spd: 1.2, reach: 2.2, arc: 110, style: 'heavy', stun: true },
  { id: 'club', name: 'Spiked Club', shape: 'mace', scale: [1.3, 1.1], dmg: 12, spd: 1.6, reach: 2.0, arc: 110, style: 'light', stun: true },
  { id: 'morningstar', name: 'Morning Star', shape: 'mace', scale: [1.5, 1.3], dmg: 17, spd: 1.2, reach: 2.3, arc: 130, style: 'heavy', stun: true },
  { id: 'sickles', name: 'Twin Sickles', shape: 'daggers', scale: [1.4, 1.1], dmg: 7, spd: 3.0, reach: 1.9, arc: 120, style: 'light', dual: true },
  { id: 'claws', name: 'Iron Claws', shape: 'daggers', scale: [1.2, 0.65], dmg: 5, spd: 4.0, reach: 1.5, arc: 100, style: 'light', dual: true },
];
// bows: dmg per arrow at full draw, draw = seconds to full draw, shots = arrows per release
export const BOWS = [
  { id: 'shortbow', name: 'Shortbow', dmg: 12, draw: 0.45, shots: 1, speed: 34 },
  { id: 'huntingbow', name: 'Hunting Bow', dmg: 18, draw: 0.7, shots: 1, speed: 40 },
  { id: 'longbow', name: 'Longbow', dmg: 30, draw: 1.1, shots: 1, speed: 52 },
  { id: 'twinbow', name: 'Twin Bow', dmg: 13, draw: 0.75, shots: 2, speed: 38 },
  { id: 'crossbow', name: 'Crossbow', dmg: 34, draw: 1.0, shots: 1, speed: 60, pierce: 2 },
  { id: 'harp', name: 'Harp Crossbow', dmg: 16, draw: 1.0, shots: 5, speed: 46 },
  { id: 'recurve', name: 'Recurve Bow', shape: 'huntingbow', scale: [1.2, 1.0], dmg: 21, draw: 0.6, shots: 1, speed: 46 },
  { id: 'warbow', name: 'War Bow', shape: 'longbow', scale: [1.2, 1.15], dmg: 38, draw: 1.35, shots: 1, speed: 58 },
  { id: 'elvenbow', name: 'Elven Bow', shape: 'longbow', scale: [0.8, 1.0], dmg: 24, draw: 0.55, shots: 1, speed: 56 },
  { id: 'tribow', name: 'Triple Bow', shape: 'twinbow', scale: [1.1, 1.0], dmg: 11, draw: 0.85, shots: 3, speed: 38 },
  { id: 'handxbow', name: 'Hand Crossbow', shape: 'crossbow', scale: [0.7, 0.7], dmg: 20, draw: 0.5, shots: 1, speed: 52, pierce: 1 },
  { id: 'heavyxbow', name: 'Heavy Crossbow', shape: 'crossbow', scale: [1.25, 1.2], dmg: 48, draw: 1.5, shots: 1, speed: 66, pierce: 3 },
];
// armor: def = fraction of damage stopped, hp bonus, spd = move speed bonus. look = how it dresses the hunter
export const ARMORS = [
  { id: 'leather', name: 'Leather Tunic', def: 0.10, hp: 10, spd: 0.06, look: 'leather' },
  { id: 'garb', name: "Hunter's Garb", def: 0.14, hp: 15, spd: 0.08, look: 'garb' },
  { id: 'chain', name: 'Chainmail', def: 0.20, hp: 20, spd: 0, look: 'chain' },
  { id: 'scale', name: 'Scale Mail', def: 0.24, hp: 25, spd: -0.02, look: 'scale' },
  { id: 'plate', name: 'Plate Armor', def: 0.30, hp: 35, spd: -0.06, look: 'plate' },
  { id: 'shadow', name: 'Shadow Cloak', def: 0.16, hp: 10, spd: 0.14, look: 'shadow' },
  { id: 'bone', name: 'Bone Armor', def: 0.22, hp: 30, spd: 0, look: 'bone' },
  { id: 'gambeson', name: 'Gambeson', def: 0.12, hp: 16, spd: 0.04, look: 'leather', dye: [0x2a2620, 0x9a8e74] },
  { id: 'wolfhide', name: 'Wolfhide Coat', def: 0.13, hp: 18, spd: 0.07, look: 'leather', dye: [0x1a1a1a, 0x6a6a68] },
  { id: 'ranger', name: "Ranger's Cloak", def: 0.13, hp: 12, spd: 0.11, look: 'garb', dye: [0x14200e, 0x4a6a32] },
  { id: 'hauberk', name: 'Mail Hauberk', def: 0.22, hp: 24, spd: -0.01, look: 'chain', dye: [0x2a2a30, 0x8a8a96] },
  { id: 'brigandine', name: 'Brigandine', def: 0.23, hp: 22, spd: 0.02, look: 'scale', dye: [0x3a1010, 0x8a3a2a] },
  { id: 'dragonscale', name: 'Dragonscale', def: 0.27, hp: 30, spd: 0, look: 'scale', dye: [0x102a14, 0x3a8a4a] },
  { id: 'knightplate', name: "Knight's Plate", def: 0.33, hp: 40, spd: -0.08, look: 'plate', dye: [0x1a1a2a, 0x5a5a8a] },
  { id: 'assassin', name: "Assassin's Leathers", def: 0.15, hp: 8, spd: 0.17, look: 'shadow', dye: [0x1a0a0a, 0x4a1a1a] },
  { id: 'ossuary', name: 'Ossuary Plate', def: 0.25, hp: 34, spd: -0.02, look: 'bone', dye: [0x1a1814, 0x5a5448] },
];
// artifacts: cd = cooldown seconds, pow = base strength; the effect itself lives in main.js
export const ARTIFACTS = [
  { id: 'horn', name: 'Thunder Horn', cd: 12, pow: 20, desc: 'Blasts nearby enemies away and stuns them.' },
  { id: 'totem', name: 'Totem of Mending', cd: 24, pow: 6, desc: 'Plants a totem that heals you in its ring.' },
  { id: 'firequiver', name: 'Fire Quiver', cd: 14, pow: 1.5, desc: 'Your next 5 arrows burst into flame.' },
  { id: 'lightning', name: 'Storm Rod', cd: 16, pow: 30, desc: 'Lightning strikes the 4 nearest enemies.' },
  { id: 'frost', name: 'Frost Orb', cd: 18, pow: 10, desc: 'A ring of ice freezes enemies around you.' },
  { id: 'lantern', name: 'Soul Lantern', cd: 30, pow: 8, desc: 'Summons a spirit that shoots at enemies for 20 s.' },
  { id: 'boots', name: 'Boots of Haste', cd: 15, pow: 0.6, desc: 'Run 60% faster for 5 s.' },
  { id: 'ironhide', name: 'Iron Hide Amulet', cd: 22, pow: 0.7, desc: 'Take 70% less damage for 6 s.' },
  { id: 'meteor', name: 'Meteor Shard', cd: 20, pow: 55, desc: 'Calls a burning rock down where you aim.' },
  { id: 'blades', name: 'Spinning Blades', cd: 14, pow: 7, desc: 'Three blades circle you for 6 s.' },
  { id: 'vortex', name: 'Hunter\'s Vortex', cd: 18, pow: 6, desc: 'Pulls enemies into one spot where you aim.' },
  { id: 'flask', name: 'Golden Flask', cd: 35, pow: 0.5, desc: 'Heals 50% and gives a power-up.' },
  // more artifacts: the same twelve powers, tuned differently (fx = which power it uses)
  { id: 'wardrum', name: 'War Drum', fx: 'horn', cd: 16, pow: 30, desc: 'A booming blast that throws enemies back further.' },
  { id: 'spring', name: 'Healing Spring', fx: 'totem', cd: 30, pow: 9, desc: 'A spring that heals more, but slowly recharges.' },
  { id: 'emberquiver', name: 'Ember Quiver', fx: 'firequiver', cd: 10, pow: 1.1, desc: 'Fire arrows that come back quickly.' },
  { id: 'thunderstaff', name: 'Thunder Staff', fx: 'lightning', cd: 22, pow: 46, desc: 'Heavier lightning, longer wait.' },
  { id: 'glacier', name: 'Glacier Heart', fx: 'frost', cd: 24, pow: 16, desc: 'A deeper freeze.' },
  { id: 'wisp', name: 'Wisp Jar', fx: 'lantern', cd: 22, pow: 6, desc: 'A smaller spirit that comes back sooner.' },
  { id: 'windboots', name: 'Wind Striders', fx: 'boots', cd: 11, pow: 0.45, desc: 'Shorter, more frequent bursts of speed.' },
  { id: 'aegis', name: 'Aegis Charm', fx: 'ironhide', cd: 30, pow: 0.85, desc: 'Nearly no damage for a moment.' },
  { id: 'comet', name: 'Comet Stone', fx: 'meteor', cd: 28, pow: 80, desc: 'A bigger falling star.' },
  { id: 'sawring', name: 'Saw Ring', fx: 'blades', cd: 12, pow: 5, desc: 'Lighter blades, more often.' },
  { id: 'blackhole', name: 'Black Star', fx: 'vortex', cd: 24, pow: 9, desc: 'A stronger pull.' },
  { id: 'elixir', name: 'Royal Elixir', fx: 'flask', cd: 45, pow: 0.75, desc: 'A bigger heal and a power-up.' },
];
// the twenty materials every piece of gear can be forged from: a colour, a power factor and a built-in bonus
// (q multiplies power; perks are innate and never reforged away)
export const MATERIALS = [
  { id: 'iron', name: 'Iron', col: 0xb8bcc2, q: 1, perks: [] },
  { id: 'steel', name: 'Steel', col: 0xd8dce4, q: 1.06, perks: [] },
  { id: 'bronze', name: 'Bronze', col: 0xc88a4a, q: 1, perks: [['swift', 0.06], ['quickdraw', 0.06], ['feet', 0.03], ['cool', 0.04]] },
  { id: 'silver', name: 'Silver', col: 0xe8eef4, q: 1.02, perks: [['smite', 0.25], ['smite', 0.25], ['vigor', 0.04], ['amp', 0.06]] },
  { id: 'gold', name: 'Gold', col: 0xffc860, q: 0.95, perks: [['finder', 0.2]] },
  { id: 'obsidian', name: 'Obsidian', col: 0x2a2030, q: 1.15, perks: [['swift', -0.08], ['quickdraw', -0.08], ['feet', -0.03], ['cool', -0.04]] },
  { id: 'bone', name: 'Bone', col: 0xe0d6bc, q: 1.04, perks: [['leech', 0.015]] },
  { id: 'crystal', name: 'Crystal', col: 0x9ae8ff, q: 1.02, perks: [['crit', 0.06], ['crit', 0.06], ['regen', 0.3], ['amp', 0.08]] },
  { id: 'moonsilver', name: 'Moonsilver', col: 0xb8c8ff, q: 1.03, perks: [['swift', 0.1], ['quickdraw', 0.1], ['feet', 0.05], ['cool', 0.07]] },
  { id: 'bloodiron', name: 'Bloodiron', col: 0x8a2020, q: 1.05, perks: [['leech', 0.025], ['leech', 0.025], ['vigor', 0.06], ['amp', 0.05]] },
  { id: 'frostforged', name: 'Frostforged', col: 0x9ad0ff, q: 1.03, perks: [['freeze', 0.2], ['freeze', 0.2], ['thorns', 0.2], ['cool', 0.05]] },
  { id: 'sunforged', name: 'Sunforged', col: 0xffa040, q: 1.03, perks: [['fire', 0.25], ['fire', 0.25], ['regen', 0.4], ['amp', 0.07]] },
  { id: 'stormsteel', name: 'Stormsteel', col: 0x9a9aff, q: 1.03, perks: [['chain', 0.1], ['chain', 0.1], ['feet', 0.04], ['amp', 0.07]] },
  { id: 'venomglass', name: 'Venomglass', col: 0x7aff5a, q: 1.04, perks: [['crit', 0.04], ['ricochet', 0.1], ['thorns', 0.25], ['cool', 0.05]] },
  { id: 'dragonbone', name: 'Dragonbone', col: 0xd8b88a, q: 1.12, perks: [['vigor', 0.03]] },
  { id: 'voidglass', name: 'Voidglass', col: 0x6a2aaa, q: 1.1, perks: [['crit', 0.03], ['crit', 0.03], ['lucky', 0.08], ['amp', 0.06]] },
  { id: 'starmetal', name: 'Starmetal', col: 0xfff0c0, q: 1.08, perks: [['swift', 0.04], ['quickdraw', 0.04], ['feet', 0.02], ['cool', 0.03]] },
  { id: 'elderwood', name: 'Elderwood', col: 0x7a5a30, q: 1.02, perks: [['knock', 0.5], ['power', 0.1], ['regen', 0.3], ['amp', 0.05]] },
  { id: 'runestone', name: 'Runestone', col: 0x7a8a9a, q: 1.04, perks: [['cool', 0.06]] },
  { id: 'ghostiron', name: 'Ghostiron', col: 0xc8e8e0, q: 1.05, perks: [['boom', 0.2], ['boom', 0.2], ['barrier', 0.3], ['cool', 0.05]] },
];
export const matOf = it => MATERIALS.find(m => m.id === (it.mat || 'iron')) || MATERIALS[0];
// a material's built-in perk for this kind of gear (lists with four entries go melee, bow, armor, artifact)
function matPerks(mat, kind) {
  const ks = ['melee', 'bow', 'armor', 'artifact'], L = mat.perks;
  const pick = L.length === 4 ? [L[ks.indexOf(kind)]] : L.length === 2 ? (kind === 'melee' || kind === 'bow' ? [L[0]] : [L[1]]) : L;
  return pick.filter(([id]) => PERKS[id] && (PERKS[id].k.includes(kind) || id === 'smite' && kind === 'melee'));
}
export const KINDS = { melee: MELEE, bow: BOWS, armor: ARMORS, artifact: ARTIFACTS };

// perks: k = which kinds can roll it, v = [min,max] value at Common power, text(v)
export const PERKS = {
  sharp: { k: ['melee'], name: 'Sharpness', v: [0.15, 0.3], t: v => `+${pc(v)} melee damage` },
  swift: { k: ['melee'], name: 'Swiftness', v: [0.1, 0.22], t: v => `+${pc(v)} attack speed` },
  leech: { k: ['melee', 'bow'], name: 'Leeching', v: [0.03, 0.06], t: v => `Kills heal ${pc(v)} of max health` },
  fire: { k: ['melee', 'bow'], name: 'Fire Aspect', v: [0.3, 0.6], t: v => `Sets enemies on fire (${pc(v)} dmg/s)` },
  freeze: { k: ['melee', 'bow'], name: 'Freezing', v: [0.25, 0.45], t: v => `Slows enemies by ${pc(v)}` },
  chain: { k: ['melee', 'bow'], name: 'Chain Lightning', v: [0.12, 0.25], t: v => `${pc(v)} chance to chain lightning` },
  crit: { k: ['melee', 'bow'], name: 'Critical Hit', v: [0.1, 0.2], t: v => `${pc(v)} chance to deal triple damage` },
  smite: { k: ['melee'], name: 'Smite', v: [0.3, 0.6], t: v => `+${pc(v)} damage to the undead` },
  boom: { k: ['melee', 'bow'], name: 'Exploding', v: [0.3, 0.6], t: v => `Kills explode for ${pc(v)} of their health` },
  knock: { k: ['melee', 'bow'], name: 'Knockback', v: [0.5, 1], t: v => `Strong knockback` },
  power: { k: ['bow'], name: 'Power', v: [0.15, 0.35], t: v => `+${pc(v)} arrow damage` },
  multi: { k: ['bow'], name: 'Multishot', v: [1, 2], t: v => `+${Math.round(v)} extra arrow${Math.round(v) > 1 ? 's' : ''}` },
  pierce: { k: ['bow'], name: 'Piercing', v: [1, 2], t: v => `Arrows pierce ${Math.round(v)} more enemies` },
  ricochet: { k: ['bow'], name: 'Ricochet', v: [0.15, 0.3], t: v => `${pc(v)} chance to bounce to another enemy` },
  quickdraw: { k: ['bow'], name: 'Quick Draw', v: [0.15, 0.3], t: v => `${pc(v)} faster draw` },
  thorns: { k: ['armor'], name: 'Thorns', v: [0.3, 0.6], t: v => `Reflects ${pc(v)} of damage taken` },
  regen: { k: ['armor'], name: 'Regeneration', v: [0.4, 1.0], t: v => `Heals ${v.toFixed(1)} health per second` },
  feet: { k: ['armor'], name: 'Swift Feet', v: [0.06, 0.12], t: v => `+${pc(v)} move speed` },
  finder: { k: ['armor', 'artifact'], name: 'Diamond Finder', v: [0.2, 0.5], t: v => `+${pc(v)} diamonds found` },
  cool: { k: ['armor', 'artifact'], name: 'Cooldown', v: [0.08, 0.16], t: v => `-${pc(v)} artifact cooldowns` },
  barrier: { k: ['armor'], name: 'Potion Barrier', v: [0.4, 0.7], t: v => `Potions give ${pc(v)} damage resistance for 4 s` },
  vigor: { k: ['armor'], name: 'Vigor', v: [0.1, 0.2], t: v => `+${pc(v)} max health` },
  lucky: { k: ['armor', 'artifact'], name: 'Lucky', v: [0.1, 0.25], t: v => `+${pc(v)} better loot luck` },
  quiver: { k: ['armor'], name: 'Deep Quiver', v: [10, 25], t: v => `+${Math.round(v)} max arrows` },
  amp: { k: ['artifact'], name: 'Amplify', v: [0.2, 0.4], t: v => `+${pc(v)} artifact power` },
};
function pc(v) { return Math.round(v * 100) + '%'; }

const PREFIX = {
  trash: ['Rusty', 'Bent', 'Cracked', 'Moldy', 'Chipped', 'Wobbly'],
  common: ['Plain', 'Iron', 'Sturdy', 'Worn', 'Simple'],
  uncommon: ['Fine', 'Tempered', 'Keen', 'Reliable', 'Balanced'],
  rare: ['Gleaming', 'Runed', 'Masterwork', 'Silvered', 'Swift'],
  unique: ['Duskforged', 'Whispering', 'Moonlit', 'Stormbound', 'Hexed'],
  legendary: ['Kingsbane', 'Sunfire', 'Dragonsworn', 'Starfall', 'Ancient'],
  mythic: ['Worldsplitter', 'Voidtouched', 'Godforged', 'Eternal', 'Abyssal'],
  hunter: ['HUNTER\'S'],
};
const SUFFIX = ['of the Crypt', 'of Embers', 'of Frost', 'of the Deep', 'of Ruin', 'of the Wolf', 'of Dawn', 'of Thorns', 'of the Hollow', 'of Echoes'];

let uid = Date.now() % 1e6;
// level: dungeon power level (1..); luck adds to the high rarities; forceMin = lowest rarity index allowed
export function rollRarity(luck = 0, forceMin = 0, diffBoost = 0) {
  const ws = RARITIES.map((r, i) => {
    let w = r.w;
    if (i >= 3) w *= 1 + luck * (i - 2) * 0.6 + diffBoost * (i - 2) * 0.5;
    if (i <= 1) w /= 1 + diffBoost * 0.8 + luck * 0.3;
    return i < forceMin ? 0 : w;
  });
  let s = ws.reduce((a, b) => a + b, 0), x = Math.random() * s;
  for (let i = 0; i < ws.length; i++) { x -= ws[i]; if (x <= 0) return i; }
  return ws.length - 1;
}
export function makeItem(kind, baseId, rarity, level, matId = null) {
  const list = KINDS[kind];
  const base = (baseId && list.find(b => b.id === baseId)) || list[Math.floor(Math.random() * list.length)];
  const rr = RARITIES[rarity];
  // trash and common gear is mostly plain iron or steel; better gear is forged from rarer stuff
  const mat = (matId && MATERIALS.find(m => m.id === matId)) || (rarity <= 1 && Math.random() < 0.6 ? MATERIALS[Math.random() < 0.5 ? 0 : 1] : MATERIALS[Math.floor(Math.random() * MATERIALS.length)]);
  const it = { uid: ++uid, kind, base: base.id, mat: mat.id, rarity, level: Math.max(1, Math.round(level)), up: 0, perks: [], seed: Math.floor(Math.random() * 1e9) };
  // power wobbles ±8% around its rarity so two Rares are not identical
  it.q = (0.92 + Math.random() * 0.16) * mat.q;
  for (const [id, v] of matPerks(mat, kind)) it.perks.push({ id, v, mat: true });
  const pool = Object.entries(PERKS).filter(([id, p]) => p.k.includes(kind) && !it.perks.some(q => q.id === id));
  const n = Math.min(rr.perks, pool.length);
  const pick = pool.sort(() => Math.random() - 0.5).slice(0, n);
  const boost = rarity >= R.mythic ? 1.35 : rarity >= R.legendary ? 1.15 : 1;
  for (const [id, p] of pick) it.perks.push({ id, v: (p.v[0] + Math.random() * (p.v[1] - p.v[0])) * boost });
  if (rarity === R.hunter) it.perks.push({ id: 'mark', v: 0.5 });
  const pre = PREFIX[rr.id], p0 = pre[Math.floor(Math.random() * pre.length)];
  it.name = `${p0} ${mat.id === 'iron' && rarity <= 1 ? '' : mat.name + ' '}${base.name}`.replace('Iron Iron', 'Iron') + (rarity >= R.legendary && rarity < R.hunter ? ' ' + SUFFIX[Math.floor(Math.random() * SUFFIX.length)] : '');
  return it;
}
PERKS.mark = { k: [], name: 'Hunter\'s Mark', v: [0.5, 0.5], t: () => 'Marks foes: +50% damage to them, and every 10th kill rains diamonds' };

export const baseOf = it => KINDS[it.kind].find(b => b.id === it.base) || KINDS[it.kind][0];
// the HUNTER-dex: every base × material is its own entry, found in up to eight rarities (bitmask)
export const dexKey = it => `${it.kind}:${it.base}:${it.mat || 'iron'}`;
export const DEX_TOTAL = Object.values(KINDS).reduce((a, l) => a + l.length, 0) * MATERIALS.length;
// the item's power multiplier: rarity × level growth × quality × blacksmith upgrades
export function powerOf(it) { return RARITIES[it.rarity].mult * (1 + (it.level - 1) * 0.12) * it.q * (1 + it.up * 0.1); }
export function score(it) { return Math.round(powerOf(it) * 100); }   // the "Power" number shown on cards
export function perk(it, id) { if (!it) return 0; let s = 0; for (const p of it.perks) if (p.id === id) s += p.v; return s; }
export function salvageValue(it) { return Math.round(RARITIES[it.rarity].salvage * (1 + (it.level - 1) * 0.15) * (1 + it.up * 0.25)); }
export function upgradeCost(it) { return Math.round((8 + it.level * 3) * (1 + it.rarity * 0.6) * Math.pow(1.45, it.up)); }
export const MAX_UP = 10;

// emerald infusions: turn a weapon (melee or bow) into a type. Three levels; switching type starts again at I.
export const INFUSIONS = {
  fire: { name: 'Fire', col: '#ff8a40', hex: 0xff6a20, t: l => `Sets foes ablaze — ${[0, 25, 40, 60][l]}% of each hit burns over 3 s` },
  frost: { name: 'Frost', col: '#9fd8ff', hex: 0x7ac8ff, t: l => `Chills foes ${[0, 30, 45, 60][l]}% slower for 2 s` },
  storm: { name: 'Lightning', col: '#c8c0ff', hex: 0xa8a0ff, t: l => `${[0, 22, 32, 45][l]}% chance to arc into 3 nearby foes` },
  venom: { name: 'Venom', col: '#9aff5a', hex: 0x6aff2a, t: l => `Poison — ${[0, 35, 55, 80][l]}% of each hit over 4 s, stacking` },
  holy: { name: 'Holy', col: '#ffeaa0', hex: 0xffe070, t: l => `+${[0, 40, 70, 100][l]}% damage to undead, heals you ${[0, 2, 3, 4][l]}% of damage` },
  shadow: { name: 'Shadow', col: '#c890ff', hex: 0x9a4aff, t: l => `${[0, 10, 15, 20][l]}% chance of a triple-damage shadow strike` },
};
export const INFUSE_COST = [0, 3, 6, 10];   // emeralds to reach level I, II, III
export const ROMAN = ['', 'I', 'II', 'III'];

// numbers shown on the item card
export function statLines(it) {
  const b = baseOf(it), P = powerOf(it), L = [];
  if (it.kind === 'melee') { L.push(['Damage', Math.round(b.dmg * P)]); L.push(['Speed', b.spd.toFixed(1) + '/s']); L.push(['Reach', b.reach.toFixed(1) + ' m']); if (b.slam) L.push(['Special', 'Ground slam']); if (b.stun) L.push(['Special', 'Stuns']); if (b.dual) L.push(['Special', 'Dual wield']); }
  if (it.kind === 'bow') { L.push(['Damage', Math.round(b.dmg * P)]); L.push(['Draw', b.draw.toFixed(2) + ' s']); L.push(['Arrows', b.shots]); if (b.pierce) L.push(['Pierce', b.pierce]); }
  if (it.kind === 'armor') { L.push(['Defence', Math.round(Math.min(0.75, b.def * (0.7 + P * 0.3)) * 100) + '%']); L.push(['Health', '+' + Math.round(b.hp * P)]); if (b.spd) L.push(['Move', (b.spd > 0 ? '+' : '') + Math.round(b.spd * 100) + '%']); }
  if (it.kind === 'artifact') { L.push(['Power', Math.round(b.pow * P * 10) / 10]); L.push(['Cooldown', Math.round(b.cd / (1 + (P - 1) * 0.25)) + ' s']); }
  return L;
}

// ---------------------------------------------------------------- 3D models ----------------------------------------------------------------
const MT = {};
let ENV = null;
export function setEnv(t) { ENV = t; for (const m of Object.values(MT)) if (m.metalness > 0.5) { m.envMap = t; m.envMapIntensity = 0.9; m.needsUpdate = true; } }
function mats() {
  if (MT.steel) return MT;
  const mt = metalTex(11), lt = leatherTex(4);
  MT.steel = new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 1, roughness: 0.32, roughnessMap: mt.roughnessMap, normalMap: mt.normalMap, normalScale: new THREE.Vector2(0.3, 0.3) });
  MT.dark = new THREE.MeshStandardMaterial({ color: 0x4a4c52, metalness: 1, roughness: 0.45, roughnessMap: mt.roughnessMap });
  MT.rust = new THREE.MeshStandardMaterial({ color: 0x7a4a2a, metalness: 0.6, roughness: 0.85 });
  MT.gold = new THREE.MeshStandardMaterial({ color: 0xffc860, metalness: 1, roughness: 0.25, roughnessMap: mt.roughnessMap });
  MT.wood = new THREE.MeshStandardMaterial({ color: 0x6a4524, roughness: 0.75 });
  MT.leather = new THREE.MeshStandardMaterial({ color: 0x4a2e1a, roughness: 0.85, normalMap: lt.normalMap });
  MT.string = new THREE.MeshStandardMaterial({ color: 0xe8e0c8, roughness: 0.8 });
  MT.bone = new THREE.MeshStandardMaterial({ color: 0xd8cfb4, roughness: 0.7 });
  MT.cloth = new THREE.MeshStandardMaterial({ color: 0x1c1a20, roughness: 0.95, side: THREE.DoubleSide });
  if (ENV) setEnv(ENV);
  return MT;
}
// the blade/metal colour shows the rarity: trash rusty, common steel, higher rarities get a coloured sheen + glow
function bladeMat(rarity) {
  const M = mats();
  if (rarity === 0) return M.rust;
  if (rarity === 1) return M.steel;
  const r = RARITIES[rarity];
  const m = M.steel.clone();
  const c = new THREE.Color(r.hex);
  m.color = new THREE.Color(0xc8ccd2).lerp(c, rarity >= R.legendary ? 0.55 : 0.3);
  m.emissive = c; m.emissiveIntensity = rarity >= R.mythic ? 0.9 : rarity >= R.legendary ? 0.5 : rarity >= R.unique ? 0.25 : 0.08;
  if (rarity === R.hunter) { m.color.set(0x2a2018); m.emissive.set(0xff9a20); m.emissiveIntensity = 1.4; m.metalness = 0.9; m.roughness = 0.2; }
  return m;
}
const trimMat = rarity => rarity >= R.legendary ? mats().gold : rarity <= 1 ? mats().dark : mats().steel;

function blade(len, w, th, mat, tip = 0.25) {   // a double-edged blade along +Y with a fuller, beveled edges
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(-w / 2, len * (1 - tip)); s.lineTo(0, len); s.lineTo(w / 2, len * (1 - tip)); s.lineTo(w / 2, 0); s.lineTo(-w / 2, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: true, bevelThickness: th * 0.5, bevelSize: w * 0.22, bevelSegments: 1, steps: 1 });
  g.translate(0, 0, -th / 2);
  return new THREE.Mesh(g, mat);
}
const cyl = (r1, r2, h, mat, seg = 10) => new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mat);
const box = (x, y, z, mat) => new THREE.Mesh(new THREE.BoxGeometry(x, y, z), mat);

// models are built along +Y from the grip (origin = where the hand holds)
function matTint(m, it) {   // the material colours the metal
  const mt = matOf(it); if (mt.id === 'iron' || it.rarity === R.hunter) return m;
  const c = m.clone(); c.color = (m.color ? m.color.clone() : new THREE.Color(0xffffff)).lerp(new THREE.Color(mt.col), it.rarity === 0 ? 0.35 : 0.75);
  if (mt.id === 'obsidian' || mt.id === 'voidglass') { c.roughness = 0.12; c.metalness = 0.4; }
  if (mt.id === 'crystal' || mt.id === 'venomglass') { c.roughness = 0.05; c.metalness = 0.1; c.emissive = new THREE.Color(mt.col); c.emissiveIntensity = Math.max(c.emissiveIntensity || 0, 0.25); }
  if (mt.id === 'bone' || mt.id === 'dragonbone') { c.metalness = 0; c.roughness = 0.6; }
  if (mt.id === 'elderwood' || mt.id === 'runestone') { c.metalness = 0.1; c.roughness = 0.7; }
  return c;
}
const shapeOf = it => { const b = baseOf(it); return b.shape || b.id; };
export function meleeModel(it) {
  const M = mats(), bs = baseOf(it), b = shapeOf(it), rar = it.rarity, bm = matTint(bladeMat(rar), it), tm = trimMat(rar), g = new THREE.Group();
  const grip = cyl(0.018, 0.018, 0.2, M.leather); g.add(grip);
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), tm); pommel.position.y = -0.11; g.add(pommel);
  if (b === 'sword' || b === 'broadsword' || b === 'katana') {
    const L = b === 'broadsword' ? 1.15 : b === 'katana' ? 0.85 : 0.8, W = b === 'broadsword' ? 0.085 : b === 'katana' ? 0.035 : 0.055;
    if (b === 'katana') { const tsuba = cyl(0.045, 0.045, 0.012, tm, 16); tsuba.position.y = 0.11; g.add(tsuba); grip.scale.y = 1.4; grip.position.y = -0.02; }
    else { const guard = box(b === 'broadsword' ? 0.3 : 0.2, 0.03, 0.04, tm); guard.position.y = 0.11; g.add(guard); }
    const bl = blade(L, W, 0.008, bm, b === 'katana' ? 0.12 : 0.18); bl.position.y = 0.12; if (b === 'katana') bl.rotation.z = -0.04; g.add(bl);
    if (b === 'broadsword') { grip.scale.y = 1.6; grip.position.y = -0.05; pommel.position.y = -0.2; }
  } else if (b === 'daggers') {
    const guard = box(0.1, 0.02, 0.03, tm); guard.position.y = 0.11; g.add(guard);
    const bl = blade(0.32, 0.045, 0.008, bm, 0.35); bl.position.y = 0.12; g.add(bl);
  } else if (b === 'axe') {
    const h = cyl(0.022, 0.026, 0.75, M.wood); h.position.y = 0.3; g.add(h); grip.position.y = 0;
    const s = new THREE.Shape(); s.moveTo(0, -0.05); s.quadraticCurveTo(0.12, -0.12, 0.22, -0.16); s.quadraticCurveTo(0.27, 0, 0.22, 0.16); s.quadraticCurveTo(0.12, 0.1, 0, 0.05); s.lineTo(0, -0.05);
    const head = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.012, bevelSegments: 1 }), bm); head.position.set(0.01, 0.6, -0.01); g.add(head);
  } else if (b === 'hammer') {
    const h = cyl(0.025, 0.03, 0.95, M.wood); h.position.y = 0.38; g.add(h);
    const head = box(0.34, 0.17, 0.17, bm); head.position.y = 0.86; g.add(head);
    const b1 = box(0.36, 0.04, 0.19, tm); b1.position.y = 0.86; g.add(b1);
  } else if (b === 'spear') {
    const h = cyl(0.02, 0.022, 1.9, M.wood); h.position.y = 0.55; g.add(h);
    const tip = blade(0.32, 0.06, 0.012, bm, 0.6); tip.position.y = 1.48; g.add(tip);
    const ring = cyl(0.03, 0.03, 0.05, tm); ring.position.y = 1.47; g.add(ring);
  } else if (b === 'scythe') {
    const h = cyl(0.02, 0.024, 1.7, M.wood); h.position.y = 0.55; g.add(h);
    const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(-0.35, 0.12, -0.75, -0.18); s.quadraticCurveTo(-0.35, 0.02, 0, -0.07); s.lineTo(0, 0);
    const bl = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.006, bevelSegments: 1 }), bm); bl.position.set(0, 1.38, 0); bl.rotation.y = Math.PI / 2; g.add(bl);
  } else if (b === 'mace') {
    const h = cyl(0.02, 0.024, 0.55, M.dark); h.position.y = 0.22; g.add(h);
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 0), bm); head.position.y = 0.55; g.add(head);
    for (let i = 0; i < 8; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.08, 6), bm); const a = i / 8 * Math.PI * 2; sp.position.set(Math.cos(a) * 0.09, 0.55 + (i % 2 ? 0.03 : -0.03), Math.sin(a) * 0.09); sp.lookAt(0, 0.55, 0); sp.rotateX(-Math.PI / 2); g.add(sp); }
  }
  if (bs.scale) for (const c of g.children) if (c !== grip && c !== pommel) { c.position.y *= bs.scale[1]; c.scale.x *= bs.scale[0]; c.scale.z *= bs.scale[0]; c.scale.y *= bs.scale[1]; }
  if (rar === R.hunter) addHunterGlow(g);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  return g;
}
// bow: built in the XY plane, limbs along ±Y, grip at the origin, string toward -X. drawn(k) bends the string
export function bowModel(it) {
  const M = mats(), bs = baseOf(it), b = shapeOf(it), rar = it.rarity, g = new THREE.Group();
  const limbMat = matTint(rar >= R.rare ? bladeMat(rar) : M.wood, it);
  if (b === 'crossbow' || b === 'harp') {
    const cb = new THREE.Group(); g.add(cb); cb.rotation.y = Math.PI / 2;   // built facing +Z, turned to shoot along +X
    const stock = box(0.06, 0.07, 0.68, M.wood); stock.position.z = -0.02; cb.add(stock);
    const butt = box(0.07, 0.14, 0.18, M.wood); butt.position.set(0, -0.04, -0.3); cb.add(butt);
    const prodMat = b === 'harp' ? trimMat(Math.max(2, rar)) : rar >= R.rare ? bladeMat(rar) : M.dark;
    const prod = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.34, 0, 0.18), new THREE.Vector3(0, 0, 0.36), new THREE.Vector3(0.34, 0, 0.18)), 16, 0.016, 6), prodMat); cb.add(prod);
    const sg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.34, 0, 0.18), new THREE.Vector3(0, 0.02, 0.08), new THREE.Vector3(0.34, 0, 0.18)]);
    cb.add(new THREE.Line(sg, new THREE.LineBasicMaterial({ color: 0xe8e0c8 })));
    const bolts = b === 'harp' ? 5 : 1;
    for (let i = 0; i < bolts; i++) { const bo = cyl(0.007, 0.007, 0.38, M.dark, 5); bo.rotation.x = Math.PI / 2; bo.position.set((i - (bolts - 1) / 2) * 0.05, 0.05, 0.16); cb.add(bo); }
    const trig = box(0.02, 0.07, 0.03, M.dark); trig.position.set(0, -0.07, -0.12); cb.add(trig);
    g.userData.cross = true;
  } else {
    const len = b === 'longbow' ? 0.85 : b === 'shortbow' ? 0.52 : 0.68;
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -len, 0), new THREE.Vector3(0.22, 0, 0), new THREE.Vector3(0, len, 0));
    const limb = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.016, 6), limbMat); g.add(limb);
    if (b === 'twinbow') { const l2 = limb.clone(); l2.position.z = 0.05; g.add(l2); }
    const grip = cyl(0.024, 0.024, 0.14, M.leather); grip.position.x = 0.11; g.add(grip);
    // string: two segments meeting at the nock point we move when drawing
    const sg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -len, 0), new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, len, 0)]);
    const str = new THREE.Line(sg, new THREE.LineBasicMaterial({ color: 0xe8e0c8 }));
    g.add(str); g.userData.string = str; g.userData.len = len;
    if (rar >= R.unique) for (const y of [-len, len]) { const tip = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.07, 6), trimMat(rar)); tip.position.y = y; tip.rotation.z = y > 0 ? 0 : Math.PI; g.add(tip); }
  }
  if (bs.scale) { g.scale.set(bs.scale[0], bs.scale[1], bs.scale[0]); }
  if (rar === R.hunter) addHunterGlow(g);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
export const isCrossbow = it => { const s = shapeOf(it); return s === 'crossbow' || s === 'harp'; };
export function drawBow(g, k) {   // pull the string back by k (0..1)
  const s = g.userData.string; if (!s) return;
  const p = s.geometry.attributes.position; p.setX(1, -0.42 * k); p.needsUpdate = true;
}
export function arrowModel(fire = false) {
  const M = mats(), g = new THREE.Group();
  const shaft = cyl(0.007, 0.007, 0.72, M.wood, 5); shaft.rotation.x = Math.PI / 2; g.add(shaft);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.07, 5), M.steel); tip.rotation.x = Math.PI / 2; tip.position.z = 0.39; g.add(tip);
  const fl = new THREE.MeshStandardMaterial({ color: fire ? 0xff6020 : 0xb0261e, roughness: 0.9, side: THREE.DoubleSide });
  for (let i = 0; i < 3; i++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.12), fl); f.position.z = -0.3; f.rotation.set(Math.PI / 2, 0, i / 3 * Math.PI * 2); f.translateX(0.012); g.add(f); }
  return g;
}
function addHunterGlow(g) {
  // HUNTER gear: smouldering gold-red runes that pulse
  g.userData.hunter = true;   // main.js trails embers off anything flagged HUNTER (no extra lights: they'd recompile shaders)
}

// artifact as an inventory/drop model
export function artifactModel(it) {
  const M = mats(), g = new THREE.Group(), id = baseOf(it).fx || it.base, mt = matOf(it), c = new THREE.Color(RARITIES[it.rarity].hex).lerp(new THREE.Color(mt.col), mt.id === 'iron' ? 0 : 0.45);
  const gem = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.8, roughness: 0.15, metalness: 0.2 });
  if (id === 'horn') { const t = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 8, 16, Math.PI), M.bone); g.add(t); const m = cyl(0.04, 0.07, 0.05, M.gold); m.position.set(0.16, 0, 0); g.add(m); }
  else if (id === 'totem') { g.add(cyl(0.05, 0.06, 0.4, M.wood)); const h = new THREE.Mesh(new THREE.OctahedronGeometry(0.08), gem); h.position.y = 0.26; g.add(h); }
  else if (id === 'lantern') { const c2 = cyl(0.08, 0.08, 0.18, new THREE.MeshStandardMaterial({ color: 0x9fe8ff, emissive: 0x4ac8ff, emissiveIntensity: 1.2, transparent: true, opacity: 0.7 })); g.add(c2); const top = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.08, 8), M.dark); top.position.y = 0.13; g.add(top); }
  else if (id === 'boots') { const b1 = box(0.1, 0.16, 0.08, M.leather); g.add(b1); const t = box(0.1, 0.06, 0.18, M.leather); t.position.set(0, -0.05, 0.05); g.add(t); }
  else if (id === 'lightning') { const rod = cyl(0.025, 0.03, 0.5, M.dark); g.add(rod); for (const y of [-0.1, 0.05]) { const r = cyl(0.035, 0.035, 0.03, M.gold); r.position.y = y; g.add(r); } const h = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), gem); h.position.y = 0.3; g.add(h); }
  else if (id === 'meteor') { const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.15, 1), new THREE.MeshStandardMaterial({ color: 0x2a1a10, emissive: 0xff5a10, emissiveIntensity: 0.9, roughness: 0.9 })); g.add(rock); }
  else if (id === 'blades') { for (let k = 0; k < 3; k++) { const d = blade(0.28, 0.04, 0.006, M.steel, 0.35); d.position.y = -0.14; const h = new THREE.Group(); h.add(d); h.rotation.z = k / 3 * Math.PI * 2; g.add(h); } const c = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), gem); g.add(c); }
  else if (id === 'vortex') { const t = new THREE.Mesh(new THREE.TorusKnotGeometry(0.1, 0.025, 64, 8, 2, 3), gem); g.add(t); }
  else if (id === 'flask') { const b = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), new THREE.MeshStandardMaterial({ color: 0xffc860, emissive: 0xc08a20, emissiveIntensity: 0.8, roughness: 0.1, transparent: true, opacity: 0.85 })); g.add(b); const n = cyl(0.035, 0.04, 0.1, M.gold); n.position.y = 0.13; g.add(n); }
  else if (id === 'ironhide') { const d = cyl(0.12, 0.12, 0.03, M.steel, 20); d.rotation.x = Math.PI / 2; g.add(d); const h = new THREE.Mesh(new THREE.OctahedronGeometry(0.05), gem); h.position.z = 0.03; g.add(h); const ch = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.008, 6, 24, Math.PI), M.gold); ch.position.y = 0.04; g.add(ch); }
  else if (id === 'firequiver') { const q = cyl(0.06, 0.05, 0.36, M.leather); q.rotation.z = 0.3; g.add(q); for (let k = 0; k < 3; k++) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.1, 6), new THREE.MeshStandardMaterial({ color: 0xff6a20, emissive: 0xff4a10, emissiveIntensity: 1.5 })); f.position.set(-0.06 + k * 0.03, 0.22, 0); g.add(f); } }
  else { const h = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 1), gem); g.add(h); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.012, 6, 24), M.gold); ring.rotation.x = Math.PI / 2; g.add(ring); }
  return g;
}

// armor pieces attached to the hunter's bones. Returns { parts:[{bone, obj}], dye: {top,bottom,shoes,hat} }
export function armorKit(it) {
  const M = mats(), look = it ? baseOf(it).look : 'garb', rar = it ? it.rarity : 1;
  const parts = [], add = (bone, obj, p = [0, 0, 0], r = [0, 0, 0], s = 1) => { obj.position.set(...p); obj.rotation.set(...r); obj.scale.setScalar(s); obj.traverse(o => { if (o.isMesh) { o.castShadow = true; } }); parts.push({ bone, obj }); };
  const metal = it ? matTint(rar >= R.unique ? bladeMat(rar) : rar === 0 ? M.rust : M.steel, it) : M.steel;
  const trim = trimMat(rar);
  let dye;
  if (look === 'leather') dye = { top: [0x2a1a10, 0xa8865a], bottom: [0x2a2018, 0x6a5038], shoes: [0x1a120a, 0x4a3020], hat: [0x2a1a10, 0x7a5030] };
  if (look === 'garb') dye = { top: [0x1e2616, 0xa89a7a], bottom: [0x262018, 0x6a5a40], shoes: [0x18100a, 0x4a3020], hat: [0x241a10, 0x6a5030] };
  if (look === 'chain') dye = { top: [0x3a3a3c, 0x9a9aa0], bottom: [0x2a2420, 0x5a4a3a], shoes: [0x18120c, 0x4a3a2a], hat: null };
  if (look === 'scale') dye = { top: [0x1a2a24, 0x5a7a6a], bottom: [0x2a2420, 0x5a4a3a], shoes: [0x18120c, 0x4a3a2a], hat: null };
  if (look === 'plate') dye = { top: [0x2a2a2e, 0x7a7a82], bottom: [0x2a2a2e, 0x6a6a72], shoes: [0x222226, 0x5a5a62], hat: null };
  if (look === 'shadow') dye = { top: [0x0a0a10, 0x2a2a3a], bottom: [0x0c0c12, 0x2a2a34], shoes: [0x0a0a0c, 0x22222a], hat: [0x08080c, 0x22222c] };
  if (look === 'bone') dye = { top: [0x2a2418, 0x7a6a50], bottom: [0x221c14, 0x5a4a38], shoes: [0x18120c, 0x4a3a2a], hat: null };
  if (it && baseOf(it).dye) dye = { ...dye, top: baseOf(it).dye };
  // a leather belt + quiver on the back for everyone
  const quiver = new THREE.Group();
  const q = cyl(0.06, 0.05, 0.5, M.leather, 10); quiver.add(q);
  for (let i = 0; i < 6; i++) { const a = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.1), new THREE.MeshStandardMaterial({ color: 0xb0261e, side: THREE.DoubleSide, roughness: 0.9 })); a.position.set((i % 3 - 1) * 0.025, 0.3, (Math.floor(i / 3) - 0.5) * 0.025); a.rotation.y = i; quiver.add(a); }
  add('Spine2', quiver, [0.1, 0.05, -0.16], [0, 0, 0.35]);
  if (look === 'chain' || look === 'scale' || look === 'plate' || look === 'bone') {
    const pm = look === 'bone' ? M.bone : metal;
    for (const side of ['Left', 'Right']) {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), pm);
      add(side + 'Arm', pad, [0, 0.03, 0], [Math.PI, 0, 0], 1);
      pad.scale.set(1, 0.7, 1.05);
      if (look === 'plate' || look === 'bone') { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 6, 18), trim); ring.rotation.x = Math.PI / 2; ring.position.y = 0.01; pad.add(ring); }
    }
  }
  if (look === 'plate' || look === 'scale' || look === 'bone') {
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 10, Math.PI * 0.08, Math.PI * 0.84, Math.PI * 0.25, Math.PI * 0.5), look === 'bone' ? M.bone : metal);
    chest.material = chest.material; add('Spine2', chest, [0, -0.02, 0.0], [0, 0, 0]); chest.scale.set(1.05, 1.15, 0.95);
    if (look === 'bone') for (let i = 0; i < 4; i++) { const rib = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.012, 5, 14, Math.PI * 0.8), M.bone); rib.rotation.set(Math.PI / 2, 0, Math.PI * 0.1); rib.position.set(0, -0.08 + i * 0.05, 0.03); parts[parts.length - 1].obj.add(rib); }
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 6, 20), M.leather); belt.rotation.x = Math.PI / 2; belt.scale.set(1, 0.85, 1); add('Hips', belt, [0, 0.08, 0.0]);
  }
  if (look === 'plate' || look === 'chain' || look === 'scale' || look === 'bone') {
    // helmet: an open-faced bascinet with a nasal guard
    const hm = look === 'bone' ? M.bone : metal;
    const helm = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.135, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), hm); helm.add(dome);
    const nasal = box(0.02, 0.1, 0.02, trim); nasal.position.set(0, -0.03, 0.13); helm.add(nasal);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.128, 0.01, 6, 24), trim); rim.rotation.x = Math.PI / 2; rim.position.y = 0.03; helm.add(rim);
    if (look === 'bone') for (const s of [-1, 1]) { const horn = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.18, 8), M.bone); horn.position.set(s * 0.12, 0.1, 0); horn.rotation.z = -s * 0.7; helm.add(horn); }
    if (rar >= R.legendary && look !== 'bone') { const crest = box(0.015, 0.06, 0.2, trim); crest.position.y = 0.13; helm.add(crest); }
    add('Head', helm, [0, 0.1, 0.0]);
  }
  if (look === 'shadow' || look === 'garb') {
    // a hooded cloak hanging off the shoulders
    const cl = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.26, 0.82, 16, 4, true, Math.PI * 0.62, Math.PI * 0.76), look === 'shadow' ? M.cloth : new THREE.MeshStandardMaterial({ color: 0x1e2416, roughness: 0.95, side: THREE.DoubleSide }));
    add('Spine2', cl, [0, -0.3, -0.03]);
  }
  return { parts, dye, look };
}

// chance of each rarity for a roll with these settings (same maths as rollRarity)
export function rarityOdds(luck = 0, forceMin = 0, diffBoost = 0) {
  const ws = RARITIES.map((r, i) => {
    let w = r.w;
    if (i >= 3) w *= 1 + luck * (i - 2) * 0.6 + diffBoost * (i - 2) * 0.5;
    if (i <= 1) w /= 1 + diffBoost * 0.8 + luck * 0.3;
    return i < forceMin ? 0 : w;
  });
  const s = ws.reduce((a, b) => a + b, 0);
  return ws.map(w => w / s);
}
