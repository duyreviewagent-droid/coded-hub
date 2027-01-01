// Shared GLSL + a material "patch" that gives every lit thing in the creek the same underwater look:
// animated sun caustics on upward-facing surfaces, light dying off with depth, and optional procedural colour.
import * as THREE from 'three';

export const U = {               // shared uniforms (one object, referenced by every patched material)
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.35, 1, 0.2).normalize() },
  uCaustic: { value: 1 },        // strength
  uDepthK: { value: 0.16 },      // light extinction per metre of depth
  uWaterY: { value: 0 },
  uDark: { value: 0 },           // 0 creek, 1 = the sacrifice trench (almost no light)
};

export const NOISE = /* glsl */`
float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vnoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
float vnoise2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1,0)), f.x), mix(h21(i + vec2(0,1)), h21(i + vec2(1,1)), f.x), f.y); }
float fbm3(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
float fbm2(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * vnoise2(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
// cellular: x = F1, y = F2, z = cell id hash
vec3 voro(vec2 p){ vec2 i = floor(p), f = fract(p); float d1 = 8., d2 = 8., id = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), o = h22(i + g); vec2 r = g + o - f; float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = h21(i + g); } else if (d < d2) d2 = d; }
  return vec3(sqrt(d1), sqrt(d2), id); }
// sun caustics: two layers of warped cells, sharp bright filaments like real ones
float caustic(vec2 p, float t){
  vec2 w = p + vec2(vnoise2(p * .7 + t * .15), vnoise2(p * .7 - t * .13 + 4.)) * .9;
  vec3 a = voro(w * 1.15 + vec2(t * .21, t * .07));
  vec3 b = voro(w * 1.6 - vec2(t * .11, -t * .17) + 3.3);
  float ca = pow(clamp(1. - (a.y - a.x) * 2.6, 0., 1.), 5.);
  float cb = pow(clamp(1. - (b.y - b.x) * 2.9, 0., 1.), 5.);
  return ca * .7 + cb * .55; }
`;

/**
 * Patch a MeshStandardMaterial / MeshPhysicalMaterial.
 * opts.color: GLSL snippet that may set `diffuseColor.rgb` using vWPos (world), vOPos (object/rest pose), vONrm (object normal).
 * opts.rough: GLSL that may set roughnessFactor.  opts.caustic: multiplier (default 1).
 * opts.vertex: GLSL run after skinning (can edit `transformed`).  opts.vertexPars: declarations.
 * opts.uniforms: extra uniforms.
 */
export function patch(mat, opts = {}) {
  const extra = opts.uniforms || {};
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, extra);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; varying vec3 vOPos; varying vec3 vONrm; varying vec3 vWNrm;
        uniform float uTime;
        ${opts.vertexPars || ''}`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
        vOPos = position; vONrm = normal;
        ${opts.vertex || ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
          #endif
          wp = modelMatrix * wp; vWPos = wp.xyz;
          vec3 wn = objectNormal;
          #ifdef USE_INSTANCING
          wn = mat3(instanceMatrix) * wn;
          #endif
          vWNrm = mat3(modelMatrix) * wn; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; varying vec3 vOPos; varying vec3 vONrm; varying vec3 vWNrm;
        uniform float uTime, uCaustic, uDepthK, uWaterY, uDark; uniform vec3 uSunDir;
        ${Object.keys(extra).map(k => `uniform ${glslType(extra[k].value)} ${k};`).join('\n')}
        ${NOISE}
        ${opts.fragPars || ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${opts.color || ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        ${opts.rough || ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${opts.normal || ''}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          float depth = max(uWaterY - vWPos.y, 0.);
          float wl = length(vWNrm); vec3 wn = wl > 1e-5 ? vWNrm / wl : vec3(0., 1., 0.);
          float up = clamp(dot(wn, uSunDir) * 1.2 + .15, 0., 1.);
          float c = caustic(vWPos.xz * 1.35 + uSunDir.xz * vWPos.y, uTime) * up * exp(-depth * .38) * uCaustic * ${(opts.caustic ?? 1).toFixed(3)} * (1. - uDark);
          reflectedLight.directDiffuse += diffuseColor.rgb * c * vec3(1.0, .97, .82) * 1.3;
          float ext = exp(-depth * uDepthK);
          reflectedLight.directDiffuse *= ext; reflectedLight.directSpecular *= ext;
          reflectedLight.indirectDiffuse *= mix(1., ext, .6);
        }`);
    if (opts.onShader) opts.onShader(sh);
    mat.userData.shader = sh;
  };
  mat.customProgramCacheKey = () => 'piw-' + (opts.key || mat.uuid);
  return mat;
}

function glslType(v) {
  if (typeof v === 'number') return 'float';
  if (v && v.isVector2) return 'vec2';
  if (v && v.isVector3) return 'vec3';
  if (v && v.isColor) return 'vec3';
  if (v && v.isVector4) return 'vec4';
  if (v && v.isTexture) return 'sampler2D';
  return 'float';
}
