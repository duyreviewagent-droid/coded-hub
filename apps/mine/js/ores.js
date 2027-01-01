// Mine a Mountain — how ores, gems, fossils and surface relics look.
// Pieces of every deposit are instanced per item type; a piece is hidden the moment it's collected.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ITEMS, ITEM } from './items.js';
import { rng } from './world.js';
import { U } from './scene.js';

const R = rng(4242);
function lumpy(geo, amt, seed = 1) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  geo = mergeVerts(geo);
  const p = geo.attributes.position, v = new THREE.Vector3();
  const r2 = rng(seed);
  const map = new Map();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
    if (!map.has(k)) map.set(k, 1 + (r2() - 0.5) * amt);
    v.multiplyScalar(map.get(k)); p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}
function mergeVerts(g) { return g; }

export function pieceGeometry(it) {
  switch (it.kind) {
    case 'crystal': {
      // hexagonal prism with a pointed termination, base sunk into the rock
      const prism = new THREE.CylinderGeometry(0.055, 0.065, 0.22, 6, 1); prism.translate(0, 0.07, 0);
      const tip = new THREE.ConeGeometry(0.055, 0.1, 6, 1); tip.translate(0, 0.23, 0);
      const g = mergeGeometries([prism.toNonIndexed(), tip.toNonIndexed()]);
      g.computeVertexNormals();
      return g;
    }
    case 'diamond': {
      const g = new THREE.OctahedronGeometry(0.09, 0); g.scale(1, 1.25, 1);
      return g;
    }
    case 'nugget': { const g = lumpy(new THREE.IcosahedronGeometry(0.075, 1), 0.7, 7); g.scale(1.25, 0.6, 0.9); return lumpy(g, 0.25, 9); }
    case 'lump': return lumpy(new THREE.DodecahedronGeometry(0.13, 0), 0.4, 3);
    case 'meteor': return lumpy(new THREE.IcosahedronGeometry(0.14, 2), 0.35, 11);
    case 'tooth': {
      const g = new THREE.ConeGeometry(0.05, 0.28, 10, 4); g.translate(0, 0.14, 0);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, p.getZ(i) * 0.55 + y * y * 0.6); }
      g.computeVertexNormals(); return g;
    }
    case 'fossil': {
      // an ammonite: a flat logarithmic spiral tube
      const pts = [];
      for (let t = 0; t < 1; t += 0.01) { const a = t * Math.PI * 6, r = 0.012 + 0.09 * Math.pow(t, 1.3); pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0)); }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.TubeGeometry(curve, 120, 0.018, 8, false);
      const p = tube.attributes.position;
      for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getY(i)); p.setZ(i, p.getZ(i) * (0.6 + r * 6)); }
      tube.computeVertexNormals(); tube.rotateX(-Math.PI / 2);
      return tube;
    }
  }
  return new THREE.DodecahedronGeometry(0.1, 0);
}

export function pieceMaterial(it) {
  if (it.kind === 'crystal' || it.kind === 'diamond') {
    return new THREE.MeshPhysicalMaterial({ color: it.color, roughness: it.rough, metalness: 0, transmission: 0, ior: it.kind === 'diamond' ? 2.4 : 1.6,
      clearcoat: 1, clearcoatRoughness: 0.05, emissive: it.color, emissiveIntensity: it.glow ?? 0.05, envMapIntensity: 2.2, flatShading: true, specularIntensity: 1 });
  }
  if (it.kind === 'lump') {
    const m = new THREE.MeshStandardMaterial({ color: it.color, roughness: it.rough, metalness: it.metal, flatShading: true });
    if (it.fleck) {
      const f1 = new THREE.Color(it.fleck), f2 = new THREE.Color(it.fleck2 ?? it.fleck);
      m.onBeforeCompile = sh => {
        sh.uniforms.uF1 = { value: f1 }; sh.uniforms.uF2 = { value: f2 };
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position * 40.0;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uF1, uF2; varying vec3 vOP;\nfloat hsh(vec3 p){ return fract(sin(dot(floor(p), vec3(12.9898,78.233,37.719))) * 43758.5453); }')
          .replace('#include <color_fragment>', '#include <color_fragment>\nfloat hh = hsh(vOP); float h2 = hsh(vOP * 0.5 + 3.1);\nfloat fl = step(0.78, hh); diffuseColor.rgb = mix(diffuseColor.rgb, mix(uF1, uF2, step(0.5, h2)), fl);')
          .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.9, fl);')
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.3, fl);');
      };
      m.customProgramCacheKey = () => 'fleck' + it.id;
    }
    return m;
  }
  return new THREE.MeshStandardMaterial({ color: it.color, roughness: it.rough + (it.kind === 'nugget' ? 0.15 : 0), metalness: it.metal, envMapIntensity: it.metal > 0.5 ? 1.3 : 1, flatShading: it.kind === 'nugget' || it.kind === 'meteor' });
}

// pieces inside the rock are hidden by the rock; the camera cutaway must hide them too, or they'd float in view
function withCutaway(m) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    Object.assign(sh.uniforms, { uCam: U.uCam, uTgt: U.uTgt, uCut: U.uCut });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCW;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvCW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec3 uCam, uTgt; uniform float uCut; varying vec3 vCW;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (uCut > 0.0) { vec3 seg = uTgt - uCam; float t = clamp(dot(vCW - uCam, seg) / max(dot(seg, seg), 1e-4), 0.0, 1.0);
        if (length(vCW - (uCam + seg * t)) < uCut * (1.0 - smoothstep(0.78, 0.98, t))) discard; }`);
  };
  const k = m.customProgramCacheKey?.bind(m);
  m.customProgramCacheKey = () => 'cut' + (k ? k() : '');
  return m;
}

export class OreField {
  constructor(world, scene) {
    this.world = world;
    this.meshes = {};
    this.geos = {}; this.mats = {};
    const counts = {};
    for (const d of world.deposits) counts[d.item.id] = (counts[d.item.id] || 0) + d.pieces.length;
    const m4 = new THREE.Matrix4(), s = new THREE.Vector3();
    for (const it of ITEMS) {
      this.geos[it.id] = pieceGeometry(it);
      this.mats[it.id] = withCutaway(pieceMaterial(it));
      const n = counts[it.id] || 0; if (!n) continue;
      const im = new THREE.InstancedMesh(this.geos[it.id], this.mats[it.id], n);
      im.castShadow = false; im.receiveShadow = true;
      im.userData.item = it.id; im.userData.map = [];
      this.meshes[it.id] = im; scene.add(im);
      im.count = 0;
    }
    for (const d of world.deposits) {
      const im = this.meshes[d.item.id];
      for (const p of d.pieces) {
        p.inst = im.count++;
        im.userData.map[p.inst] = d.id;
        m4.compose(p.pos, p.q, s.setScalar(d.taken ? 0 : p.s));
        im.setMatrixAt(p.inst, m4);
      }
    }
    for (const im of Object.values(this.meshes)) { im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }
  }
  hide(d) {
    const im = this.meshes[d.item.id], m4 = new THREE.Matrix4();
    for (const p of d.pieces) { m4.compose(p.pos, p.q, new THREE.Vector3(0, 0, 0)); im.setMatrixAt(p.inst, m4); }
    im.instanceMatrix.needsUpdate = true;
  }
  // a loose copy of a deposit's pieces (for the fly-to-the-miner animation)
  looseCopy(d) {
    const g = new THREE.Group();
    for (const p of d.pieces) {
      const m = new THREE.Mesh(this.geos[d.item.id], this.mats[d.item.id].userData.plain ||= pieceMaterial(d.item));
      m.position.copy(p.pos); m.quaternion.copy(p.q); m.scale.setScalar(p.s);
      g.add(m);
    }
    return g;
  }
}

// ---------------------------------------------------------------- relics lying on the mountain
export function relicModel(id) {
  const g = new THREE.Group();
  const rust = new THREE.MeshStandardMaterial({ color: 0x6a3d22, roughness: 0.9, metalness: 0.5 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a14a, roughness: 0.3, metalness: 1 });
  const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m; };
  if (id === 'lantern') {
    add(new THREE.CylinderGeometry(0.07, 0.08, 0.03, 12), rust, 0, 0.015);
    add(new THREE.CylinderGeometry(0.055, 0.055, 0.14, 12, 1, true), new THREE.MeshStandardMaterial({ color: 0xd8e2d0, roughness: 0.05, transparent: true, opacity: 0.45 }), 0, 0.1);
    add(new THREE.ConeGeometry(0.075, 0.07, 12), rust, 0, 0.2);
    add(new THREE.TorusGeometry(0.06, 0.006, 6, 16, Math.PI), rust, 0, 0.24);
    for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.008, 0.14, 0.008), rust, Math.cos(i * 1.57) * 0.058, 0.1, Math.sin(i * 1.57) * 0.058);
  } else if (id === 'arrow') {
    const s = new THREE.Shape(); s.moveTo(0, 0.09); s.lineTo(0.035, -0.02); s.lineTo(0.015, -0.03); s.lineTo(0.012, -0.05); s.lineTo(-0.012, -0.05); s.lineTo(-0.015, -0.03); s.lineTo(-0.035, -0.02); s.closePath();
    add(new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 }), new THREE.MeshStandardMaterial({ color: 0x3b3a40, roughness: 0.35, flatShading: true }), 0, 0.012, 0, -Math.PI / 2);
  } else if (id === 'pan') {
    const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(0.1, 0), new THREE.Vector2(0.17, 0.05), new THREE.Vector2(0.18, 0.055)];
    add(new THREE.LatheGeometry(pts, 24), new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: 0.45, metalness: 0.9, side: THREE.DoubleSide }), 0, 0.005);
    for (let i = 0; i < 6; i++) add(new THREE.SphereGeometry(0.006, 6, 4), brass, (R() - 0.5) * 0.12, 0.01, (R() - 0.5) * 0.12);
  } else if (id === 'watch') {
    add(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 24), brass, 0, 0.006);
    add(new THREE.CircleGeometry(0.03, 24), new THREE.MeshStandardMaterial({ color: 0xf2ecd8, roughness: 0.4 }), 0, 0.0125, 0, -Math.PI / 2);
    add(new THREE.TorusGeometry(0.008, 0.002, 6, 12), brass, 0, 0.006, -0.042);
    add(new THREE.BoxGeometry(0.002, 0.001, 0.022), new THREE.MeshBasicMaterial({ color: 0x111111 }), 0.005, 0.013, -0.006, 0, 0.5);
  } else if (id === 'horn') {
    const pts = []; for (let t = 0; t <= 1; t += 0.05) pts.push(new THREE.Vector3(Math.sin(t * 2.4) * 0.22, t * 0.06, (1 - Math.cos(t * 2.4)) * 0.18));
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.03, 10);
    const p = tube.attributes.position; // taper toward the tip
    add(tube, new THREE.MeshStandardMaterial({ color: 0xcfc2a2, roughness: 0.7 }), 0, 0.03);
  } else if (id === 'chest') {
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a2f1c, roughness: 0.85 });
    add(new THREE.BoxGeometry(0.6, 0.32, 0.38), wood, 0, 0.12);
    add(new THREE.CylinderGeometry(0.19, 0.19, 0.6, 16, 1, false, 0, Math.PI), wood, 0, 0.28, 0, 0, 0, Math.PI / 2);
    for (const x of [-0.24, 0, 0.24]) add(new THREE.BoxGeometry(0.04, 0.34, 0.4), new THREE.MeshStandardMaterial({ color: 0x2e2c2a, metalness: 0.9, roughness: 0.5 }), x, 0.12);
    add(new THREE.BoxGeometry(0.07, 0.09, 0.03), brass, 0, 0.2, 0.2);
    for (let i = 0; i < 10; i++) add(new THREE.CylinderGeometry(0.02, 0.02, 0.004, 12), brass, (R() - 0.5) * 0.5, 0.005, 0.25 + R() * 0.15, (R() - 0.5) * 0.4);
  }
  g.scale.setScalar(id === 'chest' ? 1 : 1.6);
  return g;
}

// a soft twinkle sprite (for things you can spot from afar)
export function sparkleTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.15, 'rgba(255,250,220,0.8)'); gr.addColorStop(1, 'rgba(255,240,200,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = 2;
  x.beginPath(); x.moveTo(32, 2); x.lineTo(32, 62); x.moveTo(2, 32); x.lineTo(62, 32); x.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
