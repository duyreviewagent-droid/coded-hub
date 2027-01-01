// Rigid-body flight model of a light sport monoplane (port of FlightModel.swift).
// Axes: body -Z forward, +Y up, +X right. World Y up, north = -Z.
import { Q, V, clamp, smoothstep } from './util.js';
import { SURF } from './terrain.js';

export class FlightModel {
  constructor() {
    this.mass = 1150; this.payload = 0;
    this.wind = [0, 0, 0]; this.turbulence = 0.3; this.enginePower = 1;
    this.airDensity = 1.225; this.gravity = 9.81;
    this.wingArea = 16.2; this.gearHeight = 1.52; this.bellyHeight = 0.72;
    this.staticThrust = 5700; this.propVmax = 150;
    this.pos = [0, 0, 0]; this.vel = [0, 0, 0]; this.q = [0, 0, 0, 1]; this.omega = [0, 0, 0];
    this.engineOn = false; this.throttle = 0; this.trim = 0; this.rpm = 0;
    this.flapSetting = 0; this.flap = 0; this.gearDown = true; this.gearPos = 1; this.brake = false; this.assist = false;
    this.inPitch = 0; this.inRoll = 0; this.inYaw = 0;
    this.onGround = true; this.crashed = false;
    this.alpha = 0; this.beta = 0; this.airspeed = 0; this.gLoad = 1;
    this.stallWarning = 0; this.stalled = false; this.surface = SURF.paved; this.agl = 0;
    this.events = []; this.groundBump = 0;
    this.stallRollSign = 1; this.turbT = 0;
    this.ground = () => [0, SURF.paved];
  }

  get forward() { return Q.act(this.q, [0, 0, -1]); }
  get up() { return Q.act(this.q, [0, 1, 0]); }
  get right() { return Q.act(this.q, [1, 0, 0]); }
  /** heading (0 = north, clockwise +), pitch (nose up +), roll (right wing down +) */
  get euler() {
    const f = this.forward, r = this.right, u = this.up;
    return { heading: Math.atan2(f[0], -f[2]), pitch: Math.asin(clamp(f[1], -1, 1)), roll: Math.atan2(-r[1], u[1]) };
  }
  static quat(heading, pitch, roll) {
    return Q.mul(Q.mul(Q.axisAngle(0, 1, 0, -heading), Q.axisAngle(1, 0, 0, pitch)), Q.axisAngle(0, 0, 1, -roll));
  }

  reset(position, heading, speed, onRunway) {
    this.pos = position.slice();
    this.q = FlightModel.quat(heading, 0, 0);
    this.vel = V.scale(this.forward, speed);
    this.omega = [0, 0, 0];
    this.crashed = false;
    this.onGround = onRunway;
    this.engineOn = !onRunway || this.engineOn;
    this.throttle = onRunway ? 0 : 0.62;
    this.rpm = onRunway ? (this.engineOn ? 0.08 : 0) : 0.6;
    this.gearDown = onRunway;
    this.gearPos = onRunway ? 1 : 0;
    this.flapSetting = 0; this.flap = 0;
    this.inPitch = 0; this.inRoll = 0; this.inYaw = 0;
    this.events.length = 0;
    this.stalled = false;
  }

  step(dt, cmdPitch, cmdRoll, cmdYaw) {
    if (this.crashed) return;
    const k = 1 - Math.exp(-dt * 7);
    this.inPitch += (cmdPitch - this.inPitch) * k;
    this.inRoll += (cmdRoll - this.inRoll) * k;
    this.inYaw += (cmdYaw - this.inYaw) * k;

    const t = Math.abs(this.throttle);
    const rpmTarget = this.engineOn ? (t <= 1 ? 0.08 + 0.92 * t : 1 + Math.log10(t) * 0.35) : 0;
    this.rpm += (rpmTarget - this.rpm) * (1 - Math.exp(-dt * (this.engineOn ? 1.6 : 0.5)));

    const flapTarget = this.flapSetting / 3;
    this.flap += clamp(flapTarget - this.flap, -dt * 0.3, dt * 0.3);
    if (this.onGround) this.gearDown = true;
    this.gearPos += clamp((this.gearDown ? 1 : 0) - this.gearPos, -dt * 0.45, dt * 0.45);

    const fwd = this.forward, upv = this.up, rgt = this.right;
    const va = V.sub(this.vel, this.wind);
    const Vv = V.len(va);
    const rho = 1.225 * Math.exp(-Math.max(this.pos[1], 0) / 8500);
    const qbar = 0.5 * rho * Vv * Vv;
    const eff0 = Math.min(qbar / 1900, 2.2);
    const vl = Q.act(Q.inv(this.q), va);
    if (Vv > 1) { this.alpha = Math.atan2(-vl[1], -vl[2]); this.beta = Math.atan2(vl[0], -vl[2]); }
    else { this.alpha = 0; this.beta = 0; }
    this.airspeed = Vv;
    const flap = this.flap, alpha = this.alpha, beta = this.beta;

    const stallA = 0.27 - 0.035 * flap;
    const cl0 = 0.3 + 0.5 * flap, cla = 5.2;
    const clMax = cl0 + cla * stallA;
    const a = clamp(alpha, -Math.PI / 2, Math.PI / 2);
    let CL;
    if (a > stallA) CL = Math.max(clMax - (a - stallA) * 3.2, 0.95 * Math.sin(2 * a));
    else if (a < -0.24) CL = Math.min(cl0 - cla * 0.24 + (-0.24 - a) * 3.2, 0.95 * Math.sin(2 * a));
    else CL = cl0 + cla * a;
    this.stalled = !this.onGround && Vv > 8 && a > stallA && rho > 0.05;
    this.stallWarning = this.onGround || Vv < 8 || rho < 0.05 ? 0 : smoothstep(stallA - 0.07, stallA - 0.01, a);

    const ge = this.agl < 8 ? 0.55 + 0.45 * this.agl / 8 : 1;
    const CD = 0.026 + 0.02 * this.gearPos + 0.055 * flap * flap + 0.045 * CL * CL * ge
      + 0.9 * Math.sin(a) * Math.sin(a) + 0.6 * Math.sin(beta) * Math.sin(beta);

    const mass = this.mass + this.payload;
    const gHere = 9.81 * Math.pow(6371000 / (6371000 + Math.max(this.pos[1], 0)), 2);
    let F = [0, -mass * gHere, 0];
    if (Vv > 0.5) {
      const vDir = V.scale(va, 1 / Vv);
      let liftDir = V.cross(rgt, vDir);
      const ln = V.len(liftDir);
      if (ln > 1e-3) F = V.add(F, V.scale(liftDir, (qbar * this.wingArea * CL) / ln));
      F = V.add(F, V.scale(vDir, -qbar * this.wingArea * CD));
      F = V.add(F, V.scale(rgt, -qbar * this.wingArea * 0.9 * Math.sin(beta)));
    }
    const prop = Math.max(0, (Math.min(this.rpm, 1) - 0.08) / 0.92);
    const boost = this.throttle > 1 ? this.throttle : 1;
    const base = Math.pow(prop, 1.25);
    const power = base * boost;
    const dir = this.throttle < 0 ? -0.5 : 1;
    const ceiling = clamp((8300 - this.pos[1]) / 2200, 0, 1);
    let thrust = this.enginePower * this.staticThrust * base * dir * Math.max(0, 1 - Math.abs(vl[2]) / this.propVmax) * ceiling;
    if (boost > 1) {
      const vRocket = 420 * Math.sqrt(boost);
      thrust += this.staticThrust * base * (boost - 1) * Math.max(0, 1 - Math.abs(vl[2]) / vRocket);
    }
    F = V.add(F, V.scale(fwd, thrust));

    this.turbT += dt;
    const turbT = this.turbT, turbulence = this.turbulence;
    if (!this.onGround) {
      const tb = 0.018 * qbar * this.wingArea * Math.min(1, Math.max(this.agl, 0) / 60) * turbulence;
      F = V.add(F, V.scale(upv, tb * (Math.sin(turbT * 1.7) * 0.6 + Math.sin(turbT * 4.3 + 1) * 0.4 + Math.sin(turbT * 9.1 + 2) * 0.25 * turbulence) * 0.12));
      this.omega[2] += (Math.sin(turbT * 2.3 + 0.5) + Math.sin(turbT * 5.9)) * 0.02 * turbulence * Math.min(eff0, 1.5) * dt * 8;
    }

    const eff = eff0;
    const effD = Math.min(Vv / 55, 2.2);
    const wash = 0.45 * prop * Math.max(0, 1 - Vv / 40);
    const ac = clamp(alpha, -0.6, 0.6);
    const om = this.omega;
    const acc = [0, 0, 0];
    acc[0] = clamp(this.inPitch + this.trim, -1, 1) * 2.2 * (eff + wash) - 3.8 * ac * eff - 3.0 * (alpha - ac) * eff - 2.9 * om[0] * (effD + 0.15);
    if (a > stallA) acc[0] -= (a - stallA) * 5 * eff;
    acc[1] = -this.inYaw * 1.3 * (eff + wash) - 3.4 * beta * eff - 2.3 * om[1] * (effD + 0.2);
    if (this.throttle > 0 && !this.onGround) acc[1] += 0.12 * Math.min(power, 3) * Math.max(0, 1 - Vv / 55);
    acc[2] = -this.inRoll * 5.2 * eff - 3.4 * om[2] * (effD + 0.1) + 0.9 * beta * eff;
    if (this.assist && Math.abs(this.inRoll) < 0.1 && !this.onGround) {
      const r = this.euler.roll;
      if (Math.abs(r) < 1.2) acc[2] += 1.1 * Math.sin(r) * Math.min(eff, 1.2);
    }
    if (this.stalled) {
      if (Math.floor(turbT * 0.7) % 2 === 0) this.stallRollSign = this.inRoll >= 0 ? -1 : 1;
      acc[2] += this.stallRollSign * 1.4 * eff * Math.min(1, (a - stallA) * 8);
      acc[0] += Math.sin(turbT * 23) * 0.6 * eff;
    }
    const rcs = Math.max(0, 1 - eff / 0.25);
    if (rcs > 0) {
      acc[0] += this.inPitch * 1.1 * rcs - om[0] * 0.8 * rcs;
      acc[1] += -this.inYaw * 0.7 * rcs - om[1] * 0.8 * rcs;
      acc[2] += -this.inRoll * 1.8 * rcs - om[2] * 0.8 * rcs;
    }
    this.airDensity = rho;
    om[0] += acc[0] * dt; om[1] += acc[1] * dt; om[2] += acc[2] * dt;
    const wl = V.len(om);
    if (wl > 1e-9) this.q = Q.norm(Q.mul(this.q, Q.axisAngle(om[0] / wl, om[1] / wl, om[2] / wl, wl * dt)));

    const accLin = V.scale(F, 1 / mass);
    this.gravity = gHere;
    this.vel = V.add(this.vel, V.scale(accLin, dt));
    this.pos = V.add(this.pos, V.scale(this.vel, dt));
    this.gLoad = V.dot([accLin[0], accLin[1] + gHere, accLin[2]], this.up) / 9.81;

    this.groundContact(dt, F);
  }

  forceCrash(reason, water = false) { if (!this.crashed) this.crash(reason, water); }

  crash(reason, water) {
    this.crashed = true;
    this.vel = [0, 0, 0]; this.airspeed = 0; this.gLoad = 1; this.stallWarning = 0; this.omega = [0, 0, 0];
    this.events.push({ type: 'crash', water, reason });
  }

  groundContact(dt, liftF) {
    const [gh, surf] = this.ground(this.pos[0], this.pos[2]);
    this.surface = surf;
    const contactH = this.gearPos > 0.95 ? this.gearHeight : this.bellyHeight;
    this.agl = this.pos[1] - gh - contactH;
    if (surf === SURF.water && this.pos[1] < 0.6) {
      this.crash(V.len(this.vel) > 25 ? 'Ditched into the sea' : 'Splashdown', true);
      return;
    }
    if (this.agl > 0.02) {
      if (this.onGround) { this.onGround = false; this.events.push({ type: 'liftoff' }); }
      return;
    }
    let { heading: hdg, pitch, roll } = this.euler;
    const hSpeed = Math.hypot(this.vel[0], this.vel[2]);
    if (!this.onGround) {
      const impact = -this.vel[1];
      if (impact > 5.5) { this.crash(`Hard impact — ${Math.floor(impact * 196.85)} ft/min`, false); return; }
      if (Math.abs(roll) > 0.38) { this.crash('Wingtip struck the ground', false); return; }
      if (pitch < -0.14) { this.crash('Nosed in', false); return; }
      if (this.gearPos < 0.95 && hSpeed > 14) { this.crash('Belly landing — gear was up!', false); return; }
      this.events.push({ type: 'touchdown', fpm: impact * 196.85, surface: surf });
      this.onGround = true;
    }
    if (surf === SURF.grass && hSpeed > 58) { this.crash('Ran off into rough terrain', false); return; }
    this.pos[1] = gh + contactH;
    if (this.vel[1] < 0) this.vel[1] = 0;

    roll *= Math.max(0, 1 - dt * 14);
    this.omega[2] *= Math.max(0, 1 - dt * 14);
    if (pitch < 0) { pitch = 0; this.omega[0] = Math.max(this.omega[0], 0); }
    if (pitch > 0.23) {
      pitch = 0.23;
      this.omega[0] = Math.min(this.omega[0], 0);
      if (hSpeed > 15) this.events.push({ type: 'tailStrike' });
    }

    const hf = [Math.sin(hdg), 0, -Math.cos(hdg)], hr = [Math.cos(hdg), 0, Math.sin(hdg)];
    let vf = V.dot(this.vel, hf), vr = V.dot(this.vel, hr);
    vr *= Math.exp(-dt * 9);
    const normalF = Math.max(0, -liftF[1]);
    const mu = (surf === SURF.paved ? 0.022 : 0.075) + (this.brake ? 0.6 : 0);
    const decel = (mu * normalF) / this.mass;
    vf = vf >= 0 ? Math.max(0, vf - decel * dt) : Math.min(0, vf + decel * dt);
    this.vel = [hf[0] * vf + hr[0] * vr, this.vel[1], hf[2] * vf + hr[2] * vr];

    if (pitch < 0.06) {
      const torque = this.throttle > 0 ? 0.006 * Math.max(0, (Math.min(this.rpm, 1) - 0.08) / 0.92) * Math.min(1, hSpeed / 8) : 0;
      const steer = (-this.inYaw * 0.55 * Math.min(1, hSpeed / 4)) / (1 + hSpeed / 22) + torque;
      this.omega[1] += (steer - this.omega[1]) * Math.min(1, dt * 10);
    }
    this.groundBump = surf === SURF.grass ? Math.min(1, hSpeed / 25) : Math.min(0.35, hSpeed / 80);
    this.q = FlightModel.quat(hdg, pitch, roll);
  }
}
