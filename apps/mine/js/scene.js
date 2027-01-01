// Mine a Mountain — sky, sun, the valley around the mountain, forest, base camp, and the rock material.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rockTextures, grassTexture, woodTexture, barkTexture } from './tex.js';
import { rng, CAMP, X0 } from './world.js';

export const U = {   // shared shader uniforms
  uCam: { value: new THREE.Vector3() }, uTgt: { value: new THREE.Vector3() }, uCut: { value: 0 },
  uTime: { value: 0 },
};

const TRI = /* glsl */`
vec3 triW(vec3 n){ vec3 w = pow(abs(n), vec3(5.0)); return w / (w.x + w.y + w.z); }
vec3 triTex(sampler2D t, vec3 p, vec3 w, float s){ return texture2D(t, p.zy*s).rgb*w.x + texture2D(t, p.xz*s).rgb*w.y + texture2D(t, p.xy*s).rgb*w.z; }
bool cutaway(vec3 p){
  if (uCut <= 0.0) return false;
  vec3 seg = uTgt - uCam; float L2 = max(dot(seg, seg), 1e-4);
  float t = clamp(dot(p - uCam, seg) / L2, 0.0, 1.0);
  float r = uCut * (1.0 - smoothstep(0.78, 0.98, t));
  return length(p - (uCam + seg * t)) < r;
}`;

export function terrainMaterial() {
  const rock = rockTextures(512), grass = grassTexture(512);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0.0, side: THREE.DoubleSide, shadowSide: THREE.FrontSide });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, { tRock: { value: rock.albedo }, tRockN: { value: rock.normal }, tGrass: { value: grass.albedo }, tGrassN: { value: grass.normal } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aInfo; varying vec3 vWPos; varying vec3 vWNrm; varying vec4 vInfo;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWNrm = normalize(mat3(modelMatrix) * objectNormal); vInfo = aInfo;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D tRock, tRockN, tGrass, tGrassN; uniform vec3 uCam, uTgt; uniform float uCut, uTime; varying vec3 vWPos; varying vec3 vWNrm; varying vec4 vInfo;' + TRI)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (cutaway(vWPos)) discard;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 nW = normalize(vWNrm);
        vec3 tw = triW(nW);
        float big = texture2D(tRock, vWPos.xz * 0.021).r;
        vec3 rk = triTex(tRock, vWPos, tw, 0.31) * 0.7 + triTex(tRock, vWPos, tw, 0.083) * 0.6;
        diffuseColor.rgb *= rk * (0.78 + 0.5 * big) * 1.55;
        float surf = vInfo.z;
        float grassW = surf * smoothstep(0.62, 0.86, nW.y) * (1.0 - smoothstep(19.0, 25.0, vWPos.y + big * 6.0));
        vec3 gr = texture2D(tGrass, vWPos.xz * 0.21).rgb * (0.85 + 0.3 * big);
        gr = mix(gr, gr * vec3(1.15, 1.0, 0.7), smoothstep(10.0, 20.0, vWPos.y));      // drier higher up
        diffuseColor.rgb = mix(diffuseColor.rgb, gr * 0.85, grassW);
        float dirtW = surf * (1.0 - grassW) * smoothstep(0.35, 0.6, nW.y) * (1.0 - smoothstep(14.0, 24.0, vWPos.y)) * 0.6;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.27, 0.2, 0.14) * rk * 1.6, dirtW);
        float snow = smoothstep(0.42, 0.75, nW.y) * smoothstep(25.0, 29.5, vWPos.y + big * 5.0) * max(surf, 0.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.99) * (0.9 + 0.1 * rk.r), snow);
        if (!gl_FrontFacing) diffuseColor.rgb = vec3(0.045, 0.038, 0.032);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.6, snow);`)
      .replace('#include <normal_fragment_maps>', `
        {
          vec3 nn = gl_FrontFacing ? nW : -nW;
          vec3 w2 = triW(nn);
          vec2 a = texture2D(tRockN, vWPos.zy * 0.31).xy * 2.0 - 1.0;
          vec2 b = texture2D(tRockN, vWPos.xz * 0.31).xy * 2.0 - 1.0;
          vec2 c = texture2D(tRockN, vWPos.xy * 0.31).xy * 2.0 - 1.0;
          vec2 bg = texture2D(tGrassN, vWPos.xz * 0.21).xy * 2.0 - 1.0;
          b = mix(b, bg, grassW);
          float k = 0.9 * (1.0 - snow * 0.7);
          vec3 pn = nn + (vec3(0.0, a.y, a.x) * w2.x + vec3(b.x, 0.0, b.y) * w2.y + vec3(c.x, c.y, 0.0) * w2.z) * k;
          normal = normalize((viewMatrix * vec4(normalize(pn), 0.0)).xyz);
        }`)
      .replace('#include <aomap_fragment>', `
        {
          float skyv = mix(0.03, 1.0, pow(vInfo.y, 1.4));
          float occ = vInfo.x * skyv;
          reflectedLight.indirectDiffuse *= occ;
          reflectedLight.indirectSpecular *= occ;
        }`);
  };
  return m;
}

// sky + sun + ambient. setTime(t) with t in hours (0..24)
export function makeSky(scene, renderer) {
  const sky = new Sky(); sky.scale.setScalar(4000);
  const su = sky.material.uniforms;
  su.turbidity.value = 4.5; su.rayleigh.value = 1.4; su.mieCoefficient.value = 0.004; su.mieDirectionalG.value = 0.82;
  scene.add(sky);
  const sun = new THREE.DirectionalLight(0xfff1dd, 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = -34; sc.right = 34; sc.top = 34; sc.bottom = -34; sc.near = 1; sc.far = 260;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xbfd8ff, 0x5a4a3a, 0.55);
  scene.add(hemi);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); const envSky = new Sky(); envSky.scale.setScalar(1000); envScene.add(envSky);
  Object.assign(envSky.material.uniforms.turbidity, su.turbidity);
  let envRT = null, lastEnvT = -99;
  const sunDir = new THREE.Vector3();
  const api = {
    sky, sun, hemi, sunDir, night: 0,
    setTime(t, focus) {
      // the sun swings across the southern sky
      const a = (t - 6) / 12 * Math.PI;           // 0 at 6:00, pi at 18:00
      const el = Math.sin(a) * 0.95, az = Math.cos(a);
      sunDir.set(az * 0.85, el, 0.45 + 0.2 * (1 - Math.abs(el))).normalize();
      const up = Math.max(sunDir.y, -0.3);
      su.sunPosition.value.copy(sunDir);
      const day = THREE.MathUtils.smoothstep(up, -0.12, 0.25);
      api.night = 1 - day;
      su.rayleigh.value = 0.6 + 2.2 * (1 - THREE.MathUtils.smoothstep(up, 0.0, 0.5));
      // moon light at night (from the other side), warm low sun at dawn/dusk
      const low = 1 - THREE.MathUtils.smoothstep(up, 0.02, 0.4);
      sun.color.setRGB(1, 0.95 - low * 0.35, 0.88 - low * 0.55);
      sun.intensity = 3.4 * day + 0.0;
      const ld = up > -0.05 ? sunDir : new THREE.Vector3(-sunDir.x, Math.abs(sunDir.y) + 0.4, -sunDir.z).normalize();
      if (up <= -0.05) { sun.color.setRGB(0.55, 0.65, 0.95); sun.intensity = 0.32; }
      sun.position.copy(focus).addScaledVector(ld, 120); sun.target.position.copy(focus);
      hemi.intensity = 0.08 + 0.32 * day;
      hemi.color.setRGB(0.55 + 0.2 * day, 0.68 + 0.15 * day, 1.0);
      renderer.toneMappingExposure = 0.55 + 0.1 * day;
      scene.fog.color.setRGB(0.55 * day + 0.03, 0.66 * day + 0.04, 0.8 * day + 0.07).lerp(new THREE.Color(0.9, 0.6, 0.45), low * day * 0.4);
      scene.environmentIntensity = 0.05 + 0.32 * day;
      if (Math.abs(t - lastEnvT) > 0.25) {     // re-bake reflections now and then
        lastEnvT = t;
        envSky.material.uniforms.sunPosition.value.copy(sunDir);
        envSky.material.uniforms.rayleigh.value = su.rayleigh.value;
        envSky.material.uniforms.mieCoefficient.value = su.mieCoefficient.value;
        const nrt = pmrem.fromScene(envScene, 0, 0.1, 2000);
        scene.environment = nrt.texture;
        if (envRT) envRT.dispose(); envRT = nrt;
      }
    },
  };
  return api;
}

// the valley beyond the dig site, rising to far peaks; with a square hole where the voxel mountain sits
export function makeFarLand(scene, seed) {
  const sn = new SimplexNoise({ random: rng(seed + 5) });
  const S = 9, HALF = 900, N = Math.round(HALF * 2 / S);
  const inner = -X0;  // 36
  const h = (x, z) => {
    const d = Math.max(Math.abs(x), Math.abs(z));
    const near = THREE.MathUtils.smoothstep(d, inner, inner + 60);
    const far = THREE.MathUtils.smoothstep(Math.hypot(x, z), 220, 650);
    let r = 0, a = 1, f = 0.004;
    for (let o = 0; o < 5; o++) { r += (1 - Math.abs(sn.noise(x * f, z * f))) ** 2 * a; a *= 0.5; f *= 2.05; }
    return near * (sn.noise(x * 0.02, z * 0.02) * 3 + 2) + far * r * 190 + near * (1 - far) * sn.noise(x * 0.008, z * 0.008) * 14;
  };
  const pos = [], col = [], idx = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    let x = -HALF + i * S, z = -HALF + j * S, y = (Math.max(Math.abs(x), Math.abs(z)) <= inner + 0.01) ? -0.25 : h(x, z);
    if (Math.max(Math.abs(x), Math.abs(z)) <= inner + 0.01) { x *= 34.8 / inner; z *= 34.8 / inner; }
    pos.push(x, y, z);
    const sn2 = 0.5 + 0.5 * sn.noise(x * 0.05, z * 0.05);
    const rockiness = THREE.MathUtils.smoothstep(y, 40, 90), snow = THREE.MathUtils.smoothstep(y, 120, 160);
    const c = new THREE.Color(0.2 + 0.08 * sn2, 0.28 + 0.08 * sn2, 0.13).lerp(new THREE.Color(0.36, 0.35, 0.34), rockiness).lerp(new THREE.Color(0.92, 0.94, 0.98), snow);
    col.push(c.r, c.g, c.b);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -HALF + i * S + S / 2, z = -HALF + j * S + S / 2;
    if (Math.abs(x) < inner && Math.abs(z) < inner) continue;
    const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const grass = grassTexture(256);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, map: grass.albedo });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvWP = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <map_fragment>', 'vec4 sampledDiffuseColor = texture2D(map, vWP.xz * 0.15); diffuseColor.rgb *= mix(vec3(1.0), sampledDiffuseColor.rgb * 2.2, 0.6);');
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return { mesh, h };
}

// a pine: trunk + layered drooping skirts of needles (vertex colours), merged into one geometry
function pineGeometry(R) {
  const parts = [];
  const trunk = new THREE.CylinderGeometry(0.09, 0.2, 3.2, 7, 1); trunk.translate(0, 1.6, 0);
  paint(trunk, 0.29, 0.21, 0.15); parts.push(trunk);
  const layers = 9;
  for (let l = 0; l < layers; l++) {
    const t = l / (layers - 1);
    const r = 1.85 * Math.pow(1 - t, 0.9) + 0.18, hgt = 1.3 - t * 0.5;
    const cone = new THREE.ConeGeometry(r, hgt, 14, 3, true);
    const p = cone.attributes.position;
    for (let v = 0; v < p.count; v++) {
      const x = p.getX(v), y = p.getY(v), z = p.getZ(v);
      const rr = Math.hypot(x, z), droop = (rr / r) ** 2 * 0.35;
      const wob = 1 + (R() - 0.5) * 0.45 + 0.15 * Math.sin(Math.atan2(z, x) * 5 + l);
      p.setXYZ(v, x * wob, y - droop, z * wob);
    }
    cone.translate(0, 1.0 + t * 5.4 + hgt / 2, 0);
    const g = 0.1 + R() * 0.03;
    paint(cone, 0.045 + R() * 0.02, g, 0.05, true);
    parts.push(cone);
  }
  const geo = mergeGeometries(parts.map(p => p.index ? p.toNonIndexed() : p));
  // soft canopy shading: normals point out from the trunk (and a bit up), like a real fluffy pine
  const P = geo.attributes.position, N = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), r = Math.hypot(x, z);
    const v = new THREE.Vector3(x, r * 0.6 + 0.25, z).normalize();
    N[i * 3] = v.x; N[i * 3 + 1] = v.y; N[i * 3 + 2] = v.z;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  return geo;
}
function paint(g, r, gg, b, shade = false) {
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const y = g.attributes.position.getY(i);
    const k = shade ? 0.75 + 0.5 * Math.random() : 1;
    c[i * 3] = r * k; c[i * 3 + 1] = gg * k; c[i * 3 + 2] = b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
}

export function makeForest(scene, world, far, seed) {
  const R = rng(seed + 99);
  const geos = [pineGeometry(R), pineGeometry(R), pineGeometry(R)];
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  const spots = [[], [], []];
  // inside the dig area: on the low, gentle valley floor
  for (let t = 0; t < 4000 && spots.flat().length < 170; t++) {
    const x = (R() - 0.5) * 70, z = (R() - 0.5) * 70;
    if (Math.hypot(x - CAMP.x, z - CAMP.z) < 9) continue;
    const h = world.surfaceH(x, z);
    if (h > 6.5 || h < -0.5) continue;
    const g = world.grad(x, h, z).normalize();
    if (g.y < 0.8) continue;
    const y = world.ground(x, z, h + 2.5, 0.2, 6); if (y == null) continue;
    spots[Math.floor(R() * 3)].push([x, y - 0.15, z, 0.75 + R() * 0.6, R() * 6.28]);
  }
  // outside: a forest ring
  for (let t = 0; t < 9000 && spots.flat().length < 1500; t++) {
    const a = R() * 6.28, d = 40 + Math.pow(R(), 1.6) * 230;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (Math.max(Math.abs(x), Math.abs(z)) < 38) continue;
    const y = far.h(x, z); if (y > 70) continue;
    spots[Math.floor(R() * 3)].push([x, y - 0.2, z, 0.9 + R() * 0.9, R() * 6.28]);
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const meshes = [];
  geos.forEach((g, gi) => {
    const list = spots[gi];
    const im = new THREE.InstancedMesh(g, mat, list.length);
    list.forEach(([x, y, z, sc, r], i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r); m4.compose(p.set(x, y, z), q, s.set(sc, sc * (0.9 + 0.25 * ((i * 7) % 5) / 5), sc)); im.setMatrixAt(i, m4); });
    im.castShadow = true; im.receiveShadow = true;
    scene.add(im); meshes.push(im);
  });
  // boulders
  const bg = new THREE.DodecahedronGeometry(1, 1);
  { const p2 = bg.attributes.position, km = new Map(); for (let i = 0; i < p2.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p2, i); const k = v.toArray().map(a => a.toFixed(3)).join(); if (!km.has(k)) km.set(k, 1 + (R() - 0.5) * 0.35); v.multiplyScalar(km.get(k)); v.y *= 0.7; p2.setXYZ(i, v.x, v.y, v.z); } bg.computeVertexNormals(); }
  const rocks = rockTextures(256);
  const bm = new THREE.MeshStandardMaterial({ color: 0xc4beb6, roughness: 0.95, map: rocks.albedo, normalMap: rocks.normal, flatShading: true });
  const bl = [];
  for (let t = 0; t < 3000 && bl.length < 90; t++) {
    const x = (R() - 0.5) * 70, z = (R() - 0.5) * 70;
    if (Math.hypot(x - CAMP.x, z - CAMP.z) < 8) continue;
    const h = world.surfaceH(x, z); if (h > 8) continue;
    const y = world.ground(x, z, h + 2.5, 0.2, 6); if (y == null) continue;
    bl.push([x, y, z, 0.25 + Math.pow(R(), 3) * 1.1]);
  }
  const bim = new THREE.InstancedMesh(bg, bm, bl.length);
  bl.forEach(([x, y, z, sc], i) => { q.setFromEuler(new THREE.Euler(R(), R() * 6, R())); m4.compose(p.set(x, y + sc * 0.2, z), q, s.set(sc, sc, sc)); bim.setMatrixAt(i, m4); });
  bim.castShadow = bim.receiveShadow = true;
  scene.add(bim);
  return { meshes, boulders: bim };
}

// base camp: the trading post shack, crates, a mine cart, a fire pit and lanterns
export function makeCamp(scene, world) {
  const g = new THREE.Group();
  const wood = woodTexture(256), woodDark = woodTexture(256, [96, 70, 48]);
  const plank = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ map: woodDark, roughness: 0.9 });
  const tin = new THREE.MeshStandardMaterial({ color: 0x6e6a64, roughness: 0.5, metalness: 0.7 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x3a3836, roughness: 0.6, metalness: 0.8 });
  const box = (w, h, d, m, x, y, z, ry = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.y = ry; b.castShadow = b.receiveShadow = true; g.add(b); return b; };
  // shack 4 x 3 m
  box(4.2, 0.2, 3.2, dark, 0, 0.1, 0);
  box(4.0, 2.4, 0.12, plank, 0, 1.3, -1.5);
  box(0.12, 2.4, 3.0, plank, -2, 1.3, 0); box(0.12, 2.4, 3.0, plank, 2, 1.3, 0);
  box(1.3, 2.4, 0.12, plank, -1.35, 1.3, 1.5); box(1.3, 2.4, 0.12, plank, 1.35, 1.3, 1.5); box(1.4, 0.5, 0.12, plank, 0, 2.25, 1.5);
  const roof1 = box(4.8, 0.08, 1.9, tin, 0, 2.92, -0.82); roof1.rotation.x = -0.4;
  const roof2 = box(4.8, 0.08, 1.9, tin, 0, 2.92, 0.82); roof2.rotation.x = 0.4;
  // counter & sign
  box(1.6, 0.1, 0.6, dark, 0, 1.0, 1.85); box(0.1, 1.0, 0.1, dark, -0.7, 0.5, 2.1); box(0.1, 1.0, 0.1, dark, 0.7, 0.5, 2.1);
  const sc = document.createElement('canvas'); sc.width = 512; sc.height = 128;
  const x = sc.getContext('2d'); x.fillStyle = '#4a3220'; x.fillRect(0, 0, 512, 128); x.strokeStyle = '#2a1a10'; x.lineWidth = 8; x.strokeRect(4, 4, 504, 120);
  x.fillStyle = '#f3e2b8'; x.font = 'bold 58px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('ASSAY & TRADE', 256, 66);
  const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.65), new THREE.MeshStandardMaterial({ map: st, roughness: 0.8 }));
  sign.position.set(0, 2.62, 1.58); g.add(sign);
  // crates & barrels
  const crate = (px, pz, s, r) => { const c = box(s, s, s, plank, px, s / 2 + 0.2, pz, r); return c; };
  crate(2.8, 1.2, 0.8, 0.3); crate(2.9, 0.2, 0.7, 0.1); crate(2.85, 0.7, 0.6, 0.6).position.y = 1.15;
  const barrel = new THREE.CylinderGeometry(0.33, 0.33, 0.9, 14);
  for (const [bx, bz] of [[-2.7, 1.1], [-2.9, 0.3]]) { const b = new THREE.Mesh(barrel, dark); b.position.set(bx, 0.65, bz); b.castShadow = true; g.add(b); const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.335, 0.02, 6, 20), iron); hoop.rotation.x = Math.PI / 2; hoop.position.set(bx, 0.85, bz); g.add(hoop); }
  // mine cart on rails
  const cart = new THREE.Group();
  const cb = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 0.8), iron); cb.position.y = 0.6; cart.add(cb);
  const ore = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), new THREE.MeshStandardMaterial({ color: 0x3b3735, roughness: 0.9 })); ore.scale.set(1.2, 0.5, 0.8); ore.position.y = 0.9; cart.add(ore);
  for (const wx of [-0.4, 0.4]) for (const wz of [-0.42, 0.42]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 14), iron); w.rotation.x = Math.PI / 2; w.position.set(wx, 0.2, wz); cart.add(w); }
  cart.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  cart.position.set(-3.5, 0.15, -2.6); cart.rotation.y = 0.7; g.add(cart);
  for (let r = 0; r < 7; r++) { const t = box(1.3, 0.08, 0.18, dark, 0, 0.18, 0); t.position.set(-3.5 - Math.sin(0.7) * (r - 3) * 0.55 + 0, 0.16, -2.6 - Math.cos(0.7) * (r - 3) * 0.55); t.rotation.y = 0.7 + Math.PI / 2; }
  // campfire with stones
  const fire = new THREE.Group(); fire.position.set(3.4, 0.2, 3.6); g.add(fire);
  for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28; const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.17, 0), new THREE.MeshStandardMaterial({ color: 0x6b6763, roughness: 1 })); s.position.set(Math.cos(a) * 0.55, 0.06, Math.sin(a) * 0.55); s.castShadow = true; fire.add(s); }
  for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.8, 6), dark); l.rotation.z = Math.PI / 2; l.rotation.y = i * 0.8; l.position.y = 0.1; fire.add(l); }
  const fireLight = new THREE.PointLight(0xff8a3a, 3, 12, 1.6); fireLight.position.set(0, 0.6, 0); fire.add(fireLight);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.6, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
  flame.position.y = 0.35; fire.add(flame);
  // lantern on the shack
  const lamp = new THREE.PointLight(0xffc27a, 2.2, 9, 1.8); lamp.position.set(1.0, 2.3, 1.8); g.add(lamp);
  const lb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffdca0 })); lb.position.copy(lamp.position); g.add(lb);
  const y = world.ground(CAMP.x, CAMP.z, world.surfaceH(CAMP.x, CAMP.z) + 2, 0.2, 6) ?? 0.3;
  g.position.set(CAMP.x, y - 0.05, CAMP.z);
  g.rotation.y = Math.atan2(-CAMP.x, -CAMP.z);   // door faces the mountain
  scene.add(g);
  return { group: g, fireLight, flame, lamp, door: new THREE.Vector3(0, 0, 2.6).applyMatrix4(g.matrixWorld.compose(g.position, g.quaternion, g.scale)) };
}
