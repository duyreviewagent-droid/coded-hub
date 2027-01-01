// Cinematic post: macro depth of field (focus on the reptile), colour grade, vignette, fine grain.
// Renders the scene into an MSAA half-float target with a depth texture, then one full-screen pass does
// DOF + grading + ACES tone mapping + sRGB output.
import * as THREE from 'three';

export class Post {
  constructor(renderer) {
    this.r = renderer;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 2, depthTexture: new THREE.DepthTexture(size.x, size.y, THREE.UnsignedIntType) });
    this.rt.texture.colorSpace = THREE.LinearSRGBColorSpace;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: this.rt.texture }, tDepth: { value: this.rt.depthTexture },
        uRes: { value: new THREE.Vector2(size.x, size.y) }, uExposure: { value: 1 }, uNear: { value: .01 }, uFar: { value: 100 },
        uFocus: { value: 1 }, uBlur: { value: 8 }, uDof: { value: 1 }, uTime: { value: 0 }, uGrade: { value: 1 }, uVig: { value: .28 }, uGrain: { value: .025 },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: /* glsl */`
        #include <common>
        #include <tonemapping_pars_fragment>
        uniform sampler2D tColor, tDepth; uniform vec2 uRes; uniform float uExposure, uNear, uFar, uFocus, uBlur, uDof, uTime, uGrade, uVig, uGrain;
        varying vec2 vUv;
        float linDepth(vec2 uv){ float d = texture2D(tDepth, uv).x; float z = d * 2. - 1.; return (2. * uNear * uFar) / (uFar + uNear - z * (uFar - uNear)); }
        float coc(float z){ return clamp(abs(z - uFocus) / max(z, 1e-4) * uBlur, 0., uBlur * .9 + 1.) * step(.5, uDof); }
        void main(){
          vec3 col = texture2D(tColor, vUv).rgb; if (any(isnan(col)) || any(isinf(col))) col = vec3(0.);
          if (uDof > .5) {
            float zc = linDepth(vUv), cc = coc(zc);
            if (cc > .6) {
              vec3 acc = col; float wsum = 1.;
              const float GA = 2.39996323;
              for (int i = 1; i < 18; i++) {
                float fi = float(i), r = sqrt(fi / 18.) * cc, a = fi * GA;
                vec2 o = vec2(cos(a), sin(a)) * r / uRes;
                float zs = linDepth(vUv + o), cs = coc(zs);
                // a sample only contributes if its own blur reaches this pixel (stops sharp subjects bleeding out)
                float w = smoothstep(r - 1., r + .5, max(cs, zs > zc ? cc : 0.));
                vec3 sc = texture2D(tColor, vUv + o).rgb; if (any(isnan(sc)) || any(isinf(sc))) { sc = vec3(0.); w = 0.; } acc += sc * w; wsum += w;
              }
              col = acc / wsum;
            }
          }
          // grade (scene-linear): gentle warm highlights, teal-green shadows, a touch more saturation
          if (uGrade > .5) {
            float l = dot(col, vec3(.2126, .7152, .0722));
            col = mix(vec3(l), col, 1.1);
            col *= mix(vec3(.94, 1.02, 1.0), vec3(1.05, 1.0, .93), smoothstep(.02, .6, l));
          }
          col *= uExposure;
          col = ACESFilmicToneMapping(col);
          vec2 q = vUv - .5; col *= 1. - uVig * smoothstep(.15, .75, dot(q, q) * 2.2);
          float n = fract(sin(dot(vUv * uRes + fract(uTime * 7.3) * 91.7, vec2(12.9898, 78.233))) * 43758.5453) - .5;
          col += n * uGrain * (1. - col * .6);
          gl_FragColor = linearToOutputTexel(vec4(max(col, 0.), 1.));
        }`,
      depthTest: false, depthWrite: false, toneMapped: false,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    this.focus = 1;
  }
  setSize() { const s = this.r.getDrawingBufferSize(new THREE.Vector2()); this.rt.setSize(s.x, s.y); this.mat.uniforms.uRes.value.copy(s); }
  // focusDist in metres; blur in pixels (at drawing-buffer resolution)
  render(scene, camera, dt, focusDist, opts = {}) {
    const u = this.mat.uniforms;
    if (focusDist) this.focus += (focusDist - this.focus) * Math.min(1, dt * 6);
    u.uFocus.value = this.focus; u.uExposure.value = this.r.toneMappingExposure; u.uNear.value = camera.near; u.uFar.value = camera.far; u.uTime.value += dt;
    u.uDof.value = opts.dof ? 1 : 0; u.uBlur.value = opts.blur ?? 8; u.uVig.value = opts.vignette ?? .28; u.uGrain.value = opts.grain ?? .02;
    const tm = this.r.toneMapping; this.r.toneMapping = THREE.NoToneMapping;
    this.r.setRenderTarget(this.rt); this.r.render(scene, camera);
    this.r.setRenderTarget(null); this.r.toneMapping = tm;
    this.r.render(this.scene, this.cam);
  }
}
