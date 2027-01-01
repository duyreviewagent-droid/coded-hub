// Shared level helpers: walls with openings (mesh + collider), kill tests, landing predictions.
import * as THREE from 'three';
import { box } from '../build.js';

export const G = 9.8;
export const fallTime = h => Math.sqrt(2 * Math.max(0, h) / G);

/** axis-aligned wall from (x0,z0) to (x1,z1) (one of them equal), with openings
 *  holes: [{a, b, y0, y1}] measured along the wall's axis in world coords */
export function wall(W, x0, z0, x1, z1, { h = 2.7, t = 0.14, m, holes = [], y0 = 0, collide = true } = {}) {
  const alongX = Math.abs(z1 - z0) < 1e-6; const a0 = alongX ? Math.min(x0, x1) : Math.min(z0, z1), a1 = alongX ? Math.max(x0, x1) : Math.max(z0, z1);
  const c = alongX ? z0 : x0; const hs = [...holes].sort((p, q) => p.a - q.a);
  const piece = (pa, pb, py0, py1) => {
    if (pb - pa < 1e-3 || py1 - py0 < 1e-3) return;
    const len = pb - pa, hh = py1 - py0, mid = (pa + pb) / 2, my = (py0 + py1) / 2;
    if (alongX) box(len, hh, t, m, mid, my, c, W.root); else box(t, hh, len, m, c, my, mid, W.root);
    if (collide) { if (alongX) W.col(pa, py0, c - t / 2, pb, py1, c + t / 2); else W.col(c - t / 2, py0, pa, c + t / 2, py1, pb); }
  };
  let cur = a0;
  for (const o of hs) {
    piece(cur, o.a, y0, y0 + h); piece(o.a, o.b, y0, o.y0 ?? y0); piece(o.a, o.b, o.y1, y0 + h); cur = o.b;
    // window openings are glass: solid to walk into (doors leave o.y0 at the floor)
    if (collide && (o.y0 ?? y0) > y0 + 0.05 && !o.open) { if (alongX) W.col(o.a, o.y0, c - t / 2, o.b, o.y1, c + t / 2); else W.col(c - t / 2, o.y0, o.a, c + t / 2, o.y1, o.b); }
  }
  piece(cur, a1, y0, y0 + h);
}

/** player AABB vs box overlap (P has x,y,z,r,h) */
export function inBox(P, x0, y0, z0, x1, y1, z1, pad = 0) {
  return P.x + P.r + pad > x0 && P.x - P.r - pad < x1 && P.z + P.r + pad > z0 && P.z - P.r - pad < z1 && P.y + P.h > y0 && P.y < y1;
}
export const distXZ = (P, x, z) => Math.hypot(P.x - x, P.z - z);
/** where the player will be after t seconds if they keep going (clamped to a rect) */
export function predict(P, t, x0, z0, x1, z1) {
  const k = Math.min(1, 2.2 / Math.max(0.01, Math.hypot(P.vx, P.vz))); // assume they keep roughly walking pace
  return { x: Math.max(x0, Math.min(x1, P.x + P.vx * t * Math.max(0.6, k))), z: Math.max(z0, Math.min(z1, P.z + P.vz * t * Math.max(0.6, k))) };
}
/** periodic phase in [0,1) */
export const phase = (T, period, off = 0) => ((((T + off) / period) % 1) + 1) % 1;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

/** a painted backdrop texture of a skyline */
export function skylineCanvas(W = 2048, H = 1024, { time = 'morning' } = {}) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, H * 0.75);
  if (time === 'morning') { sky.addColorStop(0, '#6f9ccc'); sky.addColorStop(0.6, '#c9d8e2'); sky.addColorStop(1, '#f2dcc0'); }
  else { sky.addColorStop(0, '#20283a'); sky.addColorStop(1, '#4a4e58'); }
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  const sun = g.createRadialGradient(W * 0.72, H * 0.42, 5, W * 0.72, H * 0.42, W * 0.25); sun.addColorStop(0, 'rgba(255,248,225,.95)'); sun.addColorStop(0.1, 'rgba(255,235,190,.5)'); sun.addColorStop(1, 'rgba(255,230,190,0)'); g.fillStyle = sun; g.fillRect(0, 0, W, H);
  let s = 5; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  for (const [layer, base, col, win] of [[0, 0.62, '#9fb0c0', 0], [1, 0.7, '#7d8d9c', 0.15], [2, 0.8, '#556270', 0.35]]) {
    let x = -20; while (x < W) {
      const w = 60 + r() * 140, h = H * (0.12 + r() * (0.3 + layer * 0.08)); const y = H * base - h + layer * 40;
      g.fillStyle = col; g.fillRect(x, y, w, H - y);
      if (win) { for (let wy = y + 10; wy < H; wy += 18) for (let wx = x + 6; wx < x + w - 8; wx += 14) { if (r() < 0.5) { g.fillStyle = `rgba(${200 + r() * 55},${210 + r() * 40},230,${win * r()})`; g.fillRect(wx, wy, 7, 10); } } }
      x += w + r() * 10;
    }
  }
  const haze = g.createLinearGradient(0, H * 0.4, 0, H); haze.addColorStop(0, 'rgba(240,225,205,0)'); haze.addColorStop(1, 'rgba(240,225,205,.35)'); g.fillStyle = haze; g.fillRect(0, 0, W, H);
  return c;
}
export { THREE };
