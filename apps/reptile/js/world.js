// Reptile-Seek world: rainforest terrain, trees, pond, grass, rocks, logs, sky, light and the shrinking red boundary box.
//
// Public API (used by main.js, animals.js, props.js, net.js):
//   world.scene                     THREE.Scene
//   world.height(x,z)               walkable surface height (terrain + rocks + logs + any surfaces props add)
//   world.terrainH(x,z)             bare ground height
//   world.waterLevel, world.pond    {x,z,r}; world.inWater(x,z)
//   world.collide(p,r)              pushes p {x,z} out of trunks / colliders, keeps inside the map
//   world.addCollider(x,z,r)        block a circle (trunks, stumps, boulders)
//   world.addSurface(s)             s = {x,z,r, h(x,z) -> height or -Infinity}: walkable shapes (rocks, stumps)
//   world.isFree(x,z,r)             true if a spot is dry land and not inside colliders
//   world.trees                     [{x,z,r,h,crownY,crownR,kind,perches:[Vector3]}]
//   world.box                       {half, target, nextAt, shrinkEvery, factor} — the red boundary (centred at 0,0)
//   world.insideBox(x,z,margin)     true if inside the boundary
//   world.rand()                    seeded random (same map for every player)
//   world.sunDir                    Vector3 toward the sun
//   world.update(dt, focus, camera, scale)   moves shadows/grass/particles around the player
//   world.setQuality(q)             'low' | 'medium' | 'high' | 'ultra'
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildTrees, buildFerns } from './world_trees.js';
import { forestFloor, forestSoil, litterAtlas, greenLeaf, bark, rock, RNG, GLSL_NOISE } from './tex.js';

export const MAP_HALF = 120;          // the forest is 240 x 240 m
export const BOX_START = 100;         // boundary box starts 200 x 200 m
export const SHRINK_EVERY = 120;      // seconds
export const SHRINK_FACTOR = 0.92;    // -8% each time

const POND = { x: 14, z: 6, r: 11 };
const TERRAIN_N = 320;
// Terrain: identical in JS and GLSL
const TERRAIN_GLSL = /* glsl */`
float rs_terrain(vec2 p){
  float x = p.x, z = p.y;
  float h = 1.1*sin(x*.041+.3)*cos(z*.047-.2) + .38*sin(x*.13+z*.09) + .14*sin(x*.41-z*.33)*cos(z*.27+x*.11) + .035*sin(x*1.7+z*1.3) + .02*sin(x*2.9-z*2.3);
  float d = length(p - vec2(${POND.x.toFixed(1)}, ${POND.z.toFixed(1)}));
  float pd = 1. - smoothstep(${(POND.r * .15).toFixed(2)}, ${POND.r.toFixed(1)}, d);
  h -= 1.7 * pd;
  float edge = smoothstep(${(MAP_HALF - 25).toFixed(1)}, ${MAP_HALF.toFixed(1)}, max(abs(x), abs(z)));
  return h + edge * 6.;
}
// height of the rendered terrain mesh (linear triangles of the ${TERRAIN_N}-segment grid), so things laid on the ground
// sit exactly on it instead of sinking where the mesh cuts below the smooth function
float rs_ground(vec2 p){
  const float SEG = ${(MAP_HALF * 2 / TERRAIN_N).toFixed(6)};
  vec2 g = (p + ${MAP_HALF.toFixed(1)}) / SEG, i = floor(g), f = g - i; vec2 o = i * SEG - ${MAP_HALF.toFixed(1)};
  float ha = rs_terrain(o), hb = rs_terrain(o + vec2(0., SEG)), hc = rs_terrain(o + vec2(SEG)), hd = rs_terrain(o + vec2(SEG, 0.));
  return f.x + f.y <= 1. ? ha + (hd - ha) * f.x + (hb - ha) * f.y : hc + (hb - hc) * (1. - f.x) + (hd - hc) * (1. - f.y);
}`;
// value-noise fbm (JS side, for baked masks), returns 0..1
function valueNoise(seed) {
  const r = RNG(seed), P = new Float32Array(1024); for (let i = 0; i < 1024; i++) P[i] = r();
  const h = (x, y) => P[((x * 73856093) ^ (y * 19349663)) & 1023];
  const n = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v; };
  return (x, y, oct) => { let s = 0, a = .5, t = 0; for (let o = 0; o < oct; o++) { s += a * n(x, y); t += a; a *= .5; x *= 2.03; y *= 2.03; } return s / t; };
}
function smoothstep(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
export function terrainH(x, z) {
  let h = 1.1 * Math.sin(x * .041 + .3) * Math.cos(z * .047 - .2) + .38 * Math.sin(x * .13 + z * .09) + .14 * Math.sin(x * .41 - z * .33) * Math.cos(z * .27 + x * .11) + .035 * Math.sin(x * 1.7 + z * 1.3) + .02 * Math.sin(x * 2.9 - z * 2.3);
  const d = Math.hypot(x - POND.x, z - POND.z);
  h -= 1.7 * (1 - smoothstep(POND.r * .15, POND.r, d));
  h += smoothstep(MAP_HALF - 25, MAP_HALF, Math.max(Math.abs(x), Math.abs(z))) * 6;
  return h;
}

export class World {
  constructor(renderer, opts = {}) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.rand = RNG(opts.seed || 20261210);
    this.terrainH = terrainH;
    this.pond = POND;
    this.colliders = [];   // {x,z,r}
    this.surfaces = [];    // {x,z,r,h}
    this.trees = [];
    this.grid = new Map(); // spatial hash for colliders & surfaces (cell 4 m)
    this.time = 0;
    this.quality = opts.quality || 'high';
    this.box = { half: BOX_START, target: BOX_START, nextAt: SHRINK_EVERY, shrinkEvery: SHRINK_EVERY, factor: SHRINK_FACTOR, stage: 0 };
    this.uniforms = { uTime: { value: 0 }, uCenter: { value: new THREE.Vector2() }, uR: { value: 8 }, uPlayer: { value: new THREE.Vector4(0, -100, 0, 0) }, uWater: { value: 0 }, uFade: { value: .2 } };
    // water level = a little below the pond rim
    let rim = Infinity; for (let a = 0; a < 6.28; a += .2) rim = Math.min(rim, terrainH(POND.x + Math.cos(a) * POND.r * .78, POND.z + Math.sin(a) * POND.r * .78));
    this.waterLevel = rim; this.uniforms.uWater.value = rim;
    this.tex = { floor: forestFloor(3), soil: forestSoil(4), litter: litterAtlas(21), green: greenLeaf(31), bark: bark(5), rock: rock(7), };
    // light gaps: holes in the canopy (sun reaches the floor, sedges and seedlings grow); the pond is one too
    { const g = RNG(9091); this.gaps = [{ x: POND.x, z: POND.z, r: POND.r + 5 }];
      for (let i = 0; i < 15; i++) this.gaps.push({ x: (g() - .5) * 200, z: (g() - .5) * 200, r: 5 + g() * 6 }); }
    this.uniforms.uGaps = { value: this.gaps.map(q => new THREE.Vector3(q.x, q.z, q.r)) };
    this.buildSky();
    this.buildTerrain();
    this.buildWater();
    this.buildRocks();
    this.buildLogs();
    this.buildTrees();
    this.buildFerns();
    this.buildGrass();
    this.buildLitter();
    this.buildSeedlings();
    this.buildBoundary();
    this.buildMotes();
    this.buildHaze();
    this.buildShafts();
  }

  // ------------------------------------------------ spatial queries
  _cells(x, z, r, fn) { const c = 4, x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c), z0 = Math.floor((z - r) / c), z1 = Math.floor((z + r) / c); for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) fn(i + ',' + j); }
  _add(kind, o) { this._cells(o.x, o.z, o.r, k => { let b = this.grid.get(k); if (!b) this.grid.set(k, b = { c: [], s: [] }); b[kind].push(o); }); }
  addCollider(x, z, r, data) { const o = { x, z, r, data }; this.colliders.push(o); this._add('c', o); return o; }
  addSurface(s) { this.surfaces.push(s); this._add('s', s); return s; }
  height(x, z) {
    let h = terrainH(x, z);
    const b = this.grid.get(Math.floor(x / 4) + ',' + Math.floor(z / 4));
    if (b) for (const s of b.s) { const dx = x - s.x, dz = z - s.z; if (dx * dx + dz * dz < s.r * s.r) { const v = s.h(x, z); if (v > h) h = v; } }
    return h;
  }
  inWater(x, z) { return Math.hypot(x - POND.x, z - POND.z) < POND.r * 1.02 && terrainH(x, z) < this.waterLevel - .02; }
  collide(p, r) {
    for (let it = 0; it < 2; it++) {
      const b = this.grid.get(Math.floor(p.x / 4) + ',' + Math.floor(p.z / 4));
      if (b) for (const c of b.c) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + r; if (d < m && d > 1e-6) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; } }
    }
    const L = MAP_HALF - 4; p.x = Math.max(-L, Math.min(L, p.x)); p.z = Math.max(-L, Math.min(L, p.z));
    return p;
  }
  isFree(x, z, r = .5) {
    if (Math.abs(x) > MAP_HALF - 6 || Math.abs(z) > MAP_HALF - 6) return false;
    if (Math.hypot(x - POND.x, z - POND.z) < POND.r + r) return false;
    let ok = true; this._cells(x, z, r, k => { const b = this.grid.get(k); if (b) for (const c of b.c) if (Math.hypot(x - c.x, z - c.z) < c.r + r) ok = false; });
    return ok;
  }
  insideBox(x, z, m = 0) { return Math.abs(x) < this.box.half - m && Math.abs(z) < this.box.half - m; }

  // ------------------------------------------------ sky & light
  buildSky() {
    const sc = this.scene;
    const sky = new Sky(); sky.scale.setScalar(4000); sc.add(sky); this.sky = sky;
    const su = sky.material.uniforms; su.turbidity.value = 4; su.rayleigh.value = 1.2; su.mieCoefficient.value = .006; su.mieDirectionalG.value = .85;
    const elev = THREE.MathUtils.degToRad(48), az = THREE.MathUtils.degToRad(140);
    this.sunDir = new THREE.Vector3().setFromSphericalCoords(1, Math.PI / 2 - elev, az);
    su.sunPosition.value.copy(this.sunDir);
    // environment lighting from the sky
    const pm = new THREE.PMREMGenerator(this.renderer);
    // environment map = what a forest floor "sees": dark litter below, hazy green trunks at the horizon,
    // dark canopy above with only a bright patch of sky straight up (so wet/glossy things reflect forest, not open sky)
    const envScene = new THREE.Scene();
    const envMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { uSun: { value: this.sunDir } },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 vD; uniform vec3 uSun; void main(){ float y = vD.y;
        vec3 ground = vec3(.025, .02, .012), haze = vec3(.30, .36, .30), canopy = vec3(.05, .085, .035), sky = vec3(1.4, 1.55, 1.7);
        vec3 c = y < 0. ? mix(haze * .5, ground, smoothstep(0., .25, -y)) : mix(haze, canopy, smoothstep(.02, .35, y));
        c = mix(c, sky, smoothstep(.82, .97, y));
        c += vec3(2.4, 2.2, 1.7) * pow(max(0., dot(vD, uSun)), 60.) * smoothstep(.3, .6, y);
        gl_FragColor = vec4(c, 1.); }` });
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), envMat));
    this.env = pm.fromScene(envScene, .03).texture; sc.environment = this.env; sc.environmentIntensity = .9;
    sc.fog = new THREE.FogExp2(0x76866f, .011);   // humid green-grey haze
    const hemi = new THREE.HemisphereLight(0xa9bfa4, 0x2e2a18, .5); sc.add(hemi); this.hemi = hemi;
    const sun = new THREE.DirectionalLight(0xfff1d6, 3.4); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.near = .1; sun.shadow.camera.far = 140;
    sc.add(sun); sc.add(sun.target); this.sun = sun;
  }

  // ------------------------------------------------ terrain
  buildTerrain() {
    const N = TERRAIN_N, g = new THREE.PlaneGeometry(MAP_HALF * 2, MAP_HALF * 2, N, N); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, terrainH(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    const t = this.tex.floor, so = this.tex.soil;
    // low-frequency ground masks baked once (cheaper than per-pixel noise): R soil patches, G moss, B tone, A litter layout
    const MS = 512, md = new Uint8Array(MS * MS * 4), vn = valueNoise(77);
    for (let j = 0; j < MS; j++) for (let i = 0; i < MS; i++) { const x = (i + .5) / MS * MAP_HALF * 2 - MAP_HALF, z = (j + .5) / MS * MAP_HALF * 2 - MAP_HALF, k = (j * MS + i) * 4;
      md[k] = vn(x * .085 + 3.1, z * .085, 4) * 255; md[k + 1] = vn(x * .055 + 40, z * .055 + 7, 4) * 255; md[k + 2] = vn(x * .045 + 11, z * .045 - 20, 3) * 255; md[k + 3] = vn(x * .55 + 90, z * .55, 2) * 255; }
    const mask = new THREE.DataTexture(md, MS, MS); mask.magFilter = mask.minFilter = THREE.LinearFilter; mask.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normal, normalScale: new THREE.Vector2(1.5, 1.5), roughness: .9, envMapIntensity: .6 });
    const u = this.uniforms;
    mat.onBeforeCompile = sh => {
      sh.uniforms.uWater = u.uWater; sh.uniforms.tMask = { value: mask }; sh.uniforms.tSoil = { value: so.map }; sh.uniforms.tSoilN = { value: so.normal };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed,1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform float uWater; uniform sampler2D tSoil, tSoilN, tMask;\n' + GLSL_NOISE)
        .replace('#include <map_fragment>', `
          // leaf litter: two layouts of the litter tile (rotated + offset) picked by noise = no visible repeat
          vec2 wp = vWP.xz; const mat2 RB = mat2(.8,-.6,.6,.8); const mat2 RC = mat2(-.28,.96,-.96,-.28);
          vec2 uvA = wp / 2.2, uvB = RB * (wp / 2.2) + vec2(.37, .71), uvS = RC * (wp / 1.2);
          vec4 gm = texture2D(tMask, wp / ${(MAP_HALF * 2).toFixed(1)} + .5);   // baked low-frequency masks: soil, moss, tone, layout
          vec3 fine = texture2D(tSoil, wp / .23).rgb; float fl = dot(fine, vec3(.3,.5,.2)), fb = clamp(fl * 14. - .7, -.5, .5);
          float sel = smoothstep(.4, .6, gm.a + fb * .12);
          vec3 lit = mix(texture2D(map, uvA).rgb, texture2D(map, uvB).rgb, sel);
          lit *= .78 + .44 * gm.b;
          vec3 soil = texture2D(tSoil, uvS).rgb;
          float pondD = length(wp - vec2(${POND.x.toFixed(1)}, ${POND.z.toFixed(1)}));
          float shore = 1. - smoothstep(${(POND.r * .95).toFixed(2)}, ${(POND.r + 3.2).toFixed(2)}, pondD + (gm.b - .5) * 2.5);
          float soilM = max(smoothstep(.56, .66, gm.r + fb * .12), shore);
          float moss = smoothstep(.56, .68, gm.g + fb * .1) * (1. - shore * .6);
          vec3 col = mix(lit, soil, soilM);
          // close-up detail (frog scale): fine soil grain modulates everything near the camera
          float near = 1. - smoothstep(.6, 4., length(vViewPosition));
          col *= mix(1., clamp(fl * 14., .55, 1.5), near * .45);
          float mossFine = smoothstep(.2, .8, fb + .5);
          vec3 mossC = vec3(.05, .085, .016) * (.45 + 1.3 * mossFine);
          moss *= .55 + .45 * mossFine;
          col = mix(col, mossC, moss * .8);
          float under = (1. - smoothstep(uWater - .3, uWater + .04, vWP.y)) * (1. - smoothstep(${POND.r.toFixed(1)}, ${(POND.r + 2.).toFixed(1)}, pondD));
          float wetLeaf = 1. - smoothstep(.012, .05, dot(lit, vec3(.3,.5,.2)));
          float wet = clamp(max(shore * .9, soilM * .55) + wetLeaf * .6, 0., 1.);
          col *= mix(1., .62, max(shore, soilM * .4)); col = mix(col, col * vec3(.5, .55, .5), under);
          diffuseColor.rgb *= col;`)
        .replace('#include <normal_fragment_maps>', `
          vec3 nA = texture2D(normalMap, uvA).xyz * 2. - 1., nB = texture2D(normalMap, uvB).xyz * 2. - 1., nS = texture2D(tSoilN, uvS).xyz * 2. - 1.;
          nB.xy = nB.xy * RB; nS.xy = nS.xy * RC;
          vec3 nF = texture2D(tSoilN, wp / .23).xyz * 2. - 1.;
          vec3 mapN = mix(mix(nA, nB, sel), nS, soilM); mapN.xy += nF.xy * near * .6; mapN.xy *= normalScale * (1. - moss * .6) * (1. - under * .7);
          normal = normalize(tbn * normalize(mapN));`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(.92, .58, wet), .75, moss);');
    };
    // the plane's uv-based tangent frame works with world xz mapping because the plane is axis aligned
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; this.scene.add(m); this.terrain = m;
  }

  buildWater() {
    const g = new THREE.CircleGeometry(POND.r * 1.05, 64); g.rotateX(-Math.PI / 2);
    const n = (() => { const W = 256, H = new Float32Array(W * W), vn = valueNoise(5);   // tileable ripples: noise on a torus
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const a = i / W * 6.2832, b = j / W * 6.2832; H[j * W + i] = vn(Math.cos(a) * 1.6 + 9, Math.sin(a) * 1.6 + Math.cos(b) * 1.6 * 1.3, 4) + .5 * vn(Math.sin(b) * 1.6 * 1.3 + 30, Math.cos(a) * 1.3, 3); }
      const c = document.createElement('canvas'); c.width = c.height = W; const x = c.getContext('2d'), im = x.createImageData(W, W);
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const dx = H[j * W + (i + 1) % W] - H[j * W + (i + W - 1) % W], dy = H[((j + 1) % W) * W + i] - H[((j + W - 1) % W) * W + i], k = (j * W + i) * 4;
        im.data[k] = 128 + dx * 900; im.data[k + 1] = 128 + dy * 900; im.data[k + 2] = 255; im.data[k + 3] = 255; }
      x.putImageData(im, 0, 0); return new THREE.CanvasTexture(c); })();
    n.wrapS = n.wrapT = THREE.RepeatWrapping;
    // dark tannin-stained forest water: almost black body colour, the look comes from the (forest) reflection
    const mat = new THREE.MeshStandardMaterial({ color: 0x050806, roughness: .06, metalness: 0, transparent: true, opacity: .94, normalMap: n, normalScale: new THREE.Vector2(.18, .18), envMapIntensity: 1.1 });
    const u = this.uniforms;
    mat.onBeforeCompile = sh => { sh.uniforms.uTime = u.uTime; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWxz;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWxz = (modelMatrix * vec4(transformed,1.)).xz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vWxz; uniform float uTime;').replace('#include <normal_fragment_maps>', `
        vec3 n1 = texture2D(normalMap, vWxz * .35 + vec2(uTime * .02, uTime * .013)).xyz * 2. - 1.;
        vec3 n2 = texture2D(normalMap, vWxz * 1.3 - vec2(uTime * .03, -uTime * .021)).xyz * 2. - 1.;
        vec3 mapN = normalize(vec3((n1.xy + n2.xy) * normalScale, 1.)); normal = normalize(tbn * mapN);`); };
    const w = new THREE.Mesh(g, mat); w.position.set(POND.x, this.waterLevel, POND.z); w.receiveShadow = true; w.renderOrder = 2; this.scene.add(w); this.water = w;
    // lily pads
    const pad = new THREE.CircleGeometry(1, 20, .25, Math.PI * 2 - .25); pad.rotateX(-Math.PI / 2);
    const pm = new THREE.MeshStandardMaterial({ color: 0x2f4a1c, roughness: .35, side: THREE.DoubleSide, envMapIntensity: .7 });
    const pads = new THREE.InstancedMesh(pad, pm, 90); const M = new THREE.Matrix4(), q = new THREE.Quaternion(); let k = 0;
    for (let i = 0; i < 400 && k < 90; i++) { const a = this.rand() * 6.28, r = Math.sqrt(this.rand()) * POND.r * .8; const x = POND.x + Math.cos(a) * r, z = POND.z + Math.sin(a) * r; if (terrainH(x, z) > this.waterLevel - .08) continue;
      const s = .12 + this.rand() * .25; q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.rand() * 6.28); M.compose(new THREE.Vector3(x, this.waterLevel + .004, z), q, new THREE.Vector3(s, 1, s)); pads.setMatrixAt(k++, M);
      this.addSurface({ x, z, r: s, h: () => this.waterLevel + .006 }); }
    pads.count = k; pads.receiveShadow = true; this.scene.add(pads);
    // reeds around the shore
    const reed = new THREE.CylinderGeometry(.004, .009, 1, 5); reed.translate(0, .5, 0);
    const rm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .7 });
    const reeds = new THREE.InstancedMesh(reed, rm, 900); k = 0; const clumps = Array.from({ length: 9 }, () => this.rand() * 6.28);
    for (let i = 0; i < 900; i++) { const a = clumps[i % 9] + (this.rand() - .5) * .35, r = POND.r * (.72 + this.rand() * .32); const x = POND.x + Math.cos(a) * r + (this.rand() - .5), z = POND.z + Math.sin(a) * r + (this.rand() - .5);
      const h = .6 + this.rand() * 1.3; q.setFromEuler(new THREE.Euler((this.rand() - .5) * .25, 0, (this.rand() - .5) * .25)); M.compose(new THREE.Vector3(x, terrainH(x, z) - .05, z), q, new THREE.Vector3(1, h, 1)); reeds.setColorAt(k, new THREE.Color().setHSL(.17 + this.rand() * .07, .35 + this.rand() * .2, this.rand() < .15 ? .3 : .17 + this.rand() * .08)); reeds.setMatrixAt(k++, M); }
    reeds.castShadow = true; reeds.receiveShadow = true; this.scene.add(reeds);
    // cattail heads
    const ch = new THREE.CapsuleGeometry(.012, .09, 3, 6); const cm = new THREE.MeshStandardMaterial({ color: 0x4a2e18, roughness: .9 });
    const heads = new THREE.InstancedMesh(ch, cm, 200); const tmp = new THREE.Matrix4();
    for (let i = 0; i < 200; i++) { reeds.getMatrixAt(i * 4, tmp); const pos = new THREE.Vector3(), qq = new THREE.Quaternion(), sc = new THREE.Vector3(); tmp.decompose(pos, qq, sc); pos.add(new THREE.Vector3(0, sc.y * .92, 0).applyQuaternion(qq)); M.compose(pos, qq, new THREE.Vector3(1, 1, 1)); heads.setMatrixAt(i, M); }
    heads.castShadow = true; this.scene.add(heads);
    // dead leaves floating on the water, drifting slowly
    { const N = 260, g = new THREE.PlaneGeometry(1, 1, 2, 2); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getX(i) ** 2 * .15);
      const uv = g.attributes.uv; const fl = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ map: this.tex.litter, alphaTest: .5, side: THREE.DoubleSide, roughness: .4, envMapIntensity: .6 }), N);
      fl.material.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x = (floor(fract(instanceMatrix[3].x * 3.7 + instanceMatrix[3].z * 1.3) * 2.999) + vMapUv.x) * .25;'); };
      const R = RNG(808), Mx = new THREE.Matrix4(), qq = new THREE.Quaternion(), cols = [0x3a2210, 0x5a3416, 0x24150a, 0x6a4a1e, 0x2c1c0c]; k = 0;
      for (let i = 0; i < N * 4 && k < N; i++) { const a = R() * 6.28, r = Math.sqrt(R()) * POND.r * .9, x = POND.x + Math.cos(a) * r, z = POND.z + Math.sin(a) * r; if (terrainH(x, z) > this.waterLevel - .03) continue;
        const L = .04 + R() ** 2 * .18; qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), R() * 6.28); Mx.compose(new THREE.Vector3(x, this.waterLevel + .003, z), qq, new THREE.Vector3(L * .55, 1, L)); fl.setMatrixAt(k, Mx);
        fl.setColorAt(k, new THREE.Color(cols[(R() * cols.length) | 0]).multiplyScalar(2.2)); k++; }
      fl.count = k; fl.receiveShadow = true; fl.renderOrder = 3; this.scene.add(fl); this.floatLeaves = fl; }
  }

  // ------------------------------------------------ rocks & logs (walkable)
  buildRocks() {
    const geos = [], R = this.rand;
    for (let i = 0; i < 70; i++) {
      let x, z, tries = 0; do { x = (R() - .5) * MAP_HALF * 1.8; z = (R() - .5) * MAP_HALF * 1.8; } while (!this.isFree(x, z, 2) && tries++ < 30);
      const big = R() < .25, rx = big ? 1.2 + R() * 2.2 : .15 + R() * .9, rz = rx * (.6 + R() * .7), ry = rx * (.35 + R() * .4);
      const g = new THREE.IcosahedronGeometry(1, 4), p = g.attributes.position, yaw = R() * 6.28, seed = R() * 100;
      for (let k = 0; k < p.count; k++) { const v = new THREE.Vector3().fromBufferAttribute(p, k); const n = 1 + .12 * Math.sin(v.x * 3.1 + seed) * Math.sin(v.y * 2.7 + seed) + .06 * Math.sin(v.z * 7 + v.x * 5 + seed); v.multiplyScalar(n); if (v.y < -.3) v.y = -.3 - (v.y + .3) * .2; p.setXYZ(k, v.x, v.y, v.z); }
      g.scale(rx, ry, rz); g.rotateY(yaw);
      const base = terrainH(x, z) - ry * .25; g.translate(x, base, z); g.computeVertexNormals();
      // box-projected uv
      const uv = g.attributes.uv; for (let k = 0; k < p.count; k++) { uv.setXY(k, (p.getX(k) + p.getZ(k) * .7) * .35, p.getY(k) * .35 + p.getZ(k) * .2); }
      geos.push(g);
      const c = Math.cos(yaw), s = Math.sin(yaw);
      this.addSurface({ x, z, r: Math.max(rx, rz) * 1.1, h: (px, pz) => { const dx = px - x, dz = pz - z; const lx = dx * c - dz * s, lz = dx * s + dz * c; const q = 1 - (lx / rx) ** 2 - (lz / rz) ** 2; return q > 0 ? base + ry * Math.sqrt(q) * .97 : -Infinity; } });
      if (big) this.addCollider(x, z, Math.min(rx, rz) * .35);
    }
    const t = this.tex.rock;
    const m = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normal, roughness: .88 }));
    m.castShadow = m.receiveShadow = true; this.scene.add(m);
  }
  buildLogs() {
    const geos = [], R = this.rand, mossG = [];
    for (let i = 0; i < 26; i++) {
      let x, z, tries = 0; do { x = (R() - .5) * MAP_HALF * 1.7; z = (R() - .5) * MAP_HALF * 1.7; } while (!this.isFree(x, z, 3) && tries++ < 30);
      const len = 3 + R() * 7, r = .18 + R() * .35, yaw = R() * Math.PI;
      const g = new THREE.CylinderGeometry(r * .9, r, len, 18, 8, false); const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) { const a = Math.atan2(p.getZ(k), p.getX(k)), y = p.getY(k); const n = 1 + .06 * Math.sin(a * 7 + y * 2) + .04 * Math.sin(y * 5); p.setX(k, p.getX(k) * n); p.setZ(k, p.getZ(k) * n); }
      const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 2 * Math.PI * r, uv.getY(k) * len);
      g.rotateZ(Math.PI / 2); g.rotateY(yaw);
      const ca = Math.cos(yaw), sa = Math.sin(yaw);
      // sit the log on the ground (use the lower of the two end heights)
      const hA = terrainH(x + ca * len / 2, z - sa * len / 2), hB = terrainH(x - ca * len / 2, z + sa * len / 2), cy = Math.min(hA, hB) + r * .75;
      g.translate(x, cy, z); g.computeVertexNormals(); geos.push(g);
      this.addSurface({ x, z, r: len / 2 + r, h: (px, pz) => { const dx = px - x, dz = pz - z; const along = dx * ca - dz * sa, across = dx * sa + dz * ca; if (Math.abs(along) > len / 2) return -Infinity; const q = r * r - across * across; return q > 0 ? cy + Math.sqrt(q) : -Infinity; } });
    }
    const t = this.tex.bark;
    const m = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normal, roughness: .92, color: 0xb0a090 }));
    m.castShadow = m.receiveShadow = true; this.scene.add(m);
  }

  // ------------------------------------------------ trees (see world_trees.js)
  buildTrees() { buildTrees(this, POND, MAP_HALF, terrainH); }
  // gentle wind sway in a vertex shader (amp in metres at 10 m height)
  windMat(mat, amp) {
    const u = this.uniforms; mat.userData.wind = amp;
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = sh => { prev && prev(sh); sh.uniforms.uTime = u.uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <project_vertex>', `
        vec4 wpw = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
        wpw = instanceMatrix * wpw;
        #endif
        wpw = modelMatrix * wpw;
        float sw = sin(uTime * 1.3 + wpw.x * .15 + wpw.z * .11) * .5 + sin(uTime * 2.7 + wpw.x * .6) * .2;
        transformed.x += sw * ${amp.toFixed(2)} * .06; transformed.z += sw * ${amp.toFixed(2)} * .04;
        #include <project_vertex>`); };
  }

  // dissolve a material near the camera (so plants never block the view of a tiny reptile)
  fadeMat(mat) {
    const u = this.uniforms, prev = mat.onBeforeCompile;
    mat.onBeforeCompile = sh => { prev && prev(sh); sh.uniforms.uFade = u.uFade;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFade;').replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        { float dz = vViewPosition.z; float dith = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
          if (dz < uFade && dith > smoothstep(uFade * .35, uFade, dz)) discard; }`); };
  }
  buildFerns() { buildFerns(this, MAP_HALF, terrainH); }

  // ------------------------------------------------ grass (wraps around the player)
  buildGrass() {
    const N = { low: 8000, medium: 14000, high: 22000, ultra: 32000 }[this.quality] || 22000;
    const blade = new THREE.InstancedBufferGeometry();
    const segs = 5, pos = [], idx = [], uv = [];
    for (let i = 0; i <= segs; i++) { const t = i / segs, w = (1 - t * .9) * .5; pos.push(-w, t, 0, w, t, 0); uv.push(0, t, 1, t); }
    for (let i = 0; i < segs; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    blade.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); blade.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); blade.setIndex(idx);
    blade.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((v, i) => i % 3 === 2 ? 1 : 0), 3));
    const ofs = new Float32Array(N * 4), R = this.rand;
    for (let i = 0; i < N; i++) { ofs[i * 4] = R(); ofs[i * 4 + 1] = R(); ofs[i * 4 + 2] = R() * 6.28; ofs[i * 4 + 3] = R(); }
    blade.setAttribute('ofs', new THREE.InstancedBufferAttribute(ofs, 4)); blade.instanceCount = N;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .75, side: THREE.DoubleSide });
    const u = this.uniforms;
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { uTime: u.uTime, uCenter: u.uCenter, uR: u.uR, uPlayer: u.uPlayer, uWater: u.uWater, uFade: u.uFade, uGaps: u.uGaps });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 ofs; uniform float uTime, uR, uWater; uniform vec2 uCenter; uniform vec4 uPlayer; uniform vec3 uGaps[16]; varying vec3 vGC; varying float vT;
        ${GLSL_NOISE}
        ${TERRAIN_GLSL}`)
        .replace('#include <beginnormal_vertex>', `vec3 objectNormal = vec3(0.,0.,1.);`)
        .replace('#include <begin_vertex>', `
          vec2 cell = uCenter - uR + mod(ofs.xy * 2. * uR - (uCenter - uR), 2. * uR);
          vec2 wp = cell;
          // rainforest floors have little grass: only sedge tufts where light reaches (gaps, pond shore)
          float light = 0.; for (int i = 0; i < 16; i++) { vec3 g = uGaps[i]; light = max(light, 1. - smoothstep(g.z * .35, g.z, length(wp - g.xy))); }
          float dens2 = rs_n(wp * .6), tuft = smoothstep(.62, .78, rs_n(wp * 2.3 + 5.) + dens2 * .1);
          float th = ofs.w;
          float H = mix(.08, .42, th * th) * tuft * smoothstep(.15, .6, light);
          float gy = rs_ground(wp);
          if (gy < uWater + .03 && length(wp - vec2(14.0, 6.0)) < 12.1) H = 0.;
          float edge = 1. - smoothstep(uR * .78, uR, length(wp - uCenter));
          H *= edge; float W = mix(.0025, .007, fract(th * 7.3)) * (H > 0. ? 1. : 0.);
          float t = position.y; vT = t;
          float c = cos(ofs.z), s = sin(ofs.z);
          vec3 p = vec3(position.x * W, t * H, 0.);
          // bend: wind + natural curve + pushed away from the player
          float wind = sin(uTime * 1.8 + wp.x * .7 + wp.y * .5) * .5 + sin(uTime * 3.7 + wp.x * 2.3) * .2;
          vec2 bend = vec2(c, s) * (.25 + fract(th * 13.) * .3) * H + vec2(.7, .4) * wind * H * .35;
          vec2 away = wp - uPlayer.xz; float dP = length(away); float push = (1. - smoothstep(uPlayer.w * .4, uPlayer.w * 1.1, dP)) * step(abs(gy - uPlayer.y), uPlayer.w * 2.);
          bend += normalize(away + 1e-4) * push * H * 1.2;
          vec3 transformed = vec3(wp.x + c * p.x + bend.x * t * t, gy + p.y * (1. - push * .5 * t), wp.y + s * p.x + bend.y * t * t);
          objectNormal = normalize(vec3(-s, .6, c));
          vGC = mix(vec3(.07,.11,.025), vec3(.22,.27,.07), fract(th * 3.7)) * (.7 + dens2 * .5);`)
        .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(transformed, 1.); gl_Position = projectionMatrix * mvPosition;')
        .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(transformed, 1.);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGC; varying float vT; uniform float uFade;').replace('#include <color_fragment>', `diffuseColor.rgb = mix(vGC * .3, vGC, vT);
        // blades right in front of the camera dissolve so they never hide your reptile
        float dz = vViewPosition.z; float dith = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
        if (dz < uFade && dith > smoothstep(uFade * .35, uFade, dz)) discard;`);
    };
    const m = new THREE.Mesh(blade, mat); m.frustumCulled = false; m.receiveShadow = true; this.scene.add(m); this.grass = m;
  }

  // fallen leaves lying around the player: real-size (3-25 cm) curled 3D leaves in three nested rings
  // (dense close to the player, thinner further out, where the ground texture carries the same look)
  litterCount(q) { return { low: 5000, medium: 8000, high: 12000, ultra: 18000 }[q] || 12000; }
  buildLitter() {
    const N = this.litterCount('ultra');
    const g = new THREE.InstancedBufferGeometry(); const base = new THREE.PlaneGeometry(1, 1, 4, 3); base.rotateX(-Math.PI / 2);
    g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv); g.setAttribute('normal', base.attributes.normal);
    const ofs = new Float32Array(N * 4), ofs2 = new Float32Array(N * 4), R = RNG(4242);
    // ring sizes (m) and shares: instances are ordered inner ring first so lower quality only thins the outer ring
    const rings = [[.9, .3], [2.4, .3], [7, .4]]; let i = 0;
    for (let k = 0; k < rings.length; k++) { const n = k === 2 ? N - i : Math.round(rings[k][1] * this.litterCount('high'));
      for (let j = 0; j < n && i < N; j++, i++) { ofs[i * 4] = R(); ofs[i * 4 + 1] = R(); ofs[i * 4 + 2] = R(); ofs[i * 4 + 3] = R(); ofs2[i * 4] = rings[k][0]; ofs2[i * 4 + 1] = R(); ofs2[i * 4 + 2] = R(); ofs2[i * 4 + 3] = R(); } }
    g.setAttribute('ofs', new THREE.InstancedBufferAttribute(ofs, 4)); g.setAttribute('ofs2', new THREE.InstancedBufferAttribute(ofs2, 4)); g.instanceCount = this.litterCount(this.quality);
    const mat = new THREE.MeshStandardMaterial({ map: this.tex.litter, alphaTest: .5, side: THREE.DoubleSide, roughness: .85, envMapIntensity: .5 });
    const u = this.uniforms;
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { uCenter: u.uCenter, uWater: u.uWater });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 ofs, ofs2; uniform float uWater; uniform vec2 uCenter; varying vec3 vLC; varying float vWet;
        ${TERRAIN_GLSL}`)
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x = ((ofs2.w < .36 ? 0. : ofs2.w < .72 ? 1. : ofs2.w < .96 ? 2. : 3.) + vMapUv.x) * .25;')
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);')
        .replace('#include <begin_vertex>', `
          float RL = ofs2.x;
          vec2 wp = uCenter - RL + mod(ofs.xy * 2. * RL - (uCenter - RL), 2. * RL);
          float fade = 1. - smoothstep(RL * .7, RL, length(wp - uCenter));
          float Lm = mix(.03, .25, pow(ofs.w, 2.3)), cell = ofs2.w < .36 ? 0. : ofs2.w < .72 ? 1. : ofs2.w < .96 ? 2. : 3.;
          float Wm = Lm * (cell == 2. ? .42 : cell == 1. ? .7 : .55);
          float gy = rs_terrain(wp); if (gy < uWater + .01 && length(wp - vec2(${POND.x.toFixed(1)}, ${POND.z.toFixed(1)})) < ${(POND.r * 1.05).toFixed(2)}) fade = 0.;
          float cA = (ofs2.y - .25) * .55, cB = (ofs2.z - .5) * .5;            // cup curl across, bow along
          float lx = position.x * Wm, lz = position.z * Lm;
          float ly = cA * Wm * 2. * position.x * position.x + cB * Lm * .6 * position.z * position.z;
          float a = ofs.z * 6.2832, c = cos(a), s = sin(a);
          vec3 n0 = normalize(vec3(-4. * cA * position.x, 1., -1.2 * cB * position.z));
          objectNormal = vec3(c * n0.x - s * n0.z, n0.y, s * n0.x + c * n0.z);
          float sink = (1. - fade) * .04 + Lm * .02;
          vec3 transformed = vec3(wp.x + c * lx - s * lz, 0., wp.y + s * lx + c * lz);
          transformed.y = rs_ground(transformed.xz) + max(ly, -.5 * abs(ly)) + .004 - sink;
          transformed = mix(vec3(wp.x, gy - .05, wp.y), transformed, step(.01, fade));
          // dead-leaf palette (linear): mid brown, tan, ochre, reddish, dark wet, freshly fallen
          float k = fract(ofs.w * 17.31 + ofs2.y * 7.7);
          vLC = k < .36 ? vec3(.12,.06,.022) : k < .46 ? vec3(.24,.15,.08) : k < .56 ? vec3(.24,.12,.03) : k < .72 ? vec3(.17,.05,.02) : k < .9 ? vec3(.035,.02,.01) : k < .95 ? vec3(.06, .035, .015) : vec3(.12,.10,.025);
          vLC *= .75 + .5 * fract(ofs.z * 9.13); vWet = step(.72, k) * step(k, .9);`)
        .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(transformed, 1.); gl_Position = projectionMatrix * mvPosition;')
        .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(transformed, 1.);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLC; varying float vWet;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vLC * 1.25;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(.85, .5, vWet);');
    };
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; this.scene.add(m); this.litter = m;
  }

  // seedlings and small broad-leaf plants (5-70 cm) on the floor around the player, instead of a lawn
  seedCount(q) { return { low: 900, medium: 1500, high: 2200, ultra: 3200 }[q] || 2200; }
  buildSeedlings() {
    const NL = 6, pos = [], uv = [], lid = [], idx = []; let v = 0;
    // stem: thin 3-sided prism, unit height
    for (let i = 0; i <= 1; i++) for (let k = 0; k < 3; k++) { const a = k / 3 * 6.283; pos.push(Math.cos(a) * .012, i * .85, Math.sin(a) * .012); uv.push(.5, .02); lid.push(-1); }
    for (let k = 0; k < 3; k++) { const k2 = (k + 1) % 3; idx.push(k, k2, k + 3, k2, k2 + 3, k + 3); } v = 6;
    // leaves: golden-angle spiral up the stem, arching outward and drooping
    for (let l = 0; l < NL; l++) { const y0 = .25 + .65 * (l / (NL - 1)), yaw = l * 2.4, L = .42 - l * .03, Wd = L * .5, S = 4;
      for (let i = 0; i <= S; i++) { const t = i / S, out = t * L, up = Math.sin(t * 1.6) * L * .35 - t * t * L * .45;
        for (const sd of [-1, 1]) { const w = sd * Wd * .5, x = Math.cos(yaw) * out - Math.sin(yaw) * w, z = Math.sin(yaw) * out + Math.cos(yaw) * w;
          pos.push(x, y0 + up + Math.abs(w) * .25, z); uv.push(sd < 0 ? 0 : 1, t); lid.push(l); } }
      for (let i = 0; i < S; i++) { const a = v + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } v += (S + 1) * 2; }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('lid', new THREE.Float32BufferAttribute(lid, 1)); g.setIndex(idx);
    g.computeVertexNormals();
    const N = this.seedCount('ultra'), ofs = new Float32Array(N * 4), R = RNG(5151); for (let i = 0; i < N * 4; i++) ofs[i] = R();
    g.setAttribute('ofs', new THREE.InstancedBufferAttribute(ofs, 4)); g.instanceCount = this.seedCount(this.quality);
    const mat = new THREE.MeshStandardMaterial({ map: this.tex.green, alphaTest: .5, side: THREE.DoubleSide, roughness: .55 });
    const u = this.uniforms;
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { uTime: u.uTime, uCenter: u.uCenter, uWater: u.uWater, uFade: u.uFade, uPlayer: u.uPlayer, uGaps: u.uGaps });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 ofs; attribute float lid; uniform float uTime, uWater; uniform vec2 uCenter; uniform vec4 uPlayer; uniform vec3 uGaps[16]; varying vec3 vSC;
        ${GLSL_NOISE}
        ${TERRAIN_GLSL}`)
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x = (step(.6, fract(ofs.w * 5.3)) + vMapUv.x) * .5;')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nfloat a = ofs.z * 6.2832, c = cos(a), s = sin(a); objectNormal = vec3(c * objectNormal.x - s * objectNormal.z, objectNormal.y, s * objectNormal.x + c * objectNormal.z);')
        .replace('#include <begin_vertex>', `
          const float RS = 12.;
          vec2 wp = uCenter - RS + mod(ofs.xy * 2. * RS - (uCenter - RS), 2. * RS);
          float light = 0.; for (int i = 0; i < 16; i++) { vec3 g = uGaps[i]; light = max(light, 1. - smoothstep(g.z * .5, g.z * 1.3, length(wp - g.xy))); }
          float H = mix(.05, .55, pow(ofs.w, 1.8)) * (.8 + light * .5);
          float keep = step(fract(ofs.z * 13.1), .25 + .4 * light + .35 * rs_n(wp * .35 + 2.));
          H *= keep * (1. - smoothstep(RS * .75, RS, length(wp - uCenter)));
          float gy = rs_ground(wp); if (gy < uWater + .04 && length(wp - vec2(${POND.x.toFixed(1)}, ${POND.z.toFixed(1)})) < ${(POND.r * 1.1).toFixed(2)}) H = 0.;
          float nLeaves = 2. + floor(fract(ofs.w * 7.7) * 5.);
          vec3 q = position; if (lid >= nLeaves) q = vec3(0.);
          if (lid < 0.) q.y *= (.3 + .65 * (nLeaves - 1.) / 5.) / .85;
          float wind = sin(uTime * 1.7 + wp.x * .9 + wp.y * .6) * .03 * q.y;
          vec2 away = wp - uPlayer.xz; float push = (1. - smoothstep(uPlayer.w * .3, uPlayer.w * 1.2, length(away))) * .6;
          vec3 transformed = vec3(wp.x + (c * q.x - s * q.z + wind) * H, gy + q.y * H * (1. - push * .5) - .01, wp.y + (s * q.x + c * q.z) * H);
          transformed.xz += normalize(away + 1e-4) * push * q.y * H;
          vSC = mix(vec3(.55,.75,.45), vec3(1.05, 1.1, .8), fract(ofs.w * 3.1)) * (.75 + .4 * fract(ofs.z * 5.7));`)
        .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(transformed, 1.); gl_Position = projectionMatrix * mvPosition;')
        .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(transformed, 1.);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSC; uniform float uFade;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb *= vSC;
          { float dz = vViewPosition.z; float dith = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
            if (dz < uFade && dith > smoothstep(uFade * .35, uFade, dz)) discard; }`);
    };
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; this.scene.add(m); this.seedlings = m;
  }

  // ------------------------------------------------ boundary box
  buildBoundary() {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { uTime: this.uniforms.uTime, uColor: { value: new THREE.Color(1, .08, .05) }, uOpacity: { value: 1 } },
      vertexShader: 'varying vec3 vW; varying vec2 vUv; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform float uTime, uOpacity; uniform vec3 uColor; varying vec3 vW; varying vec2 vUv;
        void main(){ float y = vW.y; float fade = exp(-max(0., y) * .06);
          float grid = max(smoothstep(.94, 1., fract((vW.x + vW.z) * .5)), smoothstep(.94, 1., fract(y * .5 - uTime * .3)));
          float base = .18 + .5 * exp(-max(0., y) * .9);
          gl_FragColor = vec4(uColor * (base + grid * .55) * fade * uOpacity, 1.); }`,
    });
    this.boxMat = mat;
    const g = new THREE.PlaneGeometry(1, 60, 1, 1); g.translate(0, 28, 0);
    this.walls = [0, 1, 2, 3].map(i => { const m = new THREE.Mesh(g, mat); m.renderOrder = 5; m.frustumCulled = false; this.scene.add(m); return m; });
    this.placeWalls();
  }
  placeWalls() {
    const h = this.box.half;
    this.walls.forEach((m, i) => { m.scale.x = h * 2; const s = i < 2 ? 1 : -1; if (i % 2 === 0) { m.position.set(0, -4, s * h); m.rotation.y = 0; } else { m.position.set(s * h, -4, 0); m.rotation.y = Math.PI / 2; } });
  }
  // force the box (multiplayer sync): stage = number of shrinks so far, nextAt = world time of the next one
  setBox(stage, nextAt, half) { this.box.stage = stage; this.box.target = half ?? BOX_START * Math.pow(SHRINK_FACTOR, stage); this.box.nextAt = nextAt; }

  // ------------------------------------------------ floating pollen in the light
  buildMotes() {
    const N = 600, g = new THREE.BufferGeometry(), p = new Float32Array(N * 3); for (let i = 0; i < p.length; i++) p[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(1, 'rgba(255,250,220,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    const mat = new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: .03, transparent: true, depthWrite: false, opacity: .55, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    this.motes = new THREE.Points(g, mat); this.motes.frustumCulled = false; this.scene.add(this.motes);
  }

  // distant forest wall: a fog-coloured ring with a ragged crown-line top, so the far distance between trunks is humid
  // haze and not open sky
  buildHaze() {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 128; const x = c.getContext('2d'), r = RNG(66);
    x.fillStyle = '#fff'; x.beginPath(); x.moveTo(0, 128);
    for (let i = 0; i <= 1024; i += 4) { const k = i / 1024 * Math.PI * 2; x.lineTo(i, 40 + 22 * Math.sin(k * 7) * Math.sin(k * 3 + 1) + 12 * Math.sin(k * 23) + r() * 6); }
    x.lineTo(1024, 128); x.fill();
    const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.repeat.x = 6;
    const g = new THREE.CylinderGeometry(165, 165, 90, 64, 1, true); g.translate(0, 35, 0);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: this.scene.fog.color, alphaMap: t, alphaTest: .5, side: THREE.BackSide, fog: false }));
    m.renderOrder = -1; this.scene.add(m); this.haze = m;
  }
  // cheap volumetric light: soft additive beams in the canopy gaps, slanted along the sun direction
  buildShafts() {
    const geos = [], R = RNG(3131), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion().setFromUnitVectors(up, this.sunDir);
    for (const gp of this.gaps) for (let k = 0; k < 3; k++) {
      const a = R() * 6.28, d = Math.sqrt(R()) * gp.r * .6, x = gp.x + Math.cos(a) * d, z = gp.z + Math.sin(a) * d, rad = .5 + R() * 1.6, L = 34;
      const g = new THREE.CylinderGeometry(rad, rad * 1.4, L, 14, 1, true); g.translate(0, L / 2, 0); g.applyQuaternion(q); g.translate(x, terrainH(x, z) - .5, z);
      const n = g.attributes.position.count, sd = new Float32Array(n).fill(R()); g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1)); geos.push(g);
    }
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: { uTime: this.uniforms.uTime, uFogD: { value: .013 }, uNear: { value: 1 }, uCol: { value: new THREE.Color(1, .93, .75) } },
      vertexShader: `attribute float aSeed; varying vec3 vW, vN; varying float vS, vY; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vS = aSeed;
        vY = uv.y; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float uTime, uFogD, uNear; uniform vec3 uCol; varying vec3 vW, vN; varying float vS, vY;
        void main(){ vec3 V = cameraPosition - vW; float dist = length(V); V /= dist;
          float edge = pow(abs(dot(normalize(vN), V)), 2.);                      // soft round beam
          float along = smoothstep(0., .25, 1. - vY) * smoothstep(0., .12, vY);   // fade at ground and canopy
          float flick = .75 + .25 * sin(uTime * .4 + vS * 20.);
          float a = edge * along * flick * .07 * exp(-dist * uFogD * .6) * smoothstep(uNear * .5, uNear * 2., dist);
          gl_FragColor = vec4(uCol * a, 1.); }` });
    const m = new THREE.Mesh(mergeGeometries(geos), mat); m.frustumCulled = false; m.renderOrder = 3; this.scene.add(m); this.shafts = m; this.shaftMat = mat;
  }

  setQuality(q) {
    this.quality = q;
    const g = this.grass.geometry, l = this.litter.geometry;
    g.instanceCount = Math.min(g.attributes.ofs.count, { low: 8000, medium: 14000, high: 22000, ultra: 32000 }[q]);
    l.instanceCount = this.litterCount(q); this.seedlings.geometry.instanceCount = this.seedCount(q);
    const ms = { low: 1024, medium: 2048, high: 2048, ultra: 4096 }[q];
    if (this.sun.shadow.mapSize.x !== ms) { this.sun.shadow.mapSize.set(ms, ms); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
  }

  // ------------------------------------------------ per frame
  update(dt, focus, camera, scale = .2) {
    this.time += dt; this.uniforms.uTime.value = this.time;
    // boundary: shrink 8% every 2 minutes, eased over 8 s
    const B = this.box;
    if (!this.netBox && this.time >= B.nextAt) { B.stage++; B.target = BOX_START * Math.pow(SHRINK_FACTOR, B.stage); B.nextAt += B.shrinkEvery; this.onShrink && this.onShrink(B); }
    if (Math.abs(B.half - B.target) > .001) { B.half += (B.target - B.half) * Math.min(1, dt * .35); if (Math.abs(B.half - B.target) < .01) B.half = B.target; this.placeWalls(); }
    // grass field radius depends on the creature's size
    const R = Math.max(2.5, Math.min(24, scale * 30));
    this.uniforms.uR.value = R; this.uniforms.uCenter.value.set(focus.x, focus.z);
    this.uniforms.uPlayer.value.set(focus.x, focus.y, focus.z, Math.max(.05, scale * .7)); this.uniforms.uFade.value = scale * 1.3;
    // sun shadow box follows the player, size relative to the creature
    const ext = Math.max(2.2, Math.min(40, scale * 14)), sh = this.sun.shadow.camera;
    if (sh.right !== ext) { sh.left = sh.bottom = -ext; sh.right = sh.top = ext; sh.updateProjectionMatrix(); this.sun.shadow.normalBias = ext / 2048 * 2.5; this.sun.shadow.bias = -ext * .00002; }
    const texel = ext * 2 / this.sun.shadow.mapSize.x;
    const fx = Math.round(focus.x / texel) * texel, fz = Math.round(focus.z / texel) * texel;
    this.sun.position.set(fx + this.sunDir.x * 70, focus.y + this.sunDir.y * 70, fz + this.sunDir.z * 70); this.sun.target.position.set(fx, focus.y, fz);
    // fog thinner for big animals, thicker haze when tiny
    this.scene.fog.density = scale < .5 ? .02 : .013; this.shaftMat.uniforms.uFogD.value = this.scene.fog.density;
    this.shaftMat.uniforms.uNear.value = Math.max(.5, scale * 2);
    // motes drift in a box around the camera
    const mp = this.motes.geometry.attributes.position, box = Math.max(1, scale * 12), mt = this.time;
    this.motes.material.size = Math.max(.002, scale * .012);
    for (let i = 0; i < mp.count; i++) { const sx = (mp.array[i * 3] + mt * .01 + Math.sin(mt * .3 + i) * .002) % 1, sy = (mp.array[i * 3 + 1] + mt * .004) % 1, sz = mp.array[i * 3 + 2];
      mp.array[i * 3] = sx; mp.array[i * 3 + 1] = sy; }
    mp.needsUpdate = true; this.motes.scale.setScalar(box); this.motes.position.set(camera.position.x - box / 2, camera.position.y - box / 2, camera.position.z - box / 2);
  }
}
