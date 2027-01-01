// Time-of-day presets, procedural sky dome, fog colour and the star field for space (port of Sky.swift).
import * as THREE from '../three/three.module.js';
import { smoothstep, mix3, clamp, RNG } from './util.js';

const P = (name, sunElevation, sunAzimuth, zenith, horizon, glow, sunColor, sunIntensity, ambient, cloudTint, exposure, fogDistance) =>
  ({ name, sunElevation, sunAzimuth, zenith, horizon, glow, sunColor, sunIntensity, ambient, cloudTint, exposure, fogDistance });

export const TIMES = [
  P('MORNING', 0.32, 1.9, [0.18, 0.38, 0.72], [0.72, 0.8, 0.88], [1.0, 0.82, 0.6], [1.0, 0.9, 0.76], 2300, 1.05, [1.0, 0.95, 0.9], 0.0, 14000),
  P('MIDDAY', 1.0, 2.6, [0.12, 0.33, 0.72], [0.66, 0.78, 0.9], [0.95, 0.95, 0.95], [1.0, 0.97, 0.92], 2700, 1.1, [1, 1, 1], -0.1, 17000),
  P('GOLDEN HOUR', 0.14, 4.4, [0.2, 0.3, 0.55], [0.95, 0.72, 0.5], [1.0, 0.55, 0.22], [1.0, 0.68, 0.38], 2100, 0.85, [1.0, 0.8, 0.62], 0.1, 11000),
  P('DUSK', 0.035, 4.6, [0.1, 0.12, 0.3], [0.85, 0.45, 0.32], [1.0, 0.38, 0.12], [1.0, 0.45, 0.2], 1300, 0.6, [0.95, 0.58, 0.5], 0.35, 9000),
];

export function stormy(t) {
  const k = 0.35 + 0.65 * Math.min(t.sunElevation / 0.4, 1);
  const grey = [0.42 * k, 0.44 * k, 0.47 * k];
  const m = (v, f) => [v[0] * f, v[1] * f, v[2] * f];
  return P(t.name, t.sunElevation, t.sunAzimuth, m(grey, 0.75), m(grey, 1.15), m(grey, 1.2), m(t.sunColor, 0.05),
    t.sunIntensity * 0.3, t.ambient * 0.7, [0.5, 0.52, 0.55], t.exposure + 0.25, 4200);
}

/** Direction towards the sun (the sun light, shadows and the space sun use this, as in the original). */
export function sunDirection(t) {
  return [Math.sin(t.sunAzimuth) * Math.cos(t.sunElevation), Math.sin(t.sunElevation), -Math.cos(t.sunAzimuth) * Math.cos(t.sunElevation)];
}

/** Where the painted sun shows up in the sky. SceneKit displays the original's lat/long sky image a quarter turn
 *  anticlockwise (u = 0.5 lands on -X, measured with an offscreen SCNRenderer), so the visible sun disc, its glow and
 *  the image-based ambient sit 90° left of the sun light. Reproduced here so the sky looks the same. */
export function skySunDirection(t) {
  const az = t.sunAzimuth - Math.PI / 2;
  return [Math.sin(az) * Math.cos(t.sunElevation), Math.sin(t.sunElevation), -Math.cos(az) * Math.cos(t.sunElevation)];
}

/** Sky colour along unit direction d (display sRGB values, as in the original's sky image). */
export function skyColor(d, t) {
  const s = skySunDirection(t);
  const up = Math.max(d[1], 0);
  const cosA = d[0] * s[0] + d[1] * s[1] + d[2] * s[2];
  const sunLow = 1 - smoothstep(0, 0.6, t.sunElevation);
  let c = mix3(t.horizon, t.zenith, Math.pow(up, 0.45));
  const toward = Math.pow(Math.max(cosA, 0) * 0.5 + 0.5, 3);
  const band = Math.pow(1 - up, 6);
  c = mix3(c, t.glow, band * toward * (0.35 + 0.6 * sunLow));
  if (d[1] < 0) {
    const dn = Math.min(-d[1] * 6, 1);
    c = mix3([t.horizon[0] * 0.92, t.horizon[1] * 0.92, t.horizon[2] * 0.92], [t.horizon[0] * 0.55, t.horizon[1] * 0.62, t.horizon[2] * 0.7], dn);
  }
  const g = Math.max(cosA, 0);
  const k = Math.pow(g, 32) * 0.1 + Math.pow(g, 400) * 0.45;
  return [c[0] + t.sunColor[0] * k, c[1] + t.sunColor[1] * k, c[2] + t.sunColor[2] * k];
}

export function fogColor(t) {
  const acc = [0, 0, 0];
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * 2 * Math.PI;
    const d = [Math.sin(a), 0.03, -Math.cos(a)], l = Math.hypot(...d);
    const c = skyColor([d[0] / l, d[1] / l, d[2] / l], t);
    acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2];
  }
  return new THREE.Color().setRGB(clamp(acc[0] / 32, 0, 1), clamp(acc[1] / 32, 0, 1), clamp(acc[2] / 32, 0, 1), THREE.SRGBColorSpace);
}

const SKY_VS = `
varying vec3 vDir;
void main() {
  vDir = normalize((modelMatrix * vec4(position, 0.0)).xyz);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;
const SKY_FS = `
uniform vec3 zenith, horizon, glow, sunColor, sunDir;
uniform float sunElev, forEnv, sunBoost, dim;
varying vec3 vDir;
vec3 toLin(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  float cosA = dot(d, sunDir);
  float sunLow = 1.0 - smoothstep(0.0, 0.6, sunElev);
  vec3 c = mix(horizon, zenith, pow(up, 0.45));
  float toward = pow(max(cosA, 0.0) * 0.5 + 0.5, 3.0);
  float band = pow(1.0 - up, 6.0);
  c = mix(c, glow, band * toward * (0.35 + 0.6 * sunLow));
  if (d.y < 0.0) { float dn = min(-d.y * 6.0, 1.0); c = mix(horizon * 0.92, horizon * vec3(0.55, 0.62, 0.7), dn); }
  float g = max(cosA, 0.0);
  c += sunColor * (pow(g, 32.0) * 0.1 + pow(g, 400.0) * 0.45);
  // soft bloom halo around the sun (the original's HDR camera blooms it)
  c += sunColor * sunBoost * (pow(g, 900.0) * 0.6 + pow(g, 90.0) * 0.12);
  if (cosA > 0.99965 && sunColor.x > 0.3) c = mix(c, vec3(1.0, 1.0, 0.95) * 1.6, smoothstep(0.99965, 0.99985, cosA));
  c = min(c, vec3(1.0));
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  c += n / 255.0;
  c *= dim;
  if (forEnv > 0.5) {
    // the original's image-based ambient reads much less blue than a raw sky probe: soften it
    c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))), 0.45);
    if (d.y < 0.0) c = mix(c, vec3(0.45, 0.47, 0.42), 0.5);
  }
  gl_FragColor = vec4(forEnv > 0.5 ? toLin(c) : c, 1.0);
}`;

export function makeSkyMaterial(forEnv) {
  return new THREE.ShaderMaterial({
    uniforms: {
      zenith: { value: new THREE.Vector3() }, horizon: { value: new THREE.Vector3() }, glow: { value: new THREE.Vector3() },
      sunColor: { value: new THREE.Vector3() }, sunDir: { value: new THREE.Vector3() }, sunElev: { value: 0 },
      forEnv: { value: forEnv ? 1 : 0 }, sunBoost: { value: forEnv ? 0 : 1 }, dim: { value: 1 },
    },
    vertexShader: SKY_VS, fragmentShader: SKY_FS,
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
  });
}
export function setSkyUniforms(mat, t) {
  const u = mat.uniforms;
  u.zenith.value.set(...t.zenith); u.horizon.value.set(...t.horizon); u.glow.value.set(...t.glow);
  u.sunColor.value.set(...t.sunColor); u.sunDir.value.set(...skySunDirection(t)); u.sunElev.value = t.sunElevation;
}

/** Star field + Milky Way texture for the space dome. */
export function starTexture() {
  const W = 2048, H = 1024;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = 'rgb(0,0,1)'; ctx.fillRect(0, 0, W, H);
  const rng = new RNG(31337);
  for (let i = 0; i < 1300; i++) {
    const u = rng.range(0, W);
    const v = H / 2 + Math.sin((u / W) * 2 * Math.PI) * 210 + rng.range(-80, 80) * rng.float();
    const r = rng.range(4, 30);
    ctx.fillStyle = `rgba(153,153,191,${rng.range(0.005, 0.03)})`;
    ctx.beginPath(); ctx.arc(u, v, r, 0, Math.PI * 2); ctx.fill();
  }
  for (let i = 0; i < 6000; i++) {
    const b = Math.pow(rng.float(), 3);
    const sz = 0.5 + b * 1.4;
    const tint = rng.float();
    ctx.fillStyle = `rgba(${Math.round(255 * (0.85 + 0.15 * tint))},230,${Math.round(255 * (1 - 0.2 * tint))},${0.35 + 0.65 * b})`;
    ctx.beginPath(); ctx.arc(rng.range(0, W), rng.range(0, H), sz, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
