// HDR camera post effects (bloom, exposure, tone curve, saturation/contrast, vignette, grain, colour fringe)
import * as THREE from 'three';

const FS_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const BRIGHT = `uniform sampler2D tSrc; uniform float threshold; uniform float exposure; varying vec2 vUv;
void main(){ vec3 c = texture2D(tSrc, vUv).rgb * exposure; float l = max(max(c.r, c.g), c.b);
  float k = smoothstep(threshold, threshold + 0.6, l); gl_FragColor = vec4(min(c * k, vec3(40.0)), 1.0); }`;
const BLUR = `uniform sampler2D tSrc; uniform vec2 dir; varying vec2 vUv;
void main(){ vec3 s = texture2D(tSrc, vUv).rgb * 0.227027;
  s += texture2D(tSrc, vUv + dir * 1.3846153846).rgb * 0.3162162162; s += texture2D(tSrc, vUv - dir * 1.3846153846).rgb * 0.3162162162;
  s += texture2D(tSrc, vUv + dir * 3.2307692308).rgb * 0.0702702703; s += texture2D(tSrc, vUv - dir * 3.2307692308).rgb * 0.0702702703;
  gl_FragColor = vec4(s, 1.0); }`;
const COMPOSITE = `uniform sampler2D tScene; uniform sampler2D tBloom1; uniform sampler2D tBloom2;
uniform float exposure; uniform float bloom; uniform float contrast; uniform float saturation; uniform float vignette; uniform float vigPower;
uniform float grain; uniform float fringe; uniform float time; uniform vec2 res; varying vec2 vUv;
vec3 aces(vec3 x){ const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14; return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0); }
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main(){
  vec2 uv = vUv;
  vec3 c;
  if (fringe > 0.001) {
    vec2 o = (uv - 0.5) * fringe * 0.012;
    c = vec3(texture2D(tScene, uv + o).r, texture2D(tScene, uv).g, texture2D(tScene, uv - o).b);
  } else c = texture2D(tScene, uv).rgb;
  c *= exposure;
  c += (texture2D(tBloom1, uv).rgb * 0.6 + texture2D(tBloom2, uv).rgb * 0.8) * bloom;
  c = aces(c * 0.9);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, saturation);
  c = clamp((c - 0.5) * (1.0 + contrast) + 0.5, 0.0, 1.0);
  vec2 d = (uv - 0.5) * vec2(res.x / res.y, 1.0);
  float v = pow(clamp(length(d) * 1.25, 0.0, 1.0), 2.0 + vigPower);
  c *= 1.0 - vignette * v * 0.85;
  c = toSRGB(c);
  c += (h(uv * res + fract(time * 13.7) * 100.0) - 0.5) * grain;
  gl_FragColor = vec4(c, 1.0);
}`;

export class Post {
  constructor(renderer) {
    this.r = renderer;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    const mk = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
    this.mBright = mk(BRIGHT, { tSrc: { value: null }, threshold: { value: 0.85 }, exposure: { value: 1 } });
    this.mBlur = mk(BLUR, { tSrc: { value: null }, dir: { value: new THREE.Vector2() } });
    this.mComp = mk(COMPOSITE, {
      tScene: { value: null }, tBloom1: { value: null }, tBloom2: { value: null }, exposure: { value: 1 }, bloom: { value: 0.8 },
      contrast: { value: 0.08 }, saturation: { value: 1 }, vignette: { value: 0.6 }, vigPower: { value: 0.9 }, grain: { value: 0.05 },
      fringe: { value: 0 }, time: { value: 0 }, res: { value: new THREE.Vector2(1, 1) },
    });
    this.samples = 4;
    this.scale = 1;
    this.size = new THREE.Vector2(-1, -1);
    this.params = this.mComp.uniforms;
  }
  rt(w, h, samples = 0) {
    return new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthBuffer: samples > 0 || true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  }
  resize(w, h) {
    if (this.size.x === w && this.size.y === h && this.builtSamples === this.samples) return;
    this.size.set(w, h); this.builtSamples = this.samples;
    for (const t of [this.main, this.b1a, this.b1b, this.b2a, this.b2b]) if (t) t.dispose();
    this.main = this.rt(w, h, this.samples);
    this.main.depthBuffer = true;
    const w4 = Math.max(1, w >> 2), h4 = Math.max(1, h >> 2), w8 = Math.max(1, w >> 3), h8 = Math.max(1, h >> 3);
    const small = (a, b) => new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.b1a = small(w4, h4); this.b1b = small(w4, h4); this.b2a = small(w8, h8); this.b2b = small(w8, h8);
    this.params.res.value.set(w, h);
  }
  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  render(scene, camera, w, h) {
    this.resize(w, h);
    const r = this.r;
    r.setRenderTarget(this.main);
    r.render(scene, camera);
    const p = this.params;
    this.mBright.uniforms.tSrc.value = this.main.texture;
    this.mBright.uniforms.exposure.value = p.exposure.value;
    this.pass(this.mBright, this.b1a);
    const blur = (src, dst, w, h, dx, dy) => { this.mBlur.uniforms.tSrc.value = src.texture; this.mBlur.uniforms.dir.value.set(dx / w, dy / h); this.pass(this.mBlur, dst); };
    blur(this.b1a, this.b1b, this.b1a.width, this.b1a.height, 1, 0);
    blur(this.b1b, this.b1a, this.b1a.width, this.b1a.height, 0, 1);
    blur(this.b1a, this.b2a, this.b2a.width, this.b2a.height, 1.5, 0);
    blur(this.b2a, this.b2b, this.b2a.width, this.b2a.height, 0, 1.5);
    blur(this.b2b, this.b2a, this.b2a.width, this.b2a.height, 2.5, 0);
    blur(this.b2a, this.b2b, this.b2a.width, this.b2a.height, 0, 2.5);
    p.tScene.value = this.main.texture; p.tBloom1.value = this.b1a.texture; p.tBloom2.value = this.b2b.texture;
    this.pass(this.mComp, null);
  }
}
