// The Hunter-Legends — particles: one pool of soft round points for light (fire, sparks, magic) and one for
// matter (dust, smoke, ichor, splinters). Plus sword trails, shock rings, lightning and flying debris.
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
  const glow = new Pool(scene, 4000, true), dust = new Pool(scene, 2000, false), solid = new Pool(scene, 1200, false, false);
  const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;
  const col = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
  const live = [];   // meshes with a timer: trails, rings, bolts, debris
  const add = (m, life, upd) => { scene.add(m); live.push({ m, life, max: life, upd }); return m; };
  // a swoosh: a flat arc ribbon that fades
  const trailMat = c => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const chunkGeo = new THREE.BoxGeometry(0.12, 0.05, 0.22);
  const F = {
    glow, dustP: dust, solid,
    update(dt) {
      glow.update(dt); dust.update(dt); solid.update(dt);
      for (let i = live.length - 1; i >= 0; i--) {
        const L = live[i]; L.life -= dt;
        const t = 1 - L.life / L.max;
        if (L.upd) L.upd(L, t, dt);
        if (L.life <= 0) { scene.remove(L.m); L.m.traverse(o => { if (o.geometry && !o.geometry.userData.keep) o.geometry.dispose(); if (o.material && !o.material.userData?.keep) o.material.dispose?.(); }); live.splice(i, 1); }
      }
    },
    // a sword arc around (p) facing yaw, spanning arc radians, radius rad
    slash(p, yaw, arc, rad, c = 0xdfe8ff, y = 1.0, tilt = 0) {
      const geo = new THREE.RingGeometry(rad * 0.45, rad, 28, 1, -Math.PI / 2 - arc / 2, arc);
      const g = new THREE.Group(); g.position.set(p.x, y, p.z); g.rotation.set(0, yaw, tilt, 'YXZ');
      const m = new THREE.Mesh(geo, trailMat(c)); m.rotation.x = -Math.PI / 2; g.add(m);
      add(g, 0.2, (L, t) => { m.material.opacity = 0.45 * (1 - t) * (1 - t); g.scale.setScalar(1 + t * 0.12); });
    },
    shock(p, c = 0xffffff, r = 4, life = 0.45, y = 0.08) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), trailMat(c)); m.rotation.x = -Math.PI / 2; m.position.set(p.x, y, p.z);
      add(m, life, (L, t) => { const s = 0.3 + t * r; L.m.scale.set(s, s, s); L.m.material.opacity = 0.7 * (1 - t); });
    },
    // a jagged bolt from a to b
    bolt(a, b, c = 0x9fd8ff, life = 0.22) {
      const pts = [], n = 10;
      for (let i = 0; i <= n; i++) { const t = i / n; const p = new THREE.Vector3().lerpVectors(a, b, t); if (i && i < n) p.add(new THREE.Vector3(rnd(0.35), rnd(0.35), rnd(0.35))); pts.push(p); }
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      const m = new THREE.Line(g, new THREE.LineBasicMaterial({ color: c, transparent: true, blending: THREE.AdditiveBlending }));
      add(m, life, (L, t) => { L.m.material.opacity = 1 - t; });
      const [r, gg, bb] = col(c); for (let i = 0; i < 12; i++) { const p = pts[Math.floor(Math.random() * pts.length)]; glow.emit(p.x, p.y, p.z, rnd(1), rnd(1), rnd(1), 0.25, 0.12, 0.02, r, gg, bb, 1, 0, 2); }
    },
    sparks(p, n = 14, c = 0xffd27a, sp = 4) {
      const [r, g, b] = col(c);
      for (let i = 0; i < n; i++) glow.emit(p.x, p.y, p.z, rnd(sp), Math.random() * sp * 0.8, rnd(sp), 0.2 + Math.random() * 0.3, 0.05, 0.01, r, g, b, 1, 9, 1);
    },
    // dark undead ichor (not red blood): drops that fall and splat
    ichor(p, dir, n = 12, c = [0.08, 0.12, 0.06]) {
      for (let i = 0; i < n; i++) solid.emit(p.x, p.y, p.z, dir.x * 2 + rnd(1.2), 1 + Math.random() * 1.6, dir.z * 2 + rnd(1.2), 0.45 + Math.random() * 0.3, 0.06, 0.03, c[0], c[1], c[2], 1, 9.8, 0.5);
    },
    dust(p, n = 10, c = [0.42, 0.38, 0.32], s = 0.6, up = 0.6) {
      for (let i = 0; i < n; i++) dust.emit(p.x + rnd(0.3), p.y + 0.05, p.z + rnd(0.3), rnd(1), 0.2 + Math.random() * up, rnd(1), 1 + Math.random(), s * 0.3, s, c[0], c[1], c[2], 0.32, -0.2, 2);
    },
    smoke(p, n = 6, c = [0.12, 0.11, 0.1], s = 1) {
      for (let i = 0; i < n; i++) dust.emit(p.x + rnd(0.3 * s), p.y + rnd(0.2), p.z + rnd(0.3 * s), rnd(0.3), 0.6 + Math.random() * 0.6, rnd(0.3), 1.5 + Math.random(), 0.3 * s, 1.4 * s, c[0], c[1], c[2], 0.5, -0.15, 1);
    },
    fire(p, k = 1, s = 1) {
      for (let i = 0; i < 4 * k; i++) glow.emit(p.x + rnd(0.15 * s), p.y + rnd(0.1), p.z + rnd(0.15 * s), rnd(0.3), 1 + Math.random() * 1.2, rnd(0.3), 0.3 + Math.random() * 0.3, 0.22 * s, 0.05, 1, 0.42 + Math.random() * 0.3, 0.1, 0.9, -1, 1.5);
    },
    burst(p, c = 0xffffff, n = 30, sp = 3, life = 0.6, size = 0.12) {
      const [r, g, b] = col(c);
      for (let i = 0; i < n; i++) glow.emit(p.x, p.y, p.z, rnd(sp), rnd(sp) * 0.6 + sp * 0.2, rnd(sp), life * (0.6 + Math.random() * 0.8), size, 0.01, r, g, b, 1, 2, 2);
    },
    sparkle(p, c = 0xfff0a0, n = 20, spread = 0.6, up = 1.2, life = 1) {
      const [r, g, b] = col(c);
      for (let i = 0; i < n; i++) glow.emit(p.x + rnd(0.2), p.y + Math.random() * 0.3, p.z + rnd(0.2), rnd(spread), Math.random() * up + 0.3, rnd(spread), life * (0.6 + Math.random() * 0.8), 0.06, 0.01, r, g, b, 1, -0.3, 1.2);
    },
    ring(p, c = 0xffffff, n = 40, sp = 3, y = 0.1) {
      const [r, g, b] = col(c);
      for (let i = 0; i < n; i++) { const a = i / n * 6.283; glow.emit(p.x, p.y + y, p.z, Math.cos(a) * sp, 0.3, Math.sin(a) * sp, 0.7, 0.12, 0.02, r, g, b, 1, 0, 2.2); }
    },
    frost(p, n = 30, r0 = 3) {
      for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, d = Math.random() * r0; dust.emit(p.x + Math.cos(a) * d, 0.1 + Math.random() * 0.6, p.z + Math.sin(a) * d, 0, 0.3, 0, 1.4, 0.15, 0.5, 0.8, 0.92, 1, 0.5, -0.05, 1); }
    },
    // splinters / shards from a broken barrel, crate or urn
    debris(p, mat, n = 10, power = 3) {
      for (let i = 0; i < n; i++) {
        const m = new THREE.Mesh(chunkGeo, mat); chunkGeo.userData.keep = true; mat.userData.keep = true;
        m.position.set(p.x + rnd(0.2), 0.4 + Math.random() * 0.4, p.z + rnd(0.2)); m.scale.set(0.6 + Math.random(), 0.6 + Math.random(), 0.5 + Math.random()); m.castShadow = true;
        const v = new THREE.Vector3(rnd(power), 2 + Math.random() * power, rnd(power)), w = new THREE.Vector3(rnd(14), rnd(14), rnd(14));
        add(m, 3 + Math.random() * 2, (L, t, dt) => {
          if (L.rest) { if (L.life < 0.6) L.m.position.y -= dt * 0.1; return; }
          v.y -= 14 * dt; L.m.position.addScaledVector(v, dt); L.m.rotation.x += w.x * dt; L.m.rotation.y += w.y * dt;
          if (L.m.position.y < 0.03) { L.m.position.y = 0.03; v.y *= -0.3; v.x *= 0.5; v.z *= 0.5; if (Math.abs(v.y) < 0.5) L.rest = true; }
        });
      }
    },
    // a light flash: a temporary point light (caller passes the pool light to borrow) — handled in main
    beam(p, c, h = 6) {   // a column of light (loot beams, portals)
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.3, h, 12, 1, true), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.position.set(p.x, h / 2, p.z); scene.add(m); return m;
    },
  };
  return F;
}
