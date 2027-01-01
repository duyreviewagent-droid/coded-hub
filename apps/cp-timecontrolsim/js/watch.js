// Time-controlSim — your left forearm and the time watch, drawn in first person. The dial is a live canvas: charge
// ring, world clock and the current power. It sits low at the edge of view and lifts into frame when you use it.
import * as THREE from 'three';
import { solid, mat } from './tex.js';
import { rbox } from './build.js';

/** orientation whose local -z points along `hand` and local +y leans toward `face` */
function basis(hand, face) {
  const z = new THREE.Vector3(...hand).normalize().negate(); const y0 = new THREE.Vector3(...face).normalize();
  const x = new THREE.Vector3().crossVectors(y0, z).normalize(); const y = new THREE.Vector3().crossVectors(z, x);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
const Q_LOW = basis([0.42, 0.42, -0.8], [-0.2, 0.75, 0.6]);
const Q_HIGH = basis([0.88, 0.2, -0.43], [0.0, 0.55, 0.83]);
const COL = { normal: '#9fe8ff', rewind: '#4fd2ff', fast: '#ffb340', slow: '#b58cff', glimpse: '#6dffb2', empty: '#ff5050', dead: '#ff5050' };

export class Watch {
  constructor(camera) {
    this.root = new THREE.Group(); camera.add(this.root);
    this.arm = new THREE.Group(); this.root.add(this.arm);
    const skin = new THREE.MeshPhysicalMaterial({ color: 0xb07a5e, roughness: 0.55, sheen: 0.4, sheenColor: new THREE.Color(0xffc0a0), sheenRoughness: 0.6 });
    const sleeve = mat('fabric', { color: 0x2c3a52 });
    // forearm (runs along local -z toward the hand), wrist at origin
    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.26, 6, 16), skin); fore.rotation.x = Math.PI / 2; fore.position.z = 0.16; fore.scale.set(1.15, 1, 0.92); this.arm.add(fore);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.22, 20, 1, true), sleeve); cuff.rotation.x = Math.PI / 2; cuff.position.z = 0.33; this.arm.add(cuff);
    const cuffRim = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.006, 8, 24), sleeve); cuffRim.position.z = 0.22; this.arm.add(cuffRim);
    // hand: a loose fist (rounded palm block, curled fingers, thumb along the side)
    const hand = new THREE.Group(); hand.position.z = -0.045; this.arm.add(hand);
    const fist = rbox(0.074, 0.046, 0.08, 0.019, skin, 0, -0.006, -0.038, hand); fist.castShadow = false;
    for (let i = 0; i < 4; i++) { const k = new THREE.Mesh(new THREE.SphereGeometry(0.0105, 10, 8), skin); k.scale.set(1, 0.85, 1); k.position.set(-0.026 + i * 0.0175, 0.008, -0.074); hand.add(k); const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.0088, 0.014, 4, 8), skin); f.rotation.x = 0.25; f.position.set(-0.026 + i * 0.0175, -0.016, -0.079); hand.add(f); }
    const th = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.035, 4, 8), skin); th.position.set(0.04, -0.012, -0.045); th.rotation.set(Math.PI / 2, 0.3, 0.5); hand.add(th);
    // the watch on top of the wrist
    const w = this.watch = new THREE.Group(); w.position.set(0, 0.037, 0.03); this.arm.add(w);
    const strap = mat('leather');
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.041, 0.006, 6, 30), strap); band.scale.set(1.15, 0.95, 2.6); band.rotation.y = Math.PI / 2; band.position.y = -0.037; band.scale.z = 2.6; w.add(band);
    const steel = solid(0xd8dadc, 0.18, 1);
    const cs = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.024, 0.011, 40), steel); cs.position.y = 0.004; w.add(cs);
    const bez = new THREE.Mesh(new THREE.TorusGeometry(0.0215, 0.0022, 8, 40), solid(0x15171a, 0.3, 0.6)); bez.rotation.x = Math.PI / 2; bez.position.y = 0.0095; w.add(bez);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.006, 12), steel); crown.rotation.z = Math.PI / 2; crown.position.set(0.026, 0.004, 0); w.add(crown);
    for (const sx of [-1, 1]) { const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.005, 10), steel); btn.rotation.z = Math.PI / 2; btn.position.set(0.024, 0.004, sx * 0.012); w.add(btn); }
    this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = 256; this.g = this.cv.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.0205, 40), new THREE.MeshStandardMaterial({ map: this.tex, emissive: 0xffffff, emissiveMap: this.tex, emissiveIntensity: 0.9, roughness: 0.2 }));
    face.rotation.x = -Math.PI / 2; face.position.y = 0.0101; w.add(face);
    const crystal = new THREE.Mesh(new THREE.CircleGeometry(0.021, 40), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, roughness: 0, clearcoat: 1 }));
    crystal.rotation.x = -Math.PI / 2; crystal.position.y = 0.0106; w.add(crystal);
    this.glow = new THREE.PointLight(0x4fd2ff, 0, 0.5, 2); this.glow.position.set(0, 0.04, 0); w.add(this.glow);
    this.root.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; } });
    this.raise = 0; this.lastDraw = -1; this.root.scale.setScalar(0.85);
  }
  /** mode: normal|rewind|fast|slow|glimpse|dead; charge 0..1; T world seconds */
  update(dt, mode, charge, T, bob, show = true) {
    const want = mode !== 'normal' && mode !== 'dead' ? 1 : 0;
    this.raise += (want - this.raise) * Math.min(1, dt * 9);
    const r = this.raise, e = r * r * (3 - 2 * r);
    this.root.visible = show && e > 0.01;
    // lowered: forearm rising from the bottom-left corner, watch just in view.
    // raised: forearm across the view, dial turned toward your eyes
    this.root.position.set(-0.17 + e * 0.04 + bob.x * 0.3, -0.48 + e * 0.3 + bob.y * 0.3, -0.31);
    this.root.quaternion.copy(Q_LOW).slerp(Q_HIGH, e);
    this.glow.color.set(COL[mode] || COL.normal); this.glow.intensity = 0.02 + e * 0.12;
    const key = `${mode}|${Math.round(charge * 200)}|${Math.floor(T * 10)}`;
    if (key !== this.lastDraw) { this.lastDraw = key; this.draw(mode, charge, T); }
  }
  draw(mode, charge, T) {
    const g = this.g, S = 256, c = S / 2; const col = charge < 0.02 ? COL.empty : (COL[mode] || COL.normal);
    g.fillStyle = '#05080b'; g.fillRect(0, 0, S, S);
    const rg = g.createRadialGradient(c, c, 10, c, c, c); rg.addColorStop(0, '#0d1a22'); rg.addColorStop(1, '#020405'); g.fillStyle = rg; g.beginPath(); g.arc(c, c, c, 0, 7); g.fill();
    // minute ticks
    g.strokeStyle = 'rgba(160,220,255,.35)'; g.lineWidth = 3;
    for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2, l = i % 5 ? 8 : 16; g.beginPath(); g.moveTo(c + Math.cos(a) * (c - 6), c + Math.sin(a) * (c - 6)); g.lineTo(c + Math.cos(a) * (c - 6 - l), c + Math.sin(a) * (c - 6 - l)); g.stroke(); }
    // charge ring
    g.lineWidth = 12; g.strokeStyle = 'rgba(255,255,255,.08)'; g.beginPath(); g.arc(c, c, c - 34, 0, 7); g.stroke();
    g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = 14; g.beginPath(); g.arc(c, c, c - 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, charge)); g.stroke(); g.shadowBlur = 0;
    // sweep hand follows world time (runs backward when you rewind)
    const a = (T % 60) / 60 * Math.PI * 2 - Math.PI / 2; g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(a) * (c - 46), c + Math.sin(a) * (c - 46)); g.stroke();
    g.fillStyle = col; g.beginPath(); g.arc(c, c, 6, 0, 7); g.fill();
    // readout
    const m = Math.floor(T / 60), s = (T % 60).toFixed(1).padStart(4, '0');
    g.font = 'bold 34px Menlo, monospace'; g.textAlign = 'center'; g.fillStyle = '#e8f8ff'; g.fillText(`${m}:${s}`, c, c + 58);
    g.font = 'bold 30px Helvetica'; g.fillStyle = col;
    g.fillText({ rewind: '◀◀', fast: '▶▶', slow: '‖ ▷', glimpse: '◎', dead: '✕', normal: '▶' }[mode] || '▶', c, c - 34);
  }
}
