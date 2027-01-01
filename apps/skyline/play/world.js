// Everything you see: the city, roof clutter, coins, gadgets, parts you build, and the runners.
import * as THREE from "three";
import { mergeGeometries } from "./vendor/BufferGeometryUtils.js";
import { KIND, KINDS, POWERS, G, POLE_H, RNG, V, add, sub, mul, norm } from "./sim.js";

const T3 = (p) => new THREE.Vector3(p.x, p.y, p.z);
export const PLAYER_TINTS = [0xd94033, 0x338ce6, 0x40b359, 0xe6a626, 0x9966e6, 0xe666a6, 0x33c7c7, 0xb3b3b3];

// ---------------------------------------------------------------- textures drawn on canvases
function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function grain(g, w, h, a, seed = 1) {
  const r = new RNG(seed);
  for (let i = 0; i < w * h / 6; i++) {
    const k = r.f();
    g.fillStyle = k > 0.5 ? `rgba(255,255,255,${a * r.f()})` : `rgba(0,0,0,${a * r.f()})`;
    g.fillRect(r.f() * w, r.f() * h, 1 + r.f() * 2, 1 + r.f() * 2);
  }
}
// one tile = 4 m wide, 3.5 m tall (one floor, two windows)
const FACADES = [
  { wall: "#9a4d3a", glass: ["#2b3a4a", "#3d5266", "#6e8aa3", "#c9a36b"], frame: "#e8e0d0", brick: true },
  { wall: "#b9ab92", glass: ["#26313d", "#3a4c5e", "#7c94ab", "#d6b27a"], frame: "#6b6458" },
  { wall: "#5d7a94", glass: ["#9fc0dc", "#7fa3c4", "#c7dcec", "#5a7d9c"], frame: "#3c4c5a", curtain: true },
  { wall: "#8c8c88", glass: ["#2a3038", "#405060", "#8ea0b0", "#e0c080"], frame: "#555", stone: true },
  { wall: "#3d4148", glass: ["#1d2a36", "#2f4558", "#6f8aa4", "#d9a85c"], frame: "#22262c" },
];
function facadeTex(style) {
  const f = FACADES[style % FACADES.length];
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = f.wall; g.fillRect(0, 0, w, h);
    const r = new RNG(77 + style);
    if (f.brick) { g.fillStyle = "rgba(0,0,0,0.12)"; for (let y = 0; y < h; y += 8) { g.fillRect(0, y, w, 1); for (let x = (y / 8) % 2 ? 0 : 12; x < w; x += 24) g.fillRect(x, y, 1, 8); } }
    if (f.stone) { g.fillStyle = "rgba(0,0,0,0.15)"; for (let y = 0; y < h; y += 32) g.fillRect(0, y, w, 2); }
    if (f.curtain) {
      for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) {
        const gr = g.createLinearGradient(0, y * 128, 0, y * 128 + 128);
        gr.addColorStop(0, f.glass[r.i(4)]); gr.addColorStop(1, f.glass[r.i(3)]);
        g.fillStyle = gr; g.fillRect(x * 128 + 3, y * 128 + 3, 122, 122);
      }
      g.fillStyle = f.frame; g.fillRect(0, 0, w, 3); g.fillRect(0, 126, w, 4); g.fillRect(0, 0, 3, h); g.fillRect(126, 0, 4, h);
    } else {
      g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(0, h - 22, w, 6);
      for (let x = 0; x < 2; x++) {
        const x0 = x * 128 + 26, y0 = 60, ww = 76, hh = 130;
        g.fillStyle = f.frame; g.fillRect(x0 - 5, y0 - 5, ww + 10, hh + 12);
        const gr = g.createLinearGradient(x0, y0, x0 + ww, y0 + hh);
        const lit = r.f() < 0.18;
        gr.addColorStop(0, lit ? f.glass[3] : f.glass[r.i(3)]); gr.addColorStop(1, f.glass[r.i(2)]);
        g.fillStyle = gr; g.fillRect(x0, y0, ww, hh);
        g.fillStyle = "rgba(255,255,255,0.18)"; g.fillRect(x0 + 4, y0 + 4, 10, hh - 8);
        g.fillStyle = f.frame; g.fillRect(x0 + ww / 2 - 2, y0, 4, hh); g.fillRect(x0, y0 + hh * 0.45, ww, 4);
        if (r.f() < 0.5) { g.fillStyle = "rgba(240,230,210,0.85)"; g.fillRect(x0, y0, ww, hh * (0.2 + r.f() * 0.4)); }
      }
    }
    grain(g, w, h, 0.08, style);
  });
}
const roofTex = () => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = "#77746e"; g.fillRect(0, 0, w, h);
  const r = new RNG(5);
  for (let i = 0; i < 4000; i++) { const k = 90 + r.i(60); g.fillStyle = `rgb(${k},${k - 2},${k - 6})`; g.fillRect(r.f() * w, r.f() * h, 2, 2); }
  g.fillStyle = "rgba(0,0,0,0.18)"; for (let k = 0; k < 4; k++) { g.fillRect(k * 64, 0, 2, h); g.fillRect(0, k * 64, w, 2); }
});
const asphaltTex = () => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = "#3d3b38"; g.fillRect(0, 0, w, h); grain(g, w, h, 0.25, 3);
});
const concreteTex = () => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = "#a4a199"; g.fillRect(0, 0, w, h); grain(g, w, h, 0.18, 4);
  g.fillStyle = "rgba(0,0,0,0.22)"; for (let k = 0; k < 4; k++) { g.fillRect(k * 64, 0, 2, h); g.fillRect(0, k * 64, w, 2); }
});
const crateTex = () => canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = "#a0703c"; g.fillRect(0, 0, w, h);
  g.fillStyle = "rgba(0,0,0,0.25)"; for (let y = 0; y < h; y += 21) g.fillRect(0, y, w, 2);
  g.strokeStyle = "#6b4520"; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
  g.beginPath(); g.moveTo(8, 8); g.lineTo(w - 8, h - 8); g.stroke();
  g.fillStyle = "#2d7a2d"; g.font = "bold 34px sans-serif"; g.textAlign = "center"; g.fillText("$", w / 2 + 18, h / 2 - 8);
}, false);
const vendTex = () => canvasTex(128, 256, (g, w, h) => {
  g.fillStyle = "#c8202a"; g.fillRect(0, 0, w, h);
  g.fillStyle = "#fff"; g.font = "bold 20px sans-serif"; g.textAlign = "center"; g.fillText("POWER", w / 2, 34); g.fillText("SODA", w / 2, 58);
  g.fillStyle = "#1a2a3a"; g.fillRect(14, 72, 70, 120);
  const cols = ["#4f4", "#48f", "#b8f", "#f45", "#f80"];
  for (let i = 0; i < 12; i++) { g.fillStyle = cols[i % 5]; g.fillRect(20 + (i % 3) * 22, 80 + Math.floor(i / 3) * 28, 14, 22); }
  g.fillStyle = "#222"; g.fillRect(92, 90, 22, 40); g.fillStyle = "#3f3"; g.fillRect(96, 96, 14, 8);
  g.fillStyle = "#111"; g.fillRect(20, 206, 88, 30);
}, false);
function labelTex(text, sub, bg, fg, w = 512, h = 160) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = fg; g.textAlign = "center"; g.font = "bold 64px 'Arial Narrow', Arial, sans-serif"; g.fillText(text, w / 2, sub ? 80 : 104);
    if (sub) { g.font = "bold 40px 'Arial Narrow', Arial, sans-serif"; g.fillText(sub, w / 2, 132); }
  }, false);
}
export function nameSprite(name, color) {
  const tex = canvasTex(512, 96, (g, w, h) => {
    g.font = "bold 48px -apple-system, Arial, sans-serif";
    const tw = Math.min(g.measureText(name).width + 50, w);
    g.fillStyle = "rgba(10,16,28,0.75)"; g.beginPath(); g.roundRect((w - tw) / 2, 10, tw, 76, 30); g.fill();
    g.fillStyle = "#" + color.toString(16).padStart(6, "0"); g.beginPath(); g.arc((w - tw) / 2 + 26, 48, 9, 0, 7); g.fill();
    g.fillStyle = "#fff"; g.textAlign = "center"; g.fillText(name, w / 2 + 10, 64);
  }, false);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(2.4, 0.45, 1); s.renderOrder = 10;
  return s;
}

/// Box geometry whose UVs are in "facade tiles" so windows keep their size on any building.
function tiledBox(w, h, d, tw = 4, th = 3.5) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    const [fw, fh] = faces[f];
    const top = f === 2 || f === 3;
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, uv.getX(i) * fw / (top ? 8 : tw), uv.getY(i) * fh / (top ? 8 : th));
    }
  }
  return g;
}
function place(geo, x, y, z, ry = 0) {
  const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
  return geo.clone().applyMatrix4(m);
}

// ---------------------------------------------------------------- the world
export class World {
  constructor(renderer, sim) {
    this.renderer = renderer;
    this.sim = sim;
    const scene = (this.scene = new THREE.Scene());
    this.skyColor = new THREE.Color(0xf2c48f);
    scene.fog = new THREE.Fog(0xe9c39a, 160, 950);
    // sky dome
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x3b6fb0) }, mid: { value: new THREE.Color(0xf0b77e) }, bot: { value: new THREE.Color(0xe9c39a) }, sun: { value: new THREE.Vector3(-0.55, 0.32, 0.77).normalize() } },
      vertexShader: "varying vec3 vd; void main(){ vd = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: "uniform vec3 top, mid, bot, sun; varying vec3 vd; void main(){ float h = vd.y; vec3 c = h > 0.0 ? mix(mid, top, pow(clamp(h*1.6,0.0,1.0), 0.7)) : bot; float s = max(dot(vd, sun), 0.0); c += vec3(1.0,0.75,0.45) * (pow(s, 600.0) * 2.0 + pow(s, 12.0) * 0.35); gl_FragColor = vec4(c, 1.0); }",
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), skyMat);
    this.sky.renderOrder = -1; scene.add(this.sky);
    this.skyMat = skyMat;
    // reflections on glass and metal come from the same sky
    try {
      const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene();
      es.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMat));
      scene.environment = pm.fromScene(es, 0.03).texture;
      scene.environmentIntensity = 0.28;
    } catch (e) { console.warn("no environment map", e); }
    // light: low golden sun
    this.sunDir = new THREE.Vector3(-0.55, 0.45, 0.7).normalize();
    this.hemi = new THREE.HemisphereLight(0xbcd3f0, 0x6b5a48, 0.95); scene.add(this.hemi);
    const sun = (this.sun = new THREE.DirectionalLight(0xffd2a0, 2.6));
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 10; sc.far = 400;
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04;
    scene.add(sun); scene.add(sun.target);

    this.real = new THREE.Group(); scene.add(this.real);      // hidden in blueprint mode
    this.bp = new THREE.Group(); this.bp.visible = false; scene.add(this.bp);
    this.dyn = new THREE.Group(); scene.add(this.dyn);         // shown in both
    this.buildCity();
    this.buildProps();
    this.buildItems();
    this.buildBlueprintLayer();
    this.partNodes = new Map();
    this.ghostRoot = new THREE.Group(); scene.add(this.ghostRoot);
    this.fx = new Particles(scene);
  }

  setNight(on) {
    const u = this.skyMat.uniforms;
    if (on) {
      u.top.value.set(0x050914); u.mid.value.set(0x1b2238); u.bot.value.set(0x10141f);
      this.scene.fog.color.set(0x141a28); this.hemi.intensity = 0.35; this.sun.intensity = 0.35; this.sun.color.set(0x9fb4ff);
    } else {
      u.top.value.set(0x3b6fb0); u.mid.value.set(0xf0b77e); u.bot.value.set(0xe9c39a);
      this.scene.fog.color.set(0xe9c39a); this.hemi.intensity = 0.95; this.sun.intensity = 2.6; this.sun.color.set(0xffd2a0);
    }
  }
  setFog(on) { this.scene.fog.near = on ? 6 : 160; this.scene.fog.far = on ? 70 : 950; }

  buildCity() {
    const s = this.sim, L = s.level;
    const roofMat = new THREE.MeshStandardMaterial({ map: roofTex(), roughness: 0.95 });
    this.facadeMats = FACADES.map((_, i) => new THREE.MeshStandardMaterial({ map: facadeTex(i), roughness: 0.75, metalness: i === 2 ? 0.35 : 0.05 }));
    const groups = FACADES.map(() => []);
    for (const b of s.boxes) {
      const g = tiledBox(b.w, b.top, b.d);
      g.translate((b.minX + b.maxX) / 2, b.top / 2, (b.minZ + b.maxZ) / 2);
      groups[b.style % FACADES.length].push(g);
      // a little parapet lip so roofs read as roofs (visual only, 0.25 m)
      const lip = 0.25, t = 0.2;
      for (const [w, d, x, z] of [[b.w, t, (b.minX + b.maxX) / 2, b.minZ + t / 2], [b.w, t, (b.minX + b.maxX) / 2, b.maxZ - t / 2], [t, b.d, b.minX + t / 2, (b.minZ + b.maxZ) / 2], [t, b.d, b.maxX - t / 2, (b.minZ + b.maxZ) / 2]]) {
        const lg = new THREE.BoxGeometry(w, lip, d); lg.translate(x, b.top + lip / 2 - 0.12, z);
        groups[b.style % FACADES.length].push(lg);
      }
    }
    groups.forEach((list, i) => {
      if (!list.length) return;
      const geo = mergeGeometries(list.map((g) => g.toNonIndexed ? g.toNonIndexed() : g), true);
      // material groups: tiledBox has 6 groups (roof = 2,3); lips have 6 too — map roofs to the gravel material
      const m = new THREE.Mesh(geo, [this.facadeMats[i]]);
      geo.clearGroups();
      let start = 0;
      const pos = geo.attributes.position, nrm = geo.attributes.normal;
      // split by normal: upward faces get the roof material
      const idx = [];
      for (let v = 0; v < pos.count; v += 3) idx.push(nrm.getY(v) > 0.9 ? 1 : 0);
      // rebuild as two meshes (faces up vs walls) for a clean material split
      const pick = (want) => {
        const out = new THREE.BufferGeometry();
        for (const name of ["position", "normal", "uv"]) {
          const a = geo.attributes[name], n = a.itemSize, arr = [];
          for (let t = 0; t < idx.length; t++) if (idx[t] === want) for (let k = 0; k < 3; k++) for (let c = 0; c < n; c++) arr.push(a.array[(t * 3 + k) * n + c]);
          out.setAttribute(name, new THREE.Float32BufferAttribute(arr, n));
        }
        return out;
      };
      void start; void m;
      const walls = new THREE.Mesh(pick(0), this.facadeMats[i]); walls.castShadow = walls.receiveShadow = true;
      const roofs = new THREE.Mesh(pick(1), roofMat); roofs.receiveShadow = true; roofs.castShadow = true;
      this.real.add(walls, roofs);
    });
    // ground: asphalt everywhere, sidewalks around each block, lane markings
    const asphalt = asphaltTex(); asphalt.repeat.set(200, 200);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.95 }));
    ground.material.envMapIntensity = 0.15;
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; this.real.add(ground);
    const walkGeo = [];
    for (const bl of L.blocks) { const g = tiledBox(bl.w + 6, 0.18, bl.d + 6, 4, 4); g.translate(bl.x + bl.w / 2, 0.09, bl.z + bl.d / 2); walkGeo.push(g.toNonIndexed()); }
    const walk = new THREE.Mesh(mergeGeometries(walkGeo), new THREE.MeshStandardMaterial({ map: concreteTex(), roughness: 0.9, envMapIntensity: 0.3 }));
    walk.receiveShadow = true; this.real.add(walk);
    const lines = [];
    const mx = L.mapMax;
    for (let i = 0; i <= 5; i++) {
      const x = i * 70 - 7;
      for (let z = -60; z < mx.z + 60; z += 6) { const g = new THREE.PlaneGeometry(0.15, 3); g.rotateX(-Math.PI / 2); g.translate(x, 0.02, z); lines.push(g); }
      const zz = i * 62 - 7;
      for (let x2 = -60; x2 < mx.x + 60; x2 += 6) { const g = new THREE.PlaneGeometry(3, 0.15); g.rotateX(-Math.PI / 2); g.translate(x2, 0.02, zz); lines.push(g); }
    }
    this.real.add(new THREE.Mesh(mergeGeometries(lines), new THREE.MeshBasicMaterial({ color: 0xe0c25a })));
    // a ring of buildings across the outer streets, so every street has two sides (out of reach: the road is in the way)
    const r = new RNG(99), fill = FACADES.map(() => []);
    const sideWalks = []; this.ringBoxes = [];
    const addRing = (x0, z0, x1, z1) => {
      // fill the strip with buildings 10–18 m wide
      const alongX = x1 - x0 > z1 - z0;
      let t = alongX ? x0 : z0; const end = alongX ? x1 : z1;
      while (t < end - 4) {
        const w = Math.min(10 + r.f() * 8, end - t), h = 22 + r.f() * 50;
        const bx = alongX ? t : x0, bz = alongX ? z0 : t, bw = alongX ? w - 1 : x1 - x0, bd = alongX ? z1 - z0 : w - 1;
        const style = r.i(5);
        const g = tiledBox(bw, h, bd); g.translate(bx + bw / 2, h / 2, bz + bd / 2); fill[style].push(g.toNonIndexed());
        this.ringBoxes.push({ minX: bx, maxX: bx + bw, minZ: bz, maxZ: bz + bd, top: h, style, w: bw, d: bd });
        t += w;
      }
      const sw = tiledBox(x1 - x0 + 6, 0.18, z1 - z0 + 6, 4, 4); sw.translate((x0 + x1) / 2, 0.09, (z0 + z1) / 2); sideWalks.push(sw.toNonIndexed());
    };
    addRing(-60, -36, mx.x + 60, -14);
    addRing(-60, mx.z + 14, mx.x + 60, mx.z + 36);
    addRing(-36, -11, -14, mx.z + 11);
    addRing(mx.x + 14, -11, mx.x + 36, mx.z + 11);
    this.real.add(new THREE.Mesh(mergeGeometries(sideWalks), walk.material));
    for (let k = 0; k < 260; k++) {
      const ang = r.f() * Math.PI * 2, rad = 260 + r.f() * 420;
      const x = mx.x / 2 + Math.cos(ang) * rad, z = mx.z / 2 + Math.sin(ang) * rad;
      const w = 14 + r.f() * 26, d = 14 + r.f() * 26, h = 20 + r.f() * 70 + (rad < 400 ? 20 : 0) + (r.f() < 0.1 ? 60 : 0);
      const g = tiledBox(w, h, d); g.translate(x, h / 2, z);
      fill[r.i(5)].push(g.toNonIndexed());
    }
    fill.forEach((list, i) => { if (list.length) this.real.add(new THREE.Mesh(mergeGeometries(list), this.facadeMats[i])); });
    // traffic: one car per sim car, so what you see is what can hit you
    this.cars = [];
    const carCols = [0xc0392b, 0xf1c40f, 0x2c3e50, 0xecf0f1, 0x2980b9, 0x16a085, 0x7f8c8d, 0x8e44ad, 0x1d1d1f];
    const glass = new THREE.MeshStandardMaterial({ color: 0x1d2633, roughness: 0.1, metalness: 0.6 });
    const tyre = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
    const rim = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.3, metalness: 0.9 });
    const head = new THREE.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0xfff0c0, emissiveIntensity: 0.9 });
    const tail = new THREE.MeshStandardMaterial({ color: 0xaa1010, emissive: 0xff2020, emissiveIntensity: 0.7 });
    const bodyG = new THREE.BoxGeometry(1.9, 0.62, 4.3), cabG = new THREE.BoxGeometry(1.7, 0.55, 2.2), wheelG = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 16);
    wheelG.rotateZ(Math.PI / 2);
    const hubG = new THREE.CylinderGeometry(0.2, 0.2, 0.28, 10); hubG.rotateZ(Math.PI / 2);
    for (let k = 0; k < s.cars.length; k++) {
      const car = new THREE.Group();
      const paint = new THREE.MeshStandardMaterial({ color: carCols[k % carCols.length], roughness: 0.35, metalness: 0.45 });
      const b = new THREE.Mesh(bodyG, paint); b.position.y = 0.66; b.castShadow = true;
      const c = new THREE.Mesh(cabG, glass); c.position.set(0, 1.24, -0.25); c.castShadow = true;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.06, 1.9), paint); roof.position.set(0, 1.54, -0.25);
      car.add(b, c, roof);
      car.userData.wheels = [];
      for (const [x, z] of [[-0.9, 1.35], [0.9, 1.35], [-0.9, -1.35], [0.9, -1.35]]) {
        const w = new THREE.Group(); w.position.set(x, 0.36, z);
        w.add(new THREE.Mesh(wheelG, tyre), new THREE.Mesh(hubG, rim));
        car.add(w); car.userData.wheels.push(w);
      }
      for (const x of [-0.65, 0.65]) {
        const h = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.05), head); h.position.set(x, 0.75, 2.16); car.add(h);
        const t = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.12, 0.05), tail); t.position.set(x, 0.8, -2.16); car.add(t);
      }
      const bump = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.18, 0.12), rim); bump.position.set(0, 0.42, 2.18); car.add(bump);
      const bump2 = bump.clone(); bump2.position.z = -2.18; car.add(bump2);
      this.cars.push(car); this.real.add(car);
    }
  }

  buildProps() {
    const s = this.sim;
    const metal = new THREE.MeshStandardMaterial({ color: 0xb9bbb8, roughness: 0.45, metalness: 0.6 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x3e3f42, roughness: 0.6, metalness: 0.4 });
    const conc = new THREE.MeshStandardMaterial({ color: 0x9c978d, roughness: 0.9 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x6d4a2c, roughness: 0.9 });
    const lists = { metal: [], dark: [], conc: [], wood: [] };
    const box = (list, w, h, d, x, y, z, rp) => {
      const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z);
      g.applyMatrix4(new THREE.Matrix4().makeRotationY(rp.rot * Math.PI / 2).setPosition(rp.p.x, rp.p.y, rp.p.z));
      list.push(g.toNonIndexed());
    };
    const cyl = (list, r0, r1, h, x, y, z, rp, seg = 10) => {
      const g = new THREE.CylinderGeometry(r0, r1, h, seg); g.translate(x, y, z);
      g.applyMatrix4(new THREE.Matrix4().makeRotationY(rp.rot * Math.PI / 2).setPosition(rp.p.x, rp.p.y, rp.p.z));
      list.push(g.toNonIndexed());
    };
    this.washerNodes = [];
    this.fans = [];
    for (const rp of s.roofProps) {
      switch (rp.kind) {
        case 0: box(lists.metal, 1.6, 1.05, 1.0, 0, 0.525, 0, rp); box(lists.dark, 1.2, 0.04, 0.02, 0, 0.6, 0.51, rp); break;
        case 2: for (let k = 0; k < rp.count; k++) { const x = (k - (rp.count - 1) / 2) * 0.6; cyl(lists.metal, 0.15, 0.15, 1.4, x, 0.7, 0, rp); cyl(lists.metal, 0.02, 0.3, 0.2, x, 1.5, 0, rp); } break;
        case 3: box(lists.metal, 3.0, 1.6, 1.8, 0, 0.8, 0, rp); cyl(lists.dark, 0.55, 0.55, 0.1, 0.6, 1.62, 0, rp, 16); break;
        case 4: cyl(lists.metal, 0.06, 0.06, 8, 0, 4, 0, rp, 6); break;
        case 5: {
          for (const [x, z] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) box(lists.wood, 0.2, 2.6, 0.2, x, 1.3, z, rp);
          cyl(lists.wood, 1.5, 1.5, 3.0, 0, 4.1, 0, rp, 16); cyl(lists.dark, 0.1, 1.65, 0.9, 0, 6.05, 0, rp, 16);
          break;
        }
        case 6: box(lists.conc, 3.0, 2.7, 2.6, 0, 1.35, 0, rp); box(lists.dark, 3.2, 0.12, 2.8, 0, 2.76, 0, rp); box(lists.dark, 1.0, 2.0, 0.05, 0, 1.0, 1.31, rp); break;
        case 7: this.washerNodes.push(this.makeWasher(rp)); break;
      }
    }
    for (const [k, mat] of [["metal", metal], ["dark", dark], ["conc", conc], ["wood", wood]]) {
      if (!lists[k].length) continue;
      const m = new THREE.Mesh(mergeGeometries(lists[k]), mat); m.castShadow = true; m.receiveShadow = true;
      this.real.add(m);
    }
  }

  makeWasher(rp) {
    const g = new THREE.Group();
    const white = new THREE.MeshStandardMaterial({ color: 0xeef0f2, roughness: 0.35, metalness: 0.1 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.3, 1.6), white); body.position.y = 1.15; body.castShadow = true; g.add(body);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.1, 10, 32), new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.8, roughness: 0.3 }));
    ring.position.set(0, 1.0, 0.82); g.add(ring);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.6, 32), new THREE.MeshStandardMaterial({ color: 0x223344, roughness: 0.1, metalness: 0.5, transparent: true, opacity: 0.85 }));
    glass.position.set(0, 1.0, 0.81); g.add(glass);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.35, 0.05), new THREE.MeshStandardMaterial({ color: 0xc8ccd0 })); panel.position.set(0, 2.0, 0.81); g.add(panel);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshBasicMaterial({ color: 0x334433 })); lamp.position.set(0.6, 2.0, 0.85); g.add(lamp);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.44), new THREE.MeshBasicMaterial({ map: labelTex("CHECKPOINT", null, "#103020", "#5f6", 512, 160), transparent: true }));
    sign.position.set(0, 2.75, 0); g.add(sign);
    g.position.set(rp.p.x, rp.p.y, rp.p.z);
    g.rotation.y = Math.atan2(rp.n.x, rp.n.z);
    g.userData = { lamp, sign, glass };
    this.real.add(g);
    return g;
  }
  updateWashers(checkpoint, t) {
    this.washerNodes.forEach((w, i) => {
      const on = i === checkpoint;
      w.userData.lamp.material.color.set(on ? 0x44ff77 : 0x334433);
      w.userData.sign.visible = true;
      w.userData.sign.rotation.y = t * 0.8;
    });
  }

  buildItems() {
    const s = this.sim, L = s.level;
    // coins
    const cg = new THREE.CylinderGeometry(0.28, 0.28, 0.06, 20); cg.rotateX(Math.PI / 2);
    const gold = new THREE.MeshStandardMaterial({ color: 0xffc83a, metalness: 0.85, roughness: 0.25, emissive: 0x6b4a00, emissiveIntensity: 0.45 });
    this.coins = new THREE.InstancedMesh(cg, gold, L.coins.length);
    this.coins.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.coins.frustumCulled = false;
    this.real.add(this.coins);
    this.coinScale = L.coins.map((c) => (c.value >= 50 ? 1.5 : c.value >= 25 ? 1.2 : 1));
    // power-ups
    this.powerNodes = L.powers.map((pw) => {
      const k = POWERS[pw.kind], col = new THREE.Color(...k.color);
      const g = new THREE.Group();
      const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.9, roughness: 0.3 }));
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.6, 14, 12, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
      pillar.position.y = 6;
      const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex(k.title, null, "rgba(0,0,0,0.55)", "#" + col.getHexString(), 512, 140), transparent: true, depthWrite: false }));
      tag.scale.set(1.7, 0.46, 1); tag.position.y = 0.85;
      g.add(orb, pillar, tag); g.position.set(pw.p.x, pw.p.y, pw.p.z);
      g.userData = { orb };
      this.real.add(g); return g;
    });
    // door pieces: glowing parts with a beam you can see across the city
    const pieceCols = [0x66e0ff, 0xffb347, 0xc58bff];
    this.pieceNodes = L.pieces.map((pc, i) => {
      const g = new THREE.Group(), col = pieceCols[i];
      const m = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.7, metalness: 0.6, roughness: 0.3 });
      let mesh;
      if (i === 0) { mesh = new THREE.Group(); for (const [w, h, x, y] of [[0.12, 2.0, -0.5, 1], [0.12, 2.0, 0.5, 1], [1.1, 0.12, 0, 2]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.12), m); b.position.set(x, y, 0); mesh.add(b); } mesh.scale.setScalar(0.6); }
      else if (i === 1) { mesh = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.6, 0.08), m); mesh.position.y = 0.9; mesh.scale.setScalar(0.75); }
      else { mesh = new THREE.Mesh(new THREE.TorusKnotGeometry(0.22, 0.07, 48, 8), m); mesh.position.y = 0.9; }
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 120, 12, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      beam.position.y = 60;
      g.add(mesh, beam); g.position.set(pc.p.x, pc.p.y, pc.p.z);
      g.userData = { mesh };
      this.real.add(g); return g;
    });
    // gadgets
    const padMat = new THREE.MeshStandardMaterial({ color: 0x2f7fe0, roughness: 0.5 });
    const padTop = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.8 });
    const crateMat = new THREE.MeshStandardMaterial({ map: crateTex(), roughness: 0.85 });
    const vendFront = new THREE.MeshStandardMaterial({ map: vendTex(), emissive: 0x330000, roughness: 0.4 });
    const vendSide = new THREE.MeshStandardMaterial({ color: 0xb01c24, roughness: 0.4 });
    this.gadgetNodes = L.gadgets.map((gd) => {
      const g = new THREE.Group();
      if (gd.kind === G.pad) {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.85, 0.22, 20), padMat); base.position.y = 0.11;
        const top = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.04, 20), padTop); top.position.y = 0.24;
        g.add(base, top); g.userData.top = top;
      } else if (gd.kind === G.crate) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), crateMat); b.position.y = 0.45; b.castShadow = true; g.add(b);
      } else {
        const b = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.95, 0.85), [vendSide, vendSide, vendSide, vendSide, vendFront, vendSide]); b.position.y = 0.975; b.castShadow = true; g.add(b);
        const light = new THREE.PointLight(0xff6060, 3, 4); light.position.set(0, 1.3, 0.8); g.add(light);
      }
      g.position.set(gd.p.x, gd.p.y, gd.p.z); g.rotation.y = gd.rot * Math.PI / 2;
      this.real.add(g); return g;
    });
    // street supply piles
    const pileCols = [0xc0392b, 0x8e9aa6, 0xd4a017, 0x555b61, 0x7f8c8d];
    this.shopNodes = L.shop.map((it) => {
      const g = new THREE.Group(), K = KINDS[it.kind];
      const m = new THREE.MeshStandardMaterial({ color: pileCols[it.kind], roughness: 0.5, metalness: 0.5 });
      const pal = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.15, 1.6), new THREE.MeshStandardMaterial({ color: 0x8a6a40 })); pal.position.y = 0.08; g.add(pal);
      for (let k = 0; k < 4; k++) {
        let b;
        if (it.kind === KIND.zip) { b = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.4, 16), m); b.rotation.z = Math.PI / 2; b.position.set(-0.6 + k * 0.4, 0.6, 0); if (k > 1) break; }
        else { b = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, it.kind === KIND.walkway || it.kind === KIND.platform ? 1.3 : 0.4), m); b.position.set(0, 0.25 + k * 0.17, it.kind === KIND.beam || it.kind === KIND.ladder ? -0.5 + (k % 3) * 0.5 : 0); }
        b.castShadow = true; g.add(b);
      }
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.0), new THREE.MeshBasicMaterial({ map: labelTex(K.title + "S", "BUILDING SUPPLY", "#f5c518", "#111"), side: THREE.DoubleSide }));
      sign.position.set(0, 2.6, 0);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2), new THREE.MeshStandardMaterial({ color: 0x333333 })); pole.position.set(0, 1.1, 0);
      g.add(sign, pole);
      g.position.set(it.p.x, 0.18, it.p.z); g.rotation.y = Math.atan2(it.face.x, it.face.z);
      this.real.add(g); return g;
    });
    // the escape door on the tower
    const d = L.doorSlot;
    const door = (this.door = new THREE.Group());
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2a2f36, metalness: 0.7, roughness: 0.35 });
    for (const [w, h, x, y] of [[0.25, 3.0, -0.95, 1.5], [0.25, 3.0, 0.95, 1.5], [2.15, 0.25, 0, 3.0]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.3), frameMat); b.position.set(x, y, 0); door.add(b); }
    this.doorPanel = new THREE.Mesh(new THREE.BoxGeometry(1.65, 2.85, 0.12), new THREE.MeshStandardMaterial({ color: 0x66e0ff, emissive: 0x2288aa, emissiveIntensity: 0.8, transparent: true, opacity: 0.25 }));
    this.doorPanel.position.set(0, 1.43, 0.05); door.add(this.doorPanel);
    this.doorGlow = new THREE.PointLight(0x88e8ff, 0, 10); this.doorGlow.position.set(0, 1.6, -1); door.add(this.doorGlow);
    door.position.set(d.x, d.y, d.z - 0.05);
    this.real.add(door);
    this.goldBeam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 400, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd25a, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    this.goldBeam.position.set(d.x, d.y + 200, d.z - 2); this.goldBeam.visible = false;
    this.real.add(this.goldBeam);
  }
  refreshDoor() {
    const s = this.sim;
    const got = s.piecesGot.filter(Boolean).length;
    this.goldBeam.visible = s.allPieces && !s.doorBuilt;
    const m = this.doorPanel.material;
    if (s.doorBuilt) { m.opacity = 1; m.color.set(0x6a4a2a); m.emissive.set(0x221100); m.emissiveIntensity = 0.3; this.doorGlow.intensity = 6; }
    else { m.opacity = 0.12 + 0.12 * got; m.color.set(0x66e0ff); m.emissive.set(0x2288aa); m.emissiveIntensity = 0.8; this.doorGlow.intensity = 0; }
  }

  buildBlueprintLayer() {
    const s = this.sim;
    this.bpBg = new THREE.Color(0x0b2f5e);
    const pts = [];
    for (const b of s.boxes) {
      const xs = [b.minX, b.maxX], zs = [b.minZ, b.maxZ], ys = [b.bottom, b.top];
      for (const y of ys) { pts.push(b.minX, y, b.minZ, b.maxX, y, b.minZ, b.maxX, y, b.minZ, b.maxX, y, b.maxZ, b.maxX, y, b.maxZ, b.minX, y, b.maxZ, b.minX, y, b.maxZ, b.minX, y, b.minZ); }
      for (const x of xs) for (const z of zs) pts.push(x, b.bottom, z, x, b.top, z);
      // floor lines every 3.5 m on the walls, like drawn elevations
      for (let y = 3.5; y < b.top - 0.5; y += 3.5) pts.push(b.minX, y, b.minZ, b.maxX, y, b.minZ, b.minX, y, b.maxZ, b.maxX, y, b.maxZ, b.minX, y, b.minZ, b.minX, y, b.maxZ, b.maxX, y, b.minZ, b.maxX, y, b.maxZ);
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    this.bp.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xc8e6ff, transparent: true, opacity: 0.55 })));
    const fills = [];
    for (const b of s.boxes) { const g = new THREE.BoxGeometry(b.w, b.top - b.bottom, b.d); g.translate((b.minX + b.maxX) / 2, (b.top + b.bottom) / 2, (b.minZ + b.maxZ) / 2); fills.push(g.toNonIndexed()); }
    const fm = new THREE.Mesh(mergeGeometries(fills), new THREE.MeshBasicMaterial({ color: 0x1c4f8a, transparent: true, opacity: 0.55, depthWrite: true, fog: false }));
    this.bp.add(fm);
    const roofs = [];
    for (const b of s.boxes) { const g = new THREE.PlaneGeometry(b.w, b.d); g.rotateX(-Math.PI / 2); g.translate((b.minX + b.maxX) / 2, b.top + 0.01, (b.minZ + b.maxZ) / 2); roofs.push(g); }
    this.bp.add(new THREE.Mesh(mergeGeometries(roofs), new THREE.MeshBasicMaterial({ color: 0x2a6bb0, fog: false })));
    const grid = new THREE.GridHelper(1200, 240, 0x3d7cc0, 0x2a5f9a); grid.position.set(170, 0.02, 150);
    this.bp.add(grid);
    // a 1 m grid that follows the focus at roof height, for measuring
    this.bpGrid = new THREE.GridHelper(40, 40, 0x9fd0ff, 0x5d9ad8);
    this.bpGrid.material.transparent = true; this.bpGrid.material.opacity = 0.35;
    this.bp.add(this.bpGrid);
  }
  setBlueprint(on) {
    this.real.visible = !on; this.bp.visible = on;
    this.sky.visible = !on;
    this.scene.background = on ? this.bpBg : null;
    this.scene.fog.far = on ? 1e5 : this.scene.fog.near > 10 ? 950 : 70;
    if (on) this.scene.fog.near = this.scene.fog.near; // fog kept for restore
  }

  // ---------------------------------------------------------------- parts
  partMesh(p, e = 1, ghost = null) {
    const g = new THREE.Group();
    const col = ghost ? ghost : [0xc0392b, 0x8e9aa6, 0xd4a017, 0x333333, 0x6f7a84][p.kind];
    const mat = ghost
      ? new THREE.MeshBasicMaterial({ color: ghost, transparent: true, opacity: 0.6, depthWrite: false, depthTest: false })
      : new THREE.MeshStandardMaterial({ color: col, metalness: 0.65, roughness: 0.4 });
    const seg = (a, b, w, h, m = mat) => {
      const L = Math.max(new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z).length(), 0.01);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, L), m);
      mesh.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      mesh.lookAt(b.x, b.y, b.z);
      mesh.castShadow = !ghost; mesh.receiveShadow = !ghost;
      g.add(mesh); return mesh;
    };
    const a = p.a, b = p.b;
    switch (p.kind) {
      case KIND.beam: {
        const tip = add(a, mul(sub(b, a), e));
        const ctr = V(0, -0.15, 0);
        seg(add(a, V(0, -0.02, 0)), add(tip, V(0, -0.02, 0)), 0.45, 0.04);         // top flange
        seg(add(a, mul(ctr, 1)), add(tip, ctr), 0.06, 0.26);                    // web
        seg(add(a, V(0, -0.28, 0)), add(tip, V(0, -0.28, 0)), 0.45, 0.04);     // bottom flange
        break;
      }
      case KIND.walkway: {
        const tip = add(a, mul(sub(b, a), e));
        seg(add(a, V(0, -0.05, 0)), add(tip, V(0, -0.05, 0)), 1.3, 0.1);
        const d = norm(V(b.x - a.x, 0, b.z - a.z)), side = V(-d.z, 0, d.x);
        for (const sgn of [-1, 1]) {
          const o = mul(side, 0.62 * sgn);
          seg(add(add(a, o), V(0, 1.0, 0)), add(add(tip, o), V(0, 1.0, 0)), 0.05, 0.05);
          seg(add(add(a, o), V(0, 0.5, 0)), add(add(tip, o), V(0, 0.5, 0)), 0.03, 0.03);
          const L = Math.hypot(tip.x - a.x, tip.y - a.y, tip.z - a.z), n = Math.max(1, Math.round(L / 1.5));
          for (let k = 0; k <= n; k++) { const q = add(add(a, mul(sub(tip, a), k / n)), o); seg(q, add(q, V(0, 1.0, 0)), 0.05, 0.05); }
        }
        break;
      }
      case KIND.ladder: {
        const bot = Math.min(a.y, b.y), top = bot + (Math.max(a.y, b.y) - bot) * e;
        const n = p.n, t = V(-n.z, 0, n.x);
        for (const sgn of [-1, 1]) { const o = mul(t, 0.25 * sgn); seg(V(a.x + o.x, bot, a.z + o.z), V(a.x + o.x, top + 0.9 * e, a.z + o.z), 0.06, 0.06); }
        for (let y = bot + 0.3; y < top; y += 0.3) seg(V(a.x - t.x * 0.25, y, a.z - t.z * 0.25), V(a.x + t.x * 0.25, y, a.z + t.z * 0.25), 0.04, 0.04);
        break;
      }
      case KIND.zip: {
        const ra = p.ra, rb = p.rb;
        if (p.poleA) seg(a, ra, 0.12, 0.12, ghost ? mat : new THREE.MeshStandardMaterial({ color: 0xd4a017, metalness: 0.4 }));
        if (p.poleB) seg(b, rb, 0.12, 0.12, ghost ? mat : new THREE.MeshStandardMaterial({ color: 0xd4a017, metalness: 0.4 }));
        const pts = []; const n = 24;
        for (let k = 0; k <= n; k++) { const q = p.ropePoint(k / n * e); pts.push(new THREE.Vector3(q.x, q.y, q.z)); }
        const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, ghost ? 0.06 : 0.03, 6), ghost ? mat : new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.8, roughness: 0.3 }));
        g.add(tube);
        break;
      }
      case KIND.platform: {
        const n = p.n, c = add(a, mul(n, e));
        const m = new THREE.Mesh(new THREE.BoxGeometry(2, 0.15, 2 * e), mat);
        m.position.set(c.x, a.y - 0.075, c.z); m.rotation.y = Math.atan2(n.x, n.z); m.castShadow = !ghost; m.receiveShadow = !ghost;
        g.add(m);
        const t = V(-n.z, 0, n.x);
        for (const sgn of [-0.8, 0.8]) { const q = add(a, mul(t, sgn)); seg(add(q, V(0, -1.4, 0)), add(add(q, mul(n, 1.8 * e)), V(0, -0.1, 0)), 0.08, 0.08); }
        break;
      }
    }
    if (ghost) g.traverse((c) => { c.renderOrder = 8; });
    return g;
  }
  addPart(p, e = 1) {
    this.removePart(p.id);
    const g = this.partMesh(p, e);
    g.matrixAutoUpdate = false;
    this.dyn.add(g); this.partNodes.set(p.id, g);
    return g;
  }
  removePart(id) { const g = this.partNodes.get(id); if (g) { this.dyn.remove(g); dispose(g); this.partNodes.delete(id); } }
  syncPart(p) {
    const g = this.partNodes.get(p.id);
    if (!g) return;
    if (p.gone) { this.removePart(p.id); return; }
    const m = new THREE.Matrix4();
    if (p.falling) {
      const c = p.center, off = p.fallOff;
      m.makeTranslation(c.x + off.x, c.y + off.y, c.z + off.z)
        .multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(p.fallAxis.x, p.fallAxis.y, p.fallAxis.z), p.fallAngle))
        .multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
    } else if (p.sag !== 0) {
      m.makeTranslation(0, -p.sag * 2, 0);
    }
    g.matrix.copy(m);
  }
  setGhosts(parts, color = 0x6fd8ff) {
    while (this.ghostRoot.children.length) { const c = this.ghostRoot.children.pop(); dispose(c); }
    for (const p of parts) this.ghostRoot.add(this.partMesh(p, 1, color));
  }

  update(dt, t, focus) {
    const s = this.sim;
    // coins spin; taken ones vanish
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    s.level.coins.forEach((c, i) => {
      const k = s.coinsTaken[i] ? 0 : this.coinScale[i];
      q.setFromAxisAngle(up, t * 2.4 + i);
      pos.set(c.p.x, c.p.y + Math.sin(t * 2 + i) * 0.08, c.p.z); sc.set(k, k, k);
      this.coins.setMatrixAt(i, m.compose(pos, q, sc));
    });
    this.coins.instanceMatrix.needsUpdate = true;
    this.powerNodes.forEach((g, i) => { g.visible = s.powerCD[i] <= 0; g.userData.orb.rotation.y = t * 1.5; g.userData.orb.position.y = Math.sin(t * 2 + i) * 0.12; });
    this.pieceNodes.forEach((g, i) => { g.visible = !s.piecesGot[i]; g.userData.mesh.rotation.y = t; });
    this.gadgetNodes.forEach((g, i) => { if (s.level.gadgets[i].kind === G.crate) g.visible = !s.crateBroken[i]; });
    s.cars.forEach((c, i) => {
      const car = this.cars[i]; if (!car) return;
      const p = s.carPos(c);
      car.position.set(p.x, 0, p.z);
      car.rotation.y = c.alongX ? (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (c.dir > 0 ? 0 : Math.PI);
      for (const w of car.userData.wheels) w.rotation.x = s.t * c.speed / 0.36;
    });
    this.updateWashers(s.checkpoint, t);
    this.doorPanel.material.emissiveIntensity = s.doorBuilt ? 0.3 : 0.6 + 0.3 * Math.sin(t * 3);
    // shadows follow the action
    // snap the shadow camera to whole shadow-map texels so shadows don't shimmer as you move
    const sd = this.sunDir, right = new THREE.Vector3(0, 1, 0).cross(sd).normalize(), up2 = sd.clone().cross(right);
    const fv = new THREE.Vector3(focus.x, focus.y, focus.z), texel = 90 / 2048;
    const a = Math.round(fv.dot(right) / texel) * texel, b2 = Math.round(fv.dot(up2) / texel) * texel, c = fv.dot(sd);
    const snapped = right.multiplyScalar(a).add(up2.multiplyScalar(b2)).add(sd.clone().multiplyScalar(c));
    this.sun.position.copy(snapped).addScaledVector(sd, 150);
    this.sun.target.position.copy(snapped);
    this.sky.position.set(focus.x, 0, focus.z);
    this.bpGrid.position.set(Math.round(focus.x), focus.y + 0.03, Math.round(focus.z));
    this.fx.update(dt);
  }
}

export function dispose(o) {
  o.traverse((c) => { if (c.geometry) c.geometry.dispose(); if (c.material) (Array.isArray(c.material) ? c.material : [c.material]).forEach((m) => { if (m.map && m.map.isCanvasTexture && m.userData?.own) m.map.dispose(); m.dispose(); }); });
}

// ---------------------------------------------------------------- tiny particle system (sparks, dust, coin glints)
class Particles {
  constructor(scene) {
    const N = (this.N = 600);
    this.p = new Float32Array(N * 3); this.v = new Float32Array(N * 3); this.life = new Float32Array(N); this.max = new Float32Array(N);
    this.c = new Float32Array(N * 3); this.grav = new Float32Array(N);
    const g = (this.geo = new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.BufferAttribute(this.p, 3));
    g.setAttribute("color", new THREE.BufferAttribute(this.c, 3));
    const dot = canvasTex(64, 64, (x) => { const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); }, false);
    this.pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.25, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.pts.frustumCulled = false;
    scene.add(this.pts);
    this.i = 0;
    for (let k = 0; k < N; k++) this.p[k * 3 + 1] = -999;
  }
  burst(at, color, n, speed, grav = -9, life = 0.7) {
    const col = new THREE.Color(color);
    for (let k = 0; k < n; k++) {
      const i = this.i = (this.i + 1) % this.N;
      this.p[i * 3] = at.x; this.p[i * 3 + 1] = at.y; this.p[i * 3 + 2] = at.z;
      const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI - Math.PI / 2;
      const s = speed * (0.4 + Math.random() * 0.6);
      this.v[i * 3] = Math.cos(th) * Math.cos(ph) * s; this.v[i * 3 + 1] = Math.abs(Math.sin(ph)) * s + speed * 0.3; this.v[i * 3 + 2] = Math.sin(th) * Math.cos(ph) * s;
      this.c[i * 3] = col.r; this.c[i * 3 + 1] = col.g; this.c[i * 3 + 2] = col.b;
      this.life[i] = this.max[i] = life * (0.6 + Math.random() * 0.6); this.grav[i] = grav;
    }
  }
  update(dt) {
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.p[i * 3 + 1] = -999; continue; }
      this.v[i * 3 + 1] += this.grav[i] * dt;
      for (let a = 0; a < 3; a++) this.p[i * 3 + a] += this.v[i * 3 + a] * dt;
      const f = this.life[i] / this.max[i];
      this.c[i * 3] *= 0.5 + 0.5 * f > 0.98 ? 1 : 0.995; // gentle fade
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- runners
export class Rig {
  constructor(tint = 0xe67e22) {
    const root = (this.root = new THREE.Group());
    const skin = new THREE.MeshStandardMaterial({ color: 0xd9a37e, roughness: 0.7 });
    const jacket = (this.jacketMat = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.65 }));
    const pants = new THREE.MeshStandardMaterial({ color: 0x2c3e66, roughness: 0.8 });
    const shoe = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.6 });
    const hairM = new THREE.MeshStandardMaterial({ color: 0x2b1d14, roughness: 0.8 });
    const body = (this.body = new THREE.Group()); body.position.y = 0.95; root.add(body);
    const chest = (this.chest = new THREE.Group()); body.add(chest);
    const tg = new THREE.CapsuleGeometry(0.2, 0.32, 6, 12); tg.scale(1.15, 1, 0.68);
    const torso = new THREE.Mesh(tg, jacket); torso.position.y = 0.32; chest.add(torso);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.12, 10), skin); neck.position.y = 0.66; chest.add(neck);
    const headG = (this.head = new THREE.Group()); headG.position.y = 0.78; chest.add(headG);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), skin); headG.add(head);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), hairM); hair.position.y = 0.02; headG.add(hair);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.03, 12, 1, false, -Math.PI / 2, Math.PI), jacket); cap.position.set(0, 0.08, 0.1); headG.add(cap);
    for (const x of [-0.05, 0.05]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 4), new THREE.MeshBasicMaterial({ color: 0x111111 })); e.position.set(x, 0.02, 0.14); headG.add(e); }
    const hips = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.12, 4, 10).scale(1.2, 1, 0.75), pants); hips.position.y = 0.04; body.add(hips);
    // two-part limbs: upper + lower with a joint, so knees and elbows bend
    const limb = (mat, upper, lower, w, x, y, parent, endMesh) => {
      const top = new THREE.Group(); top.position.set(x, y, 0); parent.add(top);
      const a = new THREE.Mesh(new THREE.CapsuleGeometry(w / 2, upper - w, 4, 10), mat); a.position.y = -upper / 2; a.castShadow = true; top.add(a);
      const joint = new THREE.Group(); joint.position.y = -upper; top.add(joint);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(w * 0.5, 10, 8), mat); joint.add(ball);
      const b = new THREE.Mesh(new THREE.CapsuleGeometry(w * 0.45, lower - w, 4, 10), mat); b.position.y = -lower / 2; b.castShadow = true; joint.add(b);
      if (endMesh) { endMesh.position.y += -lower; joint.add(endMesh); }
      return { top, joint };
    };
    const hand = () => new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), skin);
    const foot = () => { const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.16, 4, 8), shoe); f.rotation.x = Math.PI / 2; f.position.z = 0.06; return f; };
    this.armL = limb(jacket, 0.32, 0.32, 0.12, -0.3, 0.56, chest, hand()); this.armR = limb(jacket, 0.32, 0.32, 0.12, 0.3, 0.56, chest, hand());
    this.legL = limb(pants, 0.46, 0.46, 0.16, -0.11, 0.02, body, foot()); this.legR = limb(pants, 0.46, 0.46, 0.16, 0.11, 0.02, body, foot());
    torso.castShadow = head.castShadow = true;
    this.yaw = 0; this.t = 0; this.squash = 0; this.lean = 0;
  }
  /// Poses the runner from a sim-like source: pos, yaw, mode, vel, runPhase, climbPhase, flipT, landKick.
  pose(s, dt) {
    const r = this.root;
    this.t += dt;
    r.position.set(s.pos.x, s.pos.y, s.pos.z);
    let dy = s.yaw - this.yaw;
    while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
    this.yaw += dy * Math.min(1, dt * 12);
    const sp = Math.hypot(s.vel.x, s.vel.z), ph = s.runPhase || 0;
    // targets: upper/lower angles for arms (x), legs (x), side spread of arms (z), body lean and height
    const P = { la: 0, lae: -0.15, ra: 0, rae: -0.15, ll: 0, lk: 0, rl: 0, rk: 0, spread: 0.08, lean: 0, y: 0.95, flip: 0, roll: 0, headX: 0 };
    switch (s.mode) {
      case "ground": {
        const amp = Math.min(sp / 6, 1);
        if (amp < 0.05) {
          // idle: breathe and shift weight
          const b = Math.sin(this.t * 1.8);
          P.y = 0.95 + b * 0.008; P.la = 0.05 + b * 0.02; P.ra = 0.05 - b * 0.02; P.headX = Math.sin(this.t * 0.5) * 0.08;
        } else {
          const c = Math.sin(ph), k = Math.cos(ph);
          P.ll = c * 0.85 * amp; P.rl = -P.ll;
          P.lk = Math.max(0, -k) * 1.3 * amp + 0.1; P.rk = Math.max(0, k) * 1.3 * amp + 0.1;
          P.la = -c * 0.8 * amp; P.ra = c * 0.8 * amp; P.lae = P.rae = -0.5 - 0.6 * amp;
          P.lean = amp * 0.22; P.y = 0.95 - Math.abs(c) * 0.04 * amp + 0.03 * amp;
          P.roll = Math.max(-0.2, Math.min(0.2, dy * 2));
        }
        if (s.flipT > 0) { P.flip = (1 - s.flipT / 0.5) * Math.PI * 2; P.ll = P.rl = -1.6; P.lk = P.rk = 2.0; P.la = P.ra = -1.2; P.y = 0.6; }
        break;
      }
      case "air":
        P.ll = -0.9; P.lk = 1.3; P.rl = 0.25; P.rk = 0.4; P.la = -2.3; P.ra = -1.9; P.lae = P.rae = -0.4; P.spread = 0.35; P.lean = 0.05;
        if (s.vel.y < -6) { P.la = P.ra = -2.8; P.ll = -0.3; P.rl = -0.5; P.lk = P.rk = 0.5; } // flail when falling fast
        if (s.flipT > 0) P.flip = (1 - s.flipT / 0.5) * Math.PI * 2;
        break;
      case "climb": {
        const c = Math.sin((s.climbPhase || 0) * 2.6);
        P.la = -2.7 + c * 0.45; P.ra = -2.7 - c * 0.45; P.lae = -0.6 - Math.max(0, c) * 0.6; P.rae = -0.6 - Math.max(0, -c) * 0.6;
        P.ll = -0.6 - c * 0.5; P.rl = -0.6 + c * 0.5; P.lk = 1.0 + c * 0.4; P.rk = 1.0 - c * 0.4; P.spread = 0.12;
        break;
      }
      case "zip": { const w = Math.sin(this.t * 3); P.la = P.ra = -3.0; P.lae = P.rae = 0; P.ll = -0.5 + w * 0.3; P.rl = -0.3 - w * 0.3; P.lk = P.rk = 0.7; P.spread = 0.2; break; }
      case "mantle": P.la = P.ra = -2.6; P.lae = P.rae = -0.9; P.ll = -1.3; P.lk = 1.6; P.rl = -0.2; P.rk = 0.5; P.lean = 0.45; break;
      case "stagger": P.la = P.ra = 0.5; P.ll = -0.9; P.rl = -0.9; P.lk = P.rk = 1.6; P.y = 0.62; P.lean = 0.5; break;
      case "dead": P.la = ra(-1.2); P.ra = -1.6; P.ll = 0.2; P.rl = -0.3; P.y = 0.22; P.lean = 1.5; break;
      case "exit": { const k = Math.sin((s.exitT || 0) * 8); P.ll = k * 0.5; P.rl = -P.ll; P.lk = P.rk = 0.3; P.la = -P.ll; P.ra = -P.rl; break; }
    }
    // landing squash
    this.squash = Math.max(this.squash - dt * 4, s.landKick || 0);
    P.y -= this.squash * 0.18; P.lk += this.squash * 1.2; P.rk += this.squash * 1.2; P.ll -= this.squash * 0.6; P.rl -= this.squash * 0.6;
    const k = Math.min(1, dt * 16);
    const ap = (o, prop, v) => { o.rotation[prop] += (v - o.rotation[prop]) * k; };
    ap(this.armL.top, "x", P.la); ap(this.armR.top, "x", P.ra); ap(this.armL.joint, "x", P.lae); ap(this.armR.joint, "x", P.rae);
    ap(this.armL.top, "z", -P.spread); ap(this.armR.top, "z", P.spread);
    ap(this.legL.top, "x", P.ll); ap(this.legR.top, "x", P.rl); ap(this.legL.joint, "x", P.lk); ap(this.legR.joint, "x", P.rk);
    ap(this.head, "y", P.headX);
    this.body.position.y += (P.y - this.body.position.y) * k;
    this.lean += (P.lean - this.lean) * k;
    this.body.rotation.x = P.flip ? P.flip : this.lean;
    this.chest.rotation.z += (P.roll - this.chest.rotation.z) * k;
    r.rotation.set(0, this.yaw, 0);
    r.visible = s.mode !== "wash";
  }
}
function ra(v) { return v; }
