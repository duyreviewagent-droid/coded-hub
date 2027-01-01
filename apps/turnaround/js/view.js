// First-person bits: torch in the hand, its beam pattern, dust in the light, and the final camera look.
import * as THREE from 'three';
export const FX = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, fear: { value: 0 }, hurt: { value: 0 }, vign: { value: 1 }, dark: { value: 0 }, glitch: { value: 0 }, blur: { value: 0 }, beam: { value: new THREE.Vector3(.5, .5, 0) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, fear, hurt, vign, dark, glitch, blur; uniform vec3 beam; varying vec2 vUv;
    float rnd(vec2 c){ return fract(sin(dot(c, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - .5; float r2 = dot(c,c);
      vec2 uv = .5 + c * (1. - .045 * r2);
      float wob = max(0., fear - .75) * .004 * sin(time * 23. + vUv.y * 40.);
      uv.x += wob;
      // tearing: horizontal slices jump sideways while it is close / in view
      float band = floor(vUv.y * 34. + floor(time * 17.) * 3.1);
      float bt = rnd(vec2(band, floor(time * 23.)));
      if (bt > 1. - glitch * .55) uv.x += (rnd(vec2(band, time)) - .5) * glitch * .09;
      float hz = exp(-dot((vUv - beam.xy) * vec2(1.5, 1.), (vUv - beam.xy) * vec2(1.5, 1.)) * 9.) * beam.z;
      float ca2 = glitch * .012 * step(.6, rnd(vec2(floor(time * 19.), 2.)));
      float ca = (.0016 + fear * .006 + hurt * .01) * (r2 * 4. + .2);
      vec3 col = vec3(texture2D(tDiffuse, uv + c * ca + vec2(ca2, 0.)).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - c * ca - vec2(ca2, 0.)).b);
      if (abs(blur) > .0005) { // turning fast smears the picture sideways, like a real camera/eye
        vec3 acc = col; for (int i = 1; i <= 6; i++) { float o = blur * (float(i) / 6. - .5) * 2.; acc += texture2D(tDiffuse, uv + vec2(o, 0.)).rgb; } col = acc / 7.;
      }
      col += vec3(1., .93, .80) * hz * (.75 + .25 * sin(vUv.x * 9. + time * .6) * sin(vUv.y * 11. - time * .4)); // the beam lighting up the dusty air
      float g = rnd(floor(vUv * vec2(1600., 1000.)) + fract(time * 7.3)) - .5;
      col += g * (.05 + fear * .05 + glitch * .12);
      col *= 1. - vign * smoothstep(.08, .62, r2 * 1.7);
      float l = dot(col, vec3(.299,.587,.114));
      col = mix(col, vec3(l) * vec3(1.02,1.0,.90), .22);  // drained, sickly colour
      col = mix(col, col * vec3(1.35,.55,.5), hurt * .6);
      col *= 1. - dark;
      gl_FragColor = vec4(col, 1.);
    }`,
};

export function flashCookie() {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, S, S);
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, '#fff'); g.addColorStop(0.12, '#f2f2f2'); g.addColorStop(0.24, '#c4c4c4'); g.addColorStop(0.29, '#cccccc'); g.addColorStop(0.38, '#929292');
  g.addColorStop(0.5, '#6c6c6c'); g.addColorStop(0.62, '#4c4c4c'); g.addColorStop(0.66, '#545454'); g.addColorStop(0.85, '#1e1e1e'); g.addColorStop(1, '#000');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  // smudges on the lens
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; x.beginPath(); x.arc(S / 2 + (Math.random() - 0.5) * S * 0.6, S / 2 + (Math.random() - 0.5) * S * 0.6, 4 + Math.random() * 22, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function makeDust() {
  const N = 900, P = new Float32Array(N * 3), S = new Float32Array(N);
  for (let i = 0; i < N; i++) { P[i * 3] = Math.random() * 12; P[i * 3 + 1] = Math.random() * 2.85; P[i * 3 + 2] = Math.random() * 12; S[i] = Math.random(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('seed', new THREE.BufferAttribute(S, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, cam: { value: new THREE.Vector3() }, dir: { value: new THREE.Vector3(0, 0, -1) }, on: { value: 1 }, px: { value: 1 } },
    vertexShader: `attribute float seed; uniform float time, px; uniform vec3 cam, dir; varying float vA;
      void main(){
        vec3 p = position + vec3(sin(time * .13 + seed * 40.) * .4, sin(time * .07 + seed * 17.) * .25 - time * .015 * (seed + .3), cos(time * .11 + seed * 23.) * .4);
        p.xz = cam.xz + mod(p.xz - cam.xz + 6., 12.) - 6.; p.y = mod(p.y, 2.85);
        vec3 d = p - cam; float L = length(d);
        float cone = smoothstep(.86, .97, dot(d / L, dir));
        vA = cone * smoothstep(9., 1.5, L) * smoothstep(.15, .5, L) * (.35 + .65 * fract(seed * 7.13));
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
        gl_PointSize = px * (1.2 + seed * 2.2) * (3. / -mv.z);
      }`,
    fragmentShader: `uniform float on; varying float vA; void main(){ vec2 c = gl_PointCoord - .5; float a = smoothstep(.5, 0., length(c)); gl_FragColor = vec4(vec3(1., .96, .88) * a * vA * on * .55, 1.); }`,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 5;
  return pts;
}
let HAND = null;
export async function loadHand() { // your own hand and sleeve (tools/hand.mjs)
  const buf = await (await fetch('models/hand.bin')).arrayBuffer(), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 0, 512))); let o = 512; const take = (T, c) => { const a = new T(buf, o, c); o += a.byteLength; return a; };
  HAND = h.map(({ n, tris }) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(take(Float32Array, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(take(Int8Array, n * 4), 4, true)); g.setAttribute('color', new THREE.BufferAttribute(take(Uint8Array, n * 4), 4, true)); g.setIndex(new THREE.BufferAttribute(take(Uint32Array, tris * 3), 1)); return g; });
}
const NOISE = `float h31(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
// fine relief that no texture has to be loaded for; the vertex alpha carries roughness
function detail(mat, height, amp) { mat.onBeforeCompile = s => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest;\n${NOISE}\nfloat hgt(vec3 p){ return ${height}; }`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vColor.a; diffuseColor.rgb *= .82 + .36 * vn(vRest * 420.);').replace('#include <opaque_fragment>', 'diffuseColor.a = 1.;\n#include <opaque_fragment>')
    .replace('#include <normal_fragment_maps>', `{ float k = hgt(vRest); vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition); vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1); normal = normalize(abs(det) * normal - sign(det) * (dFdx(k) * r1 + dFdy(k) * r2) * ${amp}); }`); }; mat.customProgramCacheKey = () => height + amp; return mat; }
export function makeHandLight() {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: 0x1b1b1c, metalness: 0.8, roughness: 0.38 });
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = false; m.receiveShadow = false; g.add(m); return m; };
  add(new THREE.CylinderGeometry(0.017, 0.017, 0.2, 18).rotateX(Math.PI / 2), body, 0, 0, 0.02);
  for (let i = 0; i < 6; i++) add(new THREE.TorusGeometry(0.0172, 0.0016, 4, 18), body, 0, 0, 0.05 + i * 0.012);
  add(new THREE.CylinderGeometry(0.027, 0.018, 0.06, 22).rotateX(-Math.PI / 2), body, 0, 0, -0.105);
  add(new THREE.TorusGeometry(0.026, 0.003, 6, 24), body, 0, 0, -0.135);
  const lensMat = new THREE.MeshBasicMaterial({ color: 0xfff3dd });
  const lens = add(new THREE.CircleGeometry(0.0235, 24).rotateY(Math.PI), lensMat, 0, 0, -0.1352);
  add(new THREE.BoxGeometry(0.008, 0.006, 0.014), new THREE.MeshStandardMaterial({ color: 0x5a1010, roughness: 0.5 }), 0, 0.018, -0.02); // switch
  detail(body, 'max(abs(fract((atan(p.y, p.x) * 6.4 + p.z * 210.)) - .5), abs(fract(atan(p.y, p.x) * 6.4 - p.z * 210.) - .5)) * step(-.035, p.z) + vn(p * 900.) * .15', '.0004'); body.vertexColors = false; const bc = body.onBeforeCompile; body.onBeforeCompile = s => { bc(s); s.fragmentShader = s.fragmentShader.replace('float roughnessFactor = vColor.a;', 'float roughnessFactor = roughness + .25 * vn(vRest * 160.);'); };
  if (HAND) { const skin = detail(new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color(0x7a2418) }), 'vn(p * 1500.) * .35 + vn(p * vec3(700., 700., 380.)) * .65', '.00028'), cloth = detail(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0 }), 'sin(p.z * 1500. + p.x * 500.) * .4 + vn(p * 420.) * .8', '.00022');
    for (const [q, m] of [[0, skin], [1, cloth]]) { const o = add(HAND[q], m); o.frustumCulled = false; } }
  g.position.set(0.2, -0.19, -0.36); g.rotation.set(0.05, 0.09, 0);
  g.userData = { lens, lensMat, sx: 0, sy: 0 };
  return g;
}
