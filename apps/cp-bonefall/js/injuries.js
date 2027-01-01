// Tracks damage on all 206 bones and turns impacts into injury events.
import { bones, byRegion } from './skeleton.js';
import { Reg, REGION_COUNT, regionNeighbours, injuryOf, injuryCash, PI } from './data.js';
import { particleBones } from './ragdoll.js';
import { RNG } from './util.js';

const COUNT = bones.length;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class Injuries {
  constructor() {
    this.damage = new Float64Array(COUNT);
    this.state = new Int8Array(COUNT);
    this.hits = [];
    this.brittle = 1;
    this.overkill = 0;
    this.rng = new RNG(99);
  }
  reset() { this.damage.fill(0); this.state.fill(0); this.hits = []; }
  get brokenCount() { let n = 0; for (const s of this.state) if (s >= 3) n++; return n; }
  get shatteredCount() { let n = 0; for (const s of this.state) if (s === 4) n++; return n; }
  get hurtCount() { let n = 0; for (const s of this.state) if (s !== 0) n++; return n; }
  regionDamage(r) { let m = 0; for (const i of byRegion[r]) m = Math.max(m, this.damage[i]); return m; }
  regionBroken(r) {
    const ids = byRegion[r];
    switch (r) {
      case Reg.neck: case Reg.spine: return ids.some((i) => this.state[i] >= 3);
      case Reg.lHand: case Reg.rHand: case Reg.lFoot: case Reg.rFoot: case Reg.skull: case Reg.ribs:
        return ids.filter((i) => this.state[i] >= 3).length > Math.floor(ids.length / 2);
      default: return this.state[ids[0]] >= 3;
    }
  }
  static dose(speed, sharp) { const e = Math.max(0, speed - 3.4); return 0.5 * e * e * (1 + sharp * 0.6); }

  targets(r, d, im, b, faceHit) {
    const ids = byRegion[r];
    const B = bones, rng = this.rng;
    const pick = (pool, k) => {
      if (!pool.length) return [];
      const p = pool.slice(), out = [];
      for (let j = 0; j < Math.min(k, pool.length); j++) {
        const i = rng.int(p.length);
        out.push([p[i], j === 0 ? 1 : Math.max(0.35, 0.8 - j * 0.08)]);
        p.splice(i, 1);
      }
      return out;
    };
    const near = (pool, c) => {
      const out = [];
      pool.forEach((id, k) => {
        const dist = Math.abs(k - c);
        if (dist === 0) out.push([id, 1]); else if (dist === 1) out.push([id, 0.5]); else if (dist === 2 && d > 40) out.push([id, 0.25]);
      });
      return out;
    };
    const rel = [im.point[0] - b.chest[0], im.point[1] - b.chest[1], im.point[2] - b.chest[2]];
    const sideOfHit = dot(rel, b.right) >= 0 ? 1 : -1;
    const k = 1 + Math.floor(Math.min(7, d / 14));
    const negN = [-im.normal[0], -im.normal[1], -im.normal[2]];
    switch (r) {
      case Reg.skull: {
        const pool = ids.filter((i) => (faceHit ? B[i].kind === 'facial' : B[i].kind === 'cranial'));
        let out = pick(pool, k);
        if (d > 45 && rng.chance(0.35)) out = out.concat(pick(ids.filter((i) => B[i].kind === 'ossicle' && B[i].side === sideOfHit), 1 + rng.int(3)).map((x) => [x[0], 0.5]));
        return out;
      }
      case Reg.jaw: return ids.map((i) => [i, B[i].kind === 'mandible' ? 1 : 0.35]);
      case Reg.neck: {
        const c = im.bone === Reg.neck ? Math.trunc(im.t * 6.9) : 4 + rng.int(3);
        return near(ids, Math.min(6, Math.max(0, c)));
      }
      case Reg.spine: {
        let c;
        if (im.bone === Reg.spine) c = im.particle === PI.neck || im.particle === PI.head ? Math.trunc(im.t * 6) : 6 + Math.trunc(im.t * 10.9);
        else if (im.particle === PI.pelvis) c = 14 + rng.int(3); else c = 3 + rng.int(7);
        return near(ids, Math.min(16, Math.max(0, c)));
      }
      case Reg.ribs: {
        const front = dot(negN, b.fwd) > 0.5;
        const pool = ids.filter((i) => B[i].kind === 'rib' && B[i].side === sideOfHit);
        const row = Math.min(11, Math.max(0, Math.trunc(rng.range(1, 10))));
        let out = near(pool, row);
        if (k > 3) out = out.concat(pick(pool, k - 2).map((x) => [x[0], 0.5]));
        if (front) out = out.concat(ids.filter((i) => B[i].kind === 'sternum').map((i) => [i, 0.7]));
        return out;
      }
      case Reg.lClav: case Reg.rClav: {
        const back = dot(negN, b.fwd) < -0.3;
        return ids.map((i) => [i, B[i].kind === 'clavicle' ? 1 : (back ? 0.9 : 0.4)]);
      }
      case Reg.pelvis:
        return ids.map((i) => {
          if (B[i].kind === 'hip') return [i, B[i].side === sideOfHit ? 1 : 0.4];
          if (B[i].kind === 'sacrum') return [i, 0.5];
          return [i, 0.35];
        });
      case Reg.lHum: case Reg.rHum: return [[ids[0], 1]];
      case Reg.lFore: case Reg.rFore: return [[ids[0], 1], [ids[1], 0.85]];
      case Reg.lFem: case Reg.rFem: {
        const knee = im.particle === PI.lKn || im.particle === PI.rKn;
        return [[ids[0], 1], [ids[1], knee ? 0.8 : 0.1]];
      }
      case Reg.lShin: case Reg.rShin: return [[ids[0], 1], [ids[1], 0.7]];
      default: return pick(ids, 1 + Math.floor(Math.min(9, d / 9)));
    }
  }

  /// Applies one impact to the skeleton.
  apply(im, b, sharp) {
    const d = Injuries.dose(im.speed, Math.max(im.sharp, im.rock ? sharp : sharp * 0.3)) * this.brittle;
    if (!(d > 0.4)) return [];
    let shares, faceHit = false;
    if (im.bone !== null && im.bone !== undefined) shares = [[im.bone, 1]];
    else if (im.particle === PI.head) {
      faceHit = dot([-im.normal[0], -im.normal[1], -im.normal[2]], b.fwd) > 0.45;
      shares = faceHit ? [[Reg.skull, 0.8], [Reg.jaw, 0.7], [Reg.neck, 0.3]] : particleBones[PI.head];
    } else shares = particleBones[im.particle];
    const add = new Float64Array(COUNT);
    const regionHit = new Float64Array(REGION_COUNT);
    for (const [r, w] of shares) {
      for (const [id, tw] of this.targets(r, d * w, im, b, faceHit)) add[id] += d * w * tw * bones[id].fragility * this.rng.range(0.75, 1.2);
      regionHit[r] += d * w;
      for (const n of regionNeighbours[r]) {
        if (!(d * w > 12)) continue;
        const t = this.targets(n, d * w * 0.25, im, b, false).slice(0, 2);
        for (const [id, tw] of t) add[id] += d * w * 0.22 * tw * bones[id].fragility;
      }
    }
    for (let i = 0; i < REGION_COUNT; i++) if (regionHit[i] > 4) this.hits.push({ region: i, severity: regionHit[i] });
    const events = [];
    for (let i = 0; i < COUNT; i++) {
      if (!(add[i] > 0.05)) continue;
      const before = this.state[i];
      if (before === 4) { this.overkill += add[i] * bones[i].value; continue; }
      this.damage[i] = Math.min(this.damage[i] + add[i], 160);
      const after = injuryOf(this.damage[i]);
      if (after > before) {
        this.state[i] = after;
        let cash = 0;
        for (let k = before + 1; k <= after; k++) cash += injuryCash[k];
        events.push({ bone: i, from: before, to: after, baseCash: cash * bones[i].value, def: bones[i] });
      }
    }
    return events;
  }
}
