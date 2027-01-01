// First-person arms: leather gloves, hi-vis sleeves, and whatever tool the job needs.
// Rendered in their own little scene on top of the world so they never clip into steel.
import * as THREE from '../vendor/three.module.js';

export class ViewModel {
  constructor() {
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
    this.hemi = new THREE.HemisphereLight(0xdfe8ff, 0x4a4036, 1.2); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.2); this.sun.position.set(0.5, 1, 0.3); this.scene.add(this.sun);
    this.head = new THREE.SpotLight(0xfff4e0, 0, 4, 0.6, 0.5); this.head.position.set(0, 0.1, 0.1); this.head.target.position.set(0, -0.3, -1); this.scene.add(this.head, this.head.target);
    const glove = new THREE.MeshStandardMaterial({ color: 0xb18a5a, roughness: 0.9 });
    const sleeve = new THREE.MeshStandardMaterial({ color: 0x3a4250, roughness: 0.9 });
    const cuff = new THREE.MeshStandardMaterial({ color: 0xd8f22a, roughness: 0.7 });
    const mkArm = side => {
      const g = new THREE.Group();
      const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.34, 4, 10), sleeve); fore.rotation.x = Math.PI / 2; fore.position.z = 0.2; g.add(fore);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12), cuff); band.rotation.x = Math.PI / 2; band.position.z = 0.03; g.add(band);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.05, 0.1), glove); hand.position.z = -0.04; g.add(hand);
      const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.045, 0.06), glove); fingers.position.set(0, -0.015, -0.1); fingers.rotation.x = 0.6; g.add(fingers);
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.04, 3, 6), glove); thumb.position.set(-0.045 * side, 0.005, -0.06); thumb.rotation.set(0.9, 0, 0.6 * side); g.add(thumb);
      this.scene.add(g); return g;
    };
    this.L = mkArm(-1); this.R = mkArm(1);
    this.tools = {};
    const yel = new THREE.MeshStandardMaterial({ color: 0xf2c414, roughness: 0.45, metalness: 0.2 }), blk = new THREE.MeshStandardMaterial({ color: 0x1d1e20, roughness: 0.6 }), steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.3, metalness: 0.9 }), wood = new THREE.MeshStandardMaterial({ color: 0x8a6438, roughness: 0.8 });
    const T = (name, parts) => { const g = new THREE.Group(); for (const [geo, mat, p, r] of parts) { const m = new THREE.Mesh(geo, mat); m.position.set(...p); if (r) m.rotation.set(...r); g.add(m); } g.visible = false; this.R.add(g); this.tools[name] = g; };
    T('bolt', [[new THREE.CylinderGeometry(0.045, 0.05, 0.2, 14), yel, [0, 0.07, -0.12], [Math.PI / 2, 0, 0]], [new THREE.BoxGeometry(0.05, 0.13, 0.05), blk, [0, 0.0, -0.05]], [new THREE.BoxGeometry(0.09, 0.05, 0.11), blk, [0, -0.08, -0.05]], [new THREE.CylinderGeometry(0.02, 0.02, 0.09, 8), steel, [0, 0.07, -0.26], [Math.PI / 2, 0, 0]]]);
    T('torque', [[new THREE.CylinderGeometry(0.014, 0.014, 0.62, 8), steel, [0, 0.0, -0.28], [Math.PI / 2, 0, 0]], [new THREE.CylinderGeometry(0.04, 0.04, 0.02, 18), new THREE.MeshStandardMaterial({ color: 0xe9e5da }), [0, 0.025, -0.35]], [new THREE.CylinderGeometry(0.03, 0.03, 0.04, 10), steel, [0, 0, -0.6]]]);
    T('weld', [[new THREE.CylinderGeometry(0.02, 0.022, 0.16, 10), blk, [0, 0, -0.06], [Math.PI / 2, 0, 0]], [new THREE.CylinderGeometry(0.003, 0.003, 0.3, 6), new THREE.MeshStandardMaterial({ color: 0x8a8070 }), [0, -0.05, -0.27], [Math.PI / 2 + 0.4, 0, 0]]]);
    T('drift', [[new THREE.CylinderGeometry(0.016, 0.02, 0.6, 8), wood, [0, 0.12, -0.2], [0.6, 0, 0]], [new THREE.BoxGeometry(0.08, 0.08, 0.2), new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.5, metalness: 0.6 }), [0, 0.3, -0.42]]]);
    T('repair', [[new THREE.CylinderGeometry(0.012, 0.02, 0.4, 8), steel, [0, 0.0, -0.22], [Math.PI / 2, 0, 0]], [new THREE.TorusGeometry(0.035, 0.012, 6, 12, Math.PI * 1.5), steel, [0, 0, -0.44], [Math.PI / 2, 0, 0]]]);
    T('crane', [[new THREE.CylinderGeometry(0.012, 0.012, 1.2, 6), new THREE.MeshStandardMaterial({ color: 0xc8b896, roughness: 1 }), [0, 0.3, -0.5], [0.9, 0, 0]]]);
    this.tools.top = this.tools.crane;
    this.mode = 'walk'; this.k = 0; this.t = 0;
  }
  setTool(name) { for (const k in this.tools) this.tools[k].visible = false; if (name && this.tools[name]) this.tools[name].visible = true; this.tool = name; }
  update(dt, s) {
    this.t += dt;
    const P = s.player;
    this.cam.aspect = s.aspect; this.cam.updateProjectionMatrix();
    const bob = Math.sin(P.bob * 2) * 0.012 * P.speedFrac, sway = Math.sin(P.bob) * 0.012 * P.speedFrac;
    // where each hand wants to be (camera space)
    let lp, rp, lr, rr;
    if (s.task) {
      const w = this.t * (s.task === 'bolt' && s.busy ? 40 : 2);
      lp = new THREE.Vector3(-0.2, -0.22, -0.42); rp = new THREE.Vector3(0.14 + Math.sin(w) * 0.002, -0.17, -0.38);
      lr = new THREE.Euler(0.2, 0.3, 0.3); rr = new THREE.Euler(0.05, -0.1, -0.1);
      if (s.task === 'drift' && s.swing > 0) { rp.y += Math.sin(s.swing / 0.28 * Math.PI) * 0.08; rr.x -= Math.sin(s.swing / 0.28 * Math.PI) * 0.8; }
      if (s.task === 'weld') { rp.set(0.05, -0.15, -0.35); }
    } else if (P.mode === 'beam' || P.mode === 'slip') {
      // arms out for balance; they swing with how far you're leaning
      const l = P.theta;
      lp = new THREE.Vector3(-0.42, -0.12 + l * 0.08, -0.3); rp = new THREE.Vector3(0.42, -0.12 - l * 0.08, -0.3);
      lr = new THREE.Euler(0.1, 0.9, 0.5 - l * 0.3); rr = new THREE.Euler(0.1, -0.9, -0.5 - l * 0.3);
    } else if (P.mode === 'hang') {
      lp = new THREE.Vector3(-0.16, 0.24, -0.38); rp = new THREE.Vector3(0.16, 0.24 + Math.sin(this.t * 8) * 0.01, -0.38);
      lr = new THREE.Euler(-1.5, 0, 0); rr = new THREE.Euler(-1.5, 0, 0);
    } else {
      lp = new THREE.Vector3(-0.24, -0.36 + bob, -0.34 + sway); rp = new THREE.Vector3(0.24, -0.36 - bob, -0.34 - sway);
      lr = new THREE.Euler(0.5, 0.2, 0.2); rr = new THREE.Euler(0.5, -0.2, -0.2);
      if (s.clipping > 0) { lp.set(-0.12, -0.25, -0.35); lr.set(0.9, 0.3, 0.6); }
    }
    const k = Math.min(1, dt * 10);
    this.L.position.lerp(lp, k); this.R.position.lerp(rp, k);
    this.L.quaternion.slerp(new THREE.Quaternion().setFromEuler(lr), k); this.R.quaternion.slerp(new THREE.Quaternion().setFromEuler(rr), k);
    this.L.visible = this.R.visible = !(P.mode === 'fall' || P.mode === 'caught') && !s.hideArms;
    this.sun.color.copy(s.sunColor); this.sun.intensity = s.sunI * 0.8; this.hemi.intensity = s.hemiI * 1.6 + 0.3;
    this.head.intensity = s.night ? 6 : 0;
  }
}
