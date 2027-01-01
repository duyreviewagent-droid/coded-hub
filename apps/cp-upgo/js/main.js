// UP GO — a climber on a fixed rope up a volcanic basalt cliff. Every ↑ press = one metre up.
// Fireballs (volcanic bombs) fly across the face in 1 m lanes; the lava lake keeps rising below.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import * as A from './audio.js';
import { rockTextures, softSprite } from './tex.js';

const Q = new URLSearchParams(location.search);
const DBG = { god: Q.has('god'), auto: Q.has('auto'), start: +(Q.get('start') || 0), icon: Q.has('icon'), shot: Q.has('shot'), lowq: Q.has('lowq') };
const $ = id => document.getElementById(id);

// ---------------------------------------------------------------- renderer
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, DBG.lowq ? 1 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const FOG = new THREE.Color(0x1c0d09);
scene.fog = new THREE.FogExp2(FOG, 0.011);
const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 2500);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.5, 0.45, 0.95);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uHeat: { value: 0 }, uHurt: { value: 0 }, uAspect: { value: 1 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uHeat, uHurt, uAspect; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      // heat shimmer, strongest low on the screen (the lava side)
      float hz = uHeat * (1.2 - uv.y) * 0.0045;
      uv += vec2(sin(uv.y*90. + uTime*7.) * hz, cos(uv.x*70. + uTime*5.3) * hz * .6);
      vec2 d = (uv - .5); float r = length(d * vec2(uAspect, 1.));
      float ca = .0012 + uHurt * .006;
      vec3 c = vec3(texture2D(tDiffuse, uv + d*ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - d*ca).b);
      c *= 1. - smoothstep(.45, 1.15, r) * .62;              // lens vignette
      c += (h(vUv * 800. + fract(uTime) * 61.) - .5) * .035;  // film grain
      c = mix(c, c * vec3(1.25, .7, .45) + vec3(.12,.02,0.), uHurt * .6);
      gl_FragColor = vec4(c, 1.);
    }`
});
composer.addPass(grade);

// ---------------------------------------------------------------- textures & shared stuff
const rock = rockTextures(DBG.lowq ? 512 : 1024);
const sprSoft = softSprite(128, false), sprNoisy = softSprite(128, true, 11), sprNoisy2 = softSprite(128, true, 29);
const simplex = new SimplexNoise({ random: (() => { let s = 12345; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })() });

// ---------------------------------------------------------------- lights
const hemi = new THREE.HemisphereLight(0x4a4a62, 0x3a2418, 0.5); scene.add(hemi);
const key = new THREE.DirectionalLight(0xff9c68, 1.0);      // glow of the erupting volcano, raking from the right
key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 40 });
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
scene.add(key, key.target);
const fill = new THREE.DirectionalLight(0x8094c8, 0.55); scene.add(fill, fill.target);
const lavaLight = new THREE.PointLight(0xff6a28, 50, 45, 1.6); scene.add(lavaLight);
const headlamp = new THREE.SpotLight(0xfff0dc, 3.5, 16, 0.55, 0.85, 1.2); scene.add(headlamp, headlamp.target);
const ballLights = [];
for (let i = 0; i < 5; i++) { const l = new THREE.PointLight(0xff6a22, 0, 9, 2); scene.add(l); ballLights.push(l); }

// ---------------------------------------------------------------- the cliff
// Basalt face: wall surface z = wallZ(x, y) <= 0. A shallow groove runs up x≈0 where the two ropes hang;
// the face rolls away into an arête at x≈3 so the volcano and the sky show on the right.
const rnd2 = (x, y) => simplex.noise(x, y);
const ROPE_X = 0.75, ROPES = [-ROPE_X, ROPE_X];        // two fixed lines side by side: ◀ ▶ swaps between them
const ridge = n => 1 - Math.abs(n);
function wallDepth(x, y) {
  const wx = x + 0.7 * rnd2(x * 0.18, y * 0.18), wy = y + 0.7 * rnd2(x * 0.18 + 5, y * 0.18 + 5);
  const n1 = rnd2(wx * 0.09, wy * 0.07), n2 = rnd2(wx * 0.3 + 7, wy * 0.26), n3 = rnd2(wx * 0.9 + 3, wy * 0.8 - 4), n4 = rnd2(wx * 2.3, wy * 2.1);
  const crack = Math.pow(ridge(rnd2(wx * 0.33 + 13, wy * 0.21)), 5) * 0.12;   // deep jointing cracks
  const strata = Math.pow(ridge(rnd2(wx * 0.025 + 11, wy * 0.22)), 7) * 0.2;  // old lava-flow layers
  let d = 0.9 * (n1 * 0.5 + 0.5) + 0.36 * (n2 * 0.5 + 0.5) + 0.12 * (n3 * 0.5 + 0.5) + 0.035 * n4 + crack + strata;
  const ax = Math.max(0, Math.abs(x) - ROPE_X), k = ax < 0.7 ? 0 : ax > 2.2 ? 1 : ((ax - 0.7) / 1.5) ** 2 * (3 - 2 * (ax - 0.7) / 1.5);
  d = d * k + (1 - k) * (0.1 + 0.06 * (n3 * 0.5 + 0.5) + 0.02 * n4 + crack * 0.4);
  // the arête: the face rolls back at a wandering edge so the sky shows on the right
  const ex = Math.max(2.3, 3.3 + 1.0 * rnd2(y * 0.07, 3.3) + 0.35 * rnd2(y * 0.3, 9.1));
  if (x > ex) d += (x - ex) ** 2 * 1.2 + (x - ex) * 0.5 * (n2 * 0.5 + 0.5);
  return Math.max(0, d);
}
const CH = 24, WX0 = -38, WX1 = 7.5;
const wallMat = new THREE.MeshStandardMaterial({ map: rock.map, normalMap: rock.normal, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.93, metalness: 0, vertexColors: true });
const chunks = [];
function makeChunk() {
  const sx = DBG.lowq ? 0.3 : 0.17, nx = Math.round((WX1 - WX0) / sx), ny = Math.round(CH / sx);
  const g = new THREE.PlaneGeometry(WX1 - WX0, CH, nx, ny);
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
  const m = new THREE.Mesh(g, wallMat); m.receiveShadow = true; m.castShadow = false; m.userData.idx = null;
  scene.add(m); chunks.push(m); return m;
}
function buildChunk(m, idx) {
  const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv, C = g.attributes.color;
  const w = WX1 - WX0, y0 = idx * CH, e = 0.06;
  // PlaneGeometry vertices are laid out row by row; rebuild from the grid so seams match exactly
  const cols = g.parameters.widthSegments + 1, rows = g.parameters.heightSegments + 1;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const v = j * cols + i, x = WX0 + (i / (cols - 1)) * w, y = y0 + CH - (j / (rows - 1)) * CH;
    const d = wallDepth(x, y);
    P.setXYZ(v, x, y, -d);
    const dx = (wallDepth(x + e, y) - wallDepth(x - e, y)) / (2 * e), dy = (wallDepth(x, y + e) - wallDepth(x, y - e)) / (2 * e);
    const l = Math.hypot(dx, dy, 1); N.setXYZ(v, dx / l, dy / l, 1 / l);
    UV.setXY(v, x / 2.6, y / 2.6);
    // cavity darkening + soot streaks + dusty ledges
    const cav = Math.min(1, Math.max(0, d - 0.15 - 0.6 * (rnd2(x * 0.11, y * 0.085) * 0.5 + 0.5)) * 1.4);
    const soot = Math.max(0, rnd2(x * 0.3 + 40, y * 0.03) - 0.2) * 0.7;
    const up = Math.max(0, dy) * 0.25;
    let s = (0.95 - cav * 0.45) * (1 - soot * 0.5) + up;
    C.setXYZ(v, s * 1.02, s * 0.97, s * 0.94);
  }
  P.needsUpdate = N.needsUpdate = UV.needsUpdate = C.needsUpdate = true;
  g.computeBoundingSphere(); g.computeBoundingBox();
  m.position.set(0, 0, 0); m.userData.idx = idx;
}
for (let i = 0; i < 3; i++) makeChunk();
function updateChunks(lo, hi) {
  const need = []; for (let c = Math.floor(lo / CH); c <= Math.floor(hi / CH); c++) need.push(c);
  for (const c of need) {
    if (chunks.some(m => m.userData.idx === c)) continue;
    const free = chunks.find(m => !need.includes(m.userData.idx));
    if (free) buildChunk(free, c);
  }
}

// ---------------------------------------------------------------- sky dome & the distant volcano (follow the camera like a skybox)
const far = new THREE.Group(); scene.add(far);
const sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 48, 24), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { uTime: { value: 0 } },
  vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `
    uniform float uTime; varying vec3 vD;
    float hash(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
    float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
      return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x), mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x), mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y), f.z); }
    float fbm(vec3 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p*=2.03; a*=.5; } return s; }
    void main(){
      vec3 d = normalize(vD); float y = d.y;
      vec3 volc = normalize(vec3(.43, .2, -.9));
      float toV = max(0., dot(d, volc));
      vec3 top = vec3(.012,.01,.022), mid = vec3(.09,.035,.03), hor = vec3(.42,.12,.05);
      vec3 c = mix(hor, mid, smoothstep(-.05, .18, y)); c = mix(c, top, smoothstep(.15, .7, y));
      c += vec3(1.1,.35,.08) * pow(toV, 18.) * .9 + vec3(.5,.13,.04) * pow(toV, 4.) * .35;
      // ash cloud deck lit from below
      vec2 p = d.xz / max(.08, d.y + .12);
      float cl = fbm(vec3(p * 1.4, uTime * .01) + vec3(uTime*.006, 0., 0.));
      float cov = smoothstep(.42, .78, cl) * smoothstep(-.02, .25, y);
      vec3 cc = mix(vec3(.04,.025,.03), vec3(.35,.11,.05), pow(toV, 3.) * .8 + (1.-smoothstep(0.,.5,y)) * .3);
      c = mix(c, cc, cov * .85);
      // a few stars through the gaps
      float st = step(.9985, hash(floor(d * 600.))) * smoothstep(.3, .8, y) * (1. - cov);
      c += st * .8;
      gl_FragColor = vec4(c, 1.);
    }`
}));
far.add(sky);

const VOLC = new THREE.Vector3(390, -170, -820);
function volcanoTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 26; i++) {               // glowing lava rivers running down from the crater
    let x = 256 + (Math.random() - 0.5) * 60, y = 0; const w = 1 + Math.random() * 3.5;
    g.strokeStyle = `rgba(255,${80 + Math.random() * 80 | 0},20,${0.5 + Math.random() * 0.5})`; g.lineWidth = w; g.beginPath(); g.moveTo(x, y);
    const len = 120 + Math.random() * 380;
    while (y < len) { x += (Math.random() - 0.5) * 14 + (x - 256) * 0.01; y += 6; g.lineTo(x, y); }
    g.stroke();
  }
  const gr = g.createRadialGradient(256, 0, 0, 256, 0, 90); gr.addColorStop(0, 'rgba(255,190,80,1)'); gr.addColorStop(1, 'rgba(255,60,10,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 120);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
{
  const pts = []; for (let i = 0; i <= 40; i++) { const t = i / 40; const r = 70 + t * t * 520 + Math.sin(t * 9) * 8; pts.push(new THREE.Vector2(r, 330 - t * 330 - t * t * 20 + (i === 0 ? -14 : 0))); }
  const g = new THREE.LatheGeometry(pts, 96); const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); const n = simplex.noise3d(x * 0.012, y * 0.02, z * 0.012) * 18 + simplex.noise3d(x * 0.05, y * 0.05, z * 0.05) * 5; const r = Math.hypot(x, z); P.setXYZ(i, x * (1 + n / r), y + n * 0.4, z * (1 + n / r)); }
  g.computeVertexNormals();
  // the lathe UV runs around (u) and down (v): map rivers from the crater rim down the slopes
  const em = volcanoTexture(); em.wrapS = THREE.RepeatWrapping; em.repeat.set(3, 1); em.rotation = 0;
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x1a1210, roughness: 1, emissive: 0xffffff, emissiveMap: em, emissiveIntensity: 2.2, fog: false }));
  m.position.copy(VOLC); far.add(m);
  const crater = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprSoft, color: new THREE.Color(2.5, 0.9, 0.2), blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  crater.scale.set(150, 60, 1); crater.position.copy(VOLC).add(new THREE.Vector3(0, 330, 0)); far.add(crater); far.userData.crater = crater;
  // second, farther ridge silhouette
  const g2 = new THREE.ConeGeometry(700, 260, 64, 1, true); const m2 = new THREE.Mesh(g2, new THREE.MeshBasicMaterial({ color: 0x0c0606, fog: false }));
  m2.position.set(-300, -230, -1300); far.add(m2);
}
// plume: big dark smoke puffs rolling up out of the crater, lit orange from underneath
const plume = [];
for (let i = 0; i < 26; i++) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: i % 2 ? sprNoisy : sprNoisy2, color: 0x2a1d1a, transparent: true, depthWrite: false, fog: false, opacity: 0.85 }));
  s.userData.t = i / 26; far.add(s); plume.push(s);
}
const eruptPts = { n: 160, pos: [], vel: [], age: [] };
const eruptGeo = new THREE.BufferGeometry(); eruptGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(eruptPts.n * 3), 3));
const eruptMesh = new THREE.Points(eruptGeo, new THREE.PointsMaterial({ map: sprSoft, color: new THREE.Color(5, 1.8, 0.4), size: 9, sizeAttenuation: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
far.add(eruptMesh);
for (let i = 0; i < eruptPts.n; i++) { eruptPts.pos.push(new THREE.Vector3(0, -9999, 0)); eruptPts.vel.push(new THREE.Vector3()); eruptPts.age.push(99); }
let eruptFlash = 0, nextErupt = 4;
function erupt() {
  eruptFlash = 1; A.sfxEruption(0.7);
  let k = 0;
  for (let i = 0; i < eruptPts.n && k < 70; i++) if (eruptPts.age[i] > 6) {
    eruptPts.pos[i].copy(VOLC).add(new THREE.Vector3(0, 330, 0));
    const a = Math.random() * Math.PI * 2, s = 30 + Math.random() * 70;
    eruptPts.vel[i].set(Math.cos(a) * s * 0.6, 60 + Math.random() * 90, Math.sin(a) * s * 0.6); eruptPts.age[i] = 0; k++;
  }
}

// ---------------------------------------------------------------- lava lake
const lava = new THREE.Mesh(new THREE.PlaneGeometry(900, 900, 1, 1), new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uFog: { value: FOG }, uCam: { value: new THREE.Vector3() } },
  vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `
    uniform float uTime; uniform vec3 uFog, uCam; varying vec3 vW;
    vec2 h2(vec2 p){ p = vec2(dot(p,vec2(127.1,311.7)), dot(p,vec2(269.5,183.3))); return fract(sin(p)*43758.5453); }
    float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); float a=h2(i).x,b=h2(i+vec2(1,0)).x,c=h2(i+vec2(0,1)).x,d=h2(i+vec2(1,1)).x; return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
    float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p*=2.1; a*=.5; } return s; }
    // voronoi edge distance: dark crust plates separated by glowing cracks
    float vor(vec2 p){ vec2 i=floor(p), f=fract(p); float d1=8., d2=8.;
      for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 o=h2(i+g); o = .5+.45*sin(uTime*.25 + 6.2831*o); float d=length(g+o-f); if(d<d1){d2=d1;d1=d;} else if(d<d2) d2=d; }
      return d2-d1; }
    void main(){
      vec2 p = vW.xz * .32 + vec2(uTime*.04, uTime*.02);
      p += (vec2(fbm(p*.7+uTime*.05), fbm(p*.7-uTime*.04)) - .5) * 1.3;
      float e = vor(p), e2 = vor(p*2.7 + 3.1);
      float crack = 1. - smoothstep(.0, .13, e); float fine = 1. - smoothstep(.0, .07, e2);
      float n = fbm(p*1.6 + uTime*.1);
      vec3 crust = vec3(.05,.022,.014) * (.6 + n) + vec3(.35,.05,.0) * pow(n, 3.) * .5;
      vec3 hot = mix(vec3(1.8,.3,.03), vec3(4.,1.6,.35), smoothstep(.55,.95, crack + n*.25));
      float pulse = .75 + .25 * sin(uTime*1.7 + n*9.);
      float dist = length(vW - uCam); float fade = exp(-dist * .012);
      vec3 c = crust + hot * mix(.22, crack * pulse, fade) + vec3(1.4,.25,.02) * fine * .4 * fade;
      float edge = exp(-abs(vW.z) * .5);   // churning where it laps against the cliff
      c += vec3(1.6,.35,.03) * edge * (.5 + .5*n);
      c = mix(c, uFog * 3.2, 1. - exp(-dist * .0045));
      gl_FragColor = vec4(c, 1.);
    }`
}));
lava.rotation.x = -Math.PI / 2; scene.add(lava);

// ---------------------------------------------------------------- particles (fire = additive, smoke = alpha)
function makeParticles(n, additive, tex) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), siz = new Float32Array(n), alp = new Float32Array(n);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(siz, 1)); g.setAttribute('aAlpha', new THREE.BufferAttribute(alp, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: tex }, uScale: { value: 400 } }, transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `attribute vec3 aColor; attribute float aSize, aAlpha; uniform float uScale; varying vec3 vC; varying float vA; varying float vR;
      void main(){ vC = aColor; vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * mv; gl_PointSize = aSize * uScale / max(.1, -mv.z); vR = fract(position.x*7.13 + position.y*3.7); }`,
    fragmentShader: `uniform sampler2D uMap; varying vec3 vC; varying float vA; varying float vR;
      void main(){ vec2 uv = gl_PointCoord - .5; float s = sin(vR*6.28), c = cos(vR*6.28); uv = mat2(c,-s,s,c)*uv + .5;
        float a = texture2D(uMap, uv).a * vA; if (a < .003) discard; gl_FragColor = vec4(vC, a); }`
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; scene.add(pts);
  const P = { n, pos, col, siz, alp, g, mat, pts, vx: new Float32Array(n), vy: new Float32Array(n), vz: new Float32Array(n), age: new Float32Array(n).fill(9), life: new Float32Array(n).fill(1), s0: new Float32Array(n), s1: new Float32Array(n), kind: new Uint8Array(n), grav: new Float32Array(n), head: 0 };
  return P;
}
const FIRE = makeParticles(DBG.lowq ? 1500 : 4000, true, sprNoisy);
const SMOKE = makeParticles(DBG.lowq ? 800 : 2000, false, sprNoisy2);
SMOKE.pts.renderOrder = 1; FIRE.pts.renderOrder = 2;
function emit(P, x, y, z, vx, vy, vz, life, s0, s1, kind = 0, grav = 0) {
  const i = P.head; P.head = (P.head + 1) % P.n;
  P.pos[i * 3] = x; P.pos[i * 3 + 1] = y; P.pos[i * 3 + 2] = z; P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz;
  P.age[i] = 0; P.life[i] = life; P.s0[i] = s0; P.s1[i] = s1; P.kind[i] = kind; P.grav[i] = grav;
}
// kind 0 flame, 1 spark, 2 lava blob; smoke kind 0 dark, 1 steam
function stepParticles(P, dt, fire) {
  for (let i = 0; i < P.n; i++) {
    let a = P.age[i]; if (a >= P.life[i]) { P.alp[i] = 0; continue; }
    a += dt; P.age[i] = a; const t = Math.min(1, a / P.life[i]);
    P.vy[i] += P.grav[i] * dt;
    const drag = fire ? (P.kind[i] === 0 ? 2.2 : 0.4) : 1.1;
    P.vx[i] *= 1 - drag * dt; P.vz[i] *= 1 - drag * dt; if (fire && P.kind[i] === 0) P.vy[i] += 2.2 * dt; if (!fire) P.vy[i] = P.vy[i] * (1 - dt) + 0.7 * dt;
    P.pos[i * 3] += P.vx[i] * dt; P.pos[i * 3 + 1] += P.vy[i] * dt; P.pos[i * 3 + 2] += P.vz[i] * dt;
    P.siz[i] = P.s0[i] + (P.s1[i] - P.s0[i]) * t;
    if (fire) {
      if (P.kind[i] === 1) { P.col[i * 3] = 6; P.col[i * 3 + 1] = 2.6 - t * 1.8; P.col[i * 3 + 2] = 0.6 - t * 0.5; P.alp[i] = 1 - t; }
      else if (P.kind[i] === 2) { P.col[i * 3] = 4.5 - t * 3; P.col[i * 3 + 1] = 1.1 - t * 0.9; P.col[i * 3 + 2] = 0.12; P.alp[i] = 1 - t * t; }
      else {
        const hot = Math.max(0, 1 - t * 2.4);
        P.col[i * 3] = 1.2 + hot * 2.6; P.col[i * 3 + 1] = 0.22 + hot * 1.5 + (1 - t) * 0.15; P.col[i * 3 + 2] = 0.03 + hot * 0.5;
        P.alp[i] = Math.pow(1 - t, 1.6) * Math.min(1, a * 25) * 0.7;
      }
    } else {
      const g = P.kind[i] === 1 ? 0.3 : 0.07 + 0.04 * (1 - t);
      P.col[i * 3] = g * 1.1 + 0.06 * (1 - t); P.col[i * 3 + 1] = g * 0.95; P.col[i * 3 + 2] = g * 0.9;
      P.alp[i] = Math.sin(Math.min(1, t * 1.0) * Math.PI) * (P.kind[i] === 1 ? 0.18 : 0.42) * Math.min(1, a * 8);
    }
  }
  for (const k of ['position', 'aColor', 'aSize', 'aAlpha']) P.g.attributes[k].needsUpdate = true;
}

// ambient embers & ash drifting around the camera (pure shader animation)
const AMB_N = 900;
const ambGeo = new THREE.BufferGeometry();
{ const p = new Float32Array(AMB_N * 3), r = new Float32Array(AMB_N); for (let i = 0; i < AMB_N; i++) { p[i * 3] = Math.random(); p[i * 3 + 1] = Math.random(); p[i * 3 + 2] = Math.random(); r[i] = Math.random(); } ambGeo.setAttribute('position', new THREE.BufferAttribute(p, 3)); ambGeo.setAttribute('aR', new THREE.BufferAttribute(r, 1)); }
const ambMat = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uC: { value: new THREE.Vector3() }, uScale: { value: 400 }, uMap: { value: sprSoft } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `attribute float aR; uniform float uTime, uScale; uniform vec3 uC; varying float vA; varying float vE;
    void main(){ vec3 box = vec3(26., 18., 14.);
      vE = step(.55, aR);  // embers rise, ash falls
      vec3 p = position * box;
      p.y += uTime * (vE > .5 ? (.6 + aR) : -(.25 + aR * .3));
      p.x += sin(uTime * (.3 + aR) + aR * 20.) * 1.2 + uTime * .35;
      p.z += cos(uTime * (.25 + aR * .5) + aR * 11.) * .8;
      p = mod(p - uC + box * .5, box) + uC - box * .5;
      vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
      gl_PointSize = (vE > .5 ? .05 : .035) * uScale / max(.1, -mv.z);
      vA = (vE > .5 ? (.6 + .4*sin(uTime*9.*aR + aR*40.)) : .25) * smoothstep(30., 6., -mv.z) * smoothstep(.3, 1.5, -mv.z); }`,
  fragmentShader: `uniform sampler2D uMap; varying float vA; varying float vE; void main(){ float a = texture2D(uMap, gl_PointCoord).a * vA; vec3 c = vE > .5 ? vec3(5.,1.6,.3) : vec3(.18,.15,.14); gl_FragColor = vec4(c, a); }`
});
const amb = new THREE.Points(ambGeo, ambMat); amb.frustumCulled = false; scene.add(amb);

// ---------------------------------------------------------------- rope
const ROPE_Z = 0.26;
const ropes = ROPES.map((x, i) => {
  const r = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0105, 90, 8, 1), new THREE.MeshStandardMaterial({ color: i ? 0xb8462a : 0x2a6ab8, roughness: 0.75 }));
  r.position.set(x, 0, ROPE_Z); r.castShadow = true; scene.add(r); return r;
});
// expansion bolts on the face every 6 m, the rope runs past them
const boltGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.03, 10), hangerGeo = new THREE.TorusGeometry(0.035, 0.008, 6, 14);
const boltMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.85, roughness: 0.35 });
const bolts = []; for (let i = 0; i < 8; i++) { const g = new THREE.Group(); const b = new THREE.Mesh(boltGeo, boltMat); b.rotation.x = Math.PI / 2; const h = new THREE.Mesh(hangerGeo, boltMat); h.position.set(0, -0.04, 0.03); g.add(b, h); scene.add(g); bolts.push(g); }

// ---------------------------------------------------------------- the climber (back to camera, facing the wall)
const M = {
  jacket: new THREE.MeshStandardMaterial({ color: 0x2a9ac0, roughness: 0.72 }),
  jacketDark: new THREE.MeshStandardMaterial({ color: 0x1f7493, roughness: 0.75 }),
  pants: new THREE.MeshStandardMaterial({ color: 0x45474f, roughness: 0.88 }),
  glove: new THREE.MeshStandardMaterial({ color: 0x2a2624, roughness: 0.7 }),
  boot: new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.75 }),
  sole: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 }),
  helmet: new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.35, metalness: 0.05 }),
  pack: new THREE.MeshStandardMaterial({ color: 0xc8a032, roughness: 0.8 }),
  strap: new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.7 }),
  skin: new THREE.MeshStandardMaterial({ color: 0xb07a5a, roughness: 0.6 }),
  metal: boltMat,
  lamp: new THREE.MeshStandardMaterial({ color: 0x222, emissive: 0xfff2d0, emissiveIntensity: 1.6 }),
};
const climber = new THREE.Group(); scene.add(climber);
const Y = new THREE.Vector3(0, 1, 0);
function seg(r0, r1, mat) { const g = new THREE.CylinderGeometry(r1, r0, 1, 12, 1); const m = new THREE.Mesh(g, mat); m.castShadow = true; climber.add(m); return m; }
function ball(r, mat, sx = 1, sy = 1, sz = 1) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat); m.scale.set(sx, sy, sz); m.castShadow = true; climber.add(m); return m; }
const _v = new THREE.Vector3(), _q = new THREE.Quaternion();
function place(m, a, b) { _v.subVectors(b, a); const L = _v.length(); m.position.addVectors(a, b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(Y, _v.multiplyScalar(1 / L)); m.scale.set(1, L, 1); }
const C = {
  torso: new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.3, 6, 16), M.jacket),
  pack: new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.22, 6, 12), M.pack),
  packTop: new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.12, 6, 12), M.pack),
  hips: ball(0.15, M.pants, 1.15, 0.8, 0.9),
  harness: new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 8, 24), M.strap),
  neck: seg(0.05, 0.05, M.skin),
  head: ball(0.1, M.skin, 0.95, 1.08, 1),
  helmet: new THREE.Mesh(new THREE.SphereGeometry(0.128, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), M.helmet),
  lamp: new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.03), M.lamp),
  arms: [0, 1].map(() => ({ sh: ball(0.07, M.jacket), up: seg(0.058, 0.05, M.jacket), el: ball(0.05, M.jacketDark), lo: seg(0.05, 0.04, M.jacketDark), hand: ball(0.048, M.glove, 1, 1.15, 0.9) })),
  legs: [0, 1].map(() => ({ up: seg(0.085, 0.068, M.pants), kn: ball(0.068, M.pants), lo: seg(0.064, 0.05, M.pants), boot: new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.27, 0.11), M.boot), sole: new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.28, 0.025), M.sole) })),
  asc: [0, 1].map(() => { const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.17, 0.045), M.metal); const h = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.03), new THREE.MeshStandardMaterial({ color: 0xc02a20, roughness: 0.5 })); h.position.set(0, -0.03, 0.04); g.add(b, h); g.traverse(o => o.castShadow = true); climber.add(g); return g; }),
  sling: seg(0.012, 0.012, M.strap),
};
for (const k of ['torso', 'pack', 'packTop', 'harness', 'helmet', 'lamp']) { C[k].castShadow = true; climber.add(C[k]); }
for (const l of C.legs) { l.boot.castShadow = true; climber.add(l.boot); climber.add(l.sole); }

function ik(root, target, l1, l2, pole, outMid) {
  _v.subVectors(target, root); let d = _v.length(); const dir = _v.clone().multiplyScalar(1 / Math.max(1e-4, d));
  d = Math.min(d, (l1 + l2) * 0.999);
  const ca = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))), sa = Math.sqrt(1 - ca * ca);
  const perp = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  outMid.copy(root).addScaledVector(dir, l1 * ca).addScaledVector(perp, l1 * sa);
  return root.clone().addScaledVector(dir, d);
}
// pose slots relative to the "base" (the lane your feet stand at)
const HAND_HI = 1.6, HAND_LO = 1.28, FOOT_LO = 0.14, FOOT_HI = 0.44;
const pose = {
  base0: 0, base1: 0, px0: 0, px1: 0, p: 1, dur: 0.16, hi: 0, foot: 0,                  // hi = which hand is the high one
  hands: [new THREE.Vector3(), new THREE.Vector3()], feet: [new THREE.Vector3(), new THREE.Vector3()],
  hFrom: [new THREE.Vector3(), new THREE.Vector3()], fFrom: [new THREE.Vector3(), new THREE.Vector3()],
  hTo: [new THREE.Vector3(), new THREE.Vector3()], fTo: [new THREE.Vector3(), new THREE.Vector3()],
};
const handSlot = (i, b, high, px) => new THREE.Vector3(px + (i ? 0.04 : -0.04), b + (high ? HAND_HI : HAND_LO), ROPE_Z + 0.02);
const footSlot = (i, b, high, px) => { const x = px + (i ? 0.19 : -0.17), y = b + (high ? FOOT_HI : FOOT_LO); return new THREE.Vector3(x, y, 0.08 - wallDepth(x, y)); };
function resetPose(b, px) {
  pose.base0 = pose.base1 = b; pose.px0 = pose.px1 = px; pose.p = 1;
  for (let i = 0; i < 2; i++) { pose.hands[i].copy(handSlot(i, b, i === pose.hi, px)); pose.feet[i].copy(footSlot(i, b, i === pose.foot, px)); }
}
function startStep(nb, npx = pose.px1) {
  const vb = visualBase(), vx = visualPx();
  pose.base0 = vb; pose.base1 = nb; pose.px0 = vx; pose.px1 = npx; pose.p = 0;
  pose.hi ^= 1; pose.foot ^= 1;
  for (let i = 0; i < 2; i++) {
    pose.hFrom[i].copy(pose.hands[i]); pose.hTo[i].copy(handSlot(i, nb, i === pose.hi, npx));
    pose.fFrom[i].copy(pose.feet[i]); pose.fTo[i].copy(footSlot(i, nb, i === pose.foot, npx));
  }
}
const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const win = (p, a, b) => Math.max(0, Math.min(1, (p - a) / (b - a)));
function visualBase() { return pose.base0 + (pose.base1 - pose.base0) * ease(Math.min(1, pose.p)); }
function visualPx() { return pose.px0 + (pose.px1 - pose.px0) * ease(Math.min(1, pose.p)); }

const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3();
function updateClimber(dt, time) {
  if (pose.p < 1) {
    pose.p = Math.min(1, pose.p + dt / pose.dur);
    for (let i = 0; i < 2; i++) {
      const lead = i === pose.hi, w = lead ? ease(win(pose.p, 0, 0.62)) : ease(win(pose.p, 0.3, 1));
      pose.hands[i].lerpVectors(pose.hFrom[i], pose.hTo[i], w); pose.hands[i].z += Math.sin(w * Math.PI) * 0.1; pose.hands[i].x += Math.sin(w * Math.PI) * (i ? 0.06 : -0.06);
      const fl = i === pose.foot, wf = fl ? ease(win(pose.p, 0.05, 0.7)) : ease(win(pose.p, 0.35, 1));
      pose.feet[i].lerpVectors(pose.fFrom[i], pose.fTo[i], wf); pose.feet[i].z += Math.sin(wf * Math.PI) * 0.22;
    }
  }
  const b = visualBase(), pull = pose.p < 1 ? Math.sin(pose.p * Math.PI) : 0;
  const br = Math.sin(time * 1.9) * 0.008;
  const px = visualPx(), side = pose.p < 1 ? (pose.px1 - pose.px0) * Math.sin(pose.p * Math.PI) * 0.15 : 0;
  const pelvis = tmpA.set(px + 0.01 - side, b + 0.8 + br * 0.5, 0.56 - pull * 0.06);
  const neck = tmpB.set(px + side, b + 1.27 + br, 0.45 - pull * 0.05);
  place(C.torso, pelvis, neck);
  C.torso.scale.set(1.22, 1, 0.8);
  const up = _v.subVectors(neck, pelvis).normalize().clone(), back = new THREE.Vector3(0, -up.z, up.y).normalize();
  const mid = pelvis.clone().lerp(neck, 0.55);
  C.pack.position.copy(mid).addScaledVector(back, 0.17); C.pack.quaternion.copy(C.torso.quaternion); C.pack.scale.set(1.25, 1, 0.62);
  C.packTop.position.copy(mid).addScaledVector(back, 0.19).addScaledVector(up, 0.24); C.packTop.quaternion.copy(C.torso.quaternion); C.packTop.scale.set(1.1, 0.6, 0.6);
  C.hips.position.copy(pelvis).addScaledVector(up, -0.04);
  C.harness.position.copy(pelvis).addScaledVector(up, 0.02); C.harness.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), up); C.harness.scale.set(1.08, 0.82, 1);
  const headP = neck.clone().add(new THREE.Vector3(0, 0.16, 0.0));
  place(C.neck, neck, headP.clone().addScaledVector(up, -0.06));
  C.head.position.copy(headP);
  // head tilts back to look up the rope, turning a little toward incoming fire
  const look = new THREE.Euler(0.5 + pull * 0.15, headTurn, 0, 'YXZ');
  C.head.quaternion.setFromEuler(look);
  C.helmet.position.copy(headP).add(new THREE.Vector3(0, 0.025, 0)); C.helmet.quaternion.copy(C.head.quaternion);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(C.head.quaternion), hup = new THREE.Vector3(0, 1, 0).applyQuaternion(C.head.quaternion);
  C.lamp.position.copy(headP).addScaledVector(fwd, 0.12).addScaledVector(hup, 0.06); C.lamp.quaternion.copy(C.head.quaternion);
  headlamp.position.copy(C.lamp.position).addScaledVector(fwd, 0.03); headlamp.target.position.copy(C.lamp.position).addScaledVector(fwd, 3);
  // arms
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, A_ = C.arms[i];
    const sh = neck.clone().add(new THREE.Vector3(s * 0.19, -0.05, 0.03));
    const el = new THREE.Vector3(); const hand = ik(sh, pose.hands[i], 0.3, 0.29, new THREE.Vector3(s * 1, -0.6, 0.7), el);
    A_.sh.position.copy(sh); place(A_.up, sh, el); A_.el.position.copy(el); place(A_.lo, el, hand); A_.hand.position.copy(hand);
    C.asc[i].position.set(pose.hands[i].x + (i ? -0.028 : 0.028), pose.hands[i].y + 0.03, ROPE_Z + 0.025);
  }
  place(C.sling, pelvis.clone().add(new THREE.Vector3(0, 0, -0.14)), C.asc[pose.hi].position.clone().add(new THREE.Vector3(0, -0.1, 0)));
  // legs
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, L = C.legs[i];
    const hip = pelvis.clone().add(new THREE.Vector3(s * 0.1, -0.05, 0));
    const kn = new THREE.Vector3(); const ank = ik(hip, pose.feet[i].clone().add(new THREE.Vector3(0, 0.08, 0.06)), 0.44, 0.43, new THREE.Vector3(s * 0.12, 0.25, 1), kn);
    place(L.up, hip, kn); L.kn.position.copy(kn); place(L.lo, kn, ank);
    // boot sole flat against the rock, toes up
    L.boot.position.copy(ank).add(new THREE.Vector3(0, 0.05, -0.02)); L.boot.rotation.set(-0.12, 0, 0);
    L.sole.position.copy(L.boot.position).add(new THREE.Vector3(0, 0, -0.065)); L.sole.rotation.copy(L.boot.rotation);
  }
  if (!G.fall) {                          // hard mode: a bigger climber, scaled about the rope at the feet
    const k = D().size; climber.scale.setScalar(k);
    climber.position.set(px * (1 - k), b * (1 - k), ROPE_Z * (1 - k));
  }
  return b;
}
let headTurn = 0;

// ---------------------------------------------------------------- fireballs: deterministic lanes
const LANE_Y = 0.78, BALL_Z = 0.62, L_EDGE = 26;
let SEED = 1;
function hash(a, b, c = 0) { let h = (a * 374761393 + b * 668265263 + c * 2147483647 + SEED * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
const laneCache = new Map();
function lane(n) {
  let L = laneCache.get(n); if (L) return L;
  const r = i => hash(n, 9001 + i);
  const dens = Math.min(0.86, 0.42 + n / 260);
  if (n < 4 || n % 25 === 0 || r(0) > dens) L = { empty: true };
  else {
    const diff = Math.min(1, n / 450);
    const v = (4.2 + r(1) * 3.2) * (1 + diff * 1.15);
    const T = (2.4 + r(2) * 2.6) * (1 - diff * 0.42);
    L = { empty: false, dir: r(3) < 0.5 ? 1 : -1, v, T, ph: r(4) * T, rad: 0.27 + r(5) * 0.16, skip: 0.18 + (1 - diff) * 0.17, pair: r(6) < diff * 0.5 };
  }
  laneCache.set(n, L); return L;
}
// every 200 m you reach: lava 1.5x faster, fireballs +0.05x bigger
const tier = () => Math.floor(Math.max(0, G.peak) / 200);
const fireScale = () => 1 + 0.05 * tier();
// every active ball in lane n at time t: {k, x}
function ballsIn(n, t, out) {
  const L = lane(n); if (L.empty) return out;
  const span = (2 * L_EDGE) / L.v;
  const k0 = Math.floor((t + L.ph - span - L.T * 0.4) / L.T), k1 = Math.floor((t + L.ph + L.T * 0.4) / L.T) + 1;
  for (let k = k0; k <= k1; k++) {
    if (hash(n, k, 3) < L.skip) continue;
    const reps = L.pair && hash(n, k, 5) < 0.5 ? 2 : 1;
    for (let q = 0; q < reps; q++) {
      const t0 = k * L.T - L.ph + (hash(n, k, 7) - 0.5) * 0.5 * L.T + q * (0.55 + 0.25 * hash(n, k, 9));
      const s = (t - t0) * L.v; if (s < 0 || s > 2 * L_EDGE) continue;
      out.push({ n, k: k * 2 + q, x: L.dir * (s - L_EDGE), L, rad: L.rad * fireScale() });
    }
  }
  return out;
}
const fireMat = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uCrust: { value: 0 } },
  vertexShader: `varying vec3 vN, vP, vV; uniform float uTime; void main(){ vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `
    uniform float uTime, uCrust; varying vec3 vN, vP, vV;
    float hash(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
    float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
      return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x), mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x), mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y), f.z); }
    float fbm(vec3 p){ float s=0., a=.5; for(int i=0;i<4;i++){ s+=a*vn(p); p*=2.1; a*=.5; } return s; }
    void main(){
      float n = fbm(vP * 3.2 + vec3(0., -uTime * 2.6, uTime * .7));
      float n2 = fbm(vP * 7. + vec3(uTime * 1.3, 0., 0.));
      float glow = smoothstep(.36 + uCrust, .6 + uCrust, n * .8 + n2 * .35);                  // molten vs. crusted rock
      vec3 crust = vec3(.06,.03,.02) + vec3(.6,.12,.02) * n2 * .4;
      vec3 molten = mix(vec3(3.5,.75,.1), vec3(9.,5.,1.8), smoothstep(.55, .9, n + n2 * .3));
      float fr = pow(1. - max(0., dot(normalize(vN), normalize(vV))), 2.2);
      vec3 c = mix(crust, molten, glow) + vec3(4.,1.2,.2) * fr * (1.4 - uCrust * 2.5);
      gl_FragColor = vec4(c, 1.);
    }`
});
const ballGeo = new THREE.SphereGeometry(1, 28, 18);
const POOL = [];
for (let i = 0; i < 48; i++) {
  const g = new THREE.Group();
  const core = new THREE.Mesh(ballGeo, fireMat);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprSoft, color: new THREE.Color(1.5, 0.45, 0.09), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }));
  halo.scale.setScalar(5);
  g.add(core, halo); g.visible = false; scene.add(g); POOL.push({ g, core, halo, spin: Math.random() * 6 });
}

// ---------------------------------------------------------------- more attackers: lava bombs, bat swarms, asteroids

// Lava bombs: thrown by the volcano in a high arc, aimed near you; they cross the rope line steeply and burst on the rock.
const astroMat = fireMat.clone(); astroMat.uniforms.uCrust.value = 0.2;
const astroGeo = (() => { const g = new THREE.IcosahedronGeometry(1, 4), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(P, i); const k = 1 + simplex.noise3d(v.x * 1.6, v.y * 1.6, v.z * 1.6) * 0.18 + simplex.noise3d(v.x * 4, v.y * 4, v.z * 4) * 0.05; P.setXYZ(i, v.x * k, v.y * k * 0.88, v.z * k); } g.computeVertexNormals(); return g; })();
const bombPool = [];
for (let i = 0; i < 6; i++) {
  const g = new THREE.Group(); const core = new THREE.Mesh(ballGeo, fireMat);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprSoft, color: new THREE.Color(1.7, 0.5, 0.1), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.85 }));
  const rockM = new THREE.Mesh(astroGeo, astroMat); g.add(core, halo, rockM); g.visible = false; scene.add(g); bombPool.push({ g, core, halo, rockM });
}
// Asteroids: the volcano shoots a huge rock (2x a fireball) up into the sky; it comes down across the cliff and shakes everything.
const farRocks = [];
for (let i = 0; i < 3; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprSoft, color: new THREE.Color(5, 1.6, 0.3), blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); s.visible = false; s.renderOrder = 5; s.material.depthTest = false; far.add(s); farRocks.push(s); }
const ASTRO_LAUNCH = 2.2;
const CRATERS = [];
for (let i = 0; i < 3; i++) {
  const g = new THREE.Group();
  const scorch = new THREE.Mesh(new THREE.CircleGeometry(1.3, 28), new THREE.MeshStandardMaterial({ color: 0x080504, roughness: 1, transparent: true, opacity: 0.85, depthWrite: false }));
  scorch.scale.set(0.9, 1.4, 1);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.16, 8, 24), new THREE.MeshStandardMaterial({ color: 0x1a0f0b, roughness: 1, emissive: 0xff4a10, emissiveIntensity: 2 }));
  rim.scale.set(1, 1.25, 0.5); rim.position.z = 0.05;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprSoft, color: new THREE.Color(3, 0.8, 0.12), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  glow.scale.set(1.6, 2.6, 1); glow.position.z = 0.1;
  const light = new THREE.PointLight(0xff6020, 0, 8, 2); light.position.z = 0.8;
  g.add(scorch, rim, glow, light); g.visible = false; scene.add(g);
  CRATERS.push({ g, rim, glow, light });
}
function spawnAsteroid(b) {
  const target = Math.round(b) + [1, 2, 3, 3, 4, 5][Math.floor(Math.random() * 6)];
  const T = 2.4 + Math.random() * 0.5, x0 = 15, yT = target + LANE_Y, y0 = yT + 13 + Math.random() * 3, g = 4.5, col = Math.random() < 0.65 ? G.col : 1 - G.col, xc = ROPES[col];
  // it slams into the cliff right on one of the two ropes and leaves a burning crater there
  G.bombs.push({ big: true, t0: G.t + ASTRO_LAUNCH, x0, y0, vx: (xc - x0) / T, vy: (yT - y0 + 0.5 * g * T * T) / T, g, rad: 0.78 + Math.random() * 0.12, T, end: T, target, col, whistled: false });
  erupt(); G.shake = Math.max(G.shake, 0.35); A.sfxAsteroidLaunch();
  if (!G.seen.astro) { G.seen.astro = 1; toast('ASTEROIDS!'); }
}
function spawnBomb(b) {
  const from = Math.random() < 0.72 ? 1 : -1;
  const target = Math.round(b) + [0, 1, 2, 2, 3, 3, 4, 5][Math.floor(Math.random() * 8)];
  const T = 2.2 + Math.random() * 0.6, x0 = from * 17, yT = target + LANE_Y, y0 = yT + 4.5 + Math.random() * 2.5, g = 3.5, xc = ROPES[Math.random() < 0.65 ? G.col : 1 - G.col];
  const bm = { t0: G.t, x0, y0, vx: (xc - x0) / T, vy: (yT - y0 + 0.5 * g * T * T) / T, g, rad: 0.42 + Math.random() * 0.16, T, end: T + 0.5 + Math.random() * 0.35, target };
  G.bombs.push(bm);
  A.sfxBombWhistle(T, from);
  if (!G.seen.bomb) { G.seen.bomb = 1; toast('LAVA BOMBS!'); }
}
function bombPos(bm, t, out) { const u = t - bm.t0; out.x = bm.x0 + bm.vx * u; out.y = bm.y0 + bm.vy * u - 0.5 * bm.g * u * u; return out; }

// Bats: a swarm bursts out of the cliff cracks and flutters across in a wave a couple of metres tall.
const batMat = new THREE.MeshStandardMaterial({ color: 0x1d1613, roughness: 0.85, side: THREE.DoubleSide });
const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.6, 0.15) });
function wingGeo(s) {
  const g = new THREE.BufferGeometry();
  // membrane between finger bones, scalloped trailing edge
  const P = [0, 0, 0, s * 0.09, 0.03, 0.01, s * 0.2, 0.02, 0, s * 0.2, 0.02, 0, s * 0.09, 0.03, 0.01, s * 0.15, -0.06, 0, s * 0.09, 0.03, 0.01, 0, 0, 0, s * 0.08, -0.05, 0, s * 0.09, 0.03, 0.01, s * 0.08, -0.05, 0, s * 0.15, -0.06, 0, 0, 0, 0, s * 0.08, -0.05, 0, 0.0, -0.045, 0];
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g;
}
const wingL = wingGeo(-1), wingR = wingGeo(1), batBody = new THREE.SphereGeometry(1, 10, 8), eyeGeo = new THREE.SphereGeometry(0.006, 6, 4);
const BATS = [];
for (let i = 0; i < 60; i++) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(batBody, batMat); body.scale.set(0.028, 0.05, 0.026);
  const head = new THREE.Mesh(batBody, batMat); head.scale.setScalar(0.02); head.position.y = 0.05;
  const wl = new THREE.Mesh(wingL, batMat), wr = new THREE.Mesh(wingR, batMat);
  wl.position.y = wr.position.y = 0.02;
  const e1 = new THREE.Mesh(eyeGeo, eyeMat), e2 = new THREE.Mesh(eyeGeo, eyeMat); e1.position.set(-0.008, 0.055, 0.017); e2.position.set(0.008, 0.055, 0.017);
  g.add(body, head, wl, wr, e1, e2); g.scale.setScalar(2.1); g.visible = false; scene.add(g);
  BATS.push({ g, wl, wr });
}
function spawnBats(b) {
  const dir = Math.random() < 0.5 ? 1 : -1, c = Math.round(b) + 2 + Math.floor(Math.random() * 4);
  const n = 10 + Math.floor(Math.random() * 7), bats = [];
  for (let i = 0; i < n; i++) bats.push({ ox: (Math.random() - 0.5) * 2.6, oy: (Math.random() - 0.5) * 0.6, ph: Math.random() * 6.28, fl: 15 + Math.random() * 7, wob: Math.random() * 6.28 });
  G.swarms.push({ t0: G.t, dir, c, v: 4 + Math.random() * 2.5, amp: 0.7 + Math.random() * 0.5, w: 1.6 + Math.random(), bats, x0: -dir * 20, heard: false });
  if (!G.seen.bats) { G.seen.bats = 1; toast('BATS!'); }
}
function batPos(s, i, t, out) {
  const u = t - s.t0, k = s.bats[i];
  out.x = s.x0 + s.dir * s.v * u + k.ox + Math.sin(u * 3 + k.wob) * 0.15;
  out.y = s.c + LANE_Y + s.amp * Math.sin(s.w * u + k.ox * 0.6) + k.oy + Math.sin(u * 5 + k.wob) * 0.08;
  return out;
}
const _hp = { x: 0, y: 0 };
// The climber's hitbox: a capsule up the body (hips/boots to shoulders) at the actual on-screen position, not the lane.
// Things are tested as circles a bit smaller than they look (the glow and trail don't hurt).
const BODY_Y0 = 0.33, BODY_Y1 = 1.25, BODY_R = 0.16, CORE = 0.85;
function bodyHit(cx, cy, r, base, px, margin = 0) {
  const y = Math.max(base + BODY_Y0, Math.min(base + BODY_Y1, cy));
  return Math.hypot(cx - px, cy - y) < r + BODY_R * D().size + margin;
}
// is a climber standing at `base` on the rope at `px` hit by a bomb, asteroid, crater or bat at time t?
function otherHit(base, t, margin = 0, px = ROPES[G.col]) {
  for (const bm of G.bombs) {
    const u = t - bm.t0; if (u < 0 || u > bm.end) continue; bombPos(bm, t, _hp);
    if (bodyHit(_hp.x, _hp.y, bm.rad * CORE, base, px, margin)) return { why: bm.big ? 'ASTRO' : 'BOMB', dir: Math.sign(bm.vx) };
  }
  for (const c of G.craters) {
    // burning crater: an upright ellipse about 1.1 m wide, 2.6 m tall on its rope
    if (t < c.t0 || t > c.t0 + c.life) continue;
    const cx = ROPES[c.col], cy = c.n + LANE_Y, y = Math.max(base + BODY_Y0, Math.min(base + BODY_Y1, cy));
    const dx = (px - cx) / (0.55 + BODY_R + margin), dy = (y - cy) / (1.3 + BODY_R + margin);
    if (dx * dx + dy * dy < 1) return { why: 'CRATER', dir: c.col ? -1 : 1 };
  }
  for (const s of G.swarms) for (let i = 0; i < s.bats.length; i++) {
    batPos(s, i, t, _hp);
    if (bodyHit(_hp.x, _hp.y, 0.2, base, px, margin * 0.5)) return { why: 'BATS', dir: s.dir };
  }
  return null;
}

function updateAttackers(dt, b, myLane) {
  const playing = G.state === 'play';
  // --- spawn
  if (playing && D().attackers) {
    G.nextBomb -= dt; G.nextBats -= dt;
    if (G.base >= 18 && G.nextBomb <= 0) { spawnBomb(b); G.nextBomb = Math.max(2.2, 7.5 - G.base / 45) * (0.6 + Math.random() * 0.8); }
    G.nextAstro -= dt;
    if (G.base >= 28 && G.nextAstro <= 0) { spawnAsteroid(b); G.nextAstro = Math.max(7, 18 - G.base / 35) * (0.7 + Math.random() * 0.6); }
    if (G.nextAstro > 1e3 && G.base >= 24) G.nextAstro = 4;
    if (G.base >= 35 && G.nextBats <= 0) { spawnBats(b); G.nextBats = Math.max(5, 15 - G.base / 35) * (0.7 + Math.random() * 0.6); }
    if (G.nextBomb > 1e3 && G.base >= 15) G.nextBomb = 3;
    if (G.nextBats > 1e3 && G.base >= 32) G.nextBats = 3;
  }

  // --- bombs
  const p = { x: 0, y: 0 };
  let bi = 0;
  for (let i = G.bombs.length - 1; i >= 0; i--) {
    const bm = G.bombs[i], u = G.t - bm.t0;
    if (u < 0) continue;                               // asteroid still climbing out of the crater
    if (bm.big && !bm.whistled) { bm.whistled = true; A.sfxBombWhistle(bm.T, 1, true); }
    if (u > bm.end && bm.big) {
      bombPos(bm, bm.t0 + bm.end, p);
      for (let e = 0; e < 220; e++) { const a = Math.random() * 6.28, sp = 3 + Math.random() * 10; emit(FIRE, p.x, p.y, 0.4, Math.cos(a) * sp, Math.sin(a) * sp, Math.random() * 5, 0.5 + Math.random() * 0.6, 0.9, 2.6); }
      for (let e = 0; e < 70; e++) emit(FIRE, p.x, p.y, 0.4, (Math.random() - 0.5) * 16, Math.random() * 12, Math.random() * 6, 1.2 + Math.random(), 0.12, 0.05, 2, -9.8);
      for (let e = 0; e < 40; e++) emit(SMOKE, p.x + (Math.random() - 0.5) * 2, p.y + (Math.random() - 0.5) * 2, 0.8, (Math.random() - 0.5) * 3, Math.random() * 2, 0.8, 3 + Math.random() * 2, 1.2, 5);
      for (let e = 0; e < 30; e++) emit(SMOKE, (Math.random() - 0.5) * 10, b + 4 + Math.random() * 6, 0.3, 0, -3 - Math.random() * 3, 0.3, 2, 0.15, 0.3, 1); // dust shaken off the face
      A.sfxAsteroidImpact(Math.max(-1, Math.min(1, p.x / 6)));
      G.craters.push({ col: bm.col, n: bm.target, t0: G.t, life: 9 + Math.random() * 4 });
      if (!G.seen.crater) { G.seen.crater = 1; toast('ROPE BLOCKED — SWITCH!'); }
      G.shake = 1.35; G.quake = 1.6;                   // the whole map shakes
      G.bombs.splice(i, 1); continue;
    }
    if (u > bm.end) {
      // burst against the cliff
      bombPos(bm, bm.t0 + bm.end, p);
      for (let e = 0; e < 70; e++) { const a = Math.random() * 6.28, sp = 2 + Math.random() * 6; emit(FIRE, p.x, p.y, 0.4, Math.cos(a) * sp, Math.sin(a) * sp, Math.random() * 3, 0.35 + Math.random() * 0.4, 0.5, 1.4); }
      for (let e = 0; e < 26; e++) emit(FIRE, p.x, p.y, 0.4, (Math.random() - 0.5) * 9, Math.random() * 7, Math.random() * 4, 0.9 + Math.random() * 0.7, 0.07, 0.03, 2, -9.8);
      for (let e = 0; e < 14; e++) emit(SMOKE, p.x + (Math.random() - 0.5), p.y, 0.6, (Math.random() - 0.5) * 1.5, 0.8 + Math.random(), 0.5, 2 + Math.random() * 1.5, 0.6, 2.6);
      const d = Math.hypot(p.x, p.y - b);
      A.sfxBombBoom(Math.max(-1, Math.min(1, p.x / 6)), 1 / (1 + d * 0.25)); G.shake = Math.max(G.shake, 0.5 / (1 + d * 0.4));
      G.bombs.splice(i, 1); continue;
    }
    if (bi >= bombPool.length) continue;
    bombPos(bm, G.t, p);
    const P = bombPool[bi++]; P.g.visible = true; P.g.position.set(p.x, p.y, BALL_Z + (bm.big ? 0.15 : 0)); P.core.visible = !bm.big; P.rockM.visible = !!bm.big;
    P.core.scale.setScalar(bm.rad); P.rockM.scale.setScalar(bm.rad); P.core.rotation.set(G.t * 4, G.t * 2.3, 0); P.rockM.rotation.set(G.t * 1.3, G.t * 0.9, G.t * 0.4); P.halo.scale.setScalar(bm.rad * (bm.big ? 3.6 : 4.6));
    if (bm.big && dt > 0) { G.quake = Math.max(G.quake, 0.25); for (let e = 0; e < Math.ceil(dt * 60); e++) emit(SMOKE, p.x + (Math.random() - 0.5) * bm.rad, p.y + (Math.random() - 0.5) * bm.rad, BALL_Z, -bm.vx * 0.05, 0.4, 0, 2.2 + Math.random(), bm.rad * 1.8, bm.rad * 5); }
    if (dt > 0) {
      const vy = bm.vy - bm.g * u, sp = Math.hypot(bm.vx, vy);
      for (let e = 0; e < Math.ceil(dt * 90); e++) { const o = Math.random() * dt; emit(FIRE, p.x - bm.vx * o + (Math.random() - 0.5) * bm.rad, p.y - vy * o + (Math.random() - 0.5) * bm.rad, BALL_Z, -bm.vx * 0.12, -vy * 0.12 + 0.5, 0, 0.3 + Math.random() * 0.3, bm.rad * 2.6, bm.rad * 0.7); }
      if (Math.random() < dt * 30) emit(SMOKE, p.x, p.y, BALL_Z - 0.1, -bm.vx * 0.05, 0.3, 0, 1.6 + Math.random(), bm.rad * 1.6, bm.rad * 4.5);
      if (sp > 0 && Math.random() < dt * 12) emit(FIRE, p.x, p.y, BALL_Z, -bm.vx * 0.3 + (Math.random() - 0.5) * 2, -vy * 0.2, 0, 0.6, 0.05, 0.02, 1, -6);
    }
  }
  for (; bi < bombPool.length; bi++) bombPool[bi].g.visible = false;
  let fi = 0;
  for (const bm of G.bombs) {
    if (!bm.big || fi >= farRocks.length) continue;
    const u = G.t - bm.t0 + ASTRO_LAUNCH; if (u > ASTRO_LAUNCH) continue;
    const s = farRocks[fi++]; s.visible = true;
    s.position.copy(VOLC).add(new THREE.Vector3(-u * 70, 340 + u * 110, u * 60)); s.scale.setScalar(55 + u * 10);
    if (dt > 0 && Math.random() < 0.6) { /* sparkle trail */ s.material.color.setRGB(5 + Math.random(), 1.6, 0.3); }
  }
  for (; fi < farRocks.length; fi++) farRocks[fi].visible = false;

  // --- asteroid craters: scorched hole on one rope, burning across three lanes until it cools
  let ci = 0;
  for (let i = G.craters.length - 1; i >= 0; i--) {
    const c = G.craters[i], u = G.t - c.t0;
    if (u > c.life) { G.craters.splice(i, 1); continue; }
    if (ci >= CRATERS.length) continue;
    const K = CRATERS[ci++], x = ROPES[c.col], y = c.n + LANE_Y, heat = Math.min(1, (c.life - u) / 2.5);
    K.g.visible = true; K.g.position.set(x, y, -wallDepth(x, y) + 0.03);
    K.glow.material.opacity = 0.9 * heat; K.glow.material.color.setRGB(3 * heat + 0.4, 0.8 * heat + 0.1, 0.12);
    K.rim.material.emissiveIntensity = 2.5 * heat;
    K.light.intensity = (14 + Math.random() * 6) * heat;
    if (dt > 0) {
      for (let e = 0; e < Math.ceil(dt * 120 * heat); e++) emit(FIRE, x + (Math.random() - 0.5) * 1.1, y + (Math.random() - 0.5) * 2.6, 0.3 + Math.random() * 0.3, (Math.random() - 0.5) * 0.6, 0.6 + Math.random() * 1.2, 0.3, 0.35 + Math.random() * 0.35, 0.45, 0.15);
      if (Math.random() < dt * 14) emit(SMOKE, x + (Math.random() - 0.5), y + 1, 0.6, 0, 1.2, 0.3, 2 + Math.random(), 0.5, 2.4);
      if (Math.random() < dt * 4) emit(FIRE, x, y, 0.4, (Math.random() - 0.5) * 4, Math.random() * 3, 1, 0.8, 0.06, 0.02, 2, -9.8); // dripping molten rock
    }
  }
  for (; ci < CRATERS.length; ci++) { CRATERS[ci].g.visible = false; CRATERS[ci].light.intensity = 0; }

  // --- bats
  let ti = 0;
  for (let i = G.swarms.length - 1; i >= 0; i--) {
    const s = G.swarms[i], u = G.t - s.t0;
    if (u * s.v > 42) { G.swarms.splice(i, 1); continue; }
    const cx = s.x0 + s.dir * s.v * u;
    if (!s.heard && Math.abs(cx) < 11 && G.state !== 'title') { s.heard = true; A.sfxBats(s.dir, 22 / s.v, 1 / (1 + Math.abs(s.c - b) * 0.25)); }
    for (let k = 0; k < s.bats.length && ti < BATS.length; k++) {
      batPos(s, k, G.t, p); const B = BATS[ti++], bt = s.bats[k];
      B.g.visible = true; B.g.position.set(p.x, p.y, BALL_Z + 0.1 + Math.sin(u * 2 + bt.wob) * 0.15);
      B.g.rotation.set(-0.3, 0, -s.dir * Math.PI / 2 + Math.sin(u * 4 + bt.wob) * 0.25);
      const fl = Math.sin(G.t * bt.fl + bt.ph); B.wl.rotation.y = fl * 1.0; B.wr.rotation.y = -fl * 1.0;
    }
  }
  for (; ti < BATS.length; ti++) BATS[ti].g.visible = false;

  // --- did anything get you?
  if (playing) { const h = otherHit(b, G.t, 0, visualPx()); if (h) die(h.why, h.dir); }
}

// ---------------------------------------------------------------- game state
const SAVE_KEY = 'upgo.save.v1';
let save = { best: 0, runs: 0, total: 0, music: true, sfx: true, run: null, diff: 'normal', bestBy: null };
try { const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (s) save = Object.assign(save, s); } catch { }
A.setMusic(save.music); A.setSfx(save.sfx);
// Easy: fireballs only. Normal: every attacker. Hard: every attacker + the cliff never stops shaking + you are 1.2x bigger.
const DIFFS = {
  easy: { name: 'EASY', attackers: false, quake: 0, size: 1, desc: 'Fireballs only. The lava still rises.' },
  normal: { name: 'NORMAL', attackers: true, quake: 0, size: 1, desc: 'Fireballs, lava bombs, asteroids and bats.' },
  hard: { name: 'HARD', attackers: true, quake: 0.45, size: 1.2, desc: 'Everything. The cliff never stops shaking and you are 1.2× bigger.' },
};
const DIFF_KEYS = ['easy', 'normal', 'hard'];
if (!DIFFS[save.diff]) save.diff = 'normal';
if (!save.bestBy) save.bestBy = { easy: 0, normal: save.best || 0, hard: 0 };
const D = () => DIFFS[G.diff] || DIFFS.normal;

const G = {
  state: 'title', diff: save.diff, paused: false, t: 0, base: 0, col: 1, colNow: 1, queue: [], peak: 0, bombs: [], swarms: [], craters: [], seen: {}, nextBomb: 1e9, nextBats: 1e9, nextAstro: 1e9, quake: 0, lavaY: -7, lavaV: 0, why: '', dieT: 0, presses: 0, shake: 0, hurt: 0,
  fall: null, lastMilestone: 0, newBest: false,
};
resetPose(G.base, ROPES[G.col]);
const passed = new Set();
let mouseQueue = 0;

function resetWorld(base, col) {
  SEED = (Math.random() * 1e9) | 0; laneCache.clear(); passed.clear();
  G.bombs = []; G.swarms = []; G.craters = []; G.seen = {}; G.nextBomb = 1e9; G.nextBats = 1e9; G.nextAstro = 1e9; G.quake = 0;
  G.base = base; G.lavaY = base - 10; G.queue = []; G.peak = base; G.presses = 0; G.newBest = false;
  G.lastMilestone = Math.floor(base / 25) * 25; G.fall = null; G.hurt = 0; G.shake = 0;
  climber.visible = true; climber.position.set(0, 0, 0); climber.rotation.set(0, 0, 0); climber.scale.setScalar(1);
  G.col = G.colNow = col; resetPose(base, ROPES[col]);
}
function newRun(fromSave) {
  G.diff = fromSave?.diff ?? save.diff;
  resetWorld(fromSave?.base ?? (DBG.start || 0), fromSave?.col ?? 1);
  if (fromSave) { SEED = fromSave.seed; laneCache.clear(); G.t = fromSave.t; } else G.t = 0;
  G.state = 'play';
  $('title').classList.add('hide'); $('over').classList.add('hide'); $('pause').classList.add('hide');
  save.runs++; writeSave(false);
}
function goMenu() {
  G.paused = false; A.setPaused(false); $('pause').classList.add('hide'); $('over').classList.add('hide');
  G.diff = save.diff; resetWorld(0, 1); G.state = 'title';
  menu.sel = 0; menu.card = null; renderMenu(); $('title').classList.remove('hide');
}

// ---- main menu: ↑ ↓ choose, ← → difficulty, Enter / Space select (the on-screen keys work too)
const menu = { sel: 0, card: null, setSel: 0 };
const MENU_ITEMS = [...document.querySelectorAll('#menu .mi')];
function menuEnabled(i) { return MENU_ITEMS[i].dataset.act !== 'continue' || (save.run && save.run.base > 5); }
function renderMenu() {
  MENU_ITEMS.forEach((el, i) => { el.classList.toggle('sel', i === menu.sel && !menu.card); el.classList.toggle('dis', !menuEnabled(i)); });
  const d = DIFFS[save.diff], dn = $('diffName'); dn.textContent = d.name; dn.className = save.diff;
  $('diffDesc').textContent = d.desc;
  $('contAt').textContent = save.run ? `${save.run.base} m · ${DIFFS[save.run.diff || 'normal'].name}` : '';
  for (const c of ['How', 'Records', 'Settings']) $('card' + c).classList.toggle('hide', menu.card !== c);
  $('menu').style.opacity = menu.card ? 0.15 : 1;
  const bb = save.bestBy;
  $('recBody').innerHTML = `<div class="rec"><span class="h">BEST HEIGHT</span><span></span>
    <span>Easy</span><b>${bb.easy} m</b><span>Normal</span><b>${bb.normal} m</b><span>Hard</span><b>${bb.hard} m</b>
    <span class="h" style="margin-top:12px">TOTALS</span><span></span><span>Metres climbed</span><b>${save.total} m</b><span>Climbs</span><b>${save.runs}</b></div>`;
  [...document.querySelectorAll('#setList .si')].forEach((el, i) => {
    el.classList.toggle('sel', i === menu.setSel);
    const k = el.dataset.set, b = el.querySelector('b'); if (b) { const on = save[k]; b.textContent = on ? 'ON' : 'OFF'; b.className = on ? 'on' : 'off'; }
  });
}
function menuMove(d) {
  if (menu.card === 'Settings') { menu.setSel = (menu.setSel + d + 3) % 3; A.sfxUi(); renderMenu(); return; }
  if (menu.card) return;
  let i = menu.sel; do { i = (i + d + MENU_ITEMS.length) % MENU_ITEMS.length; } while (!menuEnabled(i));
  menu.sel = i; A.sfxTick(); renderMenu();
}
function menuDiff(d) {
  if (menu.card) return;
  save.diff = DIFF_KEYS[(DIFF_KEYS.indexOf(save.diff) + d + 3) % 3]; G.diff = save.diff; A.sfxTick(); renderMenu(); writeSave(false);
}
function menuSelect() {
  if (menu.card === 'Settings') {
    const k = document.querySelectorAll('#setList .si')[menu.setSel].dataset.set;
    if (k === 'back') { menu.card = null; A.sfxUi(); }
    else { save[k] = !save[k]; A.setMusic(save.music); A.setSfx(save.sfx); syncToggles(); A.sfxUi(); writeSave(false); }
    renderMenu(); return;
  }
  if (menu.card) { menu.card = null; A.sfxUi(); renderMenu(); return; }
  const act = MENU_ITEMS[menu.sel].dataset.act;
  A.sfxUi();
  if (act === 'play') newRun(null);
  else if (act === 'diff') menuDiff(1);
  else if (act === 'continue' && save.run) newRun(save.run);
  else { menu.card = { how: 'How', records: 'Records', settings: 'Settings' }[act]; menu.setSel = 0; renderMenu(); }
}
function menuBack() { if (menu.card) { menu.card = null; A.sfxUi(); renderMenu(); } }
MENU_ITEMS.forEach((el, i) => {
  el.addEventListener('pointerenter', () => { if (!menu.card && menuEnabled(i) && menu.sel !== i) { menu.sel = i; A.sfxTick(); renderMenu(); } });
  el.addEventListener('pointerdown', e => {
    e.stopPropagation(); A.initAudio(); if (menu.card || !menuEnabled(i)) return;
    if (e.target.closest('.dl')) return menuDiff(-1);
    if (e.target.closest('.dr') || e.target.closest('#diffName')) return menuDiff(1);
    menu.sel = i; menuSelect();
  });
});
document.querySelectorAll('#setList .si').forEach((el, i) => el.addEventListener('pointerdown', e => { e.stopPropagation(); menu.setSel = i; menuSelect(); }));
document.querySelectorAll('.card').forEach(el => el.addEventListener('pointerdown', e => { e.stopPropagation(); if (el.id !== 'cardSettings') menuBack(); }));
renderMenu();

function press(dir = 1) {
  A.initAudio();
  pressKeyVisual(dir);
  if (G.paused) return;
  if (G.state === 'title') { if (dir === 1) menuMove(-1); else if (dir === -1) menuMove(1); else menuDiff(dir === 'L' ? -1 : 1); return; }
  if (G.state === 'over') { if (G.dieT > 1.4 && dir === 1) { A.sfxUi(); newRun(null); } return; }
  if (G.state !== 'play') return;
  if (G.queue.length < 2) G.queue.push(dir);
}
function pressKeyVisual(dir) { const k = $({ 1: 'key', '-1': 'keyDown', L: 'keyLeft', R: 'keyRight' }[dir]); k.classList.add('pressed'); clearTimeout(k._t); k._t = setTimeout(() => k.classList.remove('pressed'), 90); }

addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey) return;
  const c = e.code;
  if (G.state === 'title' && (c === 'Enter' || c === 'Space')) { e.preventDefault(); A.initAudio(); if (!e.repeat) menuSelect(); return; }
  if (G.state === 'title' && (c === 'Escape' || c === 'Backspace')) { menuBack(); return; }
  if (G.state === 'over' && (c === 'Escape' || c === 'KeyQ')) { if (G.dieT > 0.8) { A.sfxUi(); goMenu(); } return; }
  if (G.state === 'over' && (c === 'Enter' || c === 'Space')) { e.preventDefault(); if (!e.repeat) press(1); return; }
  if (G.paused && c === 'KeyQ') { goMenu(); return; }
  if (c === 'ArrowUp' || c === 'KeyW' || c === 'Space') { e.preventDefault(); if (!e.repeat) press(1); }
  else if (c === 'ArrowDown') { e.preventDefault(); if (!e.repeat) press(-1); }
  else if (c === 'ArrowLeft' || c === 'KeyA') { e.preventDefault(); if (!e.repeat) press('L'); }
  else if (c === 'ArrowRight' || c === 'KeyD') { e.preventDefault(); if (!e.repeat) press('R'); }
  else if (c === 'KeyP' || c === 'Escape') togglePause();
  else if (c === 'KeyM') { save.music = !save.music; A.setMusic(save.music); syncToggles(); renderMenu(); }
  else if (c === 'KeyS') { save.sfx = !save.sfx; A.setSfx(save.sfx); syncToggles(); renderMenu(); }
});
$('key').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); press(1); });
$('keyDown').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); press(-1); });
$('keyLeft').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); press('L'); });
$('keyRight').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); press('R'); });
$('title').addEventListener('pointerdown', () => { A.initAudio(); menuBack(); });
$('bAgain').addEventListener('pointerdown', e => { e.stopPropagation(); press(1); });
$('bMenu').addEventListener('pointerdown', e => { e.stopPropagation(); if (G.dieT > 0.8) { A.sfxUi(); goMenu(); } });
$('over').addEventListener('pointerdown', () => press(1));
$('bResume').addEventListener('pointerdown', e => { e.stopPropagation(); togglePause(); });
$('bQuit').addEventListener('pointerdown', e => { e.stopPropagation(); goMenu(); });
$('pause').addEventListener('pointerdown', () => togglePause());
$('tMusic').addEventListener('pointerdown', e => { e.stopPropagation(); save.music = !save.music; A.setMusic(save.music); syncToggles(); renderMenu(); });
$('tSfx').addEventListener('pointerdown', e => { e.stopPropagation(); save.sfx = !save.sfx; A.setSfx(save.sfx); syncToggles(); renderMenu(); });
function syncToggles() { $('tMusic').classList.toggle('off', !save.music); $('tSfx').classList.toggle('off', !save.sfx); }
syncToggles();
function togglePause() {
  if (G.state !== 'play') return;
  G.paused = !G.paused; $('pause').classList.toggle('hide', !G.paused); A.setPaused(G.paused);
}
addEventListener('blur', () => { if (G.state === 'play' && !G.paused && !DBG.auto && !DBG.shot) togglePause(); });

function writeSave(flash) {
  if (G.state === 'play') save.run = { seed: SEED, base: G.base, t: G.t, col: G.col, diff: G.diff };
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { }
  if (flash) { const s = $('saved'); s.classList.add('on'); setTimeout(() => s.classList.remove('on'), 1200); }
}
setInterval(() => writeSave(true), 30000);


function toast(text) { const t = $('toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 1600); }

function die(why, dir) {
  if (DBG.god) return;
  G.state = 'dying'; G.why = why; G.dieT = 0; G.queue = []; G.shake = 1; G.hurt = 1;
  const b = visualBase(), px = visualPx();
  if (why !== 'LAVA') {
    if (why === 'BATS') A.sfxKnock(dir); else A.sfxHit(dir);
    A.sfxFall(1.4);
    G.fall = { ox: 0, oz: 0, y: 0, vy: 2.5, vx: dir * 2.4, vz: 1.6, rx: 0, rz: 0, wx: 2.5 + Math.random(), wz: dir * -3, pivot: new THREE.Vector3(px, b + 0.9, 0.5), splashed: false };
    if (why !== 'BATS') for (let i = 0; i < 160; i++) { const a = Math.random() * 6.28, s = 2 + Math.random() * 7; emit(FIRE, px, b + 0.9, 0.55, Math.cos(a) * s + dir * 3, Math.sin(a) * s, Math.random() * 3, 0.4 + Math.random() * 0.6, 0.5, 1.6); }
    for (let i = 0; i < 50; i++) emit(FIRE, px, b + 0.9, 0.55, (Math.random() - 0.5) * 12, Math.random() * 9, Math.random() * 6, 1 + Math.random(), 0.05, 0.02, 1, -9.8);
    for (let i = 0; i < 30; i++) emit(SMOKE, px + (Math.random() - 0.5) * 0.6, b + 0.9, 0.6, (Math.random() - 0.5) * 2, 1 + Math.random(), Math.random(), 2.5 + Math.random() * 2, 0.6, 3);
  } else {
    A.sfxLavaBurn();
    G.fall = { ox: 0, oz: 0, y: 0, vy: -0.6, vx: 0, vz: 0, rx: 0, rz: 0, wx: 0.4, wz: 0, pivot: new THREE.Vector3(px, b + 0.9, 0.5), splashed: true, sink: true };
    lavaSplash(b, 1);
  }
  const reached = Math.max(0, Math.floor(G.peak));
  save.total += Math.max(0, G.presses);
  if (reached > (save.bestBy[G.diff] || 0)) { save.bestBy[G.diff] = reached; G.newBest = true; }
  save.best = Math.max(save.best, reached);
  save.run = null; writeSave(false);
}
function lavaSplash(y, big) {
  A.sfxSplash();
  for (let i = 0; i < 90 * big; i++) emit(FIRE, (Math.random() - 0.5) * 1.2, y, 0.6 + (Math.random() - 0.5), (Math.random() - 0.5) * 5, 3 + Math.random() * 7, (Math.random() - 0.3) * 4, 1 + Math.random() * 0.8, 0.22, 0.08, 2, -11);
  for (let i = 0; i < 30; i++) emit(SMOKE, (Math.random() - 0.5) * 2, y + 0.2, 0.8, (Math.random() - 0.5) * 1.5, 1.5 + Math.random() * 2, Math.random(), 2 + Math.random() * 1.5, 0.5, 2.2, 1);
}
function showOver() {
  G.state = 'over';
  $('overWhy').textContent = { BURNED: 'HIT BY A FIREBALL', BOMB: 'HIT BY A LAVA BOMB', ASTRO: 'CRUSHED BY AN ASTEROID', CRATER: 'BURNED IN AN ASTEROID CRATER', BATS: 'KNOCKED OFF BY BATS', LAVA: 'THE LAVA CAUGHT YOU' }[G.why] || 'GONE';
  $('overN').textContent = Math.max(0, Math.floor(G.peak));
  $('overNew').textContent = G.newBest ? 'NEW BEST' : '';
  $('overStats').innerHTML = `${D().name} &nbsp;·&nbsp; BEST ${save.bestBy[G.diff]} m &nbsp;·&nbsp; ${save.runs} CLIMB${save.runs === 1 ? '' : 'S'} &nbsp;·&nbsp; ${save.total} m TOTAL`;
  $('over').classList.remove('hide');
}

// ---------------------------------------------------------------- warnings (fire off-screen, coming at your lanes)
const warns = []; for (let i = 0; i < 10; i++) { const d = document.createElement('div'); d.className = 'warn l'; document.body.appendChild(d); warns.push(d); }

// ---------------------------------------------------------------- auto pilot (?auto=1) — also proves the lanes are climbable
function laneSafe(n, t0, t1, margin = 0.38, col = G.col) {
  const px = ROPES[col], out = [];
  for (let t = t0; t <= t1; t += 0.03) {
    out.length = 0; for (let k = n - 1; k <= n + 1; k++) ballsIn(k, t, out);
    for (const b of out) if (bodyHit(b.x, b.n + LANE_Y, b.rad * CORE, n, px, margin * 0.5)) return false;
    if (otherHit(n, t, margin * 0.5, px)) return false;
  }
  return true;
}
function autopilot() {
  if (G.state !== 'play' || G.queue.length > 0 || pose.p < 1) return;
  const n = G.base;
  const nextOk = laneSafe(n + 1, G.t + 0.05, G.t + 0.55), hereOk = laneSafe(n, G.t, G.t + 0.4);
  if (nextOk) press(1); else if (!hereOk && laneSafe(n + 1, G.t + 0.05, G.t + 0.3, 0.3)) press(1);
  else if (!hereOk && laneSafe(n, G.t + 0.05, G.t + 0.45, 0.38, 1 - G.col)) press(G.col ? 'L' : 'R');
  else if (!hereOk && n - 1 > G.lavaY + 1.5 && laneSafe(n - 1, G.t + 0.05, G.t + 0.4)) press(-1);
}

// ---------------------------------------------------------------- main loop
const camPos = new THREE.Vector3(0.9, 6, 10), camLook = new THREE.Vector3(0.2, 6, 0);
let last = performance.now(), titleT = 0, fps = 60;
const active = [];
function frame(now) {
  const rdt = Math.min(0.05, (now - last) / 1000); last = now; fps = fps * 0.95 + (1 / Math.max(1e-3, rdt)) * 0.05;
  const dt = G.paused ? 0 : rdt;
  if (!G.paused) tick(dt);
  render();
  requestAnimationFrame(frame);
}
function tick(dt) {
  const tm = performance.now() / 1000;
  if (G.state === 'play') G.t += dt; else if (G.state === 'title') { G.t += dt; titleT += dt; } else G.t += dt;
  if (DBG.auto) autopilot();

  // steps
  if (G.state === 'play' && G.queue.length > 0 && pose.p >= 0.72) {
    const d = G.queue.shift();
    if (d === 'L' || d === 'R') {
      const nc = d === 'L' ? 0 : 1;
      if (nc !== G.col) { G.col = nc; startStep(G.base, ROPES[nc]); A.sfxSwap(nc ? 1 : -1); } else A.sfxBump();
    } else {
      G.base += d; startStep(G.base);
      if (d > 0) { G.presses++; A.sfxStep(); } else A.sfxDown();
    }
    G.peak = Math.max(G.peak, G.base);
    if (d === 1 && G.base >= G.lastMilestone + 25) {
      G.lastMilestone = Math.floor(G.base / 25) * 25; const big = G.lastMilestone % 100 === 0;
      A.sfxMilestone(big); toast(`${G.lastMilestone} m`);
      if (G.lastMilestone % 200 === 0 && G.lastMilestone >= G.peak) setTimeout(() => toast(`LAVA ×${Math.pow(1.5, tier()).toFixed(2).replace(/\.?0+$/, '')} FASTER · FIREBALLS BIGGER`), 1700);
    }
  }
  const b = G.state === 'dying' || G.state === 'over' ? pose.base1 : updateClimber(dt, tm);
  if (G.state === 'dying' || G.state === 'over') updateClimber(0, tm);

  // lava rises: slowly at first, faster the higher you are; it never lets you get more than 14 m ahead
  if (G.state === 'play') {
    // 0.96 m/s, x1.5 for every 200 m you have reached; climb fast enough and it falls far behind — it never chases you
    G.lavaV = 0.96 * Math.pow(1.5, tier());
    G.lavaY += G.lavaV * dt;
    if (G.lavaY > b + 0.12) die('LAVA', 0);
  } else if (G.state === 'title') { G.lavaY = b - 9 + Math.sin(titleT * 0.3) * 0.3; }

  // fireballs
  active.length = 0;
  const lo = Math.floor(b) - 6, hi = Math.floor(b) + 11;
  if (G.state !== 'title') for (let n = Math.max(lo, Math.ceil(G.lavaY - 0.5)); n <= hi; n++) ballsIn(n, G.t, active);   // calm main menu: no fireballs
  const myLane = Math.round(b), myX = visualPx();
  G.colNow = Math.abs(myX - ROPES[0]) < Math.abs(myX - ROPES[1]) ? 0 : 1;
  let fireAmt = 0, firePanNum = 0, firePanDen = 0, nearest = 99, nearestDir = 0;
  for (let i = 0; i < POOL.length; i++) {
    const P = POOL[i], a = active[i];
    if (!a) { P.g.visible = false; continue; }
    const y = a.n + LANE_Y + Math.sin(G.t * 3 + a.k) * 0.03;
    P.g.visible = true; P.g.position.set(a.x, y, BALL_Z); P.core.scale.setScalar(a.rad);
    P.core.rotation.set(G.t * 2 + P.spin, G.t * 3.1, 0); P.halo.scale.setScalar(a.rad * 4.2);
    // flame tail, sparks, smoke
    if (dt > 0) {
      const dir = a.L.dir, v = a.L.v, nE = Math.ceil(dt * 75);
      for (let e = 0; e < nE; e++) {
        const o = Math.random() * dt * v;
        emit(FIRE, a.x - dir * o + (Math.random() - 0.5) * a.rad, y + (Math.random() - 0.5) * a.rad, BALL_Z + (Math.random() - 0.5) * a.rad, -dir * v * 0.15 + (Math.random() - 0.5), (Math.random() - 0.3) * 0.8, (Math.random() - 0.5) * 0.6, 0.28 + Math.random() * 0.3, a.rad * 2.6, a.rad * 0.8);
      }
      if (Math.random() < dt * 12) emit(SMOKE, a.x - dir * 0.5, y + 0.1, BALL_Z, -dir * 0.3, 0.4, (Math.random() - 0.5) * 0.3, 1.1 + Math.random() * 0.8, a.rad * 1.4, a.rad * 3.6);
      if (Math.random() < dt * 14) emit(FIRE, a.x, y, BALL_Z, -dir * v * 0.3 + (Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 2, 0.5 + Math.random() * 0.6, 0.05, 0.02, 1, -6);
    }
    // collision with you
    if (G.state === 'play' && bodyHit(a.x, a.n + LANE_Y, a.rad * CORE, b, myX)) die('BURNED', a.L.dir);
    // sound: roar of nearby fire, whoosh as one passes close
    const dy = (a.n - b), d = Math.hypot(a.x, dy * 1.2);
    const w = 1 / (1 + d * d * 0.12); fireAmt += w; firePanNum += w * Math.max(-1, Math.min(1, a.x / 6)); firePanDen += w;
    const key2 = a.n * 100000 + a.k;
    const approaching = a.L.dir * (a.x - myX) < 0;
    if (approaching && Math.abs(a.x - myX) < a.L.v * 0.55 && !passed.has(key2) && Math.abs(dy) < 3.5 && G.state !== 'title') {
      passed.add(key2); A.sfxWhoosh(a.L.dir, Math.max(0.35, 1.1 * 6 / a.L.v), 0.75 / (1 + Math.abs(dy) * 0.8), a.rad / 0.35);
      if (Math.abs(dy) < 1.6) G.shake = Math.max(G.shake, 0.12);
    }
    if (approaching && Math.abs(dy) < 4 && Math.abs(a.x - myX) < nearest) { nearest = Math.abs(a.x - myX); nearestDir = -Math.sign(a.x - myX); }
  }
  if (passed.size > 3000) passed.clear();
  updateAttackers(dt, b, myLane);
  // the nearest five balls light the scene
  const byDist = active.map((a, i) => ({ i, d: Math.hypot(a.x * 0.8, a.n - b) })).sort((p, q) => p.d - q.d);
  for (let i = 0; i < ballLights.length; i++) {
    const l = ballLights[i], o = byDist[i];
    if (!o) { l.intensity = 0; continue; }
    const P = POOL[o.i]; l.position.copy(P.g.position); l.position.z += 0.4;
    l.intensity = 9 + 4 * Math.sin(G.t * 23 + i * 2) + 2 * Math.random();
  }
  headTurn += ((nearest < 9 ? nearestDir * -0.45 : Math.sin(tm * 0.4) * 0.15) - headTurn) * Math.min(1, dt * 3);

  // death fall / sink
  if (G.state === 'dying' || G.state === 'over') {
    G.dieT += dt;
    const f = G.fall;
    if (f) {
      if (f.sink) { f.y -= 0.35 * dt; f.rx += 0.2 * dt; if (Math.random() < 0.3) emit(SMOKE, (Math.random() - 0.5), G.lavaY + 0.3, 0.6, 0, 1.2, 0, 2, 0.4, 1.8, 1); }
      else {
        f.vy -= 9.8 * dt; f.y += f.vy * dt; f.rx += f.wx * dt; f.rz += f.wz * dt;
        f.ox += f.vx * dt; f.oz += f.vz * dt;
        if (G.why !== 'BATS' && Math.random() < 0.9) emit(FIRE, f.pivot.x + f.ox + (Math.random() - 0.5) * 0.4, f.pivot.y + f.y + (Math.random() - 0.5) * 0.8, f.pivot.z + f.oz, (Math.random() - 0.5), 1.5, 0, 0.5, 0.6, 0.2);
        if (!f.splashed && f.pivot.y + f.y < G.lavaY + 0.2) { f.splashed = true; climber.visible = false; lavaSplash(G.lavaY, 1.4); G.shake = Math.max(G.shake, 0.4); }
      }
      // rotate the frozen figure about its middle: world = R(p - c) + c + offset
      climber.rotation.set(f.rx, 0, f.rz);
      const piv = f.pivot.clone().multiplyScalar(climber.scale.x).applyEuler(climber.rotation);
      climber.position.set(f.pivot.x + f.ox - piv.x, f.pivot.y + f.y - piv.y, f.pivot.z + f.oz - piv.z);
    }
    if (G.state === 'dying' && G.dieT > 2.2) showOver();
    G.lavaY += 0.15 * dt;
  }

  // milestone bolts on the face every 6 m (close to the rope)
  const bb = Math.floor(b / 6) * 6;
  bolts.forEach((g, i) => { const y = bb + (i - 3) * 6 + 2.3; g.position.set(0, y, -wallDepth(0, y) + 0.01); });
  ropes.forEach(r => r.position.y = b + 10);

  // volcano life
  far.position.copy(camera.position);
  if (G.state !== 'title') nextErupt -= dt; if (nextErupt < 0) { erupt(); nextErupt = 7 + Math.random() * 14; }
  eruptFlash = Math.max(0, eruptFlash - dt * 0.6);
  const crater = far.userData.crater; crater.material.color.setRGB(2.5 + eruptFlash * 9, 0.9 + eruptFlash * 3, 0.2 + eruptFlash * 0.6);
  const ep = eruptGeo.attributes.position;
  for (let i = 0; i < eruptPts.n; i++) {
    const a = eruptPts.age[i]; if (a > 6) { ep.setXYZ(i, 0, -99999, 0); continue; }
    eruptPts.age[i] += dt; eruptPts.vel[i].y -= 30 * dt; eruptPts.pos[i].addScaledVector(eruptPts.vel[i], dt); const p = eruptPts.pos[i]; ep.setXYZ(i, p.x, p.y, p.z);
  }
  ep.needsUpdate = true;
  plume.forEach((s, i) => {
    s.userData.t = (s.userData.t + dt * 0.012) % 1; const t = s.userData.t;
    s.position.set(VOLC.x + Math.sin(i * 1.7) * 30 + t * 160, VOLC.y + 330 + t * 520, VOLC.z + Math.cos(i * 2.3) * 30 - t * 80);
    const sc = 90 + t * 380; s.scale.set(sc, sc, 1);
    const lit = Math.max(0, 1 - t * 2.5) * (0.25 + eruptFlash * 0.6);
    s.material.color.setRGB(0.05 + lit * 0.5, 0.035 + lit * 0.14, 0.032 + lit * 0.03);
    s.material.opacity = Math.min(1, t * 8) * (1 - t) * 0.9; s.material.rotation = i + t * 0.6;
  });

  // HUD
  document.body.classList.toggle('menu', G.state === 'title');
  const shown = G.state === 'title' ? 0 : Math.floor(G.base);
  $('altN').textContent = shown;
  $('bestN').textContent = `${D().name} · BEST ${Math.max(save.bestBy[G.diff] || 0, G.state === 'play' ? Math.floor(G.peak) : 0)} m`;
  const gap = Math.max(0, b - G.lavaY);
  $('lavaN').textContent = `${gap.toFixed(1)} m`;
  $('lavaBar').style.width = `${Math.min(100, gap / 30 * 100)}%`;
  $('lava').classList.toggle('danger', gap < 3.5 && G.state === 'play');
  const heat = Math.max(0, 1 - gap / 9);
  document.documentElement.style.setProperty('--glow', Math.min(0.55, fireAmt * 0.4 + heat * 0.3).toFixed(2));

  A.setIntensity(G.state === 'title' ? 0.3 : G.state !== 'play' ? 0 : Math.min(4, 0.8 + G.base / 60 + heat * 1.5));
  A.updateAmbience(Math.min(1, fireAmt * 0.8), firePanDen ? firePanNum / firePanDen : 0, heat, b, heat);

  // particles
  stepParticles(FIRE, dt, true); stepParticles(SMOKE, dt, false);
  G.shake = G.state === 'title' ? 0 : Math.max(0, G.shake - dt * 1.8);
  amb.visible = G.state !== 'title'; G.hurt = Math.max(0, G.hurt - dt * 0.7);
  $('hurt').style.opacity = (G.hurt * 0.55 + heat * heat * 0.25).toFixed(3);

  // camera: behind and a bit right of the climber, framing more cliff above than below
  let fy = b;
  if (G.fall && !G.fall.sink) fy = Math.max(G.lavaY + 2.5, Math.min(b, G.fall.pivot.y + G.fall.y));
  const cpx = G.fall ? G.fall.pivot.x : visualPx();
  const want = new THREE.Vector3(0.9 + cpx * 0.5, fy + 1.75, 7.8), wantLook = new THREE.Vector3(0.3 + cpx * 0.7, fy + 2.35, 0);
  if (G.state === 'title') {           // slow cinematic drift around the climber and out toward the volcano
    const a = titleT * 0.09;
    want.set(1.6 + Math.sin(a) * 3.2, fy + 0.9 + Math.sin(a * 1.7) * 0.6, 9.5 - Math.cos(a) * 1.5);
    wantLook.set(1.8 + Math.sin(a * 0.7) * 1.5, fy + 2.6, -2);
  }
  const k = 1 - Math.exp(-dt * 6);
  camPos.lerp(want, k); camLook.lerp(wantLook, k);
  camera.position.copy(camPos);
  const sh = G.shake * G.shake * 0.35;
  camera.position.x += (Math.random() - 0.5) * sh; camera.position.y += (Math.random() - 0.5) * sh;
  camera.lookAt(camLook);
  G.quake = G.state === 'title' ? 0 : Math.max(G.state === 'play' ? D().quake : 0, (G.quake || 0) - dt * 0.9);
  if (G.quake > 0) {
    const q = Math.min(1, G.quake);
    camera.rotation.z += Math.sin(tm * 37) * 0.03 * q + Math.sin(tm * 23) * 0.02 * q;
    camera.position.y += Math.sin(tm * 29) * 0.12 * q;
    document.body.style.transform = `translate(${(Math.random() - 0.5) * 14 * q}px, ${(Math.random() - 0.5) * 14 * q}px)`;
  } else if (document.body.style.transform) document.body.style.transform = '';
  if (window.UPGO?.cam) { const c = window.UPGO.cam; camera.position.set(c[0], fy + c[1], c[2]); camera.lookAt(c[3], fy + c[4], c[5]); }

  // lights follow
  key.position.set(14, b + 10, 6); key.target.position.set(0, b + 1, 0);
  key.intensity = 1.9 + eruptFlash * 1.5;
  fill.position.set(-10, b + 6, 12); fill.target.position.set(0, b, 0);
  lavaLight.position.set(0.5, G.lavaY + 2.2, 3.5);
  lavaLight.intensity = 6 + 260 * Math.pow(Math.max(0, 1 - gap / 16), 2) + Math.sin(tm * 3) * 8;
  lava.position.set(camera.position.x, G.lavaY, camera.position.z - 200);
  lava.material.uniforms.uCam.value.copy(camera.position);

  // incoming fireball warnings at the screen edges
  let wi = 0;
  if (G.state === 'play') {
    const halfW = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect * (camPos.z - BALL_Z);
    for (const a of active) {
      if (wi >= warns.length) break;
      if (a.n < myLane || a.n > myLane + 3) continue;
      const approaching = a.L.dir * a.x < 0; if (!approaching) continue;
      const edgeX = a.L.dir > 0 ? camPos.x - halfW : camPos.x + halfW;
      const off = a.L.dir > 0 ? edgeX - a.x : a.x - edgeX; if (off < 0) continue;
      const tta = off / a.L.v; if (tta > 1.6) continue;
      const p = new THREE.Vector3(0, a.n + LANE_Y, BALL_Z).project(camera);
      const w = warns[wi++]; w.className = 'warn ' + (a.L.dir > 0 ? 'l' : 'r');
      w.style.top = `${(1 - (p.y * 0.5 + 0.5)) * innerHeight - 13}px`; w.style.opacity = (1 - tta / 1.6) * (a.n === myLane ? 1 : 0.55);
    }
  }
  if (G.state === 'play') for (const bm of G.bombs) {
    // incoming lava bombs: arrow on the side it comes from, at the height it will cross the rope
    if (wi >= warns.length) break;
    const u = G.t - bm.t0; if (u > bm.T) continue;
    const p = new THREE.Vector3(0, bm.target + LANE_Y, BALL_Z).project(camera);
    const w = warns[wi++]; w.className = 'warn ' + (bm.x0 < 0 ? 'l' : 'r');
    w.style.top = `${Math.max(60, Math.min(innerHeight - 60, (1 - (p.y * 0.5 + 0.5)) * innerHeight - 13))}px`; w.style.opacity = 0.5 + 0.5 * Math.sin(G.t * 18) * 0.5 + 0.25;
  }
  for (; wi < warns.length; wi++) warns[wi].style.opacity = 0;

  // keep the cliff built around you
  updateChunks(Math.max(b - 22, Math.min(G.lavaY - 4, b - 10)), b + 18);

  fireMat.uniforms.uTime.value = G.t; lava.material.uniforms.uTime.value = tm; sky.material.uniforms.uTime.value = tm;
  ambMat.uniforms.uTime.value = tm; ambMat.uniforms.uC.value.copy(camera.position);
  grade.uniforms.uTime.value = tm; grade.uniforms.uHeat.value = Math.min(1, heat * 1.3 + fireAmt * 0.15); grade.uniforms.uHurt.value = G.hurt;
}
function render() { composer.render(); }

function onResize() {
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  const sc = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  FIRE.mat.uniforms.uScale.value = SMOKE.mat.uniforms.uScale.value = ambMat.uniforms.uScale.value = sc;
  grade.uniforms.uAspect.value = camera.aspect;
}
addEventListener('resize', onResize); onResize();
updateChunks(-24, 30);

// test hooks
window.UPGO = { goMenu, menu, DIFFS, spawnAsteroid, BATS, otherHit, spawnBomb, spawnBats, active, FIRE, SMOKE, amb, G, scene, camera, renderer, bloom, grade, composer, THREE, press, tick, render, lane, ballsIn, laneSafe, newRun, get fps() { return fps; }, pose };
if (DBG.icon) { document.querySelectorAll('.hud, #title, #toggles, #keyHint, .key, .warn').forEach(e => e.style.display = 'none'); }
if (DBG.auto && !DBG.shot) { setTimeout(() => press(), 300); }
requestAnimationFrame(frame);
