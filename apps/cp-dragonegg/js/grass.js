// Dragon-Egg — real grass blades around you. A fixed field of blades wraps round the player (each blade lives
// at its offset modulo the patch size), so walking never runs out of grass; height and density come from a
// map of the ground baked once. Blades sway in the wind and bend away from your legs.
import * as THREE from 'three';

export function buildGrass(scene, world, count = 70000) {
  const PATCH = 48, HALF = 360, RESN = 512;
  // density/height map: R = ground height, G = how grassy
  const data = new Float32Array(RESN * RESN * 4);
  for (let j = 0; j < RESN; j++) for (let i = 0; i < RESN; i++) {
    const x = i / (RESN - 1) * HALF * 2 - HALF, z = j / (RESN - 1) * HALF * 2 - HALF, r = Math.hypot(x, z);
    const o = (j * RESN + i) * 4;
    data[o] = world.height(x, z);
    let d = 1 - world.pathAt(x, z) * 1.3;
    if (world.inPond(x, z)) d = 0;
    if (r < 9) d *= Math.max(0, (r - 4) / 5);
    const zi = r < 40 ? 0 : r < 140 ? 1 : r < 220 ? 2 : r < 300 ? 3 : 4;
    d *= [1, 0.75, 0.55, 0.45, 0.5][zi];
    data[o + 1] = Math.max(0, d); data[o + 2] = zi; data[o + 3] = 1;
  }
  const map = new THREE.DataTexture(data, RESN, RESN, THREE.RGBAFormat, THREE.FloatType);
  map.magFilter = map.minFilter = THREE.NearestFilter; map.needsUpdate = true;

  // one blade: 4 segments, tapering
  const segs = 4, bp = [], bi = [];
  for (let s = 0; s <= segs; s++) { const t = s / segs, w = 0.022 * (1 - t * 0.9); bp.push(-w, t, 0, w, t, 0); }
  for (let s = 0; s < segs; s++) { const a = s * 2; bi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
  geo.setIndex(bi);
  const off = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) { off[i * 4] = Math.random() * PATCH; off[i * 4 + 1] = Math.random() * PATCH; off[i * 4 + 2] = Math.random() * 6.283; off[i * 4 + 3] = Math.random(); }
  geo.setAttribute('blade', new THREE.InstancedBufferAttribute(off, 4));
  geo.instanceCount = count;
  const uni = { center: { value: new THREE.Vector2() }, time: { value: 0 }, hmap: { value: map }, player: { value: new THREE.Vector3() }, wind: { value: 1 } };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 1, metalness: 0, envMapIntensity: 0.4 });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 blade; uniform vec2 center; uniform float time, wind; uniform sampler2D hmap; uniform vec3 player;
      varying vec3 vGCol; varying float vT;
      vec4 hm(vec2 w){ vec2 uv = (w + ${HALF.toFixed(1)}) / ${(HALF * 2).toFixed(1)}; vec2 px = uv * ${(RESN - 1).toFixed(1)};
        vec2 i = floor(px), f = fract(px); float s = 1.0 / ${RESN.toFixed(1)};
        vec4 a = texture2D(hmap, (i + 0.5) * s), b = texture2D(hmap, (i + vec2(1.5, 0.5)) * s), c = texture2D(hmap, (i + vec2(0.5, 1.5)) * s), d = texture2D(hmap, (i + 1.5) * s);
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', `
        // wrap this blade into the patch centred on the player
        vec2 wp = center + mod(blade.xy - center, ${PATCH.toFixed(1)}) - ${(PATCH / 2).toFixed(1)};
        wp = center + mod(blade.xy - center + ${(PATCH / 2).toFixed(1)}, ${PATCH.toFixed(1)}) - ${(PATCH / 2).toFixed(1)};
        vec4 g = hm(wp);
        float dist = length(wp - center);
        float keep = step(blade.w, g.y) * (1.0 - smoothstep(${(PATCH * 0.36).toFixed(1)}, ${(PATCH * 0.5).toFixed(1)}, dist));
        float H = (0.16 + blade.w * 0.3) * (g.z > 1.5 ? 1.3 : 1.0) * keep;
        float t = position.y; vT = t;
        vec3 p = vec3(position.x, 0.0, 0.0);
        float c = cos(blade.z), s = sin(blade.z); p = vec3(p.x * c, 0.0, p.x * s);
        // wind: slow gusts rolling across the field + flutter
        float gust = sin(wp.x * 0.07 + time * 1.3) * 0.5 + sin(wp.y * 0.05 + time * 0.9) * 0.5;
        vec2 bend = vec2(0.55, 0.3) * (0.25 + gust * 0.35) * wind + vec2(sin(time * 3.1 + blade.z * 5.0), cos(time * 2.7 + blade.w * 7.0)) * 0.05;
        vec2 away = wp - player.xz; float pd = length(away);
        bend += normalize(away + 1e-4) * smoothstep(0.9, 0.0, pd) * 1.2;   // pushed aside by your legs
        // every blade has its own lean, so the field looks soft instead of a bed of spikes
        vec2 lean = vec2(cos(blade.z * 3.7), sin(blade.z * 3.7)) * (0.25 + blade.w * 0.35);
        bend += lean;
        p.xz += bend * t * t * H;
        p.y = t * H * (1.0 - 0.25 * length(bend) * t);
        vec3 transformed = vec3(wp.x + p.x, g.x + p.y - 0.02, wp.y + p.z);
        float tone = fract(blade.z * 7.13);
        vGCol = g.z > 2.5 ? mix(vec3(0.3, 0.22, 0.1), vec3(0.42, 0.3, 0.13), tone) : g.z > 1.5 ? mix(vec3(0.2, 0.32, 0.12), vec3(0.3, 0.42, 0.14), tone) : mix(vec3(0.2, 0.3, 0.09), vec3(0.33, 0.4, 0.13), tone);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGCol; varying float vT;')
      .replace('#include <map_fragment>', 'diffuseColor.rgb *= vGCol * mix(0.3, 0.72, vT);');
  };
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false;
  scene.add(mesh);
  return {
    mesh, uni,
    update(t, p) { uni.time.value = t; uni.center.value.set(p.x, p.z); uni.player.value.copy(p); },
    setCount(n) { geo.instanceCount = Math.min(count, n); },
  };
}
