// The realistic 3D world. Takes over from the 2D painted scene (same Scene API) once WebGL and assets are ready;
// if anything fails, the 2D scene simply keeps running.
import * as THREE from "three";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { buildMonster, animate } from "./monster3d.js";

// realms: photo sky, colour grade, fog, moon, weather
const REALMS = [
  { hdri: "narrow_moonlit_road", exp: 0.16, tint: [0.62, 0.78, 1.0], sat: 0.45, fog: 0x0b1218, dens: 0.032, moon: 0x9fb8e0, p: "spore", ground: [0.55, 0.6, 0.62], yaw: 0.0 },
  { hdri: "moonlit_golf", exp: 0.12, tint: [0.7, 0.85, 0.7], sat: 0.4, fog: 0x0d130d, dens: 0.045, moon: 0xb8c8a0, p: "fly", ground: [0.5, 0.55, 0.42], yaw: 1.2 },
  { hdri: "dikhololo_night", exp: 0.10, tint: [1.0, 0.55, 0.38], sat: 0.6, fog: 0x1a0a06, dens: 0.035, moon: 0xffb080, p: "ember", ground: [0.55, 0.42, 0.36], yaw: 2.0 },
  { hdri: "rogland_moonlit_night", exp: 0.14, tint: [0.7, 0.82, 1.0], sat: 0.35, fog: 0x1a2230, dens: 0.03, moon: 0xd8e6ff, p: "snow", ground: [2.6, 2.8, 3.2], yaw: 0.6 },
  { hdri: "lakeside_night", exp: 0.11, tint: [0.95, 0.8, 0.6], sat: 0.5, fog: 0x15100b, dens: 0.04, moon: 0xf0d8b0, p: "dust", ground: [0.62, 0.52, 0.42], yaw: 2.8 },
  { hdri: "qwantani_moonrise", exp: 0.11, tint: [0.6, 0.72, 0.95], sat: 0.4, fog: 0x0a0f17, dens: 0.04, moon: 0xb0c8f0, p: "rain", ground: [0.42, 0.46, 0.5], yaw: 4.0 },
];
const PATH_LEN = 46;                               // monster starts this far down the path

export async function start() {
  const canvas = document.createElement("canvas"); canvas.id = "scene3d"; document.body.insertBefore(canvas, document.body.firstChild);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  let pr = Math.min(window.devicePixelRatio || 1, 1.5);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 1, 0.05, 900);
  camera.position.set(0, 1.55, 0); camera.rotation.order = "YXZ";
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texLoader = new THREE.TextureLoader(), hdrLoader = new RGBELoader(), gltf = new GLTFLoader();
  const loadTex = (u, srgb) => new Promise((res, rej) => texLoader.load(u, t => { if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; res(t); }, undefined, rej));

  // --- sky: graded photo on a big sphere ---
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: null }, exp: { value: 0.15 }, tint: { value: new THREE.Vector3(1, 1, 1) }, sat: { value: 0.5 }, yaw: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform sampler2D map; uniform float exp; uniform vec3 tint; uniform float sat; uniform float yaw; varying vec3 vDir;
      void main(){ vec3 d = normalize(vDir); float u = atan(d.x, -d.z) / 6.2831853 + 0.5 + yaw / 6.2831853; float v = asin(clamp(d.y,-1.0,1.0)) / 3.14159265 + 0.5;
        vec3 c = texture2D(map, vec2(u, v)).rgb; c = pow(c, vec3(2.2)); float l = dot(c, vec3(0.299,0.587,0.114)); c = mix(vec3(l), c, sat) * tint * exp;
        c += vec3(0.6,0.7,0.9) * pow(max(l - 0.85, 0.0), 2.0) * 3.0 * exp;   // keep stars and the moon bright
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`, side: THREE.BackSide, depthWrite: false, fog: false });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(800, 64, 32), skyMat); scene.add(sky);

  // --- ground: scanned forest floor, a worn dirt path down the middle ---
  const [gd, gn, ga] = await Promise.all([loadTex("assets/tex/forest_ground_04_diff.jpg", true), loadTex("assets/tex/forest_ground_04_nor.jpg"), loadTex("assets/tex/forest_ground_04_arm.jpg")]);
  for (const t of [gd, gn, ga]) t.repeat.set(60, 60);
  const groundMat = new THREE.MeshStandardMaterial({ map: gd, normalMap: gn, aoMap: ga, roughnessMap: ga, metalnessMap: null, roughness: 1, color: 0xffffff });
  const gGeo = new THREE.PlaneGeometry(240, 240, 160, 160); gGeo.rotateX(-Math.PI / 2);
  { const p = gGeo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), side = Math.max(0, Math.abs(x) - 3.5);
      p.setY(i, Math.min(1, side / 10) * (Tex.fbm(x * 0.05 + 3, z * 0.05, 4) - 0.35) * 5 + (Tex.noise(x * 0.6, z * 0.6) - 0.5) * 0.08); } gGeo.computeVertexNormals(); }
  gGeo.setAttribute("uv2", gGeo.attributes.uv);
  const ground = new THREE.Mesh(gGeo, groundMat); ground.receiveShadow = true; scene.add(ground);
  const pathTex = (() => { const c = document.createElement("canvas"); c.width = 64; c.height = 512; const g = c.getContext("2d"), d = g.createImageData(64, 512);
    for (let y = 0; y < 512; y++) for (let x = 0; x < 64; x++) { const u = x / 63 * 2 - 1, edge = 1 - Math.pow(Math.abs(u), 3) - Tex.noise(x / 6, y / 6) * 0.35, rut = Math.abs(Math.abs(u) - 0.45) < 0.08 ? 0.75 : 1, k = (y * 64 + x) * 4;
      d.data[k] = 95 * rut; d.data[k + 1] = 78 * rut; d.data[k + 2] = 60 * rut; d.data[k + 3] = Math.max(0, Math.min(1, edge * 1.6)) * 230; }
    g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 6); return t; })();
  const pathMat = new THREE.MeshStandardMaterial({ map: pathTex, transparent: true, normalMap: gn, roughness: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const pathMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 120).rotateX(-Math.PI / 2), pathMat); pathMesh.position.set(0, 0.02, -50); pathMesh.receiveShadow = true; scene.add(pathMesh);

  // --- props from scans: mossy rocks, stumps, ferns along the path ---
  const loadG = (u) => new Promise((res) => gltf.load(u, g => res(g.scene), undefined, () => res(null)));
  const [rocks, stump, fern] = await Promise.all([loadG("assets/models/rock_moss_set_01/rock_moss_set_01.gltf"), loadG("assets/models/tree_stump_01/tree_stump_01.gltf"), loadG("assets/models/fern_02/fern_02.gltf")]);
  const props = new THREE.Group(); scene.add(props);
  function scatter(seed) {
    props.clear(); let a = seed * 9301 + 49297; const r = () => (a = (a * 9301 + 49297) % 233280) / 233280;
    const place = (src, n, smin, smax, xmin, xmax) => { if (!src) return; for (let i = 0; i < n; i++) { const o = src.clone(true), z = -2 - r() * 70, x = (r() < 0.5 ? -1 : 1) * (xmin + r() * (xmax - xmin));
      // keep the view down the path clear: nothing big close to the camera or near the middle
      const clear = Math.max(0, 1 - (-z) / 14) * 6 + 2.2 + smax * 0.6; if (Math.abs(x) < clear) continue;
      const s = smin + r() * (smax - smin) * Math.min(1, Math.max(0.3, (Math.abs(x) - 2) / 6));
      o.position.set(x, -0.05, z); o.rotation.y = r() * 6.28; o.scale.setScalar(s); o.traverse(m => { if (m.isMesh) { m.castShadow = s > 0.6; m.receiveShadow = true; } }); props.add(o); } };
    place(rocks, 16, 0.6, 2.2, 2.6, 14); place(stump, 7, 0.8, 1.5, 3, 12); place(fern, 60, 0.6, 1.4, 2.3, 10);
  }

  // --- lights: moonlight from behind the monster (rim + long shadows), a torch at your side, dim sky fill ---
  const moon = new THREE.DirectionalLight(0xa8c0e8, 1.6); moon.position.set(-14, 22, -40); moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048); Object.assign(moon.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 5, far: 120 }); moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.03;
  moon.target.position.set(0, 0, -14); scene.add(moon, moon.target);
  const torch = new THREE.PointLight(0xffc08a, 40, 45, 1.4); torch.position.set(1.1, 1.2, 0.6); scene.add(torch);
  const key = new THREE.DirectionalLight(0x9db4dc, 0.9); key.position.set(8, 12, 10); key.target.position.set(0, 1, -12); scene.add(key, key.target);   // cool moonlight on the front so the hide reads
  const fill = new THREE.HemisphereLight(0x3a4a66, 0x0e0b08, 0.35); scene.add(fill);
  scene.fog = new THREE.FogExp2(0x0b1218, 0.035);

  // --- mist cards and weather particles ---
  const mistTex = (() => { const s = 256, c = document.createElement("canvas"); c.width = c.height = s; const g = c.getContext("2d"), d = g.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const dx = x / s * 2 - 1, dy = y / s * 2 - 1, f = Math.max(0, 1 - Math.hypot(dx, dy * 1.6)), k = (y * s + x) * 4, n = Tex.fbm(x / 40, y / 40, 4);
      d.data[k] = d.data[k + 1] = d.data[k + 2] = 255; d.data[k + 3] = Math.pow(f, 1.6) * n * 255; } g.putImageData(d, 0, 0); return new THREE.CanvasTexture(c); })();
  const mists = [];
  for (let i = 0; i < 14; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.5), new THREE.MeshBasicMaterial({ map: mistTex, transparent: true, depthWrite: false, opacity: 0.08, color: 0x9fb0c0, fog: true }));
    m.position.set((Math.random() - 0.5) * 16, 0.7 + Math.random() * 0.8, -4 - i * 3.6); m.userData.v = 0.15 + Math.random() * 0.25; scene.add(m); mists.push(m); }
  const PN = 2600, pGeo = new THREE.BufferGeometry(), pPos = new Float32Array(PN * 3); for (let i = 0; i < PN * 3; i++) pPos[i] = (Math.random() - 0.5) * 30;
  pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
  const dot = (() => { const c = document.createElement("canvas"); c.width = c.height = 32; const g = c.getContext("2d"), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
  const pMat = new THREE.PointsMaterial({ size: 0.05, map: dot, transparent: true, depthWrite: false, opacity: 0.8, color: 0xffffff, blending: THREE.AdditiveBlending });
  const particles = new THREE.Points(pGeo, pMat); scene.add(particles);

  // --- post: bloom for eyes and torch, then grain + vignette + slight lens fringing ---
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.5, 0.82); composer.addPass(bloom);
  const film = new ShaderPass({ uniforms: { tDiffuse: { value: null }, time: { value: 0 }, red: { value: 0 }, white: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform sampler2D tDiffuse; uniform float time; uniform float red; uniform float white; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + time) * 43758.5453); }
      void main(){ vec2 c = vUv - 0.5; float r2 = dot(c,c); vec2 off = c * r2 * 0.012;
        vec4 col = vec4(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b, 1.0);
        col.rgb *= 1.0 - smoothstep(0.12, 0.62, r2) * 0.75;
        col.rgb += (h(vUv * 1000.0) - 0.5) * 0.022;
        col.rgb = mix(col.rgb, vec3(0.55, 0.0, 0.0), red * 0.8) + white;
        gl_FragColor = col; }` });
  composer.addPass(film); composer.addPass(new OutputPass());

  // --- realm switching ---
  let realmIdx = -1, envTex = null, skyCache = {};
  async function setRealm(i) {
    const R = REALMS[i % REALMS.length]; realmIdx = i;
    if (!skyCache[R.hdri]) skyCache[R.hdri] = await Promise.all([loadTex(`assets/hdri/${R.hdri}.jpg`, false), new Promise((res) => hdrLoader.load(`assets/hdri/${R.hdri}_1k.hdr`, res, undefined, () => res(null)))]);
    if (realmIdx !== i) return;
    const [jpg, hdr] = skyCache[R.hdri];
    skyMat.uniforms.map.value = jpg; skyMat.uniforms.exp.value = R.exp; skyMat.uniforms.tint.value.set(...R.tint); skyMat.uniforms.sat.value = R.sat; skyMat.uniforms.yaw.value = R.yaw;
    if (hdr) { hdr.mapping = THREE.EquirectangularReflectionMapping; if (envTex) envTex.dispose(); envTex = pmrem.fromEquirectangular(hdr).texture; scene.environment = envTex; scene.environmentIntensity = 0.35; scene.environmentRotation.y = R.yaw; }
    scene.fog.color.setHex(R.fog); scene.fog.density = R.dens; moon.color.setHex(R.moon);
    groundMat.color.setRGB(...R.ground); groundMat.roughness = R.p === "rain" ? 0.45 : 1;
    mists.forEach(m => m.material.color.setHex(R.p === "ember" ? 0xc09080 : 0x9fb0c0));
    pMat.color.setHex({ spore: 0xc8e0c0, fly: 0xd8ff70, ember: 0xff8a30, snow: 0xffffff, dust: 0xd8c0a0, rain: 0xa8c0e0 }[R.p]);
    pMat.size = { rain: 0.03, snow: 0.06, ember: 0.05, fly: 0.08, spore: 0.035, dust: 0.03 }[R.p];
    scatter(i + 1);
  }

  // --- monsters: the game hands us a state object; we build and pose a 3D one for it ---
  let M = null, Mstate = null, shake = 0, red = 0, white = 0, tPrev = 0;
  function ensureMonster(st) {
    if (st === Mstate) return;
    if (M) { scene.remove(M.root); M.dispose(); M = null; }
    Mstate = st; if (!st) return;
    M = buildMonster(st.seed, st.boss); scene.add(M.root);
  }

  let W = 0, H = 0, stage = 0, ready = false, fpsT = 0, fpsN = 0;
  function resize() {
    W = innerWidth; H = innerHeight; renderer.setPixelRatio(pr); renderer.setSize(W, H, false);
    canvas.style.width = W + "px"; canvas.style.height = H + "px";
    composer.setPixelRatio(pr); composer.setSize(W, H); bloom.setSize(W * pr, H * pr); frame();
  }
  // keep the view centred on the space above the typing panel
  function frame() {
    const top = stage > 50 ? stage : H, k = Math.max(0, (H - top) / 2);
    camera.aspect = W / H; camera.fov = 44; camera.setViewOffset(W, H + 2 * k, 0, 2 * k, W, H); camera.updateProjectionMatrix();
  }
  addEventListener("resize", resize); resize();

  const api = {
    is3d: true,
    makeMonster(seed, boss) { return { seed, boss, mouth: 0.15, alive: 1, hitT: 0, lunge: 0, walking: false }; },
    resize,
    hit(m, big) { if (!m) return; m.hitT = 1; shake += big ? 0.08 : 0.012; },
    lunge(m) { if (!m) return; m.lunge = 1; m.mouth = 0.9; shake += 0.03; red = Math.max(red, 0.12); },
    kill(m) { if (!m) return; white = 0.35; shake += 0.12; },
    eaten() { red = 0.9; shake += 0.2; },
    draw(view) {
      if (!ready) return;
      const t = view.t, dt = Math.min(0.05, Math.max(0, t - tPrev)); tPrev = t;
      if (view.realm !== realmIdx) setRealm(view.realm);
      if (view.stage && Math.abs(view.stage - stage) > 4) { stage = view.stage; frame(); } else if (!view.stage && stage) { stage = 0; frame(); }
      ensureMonster(view.monster);
      if (M) {
        const st = Mstate; st.hitT = Math.max(0, (st.hitT || 0) - dt * 4); st.lunge = Math.max(0, (st.lunge || 0) - dt * 2);
        const d = Math.max(0, Math.min(1, view.dist)), z = -((M.boss ? 6.2 : 3.9) + Math.pow(d, 1.15) * PATH_LEN);
        M.root.position.set(Math.sin(t * 0.6 + st.seed) * 0.6 * d, 0, z);
        M.root.rotation.y = Math.sin(t * 0.6 + st.seed) * -0.15 * d;
        animate(M, st, t, dt);
        M.root.position.z += (st.lunge || 0) * 0.5;
        if (st.eat) { st.eat = Math.min(1, st.eat + dt * 2.2); const e = st.eat * st.eat * (3 - 2 * st.eat);
          M.root.position.z += (-(M.boss ? 3.0 : 2.4) - M.root.position.z) * e; M.root.position.x *= 1 - e; st.mouth = 1; st.lunge = Math.max(st.lunge, e); }
      }
      // camera: slight handheld drift, looks at the monster's chest, shakes on hits
      shake = Math.max(0, shake - dt * 0.6);
      const near = M ? 1 - Math.max(0, Math.min(1, view.dist)) : 0;
      let eyeW = M && M.eyes[0] ? M.eyes[0].g.getWorldPosition(new THREE.Vector3()) : null;
      const look = M ? M.root.position.clone().setY(M.height * 0.55 * (1 - near) + (eyeW ? eyeW.y - 0.1 : M.height * 0.8) * near) : new THREE.Vector3(0, 1.4, -20);
      camera.position.set(Math.sin(t * 0.5) * 0.03 + (Math.random() - 0.5) * shake, 1.55 + Math.sin(t * 0.8) * 0.02 + (Math.random() - 0.5) * shake, 0);
      camera.lookAt(look.x * 0.4, look.y, look.z);
      // torch flicker, weather, mist drift
      torch.intensity = (40 + Math.sin(t * 9.3) * 5 + Math.sin(t * 23.7) * 3 + Math.sin(t * 4.1) * 3) * (M ? Math.min(1, Math.max(0.25, (-M.root.position.z - 1.5) / 6)) : 1);   // no blow-out up close
      const R = REALMS[realmIdx % REALMS.length] || REALMS[0], p = pGeo.attributes.position;
      for (let i = 0; i < PN; i++) { let x = p.getX(i), y = p.getY(i), zz = p.getZ(i);
        if (R.p === "rain") { y -= 14 * dt; x -= 1.2 * dt; } else if (R.p === "snow") { y -= 0.6 * dt; x += Math.sin(t + i) * 0.2 * dt; }
        else if (R.p === "ember") { y += 0.5 * dt; x += Math.sin(t * 2 + i) * 0.3 * dt; } else { x += Math.sin(t * 0.7 + i) * 0.15 * dt; y += Math.cos(t * 0.5 + i) * 0.1 * dt; }
        if (y < 0) y += 12; if (y > 12) y -= 12; if (x < -15) x += 30; if (x > 15) x -= 30;
        p.setXYZ(i, x, y, zz); }
      p.needsUpdate = true; particles.position.set(0, 0, -14);
      for (const m of mists) { m.position.x += m.userData.v * dt; if (m.position.x > 12) m.position.x -= 24; m.lookAt(camera.position.x, m.position.y, camera.position.z); }
      red = Math.max(0, red - dt * 1.4); white = Math.max(0, white - dt * 2.5);
      film.uniforms.time.value = t % 100; film.uniforms.red.value = Math.max(red, Math.max(0, (view.danger || 0) - 0.4) * 0.15); film.uniforms.white.value = white;
      composer.render();
      // adaptive resolution: hold ~50+ fps
      fpsN++; fpsT += dt; if (fpsT > 2) { const fps = fpsN / fpsT; fpsN = 0; fpsT = 0;
        if (App.Q.get("fps")) { let o = document.getElementById("fpsbox"); if (!o) { o = document.createElement("div"); o.id = "fpsbox"; o.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:99;font:600 14px monospace;color:#7f7;background:#000a;padding:4px 8px"; document.body.appendChild(o); }
          o.textContent = `${fps.toFixed(0)} fps · pr ${pr.toFixed(2)} · ${W}x${H}`; }
        if (fps < 42 && pr > 0.75) { pr = Math.max(0.75, pr - 0.15); resize(); } else if (fps > 58 && pr < Math.min(window.devicePixelRatio || 1, 1.5)) { pr = Math.min(1.5, pr + 0.1); resize(); } }
    },
    // small turntable render for the custom-level editor
    preview(cv, seed, boss) {
      try { const pv = api._pv || (api._pv = { r: new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }), s: new THREE.Scene(), c: new THREE.PerspectiveCamera(35, cv.width / cv.height, 0.1, 50) });
        pv.r.toneMapping = THREE.ACESFilmicToneMapping; pv.r.outputColorSpace = THREE.SRGBColorSpace;
        if (pv.m) { pv.s.remove(pv.m.root); pv.m.dispose(); }
        if (!pv.lit) { pv.s.add(new THREE.HemisphereLight(0x8090b0, 0x201810, 1.2)); const k = new THREE.DirectionalLight(0xffc090, 2.4); k.position.set(2, 3, 4); pv.s.add(k); const rim = new THREE.DirectionalLight(0x8fb0ff, 2); rim.position.set(-3, 3, -4); pv.s.add(rim); pv.lit = 1; }
        pv.m = buildMonster(seed, boss); pv.s.add(pv.m.root); animate(pv.m, { mouth: 0.4 }, 0, 0);
        const h = pv.m.height; pv.c.position.set(0, h * 0.55, h * 2.1); pv.c.lookAt(0, h * 0.5, 0); pv.r.render(pv.s, pv.c);
      } catch (e) { console.error(e); }
    },
  };
  await setRealm(0);
  ready = true;
  return api;
}
