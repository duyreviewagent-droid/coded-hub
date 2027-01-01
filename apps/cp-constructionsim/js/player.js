// You: walking the deck, walking the iron (balance against wind and your own speed), clipping your lanyard,
// slipping, grabbing the flange, hanging, climbing back, getting caught by the harness — or not.
import * as THREE from '../vendor/three.module.js';
import { NX, NZ, BAY, X0, Z0, nodePos, allEdges, edgeInfo, edgeCells } from './shifts.js';

export const LANYARD = 8.6;      // self-retracting lifeline reach (m)
const EYE = 1.68, CROUCH_EYE = 1.02, NODE_R = 0.32, BEAM_HALF = 0.13;

export class Player {
  constructor() {
    this.pos = new THREE.Vector3(); this.yaw = 0; this.pitch = 0;
    this.mode = 'free'; this.beam = null; this.theta = 0; this.omega = 0;
    this.clip = null; this.clipT = 0; this.crouch = 0; this.bob = 0; this.stepAcc = 0;
    this.slipT = 0; this.grip = 0; this.climb = 0; this.fallT = 0; this.vy = 0; this.drop = 0;
    this.roll = 0; this.lean = 0; this.speedFrac = 0; this.events = []; this.lastSurface = 'deck';
  }
  reset(spawn, yaw) {
    this.pos.copy(spawn); this.yaw = yaw; this.pitch = -0.08; this.mode = 'free'; this.beam = null;
    this.theta = this.omega = 0; this.clip = null; this.clipT = 0; this.crouch = 0; this.drop = 0; this.vy = 0; this.roll = 0; this.lean = 0;
    this.slipT = 0; this.grip = 0; this.climb = 0; this.fallT = 0; this.tautT = 0;
  }
  emit(e) { this.events.push(e); }
  get forward() { return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  get right() { return new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }

  // ----------------------------------------------------------------- where can I stand?
  setWorld(L, site) {
    this.L = L; this.site = site; this.H = site.H;
    this.cells = [...L.deck].map(s => s.split(':').map(Number));
  }
  onDeck(x, z) {
    for (const [i, j] of this.cells) {
      const x0 = X0 + i * BAY - BEAM_HALF, x1 = X0 + (i + 1) * BAY + BEAM_HALF, z0 = Z0 + j * BAY - BEAM_HALF, z1 = Z0 + (j + 1) * BAY + BEAM_HALF;
      if (x > x0 && x < x1 && z > z0 && z < z1) return true;
    }
    const h = this.site.hoistArea; if (h && x > h.x0 && x < h.x1 + 0.2 && z > h.z0 && z < h.z1) return true;
    return false;
  }
  nodeAt(x, z, r = NODE_R) {
    const i = Math.round((x - X0) / BAY), j = Math.round((z - Z0) / BAY);
    if (i < 0 || j < 0 || i > NX || j > NZ) return null;
    const n = nodePos(i, j); return Math.abs(x - n.x) < r && Math.abs(z - n.z) < r ? { i, j } : null;
  }
  blocked(x, z) {
    const c = this.site.coreBox; if (x > c.x0 - 0.25 && x < c.x1 + 0.25 && z > c.z0 - 0.25 && z < c.z1 + 0.25) return true;
    for (const o of this.site.colliders) {
      if (o.box) { if (x > o.box.x0 && x < o.box.x1 && z > o.box.z0 && z < o.box.z1) return true; }
      else if (Math.hypot(x - o.x, z - o.z) < o.r + 0.25) return true;
    }
    return false;
  }
  walkable(x, z) { return !this.blocked(x, z) && (this.onDeck(x, z) || !!this.nodeAt(x, z)); }
  // which beam is under (x,z) — returns { E, s, lat }
  beamAt(x, z, latMax = 0.45) {
    let best = null;
    for (const id of allEdges()) {
      if (this.L.edges.get(id) !== 'up') continue;
      const E = edgeInfo(id), ax = E.axis === 'x';
      const s = ax ? x - E.a.x : z - E.a.z, lat = ax ? z - E.a.z : x - E.a.x;
      if (s > 0.05 && s < BAY - 0.05 && Math.abs(lat) < latMax && (!best || Math.abs(lat) < Math.abs(best.lat))) best = { E, s, lat };
    }
    return best;
  }
  get surface() { return this.mode === 'beam' ? 'beam' : this.onDeck(this.pos.x, this.pos.z) ? 'deck' : 'beam'; }
  nearAnchor() {
    let best = null, bd = 1.5;
    for (const a of this.site.anchors) { const d = Math.hypot(a.pos.x - this.pos.x, a.pos.z - this.pos.z); if (d < bd) { bd = d; best = a; } }
    return best;
  }
  lanyardLen(x = this.pos.x, z = this.pos.z) { return this.clip ? Math.hypot(x - this.clip.pos.x, z - this.clip.pos.z) : 0; }

  // ----------------------------------------------------------------- per frame
  // inp: { f, b, l, r, run, crouch, clipHeld, grabPressed, look:{dx,dy} }  wind: THREE.Vector3 (m/s, horizontal)
  update(dt, inp, wind, diff, rain) {
    this.events.length = 0;
    const sens = inp.sens || 1;
    if (this.mode !== 'fall' && this.mode !== 'caught') {
      this.yaw -= inp.look.dx * 0.0022 * sens; this.pitch -= inp.look.dy * 0.0022 * sens * (inp.invY ? -1 : 1);
      this.pitch = Math.max(-1.45, Math.min(1.3, this.pitch));
    }
    this.crouch += ((inp.crouch && (this.mode === 'free' || this.mode === 'beam') ? 1 : 0) - this.crouch) * Math.min(1, dt * 8);
    switch (this.mode) {
      case 'free': this.updateFree(dt, inp); break;
      case 'beam': this.updateBeam(dt, inp, wind, diff, rain); break;
      case 'slip': this.updateSlip(dt, inp, diff); break;
      case 'hang': this.updateHang(dt, inp); break;
      case 'caught': this.updateCaught(dt); break;
      case 'fall': this.updateFall(dt); break;
      case 'task': this.theta *= Math.pow(0.02, dt); break;
    }
    // clipping in / out (hold C)
    if (this.mode === 'free' || this.mode === 'beam') {
      const a = this.nearAnchor();
      if (inp.clipHeld) {
        this.clipT += dt;
        const need = a && a !== this.clip ? 0.55 : 0.3;
        if (this.clipT >= need) {
          if (a && a !== this.clip) { this.clip = a; this.emit('clip'); }
          else if (this.clip && (!a || a === this.clip)) { this.clip = null; this.emit('unclip'); }
          this.clipT = -1e9;      // wait for release
        }
      } else this.clipT = 0;
    }
    this.clipProgress = this.clipT > 0 ? this.clipT / (this.nearAnchor() && this.nearAnchor() !== this.clip ? 0.55 : 0.3) : 0;
    // camera feel
    const targetRoll = this.mode === 'beam' ? -this.theta * 0.22 : this.mode === 'slip' ? -Math.sign(this.theta) * 0.6 : 0;
    this.roll += (targetRoll - this.roll) * Math.min(1, dt * (this.mode === 'slip' ? 10 : 6));
  }
  eye() {
    const e = this.pos.clone();
    const base = EYE + (CROUCH_EYE - EYE) * this.crouch;
    e.y += base + Math.sin(this.bob * 2) * 0.035 * this.speedFrac - this.drop;
    if (this.mode === 'beam' || this.mode === 'slip') { const n = this.beamNormal(); e.addScaledVector(n, this.theta * 0.35 + (this.mode === 'slip' ? Math.sign(this.theta) * Math.min(0.9, this.slipAge * 2.4) : 0)); }
    return e;
  }
  beamNormal() { if (!this.beam) return new THREE.Vector3(); return this.beam.E.axis === 'x' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0); }
  beamDir() { return this.beam.E.axis === 'x' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1); }

  stepSound(dist, speed) {
    this.stepAcc += dist;
    const stride = 0.72 + 0.25 * Math.min(1, speed / 3);
    if (this.stepAcc > stride) { this.stepAcc -= stride; this.emit({ step: this.surface, hard: Math.min(1, 0.5 + speed / 4) }); return true; }
    return false;
  }

  updateFree(dt, inp) {
    const run = inp.run && this.crouch < 0.5;
    const speed = (run ? 3.9 : 2.3) * (1 - 0.55 * this.crouch);
    const mv = new THREE.Vector3().addScaledVector(this.forward, (inp.f ? 1 : 0) - (inp.b ? 1 : 0)).addScaledVector(this.right, (inp.r ? 1 : 0) - (inp.l ? 1 : 0));
    const moving = mv.lengthSq() > 0;
    if (moving) mv.normalize().multiplyScalar(speed * dt);
    this.speedFrac += ((moving ? speed / 3.9 : 0) - this.speedFrac) * Math.min(1, dt * 6);
    this.theta *= Math.pow(0.05, dt); this.omega = 0;
    if (!moving) return;
    const nx = this.pos.x + mv.x, nz = this.pos.z + mv.z;
    const tight = (x, z) => this.clip && this.lanyardLen(x, z) > LANYARD && this.lanyardLen(x, z) > this.lanyardLen();
    const tryMove = (x, z) => {
      if (this.walkable(x, z)) {
        if (tight(x, z)) { if (this.onDeck(x, z)) { this.clip = null; this.emit('autounclip'); } else { this.taut(); return true; } }
        const d = Math.hypot(x - this.pos.x, z - this.pos.z); this.pos.x = x; this.pos.z = z; this.bob += d * 2.6; this.stepSound(d, speed); return true;
      }
      return false;
    };
    if (tryMove(nx, nz)) return;
    // stepping off the deck/node onto a beam?
    const b = this.beamAt(nx, nz, 0.42);
    if (b && !this.blocked(nx, nz)) {
      const dir = b.E.axis === 'x' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
      const al = Math.abs(mv.clone().normalize().dot(dir));
      if (al > 0.55) {
        if (tight(nx, nz)) { this.taut(); return; }
        this.beam = b; this.mode = 'beam'; this.theta = this.theta * 0.5 + (Math.random() - 0.5) * 0.08; this.omega = 0;
        this.placeOnBeam(b.s); this.emit('onbeam'); return;
      }
    }
    // slide along whatever is in the way
    if (tryMove(nx, this.pos.z)) return;
    tryMove(this.pos.x, nz);
  }
  placeOnBeam(s) {
    const E = this.beam.E; this.beam.s = s;
    if (E.axis === 'x') { this.pos.x = E.a.x + s; this.pos.z = E.a.z; } else { this.pos.z = E.a.z + s; this.pos.x = E.a.x; }
  }
  taut() { this.tautT = (this.tautT || 0); if (this.tautT <= 0) { this.emit('taut'); this.tautT = 1.2; } }

  updateBeam(dt, inp, wind, diff, rain) {
    if (this.tautT > 0) this.tautT -= dt;
    const dir = this.beamDir(), n = this.beamNormal();
    const fd = this.forward.dot(dir);
    const along = Math.min(1, Math.max(0, (Math.abs(fd) - 0.2) / 0.35)) * Math.sign(fd);
    const run = inp.run && this.crouch < 0.5;
    const speed = (run ? 2.25 : 1.3) * (1 - 0.6 * this.crouch) * (rain ? 0.85 : 1);
    const input = ((inp.f ? 1 : 0) - (inp.b ? 1 : 0));
    const v = input * along * speed;
    this.speedFrac += (Math.abs(v) / 2.25 - this.speedFrac) * Math.min(1, dt * 6);
    // ---- balance: an inverted pendulum you hold up with A / D
    const K = (1.25 + 1.5 * this.speedFrac + (run && input ? 0.8 : 0)) * (rain ? 1.35 : 1) * (1 - 0.45 * this.crouch) * (1 + diff * 0.25);
    const wl = wind.dot(n);                                  // sideways wind (m/s)
    const windT = wl * 0.075 * (1 - 0.55 * this.crouch);
    const push = ((inp.r ? 1 : 0) - (inp.l ? 1 : 0)) * 3.4;
    this.wob = (this.wob || 0) + (Math.random() - 0.5) * dt * 6; this.wob *= Math.pow(0.3, dt);
    const acc = K * this.theta + windT + push + this.wob * (0.5 + this.speedFrac) - 1.7 * this.omega;
    this.omega += acc * dt; this.theta += this.omega * dt;
    this.lean = this.theta;
    // ---- move along
    let s = this.beam.s + v * dt;
    if (this.clip) {
      const E = this.beam.E, px = E.axis === 'x' ? E.a.x + s : E.a.x, pz = E.axis === 'x' ? E.a.z : E.a.z + s;
      if (this.lanyardLen(px, pz) > LANYARD && this.lanyardLen(px, pz) > this.lanyardLen()) { s = this.beam.s; this.taut(); }
    }
    const moved = Math.abs(s - this.beam.s);
    this.placeOnBeam(s); this.bob += moved * 2.6;
    if (this.stepSound(moved, Math.abs(v))) this.wob += (Math.random() - 0.5) * (0.6 + this.speedFrac * 1.2) * (rain ? 1.6 : 1);
    // reached a column or the deck?
    if (s < NODE_R - 0.02 || s > BAY - NODE_R + 0.02 || this.onDeck(this.pos.x, this.pos.z)) {
      if (this.walkable(this.pos.x, this.pos.z)) { this.mode = 'free'; this.beam = null; this.emit('offbeam'); return; }
    }
    if (Math.abs(this.theta) > 1) { this.mode = 'slip'; this.slipAge = 0; this.slipT = Math.max(0.36, 0.66 - 0.26 * diff); this.emit('slip'); }
  }
  updateSlip(dt, inp, diff) {
    this.slipAge += dt;
    this.drop = Math.min(1.25, this.slipAge * this.slipAge * 6);
    if (inp.grabPressed) { this.mode = 'hang'; this.grip = 1; this.climb = 0; this.emit('grab'); return; }
    if (this.slipAge > this.slipT) this.startFall();
  }
  updateHang(dt, inp) {
    this.drop += (1.55 - this.drop) * Math.min(1, dt * 8);
    this.grip -= dt / 4.2;
    if (inp.grabPressed) { this.climb += 1 / 7; this.emit('climb'); this.drop -= 0.08; }
    if (this.climb >= 1) { this.mode = 'beam'; this.theta = 0; this.omega = 0; this.drop = 0; this.emit('climbed'); return; }
    if (this.grip <= 0) this.startFall();
  }
  startFall() {
    if (this.clip) { this.mode = 'caught'; this.fallT = 0; this.emit('caught'); }
    else { this.mode = 'fall'; this.fallT = 0; this.vy = 0; this.landed = false; this.out = null; this.emit('fall'); }
  }
  updateCaught(dt) {
    this.fallT += dt;
    // drop to the end of the lanyard, bounce, dangle
    const target = 2.4 + Math.sin(this.fallT * 5) * 0.25 * Math.exp(-this.fallT * 1.5);
    this.drop += (target - this.drop) * Math.min(1, dt * (this.fallT < 0.3 ? 20 : 4));
    this.roll = Math.sin(this.fallT * 2.2) * 0.25 * Math.exp(-this.fallT * 0.6);
    this.pitch += (-0.2 - this.pitch) * dt;
  }
  updateFall(dt) {
    this.fallT += dt;
    if (this.landed) return;
    // you tumble off the side of the building first, then it's a long way down to the street
    const W = NX * BAY, D = NZ * BAY, x0 = X0 - 1.6, x1 = X0 + W + 1.6, z0 = Z0 - 1.6, z1 = Z0 + D + 1.6;
    const inside = this.pos.x > x0 && this.pos.x < x1 && this.pos.z > z0 && this.pos.z < z1;
    if (inside) {
      if (!this.out) {
        const p = this.pos, opts = [[p.x - x0, -1, 0], [x1 - p.x, 1, 0], [p.z - z0, 0, -1], [z1 - p.z, 0, 1]].sort((a, b) => a[0] - b[0]);
        this.out = { x: opts[0][1], z: opts[0][2] };
      }
      const sp = Math.min(9, 3 + this.fallT * 10);
      this.pos.x += this.out.x * sp * dt; this.pos.z += this.out.z * sp * dt;
      this.drop = Math.min(this.drop + dt * 1.5, 1.4);
    } else {
      this.vy = Math.min(55, this.vy + 9.81 * dt);
      this.drop += this.vy * dt;
      if (this.out) { this.pos.x += this.out.x * dt * 1.2; this.pos.z += this.out.z * dt * 1.2; }
    }
    this.roll += dt * 1.3; this.pitch += (-1.2 - this.pitch) * dt * 0.8;
    const maxDrop = this.H + EYE - 0.4;
    if (this.drop >= maxDrop) { this.drop = maxDrop; this.landed = true; this.emit('thud'); }
  }
  heightLeft() { return this.H + EYE - this.drop; }
  // put me back on a column after the rescue
  rescue() {
    const a = this.clip || this.site.anchors[0];
    const n = nodePos(a.i, a.j); this.pos.set(n.x, this.H, n.z);
    this.mode = 'free'; this.beam = null; this.theta = this.omega = 0; this.drop = 0; this.roll = 0; this.pitch = -0.1; this.vy = 0;
  }
}
