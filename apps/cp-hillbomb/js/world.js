// The endless hill: streamed 60 m chunks of street, buildings, furniture, parked cars, events and coins (World.swift).
import * as THREE from 'three';
import { RNG, hashSeed, grade, blockLen, interLen, roadHalf, walkOuter, curbH, laneX, humpHeight, onWalk } from './util.js';
import * as Md from './models.js';

const { Mats, Builder, bake, composeMat, col } = Md;

export class Obstacle {
  constructor(lo, hi, kind, o = {}) {
    this.lo = lo; this.hi = hi; this.kind = kind;     // chunk-local AABB (round: centre in lo, radius in hi[0])
    this.round = !!o.round; this.node = o.node || null; this.alive = true;
    this.sound = o.sound || 'bump'; this.mass = o.mass ?? 1; this.isCar = !!o.isCar; this.label = o.label || 'something solid';
  }
}

class Chunk {
  constructor(index, district) {
    this.index = index; this.district = district;
    this.root = new THREE.Group();
    this.zBase = 0;
    this.obstacles = []; this.ramps = []; this.coins = []; this.closures = [];
    this.heads = null; this.signal = 2; this.crossDecided = false; this.redIn = -1;
    this.coinMesh = null;
  }
  setSignal(s) {
    if (s === this.signal || !this.heads) { this.signal = s; return; }
    this.signal = s;
    for (let k = 0; k < 3; k++) this.heads[k].material = s === k ? Mats.sigOn[k] : Mats.sigOff;
  }
  dispose() {
    this.root.traverse(o => { if (o.isMesh && o.userData.own) o.geometry.dispose(); });
    if (this.coinMesh) this.coinMesh.dispose();
  }
}

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler();
const uprightM = (x, y, z) => composeMat(x, y, z, grade, 0, 0);

export class World {
  constructor() {
    this.track = new THREE.Group();
    this.track.rotation.x = -grade;
    this.chunks = new Map();
    this.shift = 0;
    this.seed = 1;
    this.difficultyAt = () => 0;
  }
  zBase(k) { return -k * blockLen + this.shift; }
  chunkIndex(z) { return Math.floor((-z + this.shift) / blockLen); }

  reset(seed) {
    for (const c of this.chunks.values()) { this.track.remove(c.root); c.dispose(); }
    this.chunks.clear();
    this.shift = 0;
    this.seed = seed >>> 0;
  }

  /** Keeps chunks from 2 behind to `ahead` in front loaded; builds at most `budget` beyond the nearest few per call. */
  stream(ballZ, ahead = 9, budget = 1) {
    const k = this.chunkIndex(ballZ);
    let built = 0;
    for (let i = k - 2; i <= k + ahead; i++) {
      if (this.chunks.has(i)) continue;
      if (built >= budget && i > k + 2) break;
      const c = this.build(i);
      this.chunks.set(i, c);
      this.track.add(c.root);
      built++;
    }
    for (const [i, c] of this.chunks) {
      if (i < k - 2 || i > k + ahead + 2) { this.track.remove(c.root); c.dispose(); this.chunks.delete(i); }
    }
  }

  shiftOrigin(dz) {
    this.shift += dz;
    for (const c of this.chunks.values()) { c.zBase += dz; c.root.position.z = c.zBase; }
  }

  nearbyChunks(z) {
    const k = this.chunkIndex(z), out = [];
    for (const i of [k - 1, k, k + 1]) { const c = this.chunks.get(i); if (c) out.push(c); }
    return out;
  }

  /** Road height (street frame) under a point, ignoring obstacles. Returns [h, surface]. */
  ground(x, z) {
    const c = this.chunks.get(this.chunkIndex(z));
    if (!c) return [0, 0];
    const zl = z - c.zBase;
    const hump = humpHeight(zl);
    let h = hump, surf = 0;
    if (onWalk(x, zl)) { h += curbH; surf = 1; }
    for (const r of c.ramps) {
      if (x > r.x0 && x < r.x1 && zl <= r.z0 && zl >= r.z1) {
        const rh = (r.z0 - zl) / (r.z0 - r.z1) * r.h;
        if (rh > h - hump) { h = hump + rh; surf = 2; }
      }
    }
    return [h, surf];
  }

  laneClosed(lane, zA, zB) {
    const hi = Math.max(zA, zB), lo = Math.min(zA, zB);
    const k0 = this.chunkIndex(hi), k1 = this.chunkIndex(lo);
    for (let k = k0; k <= Math.max(k0, k1); k++) {
      const c = this.chunks.get(k);
      if (!c) continue;
      for (const cl of c.closures) {
        if (cl.lane !== lane) continue;
        const a = cl.z0 + c.zBase, b = cl.z1 + c.zBase;
        if (a > lo - 8 && b < hi + 8) return true;
      }
    }
    return false;
  }

  // ------------------------------------------------------------ building a chunk

  build(k) {
    const r = new RNG(hashSeed(this.seed, k));
    const dist = k * blockLen;
    const district = k < 0 ? 0 : Math.floor(k / 14) % 3;
    const c = new Chunk(k, district);
    c.zBase = this.zBase(k);
    c.root.position.set(0, 0, c.zBase);
    const D = this.difficultyAt(dist);
    const ground = new Builder(), near = new Builder(), far = new Builder();

    // road surface, intersection crest, crosswalks and stop lines
    Md.plane(ground, 'road', -roadHalf, roadHalf, -interLen, -blockLen, 0, 14, 12, 0.5);
    humpStrip(ground, 'asphalt', -110, 110, 0, -interLen, 12, 0);
    humpStrip(ground, 'crosswalk', -roadHalf, roadHalf, -0.4, -3.4, 0, 0.012);
    humpStrip(ground, 'crosswalk', -roadHalf, roadHalf, -8.6, -11.6, 0, 0.012);
    Md.plane(ground, 'stopLine', 0.2, roadHalf - 0.2, -blockLen + 1.4, -blockLen + 1.0, 0.012, 6.6, 0.4);
    Md.plane(ground, 'stopLine', -roadHalf + 0.2, -0.2, -interLen - 1.0, -interLen - 1.4, 0.012, 6.6, 0.4);
    for (const s of [-1, 1]) {
      addWalk(ground, s, -interLen, -blockLen, walkOuter + 0.6);
      addWalk(ground, s, 0, -2.5, 110);
      addWalk(ground, s, -9.5, -interLen, 110);
    }
    Md.plane(far, 'sidewalk', -160, 160, 0, -blockLen, -0.05, 3, 3);

    // buildings
    const styles = Mats.facades[district];
    for (const s of [-1, 1]) {
      let z = -interLen - 0.2;
      while (z > -blockLen + 3) {
        let w = r.range(6, 12);
        const f = styles[r.int(styles.length)];
        if (f.style === 'office' || f.style === 'glass') w = r.range(12, 22);
        if (f.style === 'victorian') w = r.range(6, 8);
        if (z - w < -blockLen + 4) w = z - (-blockLen + 0.2);
        if (w < 3) break;
        const depth = r.range(16, 24);
        let floors;
        switch (f.style) {
          case 'victorian': floors = 3 + r.int(2); break;
          case 'stucco': floors = 3 + r.int(3); break;
          case 'brick': floors = 4 + r.int(4); break;
          case 'office': floors = 6 + r.int(8); break;
          default: floors = 10 + r.int(16);
        }
        const floorH = f.style === 'victorian' || f.style === 'brick' ? 3.5 : f.style === 'stucco' ? 3 : 3.8;
        this.addBuilding(near, c, s * (walkOuter + depth / 2), z - w / 2, w, depth, floors * floorH + 1, f, r, true);
        z -= w;
      }
      for (const [x0, x1, hMul] of [[38, 66, 1.0], [76, 112, 0.8]]) {
        let zb = -interLen - 0.5;
        while (zb > -blockLen + 4) {
          const w = Math.min(r.range(10, 22), zb - (-blockLen + 0.5));
          if (w < 4) break;
          const f = styles[r.int(styles.length)];
          const depth = r.range(18, x1 - x0);
          const h = r.range(9, f.style === 'glass' ? 34 : 22) * hMul;
          this.addBuilding(far, c, s * (x0 + depth / 2), zb - w / 2, w, depth, h, f, r, false);
          zb -= w;
        }
      }
    }

    // street furniture
    const dyn = c.root;
    const upright = (parts, x, z, y = curbH) => bake(near, parts, uprightM(x, y, z));
    const hydrantZ = [];
    for (const s of [-1, 1]) {
      for (const lz of [-18, -42]) {
        upright(Md.lampParts(-s), s * 7.55, lz);
        c.obstacles.push(new Obstacle([s * 7.55, 0, lz], [0.12, 0, 0], 'lethal', { round: true, label: 'a lamp post' }));
      }
      for (const lz of [-24, -31, -50, -55]) {
        if (!r.chance(0.6)) continue;
        const tz = lz + r.range(-1.5, 1.5);
        upright(Md.treeParts(r.int(4)), s * 8.1, tz);
        c.obstacles.push(new Obstacle([s * 8.1, 0, tz], [0.18, 0, 0], 'lethal', { round: true, label: 'a street tree' }));
      }
      if (r.chance(0.7)) {
        const hz = r.range(-20, -38);
        upright(Md.hydrantParts(), s * 7.55, hz);
        c.obstacles.push(new Obstacle([s * 7.55, 0, hz], [0.2, 0, 0], 'lethal', { round: true, sound: 'can', label: 'a fire hydrant' }));
        hydrantZ.push(hz);
      }
      if (r.chance(0.5)) {
        const tz = r.range(-15, -56);
        const can = Md.groupOf('can', Md.trashCanParts);
        can.position.set(s * 9.8, curbH, tz);
        dyn.add(can);
        c.obstacles.push(new Obstacle([s * 9.8 - 0.3, curbH, tz - 0.3], [s * 9.8 + 0.3, curbH + 1, tz + 0.3], 'knock', { node: can, sound: 'can', mass: 1.2 }));
      }
    }
    // traffic signals on the downhill corners
    for (const s of [-1, 1]) {
      upright(Md.signalParts(-s), s * 7.8, -interLen - 0.8);
      c.obstacles.push(new Obstacle([s * 7.8, 0, -interLen - 0.8], [0.16, 0, 0], 'lethal', { round: true, label: 'a signal pole' }));
    }

    // parked cars in the curb lanes
    const parked = [];
    const parkP = k < 1 ? 0 : 0.3 + 0.35 * D;
    for (const [lane, s] of [[0, -1], [3, 1]]) {
      let z = -interLen - 3;
      while (z > -blockLen + 6) {
        const slot = 6.2;
        if (r.chance(parkP) && !hydrantZ.some(h => Math.abs(h - (z - slot / 2)) < 3)) {
          const t = r.chance(0.12) ? Md.CarType.van : r.chance(0.2) ? Md.CarType.suv : r.chance(0.2) ? Md.CarType.hatch : Md.CarType.sedan;
          const d = Md.carDims(t);
          const cz = z - slot / 2 + r.range(-0.4, 0.4);
          const cx = s * (roadHalf - 0.2 - d.wid / 2);
          bake(near, Md.carParts(t, r.int(10)), composeMat(cx, 0, cz, 0, s < 0 ? Math.PI : 0, 0));
          c.obstacles.push(new Obstacle([cx - d.wid / 2, 0, cz - d.len / 2], [cx + d.wid / 2, d.hgt, cz + d.len / 2], 'lethal', { isCar: true, label: 'a parked car' }));
          parked.push([lane, cz + d.len / 2, cz - d.len / 2]);
        }
        z -= slot;
      }
    }

    const addKnock = (name, partsFn, x, z, half, sound, mass) => {
      const n = Md.groupOf(name, partsFn);
      n.position.set(x, 0, z);
      n.rotation.y = (Math.random() * 2 - 1) * 0.4;
      dyn.add(n);
      c.obstacles.push(new Obstacle([x - half[0], 0, z - half[2]], [x + half[0], half[1], z + half[2]], 'knock', { node: n, sound, mass }));
    };
    const coinsAt = [];
    const addCoinArc = (x, zStart, count, spacing, peak) => {
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        coinsAt.push([x, 1.0 + peak * 4 * t * (1 - t), zStart - i * spacing]);
      }
    };

    // the block's event
    if (k >= 2) {
      const roll = r.float();
      const workLane = r.chance(0.5) ? 1 : 2;
      if (roll < 0.18 + 0.2 * D) {
        // road works closing a centre lane
        const z0 = r.range(-16, -24), len = r.range(16, 26);
        const x = laneX[workLane];
        c.closures.push({ lane: workLane, z0: z0 + 6, z1: z0 - len - 4 });
        for (let i = 0; i < 5; i++) {
          const cz = z0 + 5 - i * 1.6;
          const dir = workLane === 1 ? -1 : 1;
          const cx = x - dir * 1.5 + dir * i * 0.75;
          addKnock('cone', Md.coneParts, cx, cz, [0.2, 0.75, 0.2], 'cone', 0.3);
        }
        const withRamp = r.chance(0.45);
        if (withRamp) {
          const rz0 = z0 - 1, rz1 = z0 - 5.5;
          Md.ramp(near, x - 1.4, x + 1.4, rz0, rz1, 1.0);
          c.ramps.push({ x0: x - 1.4, x1: x + 1.4, z0: rz0, z1: rz1, h: 1.0 });
          c.obstacles.push(new Obstacle([x - 1.45, -0.1, rz1 - 0.1], [x + 1.45, 0.98, rz1 + 0.05], 'wall', { label: 'the back of a ramp' }));
        } else {
          addKnock('barr', Md.barricadeParts, x, z0 - 1, [0.95, 1.2, 0.2], 'box', 0.8);
        }
        let jz = z0 - (withRamp ? 11 : 4);
        while (jz > z0 - len) {
          bake(near, Md.jerseyParts(), composeMat(x, 0, jz, 0, Math.PI / 2, 0));
          c.obstacles.push(new Obstacle([x - 0.3, 0, jz - 1.5], [x + 0.3, 0.82, jz + 1.5], 'lethal', { label: 'a jersey barrier' }));
          jz -= 3.1;
        }
        if (r.chance(0.6)) {
          const dz = z0 - len * 0.6;
          const dx = x + (workLane === 1 ? 1 : -1) * 0.2;
          bake(near, Md.dumpsterParts(), composeMat(dx, 0, dz, 0, Math.PI / 2, 0));
          c.obstacles.push(new Obstacle([dx - 0.6, 0, dz - 1], [dx + 0.6, 1.4, dz + 1], 'lethal', { sound: 'can', label: 'a dumpster' }));
        }
        if (withRamp) addCoinArc(x, z0 - 3, 9, 1.9, 3.2);
      } else if (roll < 0.32 + 0.2 * D) {
        // a delivery truck double-parked
        const lane = r.chance(0.7) ? 2 : 1;
        const x = laneX[lane] + (lane === 2 ? 0.4 : -0.4);
        const tz = r.range(-24, -46);
        const t = r.chance(0.5) ? Md.CarType.truck : Md.CarType.van;
        const d = Md.carDims(t);
        bake(near, Md.carParts(t, r.int(10)), composeMat(x, 0, tz, 0, lane === 1 ? Math.PI : 0, 0));
        c.obstacles.push(new Obstacle([x - d.wid / 2, 0, tz - d.len / 2], [x + d.wid / 2, d.hgt, tz + d.len / 2], 'lethal', { isCar: true, label: 'a double-parked truck' }));
        c.closures.push({ lane, z0: tz + d.len / 2 + 4, z1: tz - d.len / 2 - 4 });
        addKnock('cone', Md.coneParts, x, tz + d.len / 2 + 2.5, [0.2, 0.75, 0.2], 'cone', 0.3);
      } else if (roll < 0.5) {
        // a curb-lane ramp in a gap between parked cars
        const lane = r.chance(0.5) ? 0 : 3;
        const x = laneX[lane] + (lane === 0 ? -0.3 : 0.3);
        for (let tries = 0; tries < 6; tries++) {
          const rz0 = r.range(-16, -40), rz1 = rz0 - 4.5;
          const clear = !parked.some(p => p[0] === lane && p[1] > rz1 - 14 && p[2] < rz0 + 1);
          if (clear) {
            Md.ramp(near, x - 1.3, x + 1.3, rz0, rz1, 0.9);
            c.ramps.push({ x0: x - 1.3, x1: x + 1.3, z0: rz0, z1: rz1, h: 0.9 });
            c.obstacles.push(new Obstacle([x - 1.35, -0.1, rz1 - 0.1], [x + 1.35, 0.88, rz1 + 0.05], 'wall', { label: 'the back of a ramp' }));
            addCoinArc(x, rz1 + 1, 8, 1.8, 2.6);
            break;
          }
        }
      } else if (roll < 0.62) {
        // spilled trash
        const tz = r.range(-20, -48);
        const n = 4 + r.int(4);
        for (let i = 0; i < n; i++) {
          const x = r.range(-4, 4), z = tz + r.range(-3, 3);
          if (i % 2 === 0) addKnock('bag', Md.trashBagParts, x, z, [0.4, 0.6, 0.35], 'box', 0.4);
          else addKnock('card', Md.cardboardParts, x, z, [0.32, 0.8, 0.28], 'box', 0.3);
        }
      }
    }

    // coin lines
    if (k >= 1) {
      const lines = 1 + (r.chance(0.5) ? 1 : 0);
      for (let l = 0; l < lines; l++) {
        const x = laneX[r.int(4)];
        const z0 = r.range(-14, -30);
        for (let i = 0; i < 8; i++) {
          const z = z0 - i * 2.6;
          const p = [x, 0.85 + humpHeight(z), z];
          if (blocked(c, p)) continue;
          coinsAt.push(p);
        }
      }
      if (r.chance(0.5)) {
        const x = laneX[1 + r.int(2)];
        for (let i = 0; i < 4; i++) coinsAt.push([x, 1.6 + (i % 2) * 0.3, -3 - i * 2.2]);
      }
    }
    if (coinsAt.length) {
      const im = new THREE.InstancedMesh(Mats.coinGeo, Mats.coinMats, coinsAt.length);
      im.castShadow = true; im.receiveShadow = false;
      c.coinMesh = im;
      for (let i = 0; i < coinsAt.length; i++) c.coins.push({ p: coinsAt[i], taken: false, i });
      setCoinMatrices(c, 0);
      im.frustumCulled = false;
      dyn.add(im);
    }

    // finish geometry
    const own = m => { m.userData.own = true; };
    ground.build(dyn, { cast: false, receive: true }).forEach(own);
    far.build(dyn, { cast: false, receive: false }).forEach(own);
    const heads = [null, null, null];
    near.build(dyn, {
      cast: true, receive: true,
      special: (key, g) => {
        if (key.startsWith('sig')) { const i = +key[3]; const m = new THREE.Mesh(g, Mats.sigOff); heads[i] = m; return m; }
        return null;
      },
    }).forEach(own);
    for (const h of heads) if (h) h.castShadow = false;
    c.heads = heads[0] ? heads : null;
    c.signal = -1;
    c.setSignal(2);
    return c;
  }

  addBuilding(b, c, x, z, w, depth, height, fac, r, collide) {
    const cs = Math.cos(grade), sn = Math.sin(grade);
    const halfZ = w * cs / 2, drop = w * sn / 2;
    const top = Math.max(height, drop + 7);
    const m = composeMat(x, 0, z, grade, 0, 0);
    Md.building(b, depth / 2, halfZ, -drop - 6, top, fac, m);
    if (fac.style === 'victorian' || fac.style === 'brick' || fac.style === 'stucco') {
      Md.box(b, [-depth / 2 - 0.3, top - 0.1, -halfZ - 0.3], [depth / 2 + 0.3, top + 0.55, halfZ + 0.3], 1, 'matte', 'roof', col(...fac.trim), m);
    }
    if (r.chance(0.5)) {
      const isTank = fac.style === 'brick' && r.chance(0.5);
      const rx = r.range(-depth * 0.3, depth * 0.3), rz = r.range(-halfZ * 0.5, halfZ * 0.5);
      const lm = composeMat(rx, top + (isTank ? 1.3 : 0.6), rz);
      bake(b, Md.rooftopParts(isTank), new THREE.Matrix4().multiplyMatrices(m, lm));
    }
    if (collide) {
      const s = x > 0 ? 1 : -1;
      const xa = s * walkOuter, xb = s * (walkOuter + depth);
      c.obstacles.push(new Obstacle([Math.min(xa, xb), -2, z - w / 2], [Math.max(xa, xb), 60, z + w / 2], 'wall', { sound: 'scrape', label: 'a building' }));
    }
  }
}

function blocked(c, p) {
  for (const o of c.obstacles) {
    if (o.round) continue;
    if (p[0] > o.lo[0] - 0.6 && p[0] < o.hi[0] + 0.6 && p[2] > o.lo[2] - 0.6 && p[2] < o.hi[2] + 0.6) return true;
  }
  for (const r of c.ramps) if (p[0] > r.x0 - 0.5 && p[0] < r.x1 + 0.5 && p[2] < r.z0 + 0.5 && p[2] > r.z1 - 1) return true;
  return false;
}

const _cq = new THREE.Quaternion(), _cq2 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2), _yAxis = new THREE.Vector3(0, 1, 0);
const _zero = new THREE.Vector3(0, 0, 0);
/** Coins all share one spin angle. Taken coins are collapsed to zero scale. */
export function setCoinMatrices(c, angle) {
  if (!c.coinMesh) return;
  _cq.setFromAxisAngle(_yAxis, angle).multiply(_cq2);
  for (const coin of c.coins) {
    _p.set(coin.p[0], coin.p[1], coin.p[2]);
    _m4.compose(_p, _cq, coin.taken ? _zero : _s);
    c.coinMesh.setMatrixAt(coin.i, _m4);
  }
  c.coinMesh.instanceMatrix.needsUpdate = true;
}

function addWalk(b, s, z0, z1, x1) {
  const a = roadHalf + 0.2;
  Md.box(b, [Math.min(s * roadHalf, s * a), -0.3, z1], [Math.max(s * roadHalf, s * a), curbH, z0], 1, 'curb', 'curb');
  const lo = Math.min(s * a, s * x1), hi = Math.max(s * a, s * x1);
  Md.plane(b, 'sidewalk', lo, hi, z0, z1, curbH, 3, 3);
  Md.box(b, [lo, -0.3, z1], [hi, curbH - 0.001, z0], 1, 'curb', null);
}

/** A strip following the intersection crest. tile > 0 tiles in metres; else UVs span 0..1. */
function humpStrip(b, key, x0, x1, z0, z1, tile, y) {
  const n = 12;
  const nrm = z => { const dh = (humpHeight(z - 0.05) - humpHeight(z + 0.05)) / 0.1; const l = Math.hypot(1, dh); return [0, 1 / l, dh / l]; };
  for (let i = 0; i < n; i++) {
    const za = z0 + (z1 - z0) * i / n, zb = z0 + (z1 - z0) * (i + 1) / n;
    const ha = humpHeight(za) + y, hb = humpHeight(zb) + y;
    const ua = tile > 0 ? x0 / tile : 0, ub = tile > 0 ? x1 / tile : 1;
    const va = tile > 0 ? -za / tile : i / n, vb = tile > 0 ? -zb / tile : (i + 1) / n;
    const na = nrm(za), nb = nrm(zb);
    b.quad(key, [x0, ha, za], [x1, ha, za], [x1, hb, zb], [x0, hb, zb], [ua, va], [ub, va], [ub, vb], [ua, vb], undefined, [na, na, nb, nb]);
  }
}
