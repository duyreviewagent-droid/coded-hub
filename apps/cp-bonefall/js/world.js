// The three.js scenery for a level: cliff surface, rocks, obstacles, grass, trees, ground, sky, lights, extras.
import * as THREE from 'three';
import { generateLevel, buildChunk, obstacleCapsules, PIECE, isGrassy } from './level.js';
import { RNG, fbm, ridged, perlin, smoothstep, clampf, vnorm, vcross, vadd, vsub, vmul, vlen, vdot } from './util.js';
import { rockH, groundH, lavaGlow, grassBlades, skyDome } from './textures.js';
import { Weather } from './particles.js';

const toLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

export function pbr(c, rough = 0.85, metal = 0) {
  return new THREE.MeshStandardMaterial({ color: Array.isArray(c) ? srgb(c[0], c[1], c[2]) : c, roughness: rough, metalness: metal });
}

function canvasTex(cv, repeat = true) {
  const t = new THREE.CanvasTexture(cv);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
}

/// World-space triplanar detail + bump, so rock never stretches, and flat tops blend to the ground texture.
export function triplanar(rockCv, topCv, { scale, top, bump, rough, color = [1, 1, 1], vertexColors = false }) {
  const m = new THREE.MeshStandardMaterial({ color: srgb(color[0], color[1], color[2]), roughness: rough, metalness: 0, vertexColors });
  // SceneKit uploads these sRGB-tagged CGImages as sRGB textures, so the shader reads linearised heights
  const lin = (cv) => { const t = canvasTex(cv); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const uni = { rockTex: { value: lin(rockCv) }, topTex: { value: lin(topCv) }, texScale: { value: scale }, topAmount: { value: top }, bumpK: { value: bump } };
  m.userData.uni = uni;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 bfW = vec4(transformed, 1.0);
        vec3 bfN = objectNormal;
        #ifdef USE_INSTANCING
          bfW = instanceMatrix * bfW;
          bfN = mat3(instanceMatrix) * bfN;
        #endif
        bfW = modelMatrix * bfW;
        vWPos = bfW.xyz;
        vWNrm = normalize(mat3(modelMatrix) * bfN);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos;
        varying vec3 vWNrm;
        uniform sampler2D rockTex;
        uniform sampler2D topTex;
        uniform float texScale;
        uniform float topAmount;
        uniform float bumpK;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 wp = vWPos;
        vec3 wn = normalize(vWNrm);
        vec3 bw = pow(abs(wn), vec3(6.0)); bw /= (bw.x + bw.y + bw.z + 0.0001);
        float s = texScale;
        float rr = texture2D(rockTex, wp.zy * s).r * bw.x + texture2D(rockTex, wp.xz * s).r * bw.y + texture2D(rockTex, wp.xy * s).r * bw.z;
        float s2 = s * 0.12;
        float macro = texture2D(rockTex, wp.zy * s2 + 0.31).r * bw.x + texture2D(rockTex, wp.xz * s2 + 0.31).r * bw.y + texture2D(rockTex, wp.xy * s2 + 0.31).r * bw.z;
        float s3 = s * 3.1;
        float fine = texture2D(rockTex, wp.zy * s3 + 0.7).r * bw.x + texture2D(rockTex, wp.xz * s3 + 0.7).r * bw.y + texture2D(rockTex, wp.xy * s3 + 0.7).r * bw.z;
        float tt = texture2D(topTex, wp.xz * s * 1.7).r * 0.6 + texture2D(topTex, wp.xz * s * 0.37 + 0.5).r * 0.4;
        float upw = smoothstep(0.6, 0.85, wn.y) * topAmount;
        float hgt = mix(rr * 0.75 + fine * 0.25, tt * 0.5, upw);
        float dist = length(vViewPosition);
        float nearK = 1.0 - smoothstep(40.0, 160.0, dist);
        float tone = mix(0.6 + 0.6 * (rr * 0.8 + fine * 0.2), 0.86 + 0.22 * tt, upw);
        tone = mix(0.85, tone, 0.35 + 0.65 * nearK);
        diffuseColor.rgb *= tone * (0.72 + 0.56 * macro);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor - (1.0 - rr) * 0.15, 0.05, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 P = -vViewPosition;
          vec3 dpdx = dFdx(P), dpdy = dFdy(P);
          float dhx = dFdx(hgt), dhy = dFdy(hgt);
          vec3 N = normal;
          vec3 r1 = cross(dpdy, N), r2 = cross(N, dpdx);
          float det = dot(dpdx, r1);
          vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
          normal = normalize(abs(det) * N - grad * bumpK * nearK * (1.0 - upw * 0.85));
        }`);
  };
  m.customProgramCacheKey = () => 'triplanar';
  return m;
}

/// Collects triangles from many little shapes into one geometry.
export class Batch {
  constructor(colors = false) { this.p = []; this.n = []; this.c = colors ? [] : null; this.i = []; }
  get count() { return this.p.length / 3; }
  vert(p, n, c) {
    this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]);
    if (this.c) this.c.push(c ? c[0] : 1, c ? c[1] : 1, c ? c[2] : 1);
    return this.count - 1;
  }
  /// A cone/cylinder from a (radius r0) to b (radius r1), capped like SCNCone.
  cone(a, b, r0, r1, sides = 10, col = null) {
    const d0 = vsub(b, a), L = Math.max(0.01, vlen(d0)), d = vmul(d0, 1 / L);
    const ref = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const s = vnorm(vcross(d, ref)), f = vcross(s, d);
    const base = this.count;
    const k = (r0 - r1) / L;
    for (let j = 0; j <= sides; j++) {
      const ang = j / sides * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
      const rad = [s[0] * ca + f[0] * sa, s[1] * ca + f[1] * sa, s[2] * ca + f[2] * sa];
      const nn = vnorm(vadd(rad, vmul(d, k)));
      this.vert(vadd(a, vmul(rad, r0)), nn, col);
      this.vert(vadd(b, vmul(rad, r1)), nn, col);
    }
    for (let j = 0; j < sides; j++) {
      const q = base + j * 2;
      this.i.push(q, q + 2, q + 1, q + 1, q + 2, q + 3);
    }
    const cap = (c, r, nrm, flip) => {
      if (r < 0.004) return;
      const ci = this.vert(c, nrm, col);
      const st = this.count;
      for (let j = 0; j <= sides; j++) {
        const ang = j / sides * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
        this.vert([c[0] + (s[0] * ca + f[0] * sa) * r, c[1] + (s[1] * ca + f[1] * sa) * r, c[2] + (s[2] * ca + f[2] * sa) * r], nrm, col);
      }
      for (let j = 0; j < sides; j++) { if (flip) this.i.push(ci, st + j + 1, st + j); else this.i.push(ci, st + j, st + j + 1); }
    };
    cap(a, r0, vmul(d, -1), false);
    cap(b, r1, d, true);
  }
  sphere(c, r, seg = 10, col = null, scale = [1, 1, 1]) {
    const base = this.count, rows = Math.max(4, seg >> 1);
    for (let y = 0; y <= rows; y++) {
      const th = y / rows * Math.PI;
      for (let x = 0; x <= seg; x++) {
        const ph = x / seg * Math.PI * 2;
        const n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
        this.vert([c[0] + n[0] * r * scale[0], c[1] + n[1] * r * scale[1], c[2] + n[2] * r * scale[2]], n, col);
      }
    }
    for (let y = 0; y < rows; y++) for (let x = 0; x < seg; x++) {
      const a = base + y * (seg + 1) + x, b = a + seg + 1;
      this.i.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    if (this.c) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.uv && this.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere();
    return g;
  }
}

export function icosphere(sub) {
  const t = (1 + Math.sqrt(5)) / 2;
  const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(vnorm);
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let s = 0; s < sub; s++) {
    const cache = new Map();
    const mid = (a, b) => {
      const key = Math.min(a, b) * 65536 + Math.max(a, b);
      if (cache.has(key)) return cache.get(key);
      v.push(vnorm(vmul(vadd(v[a], v[b]), 0.5)));
      cache.set(key, v.length - 1);
      return v.length - 1;
    };
    const nf = [];
    for (const [a, b, c] of f) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    f = nf;
  }
  return [v, f];
}

/// A unit boulder: subdivided icosahedron pushed around with noise and ridges, smooth-shaded.
function rockMesh(variant, jag, sub) {
  const [v0, f] = icosphere(sub);
  const sx = 1 + (variant % 3) * 0.14, sz = 1 - (variant % 2) * 0.12;
  const v = v0.map((p) => {
    const n1 = fbm(p[0] * 1.4 + variant * 3.1 + p[2] * 0.7, p[1] * 1.4 - p[2] * 1.1, 5, variant + 1);
    const ridge = ridged(p[0] * 2.4 + p[2], p[1] * 2.4 - p[2] * 0.6 + variant, 4, variant + 9);
    const facet = perlin(p[0] * 2 + p[2] * 1.3, p[1] * 2 - p[2] * 0.7, variant + 20);
    let r = 0.9 + n1 * 0.16 + (ridge - 0.3) * 0.22 * (0.4 + jag) - Math.abs(facet) * 0.06;
    r = clampf(r, 0.72, 1.2 + jag * 0.12);
    const q = [p[0] * r * sx, p[1] * r, p[2] * r * sz];
    if (q[1] < -0.3) q[1] = -0.3 + (q[1] + 0.3) * 0.55;
    return q;
  });
  const pos = new Float32Array(v.length * 3), nrm = new Float32Array(v.length * 3), idx = [];
  v.forEach((q, i) => pos.set(q, i * 3));
  for (const [a, b, c] of f) {
    const n = vcross(vsub(v[b], v[a]), vsub(v[c], v[a]));
    for (const k of [a, b, c]) { nrm[k * 3] += n[0]; nrm[k * 3 + 1] += n[1]; nrm[k * 3 + 2] += n[2]; }
    idx.push(a, b, c);
  }
  for (let i = 0; i < v.length; i++) {
    const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1;
    nrm[i * 3] /= l; nrm[i * 3 + 1] /= l; nrm[i * 3 + 2] /= l;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export class World {
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.lowPower = !!opts.lowPower;
    this.renderer = opts.renderer || null;
    this.pmrem = this.renderer ? new THREE.PMREMGenerator(this.renderer) : null;
    this.envRT = null;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    const sm = this.lowPower ? 1024 : 2048;
    this.sun.shadow.mapSize.set(sm, sm);
    const sc = this.sun.shadow.camera;
    sc.left = -14; sc.right = 14; sc.top = 14; sc.bottom = -14; sc.near = 1; sc.far = 120;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 2.5;
    this.sun.shadow.intensity = 0.55;   // SceneKit shadowColor alpha 0.55: shadows keep some sun
    scene.add(this.sun); scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.2);
    scene.add(this.ambient);
    this.level = null; this.map = null;
    this.chunks = new Map();
    this.chunkRoot = new THREE.Group();
    this.capsulesDirty = true; this.capsuleCache = [];
    this.blockersDirty = true; this.blockerCache = [];
    this.weather = null;
    this.sky = null;
    this.obMats = {
      bark: pbr([0.3, 0.2, 0.13], 0.95), dead: pbr([0.36, 0.32, 0.28], 0.95), needles: pbr([0.12, 0.25, 0.12], 0.9),
      snowNeedles: pbr([0.55, 0.62, 0.58], 0.9), snowTop: pbr([0.92, 0.94, 0.97], 0.8), stake: pbr([0.55, 0.4, 0.25], 0.8), tip: pbr([0.75, 0.62, 0.45], 0.6),
      cactus: pbr([0.25, 0.45, 0.2], 0.7),
    };
    const ice = pbr([0.72, 0.88, 1], 0.08); ice.transparent = true; ice.opacity = 0.85;
    this.obMats.ice = ice;
    const cr = pbr([0.65, 0.4, 1], 0.12, 0.2); cr.emissive = srgb(0.35, 0.15, 0.7); cr.emissiveIntensity = 1.2;
    this.obMats.crystal = cr;
    const cr2 = pbr([0.3, 0.9, 1], 0.12, 0.2); cr2.emissive = srgb(0.1, 0.45, 0.6); cr2.emissiveIntensity = 1.2;
    this.obMats.crystal2 = cr2;
    this.mats = [];
  }

  get sunDir() { const e = this.map.sunElev; return vnorm([0.6, Math.sin(e) * 1.4, 0.35 + Math.cos(e) * 0.3]); }

  disposeNode(n) {
    n.traverse((o) => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); });
  }

  build(m, height) {
    this.map = m;
    this.level = generateLevel(m, height);
    // clear
    for (const ch of this.chunks.values()) { this.chunkRoot.remove(ch.node); this.disposeNode(ch.node); }
    this.chunks.clear();
    while (this.chunkRoot.children.length) this.chunkRoot.remove(this.chunkRoot.children[0]);
    while (this.root.children.length) { const c = this.root.children[0]; this.root.remove(c); this.disposeNode(c); }
    if (this.weather) { this.weather.dispose(this.scene); this.weather = null; }
    for (const mt of this.mats) mt.dispose();
    this.mats = [];

    // sky and fog
    const skyTex = new THREE.CanvasTexture(skyDome(m, this.sunDir));
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const skyR = Math.max(3500, height * 2.6);
    const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false });
    this.mats.push(skyMat);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(skyR, 48, 24), skyMat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.root.add(this.sky);
    const fc = mix3(m.fog, m.skyHorizon, 0.6);
    this.scene.fog = new THREE.Fog(srgb(fc[0], fc[1], fc[2]), 70, 900 + height * 0.9);
    this.scene.background = srgb(fc[0], fc[1], fc[2]);

    // lights
    this.sun.color = srgb(m.sun[0], m.sun[1], m.sun[2]);
    this.sun.intensity = 3.2;
    const ac = mix3(m.skyTop, m.fog, 0.5);
    this.ambient.color = srgb(ac[0], ac[1], ac[2]);
    this.ambient.intensity = 0.12 * 3.2 / 2.1;   // Mac ambient 120 vs sun 2100
    // Mac: the sky image is also the lighting environment (intensity 0.9). Light the scene with the same sky,
    // pre-filtered from a cube render of the dome, at the scale the sun and ambient use here (Mac sun 2100 -> 3.2).
    if (this.pmrem) {
      const envScene = new THREE.Scene();
      envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 64, 32), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, toneMapped: false })));
      if (this.envRT) this.envRT.dispose();
      this.envRT = this.pmrem.fromScene(envScene, 0, 0.1, 100);
      envScene.children[0].geometry.dispose(); envScene.children[0].material.dispose();
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = 0.9 * 3.2 / 2.1 / Math.PI;
      this.hemi.intensity = 0;
    } else {
      this.hemi.color = srgb(...mix3(m.skyTop, m.skyHorizon, 0.4));
      this.hemi.groundColor = srgb(...mix3(m.ground, m.fog, 0.3));
      this.hemi.intensity = 1.05;
    }
    this.placeSun([0, height, 0]);

    // materials shared by every chunk
    const T = (mt) => { this.mats.push(mt); return mt; };
    this.rockMat = T(triplanar(rockH(m.style), groundH(m.groundStyle), { scale: 0.22, top: 1, bump: 1.4, rough: m.style === 3 ? 0.35 : 0.9, vertexColors: true }));
    this.groundMat = T(triplanar(groundH(m.groundStyle), groundH(m.groundStyle), { scale: 0.3, top: 1, bump: 0.35, rough: m.groundStyle === 3 ? 0.5 : 0.95, vertexColors: true }));
    if (m.extra === 'lava') {
      const lt = canvasTex(lavaGlow());
      lt.colorSpace = THREE.SRGBColorSpace;
      this.groundMat.emissiveMap = lt;
      this.groundMat.emissive = new THREE.Color(1, 1, 1);
      this.groundMat.emissiveIntensity = 1.6;
    }
    const bc = mul3(mix3(m.rock, m.rock2, 0.6), 0.95);
    this.boulderMat = T(triplanar(rockH(m.style), groundH(m.groundStyle), { scale: 0.45, top: m.groundStyle === 3 ? 0.8 : 0.25, bump: 1.6,
      rough: m.style === 3 ? 0.3 : (m.style === 4 ? 0.4 : 0.88), color: bc }));
    this.spikeMat = T(triplanar(rockH(m.style), rockH(m.style), { scale: 0.6, top: 0, bump: 1.2, rough: 0.8, color: mix3(m.rock, m.rock2, 0.4) }));
    const gt = canvasTex(grassBlades(), false);
    gt.colorSpace = THREE.SRGBColorSpace;
    this.grassMat = T(new THREE.MeshStandardMaterial({ map: gt, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, alphaTest: 0.45 }));
    // SceneKit lights both faces of the tufts with the same up normal; three would flip it on the back faces
    this.grassMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize( vNormal );'); };
    this.rockMeshes = [];
    for (let v = 0; v < 6; v++) this.rockMeshes.push([rockMesh(v, m.jagged, 3), rockMesh(v, m.jagged, 2)]);

    // the whole cliff at low detail, sunk slightly so streamed detail chunks draw over it
    const p = this.level.profile;
    const X = Math.max(2500, height * 0.5);
    const rockB = new Batch(true), groundB = new Batch(true);
    // mitred sink: at each profile joint push along the averaged normal so neighbouring strips meet without cracks
    const segN = [];
    for (let i = 0; i < p.length - 1; i++) { const dz = p[i + 1][0] - p[i][0], dy = p[i + 1][1] - p[i][1], l = Math.hypot(dz, dy) || 1; segN.push([dz / l, -dy / l]); }
    const jointSink = (j) => {
      const a = segN[Math.max(0, j - 1)], b = segN[Math.min(segN.length - 1, j)];
      let ny = a[0] + b[0], nz = a[1] + b[1]; const l = Math.hypot(ny, nz) || 1; ny /= l; nz /= l;
      const k = 1.2 / Math.max(0.35, ny * b[0] + nz * b[1]);
      return [0, ny * k, nz * k];
    };
    for (let i = 0; i < p.length - 1; i++) {
      const isGround = i === p.length - 2;
      this.strip(isGround ? groundB : rockB, p[i], p[i + 1], isGround || i === 0, X, false, 0, [jointSink(i), jointSink(i + 1)]);
    }
    for (const [b, mt] of [[rockB, this.rockMat], [groundB, this.groundMat]]) {
      if (!b.count) continue;
      const mesh = new THREE.Mesh(b.geometry(), mt);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.root.add(mesh);
    }
    this.root.add(this.chunkRoot);
    this.capsulesDirty = true; this.blockersDirty = true;
    const rng = new RNG(m.seed + 5);
    this.addTrees(m, rng);
    this.addBackdrop(m, height, rng);

    if (m.extra === 'sea') {
      const sm = pbr([0.1, 0.32, 0.45], 0.12, 0.1);
      sm.transparent = true; sm.opacity = 0.92;
      this.mats.push(sm);
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(3000, 2000), sm);
      sea.rotation.x = -Math.PI / 2;
      sea.position.set(0, 0.25, this.level.baseZ + 45 + 1000);
      sea.receiveShadow = true;
      this.root.add(sea);
    } else if (m.extra === 'snow' || m.extra === 'dust') {
      this.weather = new Weather(this.scene, m.extra, m.extra === 'snow' ? [1, 1, 1] : mul3(m.ground, 1.2), this.lowPower);
    }
  }

  placeSun(focus) {
    const d = this.sunDir;
    this.sun.position.set(focus[0] + d[0] * 50, focus[1] + d[1] * 50, focus[2] + d[2] * 50);
    this.sun.target.position.set(focus[0], focus[1], focus[2]);
    this.focus = focus;
  }

  /// A grid strip across x over one profile segment, displaced with noise and tinted per vertex.
  strip(B, a, b, ground, X = 70, fine = true, sink = 0, sinkEnds = null) {
    const dz = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.max(0.01, Math.sqrt(dz * dz + dy * dy));
    const d = [0, dy / len, dz / len], n = [0, dz / len, -dy / len];
    const steep = Math.abs(dy) / len;
    const alongStep = fine ? 0.8 : Math.max(12, len / 30);
    const nv = Math.max(2, Math.ceil(len / alongStep) + 1);
    const xs = [];
    let x = -X;
    while (x < X) { xs.push(x); x += fine ? (Math.abs(x) < 16 ? 0.8 : 3) : (Math.abs(x) < 100 ? 25 : 120); }
    xs.push(X);
    const nu = xs.length;
    const m = this.map;
    const pos = new Float32Array(nu * nv * 3);
    const base0 = B.count;
    const cols = [], uvs = [];
    for (let j = 0; j < nv; j++) {
      const s = j / (nv - 1) * len;
      const endFade = smoothstep(0, 0.9, Math.min(s, len - s));
      const by = a[1] + d[1] * s, bz = a[0] + d[2] * s;
      for (let i = 0; i < nu; i++) {
        const xx = xs[i];
        let amp = ground ? 0.08 : (0.12 + steep * 0.18);
        amp += smoothstep(10, 40, Math.abs(xx)) * (ground ? 0.3 : 2.2);
        const nz = fbm(xx * 0.18, (by + bz) * 0.18, 4, 3);
        const off = nz * amp * endFade - sink;
        const k = (j * nu + i) * 3;
        pos[k] = xx + n[0] * off; pos[k + 1] = by + n[1] * off; pos[k + 2] = bz + n[2] * off;
        if (sinkEnds) { const u = s / len, A = sinkEnds[0], Bq = sinkEnds[1]; pos[k + 1] -= A[1] + (Bq[1] - A[1]) * u; pos[k + 2] -= A[2] + (Bq[2] - A[2]) * u; }
        uvs.push(xx / (ground ? 5 : 3.5), (bz * 0.3 - by) / (ground ? 5 : 3.5));
        const mixN = fbm(xx * 0.07 + 11, (by + bz * 0.5) * 0.09, 3, 8) * 0.5 + 0.5;
        let c = mix3(m.rock, m.rock2, mixN);
        if (ground) c = mix3(m.ground, mul3(m.ground, 0.8), mixN);
        else if (n[1] > 0.82) c = mix3(m.top, mul3(m.top, 0.82), mixN);
        else if (n[1] > 0.55) c = mix3(c, m.top, smoothstep(0.55, 0.82, n[1]) * 0.7);
        cols.push(toLin(c[0]), toLin(c[1]), toLin(c[2]));
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const L = (j * nu + Math.max(0, i - 1)) * 3, R = (j * nu + Math.min(nu - 1, i + 1)) * 3;
        const D = (Math.max(0, j - 1) * nu + i) * 3, U = (Math.min(nv - 1, j + 1) * nu + i) * 3;
        const ax = pos[R] - pos[L], ay = pos[R + 1] - pos[L + 1], az = pos[R + 2] - pos[L + 2];
        const bx = pos[U] - pos[D], by = pos[U + 1] - pos[D + 1], bz = pos[U + 2] - pos[D + 2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        if (nx * n[0] + ny * n[1] + nz * n[2] < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const ln = Math.hypot(nx, ny, nz);
        const k = (j * nu + i) * 3;
        B.p.push(pos[k], pos[k + 1], pos[k + 2]);
        if (ln > 1e-6) B.n.push(nx / ln, ny / ln, nz / ln); else B.n.push(n[0], n[1], n[2]);
        B.c.push(cols[k], cols[k + 1], cols[k + 2]);
        if (!B.uv) B.uv = [];
        B.uv.push(uvs[(j * nu + i) * 2], uvs[(j * nu + i) * 2 + 1]);
      }
    }
    // winding so the front face points along n
    const tri = (i0, i1, i2) => {
      const p0 = i0 * 3, p1 = i1 * 3, p2 = i2 * 3;
      const ux = pos[p1] - pos[p0], uy = pos[p1 + 1] - pos[p0 + 1], uz = pos[p1 + 2] - pos[p0 + 2];
      const vx = pos[p2] - pos[p0], vy = pos[p2 + 1] - pos[p0 + 1], vz = pos[p2 + 2] - pos[p0 + 2];
      return (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
    };
    const flip = tri(0, nu, 1) < 0;
    for (let j = 0; j < nv - 1; j++) {
      for (let i = 0; i < nu - 1; i++) {
        const a0 = j * nu + i, a1 = a0 + 1, b0 = (j + 1) * nu + i, b1 = b0 + 1;
        if (!flip) B.i.push(base0 + a0, base0 + b0, base0 + a1, base0 + a1, base0 + b0, base0 + b1);
        else B.i.push(base0 + a0, base0 + a1, base0 + b0, base0 + a1, base0 + b1, base0 + b0);
      }
    }
  }

  // ------------------------------------------------------------ streaming

  /// Things the camera shouldn't sit behind or inside: every big capsule plus tree foliage.
  get camBlockers() {
    if (this.blockersDirty) {
      const out = [];
      for (const ch of this.chunks.values()) { for (const c of ch.capsules) if (c.r > 0.2) out.push(c); for (const f of ch.foliage) out.push(f); }
      this.blockerCache = out; this.blockersDirty = false;
    }
    return this.blockerCache;
  }
  /// Every collision capsule in the loaded chunks.
  get capsules() {
    if (this.capsulesDirty) {
      const out = [];
      for (const ch of this.chunks.values()) for (const c of ch.capsules) out.push(c);
      this.capsuleCache = out; this.capsulesDirty = false;
    }
    return this.capsuleCache;
  }

  /// Loads detail chunks near `focus` (and `cam`), unloads far ones. `budget` limits new chunks per call.
  stream(focus, cam, budget = 2) {
    const L = this.level, p = L.profile, R = 170;
    const want = [];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      const lo = Math.min(a[1], b[1]) - R, hi = Math.max(a[1], b[1]) + R;
      if (!((focus[1] > lo && focus[1] < hi) || (cam[1] > lo && cam[1] < hi))) continue;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const np = L.pieces(i);
      for (let k = 0; k < np; k++) {
        const t = Math.min(1, (k + 0.5) * PIECE / Math.max(len, 0.01));
        const cz = a[0] + (b[0] - a[0]) * t, cy = a[1] + (b[1] - a[1]) * t;
        const dd = Math.min(Math.hypot(cy - focus[1], cz - focus[2]), Math.hypot(cy - cam[1], cz - cam[2]));
        if (dd < R) want.push([i * 10000 + k, dd]);
      }
    }
    const wantSet = new Set(want.map((w) => w[0]));
    for (const [key, live] of this.chunks) {
      if (wantSet.has(key)) continue;
      const i = Math.floor(key / 10000), k = key % 10000;
      const a = p[i], b = p[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const t = Math.min(1, (k + 0.5) * PIECE / Math.max(len, 0.01));
      const cz = a[0] + (b[0] - a[0]) * t, cy = a[1] + (b[1] - a[1]) * t;
      if (Math.hypot(cy - focus[1], cz - focus[2]) > R + 90 && Math.hypot(cy - cam[1], cz - cam[2]) > R + 90) {
        this.chunkRoot.remove(live.node);
        this.disposeNode(live.node);
        this.chunks.delete(key);
        this.capsulesDirty = true; this.blockersDirty = true;
      }
    }
    want.sort((x, y) => x[1] - y[1]);
    let built = 0;
    for (const [key] of want) {
      if (this.chunks.has(key)) continue;
      if (built >= budget) break;
      const i = Math.floor(key / 10000), k = key % 10000;
      const ch = buildChunk(L, this.map, i, k);
      const node = this.chunkNode(ch, i, k);
      this.chunkRoot.add(node);
      const foliage = ch.obstacles.filter((o) => o.kind === 'pine').map((o) => ({ a: vadd(o.base, vmul(o.dir, o.len * 0.3)), b: vadd(o.base, vmul(o.dir, o.len * 0.95)), r: o.len * 0.26, sharp: 0, hard: 1, wood: false }));
      this.chunks.set(key, { node, capsules: ch.capsules, foliage });
      this.capsulesDirty = true; this.blockersDirty = true;
      built++;
    }
    return built;
  }

  chunkNode(ch, i, k) {
    const node = new THREE.Group();
    const p = this.level.profile;
    const a = p[i], b = p[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const t0 = k * PIECE / len, t1 = Math.min(1, (k + 1) * PIECE / len);
    const isGround = i === p.length - 2;
    const lerp = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const sb = new Batch(true);
    this.strip(sb, lerp(t0), lerp(t1), isGround || i === 0, 70, true, 0);
    const sm = new THREE.Mesh(sb.geometry(), isGround ? this.groundMat : this.rockMat);
    sm.receiveShadow = true;
    node.add(sm);
    // rocks: instanced per variant, high detail near the fall line, low detail further out
    if (ch.rocks.length) {
      const groups = new Map();
      for (const r of ch.rocks) {
        const lod = (Math.abs(r.c[0]) < 14 || r.r > 1.2) ? 0 : 1;
        const key = r.variant * 2 + lod;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(r);
      }
      const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), ax = new THREE.Vector3(), pv = new THREE.Vector3(), sv = new THREE.Vector3();
      for (const [key, list] of groups) {
        const geo = this.rockMeshes[key >> 1][key & 1];
        const im = new THREE.InstancedMesh(geo, this.boulderMat, list.length);
        im.userData.shared = true;
        list.forEach((r, j) => {
          ax.set(r.axis[0], r.axis[1], r.axis[2]);
          q.setFromAxisAngle(ax, r.angle);
          mtx.compose(pv.set(r.c[0], r.c[1], r.c[2]), q, sv.set(r.r, r.r, r.r));
          im.setMatrixAt(j, mtx);
        });
        im.castShadow = true; im.receiveShadow = true;
        im.computeBoundingSphere();
        node.add(im);
      }
    }
    if (ch.obstacles.length) this.obstacleMeshes(ch.obstacles, node);
    if (ch.grass.length) node.add(this.grassMesh(ch.grass, i * 10000 + k));
    return node;
  }

  obstacleMeshes(obs, node) {
    const M = this.obMats, batches = new Map();
    const B = (mat) => { if (!batches.has(mat)) batches.set(mat, new Batch()); return batches.get(mat); };
    const snowy = this.map.groundStyle === 3;
    for (const o of obs) {
      const caps = obstacleCapsules(o);
      switch (o.kind) {
        case 'pine': {
          B(M.bark).cone(caps[0].a, caps[0].b, o.r, o.r * 0.4, 10);
          for (let j = 1; j < caps.length; j++) B(M.bark).cone(caps[j].a, caps[j].b, 0.07, 0.03, 5);
          for (let k = 0; k < 4; k++) {
            const h = o.len * (0.3 + k * 0.17);
            const rr = (1 - k * 0.2) * o.len * 0.3 + 0.4;
            const base = vadd(o.base, vmul(o.dir, h));
            B(snowy && k === 3 ? M.snowTop : (snowy ? M.snowNeedles : M.needles)).cone(base, vadd(base, vmul(o.dir, o.len * 0.34)), rr, 0, 9);
          }
          break;
        }
        case 'deadTree':
          B(M.dead).cone(caps[0].a, caps[0].b, o.r, o.r * 0.3, 7);
          for (let j = 1; j < caps.length; j++) B(M.dead).cone(caps[j].a, caps[j].b, 0.08, 0.005, 5);
          break;
        case 'stake': {
          const c = caps[0];
          const mid = vadd(c.a, vmul(vsub(c.b, c.a), 0.8));
          B(M.stake).cone(c.a, mid, o.r, o.r, 7);
          B(M.tip).cone(mid, c.b, o.r, 0.003, 7);
          break;
        }
        case 'cactus':
          for (const c of caps) { B(M.cactus).cone(c.a, c.b, c.r, c.r, 12); B(M.cactus).sphere(c.a, c.r, 12); B(M.cactus).sphere(c.b, c.r, 12); }
          break;
        case 'icicle': B(M.ice).cone(o.base, vadd(o.base, vmul(o.dir, o.len)), o.r, 0.005, 8); break;
        case 'rockSpike': B(this.spikeMat).cone(o.base, vadd(o.base, vmul(o.dir, o.len)), o.r, 0.01, 7); break;
        case 'crystal': {
          for (let i = 0; i + 1 < caps.length; i += 2) {
            const body = caps[i], tip = caps[i + 1];
            const sd = o.seed; // [hi, lo]
            const mod = ((sd[0] % 3) * (4294967296 % 3) + (sd[1] % 3) + i) % 3;
            const mt = mod === 0 ? M.crystal2 : M.crystal;
            B(mt).cone(body.a, body.b, body.r, body.r, 6);
            B(mt).cone(tip.a, tip.b, body.r, 0.005, 6);
          }
          break;
        }
      }
    }
    for (const [mat, b] of batches) {
      const mesh = new THREE.Mesh(b.geometry(), mat);
      mesh.castShadow = true; mesh.receiveShadow = mat !== M.ice;
      node.add(mesh);
    }
  }

  grassMesh(tufts, seed) {
    const rng = new RNG(seed + 77);
    const n = tufts.length * 12;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), UV = new Float32Array(n * 2), C = new Float32Array(n * 3);
    const idx = new Uint32Array(tufts.length * 18);
    let vi = 0, ii = 0;
    for (const [p, tint] of tufts) {
      const h = rng.range(0.25, 0.6), w = rng.range(0.35, 0.65);
      const th = rng.range(0, Math.PI);
      const lx = rng.range(-0.1, 0.1), lz = rng.range(-0.1, 0.1);
      const k1 = rng.range(0.75, 1.2);
      const c = [tint[0] * k1 + rng.range(0, 0.06), tint[1] * k1 + rng.range(0, 0.05), tint[2] * k1];
      for (let k = 0; k < 3; k++) {
        const a = th + k * Math.PI / 3;
        const dx = Math.cos(a) * w / 2, dz = Math.sin(a) * w / 2;
        const base = vi;
        const pts = [[p[0] - dx, p[1], p[2] - dz], [p[0] + dx, p[1], p[2] + dz], [p[0] + dx + lx, p[1] + h, p[2] + dz + lz], [p[0] - dx + lx, p[1] + h, p[2] - dz + lz]];
        for (let q = 0; q < 4; q++) {
          P.set(pts[q], vi * 3); N[vi * 3 + 1] = 1;
          UV[vi * 2] = q === 0 || q === 3 ? 0 : 1; UV[vi * 2 + 1] = q < 2 ? 0 : 1;
          const shade = q < 2 ? 0.78 : 1.05;
          C[vi * 3] = toLin(Math.min(1, c[0] * shade)); C[vi * 3 + 1] = toLin(Math.min(1, c[1] * shade)); C[vi * 3 + 2] = toLin(Math.min(1, c[2] * shade));
          vi++;
        }
        idx.set([base, base + 1, base + 2, base, base + 2, base + 3], ii); ii += 6;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
    g.setAttribute('color', new THREE.BufferAttribute(C, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, this.grassMat);
    return mesh;
  }

  // ------------------------------------------------------------ trees and backdrop

  addTrees(m, rng) {
    const snowy = m.groundStyle === 3;
    if (!(isGrassy(m.top) || isGrassy(m.ground) || snowy)) return;
    const bark = new Batch(), needles = new Batch(), snowB = new Batch();
    const tree = (p, s) => {
      const yaw = rng.range(0, 6);
      bark.cone([p[0], p[1], p[2]], [p[0], p[1] + 2 * s, p[2]], 0.16 * s, 0.16 * s, 8);
      for (let k = 0; k < 4; k++) {
        const r = (1.6 - k * 0.33) * s, h = (2.2 - k * 0.3) * s;
        const y0 = p[1] + (1.5 + k * 1.05) * s;
        (snowy && k === 3 ? snowB : needles).cone([p[0], y0, p[2]], [p[0], y0 + h, p[2]], r, 0, 9);
      }
      return yaw;
    };
    const H = this.level.height;
    for (let q = 0; q < 70; q++) {
      const side = rng.chance(0.5) ? 1 : -1;
      const x = side * rng.range(6, 70), z = rng.range(-60, -5);
      tree([x, H - 0.1, z], rng.range(0.8, 1.5));
    }
    for (let q = 0; q < 140; q++) {
      const side = rng.chance(0.5) ? 1 : -1;
      const x = side * rng.range(14, 150), z = this.level.baseZ + rng.range(20, 300);
      tree([x, -0.1, z], rng.range(0.9, 1.8));
    }
    const nm = pbr(snowy ? [0.55, 0.62, 0.58] : [0.13, 0.26, 0.13], 0.9);
    this.mats.push(nm);
    for (const [b, mt] of [[bark, this.obMats.bark], [needles, nm], [snowB, this.obMats.snowTop]]) {
      if (!b.count) continue;
      const mesh = new THREE.Mesh(b.geometry(), mt);
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.root.add(mesh);
    }
  }

  /// A ring of ridged mountains around the valley, and a second, paler one behind it.
  addBackdrop(m, height) {
    const center = [0, 0, this.level.baseZ * 0.5];
    const sc = Math.max(1, height / 1500);
    const rings = [[0, 2200 * sc, 300 * sc, 900 * sc, 0.35], [1, 3800 * sc, 600 * sc, 1600 * sc, 0.6]];
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, vertexColors: true, side: THREE.DoubleSide });
    this.mats.push(mat);
    for (const [ring, R, hMin, hMax, tint] of rings) {
      const seg = 220;
      const P = [], N = [], C = [], I = [];
      const snowLine = m.groundStyle === 3 || m.style === 3 ? 0.35 : 0.8;
      const seed = (m.seed | 0) + ring;
      for (let i = 0; i <= seg; i++) {
        const a = i / seg * 2 * Math.PI;
        const dir = [Math.sin(a), 0, Math.cos(a)];
        const rid = ridged(Math.cos(a) * 3 + ring * 7, Math.sin(a) * 3, 5, seed);
        const hgt = hMin + (hMax - hMin) * rid + height * 0.7;
        P.push(center[0] + dir[0] * R, center[1] - 10, center[2] + dir[2] * R);
        P.push(center[0] + dir[0] * (R + hgt * 0.6), center[1] + hgt, center[2] + dir[2] * (R + hgt * 0.6));
        const nn = vnorm([-dir[0], 0.6, -dir[2]]);
        N.push(...nn, ...nn);
        const rc = mix3(mix3(m.rock2, m.rock, 0.4), m.fog, tint);
        const scc = mix3([0.92, 0.94, 0.97], m.fog, tint * 0.6);
        C.push(toLin(rc[0] * 0.8), toLin(rc[1] * 0.8), toLin(rc[2] * 0.8));
        const t = rid > snowLine ? scc : rc;
        C.push(toLin(t[0]), toLin(t[1]), toLin(t[2]));
      }
      for (let i = 0; i < seg; i++) { const a = i * 2; I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
      g.setIndex(I);
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      this.root.add(mesh);
    }
  }

  /// Per frame: sky follows the camera, weather follows the action.
  update(dt, camPos) {
    if (this.sky) this.sky.position.copy(camPos);
    if (this.weather && this.focus) this.weather.update(dt, [this.focus[0], this.focus[1] + 14, this.focus[2]]);
  }
}
