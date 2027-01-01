// terrain.js — the ground material: up to 4 photo-scanned layers (A base, B/C/D painted by a per-vertex weight
// attribute `lw`), projected from above in world space. Anti-tiling: layer A is mixed with itself at a second,
// rotated scale and a slow macro brightness variation. Normal maps are applied in world space (tangent = +X).
import * as THREE from 'three';
import { ptex } from './pbr.js';

export function terrainMaterial(L) {
  // L = { layers: [A,B,C,D] names (B..D optional), tiles: [a,b,c,d] metres, tints: [hex..], ns: normal strength }
  const names = L.layers, tiles = L.tiles || [4, 4, 4, 4];
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, vertexColors: true });
  const tint = i => new THREE.Color(L.tints?.[i] ?? 0xffffff).multiplyScalar(L.gain?.[i] ?? 1);
  const U = {
    tA: { value: ptex(names[0], 'diff') }, nA: { value: ptex(names[0], 'nor') }, rA: { value: ptex(names[0], 'arm') },
    tB: { value: ptex(names[1] || names[0], 'diff') }, nB: { value: ptex(names[1] || names[0], 'nor') }, rB: { value: ptex(names[1] || names[0], 'arm') },
    tC: { value: ptex(names[2] || names[0], 'diff') }, nC: { value: ptex(names[2] || names[0], 'nor') },
    tD: { value: ptex(names[3] || names[0], 'diff') }, nD: { value: ptex(names[3] || names[0], 'nor') },
    uTile: { value: new THREE.Vector4(...tiles) },
    cA: { value: tint(0) }, cB: { value: tint(1) }, cC: { value: tint(2) }, cD: { value: tint(3) },
    uNS: { value: L.ns ?? 1 }, uRC: { value: L.roughC ?? .85 }, uRD: { value: L.roughD ?? .9 },
  };
  m.userData.uniforms = U;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 lw; varying vec3 vLW; varying vec3 vTWP; varying vec3 vTWN;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvTWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vTWN = normalize(mat3(modelMatrix) * objectNormal); vLW = lw;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tA, nA, rA, tB, nB, rB, tC, nC, tD, nD; uniform vec4 uTile; uniform vec3 cA, cB, cC, cD; uniform float uNS, uRC, uRD;
varying vec3 vLW; varying vec3 vTWP; varying vec3 vTWN;`)
      .replace('#include <map_fragment>', `
  vec2 wp = vTWP.xz;
  vec2 uA = wp / uTile.x, uA2 = mat2(.8, -.6, .6, .8) * wp / (uTile.x * 3.7), uB = wp / uTile.y, uC = wp / uTile.z, uD = wp / uTile.w;
  float macro = texture2D(tA, wp / (uTile.x * 23.0)).g;
  vec3 colA = mix(texture2D(tA, uA).rgb, texture2D(tA, uA2).rgb, .35) * cA;
  vec3 colB = texture2D(tB, uB).rgb * cB, colC = texture2D(tC, uC).rgb * cC, colD = texture2D(tD, uD).rgb * cD;
  // height-aware blend: a layer shows through first where its texture is bright (pebbles, tufts), so edges look natural
  vec3 w = clamp(vLW, 0.0, 1.0);
  vec3 hB = vec3(dot(colB, vec3(.33)), dot(colC, vec3(.33)), dot(colD, vec3(.33)));
  w = clamp(w * 1.6 - .3 + (hB - .3) * .6 * step(.02, w), 0.0, 1.0);
  float sw = w.x + w.y + w.z; if (sw > 1.0) w /= sw;
  float wA = max(0.0, 1.0 - w.x - w.y - w.z);
  vec4 armA = texture2D(rA, uA), armB = texture2D(rB, uB);
  vec3 col = colA * wA + colB * w.x + colC * w.y + colD * w.z;
  col *= .82 + macro * .36;
  float tAO = armA.r * wA + armB.r * w.x + (1.0 - wA - w.x);
  diffuseColor.rgb *= col * mix(1.0, tAO, .8);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness * (armA.g * wA + armB.g * w.x + uRC * w.y + uRD * w.z);`)
      .replace('#include <normal_fragment_maps>', `{
  vec3 tn = (texture2D(nA, uA).xyz * 2.0 - 1.0) * wA + (texture2D(nB, uB).xyz * 2.0 - 1.0) * w.x
          + (texture2D(nC, uC).xyz * 2.0 - 1.0) * w.y + (texture2D(nD, uD).xyz * 2.0 - 1.0) * w.z;
  tn.xy *= uNS;
  vec3 Nw = normalize(vTWN), Tw = normalize(vec3(1.0, 0.0, 0.0) - Nw * Nw.x), Bw = normalize(cross(Tw, Nw));
  vec3 nw = normalize(Tw * tn.x + Bw * tn.y + Nw * max(tn.z, .05));
  normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);
}`);
  };
  m.customProgramCacheKey = () => 'terrain4';
  return m;
}
