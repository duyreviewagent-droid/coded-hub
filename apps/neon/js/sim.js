// Shared movement + sight + path finding. Pure maths, no three.js: the server, solo mode and the tests all use it.
import { MAPS } from './maps.js';

export const R = 0.34;                 // player radius
export const EYE = 1.62, EYE_CROUCH = 0.92;
export const SPEED = { walk: 4.0, run: 6.4, crouch: 1.9, seekWalk: 4.3, seekRun: 6.9 };
export const TAG_RANGE = 1.75;
export const CELL = 0.5;

const cache = new Map();
export function world(id) {
  if (cache.has(id)) return cache.get(id);
  const m = MAPS[id];
  const nx = Math.ceil(m.W / CELL), nz = Math.ceil(m.D / CELL);
  const block = new Uint8Array(nx * nz);
  const pad = R + 0.08;
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
    const x = -m.W / 2 + (i + 0.5) * CELL, z = -m.D / 2 + (k + 0.5) * CELL;
    for (const b of m.boxes) if (Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad) { block[i + k * nx] = 1; break; }
  }
  const w = { m, nx, nz, block, hides: [] };
  w.cellOf = (x, z) => [Math.max(0, Math.min(nx - 1, Math.floor((x + m.W / 2) / CELL))), Math.max(0, Math.min(nz - 1, Math.floor((z + m.D / 2) / CELL)))];
  w.centre = (i, k) => [-m.W / 2 + (i + 0.5) * CELL, -m.D / 2 + (k + 0.5) * CELL];
  w.free = (i, k) => i >= 0 && k >= 0 && i < nx && k < nz && !block[i + k * nx];
  // hiding spots: free cells hugging cover on two or more sides. "quality" counts how much of the circle around
  // is blocked, and "low" spots are behind something you have to crouch behind.
  for (let i = 1; i < nx - 1; i += 2) for (let k = 1; k < nz - 1; k += 2) {
    if (!w.free(i, k)) continue;
    const [x, z] = w.centre(i, k);
    let hits = 0, low = 0;
    for (let a = 0; a < 16; a++) {
      const dx = Math.cos(a / 16 * Math.PI * 2), dz = Math.sin(a / 16 * Math.PI * 2);
      for (let s = 0.6; s <= 2.2; s += 0.4) { const b = boxAt(m, x + dx * s, z + dz * s); if (b) { hits++; if (b.h < 1.6) low++; break; } }
    }
    if (hits >= 6) w.hides.push({ x, z, q: hits / 16, crouch: low >= hits / 2 });
  }
  cache.set(id, w);
  return w;
}
export function boxAt(m, x, z) { for (const b of m.boxes) if (Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2) return b; return null; }

// slide a circle out of every box it overlaps
export function collide(m, p) {
  for (let it = 0; it < 3; it++) {
    let moved = false;
    for (const b of m.boxes) {
      const hx = b.w / 2, hz = b.d / 2;
      const cx = Math.max(b.x - hx, Math.min(b.x + hx, p.x)), cz = Math.max(b.z - hz, Math.min(b.z + hz, p.z));
      let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
      if (d2 >= R * R) continue;
      if (d2 < 1e-8) {           // centre inside the box: push out the shortest way
        const ox = hx - Math.abs(p.x - b.x), oz = hz - Math.abs(p.z - b.z);
        if (ox < oz) p.x = b.x + Math.sign(p.x - b.x || 1) * (hx + R); else p.z = b.z + Math.sign(p.z - b.z || 1) * (hz + R);
      } else { const d = Math.sqrt(d2); p.x = cx + dx / d * R; p.z = cz + dz / d * R; }
      moved = true;
    }
    if (!moved) break;
  }
  p.x = Math.max(-m.W / 2 + R, Math.min(m.W / 2 - R, p.x));
  p.z = Math.max(-m.D / 2 + R, Math.min(m.D / 2 - R, p.z));
}

// can an eye at (ax,az,ah) see a point at (bx,bz,bh)? Boxes block along the segment if they are taller than the ray there.
export function sees(m, ax, az, ah, bx, bz, bh) {
  const dx = bx - ax, dz = bz - az;
  for (const b of m.boxes) {
    const hx = b.w / 2, hz = b.d / 2;
    let t0 = 0, t1 = 1;
    if (Math.abs(dx) < 1e-9) { if (Math.abs(ax - b.x) > hx) continue; }
    else { let u = (b.x - hx - ax) / dx, v = (b.x + hx - ax) / dx; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) continue; }
    if (Math.abs(dz) < 1e-9) { if (Math.abs(az - b.z) > hz) continue; }
    else { let u = (b.z - hz - az) / dz, v = (b.z + hz - az) / dz; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) continue; }
    if (t1 - t0 < 1e-4 || t0 >= 0.999 || t1 <= 0.001) continue;
    const y = ah + (bh - ah) * Math.min(t0 + 0.0001, 1), y2 = ah + (bh - ah) * t1;
    if (Math.min(y, y2) < b.h) return false;
  }
  return true;
}

// A* over the half-metre grid, 8-way with no corner cutting. Returns a list of [x,z] waypoints (smoothed).
export function path(w, ax, az, bx, bz, limit = 9000) {
  const [si, sk] = w.cellOf(ax, az); let [ti, tk] = w.cellOf(bx, bz);
  if (!w.free(ti, tk)) { const n = nearestFree(w, ti, tk); if (!n) return null; [ti, tk] = n; }
  const N = w.nx * w.nz, start = si + sk * w.nx, goal = ti + tk * w.nx;
  const g = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
  const heap = [[0, start]]; g[start] = 0;
  const h = (i, k) => { const dx = Math.abs(i - ti), dz = Math.abs(k - tk); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
  let n = 0;
  while (heap.length && n++ < limit) {
    const [, c] = hpop(heap);
    if (closed[c]) continue; closed[c] = 1;
    if (c === goal) break;
    const ci = c % w.nx, ck = (c / w.nx) | 0;
    for (let di = -1; di <= 1; di++) for (let dk = -1; dk <= 1; dk++) {
      if (!di && !dk) continue;
      const ni = ci + di, nk = ck + dk;
      if (!w.free(ni, nk) && (ni + nk * w.nx) !== start) continue;
      if (di && dk && (!w.free(ci + di, ck) || !w.free(ci, ck + dk))) continue;
      const ni2 = ni + nk * w.nx, ng = g[c] + (di && dk ? 1.414 : 1);
      if (ng < g[ni2]) { g[ni2] = ng; from[ni2] = c; hpush(heap, [ng + h(ni, nk), ni2]); }
    }
  }
  if (from[goal] < 0 && goal !== start) return null;
  const cells = []; for (let c = goal; c !== -1 && c !== start; c = from[c]) cells.push(c);
  cells.reverse();
  const pts = cells.map(c => w.centre(c % w.nx, (c / w.nx) | 0));
  // string-pull: drop waypoints we can walk straight past
  const out = []; let cur = [ax, az], i = 0;
  while (i < pts.length) {
    let j = pts.length - 1;
    while (j > i && !clear(w, cur[0], cur[1], pts[j][0], pts[j][1])) j--;
    out.push(pts[j]); cur = pts[j]; i = j + 1;
  }
  return out;
}
export function clear(w, ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / (CELL * 0.5));
  for (let s = 1; s <= n; s++) { const [i, k] = w.cellOf(ax + (bx - ax) * s / n, az + (bz - az) * s / n); if (!w.free(i, k)) return false; }
  return true;
}
function nearestFree(w, i, k) { for (let r = 1; r < 8; r++) for (let di = -r; di <= r; di++) for (let dk = -r; dk <= r; dk++) if (w.free(i + di, k + dk)) return [i + di, k + dk]; return null; }
function hpush(h, v) { h.push(v); let i = h.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } }
function hpop(h) { const top = h[0], last = h.pop(); if (h.length) { h[0] = last; let i = 0; for (; ;) { const l = 2 * i + 1, r = l + 1; let s = i; if (l < h.length && h[l][0] < h[s][0]) s = l; if (r < h.length && h[r][0] < h[s][0]) s = r; if (s === i) break; [h[s], h[i]] = [h[i], h[s]]; i = s; } } return top; }

// one step of player movement from an input {f, s, run, crouch} (forward/strafe in -1..1), shared by client and CPUs
export function move(m, p, inp, dt, seeker) {
  const crouch = !!inp.crouch && !seeker;
  let run = !!inp.run && !crouch && p.stam > 0.05;
  let f = inp.f || 0, s = inp.s || 0; const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; }
  const moving = l > 0.05;
  if (!moving) run = false;
  const sp = crouch ? SPEED.crouch : run ? (seeker ? SPEED.seekRun : SPEED.run) : (seeker ? SPEED.seekWalk : SPEED.walk);
  const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
  // yaw 0 looks toward -z
  const vx = (-sy * f + cy * s) * sp, vz = (-cy * f - sy * s) * sp;
  const k = 1 - Math.exp(-dt * 14);
  p.vx += (vx - p.vx) * k; p.vz += (vz - p.vz) * k;
  p.x += p.vx * dt; p.z += p.vz * dt;
  collide(m, p);
  p.crouch = crouch;
  p.run = run;
  p.stam = Math.max(0, Math.min(1, p.stam + (run ? -dt / 4.5 : dt / 6)));
}
