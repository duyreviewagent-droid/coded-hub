// LEAVES-rolling — leaves that have let go: they flutter down, settle on top of the grass,
// and fly into your bag when the rake sweeps over them.
import * as THREE from 'three';
import { leafMaterial, leafDepthMaterial, tileUV } from './tree.js';
import { speciesById, variantById } from './data.js';

const GEO = new THREE.PlaneGeometry(1, 1);
const FREE = 0, FALL = 1, REST = 2, GO = 3;

export class Fallen {
  constructor(scene, max = 3000) {
    this.max = max;
    const g = GEO.clone();
    this.aTile = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2); this.aTile.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aTile', this.aTile);
    g.setAttribute('aSway', new THREE.InstancedBufferAttribute(new Float32Array(max).fill(0), 1));
    this.mesh = new THREE.InstancedMesh(g, leafMaterial(), max);
    this.mesh.customDepthMaterial = leafDepthMaterial();
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color());
    scene.add(this.mesh);
    this.st = new Uint8Array(max); this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3);
    this.rot = new Float32Array(max * 3); this.spin = new Float32Array(max * 3); this.ph = new Float32Array(max); this.t = new Float32Array(max);
    this.size = new Float32Array(max); this.info = new Array(max); this.target = new Float32Array(max * 3);
    this.free = []; for (let i = max - 1; i >= 0; i--) this.free.push(i);
    this.count = 0; this.resting = 0;
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.s = new THREE.Vector3(); this.v3 = new THREE.Vector3();
    this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < max; i++) this.mesh.setMatrixAt(i, this.zero);
    this.onLand = null;
  }
  // a leaf lets go at `pos` (from tree of species sp / variant)
  spawn(pos, sp, variant, colors, { rest = false } = {}) {
    if (!this.free.length) return -1;
    const i = this.free.pop(), S = speciesById(sp);
    this.st[i] = rest ? REST : FALL; this.count++; if (rest) this.resting++;
    this.p.set([pos.x, rest ? this.groundY() : pos.y, pos.z], i * 3);
    this.v.set([(Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6], i * 3);
    this.rot.set([Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28], i * 3);
    this.spin.set([(Math.random() - 0.5) * 7, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 7], i * 3);
    if (rest) this.layFlat(i);
    this.ph[i] = Math.random() * 6.28; this.t[i] = 0;
    const big = S.leaf === 'willow' || S.leaf === 'sword' || S.leaf === 'lance' ? 1.25 : S.leaf === 'needle' ? 0.9 : 1;
    this.size[i] = (0.27 + Math.random() * 0.07) * big;   // a bit larger than life so you can spot them from up here
    const tl = tileUV(S.leaf, true); this.aTile.setXY(i, tl[0], tl[1]); this.aTile.needsUpdate = true;
    // fallen leaves are a shade duller, some already browning at the edges
    const c = colors[0].clone().lerp(colors[1], Math.random()).multiplyScalar(0.8 + Math.random() * 0.25);
    if (Math.random() < 0.3 && variant === 'normal' && S.leaf !== 'blossom' && S.leaf !== 'bells') c.lerp(new THREE.Color('#9a7a3a'), 0.25 + Math.random() * 0.3);
    this.mesh.setColorAt(i, c); this.mesh.instanceColor.needsUpdate = true;
    this.info[i] = { sp, variant };
    return i;
  }
  groundY() { return 0.075 + Math.random() * 0.03; }   // they rest on the tips of the mown grass
  layFlat(i) { this.rot[i * 3] = -Math.PI / 2 + (Math.random() - 0.5) * 0.35; this.rot[i * 3 + 2] = (Math.random() - 0.5) * 0.35; }
  update(dt, wind, t) {
    const { p, v, rot, spin } = this;
    let landed = 0;
    for (let i = 0; i < this.max; i++) {
      const s = this.st[i]; if (s === FREE) continue;
      const k = i * 3;
      if (s === FALL) {
        this.t[i] += dt;
        // a falling leaf: slow terminal speed, side-to-side "falling leaf" swings, tumbling
        const sw = Math.sin(t * 2.6 + this.ph[i]);
        v[k + 1] = Math.max(-1.1, v[k + 1] - 6 * dt);
        v[k] += (sw * 1.8 + wind * 0.5 - v[k] * 1.2) * dt;
        v[k + 2] += (Math.cos(t * 2.1 + this.ph[i]) * 1.4 + wind * 0.25 - v[k + 2] * 1.2) * dt;
        p[k] += v[k] * dt; p[k + 1] += (v[k + 1] + Math.abs(sw) * 0.35) * dt; p[k + 2] += v[k + 2] * dt;
        rot[k] += spin[k] * dt; rot[k + 1] += spin[k + 1] * dt; rot[k + 2] += spin[k + 2] * dt;
        const gy = this.groundY();
        if (p[k + 1] <= gy) {
          p[k + 1] = gy; this.st[i] = REST; this.resting++; landed++;
          this.layFlat(i);
          if (this.onLand && landed < 4) this.onLand(p[k], p[k + 2]);
        }
      } else if (s === GO) {
        // into the bag: lifted, swirled toward the rake, shrinking away
        this.t[i] += dt;
        const u = Math.min(1, this.t[i] / 0.45);
        const tx = this.target[k], ty = this.target[k + 1], tz = this.target[k + 2];
        p[k] += (tx - p[k]) * Math.min(1, dt * 9); p[k + 2] += (tz - p[k + 2]) * Math.min(1, dt * 9);
        p[k + 1] += (ty + Math.sin(u * Math.PI) * 0.6 - p[k + 1]) * Math.min(1, dt * 10);
        rot[k] += 9 * dt; rot[k + 1] += 7 * dt;
        if (u >= 1) { this.st[i] = FREE; this.count--; this.free.push(i); this.mesh.setMatrixAt(i, this.zero); continue; }
      }
      const sz = this.size[i] * (s === GO ? 1 - Math.min(1, this.t[i] / 0.45) * 0.9 : 1);
      this.e.set(rot[k], rot[k + 1], rot[k + 2], 'YXZ'); this.q.setFromEuler(this.e); this.s.setScalar(sz);
      this.v3.set(p[k], p[k + 1], p[k + 2]);
      this.m4.compose(this.v3, this.q, this.s); this.mesh.setMatrixAt(i, this.m4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  // sweep the rake at (x,z): resting leaves inside the radius head for the bag; returns what was collected
  rake(x, z, radius, ty = 0.5) {
    const out = [];
    for (let i = 0; i < this.max; i++) {
      if (this.st[i] !== REST) continue;
      const k = i * 3, dx = this.p[k] - x, dz = this.p[k + 2] - z;
      if (dx * dx + dz * dz > radius * radius) continue;
      this.go(i, x, ty, z); out.push(this.info[i]);
    }
    return out;
  }
  // everything on the ground flies to one spot (the leaf blower)
  blowAll(x, z) {
    const out = [];
    for (let i = 0; i < this.max; i++) if (this.st[i] === REST) { this.go(i, x + (Math.random() - 0.5) * 0.5, 0.8, z + (Math.random() - 0.5) * 0.5); this.t[i] = -Math.random() * 0.6; out.push(this.info[i]); }
    return out;
  }
  go(i, x, y, z) { this.st[i] = GO; this.resting--; this.t[i] = 0; this.target.set([x, y, z], i * 3); }
  // save: every resting or falling leaf as [x, z, species, variant]
  toSave() { const a = []; for (let i = 0; i < this.max; i++) if (this.st[i] === REST || this.st[i] === FALL) a.push([+this.p[i * 3].toFixed(2), +this.p[i * 3 + 2].toFixed(2), this.info[i].sp, this.info[i].variant]); return a; }
  restingValue(valueOf) { let s = 0; for (let i = 0; i < this.max; i++) if (this.st[i] === REST) s += valueOf(this.info[i]); return s; }
}
export { variantById };
