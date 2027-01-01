// hydralic-pressX-simulator — particles: juice droplets, sparks, smoke, fire, dust, aerosol clouds, glints,
// plus the splat canvas that collects juice and paint on the bed.
import * as THREE from '../vendor/three.module.js';
import { canvas, tex } from './build.js';

const softDot = tex(canvas(128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
}), false);
const puff = tex(canvas(128, 128, (g) => {
  for (let i = 0; i < 26; i++) {
    const x = 64 + (Math.random() - 0.5) * 50, y = 64 + (Math.random() - 0.5) * 50, r = 18 + Math.random() * 26;
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }
}), false);

export class FX {
  constructor(stage) {
    this.stage = stage; this.root = stage.chamber;
    this.scale = 1; this.g = 20;
    // ---- droplets (instanced little spheres)
    this.DN = 1400;
    const dg = new THREE.SphereGeometry(1, 10, 8);
    this.drops = new THREE.InstancedMesh(dg, new THREE.MeshPhysicalMaterial({ roughness: 0.08, clearcoat: 1, transmission: 0, metalness: 0 }), this.DN);
    this.drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.drops.setColorAt(0, new THREE.Color()); this.drops.count = 0; this.drops.castShadow = true; this.drops.frustumCulled = false;
    this.root.add(this.drops);
    this.d = []; // {p:[x,y,z], v, r, c:Color, life, stuck}
    // ---- points: sparks + glints (additive), dust (normal)
    this.sparks = this.makePoints(1500, true, 0.035);
    this.dust = this.makePoints(1500, false, 0.03);
    // ---- sprite clouds: smoke, aerosol, fire
    this.clouds = [];
    this.cloudMatN = new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: 0.6 });
    this.cloudMatA = new THREE.SpriteMaterial({ map: softDot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3();
    this.flash = 0; this.fireT = 0;
  }
  makePoints(N, additive, size) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.PointsMaterial({ size, map: softDot, vertexColors: true, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true });
    const pts = new THREE.Points(geo, m); pts.frustumCulled = false; this.root.add(pts);
    return { pts, geo, pos, col, list: [], N, base: size };
  }
  clear() {
    this.d.length = 0; this.sparks.list.length = 0; this.dust.list.length = 0;
    for (const c of this.clouds) c.s.removeFromParent(); this.clouds.length = 0;
    const g = this.stage.splatCanvas.getContext('2d'); g.clearRect(0, 0, 1024, 1024); this.stage.splatTex.needsUpdate = true;
    this.flash = 0;
  }

  // ---------------------------------------------------------------- spawners
  drop(p, v, color, r = 0.012) {
    if (this.d.length >= this.DN) this.d.shift();
    this.d.push({ p: [...p], v: [...v], r: r * (0.6 + Math.random() * 0.8), c: new THREE.Color(color), life: 6 + Math.random() * 3, stuck: null });
  }
  spark(p, v, hot = 1) { const L = this.sparks.list; if (L.length >= this.sparks.N) L.shift(); L.push({ p: [...p], v: [...v], life: 0.35 + Math.random() * 0.7 * hot, max: 1, c: [1, 0.75 + Math.random() * 0.25, 0.35 + Math.random() * 0.3], kind: 'spark' }); }
  glint(p, v) { const L = this.sparks.list; if (L.length >= this.sparks.N) L.shift(); L.push({ p: [...p], v: [...v], life: 1.5 + Math.random() * 2, max: 3, c: [0.9, 0.95, 1], kind: 'glint', settle: true }); }
  grit(p, v, color) { const L = this.dust.list; if (L.length >= this.dust.N) L.shift(); const c = new THREE.Color(color); L.push({ p: [...p], v: [...v], life: 4 + Math.random() * 4, c: [c.r, c.g, c.b], settle: true }); }
  cloud(p, v, color, o = {}) {
    const add = !!o.additive;
    const s = new THREE.Sprite((add ? this.cloudMatA : this.cloudMatN).clone());
    s.material.color = new THREE.Color(color); s.material.rotation = Math.random() * 6.28;
    s.position.set(...p); const sz = (o.size || 0.15); s.scale.set(sz, sz, 1);
    this.root.add(s);
    this.clouds.push({ s, v: [...v], life: o.life || 2.5, max: o.life || 2.5, grow: o.grow ?? 0.6, rise: o.rise ?? 0.25, drag: o.drag ?? 1.5, op: o.op ?? 0.55, add, fire: !!o.fire });
  }
  burst(center, dirs, color, n, speed) { // juice burst, all directions
    for (let i = 0; i < n; i++) {
      const v = this.rndDir(dirs); const s = speed * (0.3 + Math.random());
      this.drop([center[0] + v[0] * 0.05, center[1] + v[1] * 0.05, center[2] + v[2] * 0.05], [v[0] * s, v[1] * s + speed * 0.3, v[2] * s], color, 0.008 + Math.random() * 0.014);
    }
  }
  rndDir(bias) {
    let x, y, z, l; do { x = Math.random() * 2 - 1; y = Math.random() * 2 - 1; z = Math.random() * 2 - 1; l = x * x + y * y + z * z; } while (l > 1 || l < 0.01);
    l = Math.sqrt(l); x /= l; y /= l; z /= l;
    if (bias) { x += bias[0]; y += bias[1]; z += bias[2]; l = Math.hypot(x, y, z); x /= l; y /= l; z /= l; }
    return [x, y, z];
  }
  sparkShower(p, n, speed = 3) { for (let i = 0; i < n; i++) { const d = this.rndDir([0, 0.6, 0]); const s = speed * (0.3 + Math.random()); this.spark(p, [d[0] * s, d[1] * s, d[2] * s]); } this.flash = Math.max(this.flash, 1); }
  smoke(p, n, color = '#5a5a5a', o = {}) { for (let i = 0; i < n; i++) { const d = this.rndDir([0, 1.4, 0]); this.cloud([p[0] + d[0] * 0.05, p[1] + d[1] * 0.05, p[2] + d[2] * 0.05], [d[0] * 0.25, 0.2 + Math.random() * 0.3, d[2] * 0.25], color, { size: 0.12 + Math.random() * 0.12, life: 3 + Math.random() * 3, grow: 0.45, rise: 0.35, op: o.op ?? 0.5 }); } }
  fire(p, n) { for (let i = 0; i < n; i++) { const d = this.rndDir([0, 2, 0]); this.cloud([p[0] + d[0] * 0.06, p[1] + 0.02, p[2] + d[2] * 0.06], [d[0] * 0.2, 0.5 + Math.random() * 0.5, d[2] * 0.2], Math.random() < 0.5 ? '#ff7a1a' : '#ffc23a', { size: 0.1 + Math.random() * 0.1, life: 0.5 + Math.random() * 0.5, grow: -0.05, rise: 0.8, op: 0.9, additive: true, fire: true }); } this.fireT = 1; }
  aerosol(p, dir, color, n) { for (let i = 0; i < n; i++) { const d = this.rndDir(dir.map(x => x * 1.8)); const s = 1.2 + Math.random() * 3; this.cloud(p, [d[0] * s, d[1] * s, d[2] * s], color, { size: 0.08 + Math.random() * 0.08, life: 2.5 + Math.random() * 3.5, grow: 0.9, rise: 0.08, drag: 2.4, op: 0.55 }); } }

  // ---------------------------------------------------------------- splats on the bed
  splatAt(x, z, color, r) {
    const W = 2 * 0.85, g = this.stage.splatCanvas.getContext('2d');
    const px = (x + 0.85) / W * 1024, py = (z + 0.85) / W * 1024, R = r / W * 1024;
    if (px < -50 || py < -50 || px > 1074 || py > 1074) return;
    const c = new THREE.Color(color);
    const css = (a, k = 1) => `rgba(${Math.round(c.r * 255 * k)},${Math.round(c.g * 255 * k)},${Math.round(c.b * 255 * k)},${a})`;
    g.fillStyle = css(0.62);
    g.beginPath(); for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI * 2, rr = R * (0.75 + Math.random() * 0.45); g.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr); } g.fill();
    g.fillStyle = css(0.5, 0.8); g.beginPath(); g.arc(px + R * 0.2, py + R * 0.2, R * 0.5, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < 3; i++) { const a = Math.random() * 6.28, d = R * (1.2 + Math.random() * 1.2); g.fillStyle = css(0.8); g.beginPath(); g.arc(px + Math.cos(a) * d, py + Math.sin(a) * d, R * (0.12 + Math.random() * 0.2), 0, Math.PI * 2); g.fill(); }
    this.splatDirty = true;
  }

  // ---------------------------------------------------------------- update
  update(dt, sim) {
    const plates = sim.all, g = this.g;
    const hits = { drop: 0 };
    // droplets
    let n = 0;
    for (let i = this.d.length - 1; i >= 0; i--) {
      const d = this.d[i]; d.life -= dt;
      if (d.life <= 0) { this.d.splice(i, 1); continue; }
      if (d.stuck) { // sliding down a wall
        const pl = d.stuck; const u = pl.u;
        d.p[0] = d.p[0]; d.p[1] -= dt * 0.03 * (1 - Math.abs(u[1]));
        const dd = d.p[0] * u[0] + d.p[1] * u[1] + d.p[2] * u[2] - (pl.h - d.r * 0.4);
        d.p[0] -= u[0] * dd; d.p[1] -= u[1] * dd; d.p[2] -= u[2] * dd;
      } else {
        d.v[1] -= g * dt; const k = Math.exp(-dt * 0.4);
        d.v[0] *= k; d.v[2] *= k;
        d.p[0] += d.v[0] * dt; d.p[1] += d.v[1] * dt; d.p[2] += d.v[2] * dt;
        for (const pl of plates) {
          const u = pl.u, dist = d.p[0] * u[0] + d.p[1] * u[1] + d.p[2] * u[2] - pl.h + d.r * 0.5;
          if (dist > 0) {
            d.p[0] -= u[0] * dist; d.p[1] -= u[1] * dist; d.p[2] -= u[2] * dist;
            const sp = Math.hypot(...d.v); if (sp > 0.6) hits.drop++;
            if (pl.id === 'bottom') { this.splatAt(d.p[0], d.p[2], '#' + d.c.getHexString(), d.r * (1.6 + Math.min(3, sp * 0.4))); d.life = 0; break; }
            if (Math.random() < 0.65) { d.stuck = pl; d.v = [0, 0, 0]; d.life = Math.min(d.life, 3 + Math.random() * 3); }
            else { const vn = d.v[0] * u[0] + d.v[1] * u[1] + d.v[2] * u[2]; if (vn > 0) for (let a = 0; a < 3; a++) d.v[a] -= u[a] * vn * 1.3; }
          }
        }
      }
      if (d.life <= 0) { this.d.splice(i, 1); continue; }
      const sc = d.r * Math.min(1, d.life * 2);
      this.m.compose(this.v.set(...d.p), this.q, this.s.set(sc, sc * (d.stuck ? 0.6 : 1), sc));
      this.drops.setMatrixAt(n, this.m); this.drops.setColorAt(n, d.c); n++;
    }
    this.drops.count = n; this.drops.instanceMatrix.needsUpdate = true; if (this.drops.instanceColor) this.drops.instanceColor.needsUpdate = true;
    if (this.splatDirty) { this.stage.splatTex.needsUpdate = true; this.splatDirty = false; }
    this.updPoints(this.sparks, dt, plates, true);
    this.updPoints(this.dust, dt, plates, false);
    // clouds
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i]; c.life -= dt;
      if (c.life <= 0) { c.s.removeFromParent(); c.s.material.dispose(); this.clouds.splice(i, 1); continue; }
      const k = Math.exp(-dt * c.drag); c.v[0] *= k; c.v[1] = c.v[1] * k + c.rise * dt; c.v[2] *= k;
      const p = c.s.position; p.x += c.v[0] * dt; p.y += c.v[1] * dt; p.z += c.v[2] * dt;
      // clouds stay inside the box until the plates open; then they drift out
      for (const pl of plates) { const u = pl.u, dd = p.x * u[0] + p.y * u[1] + p.z * u[2] - pl.h + 0.03; if (dd > 0 && !(pl.id === 'front' && !pl.enabled)) { p.x -= u[0] * dd; p.y -= u[1] * dd; p.z -= u[2] * dd; } }
      const t = c.life / c.max;
      const sz = c.s.scale.x * (1 + c.grow * dt); c.s.scale.set(sz, sz, 1);
      c.s.material.opacity = c.op * Math.min(1, t * 2.5) * (c.fire ? t : 1);
      c.s.material.rotation += dt * 0.3;
    }
    // light flash for sparks / fire
    this.flash = Math.max(0, this.flash - dt * 6);
    this.fireT = Math.max(0, this.fireT - dt * 0.7);
    this.stage.flash.intensity = this.flash * 6 + this.fireT * (3 + Math.random() * 3);
    return hits;
  }
  updPoints(P, dt, plates, additive) {
    const g = this.g; let n = 0;
    for (let i = P.list.length - 1; i >= 0; i--) {
      const s = P.list[i]; s.life -= dt;
      if (s.life <= 0) { P.list.splice(i, 1); continue; }
      if (!s.rest) {
        s.v[1] -= g * dt * (s.kind === 'spark' ? 0.5 : 1);
        const k = Math.exp(-dt * (s.kind === 'spark' ? 1.2 : 0.6)); s.v[0] *= k; s.v[2] *= k;
        s.p[0] += s.v[0] * dt; s.p[1] += s.v[1] * dt; s.p[2] += s.v[2] * dt;
        for (const pl of plates) {
          const u = pl.u, d = s.p[0] * u[0] + s.p[1] * u[1] + s.p[2] * u[2] - pl.h + 0.003;
          if (d > 0) {
            s.p[0] -= u[0] * d; s.p[1] -= u[1] * d; s.p[2] -= u[2] * d;
            const vn = s.v[0] * u[0] + s.v[1] * u[1] + s.v[2] * u[2];
            for (let a = 0; a < 3; a++) s.v[a] = (s.v[a] - u[a] * vn * 1.4) * 0.6;
            if (pl.id === 'bottom' && s.settle && Math.hypot(...s.v) < 0.15) s.rest = pl;
          }
        }
      } else s.p[1] = -s.rest.h + 0.003;
      const f = additive ? Math.min(1, s.life * 3) : 1;
      P.pos[n * 3] = s.p[0]; P.pos[n * 3 + 1] = s.p[1]; P.pos[n * 3 + 2] = s.p[2];
      const tw = s.kind === 'glint' ? 0.4 + Math.random() * 0.6 : 1;
      P.col[n * 3] = s.c[0] * f * tw; P.col[n * 3 + 1] = s.c[1] * f * tw; P.col[n * 3 + 2] = s.c[2] * f * tw; n++;
    }
    P.geo.setDrawRange(0, n);
    P.geo.attributes.position.needsUpdate = true; P.geo.attributes.color.needsUpdate = true;
  }
}
