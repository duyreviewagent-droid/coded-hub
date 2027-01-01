// Crystalize — city generator. A grid of 70 m blocks between 20 m avenues (2 lanes each way + parking).
// Builds merged static meshes per material, the collider boxes the player walks on, spots for crystals,
// jump pads, street lamps / signals, the minimap picture, and the lane data the traffic drives on.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './tex.js';

export const ROAD = 20, BLOCK = 70, P = 90, WALK = 4.5, CURB = 0.15, SHOP_H = T.SHOP_H, FLOOR_H = T.FLOOR_H;
export const LANES = [2.0, 5.4], PARK_LANE = 8.4;

// ---------------------------------------------------------------------------------------------------
class Bucket {
  constructor() { this.p = []; this.n = []; this.u = []; this.i = []; this.c = 0; }
  quad(a, b, c, d, n, ua, ub, uc, ud) {
    const s = this.c;
    for (const v of [a, b, c, d]) this.p.push(v[0], v[1], v[2]);
    for (let k = 0; k < 4; k++) this.n.push(n[0], n[1], n[2]);
    this.u.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1], ud[0], ud[1]);
    this.i.push(s, s + 1, s + 2, s, s + 2, s + 3); this.c += 4;
  }
  // wall face: start corner (sx,sz), outward normal (nx,nz), length L, from y0 to y1; uv(along, y) → [u,v]
  wall(sx, sz, nx, nz, L, y0, y1, uv) {
    const rx = nz, rz = -nx, ex = sx + rx * L, ez = sz + rz * L;
    this.quad([sx, y0, sz], [ex, y0, ez], [ex, y1, ez], [sx, y1, sz], [nx, 0, nz], uv(0, y0), uv(L, y0), uv(L, y1), uv(0, y1));
  }
  top(x0, x1, z0, z1, y, s = 1, ox = 0, oz = 0) {
    this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], [(x0 + ox) / s, (z1 + oz) / s], [(x1 + ox) / s, (z1 + oz) / s], [(x1 + ox) / s, (z0 + oz) / s], [(x0 + ox) / s, (z0 + oz) / s]);
  }
  // plain box with metre UVs (scale s)
  box(x0, x1, y0, y1, z0, z1, s = 1, bottom = false) {
    const uv = (a, y) => [a / s, y / s];
    this.wall(x1, z1, 1, 0, z1 - z0, y0, y1, uv); this.wall(x0, z0, -1, 0, z1 - z0, y0, y1, uv);
    this.wall(x0, z1, 0, 1, x1 - x0, y0, y1, uv); this.wall(x1, z0, 0, -1, x1 - x0, y0, y1, uv);
    this.top(x0, x1, z0, z1, y1, s);
    if (bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
  }
  addGeo(g, m) {
    g = g.index ? g : g; const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
    const v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m), s = this.c;
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k).applyMatrix4(m); this.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(nor, k).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
      if (uv) this.u.push(uv.getX(k), uv.getY(k)); else this.u.push(0, 0);
    }
    if (g.index) for (let k = 0; k < g.index.count; k++) this.i.push(s + g.index.getX(k));
    else for (let k = 0; k < pos.count; k++) this.i.push(s + k);
    this.c += pos.count;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setIndex(this.c > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1), E = new THREE.Euler();
const mat = (x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) => M4.clone().compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

function pickWeighted(r, w) { const keys = Object.keys(w), tot = keys.reduce((a, k) => a + w[k], 0); let x = r() * tot; for (const k of keys) { x -= w[k]; if (x <= 0) return k; } return keys[0]; }

// ---------------------------------------------------------------------------------------------------
export function buildCity(st, Q8) {
  const r = T.rng(st.seed);
  const N = st.blocks, half = N * P / 2, OUT = 2; // OUT = ring of filler blocks around the playable city
  const c = i => -half + i * P;                     // road centre lines (x and z), i = 0..N
  const group = new THREE.Group();
  const B = {}; const bucket = k => (B[k] || (B[k] = new Bucket()));
  const boxes = [];                                 // colliders {x0,x1,z0,z1,y0,top}
  const spots = [];                                 // crystal candidates {x,y,z,type}
  const lamps = [], pads = [], buildings = [], signals = [];
  const trees = [];                                 // {x,y,z,s,ry}
  const props = { hydrant: [], bin: [], bench: [], planter: [] };
  const water = { on: !!st.water, z: half + 10 + WALK + 16 };  // harbor: south of this line is sea
  const snow = st.snow ? 1 : 0;
  const plaza = { x: 0, z: 0, y: 0.75 }, fountains = [], lampsPark = [], lots = []; let beaconMesh = null;
  const addBox = (x0, x1, z0, z1, top, y0 = 0, kind = 'b') => { const b = { x0, x1, z0, z1, top, y0, kind }; boxes.push(b); return b; };
  const benches = [], kiosks = [], loose = [], manholes = [];
  // bench facing (sin a, cos a); the seat is solid (hop onto it) and so is the backrest
  function addBench(x, z, a) {
    props.bench.push([x, z, a]); benches.push({ x, z, a, fx: Math.sin(a), fz: Math.cos(a) });
    const ux = Math.cos(a), uz = -Math.sin(a), bx = -Math.sin(a) * 0.22, bz = -Math.cos(a) * 0.22;
    for (const o of [-0.6, 0, 0.6]) {
      const px = x + ux * o, pz = z + uz * o;
      addBox(px - 0.3, px + 0.3, pz - 0.3, pz + 0.3, CURB + 0.48, 0, 'p');
      addBox(px + bx - 0.12, px + bx + 0.12, pz + bz - 0.12, pz + bz + 0.12, CURB + 0.92, 0, 'p');
    }
  }

  // block layout --------------------------------------------------------------------------------------
  const mid = Math.floor((N - 1) / 2);
  const types = [];
  for (let i = 0; i < N; i++) { types[i] = []; for (let j = 0; j < N; j++) types[i][j] = null; }
  types[mid][mid] = 'plaza';
  const free = () => { for (let k = 0; k < 99; k++) { const i = Math.floor(r() * N), j = Math.floor(r() * N); if (!types[i][j] && Math.abs(i - mid) + Math.abs(j - mid) > 1) return [i, j]; } return null; };
  const nParks = N >= 8 ? 3 : 2;
  for (let k = 0; k < nParks; k++) { const f = free(); if (f) types[f[0]][f[1]] = 'park'; }
  { const f = free(); if (f) types[f[0]][f[1]] = 'lot'; }
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (!types[i][j]) {
    const bx = (c(i) + c(i + 1)) / 2, bz = (c(j) + c(j + 1)) / 2, d = Math.hypot(bx, bz) / half;
    types[i][j] = d < 0.42 && r() < 0.85 ? 'tower' : d < 0.78 ? 'mid' : 'res';
  }

  // facade materials -----------------------------------------------------------------------------------
  const styleList = Object.keys(st.styles);
  const pickStyle = (pref) => {
    const w = { ...st.styles };
    if (pref === 'tower') for (const k of Object.keys(w)) if (!['glass', 'teal', 'bronze', 'panel', 'office'].includes(k)) w[k] *= 0.15;
    if (pref === 'res') for (const k of Object.keys(w)) if (['glass', 'teal', 'bronze'].includes(k)) w[k] *= 0.15;
    return pickWeighted(r, w);
  };

  // ---- building: box with facade UVs, optional shopfront ground storey, parapet, roof stuff ---------
  // blk = buildable rect of the block (to tell which walls face a street)
  function building(x0, x1, z0, z1, h, style, opts = {}) {
    const y0 = opts.y0 || 0, shop = opts.shop && y0 === 0;
    const fac = bucket('f_' + style), tw = 24, th = 28;
    const offU = Math.floor(r() * 8) / 8, offV = Math.floor(r() * 8) / 8, shopKey = 'shop' + (r() < 0.5 ? 'A' : 'B'), shopOff = Math.floor(r() * 4) / 4;
    const blk = opts.blk;
    const faces = [ // start x, start z, nx, nz, length, street-facing?
      [x1, z1, 1, 0, z1 - z0, blk && Math.abs(x1 - blk.x1) < 0.2],
      [x0, z0, -1, 0, z1 - z0, blk && Math.abs(x0 - blk.x0) < 0.2],
      [x0, z1, 0, 1, x1 - x0, blk && Math.abs(z1 - blk.z1) < 0.2],
      [x1, z0, 0, -1, x1 - x0, blk && Math.abs(z0 - blk.z0) < 0.2],
    ];
    let acc = 0;
    const base = shop ? SHOP_H : y0;
    for (const [sx, sz, nx, nz, L, street] of faces) {
      const a0 = acc;
      const uv = (a, y) => [(a + a0) / tw + offU, (y - base) / th + offV];
      if (shop && street) {
        bucket(shopKey).wall(sx, sz, nx, nz, L, 0, SHOP_H, (a, y) => [(a + a0) / 24 + shopOff, y / SHOP_H]);
        fac.wall(sx, sz, nx, nz, L, SHOP_H, h, uv);
        // cornice band between shop and floors above
        const ox = nx * 0.25, oz = nz * 0.25, rx = nz, rz = -nx;
        bucket('trim').wall(sx + ox, sz + oz, nx, nz, L, SHOP_H - 0.05, SHOP_H + 0.45, (a, y) => [a / 2, y / 2]);
        bucket('trim').quad([sx + ox, SHOP_H + 0.45, sz + oz], [sx + ox + rx * L, SHOP_H + 0.45, sz + oz + rz * L], [sx + rx * L, SHOP_H + 0.45, sz + rz * L], [sx, SHOP_H + 0.45, sz], [0, 1, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
        // awnings over some shop windows
        if (r() < 0.55) {
          const n = Math.max(1, Math.floor(L / 6));
          for (let k = 0; k < n; k++) if (r() < 0.6) {
            const a = (k + 0.5) * (L / n), wdt = Math.min(5, L / n - 0.6), cx = sx + rx * a, cz = sz + rz * a;
            const p0x = cx - rx * wdt / 2, p0z = cz - rz * wdt / 2, p1x = cx + rx * wdt / 2, p1z = cz + rz * wdt / 2, d = 1.5;
            bucket('awn').quad([p0x + nx * d, 2.9, p0z + nz * d], [p1x + nx * d, 2.9, p1z + nz * d], [p1x, 3.7, p1z], [p0x, 3.7, p0z], [nx * 0.47, 0.88, nz * 0.47], [k / 4, 0], [k / 4 + 0.25, 0], [k / 4 + 0.25, 1], [k / 4, 1]);
            bucket('awn').quad([p0x, 3.7, p0z], [p1x, 3.7, p1z], [p1x + nx * d, 2.9, p1z + nz * d], [p0x + nx * d, 2.9, p0z + nz * d], [-nx * 0.47, -0.88, -nz * 0.47], [k / 4, 1], [k / 4 + 0.25, 1], [k / 4 + 0.25, 0], [k / 4, 0]);
          }
        }
      } else fac.wall(sx, sz, nx, nz, L, y0, h, uv);
      acc += L;
    }
    // roof + parapet
    const rb = bucket('roof');
    rb.top(x0, x1, z0, z1, h, 6);
    const pt = 0.3, ph = 0.9, tr = bucket('trim');
    tr.box(x0, x1, h, h + ph, z0, z0 + pt, 2); tr.box(x0, x1, h, h + ph, z1 - pt, z1, 2);
    tr.box(x0, x0 + pt, h, h + ph, z0, z1, 2); tr.box(x1 - pt, x1, h, h + ph, z0, z1, 2);
    const b = addBox(x0, x1, z0, z1, h, y0);
    b.style = style;
    // parapet walls are solid: you have to hop over them, you can't walk through
    if (!opts.filler) { addBox(x0, x1, z0, z0 + pt, h + ph, h, 'par'); addBox(x0, x1, z1 - pt, z1, h + ph, h, 'par'); addBox(x0, x0 + pt, z0, z1, h + ph, h, 'par'); addBox(x1 - pt, x1, z0, z1, h + ph, h, 'par'); }
    if (!opts.noRoof) roofStuff(x0, x1, z0, z1, h, style, opts.tall);
    return b;
  }

  function roofStuff(x0, x1, z0, z1, h, style, tall) {
    const w = x1 - x0, d = z1 - z0, m = bucket('metal'), cc = bucket('trim');
    // AC units
    const n = Math.floor(w * d / 140);
    for (let k = 0; k < n; k++) {
      const ux = x0 + 2 + r() * (w - 5), uz = z0 + 2 + r() * (d - 4), uw = 1.4 + r() * 1.6, ud = 1.2 + r() * 1.2, uh = 0.9 + r() * 0.8;
      m.box(ux, ux + uw, h, h + uh, uz, uz + ud, 1.5); addBox(ux, ux + uw, uz, uz + ud, h + uh, h, 'p');
    }
    // stair bulkhead
    if (w > 10 && d > 10) {
      const bx = x0 + 3 + r() * (w - 9), bz = z0 + 3 + r() * (d - 8);
      cc.box(bx, bx + 3.2, h, h + 3, bz, bz + 2.6, 2); addBox(bx, bx + 3.2, bz, bz + 2.6, h + 3, h, 'p');
      if (snow) bucket('snowcap').top(bx, bx + 3.2, bz, bz + 2.6, h + 3.02, 4);
    }
    // water tank on masonry buildings
    if ((style === 'brick' || style === 'brick2' || style === 'stone') && r() < 0.55 && w > 8) {
      const tx = x0 + 2.5 + r() * (w - 5), tz = z0 + 2.5 + r() * (d - 5);
      bucket('wood').addGeo(new THREE.CylinderGeometry(1.5, 1.5, 3, 16, 1), mat(tx, h + 3.6, tz));
      bucket('wood').addGeo(new THREE.ConeGeometry(1.65, 1.1, 16), mat(tx, h + 5.65, tz));
      for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.addGeo(new THREE.CylinderGeometry(0.08, 0.08, 2.1, 5), mat(tx + lx, h + 1.05, tz + lz));
      addBox(tx - 1.5, tx + 1.5, tz - 1.5, tz + 1.5, h + 5.1, h + 2.1, 'p');
    }
    if (tall) {
      // antenna + red light
      const ax = (x0 + x1) / 2, az = (z0 + z1) / 2;
      m.addGeo(new THREE.CylinderGeometry(0.12, 0.25, 14, 6), mat(ax, h + 7, az));
      beacons.push(new THREE.Vector3(ax, h + 14.2, az));
    }
    if (snow) bucket('snowcap').top(x0 + 0.3, x1 - 0.3, z0 + 0.3, z1 - 0.3, h + 0.04, 6);
  }
  const beacons = [];

  // ---- street furniture positions per road side ------------------------------------------------------
  function sidewalkProps(i, j, X0, X1, Z0, Z1, type) {
    // lamps / trees along the 4 block edges; X0.. = block outer edge (curb line)
    const edges = [
      [X0, Z0, X1, Z0, 0, -1], [X0, Z1, X1, Z1, 0, 1], [X0, Z0, X0, Z1, -1, 0], [X1, Z0, X1, Z1, 1, 0],
    ];
    for (const [ax, az, bx, bz, nx, nz] of edges) {
      const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L;
      for (let s = 8; s < L - 7; s += 10) {
        const px = ax + dx * s, pz = az + dz * s;
        const k = Math.round((s - 8) / 10);
        if (k % 3 === 1) { // street lamp at the curb, arm over the road
          const lx = px - nx * 0.8, lz = pz - nz * 0.8;
          lamps.push({ x: lx, z: lz, nx, nz, hx: lx + nx * 2.2, hz: lz + nz * 2.2 });
          addBox(lx - 0.15, lx + 0.15, lz - 0.15, lz + 0.15, 8, 0, 'trunk');
        } else if (r() < (type === 'res' ? 0.7 : type === 'tower' ? 0.3 : 0.5)) {
          const tx = px - nx * 2.2, tz = pz - nz * 2.2;
          trees.push({ x: tx, y: CURB, z: tz, s: 0.75 + r() * 0.35, ry: r() * 6.28 });
          addBox(tx - 0.2, tx + 0.2, tz - 0.2, tz + 0.2, 3.2, 0, 'trunk');
          bucket('soil').top(tx - 0.8, tx + 0.8, tz - 0.8, tz + 0.8, CURB + 0.01, 1.6);
        } else if (r() < 0.25) {
          const hx = px - nx * 0.6, hz = pz - nz * 0.6;
          props.hydrant.push([hx, hz, nx, nz]); addBox(hx - 0.2, hx + 0.2, hz - 0.2, hz + 0.2, CURB + 0.75, 0, 'pole');
        } else if (r() < 0.3) {
          const hx = px - nx * 3.4, hz = pz - nz * 3.4;
          addBench(hx, hz, Math.atan2(nx, nz));
        } else if (r() < 0.2) {
          const hx = px - nx * 0.7, hz = pz - nz * 0.7; loose.push({ kind: 'bin', x: hx, z: hz });
        }
      }
      // a roadworks corner: a line of traffic cones on the sidewalk
      if (r() < 0.1) { const s0 = 12 + r() * (L - 30); for (let q = 0; q < 5; q++) { const s = s0 + q * 1.6; loose.push({ kind: 'cone', x: ax + dx * s - nx * 1.4, z: az + dz * s - nz * 1.4 }); } }
      // bus shelter mid-edge on some avenues (roof is reachable with a double jump)
      if (r() < 0.18 && type !== 'park') {
        const s = L / 2 + 14, px = ax + dx * s, pz = az + dz * s;
        shelter(px - nx * 1.6, pz - nz * 1.6, nx, nz);
      }
    }
  }

  function shelter(x, z, nx, nz) {
    // 4 m × 1.6 m, roof at 2.7 m, glass back facing away from road
    const along = nz !== 0, hw = 2.2, hd = 0.8;
    const x0 = x - (along ? hw : hd), x1 = x + (along ? hw : hd), z0 = z - (along ? hd : hw), z1 = z + (along ? hd : hw);
    const m = bucket('metal');
    for (const [px, pz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) { m.box(px - 0.05, px + 0.05, CURB, 2.6, pz - 0.05, pz + 0.05, 1); addBox(px - 0.08, px + 0.08, pz - 0.08, pz + 0.08, 2.5, 0, 'trunk'); }
    m.box(x0 - 0.1, x1 + 0.1, 2.6, 2.75, z0 - 0.1, z1 + 0.1, 2);
    // back glass on the side away from the road
    const bx = x - nx * hd, bz = z - nz * hd;
    if (along) bucket('glass').box(x0, x1, CURB + 0.2, 2.5, bz - 0.02, bz + 0.02, 2); else bucket('glass').box(bx - 0.02, bx + 0.02, CURB + 0.2, 2.5, z0, z1, 2);
    bucket('trim').box(x0 + 0.3, x1 - 0.3, CURB + 0.4, CURB + 0.5, along ? bz - 0.35 * nz - 0.2 : z0 + 0.3, along ? bz - 0.35 * nz + 0.2 : z1 - 0.3, 1);
    addBox(x0 - 0.1, x1 + 0.1, z0 - 0.1, z1 + 0.1, 2.75, 2.5, 'p');
    if (along) addBox(x0, x1, bz - 0.05, bz + 0.05, 2.5, 0, 'p'); else addBox(bx - 0.05, bx + 0.05, z0, z1, 2.5, 0, 'p');
    if (snow) bucket('snowcap').top(x0 - 0.1, x1 + 0.1, z0 - 0.1, z1 + 0.1, 2.78, 3);
    spots.push({ x, y: 2.75, z, type: 'shelter' });
  }

  function kiosk(x, z, ry = 0) {
    const w = 3.2, d = 2.6, h = 3.0, m = bucket('kiosk');
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    m.box(x0, x1, CURB, h, z0, z1, 2);
    bucket('metal').box(x0 - 0.35, x1 + 0.35, h, h + 0.2, z0 - 0.35, z1 + 0.35, 2);
    bucket('awn').quad([x0, 2.4, z1 + 1.2], [x1, 2.4, z1 + 1.2], [x1, 2.95, z1], [x0, 2.95, z1], [0, 0.9, 0.43], [0, 0], [0.5, 0], [0.5, 1], [0, 1]);
    bucket('awn').quad([x0, 2.95, z1], [x1, 2.95, z1], [x1, 2.4, z1 + 1.2], [x0, 2.4, z1 + 1.2], [0, -0.9, -0.43], [0, 1], [0.5, 1], [0.5, 0], [0, 0]);
    bucket('shopwin').wall(x0 + 0.3, z1 + 0.01, 0, 1, w - 0.6, 1.0, 2.2, (a, y) => [a / (w - 0.6), (y - 1) / 1.2]);
    addBox(x0, x1, z0, z1, h, 0, 'k'); addBox(x0 - 0.35, x1 + 0.35, z0 - 0.35, z1 + 0.35, h + 0.2, h, 'k');
    const trade = ['coffee', 'snacks', 'maps'][kiosks.length % 3];
    bucket('ks_' + trade).wall(x0 + 0.5, z1 + 0.012, 0, 1, w - 1, 2.28, 2.78, (a, y) => [a / (w - 1), (y - 2.28) / 0.5]);
    kiosks.push({ x, z: z1 + 1.3, fx: 0, fz: 1, trade });
    if (snow) bucket('snowcap').top(x0 - 0.35, x1 + 0.35, z0 - 0.35, z1 + 0.35, h + 0.23, 3);
    spots.push({ x, y: h + 0.2, z, type: 'kiosk' });
  }

  // ---- blocks ------------------------------------------------------------------------------------------
  const blockInfo = [];
  const allBlocks = []; // incl. filler ring
  for (let i = -OUT; i < N + OUT; i++) for (let j = -OUT; j < N + OUT; j++) {
    const X0 = c(i) + ROAD / 2, X1 = c(i + 1) - ROAD / 2, Z0 = c(j) + ROAD / 2, Z1 = c(j + 1) - ROAD / 2;
    const inside = i >= 0 && j >= 0 && i < N && j < N;
    if (water.on && Z0 > half) continue;            // the sea
    allBlocks.push({ X0, X1, Z0, Z1, inside });
  }
  // slabs (sidewalk + curb)
  const swB = bucket('sidewalk'), curbB = bucket('curb');
  for (const bl of allBlocks) {
    swB.top(bl.X0, bl.X1, bl.Z0, bl.Z1, CURB, 6);
    const uv = (a, y) => [a / 2, y * 2];
    curbB.wall(bl.X1, bl.Z1, 1, 0, bl.Z1 - bl.Z0, 0, CURB, uv); curbB.wall(bl.X0, bl.Z0, -1, 0, bl.Z1 - bl.Z0, 0, CURB, uv);
    curbB.wall(bl.X0, bl.Z1, 0, 1, bl.X1 - bl.X0, 0, CURB, uv); curbB.wall(bl.X1, bl.Z0, 0, -1, bl.X1 - bl.X0, 0, CURB, uv);
  }
  // harbor promenade + piers
  if (water.on) {
    const pz0 = half + ROAD / 2, pz1 = water.z;
    const X0 = c(-OUT) + ROAD / 2, X1 = c(N + OUT) - ROAD / 2;
    swB.top(X0, X1, pz0, pz1, CURB, 6);
    curbB.wall(X0, pz0, 0, -1, X1 - X0, 0, CURB, (a, y) => [a / 2, y * 2]);
    bucket('quay').wall(X0, pz1, 0, 1, X1 - X0, -3, CURB, (a, y) => [a / 4, y / 4]);
    // railing bollards
    for (let x = X0 + 2; x < X1; x += 4) { bucket('metal').addGeo(new THREE.CylinderGeometry(0.18, 0.22, 0.7, 8), mat(x, CURB + 0.35, pz1 - 0.5)); }
    const nP = 3 + Math.floor(r() * 2);
    for (let k = 0; k < nP; k++) {
      const px = -half + (k + 0.5) * (2 * half / nP) + (r() - 0.5) * 20, len = 30 + r() * 25, w = 5;
      const pb = bucket('wood');
      pb.box(px - w / 2, px + w / 2, 0.15, 0.55, pz1, pz1 + len, 2);
      for (let z = pz1 + 3; z < pz1 + len; z += 5) for (const sx of [-1, 1]) pb.addGeo(new THREE.CylinderGeometry(0.22, 0.22, 4, 8), mat(px + sx * (w / 2 - 0.2), -1.5, z));
      addBox(px - w / 2, px + w / 2, pz1 - 0.1, pz1 + len, 0.55, -3, 'pier');
      spots.push({ x: px, y: 0.55, z: pz1 + len - 2, type: 'pier' });
      // containers + crates on a couple of piers
      if (k % 2 === 0) {
        const cz = pz1 + 6 + r() * 8; const ch = 2.6;
        const cb = bucket('container' + (k % 4 === 0 ? 'A' : 'B'));
        cb.box(px - 1.25, px + 1.25, 0.55, 0.55 + ch, cz, cz + 6, 3); addBox(px - 1.25, px + 1.25, cz, cz + 6, 0.55 + ch, 0, 'k');
      }
    }
  }

  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const X0 = c(i) + ROAD / 2, X1 = c(i + 1) - ROAD / 2, Z0 = c(j) + ROAD / 2, Z1 = c(j + 1) - ROAD / 2;
    const blk = { x0: X0 + WALK, x1: X1 - WALK, z0: Z0 + WALK, z1: Z1 - WALK };
    const type = types[i][j];
    blockInfo.push({ i, j, type, X0, X1, Z0, Z1, blk });
    sidewalkProps(i, j, X0, X1, Z0, Z1, type);
    const hs = st.height;
    if (type === 'plaza') {
      bucket('paving').top(blk.x0, blk.x1, blk.z0, blk.z1, CURB + 0.01, 4);
      const cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2;
      // planters + trees ring
      for (let k = 0; k < 8; k++) {
        const a = k / 8 * Math.PI * 2 + Math.PI / 8, tx = cx + Math.cos(a) * 21, tz = cz + Math.sin(a) * 21;
        bucket('trim').box(tx - 1.4, tx + 1.4, CURB, CURB + 0.6, tz - 1.4, tz + 1.4, 1); addBox(tx - 1.4, tx + 1.4, tz - 1.4, tz + 1.4, CURB + 0.6, 0, 'p');
        bucket('soil').top(tx - 1.2, tx + 1.2, tz - 1.2, tz + 1.2, CURB + 0.62, 2);
        trees.push({ x: tx, y: CURB + 0.6, z: tz, s: 0.95 + r() * 0.2, ry: r() * 6 });
      }
      kiosk(blk.x0 + 5, blk.z0 + 5); kiosk(blk.x1 - 5, blk.z1 - 6);
      for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2, bx = cx + Math.cos(a) * 14, bz = cz + Math.sin(a) * 14; addBench(bx, bz, Math.atan2(-Math.cos(a), -Math.sin(a))); }
      plaza.x = cx; plaza.z = cz;
      // stepped round platform for the portal
      const pb = bucket('paving2');
      pb.addGeo(new THREE.CylinderGeometry(9.5, 9.8, 0.3, 48, 1), mat(cx, CURB + 0.15, cz));
      pb.addGeo(new THREE.CylinderGeometry(7.2, 7.5, 0.3, 48, 1), mat(cx, CURB + 0.45, cz));
      addBox(cx - 9.2, cx + 9.2, cz - 9.2, cz + 9.2, CURB + 0.3, 0, 'p');
      addBox(cx - 7, cx + 7, cz - 7, cz + 7, CURB + 0.6, 0, 'p');
      plaza.y = CURB + 0.6;
      continue;
    }
    if (type === 'park') {
      bucket('grass').top(blk.x0, blk.x1, blk.z0, blk.z1, CURB + 0.02, 8);
      const cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2, pw = 3;
      // cross paths + ring
      bucket('path').top(cx - pw / 2, cx + pw / 2, blk.z0, blk.z1, CURB + 0.03, 4);
      bucket('path').top(blk.x0, blk.x1, cz - pw / 2, cz + pw / 2, CURB + 0.03, 4);
      // fountain
      const fb = bucket('trim');
      fb.addGeo(new THREE.CylinderGeometry(5, 5.2, 0.7, 40, 1, true), mat(cx, CURB + 0.35, cz));
      fb.addGeo(new THREE.CylinderGeometry(4.6, 4.6, 0.7, 40, 1, true), mat(cx, CURB + 0.35, cz, 0, -1, 1, 1));
      fb.addGeo(new THREE.RingGeometry(4.6, 5, 40), mat(cx, CURB + 0.7, cz, 0, 1, 1, 1, -Math.PI / 2));
      fb.addGeo(new THREE.CylinderGeometry(0.6, 0.9, 2.2, 16), mat(cx, CURB + 1.1, cz));
      fb.addGeo(new THREE.CylinderGeometry(1.8, 0.5, 0.35, 24), mat(cx, CURB + 2.2, cz));
      fountains.push({ x: cx, z: cz, y: CURB + 0.55, r: 4.55 });
      for (const [a, b2] of [[0, 1], [2, 3]]) { /* ring colliders: 4 thin boxes around basin */ }
      addBox(cx - 5.1, cx + 5.1, cz + 4.4, cz + 5.1, CURB + 0.7, 0, 'p'); addBox(cx - 5.1, cx + 5.1, cz - 5.1, cz - 4.4, CURB + 0.7, 0, 'p');
      addBox(cx - 5.1, cx - 4.4, cz - 4.4, cz + 4.4, CURB + 0.7, 0, 'p'); addBox(cx + 4.4, cx + 5.1, cz - 4.4, cz + 4.4, CURB + 0.7, 0, 'p');
      addBox(cx - 0.7, cx + 0.7, cz - 0.7, cz + 0.7, CURB + 2.03, 0, 'trunk'); addBox(cx - 1.35, cx + 1.35, cz - 1.35, cz + 1.35, CURB + 2.38, CURB + 2.03, 'p');
      spots.push({ x: cx, y: CURB + 2.4, z: cz, type: 'fountain' });
      const nT = 24;
      for (let k = 0; k < nT; k++) {
        const tx = blk.x0 + 3 + r() * (blk.x1 - blk.x0 - 6), tz = blk.z0 + 3 + r() * (blk.z1 - blk.z0 - 6);
        if (Math.abs(tx - cx) < 4 || Math.abs(tz - cz) < 4 || Math.hypot(tx - cx, tz - cz) < 9) continue;
        trees.push({ x: tx, y: CURB, z: tz, s: 0.9 + r() * 0.6, ry: r() * 6 }); addBox(tx - 0.25, tx + 0.25, tz - 0.25, tz + 0.25, 3.5, 0, 'trunk');
      }
      for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; addBench(cx + Math.cos(a) * 8, cz + Math.sin(a) * 8, Math.atan2(-Math.cos(a), -Math.sin(a))); }
      for (let k = 0; k < 2; k++) loose.push({ kind: 'ball', x: cx + (r() - 0.5) * 40, z: cz + 12 + r() * 10 });
      for (const [dx, dz] of [[-1, -1], [1, 1]]) lampsPark.push([cx + dx * 9.5, cz + dz * 2.6]);
      kiosk(blk.x0 + 6, blk.z1 - 6);
      spots.push({ x: blk.x1 - 6, y: CURB, z: blk.z0 + 6, type: 'park' });
      continue;
    }
    if (type === 'lot') {
      const lb = bucket('lotlines');
      for (let x = blk.x0 + 2; x < blk.x1 - 2; x += 2.8) { lb.top(x, x + 0.12, blk.z0 + 2, blk.z0 + 7.5, CURB + 0.02, 1); lb.top(x, x + 0.12, blk.z1 - 7.5, blk.z1 - 2, CURB + 0.02, 1); lb.top(x, x + 0.12, (blk.z0 + blk.z1) / 2 - 5.5, (blk.z0 + blk.z1) / 2 + 5.5, CURB + 0.02, 1); }
      bucket('lotasph').top(blk.x0, blk.x1, blk.z0, blk.z1, CURB + 0.01, 8);
      lots.push({ blk, rows: [blk.z0 + 4.75, (blk.z0 + blk.z1) / 2 - 2.75, (blk.z0 + blk.z1) / 2 + 2.75, blk.z1 - 4.75] });
      kiosk(blk.x1 - 3, (blk.z0 + blk.z1) / 2 + 13);
      // a low garage you can hop on
      const gx0 = blk.x0 + 1, gz0 = blk.z0 + 9.5;
      building(gx0, gx0 + 12, gz0, gz0 + 8, 3.3, 'office', { noRoof: true });
      spots.push({ x: gx0 + 6, y: 3.3, z: gz0 + 4, type: 'garage' });
      spots.push({ x: (blk.x0 + blk.x1) / 2, y: CURB, z: (blk.z0 + blk.z1) / 2, type: 'lot' });
      continue;
    }
    if (type === 'tower') {
      // 1, 2 or 4 lots; podium + tower; sometimes a pocket plaza instead of a lot
      const split = r() < 0.4 ? 1 : r() < 0.6 ? 2 : 4, g = 5;
      const lots2 = [];
      const W = blk.x1 - blk.x0, D = blk.z1 - blk.z0;
      if (split === 1) lots2.push([blk.x0, blk.x1, blk.z0, blk.z1]);
      else if (split === 2) { if (r() < 0.5) { lots2.push([blk.x0, blk.x0 + W / 2 - g / 2, blk.z0, blk.z1], [blk.x0 + W / 2 + g / 2, blk.x1, blk.z0, blk.z1]); } else { lots2.push([blk.x0, blk.x1, blk.z0, blk.z0 + D / 2 - g / 2], [blk.x0, blk.x1, blk.z0 + D / 2 + g / 2, blk.z1]); } }
      else for (const a of [0, 1]) for (const b of [0, 1]) lots2.push([blk.x0 + a * (W / 2 + g / 2), blk.x0 + a * (W / 2 + g / 2) + W / 2 - g / 2, blk.z0 + b * (D / 2 + g / 2), blk.z0 + b * (D / 2 + g / 2) + D / 2 - g / 2]);
      if (split > 1) { bucket('paving').top(blk.x0, blk.x1, blk.z0, blk.z1, CURB + 0.005, 4); spots.push({ x: split === 4 ? (blk.x0 + blk.x1) / 2 : (blk.x0 + blk.x1) / 2 + (r() - 0.5) * 20, y: CURB, z: (blk.z0 + blk.z1) / 2, type: 'alley' }); for (let q = 0; q < 3; q++) loose.push({ kind: q ? 'box' : 'bag', x: (blk.x0 + blk.x1) / 2 + (q - 1) * 0.8 + 1, z: (blk.z0 + blk.z1) / 2 + 1.6 }); }
      let plazaUsed = split === 4 && r() < 0.5;
      for (const [x0, x1, z0, z1] of lots2) {
        if (plazaUsed) { // pocket plaza
          plazaUsed = false;
          bucket('paving2').top(x0, x1, z0, z1, CURB + 0.02, 4);
          const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
          kiosk(cx, cz);
          for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const tx = cx + dx * (x1 - x0) * 0.32, tz = cz + dz * (z1 - z0) * 0.32; trees.push({ x: tx, y: CURB, z: tz, s: 0.9, ry: r() * 6 }); addBox(tx - 0.25, tx + 0.25, tz - 0.25, tz + 0.25, 3.5, 0, 'trunk'); }
          continue;
        }
        const podF = 1 + Math.floor(r() * 3), podH = SHOP_H + (podF - 1) * FLOOR_H;
        const style = pickStyle('tower');
        const floors = Math.round((10 + r() * 26) * hs * (1.15 - Math.hypot((x0 + x1) / 2, (z0 + z1) / 2) / half * 0.6));
        building(x0, x1, z0, z1, podH, r() < 0.5 ? style : pickStyle('mid'), { shop: true, blk, noRoof: true });
        const ins = 2 + r() * 4, tx0 = x0 + ins, tx1 = x1 - ins, tz0 = z0 + ins, tz1 = z1 - ins;
        if (tx1 - tx0 > 9 && tz1 - tz0 > 9) {
          const th = podH + floors * FLOOR_H;
          const b = building(tx0, tx1, tz0, tz1, th, style, { y0: podH, tall: th > 90 });
          buildings.push({ ...b, street: true });
          // setback crown on some
          if (r() < 0.35 && tx1 - tx0 > 16) { const s2 = 3; building(tx0 + s2, tx1 - s2, tz0 + s2, tz1 - s2, th + (4 + Math.floor(r() * 6)) * FLOOR_H, style, { y0: th, tall: true }); }
        }
        buildings.push({ x0, x1, z0, z1, top: podH, street: true, low: true });
        spots.push({ x: x0 + 2, y: podH, z: z0 + 2, type: 'podium', b: { x0, x1, z0, z1, top: podH } });
      }
      continue;
    }
    // mid / res: perimeter lots around a courtyard
    const D = (type === 'res' ? 13 : 16) + Math.floor(r() * 3) * 3;
    const fl = type === 'res' ? [2, 6] : [4, 12];
    const strips = [
      { a0: blk.x0, a1: blk.x1, fixed0: blk.z0, fixed1: blk.z0 + D, ax: 'x' },
      { a0: blk.x0, a1: blk.x1, fixed0: blk.z1 - D, fixed1: blk.z1, ax: 'x' },
      { a0: blk.z0 + D, a1: blk.z1 - D, fixed0: blk.x0, fixed1: blk.x0 + D, ax: 'z' },
      { a0: blk.z0 + D, a1: blk.z1 - D, fixed0: blk.x1 - D, fixed1: blk.x1, ax: 'z' },
    ];
    const forced = Math.floor(r() * 4);
    let courtyard = true;
    strips.forEach((s, si) => {
      let a = s.a0; const gapAt = si === forced ? s.a0 + (s.a1 - s.a0) * (0.3 + r() * 0.4) : Infinity; let gapDone = false;
      while (a < s.a1 - 4) {
        let w = (3 + Math.floor(r() * 5)) * 3;
        if (s.a1 - a - w < 9) w = s.a1 - a;
        if (!gapDone && a + w > gapAt) { // alley into the courtyard
          gapDone = true; const gw = 4.5;
          const ax0 = a, ax1 = a + gw;
          if (s.ax === 'x') spots.push({ x: (ax0 + ax1) / 2, y: CURB, z: (s.fixed0 + s.fixed1) / 2, type: 'alley' });
          else spots.push({ x: (s.fixed0 + s.fixed1) / 2, y: CURB, z: (ax0 + ax1) / 2, type: 'alley' });
          // clutter against one alley wall: boxes and trash bags
          for (let q = 0; q < 2 + Math.floor(r() * 3); q++) {
            const along = s.fixed0 + 2 + r() * (s.fixed1 - s.fixed0 - 4), side = ax0 + 0.55 + (r() < 0.5 ? 0 : gw - 1.1);
            const kind = r() < 0.6 ? 'box' : 'bag';
            if (s.ax === 'x') loose.push({ kind, x: side, z: along }); else loose.push({ kind, x: along, z: side });
          }
          a += gw; continue;
        }
        const floors = fl[0] + Math.floor(r() * (fl[1] - fl[0] + 1) * hs);
        const h = SHOP_H + Math.max(1, floors - 1) * FLOOR_H;
        const style = pickStyle(type);
        const dep = s.fixed1 - s.fixed0 - (r() < 0.3 ? 3 : 0);
        let b;
        const shop = type === 'mid' ? r() < 0.85 : r() < 0.35;
        if (s.ax === 'x') { const z0 = s.fixed0 === blk.z0 ? s.fixed0 : s.fixed1 - dep, z1 = s.fixed0 === blk.z0 ? s.fixed0 + dep : s.fixed1; b = building(a, Math.min(a + w, s.a1), z0, z1, h, style, { shop, blk }); }
        else { const x0 = s.fixed0 === blk.x0 ? s.fixed0 : s.fixed1 - dep, x1 = s.fixed0 === blk.x0 ? s.fixed0 + dep : s.fixed1; b = building(x0, x1, a, Math.min(a + w, s.a1), h, style, { shop, blk }); }
        buildings.push({ ...b, street: true, low: h < 26 });
        a += w;
        if (r() < 0.12 && a < s.a1 - 12) { a += 3; }
      }
    });
    if (courtyard) {
      const cx0 = blk.x0 + D, cx1 = blk.x1 - D, cz0 = blk.z0 + D, cz1 = blk.z1 - D;
      bucket('grass').top(cx0 + 1, cx1 - 1, cz0 + 1, cz1 - 1, CURB + 0.02, 8);
      const tx = (cx0 + cx1) / 2 + (r() - 0.5) * 4, tz = (cz0 + cz1) / 2 + (r() - 0.5) * 4;
      trees.push({ x: tx, y: CURB, z: tz, s: 1.1, ry: r() * 6 }); addBox(tx - 0.25, tx + 0.25, tz - 0.25, tz + 0.25, 3.5, 0, 'trunk');
      spots.push({ x: (cx0 + cx1) / 2 + 3, y: CURB, z: (cz0 + cz1) / 2 - 3, type: 'courtyard' });
      if (r() < 0.6) loose.push({ kind: 'ball', x: (cx0 + cx1) / 2 - 4, z: (cz0 + cz1) / 2 + 3 });
      for (let q = 0; q < 3; q++) loose.push({ kind: 'box', x: cx0 + 1.5 + q * 0.75, z: cz1 - 1.5 - (q % 2) * 0.7 });
    }
  }

  // filler ring (no props, cheaper)
  for (const bl of allBlocks) if (!bl.inside) {
    const blk = { x0: bl.X0 + WALK, x1: bl.X1 - WALK, z0: bl.Z0 + WALK, z1: bl.Z1 - WALK };
    const nx = 2 + Math.floor(r() * 2), nz = 2 + Math.floor(r() * 2);
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
      const x0 = blk.x0 + a * (blk.x1 - blk.x0) / nx, x1 = blk.x0 + (a + 1) * (blk.x1 - blk.x0) / nx, z0 = blk.z0 + b * (blk.z1 - blk.z0) / nz, z1 = blk.z0 + (b + 1) * (blk.z1 - blk.z0) / nz;
      const floors = Math.floor((3 + r() * 9) * st.height);
      building(x0, x1, z0, z1, SHOP_H + floors * FLOOR_H, pickStyle('res'), { shop: r() < 0.5, blk, noRoof: true, filler: true });
    }
  }

  // ---- road markings ----------------------------------------------------------------------------------
  const mkW = bucket('markW'), mkY = bucket('markY');
  const E0 = c(-OUT), E1 = c(N + OUT);
  const eps = 0.02;
  const strip = (bk, along, axis, fixed, a0, a1, off0, off1) => {
    if (axis === 'x') bk.top(a0, a1, fixed + off0, fixed + off1, eps, 1); else bk.top(fixed + off0, fixed + off1, a0, a1, eps, 1);
  };
  for (let k = -OUT; k <= N + OUT; k++) {
    const f = c(k);
    for (const axis of ['x', 'z']) {
      if (axis === 'x' && water.on && f > half) continue;
      const zEnd = water.on ? half : E1;
      for (let s = -OUT; s < N + OUT; s++) {
        const a0 = c(s) + ROAD / 2, a1 = c(s + 1) - ROAD / 2;
        if (axis === 'z' && water.on && a0 > half) continue;
        // double yellow
        strip(mkY, 0, axis, f, a0, a1, -0.25, -0.12); strip(mkY, 0, axis, f, a0, a1, 0.12, 0.25);
        // white edge lines (parking lane boundary)
        strip(mkW, 0, axis, f, a0 + 6, a1 - 6, -7.2, -7.08); strip(mkW, 0, axis, f, a0 + 6, a1 - 6, 7.08, 7.2);
        // manholes between the lanes, some steaming
        if (r() < 0.55) { const mu = a0 + 12 + r() * (a1 - a0 - 24), mo = (r() < 0.5 ? -1 : 1) * 3.7; manholes.push(axis === 'x' ? { x: mu, z: f + mo } : { x: f + mo, z: mu }); }
        // lane dashes
        for (let d = a0 + 5; d < a1 - 6; d += 9) { strip(mkW, 0, axis, f, d, d + 3, -3.78, -3.62); strip(mkW, 0, axis, f, d, d + 3, 3.62, 3.78); }
        // crosswalks + stop lines at both ends
        for (const [e0, e1, stopA, side] of [[a0 + 0.6, a0 + 3.6, a0 + 4.2, -1], [a1 - 3.6, a1 - 0.6, a1 - 4.7, 1]]) {
          for (let w = -9.2; w < 9.2; w += 1.1) strip(mkW, 0, axis, f, e0, e1, w, w + 0.55);
          // stop line on the lanes approaching this intersection (right-hand traffic)
          // along +axis traffic approaches the far end (side 1): on +x roads it uses z>f; on +z roads x<f
          const posSide = axis === 'x' ? (side === 1 ? 1 : -1) : (side === 1 ? -1 : 1);
          if (posSide > 0) strip(mkW, 0, axis, f, stopA, stopA + 0.5, 0.3, 7.1); else strip(mkW, 0, axis, f, stopA, stopA + 0.5, -7.1, -0.3);
        }
      }
    }
  }

  // ground: one big asphalt plane
  const groundSize = (E1 - E0) + 400;
  const groundB = bucket('asphalt');
  groundB.top(E0 - 200, E1 + 200, E0 - 200, water.on ? water.z : E1 + 200, 0, 7);

  // ---- materials ---------------------------------------------------------------------------------------
  const night = st.night, emissI = night ? 1.15 : st.dusk ? 0.45 : 0.0;
  const MAT = {};
  for (const s of styleList.concat(['office'])) {
    if (MAT['f_' + s]) continue;
    const f = T.facade(s, st.seed + s.length * 131, st.warm);
    MAT['f_' + s] = new THREE.MeshStandardMaterial({ map: f.map, normalMap: f.normal, roughnessMap: f.orm, metalnessMap: f.orm, roughness: 1, metalness: 1, emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: emissI });
  }
  for (const k of ['A', 'B']) {
    const f = T.shopfront(st.seed + k.charCodeAt(0));
    MAT['shop' + k] = new THREE.MeshStandardMaterial({ map: f.map, normalMap: f.normal, roughnessMap: f.orm, metalnessMap: f.orm, roughness: 1, metalness: 1, emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: night ? 1.6 : st.dusk ? 0.8 : 0.25 });
  }
  const as = T.asphalt(st.seed + 5, st.wet);
  MAT.asphalt = new THREE.MeshStandardMaterial({ map: as.map, normalMap: as.normal, roughnessMap: as.orm, roughness: 1, metalness: 0, envMapIntensity: st.wet ? 1.4 : 1 });
  const sw = T.sidewalk(st.seed + 7, snow ? '#c9ccd0' : st.dry ? '#c4ad8e' : '#aaa59b');
  MAT.sidewalk = new THREE.MeshStandardMaterial({ map: sw.map, normalMap: sw.normal, roughness: st.wet ? 0.45 : 0.85, metalness: 0 });
  const pv = T.sidewalk(st.seed + 9, snow ? '#d4d6d8' : '#b8ad9a');
  MAT.paving = new THREE.MeshStandardMaterial({ map: pv.map, normalMap: pv.normal, roughness: st.wet ? 0.4 : 0.8 });
  const pv2 = T.sidewalk(st.seed + 11, '#8e8a84');
  MAT.paving2 = new THREE.MeshStandardMaterial({ map: pv2.map, normalMap: pv2.normal, roughness: st.wet ? 0.35 : 0.75 });
  const gr = T.grass(st.seed + 13, st.dry, snow);
  MAT.grass = new THREE.MeshStandardMaterial({ map: gr.map, normalMap: gr.normal, roughness: snow ? 0.7 : 0.95 });
  MAT.curb = new THREE.MeshStandardMaterial({ map: T.concrete(st.seed + 1, '#a8a49c'), roughness: 0.8 });
  MAT.trim = new THREE.MeshStandardMaterial({ map: T.concrete(st.seed + 2, st.dry ? '#c8b392' : '#b5b0a6'), roughness: 0.8 });
  MAT.quay = new THREE.MeshStandardMaterial({ map: T.concrete(st.seed + 3, '#77736b'), roughness: 0.9 });
  const rf = T.roof(st.seed + 15, snow);
  MAT.roof = new THREE.MeshStandardMaterial({ map: rf.map, normalMap: rf.normal, roughness: st.wet && !snow ? 0.35 : 0.9 });
  MAT.snowcap = new THREE.MeshStandardMaterial({ color: 0xf2f5f8, roughness: 0.65 });
  MAT.metal = new THREE.MeshStandardMaterial({ color: 0x6e7175, roughness: 0.45, metalness: 0.8 });
  MAT.wood = new THREE.MeshStandardMaterial({ color: 0x6b5038, roughness: 0.85 });
  MAT.soil = new THREE.MeshStandardMaterial({ color: 0x3a2c20, roughness: 1 });
  MAT.glass = new THREE.MeshStandardMaterial({ color: 0x9fb5c0, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.25, depthWrite: false });
  MAT.awn = new THREE.MeshStandardMaterial({ map: T.awning(st.seed + 17), roughness: 0.9, side: THREE.DoubleSide });
  MAT.kiosk = new THREE.MeshStandardMaterial({ color: 0x2f5a4a, roughness: 0.6, metalness: 0.3 });
  MAT.shopwin = new THREE.MeshStandardMaterial({ color: 0x223, roughness: 0.1, metalness: 0.5, emissive: 0xffc890, emissiveIntensity: night ? 1.4 : 0.15 });
  MAT.markW = new THREE.MeshStandardMaterial({ color: 0xd8d8d2, roughness: st.wet ? 0.3 : 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  MAT.markY = new THREE.MeshStandardMaterial({ color: 0xd8a420, roughness: st.wet ? 0.3 : 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  MAT.containerA = new THREE.MeshStandardMaterial({ color: 0xa8392a, roughness: 0.6, metalness: 0.5 });
  MAT.containerB = new THREE.MeshStandardMaterial({ color: 0x24608f, roughness: 0.6, metalness: 0.5 });
  if (snow) { MAT.asphalt.color = new THREE.Color(0xc8ccd2); }
  MAT.lotasph = MAT.asphalt.clone(); MAT.path = MAT.paving.clone(); MAT.lotlines = MAT.markW.clone();
  const lift = (m, k) => { m.polygonOffset = true; m.polygonOffsetFactor = -k; m.polygonOffsetUnits = -k * 2; };
  for (const k of ['paving', 'paving2', 'grass', 'lotasph']) lift(MAT[k], 1);
  for (const k of ['path', 'soil', 'lotlines']) lift(MAT[k], 3);
  lift(MAT.markW, 2); lift(MAT.markY, 2);
  for (const t of ['coffee', 'snacks', 'maps']) { const sg = kioskSign(t); MAT['ks_' + t] = new THREE.MeshStandardMaterial({ map: sg, roughness: 0.5, emissive: 0xffffff, emissiveMap: sg, emissiveIntensity: night ? 0.9 : st.dusk ? 0.4 : 0.08 }); }

  for (const k of Object.keys(B)) {
    if (!MAT[k]) { console.warn('no material', k); continue; }
    const m = new THREE.Mesh(B[k].geometry(), MAT[k]);
    m.castShadow = !['asphalt', 'sidewalk', 'markW', 'markY', 'lotlines', 'grass', 'paving', 'path', 'soil', 'lotasph', 'glass'].includes(k);
    m.receiveShadow = true; m.matrixAutoUpdate = false;
    group.add(m);
  }

  // ---- instanced props: trees, lamps, benches, hydrants, bins ----------------------------------------
  const inst = (geo, material, list, fn, shadow = true) => {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geo, material, list.length);
    list.forEach((it, k) => im.setMatrixAt(k, fn(it)));
    im.castShadow = shadow; im.receiveShadow = true; im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
    group.add(im); return im;
  };
  const treeModel = makeTree(st.trees, r, snow);
  // level of detail by quality: drop a share of trees on low
  const treeList = Q8.trees < 1 ? trees.filter((_, k) => k % 2 === 0) : trees;
  for (const part of treeModel) inst(part.geo, part.mat, treeList, t => mat(t.x, t.y, t.z, t.ry, t.s, t.s, t.s), part.shadow);

  // street lamps
  const lampPole = new THREE.Group();
  const poleGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.09, 0.14, 8, 8).translate(0, 4, 0),
    new THREE.CylinderGeometry(0.2, 0.24, 0.6, 8).translate(0, 0.3, 0),
    new THREE.CylinderGeometry(0.05, 0.06, 2.3, 6).rotateZ(Math.PI / 2).translate(1.15, 7.85, 0),
    new THREE.BoxGeometry(0.75, 0.16, 0.36).translate(2.2, 7.8, 0),
  ]);
  const allLamps = lamps.concat(lampsPark.map(([x, z]) => ({ x, z, nx: 0, nz: 0, hx: x, hz: z, park: true })));
  inst(poleGeo, MAT.metal, lamps, l => mat(l.x, CURB, l.z, Math.atan2(-l.nz, l.nx)));
  const parkPole = mergeGeometries([new THREE.CylinderGeometry(0.07, 0.1, 4, 8).translate(0, 2, 0), new THREE.CylinderGeometry(0.18, 0.12, 0.25, 8).translate(0, 4.1, 0)]);
  inst(parkPole, MAT.metal, lampsPark, ([x, z]) => mat(x, CURB, z));
  const lensMat = new THREE.MeshStandardMaterial({ color: 0xfff6e8, emissive: 0xffd9a0, emissiveIntensity: night ? 6 : st.dusk ? 2.5 : 0.05, roughness: 0.3 });
  inst(new THREE.BoxGeometry(0.6, 0.04, 0.28), lensMat, lamps, l => mat(l.hx, CURB + 7.71, l.hz, Math.atan2(-l.nz, l.nx)), false);
  inst(new THREE.SphereGeometry(0.28, 12, 8), lensMat, lampsPark, ([x, z]) => mat(x, CURB + 4.4, z), false);
  for (const l of lamps) l.y = CURB + 7.6; for (const l of allLamps) if (l.park) l.y = CURB + 4.3;

  // light pools on the ground under each lamp (night/dusk) — cheap fake lighting that reads as real
  if (night || st.dusk) {
    const poolTex = T.radial('rgba(255,200,130,0.9)', 'rgba(255,200,130,0)');
    const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: night ? (st.wet ? 0.65 : 0.5) : 0.18, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: true });
    inst(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), poolMat, allLamps, l => mat(l.hx, (l.park ? CURB : 0) + 0.05, l.hz, 0, l.park ? 9 : 15, 1, l.park ? 9 : 15), false);
  }

  const benchGeo = mergeGeometries([
    new THREE.BoxGeometry(1.8, 0.06, 0.45).translate(0, 0.45, 0), new THREE.BoxGeometry(1.8, 0.4, 0.05).translate(0, 0.72, -0.22),
    new THREE.BoxGeometry(0.06, 0.45, 0.45).translate(-0.8, 0.22, 0), new THREE.BoxGeometry(0.06, 0.45, 0.45).translate(0.8, 0.22, 0),
  ]);
  inst(benchGeo, MAT.wood, props.bench, ([x, z, a]) => mat(x, CURB, z, a));
  const hydMat = new THREE.MeshStandardMaterial({ color: 0xb8241c, roughness: 0.5, metalness: 0.3 });
  const hydGeo = mergeGeometries([new THREE.CylinderGeometry(0.14, 0.17, 0.62, 10).translate(0, 0.31, 0), new THREE.SphereGeometry(0.15, 10, 6, 0, 6.3, 0, 1.6).translate(0, 0.62, 0), new THREE.CylinderGeometry(0.06, 0.06, 0.42, 6).rotateZ(Math.PI / 2).translate(0, 0.45, 0)]);
  inst(hydGeo, hydMat, props.hydrant, ([x, z]) => mat(x, CURB, z));
  // manhole covers
  const mhTex = T.manhole ? T.manhole(st.seed) : null;
  const mhMat = new THREE.MeshStandardMaterial({ color: mhTex ? 0xffffff : 0x2a2a2a, map: mhTex, roughness: st.wet ? 0.3 : 0.6, metalness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  inst(new THREE.CircleGeometry(0.42, 20).rotateX(-Math.PI / 2), mhMat, manholes, m => mat(m.x, 0.012, m.z, r() * 6), false);
  for (const m of manholes) m.steam = (night || snow) && r() < 0.35;

  // ---- traffic signals ---------------------------------------------------------------------------------
  // one signal per approach, pole on the near-right corner, mast arm over the lanes
  const sigPoles = [], sigHeads = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const X = c(i), Z = c(j);
    if (water.on && Z > half - 1) { /* top edge row next to harbor still fine */ }
    // approaches: +x (from west), -x, +z (from north... i.e. from -z), -z
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const rx = -dz, rz = dx;                   // right of travel
      const px = X - dx * 11.5 + rx * 11.3, pz = Z - dz * 11.5 + rz * 11.3;
      const yaw = Math.atan2(dx, dz);            // head faces -travel
      sigPoles.push({ px, pz, yaw, rx, rz, X, Z, axis: dx ? 'x' : 'z', i, j });
      addBox(px - 0.18, px + 0.18, pz - 0.18, pz + 0.18, 7, 0, 'trunk');
    }
  }
  const sigPoleGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.13, 0.17, 7, 8).translate(0, 3.5, 0),
    new THREE.CylinderGeometry(0.07, 0.09, 7.2, 6).rotateX(Math.PI / 2).translate(0, 6.6, 3.6),
  ]);
  // pole: arm extends toward -right (over lanes) → local +z points to -right
  inst(sigPoleGeo, MAT.metal, sigPoles, s => mat(s.px, CURB, s.pz, Math.atan2(-s.rx, -s.rz)));
  const headGeo = new THREE.BoxGeometry(0.42, 1.25, 0.32);
  const headMat = new THREE.MeshStandardMaterial({ color: 0x1b1d1a, roughness: 0.5, metalness: 0.4 });
  inst(headGeo, headMat, sigPoles, s => mat(s.px - s.rx * 5.6, CURB + 5.95, s.pz - s.rz * 5.6, s.yaw));
  const lensGeo = new THREE.CircleGeometry(0.13, 14);
  const lensBasic = new THREE.MeshBasicMaterial({ toneMapped: false });
  const lensIM = new THREE.InstancedMesh(lensGeo, lensBasic, sigPoles.length * 3);
  sigPoles.forEach((s, k) => {
    for (let L = 0; L < 3; L++) {
      // circle faces +z by default; head faces -travel direction = (-dx,-dz)
      const fx = Math.sin(s.yaw + Math.PI), fz = Math.cos(s.yaw + Math.PI);
      lensIM.setMatrixAt(k * 3 + L, mat(s.px - s.rx * 5.6 + fx * 0.17, CURB + 5.95 + 0.38 - L * 0.38, s.pz - s.rz * 5.6 + fz * 0.17, s.yaw + Math.PI));
      lensIM.setColorAt(k * 3 + L, new THREE.Color(0x111111));
    }
  });
  lensIM.instanceColor.setUsage(THREE.DynamicDrawUsage); group.add(lensIM);
  const CYCLE = 26;
  const phaseOf = (i, j) => ((i * 7 + j * 11) % CYCLE);
  // state for an approach axis at intersection (i,j) at time t: 'g' | 'y' | 'r'
  const holds = new Map();   // pressed crosswalk buttons: all-red for traffic at that junction
  function requestCross(i, j, t) { const k = i * 1000 + j, h = holds.get(k); if (h && t - h < 14) return false; holds.set(k, t); lastSig = -1; return true; }
  function signal(i, j, axis, t) {
    const h = holds.get(i * 1000 + j);
    if (h != null && t - h < 14 && t >= h) { const el = t - h, was = baseSignal(i, j, axis, h); if (el < 2.5 && was === 'g') return 'y'; if (el < 2.5 && was === 'y') return 'y'; return el < 13 ? 'r' : baseSignal(i, j, axis, t); }
    return baseSignal(i, j, axis, t);
  }
  function baseSignal(i, j, axis, t) {
    const p = ((t + phaseOf(i, j)) % CYCLE + CYCLE) % CYCLE;
    if (axis === 'x') return p < 10 ? 'g' : p < 12.5 ? 'y' : 'r';
    return p >= 13 && p < 23 ? 'g' : p >= 23 && p < 25.5 ? 'y' : 'r';
  }
  let lastSig = -1;
  const colR = new THREE.Color(1.0, 0.08, 0.05).multiplyScalar(night ? 6 : 3.5), colY = new THREE.Color(1, 0.55, 0.05).multiplyScalar(night ? 5 : 3), colG = new THREE.Color(0.1, 1, 0.45).multiplyScalar(night ? 5 : 3), off = new THREE.Color(0.03, 0.03, 0.03);

  function updateSignals(t) {
    const q = Math.floor(t * 4); if (q === lastSig) return; lastSig = q;
    sigPoles.forEach((s, k) => {
      const v = signal(s.i, s.j, s.axis, t);
      lensIM.setColorAt(k * 3, v === 'r' ? colR : off); lensIM.setColorAt(k * 3 + 1, v === 'y' ? colY : off); lensIM.setColorAt(k * 3 + 2, v === 'g' ? colG : off);
    });
    lensIM.instanceColor.needsUpdate = true;
  }

  // aircraft beacons on the tallest towers
  if (beacons.length) {
    const bm = new THREE.MeshBasicMaterial({ color: 0xff2020, toneMapped: false });
    const bim = new THREE.InstancedMesh(new THREE.SphereGeometry(0.35, 8, 6), bm, beacons.length);
    beacons.forEach((p, k) => bim.setMatrixAt(k, mat(p.x, p.y, p.z)));
    group.add(bim); beaconMesh = bim;
  }

  // ---- collision grid ----------------------------------------------------------------------------------
  const CELL = 12, grid = new Map();
  const key = (gx, gz) => gx * 73856 + gz;
  for (const b of boxes) {
    for (let gx = Math.floor(b.x0 / CELL); gx <= Math.floor(b.x1 / CELL); gx++) for (let gz = Math.floor(b.z0 / CELL); gz <= Math.floor(b.z1 / CELL); gz++) {
      const k = key(gx, gz); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(b);
    }
  }
  const near = (x0, x1, z0, z1) => {
    const out = new Set();
    for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++) for (let gz = Math.floor(z0 / CELL); gz <= Math.floor(z1 / CELL); gz++) { const a = grid.get(key(gx, gz)); if (a) for (const b of a) out.add(b); }
    return out;
  };
  // base ground: 0 on roads, CURB on any block slab, sea is deep
  const onSlab = (x, z) => {
    if (water.on && z > water.z) return -50;
    if (water.on && z > half + ROAD / 2) return CURB;
    const lx = ((x + half) % P + P) % P, lz = ((z + half) % P + P) % P;
    return lx > ROAD / 2 && lx < P - ROAD / 2 && lz > ROAD / 2 && lz < P - ROAD / 2 ? CURB : 0;
  };
  const LIM = half + ROAD / 2 - 0.8;
  const city = {
    group, boxes, spots, pads, lamps: allLamps, buildings, half, N, P, c, plaza, water, fountains, lots, types, blockInfo,
    benches, kiosks, loose, manholes, hydrants: props.hydrant.map(([x, z, nx, nz]) => ({ x, z, nx, nz })), sigPoles, requestCross,
    lim: LIM, limZ: water.on ? water.z + 80 : LIM, signal, updateSignals, phaseOf,
    near, onSlab, materials: MAT,
    insert(b) {
      boxes.push(b);
      for (let gx = Math.floor(b.x0 / CELL); gx <= Math.floor(b.x1 / CELL); gx++) for (let gz = Math.floor(b.z0 / CELL); gz <= Math.floor(b.z1 / CELL); gz++) { const k = key(gx, gz); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(b); }
    }, beacons: () => beaconMesh,
    // highest walkable surface under a circle that is at/below feetY + step
    groundAt(x, z, feetY, rad = 0.45, step = 0.5) {
      let g = onSlab(x, z); this.gbox = null;
      for (const b of near(x - rad, x + rad, z - rad, z + rad)) {
        if (x + rad < b.x0 || x - rad > b.x1 || z + rad < b.z0 || z - rad > b.z1) continue;
        // circle vs rect overlap
        const cx = Math.max(b.x0, Math.min(x, b.x1)), cz = Math.max(b.z0, Math.min(z, b.z1));
        if ((cx - x) ** 2 + (cz - z) ** 2 > rad * rad) continue;
        if (b.kind === 'trunk') continue;   // poles and trunks can't be stood on
        if (b.top <= feetY + step && b.top > g) { g = b.top; this.gbox = b; }
      }
      return g;
    },
    // push a vertical capsule (circle rad, from feetY to feetY+h) out of walls; returns true if hit
    collide(p, rad, feetY, h, step = 0.5) {
      let hit = false;
      for (const b of near(p.x - rad, p.x + rad, p.z - rad, p.z + rad)) {
        if (b.top <= feetY + step || b.y0 >= feetY + h) continue;
        const cx = Math.max(b.x0, Math.min(p.x, b.x1)), cz = Math.max(b.z0, Math.min(p.z, b.z1));
        let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
        if (d2 >= rad * rad) continue;
        if (d2 < 1e-8) { // centre inside: push out along least penetration
          const px0 = p.x - b.x0, px1 = b.x1 - p.x, pz0 = p.z - b.z0, pz1 = b.z1 - p.z, m = Math.min(px0, px1, pz0, pz1);
          if (m === px0) p.x = b.x0 - rad; else if (m === px1) p.x = b.x1 + rad; else if (m === pz0) p.z = b.z0 - rad; else p.z = b.z1 + rad;
        } else { const d = Math.sqrt(d2); p.x = cx + dx / d * rad; p.z = cz + dz / d * rad; }
        hit = true; this.hitBox = b;
      }
      // city edge
      if (p.x < -LIM) { p.x = -LIM; hit = true; } if (p.x > LIM) { p.x = LIM; hit = true; }
      if (p.z < -LIM) { p.z = -LIM; hit = true; } if (p.z > city.limZ) { p.z = city.limZ; hit = true; }
      return hit;
    },
    // camera: how far along from→to before hitting a building (slab test)
    rayDist(from, to) {
      const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
      let best = 1;
      const cand = near(Math.min(from.x, to.x), Math.max(from.x, to.x), Math.min(from.z, to.z), Math.max(from.z, to.z));
      for (const b of cand) {
        if (b.kind !== 'b' && b.kind !== 'k' && b.kind !== 'pier') continue;
        let t0 = 0, t1 = best;
        for (const [o, d, lo, hi] of [[from.x, dx, b.x0 - 0.4, b.x1 + 0.4], [from.y, dy, b.y0 - 0.4, b.top + (b.kind === 'b' ? 1.3 : 0.4)], [from.z, dz, b.z0 - 0.4, b.z1 + 0.4]]) {
          if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { t0 = 2; break; } continue; }
          let a = (lo - o) / d, c2 = (hi - o) / d; if (a > c2) [a, c2] = [c2, a];
          t0 = Math.max(t0, a); t1 = Math.min(t1, c2); if (t0 > t1) break;
        }
        if (t0 <= t1 && t0 < best && t0 >= 0) best = t0;
      }
      return best;
    },
  };

  // ---- jump pads: launch onto low/mid roofs; crystals on some of those roofs ---------------------------
  const roofCands = buildings.filter(b => b.top > 7 && b.top < 34 && (b.x1 - b.x0) > 8 && (b.z1 - b.z0) > 8);
  function padFor(b, tx, tz) {
    // pad on the sidewalk in front of the side nearest the landing point
    const cx = tx ?? (b.x0 + b.x1) / 2, cz = tz ?? (b.z0 + b.z1) / 2;
    const opts = [[b.x0 - 2.4, cz, -1, 0], [b.x1 + 2.4, cz, 1, 0], [cx, b.z0 - 2.4, 0, -1], [cx, b.z1 + 2.4, 0, 1]];
    opts.forEach(o => o.d = Math.hypot(o[0] - cx, o[1] - cz) + r() * 3);
    for (const [px, pz] of opts.sort((a, b2) => a.d - b2.d)) {
      const g = city.groundAt(px, pz, 1, 1.0, 0);
      if (g > CURB + 0.01 || g < 0) continue;
      let blocked = false; for (const bb of near(px - 1.3, px + 1.3, pz - 1.3, pz + 1.3)) if (!(px + 1.3 < bb.x0 || px - 1.3 > bb.x1 || pz + 1.3 < bb.z0 || pz - 1.3 > bb.z1) && bb.top > 0.3) blocked = true;
      if (blocked) continue;
      const pad = { x: px, y: g, z: pz, tx: cx, ty: b.top, tz: cz, b };
      pads.push(pad); return pad;
    }
    return null;
  }
  roofCands.sort(() => r() - 0.5);
  let roofSpots = 0;
  // a patch of roof clear of AC units, bulkheads and tanks (and away from the parapet)
  function clearRoofPoint(b) {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, w = b.x1 - b.x0, d = b.z1 - b.z0;
    for (const [fx, fz] of [[0, 0], [0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2], [0.25, 0.25], [-0.25, 0.25], [0.25, -0.25], [-0.25, -0.25], [0.32, 0], [-0.32, 0], [0, 0.32], [0, -0.32]]) {
      const x = cx + fx * w, z = cz + fz * d; let ok = true;
      for (const o of near(x - 1.6, x + 1.6, z - 1.6, z + 1.6)) if (o !== b && o.kind !== 'par' && o.top > b.top + 0.1 && o.y0 < b.top + 4 && !(x + 1.6 < o.x0 || x - 1.6 > o.x1 || z + 1.6 < o.z0 || z - 1.6 > o.z1)) { ok = false; break; }
      if (ok) return [x, z];
    }
    return null;
  }
  for (const b of roofCands) {
    if (roofSpots >= 8) break;
    const c = clearRoofPoint(b); if (!c) continue;
    const p = padFor(b, c[0], c[1]); if (!p) continue;
    spots.push({ x: c[0], y: b.top, z: c[1], type: 'roof', pad: p }); roofSpots++;
  }
  city.padFor = padFor;
  return city;
}

// ---- tree models --------------------------------------------------------------------------------------
function makeTree(kind, r, snow) {
  const barkMat = new THREE.MeshStandardMaterial({ map: T.bark(7), roughness: 0.95 });
  const parts = [];
  if (kind === 'palm') {
    const pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push(new THREE.Vector3(Math.sin(t * 1.2) * 0.8 * t, t * 8, 0)); }
    const trunk = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.2, 7, false);
    // taper
    const pa = trunk.attributes.position; for (let k = 0; k < pa.count; k++) { const y = pa.getY(k) / 8, cx = Math.sin(y * 1.2) * 0.8 * y; const s = 1.25 - y * 0.45; pa.setX(k, cx + (pa.getX(k) - cx) * s); pa.setZ(k, pa.getZ(k) * s); }
    trunk.computeVertexNormals();
    parts.push({ geo: trunk, mat: barkMat, shadow: true });
    const fronds = [], top = new THREE.Vector3(Math.sin(1.2) * 0.8, 8, 0);
    for (let k = 0; k < 11; k++) {
      const g = new THREE.PlaneGeometry(1.1, 4.4, 1, 8).translate(0, 2.2, 0);
      const p = g.attributes.position;
      for (let v = 0; v < p.count; v++) { const y = p.getY(v); p.setZ(v, -0.12 * y * y + Math.abs(p.getX(v)) * 0.4); }
      g.rotateX(-Math.PI / 2 + 0.25 + r() * 0.3); g.rotateY(k / 11 * Math.PI * 2 + r() * 0.3); g.translate(top.x, top.y, top.z);
      fronds.push(g);
    }
    const fm = new THREE.MeshStandardMaterial({ map: frondTex(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 });
    parts.push({ geo: mergeGeometries(fronds), mat: fm, shadow: true });
    return parts;
  }
  // deciduous / bare: trunk + branches
  const br = [];
  br.push(new THREE.CylinderGeometry(0.16, 0.26, 3.4, 8).translate(0, 1.7, 0));
  const branch = (x, y, z, ang, tilt, len, rad, depth) => {
    const g = new THREE.CylinderGeometry(rad * 0.6, rad, len, 5).translate(0, len / 2, 0).rotateZ(tilt).rotateY(ang).translate(x, y, z);
    br.push(g);
    if (depth > 0) {
      const ex = x + Math.sin(tilt) * -len * Math.cos(ang) * -1, ey = y + Math.cos(tilt) * len, ez = z + Math.sin(tilt) * len * Math.sin(ang) * -1;
      const tip = new THREE.Vector3(0, len, 0).applyEuler(new THREE.Euler(0, 0, tilt)).applyEuler(new THREE.Euler(0, ang, 0));
      for (let k = 0; k < (kind === 'bare' ? 3 : 2); k++) branch(x + tip.x, y + tip.y, z + tip.z, ang + (r() - 0.5) * 2.2, tilt * 0.7 + (r() - 0.5) * 0.9, len * 0.68, rad * 0.62, depth - 1);
    }
  };
  for (let k = 0; k < 4; k++) branch(0, 3.0, 0, k * 1.57 + r() * 0.6, 0.5 + r() * 0.35, 2.0, 0.13, kind === 'bare' ? 3 : 1);
  parts.push({ geo: mergeGeometries(br), mat: barkMat, shadow: true });
  if (kind === 'bare') {
    if (snow) {
      const sn = []; for (let k = 0; k < 18; k++) { const a = r() * 6.28, rr = 0.6 + r() * 2.2; sn.push(new THREE.SphereGeometry(0.22 + r() * 0.2, 6, 4).scale(1.6, 0.35, 1.6).translate(Math.cos(a) * rr, 4 + r() * 2.5, Math.sin(a) * rr)); }
      parts.push({ geo: mergeGeometries(sn), mat: new THREE.MeshStandardMaterial({ color: 0xf4f7fa, roughness: 0.7 }), shadow: false });
    }
    return parts;
  }
  // leaf cards with outward normals for a soft, volumetric crown
  const cards = [], hue = kind === 'autumn' ? 30 : 95;
  for (let k = 0; k < 46; k++) {
    const u = r() * 6.28, v = Math.acos(2 * r() - 1), rr = 0.55 + Math.pow(r(), 0.5) * 0.45;
    const x = Math.sin(v) * Math.cos(u) * 2.6 * rr, y = 5.0 + Math.cos(v) * 2.0 * rr, z = Math.sin(v) * Math.sin(u) * 2.6 * rr;
    const g = new THREE.PlaneGeometry(2.3, 2.3);
    g.rotateX(r() * 6.28); g.rotateY(r() * 6.28); g.translate(x, y, z);
    const n = g.attributes.normal, p = g.attributes.position;
    for (let q = 0; q < n.count; q++) { const vx = p.getX(q), vy = p.getY(q) - 4.9, vz = p.getZ(q), l = Math.hypot(vx, vy * 1.2, vz) || 1; n.setXYZ(q, vx / l, vy * 1.2 / l, vz / l); }
    cards.push(g);
  }
  const lm = new THREE.MeshStandardMaterial({ map: T.leaves(11, hue), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 });
  parts.push({ geo: mergeGeometries(cards), mat: lm, shadow: true });
  return parts;
}

function frondTex() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d');
  g.strokeStyle = '#5b6b2a'; g.lineWidth = 3; g.beginPath(); g.moveTo(32, 256); g.lineTo(32, 0); g.stroke();
  for (let y = 250; y > 6; y -= 5) {
    const len = 28 * Math.sin((y / 256) * Math.PI * 0.95 + 0.1);
    for (const s of [-1, 1]) { g.strokeStyle = `hsl(${80 + Math.random() * 20},${40 + Math.random() * 15}%,${22 + Math.random() * 14}%)`; g.lineWidth = 2.4; g.beginPath(); g.moveTo(32, y); g.lineTo(32 + s * len, y - 10); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function kioskSign(trade) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
  const bg = { coffee: '#3b2418', snacks: '#a8321e', maps: '#1d3f6b' }[trade];
  g.fillStyle = bg; g.fillRect(0, 0, 256, 64);
  g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 3; g.strokeRect(5, 5, 246, 54);
  g.fillStyle = '#fff4dc'; g.font = 'bold 34px "Avenir Next", Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText({ coffee: '☕ COFFEE', snacks: 'SNACKS', maps: 'CITY MAPS' }[trade], 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
