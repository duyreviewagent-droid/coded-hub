// Arena layout: world size, decorative props (real decoys), and spawn helpers.
// Shared by server.js (authoritative hit/camo checks) and sent to clients for rendering.

const WORLD_W = 1700;
const WORLD_H = 1100;

// Every prop type a hider can disguise as. `r` is the collision/click radius in px.
const PROP_TYPES = {
  tree:    { emoji: '🌳', r: 34, label: 'Tree' },
  rock:    { emoji: '🪨', r: 26, label: 'Rock' },
  crate:   { emoji: '📦', r: 26, label: 'Crate' },
  bush:    { emoji: '🌳', r: 28, label: 'Bush', variant: true },
  barrel:  { emoji: '🛢️', r: 24, label: 'Barrel' },
  hay:     { emoji: '🌾', r: 28, label: 'Hay Bale' },
  bench:   { emoji: '🪑', r: 24, label: 'Bench' },
  bin:     { emoji: '🗑️', r: 22, label: 'Dumpster' },
  statue:  { emoji: '🗿', r: 30, label: 'Statue' },
  bucket:  { emoji: '🪣', r: 20, label: 'Bucket' },
  tent:    { emoji: '⛺', r: 30, label: 'Tent' },
  mailbox: { emoji: '📮', r: 20, label: 'Mailbox' },
};

// Deterministic-ish scatter: seeded PRNG so the map is stable across a server run
// but doesn't require hand-placing 70+ coordinates.
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Four themed zones, each with its own trio of prop types, leaving an open
// cross-shaped field between them to cross while running. Density inside a
// zone is high enough that a hider almost always has same-type decoys within
// camo range to blend into — that's the whole point of the disguise.
const ZONES = [
  { label: '🌲 The Woods',   types: ['tree', 'bush', 'rock'],     rect: [60, 60, 780, 480] },
  { label: '🛠️ The Junkyard', types: ['crate', 'barrel', 'bin'],   rect: [900, 60, 1640, 480] },
  { label: '⛺ The Campsite', types: ['tent', 'hay', 'bucket'],    rect: [60, 600, 780, 1040] },
  { label: '🏛️ The Plaza',    types: ['bench', 'statue', 'mailbox'], rect: [900, 600, 1640, 1040] },
];

function generateProps(seed = 1337) {
  const rand = mulberry32(seed);
  const props = [];
  const margin = 36;
  let id = 1;
  ZONES.forEach(zone => {
    const [x0, y0, x1, y1] = zone.rect;
    const count = 24;
    for (let i = 0; i < count; i++) {
      const type = zone.types[Math.floor(rand() * zone.types.length)];
      const x = Math.round(x0 + margin + rand() * (x1 - x0 - margin * 2));
      const y = Math.round(y0 + margin + rand() * (y1 - y0 - margin * 2));
      props.push({ id: id++, type, x, y });
    }
  });
  return props;
}

function randomSpawn(rand) {
  const margin = 140;
  return {
    x: Math.round(margin + (rand ? rand() : Math.random()) * (WORLD_W - margin * 2)),
    y: Math.round(margin + (rand ? rand() : Math.random()) * (WORLD_H - margin * 2)),
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { WORLD_W, WORLD_H, PROP_TYPES, ZONES, generateProps, randomSpawn };
} else {
  // Browser: the in-page offline server (offline.js) uses the same arena layout.
  window.HSArena = { WORLD_W, WORLD_H, PROP_TYPES, ZONES, generateProps, randomSpawn };
}
