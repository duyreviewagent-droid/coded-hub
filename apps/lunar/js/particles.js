// CPU particle systems drawn as instanced camera-facing quads (stand-in for SCNParticleSystem)
import * as THREE from 'three';

const VERT = /* glsl */`
attribute vec3 iPos;
attribute vec4 iData;   // size, alpha, rotation, stretch
attribute vec3 iVel;
attribute vec3 iCol;
varying vec2 vUv;
varying float vAlpha;
varying vec3 vCol;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vAlpha = iData.y;
  vCol = pow(max(iCol, vec3(0.0)), vec3(2.2)); // SceneKit particle colours are sRGB
  vec4 mvPosition = viewMatrix * vec4(iPos, 1.0);
  vec2 c = position.xy * iData.x;
  if (iData.w > 0.0) {
    // velocity-stretched streak (rain)
    vec3 vv = (viewMatrix * vec4(iVel, 0.0)).xyz;
    vec2 d = length(vv.xy) > 1e-4 ? normalize(vv.xy) : vec2(0.0, 1.0);
    vec2 sd = vec2(-d.y, d.x);
    float len = length(iVel) * iData.w;
    mvPosition.xyz += vec3(sd * position.x * iData.x + d * position.y * len, 0.0);
  } else {
    float s = sin(iData.z), co = cos(iData.z);
    mvPosition.xy += vec2(c.x * co - c.y * s, c.x * s + c.y * co);
  }
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAG = /* glsl */`
uniform sampler2D map;
uniform vec3 tint;
varying vec2 vUv;
varying float vAlpha;
varying vec3 vCol;
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(map, vUv);
  gl_FragColor = vec4(t.rgb * vCol * tint, t.a * vAlpha);
  #include <fog_fragment>
  #ifdef ADDITIVE
  gl_FragColor.rgb *= gl_FragColor.a;
  #endif
}`;

function keyframe(values, times, t) {
  if (!values) return 1;
  if (t <= times[0]) return values[0];
  for (let i = 1; i < times.length; i++) {
    if (t <= times[i]) { const k = (t - times[i - 1]) / (times[i] - times[i - 1]); return values[i - 1] + (values[i] - values[i - 1]) * k; }
  }
  return values[values.length - 1];
}

export class Particles {
  constructor(opts) {
    Object.assign(this, {
      birthRate: 10, lifeSpan: 2, lifeVar: 0, velocity: 1, velVar: 0, dir: [0, 1, 0], spread: 0,
      size: 1, sizeVar: 0, sizeAnim: null, opacityAnim: null, opacityTimes: null,
      color: [1, 1, 1, 1], colorVar: [0, 0, 0, 0], accel: [0, 0, 0], shape: null, angleVar: 0, angVelVar: 0,
      stretch: 0, additive: false, max: 600, texture: null, sort: false, worldSpace: true,
    }, opts);
    this.parts = [];
    this.acc = 0;
    this.emitter = null; // Object3D whose world position emits
    this.offset = new THREE.Vector3();
    this.tintColor = new THREE.Color(1, 1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aData = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aVel = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.aPos); g.setAttribute('iData', this.aData); g.setAttribute('iVel', this.aVel); g.setAttribute('iCol', this.aCol);
    g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null }, tint: { value: new THREE.Color(1, 1, 1) } }]),
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide, // stretched streaks can flip winding
      blending: this.additive ? THREE.CustomBlending : THREE.NormalBlending,
      defines: this.additive ? { ADDITIVE: 1 } : {},
    });
    if (this.additive) { m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor; m.blendEquation = THREE.AddEquation; }
    m.uniforms.map.value = this.texture;
    m.uniforms.tint.value = this.tintColor;
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.geo = g;
  }

  spawnPoint(out) {
    const s = this.shape;
    out.set(0, 0, 0);
    if (!s) return out;
    if (s.type === 'box') out.set((Math.random() - 0.5) * s.w, (Math.random() - 0.5) * s.h, (Math.random() - 0.5) * s.l);
    else if (s.type === 'cyl') { const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * s.r; out.set(Math.cos(a) * r, (Math.random() - 0.5) * s.h, Math.sin(a) * r); }
    else if (s.type === 'sphere') { let x, y, z; do { x = Math.random() * 2 - 1; y = Math.random() * 2 - 1; z = Math.random() * 2 - 1; } while (x * x + y * y + z * z > 1); out.set(x * s.r, y * s.r, z * s.r); }
    return out;
  }

  emit(origin) {
    if (this.parts.length >= this.max) return;
    const p = this.spawnPoint(new THREE.Vector3()).add(origin);
    // direction within a cone of `spread` degrees around dir
    const d = new THREE.Vector3(...this.dir).normalize();
    const sp = this.spread * Math.PI / 180;
    let v = d.clone();
    if (sp > 0) {
      const cosT = 1 - Math.random() * (1 - Math.cos(Math.min(sp, Math.PI)));
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT)), ph = Math.random() * Math.PI * 2;
      const up = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      const u = new THREE.Vector3().crossVectors(d, up).normalize(), w = new THREE.Vector3().crossVectors(d, u);
      v = d.clone().multiplyScalar(cosT).addScaledVector(u, Math.cos(ph) * sinT).addScaledVector(w, Math.sin(ph) * sinT);
    }
    v.multiplyScalar(this.velocity + (Math.random() * 2 - 1) * this.velVar);
    const cv = this.colorVar;
    this.parts.push({
      p, v, age: 0, life: Math.max(0.05, this.lifeSpan + (Math.random() * 2 - 1) * this.lifeVar),
      size: Math.max(0.001, this.size + (Math.random() * 2 - 1) * this.sizeVar),
      rot: (Math.random() * 2 - 1) * this.angleVar * Math.PI / 180,
      rotV: (Math.random() * 2 - 1) * this.angVelVar * Math.PI / 180,
      c: [this.color[0] + (Math.random() * 2 - 1) * cv[0], this.color[1] + (Math.random() * 2 - 1) * cv[1], this.color[2] + (Math.random() * 2 - 1) * cv[2]],
      a: this.color[3] + (Math.random() * 2 - 1) * cv[3],
    });
  }

  update(dt, camPos) {
    const origin = new THREE.Vector3();
    if (this.emitter) this.emitter.getWorldPosition(origin);
    origin.add(this.offset);
    if (this.birthRate > 0) {
      this.acc += this.birthRate * dt;
      let n = Math.floor(this.acc);
      this.acc -= n;
      n = Math.min(n, 400);
      for (let i = 0; i < n; i++) this.emit(origin);
    }
    const ax = this.accel[0] * dt, ay = this.accel[1] * dt, az = this.accel[2] * dt;
    const P = this.parts;
    let w = 0;
    for (let i = 0; i < P.length; i++) {
      const q = P[i];
      q.age += dt;
      if (q.age >= q.life) continue;
      q.v.x += ax; q.v.y += ay; q.v.z += az;
      q.p.addScaledVector(q.v, dt);
      q.rot += q.rotV * dt;
      P[w++] = q;
    }
    P.length = w;
    if (this.sort && camPos) {
      for (const q of P) q.d = q.p.distanceToSquared(camPos);
      P.sort((a, b) => b.d - a.d);
    }
    const pa = this.aPos.array, da = this.aData.array, va = this.aVel.array, ca = this.aCol.array;
    const n = Math.min(P.length, this.max);
    for (let i = 0; i < n; i++) {
      const q = P[i];
      const t = q.age / q.life;
      const size = this.sizeAnim ? this.sizeAnim[0] + (this.sizeAnim[1] - this.sizeAnim[0]) * t : q.size;
      const op = this.opacityAnim ? keyframe(this.opacityAnim, this.opacityTimes, t) : 1;
      pa[i * 3] = q.p.x; pa[i * 3 + 1] = q.p.y; pa[i * 3 + 2] = q.p.z;
      da[i * 4] = size; da[i * 4 + 1] = Math.max(0, q.a * op); da[i * 4 + 2] = q.rot; da[i * 4 + 3] = this.stretch;
      va[i * 3] = q.v.x; va[i * 3 + 1] = q.v.y; va[i * 3 + 2] = q.v.z;
      ca[i * 3] = q.c[0]; ca[i * 3 + 1] = q.c[1]; ca[i * 3 + 2] = q.c[2];
    }
    this.geo.instanceCount = n;
    this.aPos.needsUpdate = this.aData.needsUpdate = this.aVel.needsUpdate = this.aCol.needsUpdate = true;
    this.mesh.visible = n > 0;
  }

  setColor(r, g, b, a) { this.color = [r, g, b, a]; for (const q of this.parts) { q.c = [r, g, b]; q.a = a; } }
}

export function fadeAnim(peak) { return { opacityAnim: [0, peak, peak * 0.8, 0], opacityTimes: [0, 0.08, 0.6, 1] }; }
