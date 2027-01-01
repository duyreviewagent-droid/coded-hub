// Sky dome (gradient + sun + fbm clouds + stars) and the lighting presets for each time of day.
import * as THREE from '../vendor/three.module.js';

export const PRESETS = {
  'morning':      { elev: 16, az: 70,  top: 0x4f86cf, hor: 0xd3dbe4, gnd: 0x9aa2a8, sun: 0xffdcae, sunI: 2.7, hemi: 0.55, hemiSky: 0xbfd2ec, hemiGnd: 0x6d6457, fog: 0.00026, exp: 1.0, cloud: 0.35, night: 0 },
  'late-morning': { elev: 34, az: 110, top: 0x3e7cd0, hor: 0xc9d8e8, gnd: 0x9aa2a8, sun: 0xfff0d8, sunI: 3.0, hemi: 0.6, hemiSky: 0xc2d6ef, hemiGnd: 0x6d6457, fog: 0.00022, exp: 1.0, cloud: 0.42, night: 0 },
  'noon':         { elev: 64, az: 170, top: 0x2f6fca, hor: 0xbfd2e8, gnd: 0x9aa2a8, sun: 0xfffaf0, sunI: 3.3, hemi: 0.65, hemiSky: 0xc6daf2, hemiGnd: 0x70675a, fog: 0.0002, exp: 0.95, cloud: 0.3, night: 0 },
  'afternoon':    { elev: 32, az: 235, top: 0x3a76c6, hor: 0xd4dbe0, gnd: 0x9aa2a8, sun: 0xffe7c4, sunI: 2.9, hemi: 0.55, hemiSky: 0xc0d2ea, hemiGnd: 0x6d6457, fog: 0.00026, exp: 1.0, cloud: 0.55, night: 0 },
  'rain':         { elev: 40, az: 200, top: 0x737d87, hor: 0x9ea6ad, gnd: 0x7d8286, sun: 0xdfe6ee, sunI: 0.55, hemi: 1.15, hemiSky: 0xb2bcc6, hemiGnd: 0x55524d, fog: 0.0011, exp: 1.1, cloud: 1.0, night: 0, overcast: 1 },
  'golden':       { elev: 6,  az: 262, top: 0x5a7fbe, hor: 0xf0b07a, gnd: 0x8a7d70, sun: 0xffa45c, sunI: 2.6, hemi: 0.45, hemiSky: 0xb9b6cf, hemiGnd: 0x6a5546, fog: 0.00034, exp: 1.05, cloud: 0.45, night: 0.15 },
  'night':        { elev: 38, az: 140, top: 0x03060d, hor: 0x18202d, gnd: 0x101215, sun: 0x9fb4d8, sunI: 0.22, hemi: 0.16, hemiSky: 0x40506e, hemiGnd: 0x2a2520, fog: 0.00032, exp: 1.25, cloud: 0.25, night: 1, moon: 1 },
  'dawn':         { elev: 3,  az: 82,  top: 0x34528a, hor: 0xf3a07e, gnd: 0x766a68, sun: 0xff9a6a, sunI: 2.0, hemi: 0.42, hemiSky: 0xa9a4c4, hemiGnd: 0x5d4f4a, fog: 0.00036, exp: 1.08, cloud: 0.5, night: 0.35 },
};

const SKY_VS = `varying vec3 vDir; void main(){ vDir = normalize((modelMatrix * vec4(position,0.0)).xyz); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`;
const SKY_FS = `
uniform vec3 top, hor, gnd, sunDir, sunCol; uniform float cloud, night, time, overcast, moon;
varying vec3 vDir;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += a * n2(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float y = d.y;
  vec3 col = y > 0.0 ? mix(hor, top, pow(clamp(y, 0.0, 1.0), 0.55)) : mix(hor, gnd, pow(clamp(-y * 6.0, 0.0, 1.0), 0.6));
  float sd = max(dot(d, sunDir), 0.0);
  // sun / moon disc and glow
  float disc = smoothstep(0.99965, 0.9999, sd);
  col += sunCol * (pow(sd, 8.0) * 0.35 + pow(sd, 64.0) * 0.6) * (1.0 - overcast * 0.85) * (1.0 - moon * 0.8);
  col += sunCol * disc * (moon > 0.5 ? 1.2 : 12.0) * (1.0 - overcast);
  // haze band at the horizon
  col = mix(col, hor * 1.04, exp(-abs(y) * 18.0) * 0.5);
  // clouds on a plane far above
  if (y > 0.0) {
    vec2 cp = d.xz / (y + 0.06) * 1.6 + vec2(time * 0.004, time * 0.0015);
    float c = fbm(cp);
    float cov = mix(0.62, 0.18, cloud);
    float m = smoothstep(cov, cov + 0.25, c) * smoothstep(0.0, 0.12, y);
    vec3 lit = mix(vec3(1.0), sunCol, 0.35) * (night > 0.5 ? 0.06 : 1.0);
    vec3 shade = mix(hor, top, 0.4) * (overcast > 0.5 ? 0.75 : 0.85);
    vec3 cc = mix(shade, lit, clamp(fbm(cp * 1.7 + 3.0) * 1.2 + pow(sd, 6.0) * 0.6, 0.0, 1.0));
    if (night > 0.5) cc = mix(vec3(0.05, 0.06, 0.08), vec3(0.16, 0.13, 0.11), smoothstep(0.25, 0.0, y)); // city glow from below
    col = mix(col, cc, m * (overcast > 0.5 ? 0.95 : 0.85));
    // stars
    if (night > 0.5) { vec2 sp = d.xz / (y + 0.4) * 300.0; float st = step(0.9975, h(floor(sp))) * smoothstep(0.1, 0.4, y) * (1.0 - m); col += vec3(st) * (0.6 + 0.4 * sin(time * 3.0 + h(floor(sp)) * 40.0)); }
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Sky {
  constructor(scene) {
    this.uni = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, gnd: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, cloud: { value: 0.4 }, night: { value: 0 }, time: { value: 0 }, overcast: { value: 0 }, moon: { value: 0 } };
    const mat = new THREE.ShaderMaterial({ vertexShader: SKY_VS, fragmentShader: SKY_FS, uniforms: this.uni, side: THREE.BackSide, depthWrite: false, fog: false });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
    this.mesh.scale.setScalar(30000); this.mesh.frustumCulled = false; this.mesh.renderOrder = -10;
    scene.add(this.mesh);
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera; sc.left = -34; sc.right = 34; sc.top = 34; sc.bottom = -34; sc.near = 10; sc.far = 400;
    this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.03;
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6); scene.add(this.hemi);
    this.scene = scene;
  }
  apply(name, renderer) {
    const P = this.p = PRESETS[name] || PRESETS.morning;
    const u = this.uni;
    u.top.value.set(P.top); u.hor.value.set(P.hor); u.gnd.value.set(P.gnd); u.sunCol.value.set(P.sun);
    const e = THREE.MathUtils.degToRad(P.elev), a = THREE.MathUtils.degToRad(P.az);
    this.sunDir = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).normalize();
    u.sunDir.value.copy(this.sunDir); u.cloud.value = P.cloud; u.night.value = P.night >= 1 ? 1 : 0; u.overcast.value = P.overcast || 0; u.moon.value = P.moon || 0;
    this.sun.color.set(P.sun); this.sun.intensity = P.sunI;
    this.hemi.color.set(P.hemiSky); this.hemi.groundColor.set(P.hemiGnd); this.hemi.intensity = P.hemi;
    this.scene.fog = new THREE.FogExp2(new THREE.Color(P.hor).lerp(new THREE.Color(P.top), 0.08), P.fog);
    renderer.toneMappingExposure = P.exp;
    // environment reflections come from this sky
    const pm = new THREE.PMREMGenerator(renderer);
    const es = new THREE.Scene(); const m2 = this.mesh.clone(); m2.scale.setScalar(100); es.add(m2);
    if (this.env) this.env.dispose();
    this.env = pm.fromScene(es, 0.02, 1, 1000).texture; pm.dispose();
    this.scene.environment = this.env;
    this.scene.environmentIntensity = P.night >= 1 ? 0.25 : P.overcast ? 0.7 : 0.85;
  }
  // keep the shadow box centred on where the action is
  follow(target) {
    this.sun.position.copy(target).addScaledVector(this.sunDir, 200);
    this.sun.target.position.copy(target);
  }
  update(dt) { this.uni.time.value += dt; }
}
