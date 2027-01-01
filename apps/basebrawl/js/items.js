// items.js — every weapon and gadget in the game (103). Each item has an archetype (`type`) that combat.js knows how to use:
//   gun      hitscan: dmg, rof (shots/s), spread (rad), pellets, mag, reserve, reload (s), range, auto, burst, snd, tracer, knock, fx
//   launcher fires a projectile P: rof, mag, reserve, reload, snd, P
//   throw    thrown projectile P, comes in stacks (count)
//   melee    dmg, range, rof, knock, blk (multiplier vs base blocks)
//   beam     continuous: dps, range, fuel (s), fx: fire|ice|laser|push|zap
//   place    deploy: what (mine|c4|turret|wall|spikes|jumppad|healpad|beartrap|tripwire|decoy), count
//   heal     hp, shield, time (s to use), count
//   buff     fx: speed|jetpack|invis|rage|jump, dur
//   call     strike: airstrike|orbital|artillery|nuke — throw a marker, things fall from the sky
// Projectile P: speed, grav (×), radius, dmg, fuse (0 = explode on impact), bounce, sticky, homing, cluster, fx, model, burst
// rarity 0 common … 4 legendary (chest odds).
export const ITEMS = [];
let n = 0;
const add = (type, name, icon, rarity, o) => { const it = Object.assign({ id: name.toLowerCase().replace(/[^a-z0-9]+/g, '_'), n: n++, type, name, icon, rarity }, o); ITEMS.push(it); return it; };

// ---------- guns (27) ----------
add('gun', 'Pistol', '🔫', 0, { dmg: 18, rof: 4, spread: .012, mag: 12, reserve: 60, reload: 1.2, range: 90, snd: 'pistol', tracer: 0xffe8a0, model: 'pistol' });
add('gun', 'Revolver', '🤠', 1, { dmg: 42, rof: 1.6, spread: .006, mag: 6, reserve: 30, reload: 2, range: 110, snd: 'revolver', tracer: 0xffe8a0, model: 'pistol', knock: 2 });
add('gun', 'Hand Cannon', '💥', 2, { dmg: 60, rof: 1.1, spread: .01, mag: 5, reserve: 25, reload: 2.2, range: 100, snd: 'revolver', tracer: 0xffd070, model: 'pistol', knock: 4 });
add('gun', 'Twin Pistols', '✌️', 1, { dmg: 14, rof: 8, spread: .03, mag: 24, reserve: 96, reload: 1.6, range: 70, auto: true, snd: 'pistol', tracer: 0xffe8a0, model: 'pistol' });
add('gun', 'SMG', '🔫', 1, { dmg: 12, rof: 12, spread: .035, mag: 30, reserve: 150, reload: 1.8, range: 60, auto: true, snd: 'smg', tracer: 0xfff0b0, model: 'smg' });
add('gun', 'Micro SMG', '🔫', 0, { dmg: 9, rof: 16, spread: .05, mag: 25, reserve: 150, reload: 1.5, range: 45, auto: true, snd: 'smg', tracer: 0xfff0b0, model: 'smg' });
add('gun', 'Assault Rifle', '🪖', 1, { dmg: 20, rof: 9, spread: .018, mag: 30, reserve: 150, reload: 2, range: 120, auto: true, snd: 'rifle', tracer: 0xffd890, model: 'rifle' });
add('gun', 'Battle Rifle', '🪖', 2, { dmg: 34, rof: 4.5, spread: .01, mag: 20, reserve: 100, reload: 2.2, range: 140, snd: 'rifle', tracer: 0xffd890, model: 'rifle', knock: 1 });
add('gun', 'Burst Rifle', '🪖', 1, { dmg: 19, rof: 3, burst: 3, spread: .014, mag: 30, reserve: 150, reload: 2, range: 120, snd: 'rifle', tracer: 0xffd890, model: 'rifle' });
add('gun', 'Scout Rifle', '🔭', 1, { dmg: 48, rof: 1.5, spread: .003, mag: 8, reserve: 40, reload: 2.2, range: 180, snd: 'sniper', tracer: 0xffffff, model: 'sniper', zoom: 2 });
add('gun', 'Sniper Rifle', '🎯', 2, { dmg: 88, rof: .8, spread: .001, mag: 5, reserve: 25, reload: 2.8, range: 250, snd: 'sniper', tracer: 0xffffff, model: 'sniper', zoom: 3.5, head: 2.2, knock: 3 });
add('gun', 'Heavy Sniper', '🎯', 4, { dmg: 140, rof: .5, spread: .001, mag: 3, reserve: 15, reload: 3.4, range: 300, snd: 'sniper', tracer: 0xffd0a0, model: 'sniper', zoom: 4, head: 2, knock: 8, blk: 3 });
add('gun', 'Pump Shotgun', '💢', 1, { dmg: 11, pellets: 9, rof: 1.1, spread: .09, mag: 6, reserve: 36, reload: 2.6, range: 32, snd: 'shotgun', tracer: 0xffe0a0, model: 'shotgun', knock: 3 });
add('gun', 'Double Barrel', '💢', 2, { dmg: 13, pellets: 10, rof: 2.2, spread: .12, mag: 2, reserve: 30, reload: 2.4, range: 26, snd: 'shotgun', tracer: 0xffe0a0, model: 'shotgun', knock: 5 });
add('gun', 'Auto Shotgun', '💢', 3, { dmg: 8, pellets: 8, rof: 3.5, spread: .1, mag: 10, reserve: 50, reload: 2.8, range: 28, auto: true, snd: 'shotgun', tracer: 0xffe0a0, model: 'shotgun', knock: 2 });
add('gun', 'Minigun', '⚙️', 4, { dmg: 11, rof: 22, spread: .05, mag: 200, reserve: 400, reload: 4, range: 90, auto: true, spin: .6, slow: .55, snd: 'minigun', tracer: 0xfff0c0, model: 'minigun' });
add('gun', 'Light Machine Gun', '⚙️', 2, { dmg: 17, rof: 11, spread: .03, mag: 80, reserve: 240, reload: 3.6, range: 110, auto: true, slow: .8, snd: 'rifle', tracer: 0xffd890, model: 'rifle' });
add('gun', 'Laser Rifle', '🔴', 2, { dmg: 22, rof: 7, spread: .004, mag: 40, reserve: 160, reload: 2, range: 150, auto: true, snd: 'laser', tracer: 0xff2a2a, beamTrace: true, model: 'laser' });
add('gun', 'Laser Pistol', '🔴', 1, { dmg: 16, rof: 5, spread: .004, mag: 20, reserve: 100, reload: 1.3, range: 110, snd: 'laser', tracer: 0x2affff, beamTrace: true, model: 'laser' });
add('gun', 'Railgun', '⚡', 4, { dmg: 120, rof: .6, spread: 0, mag: 4, reserve: 16, reload: 3, range: 300, pierce: true, snd: 'railgun', tracer: 0x6ab8ff, beamTrace: true, model: 'laser', knock: 6, blk: 4 });
add('gun', 'Paintball Marker', '🎨', 0, { dmg: 14, rof: 8, spread: .025, mag: 40, reserve: 200, reload: 1.8, range: 60, auto: true, snd: 'paintball', tracer: 0xff3aa0, fx: 'paint', model: 'smg', ball: true });
add('gun', 'Paintball Sniper', '🎨', 1, { dmg: 50, rof: 1.2, spread: .004, mag: 8, reserve: 40, reload: 2, range: 140, snd: 'paintball', tracer: 0x3aff8a, fx: 'paint', model: 'sniper', zoom: 2.5, ball: true });
add('gun', 'Nail Gun', '🔩', 0, { dmg: 10, rof: 10, spread: .03, mag: 50, reserve: 200, reload: 2, range: 40, auto: true, snd: 'click', tracer: 0xaaaaaa, model: 'smg' });
add('gun', 'Foam Dart Blaster', '🟠', 0, { dmg: 6, rof: 10, spread: .04, mag: 36, reserve: 200, reload: 1.6, range: 50, auto: true, snd: 'dart', tracer: 0xff8a20, model: 'smg' });
add('gun', 'Water Blaster', '💦', 0, { dmg: 3, rof: 12, spread: .04, mag: 80, reserve: 240, reload: 2, range: 25, auto: true, snd: 'water_gun', tracer: 0x5ab8ff, knock: 2.5, fx: 'water', model: 'laser' });
add('gun', 'Tesla Gun', '🌩️', 3, { dmg: 26, rof: 3, spread: .01, mag: 12, reserve: 48, reload: 2.4, range: 45, chain: 3, snd: 'zap', tracer: 0x9ad8ff, beamTrace: true, model: 'laser', fx: 'zap' });
add('gun', 'Gold Pistol', '👑', 4, { dmg: 70, rof: 2.5, spread: .006, mag: 8, reserve: 40, reload: 1.4, range: 120, snd: 'revolver', tracer: 0xffd040, model: 'pistol', gold: true, knock: 3 });

// ---------- projectile launchers (18) ----------
const R = (o) => Object.assign({ speed: 55, grav: 0, radius: 4.5, dmg: 90, fuse: 0, bounce: 0, fx: 'frag', model: 'rocket' }, o);
add('gun', 'Hunting Bow', '🏹', 0, { proj: true, rof: 1.3, mag: 1, reserve: 30, reload: .5, snd: 'bow', model: 'bow', P: R({ speed: 70, grav: .6, radius: 0, dmg: 55, model: 'arrow', fx: 'none', pierceHit: true }) });
add('gun', 'Crossbow', '🏹', 1, { proj: true, rof: 1, mag: 1, reserve: 25, reload: 1.2, snd: 'crossbow', model: 'bow', P: R({ speed: 95, grav: .35, radius: 0, dmg: 75, model: 'arrow', fx: 'none' }) });
add('gun', 'Explosive Bow', '🏹', 2, { proj: true, rof: 1, mag: 1, reserve: 12, reload: .8, snd: 'bow', model: 'bow', P: R({ speed: 65, grav: .6, radius: 3.5, dmg: 70, model: 'arrow' }) });
add('gun', 'Flare Gun', '🎆', 1, { proj: true, rof: 1, mag: 1, reserve: 10, reload: 1.4, snd: 'grenade_launch', model: 'pistol', P: R({ speed: 45, grav: .5, radius: 2.5, dmg: 30, fx: 'fire', model: 'flare' }) });
add('gun', 'Rocket Launcher', '🚀', 2, { proj: true, rof: .9, mag: 1, reserve: 8, reload: 1.8, snd: 'rocket_launch', model: 'launcher', P: R({ speed: 48, radius: 5, dmg: 95, blk: 2 }) });
add('gun', 'Missile Launcher', '🚀', 3, { proj: true, rof: .7, mag: 2, reserve: 8, reload: 2.4, snd: 'rocket_launch', model: 'launcher', P: R({ speed: 40, radius: 5, dmg: 90, homing: 3.2, blk: 2 }) });
add('gun', 'Quad Rockets', '🚀', 3, { proj: true, rof: .5, mag: 1, reserve: 6, reload: 2.4, snd: 'rocket_launch', model: 'launcher', P: R({ speed: 45, radius: 3.6, dmg: 55, burst: 4, spreadP: .06, blk: 1.5 }) });
add('gun', 'Bazooka', '🚀', 1, { proj: true, rof: .7, mag: 1, reserve: 6, reload: 2.2, snd: 'rocket_launch', model: 'launcher', P: R({ speed: 36, grav: .25, radius: 5.5, dmg: 105, blk: 2.5 }) });
add('gun', 'Grenade Launcher', '🟢', 2, { proj: true, rof: 1.5, mag: 6, reserve: 18, reload: 2.8, snd: 'grenade_launch', model: 'launcher', P: R({ speed: 30, grav: 1, radius: 4.2, dmg: 75, fuse: 1.8, bounce: .45, model: 'grenade', impactPlayers: true }) });
add('gun', 'Sticky Launcher', '🟣', 2, { proj: true, rof: 2, mag: 8, reserve: 24, reload: 3, snd: 'grenade_launch', model: 'launcher', P: R({ speed: 28, grav: 1, radius: 4, dmg: 70, fuse: 2.5, sticky: true, model: 'grenade' }) });
add('gun', 'Firework Launcher', '🎇', 2, { proj: true, rof: 1, mag: 1, reserve: 10, reload: 1.6, snd: 'rocket_launch', model: 'launcher', P: R({ speed: 40, radius: 3.5, dmg: 50, model: 'firework', cluster: { n: 6, radius: 2.5, dmg: 25 }, wobble: 1 }) });
add('gun', 'Snowball Cannon', '❄️', 1, { proj: true, rof: 2.5, mag: 10, reserve: 40, reload: 2, snd: 'grenade_launch', model: 'launcher', P: R({ speed: 42, grav: .8, radius: 2.5, dmg: 28, fx: 'ice', model: 'snowball' }) });
add('gun', 'Pumpkin Launcher', '🎃', 2, { proj: true, rof: .8, mag: 3, reserve: 12, reload: 2.4, snd: 'grenade_launch', model: 'launcher', P: R({ speed: 30, grav: 1, radius: 5, dmg: 85, model: 'pumpkin', fx: 'fire' }) });
add('gun', 'Cluster Rocket', '🚀', 3, { proj: true, rof: .6, mag: 1, reserve: 6, reload: 2.4, snd: 'rocket_launch', model: 'launcher', P: R({ speed: 42, radius: 4, dmg: 60, cluster: { n: 8, radius: 3, dmg: 40 } }) });
add('gun', 'Plasma Cannon', '🟦', 3, { proj: true, rof: 1.4, mag: 5, reserve: 20, reload: 2.4, snd: 'plasma', model: 'laser', P: R({ speed: 60, radius: 3.6, dmg: 70, model: 'plasma', fx: 'zap' }) });
add('gun', 'Bouncy Bomb Gun', '⚽', 1, { proj: true, rof: 1.2, mag: 4, reserve: 16, reload: 2.2, snd: 'grenade_launch', model: 'launcher', P: R({ speed: 26, grav: 1, radius: 4, dmg: 70, fuse: 3, bounce: .85, model: 'bomb' }) });
add('gun', 'Thunder Launcher', '⚡', 3, { proj: true, rof: .8, mag: 3, reserve: 9, reload: 2.4, snd: 'plasma', model: 'launcher', P: R({ speed: 50, radius: 6, dmg: 60, model: 'plasma', fx: 'zap', stun: 1.2 }) });
add('gun', 'Mini Nuke Launcher', '☢️', 4, { proj: true, rof: .3, mag: 1, reserve: 2, reload: 4, snd: 'rocket_launch', model: 'launcher', P: R({ speed: 30, grav: .8, radius: 13, dmg: 220, fx: 'nuke', model: 'bomb', blk: 4 }) });

// ---------- throwables (21) ----------
const G = (o) => R(Object.assign({ speed: 22, grav: 1, radius: 4.5, dmg: 85, fuse: 2.6, bounce: .4, model: 'grenade' }, o));
add('throw', 'Frag Grenade', '💣', 0, { count: 3, P: G({}) });
add('throw', 'Sticky Grenade', '🟣', 1, { count: 3, P: G({ sticky: true, fuse: 2 }) });
add('throw', 'Impact Grenade', '🟡', 1, { count: 3, P: G({ fuse: 0, radius: 3.8, dmg: 65 }) });
add('throw', 'Cluster Grenade', '🧨', 2, { count: 2, P: G({ cluster: { n: 6, radius: 3, dmg: 40 } }) });
add('throw', 'Smoke Grenade', '🌫️', 0, { count: 3, P: G({ fx: 'smoke', dmg: 0, radius: 7 }) });
add('throw', 'Flashbang', '⚪', 1, { count: 3, P: G({ fx: 'flash', dmg: 5, radius: 14, fuse: 1.5 }) });
add('throw', 'Molotov', '🔥', 1, { count: 3, P: G({ fx: 'fire', fuse: 0, radius: 4, dmg: 20, model: 'bottle' }) });
add('throw', 'Ice Grenade', '🧊', 1, { count: 3, P: G({ fx: 'ice', dmg: 30, radius: 5 }) });
add('throw', 'Gravity Grenade', '🌀', 3, { count: 2, P: G({ fx: 'gravity', dmg: 40, radius: 9, fuse: 2 }) });
add('throw', 'Shockwave Grenade', '💨', 1, { count: 3, P: G({ fx: 'knock', dmg: 8, radius: 7, fuse: 1.2 }) });
add('throw', 'Poison Gas Grenade', '☠️', 2, { count: 2, P: G({ fx: 'poison', dmg: 0, radius: 6 }) });
add('throw', 'Bomb', '💣', 1, { count: 2, P: G({ model: 'bomb', fuse: 3.5, radius: 6.5, dmg: 120, blk: 2, speed: 18 }) });
add('throw', 'Dynamite', '🧨', 1, { count: 3, P: G({ model: 'dynamite', fuse: 3, radius: 5.5, dmg: 100, blk: 2.5, bounce: .2 }) });
add('throw', 'TNT Bundle', '🧨', 4, { count: 1, P: G({ model: 'tnt', fuse: 4, radius: 10, dmg: 200, blk: 4, speed: 14 }) });
add('throw', 'Healing Grenade', '💚', 2, { count: 2, P: G({ fx: 'heal', dmg: 0, radius: 6, fuse: 1 }) });
add('throw', 'Throwing Knives', '🔪', 0, { count: 8, P: G({ speed: 40, grav: .4, radius: 0, dmg: 38, fuse: 0, model: 'knife', fx: 'none', bounce: 0 }) });
add('throw', 'Shuriken', '✴️', 1, { count: 10, P: G({ speed: 48, grav: .25, radius: 0, dmg: 30, fuse: 0, model: 'shuriken', fx: 'none', bounce: 0 }) });
add('throw', 'Snowball', '⚪', 0, { count: 12, P: G({ speed: 32, grav: .7, radius: 0, dmg: 14, fuse: 0, model: 'snowball', fx: 'ice', bounce: 0 }) });
add('throw', 'Paint Bomb', '🎨', 0, { count: 3, P: G({ fx: 'paint', dmg: 45, radius: 5 }) });
add('throw', 'Firecracker String', '🎉', 0, { count: 3, P: G({ dmg: 15, radius: 2.5, cluster: { n: 8, radius: 2, dmg: 12, pop: true } }) });
add('throw', 'Beehive', '🐝', 2, { count: 2, P: G({ fx: 'bees', dmg: 0, radius: 6, fuse: 0, model: 'bomb' }) });

// ---------- melee (13) ----------
add('melee', 'Baseball Bat', '🏏', 0, { dmg: 34, range: 2.4, rof: 1.8, knock: 6, blk: 1, model: 'bat' });
add('melee', 'Sword', '🗡️', 1, { dmg: 45, range: 2.7, rof: 2, knock: 3, blk: .5, model: 'sword' });
add('melee', 'Katana', '⚔️', 2, { dmg: 52, range: 2.8, rof: 2.4, knock: 2, blk: .5, model: 'sword', dash: true });
add('melee', 'Battle Axe', '🪓', 2, { dmg: 75, range: 2.6, rof: 1, knock: 6, blk: 2, model: 'axe' });
add('melee', 'Sledgehammer', '🔨', 2, { dmg: 70, range: 2.6, rof: .9, knock: 14, blk: 5, model: 'hammer' });
add('melee', 'Spear', '🔱', 1, { dmg: 40, range: 3.6, rof: 1.6, knock: 3, blk: .5, model: 'spear' });
add('melee', 'Frying Pan', '🍳', 0, { dmg: 30, range: 2.2, rof: 2, knock: 5, blk: .4, model: 'pan', snd: 'hit_metal' });
add('melee', 'Chainsaw', '🪚', 3, { dmg: 16, range: 2.4, rof: 10, knock: .5, blk: 3, auto: true, model: 'chainsaw' });
add('melee', 'Laser Sword', '🔆', 4, { dmg: 80, range: 3, rof: 2.4, knock: 4, blk: 2, model: 'lsword' });
add('melee', 'Knife', '🔪', 0, { dmg: 28, range: 2, rof: 3.4, knock: 1, blk: .3, model: 'knife', backstab: 3 });
add('melee', 'Hockey Stick', '🏒', 0, { dmg: 26, range: 2.8, rof: 1.8, knock: 9, blk: .5, model: 'bat' });
add('melee', 'Giant Candy Cane', '🍬', 1, { dmg: 40, range: 2.8, rof: 1.6, knock: 7, blk: 1, model: 'cane' });
add('melee', 'Boxing Gloves', '🥊', 0, { dmg: 22, range: 2, rof: 3, knock: 11, blk: .3, model: 'gloves' });

// ---------- deployables (11) ----------
add('place', 'Land Mine', '⭕', 1, { what: 'mine', count: 3, dmg: 110, radius: 4.5 });
add('place', 'C4', '🧱', 2, { what: 'c4', count: 3, dmg: 140, radius: 6, blk: 3 });
add('place', 'Auto Turret', '🗼', 3, { what: 'turret', count: 1, dmg: 9, rof: 6, range: 35, hp: 180, life: 50 });
add('place', 'Barricade', '🧱', 0, { what: 'wall', count: 3 });
add('place', 'Spike Trap', '📌', 1, { what: 'spikes', count: 3, dmg: 45 });
add('place', 'Jump Pad', '🟩', 1, { what: 'jumppad', count: 2 });
add('place', 'Heal Station', '➕', 2, { what: 'healpad', count: 1, life: 30 });
add('place', 'Bear Trap', '🪤', 1, { what: 'beartrap', count: 2, dmg: 35 });
add('place', 'Laser Tripwire', '📍', 2, { what: 'tripwire', count: 2, dmg: 95, radius: 4.5 });
add('place', 'Decoy', '🧍', 1, { what: 'decoy', count: 2, life: 25 });
add('place', 'Sentry Rocket Pod', '🛰️', 4, { what: 'turret', count: 1, dmg: 45, rof: .8, range: 50, hp: 220, life: 45, rockets: true });

// ---------- beams (5) ----------
add('beam', 'Flamethrower', '🔥', 2, { dps: 55, range: 9, fuel: 7, fx: 'fire', model: 'flamer', blk: 1 });
add('beam', 'Freeze Ray', '🧊', 2, { dps: 25, range: 18, fuel: 6, fx: 'ice', model: 'laser' });
add('beam', 'Laser Beam', '🔴', 3, { dps: 60, range: 50, fuel: 5, fx: 'laser', model: 'laser', blk: 1 });
add('beam', 'Leaf Blower', '🍂', 0, { dps: 2, range: 10, fuel: 10, fx: 'push', model: 'flamer' });
add('beam', 'Lightning Gun', '🌩️', 3, { dps: 70, range: 22, fuel: 5, fx: 'zap', model: 'laser' });

// ---------- healing & power-ups (13) ----------
add('heal', 'Bandage', '🩹', 0, { hp: 20, time: 1.5, count: 5 });
add('heal', 'Medkit', '⛑️', 1, { hp: 100, time: 4, count: 2 });
add('heal', 'Small Shield Potion', '🧪', 0, { shield: 25, time: 1.2, count: 4 });
add('heal', 'Big Shield Potion', '🛡️', 2, { shield: 50, time: 3, count: 2 });
add('heal', 'Apple', '🍎', 0, { hp: 10, time: .6, count: 6 });
add('heal', 'Golden Apple', '🍏', 4, { hp: 100, shield: 100, time: 1.5, count: 1 });
add('buff', 'Speed Boots', '👟', 1, { fx: 'speed', dur: 20 });
add('buff', 'Jetpack', '🎒', 3, { fx: 'jetpack', dur: 25 });
add('buff', 'Invisibility Cloak', '👻', 3, { fx: 'invis', dur: 12 });
add('buff', 'Rage Drink', '🥤', 2, { fx: 'rage', dur: 15 });
add('buff', 'Super Jump Potion', '🦘', 1, { fx: 'jump', dur: 20 });
add('buff', 'Bubble Shield', '🫧', 2, { fx: 'bubble', dur: 6 });
add('buff', 'Grappling Hook', '🪝', 2, { fx: 'grapple', count: 6, dur: 0 });

// ---------- calls from the sky (4) ----------
add('call', 'Airstrike Flare', '✈️', 3, { strike: 'airstrike', count: 1, dmg: 80, radius: 5 });
add('call', 'Artillery Radio', '📻', 2, { strike: 'artillery', count: 1, dmg: 70, radius: 5 });
add('call', 'Meteor Shower', '☄️', 3, { strike: 'meteor', count: 1, dmg: 90, radius: 5.5 });
add('call', 'Orbital Laser', '🛰️', 4, { strike: 'orbital', count: 1, dmg: 400, radius: 7 });

export const byId = Object.fromEntries(ITEMS.map(i => [i.id, i]));
export const STARTER = ['pistol', 'baseball_bat'];
export const RARITY_NAMES = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];
export const RARITY_CSS = ['#b7c0c8', '#4fd068', '#4a9aff', '#b45cff', '#ffb52a'];

// roll an item for a chest of rarity r (better chests lean towards better items)
export function rollItem(rand, chestRarity) {
  const w = [[60, 28, 9, 3, 0], [35, 38, 19, 7, 1], [15, 30, 35, 16, 4], [5, 15, 35, 33, 12], [0, 5, 25, 40, 30]][chestRarity];
  let x = rand() * 100, r = 0; for (; r < 4; r++) { if (x < w[r]) break; x -= w[r]; }
  const pool = ITEMS.filter(i => i.rarity === r);
  return pool[(rand() * pool.length) | 0];
}
// stack size / ammo for a fresh copy
export function freshSlot(it) {
  const s = { id: it.id, it };
  if (it.type === 'gun') { s.mag = it.mag; s.ammo = it.reserve; }
  else if (it.type === 'beam') s.fuel = it.fuel;
  else if (it.count) s.count = it.count;
  if (it.type === 'buff' && !it.count) s.count = 1;
  return s;
}
