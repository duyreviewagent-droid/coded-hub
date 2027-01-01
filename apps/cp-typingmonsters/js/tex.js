// Procedural textures and per-pixel lighting: noise, a baked lit monster hide, film grain, paper.
const Tex = (() => {
  // value noise with smooth interpolation, tiled through a 256 permutation table
  const P = new Uint8Array(512), V = new Float32Array(256);
  (function seed(s) { let a = s; const r = () => (a = (a * 1664525 + 1013904223) >>> 0) / 4294967296;
    const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
    for (let i = 0; i < 512; i++) P[i] = p[i & 255]; for (let i = 0; i < 256; i++) V[i] = r(); })(1337);
  const sm = (t) => t * t * (3 - 2 * t);
  function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
    const a = V[P[X + P[Y]]], b = V[P[X + 1 + P[Y]]], c = V[P[X + P[Y + 1]]], d = V[P[X + 1 + P[Y + 1]]];
    const u = sm(xf), v = sm(yf); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, oct = 5) { let s = 0, amp = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += amp * noise(x * f, y * f); f *= 2.03; amp *= 0.5; } return s; }
  function ridged(x, y, oct = 5) { let s = 0, amp = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += amp * (1 - Math.abs(noise(x * f, y * f) * 2 - 1)); f *= 2.1; amp *= 0.5; } return s; }
  // cellular-ish scales: distance to a jittered grid point
  function cells(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y); let best = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const h = P[((xi + i) & 255) + P[(yi + j) & 255]]; const px = xi + i + V[h], py = yi + j + V[(h + 71) & 255]; const d = (x - px) ** 2 + (y - py) ** 2; if (d < best) best = d; }
    return Math.sqrt(best);
  }
  const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

  // Bakes the monster's body as a lit, textured sprite. Shape matches Scene's blob (lumps around an ellipse).
  // Light: cool moon key from upper-left-front, warm torch rim from lower-right, soft ambient, wet specular.
  function bakeHide(m, size = 360) {
    const c = canvas(size, size), x = c.getContext("2d"), img = x.createImageData(size, size), d = img.data;
    const n = m.lumps.length, R = 1.3, ox = (m.seed * 13.7) % 50, oy = (m.seed * 7.3) % 50;
    const H = new Float32Array(size * size), inside = new Uint8Array(size * size);
    const radius = (a) => { let t = ((a / 6.2832) % 1 + 1) % 1 * n; const i = Math.floor(t), f = t - i; return m.lumps[i % n] * (1 - f) + m.lumps[(i + 1) % n] * f; };
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const u = (i / size * 2 - 1) * R, v = (j / size * 2 - 1) * R, a = Math.atan2(v, u), rr = radius(a), r = Math.hypot(u, v * (v > 0 ? 1 / 0.95 : 1 / 1.05)) / rr;
      if (r >= 1) continue; const k = j * size + i; inside[k] = 1;
      let h = Math.sqrt(1 - r * r);                              // the dome
      const tx = u * 3 + ox, ty = v * 3 + oy;
      if (m.furry) h += (fbm(tx * 1.2, ty * 6, 4) - 0.5) * 0.10 + (noise(tx * 9, ty * 30) - 0.5) * 0.05;   // streaky fur
      else h += (0.35 - Math.min(0.35, cells(tx * 2.2, ty * 2.2))) * 0.35 + (fbm(tx * 3, ty * 3, 3) - 0.5) * 0.05; // scales
      h += (fbm(tx * 0.6, ty * 0.6, 3) - 0.5) * 0.12;            // big lumps and folds
      H[k] = h;
    }
    const [cr, cg, cb] = m.col, Lm = norm([-0.55, -0.6, 0.6]), Lt = norm([0.7, 0.55, 0.35]);
    for (let j = 1; j < size - 1; j++) for (let i = 1; i < size - 1; i++) {
      const k = j * size + i; if (!inside[k]) continue;
      const hx = (inside[k + 1] ? H[k + 1] : 0) - (inside[k - 1] ? H[k - 1] : 0), hy = (inside[k + size] ? H[k + size] : 0) - (inside[k - size] ? H[k - size] : 0);
      const nn = norm([-hx * size * 0.09, -hy * size * 0.09, 1]);
      const dm = Math.max(0, dot(nn, Lm)), dt = Math.max(0, dot(nn, Lt)), rim = Math.pow(1 - Math.max(0, nn[2]), 2.2);
      const half = norm([Lm[0], Lm[1], Lm[2] + 1]), spec = Math.pow(Math.max(0, dot(nn, half)), m.furry ? 14 : 40) * (m.furry ? 0.12 : 0.45);
      const u = i / size * 2 - 1, v = j / size * 2 - 1;
      const mott = fbm(u * 4 + ox, v * 4 + oy, 4), belly = Math.max(0, 1 - Math.hypot(u * 1.4, (v - 0.35) * 1.6)) * 0.5;
      const ao = 0.35 + 0.65 * Math.min(1, H[k] * 1.6);
      const alb = [cr, cg, cb].map((cc, q) => cc * (0.65 + mott * 0.7) * (1 + belly * 0.5) + belly * [40, 30, 20][q]);
      const col = [0, 1, 2].map(q => alb[q] / 255 * ((0.08 + dm * [0.75, 0.85, 1.05][q] + dt * [0.55, 0.28, 0.1][q] * 0.6 + rim * [0.6, 0.35, 0.18][q]) * ao) + spec * [0.8, 0.88, 1][q]);
      const o = k * 4; d[o] = Math.min(255, col[0] * 255); d[o + 1] = Math.min(255, col[1] * 255); d[o + 2] = Math.min(255, col[2] * 255);
      const edge = Math.min(1, H[k] * 14); d[o + 3] = 255 * edge;
    }
    x.putImageData(img, 0, 0);
    // matching silhouette in white for hit flashes and fog
    const sil = canvas(size, size), sx = sil.getContext("2d"); sx.drawImage(c, 0, 0); sx.globalCompositeOperation = "source-in"; sx.fillStyle = "#fff"; sx.fillRect(0, 0, size, size);
    return { img: c, sil, R };
  }
  // small tileable-looking skin texture for arms and legs
  function skinPattern(m, g) {
    const s = 96, c = canvas(s, s), x = c.getContext("2d"), img = x.createImageData(s, s), d = img.data, [cr, cg, cb] = m.col;
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
      const n = m.furry ? fbm(i / 10, j / 3, 4) : 1 - Math.min(1, cells(i / 9, j / 9) * 1.8), k = (j * s + i) * 4, f = 0.55 + n * 0.8;
      d[k] = cr * f; d[k + 1] = cg * f; d[k + 2] = cb * f; d[k + 3] = 255;
    }
    x.putImageData(img, 0, 0); return g.createPattern(c, "repeat");
  }
  function grain(size = 256) {
    const c = canvas(size, size), x = c.getContext("2d"), img = x.createImageData(size, size), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const v = 128 + (Math.random() - 0.5) * 90; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
    x.putImageData(img, 0, 0); return c;
  }
  function paper(w = 512, h = 256) {
    const c = canvas(w, h), x = c.getContext("2d"), img = x.createImageData(w, h), d = img.data;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const n = fbm(i / 40, j / 40, 4) * 0.6 + noise(i / 1.5, j / 1.5) * 0.4, fib = noise(i / 2, j / 18) * 0.5, k = (j * w + i) * 4, f = 0.9 + n * 0.1 - fib * 0.04;
      d[k] = 236 * f; d[k + 1] = 228 * f; d[k + 2] = 205 * f; d[k + 3] = 255;
    }
    x.putImageData(img, 0, 0); return c.toDataURL("image/jpeg", 0.85);
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  return { noise, fbm, ridged, cells, bakeHide, skinPattern, grain, paper, canvas };
})();
