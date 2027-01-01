// fx.js — combat effects. GPU point-sprite pools (additive glow + soft shaded smoke), velocity-stretched spark lines,
// muzzle flashes (star + side flame meshes), travelling bullet tracers, instanced brass casings, instanced bullet holes,
// scorch/paint decals, shock rings, instanced debris (clods, chips, splinters), loose avatar parts, falling weather,
// camera shake (distance based) and weapon recoil state that the camera reads.
// Lights: a fixed pool of 4 point lights created once — adding lights later would recompile every shader.
// Colours above 1.0 are deliberate: the renderer tone-maps (ACES) and blooms, so hot things glow.
import * as THREE from 'three';
import { softSprite, splatTex } from './tex.js';

// ------------------------------------------------------------------ point sprite shader (rotated, fogged, tone-mapped)
const VS = `
attribute float size; attribute vec4 col;
varying vec4 vCol; varying float vRot; varying float vDepth; varying float vFlip;
uniform float uScale; uniform float uTime; uniform float uSpin;
void main(){
  vCol = col;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * uScale / max(.1, -mv.z);
  gl_Position = projectionMatrix * mv;
  float h = fract(sin(float(gl_VertexID) * 12.9898) * 43758.5453);
  // glow sprites spin freely; lit smoke only tilts a little (its light comes from above) and is mirrored at random
  vRot = uSpin > .5 ? (h - .5) * .7 + uTime * (h - .5) * .12 : h * 6.2832;
  vFlip = h > .5 ? -1. : 1.;
  vDepth = -mv.z;
}`;
const FS = `
uniform sampler2D map; uniform float uShade; uniform float uAdd;
uniform vec3 fogColor; uniform float fogDensity;
varying vec4 vCol; varying float vRot; varying float vDepth; varying float vFlip;
void main(){
  vec2 uv = gl_PointCoord - .5; uv.x *= vFlip; float c = cos(vRot), s = sin(vRot);
  uv = mat2(c, -s, s, c) * uv + .5;
  vec4 t = texture2D(map, uv);
  float shade = 1.0 - uShade * gl_PointCoord.y;            // lit from above: billows darker underneath
  gl_FragColor = vec4(vCol.rgb * t.rgb * shade, vCol.a * t.a);
  if (gl_FragColor.a < .004) discard;
  float f = 1.0 - exp(-fogDensity * fogDensity * vDepth * vDepth);
  if (uAdd > .5) gl_FragColor.rgb *= 1.0 - f; else gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, f);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class Pool {
  constructor(scene, n, tex, additive, shade = 0, spin = 0, ease = false) {
    this.n = n; this.i = 0; this.alive = 0; this.ease = ease;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.size = new Float32Array(n);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('col', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null }, uScale: { value: 600 }, uTime: { value: 0 }, uSpin: { value: spin }, uShade: { value: shade }, uAdd: { value: additive ? 1 : 0 } }]);
    uniforms.map.value = tex;
    this.mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, fog: true, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = additive ? 3 : 2;
    scene.add(this.pts); this.geo = g;
    this.v = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.s0 = new Float32Array(n); this.s1 = new Float32Array(n); this.a0 = new Float32Array(n); this.grav = new Float32Array(n); this.drag = new Float32Array(n);
    this.c0 = new Float32Array(n * 3); this.c1 = new Float32Array(n * 3); this.ck = new Float32Array(n);
    this.dirty = true;
  }
  // returns the slot so callers can tweak it (e.g. pool.ck[i] = 4 makes the colour change 4x faster)
  emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav = 0, drag = 0, r1 = r, g1 = g, b1 = b) {
    const i = this.i; this.i = (this.i + 1) % this.n;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.v[i3] = vx; this.v[i3 + 1] = vy; this.v[i3 + 2] = vz;
    this.life[i] = life; this.max[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.a0[i] = a; this.grav[i] = grav; this.drag[i] = drag;
    this.c0[i3] = r; this.c0[i3 + 1] = g; this.c0[i3 + 2] = b; this.c1[i3] = r1; this.c1[i3 + 1] = g1; this.c1[i3 + 2] = b1; this.ck[i] = 1;
    this.dirty = true;
    return i;
  }
  update(dt, wind, time) {
    if (!this.dirty) return;
    const { pos, v, col, size, life, max } = this;
    let alive = 0;
    for (let i = 0; i < this.n; i++) {
      if (life[i] <= 0) { if (col[i * 4 + 3] !== 0) { col[i * 4 + 3] = 0; size[i] = 0; } continue; }
      alive++;
      life[i] -= dt;
      const k = 1 - Math.max(0, life[i]) / max[i], i3 = i * 3;
      const d = Math.max(0, 1 - this.drag[i] * dt);
      let vx = v[i3] * d, vy = v[i3 + 1] * d - this.grav[i] * dt, vz = v[i3 + 2] * d;
      v[i3] = vx; v[i3 + 1] = vy; v[i3 + 2] = vz;
      if (this.grav[i] < 0) {   // buoyant smoke drifts with the wind and curls a little
        const py = pos[i3 + 1];
        vx += wind.x + Math.sin(py * .9 + time * 1.1 + i) * .35; vz += wind.z + Math.cos(py * .7 + time * .9 + i * 1.3) * .35;
      }
      pos[i3] += vx * dt; pos[i3 + 1] += vy * dt; pos[i3 + 2] += vz * dt;
      const ks = this.ease ? 1 - (1 - k) * (1 - k) : k;
      size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * ks;
      const kc = Math.min(1, k * this.ck[i]);
      for (let c = 0; c < 3; c++) col[i * 4 + c] = this.c0[i3 + c] + (this.c1[i3 + c] - this.c0[i3 + c]) * kc;
      col[i * 4 + 3] = this.a0[i] * (k < .08 ? k / .08 : 1 - Math.pow((k - .08) / .92, this.ease ? 1.6 : 1));
    }
    this.alive = alive;
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.col.needsUpdate = true; this.geo.attributes.size.needsUpdate = true;
    if (!alive) this.dirty = false;
  }
}

// ------------------------------------------------------------------ sparks: velocity-stretched additive lines
class Sparks {
  constructor(scene, n, world) {
    this.n = n; this.i = 0; this.any = false; this.world = world; this.gy = new Float32Array(n);
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.grav = new Float32Array(n); this.c = new Float32Array(n * 3); this.len = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    this.vp = new Float32Array(n * 6); this.vc = new Float32Array(n * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.vp, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.vc, 3).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.lines.frustumCulled = false; this.lines.renderOrder = 4; scene.add(this.lines); this.geo = g;
  }
  emit(x, y, z, vx, vy, vz, life, r, g, b, grav = 9.8, len = .025) {
    const i = this.i, i3 = i * 3; this.i = (this.i + 1) % this.n;
    this.p[i3] = x; this.p[i3 + 1] = y; this.p[i3 + 2] = z; this.v[i3] = vx; this.v[i3 + 1] = vy; this.v[i3 + 2] = vz;
    this.life[i] = this.max[i] = life; this.grav[i] = grav; this.gy[i] = grav > 0 ? this.world.ground(x, z) : -1e9; this.c[i3] = r; this.c[i3 + 1] = g; this.c[i3 + 2] = b; this.len[i] = len;
    this.any = true;
  }
  update(dt, world) {
    if (!this.any) return;
    let any = false;
    const { p, v, vp, vc } = this;
    for (let i = 0; i < this.n; i++) {
      const i3 = i * 3, i6 = i * 6;
      if (this.life[i] <= 0) { if (vc[i6] || vc[i6 + 1] || vc[i6 + 2]) { vc.fill(0, i6, i6 + 6); vp.fill(0, i6, i6 + 6); } continue; }
      any = true;
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.max[i]);
      v[i3 + 1] -= this.grav[i] * dt; const dr = 1 - 1.2 * dt; v[i3] *= dr; v[i3 + 1] *= dr; v[i3 + 2] *= dr;
      p[i3] += v[i3] * dt; p[i3 + 1] += v[i3 + 1] * dt; p[i3 + 2] += v[i3 + 2] * dt;
      if (this.grav[i] > 0 && v[i3 + 1] < 0) {   // skitter along the ground
        const gy = this.gy[i];
        if (p[i3 + 1] < gy) { p[i3 + 1] = gy + .01; v[i3 + 1] *= -.35; v[i3] *= .6; v[i3 + 2] *= .6; }
      }
      const L = this.len[i];
      vp[i6] = p[i3]; vp[i6 + 1] = p[i3 + 1]; vp[i6 + 2] = p[i3 + 2];
      vp[i6 + 3] = p[i3] - v[i3] * L; vp[i6 + 4] = p[i3 + 1] - v[i3 + 1] * L; vp[i6 + 5] = p[i3 + 2] - v[i3 + 2] * L;
      // cools: white-yellow -> orange -> dull red
      const heat = k * k, br = k;
      vc[i6] = this.c[i3] * br; vc[i6 + 1] = this.c[i3 + 1] * br * (.35 + .65 * heat); vc[i6 + 2] = this.c[i3 + 2] * br * heat;
      vc[i6 + 3] = vc[i6] * .25; vc[i6 + 4] = vc[i6 + 1] * .2; vc[i6 + 5] = vc[i6 + 2] * .15;
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true;
    this.any = any;
  }
}

// ------------------------------------------------------------------ procedural textures
const cnv = S => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
const tex = c => new THREE.CanvasTexture(c);
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function smokeTex() {   // billowy puff with baked top-lighting: density field of soft lobes, shaded by its slope
  const S = 128, c = cnv(S), x = c.getContext('2d'), r = rng(7), D = new Float32Array(S * S), L = [];
  for (let i = 0; i < 24; i++) { const a = r() * 6.283, d = Math.pow(r(), .7) * 32; L.push([S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d * .9, 14 + r() * 20, .4 + r() * .5]); }
  for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) {
    let d = 0;
    for (const [cx, cy, rad, amp] of L) { const dx = xx - cx, dy = y - cy, q = (dx * dx + dy * dy) / (rad * rad); if (q < 1) { const v = 1 - q; d += amp * v * v; } }
    D[y * S + xx] = d;
  }
  const img = x.createImageData(S, S), P = img.data;
  for (let y = 1; y < S - 1; y++) for (let xx = 1; xx < S - 1; xx++) {
    const i = y * S + xx, d = D[i], gy = D[i + S] - D[i - S], gx = D[i + 1] - D[i - 1];
    const rr = Math.hypot(xx - S / 2, y - S / 2) / (S / 2), mask = rr > 1 ? 0 : rr < .55 ? 1 : 1 - (rr - .55) / .45;
    const lit = Math.max(.5, Math.min(1, .78 + gy * .7 + gx * .25));
    const al = (1 - Math.exp(-d * 2.2)) * mask * mask;
    P[i * 4] = P[i * 4 + 1] = P[i * 4 + 2] = lit * 255; P[i * 4 + 3] = al * 255;
  }
  x.putImageData(img, 0, 0);
  return tex(c);
}
function starTex() {    // muzzle flash seen from the front/side: hot core + uneven spikes
  const S = 128, c = cnv(S), x = c.getContext('2d'), r = rng(11);
  x.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * 6.283 + r() * .5, L = 38 + r() * 24, w = .16 + r() * .1;
    const g = x.createRadialGradient(64, 64, 0, 64, 64, L); g.addColorStop(0, 'rgba(255,240,210,.9)'); g.addColorStop(1, 'rgba(255,160,60,0)');
    x.fillStyle = g; x.beginPath(); x.moveTo(64, 64); x.lineTo(64 + Math.cos(a - w) * L * .35, 64 + Math.sin(a - w) * L * .35); x.lineTo(64 + Math.cos(a) * L, 64 + Math.sin(a) * L); x.lineTo(64 + Math.cos(a + w) * L * .35, 64 + Math.sin(a + w) * L * .35); x.closePath(); x.fill();
  }
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 30); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,220,150,.8)'); g.addColorStop(1, 'rgba(255,140,40,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  return tex(c);
}
function flameTex() {   // side-on flame tongue: bright at the base (bottom), ragged tip (top)
  const W = 64, H = 128, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), r = rng(5);
  x.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i++) {
    const cy = H * (.55 + r() * .4), ry = H * (.25 + r() * .3), rx = W * (.14 + r() * .14), cx = W / 2 + (r() - .5) * 8;
    x.save(); x.translate(cx, cy); x.scale(rx / ry, 1);
    const g = x.createRadialGradient(0, 0, 0, 0, 0, ry); g.addColorStop(0, 'rgba(255,235,190,.55)'); g.addColorStop(.5, 'rgba(255,170,70,.25)'); g.addColorStop(1, 'rgba(255,90,20,0)');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, ry, 0, 7); x.fill(); x.restore();
  }
  const t = tex(c); return t;
}
function holeTex() {    // bullet hole: black core, grey crushed ring (tinted per surface), soft edge
  const S = 64, c = cnv(S), x = c.getContext('2d'), r = rng(3);
  let g = x.createRadialGradient(32, 32, 0, 32, 32, 30); g.addColorStop(0, 'rgba(150,150,150,.95)'); g.addColorStop(.45, 'rgba(120,120,120,.7)'); g.addColorStop(1, 'rgba(110,110,110,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 18; i++) { const a = r() * 6.283, d = 8 + r() * 14; x.fillStyle = `rgba(60,60,60,${.3 + r() * .4})`; x.beginPath(); x.arc(32 + Math.cos(a) * d, 32 + Math.sin(a) * d, 1 + r() * 2.5, 0, 7); x.fill(); }
  g = x.createRadialGradient(32, 32, 0, 32, 32, 13); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(.6, 'rgba(8,8,8,.95)'); g.addColorStop(1, 'rgba(25,25,25,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  return tex(c);
}
function scorchTex() {  // blast scorch: sooty centre, radial streaks, ragged edge
  const S = 256, c = cnv(S), x = c.getContext('2d'), r = rng(9);
  for (let i = 0; i < 60; i++) {
    const a = r() * 6.283, d = r() * 70, cx = 128 + Math.cos(a) * d, cy = 128 + Math.sin(a) * d, rad = 20 + r() * 50;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad); g.addColorStop(0, `rgba(12,10,8,${.25 + r() * .25})`); g.addColorStop(1, 'rgba(12,10,8,0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
  }
  x.lineCap = 'round';
  for (let i = 0; i < 70; i++) { const a = r() * 6.283, L = 60 + r() * 62; x.strokeStyle = `rgba(15,12,10,${.08 + r() * .22})`; x.lineWidth = 2 + r() * 6; x.beginPath(); x.moveTo(128 + Math.cos(a) * 20, 128 + Math.sin(a) * 20); x.lineTo(128 + Math.cos(a) * L, 128 + Math.sin(a) * L); x.stroke(); }
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 60); g.addColorStop(0, 'rgba(5,4,3,.9)'); g.addColorStop(1, 'rgba(5,4,3,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  x.globalCompositeOperation = 'destination-in';
  const m = x.createRadialGradient(128, 128, 60, 128, 128, 128); m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = m; x.fillRect(0, 0, S, S);
  const t = tex(c); return t;
}

// surface look tables (linear colours)
const DUST = { grass: [.30, .27, .19], dirt: [.36, .28, .19], sand: [.72, .6, .42], snow: [.92, .94, .98], stone: [.5, .49, .46], concrete: [.55, .54, .51], wood: [.5, .38, .24], metal: [.45, .45, .45], water: [.85, .9, .95] };
const CLOD = { grass: 0x4a3a26, dirt: 0x4e3a26, sand: 0xc8a878, snow: 0xf0f4f8, stone: 0x7d7a74, concrete: 0x9a9890, wood: 0xb08858, metal: 0x777b80 };
const HOLE = { grass: 0x5a4a38, dirt: 0x5a4a38, sand: 0x9a8460, snow: 0x9aa4b0, stone: 0xb0aca4, concrete: 0xc8c4bc, wood: 0x8a6440, metal: 0x9a9ea4 };

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _col = new THREE.Color();
const _e = new THREE.Euler(), _Z = new THREE.Vector3(0, 0, 1), _UP = new THREE.Vector3(0, 1, 0);
const R = (a, b) => a + Math.random() * (b - a);

export class FX {
  constructor(scene, world) {
    this.scene = scene; this.world = world;
    this.add = new Pool(scene, 4000, softSprite('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 'soft'), true);
    this.smoke = new Pool(scene, 4000, smokeTex(), false, .3, 1, true);
    this.sparks = new Sparks(scene, 700, world);
    this.wind = { x: .5, z: .25 }; this.time = 0;
    this.camPos = new THREE.Vector3(0, 1e4, 0);
    // flash lights (fixed pool)
    this.lights = [];
    for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffa040, 0, 30, 2); l.position.set(0, -100, 0); scene.add(l); this.lights.push({ l, t: 0, max: 0, i0: 0, prio: 0 }); }
    // beam tracers (lasers, lightning, rope) and travelling bullet tracers
    const tg = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true); tg.rotateX(Math.PI / 2); tg.translate(0, 0, .5);
    const bm = () => new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.tracers = []; this.ti = 0;
    for (let i = 0; i < 40; i++) { const m = new THREE.Mesh(tg, bm()); m.visible = false; m.frustumCulled = false; scene.add(m); this.tracers.push({ m, t: 0, max: .1 }); }
    this.bullets = []; this.bi = 0;
    for (let i = 0; i < 40; i++) { const m = new THREE.Mesh(tg, bm()); m.visible = false; m.frustumCulled = false; m.material.opacity = 1; scene.add(m); this.bullets.push({ m, a: new THREE.Vector3(), d: new THREE.Vector3(), L: 0, s: 0, sp: 400, len: 5, w: .016, on: false }); }
    // muzzle flashes: camera-facing star + two crossed flame planes along the barrel
    this.flashes = []; this.fi = 0;
    const star = starTex(), flame = flameTex();
    const fg = new THREE.PlaneGeometry(1, 1); fg.rotateX(Math.PI / 2); fg.translate(0, 0, .5);
    const fg2 = fg.clone(); fg2.rotateZ(Math.PI / 2);
    for (let i = 0; i < 10; i++) {
      const g = new THREE.Group(); g.visible = false;
      const fm = new THREE.MeshBasicMaterial({ map: flame, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      const a = new THREE.Mesh(fg, fm), b = new THREE.Mesh(fg2, fm);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: star, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      g.add(a, b, sp); scene.add(g);
      for (const o of [a, b, sp]) { o.frustumCulled = false; o.renderOrder = 5; }
      this.flashes.push({ g, a, b, sp, fm, t: 0, max: .05 });
    }
    // decals (scorch, paint) — individual meshes because their textures differ
    this.decals = []; this.di = 0;
    const dg = new THREE.PlaneGeometry(1, 1);
    this.scorchTex = scorchTex();
    for (let i = 0; i < 70; i++) { const m = new THREE.Mesh(dg, new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, roughness: .95, map: this.scorchTex })); m.visible = false; m.renderOrder = 1; m.userData.t = 0; scene.add(m); this.decals.push(m); }
    // bullet holes: one instanced mesh, tinted per surface
    this.NH = 260; this.hi = 0;
    this.holes = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: holeTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, roughness: .95 }), this.NH);
    this.holes.frustumCulled = false; this.holes.renderOrder = 1; this.holeP = [];
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.NH; i++) { this.holes.setMatrixAt(i, zero); this.holes.setColorAt(i, _col.set(0xffffff)); this.holeP.push(new THREE.Vector3(0, -999, 0)); }
    scene.add(this.holes);
    // rings: shock waves and ripples
    this.rings = []; this.ri = 0;
    const rg = new THREE.RingGeometry(.92, 1, 64); rg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); m.visible = false; scene.add(m); this.rings.push({ m, t: 0, r: 1, dur: .45, op: .7 }); }
    // flying chunks: clods, chips, splinters, block rubble
    this.NC = 360; this.chunks = []; this.loose = []; this.ci = 0;
    this.chunkMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: .9 }), this.NC);
    this.chunkMesh.castShadow = true; this.chunkMesh.frustumCulled = false;
    for (let i = 0; i < this.NC; i++) { this.chunks.push({ p: new THREE.Vector3(0, -200, 0), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), s: new THREE.Vector3(.2, .2, .2), t: 0, smoke: 0 }); this.chunkMesh.setColorAt(i, _col.set(0x888888)); this.chunkMesh.setMatrixAt(i, zero); }
    scene.add(this.chunkMesh);
    // brass casings / shotgun hulls
    this.NS = 120; this.shells = []; this.si = 0;
    const sg = new THREE.CylinderGeometry(1, 1, 1, 7); sg.rotateX(Math.PI / 2);
    this.shellMesh = new THREE.InstancedMesh(sg, new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: .85, roughness: .32 }), this.NS);
    this.shellMesh.frustumCulled = false; this.shellMesh.castShadow = false;
    for (let i = 0; i < this.NS; i++) { this.shells.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), s: new THREE.Vector3(), t: 0, b: 0, kind: '' }); this.shellMesh.setMatrixAt(i, zero); this.shellMesh.setColorAt(i, _col.set(0xd8a848)); }
    scene.add(this.shellMesh);
    this.onShell = null;     // (pos, kind) — set by combat to play the tinkle
    this.emitters = [];      // lingering sources: barrel wisps, crater smoulder, nuke column
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3();
    this.shake = 0;
    this.rk = { p: 0, y: 0, tp: 0, ty: 0, rec: 9, fov: 0, back: 0 };   // weapon recoil (radians), read by the camera
    this.weather = null;
    // leave one of each hidden-by-default mesh visible (far below the map) until the first update, so the
    // renderer's warm-up compile builds their shaders now instead of hitching on the first shot
    this._warm = [this.tracers[0].m, this.bullets[0].m, this.flashes[0].g, this.decals[0], this.rings[0].m];
    for (const o of this._warm) { o.visible = true; o.position.set(0, -500, 0); }
  }

  // ---------------- primitives ----------------
  // prio: how important this flash is; a weaker request never steals a light that is still brighter
  light(x, y, z, color, intensity, dur, dist = 30, prio = 1) {
    let best = null, bv = Infinity;
    for (const L of this.lights) { const v = L.t > 0 ? L.i0 * (L.t / L.max) * L.prio : 0; if (v < bv) { bv = v; best = L; } }
    if (bv > intensity * prio) return;
    const L = best;
    L.l.position.set(x, y, z); L.l.color.setHex(color); L.l.distance = dist; L.i0 = intensity; L.t = dur; L.max = dur; L.l.intensity = intensity; L.prio = prio;
  }
  // a continuous beam (laser, lightning, grapple rope, orbital strike)
  tracer(a, b, color = 0xffe0a0, width = .025, dur = .07) {
    const T = this.tracers[this.ti]; this.ti = (this.ti + 1) % this.tracers.length;
    const L = a.distanceTo(b); if (L < .1) return;
    T.m.position.copy(a); T.m.lookAt(b); T.m.scale.set(width, width, L); T.m.visible = true;
    const c = T.m.material.color.setHex(color); if (color !== 0x333333) c.multiplyScalar(2.6);
    T.m.material.blending = color === 0x333333 ? THREE.NormalBlending : THREE.AdditiveBlending;
    T.m.material.opacity = 1; T.t = dur; T.max = dur;
  }
  // a short bright streak that flies from a to b (a real tracer round)
  bullet(a, b, color = 0xffd8a0, speed = 420, len = 5, width = .016) {
    const L = a.distanceTo(b); if (L < 1.5) return;
    const B = this.bullets[this.bi]; this.bi = (this.bi + 1) % this.bullets.length;
    B.a.copy(a); B.d.copy(b).sub(a).divideScalar(L); B.L = L; B.s = 0; B.sp = speed; B.len = Math.min(len, L); B.w = width; B.on = true;
    B.m.material.color.setHex(color).multiplyScalar(3.2); B.m.visible = false;
  }
  decal(p, n, kind = 'hole', size = .25, color = 0x111111) {
    if (kind === 'hole') return this.hole(p, n, 'stone', size);
    const m = this.decals[this.di]; this.di = (this.di + 1) % this.decals.length;
    m.visible = true; m.position.set(p.x + n.x * .02, p.y + n.y * .02, p.z + n.z * .02);
    m.lookAt(p.x + n.x, p.y + n.y, p.z + n.z); m.rotateZ(Math.random() * 6);
    m.scale.set(size, size, size); m.userData.t = 0;
    if (kind === 'paint') { m.material.map = splatTex(color); m.material.color.setHex(0xffffff); m.material.opacity = .95; m.userData.life = 60; }
    else { m.material.map = this.scorchTex; m.material.color.setHex(0xffffff); m.material.opacity = .92; m.userData.life = 45; }
    m.material.needsUpdate = true;
  }
  hole(p, n, kind = 'stone', size = .12) {
    const i = this.hi; this.hi = (this.hi + 1) % this.NH;
    _v.set(n.x, n.y, n.z).normalize();
    _q.setFromUnitVectors(_Z, _v); _q2.setFromAxisAngle(_Z, Math.random() * 6.283); _q.multiply(_q2);
    const s = size * R(.8, 1.2);
    this._m.compose(_v2.set(p.x + _v.x * .012, p.y + _v.y * .012, p.z + _v.z * .012), _q, this._s.set(s, s, s));
    this.holes.setMatrixAt(i, this._m); this.holes.setColorAt(i, _col.set(HOLE[kind] || 0xa0a0a0));
    this.holes.instanceMatrix.needsUpdate = true; this.holes.instanceColor.needsUpdate = true;
    this.holeP[i].set(p.x, p.y, p.z);
  }
  // remove holes / scorch marks inside a box (a base block or wall that just broke)
  clearDecals(x, y, z, h = .65) {
    let dirty = false;
    for (let i = 0; i < this.NH; i++) { const q = this.holeP[i]; if (Math.abs(q.x - x) < h && Math.abs(q.y - y) < h && Math.abs(q.z - z) < h) { this.holes.setMatrixAt(i, this._m.makeScale(0, 0, 0)); q.y = -999; dirty = true; } }
    if (dirty) this.holes.instanceMatrix.needsUpdate = true;
    for (const m of this.decals) if (m.visible && Math.abs(m.position.x - x) < h && Math.abs(m.position.y - y) < h && Math.abs(m.position.z - z) < h) m.visible = false;
  }
  ring(p, r, color = 0xfff0d0, dur = .45, op = .7) {
    const Rg = this.rings[this.ri]; this.ri = (this.ri + 1) % this.rings.length;
    Rg.m.position.set(p.x, p.y + .15, p.z); Rg.m.visible = true; Rg.t = 0; Rg.r = r; Rg.dur = dur; Rg.op = op; Rg.m.material.color.setHex(color);
  }
  chunk(p, v, color, s = .2, o = null) {
    const i = this.ci, c = this.chunks[i]; this.ci = (this.ci + 1) % this.NC;
    this.chunkMesh.setColorAt(i, _col.set(color)); this.chunkMesh.instanceColor.needsUpdate = true;
    c.p.copy(p); c.v.copy(v); c.w.set(R(-7, 7), R(-7, 7), R(-7, 7)).multiplyScalar(2);
    const k = s * R(.6, 1.4);
    if (o && o.shape === 'splinter') c.s.set(k * .18, k * .18, k * 1.2);
    else if (o && o.shape === 'chip') c.s.set(k, k * R(.4, .8), k * R(.7, 1.2));
    else c.s.set(k * R(.8, 1.2), k * R(.7, 1.1), k * R(.8, 1.2));
    c.t = o && o.life || R(3.5, 5.5); c.smoke = o && o.smoke || 0;
  }
  addLoose(parts) { for (const p of parts) this.loose.push(p); }
  // ejected casing; kind 'brass' | 'shell' (shotgun hull) | 'big' (sniper)
  shell(p, dir, kind = 'brass') {
    const i = this.si, S = this.shells[i]; this.si = (this.si + 1) % this.NS;
    const rx = -dir.z, rz = dir.x, rl = Math.hypot(rx, rz) || 1;
    S.p.copy(p); S.v.set(rx / rl * R(1.6, 2.6) - dir.x * R(-.4, .6), R(2, 3.2), rz / rl * R(1.6, 2.6) - dir.z * R(-.4, .6));
    S.q.setFromUnitVectors(_Z, _v.set(-rz, 0, rx).normalize()); S.w.set(R(-25, 25), R(-25, 25), R(-25, 25));
    if (kind === 'shell') S.s.set(.011, .011, .068).multiplyScalar(1.6); else if (kind === 'big') S.s.set(.0075, .0075, .07); else S.s.set(.006, .006, .022);
    S.t = 3.5; S.b = 0; S.kind = kind;
    this.shellMesh.setColorAt(i, _col.set(kind === 'shell' ? 0x9a1e18 : 0xd8a848)); this.shellMesh.instanceColor.needsUpdate = true;
  }
  // keyed lingering emitter (barrel smoke etc.). fn() returns the current position
  wisp(key, fn, t = 1.2) {
    for (const e of this.emitters) if (e.key === key) { e.t = t; e.fn = fn; return; }
    if (this.emitters.length < 40) this.emitters.push({ key, fn, t, T: t, kind: 'wisp', acc: 0 });
  }
  emitter(kind, p, t, o = {}) { if (this.emitters.length < 40) this.emitters.push(Object.assign({ kind, p: p.clone ? p.clone() : new THREE.Vector3(p.x, p.y, p.z), t, T: t, acc: 0 }, o)); }
  recoil(pitch, yaw = 0, recover = 9, fov = 0, back = 0) {
    const r = this.rk; r.tp += pitch; r.ty += yaw; r.rec = recover; r.fov = Math.max(r.fov, fov); r.back = Math.max(r.back, back);
    r.tp = Math.min(r.tp, .25);
  }
  // camera shake that falls off with distance from the camera
  shakeAt(p, strength, range) {
    const d = this.camPos.distanceTo(p);
    const s = strength / (1 + (d / range) * (d / range));
    if (s > .03) this.shake = Math.min(2, Math.max(this.shake, s));
  }
  _groundCol(kind) { return DUST[kind] || DUST.dirt; }

  // ---------------- composites ----------------
  // o: { shell: 'brass'|'shell'|'big'|null, energy, wisp: [key, fn], blast } ; big scales the flash
  muzzle(p, dir, color = 0xffc070, big = 1, o = {}) {
    const near = this.camPos.distanceTo(p) < 70;
    if (o.energy) {
      _col.setHex(color);
      for (let i = 0; i < 3; i++) this.add.emit(p.x + dir.x * .08 * i, p.y + dir.y * .08 * i, p.z + dir.z * .08 * i, dir.x, dir.y, dir.z, .07, .5 * big, .15, _col.r * 3, _col.g * 3, _col.b * 3, 1);
      this.light(p.x, p.y, p.z, color, 10 * big, .07, 7, .4);
      return;
    }
    if (big <= .05) return;
    // flash meshes
    const F = this.flashes[this.fi]; this.fi = (this.fi + 1) % this.flashes.length;
    F.g.position.copy(p); _v.copy(p).add(dir); F.g.lookAt(_v); F.g.rotateZ(Math.random() * 6.283);
    const L = R(.28, .48) * big, W = R(.2, .3) * big;
    F.a.scale.set(W, L, 1); F.b.scale.set(W, L, 1);
    F.sp.scale.setScalar(R(.3, .42) * big); F.sp.material.rotation = Math.random() * 6.283; F.sp.position.set(0, 0, .03);
    _col.setHex(color); F.fm.color.setRGB(_col.r * 3.5, _col.g * 3.2, _col.b * 3); F.sp.material.color.setRGB(_col.r * 4, _col.g * 3.6, _col.b * 3.2);
    F.g.visible = true; F.t = F.max = R(.04, .06);
    this.light(p.x + dir.x * .3, p.y + dir.y * .3, p.z + dir.z * .3, 0xffb060, 18 * big, .06, 5 + 4 * big, .5);
    if (!near) return;
    // gas puff: a little forward, then hangs
    const n = big > 1.1 ? 5 : 2;
    for (let i = 0; i < n; i++) {
      const sp = R(.8, 3) * big;
      this.smoke.emit(p.x + dir.x * .15, p.y + dir.y * .15, p.z + dir.z * .15, dir.x * sp + R(-.3, .3), dir.y * sp + R(0, .4), dir.z * sp + R(-.3, .3), R(.6, 1.2), .12 * big, R(.6, 1) * big, .55, .54, .52, .1 + .05 * big, -.4, 3);
    }
    if (big > 1.1) for (let i = 0; i < 4; i++) { const sp = R(8, 16); this.sparks.emit(p.x, p.y, p.z, dir.x * sp + R(-1.5, 1.5), dir.y * sp + R(-1, 1.5), dir.z * sp + R(-1.5, 1.5), R(.08, .2), 6, 3.2, 1.4, 2, .012); }
    if (o.blast) for (let i = 0; i < 10; i++) { const sp = R(2, 6); this.smoke.emit(p.x - dir.x * .9, p.y - dir.y * .9, p.z - dir.z * .9, -dir.x * sp + R(-1, 1), R(0, 1), -dir.z * sp + R(-1, 1), R(1, 2), .3, R(1.2, 2), .5, .49, .47, .4, -.3, 2.5); }
    if (o.shell) this.shell(_v.copy(p).addScaledVector(dir, -.45), dir, o.shell);
    if (o.wisp) this.wisp(o.wisp[0], o.wisp[1], big > 1.1 ? 1.8 : 1.1);
  }
  // kind: grass dirt sand snow stone concrete wood metal water glass leaves | color overrides the puff colour
  impact(p, n, kind = 'dirt', color = null) {
    const near = this.camPos.distanceTo(p) < 90;
    const nx = n.x, ny = n.y, nz = n.z;
    if (kind === 'water') {
      for (let i = 0; i < 8; i++) this.smoke.emit(p.x, p.y + .05, p.z, R(-.5, .5), R(2.5, 5), R(-.5, .5), R(.4, .7), .08, R(.25, .45), .85, .9, .95, .75, 11, .4);
      for (let i = 0; i < 6; i++) this.add.emit(p.x, p.y + .05, p.z, R(-1.5, 1.5), R(1, 4), R(-1.5, 1.5), R(.4, .6), .06, .03, .7, .8, .9, .8, 10);
      this.ring(p, .7, 0x9ab8c8, .8, .4);
      return;
    }
    let c = DUST[kind] || DUST.dirt;
    if (color != null) { _col.set(color); c = [_col.r, _col.g, _col.b]; }
    if (kind === 'metal') {
      for (let i = 0; i < 9; i++) { const sp = R(3, 11); this.sparks.emit(p.x, p.y, p.z, (nx + R(-.8, .8)) * sp, (ny + R(-.4, 1)) * sp, (nz + R(-.8, .8)) * sp, R(.15, .5), 5, 3, 1.5, 9.8, .02); }
      this.add.emit(p.x + nx * .05, p.y + ny * .05, p.z + nz * .05, 0, 0, 0, .05, .45, .2, 4, 3, 2, 1);
      if (near) this.smoke.emit(p.x, p.y, p.z, nx * .8, ny * .8 + .3, nz * .8, .8, .08, .5, .5, .5, .5, .25, -.3, 2);
      this.light(p.x + nx * .2, p.y + ny * .2, p.z + nz * .2, 0xffc080, 3, .05, 3, .2);
      return;
    }
    if (!near) { this.smoke.emit(p.x, p.y, p.z, nx, ny + .5, nz, .8, .2, .8, c[0], c[1], c[2], .5, 0, 2); return; }
    const ground = kind === 'grass' || kind === 'dirt' || kind === 'sand' || kind === 'snow';
    const soft = kind === 'sand' || kind === 'snow';
    // fast cone of grit + slower lingering puff
    for (let i = 0; i < 5; i++) { const sp = R(2, 5); this.smoke.emit(p.x, p.y, p.z, (nx + R(-.5, .5)) * sp, (ny + R(-.2, .8)) * sp, (nz + R(-.5, .5)) * sp, R(.5, .9), .06, R(.35, .6) * (soft ? 1.5 : 1), c[0], c[1], c[2], .7, 4, 3.5); }
    for (let i = 0; i < 3; i++) this.smoke.emit(p.x + nx * .1, p.y + ny * .1, p.z + nz * .1, nx * .6 + R(-.3, .3), ny * .6 + R(0, .5), nz * .6 + R(-.3, .3), R(1.2, 2.2), .2, R(.7, 1.1) * (soft ? 1.4 : 1), c[0] * 1.1, c[1] * 1.1, c[2] * 1.1, .35, -.15, 1.8);
    if (ground && !soft) for (let i = 0; i < 4; i++) { const sp = R(2, 5); this.smoke.emit(p.x, p.y, p.z, (nx + R(-.6, .6)) * sp, (ny + R(.3, 1.2)) * sp, (nz + R(-.6, .6)) * sp, R(.5, .9), .1, .08, c[0] * .5, c[1] * .45, c[2] * .4, 1, 14, .3); }
    // solid bits
    const bits = kind === 'wood' ? 4 : kind === 'snow' ? 0 : 3;
    for (let i = 0; i < bits; i++) {
      const sp = R(2, 5);
      _v.set((nx + R(-.7, .7)) * sp, (ny + R(.2, 1)) * sp + 1.5, (nz + R(-.7, .7)) * sp);
      if (kind === 'wood') this.chunk(_v2.set(p.x, p.y, p.z), _v, CLOD.wood, .07, { shape: 'splinter', life: R(2, 3) });
      else this.chunk(_v2.set(p.x, p.y, p.z), _v, CLOD[kind] || CLOD.dirt, kind === 'stone' || kind === 'concrete' ? .03 : .05, { shape: 'chip', life: R(1.2, 2) });
    }
    if ((kind === 'stone' || kind === 'concrete') && Math.random() < .35) for (let i = 0; i < 3; i++) { const sp = R(3, 8); this.sparks.emit(p.x, p.y, p.z, (nx + R(-.7, .7)) * sp, (ny + R(-.3, .8)) * sp, (nz + R(-.7, .7)) * sp, R(.08, .2), 4, 2.6, 1.2, 9.8, .015); }
  }
  // a player was hit: no blood — a quick bright hit flash and a small puff
  blood(p, n, color = null) {
    this.add.emit(p.x, p.y, p.z, 0, 0, 0, .07, .55, .2, 3.2, 2.8, 2.2, 1);
    for (let i = 0; i < 5; i++) this.add.emit(p.x, p.y, p.z, R(-3, 3) + n.x * 2, R(0, 3), R(-3, 3) + n.z * 2, R(.12, .22), .14, .03, 2.2, 1.8, 1.2, .9, 6);
    _col.set(color ?? 0xd8d4cc);
    for (let i = 0; i < 3; i++) this.smoke.emit(p.x, p.y, p.z, R(-.8, .8), R(.2, 1), R(-.8, .8), R(.4, .7), .12, R(.35, .55), _col.r * .8, _col.g * .8, _col.b * .8, .35, 0, 3);
  }
  explosion(p, radius = 4, kind = 'frag') {
    const Rr = radius, W = this.world;
    if (kind !== 'nuke') this.shakeAt(p, Math.min(1.6, Rr / 3.2), Rr * 4 + 8);
    if (kind === 'paint') {
      const cols = [0xff2d6f, 0x2dd4ff, 0xfff02d, 0x7bff2d, 0xb44dff];
      for (let i = 0; i < 60; i++) { _col.setHex(cols[i % 5]); const a = Math.random() * 6.28, u = Math.random(); this.smoke.emit(p.x, p.y + .3, p.z, Math.cos(a) * Rr * 2 * u, Math.random() * 6, Math.sin(a) * Rr * 2 * u, .8, .25, .2, _col.r, _col.g, _col.b, .95, 14, 1); }
      return;
    }
    if (kind === 'heal') { for (let i = 0; i < 70; i++) { const a = Math.random() * 6.28, u = Math.random() * Rr; this.add.emit(p.x + Math.cos(a) * u, p.y + .2, p.z + Math.sin(a) * u, 0, 1.5 + Math.random() * 2, 0, 1.4, .5, .1, .4, 1.6, .6, .8); } this.light(p.x, p.y + 1, p.z, 0x50ff80, 20, .6, Rr * 3); return; }
    if (kind === 'ice') { for (let i = 0; i < 80; i++) { const a = Math.random() * 6.28, e = Math.random() * 1.5, s = Rr * (1.5 + Math.random() * 2); this.add.emit(p.x, p.y + .3, p.z, Math.cos(a) * s * Math.cos(e), Math.sin(e) * s, Math.sin(a) * s * Math.cos(e), .7, .5, .1, .9, 1.2, 1.5, .9, 6, 2); } for (let i = 0; i < 25; i++) this.smoke.emit(p.x, p.y + .5, p.z, (Math.random() - .5) * Rr * 2, Math.random() * 2, (Math.random() - .5) * Rr * 2, 1.5, 1, 3, .85, .95, 1, .5, -.2, 1.5); this.light(p.x, p.y + 1, p.z, 0x80c8ff, 30, .3, Rr * 4); this.ring(p, Rr, 0xb8e8ff); return; }
    if (kind === 'flash') { this.light(p.x, p.y + 1, p.z, 0xffffff, 400, .3, 60, 5); this.add.emit(p.x, p.y + .4, p.z, 0, 0, 0, .15, 4, 6, 8, 8, 8, 1); for (let i = 0; i < 20; i++) this.sparks.emit(p.x, p.y + .3, p.z, R(-8, 8), R(0, 8), R(-8, 8), R(.2, .5), 6, 6, 5, 9.8, .02); this.smokeCloud(p, 2, 0xcccccc, 3, 14); return; }
    if (kind === 'smoke') { this.smokeCloud(p, Rr, 0xd0d0d0, 9, 30); return; }
    if (kind === 'knock') { this.ring(p, Rr * 1.4, 0xbfe8ff); for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28; this.smoke.emit(p.x, p.y + .2, p.z, Math.cos(a) * Rr * 3, .5, Math.sin(a) * Rr * 3, .6, .5, 2, .9, .9, .95, .5, 0, 4); } return; }
    if (kind === 'gravity') { for (let i = 0; i < 90; i++) { const a = Math.random() * 6.28, u = Rr * (.6 + Math.random() * .6); this.add.emit(p.x + Math.cos(a) * u, p.y + Math.random() * 2, p.z + Math.sin(a) * u, -Math.cos(a) * u * 1.4, 0, -Math.sin(a) * u * 1.4, .7, .4, .1, 1, .4, 1.6, .9); } this.light(p.x, p.y + 1, p.z, 0xa050ff, 25, .8, Rr * 3); return; }
    if (kind === 'zap') { for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, e = Math.random() * 1.4, s = Rr * 3 * Math.random(); this.sparks.emit(p.x, p.y + .5, p.z, Math.cos(a) * s, Math.sin(e) * s, Math.sin(a) * s, R(.15, .35), 2, 3.5, 6, 2, .02); } this.add.emit(p.x, p.y + .5, p.z, 0, 0, 0, .12, Rr, Rr * 1.5, 1.5, 2.5, 4, 1); this.light(p.x, p.y + 1, p.z, 0x6ab8ff, 40, .25, Rr * 4, 2); this.ring(p, Rr, 0x9ad8ff); return; }
    if (kind === 'nuke') return this._nuke(p, Rr);
    this._blast(p, Rr, 1);
  }
  // the standard high-explosive blast, scaled by radius
  _blast(p, Rr, mul) {
    const W = this.world, s = Rr / 4.5;
    const gy = W.support(p.x, p.z, p.y + .5, .3), onGround = p.y - gy < Math.max(1.2, Rr * .5);
    const surf = W.surface || 'dirt', dc = this._groundCol(surf);
    const near = this.camPos.distanceTo(p) < 160;
    // 1. white-hot flash
    this.add.emit(p.x, p.y + .5, p.z, 0, 0, 0, .13, Rr * 1.3, Rr * 2, 9, 7, 5, 1);
    this.light(p.x, p.y + 1.5, p.z, 0xffa050, 450 * s * mul, .5, Rr * 8, 3);
    // 2. hot core (additive): bright puffs that shoot out, cool to red and vanish
    const nC = Math.round((16 + Rr * 3) * mul);
    for (let i = 0; i < nC; i++) {
      const a = Math.random() * 6.283, e = R(-.1, 1.2), sp = Rr * R(1.2, 3);
      this.add.emit(p.x, p.y + .4, p.z, Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp + 1.5, Math.sin(a) * Math.cos(e) * sp, R(.22, .45), Rr * .35, Rr * .7, 7, 3.6, 1.2, .95, -3, 6, 1.6, .3, .05);
    }
    // 3. fireball that turns into thick dark smoke (normal blended, starts emissive-hot)
    const nF = Math.round((18 + Rr * 4) * mul);
    for (let i = 0; i < nF; i++) {
      const a = Math.random() * 6.283, e = R(0, 1.3), sp = Rr * R(.8, 2.2), u = R(0, Rr * .25);
      const g = R(.06, .1);
      const k = this.smoke.emit(p.x + Math.cos(a) * u, p.y + .5 + R(0, Rr * .3), p.z + Math.sin(a) * u, Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp + R(1, 3), Math.sin(a) * Math.cos(e) * sp, R(3, 5.5) * Math.sqrt(mul), Rr * .4, Rr * R(1, 1.5), 9, 4, 1.2, .92, -1.3, 2.6, g, g * .92, g * .84);
      this.smoke.ck[k] = R(4, 7);
    }
    // 4. embers / sparks
    const nS = Math.round((24 + Rr * 4) * mul);
    for (let i = 0; i < nS; i++) { const a = Math.random() * 6.283, e = R(.05, 1.4), sp = R(10, 28) * Math.sqrt(s); this.sparks.emit(p.x, p.y + .4, p.z, Math.cos(a) * Math.cos(e) * sp, Math.sin(e) * sp, Math.sin(a) * Math.cos(e) * sp, R(.5, 1.5), 6, 3.4, 1.4, 9.8, .03); }
    // 5. shock wave
    this.ring(onGround ? { x: p.x, y: gy, z: p.z } : p, Rr * 2.6 * Math.sqrt(mul), 0xfff2e0, .3, .3);
    if (!near) { this.emitter('smoulder', { x: p.x, y: onGround ? gy : p.y, z: p.z }, 3 * mul, { r: Rr * .4, rate: 6 }); return; }
    if (onGround) {
      // 6. dust skirt racing out along the ground
      const nD = Math.round(26 + Rr * 3);
      for (let i = 0; i < nD; i++) { const a = i / nD * 6.283 + R(0, .2), sp = Rr * R(2, 3.4); this.smoke.emit(p.x + Math.cos(a) * .5, gy + .25, p.z + Math.sin(a) * .5, Math.cos(a) * sp, R(.2, 1), Math.sin(a) * sp, R(1.8, 3), Rr * .25, Rr * R(.7, 1), dc[0], dc[1], dc[2], .6, -.15, 2.4); }
      // 7. dirt thrown up in a cone (specks + clods with gravity)
      for (let i = 0; i < 22; i++) { const a = Math.random() * 6.283, sp = R(3, 9); this.smoke.emit(p.x, gy + .3, p.z, Math.cos(a) * sp * .5, R(6, 15), Math.sin(a) * sp * .5, R(1, 1.6), .25, .45, dc[0] * .45, dc[1] * .42, dc[2] * .4, 1, 16, .3); }
      const nCl = Math.round(8 + Rr * 1.6);
      for (let i = 0; i < nCl; i++) this.chunk(_v2.set(p.x, gy + .3, p.z), _v.set(R(-1, 1) * Rr * 2, R(6, 14), R(-1, 1) * Rr * 2), i % 3 ? (CLOD[surf] || CLOD.dirt) : 0x2a2420, R(.1, .2), { smoke: i % 2 ? .7 : 0 });
      this.decal({ x: p.x, y: gy, z: p.z }, { x: 0, y: 1, z: 0 }, 'scorch', Rr * 1.5);
    } else {
      for (let i = 0; i < 6 + Rr; i++) this.chunk(_v2.set(p.x, p.y, p.z), _v.set(R(-1, 1) * Rr * 2.5, R(2, 9), R(-1, 1) * Rr * 2.5), 0x3a3632, R(.08, .16), { smoke: .5 });
    }
    // 8. lingering smoke rising from the crater
    this.emitter('smoulder', { x: p.x, y: onGround ? gy : p.y, z: p.z }, R(5, 7) * mul, { r: Rr * .35, rate: 13 * Math.sqrt(s) });
  }
  _nuke(p, Rr) {
    const W = this.world, gy = W.support(p.x, p.z, p.y + .5, .3), dc = this._groundCol(W.surface);
    this.shakeAt(p, 2, 90);
    this.light(p.x, p.y + 8, p.z, 0xfff0d0, 9000, 1.4, 260, 10);
    this.add.emit(p.x, p.y + 2, p.z, 0, 0, 0, .35, Rr * 2, Rr * 4, 12, 10, 8, 1);
    this._blast(p, Rr * .8, 1.6);
    // ground surge: a huge dust wall rolling out
    for (let i = 0; i < 60; i++) { const a = i / 60 * 6.283, sp = Rr * R(2.5, 3.5); this.smoke.emit(p.x + Math.cos(a) * 2, gy + .8, p.z + Math.sin(a) * 2, Math.cos(a) * sp, R(.5, 2), Math.sin(a) * sp, R(4, 6), Rr * .3, Rr * .8, dc[0], dc[1], dc[2], .7, -.1, 1); }
    this.ring({ x: p.x, y: gy, z: p.z }, Rr * 5, 0xfff8f0, .9, .2);
    // rising stem and mushroom cap, formed over several seconds
    this.emitter('stem', { x: p.x, y: gy, z: p.z }, 4.5, { r: Rr * .18, rate: 45 });
    this.emitter('cap', { x: p.x, y: gy, z: p.z }, 6, { r: Rr * .5, rate: 50 });
  }
  // a billowing cloud (smoke grenade / gas). n = particles in the first burst
  smokeCloud(p, Rr, color = 0xd8d8d8, life = 9, n = 30) {
    _col.set(color);
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, u = Math.random() * Rr; this.smoke.emit(p.x + Math.cos(a) * u * .3, p.y + .5, p.z + Math.sin(a) * u * .3, Math.cos(a) * u * .8, .3 + Math.random() * .8, Math.sin(a) * u * .8, life * R(.35, .6), 1.2, Rr * R(.9, 1.3), _col.r, _col.g, _col.b, .7, -.05, 1); }
  }
  // continuous gas from a zone (called by combat each frame while the zone lives)
  gas(p, Rr, kind, dt) {
    const rate = kind === 'poison' ? 12 : 16;
    let n = rate * dt; n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, u = Math.sqrt(Math.random()) * Rr * .75, x = p.x + Math.cos(a) * u, z = p.z + Math.sin(a) * u;
      const y = this.world.support(x, z, p.y + 1, .1);
      if (kind === 'poison') {
        const k = this.smoke.emit(x, y + .7, z, R(-.3, .3), R(.1, .45), R(-.3, .3), R(3.5, 5), .8, Rr * R(.55, .8), .45, .9, .2, .32, -.03, .4, .22, .42, .1);
        this.smoke.ck[k] = 1;
        if (Math.random() < .3) this.add.emit(x, y + R(.2, 1.5), z, 0, R(.1, .4), 0, R(1, 2), .06, .04, .4, 1.4, .3, .8, -.1, .5);
      } else {
        this.smoke.emit(x, y + 1.2, z, R(-.4, .4), R(.15, .5), R(-.4, .4), R(4, 6), 1, Rr * R(.7, 1), .62, .62, .6, .55, -.05, .5, .55, .55, .54);
      }
    }
  }
  fire(p, s = 1) {
    // flame tongue: hot white-yellow base cooling to red as it rises
    this.add.emit(p.x + R(-.5, .5) * s, p.y + .1, p.z + R(-.5, .5) * s, R(-.5, .5), R(1.8, 3.8), R(-.5, .5), R(.4, .8), .55 * s + .25, .1, 5, 2.4, .7, .85, -2.5, 1.2, 1.2, .18, .03);
    if (Math.random() < .5) this.add.emit(p.x + R(-.3, .3) * s, p.y + .05, p.z + R(-.3, .3) * s, 0, R(.5, 1.2), 0, R(.2, .35), .7 * s, .3, 3, 1.6, .5, .5, 0, 1);
    if (Math.random() < .18) { const k = this.smoke.emit(p.x + R(-.3, .3), p.y + 1.1, p.z + R(-.3, .3), R(-.3, .3), R(1.5, 2.5), R(-.3, .3), R(2, 3.2), .5, R(1.8, 2.6), .9, .45, .18, .26, -.4, .4, .07, .065, .06); this.smoke.ck[k] = 3; }
    if (Math.random() < .06) this.sparks.emit(p.x + R(-.5, .5) * s, p.y + .4, p.z + R(-.5, .5) * s, R(-1, 1), R(2, 5), R(-1, 1), R(.8, 1.6), 4, 1.8, .6, -1.5, .03);
  }
  flame(p, dir, range) {  // flamethrower stream
    for (let i = 0; i < 4; i++) {
      const s = range * R(1.8, 2.4);
      this.add.emit(p.x, p.y, p.z, dir.x * s + R(-1.5, 1.5), dir.y * s + R(-1, 1) + 1, dir.z * s + R(-1.5, 1.5), .45, .15, 1.4, 4.5, 2.4, .9, .9, -3, 1.4, 1.4, .22, .04);
    }
    this.add.emit(p.x, p.y, p.z, dir.x * 3, dir.y * 3, dir.z * 3, .06, .25, .1, .6, .9, 2.5, .9);   // blue pilot flame
    if (Math.random() < .35) { const k = this.smoke.emit(p.x + dir.x * range * .8, p.y + dir.y * range * .8 + .5, p.z + dir.z * range * .8, 0, 1.5, 0, 1.8, .6, 2.2, .8, .4, .15, .35, -.3, .5, .05, .045, .04); this.smoke.ck[k] = 3; }
    if (Math.random() < .3) this.light(p.x + dir.x * range * .5, p.y + dir.y * range * .5 + .5, p.z + dir.z * range * .5, 0xff8030, 25, .12, range * 2, .6);
  }
  stream(p, dir, range, color) {  // freeze ray, leaf blower, etc.
    _col.set(color);
    for (let i = 0; i < 3; i++) { const s = range * R(1.6, 2.1); this.add.emit(p.x, p.y, p.z, dir.x * s + R(-1, 1), dir.y * s + R(-1, 1), dir.z * s + R(-1, 1), .5, .2, .9, _col.r, _col.g, _col.b, .7, 0, 1); }
  }
  trail(p, kind) {
    if (kind === 'rocket' || kind === 'firework') {
      this.add.emit(p.x, p.y, p.z, R(-.5, .5), R(-.5, .5), R(-.5, .5), .1, .45, .2, 6, 3, 1, 1);
      this.smoke.emit(p.x, p.y, p.z, R(-.3, .3), R(0, .4), R(-.3, .3), R(1.6, 2.6), .2, R(1.2, 1.8), .62, .61, .6, .45, -.25, .8);
      if (Math.random() < .3) this.light(p.x, p.y, p.z, 0xff9040, 12, .05, 8, .3);
    } else if (kind === 'plasma') this.add.emit(p.x, p.y, p.z, 0, 0, 0, .2, .6, .1, .8, 1.4, 3, 1);
    else if (kind === 'flare') { this.add.emit(p.x, p.y, p.z, 0, 0, 0, .3, .6, .1, 4, 1, .6, 1); this.smoke.emit(p.x, p.y, p.z, 0, .5, 0, 1.5, .2, 1, .8, .5, .5, .3); }
    else if (kind === 'fuse') this.sparks.emit(p.x, p.y + .15, p.z, R(-1, 1), R(1, 3), R(-1, 1), R(.1, .25), 5, 3, 1.2, 9.8, .02);
  }
  // falling snow / petals / leaves around the camera
  setWeather(kind) {
    if (this.weather) { this.scene.remove(this.weather.pts); this.weather = null; }
    if (!kind) return;
    const n = kind === 'snow' ? 2500 : 900, g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), ph = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - .5) * 60; pos[i * 3 + 1] = Math.random() * 30; pos[i * 3 + 2] = (Math.random() - .5) * 60; ph[i] = Math.random() * 6; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const col = kind === 'snow' ? 0xffffff : kind === 'petals' ? 0xffb8d4 : 0xd8701e;
    const m = new THREE.PointsMaterial({ color: col, size: kind === 'snow' ? .12 : .18, map: softSprite('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 'soft'), transparent: true, depthWrite: false, alphaTest: .05 });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; this.scene.add(pts);
    this.weather = { pts, pos, ph, n, kind, fall: kind === 'snow' ? 1.4 : 1.1 };
  }

  _emitters(dt) {
    const E = this.emitters;
    for (let i = E.length - 1; i >= 0; i--) {
      const e = E[i]; e.t -= dt;
      if (e.t <= 0) { E.splice(i, 1); continue; }
      const age = e.T - e.t, k = e.t / e.T;
      if (e.kind === 'wisp') {          // thin barrel smoke curling up after firing
        e.acc += dt * 16 * k;
        if (e.acc < 1) continue; e.acc -= 1;
        const q = e.fn && e.fn(); if (!q || this.camPos.distanceTo(q) > 35) continue;
        this.smoke.emit(q.x, q.y + .02, q.z, R(-.08, .08), R(.25, .6), R(-.08, .08), R(.9, 1.5), .03, R(.25, .4), .72, .72, .72, .1 + .1 * k, -.5, 1.2);
        continue;
      }
      e.acc += dt * e.rate * (e.kind === 'smoulder' ? k : 1);
      while (e.acc >= 1) {
        e.acc -= 1;
        const a = Math.random() * 6.283;
        if (e.kind === 'smoulder') {   // dark smoke column rising from a crater, thinning out
          const u = Math.random() * e.r, g = R(.08, .14);
          this.smoke.emit(e.p.x + Math.cos(a) * u, e.p.y + .3, e.p.z + Math.sin(a) * u, R(-.5, .5), R(1.2, 2.4), R(-.5, .5), R(5, 8), e.r * 1.5 + .6, e.r * 5 + 4, g, g * .94, g * .88, .42 * k + .12, -.45, .4, g + .14, g + .14, g + .13);
          if (Math.random() < .2) this.sparks.emit(e.p.x + Math.cos(a) * u, e.p.y + .2, e.p.z + Math.sin(a) * u, R(-.5, .5), R(1, 3), R(-.5, .5), R(.5, 1.2), 4, 1.6, .5, -1, .02);
        } else if (e.kind === 'stem') {   // nuke: a fiery stalk that cools to grey
          const u = Math.random() * e.r;
          const i2 = this.smoke.emit(e.p.x + Math.cos(a) * u, e.p.y + 1, e.p.z + Math.sin(a) * u, Math.cos(a) * .6, R(9, 13), Math.sin(a) * .6, R(4, 5), e.r * 1.6, e.r * 2.6, 6, 2.4, .7, .9, 0, .25, .2, .17, .15);
          this.smoke.ck[i2] = R(2, 3.5);
        } else if (e.kind === 'cap') {    // nuke: rolling toroidal cap that climbs and spreads
          const H = Math.min(40, 4 + age * 11), rc = e.r + age * 2.2;
          const i2 = this.smoke.emit(e.p.x + Math.cos(a) * rc, e.p.y + H + R(-2, 2), e.p.z + Math.sin(a) * rc, Math.cos(a) * R(1, 3), R(-.5, 2.5), Math.sin(a) * R(1, 3), R(6, 8), e.r * 1.2, e.r * 2.4, 6.5, 2.6, .8, .92, -.2, .15, .24, .2, .18);
          this.smoke.ck[i2] = age < 1.5 ? R(2, 3) : R(5, 9);
          if (Math.random() < .3) this.add.emit(e.p.x + Math.cos(a) * rc * .7, e.p.y + H, e.p.z + Math.sin(a) * rc * .7, 0, 2, 0, R(.5, 1), e.r, e.r * 1.5, 2.5, .9, .25, Math.max(.1, k) * .35, 0, .5, .8, .15, .04);
        }
      }
    }
  }

  update(dt, cam) {
    if (this._warm && dt > 0) { for (const o of this._warm) o.visible = false; this._warm = null; }
    this.time += dt;
    if (cam) this.camPos.copy(cam.position);
    this.add.update(dt, this.wind, this.time); this.smoke.update(dt, this.wind, this.time);
    this.sparks.update(dt, this.world);
    const h = window.innerHeight; this.add.mat.uniforms.uScale.value = this.smoke.mat.uniforms.uScale.value = h * .9;
    this.add.mat.uniforms.uTime.value = this.smoke.mat.uniforms.uTime.value = this.time;
    if (dt > 0) this._emitters(dt);
    for (const L of this.lights) if (L.t > 0) { L.t -= dt; L.l.intensity = L.i0 * Math.max(0, L.t / L.max) ** 1.5; if (L.t <= 0) { L.l.intensity = 0; L.prio = 0; } }
    for (const T of this.tracers) if (T.t > 0) { T.t -= dt; T.m.material.opacity = Math.max(0, T.t / T.max); if (T.t <= 0) T.m.visible = false; }
    for (const B of this.bullets) if (B.on) {
      B.s += B.sp * dt;
      const head = Math.min(B.L, B.s), tail = Math.max(0, B.s - B.len);
      if (tail >= B.L || head - tail < .05) { B.on = false; B.m.visible = false; continue; }
      B.m.position.copy(B.a).addScaledVector(B.d, tail); _v.copy(B.m.position).add(B.d); B.m.lookAt(_v);
      B.m.scale.set(B.w, B.w, head - tail); B.m.visible = true;
    }
    for (const F of this.flashes) if (F.t > 0) { F.t -= dt; if (F.t <= 0) F.g.visible = false; else { const k = F.t / F.max; F.sp.material.opacity = k; F.fm.opacity = k; } }
    for (const Rg of this.rings) if (Rg.m.visible) { Rg.t += dt; const k = Rg.t / Rg.dur; const s = Rg.r * (.15 + (1 - (1 - k) * (1 - k)) * 1.1); Rg.m.scale.set(s, s, s); Rg.m.material.opacity = Math.max(0, Rg.op * (1 - k)); if (k >= 1) Rg.m.visible = false; }
    for (const m of this.decals) if (m.visible) { m.userData.t += dt; const left = m.userData.life - m.userData.t; if (left < 5) { m.material.opacity = Math.max(0, left / 5) * .92; if (left <= 0) m.visible = false; } }
    const W = this.world;
    let dirty = false;
    for (let i = 0; i < this.NC; i++) {
      const c = this.chunks[i]; if (c.t <= 0) continue;
      c.t -= dt; dirty = true;
      c.v.y -= 22 * dt; c.p.addScaledVector(c.v, dt);
      const gy = W.support(c.p.x, c.p.z, c.p.y + .3, .05);
      const hs = c.s.y / 2;
      if (c.p.y < gy + hs) { c.p.y = gy + hs; c.v.y *= -.3; c.v.x *= .55; c.v.z *= .55; c.w.multiplyScalar(.5); c.smoke = 0; }
      if (c.smoke > 0 && Math.random() < .5) { c.smoke -= dt; this.smoke.emit(c.p.x, c.p.y, c.p.z, 0, .4, 0, R(1, 1.8), .12, .6, .1, .095, .09, .35, -.3, .8, .2, .2, .2); }
      c.r.x += c.w.x * dt; c.r.y += c.w.y * dt; c.r.z += c.w.z * dt;
      const k = c.t < .5 ? c.t * 2 : 1;
      this._q.setFromEuler(c.r); this._s.copy(c.s).multiplyScalar(c.t <= 0 ? 0 : k);
      this._m.compose(c.p, this._q, this._s); this.chunkMesh.setMatrixAt(i, this._m);
    }
    if (dirty) this.chunkMesh.instanceMatrix.needsUpdate = true;
    // casings: tumble, bounce, tinkle, settle, then shrink away
    let sd = false;
    for (let i = 0; i < this.NS; i++) {
      const S = this.shells[i]; if (S.t <= 0) continue;
      S.t -= dt; sd = true;
      if (S.b < 6) {
        S.v.y -= 22 * dt; S.p.addScaledVector(S.v, dt);
        _q2.setFromEuler(_e.set(S.w.x * dt, S.w.y * dt, S.w.z * dt)); S.q.multiply(_q2);
        const gy = W.support(S.p.x, S.p.z, S.p.y + .2, .02) + S.s.x;
        if (S.p.y < gy) {
          S.p.y = gy; const sp = -S.v.y;
          if (sp > 1.2 && S.b < 2 && this.onShell) this.onShell(S.p, S.kind, Math.min(1, sp / 5));
          S.v.y = sp * .38; S.v.x *= .6; S.v.z *= .6; S.w.multiplyScalar(.55); S.b++;
          if (sp < 1) { S.b = 6; _v.set(0, 0, 1).applyQuaternion(S.q); _v.y = 0; if (_v.lengthSq() < .01) _v.set(1, 0, 0); S.q.setFromUnitVectors(_Z, _v.normalize()); }   // lie on its side
        }
      }
      const k = S.t < .4 ? S.t / .4 : 1;
      this._s.copy(S.s).multiplyScalar(S.t <= 0 ? 0 : k);
      this._m.compose(S.p, S.q, this._s); this.shellMesh.setMatrixAt(i, this._m);
    }
    if (sd) this.shellMesh.instanceMatrix.needsUpdate = true;
    // loose avatar parts
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const p = this.loose[i]; p.t += dt;
      p.v.y -= 22 * dt; p.obj.position.addScaledVector(p.v, dt);
      const gy = W.support(p.obj.position.x, p.obj.position.z, p.obj.position.y + .3, .1) + .12;
      if (p.obj.position.y < gy) { p.obj.position.y = gy; p.v.y *= -.25; p.v.x *= .7; p.v.z *= .7; p.w.multiplyScalar(.7); }
      p.obj.rotation.x += p.w.x * dt; p.obj.rotation.y += p.w.y * dt; p.obj.rotation.z += p.w.z * dt;
      if (p.t > 4) { const s = Math.max(0, 1 - (p.t - 4) * 2); p.obj.scale.setScalar(s); }
      if (p.t > 4.5) { this.scene.remove(p.obj); this.loose.splice(i, 1); }
    }
    if (this.weather && cam) {
      const w = this.weather, P = w.pos, t = performance.now() / 1000;
      for (let i = 0; i < w.n; i++) {
        P[i * 3 + 1] -= w.fall * dt * (.7 + (i % 5) * .12);
        P[i * 3] += Math.sin(t * .8 + w.ph[i]) * dt * (w.kind === 'snow' ? .4 : 1.2);
        P[i * 3 + 2] += Math.cos(t * .6 + w.ph[i]) * dt * .4;
        let dx = P[i * 3] - cam.position.x, dz = P[i * 3 + 2] - cam.position.z;
        if (dx > 30) P[i * 3] -= 60; else if (dx < -30) P[i * 3] += 60;
        if (dz > 30) P[i * 3 + 2] -= 60; else if (dz < -30) P[i * 3 + 2] += 60;
        if (P[i * 3 + 1] < cam.position.y - 12) P[i * 3 + 1] += 30;
      }
      w.pts.geometry.attributes.position.needsUpdate = true;
    }
    // recoil spring: snaps up fast, settles back smoothly
    const r = this.rk, kr = Math.exp(-dt * r.rec);
    r.tp *= kr; r.ty *= kr;
    const f = Math.min(1, dt * 32); r.p += (r.tp - r.p) * f; r.y += (r.ty - r.y) * f;
    r.fov *= Math.exp(-dt * 10); r.back *= Math.exp(-dt * 12);
    this.shake = Math.max(0, this.shake * Math.exp(-dt * 2.2) - dt * .5);
  }
}
