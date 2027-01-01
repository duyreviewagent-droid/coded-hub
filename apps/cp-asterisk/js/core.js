// * — the game core. Runs in the page for solo and on the server for online lobbies, with the same messages.
// A round: everyone draws anything → a ✱ sweeps in and shows you a drawing for a few seconds → it vanishes and
// you redraw it from memory → your redraw is what the next player sees. Drawings travel along chains like
// the telephone game, and every redraw is scored on how close it came to the one you saw.

export const W = 800, H = 600;
export const PALETTE = ['#1d1b19', '#77736c', '#d8392c', '#f08a24', '#f4c430', '#3aa655', '#17a2a0', '#2f6fd6', '#7b4fc9', '#e0609f', '#8a5a36', '#f1c09a'];
export const SIZES = [4, 9, 18, 34];
export const AVATARS = ['#d8392c', '#2f6fd6', '#3aa655', '#f08a24', '#7b4fc9', '#e0609f', '#17a2a0', '#8a5a36'];
export const MAX_PLAYERS = 8;
export const OPTIONS = {
  draw: [30, 45, 60, 90, 120],
  peek: [3, 5, 6, 8, 10],
  redraw: [20, 30, 45, 60, 90],
  hops: [0, 2, 3, 4, 5, 6, 7, 8],        // 0 = auto
  cpuSkill: [0, 1, 2],
};
export const DEFAULTS = { draw: 60, peek: 6, redraw: 45, hops: 0, cpuSkill: 1 };
export const SKILL_NAMES = ['Sloppy', 'Decent', 'Sharp'];
export const STAR_SEC = 2.6;       // the ✱ sweeps in before each peek
export const COLLECT_SEC = 2.5;    // grace for late drawings when the clock runs out
const CPU_NAMES = ['PIP', 'MOSS', 'JUNO', 'BIXBY', 'NOVA', 'OTTO', 'LUMA', 'REX', 'FIG', 'ZIGGY', 'PERCY', 'WREN'];

export const IDEAS = [
  'a cat on a skateboard', 'a haunted toaster', 'a snail with a jetpack', 'a castle on a cloud', 'your dream house', 'a dog wearing sunglasses',
  'a pizza with a face', 'a robot watering flowers', 'a whale in a bathtub', 'a volcano erupting jelly', 'a frog king', 'a rocket made of fruit',
  'a spider knitting a sweater', 'an octopus doing homework', 'a giant sandwich', 'a lighthouse at night', 'a penguin on vacation', 'a dragon eating spaghetti',
  'a tree house', 'a monster under the bed', 'a cactus in a cowboy hat', 'a bird made of leaves', 'a submarine', 'a hot air balloon',
  'a very tired sun', 'a snowman melting', 'a pirate ship', 'a shark with braces', 'a bicycle with square wheels', 'a mushroom village',
  'a wizard\'s hat', 'a burger tower', 'a banana phone', 'a sleepy owl', 'a UFO taking a cow', 'a turtle racing car',
  'a birthday cake disaster', 'a cloud that is raining cats', 'a duck in a tuxedo', 'an alien selfie', 'a bee delivering mail', 'a moon wearing pajamas',
  'a ghost at the beach', 'a crab playing guitar', 'your best friend as a potato', 'a giraffe in a tiny car', 'a tornado of socks', 'a robot dog',
  'a sock puppet', 'a treasure map', 'a fish riding a bike', 'a giant ice cream cone', 'a train in the mountains', 'a hamster astronaut',
  'a bunny chef', 'a very angry cupcake', 'a boat in a storm', 'a skeleton dancing', 'a dinosaur at school', 'a flower with teeth',
];

// ------------------------------------------------------------------ strokes
// A stroke is { c: palette index (-1 = eraser), w: brush width, p: [x0, y0, x1, y1, ...] } in an 800×600 page.
export function cleanStrokes(s) {
  if (!Array.isArray(s)) return [];
  const out = []; let total = 0;
  for (const st of s.slice(0, 800)) {
    if (!st || !Array.isArray(st.p)) continue;
    const c = Number.isInteger(st.c) && st.c >= -1 && st.c < PALETTE.length ? st.c : 0;
    const w = SIZES.reduce((a, b) => Math.abs(b - st.w) < Math.abs(a - st.w) ? b : a, SIZES[1]);
    const p = [];
    for (let i = 0; i + 1 < st.p.length && p.length < 6000; i += 2) {
      const x = +st.p[i], y = +st.p[i + 1];
      if (!isFinite(x) || !isFinite(y)) continue;
      p.push(Math.round(Math.max(-40, Math.min(W + 40, x))), Math.round(Math.max(-40, Math.min(H + 40, y))));
    }
    if (!p.length) continue;
    total += p.length;
    if (total > 90000) break;
    out.push({ c, w, p });
  }
  return out;
}
export const inkCount = s => (s || []).reduce((n, st) => n + (st.c >= 0 ? st.p.length : 0), 0);

// ------------------------------------------------------------------ scoring
// Both drawings are painted onto an 80×60 grid. Shape = how much of your ink lies near theirs and how much of
// theirs you covered (F1 with a soft distance falloff). Colour = how often your ink matches the nearest colour.
const GW = 80, GH = 60, GS = GW / W;
function raster(strokes) {
  const g = new Int8Array(GW * GH).fill(-1);
  for (const st of strokes || []) {
    const r = Math.max(0.55, st.w * GS * 0.5), r2 = r * r, p = st.p;
    const stamp = (x, y) => {
      const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(GW - 1, Math.ceil(x + r));
      const y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(GH - 1, Math.ceil(y + r));
      for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - x, dy = yy + 0.5 - y;
        if (dx * dx + dy * dy <= r2 + 0.25) g[yy * GW + xx] = st.c;
      }
    };
    if (p.length === 2) { stamp(p[0] * GS, p[1] * GS); continue; }
    for (let i = 2; i < p.length; i += 2) {
      const ax = p[i - 2] * GS, ay = p[i - 1] * GS, bx = p[i] * GS, by = p[i + 1] * GS;
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.5));
      for (let k = (i === 2 ? 0 : 1); k <= n; k++) stamp(ax + (bx - ax) * k / n, ay + (by - ay) * k / n);
    }
  }
  return g;
}
// chamfer distance transform (in cells) that also carries the colour of the nearest ink
function distance(g) {
  const d = new Float32Array(GW * GH), col = new Int8Array(GW * GH);
  for (let i = 0; i < d.length; i++) { d[i] = g[i] >= 0 ? 0 : 1e9; col[i] = g[i]; }
  const A = 1, B = 1.4142;
  const relax = (i, j, w) => { if (d[j] + w < d[i]) { d[i] = d[j] + w; col[i] = col[j]; } };
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const i = y * GW + x;
    if (x > 0) relax(i, i - 1, A);
    if (y > 0) { relax(i, i - GW, A); if (x > 0) relax(i, i - GW - 1, B); if (x < GW - 1) relax(i, i - GW + 1, B); }
  }
  for (let y = GH - 1; y >= 0; y--) for (let x = GW - 1; x >= 0; x--) {
    const i = y * GW + x;
    if (x < GW - 1) relax(i, i + 1, A);
    if (y < GH - 1) { relax(i, i + GW, A); if (x < GW - 1) relax(i, i + GW + 1, B); if (x > 0) relax(i, i + GW - 1, B); }
  }
  return { d, col };
}
const near = dd => Math.max(0, 1 - dd / 4);
export function similarity(target, drawing) {
  const a = raster(target), b = raster(drawing);
  let na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { if (a[i] >= 0) na++; if (b[i] >= 0) nb++; }
  if (!na || !nb) return 0;
  const da = distance(a), db = distance(b);
  let prec = 0, rec = 0, colHit = 0, colN = 0;
  for (let i = 0; i < a.length; i++) {
    if (b[i] >= 0) {
      const f = near(da.d[i]); prec += f;
      if (f > 0) { colN += f; if (da.col[i] === b[i]) colHit += f; }
    }
    if (a[i] >= 0) rec += near(db.d[i]);
  }
  prec /= nb; rec /= na;
  const shape = prec + rec > 0 ? 2 * prec * rec / (prec + rec) : 0;
  const colour = colN ? colHit / colN : 0;
  // two random scribbles in the middle of the page overlap a bit, so ~0.35 raw counts as nothing
  const raw = Math.pow(shape, 0.85) * (0.82 + 0.18 * colour);
  return Math.max(0, Math.min(100, Math.round(100 * (raw - 0.3) / 0.7)));
}

// ------------------------------------------------------------------ CPU artists
const TAU = Math.PI * 2;
const rr = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
function ring(cx, cy, rx, ry, a0 = 0, a1 = TAU, n = 28) { const p = []; for (let i = 0; i <= n; i++) { const t = a0 + (a1 - a0) * i / n; p.push(cx + Math.cos(t) * rx, cy + Math.sin(t) * ry); } return p; }
const poly = (...pts) => pts.flat();
// each doodle is drawn around (0,0) at about ±150 and moved into place afterwards
const DOODLES = {
  house: () => [
    { c: 0, w: 9, p: poly([-110, 140], [-110, -10], [110, -10], [110, 140], [-110, 140]) },
    { c: 2, w: 9, p: poly([-135, -5], [0, -120], [135, -5]) },
    { c: 10, w: 9, p: poly([-25, 140], [-25, 60], [25, 60], [25, 140]) },
    { c: 7, w: 9, p: poly([45, 20], [90, 20], [90, 60], [45, 60], [45, 20]) },
    { c: 1, w: 9, p: poly([60, -60], [60, -110], [85, -110], [85, -40]) },
  ],
  sun: () => {
    const s = [{ c: 4, w: 18, p: ring(0, 0, 60, 60) }];
    for (let i = 0; i < 10; i++) { const t = i / 10 * TAU; s.push({ c: 3, w: 9, p: [Math.cos(t) * 85, Math.sin(t) * 85, Math.cos(t) * 135, Math.sin(t) * 135] }); }
    s.push({ c: 0, w: 9, p: [-20, -15, -20, -5] }, { c: 0, w: 9, p: [20, -15, 20, -5] }, { c: 0, w: 9, p: ring(0, 10, 28, 22, 0.3, Math.PI - 0.3, 12) });
    return s;
  },
  tree: () => [
    { c: 10, w: 18, p: poly([-15, 150], [-12, 20]) }, { c: 10, w: 18, p: poly([15, 150], [12, 20]) },
    { c: 5, w: 18, p: ring(0, -50, 100, 80) }, { c: 5, w: 9, p: ring(-40, -60, 35, 30) },
    { c: 2, w: 18, p: [30, -40] }, { c: 2, w: 18, p: [-50, -20] }, { c: 2, w: 18, p: [10, -90] },
  ],
  cat: () => [
    { c: 0, w: 9, p: ring(0, 10, 110, 95) },
    { c: 0, w: 9, p: poly([-90, -45], [-75, -130], [-25, -80]) }, { c: 0, w: 9, p: poly([90, -45], [75, -130], [25, -80]) },
    { c: 5, w: 18, p: [-40, -10] }, { c: 5, w: 18, p: [40, -10] }, { c: 9, w: 9, p: poly([-10, 25], [10, 25], [0, 38], [-10, 25]) },
    { c: 0, w: 4, p: [-30, 40, -130, 25] }, { c: 0, w: 4, p: [-30, 50, -130, 60] }, { c: 0, w: 4, p: [30, 40, 130, 25] }, { c: 0, w: 4, p: [30, 50, 130, 60] },
  ],
  fish: () => [
    { c: 3, w: 9, p: ring(-10, 0, 110, 65) }, { c: 3, w: 9, p: poly([95, 0], [155, -55], [155, 55], [95, 0]) },
    { c: 0, w: 18, p: [-70, -15] }, { c: 7, w: 4, p: ring(-150, -60, 12, 12) }, { c: 7, w: 4, p: ring(-175, -100, 8, 8) },
    { c: 3, w: 4, p: ring(0, 0, 35, 55, -1.2, 1.2, 12) },
  ],
  flower: () => {
    const s = [{ c: 5, w: 9, p: poly([0, 40], [5, 160]) }, { c: 5, w: 9, p: ring(35, 110, 35, 15) }];
    for (let i = 0; i < 6; i++) { const t = i / 6 * TAU; s.push({ c: 9, w: 9, p: ring(Math.cos(t) * 55, -40 + Math.sin(t) * 55, 32, 32) }); }
    s.push({ c: 4, w: 18, p: ring(0, -40, 22, 22) });
    return s;
  },
  car: () => [
    { c: 2, w: 9, p: poly([-150, 60], [-150, 0], [-80, 0], [-50, -60], [60, -60], [100, 0], [150, 0], [150, 60], [-150, 60]) },
    { c: 0, w: 18, p: ring(-85, 70, 30, 30) }, { c: 0, w: 18, p: ring(85, 70, 30, 30) },
    { c: 7, w: 4, p: poly([-40, -8], [-25, -48], [45, -48], [75, -8], [-40, -8]) }, { c: 4, w: 18, p: [140, 20] },
  ],
  smiley: () => [
    { c: 4, w: 18, p: ring(0, 0, 130, 130) }, { c: 0, w: 18, p: [-45, -35, -45, -20] }, { c: 0, w: 18, p: [45, -35, 45, -20] },
    { c: 0, w: 9, p: ring(0, 10, 75, 60, 0.25, Math.PI - 0.25, 16) },
  ],
  boat: () => [
    { c: 10, w: 9, p: poly([-140, 40], [140, 40], [95, 100], [-95, 100], [-140, 40]) },
    { c: 0, w: 9, p: poly([0, 40], [0, -140]) }, { c: 2, w: 9, p: poly([6, -130], [100, 20], [6, 20]) },
    { c: 7, w: 9, p: poly([-190, 130], [-150, 115], [-110, 130], [-70, 115], [-30, 130], [10, 115], [50, 130], [90, 115], [130, 130], [170, 115], [210, 130]) },
  ],
  mountains: () => [
    { c: 1, w: 9, p: poly([-190, 120], [-80, -80], [0, 40], [80, -120], [190, 120]) },
    { c: 0, w: 9, p: poly([-110, -25], [-80, -80], [-50, -30]) }, { c: 0, w: 9, p: poly([50, -65], [80, -120], [115, -65]) },
    { c: 4, w: 18, p: ring(-150, -110, 25, 25) }, { c: 5, w: 9, p: poly([-190, 120], [190, 120]) },
  ],
  rocket: () => [
    { c: 1, w: 9, p: poly([-40, 90], [-40, -60], [0, -150], [40, -60], [40, 90], [-40, 90]) },
    { c: 2, w: 9, p: poly([-40, 30], [-85, 100], [-40, 90]) }, { c: 2, w: 9, p: poly([40, 30], [85, 100], [40, 90]) },
    { c: 7, w: 9, p: ring(0, -40, 18, 18) }, { c: 3, w: 18, p: poly([-20, 100], [0, 160], [20, 100]) }, { c: 4, w: 9, p: poly([-8, 105], [0, 135], [8, 105]) },
  ],
  snowman: () => [
    { c: 1, w: 9, p: ring(0, 90, 80, 70) }, { c: 1, w: 9, p: ring(0, -35, 55, 50) },
    { c: 0, w: 9, p: poly([-45, -80], [45, -80]) }, { c: 0, w: 9, p: poly([-28, -80], [-28, -140], [28, -140], [28, -80]) },
    { c: 3, w: 9, p: poly([0, -30], [40, -22], [0, -18]) }, { c: 0, w: 18, p: [-18, -48] }, { c: 0, w: 18, p: [18, -48] },
    { c: 10, w: 9, p: poly([-55, 60], [-130, 20]) }, { c: 10, w: 9, p: poly([55, 60], [130, 20]) },
  ],
  star: () => {
    const p = []; for (let i = 0; i <= 10; i++) { const t = -Math.PI / 2 + i / 10 * TAU, r = i % 2 ? 60 : 140; p.push(Math.cos(t) * r, Math.sin(t) * r); }
    return [{ c: 4, w: 9, p }, { c: 0, w: 9, p: [-25, -10, -25, 5] }, { c: 0, w: 9, p: [25, -10, 25, 5] }, { c: 0, w: 4, p: ring(0, 20, 22, 14, 0.3, Math.PI - 0.3, 10) }];
  },
  ghost: () => [
    { c: 8, w: 9, p: poly(...ring(0, -30, 90, 90, Math.PI, TAU, 18).reduce((a, v, i, arr) => (i % 2 ? a : a.concat([[v, arr[i + 1]]])), []), [90, 120], [60, 95], [30, 120], [0, 95], [-30, 120], [-60, 95], [-90, 120], [-90, -30]) },
    { c: 0, w: 18, p: ring(-30, -30, 12, 18) }, { c: 0, w: 18, p: ring(30, -30, 12, 18) }, { c: 0, w: 9, p: ring(0, 30, 18, 22) },
  ],
  umbrella: () => [
    { c: 8, w: 9, p: poly(...ring(0, 0, 150, 110, Math.PI, TAU, 20).reduce((a, v, i, arr) => (i % 2 ? a : a.concat([[v, arr[i + 1]]])), []), [100, 0], [50, 0], [0, 0], [-50, 0], [-100, 0], [-150, 0]) },
    { c: 0, w: 9, p: poly([0, -110], [0, 130]) }, { c: 0, w: 9, p: ring(-25, 130, 25, 25, 0, Math.PI, 10) },
    { c: 7, w: 4, p: [-120, 60, -130, 85] }, { c: 7, w: 4, p: [110, 50, 100, 75] }, { c: 7, w: 4, p: [-70, 100, -80, 125] },
  ],
};
export const DOODLE_NAMES = Object.keys(DOODLES);
function place(strokes, cx, cy, s, rot) {
  const c = Math.cos(rot), n = Math.sin(rot);
  return strokes.map(st => ({ c: st.c, w: st.w, p: st.p.map((v, i) => i % 2 ? cy + (st.p[i - 1] * n + v * c) * s : cx + (v * c - st.p[i + 1] * n) * s) }));
}
function wobble(strokes, amp) {
  return strokes.map(st => {
    const ph = rr(0, TAU), ph2 = rr(0, TAU), f = rr(0.02, 0.05), ox = rr(-amp, amp) * 0.6, oy = rr(-amp, amp) * 0.6, p = [];
    for (let i = 0; i < st.p.length; i += 2) { const t = i * 3; p.push(st.p[i] + ox + Math.sin(t * f + ph) * amp * 0.5, st.p[i + 1] + oy + Math.cos(t * f * 1.3 + ph2) * amp * 0.5); }
    return { c: st.c, w: st.w, p };
  });
}
// resample long segments so wobble bends lines instead of just moving corners
function densify(strokes, step = 12) {
  return strokes.map(st => {
    const p = st.p; if (p.length < 4) return st;
    const q = [p[0], p[1]];
    for (let i = 2; i < p.length; i += 2) {
      const n = Math.max(1, Math.ceil(Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) / step));
      for (let k = 1; k <= n; k++) q.push(p[i - 2] + (p[i] - p[i - 2]) * k / n, p[i - 1] + (p[i + 1] - p[i - 1]) * k / n);
    }
    return { c: st.c, w: st.w, p: q };
  });
}
export function doodle(name = pick(DOODLE_NAMES)) {
  const base = densify(DOODLES[name]());
  return cleanStrokes(wobble(place(base, W / 2 + rr(-70, 70), H / 2 + rr(-40, 40), rr(0.85, 1.25), rr(-0.12, 0.12)), 5));
}
const bbox = s => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const st of s) for (let i = 0; i < st.p.length; i += 2) { x0 = Math.min(x0, st.p[i]); x1 = Math.max(x1, st.p[i]); y0 = Math.min(y0, st.p[i + 1]); y1 = Math.max(y1, st.p[i + 1]); } return { x0, y0, x1, y1 }; };
// a CPU's redraw from memory: skill 0..1 — forgets small bits, drifts, wobbles, sometimes picks another colour
export function recall(target, skill) {
  if (!target || !target.length) return doodle();
  const err = 1 - skill, b = bbox(target), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  const s = 1 + rr(-0.3, 0.3) * err, rot = rr(-0.3, 0.3) * err, tx = rr(-90, 90) * err, ty = rr(-70, 70) * err;
  const c = Math.cos(rot), n = Math.sin(rot);
  const kept = [];
  for (const st of target) {
    const len = st.p.length / 2;
    if (Math.random() < err * (len < 6 ? 0.55 : 0.28)) continue;
    let col = st.c;
    if (col >= 0 && Math.random() < 0.05 + err * 0.3) col = Math.random() < 0.5 ? Math.max(0, col - 1) : Math.min(PALETTE.length - 1, col + 1);
    const p = st.p.map((v, i) => i % 2 ? cy + ty + ((st.p[i - 1] - cx) * n + (v - cy) * c) * s : cx + tx + ((v - cx) * c - (st.p[i + 1] - cy) * n) * s);
    kept.push({ c: col, w: st.w, p });
  }
  if (!kept.length) return doodle();
  return cleanStrokes(wobble(densify(kept, 16), 4 + err * 30));
}

// ------------------------------------------------------------------ the room
export function hopsFor(settings, n) { return settings.hops || (n < 3 ? 4 : Math.min(n, 8)); }
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
const clean = (s, n) => String(s ?? '').replace(/[<>&"\u0000-\u001f]/g, '').trim().slice(0, n);

export class Room {
  // send(player, msg) delivers one message to one human player
  constructor({ code = 'SOLO', solo = false, isPublic = false, send }) {
    Object.assign(this, { code, solo, public: isPublic, sendTo: send, players: [], hostId: 0, phase: 'lobby', settings: { ...DEFAULTS },
      chains: [], order: [], hop: 0, hops: 0, endsAt: 0, collectAt: 0, chat: [], nextBot: 1, games: 0 });
  }
  get humans() { return this.players.filter(p => !p.bot); }
  send(p, m) { if (!p.bot) this.sendTo(p, m); }
  bcast(m) { for (const p of this.players) this.send(p, m); }
  pub(p) { return { id: p.id, name: p.name, color: p.color, bot: !!p.bot, cpu: !!p.cpu, left: !!p.left, spec: !!p.spec, done: !!p.done, total: p.total || 0, host: p.id === this.hostId }; }
  state() { return { t: 'room', code: this.code, solo: this.solo, public: this.public, hostId: this.hostId, phase: this.phase, settings: this.settings, hop: this.hop, hops: this.hops, players: this.players.map(p => this.pub(p)), max: MAX_PLAYERS }; }
  sync() { this.bcast(this.state()); }
  freeColor() { return AVATARS.find(c => !this.players.some(p => p.color === c)) || AVATARS[this.players.length % AVATARS.length]; }
  sys(text) { this.say({ t: 'chat', id: 0, name: '', text, sys: true }); }
  say(m) { this.chat.push(m); if (this.chat.length > 60) this.chat.shift(); this.bcast(m); }

  join(p) {
    if (this.players.length >= MAX_PLAYERS) { const bot = this.players.find(q => q.cpu && this.phase === 'lobby'); if (bot) this.remove(bot); else return false; }
    Object.assign(p, { color: this.freeColor(), total: 0, done: false, spec: this.phase !== 'lobby', sub: null });
    this.players.push(p);
    if (!this.hostId || !this.players.some(q => q.id === this.hostId && !q.bot)) this.hostId = p.id;
    this.sync();
    for (const m of this.chat.slice(-20)) this.send(p, m);
    if (!this.solo) this.sys(`${p.name} joined`);
    if (p.spec) this.send(p, { t: 'spectate' });
    return true;
  }
  addCpu() {
    if (this.players.length >= MAX_PLAYERS || this.phase !== 'lobby') return;
    const used = new Set(this.players.map(p => p.name));
    const name = CPU_NAMES.find(n => !used.has(n)) || 'CPU' + this.nextBot;
    this.players.push({ id: -(this.nextBot++), name, bot: true, cpu: true, color: this.freeColor(), total: 0, done: false, spec: false, sub: null });
    this.sync();
  }
  remove(p) {
    const i = this.players.indexOf(p); if (i < 0) return;
    const inGame = this.phase !== 'lobby' && this.order.includes(p);
    if (inGame && !p.bot) { p.bot = true; p.left = true; p.skill = 0.6; if (!p.done) this.botPlan(p); this.sys(`${p.name} left — a CPU finishes their drawings`); }
    else { this.players.splice(i, 1); if (!p.bot && !this.solo) this.sys(`${p.name} left`); }
    if (!this.players.some(q => !q.bot)) { this.dead = true; return; }
    if (this.hostId === p.id) this.hostId = this.humans[0].id;
    this.sync();
  }

  msg(p, m) {
    if (!m || typeof m !== 'object') return;
    const host = p.id === this.hostId;
    switch (m.t) {
      case 'chat': { const text = clean(m.text, 140); if (text) this.say({ t: 'chat', id: p.id, name: p.name, color: p.color, text }); break; }
      case 'settings':
        if (!host || this.phase !== 'lobby') break;
        for (const k of Object.keys(OPTIONS)) if (m.settings && OPTIONS[k].includes(m.settings[k])) this.settings[k] = m.settings[k];
        this.sync(); break;
      case 'addcpu': if (host) this.addCpu(); break;
      case 'kick': { if (!host) break; const q = this.players.find(q => q.id === m.id && q.id !== p.id); if (q && (q.cpu || this.phase === 'lobby')) { if (!q.bot) this.send(q, { t: 'kicked' }); this.remove(q); if (!q.bot) q.room = null; } break; }
      case 'start': if (host && this.phase === 'lobby') this.start(); break;
      case 'again': if (host && this.phase === 'reveal') { this.toLobby(); if (m.start) this.start(); } break;
      case 'lobby': if (host && this.phase !== 'lobby') this.toLobby(); break;
      case 'ink': if ((this.phase === 'draw' || this.phase === 'redraw') && !p.done) p.sub = cleanStrokes(m.strokes); break;
      case 'submit':
        if (this.phase !== 'draw' && this.phase !== 'redraw' && this.phase !== 'collect') break;
        if (p.spec || p.bot) break;
        if (this.phase === 'collect' || !p.done) p.sub = cleanStrokes(m.strokes);
        if (!p.done) { p.done = true; this.bcast({ t: 'done', id: p.id }); }
        break;
      case 'undone': if ((this.phase === 'draw' || this.phase === 'redraw') && p.done && !p.bot) { p.done = false; this.bcast({ t: 'undone', id: p.id }); } break;
    }
  }

  toLobby() {
    this.phase = 'lobby'; this.hop = 0; this.chains = []; this.order = [];
    this.players = this.players.filter(p => !p.left);
    for (const p of this.players) Object.assign(p, { spec: false, done: false, sub: null, total: 0 });
    this.sync();
  }
  start() {
    this.order = this.players.slice();
    this.hops = hopsFor(this.settings, this.order.length);
    this.chains = this.order.map(p => ({ owner: p.id, name: p.name, color: p.color, frames: [] }));
    const skill = [[0.3, 0.5], [0.52, 0.72], [0.74, 0.9]][this.settings.cpuSkill];
    for (const p of this.order) { p.total = 0; p.spec = false; if (p.cpu) p.skill = rr(skill[0], skill[1]); }
    this.games++;
    this.hop = 0;
    this.enter('draw');
  }
  botPlan(p) {
    const dur = this.phase === 'draw' ? this.settings.draw : this.settings.redraw;
    p.doneAt = now() + dur * rr(0.35, 0.9);
    if (this.phase === 'draw') {         // CPUs never draw the same thing twice in one game
      if (!this.bag?.length) this.bag = DOODLE_NAMES.slice().sort(() => Math.random() - 0.5);
      p.sub = doodle(this.bag.pop());
    } else p.sub = recall(this.targetFor(p), p.skill ?? 0.6);
  }
  targetFor(p) { const i = this.order.indexOf(p); if (i < 0 || !this.hop) return null; const c = this.chains[this.chainIdx(i)]; return c.frames[c.frames.length - 1].strokes; }
  chainIdx(i) { const n = this.order.length; return (((i - this.hop) % n) + n) % n; }
  enter(phase) {
    this.phase = phase;
    const t = now();
    for (const p of this.order) { p.done = false; if (phase === 'draw' || phase === 'redraw') p.sub = null; }
    const dur = phase === 'draw' ? this.settings.draw : phase === 'redraw' ? this.settings.redraw : phase === 'star' ? STAR_SEC : phase === 'peek' ? this.settings.peek : 0;
    this.endsAt = t + dur;
    this.sync();
    for (const p of this.order) {
      if (p.bot && (phase === 'draw' || phase === 'redraw')) this.botPlan(p);
      const m = { t: 'phase', phase, ms: Math.round(dur * 1000), hop: this.hop, hops: this.hops };
      if (phase === 'draw') m.idea = pick(IDEAS);
      if (phase === 'star' || phase === 'peek') {
        const i = this.order.indexOf(p), c = this.chains[this.chainIdx(i)];
        m.from = { name: c.frames[c.frames.length - 1].name, color: c.frames[c.frames.length - 1].color };
        if (phase === 'peek') m.target = this.targetFor(p);
      }
      this.send(p, m);
    }
    for (const p of this.players) if (p.spec) this.send(p, { t: 'phase', phase, ms: Math.round(dur * 1000), hop: this.hop, hops: this.hops, spec: true });
  }
  // called when the draw/redraw clock runs out (or everyone is done): gather drawings and move on
  collect() {
    this.phase = 'collect';
    this.collectAt = now() + COLLECT_SEC;
    for (const p of this.order) if (!p.done && !p.bot) this.send(p, { t: 'collect' });
  }
  finishDrawing() {
    const wasHop = this.hop;
    if (wasHop === 0) {
      this.order.forEach((p, i) => this.chains[i].frames.push({ by: p.id, name: p.name, color: p.color, strokes: p.sub || [], score: null }));
    } else {
      const results = [];
      this.order.forEach((p, i) => {
        const c = this.chains[this.chainIdx(i)], target = c.frames[c.frames.length - 1].strokes;
        const strokes = p.sub || [], score = similarity(target, strokes);
        results.push({ c, f: { by: p.id, name: p.name, color: p.color, strokes, score } });
        p.total += score;
        this.send(p, { t: 'scored', score, hop: wasHop });
      });
      for (const r of results) r.c.frames.push(r.f);
    }
    for (const p of this.order) p.sub = null;
    if (wasHop >= this.hops) return this.reveal();
    this.hop++;
    this.enter('star');
  }
  reveal() {
    this.phase = 'reveal';
    for (const c of this.chains) { const f = c.frames; c.kept = f.length > 1 ? similarity(f[0].strokes, f[f.length - 1].strokes) : 0; }
    const standings = this.order.map(p => ({ id: p.id, name: p.name, color: p.color, total: p.total, avg: Math.round(p.total / Math.max(1, this.hops)), cpu: !!p.cpu, left: !!p.left })).sort((a, b) => b.total - a.total);
    this.sync();
    this.bcast({ t: 'reveal', chains: this.chains, standings, hops: this.hops });
  }

  tick() {
    const t = now();
    const drawing = this.phase === 'draw' || this.phase === 'redraw';
    if (drawing) {
      for (const p of this.order) if (p.bot && !p.done && t >= p.doneAt) { p.done = true; this.bcast({ t: 'done', id: p.id }); }
      if (t >= this.endsAt || this.order.every(p => p.done)) this.collect();
    } else if (this.phase === 'collect') {
      if (t >= this.collectAt || this.order.every(p => p.done || p.bot)) this.finishDrawing();
    } else if (this.phase === 'star' && t >= this.endsAt) this.enter('peek');
    else if (this.phase === 'peek' && t >= this.endsAt) this.enter('redraw');
  }
}
