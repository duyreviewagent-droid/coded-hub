// Dragon-Egg — every texture is painted at load time on a canvas (no image files):
// grass, dirt, leaf litter, bark, birch bark, needle and leaf cards, ferns, moss rock, planks, straw, dragon scales.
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
export function needleCard() {
  const W = 256, H = 512, r = rng(31);
  const [c, g] = cv(W, H);
  g.clearRect(0, 0, W, H);
  const stem = (x0, y0, x1, y1, w) => { g.strokeStyle = '#3a2a1c'; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  stem(W / 2, H, W / 2, 20, 6);
  for (let y = H - 30; y > 30; y -= 22) {
    const s = 0.4 + 0.6 * (y / H), side = r() < 0.5 ? -1 : 1;
    for (const sd of [-1, 1]) {
      const x1 = W / 2 + sd * (40 + r() * 70) * s, y1 = y - 30 - r() * 20;
      stem(W / 2, y, x1, y1, 2.5);
      for (let k = 0; k < 70 * s; k++) {   // needles around the twig
        const t = r(), px = W / 2 + (x1 - W / 2) * t, py = y + (y1 - y) * t, a = r() * 6.3, l = 10 + r() * 16;
        const v = r();
        g.strokeStyle = `rgba(${28 + v * 30 | 0},${58 + v * 50 | 0},${30 + v * 26 | 0},0.95)`; g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l * 0.8); g.stroke();
      }
    }
    for (let k = 0; k < 40 * s; k++) {
      const py = y - r() * 22, a = r() * 6.3, l = 10 + r() * 14, v = r();
      g.strokeStyle = `rgba(${30 + v * 30 | 0},${62 + v * 50 | 0},${32 + v * 24 | 0},0.95)`; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(W / 2, py); g.lineTo(W / 2 + Math.cos(a) * l, py + Math.sin(a) * l); g.stroke();
    }
  }
  return tex(c, { repeat: false });
}

// Broadleaf cluster: dozens of overlapping leaves with veins, lit from above. Alpha cut-out, white-ish so instance colour tints it.
export function leafCard(seed = 41, birch = false) {
  const N = 512, r = rng(seed);
  const [c, g] = cv(N);
  g.clearRect(0, 0, N, N);
  const twig = (x0, y0, x1, y1) => { g.strokeStyle = '#4a3a2a'; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  for (let k = 0; k < 6; k++) twig(N / 2, N / 2, N / 2 + Math.cos(k) * 200, N / 2 + Math.sin(k * 1.7) * 200);
  const L = birch ? 230 : 170;
  for (let k = 0; k < L; k++) {
    const a = r() * 6.3, d = Math.sqrt(r()) * 215, x = N / 2 + Math.cos(a) * d, y = N / 2 + Math.sin(a) * d;
    const s = (birch ? 14 : 20) + r() * 14, rot = r() * 6.3;
    const shade = 0.55 + 0.45 * (1 - (y / N)) * 0.6 + r() * 0.25;   // top of the cluster catches more light
    const base = birch ? [150, 190, 90] : [120, 165, 80];
    g.save(); g.translate(x, y); g.rotate(rot);
    g.fillStyle = `rgb(${base[0] * shade | 0},${base[1] * shade | 0},${base[2] * shade | 0})`;
    g.beginPath(); g.moveTo(-s, 0);
    if (birch) { g.quadraticCurveTo(-s * 0.2, -s * 0.75, s, 0); g.quadraticCurveTo(-s * 0.2, s * 0.75, -s, 0); }
    else { g.bezierCurveTo(-s * 0.4, -s * 0.8, s * 0.6, -s * 0.5, s, 0); g.bezierCurveTo(s * 0.6, s * 0.5, -s * 0.4, s * 0.8, -s, 0); }
    g.fill();
    g.strokeStyle = `rgba(255,255,220,${0.12 + r() * 0.1})`; g.lineWidth = 1; g.beginPath(); g.moveTo(-s, 0); g.lineTo(s * 0.9, 0); g.stroke();
    g.restore();
  }
  return tex(c, { repeat: false });
}

export function fernCard() {
  const W = 256, H = 512, r = rng(51);
  const [c, g] = cv(W, H);
  g.strokeStyle = '#3f5a22'; g.lineWidth = 3; g.beginPath(); g.moveTo(W / 2, H); g.quadraticCurveTo(W / 2 + 20, H / 2, W / 2 - 10, 10); g.stroke();
  for (let y = H - 20; y > 20; y -= 9) {
    const t = y / H, len = Math.sin(t * Math.PI) * 100 + 8, cx = W / 2 + (1 - t) * 4;
    for (const sd of [-1, 1]) {
      const v = r();
      g.strokeStyle = `rgb(${60 + v * 30 | 0},${110 + v * 40 | 0},${40 + v * 15 | 0})`; g.lineWidth = 5 * t + 2;
      g.beginPath(); g.moveTo(cx, y); g.quadraticCurveTo(cx + sd * len * 0.6, y - 10, cx + sd * len, y - 4 - len * 0.12); g.stroke();
    }
  }
  return tex(c, { repeat: false });
}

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

export function strawTexture() {
  const N = 256, r = rng(81);
  const [c, g] = cv(N);
  g.fillStyle = '#7a6230'; g.fillRect(0, 0, N, N);
  for (let k = 0; k < 1400; k++) {
    const x = r() * N, y = r() * N, a = r() * 6.3, l = 8 + r() * 28, v = r();
    g.strokeStyle = `rgba(${170 + v * 70 | 0},${140 + v * 60 | 0},${60 + v * 40 | 0},0.8)`; g.lineWidth = 1 + r();
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  return tex(c);
}

// Overlapping scales as a bump/roughness pattern (greyscale) — dragons multiply their own colours on top.
export function scaleTexture(light = false) {
  const N = 256;
  const [c, g] = cv(N);
  g.fillStyle = light ? '#c8c8c8' : '#808080'; g.fillRect(0, 0, N, N);
  const S = 16;
  for (let row = -1; row < N / S * 1.6 + 2; row++) {
    for (let col = -1; col < N / S + 2; col++) {
      const x = col * S + (row % 2) * S / 2, y = row * S * 0.62;
      const gr = g.createRadialGradient(x, y - S * 0.25, 1, x, y, S * 0.62);
      if (light) { gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.75, '#d0d0d0'); gr.addColorStop(1, '#7a7a7a'); }
      else { gr.addColorStop(0, '#f2f2f2'); gr.addColorStop(0.7, '#9a9a9a'); gr.addColorStop(1, '#2a2a2a'); }
      g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, S * 0.56, S * 0.5, 0, 0, Math.PI); g.lineTo(x - S * 0.56, y); g.fill();
    }
  }
  return tex(c, { srgb: light });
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
