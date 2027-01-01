// The creek: a tannin-stained Australian river pool seen from under the water.
// Riverbed (pebbles, sand, silt, leaf litter), boulders, sunken red-gum snags, roots, ribbonweed, reeds,
// the water surface seen from below (Snell's window), sun shafts, drifting silt, and every collider.
import * as THREE from 'three';
import { patch, U } from './shaders.js';
import { tube, fin, rand } from './sweep.js';

// ---------- small JS noise (matches nothing in GLSL; only used to build geometry) ----------
function h2(x, y) { let n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); }
function vn(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = h2(ix, iy), b = h2(ix + 1, iy), c = h2(ix, iy + 1), d = h2(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
export function fbm(x, y, oct = 4) { let a = 0.5, s = 0; for (let i = 0; i < oct; i++) { s += a * vn(x, y); x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; a *= 0.5; } return s; }
function n3(x, y, z) { return vn(x + z * 1.7, y - z * 1.3) * 0.5 + vn(y * 1.3 + 5, z * 1.3 - 2) * 0.5; }
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export const WATER_Y = 0;

// ---------- heightfield terrain (exact: collision samples the very triangles that are drawn) ----------
export class Terrain {
  constructor(fn, x0, x1, z0, z1, cell, ox = 0) {
    this.x0 = x0 + ox; this.z0 = z0; this.cell = cell; this.ox = ox;
    this.nx = Math.round((x1 - x0) / cell); this.nz = Math.round((z1 - z0) / cell);
    const NX = this.nx + 1, NZ = this.nz + 1;
    this.H = new Float32Array(NX * NZ);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) this.H[j * NX + i] = fn(x0 + i * cell, z0 + j * cell);
    const pos = new Float32Array(NX * NZ * 3), idx = [];
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i; pos[k * 3] = this.x0 + i * cell; pos[k * 3 + 1] = this.H[k]; pos[k * 3 + 2] = z0 + j * cell; }
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) {
      const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1;
      idx.push(a, c, b, b, c, d); // split along the b-c diagonal (matches height())
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(idx.length > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox();
    this.geo = g;
  }
  height(x, z) {
    const NX = this.nx + 1;
    let fx = (x - this.x0) / this.cell, fz = (z - this.z0) / this.cell;
    fx = clamp(fx, 0, this.nx - 1e-4); fz = clamp(fz, 0, this.nz - 1e-4);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = this.H[j * NX + i], b = this.H[j * NX + i + 1], c = this.H[(j + 1) * NX + i], d = this.H[(j + 1) * NX + i + 1];
    // triangles (a,c,b) and (b,c,d) split by the diagonal u+v=1
    return (u + v <= 1) ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  normal(x, z, out = new THREE.Vector3()) {
    const e = this.cell * 0.5;
    const gx = (this.height(x + e, z) - this.height(x - e, z)) / (2 * e), gz = (this.height(x, z + e) - this.height(x, z - e)) / (2 * e);
    return out.set(-gx, 1, -gz).normalize();
  }
}

// creek bed shape
export function creekH(x, z) {
  const zc = z - 2.0 * Math.sin(x * 0.075) - 0.8 * Math.sin(x * 0.19 + 1);
  const ex = x / 42, ez = zc / 12.5, e = Math.sqrt(ex * ex + ez * ez);
  const inside = sstep(1.06, 0.84, e);
  const hole = 1.9 * Math.exp(-((x - 14) ** 2 / 50 + (zc + 1) ** 2 / 18));
  const shelf = 0.8 * Math.exp(-((x + 27) ** 2 / 60 + zc * zc / 40));
  const n = (fbm(x * 0.18 + 3, z * 0.18 - 2) - 0.5) * 0.5 + (fbm(x * 0.9, z * 0.9) - 0.5) * 0.08 + (vn(x * 3.1, z * 3.1) - 0.5) * 0.02;
  const ripple = Math.sin(x * 9 + Math.sin(z * 2.1) * 2) * 0.012 * sstep(0.4, 0.7, fbm(x * 0.1, z * 0.1));
  const depth = 0.55 + 2.7 * Math.pow(clamp(1 - e, 0, 1), 0.55) + hole - shelf;
  const pool = -depth + n * (0.6 + 0.4 * inside) + ripple;
  const bank = Math.min(1.7, 0.3 + (e - 1) * 7 + n * 0.4);
  return lerp(bank, pool, inside);
}

// ---------- materials ----------
function bedMaterial(key = 'bed') {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
  return patch(m, {
    key,
    fragPars: 'float gH;',
    color: /* glsl */`
      vec2 p = vWPos.xz;
      float zone = fbm2(p * .09 + 3.);
      float mud = smoothstep(.55, .7, fbm2(p * .13 - 7.)) ;
      float sand = smoothstep(.42, .6, zone) * (1. - mud);
      float bank = smoothstep(-0.9, -0.1, vWPos.y);
      vec3 v = voro(p * 8.5);   // pebbles ~12 cm
      vec3 g = voro(p * 26.);   // gravel
      float pebH = smoothstep(0., .45, v.y - v.x);
      float grvH = smoothstep(0., .5, g.y - g.x);
      vec3 pc = mix(vec3(.45,.40,.33), vec3(.30,.28,.25), v.z);
      pc = mix(pc, vec3(.52,.42,.30), step(.82, v.z));           // ironstone
      pc = mix(pc, vec3(.62,.6,.55), step(.93, v.z) * .7);        // quartz
      vec3 gc = mix(vec3(.38,.33,.27), vec3(.55,.47,.36), g.z);
      vec3 gravel = mix(gc * (.7 + .3 * grvH), pc * (.62 + .4 * pebH), smoothstep(.35, .65, fbm2(p * .35)));
      float sr = sin(p.x * 9. + sin(p.y * 2.1) * 2.) * .5 + .5;
      vec3 sandC = vec3(.6,.52,.39) * (.86 + .14 * sr) * (.9 + .2 * vnoise2(p * 40.));
      vec3 mudC = vec3(.24,.2,.15) * (.85 + .3 * vnoise2(p * 6.));
      vec3 c = mix(gravel, sandC, sand);
      c = mix(c, mudC, max(mud, bank * .85));
      float litter = smoothstep(.62, .75, fbm2(p * .5 + 11.)) * (1. - bank * .5);
      vec3 lv = voro(p * 14. + 2.);
      c = mix(c, mix(vec3(.33,.2,.1), vec3(.5,.33,.16), lv.z), litter * smoothstep(.0, .3, lv.y - lv.x) * .85);
      // fine silt settles on top, algae film greens it
      float film = smoothstep(.3, .8, fbm2(p * .7 + 1.7));
      c = mix(c, c * vec3(.78, .9, .62), film * .55);
      c *= (.9 + .2 * vnoise2(p * 3.)) * .72;
      diffuseColor.rgb = c;
      gH = mix(mix(grvH * .3, pebH, smoothstep(.35, .65, fbm2(p * .35))), sr * .25, sand) * (1. - mud) * (1. - bank * .7);`,
    rough: 'roughnessFactor = mix(.95, .7, film * .6);',
    normal: /* glsl */`{
      vec2 dH = vec2(dFdx(gH), dFdy(gH)) * 1.6;
      vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
      vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
      vec3 gr = sign(det) * (dH.x * r1 + dH.y * r2);
      normal = normalize(abs(det) * normal - gr * .012); }`,
  });
}

function rockMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  return patch(m, {
    key: 'rock',
    fragPars: 'float gH;',
    color: /* glsl */`
      vec3 q = vWPos * 2.2;
      float n = fbm3(q), n2 = fbm3(vWPos * 9.);
      float strata = sin(vWPos.y * 22. + n * 6.) * .5 + .5;
      vec3 base = mix(vec3(.36,.33,.29), vec3(.5,.45,.38), n);
      base = mix(base, vec3(.27,.24,.22), strata * .25);
      base *= .82 + .3 * n2;
      float up = smoothstep(.1, .8, vWNrm.y);
      vec3 algae = mix(vec3(.2,.27,.1), vec3(.32,.36,.14), n2);
      base = mix(base, algae, up * smoothstep(.35, .6, fbm3(vWPos * 3.5 + 4.)) * .8);
      base = mix(base, base * vec3(.7,.75,.6), smoothstep(-.2, -.6, vWNrm.y) * .4);
      diffuseColor.rgb = base; gH = n2 + strata * .2;`,
    rough: 'roughnessFactor = .78 - .25 * smoothstep(.1, .8, vWNrm.y);',
    normal: /* glsl */`{
      vec2 dH = vec2(dFdx(gH), dFdy(gH));
      vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
      vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
      normal = normalize(abs(det) * normal - sign(det) * (dH.x * r1 + dH.y * r2) * .02); }`,
  });
}

function barkMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  return patch(m, {
    key: 'bark',
    fragPars: 'float gH;',
    color: /* glsl */`
      // object space: the log runs along Y
      vec2 bp = vec2(atan(vOPos.x, vOPos.z) * 3.0, vOPos.y * .9);
      vec3 v = voro(vec2(bp.x * 2.2, bp.y * .55));
      float fiss = smoothstep(.0, .18, v.y - v.x);
      float n = fbm3(vWPos * 4.);
      vec3 c = mix(vec3(.17,.13,.1), vec3(.36,.31,.26), fiss * (.6 + .4 * n));
      c = mix(c, vec3(.48,.43,.36), smoothstep(.75, .95, fbm3(vWPos * 1.3)) * .5);    // smooth gum patches
      float up = smoothstep(.0, .8, vWNrm.y);
      c = mix(c, mix(vec3(.16,.2,.08), vec3(.3,.31,.13), n), up * .65 * smoothstep(.3, .6, fbm3(vWPos * 2.5)));
      diffuseColor.rgb = c; gH = fiss;`,
    rough: 'roughnessFactor = .92 - .3 * smoothstep(.0, .8, vWNrm.y);',
    normal: /* glsl */`{
      vec2 dH = vec2(dFdx(gH), dFdy(gH));
      vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
      vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
      normal = normalize(abs(det) * normal - sign(det) * (dH.x * r1 + dH.y * r2) * .02); }`,
  });
}

// ---------- the world ----------
export class World {
  constructor(scene, quality = 'high') {
    this.scene = scene; this.q = quality;
    this.group = new THREE.Group(); scene.add(this.group);
    this.spheres = []; this.capsules = []; this.grid = new Map();
    this.bedMat = bedMaterial();
    this.terrain = new Terrain(creekH, -50, 50, -19, 19, quality === 'low' ? 0.4 : 0.25);
    const bed = new THREE.Mesh(this.terrain.geo, this.bedMat);
    bed.receiveShadow = true; this.group.add(bed);
    this.rand = rand; rand.seed(777);
    this.buildRocks();
    this.buildLogs();
    this.buildPlants();
    this.buildSurface();
    this.buildShafts();
    this.buildSilt();
    this.indexColliders();
  }
  bedY(x, z) { return this.terrain.height(x, z); }
  inPool(x, z, minDepth = 0.4) { return this.bedY(x, z) < WATER_Y - minDepth; }
  randomPoolPoint(minDepth = 0.6, tries = 60) {
    for (let i = 0; i < tries; i++) {
      const x = (Math.random() * 2 - 1) * 40, z = (Math.random() * 2 - 1) * 14;
      if (this.inPool(x, z, minDepth)) return new THREE.Vector3(x, this.bedY(x, z), z);
    }
    return new THREE.Vector3(0, this.bedY(0, 0), 0);
  }

  buildRocks() {
    const r = this.rand, variants = [];
    for (let v = 0; v < 5; v++) {
      const g = new THREE.IcosahedronGeometry(1, this.q === 'low' ? 3 : 5);
      const p = g.attributes.position, sx = 1 + r() * 0.5, sy = 0.55 + r() * 0.35, sz = 0.8 + r() * 0.4, off = r() * 50;
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const d = 1 + (n3(x * 1.6 + off, y * 1.6, z * 1.6) - 0.5) * 0.36 + (n3(x * 5 + off, y * 5, z * 5) - 0.5) * 0.08;
        x *= d * sx; y *= d * sy; z *= d * sz;
        if (y < -0.35 * sy) y = -0.35 * sy + (y + 0.35 * sy) * 0.15; // flat-ish underside, sits in the bed
        p.setXYZ(i, x, y, z);
      }
      g.computeVertexNormals();
      variants.push({ g, sx, sy, sz, tab: radialTable(g) });
    }
    this.rockMat = rockMaterial();
    const lists = variants.map(() => []);
    const tryPlace = (scale) => {
      for (let t = 0; t < 30; t++) {
        const x = (r() * 2 - 1) * 41, z = (r() * 2 - 1) * 15;
        const y = this.bedY(x, z);
        if (y > -0.25 || y < -6) continue;
        let ok = true;
        for (const s of this.spheres) if (Math.hypot(s.c.x - x, s.c.z - z) < s.r + scale * 1.1) { ok = false; break; }
        if (!ok) continue;
        return new THREE.Vector3(x, y, z);
      }
      return null;
    };
    const N = 230;
    for (let i = 0; i < N; i++) {
      const big = i < 26;
      const scale = big ? 0.55 + r() * 0.7 : 0.1 + Math.pow(r(), 2) * 0.45;
      const p = tryPlace(scale); if (!p) continue;
      const vi = Math.floor(r() * variants.length), v = variants[vi];
      const rotY = r() * Math.PI * 2, tilt = (r() - 0.5) * 0.3;
      const sink = scale * v.sy * 0.25;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y + scale * v.sy * 0.35 - sink, p.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, rotY, tilt * 0.5)), new THREE.Vector3(scale, scale, scale));
      lists[vi].push(m);
      // collider: the rock's real outline, as a radius per direction (star-shaped), in the rock's own space
      const inv = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, rotY, tilt * 0.5)).invert();
      const ctr = new THREE.Vector3(p.x, p.y + scale * v.sy * 0.35 - sink, p.z);
      this.spheres.push({ c: ctr, r: scale * v.tab.max, rock: true, scale, inv, tab: v.tab });
    }
    this.rockMeshes = [];
    variants.forEach((v, i) => {
      if (!lists[i].length) return;
      const im = new THREE.InstancedMesh(v.g, this.rockMat, lists[i].length);
      lists[i].forEach((m, k) => im.setMatrixAt(k, m));
      im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere();
      this.group.add(im); this.rockMeshes.push(im);
    });
    this.rockSpots = this.spheres.filter(s => s.scale < 0.6).map(s => s.c.clone());
  }

  buildLogs() {
    const r = this.rand; this.barkMat = barkMaterial();
    const defs = [
      [[-12, -1.8, -4], [-5, -2.6, 2], 0.33], [[6, -0.2, 10.5], [10, -3.0, 3], 0.28], [[20, -3.5, -6], [26, -2.6, 1], 0.4],
      [[-25, 0.4, -9.5], [-21, -1.6, -3], 0.25], [[30, 0.5, 10], [27, -1.6, 4], 0.22], [[-34, -0.9, 3], [-29, -1.3, 7], 0.3],
      [[2, -3.0, -3], [3, -3.0, -9], 0.2], [[-2, 0.45, -12.5], [1.5, -2.2, -6.5], 0.24], [[14, -3.9, 2.5], [17, -4.2, -3], 0.35],
    ];
    const geos = [];
    for (const [a0, b0, rad] of defs) {
      const a = new THREE.Vector3(...a0), b = new THREE.Vector3(...b0);
      // make sure lower ends actually rest on the bed (not floating, not buried)
      for (const p of [a, b]) { const by = this.bedY(p.x, p.z); if (p.y < by + rad * 0.6) p.y = by + rad * 0.6; if (p.y > by + rad * 0.6 && by < -0.3 && p.y < -0.2) p.y = by + rad * 0.6; }
      const L = a.distanceTo(b);
      const g = new THREE.CylinderGeometry(rad * 0.85, rad, L, 28, Math.ceil(L * 6), false);
      const p = g.attributes.position, off = r() * 40;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ang = Math.atan2(x, z);
        const rr = Math.hypot(x, z); if (rr < 1e-5) continue;
        const d = 1 + (n3(Math.cos(ang) * 2 + off, y * 1.5, Math.sin(ang) * 2) - 0.5) * 0.18 + Math.sin(ang * 9 + y * 2) * 0.015;
        p.setX(i, x * d); p.setZ(i, z * d);
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, this.barkMat);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      m.castShadow = true; m.receiveShadow = true; this.group.add(m);
      this.capsules.push({ a: a.clone(), b: b.clone(), r: rad * 1.04, rb: rad * 0.85 * 1.04, cyl: true, log: true });
      // a few broken branch stubs
      const nb = 2 + Math.floor(r() * 3);
      for (let k = 0; k < nb; k++) {
        const t = 0.2 + r() * 0.6, base = a.clone().lerp(b, t);
        const axis = b.clone().sub(a).normalize();
        let side = new THREE.Vector3(r() - 0.5, r() * 0.8 + 0.2, r() - 0.5).normalize();
        side.addScaledVector(axis, -side.dot(axis)).normalize();
        const len = 0.5 + r() * 1.4, br = rad * (0.25 + r() * 0.2);
        const tip = base.clone().addScaledVector(side, rad + len).addScaledVector(axis, len * 0.4 * (r() - 0.3));
        if (tip.y > -0.05) continue;
        if (tip.y < this.bedY(tip.x, tip.z) + br) continue;
        const bg = tube([base, base.clone().lerp(tip, 0.5).add(new THREE.Vector3((r() - .5) * .2, (r() - .5) * .2, (r() - .5) * .2)), tip], t2 => br * (1 - t2 * 0.55), 10, 10);
        const bm = new THREE.Mesh(bg, this.barkMat); bm.castShadow = true; bm.receiveShadow = true; this.group.add(bm);
        this.capsules.push({ a: base.clone().addScaledVector(side, rad * 0.5), b: tip.clone(), r: br * 0.85, log: true });
      }
    }
    // tree roots hanging off the banks into the water
    const roots = 26;
    for (let i = 0; i < roots; i++) {
      for (let t = 0; t < 20; t++) {
        const x = (r() * 2 - 1) * 38, side = r() < 0.5 ? -1 : 1;
        // walk inwards from the bank until the water is ~0.4 m deep
        let z = side * 18, y = this.bedY(x, z);
        while (Math.abs(z) > 1 && this.bedY(x, z) > -0.15) z -= side * 0.2;
        if (Math.abs(z) <= 1) continue;
        const top = new THREE.Vector3(x, 0.25, z + side * 0.6);
        const pts = [top];
        let p = top.clone();
        const n = 4 + Math.floor(r() * 3);
        for (let k = 0; k < n; k++) {
          p = p.clone().add(new THREE.Vector3((r() - 0.5) * 0.5, -0.25 - r() * 0.25, -side * (0.2 + r() * 0.35)));
          const by = this.bedY(p.x, p.z); if (p.y < by + 0.03) p.y = by + 0.03;
          pts.push(p);
        }
        const rr = 0.025 + r() * 0.04;
        const rg = tube(pts, t2 => rr * (1 - t2 * 0.6), 24, 7);
        const rm = new THREE.Mesh(rg, this.barkMat); rm.castShadow = true; this.group.add(rm);
        for (let k = 0; k < pts.length - 1; k++) this.capsules.push({ a: pts[k].clone(), b: pts[k + 1].clone(), r: rr, root: true });
        break;
      }
    }
  }

  buildPlants() {
    const r = this.rand;
    // ribbonweed (Vallisneria): long soft ribbons that lean and sway with the current
    const blade = new THREE.PlaneGeometry(0.012, 1, 1, 10); blade.translate(0, 0.5, 0);
    const bp = blade.attributes.position; for (let i = 0; i < bp.count; i++) { const y = bp.getY(i); bp.setX(i, bp.getX(i) * (1 - y * 0.25)); }
    const weedMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide });
    patch(weedMat, {
      key: 'weed', caustic: 0.6,
      vertexPars: 'attribute float aPhase;',
      vertex: /* glsl */`{
        float h = position.y;
        vec4 ip = instanceMatrix * vec4(0., 0., 0., 1.);
        float ph = ip.x * .6 + ip.z * .4;
        float lean = h * h * (.55 + .15 * sin(uTime * .6 + ph));
        float wav = sin(h * 5. - uTime * 1.6 + ph) * .06 * h;
        transformed.x += lean * .55 + wav;
        transformed.z += sin(h * 3. + uTime * .9 + ph * 1.3) * .05 * h + lean * .2;
        transformed.y *= 1. - lean * .12;
        transformed.x += sin(h * 9. + ph) * .004; }`,
      color: /* glsl */`
        float hh = clamp(vOPos.y, 0., 1.);
        vec3 c = mix(vec3(.13,.22,.06), vec3(.36,.5,.16), hh);
        c *= .8 + .4 * vnoise(vec3(vWPos.xz * 3., vOPos.y * 2.));
        c = mix(c, vec3(.4,.36,.18), smoothstep(.85, 1., hh) * .5);
        diffuseColor.rgb = c;`,
    });
    weedMat.emissive = new THREE.Color(0x0a1a04);
    const mats = [];
    this.weedSpots = [];
    const patches = 22;
    for (let k = 0; k < patches; k++) {
      let cx = 0, cz = 0, ok = false;
      for (let t = 0; t < 40 && !ok; t++) { cx = (r() * 2 - 1) * 38; cz = (r() * 2 - 1) * 12; const y = this.bedY(cx, cz); ok = y < -0.9 && y > -3.4; }
      if (!ok) continue;
      this.weedSpots.push(new THREE.Vector3(cx, this.bedY(cx, cz), cz));
      const n = this.q === 'low' ? 140 : 320, rad = 1.2 + r() * 1.8;
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2, d = Math.sqrt(r()) * rad, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        const y = this.bedY(x, z); if (y > -0.5) continue;
        const len = Math.min(-y - 0.1, (0.5 + r() * 1.1) * (1 - d / rad * 0.5));
        const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.02, z), new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - .5) * .3, r() * Math.PI, (r() - .5) * .3)), new THREE.Vector3(1 + r() * 0.6, len, 1));
        mats.push(m);
      }
    }
    const weed = new THREE.InstancedMesh(blade, weedMat, mats.length);
    mats.forEach((m, i) => weed.setMatrixAt(i, m)); weed.computeBoundingSphere(); weed.frustumCulled = false;
    this.group.add(weed);

    // reeds (Phragmites) in the shallows, piercing the surface
    const reed = new THREE.CylinderGeometry(0.004, 0.007, 1, 5, 1); reed.translate(0, 0.5, 0);
    const reedMat = patch(new THREE.MeshStandardMaterial({ color: 0x5a6a34, roughness: 0.7 }), { key: 'reed', color: 'diffuseColor.rgb *= .7 + .5 * vnoise(vec3(vWPos.xz * 9., vWPos.y * 4.)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.35,.3,.18), smoothstep(-.3, -1.2, vWPos.y));' });
    const rm = [];
    for (let i = 0; i < 2600 && rm.length < 1500; i++) {
      const x = (r() * 2 - 1) * 46, z = (r() * 2 - 1) * 17, y = this.bedY(x, z);
      if (y > -0.08 || y < -0.85) continue;
      if (fbm(x * 0.15, z * 0.15) < 0.45) continue;
      const h = -y + 0.6 + r() * 1.2;
      const rq = new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - .5) * .12, 0, (r() - .5) * .12)), sx = 1 + r(), sz = 1 + r();
      rm.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.02, z), rq, new THREE.Vector3(sx, h, sz)));
      const ra = new THREE.Vector3(x, y - 0.02, z), rb = new THREE.Vector3(0, h, 0).applyQuaternion(rq).add(ra);
      this.capsules.push({ a: ra, b: rb, r: 0.0055 * (sx + sz) * 0.5, reed: true });
    }
    const reeds = new THREE.InstancedMesh(reed, reedMat, rm.length);
    rm.forEach((m, i) => reeds.setMatrixAt(i, m)); reeds.computeBoundingSphere(); this.group.add(reeds);

    // eucalyptus leaves settled on the bed
    const leaf = fin([[0, -0.06], [0.009, -0.03], [0.011, 0.01], [0.006, 0.05], [0, 0.07], [-0.004, 0.04], [-0.009, 0], [-0.007, -0.04]], 0.0006, (x, y) => x * x * 4);
    leaf.rotateX(-Math.PI / 2);
    const leafMat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide }), {
      key: 'leaf', color: 'float k = h31(floor(vWPos * 7.)); diffuseColor.rgb = mix(vec3(.34,.2,.09), vec3(.55,.36,.16), k) * (.8 + .3 * vnoise(vWPos * 60.)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.28,.26,.12), step(.85, k));',
    });
    const lm = [];
    for (let i = 0; i < 1800; i++) {
      const x = (r() * 2 - 1) * 42, z = (r() * 2 - 1) * 15, y = this.bedY(x, z);
      if (y > -0.1) continue;
      if (fbm(x * 0.5 + 11, z * 0.5) < 0.5 && r() > 0.25) continue;
      const nrm = this.terrain.normal(x, z);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), nrm).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * 6.28, 0)));
      const s = 0.8 + r() * 0.9;
      lm.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + 0.004, z), q, new THREE.Vector3(s, s, s)));
    }
    const leaves = new THREE.InstancedMesh(leaf, leafMat, lm.length);
    lm.forEach((m, i) => leaves.setMatrixAt(i, m)); leaves.computeBoundingSphere(); leaves.receiveShadow = true; this.group.add(leaves);
  }

  buildSurface() {
    const g = new THREE.PlaneGeometry(160, 80, 1, 1); g.rotateX(Math.PI / 2); // faces down
    this.surfMat = new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uFogCol: { value: new THREE.Color() }, uFogD: { value: 0.08 }, uSun: U.uSunDir, uSky: { value: new THREE.Color(0xd9eef0) } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */`
        uniform float uTime, uFogD; uniform vec3 uFogCol, uSun, uSky; varying vec3 vW;
        float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
        float hgt(vec2 p){ return vn(p * 1.7 + vec2(uTime * .35, uTime * .1)) * .6 + vn(p * 4.3 - vec2(uTime * .5, -uTime * .3)) * .3 + vn(p * 11. + uTime * .9) * .1; }
        void main(){
          vec3 V = normalize(vW - cameraPosition);          // looking up: V.y > 0
          vec2 p = vW.xz; float e = .05;
          vec3 n = normalize(vec3(hgt(p + vec2(e,0)) - hgt(p - vec2(e,0)), .16, hgt(p + vec2(0,e)) - hgt(p - vec2(0,e))));
          // water -> air refraction (n = 1.33). Inside Snell's window we see the sky and the canopy.
          vec3 T = refract(V, -n, 1.333);
          vec3 col;
          float dist = length(vW - cameraPosition);
          float glint = pow(clamp(hgt(p * 1.3) * 1.25 - .2, 0., 1.), 3.);
          if (dot(T, T) > .0) {
            float up = clamp(T.y, 0., 1.);
            // Snell's window: the whole sky squeezed into a bright 97-degree circle, ringed by the bank's trees
            vec2 cp = vW.xz * .7 + T.xz / max(T.y, .12) * 3.;
            float leaves = smoothstep(.5, .66, vn(cp * .45) * .55 + vn(cp * 1.7) * .3 + vn(cp * 7.) * .15) * smoothstep(.95, .35, up);
            float sunK = pow(max(dot(T, normalize(uSun)), 0.), 24.);
            vec3 sky = mix(uSky * 1.25, vec3(1.25, 1.12, .9) * 2.4, sunK);
            col = mix(sky, vec3(.09, .12, .06), leaves);
            col = mix(col, uFogCol * 1.6, smoothstep(.25, .0, up));       // the bright window fades at its rim
            col *= 1. + pow(max(dot(T, normalize(uSun)), 0.), 400.) * 5.;
          } else {
            // beyond the critical angle the surface is a wobbling mirror of the green water below
            col = uFogCol * (1.05 + glint * .5);
          }
          float f = 1. - exp(-uFogD * uFogD * dist * dist);
          col = mix(col, uFogCol, clamp(f, 0., 1.));
          gl_FragColor = vec4(col, 1.);
          #include <colorspace_fragment>
        }`,
      side: THREE.DoubleSide, fog: false,
    });
    this.surface = new THREE.Mesh(g, this.surfMat); this.surface.position.y = WATER_Y; this.surface.renderOrder = -1;
    this.group.add(this.surface);
  }

  buildShafts() {
    const N = 16;
    const g = new THREE.PlaneGeometry(1, 1, 1, 8); g.translate(0, -0.5, 0);
    this.shaftMat = new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uAlpha: { value: 0.11 } },
      vertexShader: 'varying vec2 vUv; varying float vSeed; varying vec3 vW; void main(){ vUv = uv; vSeed = instanceMatrix[3][0] * .37 + instanceMatrix[3][2] * .71; vec4 w = modelMatrix * instanceMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */`
        uniform float uTime, uAlpha; varying vec2 vUv; varying float vSeed; varying vec3 vW;
        float h(float x){ return fract(sin(x * 91.3) * 47453.1); }
        float n1(float x){ float i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(h(i), h(i+1.), f); }
        void main(){
          float x = vUv.x;
          float beam = n1(x * 7. + vSeed * 9. + uTime * .25) * n1(x * 13. - uTime * .17 + vSeed);
          float edge = smoothstep(0., .25, x) * smoothstep(1., .75, x);
          float fall = smoothstep(0., .12, 1. - vUv.y) * pow(vUv.y, .7);
          float flick = .65 + .35 * n1(uTime * .8 + vSeed * 13.);
          float d = length(vW - cameraPosition);
          float near = smoothstep(.4, 2.5, d);
          float a = beam * edge * fall * flick * uAlpha * near;
          gl_FragColor = vec4(vec3(1., .97, .82) * a, a);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.shafts = new THREE.InstancedMesh(g, this.shaftMat, N); this.shafts.frustumCulled = false;
    this.shaftSeeds = []; for (let i = 0; i < N; i++) this.shaftSeeds.push({ x: (Math.random() * 2 - 1) * 14, z: (Math.random() * 2 - 1) * 14, w: 0.6 + Math.random() * 1.8 });
    this.group.add(this.shafts);
  }

  buildSilt() {
    const N = this.q === 'low' ? 1200 : 3200, B = 14;
    const pos = new Float32Array(N * 3), sz = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos[i * 3] = Math.random() * B; pos[i * 3 + 1] = Math.random() * B; pos[i * 3 + 2] = Math.random() * B; sz[i] = Math.random(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aS', new THREE.BufferAttribute(sz, 1));
    this.siltMat = new THREE.ShaderMaterial({
      uniforms: { uTime: U.uTime, uCam: { value: new THREE.Vector3() }, uB: { value: B }, uPx: { value: 1 }, uCol: { value: new THREE.Color(0.75, 0.72, 0.58) } },
      vertexShader: /* glsl */`
        uniform float uTime, uB, uPx; uniform vec3 uCam; attribute float aS; varying float vA;
        void main(){
          vec3 p = position + vec3(sin(uTime * .1 + aS * 30.) * .3 + uTime * .05, sin(uTime * .07 + aS * 11.) * .2 - uTime * .01, cos(uTime * .09 + aS * 17.) * .3);
          p = mod(p - uCam + uB * .5, uB) - uB * .5 + uCam;
          vec4 mv = viewMatrix * vec4(p, 1.);
          float d = -mv.z;
          gl_PointSize = uPx * (1. + aS * 1.6) * 9. / max(d, .2);
          vA = smoothstep(.15, .6, d) * smoothstep(uB * .5, uB * .25, d) * (p.y < 0. ? 1. : 0.) * (.12 + .3 * aS);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'uniform vec3 uCol; varying float vA; void main(){ vec2 c = gl_PointCoord - .5; float a = smoothstep(.5, .1, length(c)) * vA; gl_FragColor = vec4(uCol * a, a); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.silt = new THREE.Points(g, this.siltMat); this.silt.frustumCulled = false; this.group.add(this.silt);
  }

  // spatial hash for colliders (4 m cells)
  indexColliders() {
    const C = 4, key = (x, z) => (x + 512) * 1024 + (z + 512), add = (k, o) => { let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); if (!a.includes(o)) a.push(o); };
    for (const s of this.spheres) {
      for (let x = Math.floor((s.c.x - s.r) / C); x <= Math.floor((s.c.x + s.r) / C); x++)
        for (let z = Math.floor((s.c.z - s.r) / C); z <= Math.floor((s.c.z + s.r) / C); z++) add(key(x, z), s);
    }
    for (const c of this.capsules) {
      const x0 = Math.floor((Math.min(c.a.x, c.b.x) - c.r) / C), x1 = Math.floor((Math.max(c.a.x, c.b.x) + c.r) / C);
      const z0 = Math.floor((Math.min(c.a.z, c.b.z) - c.r) / C), z1 = Math.floor((Math.max(c.a.z, c.b.z) + c.r) / C);
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) add(key(x, z), c);
    }
  }
  near(x, z) { return this.grid.get((Math.floor(x / 4) + 512) * 1024 + Math.floor(z / 4) + 512) || EMPTY; }

  /**
   * Push sphere (p, r) out of everything solid. Returns {hit, n (last contact normal), depth (deepest push)}.
   * opts.surface: keep this far below the water surface (default r).  opts.reeds: false skips reeds.
   */
  resolve(p, r, opts = {}) {
    const out = RES; out.hit = false; out.depth = 0; out.n.set(0, 0, 0); out.what = null;
    for (let it = 0; it < 3; it++) {
      // riverbed
      const by = this.bedY(p.x, p.z);
      const nb = this.terrain.normal(p.x, p.z, TMP);
      const d = (p.y - by) * nb.y;
      if (d < r) { const push = r - d; p.addScaledVector(nb, push); out.hit = true; if (push > out.depth) { out.depth = push; out.n.copy(nb); out.what = 'bed'; } }
      for (const o of this.near(p.x, p.z)) {
        if (o.c) {
          if (!rockPen(o, p.x, p.y, p.z, r, RP)) continue;
          p.addScaledVector(RP.n, RP.d); out.hit = true;
          if (RP.d > out.depth) { out.depth = RP.d; out.n.copy(RP.n); out.what = 'rock'; }
        } else {
          if (o.reed && opts.reeds === false) continue;
          if (o.cyl) {
            if (!cylPen(o, p, r, RP)) continue;
            p.addScaledVector(RP.n, RP.d); out.hit = true;
            if (RP.d > out.depth) { out.depth = RP.d; out.n.copy(RP.n); out.what = 'log'; }
            continue;
          }
          closestOnSeg(p, o.a, o.b, CP);
          const dx = p.x - CP.x, dy = p.y - CP.y, dz = p.z - CP.z, dd = dx * dx + dy * dy + dz * dz, rr = r + o.r;
          if (dd < rr * rr) { const dl = Math.sqrt(dd) || 1e-6, push = rr - dl; p.x += dx / dl * push; p.y += dy / dl * push; p.z += dz / dl * push; out.hit = true; if (push > out.depth) { out.depth = push; out.n.set(dx / dl, dy / dl, dz / dl); out.what = o.reed ? 'reed' : 'log'; } }
        }
      }
    }
    const top = WATER_Y - (opts.surface ?? r);
    if (p.y > top) { p.y = top; }
    // never leave the pool: if the bank is above the swimmer, slide back towards deeper water
    const by2 = this.bedY(p.x, p.z);
    if (by2 > top - r * 0.5) {
      const n = this.terrain.normal(p.x, p.z, TMP), hl = Math.hypot(n.x, n.z) || 1;
      const over = Math.min(0.05, by2 - (top - r * 0.5));       // slide down-slope by how far we are over
      p.x += n.x / hl * over; p.z += n.z / hl * over;
      p.y = top;
      out.hit = true; if (!out.what) { out.what = 'bank'; out.n.set(n.x / hl, 0, n.z / hl); }
    }
    return out;
  }
  /** first solid hit along a ray (for camera): returns distance or Infinity */
  rayBlock(o, dir, maxD, rad = 0.06) {
    const step = 0.025;
    for (let t = step; t <= maxD; t += step) {
      const x = o.x + dir.x * t, y = o.y + dir.y * t, z = o.z + dir.z * t;
      if (y - rad < this.bedY(x, z)) return t - step;
      for (const ob of this.near(x, z)) {
        if (ob.reed) continue;
        if (ob.c) { if (rockPen(ob, x, y, z, rad, RP)) return Math.max(0, t - step); }
        else if (ob.cyl) { V1.set(x, y, z); if (cylPen(ob, V1, rad, RP)) return Math.max(0, t - step); }
        else { V1.set(x, y, z); closestOnSeg(V1, ob.a, ob.b, CP); if (V1.distanceToSquared(CP) < (ob.r + rad) ** 2) return Math.max(0, t - step); }
      }
    }
    return Infinity;
  }

  update(dt, cam, fogCol, fogD) {
    this.surfMat.uniforms.uFogCol.value.copy(fogCol); this.surfMat.uniforms.uFogD.value = fogD;
    this.siltMat.uniforms.uCam.value.copy(cam.position);
    // sun shafts: cylindrical billboards around the camera, slanted along the sun
    const m = MAT, q = QT, s = SC, sun = U.uSunDir.value;
    const tilt = V3.set(-sun.x, -sun.y, -sun.z).normalize();
    for (let i = 0; i < this.shaftSeeds.length; i++) {
      const k = this.shaftSeeds[i];
      let x = k.x + Math.floor((cam.position.x - k.x) / 28 + 0.5) * 28, z = k.z + Math.floor((cam.position.z - k.z) / 28 + 0.5) * 28;
      const depth = Math.max(1, -this.bedY(x, z));
      const yaw = Math.atan2(cam.position.x - x, cam.position.z - z);
      q.setFromUnitVectors(V2.set(0, -1, 0), tilt).multiply(Q2.setFromEuler(E1.set(0, yaw, 0)));
      s.set(k.w, depth / Math.max(0.3, -tilt.y), 1);
      m.compose(V1.set(x, WATER_Y, z), q, s);
      this.shafts.setMatrixAt(i, m);
    }
    this.shafts.instanceMatrix.needsUpdate = true;
  }
}
const EMPTY = [];
const RES = { hit: false, n: new THREE.Vector3(), depth: 0, what: null };
const TMP = new THREE.Vector3(), CP = new THREE.Vector3(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3(), V4 = new THREE.Vector3();
const RP = { d: 0, n: new THREE.Vector3() };
// ---- rock outline table: radius by direction (TW x TH bins over azimuth/elevation), from the real displaced geometry
const TW = 48, TH = 24;
function radialTable(g) {
  const p = g.attributes.position, t = new Float32Array(TW * TH).fill(-1); let max = 0;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), L = Math.hypot(x, y, z); max = Math.max(max, L);
    const u = Math.floor(((Math.atan2(z, x) / (2 * Math.PI)) + 1) % 1 * TW) % TW, v = Math.min(TH - 1, Math.floor((Math.asin(y / L) / Math.PI + 0.5) * TH));
    t[v * TW + u] = Math.max(t[v * TW + u], L);
  }
  // fill empty bins from neighbours, then dilate by one bin so the table never undercuts the mesh between samples
  for (let pass = 0; pass < 6; pass++) for (let v = 0; v < TH; v++) for (let u = 0; u < TW; u++) {
    if (t[v * TW + u] >= 0) continue; let m = -1;
    for (let dv = -1; dv <= 1; dv++) for (let du = -1; du <= 1; du++) { const vv = v + dv; if (vv < 0 || vv >= TH) continue; m = Math.max(m, t[vv * TW + (u + du + TW) % TW]); }
    if (m >= 0) t[v * TW + u] = m;
  }
  const o = new Float32Array(TW * TH);
  for (let v = 0; v < TH; v++) for (let u = 0; u < TW; u++) {
    let m = 0; for (let dv = -1; dv <= 1; dv++) for (let du = -1; du <= 1; du++) { const vv = Math.max(0, Math.min(TH - 1, v + dv)); m = Math.max(m, t[vv * TW + (u + du + TW) % TW]); }
    o[v * TW + u] = (m + t[v * TW + u]) * 0.5;   // halfway between the bin and its neighbourhood max: tight but no holes
  }
  return { r: o, max };
}
function tabR(tab, x, y, z, L) {
  const fu = (((Math.atan2(z, x) / (2 * Math.PI)) + 1) % 1) * TW - 0.5, fv = (Math.asin(Math.max(-1, Math.min(1, y / L))) / Math.PI + 0.5) * TH - 0.5;
  const u0 = Math.floor(fu), v0 = Math.max(0, Math.min(TH - 1, Math.floor(fv))), v1 = Math.min(TH - 1, v0 + 1), a = fu - u0, b = Math.max(0, Math.min(1, fv - v0));
  const U0 = (u0 + TW) % TW, U1 = (u0 + 1 + TW) % TW, r = tab.r;
  return (r[v0 * TW + U0] * (1 - a) + r[v0 * TW + U1] * a) * (1 - b) + (r[v1 * TW + U0] * (1 - a) + r[v1 * TW + U1] * a) * b;
}
/** sphere (x,y,z,r) vs rock o: penetration depth and world push direction into out; false if clear */
function rockPen(o, x, y, z, r, out) {
  const dx = x - o.c.x, dy = y - o.c.y, dz = z - o.c.z;
  if (dx * dx + dy * dy + dz * dz > (o.r + r) ** 2) return false;
  const q = V4.set(dx, dy, dz).applyMatrix4(o.inv).divideScalar(o.scale);
  const L = q.length(); if (L < 1e-6) q.set(0, 1, 0);
  const R = tabR(o.tab, q.x, q.y, q.z, L || 1) * o.scale, Lw = L * o.scale;
  if (Lw >= R + r) return false;
  out.d = R + r - Lw;
  out.n.set(dx, dy, dz); const nl = out.n.length(); if (nl < 1e-6) out.n.set(0, 1, 0); else out.n.divideScalar(nl);
  return true;
}
/** sphere vs tapered cylinder with flat ends (logs) */
function cylPen(o, p, r, out) {
  const ax = V4.subVectors(o.b, o.a), Lw = ax.length(); ax.divideScalar(Lw);
  const rel = V3.subVectors(p, o.a), t = rel.dot(ax);
  const radial = rel.addScaledVector(ax, -t), rho = radial.length();
  const R = o.r + (o.rb - o.r) * Math.max(0, Math.min(1, t / Lw));
  const e = t < 0 ? -t : t > Lw ? t - Lw : 0, endN = t < 0 ? -1 : 1;
  if (e === 0) {
    if (rho >= R + r) return false;
    const side = R + r - rho, cap = Math.min(t, Lw - t) + r;
    if (cap < side) { out.d = cap; out.n.copy(ax).multiplyScalar(t < Lw / 2 ? -1 : 1); }
    else { out.d = side; if (rho > 1e-6) out.n.copy(radial).divideScalar(rho); else out.n.set(0, 1, 0); }
    return true;
  }
  if (rho <= R) { if (e >= r) return false; out.d = r - e; out.n.copy(ax).multiplyScalar(endN); return true; }
  const dr = rho - R, dist = Math.hypot(dr, e); if (dist >= r) return false;
  out.d = r - dist; out.n.copy(radial).divideScalar(rho).multiplyScalar(dr / dist).addScaledVector(ax, endN * e / dist).normalize();
  return true;
}
export { rockPen };
const MAT = new THREE.Matrix4(), QT = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), SC = new THREE.Vector3(), E1 = new THREE.Euler();
export function closestOnSeg(p, a, b, out) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / (abx * abx + aby * aby + abz * abz || 1)));
  return out.set(a.x + abx * t, a.y + aby * t, a.z + abz * t);
}
export { bedMaterial, rockMaterial, barkMaterial };
