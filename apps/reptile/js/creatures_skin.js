// Reptile-Seek creature skin: species-specific procedural scale tiles (normal + height in one RGBA DataTexture),
// the skin shader (pattern colours authored in sRGB, converted with pow 2.2), fake subsurface translucency, and eyes.
import * as THREE from 'three';
import { GLSL_NOISE } from './tex.js';

function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// ---------------------------------------------------------------- scale tiles
// Every tile is periodic. Height field H (0..1) -> RGBA: rgb = tangent-space normal, a = height (used for cavity
// darkening, dust on scale tops and roughness).
const W = 256;
function voronoiField(N, seed, jitter, fn, ptsExtra) {
  const r = rng(seed), pts = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const off = (j % 2) * .5;
    pts.push([(i + off + .5 + (r() - .5) * jitter) / N, (j + .5 + (r() - .5) * jitter) / N, r(), .8 + r() * .4]);
  }
  const H = new Float32Array(W * W);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const u = (x + .5) / W, v = (y + .5) / W, ci = Math.floor(u * N), cj = Math.floor(v * N);
    let d1 = 9, d2 = 9, c = null, cdx = 0, cdy = 0;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      const p = pts[((cj + dj + N) % N) * N + ((ci + di + N) % N)];
      let dx = u - p[0], dy = v - p[1]; dx -= Math.round(dx); dy -= Math.round(dy);
      const d = Math.hypot(dx, dy) / p[3];
      if (d < d1) { d2 = d1; d1 = d; c = p; cdx = dx; cdy = dy; } else if (d < d2) d2 = d;
    }
    H[y * W + x] = fn(d1 * N, (d2 - d1) * N, c, cdx * N, cdy * N, u, v);
  }
  return H;
}
function addDomes(H, N, seed, rad, amp, dens) { // sparse big tubercles/beads layered on top (max blend)
  const r = rng(seed);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (r() > dens) continue;
    const cx = (i + .5 + (r() - .5) * .8) / N, cy = (j + .5 + (r() - .5) * .8) / N, rr = rad * (.75 + r() * .5) / N;
    const R = Math.ceil(rr * W) + 1, px = Math.floor(cx * W), py = Math.floor(cy * W);
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const d = Math.hypot(x, y) / (rr * W); if (d >= 1) continue;
      const k = ((py + y + W) % W) * W + ((px + x + W) % W);
      const h = amp * Math.pow(1 - d * d, .6);
      H[k] = Math.max(H[k], h + .05 * (1 - d));
    }
  }
}
function smoothField(H, it) {
  const T = new Float32Array(W * W);
  for (let n = 0; n < it; n++) {
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const xl = (x - 1 + W) % W, xr = (x + 1) % W, yu = (y - 1 + W) % W, yd = (y + 1) % W;
      T[y * W + x] = (H[y * W + x] * 4 + H[y * W + xl] + H[y * W + xr] + H[yu * W + x] + H[yd * W + x]) / 8;
    }
    H.set(T);
  }
}
function toTex(H, strength) {
  const d = new Uint8Array(W * W * 4);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const xl = H[y * W + ((x - 1 + W) % W)], xr = H[y * W + ((x + 1) % W)], yu = H[((y - 1 + W) % W) * W + x], yd = H[((y + 1) % W) * W + x];
    let nx = (xl - xr) * strength, ny = (yu - yd) * strength, nz = 1; const l = Math.hypot(nx, ny, nz);
    const i = (y * W + x) * 4;
    d[i] = (nx / l * .5 + .5) * 255; d[i + 1] = (ny / l * .5 + .5) * 255; d[i + 2] = (nz / l * .5 + .5) * 255;
    d[i + 3] = Math.max(0, Math.min(1, H[y * W + x])) * 255;
  }
  const t = new THREE.DataTexture(d, W, W, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8;
  t.needsUpdate = true; return t;
}
const dome = (d1, e, k = 1) => Math.pow(Math.min(1, e * k), .55);
const TILES = {
  // green anole: fine granular, faintly keeled dorsal scales; belly: larger smooth imbricate scales
  anoleD: () => voronoiField(22, 11, .7, (d, e, c, dx, dy) => dome(d, e, 2.2) * (.75 + c[2] * .25) * (1 - .25 * Math.abs(dx) * 2) + .1 * Math.max(0, .3 - Math.abs(dx)) * (1 - d)),
  anoleV: () => voronoiField(12, 12, .35, (d, e, c, dx, dy) => Math.min(1, e * 2.6) * (.5 - dy * .7 + c[2] * .1)),
  // Komodo: beaded osteoderm scales with deep grooves between; belly: flatter rectangular plates in rows
  komD: () => { const H = voronoiField(15, 13, .75, (d, e, c) => { const b = Math.pow(Math.min(1, e * 1.5), .5) * (.7 + .3 * c[2]); return b * (1 - .18 * d * d); }); smoothField(H, 1); return H; },
  komV: () => { const H = new Float32Array(W * W), R = 12, C = 10;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const v = y / W * R, row = Math.floor(v), u = x / W * C + (row % 2) * .5, fu = u - Math.floor(u), fv = v - row;
      const e = Math.min(fu, 1 - fu, fv * 1.3, 1 - fv) * 2; H[y * W + x] = Math.pow(Math.min(1, e * 3), .6) * (.8 + .2 * fv); }
    smoothField(H, 1); return H; },
  // veiled chameleon: fine granules with scattered big round tubercles
  chamD: () => { const H = voronoiField(30, 14, .8, (d, e, c) => dome(d, e, 2.6) * (.45 + c[2] * .3)); addDomes(H, 8, 15, .55, 1, .55); smoothField(H, 1); return H; },
  chamV: () => { const H = voronoiField(26, 16, .8, (d, e, c) => dome(d, e, 2.4) * (.5 + c[2] * .3)); smoothField(H, 1); return H; },
  // red-eyed tree frog: smooth wet skin with very soft low bumps; belly coarsely granular
  frogD: () => { const H = voronoiField(9, 17, .9, (d, e, c) => .5 + .5 * Math.cos(Math.min(Math.PI, d * 2.2)) * (.3 + c[2] * .5)); addDomes(H, 22, 18, .45, .7, .35); smoothField(H, 4); return H; },
  frogV: () => { const H = voronoiField(20, 19, .9, (d, e, c) => dome(d, e, 1.8) * (.6 + .4 * c[2])); smoothField(H, 2); return H; },
};
const STR = { anoleD: 4, anoleV: 3, komD: 6, komV: 4, chamD: 5, chamV: 4, frogD: 2.2, frogV: 3.2 };
const tileCache = {};
function tile(name) { return tileCache[name] || (tileCache[name] = toTex(TILES[name](), STR[name])); }

// ---------------------------------------------------------------- skin material
// pat attribute: x = s along body (or fraction along limb/foot), y = theta (0..1 around), z = part, w = arc length around (body lengths)
// parts: 0 body, 1 limb, 2 foot/hand, 3 claw, 4 toe disc / pad, 5 web
const SKIN_GLSL = /* glsl */`
uniform int uSp; uniform vec3 uA, uB, uC, uD; uniform float uT, uDark; uniform vec4 uHead; uniform sampler2D uNormV;
uniform float uVScale, uHeadSc, uWrap, uThin, uMacro; uniform vec3 uSSS;
varying vec4 vPat; varying vec3 vWN;
${GLSL_NOISE}
float rsBand(float x, float w){ return 1. - smoothstep(0., w, abs(x)); }
// rough voronoi-ish spots
float rsSpots(vec2 p, float r){ vec2 i = floor(p), f = fract(p); float m = 9.;
  for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++){ vec2 g = vec2(x,y); vec2 o = vec2(rs_h(i+g), rs_h(i+g+17.3)); m = min(m, length(g+o-f) / (.5 + rs_h(i+g+3.1))); }
  return 1. - smoothstep(r*.7, r, m); }
vec3 skinColor(vec4 P, float up, float hgt, out float rough){
  float s = P.x, th = P.y, part = P.z, cc = P.w;
  vec2 q = vec2(s, cc); // isotropic surface coords in body lengths
  float n1 = rs_f(q * 18.), n2 = rs_f(q * 70. + 7.), n3 = rs_n(q * 260. + 3.);
  vec3 c; rough = .5;
  bool body = part < .5;
  if (uSp == 0) { // ---------------- green anole
    float dors = smoothstep(-.6, -.05, up);
    c = mix(uC, uA, dors);
    c = mix(c, uB, smoothstep(.45, .8, n1) * .55 * dors);                // olive/darker mottling
    c = mix(c, uA * 1.25 + vec3(.04,.05,0.), smoothstep(.62, .8, rs_f(q * 45. + 21.)) * .35 * dors); // light flecks
    if (body) {
      c = mix(c, mix(uB, vec3(.42,.38,.22), .45), smoothstep(.3, .9, s) * .45 * dors);    // tail goes olive-brown
      float pob = rsBand((s - uHead.y + .004) * 140., 1.) * rsBand(up - .15, .35);       // dark postorbital patch
      c = mix(c, uB * .45, pob * .55);
      c = mix(c, uC * 1.05, rsBand(up + .2, .18) * (1. - smoothstep(.06, .1, s)) * .6); // pale lip/jaw line
    }
    if (part > 1.5) c = mix(c, uA * .7 + uC * .2, .35);
    c *= .9 + n2 * .2;
    c = mix(c * .62, c, smoothstep(.05, .55, hgt));                         // dark skin between the scales
    rough = mix(.62, .34, hgt) + (1. - dors) * .05;
  } else if (uSp == 1) { // ---------------- red-eyed tree frog
    float onTrunk = body ? smoothstep(.2, .3, s) * (1. - smoothstep(.9, .97, s)) : 0.;
    float dors = smoothstep(-.12 - (1. - onTrunk) * .45, .05 - (1. - onTrunk) * .4, up + (n1 - .5) * .12);
    float flankZ = smoothstep(-.8, -.6, up) * onTrunk;
    vec3 flank = uB * (.8 + .35 * n1);
    float bars = smoothstep(.6, .7, fract(s * 6.5 - up * 1.1 + (n1 - .5) * .6)) * smoothstep(.32, .4, s) * (1. - smoothstep(.8, .88, s)) * smoothstep(-.75, -.55, up) * (1. - smoothstep(-.25, -.12, up));
    flank = mix(flank, vec3(.97, .9, .5), bars);
    c = mix(uC, flank, flankZ);
    c = mix(c, uA, dors);
    if (body) {
      float seam = rsBand(up + .1 + (n1 - .5) * .1, .05) * onTrunk;
      c = mix(c, vec3(.97, .95, .82), seam * .55);                          // pale line edging the green
      c = mix(c, vec3(.97, .95, .85), rsSpots(q * 60., .06) * step(.9, rs_h(floor(q * 60.))) * dors);  // a few tiny white spots
      c = mix(c, vec3(.96, .95, .86), rsBand(up + .38, .09) * (1. - smoothstep(.12, .22, s)) * .85); // pale upper lip
    } else if (part < 1.5) { // limbs: green on top, blue/orange on hidden surfaces, orange at the wrists
      float hid = 1. - smoothstep(-.45, -.05, up + (n1 - .5) * .2);
      c = mix(uA, mix(uB, uD, smoothstep(.45, .95, s) * .55), hid);
      c = mix(c, uD, smoothstep(.9, 1., s) * .7);
    }
    if (part > 1.5) c = mix(uD * (.9 + .15 * n1), mix(uD, uA, .5), smoothstep(-.1, .6, up) * .3 * step(part, 2.5));
    if (part > 3.5 && part < 4.5) c = uD * 1.06;
    if (part > 4.5) c = mix(uD, uB, .2);
    c *= .92 + n2 * .1 + (rs_f(q * 6. + 2.) - .5) * .14;
    c = mix(c, c * vec3(.92, 1.02, .8), smoothstep(.55, .8, rs_f(q * 14. + 8.)) * dors * .6); // subtle yellowish dorsal mottling
    c = mix(c * .88, c, smoothstep(.1, .6, hgt));
    rough = .4 - hgt * .12;
  } else if (uSp == 2) { // ---------------- veiled chameleon (uniforms shift when it changes colour)
    float trunk = smoothstep(.1, .16, s) * (1. - smoothstep(.45, .55, s));
    float bx = s * 26. + (n1 - .5) * 2.4 + up * .6;
    float bar = smoothstep(.25, .55, abs(fract(bx * .5) - .5) * 2.);  // broad irregular bars
    c = mix(uA, uB, bar * (body ? mix(.45, .8, trunk) : .4));
    if (body) {
      float lat = rsBand(up + .02 + (n1 - .5) * .18, .14) * smoothstep(.14, .2, s) * (1. - smoothstep(.38, .48, s)); // pale flank blotches
      c = mix(c, uD, lat * smoothstep(.45, .6, rs_f(q * 30. + 4.)) * .85);
      c = mix(c, uA * 1.2 + .03, smoothstep(.055, .09, s) * (1. - smoothstep(.12, .135, s)) * smoothstep(.25, .7, up) * .6); // casque
      c = mix(c, mix(uB, vec3(.95,.6,.2), .5), smoothstep(.06, .09, s) * (1. - smoothstep(.13, .14, s)) * rsBand(up - .35, .12) * .5); // casque stripe
      c = mix(c, uC * 1.1, rsBand(up + .15, .1) * (1. - smoothstep(.04, .08, s)) * .6);   // lip stripe
    }
    c = mix(c, uC, smoothstep(-.45, -.9, up) * .65);
    c = mix(c, vec3(.95,.9,.75), rsSpots(q * 70. + 2., .13) * step(.7, rs_h(floor(q * 70. + 2.))) * .5); // sparse white speckles
    c *= .84 + n2 * .26 + (n3 - .5) * .08;
    c = mix(c * .7, c * 1.06, hgt);                                        // tubercle tops catch more colour
    rough = mix(.66, .42, hgt);
  } else { // ---------------- Komodo dragon
    float blot = smoothstep(.4, .75, rs_f(q * 9. + 3.));
    c = mix(uA, uB, blot * .45);
    c = mix(c, uD, smoothstep(.72, .88, rs_f(q * 40. + 11.)) * .25 * smoothstep(-.3, .3, up));  // faint ochre flecks
    c = mix(c, uC, smoothstep(-.35, -.9, up) * .55);
    if (body) c = mix(c, c * vec3(1.1, 1.02, .85), (1. - smoothstep(.09, .16, s)) * .3);   // yellower head
    c *= .8 + n2 * .3 + (rs_f(q * 3. + 9.) - .5) * .25;
    vec3 dust = vec3(.56, .5, .4);
    c = mix(c * .42, c, smoothstep(.0, .5, hgt));                         // deep grooves between beads
    c = mix(c, dust, smoothstep(.55, 1., hgt) * .22 + smoothstep(.2, -.8, up) * .1);
    rough = mix(.95, .74, hgt);
  }
  if (uSp == 3 && part > 1.5 && part < 2.5) c *= .75;
  if (part > 2.5 && part < 3.5) { c = uSp == 3 ? vec3(.12,.1,.08) : uSp == 2 ? vec3(.35,.32,.25) : vec3(.55,.5,.42); rough = .35; } // claws
  if (body) {
    // head details: nostril, ear opening, lip scales
    float side = cos(th * 6.2831853);
    float nos = length(vec2((s - uHead.x) * (uSp == 1 ? 260. : uSp == 3 ? 220. : uSp == 2 ? 320. : 330.), (up - .45) * (uSp == 1 ? 9. : uSp == 3 ? 9. : 8.)));
    c = mix(c, c * .1, (1. - smoothstep(.55, 1., nos)) * step(.2, abs(side)));
    float ear = length(vec2((s - uHead.y) * 70., (up - .05) * 2.4)) / uHead.w;
    float earM = (1. - smoothstep(.6, 1., ear)) * step(.3, abs(side));
    c = mix(c, uSp == 1 ? c * vec3(.85, .8, .7) : c * .3, earM * (uSp == 1 ? .8 : .85));
    c = mix(c, c * .6, (1. - smoothstep(.0, .12, abs(ear - .9))) * step(.3, abs(side)) * (uSp == 1 ? .5 : 0.));
    float lip = min(min(abs(th + uHead.z), abs(th - 1. + uHead.z)), abs(th - .5 - uHead.z));
    float onHead = 1. - smoothstep(uHead.y - .01, uHead.y + .005, s);
    float lipBand = (1. - smoothstep(.004, .014, lip)) * onHead;
    c = mix(c, uSp == 3 ? c * 1.3 + vec3(.06,.05,.02) : uSp == 1 ? c * .5 : mix(c, uC, .6) * .95, lipBand * (uSp == 1 ? .6 : .8));
    c = mix(c, c * .45, (1. - smoothstep(.0, .004, lip)) * onHead);         // the mouth slit itself
  }
  return c;
}
`;

const CFG = {
  lizard: { D: 'anoleD', V: 'anoleV', tile: .055, vScale: .8, headSc: .5, ns: .9, rough: .5, cc: .3, ccR: .35, wrap: .35, thin: .25, sss: [1, .55, .35] },
  frog: { D: 'frogD', V: 'frogV', tile: .12, vScale: 1.6, headSc: 1, ns: .7, rough: .38, cc: .65, ccR: .16, wrap: .7, thin: .9, sss: [1, .45, .25] },
  chameleon: { D: 'chamD', V: 'chamV', tile: .06, macro: .2, vScale: 1.1, headSc: .7, ns: .9, rough: .55, cc: .12, ccR: .5, wrap: .4, thin: .3, sss: [1, .6, .4] },
  komodo: { D: 'komD', V: 'komV', tile: .028, macro: .45, vScale: .8, headSc: 1.6, ns: 1, rough: .85, cc: 0, ccR: .6, wrap: .2, thin: 0, sss: [1, .6, .4] },
};
export function skinCfg(id) { return CFG[id]; }

export function skinMaterial(sp, SPID) {
  const C = CFG[sp.id];
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: C.rough, metalness: 0,
    normalMap: tile(C.D), normalScale: new THREE.Vector2(C.ns, C.ns),
    clearcoat: C.cc, clearcoatRoughness: C.ccR,
    side: THREE.DoubleSide,
  });
  const u = {
    uSp: { value: SPID }, uA: { value: new THREE.Color(...sp.col.A) }, uB: { value: new THREE.Color(...sp.col.B) },
    uC: { value: new THREE.Color(...sp.col.C) }, uD: { value: new THREE.Color(...sp.col.D) }, uT: { value: 0 }, uDark: { value: 0 },
    uNormV: { value: tile(C.V) }, uVScale: { value: C.vScale }, uHeadSc: { value: C.headSc }, uWrap: { value: C.wrap }, uThin: { value: C.thin },
    uSSS: { value: new THREE.Color(...C.sss) }, uMacro: { value: C.macro || 0 },
  };
  u.uHead = { value: new THREE.Vector4(sp.id === 'frog' ? .03 : .012, sp.sJaw + .008, sp.mouth / 6.2831853, sp.id === 'frog' ? 1.5 : sp.id === 'chameleon' ? .01 : sp.id === 'lizard' ? .45 : .26) };
  mat.userData.u = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 pat; varying vec4 vPat; varying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPat = pat; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + SKIN_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rsUp = vPat.z < .5 ? sin(vPat.y * 6.2831853) : clamp(vWN.y, -1., 1.);
        float rsVent = smoothstep(-.35, -.75, rsUp) * (vPat.z < 1.5 ? 1. : .0);
        float rsHeadW = vPat.z < .5 ? (1. - smoothstep(uHead.y - .01, uHead.y + .02, vPat.x)) : 0.;
        vec4 rsND = texture2D(normalMap, vNormalMapUv);
        vec4 rsNH = texture2D(normalMap, vNormalMapUv * uHeadSc + .37);
        vec4 rsNV = texture2D(uNormV, vNormalMapUv * uVScale);
        vec4 rsN = mix(mix(rsND, rsNH, rsHeadW * step(.01, abs(uHeadSc - 1.))), rsNV, rsVent);
        if (vPat.z > 2.5 && vPat.z < 3.5) rsN = vec4(.5, .5, 1., .8);   // claws are smooth horn
        if (vPat.z > 3.5) rsN = mix(rsN, vec4(.5, .5, 1., .6), .6);       // toe discs / webbing: smoother
        float rsRough;
        vec3 sc = skinColor(vPat, rsUp, rsN.a, rsRough);
        if (!gl_FrontFacing && vPat.z < .5) { sc = uSp == 3 ? vec3(.72,.48,.42) : vec3(.7,.38,.38); rsN = vec4(.5,.5,1.,.5); rsRough = .4; } // inside of the mouth
        float ao = mix(.6, 1., smoothstep(-.95, .15, rsUp));
        diffuseColor.rgb = pow(max(sc, 0.), vec3(2.2)) * ao * (1. - uDark); // pattern colours are authored in sRGB
        float rsThin = uThin * (vPat.z > 3.5 ? 1.6 : vPat.z > .5 ? 1.2 : 1.);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rsRough;')
      .replace('#include <normal_fragment_maps>', `
        vec3 mapN = rsN.xyz * 2.0 - 1.0; mapN.xy *= normalScale;
        if (uMacro > 0.) { // large-scale lumpiness (visible from afar, where the fine scales have mipped away) + skin folds
          vec3 mN = texture2D(normalMap, vNormalMapUv * .19 + .5).xyz * 2. - 1.;
          mapN.xy += mN.xy * uMacro;
          float foldW = vPat.z < .5 ? (1. - smoothstep(.17, .21, vPat.x)) * smoothstep(.06, .1, vPat.x) + smoothstep(.1, -.6, rsUp) * .5 * step(.15, vPat.x) * (1. - step(.5, vPat.x)) : vPat.z < 1.5 ? .6 : 0.;
          float fph = vNormalMapUv.x * 2.6 + rs_n(vNormalMapUv * .7) * 2.;
          mapN.x += cos(fph * 6.2831853) * .45 * foldW * uMacro * 2.;
        }
        normal = normalize( tbn * mapN );`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
        #if NUM_DIR_LIGHTS > 0
        { // soft wrapped diffuse (light bleeding past the terminator) + back-light through thin parts
          vec3 L = directLight.direction; float ndl = dot(normal, L);
          float wrap = max(0., (ndl + uWrap) / (1. + uWrap)) - max(0., ndl);
          float back = pow(max(0., dot(geometryViewDir, -L)), 3.) * smoothstep(.2, -.4, ndl);
          reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * uSSS * (wrap * .5 * (uWrap > .01 ? 1. : 0.) + back * rsThin * .9);
        }
        #endif`);
  };
  mat.customProgramCacheKey = () => 'rsskin2' + sp.id;
  return mat;
}

// ---------------------------------------------------------------- eyes
const EYE_GLSL = /* glsl */`
uniform vec3 uIris, uIris2, uLidC, uMemC; uniform float uIrisR, uPupR, uPupShape, uBlink, uTurret, uMem; varying vec3 vEP;
${GLSL_NOISE}`;
export function eyeMaterial(kind, sp) {
  const cfg = {
    lizard: { iris: [.55, .36, .12], iris2: [.2, .12, .05], irisR: .5, pupR: .2, shape: 0, turret: 0, rough: .05, mem: 0 },
    frog: { iris: [.86, .06, .04], iris2: [.55, .02, .02], irisR: .86, pupR: .3, shape: 1, turret: 0, rough: .03, mem: 1 },
    cham: { iris: [.8, .66, .28], iris2: [.42, .3, .1], irisR: .19, pupR: .11, shape: 0, turret: 1, rough: .5, mem: 0 },
    komodo: { iris: [.5, .32, .12], iris2: [.2, .11, .04], irisR: .5, pupR: .2, shape: 0, turret: 0, rough: .06, mem: 0 },
  }[kind];
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: cfg.rough, clearcoat: cfg.turret ? .15 : 1, clearcoatRoughness: .02 });
  if (cfg.turret) { mat.normalMap = tile('chamD'); mat.normalScale.set(.9, .9); }
  const u = { uIris: { value: new THREE.Color(...cfg.iris) }, uIris2: { value: new THREE.Color(...cfg.iris2) }, uLidC: { value: new THREE.Color(...sp.col.A) },
    uMemC: { value: new THREE.Color(.78, .74, .5) }, uMem: { value: cfg.mem },
    uIrisR: { value: cfg.irisR }, uPupR: { value: cfg.pupR }, uPupShape: { value: cfg.shape }, uBlink: { value: 0 }, uTurret: { value: cfg.turret } };
  mat.userData.u = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vEP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + EYE_GLSL).replace('#include <color_fragment>', `#include <color_fragment>
      vec3 p = normalize(vEP); float a = acos(clamp(p.z, -1., 1.)); // angle from the look axis
      vec2 q = p.xy / max(.001, sin(a)) * a;
      float r = a / 1.5708; vec3 col;
      float pr = uPupShape > .5 ? length(q * vec2(2.4, .6)) / 1.5708 : r;
      float ang = atan(p.y, p.x);
      float fib = rs_n(vec2(ang * 14., r * 3.)) * .6 + rs_n(vec2(ang * 40., r * 9.)) * .4;
      vec3 iris = mix(uIris, uIris2, smoothstep(uPupR, uIrisR, r) * .55 + fib * .4);
      if (uPupShape > .5) iris = mix(iris, vec3(.05,.02,.02), smoothstep(.55, .7, rs_n(vec2(ang * 22., r * 14.))) * .45); // dark veins
      iris *= 1. - smoothstep(uIrisR - .12, uIrisR, r) * .45;     // dark limbal ring
      col = mix(vec3(0.008), iris, smoothstep(uPupR - .02, uPupR + .015, pr));
      if (uTurret > .5) {
        col = mix(col, uLidC * (.75 + rs_n(vec2(ang*30., r*60.))*.5), smoothstep(uIrisR - .02, uIrisR + .02, r));
        float ring = smoothstep(.025, 0., abs(r - uIrisR - .03)); col = mix(col, uLidC * .55, ring * .6);
        float stripe = smoothstep(.06, 0., abs(fract(ang / 6.2831853 * 8. + r * 1.2) - .5) - .38); col = mix(col, uLidC * 1.25, stripe * .35 * smoothstep(uIrisR + .1, uIrisR + .3, r));
      } else {
        col = mix(col, uLidC * .85 * (.85 + .3 * rs_n(vec2(ang * 18., r * 30.))), smoothstep(uIrisR + .02, uIrisR + .12, r)); // skin around the eye
      }
      float lidU = smoothstep(1. - uBlink * 2.05, 1. - uBlink * 2.05 + .04, p.y), lidD = smoothstep(-1. + uBlink * 1.2, -1. + uBlink * 1.2 - .04, p.y);
      if (uMem > .5) { // tree frog: a veined golden nictitating membrane rises from below; no upper lid
        float m = smoothstep(-1. + uBlink * 2.1, -1. + uBlink * 2.1 - .05, p.y);
        vec3 memc = uMemC * (.8 + .4 * smoothstep(.4, .7, rs_n(vec2(p.x * 40., p.y * 26.))));
        col = mix(col, mix(col, memc, .75), m);
      } else col = mix(col, uLidC * .8, clamp(lidU + lidD, 0., 1.));
      diffuseColor.rgb = pow(max(col, 0.), vec3(2.2));`);
  };
  mat.customProgramCacheKey = () => 'rseye2' + kind;
  return mat;
}
