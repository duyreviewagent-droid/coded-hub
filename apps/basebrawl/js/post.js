// post.js — film-like finish: HDR render (MSAA) → ambient occlusion (GTAO) → bloom → tone map → colour grade + vignette.
// Also the cloud layer for the sky.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uVig: { value: .28 }, uSat: { value: 1.12 }, uCon: { value: 1.08 }, uTime: { value: 0 }, uGrain: { value: .022 }, uWarm: { value: new THREE.Vector3(1.0, 1.0, 1.0) }, uHurt: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uVig, uSat, uCon, uTime, uGrain, uHurt; uniform vec3 uWarm; varying vec2 vUv;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 7.13) * 43758.5453); }
  void main(){
    vec3 c = texture2D(tDiffuse, vUv).rgb;
    float l = dot(c, vec3(.2126, .7152, .0722));
    c = mix(vec3(l), c, uSat);
    c = (c - .5) * uCon + .5;
    c *= uWarm;
    vec2 d = vUv - .5; float v = 1.0 - dot(d, d) * uVig * 2.2;
    c *= v;
    c = mix(c, vec3(.6, .02, .02), uHurt * smoothstep(.15, .75, length(d)));
    c += (h(vUv * 913.0) - .5) * uGrain;
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }`,
};

export class Post {
  constructor(renderer) {
    this.renderer = renderer;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, rt);
    this.rp = new RenderPass(null, null);
    this.composer.addPass(this.rp);
    this.ao = null; this.aoOn = false;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), .22, .5, .92);
    this.composer.addPass(this.bloom);
    this.out = new OutputPass(); this.composer.addPass(this.out);
    this.grade = new ShaderPass(GradeShader); this.composer.addPass(this.grade);
    this.enabled = true;
  }
  setQuality(q) {
    this.enabled = q !== 'low';
    this.wantAO = q === 'high' || q === 'ultra';
    if (this.ao) this.ao.enabled = this.wantAO;
    this.bloom.enabled = q !== 'low';
  }
  setSize(w, h) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(w, h); }
  render(scene, camera, dt = 0) {
    if (!this.enabled) { this.renderer.render(scene, camera); return; }
    if (this.wantAO && (!this.ao || this.ao.scene !== scene || this.ao.camera !== camera)) {
      if (this.ao) { this.composer.removePass(this.ao); this.ao.dispose(); }
      const s = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      this.ao = new GTAOPass(scene, camera, s.x, s.y);
      this.ao.output = GTAOPass.OUTPUT.Default;
      // alpha-tested leaves, grass, water and particles stay out of the AO depth pass (it ignores transparency)
      const cache = this.ao._visibilityCache;
      this.ao.overrideVisibility = function () {
        this.scene.traverse(o => {
          cache.set(o, o.visible);
          const m = o.material;
          if (o.isPoints || o.isLine || o.isSprite || (m && (m.alphaTest > 0 || m.transparent || m.userData.noAO))) o.visible = false;
        });
      };
      this.ao.blendIntensity = .85;
      this.ao.updateGtaoMaterial({ radius: .6, distanceExponent: 1.5, thickness: 1, scale: 1, samples: 12, distanceFallOff: 1 });
      this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      this.composer.insertPass(this.ao, 1);
    }
    this.rp.scene = scene; this.rp.camera = camera;
    this.grade.uniforms.uTime.value = (this.grade.uniforms.uTime.value + dt) % 100;
    this.composer.render(dt);
  }
}

// ---------------------------------------------------------------- clouds: a dome with drifting fbm clouds lit by the sun
export function makeClouds(sunDir, opts = {}) {
  const g = new THREE.SphereGeometry(800, 32, 16, 0, Math.PI * 2, 0, Math.PI * .5);
  const m = new THREE.ShaderMaterial({
    uniforms: { uSun: { value: sunDir.clone() }, uT: { value: 0 }, uCover: { value: opts.cover ?? .48 }, uTint: { value: new THREE.Color(opts.tint ?? 0xffffff) }, uDark: { value: new THREE.Color(opts.dark ?? 0x8a96a8) } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: `uniform vec3 uSun; uniform float uT, uCover; uniform vec3 uTint, uDark; varying vec3 vD;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
    float fbm(vec2 p){ float a = .5, s = 0.0; for (int i = 0; i < 6; i++){ s += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= .5; } return s; }
    void main(){
      if (vD.y < .015) discard;
      vec2 p = vD.xz / (vD.y + .12) * 1.6 + vec2(uT * .006, uT * .003);
      float n = fbm(p);
      float d = smoothstep(uCover, uCover + .28, n);
      float n2 = fbm(p + uSun.xz * .12);           // self-shadow: sample towards the sun
      float shade = clamp(1.0 - (smoothstep(uCover, uCover + .3, n2) - d * .5) * .9, .35, 1.0);
      float sunGlow = pow(max(dot(vD, uSun), 0.0), 10.0);
      vec3 col = mix(uDark, uTint, shade) + sunGlow * .45 * vec3(1.0, .9, .75);
      float a = d * smoothstep(.015, .16, vD.y) * .92;
      gl_FragColor = vec4(col * 1.6, a);
    }`,
    transparent: true, depthWrite: false, fog: false, side: THREE.BackSide,
  });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = -1; mesh.frustumCulled = false;
  mesh.userData.tick = (t, camPos) => { m.uniforms.uT.value = t; mesh.position.set(camPos.x, 0, camPos.z); };
  return mesh;
}
