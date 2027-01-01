// human-WAR — effects: muzzle flashes (with real light), tracers, brass, bullet impacts (dirt, sparks,
// splinters, brick dust), explosions (fireball, shock ring, smoke column, flying debris, crater) and the
// smoke and fire that keep burning on wrecks. Particles are soft round points in two pools: light (additive)
// and matter (smoke, dust, dirt).
import * as THREE from 'three';

const VS = `
  attribute float size; attribute vec4 col; attribute float rot; varying vec4 vCol; varying float vRot; uniform float pscale;
  void main(){ vCol = col; vRot = rot; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * pscale / -mv.z; gl_Position = projectionMatrix * mv; }`;
const FS = `
  varying vec4 vCol; varying float vRot; uniform float soft; uniform sampler2D puff; uniform float usePuff;
  void main(){
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c); if (d > 0.5) discard;
    float a = soft > 0.5 ? smoothstep(0.5, 0.0, d) : smoothstep(0.5, 0.38, d);
    if (usePuff > 0.5) { float cs = cos(vRot), sn = sin(vRot); vec2 r = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs) + 0.5; a *= texture2D(puff, r).r * 1.6; }
    gl_FragColor = vec4(vCol.rgb, vCol.a * a); }`;
export const PSCALE = { value: 900 };
let PUFF = null;
function puffTex() {
  if (PUFF) return PUFF;
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 60; i++) { const x = N / 2 + (Math.random() - 0.5) * N * 0.55, y = N / 2 + (Math.random() - 0.5) * N * 0.55, r = 8 + Math.random() * 26; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(255,255,255,${0.25 + Math.random() * 0.2})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, N, N); }
  PUFF = new THREE.CanvasTexture(c); return PUFF;
}
class Pool {
  constructor(scene, n, additive, soft = true, puff = false) {
    this.n = n; this.i = 0; this.live = 0;
    this.P = new Float32Array(n * 3); this.V = new Float32Array(n * 3); this.L = new Float32Array(n * 4);
    this.C = new Float32Array(n * 4); this.C0 = new Float32Array(n * 4); this.S = new Float32Array(n); this.G = new Float32Array(n * 2); this.R = new Float32Array(n); this.RV = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.P, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('col', new THREE.BufferAttribute(this.C, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.S, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('rot', new THREE.BufferAttribute(this.R, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { soft: { value: soft ? 1 : 0 }, pscale: PSCALE, puff: { value: puffTex() }, usePuff: { value: puff ? 1 : 0 } }, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = 5;
    scene.add(this.pts); this.g = g;
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, r, gr, b, a, grav = 0, drag = 0) {
    const i = this.i; this.i = (this.i + 1) % this.n;
    const k = i * 3, o = i * 4;
    this.P[k] = x; this.P[k + 1] = y; this.P[k + 2] = z; this.V[k] = vx; this.V[k + 1] = vy; this.V[k + 2] = vz;
    this.L[o] = life; this.L[o + 1] = life; this.L[o + 2] = s0; this.L[o + 3] = s1;
    this.C0[o] = r; this.C0[o + 1] = gr; this.C0[o + 2] = b; this.C0[o + 3] = a; this.G[i * 2] = grav; this.G[i * 2 + 1] = drag;
    this.R[i] = Math.random() * 6.28; this.RV[i] = (Math.random() - 0.5) * 1.2;
  }
  update(dt) {
    const { P, V, L, C, C0, S, G, R, RV } = this;
    for (let i = 0; i < this.n; i++) {
      const o = i * 4;
      if (L[o] <= 0) { if (S[i] !== 0) { S[i] = 0; C[o + 3] = 0; } continue; }
      L[o] -= dt;
      const t = 1 - L[o] / L[o + 1], k = i * 3;
      V[k + 1] -= G[i * 2] * dt;
      const dr = Math.exp(-G[i * 2 + 1] * dt); V[k] *= dr; V[k + 1] *= dr; V[k + 2] *= dr;
      P[k] += V[k] * dt; P[k + 1] += V[k + 1] * dt; P[k + 2] += V[k + 2] * dt;
      if (P[k + 1] < 0.02 && G[i * 2] > 0) { P[k + 1] = 0.02; V[k + 1] *= -0.3; V[k] *= 0.6; V[k + 2] *= 0.6; }
      R[i] += RV[i] * dt;
      S[i] = L[o + 2] + (L[o + 3] - L[o + 2]) * Math.sqrt(t);
      const fade = Math.min(1, t * 10) * (1 - t * t);
      C[o] = C0[o]; C[o + 1] = C0[o + 1]; C[o + 2] = C0[o + 2]; C[o + 3] = C0[o + 3] * fade;
    }
    this.g.attributes.position.needsUpdate = true; this.g.attributes.col.needsUpdate = true; this.g.attributes.size.needsUpdate = true; this.g.attributes.rot.needsUpdate = true;
  }
}

export function makeFX(scene) {
  const glow = new Pool(scene, 2500, true), smoke = new Pool(scene, 2200, false, true, true), bits = new Pool(scene, 1500, false, false);
  const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;
  // a few real lights for flashes (always in the scene so shaders never recompile)
  const lights = [];
  for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffb060, 0, 14, 2); scene.add(l); lights.push({ l, t: 0, dur: 0.05, peak: 0 }); }
  let li = 0;
  const flashLight = (p, peak, dur, dist = 14, col = 0xffb060) => { const L = lights[li++ % lights.length]; L.l.position.copy(p); L.l.distance = dist; L.l.color.setHex(col); L.peak = peak; L.t = dur; L.dur = dur; };
  // muzzle flash: two crossed star cards, scaled per shot
  const starTex = (() => {
    const N = 128, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
    const gr = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2); gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(0.2, 'rgba(255,200,90,0.9)'); gr.addColorStop(0.5, 'rgba(255,120,30,0.35)'); gr.addColorStop(1, 'rgba(255,80,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, N, N);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) { g.save(); g.translate(N / 2, N / 2); g.rotate(i / 6 * Math.PI * 2 + Math.random() * 0.3); const sg = g.createLinearGradient(0, 0, N / 2, 0); sg.addColorStop(0, 'rgba(255,230,160,0.9)'); sg.addColorStop(1, 'rgba(255,140,40,0)'); g.fillStyle = sg; g.beginPath(); g.moveTo(0, -4); g.lineTo(N / 2, 0); g.lineTo(0, 4); g.fill(); g.restore(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const flashMat = new THREE.MeshBasicMaterial({ map: starTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const flashes = [];
  for (let i = 0; i < 12; i++) {
    const g = new THREE.Group();
    const a = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flashMat); const b = a.clone(); b.rotation.y = Math.PI / 2; const c = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), flashMat); c.rotation.x = Math.PI / 2;
    a.position.z = b.position.z = 0.5; g.add(a, b, c); g.visible = false; scene.add(g); flashes.push({ g, t: 0 });
  }
  let fi = 0;
  // tracers: thin glowing streaks flying along the shot
  const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd08a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const tracerGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 4, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.5);
  const tracers = [];
  for (let i = 0; i < 80; i++) { const m = new THREE.Mesh(tracerGeo, tracerMat); m.visible = false; m.frustumCulled = false; scene.add(m); tracers.push({ m, o: new THREE.Vector3(), d: new THREE.Vector3(), L: 0, s: 0, len: 3 }); }
  let ti = 0;
  // brass casings
  const shellGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.022, 6).rotateZ(Math.PI / 2);
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xd4a548, roughness: 0.3, metalness: 1 });
  const shellRed = new THREE.MeshStandardMaterial({ color: 0xa02a1a, roughness: 0.5, metalness: 0.2 });
  const shells = [];
  for (let i = 0; i < 60; i++) { const m = new THREE.Mesh(shellGeo, shellMat); m.visible = false; m.castShadow = false; scene.add(m); shells.push({ m, v: new THREE.Vector3(), w: new THREE.Vector3(), life: 0, rest: false, bounced: 0 }); }
  let si = 0;
  // debris chunks from explosions
  const chunkGeo = new THREE.DodecahedronGeometry(0.08, 0);
  const chunkMat = new THREE.MeshStandardMaterial({ color: 0x3a3026, roughness: 1, flatShading: true });
  const chunks = [];
  for (let i = 0; i < 70; i++) { const m = new THREE.Mesh(chunkGeo, chunkMat); m.visible = false; m.castShadow = true; scene.add(m); chunks.push({ m, v: new THREE.Vector3(), w: new THREE.Vector3(), life: 0 }); }
  let ci = 0;
  // fireball shells and shock rings
  const ballMat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
  const balls = [];
  for (let i = 0; i < 6; i++) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), ballMat.clone()); b.visible = false; scene.add(b);
    const r = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2), ringMat.clone()); r.visible = false; scene.add(r);
    balls.push({ b, r, t: 1, size: 1 });
  }
  let bi = 0;
  const surf = {
    dirt: [0.36, 0.29, 0.21], grass: [0.32, 0.3, 0.2], mud: [0.25, 0.2, 0.15], sand: [0.55, 0.47, 0.34], concrete: [0.62, 0.6, 0.56], brick: [0.55, 0.32, 0.24],
    rock: [0.55, 0.53, 0.5], wood: [0.5, 0.38, 0.24], metal: [0.6, 0.6, 0.6], barrel: [0.6, 0.6, 0.6], cloth: [0.4, 0.42, 0.3], flesh: [0.5, 0.45, 0.4], wire: [0.5, 0.5, 0.5], paper: [0.85, 0.82, 0.74],
  };
  const tv = new THREE.Vector3(), tq = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
  const F = {
    lights,
    update(dt, cam) {
      glow.update(dt); smoke.update(dt); bits.update(dt);
      for (const L of lights) { if (L.t > 0) { L.t -= dt; L.l.intensity = Math.max(0, L.t / L.dur) ** 1.5 * L.peak; } else if (L.l.intensity) L.l.intensity = 0; }
      for (const f of flashes) if (f.t > 0) { f.t -= dt; if (f.t <= 0) f.g.visible = false; }
      for (const T of tracers) {
        if (!T.m.visible) continue;
        T.s += dt * T.speed;
        const head = Math.min(T.s, T.L), tail = Math.max(0, head - T.len);
        if (T.s - T.len > T.L) { T.m.visible = false; continue; }
        T.m.position.copy(T.o).addScaledVector(T.d, head);
        T.m.scale.set(T.w, T.w, Math.max(0.01, head - tail));
      }
      for (const s of shells) {
        if (s.life <= 0) continue;
        s.life -= dt; if (s.life <= 0) { s.m.visible = false; continue; }
        if (s.rest) continue;
        s.v.y -= 9.8 * dt; s.m.position.addScaledVector(s.v, dt); s.m.rotation.x += s.w.x * dt; s.m.rotation.y += s.w.y * dt; s.m.rotation.z += s.w.z * dt;
        if (s.m.position.y < 0.005) { s.m.position.y = 0.005; s.v.y *= -0.35; s.v.x *= 0.5; s.v.z *= 0.5; s.w.multiplyScalar(0.5); s.bounced++; if (s.bounced === 1 && F.onShellLand) F.onShellLand(s.m.position, s.m.material === shellRed); if (Math.abs(s.v.y) < 0.4) { s.rest = true; s.m.rotation.set(0, Math.random() * 6, Math.PI / 2 * (Math.random() < 0.5 ? 0 : 1)); s.m.rotation.x = 0; } }
      }
      for (const c of chunks) {
        if (c.life <= 0) continue;
        c.life -= dt; if (c.life <= 0) { c.m.visible = false; continue; }
        c.v.y -= 9.8 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += c.w.x * dt; c.m.rotation.y += c.w.y * dt;
        if (c.m.position.y < 0.05) { c.m.position.y = 0.05; c.v.y *= -0.25; c.v.x *= 0.5; c.v.z *= 0.5; c.w.multiplyScalar(0.4); }
        if (c.life < 0.6) c.m.scale.setScalar(c.life / 0.6 * c.size);
        if (Math.random() < 0.3 && c.v.lengthSq() > 4) smoke.emit(c.m.position.x, c.m.position.y, c.m.position.z, 0, 0.2, 0, 0.8, 0.15, 0.5, 0.18, 0.16, 0.14, 0.5, -0.1, 1);
      }
      for (const B of balls) {
        if (B.t >= 1) continue;
        B.t += dt / 0.55;
        const k = Math.min(1, B.t);
        B.b.scale.setScalar(B.size * (0.4 + Math.sqrt(k) * 0.9)); B.b.material.opacity = (1 - k) ** 2 * 0.9;
        B.b.material.color.setRGB(1, 0.65 - k * 0.4, 0.25 - k * 0.2);
        B.r.scale.setScalar(B.size * (0.5 + k * 4.5)); B.r.material.opacity = (1 - k) * 0.35;
        if (k >= 1) { B.b.visible = false; B.r.visible = false; }
      }
      void cam;
    },
    muzzle(p, dir, size = 1, light = true) {
      const f = flashes[fi++ % flashes.length];
      f.g.position.copy(p); tq.setFromUnitVectors(Z, dir); f.g.quaternion.copy(tq); f.g.rotateZ(Math.random() * 6.28);
      const s = (0.22 + Math.random() * 0.12) * size; f.g.scale.set(s, s, s * (1.2 + Math.random()));
      f.g.visible = true; f.t = 0.035;
      if (light) flashLight(p, 6 * size, 0.06, 9 * size);
      for (let i = 0; i < 4 * size; i++) smoke.emit(p.x, p.y, p.z, dir.x * 1.5 + rnd(0.3), dir.y * 1.5 + 0.3 + rnd(0.2), dir.z * 1.5 + rnd(0.3), 0.9 + Math.random() * 0.6, 0.06, 0.45 * size, 0.7, 0.68, 0.64, 0.18, -0.15, 2.2);
      for (let i = 0; i < 3; i++) glow.emit(p.x, p.y, p.z, dir.x * 8 + rnd(2), dir.y * 8 + rnd(2), dir.z * 8 + rnd(2), 0.06, 0.04, 0.01, 1, 0.7, 0.3, 1, 0, 0);
    },
    tracer(o, d, L, { speed = 420, w = 1, len = 4 } = {}) {
      const T = tracers[ti++ % tracers.length];
      T.o.copy(o); T.d.copy(d); T.L = L; T.s = Math.random() * 4; T.speed = speed; T.w = w; T.len = len;
      tq.setFromUnitVectors(Z, d); T.m.quaternion.copy(tq);
      T.m.visible = true;
    },
    shell(p, dir, red = false) {
      const s = shells[si++ % shells.length];
      s.m.material = red ? shellRed : shellMat; s.m.scale.setScalar(red ? 2.4 : 1);
      s.m.position.copy(p); s.v.copy(dir).multiplyScalar(2 + Math.random() * 1.5); s.v.y += 1.5 + Math.random();
      s.w.set(rnd(30), rnd(30), rnd(30)); s.life = 6; s.rest = false; s.bounced = 0; s.m.visible = true;
    },
    impact(p, n, mat = 'dirt', big = 1) {
      const c = surf[mat] || surf.dirt;
      if (mat === 'metal' || mat === 'barrel') {
        for (let i = 0; i < 10 * big; i++) glow.emit(p.x, p.y, p.z, n.x * 3 + rnd(3), n.y * 3 + rnd(3) + 1, n.z * 3 + rnd(3), 0.15 + Math.random() * 0.25, 0.03, 0.01, 1, 0.8, 0.45, 1, 9.8, 0.5);
        flashLight(p, 1.5, 0.04, 4, 0xffd090);
      }
      if (mat === 'flesh') {
        for (let i = 0; i < 6; i++) smoke.emit(p.x, p.y, p.z, n.x * 1 + rnd(0.5), rnd(0.5), n.z * 1 + rnd(0.5), 0.5, 0.05, 0.25, 0.45, 0.42, 0.36, 0.35, 0, 3);
        return;
      }
      const soft = mat === 'dirt' || mat === 'grass' || mat === 'mud' || mat === 'sand';
      for (let i = 0; i < (soft ? 9 : 6) * big; i++) bits.emit(p.x, p.y, p.z, n.x * 2.5 + rnd(1.5), n.y * 2.5 + 1.5 + Math.random() * (soft ? 3 : 1.5), n.z * 2.5 + rnd(1.5), 0.6 + Math.random() * 0.5, 0.025, 0.02, c[0] * 0.8, c[1] * 0.8, c[2] * 0.8, 1, 9.8, 0.4);
      for (let i = 0; i < (soft ? 5 : 4) * big; i++) smoke.emit(p.x + n.x * 0.05, p.y + n.y * 0.05, p.z + n.z * 0.05, n.x * 0.9 + rnd(0.4), n.y * 0.9 + 0.4 + rnd(0.3), n.z * 0.9 + rnd(0.4), 0.9 + Math.random() * 0.9, 0.1, 0.55 * big, c[0], c[1], c[2], 0.55, -0.1, 2.0);
      if (mat === 'wood' || mat === 'paper') for (let i = 0; i < 5; i++) bits.emit(p.x, p.y, p.z, n.x * 2 + rnd(1.5), rnd(1.5) + 1, n.z * 2 + rnd(1.5), 0.8, 0.035, 0.02, 0.7, 0.58, 0.4, 1, 9.8, 0.6);
    },
    explosion(p, power = 1, opts = {}) {
      const B = balls[bi++ % balls.length]; B.t = 0; B.size = 1.8 * power; B.b.position.copy(p); B.b.position.y = Math.max(p.y, 0.6 * power); B.r.position.set(p.x, 0.05, p.z); B.b.visible = true; B.r.visible = true;
      flashLight(tv.copy(p).setY(p.y + 1.2), 60 * power, 0.35, 34 * power, 0xffa050);
      for (let i = 0; i < 70 * power; i++) { const a = Math.random() * 6.28, u = Math.random(), sp = 3 + Math.random() * 9 * power; glow.emit(p.x, p.y + 0.3, p.z, Math.cos(a) * sp * (1 - u * 0.5), Math.random() * 7 * power, Math.sin(a) * sp * (1 - u * 0.5), 0.25 + Math.random() * 0.45, 0.4 * power, 0.9 * power, 1, 0.5 + Math.random() * 0.3, 0.12, 1, 2, 3); }
      for (let i = 0; i < 26 * power; i++) glow.emit(p.x, p.y + 0.2, p.z, rnd(12), 3 + Math.random() * 14, rnd(12), 0.6 + Math.random() * 0.8, 0.05, 0.02, 1, 0.75, 0.35, 1, 9.8, 0.3);
      // the smoke column rises and spreads, dirt rains back down
      for (let i = 0; i < 45 * power; i++) { const a = Math.random() * 6.28, r = Math.random() * 2 * power; smoke.emit(p.x + Math.cos(a) * r, p.y + 0.3 + Math.random() * 1.5 * power, p.z + Math.sin(a) * r, Math.cos(a) * (1 + Math.random() * 3), 1.5 + Math.random() * 5 * power, Math.sin(a) * (1 + Math.random() * 3), 3 + Math.random() * 4, 0.8 * power, 3.5 * power, 0.16 + Math.random() * 0.06, 0.14 + Math.random() * 0.05, 0.12, 0.75, -0.25, 0.9); }
      const dc = surf[opts.mat || 'dirt'] || surf.dirt;
      for (let i = 0; i < 60 * power; i++) bits.emit(p.x + rnd(0.6), p.y + 0.2, p.z + rnd(0.6), rnd(7), 4 + Math.random() * 10 * power, rnd(7), 1.2 + Math.random() * 1.2, 0.06, 0.04, dc[0] * 0.6, dc[1] * 0.6, dc[2] * 0.6, 1, 9.8, 0.2);
      for (let i = 0; i < 12 * power; i++) {
        const c = chunks[ci++ % chunks.length]; c.m.position.set(p.x + rnd(0.4), p.y + 0.3, p.z + rnd(0.4)); c.v.set(rnd(9), 5 + Math.random() * 9, rnd(9)).multiplyScalar(Math.sqrt(power)); c.w.set(rnd(15), rnd(15), 0); c.life = 2.5 + Math.random() * 2; c.size = 0.6 + Math.random() * 1.4; c.m.scale.setScalar(c.size); c.m.visible = true;
      }
    },
    smokePuff(p, n = 1, s = 1, dark = 0.2) { for (let i = 0; i < n; i++) smoke.emit(p.x + rnd(0.4), p.y, p.z + rnd(0.4), rnd(0.3) + 0.4, 1.2 + Math.random() * 1.2, rnd(0.3), 5 + Math.random() * 4, 0.6 * s, 3.2 * s, dark, dark * 0.95, dark * 0.9, 0.55, -0.15, 0.3); },
    fire(p, n = 1) { for (let i = 0; i < n; i++) glow.emit(p.x + rnd(0.35), p.y, p.z + rnd(0.35), rnd(0.2), 1 + Math.random() * 1.2, rnd(0.2), 0.4 + Math.random() * 0.4, 0.35, 0.08, 1, 0.45 + Math.random() * 0.3, 0.1, 0.85, -1, 1.5); },
    column(p) { smoke.emit(p.x + rnd(4), p.y, p.z + rnd(4), rnd(0.6) + 1.2, 4 + Math.random() * 3, rnd(0.6), 22 + Math.random() * 8, 8, 40, 0.18, 0.17, 0.16, 0.6, -0.05, 0.05); },
    rocketTrail(p, d) {
      glow.emit(p.x, p.y, p.z, -d.x * 4 + rnd(0.6), -d.y * 4 + rnd(0.6), -d.z * 4 + rnd(0.6), 0.08, 0.25, 0.05, 1, 0.7, 0.3, 1, 0, 0);
      smoke.emit(p.x, p.y, p.z, rnd(0.3), rnd(0.3) + 0.2, rnd(0.3), 1.6 + Math.random(), 0.15, 1.2, 0.7, 0.68, 0.64, 0.45, -0.1, 1.2);
    },
    backblast(p, d) { for (let i = 0; i < 30; i++) smoke.emit(p.x, p.y, p.z, d.x * (4 + Math.random() * 6) + rnd(1.5), d.y * 4 + rnd(1) + 0.5, d.z * (4 + Math.random() * 6) + rnd(1.5), 1.2 + Math.random() * 1.2, 0.2, 1.6, 0.6, 0.58, 0.55, 0.5, -0.1, 2.5); flashLight(p, 10, 0.12, 10); },
    dust(p, n = 6, c = [0.36, 0.3, 0.22], s = 0.5) { for (let i = 0; i < n; i++) smoke.emit(p.x + rnd(0.3), p.y + 0.05, p.z + rnd(0.3), rnd(0.8), 0.3 + Math.random() * 0.6, rnd(0.8), 1.2 + Math.random(), s * 0.3, s, c[0], c[1], c[2], 0.35, -0.2, 2); },
    sparks(p, n = 10) { for (let i = 0; i < n; i++) glow.emit(p.x, p.y, p.z, rnd(3), Math.random() * 3, rnd(3), 0.3, 0.03, 0.01, 1, 0.8, 0.4, 1, 9.8, 0.5); },
    clear() { for (const P of [glow, smoke, bits]) { P.L.fill(0); } for (const s of shells) { s.life = 0; s.m.visible = false; } for (const c of chunks) { c.life = 0; c.m.visible = false; } for (const T of tracers) T.m.visible = false; },
  };
  return F;
}
