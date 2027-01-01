// Procedural textures: reptile scale normal maps, forest floor, bark, leaves, grass. All made at load time on canvases.
import * as THREE from 'three';

function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) ^ Math.imul(s ^ (s >>> 13), 3266489917)) >>> 0) / 4294967296 * 0.5 + (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296 * 0.5; }
export const RNG = rng;

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// height field (Float32 w*h, tiling) -> RGB normal map canvas texture
function heightToNormal(H, w, h, strength) {
  const c = canvas(w, h), g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const xl = H[y * w + ((x - 1 + w) % w)], xr = H[y * w + ((x + 1) % w)];
    const yu = H[((y - 1 + h) % h) * w + x], yd = H[((y + 1) % h) * w + x];
    let nx = (xl - xr) * strength, ny = (yu - yd) * strength, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * w + x) * 4;
    d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8; return t;
}
function heightToGray(H, w, h, lo, hi) {
  const c = canvas(w, h), g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
  for (let i = 0; i < w * h; i++) { const v = (lo + (hi - lo) * H[i]) * 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; return t;
}

// Voronoi scales on a jittered (hex-ish) grid. kind: 'bead' (domed round, Komodo), 'over' (overlapping keeled, anole),
// 'gran' (granular tubercles, chameleon), 'skin' (smooth frog skin with soft bumps)
export function scaleMaps(kind, seed = 1) {
  const W = 256, N = 16; // N cells per side, tiling
  const r = rng(seed * 97 + kind.length);
  const pts = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const off = (j % 2) * 0.5;
    pts.push([(i + off + 0.5 + (r() - 0.5) * 0.55) / N, (j + 0.5 + (r() - 0.5) * 0.45) / N, r()]);
  }
  const H = new Float32Array(W * W);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / W;
    let d1 = 9, d2 = 9, cr = 0, cdx = 0, cdy = 0;
    const ci = Math.floor(u * N), cj = Math.floor(v * N);
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      const ii = (ci + di + N) % N, jj = (cj + dj + N) % N, p = pts[jj * N + ii];
      let dx = p[0] - u, dy = p[1] - v;
      dx -= Math.round(dx); dy -= Math.round(dy);
      const dd = Math.hypot(dx, dy);
      if (dd < d1) { d2 = d1; d1 = dd; cr = p[2]; cdx = dx; cdy = dy; } else if (dd < d2) d2 = dd;
    }
    const edge = (d2 - d1) * N; // 0 at border
    let hgt;
    if (kind === 'bead') hgt = Math.pow(Math.min(1, edge * 1.6), 0.55) * (0.8 + cr * 0.2);
    else if (kind === 'gran') hgt = Math.pow(Math.min(1, edge * 2.2), 0.7) * (0.6 + cr * 0.4) * (1 - d1 * N * 0.4);
    else if (kind === 'over') { // shingle: rises toward the cell's back edge, sharp drop at the front
      const along = -cdy * N; hgt = Math.min(1, edge * 2.5) * (0.55 + along * 0.6 + cr * 0.15);
    } else { // skin: soft bumps
      hgt = 0.5 + 0.5 * Math.cos(Math.min(Math.PI, d1 * N * 2.6)) * (0.3 + cr * 0.7);
    }
    H[y * W + x] = Math.max(0, hgt);
  }
  const str = { bead: 3.2, gran: 2.6, over: 2.4, skin: 0.9 }[kind];
  return { normal: heightToNormal(H, W, W, str), rough: heightToGray(H, W, W, kind === 'skin' ? 0.32 : 0.78, kind === 'skin' ? 0.22 : 0.5) };
}

// value noise for canvases
function makeNoise(seed) {
  const r = rng(seed), P = new Float32Array(256 * 256); for (let i = 0; i < P.length; i++) P[i] = r();
  const at = (x, y) => P[((y & 255) << 8) | (x & 255)];
  return (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v; };
}
function fbm(n, x, y, oct, period) { let s = 0, a = 0.5, f = 1, t = 0; for (let o = 0; o < oct; o++) { s += a * n((x * f) % (period * f), (y * f) % (period * f)); t += a; a *= 0.5; f *= 2; } return s / t; }

// ---- leaf litter: shapes shared by the ground texture and the 3D litter atlas
// half-width profile of a leaf at t (0 = stalk, 1 = tip); type 0 elliptic drip-tip, 1 ovate, 2 lanceolate, 3 round, 4 heart
function leafHalfW(type, t) {
  const s = Math.sin(Math.PI * t);
  if (type === 0) return Math.pow(Math.max(0, s), .75) * (1 - .55 * Math.max(0, (t - .82) / .18));
  if (type === 1) return Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, .72))), .8);
  if (type === 2) return Math.pow(Math.max(0, s), 1.1) * .9;
  if (type === 3) return Math.pow(Math.max(0, s), .5);
  return Math.pow(Math.max(0, Math.sin(Math.PI * (t * .88 + .12))), .55) * (t < .12 ? t / .12 * .7 + .3 : 1);
}
function leafPoly(g, type, L, W, r, tatter) {
  const N = 18, pts = [];
  for (let side = -1; side <= 1; side += 2) for (let i = 0; i <= N; i++) {
    const t = side < 0 ? i / N : 1 - i / N; let w = leafHalfW(type, t) * W * .5;
    if (tatter && r() < tatter) w *= .45 + r() * .4;            // chewed / broken edges
    pts.push([t * L, side * w]);
  }
  g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const p of pts) g.lineTo(p[0], p[1]); g.closePath();
}
function leafVeins(g, type, L, W, r, alpha, col, skeleton) {
  g.strokeStyle = col; g.globalAlpha = alpha; g.lineWidth = Math.max(.8, W * .045); g.beginPath(); g.moveTo(0, 0); g.lineTo(L * .97, 0); g.stroke();
  const n = 5 + Math.floor(L / 18); g.lineWidth = Math.max(.5, W * .02);
  for (let k = 1; k < n; k++) { const t = k / n, x = t * L, w = leafHalfW(type, Math.min(1, t + .12)) * W * .46;
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x, 0); g.quadraticCurveTo(x + L * .07, s * w * .5, x + L * .13, s * w); g.stroke(); } }
  if (skeleton) { g.lineWidth = Math.max(.4, W * .012); for (let k = 0; k < n * 6; k++) { const x = r() * L * .9, y = (r() - .5) * leafHalfW(type, x / L) * W * .8; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - .5) * L * .12, y + (r() - .5) * W * .25); g.stroke(); } }
  g.globalAlpha = 1;
}
// a dead-leaf colour (sRGB hsl): browns, tans, ochres, a few dark wet ones, rare fresh fall
function litterHSL(r) {
  const k = r();
  if (k < .16) return [18 + r() * 14, 22 + r() * 15, 6 + r() * 7];        // dark, wet
  if (k < .26) return [28 + r() * 10, 18 + r() * 15, 38 + r() * 14];      // pale tan, dry
  if (k < .35) return [34 + r() * 8, 40 + r() * 18, 28 + r() * 10];       // ochre
  if (k < .47) return [12 + r() * 10, 32 + r() * 18, 18 + r() * 10];      // reddish brown
  if (k < .49) return [50 + r() * 15, 30 + r() * 15, 24 + r() * 8];      // freshly fallen, yellow-green
  return [22 + r() * 12, 28 + r() * 22, 15 + r() * 15];                   // mid browns
}
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

// Forest floor: a near-continuous layer of overlapping dead leaves over dark soil, with twigs. The tile covers ~2.2 m.
// Returns {map, normal}. Height comes from leaf stacking + curl, so the normal map has real relief at leaf edges.
export function forestFloor(seed = 3) {
  const W = 1024, c = canvas(W, W), g = c.getContext('2d'), hc = canvas(W, W), h = hc.getContext('2d'), r = rng(seed), n = makeNoise(seed);
  // soil base
  const img = g.createImageData(W, W), d = img.data;
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const f = fbm(n, x / W * 24, y / W * 24, 4, 24), i = (y * W + x) * 4, v = .55 + f * .7;
    d[i] = 44 * v; d[i + 1] = 32 * v; d[i + 2] = 22 * v; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); h.fillStyle = '#202020'; h.fillRect(0, 0, W, W);
  for (let k = 0; k < 2500; k++) { const x = r() * W, y = r() * W, s = .6 + r() * 1.8, v = 35 + r() * 50; g.fillStyle = `rgb(${v},${v * .85},${v * .7})`; g.fillRect(x, y, s, s); }
  const wrap = (x, y, m, fn) => { for (const ox of [-W, 0, W]) for (const oy of [-W, 0, W]) { if (x + ox < -m || x + ox > W + m || y + oy < -m || y + oy > W + m) continue; fn(x + ox, y + oy); } };
  // leaves, back to front (later = higher)
  const N = 3600;
  for (let k = 0; k < N; k++) {
    const x = r() * W, y = r() * W, a = r() * 6.283, type = (r() * 5) | 0;
    const L = 14 + 100 * Math.pow(r(), 2.3), Wd = L * (type === 2 ? .22 + r() * .1 : type === 3 ? .7 + r() * .2 : .38 + r() * .22);
    const [hh, ss, ll] = litterHSL(r), skel = r() < .05, curl = r(), tat = r() < .35 ? .12 : 0, sd = r() * 1e6 | 0;
    const layer = 70 + k / N * 110 + r() * 15;
    wrap(x, y, L, (px, py) => {
      const rr = rng(sd);
      g.save(); g.translate(px, py); g.rotate(a); g.translate(-L / 2, 0);
      // contact shadow
      for (const [ox, oy, sc, al] of [[3, 4, 1.16, .1], [2, 3, 1.08, .12], [1, 1.5, 1.02, .16]]) { g.save(); g.translate(ox, oy); g.scale(sc, sc * 1.05); leafPoly(g, type, L, Wd, rng(sd), tat); g.fillStyle = `rgba(8,5,2,${al})`; g.fill(); g.restore(); }
      leafPoly(g, type, L, Wd, rng(sd), tat);
      if (skel) { g.fillStyle = hsl(hh, ss * .6, ll + 10, .22); g.fill(); leafVeins(g, type, L, Wd, rr, .9, hsl(hh, ss * .5, ll + 18), true); }
      else {
        const gr = g.createLinearGradient(0, -Wd / 2, 0, Wd / 2); const sh = (curl - .5) * 16;
        gr.addColorStop(0, hsl(hh, ss, Math.max(3, ll + sh))); gr.addColorStop(.5, hsl(hh, ss, ll + 3)); gr.addColorStop(1, hsl(hh, ss, Math.max(3, ll - sh - 4)));
        g.fillStyle = gr; g.fill();
        g.save(); g.clip();
        for (let b = 0; b < 4; b++) if (rr() < .5) { const bx = rr() * L, by = (rr() - .5) * Wd * .7, bs = 1.5 + rr() * Wd * .2; g.fillStyle = hsl(hh - 6, ss, Math.max(3, ll - 7 - rr() * 6), .3); g.beginPath(); g.arc(bx, by, bs, 0, 7); g.fill(); }
        g.restore();
        leafVeins(g, type, L, Wd, rr, .14, ll > 30 ? hsl(hh, ss * .7, ll - 12) : hsl(hh + 4, ss * .7, ll + 14), false);
        leafPoly(g, type, L, Wd, rng(sd), tat); g.strokeStyle = 'rgba(15,8,3,.22)'; g.lineWidth = 1; g.stroke();
      }
      g.restore();
      // height: stacked layer, curled-up edges, sunken midrib
      h.save(); h.translate(px, py); h.rotate(a); h.translate(-L / 2, 0);
      h.save(); h.translate(1, 2); h.scale(1.05, 1.12); leafPoly(h, type, L, Wd, rng(sd), tat); h.fillStyle = 'rgba(0,0,0,.25)'; h.fill(); h.restore();
      leafPoly(h, type, L, Wd, rng(sd), tat);
      const e = 10 + curl * 34, gh = h.createLinearGradient(0, -Wd / 2, 0, Wd / 2), v = layer | 0;
      gh.addColorStop(0, `rgb(${v + e},${v + e},${v + e})`); gh.addColorStop(.5, `rgb(${v},${v},${v})`); gh.addColorStop(1, `rgb(${v + e * .8},${v + e * .8},${v + e * .8})`);
      h.fillStyle = skel ? `rgba(${v},${v},${v},.35)` : gh; h.fill();
      h.strokeStyle = `rgb(${v - 8},${v - 8},${v - 8})`; h.lineWidth = Math.max(1, Wd * .05); h.beginPath(); h.moveTo(0, 0); h.lineTo(L * .95, 0); h.stroke();
      h.restore();
    });
    if (k === (N * .55 | 0)) for (let t = 0; t < 70; t++) twig();   // twigs partly buried in the litter
  }
  function twig() {
    const x = r() * W, y = r() * W, a = r() * Math.PI, L = 40 + r() * 200, th = 2 + r() * 5, v = 30 + r() * 30, bend = (r() - .5) * L * .15;
    wrap(x, y, L, (px, py) => {
      g.save(); g.translate(px, py); g.rotate(a); g.lineCap = 'round';
      g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = th + 2; g.beginPath(); g.moveTo(-L / 2, 2); g.quadraticCurveTo(0, bend + 2, L / 2, 2); g.stroke();
      g.strokeStyle = `rgb(${v * 1.3},${v},${v * .7})`; g.lineWidth = th; g.beginPath(); g.moveTo(-L / 2, 0); g.quadraticCurveTo(0, bend, L / 2, 0); g.stroke();
      g.strokeStyle = 'rgba(255,230,190,.18)'; g.lineWidth = th * .3; g.beginPath(); g.moveTo(-L / 2, -th * .25); g.quadraticCurveTo(0, bend - th * .25, L / 2, -th * .25); g.stroke();
      g.restore();
      h.save(); h.translate(px, py); h.rotate(a); h.lineCap = 'round'; h.strokeStyle = '#f0f0f0'; h.lineWidth = th; h.beginPath(); h.moveTo(-L / 2, 0); h.quadraticCurveTo(0, bend, L / 2, 0); h.stroke(); h.restore();
    });
  }
  for (let t = 0; t < 25; t++) twig();
  // fine grain + soft tonal mottling so leaves are not flat-filled
  { const im = g.getImageData(0, 0, W, W), q = im.data, n2 = makeNoise(seed + 7);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, m = .86 + .28 * n2(x * .35, y * .35) + (r() - .5) * .1, w = .92 + .16 * fbm(n2, x / W * 32, y / W * 32, 2, 32);
      q[i] *= m * w; q[i + 1] *= m * w; q[i + 2] *= m * w; }
    g.putImageData(im, 0, 0); }
  // height from the height canvas, softened
  const hp = h.getImageData(0, 0, W, W).data, H0 = new Float32Array(W * W), H = new Float32Array(W * W);
  for (let i = 0; i < W * W; i++) H0[i] = hp[i * 4] / 255;
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += H0[((y + j + W) % W) * W + ((x + i + W) % W)]; H[y * W + x] = s / 9; }
  const map = new THREE.CanvasTexture(c); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return { map, normal: heightToNormal(H, W, W, 7) };
}

// dark damp soil / mud with crumbs, pebbles and rootlets (tile ~1.2 m). {map, normal}
export function forestSoil(seed = 4) {
  const W = 512, c = canvas(W, W), g = c.getContext('2d'), n = makeNoise(seed), r = rng(seed), img = g.createImageData(W, W), d = img.data, H = new Float32Array(W * W);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const f = fbm(n, x / W * 16, y / W * 16, 5, 16), cr = fbm(n, x / W * 64 + 9, y / W * 64, 2, 64);
    const crumb = Math.pow(Math.max(0, cr - .45) * 2, 1.5), hgt = f * .5 + crumb * .8; H[y * W + x] = hgt;
    const v = .45 + f * .6 + crumb * .5, i = (y * W + x) * 4;
    d[i] = 52 * v; d[i + 1] = 37 * v; d[i + 2] = 25 * v; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const px = (x, y, rad, v) => { for (let j = -rad; j <= rad; j++) for (let i = -rad; i <= rad; i++) { const q = 1 - (i * i + j * j) / (rad * rad + 1); if (q <= 0) continue; const k = (((y + j) & (W - 1)) * W + ((x + i) & (W - 1))); H[k] = Math.max(H[k], v * Math.sqrt(q)); } };
  for (let k = 0; k < 160; k++) { const x = r() * W | 0, y = r() * W | 0, s = 1 + r() * 3.5, v = 70 + r() * 60; g.fillStyle = `rgb(${v},${v * .92},${v * .8})`; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); px(x, y, Math.ceil(s), 1.2); }
  for (let k = 0; k < 30; k++) { // rootlets
    let x = r() * W, y = r() * W, a = r() * 6.28; const th = .8 + r() * 2; g.strokeStyle = `rgb(${70 + r() * 30},${52 + r() * 20},${35})`; g.lineWidth = th; g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 30; s++) { a += (r() - .5) * .5; x += Math.cos(a) * 4; y += Math.sin(a) * 4; g.lineTo(x, y); px(x | 0, y | 0, Math.ceil(th), 1); } g.stroke(); }
  const map = new THREE.CanvasTexture(c); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return { map, normal: heightToNormal(H, W, W, 5) };
}

// 3D litter leaf atlas: 4 cells (elliptic, ovate, lanceolate-compound, skeleton) in near-white detail, tinted per instance.
export function litterAtlas(seed = 21) {
  const CW = 128, CH = 256, c = canvas(CW * 4, CH), g = c.getContext('2d'), r = rng(seed);
  const types = [0, 1, 2, 4];
  for (let k = 0; k < 4; k++) {
    const L = CH - 16, Wd = types[k] === 2 ? CW * .5 : CW - 14, skel = k === 3;
    g.save(); g.translate(k * CW + CW / 2, CH - 8); g.rotate(-Math.PI / 2);
    leafPoly(g, types[k], L, Wd, rng(seed + k), skel ? 0 : .06);
    if (skel) { g.fillStyle = 'rgba(200,190,170,.35)'; g.fill(); leafVeins(g, types[k], L, Wd, r, 1, '#e8dcc8', true); }
    else {
      const gr = g.createLinearGradient(0, -Wd / 2, 0, Wd / 2); gr.addColorStop(0, '#b8ac98'); gr.addColorStop(.5, '#ece4d6'); gr.addColorStop(1, '#a89c88'); g.fillStyle = gr; g.fill();
      g.save(); g.clip(); for (let b = 0; b < 40; b++) { g.fillStyle = `rgba(60,40,20,${.04 + r() * .12})`; g.beginPath(); g.arc(r() * L, (r() - .5) * Wd, 2 + r() * 7, 0, 7); g.fill(); } g.restore();
      leafVeins(g, types[k], L, Wd, r, .2, '#6a5a48', false);
      leafPoly(g, types[k], L, Wd, rng(seed + k), .06); g.strokeStyle = 'rgba(40,25,10,.3)'; g.lineWidth = 2; g.stroke();
    }
    g.restore();
  }
  { const im = g.getImageData(0, 0, CW * 4, CH), q = im.data, n2 = makeNoise(seed); for (let y = 0; y < CH; y++) for (let x = 0; x < CW * 4; x++) { const i = (y * CW * 4 + x) * 4, m = .8 + .35 * n2(x * .3, y * .3) + (r() - .5) * .12; q[i] *= m; q[i + 1] *= m; q[i + 2] *= m; } g.putImageData(im, 0, 0); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// one fresh green broad leaf (seedlings, small understory plants), stalk at the bottom, tip at the top
export function greenLeaf(seed = 31) {
  const CW = 128, CH = 256, c = canvas(CW * 2, CH), g = c.getContext('2d'), r = rng(seed);
  [[0, '#3f6a22', '#6d9838'], [2, '#2f5a1c', '#5a8a2e']].forEach(([type, dark, light], k) => {
    const L = CH - 10, Wd = type === 2 ? CW * .55 : CW - 12;
    g.save(); g.translate(k * CW + CW / 2, CH - 4); g.rotate(-Math.PI / 2);
    leafPoly(g, type, L, Wd, r, 0);
    const gr = g.createLinearGradient(0, -Wd / 2, 0, Wd / 2); gr.addColorStop(0, dark); gr.addColorStop(.45, light); gr.addColorStop(.55, light); gr.addColorStop(1, dark); g.fillStyle = gr; g.fill();
    leafVeins(g, type, L, Wd, r, .45, '#b8d890', false);
    g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// tileable tropical bark (tile ~0.8 m): mottled grey-brown with shallow vertical fissures, lenticels and crusty
// lichen patches (pale grey, grey-green, ochre). {map, normal}
export function bark(seed = 5) {
  const W = 512, c = canvas(W, W), g = c.getContext('2d'), n = makeNoise(seed), r = rng(seed), img = g.createImageData(W, W), d = img.data, H = new Float32Array(W * W);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const warp = fbm(n, x / W * 6, y / W * 1.5, 4, 6) * 2.2;
    const fs = Math.abs(Math.sin((x / W * 9 + warp) * Math.PI)), fiss = Math.pow(1 - fs, 6);   // narrow cracks
    const fine = fbm(n, x / W * 40 + 9, y / W * 12, 3, 40), mott = fbm(n, x / W * 3 + 50, y / W * 3, 4, 3);
    const h = .75 - fiss * .6 + fine * .25; H[y * W + x] = h;
    const v = (.62 + mott * .55) * (1 - fiss * .55) * (.9 + fine * .2), i = (y * W + x) * 4;
    const warm = fbm(n, x / W * 2 + 7, y / W * 2 + 3, 3, 2);
    d[i] = (92 + warm * 30) * v; d[i + 1] = (82 + warm * 18) * v; d[i + 2] = (68 + warm * 6) * v; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const lich = canvas(W, W), lg = lich.getContext('2d');
  const wrap = (x, y, m, fn) => { for (const ox of [-W, 0, W]) for (const oy of [-W, 0, W]) { if (x + ox < -m || x + ox > W + m || y + oy < -m || y + oy > W + m) continue; fn(x + ox, y + oy); } };
  for (let k = 0; k < 500; k++) { const x = r() * W, y = r() * W, l = 2 + r() * 5, v = r() < .5 ? 'rgba(40,30,22,.5)' : 'rgba(170,160,140,.45)'; g.fillStyle = v; g.fillRect(x, y, l, 1 + r()); }   // lenticels
  const cols = [[170, 168, 155], [150, 160, 138], [176, 168, 140], [130, 142, 120], [160, 150, 128]];
  for (let k = 0; k < 16; k++) {
    const x = r() * W, y = r() * W, R = 8 + r() * 40, cc = cols[(r() * cols.length) | 0], al = .1 + r() * .22, blobs = 10 + (r() * 14 | 0), sd = r() * 1e6 | 0;
    wrap(x, y, R * 1.6, (px, py) => { const rr = rng(sd);
      for (let b = 0; b < blobs; b++) { const bx = px + (rr() - .5) * R * 1.8, by = py + (rr() - .5) * R * 2.4, br = R * (.1 + rr() * .3);
        for (const G of [g, lg]) { G.fillStyle = G === g ? `rgba(${cc[0]},${cc[1]},${cc[2]},${al})` : 'rgba(255,255,255,1)'; G.beginPath(); G.arc(bx, by, br, 0, 7); G.fill(); } }
      for (let q = 0; q < R * 2; q++) { const a = rr() * 6.28, rad = rr() * R * .9; g.fillStyle = `rgba(${cc[0] * .7},${cc[1] * .72},${cc[2] * .65},.6)`; g.fillRect(px + Math.cos(a) * rad, py + Math.sin(a) * rad, 1.5, 1.5); } });
  }
  const lp = lg.getImageData(0, 0, W, W).data, cp = g.getImageData(0, 0, W, W).data;
  for (let i = 0; i < W * W; i++) H[i] = H[i] * .85 + (lp[i * 4 + 3] / 255) * .12 + (cp[i * 4] / 255) * .1;
  const map = new THREE.CanvasTexture(c); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return { map, normal: heightToNormal(H, W, W, 5) };
}

// canopy foliage atlas: 2x2 cells, each a dense, roughly round spray of leaves with a soft dark interior (self-shadow).
// cells: 0 broad elliptic leaves, 1 small-leaved, 2 compound / pinnate leaflets, 3 big glossy understory leaves. {map, normal}
export function leafSpray(seed = 41) {
  const S = 512, W = S * 2, c = canvas(W, W), g = c.getContext('2d'), hc = canvas(W, W), h = hc.getContext('2d'), r = rng(seed);
  h.fillStyle = '#000'; h.fillRect(0, 0, W, W);
  const leaf = (G, L, Wd, type) => { leafPoly(G, type, L, Wd, r, 0); };
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell % 2) * S, oy = (cell >> 1) * S, cx = ox + S / 2, cy = oy + S / 2, R = S * .43;
    for (const G of [g, h]) { G.save(); G.beginPath(); G.rect(ox + 2, oy + 2, S - 4, S - 4); G.clip(); }
    // a fan-shaped spray: twigs radiate from the bottom of the cell, leaves alternate along them (irregular outline)
    const spec = [[0, 9, 34, 56, .42, 13], [3, 12, 15, 25, .5, 26], [2, 11, 18, 24, .34, 9], [1, 6, 66, 98, .5, 5]][cell];
    const bx = cx + (r() - .5) * 20, by = oy + S * .94, items = [];
    for (let t = 0; t < spec[1]; t++) {
      const th = -1.3 + 2.6 * (t + .5) / spec[1] + (r() - .5) * .25, Lt = S * (.5 + r() * .32), curve = (r() - .5) * .5;
      const P = u => { const a = th + curve * u; return [bx + Math.sin(a) * Lt * u, by - Math.cos(a) * Lt * u, a]; };
      g.strokeStyle = cell === 2 ? '#3e4e22' : '#3a2e1e'; g.lineWidth = cell === 2 ? 2 : 3; g.lineCap = 'round'; g.beginPath();
      for (let u = 0; u <= 1.001; u += .1) { const [x, y] = P(u); u ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
      for (let q = 0; q < spec[5]; q++) { const u = .18 + .82 * (q + r() * .5) / spec[5], [x, y, a] = P(u), sd = q % 2 ? 1 : -1;
        const L = (spec[2] + r() * (spec[3] - spec[2])) * (cell === 2 ? 1 - u * .3 : 1);
        items.push({ x, y, a: a - Math.PI / 2 + sd * (cell === 2 ? 1.1 : .5 + r() * .5), L, u, ord: r() }); }
      if (cell === 2) { const [x, y, a] = P(1); items.push({ x, y, a: a - Math.PI / 2, L: spec[2], u: 1, ord: r() }); }
    }
    items.sort((p, q) => p.ord - q.ord);
    items.forEach((it, idx) => {
      const hue = 76 + r() * 36 + (cell === 1 ? 8 : 0), sat = 32 + r() * 30, lit = (18 + r() * 18 + (r() < .15 ? 12 : 0)) * (.6 + .45 * it.u);
      const dir = it.a, hv = 40 + idx / items.length * 150, L = it.L, Wd = L * spec[4] * (.85 + r() * .3), type = spec[0], px = it.x, py = it.y;
      g.save(); g.translate(px, py); g.rotate(dir);
      g.save(); g.translate(2, 3); leafPoly(g, type, L * 1.04, Wd * 1.1, r, 0); g.fillStyle = 'rgba(0,10,0,.3)'; g.fill(); g.restore();
      leafPoly(g, type, L, Wd, r, 0); const gr = g.createLinearGradient(0, -Wd / 2, 0, Wd / 2);
      gr.addColorStop(0, hsl(hue, sat, lit * .8)); gr.addColorStop(.48, hsl(hue - 4, sat + 6, lit * 1.25 + 3)); gr.addColorStop(.52, hsl(hue, sat, lit * 1.05)); gr.addColorStop(1, hsl(hue + 4, sat, lit * .7));
      g.fillStyle = gr; g.fill(); g.strokeStyle = hsl(hue - 10, sat, lit + 14, .45); g.lineWidth = Math.max(.6, Wd * .05); g.beginPath(); g.moveTo(0, 0); g.lineTo(L * .92, 0); g.stroke();
      g.restore();
      h.save(); h.translate(px, py); h.rotate(dir); leafPoly(h, type, L, Wd, r, 0); const gh = h.createLinearGradient(0, -Wd / 2, 0, Wd / 2), v = hv | 0;
      gh.addColorStop(0, `rgb(${v - 25},${v - 25},${v - 25})`); gh.addColorStop(.5, `rgb(${v + 20},${v + 20},${v + 20})`); gh.addColorStop(1, `rgb(${v - 25},${v - 25},${v - 25})`); h.fillStyle = gh; h.fill(); h.restore();
    });
    for (const G of [g, h]) G.restore();
  }
  const hp = h.getImageData(0, 0, W, W).data, H = new Float32Array(W * W); for (let i = 0; i < W * W; i++) H[i] = hp[i * 4] / 255;
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const normal = heightToNormal(H, W, W, 2.5); normal.wrapS = normal.wrapT = THREE.ClampToEdgeWrapping;
  return { map, normal };
}

// fern frond (pinnate, lobed pinnae, darker rachis), stalk at the bottom of the texture
export function fernFrond(seed = 11) {
  const W = 256, H = 512, c = canvas(W, H), g = c.getContext('2d'), r = rng(seed);
  g.strokeStyle = '#2e3e14'; g.lineWidth = 4; g.beginPath(); g.moveTo(W / 2, H); g.lineTo(W / 2, 6); g.stroke();
  const n = 30;
  for (let k = 0; k < n; k++) { const t = k / n, y = H - 14 - t * (H - 24), L = (W * .47) * Math.pow(Math.sin(Math.min(1, t * 1.05 + .08) * Math.PI), .8) + 6;
    for (const s of [-1, 1]) { g.save(); g.translate(W / 2, y); g.scale(s, 1); g.rotate(-.42 - t * .2);
      const hue = 88 + r() * 14, lit = 20 + r() * 8 + t * 6, gr = g.createLinearGradient(0, -6, 0, 6); gr.addColorStop(0, hsl(hue, 48, lit + 6)); gr.addColorStop(1, hsl(hue, 45, lit - 6));
      g.fillStyle = gr; g.beginPath(); g.moveTo(0, -1.5);
      const lobes = Math.max(3, L / 7 | 0), wd = 5.5 + (1 - t) * 3;
      for (let q = 0; q <= lobes; q++) { const px = L * q / lobes, w = wd * Math.sin(Math.min(1, q / lobes * 1.15 + .05) * Math.PI) ; g.quadraticCurveTo(px - L / lobes / 2, -w - 1.6, px, -w * .55); }
      for (let q = lobes; q >= 0; q--) { const px = L * q / lobes, w = wd * Math.sin(Math.min(1, q / lobes * 1.15 + .05) * Math.PI); g.quadraticCurveTo(px + L / lobes / 2, w + 1.6, px, w * .55); }
      g.fill(); g.strokeStyle = hsl(hue, 40, lit + 12, .5); g.lineWidth = .8; g.beginPath(); g.moveTo(0, 0); g.lineTo(L * .95, 0); g.stroke(); g.restore(); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// rock: lichen-speckled grey stone
export function rock(seed = 7) {
  const W = 512, c = canvas(W, W), g = c.getContext('2d'), n = makeNoise(seed), img = g.createImageData(W, W), d = img.data, H = new Float32Array(W * W);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const f = fbm(n, x / W * 8, y / W * 8, 6, 8), cr = Math.abs(fbm(n, x / W * 6 + 40, y / W * 6, 4, 6) - 0.5);
    const h = f * 0.8 + Math.min(1, cr * 8) * 0.3; H[y * W + x] = h;
    const v = 0.55 + f * 0.6 - (cr < 0.008 ? 0.12 : 0), lich = fbm(n, x / W * 48 + 70, y / W * 48, 3, 48) > 0.7 ? 1 : 0;
    const i = (y * W + x) * 4;
    d[i] = lich ? 140 : 112 * v; d[i + 1] = lich ? 140 : 106 * v; d[i + 2] = lich ? 100 : 94 * v; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(c); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return { map, normal: heightToNormal(H, W, W, 4) };
}

// alpha leaf for canopy / bushes: a few leaves on a twig per card
export function leafCard(kind = 'broad', seed = 9) {
  const W = 256, c = canvas(W, W), g = c.getContext('2d'), r = rng(seed);
  const draw = (x, y, a, L, wd, col) => {
    g.save(); g.translate(x, y); g.rotate(a);
    const gr = g.createLinearGradient(0, -wd, 0, wd); gr.addColorStop(0, col[0]); gr.addColorStop(1, col[1]);
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * 0.3, -wd, L * 0.8, -wd * 0.6, L, 0); g.bezierCurveTo(L * 0.8, wd * 0.6, L * 0.3, wd, 0, 0); g.fill();
    g.strokeStyle = 'rgba(220,240,160,0.35)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 0); g.lineTo(L, 0); g.stroke();
    g.lineWidth = 0.7; for (let k = 1; k < 6; k++) { const px = L * k / 6.5; g.beginPath(); g.moveTo(px, 0); g.lineTo(px + L * 0.08, -wd * 0.5); g.moveTo(px, 0); g.lineTo(px + L * 0.08, wd * 0.5); g.stroke(); }
    g.restore();
  };
  if (kind === 'fern') {
    g.strokeStyle = '#3d5a1a'; g.lineWidth = 3; g.beginPath(); g.moveTo(W / 2, W); g.lineTo(W / 2, 4); g.stroke();
    for (let k = 0; k < 22; k++) { const y = W - 10 - k * 11, L = 90 * Math.sin((k + 2) / 25 * Math.PI) + 8;
      for (const s of [-1, 1]) { g.save(); g.translate(W / 2, y); g.scale(s, 1); g.rotate(-0.35);
        g.fillStyle = k % 2 ? '#4f7f22' : '#5a8a28'; g.beginPath(); g.moveTo(0, 0);
        for (let q = 0; q <= 10; q++) { const px = L * q / 10; g.lineTo(px, -5 * Math.sin(q / 10 * Math.PI) - (q % 2) * 2.5); }
        for (let q = 10; q >= 0; q--) { const px = L * q / 10; g.lineTo(px, 4 * Math.sin(q / 10 * Math.PI) + (q % 2) * 2); }
        g.fill(); g.restore(); } }
  } else {
    const cols = [['#4c7d24', '#2f5714'], ['#5c8f2c', '#355f18'], ['#3f6e1e', '#264a10'], ['#6a9a32', '#3d6a1a']];
    g.strokeStyle = '#4a3a22'; g.lineWidth = 3; g.beginPath(); g.moveTo(W / 2, W); g.quadraticCurveTo(W * 0.45, W / 2, W / 2, 20); g.stroke();
    for (let k = 0; k < 9; k++) { const t = k / 9, y = W - 20 - t * (W - 50), s = k % 2 ? 1 : -1;
      draw(W / 2, y, -Math.PI / 2 + s * (0.7 + r() * 0.5), 70 + r() * 40, 20 + r() * 10, cols[(r() * cols.length) | 0]); }
    draw(W / 2, 22, -Math.PI / 2, 80, 24, cols[1]);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// shared GLSL noise
export const GLSL_NOISE = /* glsl */`
float rs_h(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float rs_n(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(rs_h(i),rs_h(i+vec2(1,0)),u.x),mix(rs_h(i+vec2(0,1)),rs_h(i+vec2(1,1)),u.x),u.y); }
float rs_f(vec2 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*rs_n(p); p*=2.03; a*=.5; } return s/.9375; }
`;
