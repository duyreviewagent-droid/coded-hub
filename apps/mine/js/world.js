// Mine a Mountain — the mountain itself.
// The rock is a 3D density field (0.5 m voxels, solid > 0) meshed with "surface nets" into smooth chunks,
// so any spot can be dug away. Each voxel also remembers its rock type (strata), and deposits of ore, gems
// and fossils are hidden inside the rock — visible only once the rock around them is gone.
import * as THREE from 'three';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { ITEMS, ITEM, ROCKS, RELICS } from './items.js';

export const VS = 0.5;
export const NX = 144, NY = 112, NZ = 144;
export const X0 = -36, Y0 = -16, Z0 = -36;
export const BEDROCK_Y = -14;
const CH = 16;
const CX = Math.ceil(NX / CH), CY = Math.ceil(NY / CH), CZ = Math.ceil(NZ / CH);
const I = (i, j, k) => (j * NZ + k) * NX + i;

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// cheap hash noise for wall roughness
function hash3(x, y, z) { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

export class World {
  constructor(seed = 1, level = 0) {
    this.seed = seed; this.level = level;
    this.R = rng(seed * 7919 + 13);
    this.sn = new SimplexNoise({ random: rng(seed) });
    this.dens = new Float32Array(NX * NY * NZ);
    this.mat = new Uint8Array(NX * NY * NZ);
    this.H = new Float32Array(NX * NZ);          // original surface height per column
    this.group = new THREE.Group();
    this.chunks = new Map();
    this.dirty = new Set();
    this.deposits = [];
    this.relics = [];
    this.carves = [];                              // every dig, for the save file
    this.geodes = [];
  }

  // ------------------------------------------------------------ shape
  height(x, z) {
    const n = this.sn;
    // warp the domain so the mountain isn't a perfect cone
    const wx = x + n.noise(x * 0.025, z * 0.025 + 7) * 7, wz = z + n.noise(x * 0.025 + 3, z * 0.025) * 7;
    const r = Math.hypot(wx * 1.0, wz * 1.12);
    let m = Math.max(0, 1 - r / 33);
    m = m * m * (3 - 2 * m);
    // ridges (sharp crests that run down from the summit)
    let ridge = 0, amp = 1, f = 0.045;
    for (let o = 0; o < 4; o++) { ridge += (1 - Math.abs(n.noise(wx * f + 11, wz * f - 4))) ** 2 * amp; amp *= 0.5; f *= 2.1; }
    ridge /= 1.875;
    let h = 33 * Math.pow(m, 1.05) * (0.6 + 0.5 * ridge);
    h += 4 * Math.max(0, n.noise(x * 0.03 - 9, z * 0.03 + 2)) * m;   // a second shoulder peak
    h += 2.2 * m * n.noise(x * 0.12, z * 0.12);                      // rocky bumps on the slopes
    // valley floor: gentle hummocks, flat near the edges so the far land lines up
    const edge = sstep(36, 28, Math.max(Math.abs(x), Math.abs(z)));
    h += (0.9 * n.noise(x * 0.05 + 40, z * 0.05) + 0.4) * edge;
    // a flat-ish pad for the camp
    const cd = Math.hypot(x - CAMP.x, z - CAMP.z);
    h = h * sstep(4, 10, cd) + 0.35 * (1 - sstep(4, 10, cd));
    return h * edge;
  }

  rockAt(x, y, z, depth) {
    if (y < BEDROCK_Y) return 7;
    if (depth < 0.9 + 0.5 * this.sn.noise(x * 0.2, z * 0.2) && y < 26) return 1;
    // wavy strata: tilt and wobble the layer boundaries
    const yy = y + 2.2 * this.sn.noise(x * 0.04, z * 0.04) + x * 0.04;
    if (yy > 19) return 2;
    if (yy > 6) return 3;
    if (yy > -4) return 4;
    if (yy > -10) return 5;
    return 6;
  }

  generate() {
    const sn = this.sn, R = this.R;
    for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) this.H[k * NX + i] = this.height(X0 + i * VS, Z0 + k * VS);
    for (let j = 0; j < NY; j++) {
      const y = Y0 + j * VS;
      for (let k = 0; k < NZ; k++) {
        const z = Z0 + k * VS;
        for (let i = 0; i < NX; i++) {
          const x = X0 + i * VS, h = this.H[k * NX + i];
          let d = h - y;
          if (d > -2.5 && d < 3 && h > 1.5) d += (0.45 * sn.noise3d(x * 0.32, y * 0.32, z * 0.32) + 0.2 * sn.noise3d(x * 0.8, y * 0.8, z * 0.8)) * Math.min(1, h / 8) * (1 - Math.min(1, Math.max(0, (y - 26) / 6)));   // craggy surface
          const id = I(i, j, k);
          this.dens[id] = Math.max(-3, Math.min(3, d));
          this.mat[id] = this.rockAt(x, y, z, h - y);
          if (i < 2 || k < 2 || i > NX - 3 || k > NZ - 3 || j < 1) { if (this.dens[id] < 0 && j < 1) this.dens[id] = 1; }
        }
      }
    }
    // hidden geodes: hollow pockets lined with crystals
    const nGeo = 4 + this.level;
    for (let g = 0; g < nGeo * 6 && this.geodes.length < nGeo; g++) {
      const x = (R() - 0.5) * 44, z = (R() - 0.5) * 44, y = BEDROCK_Y + 4 + R() * 14;
      if (this.H[this.colIndex(x, z)] - y < 5) continue;
      const r = 1.4 + R() * 1.0;
      this.geodes.push({ x, y, z, r });
      this.carveRaw(new THREE.Vector3(x, y, z), r, 0.25);
    }
    this.placeDeposits();
    this.placeRelics();
  }
  colIndex(x, z) {
    const i = Math.max(0, Math.min(NX - 1, Math.round((x - X0) / VS))), k = Math.max(0, Math.min(NZ - 1, Math.round((z - Z0) / VS)));
    return k * NX + i;
  }
  surfaceH(x, z) { return this.H[this.colIndex(x, z)]; }

  placeDeposits() {
    const R = this.R;
    const total = 4200 + this.level * 400;
    let tries = 0;
    const pick = y => {
      let sum = 0; const ws = ITEMS.map(it => { const w = it.w(y); sum += w; return w; });
      let r = R() * sum;
      for (let i = 0; i < ws.length; i++) { r -= ws[i]; if (r <= 0) return ITEMS[i]; }
      return ITEMS[0];
    };
    while (this.deposits.length < total && tries++ < total * 20) {
      const x = (R() - 0.5) * 66, z = (R() - 0.5) * 66;
      const h = this.surfaceH(x, z);
      const y = BEDROCK_Y + 0.8 + R() * (h - BEDROCK_Y - 0.8);
      const depth = h - y;
      if (depth < 0.8) continue;
      if (this.sample(x, y, z) < 0.3) continue;
      this.addDeposit(pick(y), x, y, z);
    }
    // geode linings
    for (const g of this.geodes) {
      const n = 8 + Math.floor(R() * 6);
      for (let i = 0; i < n; i++) {
        const v = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize();
        const it = R() < 0.55 ? ITEM.amethyst : (R() < 0.8 ? ITEM.quartz : (g.y < -6 ? ITEM.sapphire : ITEM.topaz));
        this.addDeposit(it, g.x + v.x * (g.r + 0.05), g.y + v.y * (g.r + 0.05), g.z + v.z * (g.r + 0.05), v.clone().negate(), true);
      }
    }
    // outcrops on the surface ("somewhere on the mountain"): mostly common, a few shiny veins high up
    for (let n = 0, t = 0; n < 34 && t < 3000; t++) {
      const x = (R() - 0.5) * 58, z = (R() - 0.5) * 58;
      const p = this.surfacePoint(x, z); if (!p) continue;
      if (p.y < 1.5) continue;
      const it = p.y > 22 && R() < 0.35 ? ITEM.gold : p.y > 14 && R() < 0.4 ? ITEM.silver : R() < 0.5 ? ITEM.quartz : (R() < 0.5 ? ITEM.copper : ITEM.iron);
      this.addDeposit(it, p.x, p.y - 0.15, p.z, p.n, false, true);
      n++;
    }
    // a meteorite impact somewhere on the slopes, half buried
    for (let t = 0; t < 200; t++) {
      const x = (R() - 0.5) * 50, z = (R() - 0.5) * 50;
      const p = this.surfacePoint(x, z); if (!p || p.y < 6) continue;
      this.addDeposit(ITEM.meteorite, p.x, p.y - 0.3, p.z, p.n, false, true);
      break;
    }
  }
  addDeposit(it, x, y, z, dir = null, geode = false, surface = false) {
    const R = this.R;
    const d = { id: this.deposits.length, item: it, pos: new THREE.Vector3(x, y, z), taken: false, pieces: [], geode, surface,
      qty: it.qty[0] + Math.floor(R() * (it.qty[1] - it.qty[0] + 1)) };
    const n = it.kind === 'crystal' ? 3 + Math.floor(R() * 4) : it.kind === 'lump' ? 3 + Math.floor(R() * 3) : it.kind === 'nugget' ? 2 + Math.floor(R() * 2) : 1;
    const base = dir || new THREE.Vector3(R() - 0.5, R() - 0.3, R() - 0.5).normalize();
    for (let p = 0; p < n; p++) {
      const off = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(it.kind === 'lump' ? 0.5 : 0.28);
      if (geode || surface) off.addScaledVector(base, -off.dot(base));
      const up = base.clone().add(new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(0.9)).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), R() * 6.28));
      const s = (it.kind === 'crystal' ? 0.6 + R() * 0.7 : 0.7 + R() * 0.5) * (geode ? 1.25 : 1) * (it.kind === 'meteor' ? 2.2 : 1);
      d.pieces.push({ pos: d.pos.clone().add(off), q, s, inst: -1 });
    }
    this.deposits.push(d);
  }
  surfacePoint(x, z) {
    let y = this.surfaceH(x, z) + 3;
    for (let s = 0; s < 80; s++, y -= 0.1) {
      if (this.sample(x, y, z) > 0) {
        const n = this.grad(x, y, z).negate().normalize();
        if (n.y < 0.45) return null;
        return { x, y, z, n };
      }
    }
    return null;
  }
  placeRelics() {
    const R = this.R;
    const list = [...RELICS.filter(r => r.id !== 'chest'), ...RELICS.filter(r => r.id !== 'chest')];
    if (R() < 0.7 + this.level * 0.1) list.push(RELICS.find(r => r.id === 'chest'));
    for (const r of list) {
      for (let t = 0; t < 400; t++) {
        const x = (R() - 0.5) * 60, z = (R() - 0.5) * 60;
        if (Math.hypot(x - CAMP.x, z - CAMP.z) < 9) continue;
        const p = this.surfacePoint(x, z); if (!p) continue;
        if (r.id === 'chest' && p.y < 10) continue;
        this.relics.push({ id: this.relics.length, relic: r, pos: new THREE.Vector3(p.x, p.y, p.z), n: p.n, taken: false, rot: R() * 6.28 });
        break;
      }
    }
  }

  // ------------------------------------------------------------ queries
  sample(x, y, z) {
    let fx = (x - X0) / VS, fy = (y - Y0) / VS, fz = (z - Z0) / VS;
    if (fx < 0 || fy < 0 || fz < 0 || fx >= NX - 1 || fy >= NY - 1 || fz >= NZ - 1) return fy < 0 ? 3 : (fy >= NY - 1 ? -3 : 3);
    const i = fx | 0, j = fy | 0, k = fz | 0, u = fx - i, v = fy - j, w = fz - k, D = this.dens;
    const a = I(i, j, k), sx = 1, sy = NX * NZ, sz = NX;
    const c00 = D[a] + (D[a + sx] - D[a]) * u, c10 = D[a + sy] + (D[a + sy + sx] - D[a + sy]) * u;
    const c01 = D[a + sz] + (D[a + sz + sx] - D[a + sz]) * u, c11 = D[a + sy + sz] + (D[a + sy + sz + sx] - D[a + sy + sz]) * u;
    const c0 = c00 + (c10 - c00) * v, c1 = c01 + (c11 - c01) * v;
    return c0 + (c1 - c0) * w;
  }
  grad(x, y, z, out = new THREE.Vector3()) {
    const e = 0.25;
    return out.set(this.sample(x + e, y, z) - this.sample(x - e, y, z), this.sample(x, y + e, z) - this.sample(x, y - e, z), this.sample(x, y, z + e) - this.sample(x, y, z - e));
  }
  rockIdAt(x, y, z) {
    const i = Math.max(0, Math.min(NX - 1, Math.round((x - X0) / VS))), j = Math.max(0, Math.min(NY - 1, Math.round((y - Y0) / VS))), k = Math.max(0, Math.min(NZ - 1, Math.round((z - Z0) / VS)));
    return this.mat[I(i, j, k)];
  }
  // the floor under a point: highest solid surface at or below y + up (or null if a long drop)
  ground(x, z, y, up = 0.7, down = 8) {
    let yy = y + up;
    if (this.sample(x, yy, z) > 0) return null;   // wall
    for (let s = 0; s < down / 0.1; s++) {
      yy -= 0.1;
      const d = this.sample(x, yy, z);
      if (d > 0) {
        const d0 = this.sample(x, yy + 0.1, z);
        return yy + 0.1 * (d / (d - d0));
      }
    }
    return null;
  }
  inBounds(x, z, m = 2.5) { return Math.abs(x) < -X0 - m && Math.abs(z) < -Z0 - m; }

  // ------------------------------------------------------------ digging
  // remove a ball of rock. returns { vol, pay, hard } for the rock actually removed
  carveRaw(c, r, rough = 0.12) {
    const i0 = Math.max(2, Math.floor((c.x - r - 1 - X0) / VS)), i1 = Math.min(NX - 3, Math.ceil((c.x + r + 1 - X0) / VS));
    const j0 = Math.max(1, Math.floor((c.y - r - 1 - Y0) / VS)), j1 = Math.min(NY - 1, Math.ceil((c.y + r + 1 - Y0) / VS));
    const k0 = Math.max(2, Math.floor((c.z - r - 1 - Z0) / VS)), k1 = Math.min(NZ - 3, Math.ceil((c.z + r + 1 - Z0) / VS));
    let vol = 0, pay = 0;
    for (let j = j0; j <= j1; j++) {
      const y = Y0 + j * VS; if (y < BEDROCK_Y) continue;
      for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
        const x = X0 + i * VS, z = Z0 + k * VS;
        const dist = Math.hypot(x - c.x, y - c.y, z - c.z);
        if (dist > r + 1.2) continue;
        const rr = r + (hash3(i, j, k) - 0.5) * 2 * rough;
        const id = I(i, j, k), old = this.dens[id], nd = Math.min(old, dist - rr);
        if (nd < old) {
          if (old > 0 && nd <= 0) { vol += VS * VS * VS; pay += ROCKS[this.mat[id]].pay; }
          this.dens[id] = nd;
        }
      }
    }
    if (vol > 0 || true) this.markDirty(i0 - 1, j0 - 1, k0 - 1, i1 + 1, j1 + 1, k1 + 1);
    return { vol, pay };
  }
  carve(c, r, save = true) {
    if (save) this.carves.push([+c.x.toFixed(2), +c.y.toFixed(2), +c.z.toFixed(2), +r.toFixed(2)]);
    return this.carveRaw(c, r);
  }
  markDirty(i0, j0, k0, i1, j1, k1) {
    for (let cz = Math.max(0, Math.floor(k0 / CH)); cz <= Math.min(CZ - 1, Math.floor(k1 / CH)); cz++)
      for (let cy = Math.max(0, Math.floor(j0 / CH)); cy <= Math.min(CY - 1, Math.floor(j1 / CH)); cy++)
        for (let cx = Math.max(0, Math.floor(i0 / CH)); cx <= Math.min(CX - 1, Math.floor(i1 / CH)); cx++)
          this.dirty.add(cx + CX * (cy + CY * cz));
  }
  hardnessAt(c) { return ROCKS[this.rockIdAt(c.x, c.y, c.z)]?.hard ?? 1; }

  // ------------------------------------------------------------ meshing (surface nets)
  buildAll() {
    for (let cz = 0; cz < CZ; cz++) for (let cy = 0; cy < CY; cy++) for (let cx = 0; cx < CX; cx++) this.dirty.add(cx + CX * (cy + CY * cz));
    this.flush(1e9);
  }
  flush(max = 12) {
    let n = 0;
    for (const key of this.dirty) {
      this.dirty.delete(key);
      const cx = key % CX, cy = Math.floor(key / CX) % CY, cz = Math.floor(key / (CX * CY));
      this.buildChunk(cx, cy, cz, key);
      if (++n >= max) break;
    }
    return n;
  }
  buildChunk(cx, cy, cz, key) {
    const D = this.dens, M = this.mat;
    const gi0 = cx * CH, gj0 = cy * CH, gk0 = cz * CH;
    const gi1 = Math.min(NX, gi0 + CH), gj1 = Math.min(NY, gj0 + CH), gk1 = Math.min(NZ, gk0 + CH);
    // cells we need: [g0-1, g1-1] clamped to [0, N-2]
    const ci0 = Math.max(0, gi0 - 1), cj0 = Math.max(0, gj0 - 1), ck0 = Math.max(0, gk0 - 1);
    const ci1 = Math.min(NX - 2, gi1 - 1), cj1 = Math.min(NY - 2, gj1 - 1), ck1 = Math.min(NZ - 2, gk1 - 1);
    const W = ci1 - ci0 + 1, Hh = cj1 - cj0 + 1, Dd = ck1 - ck0 + 1;
    const vIndex = new Int32Array(Math.max(1, W * Hh * Dd)).fill(-1);
    const pos = [], nrm = [], col = [], ao = [];
    const sy = NX * NZ, sz = NX;
    const g = new THREE.Vector3();
    let any = false;
    for (let j = cj0; j <= cj1; j++) for (let k = ck0; k <= ck1; k++) for (let i = ci0; i <= ci1; i++) {
      const a = I(i, j, k);
      const c = [D[a], D[a + 1], D[a + sz], D[a + sz + 1], D[a + sy], D[a + sy + 1], D[a + sy + sz], D[a + sy + sz + 1]];
      let mask = 0;
      for (let q = 0; q < 8; q++) if (c[q] > 0) mask |= 1 << q;
      if (mask === 0 || mask === 255) continue;
      any = true;
      // average of edge crossings (corner q bits: x=1, z=2, y=4)
      let px = 0, py = 0, pz = 0, cnt = 0;
      for (const [q0, q1] of EDGES) {
        const a0 = c[q0], a1 = c[q1];
        if ((a0 > 0) === (a1 > 0)) continue;
        const t = a0 / (a0 - a1);
        px += (q0 & 1) + ((q1 & 1) - (q0 & 1)) * t;
        pz += ((q0 >> 1) & 1) + (((q1 >> 1) & 1) - ((q0 >> 1) & 1)) * t;
        py += ((q0 >> 2) & 1) + (((q1 >> 2) & 1) - ((q0 >> 2) & 1)) * t;
        cnt++;
      }
      px /= cnt; py /= cnt; pz /= cnt;
      const wx = X0 + (i + px) * VS, wy = Y0 + (j + py) * VS, wz = Z0 + (k + pz) * VS;
      // smooth normal from the trilinear gradient
      const u = px, v = py, w = pz;
      const gx = ((c[1] - c[0]) * (1 - v) * (1 - w) + (c[3] - c[2]) * (1 - v) * w + (c[5] - c[4]) * v * (1 - w) + (c[7] - c[6]) * v * w);
      const gy = ((c[4] - c[0]) * (1 - u) * (1 - w) + (c[5] - c[1]) * u * (1 - w) + (c[6] - c[2]) * (1 - u) * w + (c[7] - c[3]) * u * w);
      const gz = ((c[2] - c[0]) * (1 - u) * (1 - v) + (c[3] - c[1]) * u * (1 - v) + (c[6] - c[4]) * (1 - u) * v + (c[7] - c[5]) * u * v);
      g.set(-gx, -gy, -gz).normalize();
      // rock type: the most solid corner
      let best = -1e9, bq = 0;
      for (let q = 0; q < 8; q++) if (c[q] > best) { best = c[q]; bq = q; }
      const mid = M[a + (bq & 1) + ((bq >> 1) & 1) * sz + ((bq >> 2) & 1) * sy];
      const rk = ROCKS[mid] || ROCKS[2];
      // strata tint: subtle bands
      const band = 0.9 + 0.12 * Math.sin(wy * 2.3 + this.sn.noise(wx * 0.1, wz * 0.1) * 2.0) + 0.06 * this.sn.noise(wx * 0.3, wz * 0.3 + wy * 0.3);
      const depth = this.H[k * NX + i] - wy;
      // surface (original mountain skin) vs freshly cut rock
      const surf = depth < 0.9 ? 1 : 0;
      // occlusion: how buried is this spot (sky light) and how tucked-in (local)
      let sky = 0, lc = 0;
      for (const [dx, dy, dz] of SKYDIRS) {
        let open = 1;
        for (let s = 1; s <= 5; s++) {
          const L = s * s * 0.55;
          if (this.sample(wx + g.x * 0.4 + dx * L, wy + g.y * 0.4 + dy * L, wz + g.z * 0.4 + dz * L) > 0) { open = 0; break; }
        }
        sky += open;
      }
      sky /= SKYDIRS.length;
      for (const L of [0.5, 1.0]) for (const [dx, dy, dz] of LOCDIRS) lc += this.sample(wx + (g.x + dx) * L, wy + (g.y + dy) * L, wz + (g.z + dz) * L) > 0 ? 1 : 0;
      const local = 1 - lc / (LOCDIRS.length * 2) * 0.85;
      vIndex[(i - ci0) + W * ((k - ck0) + Dd * (j - cj0))] = pos.length / 3;
      pos.push(wx, wy, wz); nrm.push(g.x, g.y, g.z);
      col.push(rk.color[0] * band, rk.color[1] * band, rk.color[2] * band);
      ao.push(local, sky, surf, mid);
    }
    let old = this.chunks.get(key);
    if (!any) { if (old) { this.group.remove(old); old.geometry.dispose(); this.chunks.delete(key); } return; }
    const idx = [];
    const vi = (i, j, k) => (i < ci0 || j < cj0 || k < ck0 || i > ci1 || j > cj1 || k > ck1) ? -1 : vIndex[(i - ci0) + W * ((k - ck0) + Dd * (j - cj0))];
    const P = pos, tri = (a, b, c, d, flip) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      if (flip) { const t = b; b = d; d = t; }
      // split along the shorter diagonal
      const dac = (P[a * 3] - P[c * 3]) ** 2 + (P[a * 3 + 1] - P[c * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[c * 3 + 2]) ** 2;
      const dbd = (P[b * 3] - P[d * 3]) ** 2 + (P[b * 3 + 1] - P[d * 3 + 1]) ** 2 + (P[b * 3 + 2] - P[d * 3 + 2]) ** 2;
      if (dac < dbd) idx.push(a, b, c, a, c, d); else idx.push(a, b, d, b, c, d);
    };
    for (let j = gj0; j < gj1; j++) for (let k = gk0; k < gk1; k++) for (let i = gi0; i < gi1; i++) {
      const a = I(i, j, k), s0 = D[a] > 0;
      // edge along +x: cells (i, j-1..j, k-1..k)
      if (i < NX - 1 && j > 0 && k > 0 && j < NY - 1 && k < NZ - 1 && s0 !== (D[a + 1] > 0))
        tri(vi(i, j - 1, k - 1), vi(i, j, k - 1), vi(i, j, k), vi(i, j - 1, k), !s0);
      // edge along +y: cells (i-1..i, j, k-1..k)
      if (j < NY - 1 && i > 0 && k > 0 && i < NX - 1 && k < NZ - 1 && s0 !== (D[a + sy] > 0))
        tri(vi(i - 1, j, k - 1), vi(i - 1, j, k), vi(i, j, k), vi(i, j, k - 1), !s0);
      // edge along +z: cells (i-1..i, j-1..j, k)
      if (k < NZ - 1 && i > 0 && j > 0 && i < NX - 1 && j < NY - 1 && s0 !== (D[a + sz] > 0))
        tri(vi(i - 1, j - 1, k), vi(i, j - 1, k), vi(i, j, k), vi(i - 1, j, k), !s0);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('aInfo', new THREE.Float32BufferAttribute(ao, 4));
    geo.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    if (old) { old.geometry.dispose(); old.geometry = geo; }
    else {
      old = new THREE.Mesh(geo, this.material);
      old.castShadow = true; old.receiveShadow = true;
      old.userData.terrain = true;
      this.chunks.set(key, old); this.group.add(old);
    }
  }
}
// cube corner pairs (bit 0 = +x, bit 1 = +z, bit 2 = +y)
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
const SKYDIRS = [[0, 1, 0], [0.6, 0.8, 0], [-0.6, 0.8, 0], [0, 0.8, 0.6], [0, 0.8, -0.6]];
const LOCDIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

export const CAMP = { x: 9, z: 27 };
