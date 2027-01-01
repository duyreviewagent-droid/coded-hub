// Procedurally modelled low-wing sport plane, nose to -Z (port of AircraftModel.swift).
import * as THREE from '../three/three.module.js';
import { MeshBuilder, xform } from './mesh.js';
import { mixf, smoothstep } from './util.js';

export function srgb(r, g, b) { return new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace); }
export function pbr(c, rough, metal = 0) {
  return new THREE.MeshStandardMaterial({ color: Array.isArray(c) ? srgb(c[0], c[1], c[2]) : c, roughness: rough, metalness: metal });
}
export function emissive(c) { return new THREE.MeshBasicMaterial({ color: Array.isArray(c) ? srgb(c[0], c[1], c[2]) : c }); }

let discTex = null;
function propDiscTexture() {
  if (discTex) return discTex;
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const ctx = cv.getContext('2d'); const img = ctx.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const dx = x / 64 - 1, dy = y / 64 - 1, r = Math.hypot(dx, dy);
    const a = r > 1 ? 0 : r < 0.3 ? 0 : 0.22 + 0.3 * smoothstep(0.85, 0.95, r) * (1 - smoothstep(0.95, 1, r));
    const o = (y * 128 + x) * 4;
    img.data[o] = img.data[o + 1] = img.data[o + 2] = 38; img.data[o + 3] = Math.round(a * 255);
  }
  ctx.putImageData(img, 0, 0);
  discTex = new THREE.CanvasTexture(cv);
  discTex.colorSpace = THREE.SRGBColorSpace;
  return discTex;
}

// geometries shared by every plane
const G = {};
function geo(key, make) { return G[key] || (G[key] = make()); }

export class AircraftModel {
  constructor({ primary = [0.78, 0.07, 0.06], accent = [0.08, 0.1, 0.18], tint = null, lowDetail = false } = {}) {
    this.node = new THREE.Group();
    this.body = new THREE.Group();
    this.prop = new THREE.Group();
    this.blades = new THREE.Group();
    this.aileronL = new THREE.Group(); this.aileronR = new THREE.Group();
    this.flapL = new THREE.Group(); this.flapR = new THREE.Group();
    this.elevator = new THREE.Group(); this.rudder = new THREE.Group();
    this.gearNose = new THREE.Group(); this.gearL = new THREE.Group(); this.gearR = new THREE.Group();
    this.pilot = new THREE.Group();
    this.tipL = new THREE.Object3D(); this.tipR = new THREE.Object3D(); this.tail = new THREE.Object3D();
    this.propAngle = 0;
    // glossy clear-coated paint like the original (clearCoat 0.6, roughness 0.05); parked low-detail planes skip the extra lobe
    const paintOpts = { color: tint ? srgb(...tint) : 0xffffff, vertexColors: true, roughness: 0.28, metalness: 0.05 };
    this.paint = lowDetail ? new THREE.MeshStandardMaterial(paintOpts)
      : new THREE.MeshPhysicalMaterial({ ...paintOpts, clearcoat: 0.6, clearcoatRoughness: 0.05 });
    this.strobe = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const navL = emissive([1, 0.1, 0.08]), navR = emissive([0.1, 1, 0.25]);
    const white = [0.93, 0.93, 0.94], belly = [0.72, 0.73, 0.76];

    const key = primary.join(',') + '|' + accent.join(',');
    const geoms = geo('air:' + key, () => AircraftModel.buildGeometry(primary, accent, white, belly));
    for (const g of [geoms.fus, geoms.wing, geoms.tail]) this.body.add(new THREE.Mesh(g, this.paint));

    // control surfaces
    const place = (n, p, g, yaw = 0) => {
      n.position.set(p[0], p[1], p[2]);
      const holder = new THREE.Group(); holder.rotation.y = yaw;
      holder.add(new THREE.Mesh(g, this.paint)); n.add(holder); this.body.add(n);
    };
    const tipTE = -1.95 + 0.35 * 0.85 + mixf(1.75, 1.05, 0.8);
    place(this.aileronL, [-3.7, -0.42 + 3.7 * 0.085, tipTE - 0.05], geoms.aileron, -0.03);
    place(this.aileronR, [3.7, -0.42 + 3.7 * 0.085, tipTE - 0.05], geoms.aileron, 0.03);
    const rootTE = -1.95 + 0.35 * 0.3 + mixf(1.75, 1.05, 0.3);
    place(this.flapL, [-1.75, -0.42 + 1.75 * 0.085, rootTE - 0.05], geoms.flap, -0.02);
    place(this.flapR, [1.75, -0.42 + 1.75 * 0.085, rootTE - 0.05], geoms.flap, 0.02);
    place(this.elevator, [0, 0.3, 3.95], geoms.elevator);
    place(this.rudder, [0, 0.95, 4.05], geoms.rudder);

    // canopy + pilot
    const glass = new THREE.MeshStandardMaterial({ color: srgb(0.05, 0.09, 0.13), metalness: 0.9, roughness: 0.04, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
    this.canopy = new THREE.Mesh(geo('sph1', () => new THREE.SphereGeometry(1, lowDetail ? 16 : 24, lowDetail ? 10 : 16)), glass);
    this.canopy.scale.set(0.5, 0.42, 1.35);
    this.canopy.position.set(0, 0.66, -1.05);
    this.canopy.renderOrder = 2;
    this.body.add(this.canopy);
    const helmet = new THREE.Mesh(geo('helmet', () => new THREE.SphereGeometry(0.15, 10, 8)), pbr([0.9, 0.9, 0.92], 0.3));
    helmet.position.set(0, 0.82, -0.95);
    const torso = new THREE.Mesh(geo('torso', () => new THREE.CapsuleGeometry(0.2, 0.3, 3, 8)), pbr([0.2, 0.26, 0.2], 0.8));
    torso.position.set(0, 0.45, -0.85);
    this.pilot.add(helmet, torso);
    this.body.add(this.pilot);

    // spinner + propeller
    const spinner = new THREE.Mesh(geo('spinner', () => new THREE.CylinderGeometry(0.02, 0.3, 0.55, 16)), pbr(primary, 0.25, 0.2));
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.z = -0.25;
    this.prop.add(spinner);
    this.bladeMat = pbr([0.1, 0.1, 0.1], 0.5); this.bladeMat.transparent = true;
    this.tipMat = pbr([0.95, 0.8, 0.1], 0.4); this.tipMat.transparent = true;
    for (let k = 0; k < 3; k++) {
      const b = new THREE.Mesh(geo('blade', () => new THREE.BoxGeometry(0.13, 0.92, 0.035)), this.bladeMat);
      const tipN = new THREE.Mesh(geo('bladetip', () => new THREE.BoxGeometry(0.13, 0.1, 0.037)), this.tipMat);
      tipN.position.y = 0.48;
      b.position.y = 0.5;
      b.rotation.y = 0.35;
      b.add(tipN);
      const arm = new THREE.Group();
      arm.add(b);
      arm.rotation.z = (k * 2 * Math.PI) / 3;
      this.blades.add(arm);
    }
    this.prop.add(this.blades);
    this.discMat = new THREE.MeshBasicMaterial({ map: propDiscTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0 });
    this.propDisc = new THREE.Mesh(geo('disc', () => new THREE.CircleGeometry(1, 32)), this.discMat);
    this.propDisc.renderOrder = 3;
    this.prop.add(this.propDisc);
    this.prop.position.set(0, 0.05, -3.6);
    this.body.add(this.prop);

    // landing gear
    const strutMat = geo('strutMat', () => pbr([0.75, 0.75, 0.78], 0.25, 0.9));
    const tyreMat = geo('tyreMat', () => pbr([0.05, 0.05, 0.05], 0.85));
    const fairOpts = { color: tint ? srgb(...tint) : 0xffffff, roughness: 0.28, metalness: 0.05 };
    const fairMat = lowDetail ? new THREE.MeshStandardMaterial(fairOpts) : new THREE.MeshPhysicalMaterial({ ...fairOpts, clearcoat: 0.6, clearcoatRoughness: 0.05 });
    const leg = (n, p, length) => {
      n.position.set(p[0], p[1], p[2]);
      const strut = new THREE.Mesh(geo('strut' + length, () => new THREE.CylinderGeometry(0.045, 0.045, length, 6)), strutMat);
      strut.position.y = -length / 2;
      const wheel = new THREE.Mesh(geo('wheel', () => new THREE.CylinderGeometry(0.27, 0.27, 0.16, 14)), tyreMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.y = -length;
      const fairing = new THREE.Mesh(geo('fairing', () => new THREE.CapsuleGeometry(0.16, 0.43, 3, 8)), fairMat);
      fairing.rotation.x = Math.PI / 2;
      fairing.position.y = -length + 0.12;
      fairing.scale.set(1, 1, 0.9);
      n.add(strut, wheel, fairing);
      this.body.add(n);
    };
    leg(this.gearL, [-1.35, -0.38, -1.25], 0.87);
    leg(this.gearR, [1.35, -0.38, -1.25], 0.87);
    leg(this.gearNose, [0, -0.4, -2.95], 0.85);

    const light = (m, p) => {
      const s = new THREE.Mesh(geo('navlight', () => new THREE.SphereGeometry(0.07, 6, 4)), m);
      s.position.set(p[0], p[1], p[2]);
      this.body.add(s);
    };
    const tipY = -0.42 + 5.0 * 0.085;
    light(navL, [-5.03, tipY, -1.2]);
    light(navR, [5.03, tipY, -1.2]);
    light(this.strobe, [0, 1.62, 3.55]);
    this.tipL.position.set(-5.0, tipY, -0.8);
    this.tipR.position.set(5.0, tipY, -0.8);
    this.tail.position.set(0, 0.2, 4.2);
    this.body.add(this.tipL, this.tipR, this.tail);
    this.node.add(this.body);
    this.body.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = !lowDetail; } });
    this.canopy.castShadow = false;
    this.propDisc.castShadow = false;
  }

  static buildGeometry(primary, accent, white, belly) {
    const prof = [
      [-3.55, 0.36, 0.38, 0.05], [-3.45, 0.47, 0.5, 0.05], [-3.2, 0.56, 0.6, 0.06], [-2.7, 0.61, 0.68, 0.08],
      [-2.0, 0.63, 0.71, 0.1], [-1.2, 0.62, 0.72, 0.1], [-0.3, 0.57, 0.68, 0.1], [0.7, 0.46, 0.56, 0.14],
      [1.8, 0.33, 0.43, 0.2], [2.9, 0.2, 0.31, 0.27], [3.8, 0.1, 0.19, 0.33], [4.15, 0.05, 0.1, 0.36],
    ];
    const prof2 = prof.slice();
    for (const zc of [-3.03, -2.97, 3.17, 3.23]) {
      const k = prof2.findIndex((p) => p[0] > zc);
      if (k > 0) {
        const a = prof2[k - 1], b = prof2[k], t = (zc - a[0]) / (b[0] - a[0]);
        prof2.splice(k, 0, [zc, mixf(a[1], b[1], t), mixf(a[2], b[2], t), mixf(a[3], b[3], t)]);
      }
    }
    const segs = 28, rings = [], cols = [];
    for (const [z, w, h, yc] of prof2) {
      const r = [], c = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * 2 * Math.PI, s = Math.sin(a), co = Math.cos(a);
        const flat = s < 0 ? 0.85 : 1;
        r.push([co * w, yc + s * h * flat, z]);
        let col = white;
        if (z < -3.0) col = primary;
        else if (s > -0.12 && s < 0.14) col = primary;
        else if (s > 0.14 && s < 0.22) col = accent;
        else if (s < -0.55) col = belly;
        if (z > 3.2 && s > 0.3) col = primary;
        c.push(col);
      }
      rings.push(r); cols.push(c);
    }
    const fus = new MeshBuilder();
    fus.tube(rings, cols, true, true);

    const airfoil = (chord, thick, le, vertical = false, camber = 0.02, pts = 22) => {
      const out = [];
      for (let i = 0; i < pts; i++) {
        const th = (i / pts) * 2 * Math.PI;
        const xc = 0.5 * (1 + Math.cos(th));
        const yt = 5 * thick * (0.2969 * Math.sqrt(xc) - 0.126 * xc - 0.3516 * xc * xc + 0.2843 * xc ** 3 - 0.1036 * xc ** 4);
        const ycam = camber * 4 * xc * (1 - xc);
        const y = (Math.sin(th) >= 0 ? yt : -yt) + ycam;
        out.push(vertical ? [le[0] + y * chord, le[1], le[2] + xc * chord] : [le[0], le[1] + y * chord, le[2] + xc * chord]);
      }
      return out;
    };
    const wing = new MeshBuilder();
    for (const side of [-1, 1]) {
      let wr = [], wc = [];
      for (const sp of [0.35, 1.2, 2.2, 3.2, 4.1, 4.75, 5.0]) {
        const t = (sp - 0.35) / 4.65;
        const chord = mixf(1.75, 1.05, t);
        const pts = airfoil(chord, 0.15 - 0.03 * t, [side * sp, -0.42 + sp * 0.085, -1.95 + t * 0.35]);
        wr.push(pts); wc.push(pts.map(() => (sp > 4.3 ? primary : white)));
      }
      if (side < 0) { wr.reverse(); wc.reverse(); }
      wing.tube(wr, wc);
    }
    const tailMB = new MeshBuilder();
    for (const side of [-1, 1]) {
      let sr = [], sc = [];
      for (const sp of [0.05, 0.9, 1.75]) {
        const t = sp / 1.75, chord = mixf(0.95, 0.6, t);
        const pts = airfoil(chord, 0.1, [side * sp, 0.3, 3.05 + t * 0.3], false, 0);
        sr.push(pts); sc.push(pts.map(() => white));
      }
      if (side < 0) { sr.reverse(); sc.reverse(); }
      tailMB.tube(sr, sc);
    }
    const fr = [], fc = [];
    for (const h of [0.25, 0.9, 1.6]) {
      const t = (h - 0.25) / 1.35, chord = mixf(1.25, 0.65, t);
      const pts = airfoil(chord, 0.1, [0, h, 2.75 + t * 0.75], true, 0);
      fr.push(pts); fc.push(pts.map(() => (t > 0.45 ? primary : white)));
    }
    tailMB.tube(fr, fc);
    const plate = (w, chord, col, vertical = false) => {
      const mb = new MeshBuilder();
      mb.box(xform([0, 0, chord / 2]), vertical ? [0.05, w, chord] : [w, 0.05, chord], col);
      return mb.geometry();
    };
    return {
      fus: fus.geometry(), wing: wing.geometry(), tail: tailMB.geometry(),
      aileron: plate(1.7, 0.32, white), flap: plate(1.9, 0.34, white),
      elevator: plate(3.0, 0.36, primary), rudder: plate(1.3, 0.4, primary, true),
    };
  }

  update(dt, rpm, pitch, roll, yaw, flap, gear, time) {
    this.propAngle += rpm * 150 * dt;
    if (this.propAngle > 1000) this.propAngle -= 2 * Math.PI * 100;
    this.prop.rotation.z = -this.propAngle;
    const blur = smoothstep(0.12, 0.3, rpm);
    this.bladeMat.opacity = this.tipMat.opacity = 1 - blur * 0.85;
    this.discMat.opacity = blur;
    this.propDisc.visible = blur > 0.01;
    this.aileronL.rotation.x = roll * 0.35;
    this.aileronR.rotation.x = -roll * 0.35;
    this.elevator.rotation.x = -pitch * 0.4;
    this.rudder.rotation.y = yaw * 0.4;
    this.flapL.rotation.x = flap * 0.55;
    this.flapR.rotation.x = flap * 0.55;
    this.gearNose.rotation.set(-(1 - gear) * 1.6, -yaw * 0.3 * gear, 0);
    this.gearL.rotation.z = (1 - gear) * 1.55;
    this.gearR.rotation.z = -(1 - gear) * 1.55;
    const hidden = gear < 0.02;
    this.gearNose.visible = this.gearL.visible = this.gearR.visible = !hidden;
    const ph = time % 1.3;
    const on = ph < 0.06 || (ph > 0.14 && ph < 0.2);
    this.strobe.color.setScalar(on ? 4 : 0.05);
  }
}
