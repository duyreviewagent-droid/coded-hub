// Dragon-Egg — sky, sun, moon and the day/night cycle. A full day is 10 minutes; the night lasts about 3 of them.
// The sky is a simple gradient dome (clamped so bloom never blows up on it), and the lighting environment is
// re-rendered from that same dome every few seconds so everything shiny reflects the real sky colour.
import * as THREE from 'three';

export const DAY_LEN = 600;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const skyVS = `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`;
const skyFS = `
  uniform vec3 sunDir, zen, hor, sunCol; uniform float night, time;
  varying vec3 vDir;
  float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
  void main(){
    vec3 d = normalize(vDir);
    float up = clamp(d.y, -0.2, 1.0);
    vec3 col = mix(hor, zen, pow(clamp(up, 0.0, 1.0), 0.55));
    col = mix(col, hor * 0.6, smoothstep(0.0, -0.2, d.y));
    float s = max(dot(d, sunDir), 0.0);
    col += sunCol * (pow(s, 8.0) * 0.35 + pow(s, 64.0) * 0.6) * (1.0 - night);
    col += sunCol * smoothstep(0.9995, 0.99975, s) * 6.0 * (1.0 - night);                   // the disc
    // moon opposite the sun
    float m = max(dot(d, -sunDir), 0.0);
    col += vec3(0.75, 0.82, 1.0) * (smoothstep(0.9993, 0.99955, m) * 2.0 + pow(m, 200.0) * 0.25) * night;
    // stars
    vec3 q = floor(d * 380.0);
    float st = step(0.9975, h(q)) * smoothstep(0.0, 0.25, d.y) * night;
    col += vec3(0.9, 0.95, 1.0) * st * (0.6 + 0.4 * sin(time * 2.0 + h(q + 1.0) * 30.0));
    gl_FragColor = vec4(min(col, vec3(4.0)), 1.0);
  }`;

export function buildSky(scene, renderer) {
  const uni = { sunDir: { value: new THREE.Vector3(0, 1, 0) }, zen: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() }, night: { value: 0 }, time: { value: 0 } };
  const mat = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: skyVS, fragmentShader: skyFS, side: THREE.BackSide, depthWrite: false, fog: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), mat); dome.renderOrder = -10; dome.frustumCulled = false;
  scene.add(dome);
  // a copy for baking the reflection environment
  const envScene = new THREE.Scene(); const envDome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mat); envScene.add(envDome);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;

  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const S = 34; Object.assign(sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 1, far: 220 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xbcd4ff, 0x3a3020, 0.6); scene.add(hemi);
  scene.fog = new THREE.FogExp2(0x9fb4c0, 0.0095);

  const tmp = new THREE.Color(), tmp2 = new THREE.Color();
  // keyframes over the day: t = 0 midnight, 0.25 sunrise, 0.5 noon, 0.75 sunset
  const KEYS = [
    // t,   zenith,   horizon,  sun colour, sun intensity, hemi sky, hemi ground, hemi int, fog
    [0.00, 0x050a18, 0x101a30, 0x8aa2ff, 0.35, 0x40507a, 0x0a0a10, 0.32, 0x0e1626],
    [0.20, 0x0a1430, 0x2a2a48, 0x8aa2ff, 0.3, 0x45558a, 0x0c0c12, 0.32, 0x1a2234],
    [0.25, 0x30507a, 0xf09858, 0xffa060, 1.2, 0x8a90b0, 0x2a2018, 0.45, 0x8a7a78],
    [0.32, 0x4f86c8, 0xcfd8d8, 0xffe2b8, 2.8, 0xbcd0f0, 0x3a3020, 0.6, 0xa8b8c0],
    [0.50, 0x3f7bd0, 0xbcd4e4, 0xfff4e6, 3.2, 0xc8daff, 0x3a3222, 0.65, 0xa8bccb],
    [0.68, 0x4a7cc0, 0xd8d0c0, 0xffe0b0, 2.8, 0xc0cce8, 0x3a3020, 0.6, 0xb0b4b4],
    [0.75, 0x2c3c6c, 0xf27a40, 0xff8a40, 1.2, 0x8a7aa0, 0x2a1c14, 0.45, 0x8a6a64],
    [0.80, 0x0c1534, 0x2a2440, 0x8aa2ff, 0.3, 0x45558a, 0x0c0c12, 0.32, 0x1a2234],
    [1.00, 0x050a18, 0x101a30, 0x8aa2ff, 0.35, 0x40507a, 0x0a0a10, 0.32, 0x0e1626],
  ];
  const at = (t, idx) => {
    let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1][0] <= t) i++;
    const a = KEYS[i], b = KEYS[i + 1], k = smooth(a[0], b[0], t);
    if (typeof a[idx] === 'number' && idx !== 4 && idx !== 7) return tmp.setHex(a[idx]).lerp(tmp2.setHex(b[idx]), k).clone();
    return a[idx] + (b[idx] - a[idx]) * k;
  };
  let envT = -99;
  const state = { t: 0.3, night: 0, sunDir: uni.sunDir.value, dark: 0 };
  function update(t, time, focus, zoneTint = 0) {
    state.t = t;
    const a = (t - 0.25) * Math.PI * 2;                       // sunrise at 0.25
    const sd = new THREE.Vector3(Math.cos(a) * 0.82, Math.sin(a), 0.42 + Math.cos(a) * 0.1).normalize();
    const night = 1 - smooth(-0.12, 0.08, sd.y);
    state.night = night; state.dark = night;
    uni.sunDir.value.copy(sd); uni.night.value = night; uni.time.value = time;
    uni.zen.value.copy(at(t, 1)); uni.hor.value.copy(at(t, 2)); uni.sunCol.value.copy(at(t, 3));
    // at night the light comes from the moon instead
    const light = night > 0.5 ? sd.clone().negate() : sd;
    sun.position.copy(focus).addScaledVector(light, 120); sun.target.position.copy(focus);
    sun.color.copy(at(t, 3)); sun.intensity = at(t, 4) * (light.y < 0.05 ? smooth(-0.05, 0.05, light.y) : 1);
    hemi.color.copy(at(t, 5)); hemi.groundColor.copy(at(t, 6)); hemi.intensity = at(t, 7);
    const fog = at(t, 8);
    if (zoneTint) fog.lerp(new THREE.Color(0x8aa0a0), zoneTint * 0.35);
    scene.fog.color.copy(fog);
    dome.position.copy(focus);
    // shadow texels stay locked to the world, so shadows don't shimmer as you walk
    const texel = (S * 2) / sun.shadow.mapSize.x;
    sun.target.position.x = Math.round(focus.x / texel) * texel; sun.target.position.z = Math.round(focus.z / texel) * texel;
    sun.position.copy(sun.target.position).addScaledVector(light, 120);
    if (Math.abs(time - envT) > 4) { envT = time; bakeEnv(); }
    return state;
  }
  function bakeEnv() {
    const rt = pmrem.fromScene(envScene, 0, 0.1, 100);
    scene.environment = rt.texture;
    if (envRT) envRT.dispose();
    envRT = rt;
  }
  return { update, sun, hemi, dome, state, bakeEnv, uni };
}
