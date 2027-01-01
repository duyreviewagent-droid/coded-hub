// LEAVES-rolling — the garden: a real photographed backyard (Poly Haven "studio_garden", CC0) projected
// onto the ground around a real lawn, lit by the same photo (HDR) with the sun found from it.
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { WIND, Tree, leafMaterial, leafDepthMaterial, tileUV } from './tree.js';

export const YARD = 9.2;          // trees can go anywhere within this radius
export const LAWN = 12.5;         // the real lawn mesh; beyond it the photo takes over

export function createWorld(canvas, quality, onProgress) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
  const manager = new THREE.LoadingManager();
  manager.onProgress = (u, a, b) => onProgress && onProgress(a / b);
  const W = { renderer, scene, camera, props: [], crate: null, sun: null, ready: null, quality };

  // ---- sun ----
  const sun = new THREE.DirectionalLight(0xfff1dc, 3.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera; sc.left = sc.bottom = -14; sc.right = sc.top = 14; sc.near = 1; sc.far = 80;
  sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
  scene.add(sun, sun.target); W.sun = sun;

  // ---- the photo: lighting + projected backdrop ----
  const hdrP = new RGBELoader(manager).setDataType(THREE.FloatType).loadAsync('assets/hdri/studio_garden.hdr').then(hdr => {
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromEquirectangular(hdr).texture;
    scene.environmentIntensity = 1.0;
    // the sun is the brightest patch of the photo
    const { data, width: w, height: h } = hdr.image;
    let best = 0, bi = 0;
    for (let y = 0; y < h * 0.5; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, l = data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11; if (l > best) { best = l; bi = y * w + x; } }
    const px = bi % w, py = Math.floor(bi / w);
    const u = (px + 0.5) / w, v = 1 - (py + 0.5) / h;
    const lat = (v - 0.5) * Math.PI, lon = 2 * Math.PI * u;
    W.sunDir = new THREE.Vector3(-Math.cos(lon) * Math.cos(lat), Math.sin(lat), -Math.sin(lon) * Math.cos(lat)).normalize();
    // keep the sun a little lower than straight up so trees throw readable shadows
    if (W.sunDir.y > 0.82) { const k = Math.sqrt((1 - 0.82 * 0.82) / Math.max(1e-4, 1 - W.sunDir.y ** 2)); W.sunDir.x *= k; W.sunDir.z *= k; W.sunDir.y = 0.82; W.sunDir.normalize(); }
    sun.position.copy(W.sunDir).multiplyScalar(40); sun.target.position.set(0, 0, 0);
    hdr.dispose(); pm.dispose();
  });
  // the photo itself is the faraway backdrop: sky, the big trees, the house and walls
  const jpgP = new THREE.TextureLoader(manager).loadAsync('assets/hdri/studio_garden.jpg').then(t => {
    t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping;
    scene.background = t; scene.backgroundIntensity = 0.95;
  });
  // ---- the lawn: photo-scanned grass texture, fading into the photo at its edge ----
  const tl = new THREE.TextureLoader(manager);
  const ld = (f, srgb, rep) => { const t = tl.load(f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 16; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const fade = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128); gr.addColorStop(0, '#fff'); gr.addColorStop(0.72, '#fff'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c); })();
  const lawnMat = new THREE.MeshStandardMaterial({
    map: ld('assets/tex/leafy_grass_diff.jpg', true, LAWN / 1.6), normalMap: ld('assets/tex/leafy_grass_nor.jpg', false, LAWN / 1.6), roughnessMap: ld('assets/tex/leafy_grass_arm.jpg', false, LAWN / 1.6),
    color: 0x93a578, alphaMap: fade, transparent: true, depthWrite: false, roughness: 1,
  });
  // the alpha fade must use plain 0..1 uvs, not the repeated ones
  lawnMat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <alphamap_fragment>', 'diffuseColor.a *= texture2D( alphaMap, vAlphaUv0 ).g;').replace('#include <common>', '#include <common>\nvarying vec2 vAlphaUv0;'); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vAlphaUv0;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvAlphaUv0 = uv;'); };
  const lawn = new THREE.Mesh(new THREE.CircleGeometry(LAWN, 96).rotateX(-Math.PI / 2), lawnMat);
  lawn.receiveShadow = true; lawn.position.y = 0.002; lawn.renderOrder = 0; scene.add(lawn); W.lawn = lawn;
  // a shadow catcher a bit wider, so tree shadows fall onto the photo's ground too
  // beyond the lawn: rougher grass running out to the photo's horizon
  const outer = new THREE.Mesh(new THREE.CircleGeometry(300, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({
    map: ld('assets/tex/leafy_grass_diff.jpg', true, 300 / 2.2), normalMap: ld('assets/tex/leafy_grass_nor.jpg', false, 300 / 2.2), color: 0x7d8d62, roughness: 1 }));
  outer.receiveShadow = true; outer.position.y = -0.01; scene.add(outer);
  W.fence = makeFence(ld);
  scene.add(W.fence);
  scene.add(makeHedge(quality));
  // mature trees all round outside the garden: the photo's big trees and sky show above them
  W.woods = [];
  {
    let s = 41; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const kinds = ['oak', 'beech', 'linden', 'birch', 'oak', 'linden', 'willow', 'smaple'];
    const n = quality >= 2 ? 22 : 14;
    for (let i = 0; i < n; i++) {
      const a = (i + r() * 0.6) / n * Math.PI * 2, d = 30 + r() * 7;
      const t = new Tree(scene, { sp: kinds[i % kinds.length], variant: 'normal', x: Math.cos(a) * d, z: Math.sin(a) * d, rot: r() * 6, seed: 500 + i * 17, growth: 1, slots: new Array(200).fill(1), backdrop: true, cards: 6 });
      t.group.scale.multiplyScalar(2.1 + r() * 0.7); t.writeMatrices();
      W.woods.push(t);
    }
  }

  // ---- grass blades: mown lawn, each blade bends in the wind ----
  W.grass = makeGrass(quality >= 2 ? 80000 : quality >= 1 ? 45000 : 18000);
  scene.add(W.grass);

  // ---- props (Poly Haven, CC0): the selling crate, a bench, the gnome, tools ----
  const gl = new GLTFLoader(manager);
  const prop = (name, x, z, rotY = 0, s = 1, extra) => gl.loadAsync(`assets/models/${name}/${name}.gltf`).then(g => {
    const o = g.scene; o.position.set(x, 0, z); o.rotation.y = rotY; o.scale.setScalar(s);
    o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; if (m.material.map) m.material.map.anisotropy = 8; } });
    scene.add(o); W.props.push({ name, o, x, z, r: extra?.r ?? 0.6 }); if (extra?.then) extra.then(o);
    return o;
  });
  const P = [
    prop('wooden_crate_01', -7.6, 4.2, 0.5, 1.15, { r: 0.8, then: o => { W.crate = o; } }),
    prop('wooden_bucket_01', -6.6, 5.2, 0.2, 1, { r: 0.35 }),
    prop('painted_wooden_bench', 2.5, -9.4, 0.05, 1, { r: 1.2 }),
    prop('garden_gloves_01', 2.2, -9.35, 0.4, 1, { r: 0.1, then: o => { o.position.y = 0.45; } }),
    prop('garden_gnome', 8.2, 2.2, -1.9, 1.1, { r: 0.35 }),
    prop('watering_can_metal_01', 7.4, 3.6, 0.9, 1, { r: 0.4 }),
    prop('rusted_spade_01', -8.6, -3.2, 0.3, 1, { r: 0.3, then: o => { o.rotation.z = 0.12; } }),
    prop('tree_stump_01', -6.4, -7.0, 1.2, 1, { r: 0.7 }),
    prop('rock_moss_set_01', 6.8, -6.4, 0.4, 1, { r: 0.9 }),
    prop('fern_02', -5.7, -7.9, 0, 1.2, { r: 0.4 }),
    prop('fern_02', 9.0, -3.8, 2, 1.0, { r: 0.4 }),
    prop('fern_02', 6.0, 8.0, 4, 1.1, { r: 0.4 }),
  ];
  // dandelions dotted round the lawn
  gl.loadAsync('assets/models/dandelion_01/dandelion_01.gltf').then(g => {
    let s = 9; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 14; i++) {
      const a = r() * Math.PI * 2, d = 6 + r() * 5.5, o = g.scene.clone();
      o.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); o.rotation.y = r() * 6; o.scale.setScalar(0.8 + r() * 0.5);
      o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      scene.add(o);
    }
  });

  // ---- post ----
  let composer, film;
  const FilmShader = {
    uniforms: { tDiffuse: { value: null }, time: { value: 0 }, res: { value: new THREE.Vector2(1, 1) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float time; uniform vec2 res; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
      void main(){ vec2 c = vUv - 0.5; vec3 col = texture2D(tDiffuse, vUv).rgb;
        col *= mix(1.0, 0.72, smoothstep(0.15, 0.75, dot(c, c) * 1.8));
        col += (h(vUv * res + fract(time) * 91.7) - 0.5) * 0.018;
        gl_FragColor = vec4(col, 1.0); }`,
  };
  W.buildComposer = q => {
    W.quality = q;
    const pr = Math.min(devicePixelRatio, q >= 2 ? 2 : q >= 1 ? 1.25 : 1);
    renderer.setPixelRatio(pr);
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: q >= 1 ? 4 : 0 });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    if (q >= 3) { const ao = new GTAOPass(scene, camera, innerWidth, innerHeight); ao.blendIntensity = 0.8; ao.updateGtaoMaterial({ radius: 0.5, thickness: 1, samples: 12 }); composer.addPass(ao); }
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.12, 0.4, 0.95));
    composer.addPass(new OutputPass());
    film = new ShaderPass(FilmShader); composer.addPass(film);
    sun.shadow.mapSize.setScalar(q >= 2 ? 4096 : 2048); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    W.resize();
  };
  W.resize = () => {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); film.uniforms.res.value.set(w, h); }
  };
  W.render = t => { film.uniforms.time.value = t; composer.render(); };
  addEventListener('resize', () => W.resize());
  W.buildComposer(quality);
  W.ready = Promise.all([hdrP, jpgP, ...P]);
  return W;
}

// blades: a thin bent strip, rooted in the ground, coloured from a mown-lawn palette
function makeGrass(N) {
  const seg = 3, pos = [], idx = [];
  for (let i = 0; i <= seg; i++) { const t = i / seg, w = 0.012 * (1 - t * 0.85); pos.push(-w, t, 0, w, t, 0); }
  for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const off = new Float32Array(N * 4), col = new Float32Array(N * 3);
  let s = 3; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const pal = [[0.2, 0.34, 0.09], [0.25, 0.4, 0.11], [0.17, 0.3, 0.08], [0.3, 0.42, 0.14], [0.34, 0.4, 0.16]];
  for (let i = 0; i < N; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * (LAWN - 1.4);
    off[i * 4] = Math.cos(a) * d; off[i * 4 + 1] = Math.sin(a) * d;
    off[i * 4 + 2] = (0.05 + r() * 0.06) * (d > LAWN - 3 ? Math.max(0.2, (LAWN - 1.4 - d) / 1.6) : 1);   // height (shorter where the lawn fades out)
    off[i * 4 + 3] = r() * Math.PI * 2;
    const c = pal[Math.floor(r() * pal.length)], k = 0.8 + r() * 0.35;
    col[i * 3] = c[0] * k; col[i * 3 + 1] = c[1] * k; col[i * 3 + 2] = c[2] * k;
  }
  g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4));
  g.setAttribute('aCol', new THREE.InstancedBufferAttribute(col, 3));
  g.instanceCount = N;
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.85 });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = WIND.time; sh.uniforms.uWind = WIND.wind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aOff; attribute vec3 aCol; varying vec3 vCol; varying float vH; uniform float uTime, uWind;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', `
        float t = position.y; vH = t;
        vec3 transformed = vec3(position.x, 0.0, 0.0);
        float ca = cos(aOff.w), sa = sin(aOff.w);
        transformed = vec3(transformed.x * ca, 0.0, transformed.x * sa);
        float h = aOff.z;
        float bend = (0.25 + 0.2 * sin(uTime * 1.3 + aOff.x * 0.6 + aOff.y * 0.4) + 0.1 * sin(uTime * 4.0 + aOff.x * 3.0)) * uWind;
        transformed += vec3(aOff.x + bend * t * t * h * 0.9 + sa * t * t * h * 0.35, t * h, aOff.y + bend * t * t * h * 0.4 - ca * t * t * h * 0.35);
        vCol = aCol;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCol; varying float vH;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( vCol * mix(0.35, 0.95, vH), opacity );');
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false; mesh.receiveShadow = true;
  return mesh;
}

// a weathered board fence round the garden (Poly Haven planks, CC0): posts, two rails, boards
export const FENCE_R = 13.6;
function makeFence(ld) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ map: ld('assets/tex/weathered_planks_diff.jpg', true, 1), normalMap: ld('assets/tex/weathered_planks_nor.jpg', false, 1), roughnessMap: ld('assets/tex/weathered_planks_arm.jpg', false, 1), color: 0xd8cfc0 });
  const N = 44, H = 1.75;
  const boardGeo = new THREE.BoxGeometry(0.14, H, 0.025);
  // boards use a slice of the plank texture each
  const per = Math.ceil(2 * Math.PI * FENCE_R / 0.155);
  const boards = new THREE.InstancedMesh(boardGeo, mat, per);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
  let r = 5; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < per; i++) {
    const a = i / per * Math.PI * 2, h = 1 + (rnd() - 0.5) * 0.04;
    v.set(Math.cos(a) * FENCE_R, H * h / 2, Math.sin(a) * FENCE_R);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a + Math.PI / 2 + (rnd() - 0.5) * 0.03);
    s.set(1, h, 1); m.compose(v, q, s); boards.setMatrixAt(i, m);
  }
  boards.castShadow = true; boards.receiveShadow = true; g.add(boards);
  const postGeo = new THREE.BoxGeometry(0.11, H + 0.12, 0.11), railGeo = new THREE.BoxGeometry(1, 0.09, 0.045);
  const posts = new THREE.InstancedMesh(postGeo, mat, N), rails = new THREE.InstancedMesh(railGeo, mat, N * 2);
  const seg = 2 * Math.PI * (FENCE_R - 0.06) * Math.sin(Math.PI / N) * 2;
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI * 2, rr = FENCE_R - 0.06;
    v.set(Math.cos(a) * rr, (H + 0.12) / 2, Math.sin(a) * rr); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a); s.set(1, 1, 1);
    m.compose(v, q, s); posts.setMatrixAt(i, m);
    const am = a + Math.PI / N;
    for (const [k, y] of [[0, 0.35], [1, H - 0.3]]) {
      v.set(Math.cos(am) * (rr - 0.02), y, Math.sin(am) * (rr - 0.02)); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -am + Math.PI / 2); s.set(seg / 2, 1, 1);
      m.compose(v, q, s); rails.setMatrixAt(i * 2 + k, m);
    }
  }
  for (const o of [posts, rails]) { o.castShadow = true; o.receiveShadow = true; g.add(o); }
  return g;
}

// a clipped hedge just outside the fence: thousands of leaf cards packed into a ring
function makeHedge(quality) {
  const N = quality >= 2 ? 9000 : 5000, R0 = 14.0, R1 = 15.4, H = 2.7;
  const g = new THREE.PlaneGeometry(1, 1);
  const tile = tileUV('oval', false), aTile = new Float32Array(N * 2), aSway = new Float32Array(N);
  const mesh = new THREE.InstancedMesh(g, leafMaterial(), N);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < N; i++) {
    const a = r() * Math.PI * 2, rr = R0 + Math.pow(r(), 0.7) * (R1 - R0), y = Math.pow(r(), 0.8) * H;
    v.set(Math.cos(a) * rr, y, Math.sin(a) * rr);
    e.set(r() * 6.28, r() * 6.28, r() * 6.28); q.setFromEuler(e); sc.setScalar(0.55 + r() * 0.35);
    m.compose(v, q, sc); mesh.setMatrixAt(i, m);
    const k = 0.45 + 0.55 * (rr - R0) / (R1 - R0) * 0 + (y / H) * 0.35 + r() * 0.25;   // darker low down and inside
    c.setRGB(0.16 * k, 0.3 * k, 0.1 * k); mesh.setColorAt(i, c);
    aTile[i * 2] = tile[0]; aTile[i * 2 + 1] = tile[1]; aSway[i] = 0.15 + r() * 0.2;
  }
  g.setAttribute('aTile', new THREE.InstancedBufferAttribute(aTile, 2));
  g.setAttribute('aSway', new THREE.InstancedBufferAttribute(aSway, 1));
  mesh.customDepthMaterial = leafDepthMaterial();
  mesh.castShadow = false; mesh.receiveShadow = true;
  return mesh;
}
