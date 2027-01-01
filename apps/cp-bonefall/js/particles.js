// Billboard particle pool (dust, blood, flame, smoke) and a weather emitter (snow / dust motes).
import * as THREE from 'three';
import { softDotCanvas } from './util.js';

const VS = `
attribute vec4 pcolor;
attribute float psize;
uniform float uScale;
varying vec4 vColor;
void main() {
  vColor = pcolor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(psize * uScale / max(0.05, -mv.z), 0.0, 256.0);
  gl_Position = projectionMatrix * mv;
}`;
const FS = `
uniform sampler2D uMap;
varying vec4 vColor;
void main() {
  float a = texture2D(uMap, gl_PointCoord).a * vColor.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor.rgb, a);
}`;

function makeMat(tex) {
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: tex }, uScale: { value: 500 } },
    vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, toneMapped: false,
  });
}

export class Particles {
  constructor(scene, max = 6000) {
    this.max = max;
    this.n = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.acc = new Float32Array(max * 3);
    this.age = new Float32Array(max); this.life = new Float32Array(max); this.size = new Float32Array(max);
    this.col = new Float32Array(max * 4); this.curve = new Uint8Array(max);
    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.posAttr); this.geo.setAttribute('pcolor', this.colAttr); this.geo.setAttribute('psize', this.sizeAttr);
    const tex = new THREE.CanvasTexture(softDotCanvas(64, 0));
    this.mat = makeMat(tex);
    this.hardMat = makeMat(new THREE.CanvasTexture(softDotCanvas(32, 0.8)));
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }
  clear() { this.n = 0; }

  /// SceneKit-style burst: count particles from `pos`, speed vel±velVar inside a cone of `spread` degrees around dir.
  emit(o) {
    const count = Math.round(o.count);
    const dir = o.dir || [0, 1, 0];
    const spread = (o.spread === undefined ? 180 : o.spread) * Math.PI / 180;
    // basis around dir
    const up = Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let sx = dir[1] * up[2] - dir[2] * up[1], sy = dir[2] * up[0] - dir[0] * up[2], sz = dir[0] * up[1] - dir[1] * up[0];
    const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
    const tx = dir[1] * sz - dir[2] * sy, ty = dir[2] * sx - dir[0] * sz, tz = dir[0] * sy - dir[1] * sx;
    for (let k = 0; k < count; k++) {
      if (this.n >= this.max) return;
      const i = this.n++;
      const cosT = 1 - Math.random() * (1 - Math.cos(spread));
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const ph = Math.random() * Math.PI * 2;
      const a = Math.cos(ph) * sinT, b = Math.sin(ph) * sinT;
      const dx = dir[0] * cosT + sx * a + tx * b, dy = dir[1] * cosT + sy * a + ty * b, dz = dir[2] * cosT + sz * a + tz * b;
      const sp = Math.max(0, o.vel + (Math.random() * 2 - 1) * (o.velVar || 0));
      this.p[i * 3] = o.pos[0]; this.p[i * 3 + 1] = o.pos[1]; this.p[i * 3 + 2] = o.pos[2];
      this.v[i * 3] = dx * sp; this.v[i * 3 + 1] = dy * sp; this.v[i * 3 + 2] = dz * sp;
      const ac = o.accel || [0, 0, 0];
      this.acc[i * 3] = ac[0]; this.acc[i * 3 + 1] = ac[1]; this.acc[i * 3 + 2] = ac[2];
      this.age[i] = 0;
      this.life[i] = Math.max(0.05, o.life + (Math.random() * 2 - 1) * (o.lifeVar || 0) * 0.5);
      this.size[i] = Math.max(0.005, o.size + (Math.random() * 2 - 1) * (o.sizeVar || 0) * 0.5);
      this.col.set(o.color, i * 4);
      this.curve[i] = o.curve === 'dust' ? 1 : 0;
    }
  }

  update(dt) {
    let j = 0;
    const P = this.posAttr.array, C = this.colAttr.array, S = this.sizeAttr.array;
    for (let i = 0; i < this.n; i++) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) continue;
      if (j !== i) {
        for (let k = 0; k < 3; k++) { this.p[j * 3 + k] = this.p[i * 3 + k]; this.v[j * 3 + k] = this.v[i * 3 + k]; this.acc[j * 3 + k] = this.acc[i * 3 + k]; }
        for (let k = 0; k < 4; k++) this.col[j * 4 + k] = this.col[i * 4 + k];
        this.age[j] = this.age[i]; this.life[j] = this.life[i]; this.size[j] = this.size[i]; this.curve[j] = this.curve[i];
      }
      for (let k = 0; k < 3; k++) { this.v[j * 3 + k] += this.acc[j * 3 + k] * dt; this.p[j * 3 + k] += this.v[j * 3 + k] * dt; }
      const u = this.age[j] / this.life[j];
      let op = 1;
      if (this.curve[j] === 1) op = u < 0.4 ? 0.6 - 0.25 * (u / 0.4) : 0.35 * (1 - (u - 0.4) / 0.6);
      P[j * 3] = this.p[j * 3]; P[j * 3 + 1] = this.p[j * 3 + 1]; P[j * 3 + 2] = this.p[j * 3 + 2];
      C[j * 4] = this.col[j * 4]; C[j * 4 + 1] = this.col[j * 4 + 1]; C[j * 4 + 2] = this.col[j * 4 + 2]; C[j * 4 + 3] = this.col[j * 4 + 3] * op;
      S[j] = this.size[j];
      j++;
    }
    this.n = j;
    this.geo.setDrawRange(0, j);
    this.posAttr.needsUpdate = true; this.colAttr.needsUpdate = true; this.sizeAttr.needsUpdate = true;
  }
  setScale(s) { this.mat.uniforms.uScale.value = s; this.hardMat.uniforms.uScale.value = s; }
}

/// Weather: a box of particles drifting around a moving centre, respawned when they expire.
export class Weather {
  constructor(scene, kind, color, lowPower = false) {
    const snow = kind === 'snow';
    this.snow = snow;
    this.count = snow ? (lowPower ? 3000 : 5000) : 600;
    this.life = 10;
    this.vel = snow ? 0.4 : 0.8;
    this.accel = [0.4, snow ? -0.9 : -0.05, 0];
    this.center = [0, 0, 0];
    const n = this.count;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.age = new Float32Array(n);
    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const col = new Float32Array(n * 4), size = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const vb = (Math.random() - 0.5) * 0.2;
      col[i * 4] = Math.min(1, color[0] + vb * 0); col[i * 4 + 1] = Math.min(1, color[1]); col[i * 4 + 2] = Math.min(1, color[2] + vb * 0.5);
      col[i * 4 + 3] = 1 - Math.random() * 0.3;
      size[i] = snow ? 0.05 : 0.15;
    }
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('pcolor', new THREE.BufferAttribute(col, 4));
    this.geo.setAttribute('psize', new THREE.BufferAttribute(size, 1));
    this.mat = makeMat(new THREE.CanvasTexture(softDotCanvas(64, 0)));
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.started = false;
  }
  spawn(i, age) {
    this.p[i * 3] = this.center[0] + (Math.random() - 0.5) * 60;
    this.p[i * 3 + 1] = this.center[1] + (Math.random() - 0.5);
    this.p[i * 3 + 2] = this.center[2] + (Math.random() - 0.5) * 60;
    this.v[i * 3] = 0; this.v[i * 3 + 1] = this.vel + (Math.random() * 2 - 1) * 0.5; this.v[i * 3 + 2] = 0;
    this.age[i] = 0;
    // pre-age so the box starts full
    if (age > 0) { for (let k = 0; k < 3; k++) { this.p[i * 3 + k] += this.v[i * 3 + k] * age + 0.5 * this.accel[k] * age * age; this.v[i * 3 + k] += this.accel[k] * age; } this.age[i] = age; }
  }
  update(dt, center) {
    const moved = Math.hypot(center[0] - this.center[0], center[1] - this.center[1], center[2] - this.center[2]);
    this.center = center.slice();
    if (!this.started || moved > 80) { for (let i = 0; i < this.count; i++) this.spawn(i, Math.random() * this.life); this.started = true; }
    const P = this.posAttr.array;
    for (let i = 0; i < this.count; i++) {
      this.age[i] += dt;
      if (this.age[i] > this.life) this.spawn(i, 0);
      for (let k = 0; k < 3; k++) { this.v[i * 3 + k] += this.accel[k] * dt; this.p[i * 3 + k] += this.v[i * 3 + k] * dt; P[i * 3 + k] = this.p[i * 3 + k]; }
    }
    this.posAttr.needsUpdate = true;
  }
  setScale(s) { this.mat.uniforms.uScale.value = s; }
  dispose(scene) { scene.remove(this.points); this.geo.dispose(); this.mat.dispose(); }
}
