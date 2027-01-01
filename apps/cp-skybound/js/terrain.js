// Heightfield terrain for the four maps (port of Terrain.swift).
import * as THREE from '../three/three.module.js';
import { smoothstep, mixf, clamp, mix3, fbm, perlin, ridged, dist2 } from './util.js';

export const SURF = { water: 0, grass: 1, paved: 2 };

export const MAPS = [
  { name: 'AERIA ISLAND', blurb: 'Green hills, forests and a snow-capped volcano' },
  { name: 'RED ROCK DESERT', blurb: 'Mesas, canyons and dunes under a hard sun' },
  { name: 'FROSTFJORD', blurb: 'Jagged peaks, deep fjords and snow everywhere' },
  { name: 'NEO BAY CITY', blurb: 'A skyline of towers by the sea — plenty to blow up' },
];
export const ISLAND = 0, DESERT = 1, ARCTIC = 2, CITY = 3;

export class Airport {
  constructor(name, code, cx, cz, alongX, length, width) {
    Object.assign(this, { name, code, cx, cz, alongX, length, width, elevation: 0 });
  }
  local(x, z) { return this.alongX ? [x - this.cx, z - this.cz] : [z - this.cz, x - this.cx]; }
  world(along, across) { return this.alongX ? [this.cx + along, this.cz + across] : [this.cx + across, this.cz + along]; }
  get start() {
    return this.alongX ? { pos: this.world(-this.length / 2 + 45, 0), heading: Math.PI / 2 }
      : { pos: this.world(this.length / 2 - 45, 0), heading: 0 };
  }
  get apronAcross() { return this.width / 2 + 95; }
}

export class Terrain {
  static size = 16000;
  static res = 512;
  static chunks = 8;

  constructor(map) {
    this.map = map;
    this.half = Terrain.size / 2;
    this.cell = Terrain.size / Terrain.res;
    this.n = Terrain.res + 1;
    this.townCenter = [-2750, 2350];
    this.cityCenter = null;
    this.cityRadius = 2300;
    this.cityElevation = 10;
    if (map === CITY) {
      this.cityCenter = [-300, 400];
      let s = 0;
      for (let k = 0; k < 16; k++) { const a = (k / 16) * 6.28; s += this.baseHeight(this.cityCenter[0] + Math.cos(a) * 800, this.cityCenter[1] + Math.sin(a) * 800); }
      this.cityElevation = Math.max(Math.round(s / 16), 8);
    }
    if (map === ISLAND) {
      this.airports = [
        new Airport('HARBOR FIELD', 'HBR', -1500, 2700, false, 1500, 36),
        new Airport('SUMMIT STRIP', 'SMT', 2350, -2350, true, 1050, 26),
        new Airport('EAST BAY', 'EBY', 3150, 1800, false, 1000, 30),
      ];
    } else {
      this.airports = this.findAirports();
    }
    for (const ap of this.airports) {
      let sum = 0, cnt = 0;
      for (let ai = 0; ai <= 20; ai++) {
        const a = -0.5 + ai * 0.05;
        for (const b of [-60, 0, 60]) {
          const w = ap.world(a * ap.length, b);
          sum += this.baseHeight(w[0], w[1]);
          cnt++;
        }
      }
      ap.elevation = Math.max(Math.round(sum / cnt), 14);
    }
    if (this.cityCenter) this.townCenter = this.cityCenter;
    else if (map !== ISLAND) this.townCenter = this.findTown();

    const n = this.n;
    this.heights = new Float32Array(n * n);
    this.scorch = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      const z = -this.half + j * this.cell;
      for (let i = 0; i < n; i++) this.heights[j * n + i] = this.rawHeight(-this.half + i * this.cell, z);
    }
  }

  findAirports() {
    const names = [[], [['MESA FIELD', 'MSA'], ['CANYON STRIP', 'CYN'], ['DUNE SIDE', 'DUN']],
      [['FJORD HARBOR', 'FJH'], ['GLACIER STRIP', 'GLC'], ['NORTH CAPE', 'NCP']],
      [['NEO BAY INTL', 'NBI'], ['RIVERSIDE', 'RVS'], ['HILLTOP', 'HLT']]];
    const lengths = [1500, 1100, 1000], widths = [36, 28, 30];
    const cands = [];
    for (let gx = -5600; gx <= 5600; gx += 200) {
      for (let gz = -5600; gz <= 5600; gz += 200) {
        if (this.cityCenter && dist2(this.cityCenter[0], this.cityCenter[1], gx, gz) < this.cityRadius + 900) continue;
        for (const alongX of [true, false]) {
          let lo = 1e9, hi = -1e9, bad = false;
          for (let a = -800; a <= 800 && !bad; a += 80) {
            for (const b of [-200, 0, 200]) {
              const x = alongX ? gx + a : gx + b, z = alongX ? gz + b : gz + a;
              const h = this.baseHeight(x, z);
              if (h < lo) lo = h;
              if (h > hi) hi = h;
            }
            if (lo < 10) bad = true;   // early out: same result as the full scan (lo only falls)
          }
          if (lo < 10) continue;
          cands.push([gx, gz, alongX, hi - lo + lo * 0.02]);
        }
      }
    }
    cands.sort((a, b) => a[3] - b[3]);
    const out = [];
    for (const c of cands) {
      if (out.length >= 3) break;
      if (out.some((o) => Math.hypot(o.cx - c[0], o.cz - c[1]) < 3600)) continue;
      const k = out.length;
      out.push(new Airport(names[this.map][k][0], names[this.map][k][1], c[0], c[1], c[2], lengths[k], widths[k]));
    }
    return out;
  }

  findTown() {
    const a0 = [this.airports[0].cx, this.airports[0].cz];
    let best = [a0[0] + 1800, a0[1]], bestScore = 1e9;
    for (let gx = -5000; gx <= 5000; gx += 250) {
      for (let gz = -5000; gz <= 5000; gz += 250) {
        const d0 = dist2(gx, gz, a0[0], a0[1]);
        if (d0 < 1400 || d0 > 4200) continue;
        if (this.airports.some((ap) => dist2(ap.cx, ap.cz, gx, gz) < 1300)) continue;
        let lo = 1e9, hi = -1e9;
        for (let dx = -450; dx <= 450; dx += 150) {
          for (let dz = -450; dz <= 450; dz += 150) {
            const h = this.baseHeight(gx + dx, gz + dz);
            lo = Math.min(lo, h); hi = Math.max(hi, h);
          }
        }
        if (lo < 6) continue;
        const score = hi - lo + d0 * 0.004;
        if (score < bestScore) { bestScore = score; best = [gx, gz]; }
      }
    }
    return best;
  }

  islandMask(wx, wz, radius, inner = 0.42) { return smoothstep(1.0, inner, Math.sqrt(wx * wx + wz * wz) / radius); }

  baseHeight(x, z) {
    const wx = x + 900 * fbm(x * 0.00025 + 3.1, z * 0.00025 + 7.7, 3, 11);
    const wz = z + 900 * fbm(x * 0.00025 + 1.9, z * 0.00025 + 4.2, 3, 23);
    switch (this.map) {
      case ISLAND: {
        const island = this.islandMask(wx, wz, 6600);
        if (island <= 0) return -75;
        const hills = 55 + 120 * fbm(x * 0.0007, z * 0.0007, 5, 5);
        const mdx = (wx - 1900) / 3300, mdz = (wz + 1500) / 2700;
        const mMask = smoothstep(1.0, 0.12, Math.sqrt(mdx * mdx + mdz * mdz));
        const mountain = mMask > 0 ? mMask * (ridged(x * 0.00042, z * 0.00042, 6, 77) * 1350 + 120 * mMask) : 0;
        const detail = 7 * fbm(x * 0.004, z * 0.004, 3, 91);
        return -75 + (hills + mountain + detail + 75) * island;
      }
      case DESERT: {
        const mask = this.islandMask(wx, wz, 7200, 0.55);
        if (mask <= 0) return -75;
        const base = 35 + 55 * fbm(x * 0.0004, z * 0.0004, 4, 401);
        const m = fbm(x * 0.00042 + 10, z * 0.00042 - 7, 4, 400);
        const mesa = smoothstep(0.06, 0.13, m) * 170 + smoothstep(0.26, 0.31, m) * 150 + smoothstep(0.4, 0.44, m) * 90;
        const cn = Math.abs(fbm(wx * 0.00028, wz * 0.00028, 3, 410));
        const canyon = (1 - smoothstep(0.0, 0.065, cn)) * (90 + mesa * 0.9);
        const dune = (Math.sin(x * 0.018 + perlin(x * 0.002, z * 0.002, 7) * 4) * 0.5 + 0.5) * 7 * (1 - smoothstep(0.02, 0.1, m));
        const land = Math.max(base + mesa - canyon + dune, 8);
        return -75 + (land + 75) * mask;
      }
      case ARCTIC: {
        const mask = this.islandMask(wx, wz, 6900);
        if (mask <= 0) return -80;
        const low = 22 + 35 * fbm(x * 0.0008, z * 0.0008, 4, 501);
        const mm = smoothstep(-0.15, 0.3, fbm(x * 0.00022 + 4, z * 0.00022, 3, 502));
        const ridge = mm > 0 ? ridged(x * 0.00048, z * 0.00048, 6, 503) : 0;
        let land = low + mm * (ridge * 1450 + 80);
        const f = Math.abs(fbm(wx * 0.00032 + 2, wz * 0.00032 - 5, 3, 504));
        const fjord = 1 - smoothstep(0.0, 0.085, f);
        land = mixf(land, -55, fjord * smoothstep(0.35, 0.8, mask) * 0.97 + fjord * 0.03);
        return -80 + (land + 80) * mask;
      }
      default: {
        const mask = this.islandMask(wx, wz, 7300, 0.62);
        if (mask <= 0) return -70;
        const rolling = 18 + 28 * fbm(x * 0.0005, z * 0.0005, 4, 601);
        const hills = smoothstep(0.1, 0.5, fbm(x * 0.0003 - 3, z * 0.0003, 3, 602)) * 260;
        const river = 1 - smoothstep(0.0, 0.035, Math.abs(fbm(wx * 0.00022, wz * 0.00022 + 9, 2, 603) + 0.05));
        const land = rolling + hills - river * (rolling + 30);
        return -70 + (land + 70) * mask;
      }
    }
  }

  flattenWeight(x, z, ap) {
    const [al, ac] = ap.local(x, z);
    const dx = Math.max(Math.abs(al) - (ap.length / 2 + 130), 0);
    const dz = Math.max(Math.abs(ac) - (ap.width / 2 + 190), 0);
    return smoothstep(430, 0, Math.sqrt(dx * dx + dz * dz));
  }
  airportWeight(x, z) { let m = 0; for (const ap of this.airports) m = Math.max(m, this.flattenWeight(x, z, ap)); return m; }

  cityWeight(x, z) {
    const c = this.cityCenter;
    if (!c) return 0;
    const d = dist2(c[0], c[1], x, z);
    if (d > this.cityRadius + 900) return 0;
    const warp = 420 * fbm(x * 0.0009 + 5, z * 0.0009 - 2, 3, 610);
    return smoothstep(this.cityRadius + 400, this.cityRadius - 200, d + warp);
  }

  rawHeight(x, z) {
    let h = this.baseHeight(x, z);
    const cw = this.cityWeight(x, z);
    if (cw > 0 && h > -4) h = mixf(h, Math.max(this.cityElevation, Math.min(h, this.cityElevation + 6)), cw * smoothstep(-4, 3, h));
    for (const ap of this.airports) {
      const w = this.flattenWeight(x, z, ap);
      if (w > 0) h = mixf(h, ap.elevation, w);
    }
    return h;
  }

  grid(i, j) {
    const n = this.n;
    return this.heights[Math.min(Math.max(j, 0), n - 1) * n + Math.min(Math.max(i, 0), n - 1)];
  }

  height(x, z) {
    const gx = (x + this.half) / this.cell, gz = (z + this.half) / this.cell;
    if (!(gx >= 0 && gz >= 0 && gx < Terrain.res && gz < Terrain.res)) return -75;
    const i = gx | 0, j = gz | 0, n = this.n, H = this.heights;
    const fx = gx - i, fz = gz - j;
    const h00 = H[j * n + i], h10 = H[j * n + i + 1], h01 = H[(j + 1) * n + i], h11 = H[(j + 1) * n + i + 1];
    if (fx + fz <= 1) return h00 + (h10 - h00) * fx + (h01 - h00) * fz;
    return h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
  }

  gridNormal(i, j) {
    const hl = this.grid(i - 1, j), hr = this.grid(i + 1, j), hd = this.grid(i, j - 1), hu = this.grid(i, j + 1);
    const x = hl - hr, y = 2 * this.cell, z = hd - hu;
    const l = Math.sqrt(x * x + y * y + z * z);
    return [x / l, y / l, z / l];
  }

  normal(x, z) {
    const e = 6;
    const nx = this.height(x - e, z) - this.height(x + e, z), ny = 2 * e, nz = this.height(x, z - e) - this.height(x, z + e);
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    return [nx / l, ny / l, nz / l];
  }

  surface(x, z) {
    for (const ap of this.airports) {
      const [al, ac] = ap.local(x, z);
      if (Math.abs(al) <= ap.length / 2 + 5 && Math.abs(ac) <= ap.width / 2 + 4) return SURF.paved;
      if (Math.abs(al) <= ap.length / 2 - 40 && ac > ap.width / 2 && ac < ap.apronAcross + 45) return SURF.paved;
    }
    return this.height(x, z) < 0 ? SURF.water : SURF.grass;
  }

  /** Ground for the flight model: the sea surface counts as 0. */
  ground(x, z) {
    const s = this.surface(x, z);
    if (s === SURF.water) return [0, s];
    return [Math.max(this.height(x, z), 0), s];
  }

  forest(x, z) { return fbm(x * 0.0011 + 40, z * 0.0011 - 12, 3, 300) + (this.map === ISLAND ? 0.12 : 0); }

  /** Digs a crater and scorches the ground; returns the chunk ids that need rebuilding. */
  crater(cx, cz, r, d, sr) {
    const dirty = new Set();
    const reach = Math.max(r * 1.6, sr);
    const n = this.n, half = this.half, cell = this.cell;
    const i0 = Math.max(Math.floor((cx - reach + half) / cell), 0), i1 = Math.min(Math.floor((cx + reach + half) / cell) + 1, n - 1);
    const j0 = Math.max(Math.floor((cz - reach + half) / cell), 0), j1 = Math.min(Math.floor((cz + reach + half) / cell) + 1, n - 1);
    if (i0 > i1 || j0 > j1) return dirty;
    const per = Terrain.res / Terrain.chunks;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const px = -half + i * cell, pz = -half + j * cell;
        const dist = dist2(px, pz, cx, cz);
        const idx = j * n + i;
        let changed = false;
        if (d > 0 && dist < r) { const t = dist / r; this.heights[idx] -= d * (1 - t * t); changed = true; }
        else if (d > 0 && dist < r * 1.6) { const t = (dist - r) / (r * 0.6); this.heights[idx] += d * 0.18 * Math.sin(t * Math.PI); changed = true; }
        if (dist < sr) { const s = 1 - dist / sr; if (s > this.scorch[idx]) { this.scorch[idx] = s; changed = true; } }
        if (changed) {
          for (const [di, dj] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
            const ci = clamp(Math.floor((i + di) / per), 0, Terrain.chunks - 1), cj = clamp(Math.floor((j + dj) / per), 0, Terrain.chunks - 1);
            dirty.add(cj * Terrain.chunks + ci);
          }
        }
      }
    }
    return dirty;
  }

  color(x, z, h, ny) {
    const slope = 1 - ny;
    const n1 = fbm(x * 0.0025, z * 0.0025, 3, 201);
    const n2 = perlin(x * 0.021, z * 0.021, 202);
    let c;
    if (h < 0) {
      let shallow, deep;
      if (this.map === ARCTIC) { shallow = [0.45, 0.55, 0.58]; deep = [0.03, 0.1, 0.16]; }
      else if (this.map === DESERT) { shallow = [0.75, 0.8, 0.62]; deep = [0.04, 0.2, 0.3]; }
      else { shallow = [0.72, 0.78, 0.62]; deep = [0.06, 0.18, 0.26]; }
      const k = 0.93 + 0.14 * n2;
      c = mix3(shallow, deep, smoothstep(0, 38, -h));
      return [c[0] * k, c[1] * k, c[2] * k];
    }
    if (this.map === ISLAND || this.map === CITY) {
      const sand = [0.86, 0.78, 0.58];
      let g = mix3([0.23, 0.40, 0.12], [0.38, 0.50, 0.18], clamp(n1 * 0.9 + 0.5, 0, 1));
      g = mix3(g, [0.56, 0.52, 0.30], smoothstep(220, 520, h + n2 * 40) * 0.55);
      if (this.map === ISLAND) g = mix3(g, [0.13, 0.26, 0.08], smoothstep(0.0, 0.35, this.forest(x, z)) * 0.6 * (1 - smoothstep(500, 700, h)));
      const aw = this.airportWeight(x, z);
      if (aw > 0.6) g = mix3(g, [0.36, 0.52, 0.2], smoothstep(0.6, 1.0, aw) * 0.7);
      const cw = this.cityWeight(x, z);
      if (cw > 0) g = mix3(g, [0.5 + n2 * 0.04, 0.5 + n2 * 0.04, 0.49 + n2 * 0.04], smoothstep(0.3, 0.9, cw));
      c = mix3(sand, g, smoothstep(2.0, 6.5, h + n2 * 2.5));
      const rock = mix3([0.42, 0.39, 0.35], [0.58, 0.55, 0.50], n2 * 0.5 + 0.5);
      c = mix3(c, rock, smoothstep(0.2, 0.34, slope + n2 * 0.06));
      c = mix3(c, rock, smoothstep(640, 860, h + n1 * 60));
      c = mix3(c, [0.95, 0.96, 0.99], smoothstep(900, 1010, h + n1 * 90) * (1 - smoothstep(0.42, 0.62, slope)));
    } else if (this.map === DESERT) {
      c = mix3([0.88, 0.7, 0.47], [0.8, 0.55, 0.36], clamp(n1 + 0.5, 0, 1));
      c = mix3(c, [0.62, 0.55, 0.38], smoothstep(0.3, 0.6, n2 + 0.3) * 0.35);
      const band = Math.sin(h * 0.12 + n1 * 3) * 0.5 + 0.5;
      let rock = mix3([0.64, 0.3, 0.17], [0.86, 0.66, 0.48], smoothstep(0.55, 0.8, band));
      rock = mix3(rock, [0.48, 0.24, 0.15], smoothstep(0.2, 0.0, band));
      c = mix3(c, rock, smoothstep(0.14, 0.3, slope + n2 * 0.05));
      c = mix3(c, [0.92, 0.84, 0.66], 1 - smoothstep(2, 7, h));
      const aw = this.airportWeight(x, z);
      if (aw > 0.6) c = mix3(c, [0.72, 0.62, 0.42], smoothstep(0.6, 1.0, aw) * 0.5);
    } else {
      c = mix3([0.93, 0.95, 0.99], [0.8, 0.86, 0.95], clamp(n1 + 0.4, 0, 1));
      c = mix3([0.42, 0.4, 0.3], c, smoothstep(18, 45, h + n2 * 10));
      c = mix3(c, [0.28, 0.29, 0.32], smoothstep(0.32, 0.5, slope + n2 * 0.08));
      c = mix3(c, [0.35, 0.33, 0.31], 1 - smoothstep(1.5, 4, h));
      const aw = this.airportWeight(x, z);
      if (aw > 0.6) c = mix3(c, [0.75, 0.78, 0.8], smoothstep(0.6, 1.0, aw) * 0.4);
    }
    const k = 0.93 + 0.14 * n2;
    return [c[0] * k, c[1] * k, c[2] * k];
  }

  /** Colour cache so crater re-meshes don't recompute the noise. */
  ensureColors() {
    if (this.baseColors) return;
    const n = this.n;
    this.baseColors = new Float32Array(n * n * 3);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = -this.half + i * this.cell, z = -this.half + j * this.cell;
        const h = this.heights[j * n + i];
        const nrm = this.gridNormal(i, j);
        const c = this.color(x, z, h, nrm[1]);
        const o = (j * n + i) * 3;
        this.baseColors[o] = c[0]; this.baseColors[o + 1] = c[1]; this.baseColors[o + 2] = c[2];
      }
    }
  }

  buildChunk(ci, cj, material) {
    this.ensureColors();
    const per = Terrain.res / Terrain.chunks, vn = per + 1, n = this.n;
    const pos = new Float32Array(vn * vn * 3), nor = new Int8Array(vn * vn * 3), col = new Uint8Array(vn * vn * 3);
    const burnt = [0.07, 0.06, 0.055];
    let k = 0;
    for (let j = 0; j <= per; j++) {
      for (let i = 0; i <= per; i++) {
        const gi = ci * per + i, gj = cj * per + j;
        const x = -this.half + gi * this.cell, z = -this.half + gj * this.cell;
        const h = this.grid(gi, gj);
        const nm = this.gridNormal(gi, gj);
        const gidx = Math.min(gj, n - 1) * n + Math.min(gi, n - 1);
        let c0 = this.baseColors[gidx * 3], c1 = this.baseColors[gidx * 3 + 1], c2 = this.baseColors[gidx * 3 + 2];
        const s = this.scorch[gidx];
        if (s > 0 && h > -2) {
          const t = Math.min(1, s * 1.6);
          c0 = mixf(c0, burnt[0], t); c1 = mixf(c1, burnt[1], t); c2 = mixf(c2, burnt[2], t);
        }
        pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
        nor[k * 3] = Math.round(nm[0] * 127); nor[k * 3 + 1] = Math.round(nm[1] * 127); nor[k * 3 + 2] = Math.round(nm[2] * 127);
        col[k * 3] = Math.round(clamp(c0, 0, 1) * 255); col[k * 3 + 1] = Math.round(clamp(c1, 0, 1) * 255); col[k * 3 + 2] = Math.round(clamp(c2, 0, 1) * 255);
        k++;
      }
    }
    const idx = new Uint16Array(per * per * 6);
    let q = 0;
    for (let j = 0; j < per; j++) {
      for (let i = 0; i < per; i++) {
        const v00 = j * vn + i, v10 = v00 + 1, v01 = (j + 1) * vn + i, v11 = v01 + 1;
        idx[q++] = v00; idx[q++] = v01; idx[q++] = v10; idx[q++] = v10; idx[q++] = v01; idx[q++] = v11;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  /** Top-down colour map for the HUD minimap (north up), as a canvas. */
  mapImage(size) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(size, size);
    const L = [-0.6, 0.7, -0.4], ll = Math.hypot(...L);
    const toS = (v) => Math.round(clamp(v, 0, 1) * 255);   // the original writes these straight into an sRGB image
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const x = -this.half + ((px + 0.5) / size) * Terrain.size;
        const z = -this.half + ((py + 0.5) / size) * Terrain.size;
        const h = this.height(x, z);
        let c, a;
        if (h < 0) {
          const t = smoothstep(0, 40, -h);
          c = mix3([0.35, 0.65, 0.75], [0.06, 0.2, 0.35], t); a = 0.85;
        } else {
          const nm = this.normal(x, z);
          c = this.color(x, z, h, nm[1]);
          const light = clamp(((nm[0] * L[0] + nm[1] * L[1] + nm[2] * L[2]) / ll) * 1.2, 0.35, 1.25);
          c = [c[0] * light, c[1] * light, c[2] * light];
          if (this.surface(x, z) === SURF.paved) c = [0.15, 0.15, 0.17];
          a = 0.92;
        }
        const o = (py * size + px) * 4;
        img.data[o] = toS(c[0]); img.data[o + 1] = toS(c[1]); img.data[o + 2] = toS(c[2]); img.data[o + 3] = Math.round(a * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  }
}
