// Mine a Mountain — effects: dust, flying rock chips, sparks, smoke, explosion flash, floating text, pickups.
import * as THREE from 'three';

const dustTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.5, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); return t;
})();

// GPU point sprites with per-particle size/alpha/colour, simulated on the CPU
class PointPool {
  constructor(scene, n, blending, tex = dustTex) {
    this.n = n; this.p = [];
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.size = new Float32Array(n);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, scale: { value: 600 } },
      vertexShader: `attribute float size; attribute vec4 color; varying vec4 vC; uniform float scale;
        void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec4 vC; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC.rgb, vC.a * t.a); if (gl_FragColor.a < 0.01) discard; }`,
      transparent: true, depthWrite: false, blending,
    });
    this.mat = m;
    this.obj = new THREE.Points(g, m); this.obj.frustumCulled = false; this.obj.renderOrder = 5;
    scene.add(this.obj);
  }
  add(o) { if (this.p.length >= this.n) this.p.shift(); this.p.push(o); }
  update(dt, world) {
    const P = this.p;
    for (let i = P.length - 1; i >= 0; i--) {
      const q = P[i]; q.t += dt;
      if (q.t >= q.life) { P.splice(i, 1); continue; }
      q.v.y -= (q.grav ?? 0) * dt;
      q.v.multiplyScalar(Math.exp(-(q.drag ?? 0) * dt));
      q.x.addScaledVector(q.v, dt);
    }
    for (let i = 0; i < this.n; i++) {
      const q = P[i];
      if (!q) { this.size[i] = 0; continue; }
      const k = q.t / q.life;
      this.pos[i * 3] = q.x.x; this.pos[i * 3 + 1] = q.x.y; this.pos[i * 3 + 2] = q.x.z;
      this.col[i * 4] = q.c.r; this.col[i * 4 + 1] = q.c.g; this.col[i * 4 + 2] = q.c.b;
      this.col[i * 4 + 3] = q.a * (q.fadeIn ? Math.min(1, k * 6) : 1) * (1 - k) ** (q.fade ?? 1);
      this.size[i] = q.s0 + (q.s1 - q.s0) * k;
    }
    const g = this.obj.geometry;
    g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = g.attributes.size.needsUpdate = true;
  }
}

export class FX {
  constructor(scene, world, camera) {
    this.scene = scene; this.world = world; this.camera = camera;
    this.dust = new PointPool(scene, 900, THREE.NormalBlending);
    this.glow = new PointPool(scene, 500, THREE.AdditiveBlending);
    // rock chips: instanced, tumbling, bouncing on the rock
    const cg = new THREE.DodecahedronGeometry(0.05, 0);
    this.chipMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
    this.chips = new THREE.InstancedMesh(cg, this.chipMat, 400);
    this.chips.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(400 * 3), 3);
    this.chips.castShadow = true; this.chips.frustumCulled = false; this.chips.count = 0;
    scene.add(this.chips);
    this.chipList = [];
    this.flyers = [];
    this.flash = new THREE.PointLight(0xffb060, 0, 30, 1.5); scene.add(this.flash);
    this.shake = 0;
    this.texts = [];
    this.layer = document.getElementById('fxText');
  }
  // a pickaxe hit: chips + dust (+ sparks on hard rock)
  hit(p, n, rockColor, hard) {
    const c = new THREE.Color().setRGB(rockColor[0] * 1.3, rockColor[1] * 1.3, rockColor[2] * 1.3);
    for (let i = 0; i < 9; i++) this.chip(p, n, c, 2.5 + Math.random() * 2.5);
    for (let i = 0; i < 7; i++) this.dust.add({ x: p.clone().addScaledVector(rand3(), 0.2), v: n.clone().multiplyScalar(0.6 + Math.random()).add(rand3().multiplyScalar(0.5)), t: 0, life: 1.6 + Math.random() * 1.4, s0: 0.25, s1: 1.3 + Math.random(), a: 0.5, c: c.clone().lerp(new THREE.Color(0.75, 0.7, 0.62), 0.5), drag: 1.8, grav: -0.08 });
    if (hard >= 3) for (let i = 0; i < 6 + hard; i++) this.glow.add({ x: p.clone(), v: n.clone().multiplyScalar(2).add(rand3().multiplyScalar(3.5)), t: 0, life: 0.25 + Math.random() * 0.3, s0: 0.07, s1: 0.02, a: 1, c: new THREE.Color(1, 0.75, 0.35), grav: 9, drag: 1 });
  }
  chip(p, n, c, speed) {
    const v = n.clone().add(rand3().multiplyScalar(0.9)).normalize().multiplyScalar(speed);
    v.y += 1.5;
    this.chipList.push({ x: p.clone(), v, q: new THREE.Quaternion().random(), w: rand3().multiplyScalar(14), t: 0, life: 2.5 + Math.random() * 2, s: 0.5 + Math.random() * 1.3, c });
    if (this.chipList.length > 400) this.chipList.shift();
  }
  // a dynamite blast
  boom(p, r) {
    this.flash.position.copy(p); this.flash.intensity = 400; this.flash.distance = r * 9;
    this.shake = 1.0;
    const dc = new THREE.Color(0.55, 0.5, 0.45);
    for (let i = 0; i < 120; i++) this.chip(p.clone().addScaledVector(rand3(), r * 0.6), rand3(), new THREE.Color(0.4, 0.37, 0.34).multiplyScalar(0.7 + Math.random() * 0.6), 5 + Math.random() * 9);
    for (let i = 0; i < 90; i++) this.dust.add({ x: p.clone().addScaledVector(rand3(), r * 0.5), v: rand3().multiplyScalar(2 + Math.random() * 5), t: 0, life: 3 + Math.random() * 4, s0: 1.2, s1: 4 + Math.random() * 4, a: 0.55, c: dc.clone().multiplyScalar(0.6 + Math.random() * 0.5), drag: 1.4, grav: -0.25, fadeIn: true });
    for (let i = 0; i < 60; i++) this.glow.add({ x: p.clone(), v: rand3().multiplyScalar(4 + Math.random() * 9), t: 0, life: 0.3 + Math.random() * 0.6, s0: 1.4 + Math.random() * 1.5, s1: 0.2, a: 0.9, c: new THREE.Color(1, 0.55 + Math.random() * 0.3, 0.2), drag: 3 });
    for (let i = 0; i < 50; i++) this.glow.add({ x: p.clone(), v: rand3().multiplyScalar(8).add(new THREE.Vector3(0, 4, 0)), t: 0, life: 0.6 + Math.random() * 0.8, s0: 0.08, s1: 0.03, a: 1, c: new THREE.Color(1, 0.8, 0.4), grav: 9 });
  }
  fuse(p) { this.glow.add({ x: p.clone(), v: rand3().multiplyScalar(1.5).add(new THREE.Vector3(0, 1, 0)), t: 0, life: 0.2 + Math.random() * 0.2, s0: 0.06, s1: 0.01, a: 1, c: new THREE.Color(1, 0.8, 0.3), grav: 5 }); if (Math.random() < 0.3) this.dust.add({ x: p.clone(), v: new THREE.Vector3(0, 0.5, 0), t: 0, life: 1.2, s0: 0.05, s1: 0.4, a: 0.3, c: new THREE.Color(0.6, 0.6, 0.6), drag: 1 }); }
  sparkle(p, color, n = 14, spread = 0.4) { const c = new THREE.Color(color); for (let i = 0; i < n; i++) this.glow.add({ x: p.clone().addScaledVector(rand3(), spread), v: rand3().multiplyScalar(0.7).add(new THREE.Vector3(0, 0.6, 0)), t: 0, life: 0.6 + Math.random() * 0.6, s0: 0.12, s1: 0.0, a: 1, c: c.clone().lerp(new THREE.Color(1, 1, 1), 0.4), drag: 2 }); }
  smoke(p) { this.dust.add({ x: p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 0, (Math.random() - 0.5) * 0.3)), v: new THREE.Vector3((Math.random() - 0.5) * 0.2, 0.7 + Math.random() * 0.4, (Math.random() - 0.5) * 0.2), t: 0, life: 3.5, s0: 0.2, s1: 1.6, a: 0.16, c: new THREE.Color(0.4, 0.39, 0.38), drag: 0.3, fadeIn: true }); }
  // a deposit's pieces fly into the miner's pack
  fly(obj, to, onDone) { this.scene.add(obj); this.flyers.push({ obj, from: obj.position.clone(), t: 0, to, onDone, spin: rand3().multiplyScalar(8) }); }
  text(p, str, cls = '') {
    const el = document.createElement('div'); el.className = 'ftext ' + cls; el.textContent = str;
    this.layer.appendChild(el);
    this.texts.push({ el, p: p.clone(), t: 0, life: 1.8 });
  }
  update(dt, world) {
    this.dust.update(dt); this.glow.update(dt);
    this.flash.intensity *= Math.exp(-dt * 9);
    this.shake = Math.max(0, this.shake - dt * 1.4);
    const m4 = new THREE.Matrix4(), s = new THREE.Vector3(), qq = new THREE.Quaternion();
    let n = 0;
    for (let i = this.chipList.length - 1; i >= 0; i--) {
      const c = this.chipList[i]; c.t += dt;
      if (c.t > c.life) { this.chipList.splice(i, 1); continue; }
      c.v.y -= 12 * dt;
      const nx = c.x.clone().addScaledVector(c.v, dt);
      if (world.sample(nx.x, nx.y, nx.z) > 0) {   // hit the rock: bounce and lose energy
        const g = world.grad(nx.x, nx.y, nx.z).normalize().negate();
        const vn = c.v.dot(g);
        if (vn < 0) c.v.addScaledVector(g, -1.5 * vn);
        c.v.multiplyScalar(0.45); c.w.multiplyScalar(0.5);
        if (c.v.lengthSq() < 0.05) c.v.set(0, 0, 0);
      } else c.x.copy(nx);
      qq.setFromEuler(new THREE.Euler(c.w.x * dt, c.w.y * dt, c.w.z * dt)); c.q.multiply(qq);
      const fade = Math.min(1, (c.life - c.t) * 2);
      m4.compose(c.x, c.q, s.setScalar(c.s * fade));
      this.chips.setMatrixAt(n, m4); this.chips.instanceColor.setXYZ(n, c.c.r, c.c.g, c.c.b); n++;
    }
    this.chips.count = n; this.chips.instanceMatrix.needsUpdate = true; this.chips.instanceColor.needsUpdate = true;
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i]; f.t += dt / 0.9;
      const k = Math.min(1, f.t), e = k * k * (3 - 2 * k);
      const to = typeof f.to === 'function' ? f.to() : f.to;
      f.obj.position.lerpVectors(f.from, to, e); f.obj.position.y += Math.sin(k * Math.PI) * 1.4;
      f.obj.rotation.x += f.spin.x * dt; f.obj.rotation.y += f.spin.y * dt;
      f.obj.scale.setScalar(1 - 0.6 * e);
      if (Math.random() < 0.5) this.glow.add({ x: f.obj.position.clone(), v: rand3().multiplyScalar(0.3), t: 0, life: 0.5, s0: 0.1, s1: 0, a: 0.9, c: new THREE.Color(1, 0.95, 0.7) });
      if (k >= 1) { this.scene.remove(f.obj); this.flyers.splice(i, 1); f.onDone && f.onDone(); }
    }
    const W = innerWidth, H = innerHeight, v = new THREE.Vector3();
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i]; t.t += dt;
      if (t.t > t.life) { t.el.remove(); this.texts.splice(i, 1); continue; }
      v.copy(t.p); v.y += t.t * 0.9; v.project(this.camera);
      if (v.z > 1) { t.el.style.opacity = 0; continue; }
      t.el.style.transform = `translate(${(v.x * 0.5 + 0.5) * W}px, ${(-v.y * 0.5 + 0.5) * H}px) translate(-50%, -50%)`;
      t.el.style.opacity = Math.min(1, (t.life - t.t) * 2.5);
    }
  }
}
function rand3() { const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5); return v.lengthSq() < 1e-6 ? v.set(0, 1, 0) : v.normalize(); }
