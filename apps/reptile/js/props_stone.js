// props.js kinds: stones, water features, ruins and explorer leftovers. Each def: { name, layer, shadow, fn(P) }.
import * as THREE from 'three';
import { RNG } from './tex.js';
import { V3, Tpl, col, mixc, noise3, fbm3, lathe, tube, blob, ico, rbox, mx, mxDir } from './props_geo.js';

const TAU = Math.PI * 2;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// rotate local (lx,lz) by yaw into world offsets (three.js Y rotation)
const rot = (lx, lz, yaw) => [lx * Math.cos(yaw) + lz * Math.sin(yaw), -lx * Math.sin(yaw) + lz * Math.cos(yaw)];
export function ellSurf(P, x, base, z, rx, ry, rz, yaw = 0, k = .95) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  P.world.addSurface({ x, z, r: Math.max(rx, rz) * 1.05, h: (px, pz) => { const dx = px - x, dz = pz - z, lx = dx * c - dz * s, lz = dx * s + dz * c; const q = 1 - (lx / rx) ** 2 - (lz / rz) ** 2; return q > 0 ? base + ry * Math.sqrt(q) * k : -Infinity; } });
}
export function boxSurf(P, x, z, hw, hd, top, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  P.world.addSurface({ x, z, r: Math.hypot(hw, hd), h: (px, pz) => { const dx = px - x, dz = pz - z, lx = dx * c - dz * s, lz = dx * s + dz * c; return Math.abs(lx) < hw && Math.abs(lz) < hd ? top : -Infinity; } });
}
const STONE_TINTS = [[1, .97, .92], [.9, .9, .88], [1, .93, .82], [.82, .84, .8]];
// flatness check: max-min terrain over a disc
function flat(P, x, z, r) { let lo = 1e9, hi = -1e9; for (let a = 0; a < TAU; a += TAU / 10) for (const f of [.5, 1]) { const h = P.gy(x + Math.cos(a) * r * f, z + Math.sin(a) * r * f); lo = Math.min(lo, h); hi = Math.max(hi, h); } return { lo, hi, d: hi - lo }; }

export default [
  // ------------------------------------------------------------------ waterfall with rock pool (2)
  { name: 'waterfall rock pool', layer: 'far', shadow: true, fn(P) {
    const sites = [];
    for (let n = 0; n < 2; n++) {
      const s = P.spot(4.5, { near: 1, maxR: n ? 70 : 34, minR: n ? 40 : 18, tries: 200, test: (x, z) => flat(P, x, z, 3).d < .25 && Math.hypot(x - P.world.pond.x, z - P.world.pond.z) > P.world.pond.r + 6 }); if (!s) continue;
      const r = RNG(500 + n), t = new Tpl(), yaw = Math.atan2(-s.x, -s.z) + Math.PI + (r() - .5) * .8; // face roughly toward the spawn
      const H = 1.6 + r() * .5, Rb = 1.9, Rp = 1.25;
      const lg = (lx, lz) => { const [ox, oz] = rot(lx, lz, yaw); return P.gy(s.x + ox, s.z + oz) - s.y; };
      let L = -1e9; for (let a = 0; a < TAU; a += .5) for (const f of [0, .5, 1]) L = Math.max(L, lg(Math.cos(a) * Rp * f, -.2 + Math.sin(a) * Rp * f)); L += .04;
      const stone = (lx, ly, lz, sx, sy, sz, ry, moss = .8, surf = true) => {
        t.add('rock', blob(1, 1, 1, 3, .3, r() * 50, 1.2, -.4), { m: mx(lx, ly, lz, 0, ry, 0, new V3(sx, sy, sz)), c: STONE_TINTS[(r() * 4) | 0], a: moss, r: .8 });
        if (surf) { const [ox, oz] = rot(lx, lz, yaw); ellSurf(P, s.x + ox, s.y + ly, s.z + oz, Math.max(sx, sz) * .95, sy, Math.max(sx, sz) * .95, 0, .9); }
      };
      for (let i = 0; i < 9; i++) { const th = (i / 8 - .5) * 3.3, R = Rb + (r() - .5) * .3, sx = .75 + r() * .35; stone(Math.sin(th) * R, .25 + lg(Math.sin(th) * R, -Math.cos(th) * R), -Math.cos(th) * R, sx, .8 + r() * .35, .7 + r() * .3, r() * TAU); }
      for (let i = 0; i < 6; i++) { const th = (i / 5 - .5) * 2.3, R = Rb + .45 + r() * .2; if (Math.abs(th) < .25) continue; stone(Math.sin(th) * R, 1.0 + r() * .3, -Math.cos(th) * R, .6 + r() * .25, .55 + r() * .2, .6, r() * TAU); }
      const lipSy = .32; stone(0, H - .07 - lipSy * .9, -Rb - .05, .62, lipSy, .7, .3, .6); stone(-.75, H - .3, -Rb - .4, .6, .45, .6, 1, .9); stone(.75, H - .28, -Rb - .35, .6, .45, .6, 2, .9);
      stone(0, H - .8, -Rb + .1, .55, .5, .45, 0, .3, false);
      for (let i = 0; i < 15; i++) { const th = (i / 14 - .5) * 3.6, R = Rp + .08 + r() * .12, lx = Math.sin(th) * R, lz = -.2 + Math.cos(th) * R, sx = .14 + r() * .16;
        t.add('solid', blob(sx, sx * (.5 + r() * .3), sx * (.8 + r() * .3), 2, .2, r() * 40, 1.5), { m: mx(lx, L - .02, lz, 0, r() * TAU, 0), c: col(['#4a4640', '#5a544a', '#3a3832'][i % 3]), a: .5, r: .35 }); }
      // water: pool, foam, falling sheet, top channel
      const pool = new THREE.CircleGeometry(Rp + .1, 40); pool.rotateX(-Math.PI / 2); pool.translate(0, L, -.2);
      t.add('water', pool, { c: [...col('#16241e'), .88], r: .03, met: 0, e: 0 });
      const foam = new THREE.CircleGeometry(.38, 20); foam.rotateX(-Math.PI / 2); foam.translate(0, L + .004, -Rb + .95); t.add('water', foam, { c: [...col('#c8d4d0'), .4], r: .2, met: .05, e: .7 });
      const z0 = -Rb + .48, z1 = -Rb + .95, pos = [], uv = [], idx = [], J = 18;
      for (let j = 0; j <= J; j++) { const u = j / J, y = H - .02 - (H - .02 - L) * u * u, z = z0 + (z1 - z0) * Math.sqrt(u), w = .42 + .2 * u;
        for (let k = 0; k <= 4; k++) { const v = k / 4 - .5; pos.push(v * w, y, z + (1 - 4 * v * v) * .03); uv.push(k / 4, u * 2); } }
      for (let j = 0; j < J; j++) for (let k = 0; k < 4; k++) { const a = j * 5 + k; idx.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); }
      const sheet = new THREE.BufferGeometry(); sheet.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sheet.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); sheet.setIndex(idx); sheet.computeVertexNormals();
      t.add('water', sheet, { c: [...col('#b8ccc8'), .55], r: .05, met: .5, e: .25 });
      const ch = new THREE.PlaneGeometry(.42, 1.1, 2, 6); ch.rotateX(-Math.PI / 2); ch.translate(0, H - .025, -Rb - .1);
      t.add('water', ch, { c: [...col('#203a30'), .85], r: .03, met: .18, e: .05 });
      P.put(t.done(), s.x, s.y, s.z, yaw);
      const [cx, cz] = rot(0, -Rb - .2, yaw); P.world.addCollider(s.x + cx, s.z + cz, .9);
      const [px, pz] = rot(0, -.2, yaw); sites.push({ x: s.x + px, z: s.z + pz, r: Rp + .3, y: s.y + L });
    }
    P.rec.wet = (P.rec.wet || []).concat(sites); P.rec.falls = sites;
  } },

  // ------------------------------------------------------------------ log bridge over a gully (2)
  { name: 'log bridge over gully', layer: 'far', shadow: true, fn(P) {
    for (let n = 0; n < 2; n++) {
      const s = P.spot(5, { near: 1, maxR: n ? 80 : 40, minR: n ? 45 : 22, tries: 200, test: (x, z) => flat(P, x, z, 4).d < .4 }); if (!s) continue;
      const r = RNG(600 + n), t = new Tpl(), yaw = r() * TAU, G = 2.4 + r() * .8, bankH = .85 + r() * .25, bx = G / 2 + .9;
      const lg = (lx, lz) => { const [ox, oz] = rot(lx, lz, yaw); return P.gy(s.x + ox, s.z + oz) - s.y; };
      for (const sd of [-1, 1]) { // banks: earth + rock mounds, long across the gully direction
        const by = lg(sd * bx, 0) - bankH * .25;
        t.add('rock', blob(1, 1, 1, 3, .25, r() * 30, .9, -.3), { m: mx(sd * bx, by, 0, 0, 0, 0, new V3(1.2, bankH * 1.25, 2.6)), c: [.85, .8, .7], a: 1, r: .9 });
        for (let k = 0; k < 4; k++) t.add('rock', blob(1, 1, 1, 2, .3, r() * 30, 1.3, -.3), { m: mx(sd * (bx - .7 - r() * .3), lg(sd * (bx - .8), (k - 1.5) * 1.1) + .1, (k - 1.5) * 1.1, 0, r() * TAU, 0, new V3(.35 + r() * .2, .3 + r() * .2, .35 + r() * .2)), c: STONE_TINTS[k % 4], a: .6, r: .8 });
        const [ox, oz] = rot(sd * bx, 0, yaw); ellSurf(P, s.x + ox, s.y + by, s.z + oz, 1.2, bankH * 1.25, 2.6, yaw, .92);
      }
      // gully floor: stones + a thin trickle
      let lo = 1e9; for (let k = -6; k <= 6; k++) lo = Math.min(lo, lg(0, k * .4));
      const trick = new THREE.PlaneGeometry(.55, 5.2, 2, 12); trick.rotateX(-Math.PI / 2); const tp = trick.attributes.position;
      for (let i = 0; i < tp.count; i++) tp.setX(i, tp.getX(i) + Math.sin(tp.getZ(i) * 1.3) * .2);
      trick.translate(0, lo + .015, 0); t.add('water', trick, { c: [...col('#1e2a22'), .82], r: .03, met: .08, e: 0 });
      for (let k = 0; k < 26; k++) { const lz = (r() - .5) * 5, lx = Math.sin(lz * 1.3) * .2 + (r() - .5) * .9, sx = .05 + r() * .14;
        t.add('solid', blob(sx, sx * .5, sx * (.7 + r() * .4), 1, .2, r() * 40, 1.5), { m: mx(lx, lg(lx, lz) - .01, lz, 0, r() * TAU, 0), c: col(['#4a4640', '#5a544a', '#6a6252'][k % 3]), a: .5, r: .4 }); }
      // the log
      const lr = .24 + r() * .08, len = 2 * bx + .6, ly = Math.max(lg(-bx, 0), lg(bx, 0)) - bankH * .25 + bankH * 1.2 + lr * .6;
      const lp = []; for (let k = 0; k <= 8; k++) { const u = k / 8; lp.push(new V3(-len / 2 + len * u, ly + Math.sin(u * Math.PI) * -.06, Math.sin(u * 5) * .04)); }
      const lgeo = tube(lp, u => lr * (1 - u * .12) * (1 + .05 * Math.sin(u * 40)), 24, 14); const luv = lgeo.attributes.uv;
      for (let i = 0; i < luv.count; i++) luv.setXY(i, luv.getY(i) * lr * TAU * 1.6, luv.getX(i) * len * 1.6);
      t.add('bark', lgeo, { c: [.85, .78, .68], a: .85, r: .9 });
      for (const e of [-1, 1]) { const cap = new THREE.CircleGeometry(lr * (e < 0 ? 1 : .88), 14); cap.rotateY(e * Math.PI / 2); cap.translate(e * len / 2, ly, 0);
        t.add('solid', cap, { c: (x, y, z) => mixc(col('#8a6a44'), col('#5a4028'), (Math.sin(Math.hypot(y - ly, z) * 90) * .5 + .5) * .6), a: .8, r: .9 }); }
      for (let k = 0; k < 3; k++) { const u = .2 + r() * .6, a = r() * TAU, b0 = new V3(-len / 2 + len * u, ly + Math.sin(a) * lr * .8, Math.cos(a) * lr * .8);
        t.add('bark', tube([b0, b0.clone().add(new V3((r() - .5) * .2, Math.sin(a) * .25, Math.cos(a) * .25))], u2 => .05 * (1 - u2 * .5), 3, 6), { c: [.8, .72, .6], a: .6 }); }
      P.put(t.done(), s.x, s.y, s.z, yaw);
      const c = Math.cos(yaw), sn = Math.sin(yaw), wy = s.y + ly;
      P.world.addSurface({ x: s.x, z: s.z, r: len / 2 + lr, h: (px, pz) => { const dx = px - s.x, dz = pz - s.z, lx = dx * c - dz * sn, lz = dx * sn + dz * c; if (Math.abs(lx) > len / 2) return -Infinity; const q = lr * lr - lz * lz; return q > 0 ? wy + Math.sqrt(q) : -Infinity; } });
      P.rec.wet = (P.rec.wet || []).concat([{ x: s.x, z: s.z, r: 1.4, y: s.y + lo }]);
    }
  } },

  // ------------------------------------------------------------------ mossy boulders (walkable)
  { name: 'mossy boulder', layer: 'far', shadow: true, fn(P) {
    const T = [0, 1, 2, 3, 4].map(i => new Tpl().add('rock', blob(1, 1, 1, 4, .3, i * 7.3, 1.05, -.38), { c: [1, 1, 1], a: 1, r: .85 }).done());
    for (let n = 0; n < 24; n++) {
      const s = P.spot(2.6, { near: .55, minR: 7 }); if (!s) continue;
      const sc = P.rr(.9, 2.1), yaw = P.rand() * TAU, sx = sc * P.rr(.9, 1.3), sy = sc * P.rr(.6, .9), sz = sc * P.rr(.8, 1.1), base = s.y + sy * .18;
      P.put(P.pick(T), s.x, base, s.z, yaw, new V3(sx, sy, sz), P.pick(STONE_TINTS));
      ellSurf(P, s.x, base, s.z, sx * .97, sy, sz * .97, yaw, .93); P.world.addCollider(s.x, s.z, Math.min(sx, sz) * .45);
      P.remember('boulder', { x: s.x, z: s.z, r: Math.max(sx, sz), y: base + sy });
    }
  } },

  // ------------------------------------------------------------------ ruins
  { name: 'ruin wall fragment', layer: 'far', shadow: true, fn(P) {
    const sites = [];
    const want = [[16, 26], [45, 75], [60, 95]];
    for (const [a, b] of want) { const s = P.spot(6, { near: 1, minR: a, maxR: b, tries: 300, test: (x, z) => flat(P, x, z, 5).d < .7 && !sites.some(q => Math.hypot(q.x - x, q.z - z) < 25) }); if (s) sites.push({ x: s.x, z: s.z, y: s.y, yaw: P.rand() * TAU }); }
    P.rec.ruins = sites;
    let seed = 0;
    for (const site of sites) for (let f = 0; f < 4; f++) {
      const r = RNG(700 + seed++), t = new Tpl(), Lw = 2 + r() * 3.2, courses = 1 + Math.floor(r() * 3), bw = .5 + r() * .12, bh = .34 + r() * .06, bd = .42;
      const [ox, oz] = rot((f % 2 ? 1 : -1) * (2 + r() * 2.5), (f < 2 ? 1 : -1) * (1.5 + r() * 3), site.yaw);
      const x0 = site.x + ox, z0 = site.z + oz, yaw = site.yaw + (f % 2) * Math.PI / 2 + (r() - .5) * .08, y0 = P.gy(x0, z0);
      if (!P.world.isFree(x0, z0, 1)) continue;
      const nb = Math.floor(Lw / bw);
      for (let c = 0; c < courses; c++) for (let i = 0; i < nb; i++) {
        if (c > 0 && r() < .25 + c * .15) continue; if (c === courses - 1 && (i < c || i > nb - 1 - c * r() * 2)) continue;
        const lx = (i - nb / 2 + .5 + (c % 2) * .5) * bw, [wx, wz] = rot(lx, 0, yaw), gyl = P.gy(x0 + wx, z0 + wz) - y0;
        const ly = gyl - .08 + c * bh + bh / 2;
        t.add('rock', rbox(bw - .015, bh - .01, bd, 3, .1, r() * 50), { m: mx(lx, ly, (r() - .5) * .04, (r() - .5) * .03, (r() - .5) * .06, (r() - .5) * .03), c: [.98, .94, .84], a: .8, r: .85 });
        boxSurf(P, x0 + wx, z0 + wz, bw / 2, bd / 2, y0 + ly + bh / 2, yaw);
      }
      for (let k = 0; k < 2 + r() * 3; k++) { const lx = (r() - .5) * Lw, lz = (r() < .5 ? -1 : 1) * (.6 + r() * 1.2), [wx, wz] = rot(lx, lz, yaw), gyl = P.gy(x0 + wx, z0 + wz) - y0;
        t.add('rock', rbox(bw, bh, bd, 3, .14, r() * 50), { m: mx(lx, gyl + bh * .3, lz, (r() - .5) * .5, r() * TAU, (r() - .5) * .5), c: [.95, .92, .82], a: .9, r: .85 });
        boxSurf(P, x0 + wx, z0 + wz, bw * .4, bd * .4, y0 + gyl + bh * .75, yaw); }
      P.put(t.done(), x0, y0, z0, yaw);
      P.world.addCollider(x0, z0, .3);
    }
  } },
  { name: 'ruin paving stones', layer: 'far', shadow: false, fn(P) {
    let seed = 0;
    for (const site of P.rec.ruins || []) for (let f = 0; f < 3; f++) {
      const r = RNG(800 + seed++), t = new Tpl(), [ox, oz] = rot((r() - .5) * 5, (r() - .5) * 5, site.yaw), x0 = site.x + ox, z0 = site.z + oz, y0 = P.gy(x0, z0);
      const nx = 4 + Math.floor(r() * 4), nz = 3 + Math.floor(r() * 4), sz = .55;
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { if (r() < .22) continue; const lx = (i - nx / 2) * sz + (j % 2) * .2, lz = (j - nz / 2) * sz, [wx, wz] = rot(lx, lz, site.yaw);
        const ly = P.gy(x0 + wx, z0 + wz) - y0 - .02;
        t.add('rock', rbox(sz - .04 - r() * .05, .09, sz - .04 - r() * .05, 2, .08, r() * 50), { m: mx(lx, ly, lz, (r() - .5) * .06, (r() - .5) * .1, (r() - .5) * .06), c: [.92, .9, .82], a: .6, r: .9 }); }
      P.put(t.done(), x0, y0, z0, site.yaw);
    }
  } },
  { name: 'broken pillar', layer: 'far', shadow: true, fn(P) {
    const make = (H, R, seed) => { const r = RNG(seed), t = new Tpl();
      const g = new THREE.CylinderGeometry(R, R * 1.04, H, 48, Math.ceil(H * 8), false); g.translate(0, H / 2 + .22, 0); const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y = p.getY(i), a = Math.atan2(z, x), d = Math.hypot(x, z);
        const fl = 1 - .045 * Math.pow(Math.max(0, Math.cos(a * 16)), .6); const top = H + .22 - .35 * fbm3(Math.cos(a) * 2 + seed, Math.sin(a) * 2, 0) - (d < R * .5 ? 0 : 0);
        let ny = Math.min(y, top + (d < R * .9 ? -.05 * noise3(x * 9, z * 9, seed) : 0)); if (y > H + .2 - 1e-3) ny = top - (R - d) * .4 * noise3(x * 6, z * 6, 1);
        const k = d > 1e-4 ? fl * (1 + (noise3(x * 5, y * 5, z * 5) - .5) * .06) : 1; p.setXYZ(i, x * k, ny, z * k); }
      g.computeVertexNormals(); t.add('rock', g, { c: [1, .97, .9], a: .75, r: .85 });
      t.add('rock', rbox(R * 2.7, .24, R * 2.7, 3, .12, seed), { m: mx(0, .1, 0, 0, r() * .2, 0), c: [.95, .92, .85], a: .8 });
      t.add('rock', rbox(R * 2.3, .1, R * 2.3, 2, .1, seed + 1), { m: mx(0, .26, 0), c: [.95, .92, .85], a: .8 });
      for (let k = 0; k < 2; k++) { const dl = .5 + r() * .5, dg = new THREE.CylinderGeometry(R, R, dl, 32, 2); const dp = dg.attributes.position;
        for (let i = 0; i < dp.count; i++) { const x = dp.getX(i), z = dp.getZ(i), a = Math.atan2(z, x), d = Math.hypot(x, z); if (d > R * .99) { const f = 1 - .045 * Math.pow(Math.max(0, Math.cos(a * 16)), .6); dp.setX(i, x * f); dp.setZ(i, z * f); } }
        dg.computeVertexNormals(); const a = r() * TAU, d = R * 2.5 + r() * 1.2; t.add('rock', dg, { m: mx(Math.cos(a) * d, R * .85, Math.sin(a) * d, Math.PI / 2, r() * TAU, 0, 1, 'YZX'), c: [1, .96, .88], a: .8 }); }
      return t.done(); };
    const list = (P.rec.ruins || []).map(s => { const [ox, oz] = rot(0, 0, s.yaw); return { x: s.x + ox, z: s.z + oz }; });
    const extra = P.spot(2, { near: .5, minR: 30 }); if (extra) list.push(extra);
    list.forEach((s, i) => { const H = 1.1 + (i % 3) * .6 + P.rand() * .4, R = .3 + P.rand() * .08, y = P.gy(s.x, s.z) - .08;
      P.put(make(H, R, 900 + i), s.x, y, s.z, P.rand() * TAU);
      P.world.addCollider(s.x, s.z, R * 1.15); P.world.addSurface({ x: s.x, z: s.z, r: R * 1.35, h: (px, pz) => Math.hypot(px - s.x, pz - s.z) < R * 1.35 ? y + .3 : -Infinity });
      P.world.addSurface({ x: s.x, z: s.z, r: R, h: () => y + H }); });
  } },
  { name: 'carved stone head', layer: 'far', shadow: true, fn(P) {
    const make = seed => { const t = new Tpl(); let g = new THREE.SphereGeometry(1, 72, 54); const p = g.attributes.position;
      const G = (dx, dy, s) => Math.exp(-(dx * dx + dy * dy) / (s * s));
      const D = new Float32Array(p.count);
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = smooth(.15, .6, z), side = smooth(.55, .8, Math.abs(x)) * (1 - smooth(.25, .5, Math.abs(z)));
        let d = .06 * Math.exp(-(((y - .42) / .07) ** 2)) * (y > .2 ? 1 : 0);
        d += (.05 * Math.exp(-(((y - .1) / .06) ** 2)) * smooth(.45, .3, Math.abs(x))) * f;
        for (const ex of [-.3, .3]) d += (-.16 * G(x - ex, (y + .02) * 1.4, .15) + .07 * G(x - ex, y + .02, .06)) * f; // deep sockets + pupils
        d += (.28 * Math.exp(-((x / (.08 + .12 * smooth(.15, -.32, y))) ** 2)) * smooth(.12, -.05, y) * smooth(-.4, -.25, y) - .09 * (G(x - .11, y + .32, .045) + G(x + .11, y + .32, .045))) * f; // nose
        d += (.09 * Math.exp(-((x / .3) ** 2) - (((y + .45) / .05) ** 2)) + .08 * Math.exp(-((x / .27) ** 2) - (((y + .6) / .06) ** 2)) - .12 * Math.exp(-((x / .28) ** 2) - (((y + .52) / .025) ** 2))) * f; // lips
        d += .09 * side * G(y + .05, z, .22);
        d *= 1.6; D[i] = d; d += (fbm3(x * 3 + seed, y * 3, z * 3) - .5) * .06;
        let X = x * (1 + d) * .82, Y = y * (1 + d), Z = z * (1 + d - .12 * f) * .85; if (Y < -.78) Y = -.78 - (Y + .78) * .1;
        p.setXYZ(i, X, Y, Z); }
      g.deleteAttribute('normal'); g.computeVertexNormals();
      let vi = 0; // per-vertex cavity darkening so the carved face reads under soft forest light
      t.add('rock', g, { c: () => { const d = D[vi++], k = 1 + Math.max(-.7, Math.min(.15, d * 4.5)); return [.74 * k, .73 * k, .68 * k, d < -.02 ? .25 : .7]; }, r: .82 }); return t.done(); };
    const T = [make(1), make(2)];
    const list = (P.rec.ruins || []).slice(0, 2).map(s => { const [ox, oz] = rot(-3.5, 2.5, s.yaw); return { x: s.x + ox, z: s.z + oz, yaw: s.yaw }; });
    const extra = P.spot(2.5, { near: .3, minR: 35 }); if (extra) list.push(extra);
    list.forEach((s, i) => { const S = 1.1 + P.rand() * .5, yaw = (s.yaw ?? 0) + (P.rand() - .5) * .6, gy = P.gy(s.x, s.z), cy = gy + S * .68;
      P.put(T[i % 2], s.x, cy, s.z, P.gq(s.x, s.z, yaw, .4), S);
      P.world.addCollider(s.x, s.z, S * .55); ellSurf(P, s.x, cy, s.z, S * .82, S, S * .8, yaw, .95); });
  } },
  { name: 'carved stele', layer: 'far', shadow: true, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(), W = .8, H = 2, D = .26;
      let g = new THREE.BoxGeometry(W, H, D, 44, 110, 1); g.deleteAttribute('normal'); g.deleteAttribute('uv');
      const p = g.attributes.position, cell = .16;
      const hsh = (i, j) => { let h = Math.imul(i * 73 + seed, 2654435761) ^ Math.imul(j * 31 + 7, 1597334677); return ((h >>> 0) % 1000) / 1000; };
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        let yy = y; if (y > H / 2 - .3) { const k = (y - (H / 2 - .3)) / .3; yy = y - (Math.abs(x) / (W / 2)) ** 2 * .22 * k; }
        let zz = z;
        if (z > D / 2 - 1e-4 && Math.abs(x) < W / 2 - .06 && y < H / 2 - .32 && y > -H / 2 + .3) {
          const cx = Math.floor((x + W / 2 - .06) / cell), cy = Math.floor((y + H / 2) / cell), fx = ((x + W / 2 - .06) / cell) - cx - .5, fy = ((y + H / 2) / cell) - cy - .5, k = hsh(cx, cy);
          const fr = Math.max(Math.abs(fx), Math.abs(fy)) > .4 ? -.012 : 0; let gl = 0, rr = Math.hypot(fx, fy);
          if (k < .3) gl = (rr > .18 && rr < .3) ? .01 : 0; else if (k < .55) gl = (Math.abs(fx) < .08 || Math.abs(fy) < .08) ? .01 : 0;
          else if (k < .8) gl = (Math.abs(Math.max(Math.abs(fx), Math.abs(fy)) - .2) < .06) ? .01 : (rr < .07 ? .012 : 0); else gl = (Math.hypot(fx - .15, fy - .1) < .08 || Math.hypot(fx + .12, fy + .12) < .1) ? .012 : 0;
          zz = z + fr + gl - .004; }
        const n = (fbm3(x * 6, y * 6, z * 6 + seed) - .5) * .02; p.setXYZ(i, x + n, yy, zz + n * .5); }
      g.computeVertexNormals(); t.add('rock', g, { m: mx(0, H / 2 - .2, 0), c: [.92, .88, .78], a: .7, r: .85 }); return t.done(); };
    const T = [make(3), make(4)];
    (P.rec.ruins || []).forEach((s, i) => { for (let k = 0; k < (i ? 1 : 2); k++) { const [ox, oz] = rot(3.5 + k * 1.5, -2.5 - k, s.yaw), x = s.x + ox, z = s.z + oz;
      if (!P.world.isFree(x, z, .6)) continue;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((P.rand() - .5) * .14, s.yaw + Math.PI + (P.rand() - .5) * .4, (P.rand() - .5) * .1, 'YXZ'));
      P.put(T[(i + k) % 2], x, P.gy(x, z), z, q, .9 + P.rand() * .3); P.world.addCollider(x, z, .3); } });
  } },

  // ------------------------------------------------------------------ explorer leftovers (camp near the first ruin)
  { name: 'wooden crate', layer: 'far', shadow: true, fn(P) {
    const make = (s, v, seed) => { const r = RNG(seed), t = new Tpl(), pl = s / 3, th = .02;
      const plank = (len, w, m) => { const g = rbox(th, len, w - .008, 1, .15, r() * 40); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.6 + r() * 0 + seed, uv.getY(i) * 1.2); return t.add('bark', g, { m, c: [.82 + r() * .1, .74, .6], a: .15, r: .85 }); };
      for (let f = 0; f < 4; f++) for (let k = 0; k < 3; k++) { if (v === 2 && f === 0 && k === 2) continue; const a = f * Math.PI / 2, y = pl * (k + .5);
        const m = new THREE.Matrix4().makeRotationY(a).multiply(mx(s / 2 - th / 2, y, 0, Math.PI / 2, 0, 0)); plank(s, pl, m); }
      for (let f = 0; f < 4; f++) { const a = f * Math.PI / 2 + Math.PI / 4; const g = rbox(.05, s, .05, 1, .1, f); t.add('bark', g, { m: new THREE.Matrix4().makeRotationY(a).multiply(mx(s * .69, s / 2, 0)), c: [.7, .62, .5], a: .5 }); }
      const lid = new THREE.Matrix4(); if (v === 1) lid.multiply(mx(.08, .05, -.05, .05, .3, .12));
      for (let k = 0; k < 3; k++) plank(s + .01, pl, lid.clone().multiply(mx(0, s + th / 2, (k - 1) * pl, 0, 0, Math.PI / 2)));
      return t.done(); };
    const T = [0, 1, 2].map(v => make(.6, v, 40 + v));
    const camp = []; const site = (P.rec.ruins || [])[0];
    if (site) { const [ox, oz] = rot(6.5, -1, site.yaw); camp.push({ x: site.x + ox, z: site.z + oz }); }
    const c2 = P.spot(3, { near: .8, minR: 12, maxR: 45 }); if (c2) camp.push(c2);
    P.rec.camp = camp; const tops = [];
    for (const c of camp) for (let k = 0; k < 3; k++) { const a = k * 2.1 + P.rand(), x = c.x + Math.cos(a) * (.5 + k * .45), z = c.z + Math.sin(a) * (.5 + k * .45); if (!P.world.isFree(x, z, .4)) continue;
      const sc = .8 + P.rand() * .3, y = P.gy(x, z) - .02, yaw = P.rand() * TAU; P.put(P.pick(T), x, y, z, P.gq(x, z, yaw, .5), sc);
      P.world.addCollider(x, z, .22 * sc); boxSurf(P, x, z, .3 * sc, .3 * sc, y + .62 * sc, yaw); tops.push({ x, z, y: y + .62 * sc }); }
    for (let n = 0; n < 4; n++) { const s = P.spot(1, { near: .4, minR: 15 }); if (!s) continue; const yaw = P.rand() * TAU; P.put(T[2], s.x, s.y - .03, s.z, P.gq(s.x, s.z, yaw, .5), .9); P.world.addCollider(s.x, s.z, .2); boxSurf(P, s.x, s.z, .27, .27, s.y + .53, yaw); }
    P.rec.crateTops = tops;
  } },
  { name: 'rusty lantern', layer: 'far', shadow: true, fn(P) {
    const rust = (x, y, z) => { const n = fbm3(x * 60, y * 60, z * 60, 3), n2 = noise3(x * 200, y * 200, z * 200); return n > .55 ? mixc(col('#7a3a16'), col('#a0521e'), n2) : mixc(col('#2e2a26'), col('#4a3a2c'), n2); };
    const t = new Tpl();
    t.add('solid', lathe([[0, 0], [.065, 0], [.07, .01], [.07, .045], [.055, .055], [.04, .06], [0, .062]], 20), { c: rust, a: .9, r: .7, met: .5 });
    t.add('solid', lathe([[0, .058], [.03, .06], [.052, .09], [.058, .13], [.05, .17], [.032, .19], [0, .192]], 20), { c: col('#2a3226'), a: .05, r: .06, met: .2 });
    t.add('solid', lathe([[0, .185], [.045, .19], [.05, .2], [.035, .23], [.02, .25], [.022, .27], [0, .272]], 16), { c: rust, a: .9, r: .7, met: .5 });
    for (let k = 0; k < 4; k++) { const a = k * TAU / 4 + .4; t.add('solid', tube([new V3(Math.cos(a) * .05, .06, Math.sin(a) * .05), new V3(Math.cos(a) * .064, .13, Math.sin(a) * .064), new V3(Math.cos(a) * .045, .2, Math.sin(a) * .045)], .0025, 6, 4), { c: rust, a: .8, r: .7, met: .5 }); }
    const h = new THREE.TorusGeometry(.075, .0025, 4, 20, Math.PI); h.translate(0, .2, 0); t.add('solid', h, { c: rust, a: .8, r: .7, met: .5 });
    const T = t.done();
    const spots = (P.rec.crateTops || []).slice(0, 2).map(c => ({ x: c.x + .05, z: c.z, y: c.y, up: true }));
    for (let n = 0; n < 6; n++) { const s = P.spot(.3, { near: .6, minR: 5 }); if (s) spots.push({ ...s, up: P.rand() < .5 }); }
    for (const s of spots) { const yaw = P.rand() * TAU, sc = 1.15;
      if (s.up) P.put(T, s.x, s.y - .003, s.z, s.y > P.gy(s.x, s.z) + .1 ? yaw : P.gq(s.x, s.z, yaw, 1), sc);
      else P.put(T, s.x, s.y + .066 * sc, s.z, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, Math.PI / 2 - .12, 'YXZ')), sc); }
  } },
  { name: 'rope coil', layer: 'far', shadow: false, fn(P) {
    const make = seed => { const r = RNG(seed), t = new Tpl(), pts = [], R = .011, turns = 5.5;
      for (let i = 0; i <= 160; i++) { const u = i / 160, a = u * turns * TAU, rad = .07 + .1 * u; pts.push(new V3(Math.cos(a) * rad, R + Math.sin(a * 3) * .002 + (u > .82 ? (u - .82) * .12 : 0), Math.sin(a) * rad)); }
      const la = turns * TAU; for (let i = 1; i <= 6; i++) pts.push(new V3(Math.cos(la) * .17 + i * .06, R, Math.sin(la) * .17 + Math.sin(i) * .05 + i * .02));
      const total = 2 * Math.PI * .12 * turns + .4;
      t.add('solid', tube(pts, R, 420, 7), { c: (x, y, z, nx, ny, nz, u, v) => { const s = (u * total / .016 + v * 3) % 1; return s < .5 ? col('#9a8458') : col('#6e5c38'); }, a: .9, r: .95 });
      return t.done(); };
    const T = [make(1), make(2)];
    const spots = (P.rec.camp || []).map(c => ({ x: c.x + 1.3, z: c.z - .6 })); for (let n = 0; n < 4; n++) { const s = P.spot(.4, { near: .6, minR: 8 }); if (s) spots.push(s); }
    for (const s of spots) if (P.world.isFree(s.x, s.z, .25)) P.put(P.pick(T), s.x, P.gy(s.x, s.z) - .004, s.z, P.gq(s.x, s.z, P.rand() * TAU, 1), .9 + P.rand() * .3);
  } },

  // ------------------------------------------------------------------ small stones, puddles
  { name: 'pebble cluster', layer: 'near', shadow: false, fn(P) {
    const cols = ['#6a665e', '#8a8478', '#5a5048', '#b8b0a0', '#7a6a58', '#d8d4cc', '#4a4844'];
    const T = [0, 1, 2, 3].map(i => { const r = RNG(1000 + i), t = new Tpl(), n = 8 + Math.floor(r() * 14);
      for (let k = 0; k < n; k++) { const a = r() * TAU, d = Math.sqrt(r()) * .22, s = .006 + r() * r() * .04;
        t.add('solid', blob(s * (.9 + r() * .4), s * (.45 + r() * .3), s * (.8 + r() * .3), 1, .25, r() * 40, 1.5), { m: mx(Math.cos(a) * d, s * .15, Math.sin(a) * d, (r() - .5) * .4, r() * TAU, (r() - .5) * .4), c: col(cols[(r() * cols.length) | 0]), a: .8, r: .55 + r() * .35 }); }
      return t.done(); });
    for (let n = 0; n < 200; n++) { const s = P.spot(.2, { near: .8, maxR: 50 }); if (!s) continue; P.put(P.pick(T), s.x, s.y - .002, s.z, P.gq(s.x, s.z, P.rand() * TAU), .7 + P.rand() * .6); }
  } },
  { name: 'stream stones', layer: 'near', shadow: false, fn(P) {
    const cols = ['#6a665c', '#7a7266', '#5e5a52', '#827a6a', '#6e6658'];
    const T = [0, 1, 2, 3, 4, 5].map(i => new Tpl().add('solid', blob(1, .38, .8, 2, .18, i * 3.3, 1.2), { c: col(cols[i % 5]), a: .6, r: .5 }).done());
    const pond = P.world.pond, list = [];
    for (let n = 0; n < 220; n++) { const a = P.rand() * TAU, d = pond.r * (.9 + P.rand() * .35), x = pond.x + Math.cos(a) * d, z = pond.z + Math.sin(a) * d; if (P.world.inWater(x, z)) continue; list.push([x, z]); }
    for (const w of P.rec.wet || []) for (let n = 0; n < 30; n++) { const a = P.rand() * TAU, d = w.r * (.8 + P.rand() * .9); list.push([w.x + Math.cos(a) * d, w.z + Math.sin(a) * d]); }
    for (const [x, z] of list) { const s = .05 + P.rand() * P.rand() * .17; P.put(P.pick(T), x, P.world.height(x, z) + s * .05, z, P.gq(x, z, P.rand() * TAU, .8, true), s); }
  } },
  { name: 'puddle', layer: 'far', shadow: false, fn(P) {
    for (let n = 0; n < 28; n++) {
      const R = .4 + P.rand() * P.rand() * 1.3, s = P.spot(R + .3, { near: .7, maxR: 55, test: (x, z) => flat(P, x, z, R).d < .045 }); if (!s) continue;
      const r = RNG(1100 + n), t = new Tpl(), f = flat(P, s.x, s.z, R), L = (f.lo + f.hi) / 2 + .012 - s.y, ph = r() * 9;
      const rad = a => R * (1 + .22 * Math.sin(a * 2 + ph) + .12 * Math.sin(a * 5 + ph * 2) + .06 * Math.sin(a * 9 + ph));
      const pos = [0, L, 0], uv = [.5, .5], idx = [], N = 36; for (let i = 0; i < N; i++) { const a = i / N * TAU, rr = rad(a); pos.push(Math.cos(a) * rr, L, Math.sin(a) * rr); uv.push(.5 + Math.cos(a) * .5, .5 + Math.sin(a) * .5); idx.push(0, 1 + (i + 1) % N, 1 + i); }
      const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); wg.setIndex(idx); wg.computeVertexNormals();
      t.add('water', wg, { c: [...col('#2a2418'), .86], r: .03, met: 0, e: 0 });
      // wet mud rim, conforming to the ground
      const mp = [], mi = [], K = 4; for (let i = 0; i < N; i++) { const a = i / N * TAU, rr = rad(a); for (let k = 0; k <= K; k++) { const d = rr * (.75 + k * .17), x = Math.cos(a) * d, z = Math.sin(a) * d; mp.push(x, P.gy(s.x + x, s.z + z) - s.y + .004, z); } }
      for (let i = 0; i < N; i++) for (let k = 0; k < K; k++) { const a = i * (K + 1) + k, b = ((i + 1) % N) * (K + 1) + k; mi.push(a, a + 1, b, a + 1, b + 1, b); }
      const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.Float32BufferAttribute(mp, 3)); mg.setIndex(mi); mg.computeVertexNormals();
      t.add('solid', mg, { c: (x, y, z) => { const d = Math.hypot(x, z) / rad(Math.atan2(z, x)); return [...mixc(col('#1c140c'), col('#3a2c1e'), smooth(.8, 1.4, d)), .9]; }, r: .3 });
      P.put(t.done(), s.x, s.y, s.z, 0); P.remember('wet', { x: s.x, z: s.z, r: R, y: s.y + L });
    }
  } },
];
