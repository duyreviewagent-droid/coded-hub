// Procedural textures drawn on canvases: tileable basalt albedo + normal map, and soft particle sprites.
import * as THREE from 'three';

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// periodic value noise, so the rock texture tiles seamlessly
function makePeriodicNoise(seed) {
  const R = rng(seed), P = 256, tab = new Float32Array(P * P);
  for (let i = 0; i < P * P; i++) tab[i] = R();
  return (x, y, px, py = px) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const g = (i, j) => tab[((((i % px) + px) % px) & 255) * P + ((((j % py) + py) % py) & 255)];
    const a = g(xi, yi), b = g(xi + 1, yi), c = g(xi, yi + 1), d = g(xi + 1, yi + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}

export function rockTextures(size = 1024) {
  const N = makePeriodicNoise(7), N2 = makePeriodicNoise(91), N3 = makePeriodicNoise(57);
  const H = new Float32Array(size * size), C = new Float32Array(size * size * 3);
  const fbm = (n, u, v, fx, fy, oct) => { let s = 0, a = 0.5; for (let o = 0; o < oct; o++) { s += a * n(u * fx, v * fy, fx, fy); a *= 0.5; fx *= 2; fy *= 2; } return s; };
  const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    const big = fbm(N, u, v, 4, 4, 7);                              // lumpy surface
    const grit = N3(u * 256, v * 256, 256) * 0.6 + N3(u * 128, v * 128, 128) * 0.4;  // sandpaper grain
    const ves = N2(u * 160, v * 160, 160);                          // small gas pits in the basalt
    const pit = sm(0.8, 0.93, ves);
    const streak = fbm(N2, u, v, 24, 2, 3);                         // vertical weathering streaks
    const h = big * 0.85 + grit * 0.12 - pit * 0.35;
    H[y * size + x] = h;
    const ox = sm(0.62, 0.8, fbm(N3, u, v, 3, 3, 4));               // rusty iron staining
    const ash = sm(0.55, 0.75, big) * 0.6;                          // pale ash on the bumps
    let r = 0.12 + big * 0.1 + grit * 0.05, g = r * 0.96, b = r * 0.93;
    const st = 0.8 + streak * 0.4;
    r *= st; g *= st; b *= st;
    r += ox * 0.06; g += ox * 0.025;
    r += ash * 0.06; g += ash * 0.058; b += ash * 0.055;
    const dk = 1 - pit * 0.6;
    C[(y * size + x) * 3] = r * dk; C[(y * size + x) * 3 + 1] = g * dk; C[(y * size + x) * 3 + 2] = b * dk;
  }
  const ca = document.createElement('canvas'); ca.width = ca.height = size;
  const cn = document.createElement('canvas'); cn.width = cn.height = size;
  const ia = ca.getContext('2d').createImageData(size, size), inn = cn.getContext('2d').createImageData(size, size);
  const toS = v => Math.max(0, Math.min(255, Math.pow(Math.max(0, v), 1 / 2.2) * 255));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    ia.data[i * 4] = toS(C[i * 3]); ia.data[i * 4 + 1] = toS(C[i * 3 + 1]); ia.data[i * 4 + 2] = toS(C[i * 3 + 2]); ia.data[i * 4 + 3] = 255;
    const hl = H[y * size + ((x - 1 + size) % size)], hr = H[y * size + ((x + 1) % size)];
    const hu = H[((y - 1 + size) % size) * size + x], hd = H[((y + 1) % size) * size + x];
    let nx = (hl - hr) * 7, ny = (hd - hu) * 7, nz = 1; const l = Math.hypot(nx, ny, nz);
    inn.data[i * 4] = (nx / l * 0.5 + 0.5) * 255; inn.data[i * 4 + 1] = (ny / l * 0.5 + 0.5) * 255; inn.data[i * 4 + 2] = (nz / l * 0.5 + 0.5) * 255; inn.data[i * 4 + 3] = 255;
  }
  ca.getContext('2d').putImageData(ia, 0, 0); cn.getContext('2d').putImageData(inn, 0, 0);
  const map = new THREE.CanvasTexture(ca); map.colorSpace = THREE.SRGBColorSpace;
  const normal = new THREE.CanvasTexture(cn);
  for (const t of [map, normal]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.generateMipmaps = true; }
  return { map, normal };
}

// soft round sprite with a little noise in it — used for fire, smoke and glow particles
export function softSprite(size = 128, noisy = true, seed = 3) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size), N = makePeriodicNoise(seed);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (x + 0.5) / size * 2 - 1, dy = (y + 0.5) / size * 2 - 1, r = Math.hypot(dx, dy);
    let a = Math.max(0, 1 - r); a = a * a * (3 - 2 * a);
    if (noisy) { let n = 0, amp = 0.5, f = 4; for (let o = 0; o < 4; o++) { n += amp * N(x / size * f, y / size * f, f, f); amp *= 0.5; f *= 2; } a *= 0.45 + n * 1.1; }
    const i = (y * size + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = Math.min(255, a * 255);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); return t;
}
