// human-Police — the transport car that comes for your prisoners: a black-and-white patrol sedan with a
// working light bar (red/blue strobes that light the wet-black floor), headlights, Doppler siren and engine.
// The number of lights never changes (they only dim to zero), so no shader ever recompiles mid-game.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, lerp, damp, wrapPi, smooth } from './people.js';
import * as SND from './audio.js';

function doorTex() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#eceae4'; g.fillRect(0, 0, 1024, 256);
  g.fillStyle = '#10141c'; g.font = '700 118px "Helvetica Neue", Helvetica, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('POLICE', 512, 120);
  g.fillStyle = '#1d3b7a'; g.fillRect(0, 214, 1024, 16);
  g.fillStyle = '#10141c'; g.font = '500 30px Helvetica, Arial, sans-serif'; g.fillText('CALL 911  ·  UNIT 27', 512, 190);
  g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 3; g.beginPath(); g.moveTo(512, 0); g.lineTo(512, 256); g.stroke();   // the gap between the doors
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export class PatrolCar {
  constructor(scene) {
    const G = this.group = new THREE.Group();
    const car = new THREE.Group(); car.rotation.y = -Math.PI / 2; G.add(car);   // modelled along +X, driven along +Z
    const paint = new THREE.MeshPhysicalMaterial({ color: 0x07080a, roughness: 0.28, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.08 });
    const white = new THREE.MeshPhysicalMaterial({ map: doorTex(), roughness: 0.3, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.1 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x05070a, roughness: 0.05, metalness: 0.2, clearcoat: 1 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.9 });
    const alloy = new THREE.MeshStandardMaterial({ color: 0x8b9097, roughness: 0.3, metalness: 1 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.15, metalness: 1 });
    const W = 1.84;
    // lower body: bumpers, wings, bonnet and boot up to the belt line
    const s = new THREE.Shape();
    s.moveTo(-2.45, 0.34); s.lineTo(-2.47, 0.62); s.quadraticCurveTo(-2.45, 0.9, -2.3, 0.97); s.lineTo(-1.25, 1.0); s.lineTo(1.15, 1.0);
    s.quadraticCurveTo(2.2, 0.92, 2.38, 0.84); s.quadraticCurveTo(2.5, 0.74, 2.48, 0.55); s.lineTo(2.42, 0.34);
    s.lineTo(1.82, 0.34); s.absarc(1.42, 0.34, 0.4, 0, Math.PI, false); s.lineTo(-1.02, 0.34); s.absarc(-1.42, 0.34, 0.4, 0, Math.PI, false); s.lineTo(-2.45, 0.34);
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: W - 0.12, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 4, curveSegments: 18 }), paint);
    body.position.z = -(W - 0.12) / 2; car.add(body);
    // glasshouse and roof
    const gs = new THREE.Shape();
    gs.moveTo(-1.25, 0.99); gs.quadraticCurveTo(-0.95, 1.3, -0.7, 1.42); gs.lineTo(0.42, 1.45); gs.quadraticCurveTo(0.8, 1.28, 1.16, 0.99); gs.lineTo(-1.25, 0.99);
    const gh = new THREE.Mesh(new THREE.ExtrudeGeometry(gs, { depth: W - 0.36, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 3 }), glass);
    gh.position.z = -(W - 0.36) / 2; car.add(gh);
    const roof = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.04, W - 0.3, 3, 0.02), paint); roof.position.set(-0.13, 1.47, 0); car.add(roof);
    for (const z of [-1, 1]) {   // B-pillars
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.44, 0.03), paint); p.position.set(-0.12, 1.22, z * (W / 2 - 0.15)); p.rotation.x = z * 0.12; car.add(p);
    }
    // white doors with the word on them
    for (const z of [-1, 1]) {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.5), white);
      d.position.set(-0.05, 0.7, z * (W / 2 + 0.002)); if (z < 0) d.rotation.y = Math.PI; car.add(d);
      const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.025, 0.02), chrome); h1.position.set(0.35, 0.88, z * (W / 2 + 0.01)); car.add(h1);
      const h2 = h1.clone(); h2.position.x = -0.6; car.add(h2);
      const mir = new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.1, 0.18, 2, 0.03), paint); mir.position.set(0.95, 1.08, z * (W / 2 + 0.08)); car.add(mir);
    }
    // wheels
    this.wheels = [];
    for (const x of [-1.42, 1.42]) for (const z of [-1, 1]) {
      const w = new THREE.Group();
      const tyre = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 28).rotateX(Math.PI / 2), rubber); w.add(tyre);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.245, 20).rotateX(Math.PI / 2), alloy); w.add(rim);
      for (let k = 0; k < 5; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.36, 0.02), alloy); sp.rotation.z = k / 5 * Math.PI; sp.position.z = z * 0.125; w.add(sp); }
      w.position.set(x, 0.34, z * (W / 2 - 0.12)); car.add(w); this.wheels.push(w);
    }
    // grille, plates, lamps
    const grille = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.16, 0.9, 2, 0.02), new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.5 })); grille.position.set(2.47, 0.62, 0); car.add(grille);
    this.headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e8, emissiveIntensity: 0, roughness: 0.1 });
    this.tailMat = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1a10, emissiveIntensity: 0, roughness: 0.2 });
    for (const z of [-1, 1]) {
      const h = new THREE.Mesh(new RoundedBoxGeometry(0.08, 0.1, 0.3, 2, 0.03), this.headMat); h.position.set(2.43, 0.74, z * 0.62); car.add(h);
      const t = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.1, 0.34, 2, 0.03), this.tailMat); t.position.set(-2.45, 0.8, z * 0.66); car.add(t);
    }
    // light bar: red on the driver's side, blue on the other
    const bar = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.09, 1.25, 3, 0.03), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4 })); bar.position.set(-0.1, 1.53, 0); car.add(bar);
    this.redMat = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff1010, emissiveIntensity: 0, roughness: 0.2, transparent: true, opacity: 0.95 });
    this.blueMat = new THREE.MeshStandardMaterial({ color: 0x000530, emissive: 0x1840ff, emissiveIntensity: 0, roughness: 0.2, transparent: true, opacity: 0.95 });
    const red = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.08, 0.55, 3, 0.03), this.redMat); red.position.set(-0.1, 1.56, -0.32); car.add(red);
    const blue = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.08, 0.55, 3, 0.03), this.blueMat); blue.position.set(-0.1, 1.56, 0.32); car.add(blue);
    G.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    for (const m of [red, blue, bar]) m.castShadow = false;
    // the lights (always present, dimmed to zero when the car's away)
    this.redL = new THREE.PointLight(0xff2010, 0, 30, 1.6); this.redL.position.set(0.32, 1.7, 0.1); G.add(this.redL);
    this.blueL = new THREE.PointLight(0x2050ff, 0, 30, 1.6); this.blueL.position.set(-0.32, 1.7, 0.1); G.add(this.blueL);
    this.head = new THREE.SpotLight(0xfff2dd, 0, 45, 0.5, 0.6, 1.4); this.head.position.set(0, 0.75, 2.4); this.head.target.position.set(0, 0, 14); G.add(this.head, this.head.target);
    G.visible = false; scene.add(G);
    this.state = 'away'; this.speed = 0; this.yaw = 0; this.t = 0; this.vel = new THREE.Vector3(); this.turn = 0; this.wheelA = 0;
  }
  get pos() { return this.group.position; }
  get busy() { return this.state !== 'away'; }
  // drive in from `from` and stop at `to`
  arrive(from, to) {
    this.group.visible = true; this.state = 'arrive';
    this.pos.set(from.x, 0, from.z); this.to = { x: to.x, z: to.z };
    this.yaw = Math.atan2(to.x - from.x, to.z - from.z); this.speed = 9; this.t = 0;
    const sir = SND.getSiren(); if (sir) sir.set('wail');
  }
  leave(turnDir = 1) { this.state = 'leave'; this.t = 0; this.turnDir = turnDir; const s = SND.getSiren(); if (s) s.set('chirp'); }
  // the back door for a prisoner to get in by
  door(out) { const l = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); return out.copy(this.pos).addScaledVector(l, 1.25).addScaledVector(new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)), -0.6); }
  update(dt, player) {
    this.t += dt;
    const G = this.group;
    if (this.state === 'away') { this.redL.intensity = this.blueL.intensity = this.head.intensity = 0; const s = SND.getSiren(); if (s) { s.set('off'); s.update(dt, this.pos, this.vel); } const e = SND.getEngine(); if (e) e.update(this.pos, 0, false); return; }
    const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    let want = 0;
    if (this.state === 'arrive') {
      const d = Math.hypot(this.to.x - this.pos.x, this.to.z - this.pos.z);
      want = clamp(Math.sqrt(2 * 3.2 * Math.max(0, d - 0.1)), 0, 11);   // brake to a stop on the mark
      this.yaw = wrapPi(this.yaw + clamp(wrapPi(Math.atan2(this.to.x - this.pos.x, this.to.z - this.pos.z) - this.yaw), -0.5 * dt, 0.5 * dt) * (d > 2 ? 1 : 0));
      if (d < 0.15 && this.speed < 0.2) { this.state = 'wait'; this.speed = 0; const s = SND.getSiren(); if (s) s.set('off'); }
    } else if (this.state === 'wait') want = 0;
    else if (this.state === 'leave') {
      want = Math.min(14, 2 + this.t * 2.2);
      if (this.t > 0.8 && this.t < 4.2) this.yaw = wrapPi(this.yaw + this.turnDir * 0.55 * dt * smooth(0, 3, this.speed));
      if (Math.hypot(this.pos.x - player.x, this.pos.z - player.z) > 90) { this.state = 'away'; G.visible = false; this.speed = 0; }
    }
    // never run anyone over: brake hard for the officer in front
    const px = player.x - this.pos.x, pz = player.z - this.pos.z, along = px * fwd.x + pz * fwd.z, side = Math.abs(px * fwd.z - pz * fwd.x);
    if (along > 0 && along < 7 && side < 1.6) want = Math.min(want, Math.max(0, (along - 3.2) * 1.5));
    this.speed += clamp(want - this.speed, -7 * dt, 3.5 * dt);
    this.vel.copy(fwd).multiplyScalar(this.speed);
    this.pos.addScaledVector(this.vel, dt);
    G.rotation.y = this.yaw;
    // body pitches under braking and acceleration
    const acc = (this.speed - (this.lastSpeed ?? this.speed)) / Math.max(dt, 1e-3); this.lastSpeed = this.speed;
    this.pitch = damp(this.pitch || 0, clamp(-acc * 0.004, -0.025, 0.025), 5, dt);
    G.children[0].rotation.z = this.pitch;
    this.wheelA -= this.speed * dt / 0.34;
    for (const w of this.wheels) w.rotation.z = this.wheelA;
    // strobes: red-red, blue-blue, alternating
    const p = (this.t * 2.1) % 1;
    const r = (p < 0.08 || (p > 0.14 && p < 0.22)) ? 1 : 0, b = ((p > 0.5 && p < 0.58) || (p > 0.64 && p < 0.72)) ? 1 : 0;
    this.redMat.emissiveIntensity = 0.3 + r * 9; this.blueMat.emissiveIntensity = 0.3 + b * 11;
    this.redL.intensity = r * 55; this.blueL.intensity = b * 70;
    this.headMat.emissiveIntensity = 6; this.tailMat.emissiveIntensity = this.speed < 0.3 ? 2.5 : 1.2; this.head.intensity = 70;
    const s = SND.getSiren(); if (s) s.update(dt, this.pos, this.vel);
    const e = SND.getEngine(); if (e) e.update(this.pos, clamp(this.speed / 14, 0, 1), true);
  }
}
