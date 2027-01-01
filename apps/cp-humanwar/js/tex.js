// human-WAR — every texture is painted at load time on a canvas (no image files).
// ground, bark, rock, planks, and the war materials: brick, concrete, sandbags, steel, canvas, crates, signs.
import * as THREE from 'three';

export function rng(seed) {   // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const cv = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const tex = (c, { srgb = true, repeat = true, aniso = 8 } = {}) => {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso; return t;
};
// tileable value noise into an ImageData-sized float array
function valueNoise(N, octaves, seed) {
  const r = rng(seed), out = new Float32Array(N * N);
  let amp = 1, tot = 0;
  for (const f of octaves) {
    const lat = new Float32Array(f * f); for (let i = 0; i < lat.length; i++) lat[i] = r();
    const at = (i, j) => lat[((j % f + f) % f) * f + ((i % f + f) % f)];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i / N * f, y = j / N * f, xi = Math.floor(x), yi = Math.floor(y), tx = x - xi, ty = y - yi;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * sx, b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * sx;
      out[j * N + i] += (a + (b - a) * sy) * amp;
    }
    tot += amp; amp *= 0.55;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
function paintNoise(g, N, cols, n, jitter = 0, r = Math.random) {
  const img = g.createImageData(N, N), d = img.data;
  for (let i = 0; i < N * N; i++) {
    const v = n[i], k = Math.min(cols.length - 1.001, Math.max(0, v * (cols.length - 1)));
    const a = cols[Math.floor(k)], b = cols[Math.floor(k) + 1], t = k - Math.floor(k), j = (r() - 0.5) * jitter;
    d[i * 4] = a[0] + (b[0] - a[0]) * t + j; d[i * 4 + 1] = a[1] + (b[1] - a[1]) * t + j; d[i * 4 + 2] = a[2] + (b[2] - a[2]) * t + j; d[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}

export function groundTextures() {
  const N = 512, r = rng(5);
  // grass: mottled greens with tiny blade strokes
  const [gc, gg] = cv(N);
  paintNoise(gg, N, [[38, 52, 22], [58, 78, 30], [76, 96, 38], [92, 104, 46]], valueNoise(N, [4, 16, 64], 3), 14, r);
  for (let k = 0; k < 9000; k++) {
    const x = r() * N, y = r() * N, l = 3 + r() * 6, a = -Math.PI / 2 + (r() - 0.5) * 1.1;
    gg.strokeStyle = `rgba(${90 + r() * 60 | 0},${110 + r() * 60 | 0},${30 + r() * 30 | 0},${0.25 + r() * 0.35})`; gg.lineWidth = 0.8;
    gg.beginPath(); gg.moveTo(x, y); gg.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); gg.stroke();
  }
  // dirt path: packed earth, pebbles
  const [dc, dg] = cv(N);
  paintNoise(dg, N, [[66, 50, 36], [92, 72, 52], [112, 92, 68], [128, 108, 82]], valueNoise(N, [8, 32, 128], 9), 18, r);
  for (let k = 0; k < 900; k++) {
    const x = r() * N, y = r() * N, s = 0.8 + r() * 2.6, v = 90 + r() * 80 | 0;
    dg.fillStyle = `rgba(${v},${v - 8},${v - 18},0.85)`; dg.beginPath(); dg.ellipse(x, y, s, s * (0.6 + r() * 0.4), r() * 3, 0, 7); dg.fill();
    dg.fillStyle = 'rgba(20,14,8,0.35)'; dg.beginPath(); dg.ellipse(x + s * 0.3, y + s * 0.4, s, s * 0.5, 0, 0, 7); dg.fill();
  }
  // forest floor: dead leaves, needles, twigs over dark humus
  const [lc, lg] = cv(N);
  paintNoise(lg, N, [[30, 22, 14], [52, 38, 22], [70, 52, 30]], valueNoise(N, [8, 32], 13), 10, r);
  const leaf = (x, y, s, a, col) => {
    lg.save(); lg.translate(x, y); lg.rotate(a); lg.fillStyle = col;
    lg.beginPath(); lg.moveTo(-s, 0); lg.quadraticCurveTo(0, -s * 0.55, s, 0); lg.quadraticCurveTo(0, s * 0.55, -s, 0); lg.fill();
    lg.strokeStyle = 'rgba(30,18,8,0.5)'; lg.lineWidth = 0.6; lg.beginPath(); lg.moveTo(-s, 0); lg.lineTo(s, 0); lg.stroke(); lg.restore();
  };
  for (let k = 0; k < 2600; k++) {
    const hue = r(), c = hue < 0.4 ? [120 + r() * 50, 70 + r() * 30, 30] : hue < 0.7 ? [150 + r() * 50, 100 + r() * 30, 40] : hue < 0.9 ? [90, 60 + r() * 20, 30] : [110, 110, 50];
    leaf(r() * N, r() * N, 4 + r() * 7, r() * 6.3, `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${0.55 + r() * 0.4})`);
  }
  for (let k = 0; k < 600; k++) {   // needles + twigs
    const x = r() * N, y = r() * N, a = r() * 6.3, l = 4 + r() * 14;
    lg.strokeStyle = `rgba(${100 + r() * 50 | 0},${70 + r() * 30 | 0},40,0.6)`; lg.lineWidth = r() < 0.15 ? 1.6 : 0.6;
    lg.beginPath(); lg.moveTo(x, y); lg.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); lg.stroke();
  }
  // moss: deep velvety green for the hollow
  const [mc, mg] = cv(N);
  paintNoise(mg, N, [[26, 46, 16], [44, 74, 24], [70, 100, 34], [96, 120, 44]], valueNoise(N, [8, 32, 128], 17), 22, r);
  return { grass: tex(gc), dirt: tex(dc), litter: tex(lc), moss: tex(mc) };
}

export function barkTexture(kind = 'oak') {
  const W = 512, H = 1024, r = rng(kind === 'pine' ? 21 : kind === 'birch' ? 22 : 23);
  const [c, g] = cv(W, H);
  if (kind === 'birch') {
    g.fillStyle = '#d9d5cc'; g.fillRect(0, 0, W, H);
    for (let k = 0; k < 400; k++) { const v = 200 + r() * 40 | 0; g.fillStyle = `rgba(${v},${v - 4},${v - 12},0.5)`; g.fillRect(r() * W, r() * H, 6 + r() * 30, 1 + r() * 2); }
    for (let k = 0; k < 70; k++) {   // lenticels and black scars
      const x = r() * W, y = r() * H, w = 8 + r() * 40, h = 1.5 + r() * 4;
      g.fillStyle = `rgba(20,18,16,${0.6 + r() * 0.4})`; g.beginPath(); g.ellipse(x, y, w / 2, h / 2, 0, 0, 7); g.fill();
    }
  } else {
    const base = kind === 'pine' ? [70, 46, 32] : [62, 52, 42];
    g.fillStyle = `rgb(${base})`; g.fillRect(0, 0, W, H);
    // deep vertical furrows with plates between
    for (let k = 0; k < 140; k++) {
      let x = r() * W; const w = 2 + r() * 6;
      g.strokeStyle = `rgba(14,10,8,${0.4 + r() * 0.4})`; g.lineWidth = w;
      g.beginPath(); g.moveTo(x, -10);
      for (let y = 0; y < H + 20; y += 16) { x += (r() - 0.5) * 9; g.lineTo(x, y); }
      g.stroke();
    }
    for (let k = 0; k < 2600; k++) {
      const v = r(), col = kind === 'pine' ? [110 + v * 50, 70 + v * 30, 50 + v * 20] : [95 + v * 40, 85 + v * 35, 72 + v * 30];
      g.fillStyle = `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},${0.25 + r() * 0.3})`;
      g.beginPath(); g.ellipse(r() * W, r() * H, 1 + r() * 6, 3 + r() * 14, 0, 0, 7); g.fill();
    }
    // a little lichen
    for (let k = 0; k < 120; k++) { g.fillStyle = `rgba(${120 + r() * 40 | 0},${140 + r() * 30 | 0},${90 + r() * 30 | 0},${0.15 + r() * 0.25})`; g.beginPath(); g.arc(r() * W, r() * H, 1 + r() * 5, 0, 7); g.fill(); }
  }
  // seamless left/right edge
  const t = tex(c); return t;
}

// A pine bough seen from above: a woody stem with dense needle tufts. Alpha cut-out.
export function rockTexture() {
  const N = 512, r = rng(61);
  const [c, g] = cv(N);
  paintNoise(g, N, [[70, 68, 64], [104, 100, 94], [130, 126, 118], [150, 146, 138]], valueNoise(N, [4, 16, 64, 256], 63), 20, r);
  for (let k = 0; k < 300; k++) { g.strokeStyle = `rgba(30,28,26,${0.2 + r() * 0.3})`; g.lineWidth = 0.6 + r(); const x = r() * N, y = r() * N; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 50, y + (r() - 0.5) * 50); g.stroke(); }
  for (let k = 0; k < 260; k++) { g.fillStyle = `rgba(${160 + r() * 40 | 0},${160 + r() * 40 | 0},${120 + r() * 30 | 0},${0.12 + r() * 0.2})`; g.beginPath(); g.arc(r() * N, r() * N, 2 + r() * 9, 0, 7); g.fill(); }
  return tex(c);
}

export function plankTexture() {
  const W = 512, H = 512, r = rng(71);
  const [c, g] = cv(W, H);
  const rows = 8;
  for (let i = 0; i < rows; i++) {
    const v = 0.8 + r() * 0.35;
    g.fillStyle = `rgb(${118 * v | 0},${84 * v | 0},${54 * v | 0})`; g.fillRect(0, i * H / rows, W, H / rows);
    for (let k = 0; k < 40; k++) { g.strokeStyle = `rgba(${60 + r() * 40 | 0},${40 + r() * 20 | 0},20,${0.2 + r() * 0.3})`; g.lineWidth = 0.6 + r() * 1.5; const y = i * H / rows + r() * H / rows; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(W / 3, y + (r() - 0.5) * 8, W * 2 / 3, y + (r() - 0.5) * 8, W, y + (r() - 0.5) * 4); g.stroke(); }
    g.fillStyle = 'rgba(20,12,6,0.85)'; g.fillRect(0, i * H / rows, W, 3);
    if (r() < 0.6) { g.fillStyle = 'rgba(40,24,12,0.7)'; g.beginPath(); g.ellipse(r() * W, i * H / rows + H / rows / 2, 6 + r() * 6, 4, 0, 0, 7); g.fill(); }
  }
  return tex(c);
}

export function glowSprite(col = '255,240,200') {
  const [c, g] = cv(128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, `rgba(${col},1)`); gr.addColorStop(0.25, `rgba(${col},0.45)`); gr.addColorStop(1, `rgba(${col},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return tex(c, { repeat: false });
}
export function blobShadow() {
  const [c, g] = cv(128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,0.75)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return tex(c, { repeat: false });
}

// ---------------------------------------------------------------- war materials
export function brickTexture() {
  const W = 512, H = 512, r = rng(101);
  const [c, g] = cv(W, H);
  g.fillStyle = '#8a8478'; g.fillRect(0, 0, W, H);   // mortar
  const bw = 64, bh = 24;
  for (let row = 0; row < H / bh; row++) for (let col = -1; col < W / bw + 1; col++) {
    const x = col * bw + (row % 2) * bw / 2, y = row * bh, v = 0.75 + r() * 0.4;
    g.fillStyle = `rgb(${128 * v | 0},${62 * v | 0},${44 * v | 0})`; g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
    for (let k = 0; k < 18; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '40,20,14' : '190,120,90'},${0.1 + r() * 0.2})`; g.fillRect(x + 2 + r() * (bw - 6), y + 2 + r() * (bh - 6), 1 + r() * 4, 1 + r() * 3); }
  }
  // old plaster still clinging on in patches, soot near the top
  const n = valueNoise(W, [4, 16], 107);
  const id = g.getImageData(0, 0, W, H), d = id.data;
  for (let i = 0; i < W * H; i++) {
    const p = n[i];
    if (p > 0.6) { const k = Math.min(1, (p - 0.6) * 8), v = 170 + (p - 0.6) * 120; d[i * 4] = d[i * 4] * (1 - k) + v * k; d[i * 4 + 1] = d[i * 4 + 1] * (1 - k) + (v - 8) * k; d[i * 4 + 2] = d[i * 4 + 2] * (1 - k) + (v - 22) * k; }
    const y = Math.floor(i / W) / H, soot = (1 - y) * 0.35 * (0.5 + n[(i + 9000) % (W * H)]);
    d[i * 4] *= 1 - soot; d[i * 4 + 1] *= 1 - soot; d[i * 4 + 2] *= 1 - soot;
  }
  g.putImageData(id, 0, 0);
  return tex(c);
}
export function concreteTexture(tone = 1) {
  const N = 512, r = rng(111);
  const [c, g] = cv(N);
  paintNoise(g, N, [[96, 94, 90], [122, 120, 115], [140, 138, 132], [156, 154, 148]].map(a => a.map(x => x * tone)), valueNoise(N, [4, 16, 64, 256], 113), 16, r);
  for (let k = 0; k < 500; k++) { g.fillStyle = `rgba(40,40,40,${0.15 + r() * 0.3})`; g.beginPath(); g.arc(r() * N, r() * N, 0.6 + r() * 2.2, 0, 7); g.fill(); }
  for (let k = 0; k < 30; k++) { g.strokeStyle = `rgba(30,30,30,${0.25 + r() * 0.3})`; g.lineWidth = 0.8; let x = r() * N, y = r() * N; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 8; s++) { x += (r() - 0.5) * 30; y += r() * 20; g.lineTo(x, y); } g.stroke(); }
  for (let k = 0; k < 14; k++) { const x = r() * N; const gr = g.createLinearGradient(x, 0, x + 20, 0); gr.addColorStop(0, 'rgba(60,50,40,0)'); gr.addColorStop(0.5, 'rgba(60,50,40,0.18)'); gr.addColorStop(1, 'rgba(60,50,40,0)'); g.fillStyle = gr; g.fillRect(x, r() * N * 0.5, 20, N); }
  return tex(c);
}
export function burlapTexture() {
  const N = 256, r = rng(121);
  const [c, g] = cv(N);
  g.fillStyle = '#8f7d5a'; g.fillRect(0, 0, N, N);
  for (let y = 0; y < N; y += 3) { g.fillStyle = `rgba(60,48,30,${0.25 + r() * 0.15})`; g.fillRect(0, y, N, 1); }
  for (let x = 0; x < N; x += 3) { g.fillStyle = `rgba(180,160,120,${0.12 + r() * 0.1})`; g.fillRect(x, 0, 1, N); }
  const n = valueNoise(N, [4, 16], 123), id = g.getImageData(0, 0, N, N), d = id.data;
  for (let i = 0; i < N * N; i++) { const k = 0.75 + n[i] * 0.5; d[i * 4] *= k; d[i * 4 + 1] *= k; d[i * 4 + 2] *= k * 0.96; }
  g.putImageData(id, 0, 0);
  return tex(c);
}
export function corrugatedTexture(col = [150, 60, 40]) {
  const W = 512, H = 256, r = rng(131);
  const [c, g] = cv(W, H);
  for (let x = 0; x < W; x++) { const s = 0.72 + 0.28 * Math.sin(x / W * Math.PI * 2 * 24); g.fillStyle = `rgb(${col[0] * s | 0},${col[1] * s | 0},${col[2] * s | 0})`; g.fillRect(x, 0, 1, H); }
  for (let k = 0; k < 80; k++) { const x = r() * W, y = r() * H; const gr = g.createRadialGradient(x, y, 0, x, y, 6 + r() * 26); gr.addColorStop(0, 'rgba(100,50,20,0.55)'); gr.addColorStop(1, 'rgba(100,50,20,0)'); g.fillStyle = gr; g.fillRect(x - 40, y - 40, 80, 80); }
  for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(20,14,10,${0.2 + r() * 0.3})`; g.fillRect(r() * W, r() * H, 1, 6 + r() * 30); }
  return tex(c);
}
export function crateTexture() {
  const N = 256, r = rng(141);
  const [c, g] = cv(N);
  for (let i = 0; i < 5; i++) { const v = 0.8 + r() * 0.3; g.fillStyle = `rgb(${120 * v | 0},${96 * v | 0},${58 * v | 0})`; g.fillRect(0, i * N / 5, N, N / 5); g.fillStyle = 'rgba(30,20,10,0.8)'; g.fillRect(0, i * N / 5, N, 2); for (let k = 0; k < 20; k++) { g.strokeStyle = `rgba(70,50,25,${0.2 + r() * 0.3})`; g.beginPath(); const y = i * N / 5 + r() * N / 5; g.moveTo(0, y); g.lineTo(N, y + (r() - 0.5) * 6); g.stroke(); } }
  g.fillStyle = 'rgba(70,52,30,1)'; g.fillRect(0, 0, N, 16); g.fillRect(0, N - 16, N, 16); g.fillRect(0, 0, 16, N); g.fillRect(N - 16, 0, 16, N);
  g.save(); g.translate(N / 2, N / 2); g.rotate(Math.atan2(N, N)); g.fillRect(-N * 0.7, -8, N * 1.4, 16); g.restore();
  g.fillStyle = 'rgba(25,25,20,0.75)'; g.font = 'bold 28px Helvetica, Arial'; g.textAlign = 'center'; g.fillText('AMMO', N / 2, N / 2 - 30); g.font = 'bold 14px Helvetica'; g.fillText('5.56 MM · 1680 RDS', N / 2, N / 2 + 46);
  return tex(c);
}
export function burntMetalTexture() {
  const N = 512, r = rng(151);
  const [c, g] = cv(N);
  paintNoise(g, N, [[22, 20, 18], [42, 38, 32], [70, 52, 36], [92, 60, 34]], valueNoise(N, [4, 16, 64], 153), 14, r);
  for (let k = 0; k < 120; k++) { g.fillStyle = `rgba(${120 + r() * 60 | 0},${60 + r() * 30 | 0},20,${0.12 + r() * 0.2})`; g.beginPath(); g.arc(r() * N, r() * N, 2 + r() * 18, 0, 7); g.fill(); }
  return tex(c);
}
export function paintedMetalTexture(col = [72, 82, 56]) {
  const N = 256, r = rng(161);
  const [c, g] = cv(N);
  paintNoise(g, N, [col.map(x => x * 0.8), col, col.map(x => x * 1.12)], valueNoise(N, [4, 16, 64], 163), 10, r);
  for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(90,60,30,${0.1 + r() * 0.2})`; g.beginPath(); g.arc(r() * N, r() * N, 1 + r() * 6, 0, 7); g.fill(); }
  for (let k = 0; k < 30; k++) { g.fillStyle = `rgba(40,30,20,${0.15 + r() * 0.2})`; g.fillRect(r() * N, r() * N, 1, 10 + r() * 40); }
  return tex(c);
}
export function canvasClothTexture(col = [86, 90, 62]) {
  const N = 256, r = rng(171);
  const [c, g] = cv(N);
  paintNoise(g, N, [col.map(x => x * 0.82), col, col.map(x => x * 1.1)], valueNoise(N, [4, 16, 64], 173), 12, r);
  for (let y = 0; y < N; y += 2) { g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(0, y, N, 1); }
  return tex(c);
}
export function gravelTexture() {
  const N = 512, r = rng(181);
  const [c, g] = cv(N);
  paintNoise(g, N, [[78, 72, 62], [104, 96, 84], [124, 116, 102]], valueNoise(N, [8, 32, 128], 183), 20, r);
  for (let k = 0; k < 4000; k++) { const v = 90 + r() * 90 | 0, s = 0.8 + r() * 2.4, x = r() * N, y = r() * N; g.fillStyle = `rgba(${v},${v - 4},${v - 12},0.9)`; g.beginPath(); g.ellipse(x, y, s, s * 0.7, r() * 3, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(x + s * 0.4, y + s * 0.4, s, s * 0.5, 0, 0, 7); g.fill(); }
  return tex(c);
}
// paper silhouette target with scoring rings
export function paperTargetTexture() {
  const W = 256, H = 512;
  const [c, g] = cv(W, H);
  g.fillStyle = '#e8e0cc'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#26303a';
  g.beginPath(); g.ellipse(W / 2, 92, 46, 56, 0, 0, 7); g.fill();                  // head
  g.beginPath(); g.moveTo(W / 2 - 34, 140); g.lineTo(W / 2 + 34, 140); g.quadraticCurveTo(W - 8, 170, W - 10, 260); g.lineTo(W - 18, H - 8); g.lineTo(18, H - 8); g.lineTo(10, 260); g.quadraticCurveTo(8, 170, W / 2 - 34, 140); g.fill();
  g.strokeStyle = 'rgba(232,224,204,0.8)'; g.lineWidth = 3;
  for (const [cy, rx, ry] of [[300, 50, 66], [300, 86, 112], [300, 110, 170]]) { g.beginPath(); g.ellipse(W / 2, cy, rx, ry, 0, 0, 7); g.stroke(); }
  g.beginPath(); g.ellipse(W / 2, 92, 24, 30, 0, 0, 7); g.stroke();
  g.fillStyle = 'rgba(232,224,204,0.9)'; g.font = 'bold 22px Helvetica'; g.textAlign = 'center';
  g.fillText('10', W / 2, 300); g.fillText('8', W / 2, 220); g.fillText('5', W / 2, 440); g.fillText('10', W / 2, 100);
  return tex(c, { repeat: false });
}
export function signTexture(lines, bg = '#2d3524', fg = '#e8e2c8', w = 512, h = 256) {
  const [c, g] = cv(w, h);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(10, 10, w - 20, h - 20);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => { g.font = `bold ${i ? 30 : 52}px Helvetica, Arial`; g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * 62); });
  const id = g.getImageData(0, 0, w, h), d = id.data; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 20; d[i] += n; d[i + 1] += n; d[i + 2] += n; } g.putImageData(id, 0, 0);
  return tex(c, { repeat: false });
}
// a blast crater seen from above (alpha: dark scorched centre, churned rim)
export function craterTexture() {
  const N = 256, r = rng(191);
  const [c, g] = cv(N);
  const gr = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
  gr.addColorStop(0, 'rgba(18,14,10,0.95)'); gr.addColorStop(0.45, 'rgba(34,26,18,0.9)'); gr.addColorStop(0.7, 'rgba(70,54,36,0.7)'); gr.addColorStop(0.85, 'rgba(60,46,30,0.35)'); gr.addColorStop(1, 'rgba(40,30,20,0)');
  g.fillStyle = gr; g.fillRect(0, 0, N, N);
  for (let k = 0; k < 400; k++) { const a = r() * 6.28, d = (0.3 + r() * 0.6) * N / 2, s = 1 + r() * 4; g.fillStyle = `rgba(${30 + r() * 50 | 0},${24 + r() * 36 | 0},${16 + r() * 20 | 0},${0.4 + r() * 0.5})`; g.beginPath(); g.arc(N / 2 + Math.cos(a) * d, N / 2 + Math.sin(a) * d, s, 0, 7); g.fill(); }
  return tex(c, { repeat: false });
}
