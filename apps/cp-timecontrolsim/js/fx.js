// Time-controlSim — effects whose every frame is a pure function of world time, so they rewind perfectly:
// fire, smoke, sparks, debris bursts, steam, lightning, and the ghost material used by the future-glimpse.
import * as THREE from 'three';
import { paint } from './tex.js';

const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
export { hash };

let _ft, _st, _sp;
function fireTex() { return _ft || (_ft = paint(128, 256, (g, W, H) => { const r = g.createRadialGradient(W / 2, H * 0.72, 4, W / 2, H * 0.6, W * 0.55); r.addColorStop(0, 'rgba(255,250,220,1)'); r.addColorStop(0.25, 'rgba(255,190,70,.95)'); r.addColorStop(0.6, 'rgba(240,90,20,.55)'); r.addColorStop(1, 'rgba(120,20,0,0)'); g.fillStyle = r; g.beginPath(); g.moveTo(W / 2, 0); g.bezierCurveTo(W, H * 0.45, W, H, W / 2, H); g.bezierCurveTo(0, H, 0, H * 0.45, W / 2, 0); g.fill(); })); }
function smokeTex() { return _st || (_st = paint(128, 128, (g, W, H) => { for (let i = 0; i < 18; i++) { const x = W / 2 + (hash(i) - 0.5) * W * 0.4, y = H / 2 + (hash(i + 9) - 0.5) * H * 0.4, r = W * (0.18 + hash(i + 3) * 0.2); const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); } })); }
function sparkTex() { return _sp || (_sp = paint(64, 64, (g, W, H) => { const r = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.2, 'rgba(255,230,160,.9)'); r.addColorStop(1, 'rgba(255,140,40,0)'); g.fillStyle = r; g.fillRect(0, 0, W, H); })); }

/** a field of flame sprites; set(T, pts) where pts = [{x,y,z,s}] intensity per flame */
export class Flames {
  constructor(parent, n = 24) {
    this.g = new THREE.Group(); parent.add(this.g); this.sp = [];
    const m = new THREE.SpriteMaterial({ map: fireTex(), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    const sm = new THREE.SpriteMaterial({ map: smokeTex(), color: 0x222222, depthWrite: false, transparent: true, opacity: 0.6 });
    for (let i = 0; i < n; i++) { const s = new THREE.Sprite(m); s.visible = false; this.g.add(s); this.sp.push(s); }
    this.smoke = []; for (let i = 0; i < n; i++) { const s = new THREE.Sprite(sm.clone()); s.visible = false; this.g.add(s); this.smoke.push(s); }
    this.light = new THREE.PointLight(0xff8a30, 0, 7, 2); parent.add(this.light);
  }
  /** pts: base points with strength s (0..1) */
  set(T, pts) {
    let cx = 0, cy = 0, cz = 0, tot = 0;
    for (let i = 0; i < this.sp.length; i++) {
      const s = this.sp[i], sm = this.smoke[i], p = pts[i % Math.max(1, pts.length)];
      if (!p || p.s <= 0.01 || i >= pts.length * 3) { s.visible = false; sm.visible = false; continue; }
      const k = Math.floor(i / Math.max(1, pts.length)), ph = hash(i) * 10, life = 0.7 + hash(i + 5) * 0.5;
      const t = ((T + ph) % life) / life; const h = p.s * (0.35 + hash(i + 2) * 0.35);
      s.visible = true; s.position.set(p.x + (hash(i + 7) - 0.5) * 0.25 + Math.sin(T * 7 + i) * 0.03, p.y + t * h * 1.4, p.z + (hash(i + 8) - 0.5) * 0.2);
      const sc = h * (1 - t * 0.7) * (k ? 0.75 : 1); s.scale.set(sc * 0.6, sc * 1.1, 1); s.material.opacity = 1;
      const st = ((T * 0.5 + ph) % 2.4) / 2.4; sm.visible = p.s > 0.3; sm.position.set(p.x + Math.sin(T + i) * 0.2 * st, p.y + 0.6 + st * 2.2, p.z + st * 0.4); const ss = 0.5 + st * 1.8; sm.scale.set(ss, ss, 1); sm.material.opacity = (1 - st) * 0.5 * p.s;
      cx += p.x * p.s; cy += p.y * p.s; cz += p.z * p.s; tot += p.s;
    }
    if (tot > 0) { this.light.position.set(cx / tot, cy / tot + 0.5, cz / tot); this.light.intensity = Math.min(12, tot * 2.2) * (0.8 + 0.2 * Math.sin(T * 23) * Math.sin(T * 7.3)); } else this.light.intensity = 0;
  }
}

/** sparks/debris burst whose state is analytic in t (seconds since the burst); ground at y=gy */
export class Burst {
  constructor(parent, n, { size = 0.05, color = 0xffffff, mat = null, spark = false, speed = 4, up = 3, spread = 1, gy = 0, life = 3, seed = 1, shape = 'box', dims = null } = {}) {
    this.n = n; this.o = { speed, up, spread, gy, life, seed, spark };
    let geo, m;
    if (spark) { m = new THREE.SpriteMaterial({ map: sparkTex(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color }); this.sprites = []; this.g = new THREE.Group(); for (let i = 0; i < n; i++) { const s = new THREE.Sprite(m); s.scale.setScalar(size); this.g.add(s); this.sprites.push(s); } parent.add(this.g); }
    else { geo = shape === 'box' ? new THREE.BoxGeometry(...(dims || [size, size * 0.3, size * 1.6])) : new THREE.TetrahedronGeometry(size); m = mat || new THREE.MeshStandardMaterial({ color, roughness: 0.4 }); this.mesh = new THREE.InstancedMesh(geo, m, n); this.mesh.castShadow = true; this.mesh.frustumCulled = false; parent.add(this.mesh); }
    this.v = []; for (let i = 0; i < n; i++) { const a = hash(seed * 31 + i) * Math.PI * 2, s = speed * (0.3 + hash(seed * 17 + i * 3) * 0.9) * spread; this.v.push([Math.cos(a) * s, up * (0.4 + hash(seed * 7 + i * 5)), Math.sin(a) * s, hash(i * 13 + seed) * 10]); }
    this.d = new THREE.Object3D(); this.set(-1, 0, 0, 0);
  }
  /** t = seconds since burst (negative = hidden); origin x,y,z */
  set(t, x, y, z, dir = null) {
    const o = this.o, vis = t >= 0 && t < o.life;
    if (this.g) this.g.visible = vis; if (this.mesh) this.mesh.visible = vis; if (!vis) return;
    for (let i = 0; i < this.n; i++) {
      const [vx, vy, vz, sp] = this.v[i]; let px = x + vx * t + (dir ? dir.x * t * 2 : 0), py = y + vy * t - 4.9 * t * t, pz = z + vz * t + (dir ? dir.z * t * 2 : 0);
      let landed = false;
      if (py < o.gy) { // settle where it landed (solve landing time)
        const tl = (vy + Math.sqrt(Math.max(0, vy * vy + 19.6 * (y - o.gy)))) / 9.8; px = x + vx * tl * 1.15 + (dir ? dir.x * tl * 2 : 0); pz = z + vz * tl * 1.15 + (dir ? dir.z * tl * 2 : 0); py = o.gy + 0.01; landed = true;
      }
      if (this.sprites) { const s = this.sprites[i]; s.position.set(px, py, pz); s.material.opacity = 1; s.visible = !landed && t < 0.6 + hash(i) * 0.6; }
      else { this.d.position.set(px, py, pz); const r = landed ? sp : sp + t * 8; this.d.rotation.set(landed ? 0 : r, r * 0.7, landed ? 0 : r * 0.3); this.d.updateMatrix(); this.mesh.setMatrixAt(i, this.d.matrix); }
    }
    if (this.mesh) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** a continuous sparking point (electric arcs) — intensity 0..1 */
export class Sparker {
  constructor(parent, n = 16) {
    this.g = new THREE.Group(); parent.add(this.g); const m = new THREE.SpriteMaterial({ map: sparkTex(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: 0xcfe8ff });
    this.s = []; for (let i = 0; i < n; i++) { const s = new THREE.Sprite(m); s.scale.setScalar(0.05); this.g.add(s); this.s.push(s); }
    this.light = new THREE.PointLight(0x9fc8ff, 0, 5, 2); this.g.add(this.light);
  }
  set(T, x, y, z, k) {
    this.light.position.set(x, y + 0.1, z);
    const flick = k > 0 ? (hash(Math.floor(T * 30)) > 0.35 ? 1 : 0.15) : 0; this.light.intensity = 6 * k * flick;
    for (let i = 0; i < this.s.length; i++) { const s = this.s[i]; const life = 0.25 + hash(i) * 0.3; const t = ((T + hash(i + 3)) % life) / life; const a = hash(i * 7 + Math.floor((T + hash(i + 3)) / life)) * 6.28; s.visible = k > 0 && hash(i + Math.floor(T * 20)) < k; s.position.set(x + Math.cos(a) * t * 0.5, y + t * 0.4 - t * t * 0.6, z + Math.sin(a) * t * 0.5); s.scale.setScalar(0.06 * (1 - t) + 0.01); }
  }
}

/** rising steam/smoke column, density 0..1 */
export class Steam {
  constructor(parent, n = 14, color = 0xdddddd) { this.g = new THREE.Group(); parent.add(this.g); this.s = []; for (let i = 0; i < n; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex(), color, depthWrite: false, transparent: true, opacity: 0 })); this.g.add(s); this.s.push(s); } }
  set(T, x, y, z, k, h = 3, w = 0.6) { for (let i = 0; i < this.s.length; i++) { const s = this.s[i]; const life = 1.2 + hash(i) * 0.8; const t = ((T + hash(i + 2) * 3) % life) / life; s.visible = k > 0.01; s.position.set(x + Math.sin(i * 3 + T) * w * t * 0.6, y + t * h, z + Math.cos(i * 5 + T) * w * t * 0.6); const sc = (0.4 + t * 1.6) * w * 2; s.scale.set(sc, sc, 1); s.material.opacity = Math.min(1, k) * (1 - t) * 0.55; } }
}

/** jagged lightning bolt from sky to a point */
export class Bolt {
  constructor(parent) {
    this.mat = new THREE.MeshBasicMaterial({ color: 0xe8f0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat); this.mesh.frustumCulled = false; parent.add(this.mesh); this.mesh.visible = false;
    this.light = new THREE.PointLight(0xcfe0ff, 0, 60, 1.5); parent.add(this.light);
  }
  set(t, x, z, seed, gy = 0) {
    const vis = t >= 0 && t < 0.35; this.mesh.visible = vis; this.light.intensity = vis ? (t < 0.06 || (t > 0.12 && t < 0.18) ? 4000 : 400) : 0; if (!vis) return;
    this.light.position.set(x, gy + 6, z);
    // build a ribbon of quads along a jagged path (one-off geometry per strike seed)
    if (this.seed !== seed) {
      this.seed = seed; const pts = []; let px = x + (hash(seed) - 0.5) * 30, pz = z + (hash(seed + 1) - 0.5) * 30, py = 80; const N = 40;
      for (let i = 0; i <= N; i++) { const f = i / N; pts.push(new THREE.Vector3(px * (1 - f) + x * f + (i < N ? (hash(seed + i * 3) - 0.5) * 4 * (1 - f * 0.7) : 0), py * (1 - f) + gy * f, pz * (1 - f) + z * f + (i < N ? (hash(seed + i * 5) - 0.5) * 4 * (1 - f * 0.7) : 0))); }
      const pos = []; const w = 0.25;
      for (let i = 0; i < N; i++) { const a = pts[i], b = pts[i + 1]; for (const [ox, oz] of [[w, 0], [0, w]]) pos.push(a.x - ox, a.y, a.z - oz, a.x + ox, a.y, a.z + oz, b.x + ox, b.y, b.z + oz, a.x - ox, a.y, a.z - oz, b.x + ox, b.y, b.z + oz, b.x - ox, b.y, b.z - oz); }
      this.mesh.geometry.dispose(); this.mesh.geometry = new THREE.BufferGeometry(); this.mesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    }
    this.mat.opacity = t < 0.06 ? 1 : t < 0.12 ? 0.3 : t < 0.18 ? 1 : (0.35 - t) * 4;
  }
}

/** additive cyan "future ghost" material */
export const ghostMat = new THREE.MeshBasicMaterial({ color: 0x5ff0ff, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
export const dangerMat = new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
/** clone an object as a ghost (shared geometry, ghost material) */
export function ghostOf(obj, m = ghostMat) {
  const g = obj.clone(true);
  g.traverse(o => { if (o.isMesh || o.isInstancedMesh) { o.material = m; o.castShadow = false; o.receiveShadow = false; } if (o.isLight) o.visible = false; if (o.isSprite) o.visible = false; });
  g.visible = false; return g;
}
/** a ring decal on the ground (lightning target / blast warnings) */
export function ringDecal(parent, r = 1, color = 0xff4030) {
  const t = paint(256, 256, (g, W) => { g.strokeStyle = '#fff'; g.lineWidth = 10; g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 8, 0, 7); g.stroke(); const r2 = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2); r2.addColorStop(0, 'rgba(255,255,255,.35)'); r2.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r2; g.fill(); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), new THREE.MeshBasicMaterial({ map: t, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.visible = false; parent.add(m); return m;
}
