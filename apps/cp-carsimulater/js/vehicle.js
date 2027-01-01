// Vehicle kinds, body proportions, tuning and the player's car physics (Vehicle.swift + CarModel.swift specs).
import { smoothstep, mix, clamp } from './util.js';

export const K = { sedan: 0, hatch: 1, suv: 2, coupe: 3, pickup: 4, van: 5, boxTruck: 6, semi: 7, motorcycle: 8, police: 9 };
export const KindInfo = {
  isTruck: k => k === K.boxTruck || k === K.semi,
  isBike: k => k === K.motorcycle,
  name: k => ['Sedan', 'Hatchback', 'SUV', 'Sports Coupe', 'Pickup Truck', 'Minivan', 'Box Truck', 'Semi Truck (18-wheeler)', 'Sport Motorcycle', 'Police Cruiser'][k],
  licenseClass: k => (k === K.semi ? 'A' : k === K.boxTruck ? 'B' : k === K.motorcycle ? 'M' : 'C'),
};

/// Body proportions. f runs 0 (front bumper) to 1 (rear bumper).
export class BodySpec {
  constructor(kind, o) {
    Object.assign(this, o);
    this.kind = kind;
  }
  get track() { return this.W - 0.24; }
  get rearOver() { return this.L - this.wb - this.frontOver; }
  z(f) { return -this.wb / 2 - this.frontOver + f * this.L; }
  get zFront() { return this.z(0); }
  get zRear() { return this.z(1); }
  get fullLength() { return this.kind === K.semi ? 21.5 : this.kind === K.boxTruck ? 8.4 : this.L; }
  get fullWidth() { return KindInfo.isTruck(this.kind) ? 2.55 : this.W; }
  get boxCenterZ() {
    if (this.kind === K.semi || this.kind === K.boxTruck) return this.zFront + this.fullLength / 2;
    return (this.zFront + this.zRear) / 2;
  }
  static make(k) {
    const S = (o) => new BodySpec(k, o);
    switch (k) {
      case K.sedan: case K.police:
        return S({ L: 4.85, W: 1.84, wb: 2.83, wheelR: 0.335, clearance: 0.16, noseH: 0.66, hoodH: 0.9, beltH: 0.96, deckH: 0.98, tailH: 0.9, roofH: 1.44, fWS0: 0.31, fWS1: 0.46, fR1: 0.69, fRW1: 0.84, frontOver: 0.95 });
      case K.hatch:
        return S({ L: 4.3, W: 1.79, wb: 2.63, wheelR: 0.32, clearance: 0.15, noseH: 0.64, hoodH: 0.9, beltH: 0.95, deckH: 1.0, tailH: 0.92, roofH: 1.46, fWS0: 0.3, fWS1: 0.46, fR1: 0.84, fRW1: 0.97, frontOver: 0.88 });
      case K.suv:
        return S({ L: 4.8, W: 1.93, wb: 2.86, wheelR: 0.38, clearance: 0.22, noseH: 0.86, hoodH: 1.08, beltH: 1.14, deckH: 1.18, tailH: 1.1, roofH: 1.76, fWS0: 0.29, fWS1: 0.43, fR1: 0.9, fRW1: 0.975, frontOver: 0.95 });
      case K.coupe:
        return S({ L: 4.55, W: 1.9, wb: 2.62, wheelR: 0.34, clearance: 0.12, noseH: 0.58, hoodH: 0.8, beltH: 0.86, deckH: 0.9, tailH: 0.83, roofH: 1.28, fWS0: 0.35, fWS1: 0.52, fR1: 0.66, fRW1: 0.88, frontOver: 1.0 });
      case K.pickup:
        return S({ L: 5.85, W: 2.03, wb: 3.68, wheelR: 0.41, clearance: 0.26, noseH: 1.02, hoodH: 1.26, beltH: 1.3, deckH: 1.3, tailH: 1.24, roofH: 1.95, fWS0: 0.24, fWS1: 0.33, fR1: 0.6, fRW1: 0.62, frontOver: 0.98 });
      case K.van:
        return S({ L: 5.1, W: 1.99, wb: 3.03, wheelR: 0.36, clearance: 0.17, noseH: 0.78, hoodH: 1.02, beltH: 1.1, deckH: 1.14, tailH: 1.05, roofH: 1.78, fWS0: 0.19, fWS1: 0.33, fR1: 0.95, fRW1: 0.99, frontOver: 0.98 });
      case K.boxTruck:
        return S({ L: 2.45, W: 2.25, wb: 5.0, wheelR: 0.46, clearance: 0.3, noseH: 1.15, hoodH: 1.45, beltH: 1.55, deckH: 1.55, tailH: 1.4, roofH: 2.55, fWS0: 0.2, fWS1: 0.36, fR1: 0.9, fRW1: 0.96, frontOver: 0.9 });
      case K.motorcycle:
        return S({ L: 2.1, W: 0.8, wb: 1.42, wheelR: 0.31, clearance: 0.13, noseH: 0.95, hoodH: 0.95, beltH: 0.9, deckH: 0.9, tailH: 0.9, roofH: 1.6, fWS0: 0.3, fWS1: 0.4, fR1: 0.6, fRW1: 0.7, frontOver: 0.36 });
      case K.semi:
        return S({ L: 6.4, W: 2.46, wb: 4.6, wheelR: 0.52, clearance: 0.35, noseH: 1.4, hoodH: 1.72, beltH: 1.95, deckH: 1.2, tailH: 1.1, roofH: 3.35, fWS0: 0.37, fWS1: 0.43, fR1: 0.72, fRW1: 0.74, frontOver: 0.85 });
    }
  }
}

const T = (mass, inertiaK, cgFront, cgH, maxTorque, peakRPM, idle, redline, gears, final, reverse, drive, cyl, diesel, cdA, mu, brakeG, hp) =>
  ({ mass, inertiaK, cgFront, cgH, maxTorque, peakRPM, idle, redline, gears, final, reverse, drive, cyl, diesel, cdA, mu, brakeG, hp });

export const Tuning = {
  make(k) {
    const t = Tuning.base(k);
    t.vmaxMph = [130, 124, 120, 174, 112, 115, 75, 68, 186, 150][k];
    return t;
  },
  base(k) {
    switch (k) {
      case K.sedan: return T(1560, 1.0, 0.44, 0.52, 362, 4700, 700, 6800, [4.4, 2.73, 1.83, 1.39, 1.0, 0.77], 3.23, 3.5, 0, 6, false, 0.64, 1.0, 1.0, 290);
      case K.hatch: return T(1310, 0.95, 0.4, 0.5, 250, 4000, 750, 6600, [3.73, 2.3, 1.55, 1.14, 0.87, 0.69], 3.94, 3.4, 0, 4, false, 0.62, 1.0, 1.0, 180);
      case K.suv: return T(2050, 1.1, 0.47, 0.68, 470, 4200, 650, 6200, [4.7, 2.84, 1.9, 1.38, 1.0, 0.8], 3.31, 3.7, 2, 6, false, 0.92, 0.95, 0.95, 330);
      case K.coupe: return T(1620, 0.9, 0.5, 0.46, 570, 4800, 750, 7400, [3.56, 2.53, 1.68, 1.24, 1.0, 0.74], 3.55, 3.2, 1, 8, false, 0.6, 1.1, 1.1, 480);
      case K.pickup: return T(2400, 1.2, 0.44, 0.72, 620, 4000, 600, 5800, [4.17, 2.34, 1.52, 1.14, 0.87, 0.69], 3.55, 3.4, 1, 8, false, 1.15, 0.92, 0.9, 400);
      case K.van: return T(2000, 1.1, 0.43, 0.65, 355, 4800, 650, 6400, [4.48, 2.87, 1.84, 1.41, 1.0, 0.74], 3.24, 3.6, 0, 6, false, 0.95, 0.95, 0.92, 280);
      case K.boxTruck: return T(9000, 1.6, 0.55, 1.2, 1100, 1500, 650, 2600, [6.0, 3.5, 2.2, 1.5, 1.0, 0.75], 4.3, 6.0, 1, 6, true, 5.5, 0.8, 0.65, 260);
      case K.motorcycle: return T(285, 0.6, 0.5, 0.62, 113, 10500, 1300, 13000, [2.6, 1.95, 1.6, 1.38, 1.2, 1.07], 4.6, 2.6, 1, 4, false, 0.36, 1.1, 1.0, 190);
      case K.police: return T(1800, 1.0, 0.48, 0.55, 520, 4500, 700, 6600, [4.7, 3.14, 2.1, 1.67, 1.29, 1.0, 0.84, 0.67], 3.07, 3.3, 2, 6, false, 0.7, 1.05, 1.05, 400);
      case K.semi: return T(18000, 2.2, 0.5, 1.4, 2500, 1200, 600, 2100, [12.8, 9.25, 6.74, 4.92, 3.53, 2.59, 1.89, 1.38, 1.0, 0.73], 3.36, 12.0, 1, 6, true, 7.5, 0.8, 0.6, 500);
    }
  },
  torque(t, rpm) {
    const x = (rpm - t.peakRPM) / (t.diesel ? 1400 : t.redline * 0.62);
    const v = 1 - x * x * (rpm > t.peakRPM ? 1.3 : 0.9);
    return t.maxTorque * Math.max(0.25, v);
  },
};

export class DriveInput {
  constructor(throttle = 0, brake = 0, steer = 0) { this.throttle = throttle; this.brake = brake; this.steer = steer; this.handbrake = false; }
}

function circle(F, lim) {
  // F = {x, y}; clamps to the friction circle, returns traction excess
  let over = 0;
  if (Math.abs(F.x) > lim) { over = Math.abs(F.x) / lim - 1; F.x = lim * (F.x < 0 ? -1 : 1); }
  const rem = Math.sqrt(Math.max(0, lim * lim - F.x * F.x));
  if (Math.abs(F.y) > rem) F.y = rem * (F.y < 0 ? -1 : 1);
  return over;
}

/// Planar rigid body on two axles with Pacejka-style tyres, load transfer, a torque converter,
/// automatic/manual gearbox and light stability control.
export class Vehicle {
  constructor(spec) {
    this.spec = spec;
    this.t = Tuning.make(spec.kind);
    this.L = spec.wb;
    this.a = spec.wb * this.t.cgFront;
    this.b = spec.wb - this.a;
    const len = spec.fullLength;
    this.inertia = this.t.mass * (len * len + spec.W * spec.W) / 12 * this.t.inertiaK;
    this.Rw = spec.wheelR;
    this.x = 0; this.z = 0; this.heading = 0;
    this.vx = 0; this.vy = 0;          // world velocity (x, z)
    this.yawRate = 0; this.steer = 0; this.rpm = 0; this.gear = 1; this.auto = true; this.shiftTimer = 0;
    this.engineOn = false; this.crank = 0; this.stalled = false; this.limiterCut = 0;
    this.throttle = 0; this.brake = 0; this.ax = 0; this.ay = 0;
    this.slipFront = 0; this.slipRear = 0; this.spin = 0; this.skid = 0;
    this.damage = 0; this.odometer = 0; this.mu = 1; this.reverseHold = 0; this.lastShift = 0; this.converterSlip = 0;
    this.roll = 0; this.pitch = 0; this.rollV = 0; this.pitchV = 0; this.bump = 0;
    this.surfaceGrip = 1; this.grade = 0; this.handbrakeDev = false;
  }
  get fx() { return Math.sin(this.heading); }
  get fz() { return -Math.cos(this.heading); }
  get rx() { return Math.cos(this.heading); }
  get rz() { return Math.sin(this.heading); }
  get u() { return this.vx * Math.sin(this.heading) - this.vy * Math.cos(this.heading); }
  get vLat() { return this.vx * Math.cos(this.heading) + this.vy * Math.sin(this.heading); }
  get speed() { return Math.hypot(this.vx, this.vy); }
  get gearCount() { return this.t.gears.length; }
  setForwardSpeed(v) { this.vx = Math.sin(this.heading) * v; this.vy = -Math.cos(this.heading) * v; }

  steerLock(v) { return (this.spec.kind === K.boxTruck || this.spec.kind === K.semi ? 0.55 : 0.62) / (1 + v * v / 45); }
  ratio(g) { return g < 0 ? -this.t.reverse : g === 0 ? 0 : this.t.gears[g - 1]; }
  get gearLabel() {
    if (!this.engineOn && this.crank <= 0) return 'P';
    if (this.gear < 0) return 'R';
    if (this.gear === 0) return 'N';
    return (this.auto ? 'D' : 'M') + this.gear;
  }
  startEngine() { if (this.engineOn || this.crank > 0 || this.damage >= 1) return; this.crank = 1.1; }
  shift(dir) {
    if (!this.engineOn) return;
    this.auto = false;
    const ng = Math.max(-1, Math.min(this.gearCount, this.gear + dir));
    if (ng === this.gear) return;
    if (ng < 0 && this.u > 1.5) return;
    this.gear = ng; this.shiftTimer = 0.18; this.lastShift = dir;
  }

  step(dt, inpIn) {
    const t = this.t, spec = this.spec;
    const inp = this.handbrakeDev ? { throttle: 1, brake: inpIn.brake, steer: 1, handbrake: true } : inpIn;
    const uNow = this.u, absU = Math.abs(uNow);
    const isTruck = spec.kind === K.boxTruck || spec.kind === K.semi, isBike = spec.kind === K.motorcycle;

    if (this.crank > 0) {
      this.crank -= dt;
      this.rpm = 180 + 60 * Math.sin(this.crank * 40);
      if (this.crank <= 0) { this.engineOn = true; this.stalled = false; this.rpm = t.idle * 1.8; this.gear = Math.max(this.gear, 1); }
    }
    if (this.damage >= 1 && this.engineOn) { this.engineOn = false; this.stalled = true; }

    // steering eased like hands on a wheel
    const lock = this.steerLock(absU);
    const target = inp.steer * lock;
    const tFull = 0.22 + absU * 0.016;
    const returning = Math.abs(target) < Math.abs(this.steer) || target * this.steer < 0;
    const rate = lock / (returning ? tFull * 0.55 : tFull);
    this.steer += clamp(target - this.steer, -rate * dt, rate * dt);

    let th = inp.throttle, br = inp.brake;
    if (this.auto && this.engineOn) {
      if (this.gear > 0 && absU < 0.4 && inp.brake > 0.5 && inp.throttle < 0.1) {
        this.reverseHold += dt;
        if (this.reverseHold > 0.35) { this.gear = -1; this.reverseHold = 0; this.lastShift = -1; }
      } else if (this.gear < 0 && absU < 0.4 && inp.throttle > 0.5 && inp.brake < 0.1) {
        this.reverseHold += dt;
        if (this.reverseHold > 0.2) { this.gear = 1; this.reverseHold = 0; this.lastShift = 1; }
      } else this.reverseHold = 0;
      if (this.gear < 0) { th = inp.brake; br = inp.throttle; }
    }
    this.throttle += (th - this.throttle) * Math.min(1, dt * 10);
    this.brake += (br - this.brake) * Math.min(1, dt * 14);

    // engine & gearbox
    const wheelRPM = uNow / this.Rw * 60 / (2 * Math.PI);
    const r = this.ratio(this.gear) * t.final;
    const coupled = Math.abs(wheelRPM * r);
    let driveF = 0;
    if (this.shiftTimer > 0) this.shiftTimer -= dt;
    if (this.engineOn) {
      const stall = t.diesel ? t.idle + 500 : t.idle + (isBike ? 5200 : 1600);
      const slipRPM = mix(t.idle, stall, this.throttle);
      let tg = this.gear === 0 ? mix(t.idle, t.redline, this.throttle) : Math.max(coupled, slipRPM);
      if (this.shiftTimer > 0) tg = mix(this.rpm, tg, 0.3);
      this.rpm += (tg - this.rpm) * Math.min(1, dt * (this.gear === 0 ? 6 : 14));
      this.converterSlip = this.gear === 0 ? 0 : clamp(1 - coupled / Math.max(this.rpm, 1), 0, 1);
      if (this.rpm > t.redline) this.limiterCut = 0.07;
      if (uNow * 2.23694 > t.vmaxMph) this.limiterCut = Math.max(this.limiterCut, 0.03);
      if (this.limiterCut > 0) this.limiterCut -= dt;
      const fuel = this.limiterCut > 0 ? 0 : this.throttle;
      const drag = -(0.05 + this.rpm / t.redline * 0.14) * t.maxTorque * (1 - fuel);
      const eng = Tuning.torque(t, this.rpm) * fuel + drag;
      const mult = 1 + 1.1 * this.converterSlip * this.converterSlip;
      if (this.gear !== 0 && this.shiftTimer <= 0) {
        driveF = eng * r * 0.88 * (eng > 0 ? mult : 1) / this.Rw;
        if (eng < 0) driveF = -Math.abs(driveF) * (uNow >= 0 ? 1 : -1) * (absU < 1 ? absU : 1);
      }
      if (this.auto && this.gear > 0 && this.shiftTimer <= 0) {
        const up = mix(t.diesel ? 1400 : 2000, t.redline - (t.diesel ? 150 : 350), Math.pow(this.throttle, 1.4));
        const down = mix(t.diesel ? 900 : 1150, t.diesel ? 1500 : 3900, this.throttle * this.throttle);
        if (this.gear < this.gearCount && coupled > up && this.converterSlip < 0.2) { this.gear += 1; this.shiftTimer = t.diesel ? 0.45 : 0.22; this.lastShift = 1; }
        else if (this.gear > 1 && coupled < down) {
          const nr = this.ratio(this.gear - 1) * t.final;
          if (Math.abs(wheelRPM * nr) < t.redline * 0.9) { this.gear -= 1; this.shiftTimer = 0.2; this.lastShift = -1; }
        }
      }
    } else if (this.crank <= 0) {
      this.rpm = Math.max(0, this.rpm - dt * 1500);
    }

    // loads
    const m = t.mass, g = 9.81, a = this.a, b = this.b, L = this.L;
    let Fzf = m * g * b / L - m * this.ax * t.cgH / L;
    let Fzr = m * g * a / L + m * this.ax * t.cgH / L;
    Fzf = Math.max(Fzf, m * g * 0.08); Fzr = Math.max(Fzr, m * g * 0.08);
    const muF = t.mu * this.surfaceGrip * this.mu;
    let muR = muF;
    if (inp.handbrake) muR *= 0.5;

    const Ff = _Ff, Fr = _Fr;
    Ff.x = 0; Fr.x = 0;
    switch (t.drive) {
      case 0: Ff.x = driveF; break;
      case 1: Fr.x = driveF; break;
      default: Ff.x = driveF * 0.4; Fr.x = driveF * 0.6;
    }
    const brakeMax = t.brakeG * g * m * (0.9 + 0.1 * muF);
    const bf = this.brake * brakeMax;
    const dir = uNow >= 0 ? 1 : -1;
    if (absU > 0.05) { Ff.x -= dir * bf * 0.66; Fr.x -= dir * bf * 0.34; }
    if (inp.handbrake && absU > 0.05) Fr.x -= dir * muR * Fzr * 0.9;

    const vl = this.vLat;
    const fvLat = vl + a * this.yawRate, rvLat = vl - b * this.yawRate;
    const cs = Math.cos(this.steer), sn = Math.sin(this.steer);
    const fwLong = uNow * cs + fvLat * sn, fwLat = -uNow * sn + fvLat * cs;
    const denom = Math.max(absU, 1.0);
    const alphaF = Math.atan2(fwLat, Math.max(Math.abs(fwLong), 1.0));
    const alphaR = Math.atan2(rvLat, denom);
    const B = isTruck ? 10 : 15, C = 1.35;
    Ff.y = -muF * Fzf * Math.sin(C * Math.atan(B * alphaF));
    Fr.y = -muR * Fzr * Math.sin(C * Math.atan(B * alphaR));
    const spinF = circle(Ff, muF * Fzf);
    const spinR = circle(Fr, muR * Fzr);
    this.spin = Math.min(1, (spinF + spinR) * 2);
    this.slipFront = Math.abs(alphaF); this.slipRear = Math.abs(alphaR);
    const latSat = Math.max(Math.abs(alphaF), Math.abs(alphaR)) * B / 2.3;
    this.skid = clamp(Math.max(latSat - 0.75, 0) * 1.8 + this.spin + (inp.handbrake && absU > 3 ? 0.6 : 0) + (this.brake > 0.95 && absU > 8 ? 0.15 : 0), 0, 1) * smoothstep(2, 6, absU);

    let Fx = Ff.x * cs - Ff.y * sn + Fr.x;
    const Fy = Ff.x * sn + Ff.y * cs + Fr.y;
    Fx -= 0.5 * 1.2 * t.cdA * uNow * absU;
    if (absU > 0.05) Fx -= dir * (0.012 * m * g + (this.surfaceGrip < 0.9 ? 0.05 * m * g : 0));
    Fx -= m * g * this.grade;
    let tau = a * (Ff.x * sn + Ff.y * cs) - b * Fr.y;
    const rKin = uNow * Math.tan(this.steer) / L;
    tau -= (this.yawRate - rKin) * this.inertia * 1.2 * smoothstep(8, 16, absU) * (inp.handbrake ? 0 : 1);

    const fwx = Math.sin(this.heading), fwz = -Math.cos(this.heading), rtx = -fwz, rtz = fwx;
    const accx = (fwx * Fx + rtx * Fy) / m, accz = (fwz * Fx + rtz * Fy) / m;
    let nvx = this.vx + accx * dt, nvz = this.vy + accz * dt;
    const newU = nvx * fwx + nvz * fwz;
    if (this.brake > 0.05 && this.throttle < 0.05 && uNow * newU <= 0 && absU < 1) { nvx -= fwx * newU; nvz -= fwz * newU; }
    if (!this.engineOn && this.brake < 0.05 && absU < 0.02) { nvx = 0; nvz = 0; }
    this.vx = nvx; this.vy = nvz;
    this.yawRate += tau / this.inertia * dt;

    const kk = uNow < 0 ? 0 : smoothstep(1.5, 5, absU);
    this.yawRate = mix((this.vx * fwx + this.vy * fwz) * Math.tan(this.steer) / L, this.yawRate, kk);
    if (kk < 1) {
      const lat = this.vx * rtx + this.vy * rtz;
      const f = lat * (1 - kk) * Math.min(1, dt * 20);
      this.vx -= rtx * f; this.vy -= rtz * f;
    }
    this.heading += this.yawRate * dt;
    this.x += this.vx * dt;
    this.z += this.vy * dt;
    this.odometer += absU * dt;

    this.ax += (Fx / m - this.ax) * Math.min(1, dt * 8);
    this.ay += (Fy / m - this.ay) * Math.min(1, dt * 8);

    const pitchT = -this.ax * (isBike ? 0.012 : 0.0045);
    if (isBike) {
      const rollT = -Math.atan(clamp(this.ay / 9.81, -1.25, 1.25)) * smoothstep(0.5, 3, absU);
      this.rollV += ((rollT - this.roll) * 70 - this.rollV * 14) * dt;
    } else {
      const rollT = this.ay * (isTruck ? 0.004 : 0.0065);
      this.rollV += ((rollT - this.roll) * 90 - this.rollV * 11) * dt;
    }
    this.pitchV += ((pitchT - this.pitch) * 110 - this.pitchV * 13) * dt;
    this.roll += this.rollV * dt;
    this.pitch += this.pitchV * dt;
    this.bump *= Math.max(0, 1 - dt * 8);
  }

  /// Collision response at a contact point rc (world offset from the car centre), normal n towards the car.
  impulse(rcx, rcz, nx, nz, ovx = 0, ovz = 0, otherInvMass = 0, e = 0.2, fr = 0.5) {
    const im = 1 / this.t.mass, ii = 1 / this.inertia;
    // perp(rc) = (-rc.y, rc.x)
    let vcx = this.vx - rcz * this.yawRate - ovx, vcz = this.vy + rcx * this.yawRate - ovz;
    const vn = vcx * nx + vcz * nz;
    if (vn >= 0) return 0;
    const rn = rcx * nz - rcz * nx;
    const j = -(1 + e) * vn / (im + otherInvMass + rn * rn * ii);
    this.vx += nx * j * im; this.vy += nz * j * im;
    this.yawRate += rn * j * ii;
    const tx = -nz, tz = nx;
    vcx = this.vx - rcz * this.yawRate - ovx; vcz = this.vy + rcx * this.yawRate - ovz;
    const vt = vcx * tx + vcz * tz;
    const rt = rcx * tz - rcz * tx;
    let jt = -vt / (im + otherInvMass + rt * rt * ii);
    jt = clamp(jt, -fr * j, fr * j);
    this.vx += tx * jt * im; this.vy += tz * jt * im;
    this.yawRate += rt * jt * ii;
    return j;
  }

  /// Box corners as world offsets from the car origin.
  corners() {
    const sp = this.spec;
    const hw = sp.fullWidth / 2, zc = sp.boxCenterZ, hl = sp.fullLength / 2;
    const fx = Math.sin(this.heading), fz = -Math.cos(this.heading), rx = -fz, rz = fx;
    const out = [];
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const lz = zc + sz * hl;
      out.push({ x: rx * sx * hw - fx * lz, y: rz * sx * hw - fz * lz });
    }
    return out;
  }
}
const _Ff = { x: 0, y: 0 }, _Fr = { x: 0, y: 0 };
