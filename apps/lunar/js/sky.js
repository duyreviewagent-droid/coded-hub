// Solar / Lunar cycle, celestial light, procedural sky dome and fog (port of Sky.swift)
import * as THREE from 'three';
import { smoothstep, mixf, mix3, fbm, hash3, clamp01 } from './util.js';

export const SOLAR = 85, DUSK = 14, LUNAR = 60, DAWN = 12;
export const TOTAL = SOLAR + DUSK + LUNAR + DAWN;
const LK = Math.PI / 1000; // SceneKit lumens -> three.js intensity

const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;
const SKY_FRAG = /* glsl */`
precision highp float;
precision highp int;
uniform vec3 sun; uniform vec3 moon;
uniform float day; uniform float tox; uniform float storm; uniform float cloudT;
varying vec3 vDir;
float hash2(int x, int y, int seed) {
  uint h = uint(x) * 374761393u + uint(y) * 668265263u + uint(seed) * 1442695041u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  h = h ^ (h >> 16u);
  return float(h & 0xFFFFFFu) / 16777215.0;
}
float vnoise(vec2 p, int seed) {
  vec2 i = floor(p); vec2 f = p - i;
  int ix = int(i.x), iy = int(i.y);
  float a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed), c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y;
}
float fbm(vec2 p, int oct, int seed) {
  float s = 0.0, amp = 0.5, f = 1.0, n = 0.0;
  for (int o = 0; o < 6; o++) { if (o >= oct) break; s += amp * vnoise(p * f, seed + o * 31); n += amp; amp *= 0.5; f *= 2.03; }
  return s / n;
}
void main() {
  vec3 d = normalize(vDir);
  float y = d.y, up = max(y, 0.0);
  vec3 zen = mix(vec3(0.16, 0.33, 0.68), vec3(0.36, 0.36, 0.3), tox * 0.7);
  vec3 hor = mix(vec3(0.62, 0.72, 0.82), vec3(0.62, 0.6, 0.48), tox * 0.75);
  vec3 c = mix(hor, zen, pow(up, 0.45));
  float sunset = (1.0 - smoothstep(0.0, 0.32, sun.y)) * smoothstep(-0.22, 0.0, sun.y);
  float sd = dot(d, sun);
  float glow = pow(max(sd, 0.0), 3.0) * (1.0 - up) * sunset;
  c = mix(c, vec3(1.0, 0.42, 0.14), clamp(glow * 1.2, 0.0, 1.0));
  c = mix(c, vec3(0.5, 0.25, 0.3), sunset * (1.0 - up) * 0.25);
  vec3 nhor = mix(vec3(0.03, 0.04, 0.065), vec3(0.05, 0.045, 0.04), tox * 0.5);
  vec3 nzen = mix(vec3(0.004, 0.006, 0.016), vec3(0.01, 0.01, 0.012), tox * 0.4);
  vec3 n = mix(nhor, nzen, pow(up, 0.5));
  float md = dot(d, moon);
  float moonUp = smoothstep(-0.05, 0.15, moon.y);
  n += vec3(0.06, 0.08, 0.13) * pow(max(md, 0.0), 8.0) * moonUp;
  n += vec3(0.12, 0.14, 0.2) * pow(max(md, 0.0), 80.0) * moonUp;
  c = mix(n, c, day);
  if (y < 0.0) c = mix(c, c * 0.45, smoothstep(0.0, -0.35, y));
  // sun
  if (sd > 0.99955) c = mix(c, vec3(1.0, 0.97, 0.9), smoothstep(0.99955, 0.9998, sd) * (0.4 + 0.6 * day) * smoothstep(-0.05, 0.02, sun.y));
  c += vec3(1.0, 0.85, 0.6) * pow(max(sd, 0.0), 900.0) * 0.8 * smoothstep(-0.05, 0.05, sun.y);
  c += vec3(1.0, 0.8, 0.55) * pow(max(sd, 0.0), 60.0) * 0.12 * smoothstep(-0.05, 0.05, sun.y);
  // moon
  float mr = 0.9982;
  if (md > mr && moon.y > -0.05) {
    vec3 right = normalize(cross(moon, vec3(0.0, 1.0, 0.0)));
    vec3 upv = cross(right, moon);
    float k = sqrt(1.0 - mr * mr);
    float lx = dot(d, right) / k, ly = dot(d, upv) / k;
    float cr = fbm(vec2(lx * 3.0 + 10.0, ly * 3.0 + 10.0), 4, 61);
    float craters = smoothstep(0.55, 0.7, fbm(vec2(lx * 6.0, ly * 6.0), 3, 62));
    float limb = sqrt(max(0.0, 1.0 - lx * lx - ly * ly));
    float lum = (0.62 + 0.38 * cr - craters * 0.18) * (0.55 + 0.45 * limb);
    vec3 mc = vec3(0.86, 0.88, 0.93) * lum;
    c = mix(c, mc * (1.0 - day * 0.6), smoothstep(mr, mr + 0.0003, md) * moonUp);
  }
  float cloudCover = 0.0;
  if (y > 0.01) {
    float kk = 1.0 / max(y, 0.06);
    vec2 pp = vec2(d.x * kk * 0.55 + cloudT * 0.006, d.z * kk * 0.55 + cloudT * 0.002);
    float nn = fbm(pp * 2.2, 5, 91);
    float thr = mix(0.56, 0.3, storm) - tox * 0.06;
    cloudCover = smoothstep(thr, thr + 0.22, nn) * smoothstep(0.01, 0.12, y);
    float thick = smoothstep(thr, thr + 0.45, nn);
    float sunLit = 0.65 + 0.35 * max(dot(d, sun), 0.0);
    vec3 dayC = mix(vec3(0.95, 0.94, 0.92), vec3(0.45, 0.47, 0.5), thick) * sunLit;
    dayC = mix(dayC, vec3(0.36, 0.37, 0.38), storm * 0.75);
    dayC = mix(dayC, dayC * vec3(1.05, 0.95, 0.75), tox * 0.6);
    vec3 sunsetC = vec3(1.0, 0.5, 0.3) * (1.0 - thick * 0.6);
    dayC = mix(dayC, sunsetC, sunset * 0.7);
    float moonUpC = smoothstep(-0.05, 0.15, moon.y);
    vec3 nightC = vec3(0.02, 0.025, 0.035) * (1.0 - thick * 0.5) + vec3(0.05, 0.06, 0.08) * pow(max(dot(d, moon), 0.0), 6.0) * moonUpC;
    c = mix(c, mix(nightC, dayC, day), cloudCover * 0.95);
  }
  if (day < 0.7 && y > 0.0 && cloudCover < 0.5) {
    vec3 q = d * 260.0;
    float h = hash2(int(floor(q.x)) * 7919 + int(floor(q.z)) * 104729, int(floor(q.y)), int(floor(q.z)) * 31);
    if (h > 0.9982) {
      float b = (h - 0.9982) / 0.0018;
      c += vec3(0.8, 0.85, 1.0) * (0.5 + 0.5 * b) * (1.0 - day / 0.7) * smoothstep(0.0, 0.25, y) * (1.0 - tox * 0.7);
    }
  }
  // the Mac version writes pow(c, 1/1.6) into an sRGB cube map, which is linearised for display
  gl_FragColor = vec4(pow(max(c, vec3(0.0)), vec3(1.375)), 1.0);
}`;

export class Sky {
  constructor(scene) {
    this.scene = scene;
    this.cycleTime = 0; this.frozen = true;
    this.sunDir = new THREE.Vector3(0, 1, 0); this.moonDir = new THREE.Vector3(0, -1, 0);
    this.day = 1; this.toxicity = 0; this.surge = 0; this.interior = 1; this.storm = 0; this.lightning = 0; this.clock = 0;
    this.light = new THREE.DirectionalLight(0xffffff, 1);
    this.light.castShadow = true;
    this.light.shadow.bias = -0.0004;
    this.light.shadow.normalBias = 0.04;
    scene.add(this.light); scene.add(this.light.target);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.1);
    scene.add(this.ambient);
    this.fog = new THREE.Fog(0x888888, 140, 2300);
    scene.fog = this.fog;
    this.uniforms = { sun: { value: this.sunDir }, moon: { value: this.moonDir }, day: { value: 1 }, tox: { value: 0 }, storm: { value: 0 }, cloudT: { value: 0 } };
    const mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(3000, 64, 32), mat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    scene.add(this.dome);
    this.shadowExtent = 60;
    this.update(0);
  }

  get phase() {
    const t = this.cycleTime;
    if (t < SOLAR) return 'solar';
    if (t < SOLAR + DUSK) return 'dusk';
    if (t < SOLAR + DUSK + LUNAR) return 'lunar';
    return 'dawn';
  }
  get isLunar() { return this.day < 0.3; }
  get timeToNextPhase() {
    const t = this.cycleTime;
    if (t < SOLAR) return SOLAR - t;
    if (t < SOLAR + DUSK) return SOLAR + DUSK - t;
    if (t < SOLAR + DUSK + LUNAR) return SOLAR + DUSK + LUNAR - t;
    return TOTAL - t;
  }
  get phi() {
    const t = this.cycleTime, pi = Math.PI;
    if (t < SOLAR) return 0.08 * pi + t / SOLAR * 0.84 * pi;
    if (t < SOLAR + DUSK) return 0.92 * pi + (t - SOLAR) / DUSK * 0.16 * pi;
    const l0 = SOLAR + DUSK;
    if (t < l0 + LUNAR) return 1.08 * pi + (t - l0) / LUNAR * 0.84 * pi;
    return 1.92 * pi + (t - l0 - LUNAR) / DAWN * 0.16 * pi;
  }
  setPhaseStart(p) {
    this.cycleTime = { solar: 0, dusk: SOLAR, lunar: SOLAR + DUSK, dawn: SOLAR + DUSK + LUNAR }[p];
  }

  static skyColorCPU(d, sun, moon, day, tox) {
    // CPU copy of the gradient part (used for fog / hemisphere colours)
    const y = d[1], up = Math.max(y, 0);
    let zen = mix3([0.16, 0.33, 0.68], [0.36, 0.36, 0.3], tox * 0.7);
    let hor = mix3([0.62, 0.72, 0.82], [0.62, 0.6, 0.48], tox * 0.75);
    let c = mix3(hor, zen, Math.pow(up, 0.45));
    const sunset = (1 - smoothstep(0.0, 0.32, sun.y)) * smoothstep(-0.22, 0.0, sun.y);
    const sd = d[0] * sun.x + d[1] * sun.y + d[2] * sun.z;
    const glow = Math.pow(Math.max(sd, 0), 3) * (1 - up) * sunset;
    c = mix3(c, [1.0, 0.42, 0.14], clamp01(glow * 1.2));
    c = mix3(c, [0.5, 0.25, 0.3], sunset * (1 - up) * 0.25);
    const nhor = mix3([0.03, 0.04, 0.065], [0.05, 0.045, 0.04], tox * 0.5);
    const nzen = mix3([0.004, 0.006, 0.016], [0.01, 0.01, 0.012], tox * 0.4);
    let n = mix3(nhor, nzen, Math.pow(up, 0.5));
    const md = d[0] * moon.x + d[1] * moon.y + d[2] * moon.z;
    const moonUp = smoothstep(-0.05, 0.15, moon.y);
    const k1 = Math.pow(Math.max(md, 0), 8) * moonUp, k2 = Math.pow(Math.max(md, 0), 80) * moonUp;
    n = [n[0] + 0.06 * k1 + 0.12 * k2, n[1] + 0.08 * k1 + 0.14 * k2, n[2] + 0.13 * k1 + 0.2 * k2];
    return mix3(n, c, day);
  }

  update(dt, playerPos = null) {
    this.clock += dt;
    if (!this.frozen) {
      this.cycleTime += dt;
      if (this.cycleTime >= TOTAL) this.cycleTime -= TOTAL;
    }
    const f = this.phi;
    this.sunDir.set(Math.cos(f), Math.sin(f), 0.42).normalize();
    this.moonDir.set(-Math.cos(f) * 0.8, -Math.sin(f), -0.55).normalize();
    this.day = smoothstep(-0.12, 0.2, this.sunDir.y);
    const useSun = this.sunDir.y > -0.03;
    const dir = useSun ? this.sunDir : this.moonDir;
    const sunI = 2600 * smoothstep(-0.03, 0.22, this.sunDir.y) * (1 - this.toxicity * 0.45);
    const moonI = 430 * smoothstep(-0.03, 0.25, this.moonDir.y) * (1 - this.storm * 0.6);
    const low = 1 - smoothstep(0.05, 0.4, this.sunDir.y);
    const sunCol = mix3([1.0, 0.95, 0.86], [1.0, 0.55, 0.28], low);
    const tint = mix3([1, 1, 1], [0.95, 0.9, 0.7], this.toxicity);
    const c = useSun ? [sunCol[0] * tint[0], sunCol[1] * tint[1], sunCol[2] * tint[2]] : [0.55, 0.66, 1.0];
    this.light.color.setRGB(c[0], c[1], c[2]); // SceneKit uses these values unconverted
    this.light.intensity = (useSun ? sunI : moonI) * LK;
    const center = playerPos || new THREE.Vector3();
    this.light.target.position.copy(center);
    this.light.position.copy(center).addScaledVector(dir, 400);
    this.light.target.updateMatrixWorld();
    const amb = mix3([0.18, 0.24, 0.42], [0.55, 0.62, 0.72], this.day);
    this.ambient.color.setRGB(amb[0], amb[1], amb[2]);
    const lightningMix = mixf(this.interior, 1, this.lightning * 0.4);
    this.ambient.intensity = (mixf(34, 260, this.day) * (1 - this.storm * 0.35) + this.surge * 300 + this.lightning * 2600) * lightningMix * LK * (1 + 13.3 * (1 - this.interior)); // three divides ambient by PI; indoors gets a fill like SceneKit's unoccluded sky light
    // image-based light from the sky -> hemisphere light
    const hc = Sky.skyColorCPU(this.horizonDir(), this.sunDir, this.moonDir, this.day, this.toxicity).map(v => Math.pow(Math.max(v * 0.92, 0), 1.375));
    this.scene.environmentIntensity = mixf(0.25, 1.15, this.day) * this.interior * (1 - this.storm * 0.3) + this.lightning * 1.5;
    const nf = 1 - this.day; this.fog.color.setRGB(Math.max(hc[0], 0.03 * nf), Math.max(hc[1], 0.033 * nf), Math.max(hc[2], 0.04 * nf));
    this.fog.near = mixf(14, 140 - this.toxicity * 80, this.day);
    this.fog.far = mixf(720, 2300 - this.toxicity * 1100, this.day) * (1 - this.storm * 0.45);
    const u = this.uniforms;
    u.day.value = this.day; u.tox.value = this.toxicity; u.storm.value = this.storm; u.cloudT.value = this.clock;
  }
  /** Re-render the sky into the image-based lighting environment when it visibly changed (like SceneKit's lightingEnvironment). */
  updateEnv(renderer, force = false) {
    const e = [this.day, this.toxicity, this.storm, this.sunDir.y];
    const L = this.lastEnv;
    if (!force && L && Math.abs(e[0] - L[0]) <= 0.05 && Math.abs(e[1] - L[1]) <= 0.08 && Math.abs(e[2] - L[2]) <= 0.2 && Math.abs(e[3] - L[3]) <= 0.15) return;
    this.lastEnv = e;
    if (!this.envScene) {
      this.envScene = new THREE.Scene();
      this.envDome = new THREE.Mesh(this.dome.geometry, this.dome.material);
      this.envScene.add(this.envDome);
      this.cubeRT = new THREE.WebGLCubeRenderTarget(64, { type: THREE.HalfFloatType });
      this.cubeCam = new THREE.CubeCamera(1, 5000, this.cubeRT);
      this.pmrem = new THREE.PMREMGenerator(renderer);
    }
    this.cubeCam.update(renderer, this.envScene);
    const old = this.envRT;
    this.envRT = this.pmrem.fromCubemap(this.cubeRT.texture);
    this.scene.environment = this.envRT.texture;
    if (old) old.dispose();
  }
  horizonDir() {
    const v = [this.sunDir.x, 0.02, this.sunDir.z * 0.2 - 0.6];
    const l = Math.hypot(...v);
    return [v[0] / l, v[1] / l, v[2] / l];
  }
}
