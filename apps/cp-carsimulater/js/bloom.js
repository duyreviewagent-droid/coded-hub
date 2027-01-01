// HDR bloom, standing in for the Mac camera's SceneKit bloom (wantsHDR, bloomIntensity/Threshold/BlurRadius).
// Scene renders into a half-float target; bright parts are blurred at quarter res and added back before
// ACES tone mapping, so lamps, headlights and fires glow like on the Mac.
import * as THREE from '../three/three.module.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export class Bloom {
  constructor(renderer) {
    this.r = renderer;
    this.intensity = 0.25; this.threshold = 1.2;
    const o = { type: THREE.HalfFloatType, depthBuffer: false };
    this.rtScene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.rtA = new THREE.WebGLRenderTarget(4, 4, o);
    this.rtB = new THREE.WebGLRenderTarget(4, 4, o);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    this.mBright = new THREE.ShaderMaterial({
      uniforms: { t: { value: null }, thr: { value: 1 }, px: { value: new THREE.Vector2() } }, vertexShader: VS,
      fragmentShader: `uniform sampler2D t; uniform float thr; uniform vec2 px; varying vec2 vUv;
        vec3 s(vec2 o){ vec3 c = texture2D(t, vUv + o * px).rgb; float l = max(c.r, max(c.g, c.b));
          return c * max(l - thr, 0.0) / max(l, 1e-4); }
        void main(){ vec3 c = s(vec2(-1.0,-1.0)) + s(vec2(1.0,-1.0)) + s(vec2(-1.0,1.0)) + s(vec2(1.0,1.0));
          gl_FragColor = vec4(min(c * 0.25, vec3(64.0)), 1.0); }`,
      depthTest: false, depthWrite: false, toneMapped: false });
    this.mBlur = new THREE.ShaderMaterial({
      uniforms: { t: { value: null }, dir: { value: new THREE.Vector2() } }, vertexShader: VS,
      fragmentShader: `uniform sampler2D t; uniform vec2 dir; varying vec2 vUv;
        void main(){ vec3 c = texture2D(t, vUv).rgb * 0.2270270;
          c += (texture2D(t, vUv + dir * 1.3846154).rgb + texture2D(t, vUv - dir * 1.3846154).rgb) * 0.3162162;
          c += (texture2D(t, vUv + dir * 3.2307692).rgb + texture2D(t, vUv - dir * 3.2307692).rgb) * 0.0702703;
          gl_FragColor = vec4(c, 1.0); }`,
      depthTest: false, depthWrite: false, toneMapped: false });
    this.mComp = new THREE.ShaderMaterial({
      uniforms: { t: { value: null }, b: { value: null }, k: { value: 0.25 } }, vertexShader: VS,
      fragmentShader: `uniform sampler2D t; uniform sampler2D b; uniform float k; varying vec2 vUv;
        void main(){ gl_FragColor = vec4(texture2D(t, vUv).rgb + texture2D(b, vUv).rgb * k, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      depthTest: false, depthWrite: false, toneMapped: true });
  }
  setSize(w, h) {   // drawing-buffer pixels
    this.rtScene.setSize(w, h);
    const bw = Math.max(1, Math.round(w / 4)), bh = Math.max(1, Math.round(h / 4));
    this.rtA.setSize(bw, bh); this.rtB.setSize(bw, bh);
    this.bw = bw; this.bh = bh; this.w = w; this.h = h;
  }
  pass(m, target) { this.quad.material = m; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  render(scene, camera) {
    const r = this.r;
    r.setRenderTarget(this.rtScene); r.render(scene, camera);
    this.mBright.uniforms.t.value = this.rtScene.texture; this.mBright.uniforms.thr.value = this.threshold;
    this.mBright.uniforms.px.value.set(1 / this.w, 1 / this.h);
    this.pass(this.mBright, this.rtA);
    // two H+V gaussian rounds at quarter res ~ SceneKit's 10-point blur radius
    for (let i = 0; i < 2; i++) {
      const s = 1 + i;
      this.mBlur.uniforms.t.value = this.rtA.texture; this.mBlur.uniforms.dir.value.set(s / this.bw, 0); this.pass(this.mBlur, this.rtB);
      this.mBlur.uniforms.t.value = this.rtB.texture; this.mBlur.uniforms.dir.value.set(0, s / this.bh); this.pass(this.mBlur, this.rtA);
    }
    this.mComp.uniforms.t.value = this.rtScene.texture; this.mComp.uniforms.b.value = this.rtA.texture;
    this.mComp.uniforms.k.value = this.intensity;
    this.pass(this.mComp, null);
  }
}
