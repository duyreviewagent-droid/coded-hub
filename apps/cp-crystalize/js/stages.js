// The five cities. After stage 5 they come round again as bigger, harder "II", "III"… versions with new layouts.
export const CRYSTALS = [
  { name: 'Ruby', color: 0xff2f55, css: '#ff3d63' },
  { name: 'Amber', color: 0xffa424, css: '#ffae3a' },
  { name: 'Emerald', color: 0x2dff8c, css: '#3dffa0' },
  { name: 'Sapphire', color: 0x2f7bff, css: '#4a8cff' },
  { name: 'Amethyst', color: 0xb24bff, css: '#c06bff' },
];

const BASE = [
  {
    name: 'Meridian', sub: 'Downtown · Morning',
    sky: { type: 'sky', elev: 32, az: 135, turbidity: 3.2, rayleigh: 1.25, mie: 0.004, mieG: 0.8 },
    sun: [0xfff1dc, 3.4], hemi: [0xbfd6ff, 0x6b6257, 0.55], fog: [0xb9c8d8, 0.0026], exposure: 0.62,
    night: false, weather: null, wet: 0, snow: 0, trees: 'leafy', warm: 0.5, bloom: [0.32, 0.5, 0.92],
    styles: { glass: 3, teal: 2, office: 3, panel: 2, stone: 2, brick: 1 }, height: 1.0,
    music: { root: 62, mode: 'lydian', bpm: 92, prog: [0, 4, 5, 3] },
    amb: { birds: 1, traffic: 1 },
  },
  {
    name: 'Port Halcyon', sub: 'Harbor · Golden Hour',
    sky: { type: 'sky', elev: 9, az: 250, turbidity: 6, rayleigh: 2.4, mie: 0.006, mieG: 0.86 },
    sun: [0xffb36b, 3.2], hemi: [0xb5c4e6, 0x7a5a42, 1.1], fog: [0xd9a985, 0.0028], exposure: 0.85,
    night: false, weather: null, wet: 0, snow: 0, trees: 'palm', warm: 0.8, bloom: [0.45, 0.55, 0.88], water: true,
    styles: { brick: 3, brick2: 3, stone: 2, panel: 1, glass: 1, bronze: 1 }, height: 0.75,
    music: { root: 57, mode: 'major', bpm: 84, prog: [0, 5, 3, 4] },
    amb: { gulls: 1, waves: 1, traffic: 0.7 },
  },
  {
    name: 'Neon Ward', sub: 'Rain · Midnight',
    sky: { type: 'night', top: 0x03050b, horizon: 0x1a1d2c, glow: 0x5a3a52 },
    sun: [0x8aa0d0, 0.35], hemi: [0x3a4766, 0x1a1620, 0.6], fog: [0x161a26, 0.0062], exposure: 0.85,
    night: true, weather: 'rain', wet: 1, snow: 0, trees: 'leafy', warm: 0.45, bloom: [0.55, 0.5, 0.75],
    styles: { glass: 3, bronze: 2, office: 2, panel: 1, teal: 2, brick: 1 }, height: 1.25,
    music: { root: 53, mode: 'minor', bpm: 100, prog: [0, 5, 2, 6] },
    amb: { rain: 1, traffic: 0.8, sirens: 1 },
  },
  {
    name: 'Frostgate', sub: 'Snowfall · Overcast',
    sky: { type: 'overcast', top: 0x8f98a6, horizon: 0xcfd5dd, glow: 0xdfe3e8 },
    sun: [0xe8eef8, 1.1], hemi: [0xd9e2ee, 0x8a8f96, 1.05], fog: [0xc6ccd4, 0.0075], exposure: 0.62,
    night: false, weather: 'snow', wet: 0.3, snow: 1, trees: 'bare', warm: 0.85, bloom: [0.25, 0.5, 0.95],
    styles: { stone: 3, brick: 3, brick2: 2, office: 2, glass: 1 }, height: 0.9,
    music: { root: 60, mode: 'dorian', bpm: 76, prog: [0, 3, 6, 4] },
    amb: { wind: 1, traffic: 0.5 },
  },
  {
    name: 'Solace', sub: 'Desert City · Dusk',
    sky: { type: 'sky', elev: 4, az: 285, turbidity: 9, rayleigh: 3.2, mie: 0.01, mieG: 0.9 },
    sun: [0xff8a4a, 2.8], hemi: [0x9a9fd0, 0x86603f, 1.15], fog: [0xc98e6a, 0.0034], exposure: 0.95,
    night: false, dusk: true, weather: 'dust', wet: 0, snow: 0, trees: 'palm', dry: 1, warm: 0.9, bloom: [0.55, 0.55, 0.85],
    styles: { stucco: 5, stone: 2, bronze: 2, panel: 1, glass: 1 }, height: 0.8,
    music: { root: 55, mode: 'phrygian', bpm: 88, prog: [0, 1, 6, 0] },
    amb: { wind: 0.6, traffic: 0.6, crickets: 1 },
  },
];

export const ROMAN = ['', '', ' II', ' III', ' IV', ' V', ' VI', ' VII', ' VIII', ' IX', ' X'];
export function stage(n) {
  const base = BASE[n % BASE.length], lap = Math.floor(n / BASE.length);
  return {
    ...base,
    index: n, lap,
    title: base.name + (lap === 0 ? '' : ROMAN[lap + 1] || ` ${lap + 1}`),
    seed: 1009 + n * 7919,
    blocks: Math.min(10, 6 + lap),           // city is blocks × blocks
    carSpeed: 1 + lap * 0.12,
  };
}
export const STAGE_COUNT = BASE.length;
