// Ambient life: boats circling the island, AI aircraft and drifting hot-air balloons (port of Traffic.swift).
import * as THREE from '../three/three.module.js';
import { MeshBuilder, xform } from './mesh.js';
import { RNG } from './util.js';
import { KIND } from './targets.js';
import { AircraftModel, pbr, emissive, srgb } from './aircraft.js';
import { FlightModel } from './flight.js';
import { plainMaterial } from './world.js';
import { roundedBox } from './people.js';

const quatOf = (q) => new THREE.Quaternion(q[0], q[1], q[2], q[3]);

export class Traffic {
  constructor(terrain, targets, effects) {
    this.root = new THREE.Group();
    this.terrain = terrain; this.targets = targets; this.effects = effects;
    this.dead = new Map();
    this.boats = []; this.planes = []; this.balloons = [];
    this.rng = new RNG(515);
    this.obstacles = [];
    this.clock = 0;
    this.camPos = [0, 0, 0];
    this.buildBoats();
    this.buildPlanes();
    this.buildBalloons();
    const fx = effects;
    this.boats.forEach((b) => {
      const L = b.length, tall = L > 80 ? 11 : L > 40 ? 6 : 3;
      b.tall = tall;
      b.target = targets.add([0, 0, 0], { h: [L * 0.11 + 0.3, tall / 2 + 0.6, L * 0.52] }, {
        health: 200, kind: KIND.boat, dynamic: true, onDestroy: (p) => {
          fx.explosion([p[0], p[1] + 2, p[2]], 24, false, false);
          fx.explosion([p[0], 0, p[2]], 20, true, false);
          fx.fire(p, 8, 30);
          b.sinking = 0;
          this.markDead(b.target, 80);
        },
      });
    });
    this.planes.forEach((pl) => {
      pl.target = targets.add([0, 0, 0], { h: [5.1, 1.2, 4.2] }, {
        health: 60, kind: KIND.aircraft, dynamic: true, onDestroy: (p) => {
          pl.model.node.visible = false;
          fx.explosion(p, 22, false, false);
          fx.spawnDebris(p, 16, 25, 0.7);
          this.markDead(pl.target, 45);
        },
      });
    });
    this.balloons.forEach((b) => {
      b.target = targets.add([0, 0, 0], { r: 10.5 }, {
        health: 30, kind: KIND.balloon, dynamic: true, onDestroy: (p) => {
          b.node.visible = false;
          fx.explosion(p, 18, false, false);
          fx.spawnDebris(p, 10, 10, 1);
          this.markDead(b.target, 35);
        },
      });
    });
  }

  markDead(id, secs) { if (id >= 0) this.dead.set(id, this.clock + secs); }

  handleDead(id, node, respawn) {
    const until = this.dead.get(id);
    if (until === undefined) return false;
    if (this.clock > until) {
      this.dead.delete(id);
      this.targets.revive(id);
      node.visible = true;
      respawn();
      return false;
    }
    return true;
  }

  // ---- boats ----
  boatNode(L, hull, kind) {
    const mb = new MeshBuilder();
    const r = new RNG(Math.floor(L * 10));
    const w = L * 0.22, hh = Math.max(1.4, L * 0.09);
    const deck = [0.75, 0.68, 0.55];
    mb.box(xform([0, hh / 2 - 0.6, L * 0.05]), [w, hh, L * 0.9], hull, deck);
    const bz = -L * 0.4, tip = -L * 0.55;
    const c = [0, hh / 2, bz];
    mb.tri([-w / 2, -0.6, bz], [w / 2, -0.6, bz], [0, -0.6, tip], hull, [c[0], c[1] + 3, c[2]]);
    mb.tri([-w / 2, hh - 0.6, bz], [w / 2, hh - 0.6, bz], [0, hh - 0.6, tip], deck, [c[0], c[1] - 3, c[2]]);
    mb.quad([-w / 2, -0.6, bz], [0, -0.6, tip], [0, hh - 0.6, tip], [-w / 2, hh - 0.6, bz], hull, [c[0] + 2, c[1], c[2]]);
    mb.quad([w / 2, -0.6, bz], [0, -0.6, tip], [0, hh - 0.6, tip], [w / 2, hh - 0.6, bz], hull, [c[0] - 2, c[1], c[2]]);
    const white = [0.95, 0.95, 0.95];
    if (kind === 0) {
      mb.box(xform([0, hh + 0.4, L * 0.1]), [w * 0.7, 1.6, L * 0.35], white);
      mb.cylinder(xform([0, hh, -L * 0.05]), 0.12, L * 0.9, 5, [0.8, 0.8, 0.8]);
      mb.tri([0, hh + 1, -L * 0.04], [0, hh + L * 0.85, -L * 0.04], [0, hh + 1, L * 0.35], [0.97, 0.97, 0.95], [-1, hh, 0]);
      mb.tri([0, hh + 1, -L * 0.04], [0, hh + L * 0.85, -L * 0.04], [0, hh + 1, L * 0.35], [0.97, 0.97, 0.95], [1, hh, 0]);
    } else if (kind === 1) {
      mb.box(xform([0, hh + 1.6, L * 0.08]), [w * 0.9, 3.2, L * 0.6], white);
      mb.box(xform([0, hh + 1.8, L * 0.08]), [w * 0.92, 1.0, L * 0.61], [0.15, 0.25, 0.4]);
      mb.box(xform([0, hh + 4.2, -L * 0.05]), [w * 0.5, 2, L * 0.15], white);
      mb.cylinder(xform([0, hh + 3.2, L * 0.25]), 1.3, 4, 8, [0.85, 0.2, 0.15]);
    } else {
      const cols = [[0.75, 0.2, 0.15], [0.15, 0.35, 0.7], [0.9, 0.6, 0.1], [0.2, 0.55, 0.3], [0.6, 0.6, 0.62]];
      for (let row = 0; row < 6; row++) for (let stack = 0; stack < 3; stack++) for (let lane = -1; lane <= 1; lane++) {
        if (r.chance(0.12)) continue;
        const z = -L * 0.3 + row * L * 0.1;
        mb.box(xform([lane * w * 0.3, hh + 1.3 + stack * 2.6, z]), [w * 0.28, 2.5, L * 0.09], cols[r.int(cols.length)]);
      }
      mb.box(xform([0, hh + 5, L * 0.36]), [w * 0.9, 10, L * 0.1], white);
    }
    const n = mb.mesh(plainMaterial(0.6));
    n.castShadow = true;
    const holder = new THREE.Group();
    holder.add(n);
    return holder;
  }

  buildBoats() {
    const specs = [
      [14, [0.95, 0.95, 0.97], 0, 0.0016], [12, [0.1, 0.2, 0.45], 0, -0.0013],
      [48, [0.12, 0.22, 0.42], 1, 0.0011], [110, [0.2, 0.22, 0.25], 2, 0.0007],
      [16, [0.75, 0.15, 0.12], 0, 0.0019], [95, [0.45, 0.12, 0.1], 2, -0.0006],
    ];
    const T = this.terrain;
    specs.forEach((s, i) => {
      let radius = 7000;
      for (let cand = 5600; cand <= 7300; cand += 100) {
        let clear = true;
        for (let k = 0; k < 90; k++) {
          const a = (k / 90) * 2 * Math.PI;
          if (T.height(Math.sin(a) * cand, -Math.cos(a) * cand) > -6) { clear = false; break; }
        }
        if (clear) { radius = cand + i * 60; break; }
      }
      const node = this.boatNode(s[0], s[1], s[2]);
      this.root.add(node);
      const b = { node, radius, angle: this.rng.range(0, 6.28), speed: s[3], bob: this.rng.range(0, 6), length: s[0], target: -1, sinking: -1, stern: [0, 0, 0] };
      this.effects.emit({ follow: () => (node.visible && b.sinking < 0 ? b.stern : null), rate: s[0] > 40 ? 45 : 25, life: 9, size: s[0] * 0.12, vel: 0.5,
        spread: 180, color: [1, 1, 1, 0.5], sizeAnim: [1, 5], opacityAnim: [0.8, 0], cullDist: 2500 });
      this.boats.push(b);
    });
  }

  // ---- AI aircraft ----
  buildPlanes() {
    const hbr = this.terrain.airports[0];
    const a = new AircraftModel({ primary: [0.1, 0.3, 0.75], tint: [0.85, 0.92, 1] });
    const b = new AircraftModel({ primary: [0.9, 0.6, 0.05], tint: [1, 1, 0.9] });
    for (const m of [a, b]) { this.root.add(m.node); m.gearNose.visible = m.gearL.visible = m.gearR.visible = false; }
    this.planes.push({ model: a, center: [0, 0], ra: 5300, rb: 4300, alt: 650, agl: 280, t: 0, rate: 55 / 4800, y: 700, target: -1 });
    this.planes.push({ model: b, center: [hbr.cx, hbr.cz - 200], ra: 1300, rb: 2200, alt: hbr.elevation + 300, agl: 220, t: 2, rate: -48 / 1750, y: hbr.elevation + 300, target: -1 });
  }
  planePos(p, t) { return [p.center[0] + Math.cos(t) * p.ra, p.center[1] + Math.sin(t) * p.rb]; }

  // ---- balloons ----
  buildBalloons() {
    const pals = [
      [[0.9, 0.15, 0.1], [1, 0.8, 0.1]], [[0.1, 0.4, 0.85], [1, 1, 1]],
      [[0.2, 0.7, 0.3], [1, 0.9, 0.2]], [[0.6, 0.2, 0.7], [1, 0.5, 0.1]],
      [[1, 0.4, 0.6], [0.3, 0.8, 0.9]], [[0.95, 0.95, 0.95], [0.85, 0.1, 0.15]],
    ];
    const sphere = new THREE.SphereGeometry(9, 28, 16);
    const neckG = new THREE.CylinderGeometry(5, 1.6, 5, 20);
    const basketG = roundedBox(1.6, 1.2, 1.6, 0.1, 1);
    const flameG = new THREE.CylinderGeometry(0, 0.4, 1.6, 10);
    const basketM = pbr([0.45, 0.3, 0.15], 0.9), flameM = emissive([1, 0.6, 0.15]);
    for (const pal of pals) {
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 16;
      const ctx = cv.getContext('2d');
      for (let i = 0; i < 12; i++) {
        const c = pal[i % 2];
        ctx.fillStyle = `rgb(${c[0] * 255},${c[1] * 255},${c[2] * 255})`;
        ctx.fillRect(Math.floor((i * 256) / 12), 0, 256 / 12 + 1, 16);
      }
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      const env = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 });
      const node = new THREE.Group();
      const e = new THREE.Mesh(sphere, env); e.scale.set(1, 1.18, 1); e.position.y = 12;
      const neck = new THREE.Mesh(neckG, env); neck.position.y = 2.8;
      const basket = new THREE.Mesh(basketG, basketM); basket.position.y = -2.5;
      const flame = new THREE.Mesh(flameG, flameM); flame.position.y = -0.8; flame.visible = false;
      node.add(e, neck, basket, flame);
      e.castShadow = neck.castShadow = basket.castShadow = true;
      this.root.add(node);
      this.balloons.push({ node, pos: this.spawnPoint(), phase: this.rng.range(0, 6), flame, target: -1 });
    }
  }

  spawnPoint() {
    const a = this.rng.range(0, 6.28), r = this.rng.range(500, 4500);
    const x = Math.sin(a) * r, z = -Math.cos(a) * r;
    return [x, Math.max(this.terrain.height(x, z), 0) + this.rng.range(220, 520), z];
  }

  update(dt, time, wind) {
    this.clock = time;
    this.obstacles.length = 0;
    const T = this.terrain;
    for (const b of this.boats) {
      if (this.handleDead(b.target, b.node, () => { b.angle += 2.5; b.sinking = -1; })) {
        if (b.sinking >= 0) {
          b.sinking += dt;
          if (b.sinking > 2) b.node.position.y -= (25 / 12) * dt;
          if (b.sinking > 14) b.node.visible = false;
        }
        continue;
      }
      b.angle += b.speed * dt;
      const a = b.angle, r = b.radius;
      const p = [Math.sin(a) * r, 0, -Math.cos(a) * r];
      const sg = b.speed > 0 ? 1 : -1;
      const dir = [Math.cos(a) * sg, 0, Math.sin(a) * sg];
      const hdg = Math.atan2(dir[0], -dir[2]);
      const bob = Math.sin(time * 1.3 + b.bob);
      b.node.position.set(p[0], bob * 0.15, p[2]);
      b.node.rotation.set(0, -hdg, bob * 0.03, 'YXZ');
      b.stern = [p[0] - dir[0] * b.length * 0.5, 0.3, p[2] - dir[2] * b.length * 0.5];
      this.targets.move(b.target, [p[0], b.tall / 2, p[2]], -hdg);
    }
    for (let i = 0; i < this.planes.length; i++) {
      const p = this.planes[i];
      if (this.handleDead(p.target, p.model.node, () => { p.t += 3; })) continue;
      p.t += p.rate * dt;
      const q0 = this.planePos(p, p.t), q1 = this.planePos(p, p.t + p.rate * 0.5), q2 = this.planePos(p, p.t + p.rate);
      const target = Math.max(p.alt, Math.max(T.height(q0[0], q0[1]), T.height(q2[0], q2[1]), 0) + p.agl);
      const prevY = p.y;
      p.y += (target - p.y) * Math.min(1, dt * 0.25);
      const v1 = [(q1[0] - q0[0]) * 2, (q1[1] - q0[1]) * 2], v2 = [(q2[0] - q1[0]) * 2, (q2[1] - q1[1]) * 2];
      const hdg = Math.atan2(v1[0], -v1[1]);
      let dh = Math.atan2(v2[0], -v2[1]) - hdg;
      if (dh > Math.PI) dh -= 2 * Math.PI;
      if (dh < -Math.PI) dh += 2 * Math.PI;
      const speed = Math.hypot(v1[0], v1[1]);
      const bank = Math.atan((speed * (dh / 0.5)) / 9.81);
      const climb = Math.atan2((p.y - prevY) / Math.max(dt, 1e-3), Math.max(speed, 1));
      p.model.node.position.set(q0[0], p.y, q0[1]);
      p.model.node.quaternion.copy(quatOf(FlightModel.quat(hdg, climb, bank)));
      p.model.update(dt, 0.75, 0, 0, 0, 0, 0, time + i);
      this.obstacles.push([[q0[0], p.y, q0[1]], 5.5, 'Mid-air collision']);
      this.targets.move(p.target, [q0[0], p.y, q0[1]], -hdg);
    }
    for (const b of this.balloons) {
      if (this.handleDead(b.target, b.node, () => { b.pos = this.spawnPoint(); })) continue;
      b.pos[0] += wind[0] * 0.8 * dt; b.pos[1] += wind[1] * 0.8 * dt; b.pos[2] += wind[2] * 0.8 * dt;
      const ground = Math.max(T.height(b.pos[0], b.pos[2]), 0);
      const bobY = Math.sin(time * 0.2 + b.phase) * 0.6;
      b.pos[1] = Math.max(b.pos[1] + bobY * dt, ground + 120);
      if (Math.hypot(b.pos[0], b.pos[2]) > 6000) b.pos = this.spawnPoint();
      b.node.position.set(b.pos[0], b.pos[1], b.pos[2]);
      b.flame.visible = (time * 0.37 + b.phase) % 3 <= 0.35;
      this.obstacles.push([[b.pos[0], b.pos[1] + 11, b.pos[2]], 11.5, 'Flew into a hot-air balloon']);
      this.targets.move(b.target, [b.pos[0], b.pos[1] + 12, b.pos[2]]);
    }
  }
}
