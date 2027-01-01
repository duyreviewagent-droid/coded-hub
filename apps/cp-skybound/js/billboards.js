// Instanced camera-facing quads: particles, cloud puffs and the mushroom cloud share this.
import * as THREE from '../three/three.module.js';

const VS = `
attribute vec3 iPos;
attribute vec2 iSize;
attribute vec4 iCol;
attribute vec2 iMisc;
uniform float tiles;
varying vec2 vUv;
varying vec4 vCol;
#include <fog_pars_vertex>
void main() {
  float c = cos(iMisc.x), s = sin(iMisc.x);
  vec2 q = position.xy * iSize;
  q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  vec4 mvPosition = viewMatrix * vec4(iPos, 1.0);
  mvPosition.xy += q;
  gl_Position = projectionMatrix * mvPosition;
  float t = iMisc.y;
  vec2 tile = vec2(mod(t, tiles), floor(t / tiles));
  vUv = (uv + tile) / tiles;
  vCol = vec4(pow(max(iCol.rgb, vec3(0.0)), vec3(2.2)), iCol.a);
  #include <fog_vertex>
}`;
const FS = `
uniform sampler2D map;
uniform float brightness;
varying vec2 vUv;
varying vec4 vCol;
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(map, vUv);
  gl_FragColor = vec4(vCol.rgb * t.rgb * brightness, vCol.a * t.a);
  if (gl_FragColor.a < 0.004) discard;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export class Billboards {
  constructor(capacity, texture, { additive = false, tiles = 2, fog = true, renderOrder = 10 } = {}) {
    this.capacity = capacity;
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    g.setAttribute('uv', base.getAttribute('uv'));
    this.pos = new Float32Array(capacity * 3);
    this.size = new Float32Array(capacity * 2);
    this.col = new Float32Array(capacity * 4);
    this.misc = new Float32Array(capacity * 2);
    const mk = (arr, n) => { const a = new THREE.InstancedBufferAttribute(arr, n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute('iPos', (this.aPos = mk(this.pos, 3)));
    g.setAttribute('iSize', (this.aSize = mk(this.size, 2)));
    g.setAttribute('iCol', (this.aCol = mk(this.col, 4)));
    g.setAttribute('iMisc', (this.aMisc = mk(this.misc, 2)));
    g.instanceCount = 0;
    this.material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null }, tiles: { value: tiles }, brightness: { value: 1 } }]),
      vertexShader: VS, fragmentShader: FS,
      transparent: true, depthWrite: false, fog,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.material.uniforms.map.value = texture;
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    this.geometry = g;
    this.n = 0;
  }
  set(i, x, y, z, w, h, r, gg, b, a, rot = 0, tile = 0) {
    let o = i * 3; this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z;
    o = i * 2; this.size[o] = w; this.size[o + 1] = h; this.misc[o] = rot; this.misc[o + 1] = tile;
    o = i * 4; this.col[o] = r; this.col[o + 1] = gg; this.col[o + 2] = b; this.col[o + 3] = a;
  }
  commit(n) {
    this.n = n;
    this.geometry.instanceCount = n;
    if (n > 0) {
      for (const [a, k] of [[this.aPos, 3], [this.aSize, 2], [this.aCol, 4], [this.aMisc, 2]]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, n * k);
        a.needsUpdate = true;
      }
    }
  }
}

/** Canvas helpers for the procedural sprite textures. */
export function pixelCanvas(w, h, f) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d'); const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = f(x, y); const o = (y * w + x) * 4;
    const a = Math.max(0, Math.min(1, c[3]));
    img.data[o] = Math.max(0, Math.min(255, c[0] * 255)); img.data[o + 1] = Math.max(0, Math.min(255, c[1] * 255));
    img.data[o + 2] = Math.max(0, Math.min(255, c[2] * 255)); img.data[o + 3] = a * 255;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}
