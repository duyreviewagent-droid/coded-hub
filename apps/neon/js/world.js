// Everything you see: the arena (every object outlined in neon tubes), the players, the dark and the flash.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAPS, NEON } from './maps.js';

const Q = new URLSearchParams(location.search);
const LQ = Q.has('lq') || matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 500;

export let renderer, scene, camera, composer, bloom;
let ambient, hemi, glow, mapGroup = null, lamps = [], neonMats = [], floorMat = null, signMats = [], screenMats = [];
export const figures = new Map();
const ghosts = [];
export const view = { level: 0, flicker: 0, dim: 0.11, mapId: -1 };

export function initWorld(canvas) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !LQ, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, LQ ? 1 : 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#020206');
  scene.fog = new THREE.FogExp2('#020206', 0.05);
  camera = new THREE.PerspectiveCamera(74, 1, 0.05, 160);
  scene.add(camera);
  ambient = new THREE.AmbientLight('#8a7bff', 0.0); scene.add(ambient);
  hemi = new THREE.HemisphereLight('#c9a8ff', '#1a0a2a', 0); scene.add(hemi);
  // your own faint glow: just enough to see a metre or three around you
  glow = new THREE.PointLight('#9fd8ff', 3.2, 6.5, 1.8); glow.position.set(0, 0.1, 0); camera.add(glow);
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.8, 0.45, 0.7);
  if (!LQ) composer.addPass(bloom);
  composer.addPass(new OutputPass());
  for (const c of NEON) neonMats.push(new THREE.MeshStandardMaterial({ color: '#111', emissive: c, emissiveIntensity: 0.1, roughness: 0.4 }));
  resize();
  addEventListener('resize', resize);
}
export function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); composer.setSize(w, h);
  camera.aspect = w / h; camera.fov = w / h < 1.2 ? 84 : 74; camera.updateProjectionMatrix();
}

// ---------------------------------------------------------------- textures drawn on a canvas
function gridTex(m) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.globalAlpha = 0.9; g.strokeRect(0, 0, 256, 256);
  g.globalAlpha = 0.25; g.lineWidth = 1.5; g.beginPath(); g.moveTo(128, 0); g.lineTo(128, 256); g.moveTo(0, 128); g.lineTo(256, 128); g.stroke();
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(m.W / 4, m.D / 4); t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function concreteTex(seed, base = 22) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = `rgb(${base},${base},${base + 6})`; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) { const v = base - 8 + r() * 18; g.fillStyle = `rgba(${v},${v},${v + 6},0.6)`; g.fillRect(r() * 128, r() * 128, 1 + r() * 3, 1 + r() * 3); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
function textTex(text, color) {
  const c = document.createElement('canvas'); const g = c.getContext('2d');
  g.font = 'bold 120px "Arial Black", Impact, sans-serif'; const w = Math.ceil(g.measureText(text).width) + 60;
  c.width = w; c.height = 170;
  g.font = 'bold 120px "Arial Black", Impact, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
  g.lineWidth = 7; g.strokeStyle = '#fff'; g.strokeText(text, w / 2, 88);
  g.globalAlpha = 0.35; g.fillStyle = color; g.fillText(text, w / 2, 88);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return { t, aspect: w / 170 };
}

// ---------------------------------------------------------------- the arena
const MAT = {};
function mats() {
  if (MAT.wall) return MAT;
  MAT.wall = new THREE.MeshStandardMaterial({ color: '#2a2a36', map: concreteTex(7, 40), roughness: 0.92 });
  MAT.dark = new THREE.MeshStandardMaterial({ color: '#23222c', roughness: 0.7, metalness: 0.2 });
  MAT.metal = new THREE.MeshStandardMaterial({ color: '#3a3d48', roughness: 0.45, metalness: 0.6 });
  MAT.wood = new THREE.MeshStandardMaterial({ color: '#4a3424', roughness: 0.85 });
  MAT.cab = new THREE.MeshStandardMaterial({ color: '#1b1430', roughness: 0.5, metalness: 0.15 });
  MAT.felt = new THREE.MeshStandardMaterial({ color: '#0f3a33', roughness: 0.95 });
  MAT.glass = new THREE.MeshStandardMaterial({ color: '#6fd3ff', transparent: true, opacity: 0.18, roughness: 0.1, metalness: 0.3, depthWrite: false });
  return MAT;
}
const KIND = { wall: 'wall', iwall: 'wall', bldg: 'wall', cab: 'cab', claw: 'cab', table: 'felt', counter: 'dark', shelf: 'metal', rack: 'metal', booth: 'dark',
  stage: 'dark', pillar: 'wall', crate: 'wood', locker: 'metal', fridge: 'metal', dumpster: 'metal', van: 'metal', truck: 'metal', pallet: 'wood',
  container: 'metal', desk: 'wood', forklift: 'metal', dock: 'wall' };

export function buildMap(id) {
  clearMap();
  const m = MAPS[id], M = mats();
  view.mapId = id;
  mapGroup = new THREE.Group(); scene.add(mapGroup);
  const byMat = {}, byNeon = NEON.map(() => []), screens = NEON.map(() => []);
  const addBox = (mat, w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); (byMat[mat] ||= []).push(g); };
  const tube = (c, w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); byNeon[c].push(g); };
  const T = 0.055;
  for (const b of m.boxes) {
    const kind = KIND[b.kind] || 'dark', hx = b.w / 2, hz = b.d / 2, outer = b.kind === 'wall';
    if (b.kind === 'rack' || b.kind === 'shelf') {
      // open shelving: uprights + three shelves with stuff on them
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox('metal', 0.08, b.h, 0.08, b.x + sx * (hx - 0.04), b.h / 2, b.z + sz * (hz - 0.04));
      for (const y of [0.15, b.h * 0.38, b.h * 0.7, b.h - 0.05]) addBox('metal', b.w, 0.06, b.d, b.x, y, b.z);
      const seed = Math.abs(Math.floor(b.x * 7 + b.z * 13));
      for (let i = 0; i < Math.floor(b.w / 0.7); i++) for (const y of [0.18, b.h * 0.38 + 0.03, b.h * 0.7 + 0.03]) {
        const k = (seed + i * 31 + Math.floor(y * 10)) % 7; if (k === 0) continue;
        const bw = 0.45 + (k % 3) * 0.1, bh = 0.3 + (k % 4) * 0.12;
        addBox('wood', bw, bh, b.d * 0.8, b.x - hx + 0.4 + i * 0.7, y + bh / 2 + 0.03, b.z);
      }
      // the back panel stops you seeing straight through the middle
      addBox('dark', b.w - 0.1, b.h * 0.9, 0.04, b.x, b.h * 0.47, b.z);
    } else addBox(kind, b.w, b.h, b.d, b.x, b.h / 2, b.z);
    // neon: outline the top edges (the inner side only for outer walls)
    const y = b.h - 0.02, c = b.c % NEON.length;
    if (outer) {
      const inward = b.w > b.d ? (b.z < 0 ? 1 : -1) : (b.x < 0 ? 1 : -1);
      for (const yy of [b.h - 0.35, 0.12]) {
        if (b.w > b.d) tube(c, b.w, T, T, b.x, yy, b.z + inward * (hz + T / 2)); else tube(c, T, T, b.d, b.x + inward * (hx + T / 2), yy, b.z);
      }
      continue;
    }
    tube(c, b.w + T, T, T, b.x, y, b.z - hz); tube(c, b.w + T, T, T, b.x, y, b.z + hz);
    tube(c, T, T, b.d + T, b.x - hx, y, b.z); tube(c, T, T, b.d + T, b.x + hx, y, b.z);
    if (b.h > 1.5 && b.kind !== 'iwall') for (const sx of [-1, 1]) for (const sz of [-1, 1]) tube(c, T, b.h, T, b.x + sx * hx, b.h / 2, b.z + sz * hz);
    if (b.kind === 'iwall' || b.kind === 'bldg') { if (b.w > b.d) { tube(c, b.w, T, T, b.x, 0.12, b.z - hz - T / 2); tube(c, b.w, T, T, b.x, 0.12, b.z + hz + T / 2); } else { tube(c, T, T, b.d, b.x - hx - T / 2, 0.12, b.z); tube(c, T, T, b.d, b.x + hx + T / 2, 0.12, b.z); } }
    if (b.kind === 'cab') {
      // a glowing screen on the cabinet's front, facing away from its back-to-back partner
      const f = b.z - Math.round(b.z) < 0 ? -1 : 1;
      const fz = b.z + f * (hz + 0.012);
      const g = new THREE.PlaneGeometry(b.w * 0.72, 0.55); if (f < 0) g.rotateY(Math.PI); g.translate(b.x, 1.35, fz); screens[(c + 2) % NEON.length].push(g);
      const g2 = new THREE.PlaneGeometry(b.w * 0.8, 0.18); if (f < 0) g2.rotateY(Math.PI); g2.translate(b.x, 1.8, fz); screens[c].push(g2);
    }
    if (b.kind === 'claw') addBox('glass', b.w * 0.9, b.h * 0.45, b.d * 0.9, b.x, b.h * 0.72, b.z);
    if (b.kind === 'van' || b.kind === 'truck') for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const g = new THREE.CylinderGeometry(0.42, 0.42, 0.3, 14); g.rotateX(Math.PI / 2); g.translate(b.x + sx * (hx - 0.9), 0.42, b.z + sz * (hz + 0.02)); (byMat.dark ||= []).push(g); }
  }
  for (const [k, gs] of Object.entries(byMat)) if (gs.length) { const mesh = new THREE.Mesh(mergeGeometries(gs), M[k]); mapGroup.add(mesh); }
  byNeon.forEach((gs, i) => { if (gs.length) mapGroup.add(new THREE.Mesh(mergeGeometries(gs), neonMats[i])); });
  screenMats = [];
  screens.forEach((gs, i) => { if (!gs.length) return; const mt = new THREE.MeshStandardMaterial({ color: '#000', emissive: NEON[i], emissiveIntensity: 0.3, roughness: 0.3 }); screenMats.push(mt); mapGroup.add(new THREE.Mesh(mergeGeometries(gs), mt)); });
  // floor: a glowing grid that lights up with the flash
  const tex = gridTex(m);
  floorMat = new THREE.MeshStandardMaterial({ color: '#16141e', roughness: 0.38, metalness: 0.35, emissive: '#7a3cff', emissiveMap: tex, emissiveIntensity: 0.06 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(m.W + 2, m.D + 2), floorMat); floor.rotation.x = -Math.PI / 2; mapGroup.add(floor);
  if (id !== 1) { const ceil = new THREE.Mesh(new THREE.PlaneGeometry(m.W + 2, m.D + 2), new THREE.MeshStandardMaterial({ color: '#09080d', roughness: 1 })); ceil.rotation.x = Math.PI / 2; ceil.position.y = 4.2; mapGroup.add(ceil); }
  // signs
  signMats = [];
  for (const s of m.signs) {
    const { t, aspect } = textTex(s.text, NEON[s.c]);
    const mt = new THREE.MeshStandardMaterial({ color: '#000', emissive: NEON[s.c], emissiveMap: t, emissiveIntensity: 0.4, transparent: true, alphaMap: t, depthWrite: false });
    signMats.push(mt);
    const h = 0.55 * s.s, mesh = new THREE.Mesh(new THREE.PlaneGeometry(h * aspect, h), mt);
    mesh.position.set(s.x, s.y ?? 2.9, s.z); mesh.rotation.y = s.ry;
    mesh.translateZ(0.02); mapGroup.add(mesh);
  }
  // the flash lights
  lamps = m.lamps.map(([x, z, c]) => { const l = new THREE.PointLight(NEON[c], 0, 26, 1.4); l.position.set(x, 3.6, z); mapGroup.add(l); return l; });
  // rain in the alley
  if (id === 1 && !LQ) {
    const n = 1400, pos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) { const x = (Math.random() - 0.5) * m.W, z = (Math.random() - 0.5) * m.D, y = Math.random() * 8; pos.set([x, y, z, x + 0.02, y - 0.35, z], i * 6); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#7fb8ff', transparent: true, opacity: 0.25 }));
    rain.userData.rain = true; mapGroup.add(rain); view.rain = rain;
  } else view.rain = null;
  setLight(0, 0);
}
export function clearMap() {
  if (!mapGroup) return;
  scene.remove(mapGroup);
  mapGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && !neonMats.includes(o.material) && !Object.values(MAT).includes(o.material)) { o.material.emissiveMap?.dispose(); o.material.dispose(); } });
  mapGroup = null; lamps = [];
  for (const g of ghosts.splice(0)) scene.remove(g);
}

// level: 0 = dark, 1 = full flash. flicker: 0..1 warning buzz before a flash.
export function setLight(level, flicker, spectate = false) {
  view.level = level; view.flicker = flicker;
  const fl = flicker > 0 ? (Math.random() < 0.45 ? flicker * 0.9 : 0) : 0;
  const L = Math.max(level, fl * 0.35);
  ambient.intensity = 0.02 + L * 0.18 + (spectate ? 0.05 : 0);
  hemi.intensity = L * 0.7 + (spectate ? 0.25 : 0);
  for (const l of lamps) l.intensity = L * 22;
  const dim = view.dim;
  neonMats.forEach((mt, i) => { mt.emissiveIntensity = dim + L * 1.5 + (flicker > 0 && Math.random() < 0.3 ? flicker * 0.8 : 0); });
  for (const mt of screenMats) mt.emissiveIntensity = 0.05 + L * 1.2;
  for (const mt of signMats) mt.emissiveIntensity = 0.3 + L * 1.4;
  if (floorMat) floorMat.emissiveIntensity = 0.05 + L * 0.5;
  scene.fog.density = 0.05 - L * 0.04 - (spectate ? 0.015 : 0);
  bloom.strength = 0.8 - L * 0.25;
}
export function setGlow(intensity, color) { glow.intensity = intensity; if (color) glow.color.set(color); }

// ---------------------------------------------------------------- players
const capsule = new THREE.CapsuleGeometry(0.23, 0.46, 4, 14), headG = new THREE.SphereGeometry(0.19, 18, 14), visorG = new THREE.BoxGeometry(0.28, 0.085, 0.1);
const bandG = new THREE.TorusGeometry(0.235, 0.03, 6, 22), eyeG = new THREE.SphereGeometry(0.04, 8, 6), armG = new THREE.CapsuleGeometry(0.062, 0.46, 3, 8), legG = new THREE.CapsuleGeometry(0.085, 0.5, 3, 8);
const suit = new THREE.MeshStandardMaterial({ color: '#2a2a38', roughness: 0.55, metalness: 0.1 });
export class Figure {
  constructor(id, color) {
    this.id = id; this.color = color;
    this.g = new THREE.Group();
    this.body = new THREE.Group(); this.g.add(this.body);
    this.torso = new THREE.Mesh(capsule, suit); this.torso.position.y = 1.1; this.body.add(this.torso);
    this.bandMat = new THREE.MeshStandardMaterial({ color: '#000', emissive: color, emissiveIntensity: 0 });
    const band = new THREE.Mesh(bandG, this.bandMat); band.rotation.x = Math.PI / 2; band.position.y = 0.96; this.body.add(band);
    const band2 = new THREE.Mesh(bandG, this.bandMat); band2.rotation.x = Math.PI / 2; band2.position.y = 1.36; band2.scale.setScalar(0.94); this.body.add(band2);
    this.head = new THREE.Group(); this.head.position.y = 1.68; this.body.add(this.head);
    this.head.add(new THREE.Mesh(headG, suit));
    this.visorMat = new THREE.MeshStandardMaterial({ color: '#05050a', emissive: color, emissiveIntensity: 0, roughness: 0.2, metalness: 0.5 });
    const visor = new THREE.Mesh(visorG, this.visorMat); visor.position.set(0, 0.02, -0.14); this.head.add(visor);
    // seekers have two red eyes that you can always see in the dark
    this.eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff1030').multiplyScalar(4) });
    this.eyes = new THREE.Group(); for (const sx of [-0.075, 0.075]) { const e = new THREE.Mesh(eyeG, this.eyeMat); e.position.set(sx, 0.025, -0.19); this.eyes.add(e); }
    this.head.add(this.eyes);
    this.arms = [-1, 1].map(s => { const piv = new THREE.Group(); piv.position.set(s * 0.29, 1.46, 0); piv.rotation.z = s * 0.1; const a = new THREE.Mesh(armG, suit); a.position.y = -0.29; piv.add(a); this.body.add(piv); return piv; });
    this.legs = [-1, 1].map(s => { const piv = new THREE.Group(); piv.position.set(s * 0.11, 0.72, 0); const l = new THREE.Mesh(legG, suit); l.position.y = -0.36; piv.add(l); this.body.add(piv); return piv; });
    this.light = null; this.phase = 0; this.crouchK = 0;
    scene.add(this.g);
    this.setRole(0);
  }
  setRole(r) {
    this.role = r;
    this.eyes.visible = r === 1;
    this.g.visible = r !== 2;
    if (r === 1 && !this.light) { this.light = new THREE.PointLight('#ff2040', 0.9, 2.4, 2); this.light.position.set(0, 1.62, -0.4); this.g.add(this.light); }
    if (this.light) this.light.visible = r === 1;
  }
  update(dt, s, level) {
    this.g.position.x = s.x; this.g.position.z = s.z;
    this.g.rotation.y = s.yaw;
    this.crouchK += ((s.crouch ? 1 : 0) - this.crouchK) * Math.min(1, dt * 10);
    this.body.scale.y = 1 - this.crouchK * 0.42; this.body.position.y = 0;
    const sp = s.speed || 0;
    this.phase += dt * (3 + sp * 1.7) * (sp > 0.3 ? 1 : 0);
    const sw = Math.sin(this.phase) * Math.min(1, sp / 4) * 0.7;
    this.legs[0].rotation.x = sw; this.legs[1].rotation.x = -sw;
    this.arms[0].rotation.x = -sw * 0.8; this.arms[1].rotation.x = sw * 0.8;
    this.head.rotation.x = -(s.pitch || 0) * 0.6;
    const lit = this.role === 1 ? 0.6 + level * 2 : level * 2.6;
    this.bandMat.emissiveIntensity = lit; this.visorMat.emissiveIntensity = this.role === 1 ? 0.3 : level * 3;
  }
  dispose() { scene.remove(this.g); this.bandMat.dispose(); this.visorMat.dispose(); this.eyeMat.dispose(); }
}

// after a flash, the seeker keeps a fading neon afterimage of where hiders were
const ghostG = new THREE.CapsuleGeometry(0.3, 0.9, 3, 10);
export function ghost(x, z, crouch, color) {
  const mt = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  const g = new THREE.Mesh(ghostG, mt); g.position.set(x, crouch ? 0.6 : 0.95, z); g.scale.y = crouch ? 0.6 : 1;
  g.userData.life = 2.6; scene.add(g); ghosts.push(g);
}
export function tickGhosts(dt) {
  for (let i = ghosts.length - 1; i >= 0; i--) {
    const g = ghosts[i]; g.userData.life -= dt;
    g.material.opacity = Math.max(0, g.userData.life / 2.6) * 0.55 * (0.8 + Math.random() * 0.2);
    if (g.userData.life <= 0) { scene.remove(g); g.material.dispose(); ghosts.splice(i, 1); }
  }
}
export function tickRain(dt) { const r = view.rain; if (!r) return; r.position.y -= dt * 14; if (r.position.y < -4) r.position.y += 4; }
const _v = new THREE.Vector3();
export function inView(x, y, z) { _v.set(x, y, z).project(camera); return _v.z < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05; }
export function draw() { composer.render(); }
