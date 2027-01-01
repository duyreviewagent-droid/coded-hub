// Maps, heights, upgrades, abilities, damage bands, particle indices and body regions.

const c3 = (r, g, b) => [r, g, b];
const R = (a, b) => [a, b];

function M(o) { o.obstacles = o.obstacles || []; return o; }

export const heights = [1500, 2200, 3200, 4500, 6500, 9000, 12000, 16000, 22000, 30000];
export const heightCosts = [0, 15000, 45000, 120000, 300000, 700000, 1500000, 3500000, 7000000, 15000000];
export const heightMult = (h) => 1 + Math.sqrt(h) / 10;

export const maps = [
  M({ name: 'Pebble Hill', blurb: 'Grassy slopes and friendly rocks. A gentle start.', cost: 0, mult: 1, seed: 11,
    rock: c3(0.52, 0.5, 0.47), rock2: c3(0.38, 0.37, 0.35), top: c3(0.33, 0.5, 0.2), ground: c3(0.36, 0.52, 0.22),
    skyTop: c3(0.28, 0.5, 0.86), skyHorizon: c3(0.75, 0.86, 0.95), fog: c3(0.72, 0.82, 0.92), sun: c3(1, 0.96, 0.88), sunElev: 0.9,
    wallW: 0.8, slopeW: 1.6, ledgeW: 0.7, wallAngle: R(62, 78), slopeAngle: R(36, 52), segH: R(2.5, 6), ledgeLen: R(1.5, 3),
    rockDensity: 0.05, rockSize: R(0.35, 0.9), sharp: 0, friction: 0.62, bounce: 0.18, hardness: 1, style: 0, groundStyle: 0, extra: 'none', jagged: 0.1, obstacles: [['pine', 0.004]] }),
  M({ name: 'Old Quarry', blurb: 'Cut stone steps, straight drops, hard landings.', cost: 20000, mult: 1.5, seed: 22,
    rock: c3(0.72, 0.66, 0.56), rock2: c3(0.58, 0.52, 0.43), top: c3(0.66, 0.6, 0.5), ground: c3(0.6, 0.55, 0.46),
    skyTop: c3(0.35, 0.55, 0.85), skyHorizon: c3(0.85, 0.87, 0.88), fog: c3(0.8, 0.8, 0.8), sun: c3(1, 0.95, 0.85), sunElev: 0.8,
    wallW: 1.8, slopeW: 0.3, ledgeW: 1.5, wallAngle: R(82, 88), slopeAngle: R(45, 55), segH: R(2.5, 5), ledgeLen: R(1.2, 2.6),
    rockDensity: 0.04, rockSize: R(0.3, 0.8), sharp: 0.1, friction: 0.6, bounce: 0.15, hardness: 1.1, style: 1, groundStyle: 5, extra: 'dust', jagged: 0.05, obstacles: [['stake', 0.004]] }),
  M({ name: 'Red Canyon', blurb: 'Tall sandstone walls. Long drops, then bang.', cost: 50000, mult: 2, seed: 33,
    rock: c3(0.72, 0.36, 0.2), rock2: c3(0.55, 0.24, 0.14), top: c3(0.78, 0.5, 0.3), ground: c3(0.74, 0.46, 0.28),
    skyTop: c3(0.3, 0.48, 0.8), skyHorizon: c3(0.98, 0.78, 0.55), fog: c3(0.93, 0.72, 0.52), sun: c3(1, 0.85, 0.65), sunElev: 0.45,
    wallW: 2, slopeW: 0.8, ledgeW: 0.6, wallAngle: R(78, 88), slopeAngle: R(42, 58), segH: R(5, 12), ledgeLen: R(1.2, 2.5),
    rockDensity: 0.05, rockSize: R(0.4, 1.2), sharp: 0.15, friction: 0.66, bounce: 0.16, hardness: 1.05, style: 1, groundStyle: 1, extra: 'dust', jagged: 0.15, obstacles: [['rockSpike', 0.006]] }),
  M({ name: 'Spiky Forest', blurb: 'A pine forest on a cliff. Branches, trunks and sharpened stakes.', cost: 90000, mult: 2.5, seed: 1111,
    rock: c3(0.42, 0.38, 0.33), rock2: c3(0.3, 0.27, 0.23), top: c3(0.24, 0.4, 0.16), ground: c3(0.26, 0.4, 0.17),
    skyTop: c3(0.3, 0.5, 0.78), skyHorizon: c3(0.78, 0.84, 0.86), fog: c3(0.66, 0.74, 0.74), sun: c3(1, 0.93, 0.8), sunElev: 0.6,
    wallW: 1.0, slopeW: 1.8, ledgeW: 0.8, wallAngle: R(65, 82), slopeAngle: R(36, 50), segH: R(4, 10), ledgeLen: R(1.5, 3),
    rockDensity: 0.08, rockSize: R(0.4, 1.1), sharp: 0.3, friction: 0.6, bounce: 0.2, hardness: 1.1, style: 0, groundStyle: 0, extra: 'none', jagged: 0.2,
    obstacles: [['pine', 0.05], ['stake', 0.03]] }),
  M({ name: 'Sea Cliffs', blurb: 'White chalk down to a beach of black boulders.', cost: 150000, mult: 3, seed: 44,
    rock: c3(0.86, 0.85, 0.8), rock2: c3(0.7, 0.7, 0.66), top: c3(0.38, 0.55, 0.26), ground: c3(0.3, 0.3, 0.32),
    skyTop: c3(0.35, 0.6, 0.9), skyHorizon: c3(0.8, 0.9, 0.96), fog: c3(0.78, 0.86, 0.92), sun: c3(1, 0.97, 0.9), sunElev: 0.75,
    wallW: 1.6, slopeW: 1.1, ledgeW: 0.5, wallAngle: R(70, 86), slopeAngle: R(40, 55), segH: R(4, 10), ledgeLen: R(1, 2.2),
    rockDensity: 0.08, rockSize: R(0.5, 1.4), sharp: 0.2, friction: 0.58, bounce: 0.2, hardness: 1.1, style: 2, groundStyle: 2, extra: 'sea', jagged: 0.12, obstacles: [['rockSpike', 0.005]] }),
  M({ name: 'Cactus Canyon', blurb: 'Desert drops studded with giant cacti. Prickly.', cost: 250000, mult: 3.5, seed: 1212,
    rock: c3(0.8, 0.55, 0.35), rock2: c3(0.62, 0.38, 0.22), top: c3(0.85, 0.68, 0.45), ground: c3(0.86, 0.7, 0.48),
    skyTop: c3(0.25, 0.48, 0.85), skyHorizon: c3(0.98, 0.85, 0.65), fog: c3(0.95, 0.82, 0.62), sun: c3(1, 0.9, 0.7), sunElev: 0.8,
    wallW: 1.5, slopeW: 1.2, ledgeW: 0.8, wallAngle: R(75, 88), slopeAngle: R(38, 55), segH: R(4, 11), ledgeLen: R(1.5, 3),
    rockDensity: 0.08, rockSize: R(0.4, 1.2), sharp: 0.3, friction: 0.62, bounce: 0.18, hardness: 1.1, style: 1, groundStyle: 1, extra: 'dust', jagged: 0.2,
    obstacles: [['cactus', 0.04], ['rockSpike', 0.01]] }),
  M({ name: 'Boulder Run', blurb: 'A long steep slope covered in boulders. Pinball.', cost: 400000, mult: 4, seed: 55,
    rock: c3(0.5, 0.48, 0.44), rock2: c3(0.4, 0.37, 0.33), top: c3(0.42, 0.45, 0.28), ground: c3(0.45, 0.43, 0.36),
    skyTop: c3(0.32, 0.52, 0.82), skyHorizon: c3(0.8, 0.84, 0.88), fog: c3(0.76, 0.8, 0.84), sun: c3(1, 0.95, 0.86), sunElev: 0.7,
    wallW: 0.5, slopeW: 2.4, ledgeW: 0.3, wallAngle: R(65, 75), slopeAngle: R(40, 52), segH: R(5, 12), ledgeLen: R(1, 2),
    rockDensity: 0.22, rockSize: R(0.5, 1.6), sharp: 0.1, friction: 0.55, bounce: 0.25, hardness: 1.15, style: 0, groundStyle: 5, extra: 'none', jagged: 0.2, obstacles: [['pine', 0.006]] }),
  M({ name: 'Frozen Crag', blurb: "Ice is slippery. You'll slide into everything.", cost: 650000, mult: 5.5, seed: 66,
    rock: c3(0.72, 0.8, 0.88), rock2: c3(0.5, 0.58, 0.68), top: c3(0.94, 0.96, 1), ground: c3(0.9, 0.93, 0.97),
    skyTop: c3(0.42, 0.55, 0.72), skyHorizon: c3(0.85, 0.88, 0.92), fog: c3(0.84, 0.87, 0.91), sun: c3(0.95, 0.97, 1), sunElev: 0.5,
    wallW: 1.2, slopeW: 1.6, ledgeW: 0.6, wallAngle: R(70, 85), slopeAngle: R(30, 48), segH: R(4, 10), ledgeLen: R(1.5, 3),
    rockDensity: 0.1, rockSize: R(0.4, 1.3), sharp: 0.3, friction: 0.14, bounce: 0.22, hardness: 1.25, style: 3, groundStyle: 3, extra: 'snow', jagged: 0.3, obstacles: [['icicle', 0.012], ['pine', 0.004]] }),
  M({ name: 'Dead Forest', blurb: 'Bare dead trees with snapped, pointed branches. Grim.', cost: 1000000, mult: 5, seed: 1313,
    rock: c3(0.36, 0.34, 0.33), rock2: c3(0.24, 0.23, 0.22), top: c3(0.34, 0.32, 0.26), ground: c3(0.3, 0.28, 0.24),
    skyTop: c3(0.3, 0.32, 0.38), skyHorizon: c3(0.62, 0.6, 0.58), fog: c3(0.5, 0.5, 0.5), sun: c3(0.9, 0.85, 0.8), sunElev: 0.4,
    wallW: 1.2, slopeW: 1.6, ledgeW: 0.7, wallAngle: R(68, 86), slopeAngle: R(36, 52), segH: R(4, 10), ledgeLen: R(1.2, 2.6),
    rockDensity: 0.1, rockSize: R(0.4, 1.2), sharp: 0.5, friction: 0.6, bounce: 0.18, hardness: 1.2, style: 0, groundStyle: 5, extra: 'dust', jagged: 0.3,
    obstacles: [['deadTree', 0.05], ['stake', 0.03]] }),
  M({ name: 'Volcano Rim', blurb: 'Black glassy basalt. Every edge is sharp.', cost: 1600000, mult: 7, seed: 77,
    rock: c3(0.2, 0.19, 0.19), rock2: c3(0.12, 0.11, 0.11), top: c3(0.25, 0.22, 0.2), ground: c3(0.16, 0.14, 0.13),
    skyTop: c3(0.18, 0.1, 0.12), skyHorizon: c3(0.75, 0.32, 0.15), fog: c3(0.42, 0.22, 0.16), sun: c3(1, 0.6, 0.4), sunElev: 0.35,
    wallW: 1.4, slopeW: 1.4, ledgeW: 0.5, wallAngle: R(70, 86), slopeAngle: R(38, 55), segH: R(4, 11), ledgeLen: R(1, 2.2),
    rockDensity: 0.12, rockSize: R(0.4, 1.3), sharp: 0.55, friction: 0.7, bounce: 0.14, hardness: 1.3, style: 4, groundStyle: 4, extra: 'lava', jagged: 0.35, obstacles: [['deadTree', 0.008], ['rockSpike', 0.012]] }),
  M({ name: 'Icicle Abyss', blurb: 'Blue ice walls bristling with spears of ice.', cost: 2500000, mult: 8, seed: 1414,
    rock: c3(0.6, 0.75, 0.9), rock2: c3(0.4, 0.55, 0.72), top: c3(0.9, 0.95, 1), ground: c3(0.86, 0.92, 0.98),
    skyTop: c3(0.2, 0.3, 0.55), skyHorizon: c3(0.7, 0.8, 0.9), fog: c3(0.7, 0.8, 0.9), sun: c3(0.9, 0.95, 1), sunElev: 0.45,
    wallW: 1.6, slopeW: 1.2, ledgeW: 0.8, wallAngle: R(72, 88), slopeAngle: R(32, 50), segH: R(4, 11), ledgeLen: R(1.5, 3),
    rockDensity: 0.08, rockSize: R(0.4, 1.2), sharp: 0.5, friction: 0.15, bounce: 0.22, hardness: 1.3, style: 3, groundStyle: 3, extra: 'snow', jagged: 0.4,
    obstacles: [['icicle', 0.05]] }),
  M({ name: 'Stairway to Pain', blurb: 'Hundreds of stone steps. Bounce on every one.', cost: 3800000, mult: 9, seed: 88,
    rock: c3(0.6, 0.58, 0.55), rock2: c3(0.45, 0.44, 0.42), top: c3(0.5, 0.56, 0.36), ground: c3(0.4, 0.5, 0.3),
    skyTop: c3(0.3, 0.45, 0.78), skyHorizon: c3(0.9, 0.82, 0.75), fog: c3(0.82, 0.8, 0.8), sun: c3(1, 0.9, 0.78), sunElev: 0.55,
    wallW: 3, slopeW: 0, ledgeW: 3, wallAngle: R(80, 88), slopeAngle: R(45, 50), segH: R(1.2, 2.4), ledgeLen: R(0.8, 1.4),
    rockDensity: 0.05, rockSize: R(0.3, 0.8), sharp: 0.2, friction: 0.5, bounce: 0.28, hardness: 1.2, style: 1, groundStyle: 0, extra: 'none', jagged: 0.1, obstacles: [['stake', 0.008]] }),
  M({ name: 'Spike Gorge', blurb: 'Jagged rocks like broken teeth. Nasty.', cost: 6000000, mult: 12, seed: 99,
    rock: c3(0.42, 0.4, 0.46), rock2: c3(0.28, 0.26, 0.32), top: c3(0.36, 0.38, 0.3), ground: c3(0.34, 0.32, 0.34),
    skyTop: c3(0.22, 0.26, 0.4), skyHorizon: c3(0.6, 0.6, 0.66), fog: c3(0.5, 0.52, 0.58), sun: c3(0.9, 0.9, 1), sunElev: 0.6,
    wallW: 1.6, slopeW: 1.4, ledgeW: 0.4, wallAngle: R(72, 88), slopeAngle: R(42, 58), segH: R(4, 12), ledgeLen: R(1, 2),
    rockDensity: 0.16, rockSize: R(0.4, 1.2), sharp: 1, friction: 0.66, bounce: 0.15, hardness: 1.35, style: 5, groundStyle: 5, extra: 'none', jagged: 0.75, obstacles: [['rockSpike', 0.04]] }),
  M({ name: 'Crystal Chasm', blurb: 'A dark gorge full of glowing, razor-edged crystals.', cost: 9000000, mult: 14, seed: 1515,
    rock: c3(0.22, 0.2, 0.28), rock2: c3(0.14, 0.12, 0.2), top: c3(0.26, 0.22, 0.32), ground: c3(0.2, 0.18, 0.26),
    skyTop: c3(0.08, 0.06, 0.18), skyHorizon: c3(0.42, 0.28, 0.55), fog: c3(0.3, 0.22, 0.42), sun: c3(0.85, 0.75, 1), sunElev: 0.5,
    wallW: 1.6, slopeW: 1.3, ledgeW: 0.6, wallAngle: R(72, 88), slopeAngle: R(38, 55), segH: R(4, 12), ledgeLen: R(1, 2.2),
    rockDensity: 0.1, rockSize: R(0.4, 1.2), sharp: 0.8, friction: 0.6, bounce: 0.18, hardness: 1.4, style: 5, groundStyle: 4, extra: 'none', jagged: 0.6,
    obstacles: [['crystal', 0.05]] }),
  M({ name: 'Mount Agony', blurb: 'The big one. Ice, spikes, boulders. Everything.', cost: 14000000, mult: 16, seed: 1010,
    rock: c3(0.46, 0.46, 0.5), rock2: c3(0.3, 0.3, 0.34), top: c3(0.95, 0.96, 1), ground: c3(0.9, 0.92, 0.96),
    skyTop: c3(0.14, 0.24, 0.5), skyHorizon: c3(0.78, 0.72, 0.8), fog: c3(0.7, 0.72, 0.8), sun: c3(1, 0.92, 0.85), sunElev: 0.4,
    wallW: 1.5, slopeW: 1.5, ledgeW: 0.6, wallAngle: R(72, 88), slopeAngle: R(38, 55), segH: R(4, 12), ledgeLen: R(1, 2.4),
    rockDensity: 0.18, rockSize: R(0.5, 1.6), sharp: 0.7, friction: 0.45, bounce: 0.2, hardness: 1.45, style: 5, groundStyle: 3, extra: 'snow', jagged: 0.5, obstacles: [['pine', 0.01], ['icicle', 0.012], ['rockSpike', 0.015]] }),
];

export const Up = { jump: 0, run: 1, brittle: 2, cash: 3, air: 4 };
export const upgrades = [
  { name: 'Jump Power', desc: 'Leap higher and further off the edge', costs: [8000, 40000, 160000, 600000, 2000000] },
  { name: 'Run Speed', desc: 'Faster run-up, faster launch', costs: [6000, 30000, 120000, 450000, 1500000] },
  { name: 'Brittle Bones', desc: '+18% bone damage per level', costs: [12000, 60000, 250000, 900000, 3000000] },
  { name: 'Cash Boost', desc: '+25% cash per level', costs: [15000, 80000, 350000, 1300000, 4500000] },
  { name: 'Air Control', desc: 'Flip and roll harder in the air', costs: [10000, 80000, 500000] },
];
for (const u of upgrades) u.max = u.costs.length;

export const abilities = [
  { name: 'Rocket Slam', desc: 'Blast yourself down into the rocks', cost: 25000, uses: 2 },
  { name: 'Air Jump', desc: 'Jump again in mid-air', cost: 15000, uses: 3 },
  { name: 'Rock Magnet', desc: 'Get yanked into the nearest obstacle', cost: 60000, uses: 2 },
  { name: 'Mega Mass', desc: 'Heavy as lead for 6 s: double damage', cost: 150000, uses: 1 },
  { name: 'Explosion', desc: 'Blow yourself up. Every bone takes a hit', cost: 400000, uses: 1 },
  { name: 'Bullet Time', desc: 'Slow motion for 4 s and double cash', cost: 1000000, uses: 1 },
  { name: 'Jetpack', desc: 'Hold 7 to fly, steer with W A S D. 8 s of fuel', cost: 750000, uses: 1 },
];

// Damage bands. Crossing into each one pays out.
export const Injury = { fine: 0, bruised: 1, cracked: 2, broken: 3, shattered: 4 };
export const injuryOf = (d) => (d >= 100 ? 4 : d >= 68 ? 3 : d >= 38 ? 2 : d >= 14 ? 1 : 0);
export const injuryLabel = ['OK', 'BRUISED', 'CRACKED', 'BROKEN', 'SHATTERED'];
export const injuryCash = [0, 1.5, 4, 9, 18];
export const injuryColor = [[0.93, 0.91, 0.84], [1, 0.66, 0.66], [0.93, 0.22, 0.18], [0.52, 0.04, 0.05], [0.04, 0.03, 0.03]];

// Particle indices
export const PI = {
  head: 0, neck: 1, chest: 2, pelvis: 3,
  lSh: 4, lEl: 5, lHa: 6, rSh: 7, rEl: 8, rHa: 9,
  lHip: 10, lKn: 11, lAn: 12, lToe: 13, rHip: 14, rKn: 15, rAn: 16, rToe: 17,
  count: 18,
};

// Body regions
export const Reg = {
  skull: 0, jaw: 1, neck: 2, lClav: 3, rClav: 4, ribs: 5, spine: 6, pelvis: 7, lHum: 8, rHum: 9, lFore: 10, rFore: 11,
  lHand: 12, rHand: 13, lFem: 14, rFem: 15, lShin: 16, rShin: 17, lFoot: 18, rFoot: 19,
};
export const REGION_COUNT = 20;
export const regionName = ['Skull', 'Jaw', 'Neck', 'Left Shoulder', 'Right Shoulder', 'Ribcage', 'Spine', 'Pelvis',
  'Left Upper Arm', 'Right Upper Arm', 'Left Forearm', 'Right Forearm', 'Left Hand', 'Right Hand',
  'Left Thigh', 'Right Thigh', 'Left Shin', 'Right Shin', 'Left Foot', 'Right Foot'];
const G = Reg;
export const regionNeighbours = [
  [G.jaw, G.neck], [G.skull, G.neck], [G.skull, G.spine, G.lClav, G.rClav], [G.neck, G.ribs, G.lHum], [G.neck, G.ribs, G.rHum],
  [G.spine, G.lClav, G.rClav], [G.neck, G.ribs, G.pelvis], [G.spine, G.lFem, G.rFem], [G.lClav, G.lFore], [G.rClav, G.rFore],
  [G.lHum, G.lHand], [G.rHum, G.rHand], [G.lFore], [G.rFore], [G.pelvis, G.lShin], [G.pelvis, G.rShin],
  [G.lFem, G.lFoot], [G.rFem, G.rFoot], [G.lShin], [G.rShin],
];
