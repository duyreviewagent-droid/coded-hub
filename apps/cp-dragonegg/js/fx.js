// Dragon-Egg — particles: one pool of soft round points for light (fire, sparks, magic, fireflies) and one for
// matter (smoke, dust, yolk, leaves). Plus flying eggshell pieces.
import * as THREE from 'three';

const VS = `
  attribute float size; attribute vec4 col; varying vec4 vCol; uniform float pscale;
  void main(){ vCol = col; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * pscale / -mv.z; gl_Position = projectionMatrix * mv; }`;
const FS = `
  varying vec4 vCol; uniform float soft;
  void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard;
    float a = soft > 0.5 ? smoothstep(0.5, 0.0, d) : smoothstep(0.5, 0.38, d);
    gl_FragColor = vec4(vCol.rgb, vCol.a * a); }`;

export const PSCALE = { value: 900 };   // pixels per metre at 1 m away; main sets it from the canvas height and fov
class Pool {
  constructor(scene, n, additive, soft = true) {
    this.n = n; this.i = 0;
    this.P = new Float32Array(n * 3); this.V = new Float32Array(n * 3); this.L = new Float32Array(n * 4);  // life, max, size0, size1
    this.C = new Float32Array(n * 4); this.C0 = new Float32Array(n * 4); this.S = new Float32Array(n); this.G = new Float32Array(n * 2);   // gravity, drag
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.P, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('col', new THREE.BufferAttribute(this.C, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.S, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { soft: { value: soft ? 1 : 0 }, pscale: PSCALE }, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = 5;
    scene.add(this.pts); this.g = g;
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, r, gr, b, a, grav = 0, drag = 0) {
    const i = this.i; this.i = (this.i + 1) % this.n;
    this.P.set([x, y, z], i * 3); this.V.set([vx, vy, vz], i * 3);
    this.L.set([life, life, s0, s1], i * 4); this.C0.set([r, gr, b, a], i * 4); this.G.set([grav, drag], i * 2);
  }
  update(dt) {
    const { P, V, L, C, C0, S, G } = this;
    for (let i = 0; i < this.n; i++) {
      const o = i * 4;
      if (L[o] <= 0) { S[i] = 0; C[o + 3] = 0; continue; }
      L[o] -= dt;
      const t = 1 - L[o] / L[o + 1], k = i * 3;
      V[k + 1] -= G[i * 2] * dt;
      const dr = Math.exp(-G[i * 2 + 1] * dt); V[k] *= dr; V[k + 1] *= dr; V[k + 2] *= dr;
      P[k] += V[k] * dt; P[k + 1] += V[k + 1] * dt; P[k + 2] += V[k + 2] * dt;
      S[i] = L[o + 2] + (L[o + 3] - L[o + 2]) * t;
      const fade = Math.min(1, t * 8) * (1 - t * t);
      C[o] = C0[o]; C[o + 1] = C0[o + 1]; C[o + 2] = C0[o + 2]; C[o + 3] = C0[o + 3] * fade;
    }
    this.g.attributes.position.needsUpdate = true; this.g.attributes.col.needsUpdate = true; this.g.attributes.size.needsUpdate = true;
  }
}

export function makeFX(scene) {
  const glow = new Pool(scene, 3000, true), dust = new Pool(scene, 1500, false), solid = new Pool(scene, 600, false, false);
  const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;
  const col = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
  // eggshell pieces
  const shellGeo = new THREE.BufferGeometry();
  { const v = new Float32Array([0, 0, 0, 0.06, 0.01, 0.0, 0.02, 0.05, 0.01, -0.03, 0.03, 0.0]); shellGeo.setAttribute('position', new THREE.BufferAttribute(v, 3)); shellGeo.setIndex([0, 1, 2, 0, 2, 3]); shellGeo.computeVertexNormals(); }
  const shells = [];
  const F = {
    glow, dustP: dust, solid,
    update(dt, hgt) {
      glow.update(dt); dust.update(dt); solid.update(dt);
      for (let i = shells.length - 1; i >= 0; i--) {
        const s = shells[i]; s.life -= dt;
        if (s.rest) { if (s.life < 1) s.m.material.opacity = s.life; }
        else {
          s.v.y -= 9.8 * dt; s.m.position.addScaledVector(s.v, dt); s.m.rotation.x += s.w.x * dt; s.m.rotation.y += s.w.y * dt;
          const gy = hgt(s.m.position.x, s.m.position.z) + 0.01;
          if (s.m.position.y < gy) { s.m.position.y = gy; if (Math.abs(s.v.y) < 1) { s.rest = true; s.m.rotation.x = -Math.PI / 2 + rnd(0.3); } s.v.y *= -0.3; s.v.x *= 0.5; s.v.z *= 0.5; }
        }
        if (s.life <= 0) { scene.remove(s.m); shells.splice(i, 1); }
      }
    },
    shellBurst(p, c1, c2, n = 14, power = 1.6) {
      for (let i = 0; i < n; i++) {
        const m = new THREE.Mesh(shellGeo, new THREE.MeshStandardMaterial({ color: i % 3 ? c1 : c2, side: THREE.DoubleSide, roughness: 0.5, transparent: true }));
        m.position.copy(p).add(new THREE.Vector3(rnd(0.08), 0.1 + Math.random() * 0.25, rnd(0.08))); m.scale.setScalar(0.8 + Math.random() * 0.8); m.castShadow = true;
        scene.add(m);
        shells.push({ m, v: new THREE.Vector3(rnd(power), 1 + Math.random() * power * 1.4, rnd(power)), w: new THREE.Vector3(rnd(12), rnd(12), 0), life: 7 + Math.random() * 3 });
      }
    },
    yolk(p) {
      for (let i = 0; i < 40; i++) solid.emit(p.x, p.y + 0.15, p.z, rnd(1.6), 1 + Math.random() * 2, rnd(1.6), 0.9 + Math.random() * 0.4, 0.07, 0.04, 1, 0.75 + Math.random() * 0.15, 0.15, 1, 9.8, 0.5);
      for (let i = 0; i < 20; i++) solid.emit(p.x, p.y + 0.15, p.z, rnd(1.2), 0.6 + Math.random() * 1.6, rnd(1.2), 0.8, 0.05, 0.03, 0.95, 0.93, 0.85, 0.9, 9.8, 0.5);
    },
    dust(p, n = 10, c = [0.45, 0.38, 0.28], s = 0.5) {
      for (let i = 0; i < n; i++) dust.emit(p.x + rnd(0.3), p.y + 0.05, p.z + rnd(0.3), rnd(0.8), 0.3 + Math.random() * 0.6, rnd(0.8), 1.2 + Math.random(), s * 0.3, s, c[0], c[1], c[2], 0.35, -0.2, 2);
    },
    leaves(p, n = 16, tint = [0.3, 0.45, 0.15]) {
      for (let i = 0; i < n; i++) solid.emit(p.x + rnd(0.5), p.y + 0.4 + Math.random() * 0.6, p.z + rnd(0.5), rnd(1.4), 1 + Math.random() * 1.5, rnd(1.4), 1.6 + Math.random(), 0.06, 0.05, tint[0] * (0.8 + Math.random() * 0.4), tint[1] * (0.8 + Math.random() * 0.4), tint[2], 1, 3.5, 2.5);
    },
    sparkle(p, c = 0xfff0a0, n = 30, spread = 1, up = 1.5, life = 1.2) {
      const [r, g, b] = col(c);
      for (let i = 0; i < n; i++) glow.emit(p.x + rnd(0.2), p.y + Math.random() * 0.3, p.z + rnd(0.2), rnd(spread), Math.random() * up + 0.3, rnd(spread), life * (0.6 + Math.random() * 0.8), 0.06, 0.01, r, g, b, 1, -0.3, 1.2);
    },
    ring(p, c = 0xffffff, n = 40, sp = 3) {
      const [r, g, b] = col(c);
      for (let i = 0; i < n; i++) { const a = i / n * 6.283; glow.emit(p.x, p.y + 0.1, p.z, Math.cos(a) * sp, 0.4, Math.sin(a) * sp, 0.9, 0.1, 0.02, r, g, b, 1, 0, 2.2); }
    },
    // little element puffs from a dragon's mouth / body
    element(kind, p, dir, k = 1) {
      const d = dir || new THREE.Vector3(0, 0, 1);
      if (kind === 'fire') for (let i = 0; i < 6 * k; i++) glow.emit(p.x, p.y, p.z, d.x * 2.2 + rnd(0.3), d.y * 2 + 0.3 + rnd(0.2), d.z * 2.2 + rnd(0.3), 0.35 + Math.random() * 0.25, 0.06, 0.16, 1, 0.45 + Math.random() * 0.3, 0.1, 0.9, -1.5, 2);
      else if (kind === 'frost') for (let i = 0; i < 5 * k; i++) dust.emit(p.x, p.y, p.z, d.x * 1.2 + rnd(0.2), 0.1 + rnd(0.15), d.z * 1.2 + rnd(0.2), 1.0, 0.04, 0.25, 0.85, 0.95, 1, 0.45, -0.1, 1.5);
      else if (kind === 'spark') for (let i = 0; i < 3 * k; i++) glow.emit(p.x + rnd(0.2), p.y + rnd(0.15), p.z + rnd(0.2), rnd(2), rnd(2), rnd(2), 0.12, 0.05, 0.01, 0.6, 0.85, 1, 1, 0, 0);
      else if (kind === 'shadow' || kind === 'void') for (let i = 0; i < 2 * k; i++) dust.emit(p.x + rnd(0.25), p.y + rnd(0.1), p.z + rnd(0.25), rnd(0.15), 0.3, rnd(0.15), 1.4, 0.08, 0.25, kind === 'void' ? 0.2 : 0.1, 0.05, kind === 'void' ? 0.35 : 0.2, 0.55, -0.1, 1);
      else if (kind === 'sparkle' || kind === 'celestial') for (let i = 0; i < 2 * k; i++) glow.emit(p.x + rnd(0.3), p.y + rnd(0.2), p.z + rnd(0.3), rnd(0.2), 0.4, rnd(0.2), 0.9, 0.04, 0.0, 1, kind === 'celestial' ? 0.9 : 0.7, kind === 'celestial' ? 0.6 : 1, 1, -0.2, 1);
      else if (kind === 'aurora') { const h = (performance.now() / 3000) % 1, c = new THREE.Color().setHSL(h, 0.9, 0.6); for (let i = 0; i < 2 * k; i++) glow.emit(p.x + rnd(0.3), p.y + rnd(0.1), p.z + rnd(0.3), rnd(0.1), 0.2, rnd(0.1), 1.2, 0.07, 0.0, c.r, c.g, c.b, 0.8, -0.1, 1); }
      else if (kind === 'ember') for (let i = 0; i < 2 * k; i++) glow.emit(p.x + rnd(0.25), p.y + rnd(0.1), p.z + rnd(0.25), rnd(0.2), 0.6 + Math.random() * 0.4, rnd(0.2), 1.2, 0.04, 0.01, 1, 0.4, 0.08, 1, -0.2, 0.8);
      else if (kind === 'water') for (let i = 0; i < 3 * k; i++) solid.emit(p.x, p.y, p.z, d.x * 1.5 + rnd(0.3), 1 + rnd(0.3), d.z * 1.5 + rnd(0.3), 0.6, 0.035, 0.02, 0.6, 0.85, 1, 0.8, 9.8, 0.3);
    },
  };
  return F;
}
