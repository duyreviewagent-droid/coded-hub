// Procedural vehicle models (CarModel.swift), same geometry and materials as the Mac app. The player's car
// is built from real materials; traffic cars are baked into one geometry per kind (a per-vertex PBR group for
// every plain material, plus paint / rim / plate / trailer / decal groups with the real textured materials)
// and cloned with their paint swapped, so a traffic car costs 3-5 draw calls instead of ~20.
import * as THREE from '../three/three.module.js';
import { smoothstep, mix } from './util.js';
import { MeshBuilder, MultiMesh, M4, V } from './mesh.js';
import { K, KindInfo, BodySpec } from './vehicle.js';
import { TexCache, Signs, tex } from './textures.js';

export const PAINTS = [
  ['Glacier White', [0.74, 0.75, 0.76]], ['Midnight Black', [0.025, 0.025, 0.03]], ['Silver Metallic', [0.62, 0.63, 0.65]],
  ['Graphite Grey', [0.22, 0.23, 0.25]], ['Deep Blue', [0.04, 0.1, 0.3]], ['Candy Red', [0.55, 0.03, 0.03]],
  ['Forest Green', [0.05, 0.18, 0.1]], ['Desert Sand', [0.62, 0.55, 0.42]], ['Sky Blue', [0.3, 0.5, 0.72]],
  ['Sunset Orange', [0.85, 0.32, 0.05]], ['Burgundy', [0.25, 0.03, 0.06]], ['Champagne', [0.66, 0.6, 0.5]],
];
export const TRAFFIC_COLOR_WEIGHTS = [26, 20, 16, 16, 7, 7, 2, 2, 1.5, 0.8, 1, 1.5];
const SOLID = new Set([0, 1, 5, 9]);

export const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
const sgnpow = (v, e) => (v < 0 ? -Math.pow(-v, e) : Math.pow(v, e));

/// Material descriptors: real materials for the player, flat colours for baked traffic.
function descs(night) {
  return {
    glass: { c: [0.015, 0.02, 0.025], r: 0.04, m: 0, clear: 1 },
    trim: { c: [0.03, 0.03, 0.035], r: 0.55, m: 0 },
    dark: { c: [0.012, 0.012, 0.014], r: 0.8, m: 0 },
    chrome: { c: [0.9, 0.9, 0.92], r: 0.12, m: 1 },
    // tyre albedo averages 0.041 (tireTex); baked traffic uses that flat value
    tire: { c: [0.041, 0.041, 0.041], r: 0.9, m: 0, tex: 'tire', ns: 0.6 },
    rim: { c: [0.55, 0.55, 0.57], r: 0.3, m: 0.8, tex: 'rim', ns: 0.8 },
    head: { c: [0.85, 0.87, 0.9], r: 0.05, m: 0.6, em: night ? [1, 0.97, 0.9] : null, emI: night ? 8 : 0 },
    tail: { c: [0.35, 0.02, 0.02], r: 0.15, m: 0, em: [0.9, 0.04, 0.02], emI: night ? 1.5 : 0.15 },
    plate: { c: [0.85, 0.85, 0.88], r: 0.4, m: 0, tex: 'plate', ns: 0.3 },
    interior: { c: [0.13, 0.125, 0.12], r: 0.9, m: 0 },
    dash: { c: [0.05, 0.05, 0.055], r: 0.85, m: 0, tex: 'dash', ns: 1 },
    trailer: { c: [0.66, 0.66, 0.65], r: 0.5, m: 0, tex: 'trailer', ns: 1 },
    leather: { c: [0.04, 0.04, 0.045], r: 0.5, m: 0 },
    pwhite: { c: [0.85, 0.86, 0.87], r: 0.35, m: 0 },
    decal: { c: [0.8, 0.8, 0.82], r: 0.35, m: 0, tex: 'decal', clamp: true },
    lens: { c: [0.2, 0.2, 0.25], r: 0.1, m: 0.2 },
  };
}

const glowMats = {};
function glow(name) {
  if (!glowMats[name]) {
    const c = { brake: [1, 0.06, 0.03], sig: [1, 0.55, 0.05], rev: [1, 1, 0.97], red: [1, 0.05, 0.05], blue: [0.1, 0.3, 1] }[name];
    glowMats[name] = new THREE.MeshBasicMaterial({ color: srgb(...c).multiplyScalar(name === 'rev' ? 1 : 1.6) });
  }
  return glowMats[name];
}

export class CarRig {
  constructor(spec) {
    this.spec = spec;
    this.node = new THREE.Group();
    this.body = new THREE.Group();
    this.body.name = 'body';
    this.node.add(this.body);
    this.wheels = [];
    this.brakeGlow = []; this.leftSig = []; this.rightSig = []; this.reverseGlow = []; this.headGlow = []; this.flashR = []; this.flashB = [];
    this.interior = null; this.steeringWheel = null; this.rider = null; this.headlight = null;
    this.eye = V(0, 1, 0);
    this.spinAngle = 0;
    this.paint = null;       // THREE.Color of the paint (for debris)
    this.kind = spec.kind;
    this.baked = null;       // traffic: the merged mesh
    this.rimSpin = null;     // traffic: uniform turning the baked rims' spoke pattern
  }
  static setVis(list, on) { for (const n of list) if (n.visible !== on) n.visible = on; }
  setBrake(on) { CarRig.setVis(this.brakeGlow, on); }
  setSignals(l, r) { CarRig.setVis(this.leftSig, l); CarRig.setVis(this.rightSig, r); }
  setReverse(on) { CarRig.setVis(this.reverseGlow, on); }
  setHeadlights(on) { CarRig.setVis(this.headGlow, on); }
  roll(distance, steer) {
    this.spinAngle = (this.spinAngle - distance / this.spec.wheelR) % (2 * Math.PI);
    for (const w of this.wheels) {
      w.spin.rotation.x = this.spinAngle;
      if (w.front) w.pivot.rotation.y = -steer;
    }
    if (this.rimSpin) this.rimSpin.value = this.spinAngle;
  }
  cloneRig() {
    const n = this.node.clone();
    const r = new CarRig(this.spec);
    r.node = n;
    r.body = n.getObjectByName('body');
    r.paint = this.paint;
    const find = name => { const out = []; n.traverse(c => { if (c.name === name) out.push(c); }); return out; };
    r.brakeGlow = find('brake'); r.leftSig = find('sigL'); r.rightSig = find('sigR'); r.reverseGlow = find('rev'); r.headGlow = find('headbeam');
    r.flashR = find('lbR'); r.flashB = find('lbB');
    r.rider = n.getObjectByName('rider') || null;
    const b = n.getObjectByName('baked');
    if (b) r.baked = b;
    return r;
  }
}

// ---- traffic bake materials ----

/// Plain materials folded into one group: colour, roughness, metalness, clear coat and emission per vertex.
function litBakeMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0 });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aux;\nattribute vec3 emis;\nvarying vec4 vAux;\nvarying vec3 vEmis;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAux = aux; vEmis = emis;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vAux;\nvarying vec3 vEmis;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vAux.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vAux.y;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat = vAux.z;\n#endif')
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vEmis;');
  };
  m.customProgramCacheKey = () => 'cs-baked-lit';
  return m;
}

/// The real alloy material, with the spoke pattern turned in the shader by the car's wheel angle
/// (aux.x holds +1/-1 for the side, since left wheels are mirrored). One per traffic car; they all share
/// one compiled program.
function spinRimMaterial(base, uSpin) {
  const m = base.clone();
  m.onBeforeCompile = sh => {
    sh.uniforms.uSpin = uSpin;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aux;
uniform float uSpin;
vec2 spinUv(vec2 t) { float a = -uSpin * aux.x; float c = cos(a), s = sin(a); vec2 p = vec2(t.x - 0.5, 0.5 - t.y);
  p = vec2(c * p.x - s * p.y, s * p.x + c * p.y); return vec2(0.5 + p.x, 0.5 - p.y); }`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
#ifdef USE_MAP
vMapUv = spinUv(vMapUv);
#endif
#ifdef USE_NORMALMAP
vNormalMapUv = spinUv(vNormalMapUv);
#endif
#ifdef USE_ROUGHNESSMAP
vRoughnessMapUv = spinUv(vRoughnessMapUv);
#endif
#ifdef USE_METALNESSMAP
vMetalnessMapUv = spinUv(vMetalnessMapUv);
#endif`);
  };
  m.customProgramCacheKey = () => 'cs-spin-rim';
  return m;
}

const TEXTURED = new Set(['paint', 'rim', 'plate', 'trailer', 'decal']);

/// Builds and caches vehicle models.
export class CarFactory {
  constructor(night) {
    this.night = night;
    this.D = descs(night);
    this.cache = new Map();      // traffic prototypes, one per kind (paint is swapped per clone)
    this.mats = {};
    this.paintMats = new Map();
    this.texmaps = {
      tire: TexCache.tire, rim: TexCache.rim, dash: TexCache.dash, trailer: TexCache.trailer,
      plate: { map: tex(Signs.plate(), { repeat: false }), normal: null, rough: null },
      decal: { map: tex(Signs.doorDecal(), { repeat: false }), normal: null, rough: null },
    };
    this.mLit = litBakeMaterial();
    this.mBeam = new THREE.MeshBasicMaterial({ map: TexCache.beam, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.35, color: 0xffffff });
    this.mTailPool = new THREE.MeshBasicMaterial({ map: TexCache.pool, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.35, color: srgb(1, 0.1, 0.05) });
  }

  /// CarFactory.paint: clear-coated paint, metallic unless it's one of the solid colours.
  paintMat(c, metallic) {
    const key = c.join(',') + (metallic ? 'm' : 's');
    if (!this.paintMats.has(key)) {
      this.paintMats.set(key, new THREE.MeshPhysicalMaterial({ color: srgb(...c), metalness: metallic ? 0.45 : 0.04, roughness: metallic ? 0.34 : 0.4, clearcoat: 0.55, clearcoatRoughness: 0.06 }));
    }
    return this.paintMats.get(key);
  }

  /// Real material for a descriptor name (shared).
  mat(name, paintColor, metallic) {
    if (name === 'paint') return this.paintMat(paintColor, metallic);
    if (this.mats[name]) return this.mats[name];
    const d = this.D[name];
    const o = { color: srgb(...d.c), roughness: d.r, metalness: d.m };
    let m;
    if (d.clear) m = new THREE.MeshPhysicalMaterial({ ...o, clearcoat: 1, clearcoatRoughness: 0 });
    else m = new THREE.MeshStandardMaterial(o);
    if (d.tex) {
      const t = this.texmaps[d.tex];
      m.map = t.map; m.color.set(0xffffff);
      if (t.normal) { m.normalMap = t.normal; m.normalScale.set(d.ns ?? 1, d.ns ?? 1); }
      if (t.rough) {
        m.roughnessMap = t.rough; m.roughness = 1;
        if (name === 'rim') { m.metalnessMap = t.rough; m.metalness = 1; }
      }
    }
    if (d.em && d.emI > 0) { m.emissive = srgb(...d.em); m.emissiveIntensity = d.emI; }
    this.mats[name] = m;
    return m;
  }

  make(kind, colorIndex, player = false) {
    if (player) return this.build(kind, colorIndex, true);
    if (!this.cache.has(kind)) this.cache.set(kind, this.build(kind, 0, false));
    const r = this.cache.get(kind).cloneRig();
    const ci = colorIndex % PAINTS.length;
    const paintC = kind === K.police ? [0.02, 0.02, 0.025] : PAINTS[ci][1];
    const metallic = kind !== K.police && !SOLID.has(ci);
    r.paint = srgb(...paintC);
    r.paintRGB = paintC;
    if (r.baked) r.baked.material = r.baked.userData.slots.map(n => this.slotMat(n, paintC, metallic, r));
    return r;
  }

  slotMat(name, paintC, metallic, rig) {
    if (name === 'lit') return this.mLit;
    if (name === 'paint') return this.paintMat(paintC, metallic);
    if (name === 'rim') { rig.rimSpin = { value: rig.spinAngle }; return spinRimMaterial(this.mat('rim'), rig.rimSpin); }
    return this.mat(name);
  }

  // ---- building ----

  build(kind, colorIndex, player) {
    const sp = BodySpec.make(kind);
    const rig = new CarRig(sp);
    const ci = colorIndex % PAINTS.length;
    const paintC = kind === K.police ? [0.02, 0.02, 0.025] : PAINTS[ci][1];
    const metallic = kind !== K.police && !SOLID.has(ci);
    rig.paint = srgb(...paintC);
    rig.paintRGB = paintC;
    // pieces: { geo, names: [descriptor names per group], target: 'body'|'node', m?: Matrix4, sign?: wheel side }
    const pieces = [];
    const add = (mm, names, target = 'body', m = null) => {
      const { geo, used } = mm.geometry();
      pieces.push({ geo, names: used.map(i => names[i]), target, m });
    };
    const addMB = (mb, name, target = 'body', m = null) => {
      if (mb.isEmpty) return;
      const geo = mb.geometry();
      geo.addGroup(0, geo.index.count, 0);
      pieces.push({ geo, names: [name], target, m });
    };
    if (kind === K.motorcycle) {
      this.buildMoto(sp, rig, pieces, add, addMB, player, metallic);
    } else {
      const mm = new MultiMesh(4);
      this.loftBody(sp, mm);
      this.loftCabin(sp, mm);
      add(mm, ['paint', 'glass', 'trim', 'interior']);
      this.details(sp, rig, add, addMB, player);
      if (kind === K.boxTruck || kind === K.semi) this.cargo(sp, rig, addMB);
      if (kind === K.police) this.policeKit(sp, rig, add, addMB);
      this.wheelsFor(sp, rig, pieces, player);
      if (player) this.cockpit(sp, rig);
    }
    // realise
    if (player) {
      for (const p of pieces) {
        const mats = p.names.map(n => this.mat(n, paintC, metallic));
        const mesh = new THREE.Mesh(p.geo, mats.length === 1 ? mats[0] : mats);
        if (mats.length === 1) p.geo.clearGroups();
        mesh.castShadow = true;
        if (p.m) mesh.applyMatrix4(p.m);
        (p.target === 'node' ? rig.node : p.target === 'rider' ? rig.rider : rig.body).add(mesh);
      }
    } else {
      const { geo, slots } = this.bake(pieces);
      const mesh = new THREE.Mesh(geo, slots.map(n => this.slotMat(n, paintC, metallic, rig)));
      mesh.name = 'baked';
      mesh.userData.slots = slots;
      mesh.castShadow = true;
      rig.body.add(mesh);
      rig.baked = mesh;
    }
    return rig;
  }

  /// Merge pieces into one indexed geometry. Plain materials go into the 'lit' group with their PBR values per
  /// vertex (aux = roughness, metalness, clear coat; emis = emission); paint and textured materials keep
  /// their own groups so they use the real materials.
  bake(pieces) {
    const P = [], N = [], U = [], C = [], A = [], E = [];
    const buckets = new Map();   // slot name -> index list
    const pos = new THREE.Vector3(), nor = new THREE.Vector3(), nm = new THREE.Matrix3();
    const white = [1, 1, 1];
    for (const p of pieces) {
      const PA = p.geo.getAttribute('position'), NA = p.geo.getAttribute('normal'), UA = p.geo.getAttribute('uv');
      const idx = p.geo.index.array;
      const m = p.m;
      if (m) nm.getNormalMatrix(m);
      const groups = p.geo.groups.length ? p.geo.groups : [{ start: 0, count: idx.length, materialIndex: 0 }];
      for (const g of groups) {
        const name = p.names[g.materialIndex];
        const slot = TEXTURED.has(name) ? name : 'lit';
        let col = white, aux = [1, 0, 0, 0], em = [0, 0, 0];
        if (slot === 'lit') {
          const d = this.D[name];
          const c = srgb(...d.c); col = [c.r, c.g, c.b];
          aux = [d.r, d.m, d.clear ? 1 : 0, 0];
          if (d.em && d.emI > 0) { const e = srgb(...d.em); em = [e.r * d.emI, e.g * d.emI, e.b * d.emI]; }
        } else if (slot === 'rim') aux = [p.sign ?? 1, 0, 0, 0];
        if (!buckets.has(slot)) buckets.set(slot, []);
        const out = buckets.get(slot);
        const remap = new Map();
        for (let k = g.start; k < g.start + g.count; k++) {
          const i = idx[k];
          let j = remap.get(i);
          if (j === undefined) {
            j = P.length / 3;
            remap.set(i, j);
            pos.fromBufferAttribute(PA, i); nor.fromBufferAttribute(NA, i);
            if (m) { pos.applyMatrix4(m); nor.applyMatrix3(nm).normalize(); }
            P.push(pos.x, pos.y, pos.z); N.push(nor.x, nor.y, nor.z);
            U.push(UA ? UA.getX(i) : 0, UA ? UA.getY(i) : 0);
            C.push(col[0], col[1], col[2]); A.push(aux[0], aux[1], aux[2], aux[3]); E.push(em[0], em[1], em[2]);
          }
          out.push(j);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    const order = ['lit', 'paint', 'rim', 'plate', 'trailer', 'decal'].filter(n => buckets.has(n));
    const index = [];
    order.forEach((n, i) => { const b = buckets.get(n); g.addGroup(index.length, b.length, i); for (const x of b) index.push(x); });
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.setAttribute('aux', new THREE.Float32BufferAttribute(A, 4));
    g.setAttribute('emis', new THREE.Float32BufferAttribute(E, 3));
    g.setIndex(P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(index, 1) : new THREE.Uint16BufferAttribute(index, 1));
    g.computeBoundingSphere();
    return { geo: g, slots: order };
  }

  axles(sp) {
    let axles = [-sp.wb / 2, sp.wb / 2];
    if (sp.kind === K.semi) axles = [-sp.wb / 2, sp.wb / 2 - 0.65, sp.wb / 2 + 0.65];
    if (sp.kind === K.boxTruck) axles = [-sp.wb / 2];
    return axles;
  }

  loftBody(sp, mm) {
    const N = 96, M = 32;
    const hoodFront = sp.noseH + 0.07;
    const axles = this.axles(sp);
    const top = f => {
      if (f < 0.07) return mix(sp.noseH, hoodFront, Math.sin(f / 0.07 * Math.PI / 2));
      if (f < sp.fWS0) return mix(hoodFront, sp.hoodH, Math.pow((f - 0.07) / (sp.fWS0 - 0.07), 0.8));
      if (f < sp.fWS0 + 0.02) return mix(sp.hoodH, sp.beltH, (f - sp.fWS0) / 0.02);
      if (f < sp.fRW1) return sp.beltH;
      if (f < 0.93) return mix(sp.beltH, sp.deckH, smoothstep(sp.fRW1, Math.min(0.93, sp.fRW1 + 0.06), f));
      return mix(sp.deckH, sp.tailH, Math.sin((f - 0.93) / 0.07 * Math.PI / 2));
    };
    const bottom = (f, z) => {
      let b = sp.clearance + 0.12 * (1 - smoothstep(0, 0.06, f)) + 0.14 * smoothstep(0.94, 1, f);
      const ra = sp.wheelR + 0.06;
      for (const az of axles) { const dz = z - az; if (Math.abs(dz) < ra) b = Math.max(b, sp.wheelR + Math.sqrt(ra * ra - dz * dz) * 0.98); }
      if (sp.kind === K.semi && f > sp.fRW1 + 0.02) b = Math.max(b, 0.9);
      return b;
    };
    const halfW = f => {
      const front = 1 - smoothstep(0, 0.14, f), rear = smoothstep(0.86, 1, f);
      let w = sp.W / 2 * (1 - 0.11 * front * front - 0.07 * rear * rear);
      if (sp.kind === K.semi && f > sp.fRW1 + 0.02) w = 0.55;
      return w;
    };
    const mb = mm.mb;
    const grid = [], centers = [];
    const isT = KindInfo.isTruck(sp.kind);
    const boxy = isT ? 2.6 : (sp.kind === K.suv || sp.kind === K.van || sp.kind === K.pickup ? 1.35 : 1);
    for (let j = 0; j <= N; j++) {
      const f = j / N, z = sp.z(f);
      const yt = top(f), yb = Math.min(bottom(f, z), yt - 0.05), w = halfW(f);
      const yc = (yt + yb) / 2, hh = (yt - yb) / 2;
      centers.push(V(0, yc, z));
      const ring = [];
      for (let i = 0; i <= M; i++) {
        const a = i / M * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
        const e = s > 0 ? 2 / (3.0 * boxy) : 2 / 7.0;
        const x = w * sgnpow(c, s > 0 ? 2 / (4.0 * boxy) : 2 / 7.0);
        const y = yc + hh * sgnpow(s, e);
        ring.push(mb.v(x, y, z, 0, 0, 0, i / M, f));
      }
      grid.push(ring);
    }
    smoothNormals(mb, grid, centers, true);
    mm.add(0, b => { for (let j = 0; j < N; j++) for (let i = 0; i < M; i++) b.quad(grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]); });
    for (const [j, sign] of [[0, -1], [N, 1]]) {
      const c = centers[j];
      mm.add(0, b => {
        const ci = b.v(c.x, c.y, c.z, 0, 0, sign, 0.5, 0.5);
        const ring = [];
        for (let i = 0; i <= M; i++) { const p = b.pos(grid[j][i]); ring.push(b.v(p.x, p.y, p.z, 0, 0, sign, 0, 0)); }
        for (let i = 0; i < M; i++) { if (sign < 0) b.tri(ci, ring[i + 1], ring[i]); else b.tri(ci, ring[i], ring[i + 1]); }
      });
    }
    mm.add(2, b => {
      const zf = axles[0] - sp.wheelR * 0.95, zr = axles[axles.length - 1] + sp.wheelR * 0.95;
      const tp = sp.wheelR * 1.75, bt = sp.clearance + 0.02;
      b.box(M4.T(0, (tp + bt) / 2, (zf + zr) / 2), sp.W - 0.62, tp - bt, zr - zf);
    });
  }

  loftCabin(sp, mm) {
    const N = 60, M = 24;
    const mb = mm.mb;
    const f0 = sp.fWS0, f3 = sp.fRW1;
    const roofY = f => {
      const rise = sp.roofH - sp.beltH;
      if (f < sp.fWS1) { const t = (f - f0) / (sp.fWS1 - f0); return sp.beltH + rise * (t * (1.45 - 0.45 * t)); }
      if (f < sp.fR1) { const t = (f - sp.fWS1) / (sp.fR1 - sp.fWS1); return sp.roofH + 0.018 * Math.sin(t * Math.PI); }
      const t = (f - sp.fR1) / Math.max(0.001, f3 - sp.fR1);
      return sp.beltH + rise * (1 - t * t * (0.55 + 0.45 * t));
    };
    const grid = [], centers = [];
    const W2 = sp.W / 2;
    const trucky = KindInfo.isTruck(sp.kind);
    const ex = trucky ? 9 : (sp.kind === K.suv || sp.kind === K.van || sp.kind === K.pickup ? 4.2 : 3.2);
    for (let j = 0; j <= N; j++) {
      const f = f0 + (f3 - f0) * j / N, z = sp.z(f);
      const yb = sp.beltH - 0.03, yt = Math.max(yb + 0.02, roofY(f));
      const plan = 1 - 0.05 * Math.pow(Math.abs(j / N * 2 - 1), 3);
      const wb = W2 * 0.955 * plan, wt = W2 * (trucky ? 0.9 : 0.74) * plan;
      centers.push(V(0, (yb + yt) / 2 - 0.2, z));
      const ring = [];
      for (let i = 0; i <= M; i++) {
        const a = i / M * Math.PI, c = Math.cos(a), s = Math.sin(a);
        const yr = sgnpow(s, 2 / ex);
        const x = mix(wb, wt, yr) * sgnpow(c, 2 / ex);
        ring.push(mb.v(x, yb + yr * (yt - yb), z, 0, 0, 0, i / M, j / N));
      }
      grid.push(ring);
    }
    smoothNormals(mb, grid, centers, false);
    const fMid = sp.kind === K.coupe ? -1 : (sp.fWS1 + sp.fR1) / 2 - 0.01;
    const p0 = V(0, 0, 0), p1 = V(0, 0, 0), p3 = V(0, 0, 0), e1 = V(0, 0, 0), e2 = V(0, 0, 0);
    for (let j = 0; j < N; j++) {
      const f = f0 + (f3 - f0) * (j + 0.5) / N;
      const yb = sp.beltH - 0.03, yt = Math.max(yb + 0.02, roofY(f));
      for (let i = 0; i < M; i++) {
        const q = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]];
        const P = q.map(k => mb.pos(k));
        const c = V(0, 0, 0); for (const p of P) c.add(p); c.multiplyScalar(0.25);
        let nq = e1.subVectors(P[1], P[0]).cross(e2.subVectors(P[3], P[0]));
        if (nq.length() < 1e-9) nq.set(0, 1, 0);
        nq.normalize();
        const yrel = (c.y - yb) / Math.max(0.01, yt - yb);
        const side = Math.abs(nq.x) > 0.62;
        let part = 1;
        if (!side) {
          const edge = Math.abs(c.x) / Math.max(0.01, W2 * 0.9);
          if (f > sp.fWS1 && f < sp.fR1) part = 0;
          else if (f >= sp.fR1 && trucky) part = 0;
          else if (f < sp.fWS1) {
            if (edge > (trucky ? 0.9 : 0.86)) part = 0;
            if (yrel < 0.07) part = 2;
            if (trucky && Math.abs(c.x) < 0.04) part = 0;
          } else {
            if (edge > 0.8) part = 0;
            if (f > f3 - (f3 - sp.fR1) * 0.12) part = 0;
          }
        } else {
          if (yrel < 0.1) part = 2;
          if (yrel > 0.9) part = 0;
          if (f < sp.fWS1 && yrel > 0.55) part = 0;
          if (f < sp.fWS0 + (sp.fWS1 - sp.fWS0) * 0.4) part = 0;
          if (fMid > 0 && Math.abs(f - fMid) < 0.016) part = 2;
          if (f > sp.fR1 && !trucky) part = yrel > 0.1 ? 0 : 2;
          if (trucky && f > sp.fWS1 + (sp.fR1 - sp.fWS1) * 0.4) part = 0;
          if (sp.kind === K.van && Math.abs(f - (sp.fWS1 + 0.36)) < 0.015) part = 2;
          if (sp.kind === K.pickup && f > sp.fR1 - 0.01) part = 0;
        }
        mm.add(part, b => b.quad(q[0], q[1], q[2], q[3]));
        if (part !== 1) mm.add(3, b => b.quad(q[0], q[3], q[2], q[1]));
      }
    }
  }

  glowNode(rig, mb, name, matName, list) {
    if (mb.isEmpty) return null;
    const n = mb.mesh(glow(matName));
    n.name = name; n.visible = false;
    rig.body.add(n);
    list.push(n);
    return n;
  }

  details(sp, rig, add, addMB, player) {
    const parts = new MultiMesh(6); // 0 head, 1 tail, 2 trim, 3 chrome, 4 plate, 5 paint
    const zf = sp.zFront, zr = sp.zRear, hw = sp.W / 2;
    const truck = KindInfo.isTruck(sp.kind);
    const lightY = sp.noseH - (truck ? 0.25 : 0.08);
    const lx = truck ? hw * 0.88 - 0.3 : hw * 0.8 - 0.22;
    parts.add(0, b => { for (const s of [-1, 1]) b.box(M4.T(s * lx, lightY, zf + (truck ? 0.05 : 0)), truck ? 0.34 : 0.4, truck ? 0.22 : 0.1, truck ? 0.14 : 0.05); });
    parts.add(2, b => {
      b.box(M4.T(0, lightY - (truck ? 0.1 : 0.03), zf + (truck ? 0.03 : 0)), lx * 2 - 0.5, truck ? 0.8 : 0.12, truck ? 0.1 : 0.04);
      b.box(M4.T(0, sp.clearance + 0.16, zf + 0.12), hw * 1.4, 0.12, 0.1);
      b.box(M4.T(0, sp.clearance + 0.2, zr - 0.11), hw * 1.5, 0.1, 0.1);
    });
    if (truck) parts.add(3, b => b.box(M4.T(0, lightY - 0.1, zf), lx * 2 - 0.4, 0.86, 0.06));
    const tailY = sp.tailH - 0.09;
    const tx = hw * 0.93 * 0.8 - 0.2;
    if (!truck) {
      parts.add(1, b => { for (const s of [-1, 1]) b.box(M4.T(s * tx, tailY, zr - 0.005), 0.42, 0.12, 0.03); });
      parts.add(4, b => b.flatQuad(V(-0.26, sp.clearance + 0.3, zr + 0.005), V(0.26, sp.clearance + 0.3, zr + 0.005), V(0.26, sp.clearance + 0.46, zr + 0.005), V(-0.26, sp.clearance + 0.46, zr + 0.005)));
      parts.add(5, b => { for (const s of [-1, 1]) b.blob(M4.mul(M4.T(s * (hw + 0.08), sp.beltH + 0.1, sp.z(sp.fWS0 + 0.03)), M4.S(0.1, 0.065, 0.05)), 1, 3, 0, 6, 10); });
      parts.add(2, b => {
        for (const s of [-1, 1]) {
          b.box(M4.T(s * (hw + 0.08), sp.beltH + 0.1, sp.z(sp.fWS0 + 0.03) + 0.045), 0.17, 0.1, 0.01);
          b.box(M4.T(s * (hw + 0.01), sp.beltH + 0.07, sp.z(sp.fWS0 + 0.03)), 0.08, 0.03, 0.04);
        }
      });
      parts.add(3, b => {
        for (const s of [-1, 1]) for (const f of [sp.fWS1 - 0.02, (sp.fWS1 + sp.fR1) / 2 + 0.1]) {
          if (sp.kind === K.coupe && f >= 0.5) continue;
          b.box(M4.T(s * (hw - 0.01), sp.beltH - 0.1, sp.z(f)), 0.03, 0.03, 0.14);
        }
      });
    } else {
      parts.add(5, b => { for (const s of [-1, 1]) b.box(M4.T(s * (hw + 0.2), sp.beltH + 0.35, sp.z(sp.fWS0 + 0.04)), 0.06, 0.4, 0.06); });
      parts.add(3, b => { for (const s of [-1, 1]) b.box(M4.T(s * (hw + 0.23), sp.beltH + 0.35, sp.z(sp.fWS0 + 0.04)), 0.04, 0.34, 0.2); });
    }
    if (sp.kind === K.pickup) {
      parts.add(2, b => { const f0 = sp.fRW1 + 0.015, f1 = 0.975; b.box(M4.T(0, sp.beltH - 0.02, (sp.z(f0) + sp.z(f1)) / 2), sp.W - 0.18, 0.06, sp.z(f1) - sp.z(f0)); });
    }
    if (sp.kind === K.semi) {
      parts.add(3, b => {
        for (const s of [-1, 1]) {
          b.cylinder(M4.T(s * (hw - 0.1), sp.beltH, sp.z(sp.fRW1) + 0.15), 0.09, 0.09, 2.2, 10);
          b.cylinder(M4.mul(M4.T(s * (hw - 0.3), 0.55, sp.z(0.56)), M4.rotX(Math.PI / 2)), 0.3, 0.3, 1.1, 14);
        }
      });
    }
    add(parts, ['head', 'tail', 'trim', 'chrome', 'plate', 'paint']);
    // lamp states
    const rearZ = truck ? sp.zFront + sp.fullLength - 0.02 : zr - 0.005;
    const rearX = truck ? 1.1 : tx, rearY = truck ? 1.1 : tailY;
    const brake = new MeshBuilder(), sL = new MeshBuilder(), sR = new MeshBuilder(), rev = new MeshBuilder();
    for (const s of [-1, 1]) {
      brake.box(M4.T(s * rearX, rearY, rearZ + 0.012), 0.38, 0.1, 0.012);
      const sig = s < 0 ? sL : sR;
      sig.box(M4.T(s * (rearX + (truck ? 0.02 : 0.1)), rearY + (truck ? 0.2 : 0), rearZ + 0.02), truck ? 0.16 : 0.2, truck ? 0.07 : 0.1, 0.012);
      sig.box(M4.T(s * (lx + (truck ? 0.22 : 0.17)), lightY - (truck ? 0.02 : 0), zf - (truck ? -0.06 : 0.03)), truck ? 0.1 : 0.08, truck ? 0.07 : 0.09, 0.012);
      rev.box(M4.T(s * (rearX - 0.12), rearY, rearZ + 0.022), 0.1, 0.06, 0.012);
    }
    if (!truck) {
      const tall = sp.kind === K.suv || sp.kind === K.hatch || sp.kind === K.van;
      brake.box(M4.T(0, tall ? sp.roofH - 0.03 : sp.deckH + 0.02, tall ? sp.z(sp.fR1) + 0.1 : zr - 0.25), 0.5, 0.04, 0.04);
    }
    this.glowNode(rig, brake, 'brake', 'brake', rig.brakeGlow);
    this.glowNode(rig, sL, 'sigL', 'sig', rig.leftSig);
    this.glowNode(rig, sR, 'sigR', 'sig', rig.rightSig);
    this.glowNode(rig, rev, 'rev', 'rev', rig.reverseGlow);
    if (this.night && !player) {
      const mb = new MeshBuilder();
      const L = truck ? 34 : 28, W = 3.6;
      mb.flatQuad(V(-W, 0.06, zf - L), V(-W * 0.2, 0.06, zf), V(W * 0.2, 0.06, zf), V(W, 0.06, zf - L));
      mb.uv = [0, 0, 0.42, 1, 0.58, 1, 1, 0];
      const bn = mb.mesh(this.mBeam); bn.name = 'headbeam'; bn.renderOrder = 6;
      rig.node.add(bn); rig.headGlow.push(bn);
      const tb = new MeshBuilder();
      tb.flatQuad(V(-1.8, 0.05, rearZ + 3.2), V(1.8, 0.05, rearZ + 3.2), V(1.8, 0.05, rearZ - 0.2), V(-1.8, 0.05, rearZ - 0.2));
      const tn = tb.mesh(this.mTailPool); tn.renderOrder = 6;
      rig.node.add(tn);
    }
  }

  cargo(sp, rig, addMB) {
    const mb = new MeshBuilder();
    const semi = sp.kind === K.semi;
    const z0 = semi ? sp.zFront + 5.2 : sp.zRear + 0.15, z1 = sp.zFront + sp.fullLength;
    const yb = semi ? 1.25 : 1.05, yt = semi ? 4.05 : 3.5;
    mb.box(M4.T(0, (yb + yt) / 2, (z0 + z1) / 2), 2.55, yt - yb, z1 - z0, 0.25);
    addMB(mb, 'trailer');
    const under = new MeshBuilder();
    under.box(M4.T(0, yb - 0.15, (z0 + z1) / 2), 1.0, 0.3, z1 - z0);
    under.box(M4.T(0, 0.6, z1 - 0.3), 2.3, 0.12, 0.12);
    for (const s of [-1, 1]) under.box(M4.T(s * 1.0, 0.85, z1 - 0.3), 0.1, 0.6, 0.1);
    if (semi) for (const s of [-1, 1]) under.box(M4.T(s * 0.9, 0.75, z0 + 2.5), 0.12, 1.0, 0.12);
    addMB(under, 'dark');
    const tl = new MeshBuilder();
    for (const s of [-1, 1]) tl.box(M4.T(s * 1.1, 1.1, z1 + 0.01), 0.3, 0.12, 0.04);
    for (const s of [-1, 1]) tl.box(M4.T(s * 1.22, yt - 0.08, z1 + 0.01), 0.06, 0.06, 0.04);
    addMB(tl, 'tail');
  }

  wheelGeo(R, w, seg) {
    const key = `${R}_${w}_${seg}`;
    this.wheelCache = this.wheelCache || {};
    if (this.wheelCache[key]) return this.wheelCache[key];
    const mm = new MultiMesh(3);
    const rimR = R * 0.64;
    const prof = [[rimR, -w / 2 + 0.01], [R - 0.04, -w / 2], [R - 0.01, -w / 2 + 0.02], [R, -w / 2 + 0.05], [R, w / 2 - 0.05], [R - 0.01, w / 2 - 0.02], [R - 0.04, w / 2], [rimR, w / 2 - 0.01]];
    mm.add(0, b => {
      for (let k = 0; k < prof.length - 1; k++) {
        const [r0, x0] = prof[k], [r1, x1] = prof[k + 1];
        const dr = r1 - r0, dx = x1 - x0, l = Math.hypot(dr, dx);
        const nx = -dr / l, nr = dx / l;
        const base = b.count;
        for (let i = 0; i <= seg; i++) {
          const a = i / seg * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
          const nl = Math.hypot(nx, nr * c, nr * s);
          b.v(x0, r0 * c, r0 * s, nx / nl, nr * c / nl, nr * s / nl, i / seg * 6, k / 7);
          b.v(x1, r1 * c, r1 * s, nx / nl, nr * c / nl, nr * s / nl, i / seg * 6, (k + 1) / 7);
        }
        for (let i = 0; i < seg; i++) { const a = base + i * 2; b.quad(a, a + 2, a + 3, a + 1); }
      }
    });
    mm.add(1, b => {
      const x = w / 2 - 0.035;
      const c = b.v(x, 0, 0, 1, 0, 0, 0.5, 0.5);
      const ring = [];
      for (let i = 0; i <= seg; i++) { const a = i / seg * 2 * Math.PI; ring.push(b.v(x, Math.cos(a) * rimR, Math.sin(a) * rimR, 1, 0, 0, 0.5 + Math.cos(a) * 0.5, 0.5 - Math.sin(a) * 0.5)); }
      for (let i = 0; i < seg; i++) b.tri(c, ring[i], ring[i + 1]);
    });
    mm.add(2, b => b.cylinder(M4.mul(M4.rotZ(-Math.PI / 2), M4.T(0, -w / 2 + 0.02, 0)), rimR, rimR, w - 0.1, seg, true));
    const r = mm.geometry();
    this.wheelCache[key] = r;
    return r;
  }

  wheelsFor(sp, rig, pieces, player) {
    let axles = [[-sp.wb / 2, true, false], [sp.wb / 2, false, false]];
    if (sp.kind === K.semi) {
      const tz = sp.zFront + sp.fullLength - 1.9;
      axles = [[-sp.wb / 2, true, false], [sp.wb / 2 - 0.65, false, true], [sp.wb / 2 + 0.65, false, true], [tz - 1.25, false, true], [tz, false, true]];
    } else if (sp.kind === K.boxTruck) axles = [[-sp.wb / 2, true, false], [sp.zFront + 7.0, false, true]];
    const truck = KindInfo.isTruck(sp.kind);
    const wg = this.wheelGeo(sp.wheelR, truck ? 0.3 : 0.23, 28);
    const names = wg.used.map(i => ['tire', 'rim', 'dark'][i]);
    let i = 0;
    for (const [z, steer, dual] of axles) {
      for (const s of [-1, 1]) {
        const x = s * (sp.track / 2 - (dual ? 0.12 : 0.02));
        const flip = s < 0 ? M4.rotY(Math.PI) : M4.I();
        if (player) {
          const pivot = new THREE.Group(); pivot.name = 'wheel' + i;
          pivot.position.set(x, sp.wheelR, z);
          const spin = new THREE.Group(); spin.name = 'spin';
          pivot.add(spin);
          const mats = names.map(n => this.mat(n));
          const g = new THREE.Mesh(wg.geo, mats); g.castShadow = true;
          if (s < 0) g.rotation.y = Math.PI;
          spin.add(g);
          if (dual) { const g2 = g.clone(); g2.position.x = -s * 0.32; spin.add(g2); }
          rig.node.add(pivot);
          rig.wheels.push({ pivot, spin, front: steer });
        } else {
          pieces.push({ geo: wg.geo, names, target: 'body', m: M4.mul(M4.T(x, sp.wheelR, z), flip), sign: s });
          if (dual) pieces.push({ geo: wg.geo, names, target: 'body', m: M4.mul(M4.T(x - s * 0.32, sp.wheelR, z), flip), sign: s });
        }
        i++;
      }
    }
  }

  cockpit(sp, rig) {
    const inside = new THREE.Group(); inside.name = 'interior';
    const mb = new MultiMesh(3); // dash, chrome, trim
    const zWS = sp.z(sp.fWS0), dashTop = sp.beltH + 0.06, hw = sp.W / 2 - 0.08;
    const zRoof = sp.z(sp.fWS1);
    const eyeZ = zWS + (KindInfo.isTruck(sp.kind) ? 1.1 : 1.22);
    const wheelZ = eyeZ - 0.47, dashRear = wheelZ - 0.2;
    mb.add(0, b => {
      b.box(M4.T(0, dashTop - 0.14, (zWS + dashRear) / 2), hw * 2, 0.28, dashRear - zWS);
      b.box(M4.T(0, dashTop - 0.42, dashRear - 0.05), hw * 2, 0.3, 0.12);
      b.box(M4.T(-0.37, dashTop + 0.025, dashRear - 0.08), 0.36, 0.07, 0.18);
      b.box(M4.T(0, dashTop - 0.4, dashRear + 0.35), 0.26, 0.24, 0.7);
      for (const s of [-1, 1]) b.box(M4.T(s * (hw - 0.03), sp.beltH - 0.03, zWS + 1.2), 0.1, 0.1, 2.0);
    });
    mb.add(2, b => {
      b.box(M4.T(0, sp.roofH - 0.13, zRoof + 0.1), 0.22, 0.06, 0.025);
      b.box(M4.T(0, sp.roofH - 0.07, zRoof + 0.08), 0.015, 0.07, 0.015);
    });
    const { geo, used } = mb.geometry();
    inside.add(new THREE.Mesh(geo, used.map(i => this.mat(['dash', 'chrome', 'trim'][i]))));
    const sw = new THREE.Group();
    sw.position.set(-0.37, sp.beltH - 0.04, wheelZ);
    sw.rotation.x = -0.42;
    const spin = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.017, 10, 36), this.mat('trim'));
    spin.add(rim);
    const hub = new MeshBuilder();
    hub.cylinder(M4.mul(M4.rotX(Math.PI / 2), M4.T(0, -0.03, 0)), 0.06, 0.055, 0.05, 16);
    for (const a of [0, 2.3, -2.3]) hub.box(M4.mul(M4.rotZ(a), M4.T(0, -0.1, 0)), 0.035, 0.18, 0.02);
    spin.add(hub.mesh(this.mat('trim')));
    sw.add(spin);
    inside.add(sw);
    rig.steeringWheel = spin;
    rig.body.add(inside);
    rig.interior = inside;
    rig.eye = V(-0.37, sp.beltH + (sp.kind === K.coupe ? 0.25 : 0.31), eyeZ);
  }

  buildMoto(sp, rig, pieces, add, addMB, player, metallic) {
    const fz = -sp.wb / 2, rz = sp.wb / 2, R = sp.wheelR;
    const mm = new MultiMesh(5); // paint, dark, chrome, glass, seat
    mm.add(0, b => {
      b.blob(M4.mul(M4.T(0, 0.96, -0.12), M4.S(0.17, 0.11, 0.32)), 1, 1, 0, 7, 12);
      b.blob(M4.mul(M4.T(0, 0.9, -0.55), M4.rotX(0.25), M4.S(0.18, 0.18, 0.4)), 1, 2, 0, 7, 12);
      b.blob(M4.mul(M4.T(0, 0.95, 0.55), M4.rotX(-0.2), M4.S(0.1, 0.07, 0.36)), 1, 3, 0, 6, 10);
      for (const s of [-1, 1]) b.blob(M4.mul(M4.T(s * 0.17, 0.7, -0.35), M4.S(0.06, 0.2, 0.28)), 1, 4, 0, 6, 8);
      b.blob(M4.mul(M4.T(0, R + 0.2, fz + 0.02), M4.S(0.1, 0.03, 0.3)), 1, 5, 0, 4, 8);
    });
    mm.add(1, b => {
      b.box(M4.T(0, 0.5, -0.02), 0.34, 0.36, 0.5);
      b.box(M4.T(0, 0.33, 0.02), 0.3, 0.12, 0.36);
      b.limb(V(0, 0.98, -0.58), V(0, 0.55, 0.22), 0.035, 0.035);
      for (const s of [-1, 1]) b.limb(V(s * 0.1, 0.46, 0.22), V(s * 0.1, R, rz), 0.03, 0.025);
      b.limb(V(0.05, 0.5, 0.2), V(0.02, 0.82, 0.35), 0.03, 0.03);
    });
    mm.add(2, b => b.limb(V(0.14, 0.38, 0.05), V(0.18, 0.5, 0.62), 0.05, 0.06, 10));
    mm.add(3, b => b.box(M4.mul(M4.T(0, 1.1, -0.66), M4.rotX(-0.9)), 0.26, 0.24, 0.01));
    mm.add(4, b => b.box(M4.T(0, 0.9, 0.22), 0.25, 0.07, 0.42));
    add(mm, ['paint', 'dark', 'chrome', 'glass', 'trim']);
    const lamps = new MultiMesh(2);
    lamps.add(0, b => b.box(M4.T(0, 0.95, -0.87), 0.16, 0.08, 0.04));
    lamps.add(1, b => b.box(M4.T(0, 0.95, 0.86), 0.12, 0.05, 0.03));
    add(lamps, ['head', 'tail']);
    const brake = new MeshBuilder(); brake.box(M4.T(0, 0.95, 0.875), 0.12, 0.05, 0.01);
    this.glowNode(rig, brake, 'brake', 'brake', rig.brakeGlow);
    const sL = new MeshBuilder(), sR = new MeshBuilder();
    for (const s of [-1, 1]) {
      const m = s < 0 ? sL : sR;
      m.box(M4.T(s * 0.14, 0.9, 0.82), 0.04, 0.03, 0.03);
      m.box(M4.T(s * 0.16, 0.95, -0.8), 0.04, 0.03, 0.03);
    }
    this.glowNode(rig, sL, 'sigL', 'sig', rig.leftSig);
    this.glowNode(rig, sR, 'sigR', 'sig', rig.rightSig);
    const wg = this.wheelGeo(R, 0.19, 28);
    const wn = wg.used.map(i => ['tire', 'rim', 'dark'][i]);
    const fork = new MeshBuilder();
    for (const s of [-1, 1]) fork.limb(V(s * 0.1, 0, 0), V(s * 0.09, 0.7, 0.25), 0.028, 0.032);
    fork.box(M4.T(0, 0.72, 0.26), 0.24, 0.04, 0.08);
    fork.limb(V(-0.34, 0.76, 0.3), V(0.34, 0.76, 0.3), 0.014, 0.014);
    for (const s of [-1, 1]) fork.limb(V(s * 0.26, 0.76, 0.3), V(s * 0.34, 0.76, 0.3), 0.02, 0.02);
    fork.box(M4.T(0, 0.8, 0.22), 0.16, 0.07, 0.06);
    for (const s of [-1, 1]) fork.box(M4.T(s * 0.28, 0.9, 0.18), 0.09, 0.05, 0.02);
    [fz, rz].forEach((z, i) => {
      if (player) {
        const pivot = new THREE.Group(); pivot.name = 'wheel' + i; pivot.position.set(0, R, z);
        const spin = new THREE.Group(); spin.name = 'spin';
        const g = new THREE.Mesh(wg.geo, wn.map(n => this.mat(n))); g.position.x = -0.095 + 0.035; g.castShadow = true;
        spin.add(g); pivot.add(spin);
        if (i === 0) pivot.add(fork.mesh(this.mat('dark')));
        rig.body.add(pivot);
        rig.wheels.push({ pivot, spin, front: i === 0 });
      } else {
        pieces.push({ geo: wg.geo, names: wn, target: 'body', m: M4.T(-0.06, R, z) });
        if (i === 0) {
          const fg = fork.geometry(); fg.addGroup(0, fg.index.count, 0);
          pieces.push({ geo: fg, names: ['dark'], target: 'body', m: M4.T(0, R, z) });
        }
      }
    });
    // rider
    const rider = new THREE.Group(); rider.name = 'rider';
    const leather = new MeshBuilder(), helmet = new MeshBuilder(), visor = new MeshBuilder();
    const hip = V(0, 0.98, 0.18), shoulder = V(0, 1.38, -0.16);
    leather.limb(hip, shoulder, 0.16, 0.19, 10);
    leather.blob(M4.mul(M4.Tv(shoulder), M4.S(0.22, 0.1, 0.12)), 1, 7, 0, 5, 8);
    for (const s of [-1, 1]) {
      const sh = V(s * 0.19, 1.36, -0.16), el = V(s * 0.28, 1.17, -0.3), hand = V(s * 0.3, 1.02, -0.43);
      leather.limb(sh, el, 0.055, 0.05); leather.limb(el, hand, 0.05, 0.045);
      const h0 = V(s * 0.12, 0.98, 0.2), knee = V(s * 0.21, 0.84, -0.17), foot = V(s * 0.17, 0.42, 0.1);
      leather.limb(h0, knee, 0.085, 0.07); leather.limb(knee, foot, 0.065, 0.05);
      leather.box(M4.T(foot.x, foot.y - 0.02, foot.z - 0.06), 0.09, 0.08, 0.22);
      leather.blob(M4.mul(M4.Tv(hand), M4.S(0.05, 0.05, 0.06)), 1, 8, 0, 4, 6);
    }
    const head = V(0, 1.53, -0.26);
    helmet.blob(M4.mul(M4.Tv(head), M4.S(0.14, 0.145, 0.16)), 1, 9, 0, 8, 12);
    visor.blob(M4.mul(M4.T(head.x, head.y, head.z - 0.07), M4.S(0.12, 0.06, 0.1)), 1, 10, 0, 5, 10);
    if (player) {
      rider.add(leather.mesh(this.mat('leather')));
      rider.add(helmet.mesh(this.mat('paint', rig.paintRGB, metallic)));
      rider.add(visor.mesh(this.mat('glass')));
      for (const c of rider.children) c.castShadow = true;
    } else {
      // traffic riders are part of the bake, but keep a separate group so explosions can throw it
      const lg = leather.geometry(); lg.addGroup(0, lg.index.count, 0);
      const hg = helmet.geometry(); hg.addGroup(0, hg.index.count, 0);
      const vg = visor.geometry(); vg.addGroup(0, vg.index.count, 0);
      pieces.push({ geo: lg, names: ['leather'], target: 'body' }, { geo: hg, names: ['paint'], target: 'body' }, { geo: vg, names: ['glass'], target: 'body' });
    }
    rig.body.add(rider);
    rig.rider = rider;
    if (this.night && !player) {
      const mb = new MeshBuilder();
      mb.flatQuad(V(-2.5, 0.06, fz - 30), V(-0.2, 0.06, fz - 1), V(0.2, 0.06, fz - 1), V(2.5, 0.06, fz - 30));
      mb.uv = [0, 0, 0.45, 1, 0.55, 1, 1, 0];
      const bn = mb.mesh(this.mBeam); bn.name = 'headbeam'; bn.renderOrder = 6;
      rig.node.add(bn); rig.headGlow.push(bn);
    }
    rig.eye = V(0, 1.5, -0.3);
    if (player) { const inside = new THREE.Group(); inside.name = 'interior'; rig.body.add(inside); rig.interior = inside; }
  }

  policeKit(sp, rig, add, addMB) {
    const hw = sp.W / 2;
    const z0 = sp.z(sp.fWS0 + 0.02), z1 = sp.z(sp.fR1 + 0.04);
    const yb = sp.clearance + 0.28, yt = sp.beltH - 0.04;
    const mm = new MultiMesh(3);
    mm.add(0, b => {
      for (const s of [-1, 1]) {
        const x = s * (hw + 0.004);
        b.flatQuad(V(x, yb, s > 0 ? z1 : z0), V(x, yb, s > 0 ? z0 : z1), V(x, yt, s > 0 ? z0 : z1), V(x, yt, s > 0 ? z1 : z0));
      }
      b.box(M4.T(0, sp.roofH + 0.005, (sp.z(sp.fWS1) + sp.z(sp.fR1)) / 2), sp.W * 0.66, 0.01, sp.z(sp.fR1) - sp.z(sp.fWS1) - 0.05);
    });
    const zc = sp.z((sp.fWS1 + sp.fR1) / 2) - 0.1;
    mm.add(1, b => {
      b.box(M4.T(0, sp.noseH - 0.2, sp.zFront - 0.1), 1.1, 0.35, 0.06);
      for (const s of [-1, 1]) b.box(M4.T(s * 0.4, sp.noseH - 0.2, sp.zFront - 0.05), 0.06, 0.4, 0.14);
      b.box(M4.T(0, sp.roofH + 0.05, zc), 1.25, 0.07, 0.26);
    });
    mm.add(2, b => { for (const s of [-1, 1]) b.box(M4.T(s * 0.33, sp.roofH + 0.12, zc), 0.5, 0.08, 0.22); });
    add(mm, ['pwhite', 'trim', 'lens']);
    const decals = new MeshBuilder();
    for (const s of [-1, 1]) {
      const x = s * (hw + 0.008), zm = (z0 + z1) / 2, hl = 0.62, y0 = yb + 0.08, y1 = yb + 0.3;
      decals.flatQuad(V(x, y0, zm + s * hl), V(x, y0, zm - s * hl), V(x, y1, zm - s * hl), V(x, y1, zm + s * hl));
    }
    addMB(decals, 'decal');
    const r1 = new MeshBuilder(), b1 = new MeshBuilder();
    r1.box(M4.T(-0.33, sp.roofH + 0.12, zc), 0.52, 0.09, 0.24); r1.box(M4.T(-0.2, sp.noseH - 0.1, sp.zFront - 0.14), 0.12, 0.05, 0.02);
    b1.box(M4.T(0.33, sp.roofH + 0.12, zc), 0.52, 0.09, 0.24); b1.box(M4.T(0.2, sp.noseH - 0.1, sp.zFront - 0.14), 0.12, 0.05, 0.02);
    this.glowNode(rig, r1, 'lbR', 'red', rig.flashR);
    this.glowNode(rig, b1, 'lbB', 'blue', rig.flashB);
  }
}

function smoothNormals(mb, grid, centers, wrap) {
  const N = grid.length - 1, M = grid[0].length - 1;
  const a = V(0, 0, 0), b = V(0, 0, 0), n = V(0, 0, 0), d = V(0, 0, 0);
  for (let j = 0; j <= N; j++) for (let i = 0; i <= M; i++) {
    const p = mb.pos(grid[j][i]);
    const ia = wrap ? (i + 1) % M : Math.max(0, i - 1), ib = wrap ? (i + M - 1) % M : Math.min(M, i + 1);
    a.subVectors(mb.pos(grid[j][ia]), mb.pos(grid[j][ib]));
    b.subVectors(mb.pos(grid[Math.min(N, j + 1)][i]), mb.pos(grid[Math.max(0, j - 1)][i]));
    n.crossVectors(a, b);
    if (n.length() < 1e-7) { if (wrap) n.subVectors(p, centers[j]); else n.set(0, 1, 0); }
    n.normalize();
    if (n.dot(d.subVectors(p, centers[j])) < 0) n.negate();
    mb.setN(grid[j][i], n);
  }
}
