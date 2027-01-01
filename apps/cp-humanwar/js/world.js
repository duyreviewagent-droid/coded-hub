// human-WAR — the places: the TESTING RANGE (firing line, paper targets, steel plates, pop-ups, barrels,
// crash-test dummies, an old car) and the BATTLEFIELD (two bases, three flags, a ruined village, a farm,
// a bunker line, containers, a burnt-out tank, sandbags everywhere).
// Everything solid is an oriented box: soldiers are pushed out of them, bullets stop on them, and the bots'
// route maps are built from them.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as TX from './tex.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- sky
const skyVS = `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`;
const skyFS = `
  uniform vec3 sunDir, zen, hor, sunCol; varying vec3 vDir;
  float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
  void main(){
    vec3 d = normalize(vDir);
    float up = clamp(d.y, -0.2, 1.0);
    vec3 col = mix(hor, zen, pow(clamp(up, 0.0, 1.0), 0.6));
    col = mix(col, hor * 0.7, smoothstep(0.0, -0.2, d.y));
    float s = max(dot(d, sunDir), 0.0);
    col += sunCol * (pow(s, 6.0) * 0.4 + pow(s, 60.0) * 0.7);
    col += sunCol * smoothstep(0.9994, 0.9997, s) * 5.0;
    // high streaky clouds
    vec2 q = d.xz / max(0.08, d.y) * 1.6;
    float c = vn(q) * 0.6 + vn(q * 2.3 + 4.0) * 0.3 + vn(q * 5.1) * 0.1;
    c = smoothstep(0.45, 0.85, c) * smoothstep(0.02, 0.25, d.y);
    col = mix(col, mix(vec3(0.86, 0.84, 0.8), sunCol, 0.25 * s), c * 0.55);
    gl_FragColor = vec4(min(col, vec3(4.0)), 1.0);
  }`;

// ---------------------------------------------------------------- geometry helpers
// a box whose texture is scaled to its real size (no stretching), u along X/Z, v along Y
function boxGeo(w, h, d, tile = 2) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    const sx = nx > 0.5 ? d : w, sy = ny > 0.5 ? d : h;
    uv.setXY(i, uv.getX(i) * sx / tile, uv.getY(i) * sy / tile);
  }
  return g;
}
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3(), tmpE = new THREE.Euler();
function mat4(x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  tmpQ.setFromEuler(tmpE.set(rx, ry, rz, 'YXZ'));
  return new THREE.Matrix4().compose(tmpP.set(x, y, z), tmpQ, tmpS.set(sx, sy, sz));
}

export function makeWorld(scene, renderer) {
  const W = { boxes: [], dyn: [], flags: [], targets: [], props: [], emitters: [], kind: null, bounds: { x0: -90, x1: 90, z0: -125, z1: 125 } };
  // ---- sky and light ----
  const sunDir = new THREE.Vector3(-0.55, 0.42, -0.72).normalize();
  const uni = { sunDir: { value: sunDir }, zen: { value: new THREE.Color(0x4f6f96) }, hor: { value: new THREE.Color(0xc9c2b2) }, sunCol: { value: new THREE.Color(0xffd9a8) } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({ uniforms: uni, vertexShader: skyVS, fragmentShader: skyFS, side: THREE.BackSide, depthWrite: false, fog: false }));
  dome.renderOrder = -10; dome.frustumCulled = false; scene.add(dome);
  {
    const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), dome.material));
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(envScene, 0, 0.1, 100).texture;
    scene.environmentIntensity = 0.55;
  }
  const sun = new THREE.DirectionalLight(0xffe2bc, 3.1);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  const SS = 38; Object.assign(sun.shadow.camera, { left: -SS, right: SS, top: SS, bottom: -SS, near: 1, far: 260 });
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.035;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xb8c8e0, 0x4a3e2c, 0.75); scene.add(hemi);
  scene.fog = new THREE.FogExp2(0xb7b4a8, 0.0085);
  W.sun = sun;

  // ---- materials ----
  const gt = TX.groundTextures();
  const rep = (t, s) => { t.repeat.set(s, s); return t; };
  const MAT = {
    brick: new THREE.MeshStandardMaterial({ map: TX.brickTexture(), roughness: 0.92 }),
    concrete: new THREE.MeshStandardMaterial({ map: TX.concreteTexture(), roughness: 0.9 }),
    concreteDark: new THREE.MeshStandardMaterial({ map: TX.concreteTexture(0.75), roughness: 0.92 }),
    sand: new THREE.MeshStandardMaterial({ map: TX.burlapTexture(), roughness: 1 }),
    crate: new THREE.MeshStandardMaterial({ map: TX.crateTexture(), roughness: 0.85 }),
    plank: new THREE.MeshStandardMaterial({ map: TX.plankTexture(), roughness: 0.85 }),
    burnt: new THREE.MeshStandardMaterial({ map: TX.burntMetalTexture(), roughness: 0.75, metalness: 0.5 }),
    olive: new THREE.MeshStandardMaterial({ map: TX.paintedMetalTexture([72, 82, 56]), roughness: 0.6, metalness: 0.35 }),
    tanMetal: new THREE.MeshStandardMaterial({ map: TX.paintedMetalTexture([150, 132, 98]), roughness: 0.6, metalness: 0.35 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x44464a, roughness: 0.45, metalness: 0.8 }),
    rust: new THREE.MeshStandardMaterial({ color: 0x5a3a24, roughness: 0.8, metalness: 0.4 }),
    tent: new THREE.MeshStandardMaterial({ map: TX.canvasClothTexture([86, 90, 62]), roughness: 0.95, side: THREE.DoubleSide }),
    tentTan: new THREE.MeshStandardMaterial({ map: TX.canvasClothTexture([150, 130, 96]), roughness: 0.95, side: THREE.DoubleSide }),
    bark: new THREE.MeshStandardMaterial({ map: TX.barkTexture('oak'), roughness: 0.95 }),
    leaves: new THREE.MeshStandardMaterial({ color: 0x3d5226, roughness: 0.9, flatShading: true }),
    dirt: new THREE.MeshStandardMaterial({ map: rep(gt.dirt.clone(), 1), roughness: 1 }),
    gravel: new THREE.MeshStandardMaterial({ map: TX.gravelTexture(), roughness: 1 }),
    rock: new THREE.MeshStandardMaterial({ map: TX.rockTexture(), roughness: 0.95, flatShading: true }),
    wire: new THREE.MeshStandardMaterial({ color: 0x6a6a68, roughness: 0.5, metalness: 0.8 }),
    paper: new THREE.MeshStandardMaterial({ map: TX.paperTargetTexture(), roughness: 0.9, side: THREE.DoubleSide }),
    steelPlate: new THREE.MeshStandardMaterial({ color: 0xd9dcd8, roughness: 0.55, metalness: 0.6 }),
    red: new THREE.MeshStandardMaterial({ color: 0xa3221a, roughness: 0.5, metalness: 0.3 }),
    black: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.7 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x1a2228, roughness: 0.1, metalness: 0.8 }),
  };
  MAT.containers = [[150, 60, 40], [40, 80, 120], [70, 100, 60], [170, 140, 60], [120, 120, 118]].map(c => new THREE.MeshStandardMaterial({ map: TX.corrugatedTexture(c), roughness: 0.6, metalness: 0.4 }));
  MAT.dirt.map.wrapS = MAT.dirt.map.wrapT = THREE.RepeatWrapping;
  W.MAT = MAT;

  // ---- the ground: grass / dirt / mud blended by a painted map, textured in world space ----
  const MASK_N = 512, MASK_R = 160;     // the mask covers -160..160 m on both axes
  const maskC = document.createElement('canvas'); maskC.width = maskC.height = MASK_N;
  const maskG = maskC.getContext('2d');
  const maskTex = new THREE.CanvasTexture(maskC); maskTex.wrapS = maskTex.wrapT = THREE.ClampToEdgeWrapping;
  const toMask = (x, z) => [(x + MASK_R) / (MASK_R * 2) * MASK_N, (z + MASK_R) / (MASK_R * 2) * MASK_N];
  const gUni = { mask: { value: maskTex }, tGrass: { value: gt.grass }, tDirt: { value: gt.dirt }, tMud: { value: gt.litter }, tGravel: { value: null } };
  const groundMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, map: gt.grass });
  groundMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, gUni);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWP; uniform sampler2D mask, tGrass, tDirt, tMud;
      float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float vn2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hh(i), hh(i+vec2(1,0)), f.x), mix(hh(i+vec2(0,1)), hh(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `
        vec2 w = vWP.xz;
        vec4 m = texture2D(mask, (w + ${MASK_R.toFixed(1)}) / ${(MASK_R * 2).toFixed(1)});
        float big = vn2(w * 0.04) * 0.6 + vn2(w * 0.13) * 0.4;
        vec3 gr = texture2D(tGrass, w / 3.1).rgb * mix(0.82, 1.12, big);
        gr = mix(gr, gr * vec3(1.12, 1.0, 0.72), smoothstep(0.55, 0.8, vn2(w * 0.07 + 9.0)));   // dry patches
        vec3 di = texture2D(tDirt, w / 2.6).rgb;
        vec3 mu = texture2D(tMud, w / 2.2).rgb * vec3(0.8, 0.76, 0.7);
        float dirtK = clamp(m.r + (big - 0.5) * 0.35 * step(0.02, m.r), 0.0, 1.0);
        vec3 c = mix(gr, di, smoothstep(0.25, 0.6, dirtK));
        c = mix(c, mu, m.g);
        c *= 1.0 - m.b * 0.75;
        diffuseColor.rgb *= c;`);
  };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), groundMat);
  ground.receiveShadow = true; scene.add(ground);
  W.ground = ground;

  // distant hills all round, so the world has an edge you never reach
  {
    const g = new THREE.CylinderGeometry(560, 600, 60, 96, 6, true);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), y = p.getY(i), a = Math.atan2(z, x);
      const h = 18 + Math.sin(a * 5) * 10 + Math.sin(a * 13 + 1) * 6 + Math.sin(a * 29 + 2) * 3;
      if (y > 0) p.setY(i, h + Math.random() * 3); else p.setY(i, -5);
    }
    g.computeVertexNormals();
    const hills = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x5b6446, roughness: 1, side: THREE.BackSide, flatShading: true }));
    scene.add(hills); W.hills = hills;
  }

  // ---- grass blades around the player ----
  const grass = buildGrass(scene, (x, z) => density(x, z));
  function density(x, z) {
    const [u, v] = toMask(x, z);
    if (u < 0 || v < 0 || u >= MASK_N || v >= MASK_N) return 0.8;
    const i = ((v | 0) * MASK_N + (u | 0)) * 4;
    return maskData ? clamp(1 - maskData[i] / 255 * 1.6 - maskData[i + 1] / 255 - maskData[i + 2] / 255, 0, 1) : 1;
  }
  let maskData = null;

  // ---- level contents (rebuilt for each mode) ----
  const level = new THREE.Group(); scene.add(level);
  const instLists = new Map();   // geometry+material → matrices (turned into InstancedMeshes at the end)
  function inst(geo, mat, m) { const k = geo.uuid + mat.uuid; if (!instLists.has(k)) instLists.set(k, { geo, mat, ms: [] }); instLists.get(k).ms.push(m); }
  function finishInst() {
    for (const { geo, mat, ms } of instLists.values()) {
      const im = new THREE.InstancedMesh(geo, mat, ms.length);
      ms.forEach((m, i) => im.setMatrixAt(i, m));
      im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere();
      level.add(im);
    }
    instLists.clear();
  }
  const mesh = (geo, mat, x, y, z, ry = 0, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = shadow; m.receiveShadow = true; level.add(m); return m; };
  // solid boxes: x, z centre, half sizes, yaw, bottom/top heights, surface (for impacts and footsteps)
  function solid(x, z, hx, hz, yaw, y1, mat = 'concrete', y0 = 0, extra = {}) {
    const b = { x, z, hx, hz, yaw, c: Math.cos(yaw), s: Math.sin(yaw), y0, y1, mat, r: Math.hypot(hx, hz), ...extra };
    W.boxes.push(b); return b;
  }
  W.solid = solid;

  // ---------------- prop builders ----------------
  const G = {
    bag: new RoundedBoxGeometry(0.56, 0.15, 0.3, 2, 0.06),
    jersey: (() => { const s = new THREE.Shape(); s.moveTo(-0.3, 0); s.lineTo(0.3, 0); s.lineTo(0.3, 0.08); s.lineTo(0.16, 0.25); s.lineTo(0.08, 0.81); s.lineTo(-0.08, 0.81); s.lineTo(-0.16, 0.25); s.lineTo(-0.3, 0.08); s.lineTo(-0.3, 0); const g = new THREE.ExtrudeGeometry(s, { depth: 3, bevelEnabled: false }); g.translate(0, 0, -1.5); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.5); return g; })(),
    crate: boxGeo(1.2, 1.2, 1.2, 1.2),
    trunk: new THREE.CylinderGeometry(0.18, 0.3, 1, 8).translate(0, 0.5, 0),
    blob: new THREE.IcosahedronGeometry(1, 1),
    beam: new THREE.BoxGeometry(0.12, 0.12, 1.8),
    hesco: boxGeo(1.1, 1.3, 1.1, 1.1),
    coil: new THREE.TorusGeometry(0.42, 0.012, 4, 18),
    post: new THREE.CylinderGeometry(0.04, 0.05, 1.4, 6).translate(0, 0.7, 0),
  };
  function sandbags(x, z, len, yaw, rows = 3, solidIt = true) {
    const n = Math.max(1, Math.round(len / 0.52));
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
      const o = (i - (n - 1) / 2 + (r % 2 ? 0.5 : 0)) * 0.52;
      if (r % 2 && i === n - 1) continue;
      for (const dz of [-0.16, 0.16]) {
        const px = x + c * o + s * dz, pz = z - s * o + c * dz;
        inst(G.bag, MAT.sand, mat4(px, 0.075 + r * 0.14, pz, yaw + (Math.random() - 0.5) * 0.12, 1, 0.9 + Math.random() * 0.2, 1, 0, (Math.random() - 0.5) * 0.06));
      }
    }
    if (solidIt) solid(x, z, n * 0.26, 0.32, yaw, rows * 0.14, 'sand');
  }
  // a curved sandbag nest (machine-gun position)
  function nest(x, z, r, a0, a1, rows = 4) {
    const n = Math.round((a1 - a0) * r / 0.55);
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; const px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r; sandbags(px, pz, 0.55, a + Math.PI / 2, rows, true); }
  }
  function jersey(x, z, yaw) { inst(G.jersey, MAT.concrete, mat4(x, 0, z, yaw)); solid(x, z, 0.3, 1.5, yaw, 0.81, 'concrete'); }
  function crate(x, z, yaw, s = 1, stack = 1) {
    for (let i = 0; i < stack; i++) inst(G.crate, MAT.crate, mat4(x, 0.6 * s + i * 1.2 * s, z, yaw + i * 0.3, s, s, s));
    solid(x, z, 0.6 * s, 0.6 * s, yaw, 1.2 * s * stack, 'wood');
  }
  function container(x, z, yaw, ci = 0, stack = false) {
    const g = boxGeo(6.06, 2.59, 2.44, 3);
    const m = mesh(g, MAT.containers[ci % MAT.containers.length], x, 1.295, z, yaw);
    if (stack) mesh(g, MAT.containers[(ci + 2) % MAT.containers.length], x + Math.cos(yaw) * 0.4, 1.295 + 2.59, z - Math.sin(yaw) * 0.4, yaw + 0.05);
    solid(x, z, 3.03, 1.22, yaw, stack ? 5.2 : 2.59, 'metal');
    return m;
  }
  function hesco(x, z, n, yaw) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * 1.12; inst(G.hesco, MAT.dirt, mat4(x + c * o, 0.65, z - s * o, yaw)); }
    // wire mesh skin
    const cage = new THREE.Mesh(boxGeo(n * 1.12 + 0.02, 1.32, 1.12, 1), new THREE.MeshStandardMaterial({ color: 0x8a8a82, roughness: 0.5, metalness: 0.7, wireframe: true, transparent: true, opacity: 0.5 }));
    cage.position.set(x, 0.66, z); cage.rotation.y = yaw; level.add(cage);
    solid(x, z, n * 0.56, 0.56, yaw, 1.3, 'sand');
  }
  // a ruined house: walls with doorways and windows, broken tops, rubble
  function ruin(x, z, w, d, yaw, seed = 1, floorMat = MAT.concreteDark) {
    let s = seed * 9301 + 49297; const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    const c = Math.cos(yaw), sn = Math.sin(yaw);
    const P = (lx, lz) => [x + c * lx + sn * lz, z - sn * lx + c * lz];
    const T = 0.3;
    const wall = (ax, az, bx, bz, H, gaps) => {   // straight wall from a to b (local), gaps: [[t0, t1, sill, lintel]]
      const L = Math.hypot(bx - ax, bz - az), wy = yaw + Math.atan2(-(bz - az), bx - ax);
      const cuts = [0, ...gaps.flatMap(g => [g[0], g[1]]), 1];
      for (let i = 0; i < cuts.length - 1; i++) {
        const t0 = cuts[i], t1 = cuts[i + 1];
        if (t1 - t0 < 0.01) continue;
        const isGap = i % 2 === 1, g = isGap ? gaps[(i - 1) / 2] : null;
        const segs = isGap ? [[0, g[2]], [g[3], H * (0.75 + r() * 0.25)]] : [[0, H * (0.55 + r() * 0.45)]];
        for (const [y0, y1] of segs) {
          if (y1 - y0 < 0.15) continue;
          const len = (t1 - t0) * L, mx = ax + (bx - ax) * (t0 + t1) / 2, mz = az + (bz - az) * (t0 + t1) / 2;
          const [px, pz] = P(mx, mz);
          const m = mesh(boxGeo(len, y1 - y0, T, 2), MAT.brick, px, (y0 + y1) / 2, pz, wy);
          if (y0 < 1.6) solid(px, pz, len / 2, T / 2, wy, y1, 'brick', y0);
          else W.boxes.push({ x: px, z: pz, hx: len / 2, hz: T / 2, yaw: wy, c: Math.cos(wy), s: Math.sin(wy), y0, y1, mat: 'brick', r: len / 2, noWalk: true });
          void m;
        }
      }
    };
    const H = 3.0;
    const doorAt = 0.3 + r() * 0.4;
    wall(-w / 2, -d / 2, w / 2, -d / 2, H, [[0.2, 0.32, 0.9, 2.0], [0.62, 0.76, 0.9, 2.0]]);
    wall(w / 2, -d / 2, w / 2, d / 2, H, [[doorAt - 0.12, doorAt + 0.12, 0, 2.1]]);
    wall(w / 2, d / 2, -w / 2, d / 2, H, r() < 0.5 ? [[0.15, 0.55, 0, 3.5]] : [[0.4, 0.55, 0.9, 2.0]]);   // sometimes blown wide open
    wall(-w / 2, d / 2, -w / 2, -d / 2, H, [[0.35, 0.6, 0, 2.1]]);
    const fl = mesh(boxGeo(w, 0.12, d, 3), floorMat, x, 0.06, z, yaw); fl.castShadow = false;
    // rubble heaps
    for (let i = 0; i < 6; i++) { const [px, pz] = P((r() - 0.5) * w * 1.3, (r() - 0.5) * d * 1.3); inst(G.blob, MAT.rock, mat4(px, 0.05, pz, r() * 6, 0.3 + r() * 0.5, 0.15 + r() * 0.25, 0.3 + r() * 0.5)); }
    // a fallen roof beam
    const [bx, bz] = P((r() - 0.5) * w * 0.5, (r() - 0.5) * d * 0.5);
    const beam = mesh(new THREE.BoxGeometry(0.18, 0.18, Math.min(w, d) * 0.9), MAT.plank, bx, 0.6, bz, yaw + r() * 2); beam.rotation.x = 0.35;
    paint(x, z, Math.max(w, d) * 0.75, 'dirt', 0.8);
  }
  function tankWreck(x, z, yaw) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; level.add(g);
    const add = (geo, m, px, py, pz, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(px, py, pz); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    add(boxGeo(3.4, 1.0, 6.4, 2), MAT.burnt, 0, 1.05, 0);
    add(boxGeo(3.0, 0.5, 2.0, 2), MAT.burnt, 0, 1.2, 3.6, -0.5);
    for (const s of [-1, 1]) { add(boxGeo(0.7, 1.0, 6.8, 1), MAT.black, s * 1.75, 0.55, 0); for (let i = 0; i < 6; i++) add(new THREE.CylinderGeometry(0.38, 0.38, 0.5, 14).rotateZ(Math.PI / 2), MAT.rust, s * 1.75, 0.45, -2.6 + i * 1.04); }
    const tur = add(boxGeo(2.4, 0.8, 2.8, 2), MAT.burnt, 0.2, 1.95, -0.3, 0, 0.4, 0.06);
    add(new THREE.CylinderGeometry(0.1, 0.12, 4.2, 10).rotateX(Math.PI / 2), MAT.burnt, 0.9, 1.9, 1.6, 0.18, 0.4, 0);
    void tur;
    solid(x, z, 1.9, 3.3, yaw, 2.3, 'metal');
    W.emitters.push({ x: x + 0.3, y: 2.4, z, kind: 'smoke', rate: 6, t: 0 });
    W.emitters.push({ x: x - 0.4, y: 1.6, z: z + 0.6, kind: 'fire', rate: 10, t: 0 });
    paint(x, z, 6, 'scorch', 0.8);
  }
  function truck(x, z, yaw, mat = MAT.olive) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; level.add(g);
    const add = (geo, m, px, py, pz) => { const o = new THREE.Mesh(geo, m); o.position.set(px, py, pz); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    add(boxGeo(2.3, 1.3, 2.0, 2), mat, 0, 1.55, 2.4);
    add(boxGeo(2.1, 0.7, 0.05, 1), MAT.glass, 0, 1.85, 3.41);
    add(boxGeo(2.4, 0.3, 5.6, 2), MAT.black, 0, 0.75, 0.3);
    add(boxGeo(2.4, 0.9, 3.6, 2), mat, 0, 1.35, -0.8);
    const cover = add(new THREE.CylinderGeometry(1.2, 1.2, 3.6, 16, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), MAT.tent, 0, 1.8, -0.8); cover.rotation.z = 0; cover.scale.set(1, 0.9, 1);
    for (const [px, pz] of [[-1.1, 2.4], [1.1, 2.4], [-1.1, -0.4], [1.1, -0.4], [-1.1, -1.8], [1.1, -1.8]]) add(new THREE.CylinderGeometry(0.48, 0.48, 0.38, 16).rotateZ(Math.PI / 2), MAT.black, px, 0.48, pz);
    solid(x, z, 1.25, 3.0, yaw, 2.6, 'metal');
  }
  function tent(x, z, yaw, m = MAT.tent) {
    const sh = new THREE.Shape(); sh.moveTo(-2.4, 0); sh.lineTo(2.4, 0); sh.lineTo(1.3, 2.6); sh.lineTo(-1.3, 2.6); sh.lineTo(-2.4, 0);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 6, bevelEnabled: false }); g.translate(0, 0, -3);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.4, uv.getY(i) * 0.4);
    mesh(g, m, x, 0, z, yaw);
    solid(x, z, 2.4, 3.0, yaw, 2.6, 'cloth');
  }
  function tree(x, z, s = 1, dead = false) {
    const h = (dead ? 5 : 6.5) * s;
    inst(G.trunk, MAT.bark, mat4(x, 0, z, Math.random() * 6, s, h, s));
    if (!dead) {
      for (let i = 0; i < 4; i++) inst(G.blob, MAT.leaves, mat4(x + (Math.random() - 0.5) * 1.6 * s, h * (0.75 + Math.random() * 0.25), z + (Math.random() - 0.5) * 1.6 * s, Math.random() * 6, 1.6 * s + Math.random(), 1.2 * s + Math.random() * 0.6, 1.6 * s + Math.random()));
    } else {
      for (let i = 0; i < 3; i++) { const a = Math.random() * 6.28; inst(G.trunk, MAT.bark, mat4(x + Math.cos(a) * 0.2, h * (0.5 + i * 0.12), z + Math.sin(a) * 0.2, a, 0.25 * s, 1.6 * s, 0.25 * s, 0.9, 0)); }
    }
    solid(x, z, 0.25 * s, 0.25 * s, 0, h, 'wood');
  }
  function hedgehog(x, z) {
    for (const [rx, ry] of [[0.6, 0], [0.6, 2.1], [0.6, 4.2]]) inst(G.beam, MAT.rust, mat4(x, 0.55, z, ry, 1, 1, 1, rx, 0.6));
    solid(x, z, 0.5, 0.5, 0, 1.0, 'metal');
  }
  function wireLine(x, z, len, yaw) {
    const c = Math.cos(yaw), s = Math.sin(yaw), n = Math.round(len / 0.5);
    for (let i = 0; i < n; i++) { const o = (i - n / 2) * 0.5; inst(G.coil, MAT.wire, mat4(x + c * o, 0.42, z - s * o, yaw + Math.PI / 2 + (i % 2 ? 0.2 : -0.2))); }
    for (let i = 0; i <= len / 3; i++) { const o = i * 3 - len / 2; inst(G.post, MAT.rust, mat4(x + c * o, 0, z - s * o, 0, 1, 0.7, 1)); }
    W.boxes.push({ x, z, hx: len / 2, hz: 0.45, yaw, c, s, y0: 0, y1: 0.85, mat: 'wire', r: len / 2, wire: true, pass: true });
  }
  function stoneWall(x, z, len, yaw) {
    const c = Math.cos(yaw), s = Math.sin(yaw), n = Math.round(len / 0.45);
    for (let i = 0; i < n; i++) for (let r = 0; r < 3; r++) { const o = (i - n / 2 + (r % 2) * 0.5) * 0.45; inst(G.blob, MAT.rock, mat4(x + c * o, 0.18 + r * 0.26, z - s * o, Math.random() * 6, 0.3, 0.2, 0.25)); }
    solid(x, z, len / 2, 0.3, yaw, 0.9, 'rock');
  }
  function berm(x, z, len, yaw, h = 2.4) {
    const g = new THREE.CylinderGeometry(1, 1, len, 16, 6, false, 0, Math.PI).rotateZ(Math.PI / 2);   // long along x, the hump in y–z
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setY(i, Math.max(0, y) * h + (Math.random() - 0.5) * 0.15 * (y > 0.1 ? 1 : 0)); p.setZ(i, p.getZ(i) * (h * 1.6)); }
    g.computeVertexNormals();
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 3, uv.getY(i) * 3);
    const m = mesh(g, MAT.dirt, x, 0, z, yaw); m.castShadow = true;
    solid(x, z, len / 2, h * 1.1, yaw, h, 'dirt');
  }
  function watchtower(x, z, yaw) {
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { mesh(new THREE.CylinderGeometry(0.1, 0.12, 5, 8).translate(0, 2.5, 0), MAT.plank, x + dx * 1.1, 0, z + dz * 1.1, 0); solid(x + dx * 1.1, z + dz * 1.1, 0.12, 0.12, 0, 5, 'wood'); }
    mesh(boxGeo(2.8, 0.15, 2.8, 1.4), MAT.plank, x, 5, z, yaw);
    for (let i = 0; i < 4; i++) { const a = yaw + i * Math.PI / 2; mesh(boxGeo(2.8, 1, 0.08, 1.4), MAT.plank, x + Math.sin(a) * 1.4, 5.55, z + Math.cos(a) * 1.4, a); }
    mesh(new THREE.ConeGeometry(2.3, 1.2, 4).rotateY(Math.PI / 4), MAT.tent, x, 7.2, z, yaw);
  }
  // painting on the ground mask: dirt (r), mud (g), scorch (b)
  function paint(x, z, rad, kind, a = 1) {
    const [u, v] = toMask(x, z), R = rad / (MASK_R * 2) * MASK_N;
    const col = kind === 'dirt' ? '255,0,0' : kind === 'mud' ? '0,255,0' : '0,0,255';
    maskG.globalCompositeOperation = 'lighter';
    const gr = maskG.createRadialGradient(u, v, 0, u, v, R); gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(0.6, `rgba(${col},${a * 0.6})`); gr.addColorStop(1, `rgba(${col},0)`);
    maskG.fillStyle = gr; maskG.beginPath(); maskG.arc(u, v, R, 0, 7); maskG.fill();
    maskG.globalCompositeOperation = 'source-over';
  }
  function road(pts, w, kind = 'dirt', a = 0.9) {
    const col = kind === 'dirt' ? '255,0,0' : kind === 'mud' ? '0,255,0' : '0,0,255';
    maskG.globalCompositeOperation = 'lighter';
    maskG.strokeStyle = `rgba(${col},${a})`; maskG.lineCap = 'round'; maskG.lineJoin = 'round';
    maskG.lineWidth = w / (MASK_R * 2) * MASK_N; maskG.filter = 'blur(2px)';
    maskG.beginPath(); pts.forEach(([x, z], i) => { const [u, v] = toMask(x, z); i ? maskG.lineTo(u, v) : maskG.moveTo(u, v); }); maskG.stroke();
    maskG.filter = 'none'; maskG.globalCompositeOperation = 'source-over';
  }
  W.paint = paint;

  // ---- craters (decals) left by explosions ----
  const craterTex = TX.craterTexture();
  const craterMat = new THREE.MeshStandardMaterial({ map: craterTex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 });
  const craterGeo = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
  const craters = []; let craterI = 0;
  for (let i = 0; i < 60; i++) { const m = new THREE.Mesh(craterGeo, craterMat); m.visible = false; m.receiveShadow = true; m.renderOrder = 1; scene.add(m); craters.push(m); }
  W.crater = (x, z, r) => { const m = craters[craterI++ % craters.length]; m.position.set(x, 0.015 + (craterI % 7) * 0.001, z); m.scale.setScalar(r); m.rotation.y = Math.random() * 6; m.visible = true; };
  W.clearCraters = () => craters.forEach(c => c.visible = false);

  // ---------------- flags ----------------
  function flagpole(x, z, name) {
    const g = new THREE.Group(); g.position.set(x, 0, z); level.add(g);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 9, 8).translate(0, 4.5, 0), MAT.steel); pole.castShadow = true; g.add(pole);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), MAT.steel); knob.position.y = 9.05; g.add(knob);
    const clothGeo = new THREE.PlaneGeometry(1.8, 1.1, 12, 6).translate(0.9, 0, 0);
    const clothMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.85, side: THREE.DoubleSide });
    const cloth = new THREE.Mesh(clothGeo, clothMat); cloth.position.y = 8.3; cloth.castShadow = true; g.add(cloth);
    cloth.userData.base = Float32Array.from(clothGeo.attributes.position.array);
    // the capture ring on the ground
    const ring = new THREE.Mesh(new THREE.RingGeometry(8.6, 9, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }));
    ring.position.y = 0.03; g.add(ring);
    // letter sign at the base
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), new THREE.MeshBasicMaterial({ map: TX.signTexture([name], '#20251c', '#f0ead0', 256, 256), transparent: false }));
    sign.position.set(0, 1.6, 0.08); g.add(sign);
    const sign2 = sign.clone(); sign2.rotation.y = Math.PI; sign2.position.z = -0.08; g.add(sign2);
    const F = { name, x, z, r: 9, owner: -1, prog: 0, cloth, ring, group: g, contested: false };
    W.flags.push(F);
    paint(x, z, 7, 'dirt', 0.5);
    return F;
  }
  W.updateFlags = (t) => {
    for (const F of W.flags) {
      const pos = F.cloth.geometry.attributes.position, base = F.cloth.userData.base;
      for (let i = 0; i < pos.count; i++) {
        const bx = base[i * 3], by = base[i * 3 + 1];
        pos.setZ(i, Math.sin(bx * 2.2 - t * 5.5 + by * 0.6) * 0.14 * (bx / 1.8) + Math.sin(bx * 5 - t * 9) * 0.03 * (bx / 1.8));
        pos.setY(i, by - bx * bx * 0.02);
      }
      pos.needsUpdate = true; F.cloth.geometry.computeVertexNormals();
      const col = F.owner === 0 ? 0x2f7dff : F.owner === 1 ? 0xff3b2f : 0xe8e8e8;
      F.cloth.material.color.setHex(col);
      F.ring.material.color.setHex(F.contested ? 0xffd27a : col);
      F.ring.material.opacity = F.contested ? 0.55 + Math.sin(t * 8) * 0.2 : 0.35;
      // the cloth rises with ownership
      F.cloth.position.y = 1.4 + 6.9 * (F.owner >= 0 ? 1 : Math.abs(F.prog));
    }
  };

  // ---------------------------------------------------------------- LEVELS
  function clearLevel() {
    while (level.children.length) { const o = level.children.pop(); o.traverse(c => { if (c.geometry && !Object.values(G).includes(c.geometry)) c.geometry.dispose(); }); }
    W.boxes.length = 0; W.flags.length = 0; W.targets.length = 0; W.emitters.length = 0; W.props.length = 0; W.clearCraters();
    maskG.clearRect(0, 0, MASK_N, MASK_N);
  }
  W.build = (kind) => {
    clearLevel();
    W.kind = kind;
    if (kind === 'range') buildRange(); else buildWar();
    finishInst();
    maskTex.needsUpdate = true;
    maskData = maskG.getImageData(0, 0, MASK_N, MASK_N).data;
    grass.refresh();
    if (kind === 'war') buildNav();
  };

  // ---------------- the testing range ----------------
  function buildRange() {
    W.bounds = { x0: -45, x1: 45, z0: -130, z1: 30 };
    // you stand on the firing line at z = 0, shooting north (-z)
    road([[-40, 4], [40, 4]], 10, 'dirt', 0.7);
    road([[0, 0], [0, -120]], 70, 'dirt', 0.45);
    // firing point: gravel pad, benches with the guns laid out, a shade roof
    const pad = mesh(boxGeo(40, 0.06, 7, 4), MAT.gravel, 0, 0.03, 3.5); pad.castShadow = false;
    for (let i = 0; i < 4; i++) {
      const x = -13.5 + i * 9;
      mesh(boxGeo(2.4, 0.08, 0.9, 1), MAT.plank, x, 0.92, -0.6);
      for (const s of [-1, 1]) mesh(boxGeo(0.08, 0.9, 0.8, 1), MAT.plank, x + s * 1.1, 0.45, -0.6);
      solid(x, -0.6, 1.2, 0.45, 0, 0.96, 'wood');
    }
    // roof on posts
    for (let i = 0; i <= 4; i++) for (const zz of [-1.4, 6.5]) { if (i === 2) continue; mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.2, 8).translate(0, 1.6, 0), MAT.plank, -18 + i * 9, 0, zz); solid(-18 + i * 9, zz, 0.1, 0.1, 0, 3.2, 'wood'); }
    const roof = mesh(boxGeo(38, 0.12, 8.6, 3), MAT.containers[4], 0, 3.25, 2.55); roof.rotation.x = 0.06;
    W.boxes.push({ x: 0, z: 2.55, hx: 19, hz: 4.3, yaw: 0, c: 1, s: 0, y0: 3.15, y1: 3.4, mat: 'metal', r: 19, noWalk: true });
    // lane markers / distance boards
    for (const [d, x] of [[10, -14], [25, -4], [50, 6], [100, 16]]) {
      const b = mesh(new THREE.PlaneGeometry(1.2, 0.6), new THREE.MeshStandardMaterial({ map: TX.signTexture([d + ' M'], '#e8e2c8', '#222', 256, 128) }), x - 1.8, 0.5, -d + 0.5);
      void b;
    }
    // paper targets on stands at 10 / 25 / 50 / 100 m
    for (const [d, x] of [[10, -14], [25, -4], [50, 6], [100, 16]]) paperTarget(x, -d);
    // steel plates at 30 m
    for (let i = 0; i < 5; i++) steelPlate(-30 + i * 2.2, -30, 0.18 + (i % 2) * 0.07);
    // pop-up targets for the drill, 15–45 m
    for (let i = 0; i < 6; i++) popup(22 + (i % 3) * 5, -15 - i * 6);
    // explosive barrels
    for (const [x, z] of [[-24, -40], [-22.8, -40.6], [-23.4, -39], [-34, -55], [-12, -62]]) barrel(x, z);
    // the old car
    car(28, -60, 0.6);
    // sandbag pit and walls to try grenades against
    nest(-8, -22, 2.6, -1.2, 1.2, 4); sandbags(-8, -26, 3, 0, 3);
    crate(-12, -18, 0.2, 1, 2); crate(-10.6, -18.2, -0.1);
    jersey(6, -20, 0.1); jersey(9.2, -20, 0.05);
    container(-30, -80, 0.3, 0); container(8, -86, -0.2, 3, true);
    tankWreck(-6, -95, 0.8);
    for (let i = 0; i < 5; i++) hedgehog(-20 + i * 9, -70 + (i % 2) * 3);
    wireLine(14, -40, 10, 0.1);
    // backstop berm and side berms
    berm(0, -118, 90, 0, 6);
    berm(-44, -50, 150, Math.PI / 2, 4); berm(44, -50, 150, Math.PI / 2, 4);
    berm(0, 28, 90, 0, 3);
    watchtower(-36, 10, 0.3);
    tent(30, 14, 0.2); tent(-28, 18, -0.1);
    truck(16, 16, 1.4);
    for (let i = 0; i < 6; i++) crate(-38 + i * 1.3, 24, Math.random() * 0.4);
    sign(-6, 8, ['TESTING RANGE', 'EYES AND EARS ON']);
    sign(6, 8, ['1-7 WEAPONS · G GRENADE', 'E AT THE BELL: POP-UP DRILL']);
    // a drill bell on a post
    const bell = mesh(new THREE.CylinderGeometry(0.12, 0.2, 0.25, 14, 1, true), MAT.steelPlate, 20, 1.4, 1.5); bell.material = new THREE.MeshStandardMaterial({ color: 0xc8a050, metalness: 1, roughness: 0.3, side: THREE.DoubleSide });
    mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 6).translate(0, 0.7, 0), MAT.plank, 20, 0, 1.5);
    W.bell = { x: 20, z: 1.5 };
    for (let i = 0; i < 18; i++) tree(-60 + Math.random() * 120, 36 + Math.random() * 30, 0.8 + Math.random() * 0.6);
    for (let i = 0; i < 14; i++) tree((Math.random() < 0.5 ? -1 : 1) * (55 + Math.random() * 30), -120 + Math.random() * 150, 0.8 + Math.random() * 0.6);
    W.spawn = { x: 0, z: 2.5, yaw: Math.PI };
  }
  function sign(x, z, lines) {
    const m = mesh(new THREE.PlaneGeometry(2.4, 1.2), new THREE.MeshStandardMaterial({ map: TX.signTexture(lines), roughness: 0.8 }), x, 2.0, z, Math.PI);
    for (const s of [-1, 1]) mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6).translate(0, 1.3, 0), MAT.plank, x + s * 1.1, 0, z + 0.05);
    return m;
  }
  // targets: each has a hit test and remembers what happened to it
  function paperTarget(x, z) {
    const g = new THREE.Group(); g.position.set(x, 0, z); level.add(g);
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.1, 0.07), MAT.plank); p.position.set(s * 0.5, 1.05, 0); p.castShadow = true; g.add(p); }
    const card = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 1.5), MAT.paper.clone()); card.position.set(0, 1.25, 0); card.castShadow = true; g.add(card);
    // bullet holes are drawn onto the card's own texture
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512; const cg = cv.getContext('2d'); cg.drawImage(MAT.paper.map.image, 0, 0);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; card.material.map = t;
    W.targets.push({ kind: 'paper', x, z, y0: 0.5, y1: 2.0, hw: 0.375, cx: x, cy: 1.25, card, cg, tex: t, holes: 0, score: 0, dist: -z,
      reset() { cg.drawImage(MAT.paper.map.image, 0, 0); t.needsUpdate = true; this.holes = 0; this.score = 0; } });
  }
  function steelPlate(x, z, r) {
    const g = new THREE.Group(); g.position.set(x, 0, z); level.add(g);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.0, 0.06), MAT.rust); post.position.y = 0.5; post.castShadow = true; g.add(post);
    const arm = new THREE.Group(); arm.position.y = 1.0; g.add(arm);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.02, 24).rotateX(Math.PI / 2), MAT.steelPlate.clone()); plate.position.y = r + 0.05; plate.castShadow = true; arm.add(plate);
    W.targets.push({ kind: 'plate', x, z, cy: 1.05 + r, r, arm, plate, swing: 0, swingV: 0, hits: 0 });
  }
  function popup(x, z) {
    const g = new THREE.Group(); g.position.set(x, 0, z); level.add(g);
    const base = new THREE.Mesh(boxGeo(0.9, 0.3, 0.4, 0.5), MAT.olive); base.position.y = 0.15; base.castShadow = true; g.add(base);
    const hinge = new THREE.Group(); hinge.position.y = 0.3; g.add(hinge);
    const sil = new THREE.Shape(); sil.moveTo(-0.25, 0); sil.lineTo(0.25, 0); sil.lineTo(0.25, 0.9); sil.quadraticCurveTo(0.25, 1.05, 0.1, 1.08); sil.lineTo(0.12, 1.3); sil.quadraticCurveTo(0, 1.45, -0.12, 1.3); sil.lineTo(-0.1, 1.08); sil.quadraticCurveTo(-0.25, 1.05, -0.25, 0.9); sil.lineTo(-0.25, 0);
    const board = new THREE.Mesh(new THREE.ShapeGeometry(sil), new THREE.MeshStandardMaterial({ color: 0x5f6b44, roughness: 0.9, side: THREE.DoubleSide })); board.castShadow = true; hinge.add(board);
    hinge.rotation.x = -Math.PI / 2;   // starts lying down
    W.targets.push({ kind: 'popup', x, z, hinge, board, up: 0, want: 0, t: 0, cy: 1.0 });
    solid(x, z, 0.45, 0.2, 0, 0.3, 'metal');
  }
  function barrel(x, z) {
    const g = new THREE.Group(); g.position.set(x, 0, z); level.add(g);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 16), MAT.red); body.position.y = 0.45; body.castShadow = true; g.add(body);
    for (const y of [0.2, 0.7]) { const rib = new THREE.Mesh(new THREE.TorusGeometry(0.305, 0.012, 4, 20), MAT.red); rib.rotation.x = Math.PI / 2; rib.position.y = y; g.add(rib); }
    const lbl = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.25), new THREE.MeshStandardMaterial({ map: TX.signTexture(['⚠'], '#e8d040', '#111', 128, 128) })); lbl.position.set(0, 0.5, 0.305); g.add(lbl);
    const box = solid(x, z, 0.3, 0.3, 0, 0.9, 'barrel');
    W.targets.push({ kind: 'barrel', x, z, g, box, hp: 30, dead: false, t: 0 });
  }
  function car(x, z, yaw) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; level.add(g);
    const body = new THREE.MeshStandardMaterial({ color: 0x6b7a86, roughness: 0.45, metalness: 0.6 });
    const add = (geo, m, px, py, pz) => { const o = new THREE.Mesh(geo, m); o.position.set(px, py, pz); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    add(new RoundedBoxGeometry(1.8, 0.7, 4.2, 3, 0.12), body, 0, 0.75, 0);
    add(new RoundedBoxGeometry(1.6, 0.6, 2.2, 3, 0.15), body, 0, 1.35, -0.2);
    add(boxGeo(1.5, 0.45, 0.05, 1), MAT.glass, 0, 1.38, 0.92); add(boxGeo(1.5, 0.45, 0.05, 1), MAT.glass, 0, 1.38, -1.32);
    for (const [px, pz] of [[-0.85, 1.3], [0.85, 1.3], [-0.85, -1.3], [0.85, -1.3]]) add(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 16).rotateZ(Math.PI / 2), MAT.black, px, 0.34, pz);
    const box = solid(x, z, 0.95, 2.15, yaw, 1.7, 'metal');
    W.targets.push({ kind: 'car', x, z, g, body, box, hp: 300, dead: false, t: 0 });
  }

  // ---------------- the battlefield ----------------
  function buildWar() {
    W.bounds = { x0: -88, x1: 88, z0: -124, z1: 124 };
    // roads and churned ground (mirrored so both sides are fair)
    const mirror = (pts) => pts.map(([x, z]) => [-x, -z]);
    const R1 = [[-70, 118], [-40, 60], [-8, 20], [0, 0]]; road(R1, 7); road(mirror(R1), 7);
    const R2 = [[-90, 30], [-40, 46], [10, 40], [60, 10], [90, 0]]; road(R2, 5, 'dirt', 0.6); road(mirror(R2), 5, 'dirt', 0.6);
    road([[-30, 0], [30, 0]], 10, 'dirt', 0.6);
    // both bases (allies south, enemy north)
    for (const side of [1, -1]) {
      const z0 = 112 * side, fl = side > 0 ? MAT.tent : MAT.tentTan;
      paint(0, z0, 22, 'dirt', 0.9);
      tent(-14, z0 + 4 * side, 0, fl); tent(14, z0 + 4 * side, 0, fl);
      truck(-26, z0, 0.3 * side + (side < 0 ? Math.PI : 0), side > 0 ? MAT.olive : MAT.tanMetal);
      hesco(-6, z0 - 10 * side, 5, 0); hesco(6, z0 - 10 * side, 5, 0);
      hesco(-20, z0 - 8 * side, 4, 0.4 * side); hesco(20, z0 - 8 * side, 4, -0.4 * side);
      for (let i = 0; i < 4; i++) crate(24 + (i % 2) * 1.3, z0 + (i < 2 ? 0 : 1.3) * side, 0.1 * i, 1, i === 0 ? 2 : 1);
      watchtower(30, z0 - 2 * side, 0);
      sandbags(-2.5, z0 + 6 * side, 2.5, 0, 2); sandbags(2.5, z0 + 6 * side, 2.5, 0, 2);
      W.props.push({ kind: 'ammo', x: 24.6, z: z0 + 0.6 * side, team: side > 0 ? 0 : 1 });
      // base flagpole (not capturable)
      const g = new THREE.Group(); g.position.set(0, 0, z0 + 2 * side); level.add(g);
      g.add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 7, 8).translate(0, 3.5, 0), MAT.steel), { castShadow: true }));
      const cl = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.9).translate(0.75, 0, 0), new THREE.MeshStandardMaterial({ color: side > 0 ? 0x2f7dff : 0xff3b2f, side: THREE.DoubleSide, roughness: 0.85 }));
      cl.position.y = 6.4; g.add(cl);
      berm(0, z0 + 13 * side, 60, 0, 2.5);
    }
    W.bases = [{ x: 0, z: 108 }, { x: 0, z: -108 }];
    // the three flags
    flagpole(-38, 52, 'A'); flagpole(0, 0, 'B'); flagpole(38, -52, 'C');
    // ---- around A (and mirrored for C): a ruined farm ----
    const half = (s, f) => { f(s); };
    for (const s of [1, -1]) half(s, s => {
      const X = (x) => x * s, Z = (z) => z * s, Y = (y) => s > 0 ? y : y + Math.PI;
      ruin(X(-46), Z(58), 9, 7, Y(0.15), s > 0 ? 3 : 7);
      ruin(X(-28), Z(62), 6, 5, Y(-0.3), s > 0 ? 4 : 8);
      stoneWall(X(-38), Z(42), 22, Y(0.05)); stoneWall(X(-52), Z(48), 12, Y(1.5));
      sandbags(X(-34), Z(47), 4, Y(0.1)); sandbags(X(-42), Z(46), 3, Y(-0.2));
      crate(X(-31), Z(55), 0.3, 1, 2); crate(X(-32.4), Z(55.4), 0.1);
      truck(X(-24), Z(46), Y(2.2));
      for (let i = 0; i < 6; i++) tree(X(-66 + i * 3 + Math.sin(i) * 2), Z(66 + Math.cos(i * 2) * 6), 0.9 + (i % 3) * 0.15);
      for (let i = 0; i < 5; i++) tree(X(-70 + Math.sin(i * 3) * 6), Z(20 + i * 8), 0.8 + (i % 2) * 0.3, i % 3 === 0);
      // mid-field cover between your flag and the centre
      container(X(-14), Z(32), Y(0.5), s > 0 ? 0 : 1); container(X(-6), Z(38), Y(-0.2), s > 0 ? 2 : 3);
      container(X(18), Z(30), Y(1.2), 4, true);
      sandbags(X(4), Z(28), 4, Y(0)); sandbags(X(10), Z(24), 3, Y(0.6));
      jersey(X(-20), Z(20), Y(0.3)); jersey(X(-23), Z(19), Y(0.25)); jersey(X(24), Z(14), Y(-0.4));
      nest(X(30), Z(42), 2.8, s > 0 ? 2.4 : 2.4 - Math.PI, s > 0 ? 4.2 : 4.2 - Math.PI);
      for (let i = 0; i < 4; i++) hedgehog(X(-60 + i * 5), Z(34 - i * 2));
      wireLine(X(46), Z(30), 14, Y(0.4)); wireLine(X(-58), Z(10), 12, Y(-0.3));
      ruin(X(56), Z(48), 7, 6, Y(0.9), s > 0 ? 5 : 9);
      for (let i = 0; i < 8; i++) tree(X(62 + Math.sin(i * 1.7) * 8), Z(60 + i * 6), 0.9 + (i % 3) * 0.2, i % 4 === 1);
      crate(X(48), Z(70), 0.2); crate(X(49.3), Z(70.4), 0.5);
      stoneWall(X(62), Z(30), 16, Y(1.2));
      paint(X(-20), Z(75), 6, 'mud', 0.8); paint(X(40), Z(18), 5, 'mud', 0.7);
      // shell craters already in the ground
      for (let i = 0; i < 8; i++) { const cx = X(-60 + ((i * 37) % 120)), cz = Z(14 + ((i * 23) % 60)); paint(cx, cz, 3.5, 'scorch', 0.5); paint(cx, cz, 5, 'dirt', 0.6); }
    });
    // ---- B: the village square in the middle ----
    ruin(-14, -8, 8, 7, 0.1, 11); ruin(14, 8, 8, 7, 0.1 + Math.PI, 12);
    ruin(-12, 13, 6, 6, -0.2, 13); ruin(12, -13, 6, 6, -0.2 + Math.PI, 14);
    tankWreck(4, 3.5, 0.9);
    { const w = mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.9, 16, 1, true), MAT.concrete, -4, 0.45, -5); w.material = MAT.concrete.clone(); w.material.side = THREE.DoubleSide; solid(-4, -5, 1.1, 1.1, 0, 0.9, 'rock'); }
    sandbags(-6, 6, 3, 0.8); sandbags(6, -6, 3, 0.8);
    crate(-2, 10, 0.3); crate(2, -10, 0.3);
    jersey(-24, -2, 1.5); jersey(24, 2, 1.5);
    for (let i = 0; i < 6; i++) { tree(-30 + i * 2.2, -24 - (i % 2) * 2, 0.9, i % 2 === 0); tree(30 - i * 2.2, 24 + (i % 2) * 2, 0.9, i % 2 === 0); }
    // edges of the map: berms and trees, and a fence of barbed wire
    berm(-92, 0, 250, Math.PI / 2, 3); berm(92, 0, 250, Math.PI / 2, 3);
    for (let i = 0; i < 24; i++) { tree(-98 - Math.random() * 20, -120 + i * 10 + Math.random() * 5, 1 + Math.random() * 0.4); tree(98 + Math.random() * 20, -120 + i * 10 + Math.random() * 5, 1 + Math.random() * 0.4); }
    for (let i = 0; i < 16; i++) { tree(-90 + i * 12 + Math.random() * 4, 132 + Math.random() * 10, 1 + Math.random() * 0.4); tree(-90 + i * 12 + Math.random() * 4, -132 - Math.random() * 10, 1 + Math.random() * 0.4); }
    // far-away smoke columns over the horizon: the war is bigger than this field
    for (const [x, z] of [[-220, -300], [260, -180], [-300, 140], [180, 320], [40, -380]]) W.emitters.push({ x, y: 4, z, kind: 'column', rate: 3, t: 0 });
  }

  // ---------------------------------------------------------------- collision and rays
  // push a circle (soldier) out of every solid box; returns true if it touched one
  W.collide = (p, r = 0.35, wireSlow = null) => {
    let hit = false;
    for (const b of W.boxes) {
      if (b.noWalk || b.y0 > 1.2 || b.y1 < 0.3) continue;
      const dx = p.x - b.x, dz = p.z - b.z;
      if (dx * dx + dz * dz > (b.r + r + 0.2) ** 2) continue;
      const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
      const qx = clamp(lx, -b.hx, b.hx), qz = clamp(lz, -b.hz, b.hz);
      const ex = lx - qx, ez = lz - qz, d2 = ex * ex + ez * ez;
      if (b.pass) { if (d2 < r * r && wireSlow) wireSlow.v = true; continue; }
      if (d2 >= r * r) continue;
      hit = true;
      let nx, nz, pen;
      if (d2 > 1e-8) { const d = Math.sqrt(d2); nx = ex / d; nz = ez / d; pen = r - d; }
      else { const px = b.hx - Math.abs(lx), pz = b.hz - Math.abs(lz); if (px < pz) { nx = Math.sign(lx) || 1; nz = 0; pen = px + r; } else { nx = 0; nz = Math.sign(lz) || 1; pen = pz + r; } }
      const wx = nx * b.c + nz * b.s, wz = -nx * b.s + nz * b.c;
      p.x += wx * pen; p.z += wz * pen;
    }
    const B = W.bounds;
    p.x = clamp(p.x, B.x0, B.x1); p.z = clamp(p.z, B.z0, B.z1);
    return hit;
  };
  // ray against boxes and the ground. o, d: Vector3 (d normalised). returns { t, box, n: Vector3, mat } or null
  const hitN = new THREE.Vector3();
  W.ray = (o, d, maxT = 500, skipPass = true, maxY0 = 1e9) => {
    let best = maxT, bb = null, bn = 0, bnAxis = 0;
    for (const b of W.boxes) {
      if ((skipPass && b.pass) || b.y0 > maxY0) continue;
      const dx = o.x - b.x, dz = o.z - b.z;
      // quick reject: distance from the box centre to the ray line (2D)
      const along = -(dx * d.x + dz * d.z), hl = Math.hypot(d.x, d.z) || 1e-6;
      if (along < -b.r * hl - 0.1 && dx * dx + dz * dz > b.r * b.r) continue;
      const cx = dx * d.z - dz * d.x; if (Math.abs(cx) / hl > b.r + 0.05) continue;
      const lox = dx * b.c - dz * b.s, loz = dx * b.s + dz * b.c;
      const ldx = d.x * b.c - d.z * b.s, ldz = d.x * b.s + d.z * b.c;
      let t0 = 0, t1 = best, ax = -1;
      const slab = (o1, d1, lo, hi, axis) => {
        if (Math.abs(d1) < 1e-9) return o1 >= lo && o1 <= hi;
        let a = (lo - o1) / d1, c = (hi - o1) / d1, sgn = -1;
        if (a > c) { const t = a; a = c; c = t; sgn = 1; }
        if (a > t0) { t0 = a; ax = axis * sgn; }
        t1 = Math.min(t1, c);
        return t0 <= t1;
      };
      if (!slab(lox, ldx, -b.hx, b.hx, 1)) continue;
      if (!slab(o.y, d.y, b.y0, b.y1, 2)) continue;
      if (!slab(loz, ldz, -b.hz, b.hz, 3)) continue;
      if (t0 > 0 && t0 < best) { best = t0; bb = b; bnAxis = ax; }
    }
    // ground
    if (d.y < -1e-6) { const tg = -o.y / d.y; if (tg > 0 && tg < best) { best = tg; bb = null; bnAxis = 0; return { t: tg, box: null, n: hitN.set(0, 1, 0), mat: groundKind(o.x + d.x * tg, o.z + d.z * tg) }; } }
    if (!bb) return null;
    const ax = Math.abs(bnAxis), sg = Math.sign(bnAxis) * -1;
    if (ax === 2) hitN.set(0, -sg, 0); else {
      const lx = ax === 1 ? -sg : 0, lz = ax === 3 ? -sg : 0;
      hitN.set(lx * bb.c + lz * bb.s, 0, -lx * bb.s + lz * bb.c);
    }
    // the normal faces back toward the ray
    if (hitN.dot(d) > 0) hitN.negate();
    void bn;
    return { t: best, box: bb, n: hitN, mat: bb.mat };
  };
  function groundKind(x, z) {
    if (!maskData) return 'grass';
    const [u, v] = toMask(x, z); if (u < 0 || v < 0 || u >= MASK_N || v >= MASK_N) return 'grass';
    const i = ((v | 0) * MASK_N + (u | 0)) * 4;
    return maskData[i + 1] > 120 ? 'mud' : maskData[i] > 110 ? 'dirt' : 'grass';
  }
  W.groundKind = groundKind;
  const lo = new THREE.Vector3(), ld = new THREE.Vector3();
  W.los = (a, b) => {
    ld.subVectors(b, a); const L = ld.length(); if (L < 0.01) return true; ld.divideScalar(L);
    const h = W.ray(lo.copy(a), ld, L - 0.05);
    return !h || h.t >= L - 0.1;
  };

  // ---------------------------------------------------------------- route maps for the bots
  // a grid of 1 m cells; for each place worth going to, the walking distance from every cell
  const NAV = { cell: 1, nx: 0, nz: 0, x0: 0, z0: 0, blocked: null, fields: {} };
  function buildNav() {
    const B = W.bounds, c = NAV.cell;
    NAV.x0 = B.x0; NAV.z0 = B.z0; NAV.nx = Math.ceil((B.x1 - B.x0) / c) + 1; NAV.nz = Math.ceil((B.z1 - B.z0) / c) + 1;
    const N = NAV.nx * NAV.nz, bl = NAV.blocked = new Uint8Array(N);
    const r = 0.5;
    for (const b of W.boxes) {
      if (b.noWalk || b.y0 > 1.2 || b.y1 < 0.3) continue;
      const ext = b.r + r + 1;
      const i0 = Math.max(0, Math.floor((b.x - ext - NAV.x0) / c)), i1 = Math.min(NAV.nx - 1, Math.ceil((b.x + ext - NAV.x0) / c));
      const j0 = Math.max(0, Math.floor((b.z - ext - NAV.z0) / c)), j1 = Math.min(NAV.nz - 1, Math.ceil((b.z + ext - NAV.z0) / c));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = NAV.x0 + i * c, z = NAV.z0 + j * c, dx = x - b.x, dz = z - b.z;
        const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
        const ex = Math.max(0, Math.abs(lx) - b.hx), ez = Math.max(0, Math.abs(lz) - b.hz);
        if (ex * ex + ez * ez < (b.pass ? 0.2 : r * r)) bl[j * NAV.nx + i] = b.pass ? 2 : 1;
      }
    }
    NAV.fields = {};
    W.flags.forEach(F => NAV.fields[F.name] = field(F.x, F.z));
    W.bases.forEach((b, i) => NAV.fields['base' + i] = field(b.x, b.z));
  }
  function field(gx, gz) {
    const { nx, nz, blocked } = NAV, N = nx * nz, dist = new Float64Array(N).fill(1e9);
    const si = clamp(Math.round((gx - NAV.x0) / NAV.cell), 0, nx - 1), sj = clamp(Math.round((gz - NAV.z0) / NAV.cell), 0, nz - 1);
    // Dijkstra with a binary heap
    const heap = [], push = (d, i) => { heap.push([d, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    // a radius of goal cells (the flag circle)
    for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) { const i = si + di, j = sj + dj; if (i < 0 || j < 0 || i >= nx || j >= nz) continue; const k = j * nx + i; if (blocked[k] === 1) continue; dist[k] = Math.hypot(di, dj) * 0.5; push(dist[k], k); }
    const nb = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    while (heap.length) {
      const [d, k] = pop(); if (d > dist[k]) continue;
      const i = k % nx, j = (k / nx) | 0;
      for (const [di, dj, w] of nb) {
        const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
        const kk = b * nx + a; if (blocked[kk] === 1) continue;
        if (di && dj && (blocked[j * nx + a] === 1 || blocked[b * nx + i] === 1)) continue;   // no corner cutting
        const nd = d + w * (blocked[kk] === 2 ? 4 : 1);
        if (nd < dist[kk]) { dist[kk] = nd; push(nd, kk); }
      }
    }
    return dist;
  }
  // which way to walk from (x, z) to reach goal (a flag name or 'base0'/'base1'); returns an angle or null
  W.navDir = (x, z, goal) => {
    const F = NAV.fields[goal]; if (!F) return null;
    const { nx, nz } = NAV;
    const i = clamp(Math.round((x - NAV.x0) / NAV.cell), 0, nx - 1), j = clamp(Math.round((z - NAV.z0) / NAV.cell), 0, nz - 1);
    // look a few cells ahead along the downhill path, then head for that point
    let ci = i, cj = j;
    if (F[cj * nx + ci] >= 1e8) {   // standing in a blocked cell: step to the nearest open one
      let best = 1e9;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= nz) continue; const v = F[b * nx + a]; if (v < best) { best = v; ci = a; cj = b; } }
    }
    for (let s = 0; s < 4; s++) {
      let bi = ci, bj = cj, bv = F[cj * nx + ci];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a = ci + di, b = cj + dj; if (a < 0 || b < 0 || a >= nx || b >= nz) continue; const v = F[b * nx + a]; if (v < bv) { bv = v; bi = a; bj = b; } }
      if (bi === ci && bj === cj) break;
      ci = bi; cj = bj;
    }
    const tx = NAV.x0 + ci * NAV.cell, tz = NAV.z0 + cj * NAV.cell;
    if (Math.hypot(tx - x, tz - z) < 0.3) return null;
    return Math.atan2(tx - x, tz - z);
  };
  W.navDist = (x, z, goal) => { const F = NAV.fields[goal]; if (!F) return 1e9; const i = clamp(Math.round((x - NAV.x0) / NAV.cell), 0, NAV.nx - 1), j = clamp(Math.round((z - NAV.z0) / NAV.cell), 0, NAV.nz - 1); return F[j * NAV.nx + i]; };
  // a place to take cover from a threat: behind the nearest solid box, on the far side from the threat
  W.coverNear = (x, z, tx, tz, maxD = 12, minH = 0.7) => {
    let best = null, bd = maxD;
    for (const b of W.boxes) {
      if (b.pass || b.noWalk || b.y1 < minH || b.y0 > 0.3) continue;
      const d = Math.hypot(b.x - x, b.z - z) - b.r; if (d > bd) continue;
      // point behind the box (local frame), away from the threat
      const ax = tx - b.x, az = tz - b.z, al = Math.hypot(ax, az) || 1;
      const lx = (-ax / al) * b.c - (-az / al) * b.s, lz = (-ax / al) * b.s + (-az / al) * b.c;
      const k = Math.abs(lx) / b.hx > Math.abs(lz) / b.hz ? b.hx / Math.max(1e-3, Math.abs(lx)) : b.hz / Math.max(1e-3, Math.abs(lz));
      let px = lx * k, pz = lz * k; const pl = Math.hypot(px, pz) || 1; px += px / pl * 0.75; pz += pz / pl * 0.75;
      const wx = b.x + px * b.c + pz * b.s, wz = b.z - px * b.s + pz * b.c;
      if (wx < W.bounds.x0 + 1 || wx > W.bounds.x1 - 1 || wz < W.bounds.z0 + 1 || wz > W.bounds.z1 - 1) continue;
      const tp = { x: wx, z: wz }; W.collide(tp, 0.4); if (Math.hypot(tp.x - wx, tp.z - wz) > 0.15) continue;   // that spot is inside something else
      bd = d; best = { x: wx, z: wz, box: b, high: b.y1 > 1.5 };
    }
    return best;
  };

  // ---------------------------------------------------------------- per frame
  const texel = (SS * 2) / 2048;
  W.update = (dt, t, focus) => {
    sun.target.position.set(Math.round(focus.x / texel) * texel, 0, Math.round(focus.z / texel) * texel);
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 140);
    dome.position.copy(focus);
    ground.position.set(Math.round(focus.x / 50) * 50, 0, Math.round(focus.z / 50) * 50);
    W.hills.position.set(focus.x, 0, focus.z);
    grass.update(t, focus);
    W.updateFlags(t);
  };
  W.grass = grass;
  return W;
}

// ---------------------------------------------------------------- grass blades (wrapping round the player)
function buildGrass(scene, densityFn, count = 60000) {
  const PATCH = 44, RESN = 256, HALF = 160;
  const data = new Float32Array(RESN * RESN * 4);
  const map = new THREE.DataTexture(data, RESN, RESN, THREE.RGBAFormat, THREE.FloatType);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  const segs = 4, bp = [], bi = [];
  for (let s = 0; s <= segs; s++) { const t = s / segs, w = 0.02 * (1 - t * 0.9); bp.push(-w, t, 0, w, t, 0); }
  for (let s = 0; s < segs; s++) { const a = s * 2; bi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
  geo.setIndex(bi);
  const off = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) { off[i * 4] = Math.random() * PATCH; off[i * 4 + 1] = Math.random() * PATCH; off[i * 4 + 2] = Math.random() * 6.283; off[i * 4 + 3] = Math.random(); }
  geo.setAttribute('blade', new THREE.InstancedBufferAttribute(off, 4));
  geo.instanceCount = count;
  const uni = { center: { value: new THREE.Vector2() }, time: { value: 0 }, dmap: { value: map }, player: { value: new THREE.Vector3() } };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 1, metalness: 0, envMapIntensity: 0.4 });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 blade; uniform vec2 center; uniform float time; uniform sampler2D dmap; uniform vec3 player;
      varying vec3 vGCol; varying float vT;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', `
        vec2 wp = center + mod(blade.xy - center + ${(PATCH / 2).toFixed(1)}, ${PATCH.toFixed(1)}) - ${(PATCH / 2).toFixed(1)};
        vec2 uv = (wp + ${HALF.toFixed(1)}) / ${(HALF * 2).toFixed(1)};
        float dens = (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) ? 0.8 : texture2D(dmap, uv).r;
        float dist = length(wp - center);
        float keep = step(blade.w, dens) * (1.0 - smoothstep(${(PATCH * 0.36).toFixed(1)}, ${(PATCH * 0.5).toFixed(1)}, dist));
        float H = (0.14 + blade.w * 0.28) * keep;
        float t = position.y; vT = t;
        float c = cos(blade.z), s = sin(blade.z); vec3 p = vec3(position.x * c, 0.0, position.x * s);
        float gust = sin(wp.x * 0.07 + time * 1.3) * 0.5 + sin(wp.y * 0.05 + time * 0.9) * 0.5;
        vec2 bend = vec2(0.5, 0.3) * (0.25 + gust * 0.35) + vec2(sin(time * 3.1 + blade.z * 5.0), cos(time * 2.7 + blade.w * 7.0)) * 0.05;
        vec2 away = wp - player.xz; float pd = length(away);
        bend += normalize(away + 1e-4) * smoothstep(0.9, 0.0, pd) * 1.2;
        bend += vec2(cos(blade.z * 3.7), sin(blade.z * 3.7)) * (0.25 + blade.w * 0.35);
        p.xz += bend * t * t * H;
        p.y = t * H * (1.0 - 0.25 * length(bend) * t);
        vec3 transformed = vec3(wp.x + p.x, p.y - 0.01, wp.y + p.z);
        float tone = fract(blade.z * 7.13);
        vGCol = mix(vec3(0.22, 0.3, 0.1), vec3(0.4, 0.42, 0.17), tone);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGCol; varying float vT;')
      .replace('#include <map_fragment>', 'diffuseColor.rgb *= vGCol * mix(0.32, 0.75, vT);');
  };
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.receiveShadow = true;
  scene.add(mesh);
  return {
    mesh,
    refresh() {
      for (let j = 0; j < RESN; j++) for (let i = 0; i < RESN; i++) {
        const x = i / (RESN - 1) * HALF * 2 - HALF, z = j / (RESN - 1) * HALF * 2 - HALF;
        data[(j * RESN + i) * 4] = densityFn(x, z);
      }
      map.needsUpdate = true;
    },
    update(t, p) { uni.time.value = t; uni.center.value.set(p.x, p.z); uni.player.value.copy(p); },
    setCount(n) { geo.instanceCount = Math.min(count, n); },
  };
}
