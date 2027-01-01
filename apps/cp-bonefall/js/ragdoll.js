// Verlet ragdoll: 18 particles, rods and min-distance links, hinges, box + capsule collisions with impact recording.
import { PI, Reg } from './data.js';
import { clampf } from './util.js';

const N = PI.count;

export const restPose = [
  [0, 1.66, 0.02], [0, 1.48, 0], [0, 1.27, 0.01], [0, 0.98, 0],
  [0.2, 1.43, 0], [0.25, 1.14, -0.02], [0.27, 0.87, 0.02],
  [-0.2, 1.43, 0], [-0.25, 1.14, -0.02], [-0.27, 0.87, 0.02],
  [0.1, 0.93, 0], [0.11, 0.51, 0.02], [0.11, 0.09, 0], [0.11, 0.03, 0.17],
  [-0.1, 0.93, 0], [-0.11, 0.51, 0.02], [-0.11, 0.09, 0], [-0.11, 0.03, 0.17],
];

export const particleBones = [
  [[Reg.skull, 0.85], [Reg.neck, 0.3]],
  [[Reg.neck, 0.7], [Reg.lClav, 0.25], [Reg.rClav, 0.25]],
  [[Reg.ribs, 0.9], [Reg.spine, 0.35]],
  [[Reg.pelvis, 0.8], [Reg.spine, 0.45]],
  [[Reg.lClav, 0.75], [Reg.lHum, 0.35]], [[Reg.lHum, 0.6], [Reg.lFore, 0.6]], [[Reg.lHand, 0.85], [Reg.lFore, 0.35]],
  [[Reg.rClav, 0.75], [Reg.rHum, 0.35]], [[Reg.rHum, 0.6], [Reg.rFore, 0.6]], [[Reg.rHand, 0.85], [Reg.rFore, 0.35]],
  [[Reg.pelvis, 0.5], [Reg.lFem, 0.6]], [[Reg.lFem, 0.6], [Reg.lShin, 0.6]], [[Reg.lShin, 0.7], [Reg.lFoot, 0.55]], [[Reg.lFoot, 0.9]],
  [[Reg.pelvis, 0.5], [Reg.rFem, 0.6]], [[Reg.rFem, 0.6], [Reg.rShin, 0.6]], [[Reg.rShin, 0.7], [Reg.rFoot, 0.55]], [[Reg.rFoot, 0.9]],
];

const segs = [
  [PI.head, PI.neck, 0.06, Reg.neck], [PI.neck, PI.chest, 0.1, Reg.spine], [PI.chest, PI.pelvis, 0.13, Reg.spine],
  [PI.lSh, PI.lEl, 0.055, Reg.lHum], [PI.lEl, PI.lHa, 0.045, Reg.lFore],
  [PI.rSh, PI.rEl, 0.055, Reg.rHum], [PI.rEl, PI.rHa, 0.045, Reg.rFore],
  [PI.lHip, PI.lKn, 0.075, Reg.lFem], [PI.lKn, PI.lAn, 0.06, Reg.lShin],
  [PI.rHip, PI.rKn, 0.075, Reg.rFem], [PI.rKn, PI.rAn, 0.06, Reg.rShin],
  [PI.lSh, PI.rSh, 0.06, Reg.ribs], [PI.lHip, PI.rHip, 0.08, Reg.pelvis],
].map(([a, b, r, bone]) => ({ a, b, r, bone }));

const dist0 = (p, a, b) => Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1], p[a][2] - p[b][2]);

function makeLinks() {
  const p = restPose, links = [];
  const rod = (a, b, s = 1, tag = null) => links.push({ a, b, rest: dist0(p, a, b), stiff: s, mode: 0, tag, on: true });
  const minD = (a, b, f, tag = null) => links.push({ a, b, rest: dist0(p, a, b) * f, stiff: 0.8, mode: 1, tag, on: true });
  const upper = [PI.neck, PI.chest, PI.lSh, PI.rSh];
  for (let i = 0; i < upper.length; i++) for (let j = i + 1; j < upper.length; j++) rod(upper[i], upper[j]);
  const lower = [PI.pelvis, PI.lHip, PI.rHip];
  for (let i = 0; i < lower.length; i++) for (let j = i + 1; j < lower.length; j++) rod(lower[i], lower[j]);
  rod(PI.chest, PI.pelvis);
  rod(PI.chest, PI.lHip, 0.6, Reg.spine); rod(PI.chest, PI.rHip, 0.6, Reg.spine);
  rod(PI.lSh, PI.pelvis, 0.35, Reg.spine); rod(PI.rSh, PI.pelvis, 0.35, Reg.spine);
  rod(PI.neck, PI.pelvis, 0.5, Reg.spine);
  rod(PI.head, PI.neck);
  rod(PI.head, PI.lSh, 0.25, Reg.neck); rod(PI.head, PI.rSh, 0.25, Reg.neck);
  minD(PI.head, PI.chest, 0.85, Reg.neck);
  rod(PI.lSh, PI.lEl); rod(PI.lEl, PI.lHa); minD(PI.lSh, PI.lHa, 0.35, Reg.lFore);
  rod(PI.rSh, PI.rEl); rod(PI.rEl, PI.rHa); minD(PI.rSh, PI.rHa, 0.35, Reg.rFore);
  rod(PI.lHip, PI.lKn); rod(PI.lKn, PI.lAn); rod(PI.lAn, PI.lToe); rod(PI.lKn, PI.lToe, 1, Reg.lShin); minD(PI.lHip, PI.lAn, 0.45, Reg.lFem);
  rod(PI.rHip, PI.rKn); rod(PI.rKn, PI.rAn); rod(PI.rAn, PI.rToe); rod(PI.rKn, PI.rToe, 1, Reg.rShin); minD(PI.rHip, PI.rAn, 0.45, Reg.rFem);
  links.push({ a: PI.lKn, b: PI.rKn, rest: 0.1, stiff: 0.5, mode: 1, tag: null, on: true });
  links.push({ a: PI.lAn, b: PI.rAn, rest: 0.1, stiff: 0.5, mode: 1, tag: null, on: true });
  links.push({ a: PI.lHa, b: PI.rHa, rest: 0.08, stiff: 0.5, mode: 1, tag: null, on: true });
  links.push({ a: PI.head, b: PI.pelvis, rest: 0.45, stiff: 0.8, mode: 1, tag: null, on: true });
  return links;
}

const snap = (v) => Math.floor(v / 256) * 256;

export class Ragdoll {
  constructor() {
    this.pos = new Float64Array(N * 3);
    this.prev = new Float64Array(N * 3);
    this.accel = new Float64Array(N * 3);
    this.radius = [0.12, 0.06, 0.15, 0.14, 0.07, 0.055, 0.06, 0.07, 0.055, 0.06, 0.08, 0.065, 0.055, 0.05, 0.08, 0.065, 0.055, 0.05];
    this.invMass = [0.7, 0.8, 0.3, 0.3, 0.7, 0.9, 1.1, 0.7, 0.9, 1.1, 0.5, 0.7, 0.9, 1.2, 0.5, 0.7, 0.9, 1.2];
    this.links = makeLinks();
    this.segs = segs;
    this.boxes = []; this.capsules = [];
    this.surface = { friction: 0.62, bounce: 0.18, hardness: 1, sharp: 0 };
    this.rockSurface = { friction: 0.62, bounce: 0.18, hardness: 1, sharp: 0 };
    this.origin = [0, 0, 0];
    this.nearB = []; this.nearC = [];
    this.nearestObstacle = 1e9;
    this.impacts = [];
    this.gravity = [0, -9.81, 0];
    this.h = 1 / 240;
    this.drag = 0.0038;
    this.contacts = 0; this.groundedCount = 0;
    this.surfaceGap = 1e9;
    this.hingeOn = {};
    this.resetHinges();
    this.place(restPose, [0, 0, 0], 0);
  }
  resetHinges() { for (const r of [Reg.lFem, Reg.rFem, Reg.lHum, Reg.rHum, Reg.lShin, Reg.rShin, Reg.lFore, Reg.rFore]) this.hingeOn[r] = true; }

  place(pose, o, yaw, velocity = [0, 0, 0]) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    this.origin = [snap(o[0]), snap(o[1]), snap(o[2])];
    const lo = [o[0] - this.origin[0], o[1] - this.origin[1], o[2] - this.origin[2]];
    const h = this.h;
    for (let i = 0; i < N; i++) {
      const q = pose[i];
      const x = lo[0] + q[0] * c + q[2] * s, y = lo[1] + q[1], z = lo[2] - q[0] * s + q[2] * c;
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
      this.prev[i * 3] = x - velocity[0] * h; this.prev[i * 3 + 1] = y - velocity[1] * h; this.prev[i * 3 + 2] = z - velocity[2] * h;
    }
  }

  get localCom() {
    let x = 0, y = 0, z = 0, m = 0;
    for (let i = 0; i < N; i++) { const w = 1 / this.invMass[i]; x += this.pos[i * 3] * w; y += this.pos[i * 3 + 1] * w; z += this.pos[i * 3 + 2] * w; m += w; }
    return [x / m, y / m, z / m];
  }
  get com() { const l = this.localCom; return [this.origin[0] + l[0], this.origin[1] + l[1], this.origin[2] + l[2]]; }
  wpos(i) { return [this.origin[0] + this.pos[i * 3], this.origin[1] + this.pos[i * 3 + 1], this.origin[2] + this.pos[i * 3 + 2]]; }
  lpos(i) { return [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]]; }
  get worldPos() { const o = []; for (let i = 0; i < N; i++) o.push(this.wpos(i)); return o; }
  vel(i) { const h = this.h; return [(this.pos[i * 3] - this.prev[i * 3]) / h, (this.pos[i * 3 + 1] - this.prev[i * 3 + 1]) / h, (this.pos[i * 3 + 2] - this.prev[i * 3 + 2]) / h]; }
  get maxSpeed() { let m = 0; for (let i = 0; i < N; i++) { const v = this.vel(i); m = Math.max(m, Math.hypot(v[0], v[1], v[2])); } return m; }
  get comVel() {
    let x = 0, y = 0, z = 0, m = 0;
    for (let i = 0; i < N; i++) { const w = 1 / this.invMass[i]; const v = this.vel(i); x += v[0] * w; y += v[1] * w; z += v[2] * w; m += w; }
    return [x / m, y / m, z / m];
  }
  /// prev -= v * h for every particle (adds velocity v)
  addVelocity(v) { const h = this.h; for (let i = 0; i < N; i++) { this.prev[i * 3] -= v[0] * h; this.prev[i * 3 + 1] -= v[1] * h; this.prev[i * 3 + 2] -= v[2] * h; } }
  addVelocityTo(i, v) { const h = this.h; this.prev[i * 3] -= v[0] * h; this.prev[i * 3 + 1] -= v[1] * h; this.prev[i * 3 + 2] -= v[2] * h; }
  addAccel(i, v) { this.accel[i * 3] += v[0]; this.accel[i * 3 + 1] += v[1]; this.accel[i * 3 + 2] += v[2]; }

  /// Torso frame: right (+x in rest = body's left), up, forward.
  get frame() {
    const p = this.pos;
    let rx = p[PI.lSh * 3] - p[PI.rSh * 3] + (p[PI.lHip * 3] - p[PI.rHip * 3]) * 0.5;
    let ry = p[PI.lSh * 3 + 1] - p[PI.rSh * 3 + 1] + (p[PI.lHip * 3 + 1] - p[PI.rHip * 3 + 1]) * 0.5;
    let rz = p[PI.lSh * 3 + 2] - p[PI.rSh * 3 + 2] + (p[PI.lHip * 3 + 2] - p[PI.rHip * 3 + 2]) * 0.5 + 1e-5;
    let l = Math.hypot(rx, ry, rz) || 1; rx /= l; ry /= l; rz /= l;
    const ux0 = p[PI.neck * 3] - p[PI.pelvis * 3], uy0 = p[PI.neck * 3 + 1] - p[PI.pelvis * 3 + 1], uz0 = p[PI.neck * 3 + 2] - p[PI.pelvis * 3 + 2];
    const d = ux0 * rx + uy0 * ry + uz0 * rz;
    let ux = ux0 - rx * d, uy = uy0 - ry * d + 1e-5, uz = uz0 - rz * d;
    l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
    const f = [ry * uz - rz * uy, rz * ux - rx * uz, rx * uy - ry * ux];
    return { right: [rx, ry, rz], up: [ux, uy, uz], fwd: f };
  }

  /// Spins the body about a world axis through its centre of mass (air control).
  applySpin(axis, alpha, maxRate) {
    const c = this.localCom, cv = this.comVel;
    let L = 0, I = 0;
    const rel = [];
    for (let i = 0; i < N; i++) {
      const r = [this.pos[i * 3] - c[0], this.pos[i * 3 + 1] - c[1], this.pos[i * 3 + 2] - c[2]];
      const d = r[0] * axis[0] + r[1] * axis[1] + r[2] * axis[2];
      const rp = [r[0] - axis[0] * d, r[1] - axis[1] * d, r[2] - axis[2] * d];
      rel.push(rp);
      const w = 1 / this.invMass[i];
      const v = this.vel(i); const vr = [v[0] - cv[0], v[1] - cv[1], v[2] - cv[2]];
      const cr = [rp[1] * vr[2] - rp[2] * vr[1], rp[2] * vr[0] - rp[0] * vr[2], rp[0] * vr[1] - rp[1] * vr[0]];
      L += (cr[0] * axis[0] + cr[1] * axis[1] + cr[2] * axis[2]) * w;
      I += (rp[0] * rp[0] + rp[1] * rp[1] + rp[2] * rp[2]) * w;
    }
    const rate = I > 1e-4 ? L / I : 0;
    if ((alpha > 0 && rate > maxRate) || (alpha < 0 && rate < -maxRate)) return;
    for (let i = 0; i < N; i++) {
      const rp = rel[i];
      this.accel[i * 3] += (axis[1] * rp[2] - axis[2] * rp[1]) * alpha;
      this.accel[i * 3 + 1] += (axis[2] * rp[0] - axis[0] * rp[2]) * alpha;
      this.accel[i * 3 + 2] += (axis[0] * rp[1] - axis[1] * rp[0]) * alpha;
    }
  }

  /// Muscles: pulls limbs toward pose targets in the torso frame; the reaction goes into the torso.
  applyPose(targets, k) {
    const f = this.frame;
    const o = this.lpos(PI.chest);
    const vc = this.vel(PI.chest);
    const re = [0, 0, 0];
    const sk = Math.sqrt(k) * 0.9;
    for (const [i, t] of targets) {
      const w = [o[0] + f.right[0] * t[0] + f.up[0] * t[1] + f.fwd[0] * t[2], o[1] + f.right[1] * t[0] + f.up[1] * t[1] + f.fwd[1] * t[2], o[2] + f.right[2] * t[0] + f.up[2] * t[1] + f.fwd[2] * t[2]];
      const v = this.vel(i);
      let a = [(w[0] - this.pos[i * 3]) * k - (v[0] - vc[0]) * sk, (w[1] - this.pos[i * 3 + 1]) * k - (v[1] - vc[1]) * sk, (w[2] - this.pos[i * 3 + 2]) * k - (v[2] - vc[2]) * sk];
      const m = Math.hypot(a[0], a[1], a[2]);
      if (m > 120) a = [a[0] * 120 / m, a[1] * 120 / m, a[2] * 120 / m];
      this.addAccel(i, a);
      const im = this.invMass[i];
      re[0] -= a[0] / im; re[1] -= a[1] / im; re[2] -= a[2] / im;
    }
    for (const i of [PI.chest, PI.pelvis, PI.neck]) { const im = this.invMass[i]; this.addAccel(i, [re[0] / 3 * im, re[1] / 3 * im, re[2] / 3 * im]); }
  }

  /// Collects colliders near the body for this frame's substeps, in local coordinates. Re-bases the origin when needed.
  gatherNear(frameDt) {
    let lc = this.localCom;
    if (Math.hypot(lc[0], lc[1], lc[2]) > 160) {
      const sh = [snap(this.origin[0] + lc[0]) - this.origin[0], snap(this.origin[1] + lc[1]) - this.origin[1], snap(this.origin[2] + lc[2]) - this.origin[2]];
      this.origin = [this.origin[0] + sh[0], this.origin[1] + sh[1], this.origin[2] + sh[2]];
      for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) { this.pos[i * 3 + k] -= sh[k]; this.prev[i * 3 + k] -= sh[k]; }
      lc = this.localCom;
    }
    let rad = 0;
    for (let i = 0; i < N; i++) rad = Math.max(rad, Math.hypot(this.pos[i * 3] - lc[0], this.pos[i * 3 + 1] - lc[1], this.pos[i * 3 + 2] - lc[2]));
    rad += this.maxSpeed * frameDt * 1.5 + 1;
    const O = this.origin;
    const wc = [O[0] + lc[0], O[1] + lc[1], O[2] + lc[2]];
    this.nearB.length = 0; this.nearC.length = 0;
    for (const b of this.boxes) {
      if (Math.hypot(b.c[0] - wc[0], b.c[1] - wc[1], b.c[2] - wc[2]) < b.bound + rad) {
        this.nearB.push({ cx: b.c[0] - O[0], cy: b.c[1] - O[1], cz: b.c[2] - O[2], ax: b.ax, ay: b.ay, az: b.az, h: b.h, rock: b.rock });
      }
    }
    let nearest = 1e9;
    for (const c of this.capsules) {
      const abx = c.b[0] - c.a[0], aby = c.b[1] - c.a[1], abz = c.b[2] - c.a[2];
      const L2 = abx * abx + aby * aby + abz * abz;
      const t = L2 > 1e-6 ? clampf(((wc[0] - c.a[0]) * abx + (wc[1] - c.a[1]) * aby + (wc[2] - c.a[2]) * abz) / L2, 0, 1) : 0;
      const d = Math.hypot(c.a[0] + abx * t - wc[0], c.a[1] + aby * t - wc[1], c.a[2] + abz * t - wc[2]) - c.r;
      if (d < nearest) nearest = d;
      if (d < rad) {
        this.nearC.push({ ax: c.a[0] - O[0], ay: c.a[1] - O[1], az: c.a[2] - O[2], bx: c.b[0] - O[0], by: c.b[1] - O[1], bz: c.b[2] - O[2], r: c.r, sharp: c.sharp, hard: c.hard, wood: c.wood });
      }
    }
    this.nearestObstacle = Math.min(nearest, this.surfaceGap);
  }

  substep() {
    const p = this.pos, pv = this.prev, h = this.h, hh = h * h, a = this.accel, g = this.gravity, drag = this.drag;
    const settle = this.contacts > 6;
    for (let i = 0; i < N; i++) {
      const i3 = i * 3;
      let vx = p[i3] - pv[i3], vy = p[i3 + 1] - pv[i3 + 1], vz = p[i3 + 2] - pv[i3 + 2];
      const vm = Math.sqrt(vx * vx + vy * vy + vz * vz) / h;
      const dk = -vm * drag / h;
      const dax = vx * dk, day = vy * dk, daz = vz * dk;
      const damp = settle && vm < 1.2 ? 0.985 : 0.9998;
      vx *= damp; vy *= damp; vz *= damp;
      pv[i3] = p[i3]; pv[i3 + 1] = p[i3 + 1]; pv[i3 + 2] = p[i3 + 2];
      p[i3] += vx + (g[0] + a[i3] + dax) * hh;
      p[i3 + 1] += vy + (g[1] + a[i3 + 1] + day) * hh;
      p[i3 + 2] += vz + (g[2] + a[i3 + 2] + daz) * hh;
    }
    this.contacts = 0; this.groundedCount = 0;
    for (let i = 0; i < N; i++) this.collideParticle(i, true);
    for (const s of this.segs) this.collideSegment(s, true);
    const links = this.links, im = this.invMass;
    for (let it = 0; it < 10; it++) {
      for (let k = 0; k < links.length; k++) {
        const l = links[k];
        if (!l.on) continue;
        const A = l.a * 3, B = l.b * 3;
        const dx = p[B] - p[A], dy = p[B + 1] - p[A + 1], dz = p[B + 2] - p[A + 2];
        const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (len <= 1e-6) continue;
        if (l.mode === 1 && len >= l.rest) continue;
        const wa = im[l.a], wb = im[l.b];
        const f = (len - l.rest) / (len * (wa + wb)) * l.stiff;
        p[A] += dx * f * wa; p[A + 1] += dy * f * wa; p[A + 2] += dz * f * wa;
        p[B] -= dx * f * wb; p[B + 1] -= dy * f * wb; p[B + 2] -= dz * f * wb;
      }
      if (it % 2 === 1) this.hinges();
      if (it % 3 === 2 || it === 9) for (let i = 0; i < N; i++) this.collideParticle(i, false);
    }
    for (const s of this.segs) this.collideSegment(s, false);
  }

  /// A broken bone stops holding its shape: the joints around it go floppy.
  fracture(r) {
    for (const l of this.links) if (l.tag === r) { if (l.mode === 1) l.on = false; else l.stiff = Math.min(l.stiff, r === Reg.spine ? 0.06 : 0.12); }
    this.hingeOn[r] = false;
  }
  resetFractures() { this.links = makeLinks(); this.resetHinges(); }

  hinges() {
    const f = this.frame, p = this.pos, fw = f.fwd;
    for (const [hip, kn, an, r1, r2] of [[PI.lHip, PI.lKn, PI.lAn, Reg.lFem, Reg.lShin], [PI.rHip, PI.rKn, PI.rAn, Reg.rFem, Reg.rShin]]) {
      if (!(this.hingeOn[r1] && this.hingeOn[r2])) continue;
      let d = 0;
      for (let k = 0; k < 3; k++) d += (p[kn * 3 + k] - (p[hip * 3 + k] + p[an * 3 + k]) * 0.5) * fw[k];
      if (d < -0.01) {
        const s = -0.01 - d;
        for (let k = 0; k < 3; k++) { const c = fw[k] * s; p[kn * 3 + k] += c * 0.6; p[hip * 3 + k] -= c * 0.2; p[an * 3 + k] -= c * 0.2; }
      }
    }
    for (const [sh, el, ha, r1, r2] of [[PI.lSh, PI.lEl, PI.lHa, Reg.lHum, Reg.lFore], [PI.rSh, PI.rEl, PI.rHa, Reg.rHum, Reg.rFore]]) {
      if (!(this.hingeOn[r1] && this.hingeOn[r2])) continue;
      let d = 0;
      for (let k = 0; k < 3; k++) d += (p[el * 3 + k] - (p[sh * 3 + k] + p[ha * 3 + k]) * 0.5) * fw[k];
      if (d > 0.01) {
        const s = d - 0.01;
        for (let k = 0; k < 3; k++) { const c = fw[k] * s; p[el * 3 + k] -= c * 0.6; p[sh * 3 + k] += c * 0.15; p[ha * 3 + k] += c * 0.25; }
      }
    }
  }

  clearForces() { this.accel.fill(0); }

  respondVelocity(i, nx, ny, nz, s, isRock, boneHit, sharp, wood) {
    const p = this.pos, pv = this.prev, h = this.h, i3 = i * 3;
    const vx = (p[i3] - pv[i3]) / h, vy = (p[i3 + 1] - pv[i3 + 1]) / h, vz = (p[i3 + 2] - pv[i3 + 2]) / h;
    const vn = vx * nx + vy * ny + vz * nz;
    if (vn >= 0) return;
    const impact = -vn;
    if (impact > 2.5) {
      const r = this.radius[i];
      this.impacts.push({ particle: i, bone: boneHit, t: 0.5, speed: impact * s.hardness, normal: [nx, ny, nz],
        point: [this.origin[0] + p[i3] - nx * r, this.origin[1] + p[i3 + 1] - ny * r, this.origin[2] + p[i3 + 2] - nz * r], rock: isRock, sharp, wood });
    }
    let tx = vx - nx * vn, ty = vy - ny * vn, tz = vz - nz * vn;
    const vtm = Math.sqrt(tx * tx + ty * ty + tz * tz);
    if (vtm > 1e-6) { const k = Math.max(0, 1 - s.friction * impact / vtm); tx *= k; ty *= k; tz *= k; }
    tx *= 0.995; ty *= 0.995; tz *= 0.995;
    const vnNew = impact > 1.5 ? impact * s.bounce : 0;
    pv[i3] = p[i3] - (tx + nx * vnNew) * h;
    pv[i3 + 1] = p[i3 + 1] - (ty + ny * vnNew) * h;
    pv[i3 + 2] = p[i3 + 2] - (tz + nz * vnNew) * h;
  }

  capSurface(c) {
    const s = this.rockSurface;
    return { friction: s.friction, bounce: s.bounce, hardness: s.hardness * c.hard, sharp: Math.max(s.sharp, c.sharp) };
  }

  collideParticle(i, respond) {
    const r = this.radius[i], p = this.pos, pv = this.prev, i3 = i * 3;
    for (let k = 0; k < this.nearB.length; k++) {
      const b = this.nearB[k];
      const dx = p[i3] - b.cx, dy = p[i3 + 1] - b.cy, dz = p[i3 + 2] - b.cz;
      const lx = dx * b.ax[0] + dy * b.ax[1] + dz * b.ax[2];
      const ly = dx * b.ay[0] + dy * b.ay[1] + dz * b.ay[2];
      const lz = dx * b.az[0] + dy * b.az[1] + dz * b.az[2];
      const px = b.h[0] + r - Math.abs(lx), py = b.h[1] + r - Math.abs(ly), pz = b.h[2] + r - Math.abs(lz);
      if (px <= 0 || py <= 0 || pz <= 0) continue;
      let n, pen;
      if (py <= px && py <= pz) { n = b.ay; pen = py; if (ly < 0) n = [-n[0], -n[1], -n[2]]; }
      else if (pz <= px) { n = b.az; pen = pz; if (lz < 0) n = [-n[0], -n[1], -n[2]]; }
      else { n = b.ax; pen = px; if (lx < 0) n = [-n[0], -n[1], -n[2]]; }
      p[i3] += n[0] * pen; p[i3 + 1] += n[1] * pen; p[i3 + 2] += n[2] * pen;
      if (respond) {
        this.contacts++;
        if (n[1] > 0.5) this.groundedCount++;
        this.respondVelocity(i, n[0], n[1], n[2], b.rock ? this.rockSurface : this.surface, b.rock, null, 0, false);
      } else { pv[i3] += n[0] * pen; pv[i3 + 1] += n[1] * pen; pv[i3 + 2] += n[2] * pen; }
    }
    for (let k = 0; k < this.nearC.length; k++) {
      const c = this.nearC[k];
      const abx = c.bx - c.ax, aby = c.by - c.ay, abz = c.bz - c.az;
      const L2 = abx * abx + aby * aby + abz * abz;
      let t = 0;
      if (L2 > 1e-6) { t = ((p[i3] - c.ax) * abx + (p[i3 + 1] - c.ay) * aby + (p[i3 + 2] - c.az) * abz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t; }
      const dx = p[i3] - (c.ax + abx * t), dy = p[i3 + 1] - (c.ay + aby * t), dz = p[i3 + 2] - (c.az + abz * t);
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const pen = c.r + r - dist;
      if (!(pen > 0) || dist <= 1e-5) continue;
      const nx = dx / dist, ny = dy / dist, nz = dz / dist;
      p[i3] += nx * pen; p[i3 + 1] += ny * pen; p[i3 + 2] += nz * pen;
      if (respond) {
        this.contacts++;
        if (ny > 0.5) this.groundedCount++;
        this.respondVelocity(i, nx, ny, nz, this.capSurface(c), true, null, c.sharp, c.wood);
      } else { pv[i3] += nx * pen; pv[i3 + 1] += ny * pen; pv[i3 + 2] += nz * pen; }
    }
  }

  collideSegment(sg, respond) {
    const p = this.pos, pv = this.prev, h = this.h, A = sg.a * 3, B = sg.b * 3;
    for (let k = 0; k < this.nearC.length; k++) {
      const c = this.nearC[k];
      const p1x = p[A], p1y = p[A + 1], p1z = p[A + 2];
      const d1x = p[B] - p1x, d1y = p[B + 1] - p1y, d1z = p[B + 2] - p1z;
      const d2x = c.bx - c.ax, d2y = c.by - c.ay, d2z = c.bz - c.az;
      const rx = p1x - c.ax, ry = p1y - c.ay, rz = p1z - c.az;
      const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz;
      let s = 0, t = 0;
      if (a <= 1e-8 && e <= 1e-8) { s = 0; t = 0; } else if (a <= 1e-8) { t = clampf(f / e, 0, 1); } else {
        const cc = d1x * rx + d1y * ry + d1z * rz;
        if (e <= 1e-8) { s = clampf(-cc / a, 0, 1); } else {
          const b = d1x * d2x + d1y * d2y + d1z * d2z;
          const den = a * e - b * b;
          s = den > 1e-8 ? clampf((b * f - cc * e) / den, 0, 1) : 0;
          t = (b * s + f) / e;
          if (t < 0) { t = 0; s = clampf(-cc / a, 0, 1); } else if (t > 1) { t = 1; s = clampf((b - cc) / a, 0, 1); }
        }
      }
      if (s < 0.08 || s > 0.92) continue;
      const qx = p1x + d1x * s, qy = p1y + d1y * s, qz = p1z + d1z * s;
      const dx = qx - (c.ax + d2x * t), dy = qy - (c.ay + d2y * t), dz = qz - (c.az + d2z * t);
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const pen = c.r + sg.r - dist;
      if (!(pen > 0) || dist <= 1e-5) continue;
      const nx = dx / dist, ny = dy / dist, nz = dz / dist;
      const wa = 1 - s, wb = s, den = wa * wa + wb * wb;
      const ka = pen * wa / den, kb = pen * wb / den;
      p[A] += nx * ka; p[A + 1] += ny * ka; p[A + 2] += nz * ka;
      p[B] += nx * kb; p[B + 1] += ny * kb; p[B + 2] += nz * kb;
      if (respond) {
        const sf = this.capSurface(c);
        const vqx = ((p[A] - pv[A]) * wa + (p[B] - pv[B]) * wb) / h;
        const vqy = ((p[A + 1] - pv[A + 1]) * wa + (p[B + 1] - pv[B + 1]) * wb) / h;
        const vqz = ((p[A + 2] - pv[A + 2]) * wa + (p[B + 2] - pv[B + 2]) * wb) / h;
        const vn = vqx * nx + vqy * ny + vqz * nz;
        if (vn >= 0) continue;
        const impact = -vn;
        if (impact > 2.5) {
          this.impacts.push({ particle: s < 0.5 ? sg.a : sg.b, bone: sg.bone, t: s, speed: impact * sf.hardness, normal: [nx, ny, nz],
            point: [this.origin[0] + qx - nx * sg.r, this.origin[1] + qy - ny * sg.r, this.origin[2] + qz - nz * sg.r], rock: true, sharp: c.sharp, wood: c.wood });
        }
        let tx = vqx - nx * vn, ty = vqy - ny * vn, tz = vqz - nz * vn;
        const vtm = Math.sqrt(tx * tx + ty * ty + tz * tz);
        if (vtm > 1e-6) { const m = Math.min(1, sf.friction * impact / vtm); tx *= m; ty *= m; tz *= m; } else { tx = ty = tz = 0; }
        const j = impact * (1 + sf.bounce * 0.5);
        const dvx = nx * j - tx, dvy = ny * j - ty, dvz = nz * j - tz;
        const fa = wa / den * h, fb = wb / den * h;
        pv[A] -= dvx * fa; pv[A + 1] -= dvy * fa; pv[A + 2] -= dvz * fa;
        pv[B] -= dvx * fb; pv[B + 1] -= dvy * fb; pv[B + 2] -= dvz * fb;
      } else {
        pv[A] += nx * ka; pv[A + 1] += ny * ka; pv[A + 2] += nz * ka;
        pv[B] += nx * kb; pv[B + 1] += ny * kb; pv[B + 2] += nz * kb;
      }
    }
  }
}
