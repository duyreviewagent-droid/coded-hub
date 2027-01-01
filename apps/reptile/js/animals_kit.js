// Reptile-Seek wild animals: geometry/rig toolkit (used by animals.js).
// Every animal is ONE SkinnedMesh (one draw call, plus one for transparent/textured wings) built from lofted / lathed /
// sheet parts in a rest pose, with rigid or blended bone weights. Bones are animated procedurally (no clips).
import * as THREE from 'three';
import { GLSL_NOISE } from './tex.js';

export const V3 = THREE.Vector3, Q = THREE.Quaternion;
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const _c = new THREE.Color();
export function col(hex) { _c.setHex(hex); return [_c.r, _c.g, _c.b]; } // sRGB hex -> linear rgb
export function mix3(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
export function hash(x, y = 0, z = 0) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
export function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v); }
export function fbm2(x, y) { return vnoise(x, y) * .5 + vnoise(x * 2.1 + 5, y * 2.1) * .3 + vnoise(x * 4.3, y * 4.3 + 7) * .2; }

// ---------------------------------------------------------------- detail atlas (fur / feathers / scales / skin)
// 1024² canvas, four 512² tiling tiles of a height field (also used as albedo variation):
//   0 fur strands (run along v)   1 overlapping feathers with barbs   2 keeled overlapping scales   3 skin wrinkles/pores
let _detail = null, detailMeans = [.55, .35, .76, .49];
export function detailAtlas() {
  if (_detail) return _detail;
  const W = 1024, T = 512, c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d');
  let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tile = (tx, ty, fn) => { g.save(); g.beginPath(); g.rect(tx * T, ty * T, T, T); g.clip(); g.translate(tx * T, ty * T);
    for (const ox of [-T, 0, T]) for (const oy of [-T, 0, T]) { g.save(); g.translate(ox, oy); seed = 7 + tx * 13 + ty * 31; fn(); g.restore(); } g.restore(); };
  // fur: thousands of short slightly curved strands, darker roots
  tile(0, 0, () => { g.fillStyle = '#4a4a4a'; g.fillRect(0, 0, T, T);
    for (let i = 0; i < 9000; i++) { const x = R() * T, y = R() * T, L = 14 + R() * 30, b = 90 + R() * 165 | 0, bend = (R() - .5) * 8;
      g.strokeStyle = `rgba(${b},${b},${b},${.55 + R() * .45})`; g.lineWidth = .8 + R() * 1.6; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + bend, y + L * .5, x + bend * .5, y + L); g.stroke(); } });
  // feathers: staggered, jittered rows of rounded feather tips; each with a rachis and barbs, lighter toward the tip edge
  tile(1, 0, () => { g.fillStyle = '#5a5a5a'; g.fillRect(0, 0, T, T);
    const rows = 12, cols = 9, dy = T / rows, dx = T / cols;
    for (let j = -1; j <= rows; j++) for (let i = -1; i <= cols; i++) {
      const x = (i + (j % 2) * .5) * dx + (R() - .5) * dx * .35, y = j * dy + (R() - .5) * dy * .5, w = dx * (.55 + R() * .15), h = dy * (1.7 + R() * .5), b0 = 70 + R() * 30 | 0, b1 = 165 + R() * 50 | 0;
      const gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, `rgb(${b0},${b0},${b0})`); gr.addColorStop(.7, `rgb(${b1 - 25},${b1 - 25},${b1 - 25})`); gr.addColorStop(1, `rgb(${b1},${b1},${b1})`);
      g.fillStyle = gr; g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x - w, y + h * .9, x, y + h); g.quadraticCurveTo(x + w, y + h * .9, x + w, y); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(40,40,40,.22)'; g.lineWidth = 1; for (let k = 1; k < 9; k++) { const yy = y + h * k / 9.5; g.beginPath(); g.moveTo(x, yy - 6); g.lineTo(x - w * .9, yy + 4); g.moveTo(x, yy - 6); g.lineTo(x + w * .9, yy + 4); g.stroke(); }
      g.strokeStyle = 'rgba(230,230,230,.45)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + h * .95); g.stroke();
      g.strokeStyle = 'rgba(20,20,20,.35)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x - w, y + h * .55); g.quadraticCurveTo(x - w * .8, y + h * .95, x, y + h); g.quadraticCurveTo(x + w * .8, y + h * .95, x + w, y + h * .55); g.stroke(); } });
  // scales: overlapping keeled scales on a staggered grid (snake / tortoise skin)
  tile(0, 1, () => { g.fillStyle = '#151515'; g.fillRect(0, 0, T, T);
    const rows = 14, cols = 12, dy = T / rows, dx = T / cols;
    for (let j = -1; j <= rows; j++) for (let i = -1; i <= cols; i++) { const x = (i + (j % 2) * .5) * dx, y = j * dy, w = dx * .55, h = dy * 1.05;
      const gr = g.createRadialGradient(x, y + h * .2, 1, x, y + h * .35, h); gr.addColorStop(0, '#f0f0f0'); gr.addColorStop(.7, '#9a9a9a'); gr.addColorStop(1, '#3a3a3a');
      g.fillStyle = gr; g.beginPath(); g.ellipse(x, y + h * .3, w, h * .75, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y - h * .2); g.lineTo(x, y + h * .8); g.stroke(); } });
  // skin: pores and fine creases
  tile(1, 1, () => { g.fillStyle = '#808080'; g.fillRect(0, 0, T, T);
    for (let i = 0; i < 260; i++) { const x = R() * T, y = R() * T, L = 30 + R() * 90, a = R() * 6.28; g.strokeStyle = `rgba(30,30,30,${.15 + R() * .25})`; g.lineWidth = 1 + R() * 2; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * L * .5 + (R() - .5) * 20, y + Math.sin(a) * L * .5 + (R() - .5) * 20, x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); }
    for (let i = 0; i < 4000; i++) { const x = R() * T, y = R() * T, r = .6 + R() * 1.8, b = R() < .5 ? 40 : 200; g.fillStyle = `rgba(${b},${b},${b},.5)`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } });
  const id = g.getImageData(0, 0, W, W).data, mean = [0, 0, 0, 0];
  for (let y = 0; y < W; y += 4) for (let x = 0; x < W; x += 4) mean[(x >= T ? 1 : 0) + (y >= T ? 2 : 0)] += id[(y * W + x) * 4] / 255;
  detailMeans = mean.map(m => m / (T / 4) ** 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  _detail = t; return t;
}

// ---------------------------------------------------------------- materials (shared by all animals)
// aux attribute (vec4): x = roughness, y = detail amount (0 = plain), z = pattern * 10000 + frequency (1/m), w = wetness (0..1;
//   > .9 = eyeball: clear coat + sky catchlight). pattern 0 fur, 1 feathers, 2 scales, 3 skin.
// flow attribute: fur/feather direction (rest space). With a flow the detail is projected in a (flow, normal) frame so strands
//   run with the coat; without one it is triplanar in rest space (it sticks to the animal either way).
// colour alpha (opaque body only) = baked ambient occlusion.
// Physical material: sheen (fur / feather velvet + rim) tinted by the albedo, clear coat only where wet (eyes, noses), a
// Kajiya-Kay strand highlight from the sun along the flow, soft wrap light on thin skin.
export const PAT = { fur: 0, feather: 1, scale: 2, skin: 3 };
export function bodyMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .8, metalness: 0, side: THREE.FrontSide,
    sheen: 1, sheenRoughness: .45, sheenColor: 0xffffff, clearcoat: 1, clearcoatRoughness: .03, specularIntensity: .6 });
  const uDetail = { value: detailAtlas() };
  m.onBeforeCompile = sh => {
    sh.uniforms.uDetail = uDetail; sh.uniforms.uMeans = { value: new THREE.Vector4(...detailMeans) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aux; attribute vec3 flow; varying vec4 vAux; varying vec3 vRest; varying vec3 vRestN; varying vec3 vFlow; varying vec3 vFlowV;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAux = aux; vRest = position; vRestN = normal; vFlow = flow;')
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
        vec3 rsF = flow;
        #ifdef USE_SKINNING
          rsF = (skinMatrix * vec4(flow, 0.)).xyz;
        #endif
        vFlowV = normalMatrix * rsF;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uDetail; uniform vec4 uMeans; varying vec4 vAux; varying vec3 vRest; varying vec3 vRestN; varying vec3 vFlow; varying vec3 vFlowV;\n' + GLSL_NOISE + `
      float rsTap(vec2 u, vec2 off) { // inset + capped mip so neighbouring atlas tiles never bleed in (no grid seams)
        vec2 gx = dFdx(u) * .5, gy = dFdy(u) * .5; float m = max(length(gx), length(gy)), cap = 12. / 1024.;
        if (m > cap) { gx *= cap / m; gy *= cap / m; }
        return textureGrad(uDetail, fract(u) * (.5 - 2. * cap) + off + cap, gx, gy).r; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rsAO = vColor.a; diffuseColor.a = 1.;
        float rsH = .5, rsTyp = floor(vAux.z / 10000. + .001), rsFur = 0.;
        if (vAux.y > 0.) {
          float fq = mod(vAux.z, 10000.) * .1;
          vec2 off = vec2(mod(rsTyp, 2.), 1. - floor(rsTyp / 2. + .01)) * .5; // canvas rows are flipped (flipY)
          vec3 p = vRest * fq;
          if (dot(vFlow, vFlow) > .25) { // flow-aligned projection: strands / feather rows follow the coat
            vec3 n = normalize(vRestN), f = normalize(vFlow - n * dot(vFlow, n)), s = cross(n, f);
            vec2 uv = vec2(dot(p, s), dot(p, f));
            rsH = rsTap(uv, off) * .65 + rsTap(uv * .43 + .31, off) * .35;
          } else {
            vec3 w = pow(abs(normalize(vRestN)), vec3(4.)); w /= (w.x + w.y + w.z);
            rsH = w.x * rsTap(p.yz, off) + w.y * rsTap(p.xz + .37, off) + w.z * rsTap(p.xy + .71, off);
          }
          rsH = mix(rsH, .5, smoothstep(.02, .08, length(fwidth(p))));
          float mott = rs_f(vRest.xz * mod(vAux.z, 10000.) * .02 + vRest.y * 3.);
          float mean = rsTyp < .5 ? uMeans.x : (rsTyp < 1.5 ? uMeans.y : (rsTyp < 2.5 ? uMeans.z : uMeans.w)); // per-tile average, so detail never shifts the base colour
          diffuseColor.rgb *= max(.15, 1. + (rsH - mean) * min(1.4, vAux.y * 2.2)) * (1. + (mott - .5) * vAux.y * .7);
          rsFur = rsTyp < 1.5 ? clamp(vAux.y * 2.5, 0., 1.) : 0.;
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (vAux.y > 0.) { // micro-relief from the detail height (screen-space bump)
          float fq = mod(vAux.z, 10000.) * .1;
          vec2 dH = vec2(dFdx(rsH), dFdy(rsH)) * vAux.y * .05 / fq;
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), vN = normal;
          vec3 R1 = cross(sy, vN), R2 = cross(vN, sx); float fDet = dot(sx, R1) * faceDirection;
          vec3 vGrad = sign(fDet) * (dH.x * R1 + dH.y * R2);
          normal = normalize(abs(fDet) * vN - vGrad);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vAux.w > .9) { // eyeball: a soft sky catchlight (reflection of the bright canopy gap above)
          vec3 rv = reflect(-normalize(vViewPosition), normal), sky = normalize((viewMatrix * vec4(.25, 1., .15, 0.)).xyz);
          float c = max(dot(rv, sky), 0.); totalEmissiveRadiance += vec3(1., .98, .94) * (smoothstep(.93, .975, c) * 1.6 + pow(c, 8.) * .08);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(vAux.x + (vAux.y > 0. ? (.5 - rsH) * .25 : 0.), .04, 1.); // crevices rougher')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.clearcoat = clamp(vAux.w, 0., 1.);
        material.sheenColor = mix(vec3(.0), mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.33))), .3) * 1.25 + .025, rsFur);
        material.sheenRoughness = rsTyp < .5 ? .5 : .35;`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= rsAO; reflectedLight.indirectSpecular *= rsAO * rsAO;
        reflectedLight.directDiffuse *= mix(1., rsAO, .35);
        #if NUM_DIR_LIGHTS > 0
        if (rsFur > 0. && dot(vFlowV, vFlowV) > .01) { // Kajiya-Kay strand highlight (sun, shadowed like the diffuse term)
          vec3 T = normalize(vFlowV), L = directionalLights[0].direction, V = normalize(vViewPosition), H = normalize(L + V);
          float th = dot(T, H), kk = pow(sqrt(max(0., 1. - th * th)), 60.) * .5 + pow(sqrt(max(0., 1. - th * th)), 8.) * .12;
          vec3 irr = reflectedLight.directDiffuse / max(material.diffuseColor, vec3(.03)) * .3;
          reflectedLight.directSpecular += irr * kk * mix(vec3(1.), diffuseColor.rgb * 2., .5) * rsFur * (1. - material.roughness * .5);
        }
        #endif`);
  };
  m.customProgramCacheKey = () => 'rs_animal_body3';
  return m;
}
// see-through insect wings (vertex colour alpha)
// uv.y >= 2 marks a veined insect wing (u = along the span, v-2 = across the chord): procedural venation + thin-film iridescence
export function glassWingMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: .25, metalness: 0, envMapIntensity: .6 });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWuv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWuv = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vWuv;\n' + GLSL_NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rsVein = 0.;
        if (vWuv.y > 1.5) {
          vec2 w = vec2(vWuv.x, vWuv.y - 2.);
          float lv = w.y * 6.5 + sin(w.x * 7.) * .25;                       // longitudinal veins, gently curving
          float a = abs(fract(lv) - .5) * 2.; float lon = smoothstep(.86, .97, a) ;
          float cell = w.x * 32. + rs_n(vec2(floor(lv) * 3.1, w.x * 9.)) * 1.6; // offset cross-veins -> irregular cells
          float b = abs(fract(cell) - .5) * 2.; float crs = smoothstep(.9, .98, b) * .8;
          float cos_ = smoothstep(.1, .03, w.y) ;                          // thick costa on the leading edge
          rsVein = clamp(max(max(lon, crs), cos_), 0., 1.);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.06, .05, .04), rsVein * .85);
          diffuseColor.a = max(diffuseColor.a, rsVein * .75);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vWuv.y > 1.5) { float ndv = abs(dot(normalize(vViewPosition), normal)), f = 3. + ndv * 5.5;
          vec3 film = .5 + .5 * cos(6.2831 * (f * .35 + vec3(0., .33, .67)));        // thin-film interference colours
          totalEmissiveRadiance += film * (.05 + .25 * pow(1. - ndv, 2.)) * (1. - rsVein); diffuseColor.a += .12 * pow(1. - ndv, 2.); }`);
  };
  m.customProgramCacheKey = () => 'rs_glass_wing';
  return m;
}

// ---------------------------------------------------------------- builder
// Bones are kept in a flat or nested hierarchy; geometry is authored in the rest pose (all bone rotations identity).
export class Builder {
  constructor() { this.g = [this.newGroup(), this.newGroup()]; this.bones = []; this.bi = {}; }
  newGroup() { return { P: [], N: [], C: [], X: [], SI: [], SW: [], UV: [], T: [], I: [] }; }
  bone(name, parent, pivot) { this.bi[name] = this.bones.length; this.bones.push({ name, parent, pivot: pivot.slice() }); return name; }
  // add a part: verts = [{p:[3], c:[3] or [4], x:[3] aux, w:[[name,w],..] , uv?:[2]}], idx = triangle indices (local)
  // T (optional): fur/feather flow direction per vertex (rest space; zero = triplanar detail)
  addPart(P, C, X, W, idx, group = 0, UV = null, N = null, T = null) {
    const G = this.g[group], base = G.P.length / 3;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(idx);
    if (!N) { g.computeVertexNormals(); N = g.attributes.normal.array; }
    for (let i = 0; i < P.length; i++) { G.P.push(P[i]); G.N.push(N[i]); }
    const n = P.length / 3;
    for (let i = 0; i < n; i++) {
      const c = C[i]; G.C.push(c[0], c[1], c[2], c.length > 3 ? c[3] : 1);
      const x = X[i]; G.X.push(x[0], x[1], x[2], x[3] || 0);
      if (T) G.T.push(T[i * 3], T[i * 3 + 1], T[i * 3 + 2]); else G.T.push(0, 0, 0);
      const w = W[i]; const si = [0, 0, 0, 0], sw = [0, 0, 0, 0]; let tot = 0;
      for (let k = 0; k < Math.min(4, w.length); k++) { si[k] = this.bi[w[k][0]] ?? 0; sw[k] = w[k][1]; tot += w[k][1]; if (this.bi[w[k][0]] === undefined) console.warn('no bone', w[k][0]); }
      for (let k = 0; k < 4; k++) { G.SI.push(si[k]); G.SW.push(tot ? sw[k] / tot : (k ? 0 : 1)); }
      if (UV) G.UV.push(UV[i * 2], UV[i * 2 + 1]); else G.UV.push(0, 0);
    }
    for (const k of idx) G.I.push(k + base);
  }
  // grid helper: vfn(i,j) -> {p, c, x, w, uv?}; (nu+1)*(nv+1) vertices. outward(i,j,p) -> reference direction to orient faces.
  grid(nu, nv, vfn, { group = 0, outward = null, closeV = false } = {}) {
    const P = [], C = [], X = [], W = [], UV = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const v = vfn(i, j); P.push(v.p[0], v.p[1], v.p[2]); C.push(v.c); X.push(v.x); W.push(v.w); UV.push(v.uv ? v.uv[0] : 0, v.uv ? v.uv[1] : 0); }
    const idx = [], R = nv + 1;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * R + j, b = a + 1, c = a + R, d = c + 1; idx.push(a, b, c, b, d, c); }
    // orientation check at a central quad
    if (outward) {
      const i = nu >> 1, j = nv >> 1, a = i * R + j, b = a + 1, c = a + R;
      const pa = new V3(P[a * 3], P[a * 3 + 1], P[a * 3 + 2]), pb = new V3(P[b * 3], P[b * 3 + 1], P[b * 3 + 2]), pc = new V3(P[c * 3], P[c * 3 + 1], P[c * 3 + 2]);
      const n = pb.clone().sub(pa).cross(pc.clone().sub(pa));
      if (n.dot(outward(i, j, pa)) < 0) for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(idx); g.computeVertexNormals();
    const N = g.attributes.normal.array;
    if (closeV) for (let i = 0; i <= nu; i++) { const a = (i * R) * 3, b = (i * R + nv) * 3; for (let k = 0; k < 3; k++) { const m = (N[a + k] + N[b + k]) / 2; N[a + k] = N[b + k] = m; } }
    // collapsed ring ends (poles): average normals so tips are smooth
    this.addPart(P, C, X, W, idx, group, UV, N);
  }
  // build an instance: SkinnedMesh + bones. materials: [opaque, second]
  instance(mats) {
    if (!this.geo) this.geo = this.finish();
    const bones = this.bones.map(b => { const o = new THREE.Bone(); o.name = b.name; return o; });
    const map = {};
    this.bones.forEach((b, i) => { const o = bones[i]; map[b.name] = o;
      const pp = b.parent ? this.bones[this.bi[b.parent]].pivot : [0, 0, 0];
      o.position.set(b.pivot[0] - pp[0], b.pivot[1] - pp[1], b.pivot[2] - pp[2]); o.userData.rest = o.position.clone();
      if (b.parent) bones[this.bi[b.parent]].add(o); });
    const mesh = new THREE.SkinnedMesh(this.geo, this.geo.groups.length > 1 ? mats : mats[0]);
    this.bones.forEach((b, i) => { if (!b.parent) mesh.add(bones[i]); });
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(bones));
    mesh.boundingSphere = this.geo.boundingSphere.clone();
    for (const o of bones) o.matrixWorldAutoUpdate = true;
    return { mesh, b: map, list: bones };
  }
  finish() {
    if (this.sculpt) { // bake ambient occlusion from the sculpt field into the opaque group's colour alpha
      const G = this.g[0], S = this.sculpt;
      for (let i = 0, n = G.P.length / 3; i < n; i++) { const nl = Math.hypot(G.N[i * 3], G.N[i * 3 + 1], G.N[i * 3 + 2]) || 1;
        G.C[i * 4 + 3] = S.ao(G.P[i * 3], G.P[i * 3 + 1], G.P[i * 3 + 2], G.N[i * 3] / nl, G.N[i * 3 + 1] / nl, G.N[i * 3 + 2] / nl); }
    }
    const geo = new THREE.BufferGeometry();
    const all = this.newGroup(); const groups = [];
    for (let gi = 0; gi < 2; gi++) { const G = this.g[gi], base = all.P.length / 3, start = all.I.length;
      for (const k of ['P', 'N', 'C', 'X', 'SI', 'SW', 'UV', 'T']) for (const v of G[k]) all[k].push(v);
      for (const i of G.I) all.I.push(i + base);
      if (G.I.length) groups.push([start, G.I.length, gi]); }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(all.P, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(all.N, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(all.C, 4));
    geo.setAttribute('aux', new THREE.Float32BufferAttribute(all.X, 4));
    geo.setAttribute('flow', new THREE.Float32BufferAttribute(all.T, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(all.UV, 2));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(all.SI, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(all.SW, 4));
    geo.setIndex(all.P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(all.I, 1) : new THREE.Uint16BufferAttribute(all.I, 1));
    if (groups.length > 1) for (const [s, c, m] of groups) geo.addGroup(s, c, m);
    geo.computeBoundingSphere(); geo.boundingSphere.radius *= 1.6;
    return geo;
  }
}

// ---------------------------------------------------------------- parts
// Loft along a centre-line. path: array of [x,y,z] (Catmull-Rom) ; rad(t) -> [rx, ry] (rx sideways, ry up);
// color(t, a, p) where a = angle around (0 = +side, PI/2 = top) ; w(t, p) -> weights ; aux(t,a) or [r,n,k]
// side: reference sideways vector (default +x). sq: superellipse exponent (1 = ellipse).
const _cv = new V3(), _ct = new V3(), _cx = new V3(), _cy = new V3();
export function loft(B, o) {
  const pts = o.path.map(p => new V3(...p));
  const curve = pts.length === 2 ? new THREE.LineCurve3(pts[0], pts[1]) : new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const nu = o.nu || 24, nv = o.nv || 12, side = new V3(...(o.side || [1, 0, 0]));
  const aux = typeof o.aux === 'function' ? o.aux : () => (o.aux || [.8, 0, 0]);
  const frames = [];
  const e0 = o.dome ?? .06;
  for (let i = 0; i <= nu; i++) { const t = i / nu; const P = curve.getPointAt(t), T = curve.getTangentAt(t).normalize();
    const X = side.clone().addScaledVector(T, -side.dot(T)).normalize(); const Y = new V3().crossVectors(T, X).normalize();
    const r = o.rad(t).slice(); if (e0 > 0) { const m = Math.min(t, 1 - t) / e0; if (m < 1) { const k = Math.sqrt(Math.max(0, 1 - (1 - m) ** 2)); r[0] *= k; r[1] *= k; } }
    frames.push({ t, P, T, X, Y, r }); }
  // keep a = PI/2 on the upper side for lofts running backwards (tails, snakes)
  let upS = 0; for (const f of frames) if (Math.abs(f.T.y) < .9) upS += f.Y.y;
  if (upS < 0) for (const f of frames) { f.X.negate(); f.Y.negate(); }
  const ang = j => (o.a0 || 0) + j / nv * Math.PI * 2;
  B.grid(nu, nv, (i, j) => {
    const f = frames[i], a = ang(j), ca = Math.cos(a), sa = Math.sin(a), sq = o.sq || 1;
    const cx = Math.sign(ca) * Math.pow(Math.abs(ca), sq), cy = Math.sign(sa) * Math.pow(Math.abs(sa), sq);
    const ry = f.r[1] * (sa < 0 && f.r[3] !== undefined ? f.r[3] : 1);
    const p = [f.P.x + f.X.x * cx * f.r[0] + f.Y.x * (cy * ry + (f.r[2] || 0)), f.P.y + f.X.y * cx * f.r[0] + f.Y.y * (cy * ry + (f.r[2] || 0)), f.P.z + f.X.z * cx * f.r[0] + f.Y.z * (cy * ry + (f.r[2] || 0))];
    return { p, c: o.color(f.t, a % (Math.PI * 2), p), x: aux(f.t, a), w: typeof o.w === 'function' ? o.w(f.t, p) : o.w, uv: [f.t, j / nv] };
  }, { group: o.group || 0, closeV: true, outward: (i, j, p) => { const f = frames[i]; return p.clone().sub(f.P); } });
  return curve;
}
// ellipsoid at c with radii r, optional rotation (Euler [x,y,z]); color(dir) where dir is unit vector in local frame
export function blob(B, c, r, o) {
  const nu = o.nu || 10, nv = o.nv || 14, e = new THREE.Euler(...(o.rot || [0, 0, 0])), q = new Q().setFromEuler(e);
  const aux = typeof o.aux === 'function' ? o.aux : () => (o.aux || [.8, 0, 0]);
  B.grid(nu, nv, (i, j) => {
    const th = i / nu * Math.PI, ph = j / nv * Math.PI * 2;
    const d = new V3(Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)); // local: z = axis
    const p = new V3(d.x * r[0], d.y * r[1], d.z * r[2]).applyQuaternion(q).add(new V3(...c));
    return { p: [p.x, p.y, p.z], c: o.color(d), x: aux(d), w: typeof o.w === 'function' ? o.w(p) : o.w };
  }, { group: o.group || 0, closeV: true, outward: (i, j, p) => p.clone().sub(new V3(...c)) });
}
// double-sided thin sheet. fn(u,v) -> [x,y,z] mid-surface; up(u,v) -> normal-ish [x,y,z] (top side); thick(u,v);
// color(u,v,top) ; w(u,v)
export function sheet(B, o) {
  const nu = o.nu || 10, nv = o.nv || 6, aux = typeof o.aux === 'function' ? o.aux : () => (o.aux || [.7, 0, 0]);
  for (const top of [1, -1]) {
    B.grid(nu, nv, (i, j) => {
      const u = i / nu, v = j / nv, m = o.fn(u, v), n = o.up(u, v), th = (o.thick ? o.thick(u, v) : .001) * .5 * top;
      return { p: [m[0] + n[0] * th, m[1] + n[1] * th, m[2] + n[2] * th], c: o.color(u, v, top > 0), x: aux(u, v, top > 0), w: typeof o.w === 'function' ? o.w(u, v) : o.w, uv: o.uv ? o.uv(u, v, top > 0) : [u, v] };
    }, { group: o.group || 0, outward: (i, j) => { const n = o.up(i / nu, j / nv); return new V3(n[0] * top, n[1] * top, n[2] * top); } });
  }
}
// tapered tube between points (path) with constant colour/weights helpers
export function limb(B, path, r0, r1, color, w, o = {}) {
  const e = o.cap ?? .18;
  return loft(B, Object.assign({ nu: 8, nv: 8 }, o, { path, dome: 0,
    rad: t => { let r = lerp(r0, r1, t) * (o.bulge ? 1 + o.bulge * Math.sin(Math.min(1, t * 1.7) * Math.PI) * (1 - t * .5) : 1);
      const e1 = o.cap1 ?? e, m0 = o.open0 ? 1 : t / e, m1 = o.open1 ? 1 : (1 - t) / e1, m = Math.min(m0, m1); if (m < 1) r *= Math.sqrt(Math.max(0, 1 - (1 - m) ** 2)) * .9 + .1;
      return [r, r * (o.flat || 1)]; },
    color: typeof color === 'function' ? color : () => color, w: typeof w === 'function' ? w : () => w }));
}
// 1-D Catmull-Rom through rows [t, v0, v1, ...] -> array of values at t
export function curve1(rows) {
  const n = rows[0].length - 1, out = new Array(n);
  return t => {
    let i = 0; while (i < rows.length - 2 && rows[i + 1][0] < t) i++;
    const p0 = rows[Math.max(0, i - 1)], p1 = rows[i], p2 = rows[i + 1], p3 = rows[Math.min(rows.length - 1, i + 2)];
    const u = clamp((t - p1[0]) / ((p2[0] - p1[0]) || 1), 0, 1), u2 = u * u, u3 = u2 * u, h = p2[0] - p1[0];
    for (let k = 1; k <= n; k++) {
      const m1 = (p2[k] - p0[k]) / ((p2[0] - p0[0]) || 1) * h, m2 = (p3[k] - p1[k]) / ((p3[0] - p1[0]) || 1) * h;
      out[k - 1] = (2 * u3 - 3 * u2 + 1) * p1[k] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2[k] + (u3 - u2) * m2;
    }
    return out.slice();
  };
}
// weight helpers: blend between bones a,b across t in [t0,t1]
export function wBlend(a, b, t, t0, t1) { const k = smooth((t - t0) / (t1 - t0)); return k <= 0 ? [[a, 1]] : k >= 1 ? [[b, 1]] : [[a, 1 - k], [b, k]]; }
export function wChain(names, stops, t) { // stops: t positions of each bone joint (names[i] from stops[i])
  for (let i = 0; i < names.length - 1; i++) { if (t < stops[i + 1] - .04) return wBlend(names[i], names[i + 1], t, stops[i + 1] - .04, stops[i + 1] + .04); if (t < stops[i + 1] + .04) return wBlend(names[i], names[i + 1], t, stops[i + 1] - .04, stops[i + 1] + .04); }
  return [[names[names.length - 1], 1]];
}

// ---------------------------------------------------------------- rig helpers
// mirror a rotation for the right side (reflection through the x = 0 plane)
export function mirrorQ(q, out) { return out.set(q.x, -q.y, -q.z, q.w); }
const _e = new THREE.Euler(), _m4 = new THREE.Matrix4(), _xa = new V3(), _ya = new V3(), _za = new V3();
export function qEuler(q, x, y, z, order = 'XYZ') { _e.set(x, y, z, order); return q.setFromEuler(_e); }
// set a bone (whose rest segment points along restDir, e.g. -Y) so it points from A to B with its bend axis ~ `side`
export function aimBone(bone, A, Bp, side, restDown = true) {
  _ya.subVectors(A, Bp).normalize(); // bone +Y points back up the segment (rest segment goes along -Y)
  if (!restDown) _ya.negate();
  _xa.copy(side).addScaledVector(_ya, -side.dot(_ya)).normalize();
  _za.crossVectors(_xa, _ya);
  _m4.makeBasis(_xa, _ya, _za); bone.quaternion.setFromRotationMatrix(_m4);
  bone.position.copy(A);
}
// 2-bone IK: hip H, target T, lengths a, b, pole direction (unit, the way the middle joint should bend). writes knee K.
export function ik2(H, T, a, b, pole, K) {
  _cv.subVectors(T, H); let d = _cv.length(); const dmax = (a + b) * .999, dmin = Math.abs(a - b) + 1e-4;
  if (d > dmax) { _cv.multiplyScalar(dmax / d); T.copy(H).add(_cv); d = dmax; } else if (d < dmin) { _cv.multiplyScalar(dmin / Math.max(d, 1e-6)); T.copy(H).add(_cv); d = dmin; }
  const dir = _ct.copy(_cv).divideScalar(d);
  const ca = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
  const pp = _cx.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  K.copy(H).addScaledVector(dir, ca * a).addScaledVector(pp, sa * a);
  return K;
}

// ---------------------------------------------------------------- sculpt: smooth-blended signed-distance primitives -> mesh
// Organic bodies without seams or capsule joints: round cones (elliptical cross-sections allowed) and ellipsoids are
// smooth-unioned / smooth-subtracted in authoring order, polygonised with surface nets (vertices projected onto the
// surface, normals from the field gradient: no faceting), and skinned with bone weights blended by each primitive's
// field influence, so legs, necks and tails grow out of the body and bend without creases. The field also bakes AO.
// mesh density follows the quality setting (cell size multiplier)
let SCULPT_RES = 1;
export function setSculptQuality(q) { SCULPT_RES = { low: 1.55, medium: 1.25, high: 1, ultra: .85 }[q] || 1; }
const smin = (a, b, k) => { if (k <= 0) return a < b ? a : b; const h = Math.max(k - Math.abs(a - b), 0) / k; return (a < b ? a : b) - h * h * k * .25; };
export class Sculpt {
  constructor(o = {}) { this.prims = []; this.cell = (o.cell || .01) * SCULPT_RES; this.disp = o.disp || null; this.dispAmp = o.dispAmp || 0; this.aoScale = o.aoScale || this.cell * 4; }
  _add(p, o) {
    Object.assign(p, { k: o.k ?? this.cell * 1.5, sub: !!o.sub, part: o.part || 'body', w: o.w || null, wk: o.wk, aux: o.aux || null, t0: o.t0 ?? 0, t1: o.t1 ?? 1,
      flowSign: o.flip ? -1 : 1, flowV: o.flow ? new V3(...o.flow).normalize() : null, col: o.col || null, shapeOnly: !!o.shapeOnly, id: this.prims.length });
    this.prims.push(p); return p;
  }
  // round cone a -> b, radii ra -> rb; o.sx / o.sy scale the cross-section sideways / up (ellipse); o.up reference up
  rc(a, b, ra, rb, o = {}) {
    const A = new V3(...a), Bv = new V3(...b), ax = Bv.clone().sub(A); const L = Math.max(ax.length(), 1e-5); ax.divideScalar(L);
    const upRef = new V3(...(o.up || [0, 1, 0])); if (Math.abs(upRef.dot(ax)) > .97) upRef.set(0, 0, ax.y > 0 ? -1 : 1);
    const side = new V3().crossVectors(upRef, ax).normalize(), up = new V3().crossVectors(ax, side).normalize();
    const sx = o.sx || 1, sy = o.sy || 1; let r1 = ra, r2 = rb; if (Math.abs(r1 - r2) > L * .97) r2 = r1 - Math.sign(r1 - r2) * L * .97;
    const m = Math.max(r1, r2) * Math.max(sx, sy);
    const bmin = [Math.min(A.x, Bv.x) - m, Math.min(A.y, Bv.y) - m, Math.min(A.z, Bv.z) - m], bmax = [Math.max(A.x, Bv.x) + m, Math.max(A.y, Bv.y) + m, Math.max(A.z, Bv.z) + m];
    const bb = (r1 - r2) / L;
    return this._add({ type: 0, A, ax, side, up, L, r1, r2, isx: 1 / sx, isy: 1 / sy, sc: Math.min(sx, sy), cb: bb, ca: Math.sqrt(1 - bb * bb), bmin, bmax }, o);
  }
  // ellipsoid at c, radii r, o.rot Euler [x,y,z]
  el(c, r, o = {}) {
    const q = new Q().setFromEuler(new THREE.Euler(...(o.rot || [0, 0, 0]))), m = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q));
    const e = m.elements, R = Math.max(...r);
    return this._add({ type: 1, C: new V3(...c), r: r.slice(), e, bmin: [c[0] - R, c[1] - R, c[2] - R], bmax: [c[0] + R, c[1] + R, c[2] + R] }, o);
  }
  // half-space: everything on the -n side of the plane dot(n, p) = o (use with sub: true to slice a flat face)
  plane(n, o, opt = {}) { const N = new V3(...n).normalize(); return this._add({ type: 2, N, o, bmin: [-1e3, -1e3, -1e3], bmax: [1e3, 1e3, 1e3] }, opt); }
  // smooth chain through pts [[x,y,z, r, sy?, sx?], ...] (Catmull-Rom, n round cones per span); t runs 0..1 along it
  chain(pts, o = {}) {
    const n = o.n || 3, N = pts.length, out = [], get = i => pts[Math.max(0, Math.min(N - 1, i))];
    const cr = (i, u, k) => { const p0 = get(i - 1)[k] ?? 1, p1 = get(i)[k] ?? 1, p2 = get(i + 1)[k] ?? 1, p3 = get(i + 2)[k] ?? 1, u2 = u * u, u3 = u2 * u;
      return .5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3); };
    for (let i = 0; i < N - 1; i++) for (let j = 0; j < n; j++) out.push([0, 1, 2, 3, 4, 5].map(k => cr(i, j / n, k)));
    out.push([0, 1, 2, 3, 4, 5].map(k => get(N - 1)[k] ?? 1));
    let tot = 0; const len = [0]; for (let i = 1; i < out.length; i++) { tot += Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1], out[i][2] - out[i - 1][2]); len.push(tot); }
    const ps = [];
    for (let i = 0; i < out.length - 1; i++) { const a = out[i], b = out[i + 1];
      ps.push(this.rc(a.slice(0, 3), b.slice(0, 3), a[3], b[3], Object.assign({}, o, { sy: (a[4] + b[4]) / 2, sx: (a[5] + b[5]) / 2, t0: len[i] / tot, t1: len[i + 1] / tot }))); }
    return ps;
  }
  // all primitives packed into one Float64Array (stride 24) so the hot field loop is monomorphic and allocation-free
  pack() {
    const P = this.prims, K = new Float64Array(P.length * 24);
    P.forEach((p, i) => { const o = i * 24; K[o] = p.type; K[o + 1] = p.k; K[o + 2] = p.sub ? 1 : 0;
      if (p.type === 0) { K.set([p.A.x, p.A.y, p.A.z, p.ax.x, p.ax.y, p.ax.z, p.side.x, p.side.y, p.side.z, p.up.x, p.up.y, p.up.z, p.L, p.r1, p.r2, p.isx, p.isy, p.sc, p.cb, p.ca], o + 3); }
      else if (p.type === 1) { K.set([p.C.x, p.C.y, p.C.z, ...p.e, 1 / p.r[0], 1 / p.r[1], 1 / p.r[2], Math.min(...p.r)], o + 3); }
      else K.set([p.N.x, p.N.y, p.N.z, p.o], o + 3); });
    this.K = K; this.np = P.length; return K;
  }
  distI(i, x, y, z) {
    const K = this.K, o = i * 24, t = K[o];
    if (t === 0) {
      const vx = x - K[o + 3], vy = y - K[o + 4], vz = z - K[o + 5];
      const h = vx * K[o + 6] + vy * K[o + 7] + vz * K[o + 8], px = (vx * K[o + 9] + vy * K[o + 10] + vz * K[o + 11]) * K[o + 18], py = (vx * K[o + 12] + vy * K[o + 13] + vz * K[o + 14]) * K[o + 19];
      const r = Math.sqrt(px * px + py * py), L = K[o + 15], ca = K[o + 22], cb = K[o + 21], k = -cb * r + ca * h;
      let d; if (k < 0) d = Math.sqrt(r * r + h * h) - K[o + 16]; else if (k > ca * L) d = Math.sqrt(r * r + (h - L) * (h - L)) - K[o + 17]; else d = r * ca + h * cb - K[o + 16];
      return d * K[o + 20];
    }
    if (t === 2) return x * K[o + 3] + y * K[o + 4] + z * K[o + 5] - K[o + 6];
    const dx = x - K[o + 3], dy = y - K[o + 4], dz = z - K[o + 5];
    const lx = (K[o + 6] * dx + K[o + 7] * dy + K[o + 8] * dz) * K[o + 15], ly = (K[o + 9] * dx + K[o + 10] * dy + K[o + 11] * dz) * K[o + 16], lz = (K[o + 12] * dx + K[o + 13] * dy + K[o + 14] * dz) * K[o + 17];
    const k0 = Math.sqrt(lx * lx + ly * ly + lz * lz), m0 = lx * K[o + 15], m1 = ly * K[o + 16], m2 = lz * K[o + 17], k1 = Math.sqrt(m0 * m0 + m1 * m1 + m2 * m2);
    return k1 < 1e-9 ? -K[o + 21] : k0 * (k0 - 1) / k1;
  }
  dist(p, x, y, z) { if (!this.K || this.np !== this.prims.length) this.pack(); return this.distI(p.id, x, y, z); }
  // [t along the primitive (chain-global), angle around (PI/2 = up)]
  param(p, x, y, z) {
    if (p.type === 2) return [0, 0];
    if (p.type === 0) { const vx = x - p.A.x, vy = y - p.A.y, vz = z - p.A.z;
      const h = clamp((vx * p.ax.x + vy * p.ax.y + vz * p.ax.z) / p.L, 0, 1), px = vx * p.side.x + vy * p.side.y + vz * p.side.z, py = vx * p.up.x + vy * p.up.y + vz * p.up.z;
      return [p.t0 + (p.t1 - p.t0) * h, Math.atan2(py, px)]; }
    const e = p.e, dx = x - p.C.x, dy = y - p.C.y, dz = z - p.C.z;
    const lx = (e[0] * dx + e[1] * dy + e[2] * dz) / p.r[0], ly = (e[3] * dx + e[4] * dy + e[5] * dz) / p.r[1], lz = (e[6] * dx + e[7] * dy + e[8] * dz) / p.r[2];
    return [clamp(lz * .5 + .5, 0, 1), Math.atan2(ly, lx)];
  }
  field(x, y, z, list) {
    let d = 1e9; const K = this.K;
    for (let i = 0, n = list.length; i < n; i++) { const j = list[i], di = this.distI(j, x, y, z), k = K[j * 24 + 1];
      if (K[j * 24 + 2] > 0) { const a = -d, h = k > 0 ? Math.max(k - Math.abs(a - di), 0) / k : 0; d = -((a < di ? a : di) - h * h * k * .25); }
      else { const h = k > 0 ? Math.max(k - Math.abs(d - di), 0) / k : 0; d = (d < di ? d : di) - h * h * k * .25; } }
    return this.disp && d < this.dispAmp * 3 + this.cell * 2 ? d + this.disp(x, y, z) : d;
  }
  near(x, y, z, r) { // indices of primitives whose bbox is within r of the point
    const out = []; for (const p of this.prims) { const dx = Math.max(p.bmin[0] - x, 0, x - p.bmax[0]), dy = Math.max(p.bmin[1] - y, 0, y - p.bmax[1]), dz = Math.max(p.bmin[2] - z, 0, z - p.bmax[2]);
      if (dx * dx + dy * dy + dz * dz < r * r) out.push(p.id); } return out;
  }
  fieldAt(x, y, z) { return this.field(x, y, z, this.near(x, y, z, this.maxK() * 2 + .02)); }
  maxK() { if (this._mk === undefined) { this._mk = 0; for (const p of this.prims) this._mk = Math.max(this._mk, p.k); } return this._mk; }
  gridAt(x, y, z) { // trilinear lookup in the polygonisation grid (unevaluated space reads as far outside)
    const G = this.grid; if (!G) return 1e9; const fx = (x - G.lo[0]) / G.c, fy = (y - G.lo[1]) / G.c, fz = (z - G.lo[2]) / G.c;
    if (fx < 0 || fy < 0 || fz < 0 || fx >= G.nx - 1 || fy >= G.ny - 1 || fz >= G.nz - 1) return 1e9;
    const i = fx | 0, j = fy | 0, k = fz | 0, u = fx - i, v = fy - j, w = fz - k, NXY = G.nx * G.ny, b = i + j * G.nx + k * NXY, V = G.V;
    const cl = q => q > 1 ? 1 : q < -1 ? -1 : q;
    const a00 = cl(V[b]) * (1 - u) + cl(V[b + 1]) * u, a10 = cl(V[b + G.nx]) * (1 - u) + cl(V[b + G.nx + 1]) * u, a01 = cl(V[b + NXY]) * (1 - u) + cl(V[b + NXY + 1]) * u, a11 = cl(V[b + NXY + G.nx]) * (1 - u) + cl(V[b + NXY + G.nx + 1]) * u;
    return (a00 * (1 - v) + a10 * v) * (1 - w) + (a01 * (1 - v) + a11 * v) * w;
  }
  ao(x, y, z, nx, ny, nz) {
    const s = this.aoScale; let occ = 0; const H = [.6, 1.3, 2.4, 4], Wt = [.32, .3, .23, .15];
    for (let i = 0; i < 4; i++) { const h = s * H[i]; const f = this.gridAt(x + nx * h, y + ny * h, z + nz * h); occ += Math.max(0, h - Math.max(f, -h)) / h * Wt[i]; }
    return clamp(1 - occ * 1.25, .18, 1) * (.86 + .14 * smooth((ny + 1) / 1.6));
  }
  // polygonise into the Builder. o.col(part, t, up, side, p, n) -> rgb ; o.aux(part, t) -> aux ; o.weights default bone
  mesh(B, o) {
    const T0 = performance.now(); this.pack(); const c = this.cell, P = this.prims, U = P.filter(p => !p.sub);
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const p of U) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p.bmin[k]); hi[k] = Math.max(hi[k], p.bmax[k]); }
    const mg = c * 2 + this.dispAmp; for (let k = 0; k < 3; k++) { lo[k] -= mg; hi[k] += mg; }
    const BS = 4, nb = [0, 1, 2].map(k => Math.ceil((hi[k] - lo[k]) / c / 8) * 2), n = nb.map(v => v * BS + 1);
    const nx = n[0], ny = n[1], nz = n[2], NXY = nx * ny;
    const V = new Float32Array(nx * ny * nz).fill(1e9), done = new Uint8Array(nx * ny * nz), blk = new Array(nb[0] * nb[1] * nb[2]).fill(null);
    const all = P.map(p => p.id), hd8 = Math.sqrt(3) * 8 * c * .5, hd4 = hd8 / 2;
    const relevant = (list, cx, cy, cz, m) => { // field at the centre + the primitives that can matter inside the block
      const fc = this.field(cx, cy, cz, list), out = [];
      for (let j = 0; j < list.length; j++) { const i = list[j], dd = this.distI(i, cx, cy, cz) - m, kk = this.K[i * 24 + 1] + c; if (this.K[i * 24 + 2] > 0 ? dd < kk : dd < fc + m + kk) out.push(i); }
      return [fc, out]; };
    for (let bk = 0; bk < nb[2]; bk += 2) for (let bj = 0; bj < nb[1]; bj += 2) for (let bi = 0; bi < nb[0]; bi += 2) {
      const m8 = hd8 * 1.12 + this.dispAmp;
      const [fc8, list8] = relevant(all, lo[0] + (bi + 1) * BS * c, lo[1] + (bj + 1) * BS * c, lo[2] + (bk + 1) * BS * c, m8);
      if (fc8 > m8) continue;
      const sub8 = list8.some(i => P[i].sub); if (fc8 < -m8 && !sub8) continue; // deep inside (corners stay +1e9 only where never touched by a surface block: fill below)
      for (let sk = bk; sk < bk + 2; sk++) for (let sj = bj; sj < bj + 2; sj++) for (let si = bi; si < bi + 2; si++) {
        const m4 = hd4 * 1.12 + this.dispAmp;
        const [fc, list] = relevant(list8, lo[0] + (si + .5) * BS * c, lo[1] + (sj + .5) * BS * c, lo[2] + (sk + .5) * BS * c, m4);
        if (fc > m4) continue;
        const inside = fc < -m4 && !list.some(i => P[i].sub);
        if (!inside) blk[(sk * nb[1] + sj) * nb[0] + si] = list;
        for (let k = 0; k <= BS; k++) for (let j = 0; j <= BS; j++) for (let i = 0; i <= BS; i++) {
          const gi = si * BS + i, gj = sj * BS + j, gk = sk * BS + k, gx = gi + gj * nx + gk * NXY;
          if (done[gx] === 2) continue;
          if (inside) { if (!done[gx]) { V[gx] = -1e9; done[gx] = 1; } continue; }
          V[gx] = this.field(lo[0] + gi * c, lo[1] + gj * c, lo[2] + gk * c, list); done[gx] = 2;
        }
      }
    }
    const T1 = performance.now();
    // surface nets: one vertex per sign-changing cell
    const cellV = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1), CX = nx - 1, CXY = (nx - 1) * (ny - 1);
    const pos = [], vcell = [], vlist = [];
    const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const cv = new Float64Array(8);
    for (let bk = 0; bk < nb[2]; bk++) for (let bj = 0; bj < nb[1]; bj++) for (let bi = 0; bi < nb[0]; bi++) {
      const list = blk[(bk * nb[1] + bj) * nb[0] + bi]; if (!list) continue;
      for (let k = 0; k < BS; k++) for (let j = 0; j < BS; j++) for (let i = 0; i < BS; i++) {
        const gi = bi * BS + i, gj = bj * BS + j, gk = bk * BS + k, base = gi + gj * nx + gk * NXY;
        let mask = 0;
        for (let q = 0; q < 8; q++) { cv[q] = V[base + (q & 1) + ((q >> 1) & 1) * nx + ((q >> 2) & 1) * NXY]; if (cv[q] < 0) mask |= 1 << q; }
        if (mask === 0 || mask === 255) continue;
        let sx = 0, sy = 0, sz = 0, cnt = 0;
        for (const [a, b] of E) { const va = cv[a], vb = cv[b]; if ((va < 0) === (vb < 0)) continue; const t = clamp(va / (va - vb), 0, 1);
          sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t; cnt++; }
        cellV[gi + gj * CX + gk * CXY] = pos.length / 3;
        pos.push(lo[0] + (gi + sx / cnt) * c, lo[1] + (gj + sy / cnt) * c, lo[2] + (gk + sz / cnt) * c); vlist.push(list); vcell.push(gi, gj, gk);
      }
    }
    const T2 = performance.now(); const nv = pos.length / 3, N = new Float32Array(nv * 3), e = c * .35;
    const grad = (x, y, z, list, out) => { // tetrahedral 4-tap gradient; returns the field estimate at the centre
      const a = this.field(x + e, y - e, z - e, list), b = this.field(x - e, y - e, z + e, list), cc = this.field(x - e, y + e, z - e, list), d = this.field(x + e, y + e, z + e, list);
      out[0] = (a - b - cc + d) * .5; out[1] = (-a - b + cc + d) * .5; out[2] = (-a + b - cc + d) * .5; return (a + b + cc + d) * .25; };
    const g = [0, 0, 0];
    for (let v = 0; v < nv; v++) { // project onto the surface (1 bounded Newton step); its gradient is the normal
      let x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2]; const list = vlist[v];
      const f = grad(x, y, z, list, g); const g2 = g[0] * g[0] + g[1] * g[1] + g[2] * g[2], gl = Math.sqrt(g2) || 1;
      if (g2 > 1e-12) { let st = f / (gl / (2 * e)); st = clamp(st, -c * .9, c * .9); x -= g[0] / gl * st; y -= g[1] / gl * st; z -= g[2] / gl * st; }
      pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
      N[v * 3] = g[0] / gl; N[v * 3 + 1] = g[1] / gl; N[v * 3 + 2] = g[2] / gl;
    }
    const T3 = performance.now();
    // faces
    const idx = [];
    const quad = (a, b, cc, d) => { if (a < 0 || b < 0 || cc < 0 || d < 0) return;
      const tri = (p, q, r) => { // orient by the vertex normals
        const ax = pos[q * 3] - pos[p * 3], ay = pos[q * 3 + 1] - pos[p * 3 + 1], az = pos[q * 3 + 2] - pos[p * 3 + 2], bx = pos[r * 3] - pos[p * 3], by = pos[r * 3 + 1] - pos[p * 3 + 1], bz = pos[r * 3 + 2] - pos[p * 3 + 2];
        const fx = ay * bz - az * by, fy = az * bx - ax * bz, fz = ax * by - ay * bx;
        const s = fx * (N[p * 3] + N[q * 3] + N[r * 3]) + fy * (N[p * 3 + 1] + N[q * 3 + 1] + N[r * 3 + 1]) + fz * (N[p * 3 + 2] + N[q * 3 + 2] + N[r * 3 + 2]);
        if (s >= 0) idx.push(p, q, r); else idx.push(p, r, q); };
      const d1 = (pos[a * 3] - pos[cc * 3]) ** 2 + (pos[a * 3 + 1] - pos[cc * 3 + 1]) ** 2 + (pos[a * 3 + 2] - pos[cc * 3 + 2]) ** 2, d2 = (pos[b * 3] - pos[d * 3]) ** 2 + (pos[b * 3 + 1] - pos[d * 3 + 1]) ** 2 + (pos[b * 3 + 2] - pos[d * 3 + 2]) ** 2;
      if (d1 < d2) { tri(a, b, cc); tri(a, cc, d); } else { tri(a, b, d); tri(b, cc, d); } };
    const cid = (i, j, k) => (i < 0 || j < 0 || k < 0 || i >= CX || j >= ny - 1 || k >= nz - 1) ? -1 : cellV[i + j * CX + k * CXY];
    for (let v = 0; v < nv; v++) {
      const i = vcell[v * 3], j = vcell[v * 3 + 1], k = vcell[v * 3 + 2], base = i + j * nx + k * NXY, s0 = V[base] < 0;
      if (s0 !== (V[base + 1] < 0)) quad(cid(i, j, k), cid(i, j - 1, k), cid(i, j - 1, k - 1), cid(i, j, k - 1));
      if (s0 !== (V[base + nx] < 0)) quad(cid(i, j, k), cid(i - 1, j, k), cid(i - 1, j, k - 1), cid(i, j, k - 1));
      if (s0 !== (V[base + NXY] < 0)) quad(cid(i, j, k), cid(i - 1, j, k), cid(i - 1, j - 1, k), cid(i, j - 1, k));
    }
    // per-vertex skin weights, colour, aux, flow from the primitives' field influence
    const C = [], X = [], W = [], T = new Float32Array(nv * 3), fl = new V3(), nn = new V3();
    const dl = new Float64Array(P.length);
    for (let v = 0; v < nv; v++) {
      const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2], list = vlist[v]; nn.set(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]);
      let dmin = 1e9, best = -1;
      for (const i of list) { const p = P[i]; if (p.sub || p.shapeOnly) continue; dl[i] = this.dist(p, x, y, z); if (dl[i] < dmin) { dmin = dl[i]; best = i; } }
      const pp = [x, y, z], wn = [], wv = []; let cr = 0, cg = 0, cb = 0, ct = 0; fl.set(0, 0, 0);
      for (const i of list) { const p = P[i]; if (p.sub || p.shapeOnly) continue;
        const wk = p.wk ?? Math.max(p.k * 1.2, c * 3), q = 1 - (dl[i] - dmin) / wk; if (q <= 0) continue; const inf = q * q;
        const [t, a] = this.param(p, x, y, z);
        const ws = typeof p.w === 'function' ? p.w(t) : (p.w || o.w || [['body', 1]]);
        for (const [bn, bw] of ws) { const j = wn.indexOf(bn); if (j < 0) { wn.push(bn); wv.push(bw * inf); } else wv[j] += bw * inf; }
        const ci = inf * inf;
        if (ci > .004 || i === best) { const col3 = p.col ? p.col(t, Math.sin(a), Math.cos(a), pp, nn) : o.col(p.part, t, Math.sin(a), Math.cos(a), pp, nn);
          cr += col3[0] * ci; cg += col3[1] * ci; cb += col3[2] * ci; ct += ci; }
        if (p.flowV) fl.addScaledVector(p.flowV, inf); else if (p.type === 0) fl.addScaledVector(p.ax, inf * p.flowSign); else fl.z -= inf;
      }
      C.push([cr / ct, cg / ct, cb / ct]);
      const pb = P[best], tb = this.param(pb, x, y, z)[0];
      X.push(pb.aux ? (typeof pb.aux === 'function' ? pb.aux(tb) : pb.aux) : o.aux(pb.part, tb));
      W.push(wn.map((bn, j) => [bn, wv[j]]).sort((a, b) => b[1] - a[1]).slice(0, 4));
      fl.addScaledVector(nn, -fl.dot(nn)); if (fl.lengthSq() > 1e-8) fl.normalize();
      T[v * 3] = fl.x; T[v * 3 + 1] = fl.y; T[v * 3 + 2] = fl.z;
    }
    const T4 = performance.now(); B.addPart(pos, C, X, W, idx, 0, null, N, T);
    this.grid = { V, lo, nx, ny, nz, c };
    B.sculpt = this; this.timing = [T1 - T0, T2 - T1, T3 - T2, T4 - T3, performance.now() - T4, nx * ny * nz];
    return { verts: nv, tris: idx.length / 3 };
  }
}
// eyeball (wet, with iris / pupil and a sky catchlight) + an upper eyelid on its own bone (blinks: rotate about meta axis)
// o: c (left eye centre, mirrored for the right), r, dir (outward look direction of the left eye), bone, iris, pupil, sclera,
//    irisR (fraction of the visible cap), pupilR, pupilShape ('round' | 'hbar' | 'vslit'), lid (colour) , lidBone prefix
export function eyes(B, o) {
  const out = [];
  for (const s of [1, -1]) {
    const L = s > 0 ? 'L' : 'R', c = [o.c[0] * s, o.c[1], o.c[2]], d = new V3(o.dir[0] * s, o.dir[1], o.dir[2]).normalize();
    const zA = d, xA = new V3(0, 1, 0).cross(zA).normalize(), yA = new V3().crossVectors(zA, xA); // eye frame: z out, y up
    const M = new THREE.Matrix4().makeBasis(xA, yA, zA), q = new Q().setFromRotationMatrix(M), eu = new THREE.Euler().setFromQuaternion(q);
    const iris = col(o.iris), irisD = mix3(iris, [0, 0, 0], .55), pupil = col(o.pupil ?? 0x050403), scl = col(o.sclera ?? 0x2a1c14), ir = o.irisR ?? .62, pr = o.pupilR ?? .38;
    blob(B, c, [o.r, o.r, o.r * 1.04], { nu: 12, nv: 16, rot: [eu.x, eu.y, eu.z], aux: [.04, 0, 0, 1], w: [[o.bone || 'head', 1]],
      color: dd => { const rr = Math.hypot(dd.x, dd.y), front = dd.z > 0; if (!front || rr > ir) return scl; const u = rr / ir;
        let pu; if (o.pupilShape === 'hbar') pu = Math.abs(dd.y) / ir < pr * .45 && Math.abs(dd.x) / ir < pr * 1.5; else if (o.pupilShape === 'vslit') pu = Math.abs(dd.x) / ir < pr * .3 && Math.abs(dd.y) / ir < pr * 1.4; else pu = u < pr;
        if (pu) return pupil; const ring = u > .86 ? .7 : 0, fib = vnoise(Math.atan2(dd.y, dd.x) * 9, u * 3) * .5;
        return mix3(mix3(iris, irisD, fib * .6 + (1 - u) * .2), [0, 0, 0], ring); } });
    if (o.lid !== undefined) {
      const lb = 'lid' + L; B.bone(lb, o.bone || 'head', c); const lc = col(o.lid), rim = col(o.lidRim ?? 0x1a1410), R = o.r * 1.1;
      // upper lid: a spherical band over the top of the eye; rest = open (lower edge at elevation o.open)
      const open = o.open ?? .62;
      sheet(B, { nu: 10, nv: 6, fn: (u, v) => { const az = (u - .5) * 2.6, el = lerp(open, 1.5, v); const lx = Math.cos(el) * Math.sin(az) * R, ly = Math.sin(el) * R, lz = Math.cos(el) * Math.cos(az) * R;
          return [c[0] + xA.x * lx + yA.x * ly + zA.x * lz, c[1] + xA.y * lx + yA.y * ly + zA.y * lz, c[2] + xA.z * lx + yA.z * ly + zA.z * lz]; },
        up: (u, v) => { const az = (u - .5) * 2.6, el = lerp(open, 1.5, v); const lx = Math.cos(el) * Math.sin(az), ly = Math.sin(el), lz = Math.cos(el) * Math.cos(az);
          return [xA.x * lx + yA.x * ly + zA.x * lz, xA.y * lx + yA.y * ly + zA.y * lz, xA.z * lx + yA.z * ly + zA.z * lz]; },
        thick: () => o.r * .12, color: (u, v) => v < .14 ? rim : lc, aux: o.lidAux || [.6, .2, 30000 + 400], w: [[lb, 1]] });
      out.push({ bone: lb, axis: xA.toArray(), close: open + .4 });
    }
  }
  return out;
}
