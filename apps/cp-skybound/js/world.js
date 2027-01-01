// The world of one map: terrain, sea, vegetation, towns, city, airports, landmarks and clouds (port of World.swift + Landmarks.swift).
import * as THREE from '../three/three.module.js';
import { Terrain, ISLAND, DESERT, ARCTIC, CITY } from './terrain.js';
import { MeshBuilder, xform, bakeStatic, RNG64 } from './mesh.js';
import { smoothstep, dist2, fbm } from './util.js';
import { PropField, KIND } from './targets.js';
import { AircraftModel, pbr, emissive, srgb } from './aircraft.js';
import { Billboards, pixelCanvas } from './billboards.js';

// ---------- materials ----------
const WORLD_VARYINGS = 'varying vec3 vWPos;\nvarying vec3 vWNrm;\n';
function withWorldPos(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + WORLD_VARYINGS)
    .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n  vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vWNrm = normalize(mat3(modelMatrix) * objectNormal);');
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + WORLD_VARYINGS);
}

export function plainMaterial(rough) {
  return new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: rough, metalness: 0 });
}

function terrainMaterial(map) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: map === ARCTIC ? 0.6 : 0.93, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    withWorldPos(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    float dist = length(vViewPosition);
    float nearK = 1.0 - smoothstep(150.0, 1400.0, dist);
    float n = vnoise(vWPos.xz * 0.09) * 0.55 + vnoise(vWPos.xz * 0.37) * 0.3 + vnoise(vWPos.xz * 1.4) * 0.15;
    float broad = vnoise(vWPos.xz * 0.011);
    diffuseColor.rgb *= mix(1.0, 0.78 + 0.44 * n, nearK) * (0.9 + 0.2 * broad);
  }`);
  };
  return m;
}

export function buildingMaterial() {
  const m = plainMaterial(0.8);
  m.onBeforeCompile = (shader) => {
    withWorldPos(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nfloat h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }')
      .replace('#include <color_fragment>', `#include <color_fragment>
  float winK = 0.0;
  {
    vec3 wn = normalize(vWNrm);
    float wall = 1.0 - smoothstep(0.35, 0.6, abs(wn.y));
    if (wall > 0.01) {
      vec2 t = abs(wn.x) > abs(wn.z) ? vec2(vWPos.z, vWPos.y) : vec2(vWPos.x, vWPos.y);
      vec2 cell = vec2(3.2, 3.4);
      vec2 id = floor(t / cell);
      vec2 f = fract(t / cell);
      float win = step(0.16, f.x) * step(f.x, 0.84) * step(0.22, f.y) * step(f.y, 0.86);
      win *= 1.0 - smoothstep(900.0, 2600.0, length(vViewPosition));
      float r = h2(id + floor(vWPos.xz * 0.01));
      vec3 glass = mix(vec3(0.07, 0.1, 0.13), vec3(0.18, 0.24, 0.3), r);
      glass = mix(glass, vec3(0.95, 0.85, 0.6), step(0.93, r) * 0.6);
      diffuseColor.rgb = mix(diffuseColor.rgb, glass, win * wall * 0.9);
      winK = win * wall;
      diffuseColor.rgb *= mix(0.82, 1.0, smoothstep(0.0, 14.0, mod(vWPos.y, 400.0)));
    }
  }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.08, winK);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = mix(metalnessFactor, 0.6, winK);');
  };
  return m;
}

function waterMaterial(map, timeUniform) {
  const m = new THREE.MeshStandardMaterial({
    color: map === ARCTIC ? srgb(0.02, 0.1, 0.16) : srgb(0.03, 0.2, 0.3), roughness: 0.16, metalness: 0.25, transparent: true, opacity: 0.82,
  });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    withWorldPos(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    float t = uTime;
    float fade = 1.0 - smoothstep(200.0, 5000.0, length(vViewPosition));
    vec2 p = vWPos.xz;
    vec2 g = vec2(0.0);
    vec2 d1 = normalize(vec2(1.0, 0.35));  g += d1 * cos(dot(p, d1) * 0.045 + t * 1.1) * 0.045;
    vec2 d2 = normalize(vec2(-0.6, 1.0));  g += d2 * cos(dot(p, d2) * 0.09 + t * 1.6) * 0.09 * 0.45;
    vec2 d3 = normalize(vec2(0.3, -1.0));  g += d3 * cos(dot(p, d3) * 0.21 + t * 2.3) * 0.21 * 0.16;
    vec2 d4 = normalize(vec2(-1.0, -0.2)); g += d4 * cos(dot(p, d4) * 0.53 + t * 3.1) * 0.53 * 0.05;
    vec2 d5 = normalize(vec2(0.8, 0.9));   g += d5 * cos(dot(p, d5) * 1.31 + t * 4.7) * 1.31 * 0.016;
    vec3 nw = normalize(vec3(-g.x * fade * 3.0, 1.0, -g.y * fade * 3.0));
    normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);
  }`);
  };
  return m;
}

function cloudAtlas() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const ctx = cv.getContext('2d');
  for (let k = 0; k < 4; k++) {
    const seed = 10 + k;
    const rng = new RNG64(seed);
    const blobs = [];
    for (let i = 0; i < 26; i++) {
      const a = rng.range(0, 6.28), r = rng.range(0, 0.28);
      blobs.push([0.5 + Math.cos(a) * r * 1.1, 0.55 + Math.sin(a) * r * 0.55 - 0.05, rng.range(0.12, 0.24)]);
    }
    const S = 256;
    const tile = pixelCanvas(S, S, (x, y) => {
      const u = x / S, v = y / S;
      let dens = 0;
      for (const b of blobs) { const dx = (u - b[0]) / b[2], dy = (v - b[1]) / b[2]; dens += Math.max(0, 1 - (dx * dx + dy * dy)); }
      const n = fbm(u * 6 + seed, v * 6, 4, 5) * 0.35;
      const a = smoothstep(0.15, 0.95, dens + n);
      const shade = 1.0 + (0.72 - 1.0) * smoothstep(0.35, 0.8, v);
      return [shade, shade, shade * 1.02, a * 0.92];
    });
    ctx.drawImage(tile, (k % 2) * S, Math.floor(k / 2) * S);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function runwayTexture(end, number) {
  const w = 128, h = end ? 512 : 256;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = 'rgb(51,51,54)'; ctx.fillRect(0, 0, w, h);
  const rng = new RNG64(h);
  for (let i = 0; i < (w * h) / 6; i++) {
    const g = Math.round(rng.range(0.13, 0.3) * 255);
    ctx.fillStyle = `rgba(${g},${g},${Math.min(255, Math.round(g * 1.03))},0.5)`;
    ctx.fillRect(Math.floor(rng.range(0, w)), Math.floor(rng.range(0, h)), 1, 1);
  }
  for (let i = 0; i < (end ? 40 : 6); i++) {
    ctx.fillStyle = 'rgba(20,20,20,0.25)';
    const x = rng.range(40, 88);
    ctx.fillRect(x, rng.range(0, h), 3, rng.range(20, 120));
  }
  ctx.fillStyle = 'rgba(237,237,230,0.95)';
  ctx.fillRect(3, 0, 3, h);
  ctx.fillRect(w - 6, 0, 3, h);
  const pxPerM = h / (end ? 150 : 60);
  // canvas y grows downward; the runway's extremity is at the bottom of the texture
  const Y = (yUp, hh) => h - yUp - hh;
  if (end) {
    for (let i = 0; i < 8; i++) {
      const x = 10 + i * 14 + (i >= 4 ? 4 : 0);
      ctx.fillRect(x, Y(6 * pxPerM, 30 * pxPerM), 8, 30 * pxPerM);
    }
    ctx.save();
    ctx.translate(w / 2, Y(42 * pxPerM, 0));
    ctx.scale(1, 2.2);
    ctx.font = '900 56px -apple-system, "Helvetica Neue", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(number, 0, -8);
    ctx.restore();
    ctx.fillRect(26, Y(110 * pxPerM, 30 * pxPerM), 14, 30 * pxPerM);
    ctx.fillRect(w - 40, Y(110 * pxPerM, 30 * pxPerM), 14, 30 * pxPerM);
  } else {
    ctx.fillRect(w / 2 - 2, Y(0, 36 * pxPerM), 4, 36 * pxPerM);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.NoColorSpace;   // like the vertex colours: values used as-is (matches the original's look)
  t.wrapT = THREE.RepeatWrapping;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  return t;
}

let _balloonTex = null;

export class World {
  constructor(terrain, targets, effects, timeUniform) {
    this.root = new THREE.Group();
    this.terrain = terrain;
    this.targets = targets;
    this.effects = effects;
    this.timeUniform = timeUniform;
    this.windsocks = [];
    this.landmarks = [];
    this.roads = [];
    this.walkAreas = [];
    this.spinners = [];   // [object, axis, rad/s]
    this.blinkers = [];
    this.terrainNodes = new Array(Terrain.chunks * Terrain.chunks).fill(null);
    this.dirtyTerrain = new Set();
    this.disposables = [];
  }

  /** Builds everything, yielding between steps so a loading screen can draw. */
  async build(progress) {
    const step = async (label, fn) => { progress?.(label); await new Promise((r) => setTimeout(r, 0)); fn(); };
    await step('terrain', () => { this.buildTerrain(); this.buildSea(); });
    this.vegetation = new PropField(this.root, 8, plainMaterial(0.9));
    this.buildings = new PropField(this.root, 16, buildingMaterial());
    await step('forests', () => this.buildVegetation());
    if (this.terrain.map === CITY) await step('city', () => this.buildCity());
    await step('towns', () => this.buildTown(this.terrain.townCenter, this.terrain.map === CITY));
    await step('airports', () => { for (const ap of this.terrain.airports) this.buildAirport(ap); });
    await step('landmarks', () => { this.buildLighthouse(); this.buildLandmarks(); });
    await step('meshes', () => { this.vegetation.buildAll(); this.buildings.buildAll(); });
    await step('clouds', () => this.buildClouds());
  }

  get townCenter() { return this.terrain.townCenter; }

  update(dt, camPos) {
    this.vegetation.flush(2);
    this.buildings.flush(3);
    if (this.dirtyTerrain.size) {
      const c = this.dirtyTerrain.values().next().value;
      this.dirtyTerrain.delete(c);
      const node = this.terrain.buildChunk(c % Terrain.chunks, Math.floor(c / Terrain.chunks), this.terrainMat);
      const old = this.terrainNodes[c];
      if (old) { this.root.remove(old); old.geometry.dispose(); }
      this.root.add(node);
      this.terrainNodes[c] = node;
    }
    for (const [o, axis, rate] of this.spinners) o.rotation[axis] += rate * dt;
    for (const b of this.blinkers) b.update(dt);
    this.updateClouds(camPos);
  }

  terrainChanged(set) { for (const c of set) this.dirtyTerrain.add(c); }

  // ---------- terrain & sea ----------
  buildTerrain() {
    this.terrainMat = terrainMaterial(this.terrain.map);
    for (let cj = 0; cj < Terrain.chunks; cj++) {
      for (let ci = 0; ci < Terrain.chunks; ci++) {
        const m = this.terrain.buildChunk(ci, cj, this.terrainMat);
        this.terrainNodes[cj * Terrain.chunks + ci] = m;
        this.root.add(m);
      }
    }
  }

  buildSea() {
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(120000, 120000, 8, 8), waterMaterial(this.terrain.map, this.timeUniform));
    sea.rotation.x = -Math.PI / 2;
    sea.renderOrder = 5;
    sea.receiveShadow = true;
    this.seaNode = sea;
    this.root.add(sea);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(120000, 120000), new THREE.MeshBasicMaterial({ color: srgb(0.03, 0.14, 0.22) }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -70;
    this.floorNode = floor;
    this.root.add(floor);
  }

  // ---------- props ----------
  /** Adds a destructible prop and its target; destroying it swaps in `rubble`. */
  prop(field, p, shape, center, { yaw = 0, members = [], health, kind, draw, rubble = null, onDestroy = null }) {
    const idx = field.add(p, draw);
    const leader = this.targets.add(center, shape, {
      yaw, health, kind, onDestroy: (pos) => {
        field.kill(idx);
        if (rubble) field.add(p, rubble);
        onDestroy?.(pos);
      },
    });
    for (const [c, sh, y] of members) this.targets.addMember(c, sh, y, leader);
    return leader;
  }

  buildVegetation() {
    const T = this.terrain, map = T.map, fx = this.effects;
    const rng = new RNG64(4242 + map);
    const trunk = [0.3, 0.2, 0.12];
    const tries = map === DESERT ? 50000 : 90000;
    const tc = this.townCenter;
    for (let it = 0; it < tries; it++) {
      const x = rng.range(-7400, 7400), z = rng.range(-7400, 7400);
      const h = T.height(x, z);
      if (h < 4.5 || h > 760) continue;
      const nrm = T.normal(x, z);
      if (nrm[1] < 0.85) continue;
      if (T.airportWeight(x, z) > 0.02) continue;
      if (dist2(x, z, tc[0], tc[1]) < (map === CITY ? T.cityRadius + 250 : 820)) continue;
      const f = T.forest(x, z);
      let density;
      if (map === ISLAND) density = Math.max(smoothstep(-0.02, 0.32, f) * 0.9, 0.035) * (1 - smoothstep(560, 760, h));
      else if (map === DESERT) density = 0.05;
      else if (map === ARCTIC) density = Math.max(smoothstep(0.0, 0.35, f) * 0.7, 0.02) * (1 - smoothstep(180, 380, h));
      else density = Math.max(smoothstep(0.05, 0.35, f) * 0.6, 0.03);
      if (rng.float() > density) continue;
      const s = rng.range(0.75, 1.45);
      const yaw = rng.range(0, 6.28);
      const base = [x, h - 0.5, z];
      const seed = rng.next();
      const S = [s, s, s];
      let draw, hit = { r: 3.2 * s }, hitY = 5 * s;
      const add = (v) => [base[0] + v[0], base[1] + v[1], base[2] + v[2]];
      if (map === DESERT) {
        if (rng.chance(0.55)) {
          hit = { h: [1.7 * s, 3.6 * s, 1.7 * s] }; hitY = 3.6 * s;
          const armL = rng.range(2.5, 4.5), armR = rng.range(3, 5.5);
          draw = (mb) => {
            const g = [0.24, 0.42, 0.2];
            mb.cylinder(xform(base, yaw, 0, 0, S), 0.45, 7, 6, g, 0.35);
            mb.cylinder(xform(add([0, armL * s, 0]), yaw, 0, 1.2, S), 0.3, 1.4, 5, g);
            mb.cylinder(xform(add([1.25 * s * Math.cos(yaw), (armL + 0.4) * s, -1.25 * s * Math.sin(yaw)]), yaw, 0, 0, S), 0.3, 2.2, 5, g);
            mb.cylinder(xform(add([0, armR * s, 0]), yaw, 0, -1.2, S), 0.28, 1.2, 5, g);
            mb.cylinder(xform(add([-1.1 * s * Math.cos(yaw), (armR + 0.3) * s, 1.1 * s * Math.sin(yaw)]), yaw, 0, 0, S), 0.28, 1.8, 5, g);
          };
        } else {
          hit = { r: 1.6 * s }; hitY = 0.9 * s;
          draw = (mb) => { const r = new RNG64(seed); mb.blob(xform(add([0, 0.8 * s, 0]), yaw, 0, 0, [s, s * 0.7, s]), [1.6, 1.2, 1.6], [0.45, 0.45, 0.25], r, 0.3); };
        }
      } else if (map === ARCTIC) {
        const g = rng.range(0.75, 1.1);
        hit = { h: [2.3 * s, 4.6 * s, 2.3 * s] }; hitY = 5.8 * s;
        draw = (mb) => {
          const r = new RNG64(seed);
          const col = [0.06 * g, 0.17 * g, 0.1 * g], snow = [0.9, 0.93, 0.97];
          mb.cylinder(xform(base, yaw, 0, 0, S), 0.3, 2.5, 5, trunk, null, false);
          mb.cone(xform(add([0, 1.8 * s, 0]), yaw, 0, 0, S), 2.6, 5.5, 7, col, r, 0.1);
          mb.cone(xform(add([0, 4.4 * s, 0]), yaw + 0.4, 0, 0, S), 1.9, 4.5, 7, snow, r, 0.1);
          mb.cone(xform(add([0, 7 * s, 0]), yaw + 0.8, 0, 0, S), 1.1, 3.2, 6, snow, r, 0.1);
        };
      } else {
        const conifer = map === ISLAND && (h > 280 || rng.chance(0.3));
        if (conifer) {
          const g = rng.range(0.75, 1.15);
          hit = { h: [2.7 * s, 5.5 * s, 2.7 * s] }; hitY = 6.7 * s;
          draw = (mb) => {
            const r = new RNG64(seed);
            const col = [0.07 * g, 0.2 * g, 0.09 * g];
            mb.cylinder(xform(base, yaw, 0, 0, S), 0.35, 3, 5, trunk, null, false);
            mb.cone(xform(add([0, 2 * s, 0]), yaw, 0, 0, S), 3.3, 6.5, 7, col, r, 0.1);
            mb.cone(xform(add([0, 5 * s, 0]), yaw + 0.4, 0, 0, S), 2.5, 5.5, 7, col.map((v) => v * 1.1), r, 0.1);
            mb.cone(xform(add([0, 8 * s, 0]), yaw + 0.8, 0, 0, S), 1.6, 4.2, 6, col.map((v) => v * 1.2), r, 0.1);
          };
        } else {
          let col = [0.16 * rng.range(0.8, 1.2), 0.33 * rng.range(0.85, 1.15), 0.1];
          if (rng.chance(0.06)) col = [0.62, 0.42, 0.1];
          if (rng.chance(0.04)) col = [0.5, 0.18, 0.1];
          const two = rng.chance(0.5);
          hit = { r: 4.1 * s }; hitY = 6.8 * s;
          draw = (mb) => {
            const r = new RNG64(seed);
            mb.cylinder(xform(base, yaw, 0, 0, S), 0.4, 4.5, 5, trunk, null, false);
            mb.blob(xform(add([0, 6.5 * s, 0]), yaw, 0, 0, S), [4.2, 3.6, 4.2], col, r);
            if (two) mb.blob(xform(add([1.8 * s, 8.4 * s, 0.8 * s]), yaw, 0, 0, S), [2.8, 2.4, 2.8], [col[0] * 1.12, col[1] * 1.12, col[2] * 1.1], r);
          };
        }
      }
      const stump = (mb) => mb.cylinder(xform(base, yaw, 0, 0, S), 0.45, 1.1, 5, [0.18, 0.13, 0.08]);
      this.prop(this.vegetation, base, hit, add([0, hitY, 0]), { health: 25, kind: KIND.tree, draw, rubble: stump, onDestroy: (p) => fx.treeBurst(p, false) });
    }
    // boulders on the slopes (indestructible scenery)
    const rocks = new MeshBuilder();
    for (let it = 0; it < 2600; it++) {
      const x = rng.range(-6500, 6500), z = rng.range(-6500, 6500);
      const h = T.height(x, z);
      if (h < (map === DESERT ? 20 : 250)) continue;
      const nrm = T.normal(x, z);
      if (nrm[1] > 0.97 || nrm[1] < 0.6) continue;
      if (T.airportWeight(x, z) > 0.1) continue;
      const sz = rng.range(2, 9), g = rng.range(0.4, 0.58);
      const c = map === DESERT ? [g * 1.3, g * 0.75, g * 0.5] : [g, g * 0.96, g * 0.9];
      rocks.blob(xform([x, h, z], rng.range(0, 6)), [sz, sz * 0.6, sz * 0.9], c, rng, 0.3, 0.2);
    }
    if (!rocks.isEmpty) {
      const rn = rocks.mesh(plainMaterial(0.9));
      rn.castShadow = true; rn.receiveShadow = true;
      this.root.add(rn);
    }
  }

  // ---------- buildings ----------
  house(p, h, yaw, rng) {
    const map = this.terrain.map;
    const w = rng.range(8, 13), dd = rng.range(7, 10), hh = rng.range(4.5, 6.5);
    const wallsets = [
      [[0.93, 0.9, 0.82], [0.95, 0.85, 0.7], [0.85, 0.9, 0.95], [0.9, 0.75, 0.6], [0.75, 0.85, 0.8]],
      [[0.82, 0.66, 0.48], [0.88, 0.74, 0.55], [0.76, 0.58, 0.42]],
      [[0.7, 0.15, 0.12], [0.9, 0.72, 0.2], [0.2, 0.35, 0.55], [0.92, 0.92, 0.9]],
      [[0.85, 0.85, 0.83], [0.75, 0.72, 0.68], [0.9, 0.86, 0.78], [0.65, 0.7, 0.75]],
    ];
    const roofs = map === ARCTIC ? [[0.15, 0.15, 0.17], [0.25, 0.12, 0.1]] : [[0.65, 0.22, 0.12], [0.55, 0.18, 0.12], [0.3, 0.3, 0.34], [0.72, 0.35, 0.18]];
    const walls = wallsets[map];
    const c = walls[rng.int(walls.length)];
    const roofC = roofs[rng.int(roofs.length)];
    const rh = map === ARCTIC ? rng.range(4, 5.5) : rng.range(2.5, 4);
    const base = [p[0], h, p[1]];
    const flatRoof = map === DESERT;
    const dome = flatRoof && rng.chance(0.15);
    const B = (dx, dy, dz) => [base[0] + dx, base[1] + dy, base[2] + dz];
    const draw = (mb) => {
      mb.box(xform(B(0, -1.5 + hh / 2, 0), yaw), [w, hh + 3, dd], c);
      if (flatRoof) {
        mb.box(xform(B(0, hh - 1.2, 0), yaw), [w + 0.4, 0.6, dd + 0.4], c.map((v) => v * 0.9));
        if (dome) mb.blob(xform(B(0, hh - 0.5, 0)), [2.5, 2, 2.5], [0.95, 0.95, 0.92], new RNG64(3), 0.02, 0.05);
      } else {
        mb.roof(xform(B(0, -1.5 + hh + 1.5, 0), yaw), [w, rh, dd], roofC);
      }
      const fw = [Math.sin(yaw), 0, Math.cos(yaw)], rt = [Math.cos(yaw), 0, -Math.sin(yaw)];
      mb.box(xform(B(fw[0] * (dd / 2 + 0.03), 1, fw[2] * (dd / 2 + 0.03)), yaw), [1.2, 2.1, 0.08], [0.3, 0.2, 0.15]);
      mb.box(xform(B(fw[0] * (dd / 2 + 0.03) + rt[0] * 2.8, 2.6, fw[2] * (dd / 2 + 0.03) + rt[2] * 2.8), yaw), [1.4, 1.1, 0.08], [0.2, 0.3, 0.4]);
    };
    const rubble = (mb) => {
      const r = new RNG64(Math.abs(p[0] * 3 + p[1]));
      for (let i = 0; i < 5; i++) {
        mb.blob(xform(B(r.range(-w / 3, w / 3), 0.3, r.range(-dd / 3, dd / 3))), [r.range(1.5, 3), r.range(0.6, 1.4), r.range(1.5, 3)], [0.3, 0.28, 0.26], r, 0.4, 0.3);
      }
      mb.box(xform(B(0, 0.1, 0), yaw + 0.3), [w * 0.8, 0.4, dd * 0.7], [0.12, 0.1, 0.09]);
    };
    const fx = this.effects;
    const top = flatRoof ? hh : hh + rh;
    const eave = flatRoof ? 0.2 : 0.6;
    this.prop(this.buildings, base, { h: [w / 2 + eave, top / 2, dd / 2 + eave] }, B(0, top / 2, 0), {
      yaw, health: 140, kind: KIND.house, draw, rubble,
      onDestroy: (pos) => { fx.fire([p[0], h + 1, p[1]], 5, 35); fx.spawnDebris(pos, 10, 12, 0.8); },
    });
  }

  buildTown(center, suburb) {
    const T = this.terrain;
    const rng = new RNG64(99 + T.map);
    const spacing = 38;
    const span = suburb ? 90 : 18;
    const inner = suburb ? T.cityRadius + 150 : 0;
    const outer = suburb ? T.cityRadius + 1900 : 760;
    this.walkAreas.push([center, suburb ? 1600 : 600]);
    for (let gx = -span; gx <= span; gx++) {
      for (let gz = -span; gz <= span; gz++) {
        if (gx % 4 === 0 || gz % 5 === 0) continue;
        const ox = gx * spacing, oz = gz * spacing;
        const d = Math.hypot(ox, oz);
        if (d < inner || d > outer + 100) continue;
        const p = [center[0] + ox + rng.range(-5, 5), center[1] + oz + rng.range(-5, 5)];
        const fall = suburb ? 1 - smoothstep(inner, outer, d) * 0.9 : 1 - smoothstep(250, 760, d);
        if (rng.float() > fall * (suburb ? 0.55 : 1) + 0.05) continue;
        const h = T.height(p[0], p[1]);
        if (h < 3 || T.normal(p[0], p[1])[1] < 0.93 || T.airportWeight(p[0], p[1]) > 0.05) continue;
        const yaw = rng.chance(0.5) ? 0 : Math.PI / 2;
        if (!suburb && d < 200 && rng.chance(0.55) && T.map !== ARCTIC) {
          this.tower(p, h, rng.range(12, 34), rng.range(14, 22), yaw, rng, false);
        } else {
          this.house(p, h, yaw, rng);
        }
      }
    }
    if (!suburb) {
      const cp = [center[0] + 20, center[1] + 60];
      const ch = T.height(cp[0], cp[1]);
      const names = ['Harbor Town Church', 'Adobe Mission', 'Stave Church', 'City Cathedral'];
      this.landmarks.push({ name: names[T.map], pos: [cp[0], ch + 20, cp[1]] });
      const wallC = T.map === ARCTIC ? [0.35, 0.2, 0.12] : T.map === DESERT ? [0.9, 0.82, 0.68] : [0.92, 0.9, 0.85];
      const base = [cp[0], ch, cp[1]];
      const B = (dx, dy, dz) => [base[0] + dx, base[1] + dy, base[2] + dz];
      const fx = this.effects;
      this.prop(this.buildings, base, { h: [3.6, 18, 3.6] }, B(0, 18, 0), {
        members: [[B(0, 5.5, 12), { h: [6, 5.5, 9] }, 0]], health: 400, kind: KIND.tower,
        draw: (mb) => {
          const r = new RNG64(1);
          mb.box(xform(B(0, 12, 0)), [7, 26, 7], wallC);
          mb.box(xform(B(0, 5, 12)), [12, 12, 18], wallC);
          mb.cone(xform(B(0, 25, 0), Math.PI / 4), 5.2, 11, 4, [0.3, 0.32, 0.38], r);
        },
        rubble: (mb) => mb.blob(xform(B(0, 1, 5)), [8, 3, 11], [0.35, 0.33, 0.3], new RNG64(2), 0.4),
        onDestroy: () => fx.fire(B(0, 2, 0), 8, 45),
      });
    }
  }

  tower(p, h, hh, w, yaw, rng, glass) {
    const palette = glass ? [[0.35, 0.5, 0.62], [0.3, 0.42, 0.45], [0.55, 0.58, 0.62], [0.72, 0.66, 0.55], [0.22, 0.28, 0.35]]
      : [[0.85, 0.8, 0.72], [0.8, 0.82, 0.86], [0.9, 0.86, 0.8]];
    const c = palette[rng.int(palette.length)];
    const depth = w * rng.range(0.7, 1.0);
    const band = glass ? [0.12, 0.18, 0.25] : [0.2, 0.3, 0.4];
    const base = [p[0], h, p[1]];
    const B = (dx, dy, dz) => [base[0] + dx, base[1] + dy, base[2] + dz];
    const setback = glass && hh > 120 && rng.chance(0.5);
    const roofBox = rng.chance(0.6);
    const roofCol = [0.35, 0.35, 0.37];
    const draw = (mb) => {
      const h1 = setback ? hh * 0.65 : hh;
      mb.box(xform(B(0, -2 + h1 / 2, 0), yaw), [w, h1 + 4, depth], c, roofCol);
      const st = glass ? 4.2 : 3.4;
      for (let y = 3; y < h1 - 1; y += st) mb.box(xform(B(0, y, 0), yaw), [w + 0.2, 1.3, depth + 0.2], band);
      if (setback) {
        const h2 = hh - h1;
        mb.box(xform(B(0, h1 + h2 / 2, 0), yaw), [w * 0.65, h2, depth * 0.65], c, roofCol);
        for (let y2 = h1 + 2; y2 < hh - 1; y2 += st) mb.box(xform(B(0, y2, 0), yaw), [w * 0.65 + 0.2, 1.3, depth * 0.65 + 0.2], band);
      }
      if (roofBox) mb.box(xform(B(w * 0.15, hh + 1.5, 0), yaw), [w * 0.3, 3, depth * 0.3], [0.5, 0.5, 0.5]);
    };
    const rubble = (mb) => {
      const r = new RNG64(Math.abs(p[0] * 7 + p[1] * 3));
      const pile = Math.min(hh * 0.12, 18);
      for (let i = 0; i < 7; i++) {
        mb.blob(xform(B(r.range(-w / 2, w / 2), pile * 0.3, r.range(-depth / 2, depth / 2))),
          [r.range(w * 0.2, w * 0.4), r.range(pile * 0.3, pile * 0.7), r.range(depth * 0.2, depth * 0.4)], [0.33, 0.32, 0.31], r, 0.4, 0.3);
      }
      mb.box(xform(B(-w * 0.2, pile * 0.8, 0), yaw + 0.05), [w * 0.5, pile * 1.6, depth * 0.6], c.map((v) => v * 0.55));
    };
    const fx = this.effects, root = this.root;
    const roofTop = hh + (roofBox ? 3 : 0);
    this.prop(this.buildings, base, { h: [w / 2, roofTop / 2, depth / 2] }, B(0, roofTop / 2, 0), {
      yaw, health: 250 + hh * 6, kind: KIND.tower, draw, rubble,
      onDestroy: () => {
        if (fx.suppressed) return;
        // the tower pancakes down into its own dust cloud, leaning as it goes
        const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(c[0] * 0.8, c[1] * 0.8, c[2] * 0.8), roughness: 0.8 });
        const ghost = new THREE.Mesh(new THREE.BoxGeometry(w, hh, depth), m);
        ghost.position.set(base[0], base[1] + hh / 2, base[2]);
        ghost.rotation.y = yaw;
        ghost.castShadow = true;
        root.add(ghost);
        const fall = Math.min(2.5 + hh / 80, 6);
        const lx = (Math.random() - 0.5) * 0.5, lz = (Math.random() - 0.5) * 0.5;
        fx.anim(fall, (k) => {
          const e = k * k;
          ghost.position.y = base[1] + hh / 2 - hh * 1.02 * e;
          ghost.rotation.x = lx * k; ghost.rotation.z = lz * k;
        }, () => { root.remove(ghost); ghost.geometry.dispose(); m.dispose(); });
        fx.collapseDust(base, Math.max(w, depth), hh, fall);
        fx.fire(B(0, 3, 0), Math.min(w * 0.8, 18), 60);
        fx.spawnDebris(B(0, hh * 0.5, 0), 22, 20, 1.5);
        fx.explosion(B(0, hh * 0.3, 0), Math.min(hh * 0.25, 45), false, false);
      },
    });
  }

  buildCity() {
    const T = this.terrain, cc = T.cityCenter;
    if (!cc) return;
    const rng = new RNG64(8080);
    const R = T.cityRadius, block = 140;
    const count = Math.floor(R / block) + 1;
    const roadMB = new MeshBuilder();
    const asphalt = [0.16, 0.16, 0.17], line = [0.85, 0.8, 0.5];
    for (let axis = 0; axis < 2; axis++) {
      for (let k = -count; k <= count; k++) {
        const off = k * block - block / 2;
        let segStart = null;
        for (let t = -R; t <= R; t += 40) {
          const p = axis === 0 ? [cc[0] + off, cc[1] + t] : [cc[0] + t, cc[1] + off];
          const inside = T.cityWeight(p[0], p[1]) > 0.6;
          if (inside) {
            const h = Math.max(T.height(p[0], p[1]), 3);
            roadMB.box(xform([p[0], h + 0.1, p[1]]), axis === 0 ? [22, 0.4, 41] : [41, 0.4, 22], asphalt);
            if (Math.trunc(t / 20) % 2 === 0) roadMB.box(xform([p[0], h + 0.32, p[1]]), axis === 0 ? [0.4, 0.05, 12] : [12, 0.05, 0.4], line);
            if (!segStart) segStart = p;
          } else if (segStart) { this.roads.push([segStart, p]); segStart = null; }
        }
        if (segStart) this.roads.push([segStart, axis === 0 ? [cc[0] + off, cc[1] + R] : [cc[0] + R, cc[1] + off]]);
      }
    }
    const rn = roadMB.mesh(plainMaterial(0.95));
    rn.receiveShadow = true;
    this.root.add(rn);
    this.walkAreas.push([cc, R * 0.8]);
    const fx = this.effects;

    for (let bx = -count; bx <= count; bx++) {
      for (let bz = -count; bz <= count; bz++) {
        const bc = [cc[0] + bx * block, cc[1] + bz * block];
        const d = dist2(bc[0], bc[1], cc[0], cc[1]);
        if (d > R) continue;
        if (T.cityWeight(bc[0], bc[1]) < 0.75 || T.height(bc[0], bc[1]) < 3) continue;
        if (bx === 0 && bz === 0) continue;
        const k = 1 - d / R;
        const lots = rng.chance(0.4) ? 1 : rng.chance(0.5) ? 2 : 4;
        const sub = lots === 1 ? 0 : 27;
        for (let li = 0; li < lots; li++) {
          const o = lots === 1 ? [0, 0] : lots === 2 ? [li === 0 ? -sub : sub, 0] : [li % 2 === 0 ? -sub : sub, li < 2 ? -sub : sub];
          const p = [bc[0] + o[0], bc[1] + o[1]];
          const h = T.height(p[0], p[1]);
          if (h < 2) continue;
          const tall = 25 + 300 * k * k * rng.range(0.4, 1.1) + rng.range(0, 30);
          const w = lots === 1 ? rng.range(55, 85) : rng.range(34, 48);
          if (rng.chance(0.08) && k < 0.5) {
            for (let i = 0; i < 5; i++) {
              const tp = [p[0] + rng.range(-40, 40), p[1] + rng.range(-40, 40)];
              const th = T.height(tp[0], tp[1]);
              const seed = rng.next();
              const base = [tp[0], th, tp[1]];
              this.prop(this.vegetation, base, { r: 4 }, [base[0], base[1] + 6, base[2]], {
                health: 25, kind: KIND.tree,
                draw: (mb) => {
                  const r = new RNG64(seed);
                  mb.cylinder(xform(base), 0.4, 4, 5, [0.3, 0.2, 0.12], null, false);
                  mb.blob(xform([base[0], base[1] + 6, base[2]]), [4, 3.4, 4], [0.2, 0.38, 0.12], r);
                },
                onDestroy: (q) => fx.treeBurst(q, false),
              });
            }
            continue;
          }
          this.tower(p, h, tall, w, 0, rng, true);
        }
      }
    }
    // Neo Tower
    const th = T.height(cc[0], cc[1]);
    const base = [cc[0], th, cc[1]];
    const B = (dx, dy, dz) => [base[0] + dx, base[1] + dy, base[2] + dz];
    const spireH = 470;
    this.prop(this.buildings, base, { h: [30, 80, 30] }, B(0, 80, 0), {
      members: [[B(0, 225, 0), { h: [23, 65, 23] }, 0.26], [B(0, 335, 0), { h: [16, 45, 16] }, 0.52], [B(0, 425, 0), { h: [5, 45, 5] }, 0]],
      health: 9000, kind: KIND.tower,
      draw: (mb) => {
        const r = new RNG64(9);
        const glassC = [0.28, 0.45, 0.6], band = [0.1, 0.16, 0.22];
        [[160, 60], [130, 46], [90, 32]].forEach(([hh, w], i) => {
          const y0 = [0, 160, 290][i];
          mb.box(xform(B(0, y0 + hh / 2, 0), i * 0.26), [w, hh, w], glassC, [0.4, 0.4, 0.42]);
          for (let yy = y0 + 3; yy < y0 + hh - 2; yy += 4.5) mb.box(xform(B(0, yy, 0), i * 0.26), [w + 0.3, 1.2, w + 0.3], band);
        });
        mb.cone(xform(B(0, 380, 0)), 8, spireH - 380, 8, [0.8, 0.82, 0.85], r);
      },
      rubble: (mb) => {
        const r = new RNG64(10);
        for (let i = 0; i < 10; i++) mb.blob(xform(B(r.range(-40, 40), 8, r.range(-40, 40))), [r.range(12, 25), r.range(6, 16), r.range(12, 25)], [0.3, 0.3, 0.3], r, 0.4, 0.3);
      },
      onDestroy: () => {
        for (let k = 0; k < 5; k++) fx.explosion(B(0, k * 80 + 20, 0), 70, false, k === 0);
        fx.fire(B(0, 5, 0), 30, 90);
      },
    });
    this.landmarks.push({ name: 'Neo Tower', pos: B(0, 300, 0) });

    // stadium
    const sp = [cc[0] + R * 0.55, cc[1] - R * 0.35];
    const sh = T.height(sp[0], sp[1]);
    if (sh > 3) {
      const sb = [sp[0], sh, sp[1]];
      const S = (dx, dy, dz) => [sb[0] + dx, sb[1] + dy, sb[2] + dz];
      const stands = [];
      for (let k = 1; k < 20; k++) { const a = (k / 20) * 2 * Math.PI; stands.push([S(Math.cos(a) * 110, 12, Math.sin(a) * 75), { h: [16, 12, 11] }, -a]); }
      this.prop(this.buildings, sb, { h: [16, 12, 11] }, S(110, 12, 0), {
        members: stands, health: 3000, kind: KIND.structure,
        draw: (mb) => {
          mb.box(xform(S(0, 0.3, 0)), [150, 0.6, 95], [0.22, 0.5, 0.2]);
          for (let k = 0; k < 40; k++) {
            const a = (k / 40) * 2 * Math.PI;
            mb.box(xform(S(Math.cos(a) * 110, 12, Math.sin(a) * 75), -a), [14, 24, 20], k % 2 === 0 ? [0.85, 0.85, 0.88] : [0.2, 0.35, 0.7]);
          }
        },
        rubble: (mb) => {
          const r = new RNG64(11);
          for (let i = 0; i < 12; i++) { const a = r.range(0, 6.28); mb.blob(xform(S(Math.cos(a) * 105, 3, Math.sin(a) * 72)), [12, 5, 12], [0.3, 0.3, 0.3], r); }
        },
        onDestroy: () => fx.fire(sb, 25, 60),
      });
      this.landmarks.push({ name: 'Bay Stadium', pos: S(0, 20, 0) });
      this.walkAreas.push([sp, 160]);
    }
    // ferris wheel on the waterfront
    let best = null;
    for (let k = 0; k < 72 && !best; k++) {
      const a = (k / 72) * 6.28;
      for (let rr = R * 0.5; rr <= R * 1.1; rr += 60) {
        const p = [cc[0] + Math.cos(a) * rr, cc[1] + Math.sin(a) * rr];
        const h = T.height(p[0], p[1]);
        if (h > 3 && h < 25 && T.height(p[0] + 60, p[1]) < 0) { best = p; break; }
      }
    }
    if (best) {
      const fp = best, fh = T.height(fp[0], fp[1]);
      const hub = new THREE.Group();
      hub.position.set(fp[0], fh + 55, fp[1]);
      const wheel = new MeshBuilder();
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * 2 * Math.PI;
        wheel.box(xform([Math.cos(a) * 25, Math.sin(a) * 25, 0], 0, 0, a), [1, 50, 1], [0.9, 0.9, 0.92]);
        wheel.box(xform([Math.cos(a) * 50, Math.sin(a) * 50, 0], 0, 0, a + Math.PI / 2), [0.8, 13.5, 1.6], [0.9, 0.9, 0.92]);
        wheel.box(xform([Math.cos(a) * 50, Math.sin(a) * 50 - 3, 0]), [3, 3, 3], k % 3 === 0 ? [0.9, 0.2, 0.2] : k % 3 === 1 ? [0.95, 0.8, 0.1] : [0.2, 0.5, 0.9]);
      }
      const wn = wheel.mesh(plainMaterial(0.5));
      wn.castShadow = true;
      hub.add(wn);
      this.spinners.push([wn, 'z', (Math.PI * 2) / 90]);
      const legs = new MeshBuilder();
      for (const s of [-1, 1]) {
        legs.box(xform([fp[0] - 18, fh + 27, fp[1] + s * 6], 0, 0, -0.33), [1.6, 58, 1.6], [0.8, 0.8, 0.82]);
        legs.box(xform([fp[0] + 18, fh + 27, fp[1] + s * 6], 0, 0, 0.33), [1.6, 58, 1.6], [0.8, 0.8, 0.82]);
      }
      const ln = legs.mesh(plainMaterial(0.5));
      this.root.add(ln, hub);
      this.targets.add([fp[0], fh + 55, fp[1]], { h: [54, 54, 2.5] }, {
        health: 1500, kind: KIND.structure, onDestroy: (p) => {
          hub.visible = false; ln.visible = false;
          fx.explosion(p, 40, false, false);
          fx.spawnDebris(p, 20, 18, 1.2);
        },
      });
      this.landmarks.push({ name: 'Waterfront Ferris Wheel', pos: [fp[0], fh + 55, fp[1]] });
    }
  }

  buildLighthouse() {
    const T = this.terrain;
    let best = null, bestH = -1;
    const rng = new RNG64(55 + T.map);
    for (let i = 0; i < 6000; i++) {
      const q = [rng.range(-7000, 7000), rng.range(-7000, 7000)];
      const h = T.height(q[0], q[1]);
      if (!(h > 8 && h < 40 && T.normal(q[0], q[1])[1] > 0.94)) continue;
      if (!(T.height(q[0] + 120, q[1]) < -2 || T.height(q[0] - 120, q[1]) < -2 || T.height(q[0], q[1] + 120) < -2 || T.height(q[0], q[1] - 120) < -2)) continue;
      if (T.airportWeight(q[0], q[1]) > 0.01 || T.cityWeight(q[0], q[1]) > 0.01) continue;
      if (h > bestH) { bestH = h; best = q; }
    }
    if (!best) return;
    this.landmarks.push({ name: 'Lighthouse', pos: [best[0], bestH + 20, best[1]] });
    const base = [best[0], bestH, best[1]];
    const B = (dy) => [base[0], base[1] + dy, base[2]];
    const fx = this.effects;
    this.prop(this.buildings, base, { h: [3.3, 15.5, 3.3] }, B(14.5), {
      health: 500, kind: KIND.tower,
      draw: (mb) => {
        for (let i = 0; i < 6; i++) {
          const c = i % 2 === 0 ? [0.95, 0.95, 0.95] : [0.8, 0.1, 0.08];
          mb.cylinder(xform(B(-1 + i * 4.5)), 3.2 - i * 0.2, 4.5, 14, c, 3.0 - i * 0.2);
        }
        mb.cylinder(xform(B(26)), 2.1, 2.6, 12, [0.9, 0.95, 0.7]);
        mb.cone(xform(B(28.6)), 2.6, 2.2, 12, [0.15, 0.15, 0.15], new RNG64(3));
      },
      rubble: (mb) => mb.cylinder(xform(B(-1)), 3.2, 5, 14, [0.5, 0.48, 0.46], 2.2),
      onDestroy: () => fx.fire(B(4), 5, 40),
    });
  }

  // ---------- airports ----------
  /** Registers meshes as a target that slumps into smoke when destroyed. `center` is in the airport frame. */
  destructible(meshes, base, center, half, health, kind, fireSize) {
    const c = base.localToWorld(new THREE.Vector3(...center));
    const radius = Math.max(half[0], half[2]);
    const fx = this.effects;
    this.targets.add([c.x, c.y, c.z], { h: half }, {
      yaw: base.rotation.y, health, kind, onDestroy: (p) => {
        for (const n of meshes) {
          const s0 = n.scale.clone(), y0 = n.position.y;
          n.material = n.material.clone();
          n.material.color.multiplyScalar(0.25);
          fx.anim(0.6, (k) => { n.scale.copy(s0).multiplyScalar(1 - 0.75 * k); n.position.y = y0 - radius * 0.4 * k; });
        }
        fx.explosion(p, Math.max(radius, 12), false, true);
        fx.fire(p, fireSize, 50);
      },
    });
  }

  buildAirport(ap) {
    const base = new THREE.Group();
    base.position.set(ap.cx, ap.elevation, ap.cz);
    base.rotation.y = ap.alongX ? -Math.PI / 2 : 0;
    this.root.add(base);
    base.updateMatrixWorld(true);
    const L = ap.length, W = ap.width;
    const hdgStart = ap.alongX ? '09' : '36', hdgFar = ap.alongX ? '27' : '18';
    const flat = (w, l, mat, x, y, z, ry = 0) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), mat);
      m.rotation.set(-Math.PI / 2, 0, 0);
      const holder = new THREE.Group();
      holder.add(m);
      holder.position.set(x, y, z);
      holder.rotation.y = ry;
      m.receiveShadow = true;
      base.add(holder);
      return holder;
    };
    const asphalt = (tex, repeatV = 1) => {
      tex.repeat.set(1, repeatV);
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0, envMapIntensity: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    };
    const endLen = 150;
    flat(W, endLen, asphalt(runwayTexture(true, hdgStart)), 0, 0.3, L / 2 - endLen / 2);
    flat(W, endLen, asphalt(runwayTexture(true, hdgFar)), 0, 0.3, -L / 2 + endLen / 2, Math.PI);
    const midLen = L - endLen * 2;
    flat(W, midLen, asphalt(runwayTexture(false, ''), midLen / 60), 0, 0.3, 0);

    const tarmac = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.27, 0.27, 0.28), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const concrete = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.55, 0.55, 0.53), roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const taxiX = W / 2 + 55;
    flat(16, L - 120, tarmac, taxiX, 0.22, 0);
    for (const zc of [L / 2 - 70, -L / 2 + 70, 0]) flat(taxiX - W / 2 + 8, 16, tarmac, W / 2 + (taxiX - W / 2) / 2, 0.21, zc);
    const apronW = 110, apronL = Math.min(360, L * 0.4);
    const apronX = taxiX + 8 + apronW / 2;
    flat(apronW, apronL, concrete, apronX, 0.2, 0);
    this.walkAreas.push([ap.world(0, apronX), 120]);

    const shed = pbr([0.72, 0.74, 0.76], 0.45, 0.6), wall = pbr([0.9, 0.9, 0.88], 0.7), dark = pbr([0.12, 0.13, 0.15], 0.6);
    const glassM = pbr([0.1, 0.2, 0.28], 0.08, 0.8);
    const mesh = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; base.add(o); return o; };
    const hangarX = apronX + apronW / 2 + 16;
    const count = ap.length > 1200 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const z = (i - Math.floor((count - 1) / 2)) * 42 - (count === 2 ? 21 : 0);
      const g = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(24, 8, 32), shed); box.position.set(0, 4, 0);
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 32, 24), shed);
      arch.rotation.x = Math.PI / 2; arch.position.set(0, 8, 0); arch.scale.set(1, 1, 0.55);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.3, 7, 26), dark); door.position.set(-12.05, 3.6, 0);
      g.add(box, arch, door);
      const baked = bakeStatic(g, 0.5, 0.4);
      baked.position.set(hangarX, 0, z);
      baked.castShadow = baked.receiveShadow = true;
      base.add(baked);
      this.destructible([baked], base, [hangarX, 7.5, z], [12.2, 7.5, 16], 600, KIND.structure, 12);
    }
    const tz = apronL / 2 + 30;
    {
      const g = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 20, 14), wall); shaft.position.y = 10;
      const cab = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 4, 16), glassM); cab.position.y = 22;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(1, 5.8, 1.6, 16), dark); cap.position.y = 24.8;
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), emissive([1, 0.3, 0.1])); beacon.position.y = 26;
      g.add(shaft, cab, cap, beacon);
      const baked = bakeStatic(g, 0.5, 0.3);
      baked.position.set(apronX, 0, tz);
      baked.castShadow = baked.receiveShadow = true;
      base.add(baked);
      this.destructible([baked], base, [apronX, 13, tz], [5, 13, 5], 450, KIND.tower, 6);
    }
    {
      const g = new THREE.Group();
      const term = new THREE.Mesh(new THREE.BoxGeometry(18, 9, 60), wall);
      const band = new THREE.Mesh(new THREE.BoxGeometry(18.3, 2.6, 60.3), glassM); band.position.y = 0.8;
      g.add(term, band);
      const baked = bakeStatic(g, 0.6, 0.2);
      const tp = [apronX + apronW / 2 + 14, 4.5, -apronL / 2 + 10];
      baked.position.set(...tp);
      baked.castShadow = baked.receiveShadow = true;
      base.add(baked);
      this.destructible([baked], base, tp, [9.2, 4.6, 30.2], 700, KIND.structure, 14);
    }
    // windsock
    const pole = mesh(new THREE.CylinderGeometry(0.15, 0.15, 7, 6), shed, -W / 2 - 30, 3.5, L / 2 - 260);
    const pivot = new THREE.Group();
    pivot.position.set(pole.position.x, pole.position.y + 3.3, pole.position.z);
    base.add(pivot);
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.7, 4, 10), pbr([1, 0.45, 0.05], 0.8));
    sock.rotation.x = Math.PI / 2;
    sock.position.z = 2;
    sock.castShadow = true;
    const droop = new THREE.Group();
    droop.add(sock);
    pivot.add(droop);
    this.windsocks.push({ pivot, droop, baseYaw: base.rotation.y });
    // fuel tanks
    for (let i = 0; i < 2; i++) {
      const tank = mesh(new THREE.CylinderGeometry(3, 3, 6, 16), wall, hangarX + 4, 3, -apronL / 2 - 18 - i * 8);
      const c = base.localToWorld(tank.position.clone());
      const fx = this.effects;
      this.targets.add([c.x, c.y, c.z], { h: [3, 3, 3] }, {
        health: 80, kind: KIND.structure, onDestroy: (p) => { tank.visible = false; fx.explosion(p, 30, false, true); fx.fire(p, 10, 70); },
      });
    }
    // parked planes
    const tints = [[0.55, 0.8, 1.0], [1.0, 0.92, 0.5], [0.7, 1.0, 0.7]];
    for (let i = 0; i < (ap.length > 1200 ? 3 : 1); i++) {
      const pm = new AircraftModel({ primary: [0.1, 0.25, 0.7], tint: tints[i % 3], lowDetail: true });
      pm.update(0, 0, 0, 0, 0, 0, 1, 0);
      pm.propDisc.visible = false;
      const baked = bakeStatic(pm.node, 0.35, 0.05);
      baked.position.set(apronX + 20, 1.7, i * 22 - 30);
      baked.rotation.y = Math.PI / 2 + 0.2;
      baked.castShadow = true; baked.receiveShadow = true;
      base.add(baked);
      const c = base.localToWorld(baked.position.clone());
      const fx = this.effects;
      this.targets.add([c.x, c.y - 0.3, c.z], { h: [5.1, 1.3, 4.1] }, {
        yaw: base.rotation.y + Math.PI / 2 + 0.2, health: 60, kind: KIND.aircraft, onDestroy: (p) => {
          baked.visible = false;
          fx.explosion(p, 16, false, true); fx.fire(p, 5, 40); fx.spawnDebris(p, 12, 14, 0.6);
        },
      });
    }
    // runway & approach lights
    const lights = new MeshBuilder();
    for (let z = -L / 2; z <= L / 2; z += 60) for (const sx of [-1, 1]) lights.box(xform([sx * (W / 2 + 1.5), 0.55, z]), [0.45, 0.45, 0.45], [1, 0.95, 0.8]);
    for (let i = 0; i < 10; i++) {
      const x = -W / 2 + (i * W) / 9;
      lights.box(xform([x, 0.55, L / 2 + 2]), [0.5, 0.5, 0.5], [0.2, 1, 0.3]);
      lights.box(xform([x, 0.55, -L / 2 - 2]), [0.5, 0.5, 0.5], [1, 0.15, 0.1]);
    }
    for (let k = 1; k <= 8; k++) for (let i = -2; i <= 2; i++) lights.box(xform([i * 3, 1.0, L / 2 + k * 30]), [0.5, 0.5, 0.5], [1, 1, 0.9]);
    const lm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.6, 1.6), vertexColors: true });
    base.add(lights.mesh(lm));
  }

  // ---------- landmarks ----------
  search(rng, ok, tries = 20000) {
    for (let i = 0; i < tries; i++) {
      const x = rng.range(-7200, 7200), z = rng.range(-7200, 7200);
      if (ok(x, z, this.terrain.height(x, z))) return [x, z];
    }
    return null;
  }

  buildLandmarks() {
    const T = this.terrain;
    const rng = new RNG64(2024 + T.map);
    const taken = this.landmarks.map((l) => [l.pos[0], l.pos[2]]);
    const farFromOthers = (x, z) => taken.every((t) => dist2(t[0], t[1], x, z) > 1500) && this.landmarks.every((l) => dist2(l.pos[0], l.pos[2], x, z) > 1500);
    // mountain summit: highest grid point, with a cairn and flag
    let bestI = 0;
    const H = T.heights;
    for (let i = 0; i < H.length; i++) if (H[i] > H[bestI]) bestI = i;
    const sx = -T.half + (bestI % T.n) * T.cell, sz = -T.half + Math.floor(bestI / T.n) * T.cell;
    const sh = T.height(sx, sz);
    const mb = new MeshBuilder();
    mb.blob(xform([sx, sh + 1, sz]), [3, 2.2, 3], [0.45, 0.43, 0.4], rng);
    mb.cylinder(xform([sx, sh, sz]), 0.12, 9, 5, [0.8, 0.8, 0.8]);
    mb.box(xform([sx + 1.4, sh + 8, sz]), [2.6, 1.6, 0.08], [0.85, 0.1, 0.1]);
    this.landmarks.push({ name: ['Mount Aria Summit', 'Red Mesa Summit', 'Frost Peak', 'Hilltop Lookout'][T.map], pos: [sx, sh + 10, sz] });
    // shipwreck on a shallow reef
    let p = this.search(rng, (x, z, h) => h > -9 && h < -4 && Math.hypot(x, z) > 4500 && farFromOthers(x, z));
    if (p) {
      const yaw = rng.range(0, 6.28);
      const hull = [0.35, 0.18, 0.1], deck = [0.4, 0.32, 0.22];
      const base = [p[0], -1.8, p[1]];
      mb.box(xform(base, yaw, 0.08, 0.35), [8, 6, 34], hull, deck);
      mb.box(xform([base[0], base[1] + 3.5, base[2]], yaw, 0.08, 0.35), [5, 3, 8], [0.55, 0.5, 0.45]);
      mb.cylinder(xform([base[0], base[1] + 3, base[2]], yaw, 0.1, 0.45), 0.35, 16, 6, hull);
      this.landmarks.push({ name: 'Wreck of the Merriweather', pos: base });
    }
    // sea arch
    p = this.search(rng, (x, z, h) => h > -5 && h < -1.5 && farFromOthers(x, z) && T.airportWeight(x, z) < 0.01);
    if (p) {
      const yaw = rng.range(0, 6.28);
      const rock = [0.55, 0.5, 0.44];
      const right = [Math.cos(yaw), 0, Math.sin(yaw)];
      for (const side of [-1, 1]) mb.blob(xform([p[0] + right[0] * side * 22, 10, p[1] + right[2] * side * 22], yaw), [9, 22, 10], rock, rng, 0.25, 0.18);
      mb.blob(xform([p[0], 34, p[1]], yaw), [34, 9, 11], rock.map((v) => v * 1.05), rng, 0.2, 0.18);
      mb.blob(xform([p[0], 41, p[1]], yaw), [18, 4, 8], [0.3, 0.45, 0.18], rng);
      this.landmarks.push({ name: 'Sea Arch', pos: [p[0], 25, p[1]] });
    }
    // radio mast on a hill
    p = this.search(rng, (x, z, h) => h > 170 && h < 340 && T.normal(x, z)[1] > 0.93 && T.airportWeight(x, z) < 0.01 && farFromOthers(x, z));
    if (p) {
      const h = T.height(p[0], p[1]) - 1, Hm = 110;
      for (let k = 0; k < 11; k++) {
        const y0 = (k * Hm) / 11;
        const w = 3.2 * (1 - (y0 / Hm) * 0.7);
        const c = k % 2 === 0 ? [0.85, 0.12, 0.1] : [0.95, 0.95, 0.95];
        for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) mb.box(xform([p[0] + dx * w, h + y0 + Hm / 22, p[1] + dz * w]), [0.5, Hm / 11, 0.5], c);
        mb.box(xform([p[0], h + y0 + 0.3, p[1]]), [w * 2, 0.35, 0.35], c);
        mb.box(xform([p[0], h + y0 + 0.3, p[1]]), [0.35, 0.35, w * 2], c);
      }
      mb.box(xform([p[0] + 12, h + 2, p[1]]), [8, 4, 6], [0.8, 0.8, 0.78]);
      const bm = new THREE.MeshBasicMaterial({ color: srgb(1, 0.1, 0.05), transparent: true });
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.2, 10, 8), bm);
      beacon.position.set(p[0], h + Hm + 1, p[1]);
      this.root.add(beacon);
      let bt = 0;
      this.blinkers.push({ update: (dt) => { bt = (bt + dt) % 1.6; bm.opacity = bt < 0.65 ? 1 : 0.05; } });
      this.landmarks.push({ name: 'Radio Mast', pos: [p[0], h + 60, p[1]] });
    }
    // windmill on a rise outside town
    p = this.search(rng, (x, z, h) => {
      const d = dist2(x, z, this.townCenter[0], this.townCenter[1]);
      const d0 = T.map === CITY ? T.cityRadius + 500 : 950;
      return d > d0 && d < d0 + 800 && h > 12 && h < 120 && T.normal(x, z)[1] > 0.96 && T.airportWeight(x, z) < 0.01;
    });
    if (p) {
      const h = T.height(p[0], p[1]) - 1;
      mb.cylinder(xform([p[0], h, p[1]]), 4.5, 16, 10, [0.95, 0.93, 0.88], 3);
      mb.cone(xform([p[0], h + 16, p[1]]), 3.6, 4.5, 10, [0.35, 0.3, 0.28], rng);
      const hub = new THREE.Group();
      hub.position.set(p[0], h + 15, p[1] - 4);
      const bmb = new MeshBuilder();
      for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2; bmb.box(xform([Math.cos(a) * 7, Math.sin(a) * 7, 0], 0, 0, a), [14, 1.8, 0.2], [0.9, 0.88, 0.8]); }
      bmb.cylinder(xform([0, 0, 0], 0, Math.PI / 2), 0.8, 1.5, 8, [0.3, 0.25, 0.2]);
      const blades = bmb.mesh(plainMaterial(0.85));
      blades.castShadow = true;
      hub.add(blades);
      this.spinners.push([blades, 'z', -(Math.PI * 2) / 9]);
      this.root.add(hub);
      this.landmarks.push({ name: 'Old Windmill', pos: [p[0], h + 12, p[1]] });
    }
    const n = mb.mesh(plainMaterial(0.85));
    n.castShadow = true; n.receiveShadow = true;
    this.root.add(n);
  }

  // ---------- clouds ----------
  buildClouds() {
    const T = this.terrain;
    const rng = new RNG64(777 + T.map);
    const count = T.map === DESERT ? 30 : 70;
    this.cloudPuffs = [];
    for (let i = 0; i < count; i++) {
      const a = rng.range(0, 6.28), r = Math.sqrt(rng.float()) * 11000;
      const c = [Math.cos(a) * r, rng.range(1000, 1700) + (T.map === ARCTIC ? 700 : 0), Math.sin(a) * r];
      const puffs = 5 + rng.int(7);
      const spread = rng.range(160, 380);
      for (let k = 0; k < puffs; k++) {
        const s = rng.range(220, 460);
        const tile = rng.int(4);   // the original picks the texture before the position
        this.cloudPuffs.push({
          p: [c[0] + rng.range(-spread, spread), c[1] + rng.range(-40, 60), c[2] + rng.range(-spread, spread)], w: s * 1.5, h: s, tile, d: 0,
        });
      }
    }
    this.cloudBB = new Billboards(this.cloudPuffs.length, cloudAtlas(), { renderOrder: 10 });
    this.root.add(this.cloudBB.mesh);
    this.cloudTint = [1, 1, 1];
    this.cloudFrame = 0;
    this.updateClouds(new THREE.Vector3(0, 0, 0), true);
  }

  tintClouds(c) { this.cloudTint = c; this.cloudFrame = 0; }

  updateClouds(cam, force = false) {
    if (!this.cloudBB || !cam) return;
    if (!force && this.cloudFrame++ % 8 !== 0) return;
    const P = this.cloudPuffs;
    for (const q of P) q.d = (q.p[0] - cam.x) ** 2 + (q.p[1] - cam.y) ** 2 + (q.p[2] - cam.z) ** 2;
    P.sort((a, b) => b.d - a.d);
    const t = this.cloudTint;
    for (let i = 0; i < P.length; i++) {
      const q = P[i];
      // fade puffs that get very close so flying through a cloud doesn't flash
      const a = Math.min(1, Math.sqrt(q.d) / (q.h * 0.6));
      this.cloudBB.set(i, q.p[0], q.p[1], q.p[2], q.w, q.h, t[0] * 0.86, t[1] * 0.85, t[2] * 0.84, a, 0, q.tile);
    }
    this.cloudBB.commit(P.length);
  }

  /** Point every windsock downwind; `from` is where the wind blows from (radians, 0 = north). */
  updateWindsocks(from, speed, time) {
    const flutter = Math.sin(time * 7) * 0.05 * Math.min(speed / 5, 1);
    for (const w of this.windsocks) {
      const downwind = from + Math.PI;
      // world yaw → local yaw (the airport frame may be turned)
      w.pivot.rotation.y = -downwind + Math.PI + flutter - w.baseYaw;
      w.droop.rotation.x = (1 - Math.min(speed / 12, 1)) * 1.3;
    }
  }

  dispose() {
    this.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { if (m.map) m.map.dispose(); m.dispose(); } }
    });
  }
}
