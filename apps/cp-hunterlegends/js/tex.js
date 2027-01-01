// The Hunter-Legends — every surface is painted here at load time: a height field per material, turned into
// a colour map, a normal map and a roughness map, so the torchlight rakes across real-looking stone and wood.
import * as THREE from 'three';

export function rng(seed) {   // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// tileable fractal value noise, N×N, values about 0..1
export function noise(N, octaves, seed, base = 4) {
  const r = rng(seed), out = new Float32Array(N * N);
  let amp = 1, tot = 0;
  for (let o = 0; o < octaves; o++) {
    const G = base << o, lat = new Float32Array(G * G);
    for (let i = 0; i < lat.length; i++) lat[i] = r();
    for (let y = 0; y < N; y++) {
      const fy = y / N * G, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), y1 = (y0 + 1) % G;
      for (let x = 0; x < N; x++) {
        const fx = x / N * G, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % G;
        const a = lat[y0 * G + x0], b = lat[y0 * G + x1], c = lat[y1 * G + x0], d = lat[y1 * G + x1];
        out[y * N + x] += ((a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy) * amp;
      }
    }
    tot += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

function toTex(N, fill, srgb, repeat = true) {
  const c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N);
  fill(img.data);
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}
function normalFrom(H, N, strength) {
  return toTex(N, d => {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const l = H[y * N + (x - 1 + N) % N], r = H[y * N + (x + 1) % N], u = H[((y - 1 + N) % N) * N + x], dn = H[((y + 1) % N) * N + x];
      let nx = (l - r) * strength, ny = (u - dn) * strength, nz = 1;
      const k = 1 / Math.hypot(nx, ny, nz), i = (y * N + x) * 4;
      d[i] = (nx * k * 0.5 + 0.5) * 255; d[i + 1] = (ny * k * 0.5 + 0.5) * 255; d[i + 2] = (nz * k * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
  }, false);
}
const hex = c => { const C = new THREE.Color(c); return [C.r, C.g, C.b]; };   // linear-ish 0..1 (we write it as sRGB bytes)
const srgbOf = c => { const C = new THREE.Color(c).convertLinearToSRGB(); return [C.r, C.g, C.b]; };

// One generic "masonry" painter: kind 'flag' (irregular floor slabs), 'brick' (coursed wall blocks),
// 'rock' (raw mine rock), 'plank' (wood boards). pal = { a, b, grout, moss, mossAmt, frost, ember }
export function masonry(kind, pal, seed = 1, N = 512) {
  const r = rng(seed);
  const n1 = noise(N, 6, seed + 1, 4), n2 = noise(N, 5, seed + 2, 16), n3 = noise(N, 3, seed + 3, 3), n4 = noise(N, 4, seed + 4, 32);
  const H = new Float32Array(N * N), stoneId = new Float32Array(N * N), groutM = new Float32Array(N * N);
  // the stone layout
  if (kind === 'flag' || kind === 'brick' || kind === 'plank') {
    const rows = kind === 'flag' ? 4 : kind === 'brick' ? 8 : 12;
    const rh = N / rows;
    const cuts = [];
    for (let j = 0; j < rows; j++) {
      const per = kind === 'flag' ? 3 + Math.floor(r() * 2) : kind === 'brick' ? 4 : 2;
      const row = [0]; let x = (kind === 'brick' && j % 2) ? N / per / 2 : r() * N / per;
      row[0] = x;
      for (let k = 1; k < per; k++) row.push(row[0] + k * N / per + (r() - 0.5) * N / per * (kind === 'flag' ? 0.45 : kind === 'plank' ? 0.6 : 0.12));
      cuts.push(row);
    }
    const tones = []; for (let i = 0; i < 64; i++) tones.push([r(), r(), r()]);
    const gw = kind === 'flag' ? 5 : kind === 'brick' ? 4 : 1.4;
    for (let y = 0; y < N; y++) {
      const j = Math.floor(y / rh), fy = y - j * rh, row = cuts[j];
      for (let x = 0; x < N; x++) {
        // wobble the joints so they are not ruler-straight
        const wob = (n3[y * N + x] - 0.5) * (kind === 'plank' ? 2 : 10);
        let best = 1e9;
        for (let q = 0; q < row.length; q++) {
          let d = ((x + wob - row[q]) % N + N) % N; if (d > N / 2) d = N - d;
          if (d < best) best = d;
        }
        // which stone are we in: count cuts left of x
        let idx = 0; { let px = ((x + wob - row[0]) % N + N) % N; for (let q = 1; q < row.length; q++) if (px >= ((row[q] - row[0]) % N + N) % N) idx = q; }
        const dy = Math.min(fy + (n3[(y * 7 % N) * N + x] - 0.5) * 6, rh - fy + (n3[y * N + (x * 3) % N] - 0.5) * 6);
        const edge = Math.min(best, dy);
        const g = 1 - smooth(gw * 0.5, gw * 1.8, edge);
        const id = (j * 8 + idx) % 64;
        const bevel = kind === 'plank' ? smooth(0, gw * 4, edge) : smooth(0, gw * 2.2, edge);
        const tilt = (tones[id][1] - 0.5) * 0.25;
        let h = bevel * (0.7 + tilt) + (n2[y * N + x] - 0.5) * 0.25 + (n4[y * N + x] - 0.5) * 0.12;
        // worn, broken edges: the noise eats into the stone where it meets a joint
        if (kind !== 'plank' && edge < gw * 3.5) { const bite = n4[y * N + x] * 0.7 + n2[y * N + x] * 0.3; if (bite > 0.62) h -= (bite - 0.62) * 2.2 * (1 - edge / (gw * 3.5)); }
        if (kind === 'plank') h = bevel * 0.8 + (n4[(Math.floor(y / 2) * N + x)] - 0.5) * 0.1 + Math.sin((x + tones[id][0] * 200) * 0.6 + n1[y * N + x] * 30) * 0.03;
        H[y * N + x] = h * (1 - g) + g * (0.05 + n2[y * N + x] * 0.08);
        stoneId[y * N + x] = id; groutM[y * N + x] = g;
      }
    }
    // hairline cracks: a few wandering lines cut into the stone
    if (kind !== 'plank') for (let c = 0; c < 6; c++) {
      let x = r() * N, y = r() * N, a = r() * 6.28; const len = 30 + r() * 90;
      for (let t = 0; t < len; t++) {
        if (r() < 0.08) a += (r() - 0.5) * 1.4; else a += (r() - 0.5) * 0.15;   // straight runs with sudden kinks, like real cracks
        x += Math.cos(a); y += Math.sin(a);
        const i = ((((y) | 0) % N + N) % N) * N + ((((x) | 0) % N + N) % N); H[i] -= 0.14 * (1 - t / len * 0.7);
      }
    }
    // pitting: fine pores, a pixel or two across
    if (kind !== 'plank') for (let i = 0; i < N * N; i++) { const v = n4[(i * 7919) % (N * N)]; if (v > 0.83 && n2[i] > 0.45) H[i] -= (v - 0.83) * 1.6; }
    var tonesV = tones;
  } else {   // raw rock: ridged noise
    for (let i = 0; i < N * N; i++) { const v = 1 - Math.abs(n1[i] * 2 - 1); H[i] = v * 0.7 + n2[i] * 0.3 + n4[i] * 0.1; groutM[i] = smooth(0.25, 0.1, v) * 0.6; stoneId[i] = 0; }
    var tonesV = [[0.5, 0.5, 0.5]];
  }
  const A = srgbOf(pal.a), B = srgbOf(pal.b), Gc = srgbOf(pal.grout), M = srgbOf(pal.moss || 0x3a4a22), Fr = srgbOf(0xcfe6f5);
  const col = toTex(N, d => {
    for (let i = 0; i < N * N; i++) {
      const t = tonesV[stoneId[i] | 0];
      const k = clamp(t[0] * 0.55 + n1[i] * 0.6 + (n4[i] - 0.5) * 0.55 + (n2[i] - 0.5) * 0.25 - 0.15, 0, 1);
      let R = A[0] + (B[0] - A[0]) * k, G = A[1] + (B[1] - A[1]) * k, Bl = A[2] + (B[2] - A[2]) * k;
      const sh = 0.75 + H[i] * 0.4;   // cavities are darker (baked AO)
      R *= sh; G *= sh; Bl *= sh;
      const g = groutM[i];
      R += (Gc[0] - R) * g; G += (Gc[1] - G) * g; Bl += (Gc[2] - Bl) * g;
      // moss / grime creeps from the joints
      const mo = (pal.mossAmt || 0) * smooth(0.45, 0.8, n3[i] + g * 0.5 - H[i] * 0.3);
      R += (M[0] - R) * mo; G += (M[1] - G) * mo; Bl += (M[2] - Bl) * mo;
      if (pal.frost) { const f = pal.frost * smooth(0.5, 0.85, n3[i] * 0.7 + H[i] * 0.5); R += (Fr[0] - R) * f; G += (Fr[1] - G) * f; Bl += (Fr[2] - Bl) * f; }
      const o = i * 4; d[o] = clamp(R * 255, 0, 255); d[o + 1] = clamp(G * 255, 0, 255); d[o + 2] = clamp(Bl * 255, 0, 255); d[o + 3] = 255;
    }
  }, true);
  const nrm = normalFrom(H, N, kind === 'plank' ? 5 : 9);
  const rough = toTex(N, d => {
    for (let i = 0; i < N * N; i++) {
      let v = 0.62 + (1 - H[i]) * 0.25 + groutM[i] * 0.15 - (pal.wet || 0) * smooth(0.55, 0.75, n3[i]) * 0.55 - (pal.frost || 0) * 0.2;
      v = clamp(v, 0.12, 1) * 255; const o = i * 4; d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255;
    }
  }, false);
  // an ember map for the mines: glowing veins in the deepest cracks
  let emis = null;
  if (pal.ember) emis = toTex(N, d => {
    for (let i = 0; i < N * N; i++) { const e = smooth(0.18, 0.04, H[i] + n2[i] * 0.1) * pal.ember; const o = i * 4; d[o] = 255 * e; d[o + 1] = 90 * e; d[o + 2] = 20 * e; d[o + 3] = 255; }
  }, true);
  return { map: col, normalMap: nrm, roughnessMap: rough, emissiveMap: emis, H, N };
}

export function metalTex(seed = 7, N = 256) {   // brushed, scratched steel
  const n = noise(N, 5, seed, 8), s = noise(N, 3, seed + 5, 64);
  const rough = toTex(N, d => { for (let i = 0; i < N * N; i++) { const y = (i / N) | 0, x = i % N; const v = clamp(0.28 + n[i] * 0.3 + s[(x * 7) % N + y * N] * 0.08, 0, 1) * 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; } }, false);
  const H = new Float32Array(N * N); for (let i = 0; i < N * N; i++) H[i] = s[i] * 0.2 + n[i] * 0.3;
  return { roughnessMap: rough, normalMap: normalFrom(H, N, 2) };
}
export function leatherTex(seed = 3, N = 256) {
  const n = noise(N, 6, seed, 16);
  const H = new Float32Array(N * N); for (let i = 0; i < N * N; i++) H[i] = n[i];
  return { normalMap: normalFrom(H, N, 4) };
}
export function glowSprite(col = '255,220,160') {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, `rgba(${col},1)`); gr.addColorStop(0.25, `rgba(${col},0.55)`); gr.addColorStop(1, `rgba(${col},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function blobShadow() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,0.7)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
// a soft stain for blood-free "ichor" splats, scorch marks and puddles
export function splatTex(seed = 5) {
  const N = 128, n = noise(N, 4, seed, 4);
  return toTex(N, d => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, r = Math.hypot(x - N / 2, y - N / 2) / (N / 2); const a = smooth(1, 0.5, r + (n[i] - 0.5) * 0.7); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = a * 255; } }, true, false);
}
// cobweb card
export function webTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.strokeStyle = 'rgba(235,235,230,0.55)'; g.lineWidth = 1.1;
  const R = rng(9), spokes = 11;
  for (let k = 0; k < spokes; k++) { const a = k / spokes * Math.PI / 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 260, Math.sin(a) * 260); g.stroke(); }
  for (let r = 20; r < 250; r += 14 + R() * 10) { g.beginPath(); for (let k = 0; k <= spokes; k++) { const a = Math.min(k, spokes - 1) / (spokes - 1) * Math.PI / 2, rr = r + (k % 2 ? 4 : -2); const x = Math.cos(a) * rr, y = Math.sin(a) * rr; k ? g.quadraticCurveTo(Math.cos(a - 0.07) * (rr - 6), Math.sin(a - 0.07) * (rr - 6), x, y) : g.moveTo(x, y); } g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// a wet splatter: a lumpy pool with droplets flung out round it (white; the material tints it)
export function splatterTex(seed = 3) {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), R = rng(seed), lerp = (a, b, t) => a + (b - a) * t;
  const dot = (x, y, r, a = 1) => { g.globalAlpha = a; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  g.fillStyle = '#fff';
  for (let k = 0; k < 16; k++) { const a = R() * 6.28, d = R() * N * 0.13; dot(N / 2 + Math.cos(a) * d, N / 2 + Math.sin(a) * d, N * (0.06 + R() * 0.09)); }
  for (let k = 0; k < 30; k++) { const a = R() * 6.28, d = N * (0.2 + R() * 0.27), r = N * (0.006 + R() * 0.022); dot(N / 2 + Math.cos(a) * d, N / 2 + Math.sin(a) * d, r, 0.7 + R() * 0.3); }
  for (let k = 0; k < 5; k++) { const a = R() * 6.28, d0 = N * 0.15, d1 = N * (0.28 + R() * 0.16); for (let t = 0; t <= 1; t += 0.08) dot(N / 2 + Math.cos(a) * lerp(d0, d1, t), N / 2 + Math.sin(a) * lerp(d0, d1, t), N * 0.02 * (1 - t * 0.8)); }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}
