// Dragon-Egg — the forest. A 700 m round valley: your base in a flat glade in the middle, then four rings of forest,
// each walled off by a thornwall that only parts once you are a high enough level.
import * as THREE from 'three';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './tex.js';

export const WORLD_R = 350;
export const ZONES = [
  { name: 'The Glade', r0: 0, r1: 40, level: 1 },
  { name: 'Whispering Woods', r0: 40, r1: 140, level: 1 },
  { name: 'Mossy Hollow', r0: 140, r1: 220, level: 3 },
  { name: 'Ember Wilds', r0: 220, r1: 300, level: 6 },
  { name: 'Ancient Grove', r0: 300, r1: WORLD_R, level: 10 },
];
export const zoneAt = (x, z) => { const r = Math.hypot(x, z); for (let i = ZONES.length - 1; i >= 0; i--) if (r >= ZONES[i].r0) return i; return 0; };

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

const HALF = 360, RES = 1, N = HALF * 2 / RES + 1;   // heightmap: 1 m cells
export const POND = { x: 31, z: -24, r: 8.5, y: 0 };
const TRAIL_ANGLES = [0.35, 1.95, 3.55, 5.0];

export function buildWorld(scene) {
  const R = TX.rng(1234);
  const simplex = new SimplexNoise({ random: R });
  const n2 = (x, z) => simplex.noise(x, z);

  // ---------- trails: wander out from the glade to the edge ----------
  const trails = TRAIL_ANGLES.map((a0, ti) => {
    const pts = []; let a = a0, x = Math.cos(a) * 10, z = Math.sin(a) * 10;
    for (let d = 10; d < WORLD_R - 8; d += 3) {
      pts.push([x, z]);
      a += n2(d * 0.012, ti * 7.3) * 0.09;
      const want = Math.atan2(z, x); a = want + clamp(wrap(a - want), -0.7, 0.7);   // keep heading outward
      x += Math.cos(a) * 3; z += Math.sin(a) * 3;
    }
    return pts;
  });
  function wrap(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }

  // ---------- heightmap ----------
  const H = new Float32Array(N * N), PATH = new Float32Array(N * N);
  for (const pts of trails) for (const [px, pz] of pts) {
    const ci = Math.round((px + HALF) / RES), cj = Math.round((pz + HALF) / RES);
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      const ii = ci + i, jj = cj + j; if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
      const d = Math.hypot(i, j) * RES, w = 1 - smooth(1.0, 2.6, d);
      const k = jj * N + ii; PATH[k] = Math.max(PATH[k], w);
    }
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i * RES - HALF, z = j * RES - HALF, r = Math.hypot(x, z);
    let h = n2(x * 0.004, z * 0.004) * 7 + n2(x * 0.012 + 5, z * 0.012) * 3 + n2(x * 0.04, z * 0.04 - 3) * 0.8 + n2(x * 0.16, z * 0.16) * 0.1;
    h += smooth(190, 340, r) * (n2(x * 0.008 + 9, z * 0.008) * 0.5 + 0.5) * 12;
    h += smooth(WORLD_R - 10, WORLD_R + 6, r) * 14;   // the valley walls rise at the edge
    h *= smooth(22, 52, r);                            // the glade is flat
    const pd = Math.hypot(x - POND.x, z - POND.z);
    h -= 1.5 * (1 - smooth(POND.r * 0.35, POND.r + 2, pd));
    H[j * N + i] = h;
  }
  // smooth the trails into the slope a little
  for (let k = 0; k < N * N; k++) if (PATH[k] > 0) {
    const i = k % N, j = (k / N) | 0; if (i < 2 || j < 2 || i > N - 3 || j > N - 3) continue;
    let s = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) s += H[(j + b) * N + i + a];
    H[k] = lerp(H[k], s / 25, PATH[k] * 0.7);
  }
  POND.y = -0.55;
  const height = (x, z) => {
    const fx = clamp((x + HALF) / RES, 0, N - 1.001), fz = clamp((z + HALF) / RES, 0, N - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * N + i;
    return lerp(lerp(H[k], H[k + 1], tx), lerp(H[k + N], H[k + N + 1], tx), tz);
  };
  const pathAt = (x, z) => { const i = Math.round((x + HALF) / RES), j = Math.round((z + HALF) / RES); return i < 0 || j < 0 || i >= N || j >= N ? 0 : PATH[j * N + i]; };
  const normalAt = (x, z, out = new THREE.Vector3()) => out.set(height(x - 0.5, z) - height(x + 0.5, z), 1, height(x, z - 0.5) - height(x, z + 0.5)).normalize();
  const inPond = (x, z) => Math.hypot(x - POND.x, z - POND.z) < POND.r + 3 && height(x, z) < POND.y - 0.05;
  const forestDensity = (x, z) => clamp(n2(x * 0.02 + 40, z * 0.02) * 0.5 + 0.55, 0, 1);

  // ---------- ground mesh, splatted grass / dirt / leaf litter / moss ----------
  const gt = TX.groundTextures();
  const STEP = 2, M = HALF * 2 / STEP + 1;
  const geo = new THREE.PlaneGeometry(HALF * 2, HALF * 2, M - 1, M - 1); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, splat = new Float32Array(pos.count * 4);
  for (let v = 0; v < pos.count; v++) {
    const x = pos.getX(v), z = pos.getZ(v), r = Math.hypot(x, z), zi = zoneAt(x, z);
    pos.setY(v, height(x, z));
    const nrm = normalAt(x, z), slope = 1 - nrm.y;
    let dirt = Math.max(pathAt(x, z), 1 - smooth(4, 9, r) * 0.85, smooth(0.05, 0.16, slope) * 0.8, 1 - smooth(POND.r, POND.r + 2.5, Math.hypot(x - POND.x, z - POND.z)));
    const fd = forestDensity(x, z) * smooth(36, 60, r);
    let litter = fd * (zi === 3 ? 1.2 : 0.8) + (n2(x * 0.1, z * 0.1) * 0.2);
    let moss = (zi === 2 ? 0.9 : zi === 4 ? 0.55 : 0) * smooth(138, 150, r) * (0.6 + n2(x * 0.05, z * 0.05 + 3) * 0.4);
    let grass = 1 - fd * 0.7;
    dirt = clamp(dirt, 0, 1); litter = clamp(litter, 0, 1) * (1 - dirt); moss = clamp(moss, 0, 1) * (1 - dirt); grass = clamp(grass, 0, 1) * (1 - dirt);
    const s = dirt + litter + moss + grass + 1e-4;
    splat.set([grass / s, dirt / s, litter / s, moss / s], v * 4);
  }
  geo.setAttribute('splat', new THREE.BufferAttribute(splat, 4));
  geo.computeVertexNormals();
  const groundMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  groundMat.userData.uni = { tG: { value: gt.grass }, tD: { value: gt.dirt }, tL: { value: gt.litter }, tM: { value: gt.moss }, ember: { value: 0 } };
  groundMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, groundMat.userData.uni);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 splat; varying vec4 vSplat; varying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat; vWP = (modelMatrix * vec4(position,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tG, tD, tL, tM; varying vec4 vSplat; varying vec3 vWP;\n' +
      'vec3 tri(sampler2D t, float s){ return mix(texture2D(t, vWP.xz * s).rgb, texture2D(t, vWP.xz * s * 0.23 + 0.31).rgb, 0.4); }')
      .replace('#include <map_fragment>', `
        vec4 w = vSplat;
        float br = texture2D(tG, vWP.xz * 0.013).g;          // big soft patches break up the tiling
        vec3 g = tri(tG, 0.28) * (0.8 + br * 0.5);
        vec3 d = tri(tD, 0.33);
        vec3 l = tri(tL, 0.4);
        vec3 m = tri(tM, 0.3);
        // the edges between materials follow the texture, not straight blends
        float h = texture2D(tD, vWP.xz * 0.11).r;
        w.y = clamp((w.y - 0.5) * 2.2 + 0.5 + (h - 0.4) * 0.6, 0.0, 1.0) * step(0.001, vSplat.y);
        vec3 col = g * w.x + d * w.y + l * w.z + m * w.w;
        col /= max(0.001, w.x + w.y + w.z + w.w);
        diffuseColor.rgb *= col;`);
  };
  const ground = new THREE.Mesh(geo, groundMat); ground.receiveShadow = true; scene.add(ground);

  // the pond
  const waterNormal = (() => {
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), img = g.createImageData(S, S), r = TX.rng(9);
    const amp = [], fr = []; for (let k = 0; k < 10; k++) { amp.push(r()); fr.push([Math.round(r() * 6 - 3) || 1, Math.round(r() * 6 - 3) || 2, r() * 6]); }
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      let dx = 0, dy = 0;
      for (let k = 0; k < 10; k++) { const [a, b, p] = fr[k], ph = (a * i + b * j) / S * 6.283 + p; dx += Math.cos(ph) * a * amp[k]; dy += Math.cos(ph) * b * amp[k]; }
      const o = (j * S + i) * 4; img.data[o] = 128 + dx * 4; img.data[o + 1] = 128 + dy * 4; img.data[o + 2] = 255; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  })();
  const water = new THREE.Mesh(new THREE.CircleGeometry(POND.r + 3, 48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x1d3530, roughness: 0.06, metalness: 0.3, transparent: true, opacity: 0.86, normalMap: waterNormal, normalScale: new THREE.Vector2(0.25, 0.25) }));
  waterNormal.repeat.set(3, 3);
  water.position.set(POND.x, POND.y, POND.z); water.receiveShadow = true; scene.add(water);

  // ---------- colliders on a grid ----------
  const CELL = 8, cells = new Map();
  const ckey = (i, j) => i * 4096 + j;
  function addCollider(c) {
    const ext = c.r || Math.hypot(c.hw, c.hd);
    for (let i = Math.floor((c.x - ext) / CELL); i <= Math.floor((c.x + ext) / CELL); i++)
      for (let j = Math.floor((c.z - ext) / CELL); j <= Math.floor((c.z + ext) / CELL); j++) {
        const k = ckey(i, j); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(c);
      }
    return c;
  }
  // pushes p (x,z) out of anything solid; returns how hard you hit (the push length)
  function collide(p, rad) {
    let hit = 0;
    const list = cells.get(ckey(Math.floor(p.x / CELL), Math.floor(p.z / CELL)));
    for (let pass = 0; pass < 2; pass++) {
      for (const c of [...(list || []), ...near(p, rad)]) {
        if (c.off) continue;
        if (c.r !== undefined) {
          const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + rad;
          if (d < m && d > 1e-6) { p.x += dx / d * (m - d); p.z += dz / d * (m - d); hit = Math.max(hit, m - d); }
        } else {
          const cs = Math.cos(c.rot || 0), sn = Math.sin(c.rot || 0), dx = p.x - c.x, dz = p.z - c.z;
          const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
          const qx = clamp(lx, -c.hw, c.hw), qz = clamp(lz, -c.hd, c.hd), ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez);
          let ox = 0, oz = 0;
          if (d > 1e-6 && d < rad) { ox = ex / d * (rad - d); oz = ez / d * (rad - d); }
          else if (d <= 1e-6) {   // inside: shortest way out
            const px = c.hw + rad - Math.abs(lx), pz = c.hd + rad - Math.abs(lz);
            if (px < pz) ox = Math.sign(lx || 1) * px; else oz = Math.sign(lz || 1) * pz;
          }
          if (ox || oz) { p.x += ox * cs + oz * sn; p.z += -ox * sn + oz * cs; hit = Math.max(hit, Math.hypot(ox, oz)); }
        }
      }
    }
    return hit;
  }
  function near(p, rad) {   // neighbouring cells when standing near an edge
    const out = [], i0 = Math.floor(p.x / CELL), j0 = Math.floor(p.z / CELL);
    for (let i = Math.floor((p.x - rad - 1) / CELL); i <= Math.floor((p.x + rad + 1) / CELL); i++)
      for (let j = Math.floor((p.z - rad - 1) / CELL); j <= Math.floor((p.z + rad + 1) / CELL); j++)
        if (i !== i0 || j !== j0) { const l = cells.get(ckey(i, j)); if (l) out.push(...l); }
    return out;
  }
  const blocked = (x, z, rad) => { const p = { x, z }; return collide(p, rad) > 0.01; };

  // ---------- trees ----------
  const bark = TX.barkTexture('oak'), barkP = TX.barkTexture('pine'), barkB = TX.barkTexture('birch');
  const needles = TX.needleCard(), leaves = TX.leafCard(41), leavesB = TX.leafCard(43, true), fern = TX.fernCard();
  const foliageMat = (map, extra = {}) => new THREE.MeshStandardMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85, metalness: 0, ...extra });
  const mats = {
    bark: new THREE.MeshStandardMaterial({ map: bark, roughness: 0.95 }),
    barkP: new THREE.MeshStandardMaterial({ map: barkP, roughness: 0.95 }),
    barkB: new THREE.MeshStandardMaterial({ map: barkB, roughness: 0.8 }),
    needles: foliageMat(needles), leaves: foliageMat(leaves), leavesB: foliageMat(leavesB), fern: foliageMat(fern),
  };
  bark.repeat.set(2, 3); barkP.repeat.set(2, 4); barkB.repeat.set(1, 3);
  const G = makeTreeGeometries(R);

  const trees = [], rocks = [], bushes = [], ferns = [], logs = [], shrooms = [];
  const occupied = (x, z, d) => blocked(x, z, d);
  const J = 6.5;
  for (let gx = -WORLD_R; gx < WORLD_R; gx += J) for (let gz = -WORLD_R; gz < WORLD_R; gz += J) {
    const x = gx + R() * J, z = gz + R() * J, r = Math.hypot(x, z);
    if (r > WORLD_R + 4 || r < 30) continue;
    const zi = zoneAt(x, z), fd = forestDensity(x, z);
    if (pathAt(x, z) > 0.02 || Math.hypot(x - POND.x, z - POND.z) < POND.r + 4) continue;
    const p = [0.12, 0.42, 0.55, 0.46, 0.6][zi] * (0.35 + fd * 1.1) * (r > WORLD_R - 6 ? 3 : 1) * smooth(30, 44, r);
    if (R() > p) continue;
    let type;
    const q = R();
    if (zi <= 1) type = q < 0.45 ? 'oak' : q < 0.7 ? 'birch' : 'pine';
    else if (zi === 2) type = q < 0.55 ? 'oak' : q < 0.65 ? 'birch' : 'pine';
    else if (zi === 3) type = q < 0.5 ? 'oak' : q < 0.75 ? 'birch' : 'pine';
    else type = q < 0.6 ? 'pine' : 'oak';
    let s = 0.7 + R() * 0.55; if (zi === 4) s *= 1.45 + R() * 0.5; if (zi === 2 && type === 'oak') s *= 1.15;
    const tr = { x, z, y: height(x, z) - 0.15, type, s, ry: R() * 6.28, zi };
    const tint = new THREE.Color();
    if (zi === 3 && type !== 'pine') tint.setHSL(0.02 + R() * 0.1, 0.75, 0.42 + R() * 0.12);         // autumn reds and golds
    else if (zi === 4) tint.setHSL(0.27 + R() * 0.08, 0.35, 0.36 + R() * 0.1);
    else if (zi === 2) tint.setHSL(0.24 + R() * 0.06, 0.45, 0.4 + R() * 0.1);
    else tint.setHSL(0.2 + R() * 0.07, 0.4 + R() * 0.15, 0.46 + R() * 0.12);
    tr.tint = tint;
    trees.push(tr);
    addCollider({ x, z, r: (type === 'birch' ? 0.2 : type === 'pine' ? 0.32 : 0.45) * s + 0.05 });
  }
  // rocks, bushes, ferns, logs, mushrooms
  for (let k = 0; k < 2600; k++) {
    const a = R() * 6.283, r = 30 + Math.sqrt(R()) * (WORLD_R - 30), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (pathAt(x, z) > 0.05 || Math.hypot(x - POND.x, z - POND.z) < POND.r + 1.5) continue;
    const zi = zoneAt(x, z), q = R();
    if (q < 0.17) {
      const s = 0.4 + Math.pow(R(), 2.2) * (zi >= 3 ? 3.4 : 2.4);
      if (occupied(x, z, s * 0.8)) continue;
      rocks.push({ x, z, y: height(x, z) - s * 0.25, s, ry: R() * 6.3, v: k % 3, zi });
      if (s > 0.5) addCollider({ x, z, r: s * 0.8 });
    } else if (q < 0.55) {
      const s = 0.8 + R() * 0.8;
      if (occupied(x, z, 0.9 * s)) continue;
      const tint = new THREE.Color().setHSL(zi === 3 ? 0.06 + R() * 0.08 : 0.22 + R() * 0.08, 0.45, 0.32 + R() * 0.12);
      bushes.push({ x, z, y: height(x, z) - 0.1, s, ry: R() * 6.3, tint, searched: -1e9, berries: R() < 0.3 });
      addCollider({ x, z, r: 0.55 * s });
    } else if (q < 0.6) {
      const ry = R() * 6.3, L = 3.5 + R() * 3;
      const hw = L / 2, hd = 0.4;
      if (occupied(x, z, 2)) continue;
      logs.push({ x, z, y: height(x, z) + 0.28, ry, L, searched: -1e9 });
      addCollider({ x, z, hw, hd, rot: ry });
    } else if (q < 0.66 && zi >= 2) {
      shrooms.push({ x, z, y: height(x, z), s: 0.5 + R() * 0.9, ry: R() * 6.3, glow: zi === 4 });
    } else {
      for (let m = 0; m < 3; m++) {
        const fx = x + (R() - 0.5) * 4, fz = z + (R() - 0.5) * 4;
        ferns.push({ x: fx, z: fz, y: height(fx, fz) - 0.05, s: 0.7 + R() * 0.8, ry: R() * 6.3, tint: new THREE.Color().setHSL(zi === 3 ? 0.09 : 0.25, 0.45, 0.35 + R() * 0.15) });
      }
    }
  }
  // rocks in the glade make good seats — and the ring of standing stones round the base
  const chunks = new Map();
  const CH = 110;
  function chunkOf(x, z) { const k = `${Math.floor(x / CH)},${Math.floor(z / CH)}`; if (!chunks.has(k)) { const g = new THREE.Group(); g.userData.c = new THREE.Vector2((Math.floor(x / CH) + 0.5) * CH, (Math.floor(z / CH) + 0.5) * CH); chunks.set(k, g); scene.add(g); } return chunks.get(k); }
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), E = new THREE.Euler();
  function instance(items, parts, opts = {}) {
    const by = new Map();
    for (const it of items) { const g = chunkOf(it.x, it.z); if (!by.has(g)) by.set(g, []); by.get(g).push(it); }
    for (const [g, list] of by) for (const part of parts) {
      const sub = part.filter ? list.filter(part.filter) : list; if (!sub.length) continue;
      const im = new THREE.InstancedMesh(part.geo, part.mat, sub.length);
      sub.forEach((it, i) => {
        E.set(it.tx || 0, it.ry || 0, it.tz || 0); q4.setFromEuler(E);
        const sc = it.s || 1; s3.set(sc * (it.sx || 1), sc * (it.sy || 1), sc * (it.sz || 1));
        m4.compose(v3.set(it.x, it.y, it.z), q4, s3); im.setMatrixAt(i, m4);
        if (part.tint) im.setColorAt(i, it.tint);
      });
      im.castShadow = part.cast !== false; im.receiveShadow = true;
      im.computeBoundingSphere();
      g.add(im);
    }
  }
  instance(trees, [
    { geo: G.pineTrunk, mat: mats.barkP, filter: t => t.type === 'pine' },
    { geo: G.pineTop, mat: mats.needles, filter: t => t.type === 'pine', tint: true },
    { geo: G.oakTrunk, mat: mats.bark, filter: t => t.type === 'oak' },
    { geo: G.oakTop, mat: mats.leaves, filter: t => t.type === 'oak', tint: true },
    { geo: G.birchTrunk, mat: mats.barkB, filter: t => t.type === 'birch' },
    { geo: G.birchTop, mat: mats.leavesB, filter: t => t.type === 'birch', tint: true },
  ]);
  const rockMat = new THREE.MeshStandardMaterial({ map: TX.rockTexture(), roughness: 0.92, vertexColors: true });
  instance(rocks, [0, 1, 2].map(v => ({ geo: G.rocks[v], mat: rockMat, filter: r => r.v === v })));
  instance(bushes, [{ geo: G.bush, mat: mats.leaves, tint: true }]);
  const berryMat = new THREE.MeshStandardMaterial({ color: 0x9a1830, roughness: 0.4 });
  instance(bushes.filter(b => b.berries), [{ geo: G.berries, mat: berryMat, cast: false }]);
  instance(ferns, [{ geo: G.fern, mat: mats.fern, tint: true, cast: false }]);
  const logMat = new THREE.MeshStandardMaterial({ map: bark, roughness: 0.95 });
  instance(logs.map(l => ({ ...l, tz: Math.PI / 2, sx: 1, sy: l.L, sz: 1, s: 1 })), [{ geo: G.log, mat: logMat }, { geo: G.logEnds, mat: new THREE.MeshStandardMaterial({ color: 0x6b5236, roughness: 1 }) }]);
  const shroomCap = new THREE.MeshStandardMaterial({ color: 0xb04a2a, roughness: 0.6 });
  const shroomGlow = new THREE.MeshStandardMaterial({ color: 0x6fd8ff, emissive: 0x2aa6ff, emissiveIntensity: 1.6, roughness: 0.5 });
  const shroomStem = new THREE.MeshStandardMaterial({ color: 0xe8dcc4, roughness: 0.8 });
  instance(shrooms, [{ geo: G.shroomStem, mat: shroomStem, cast: false }, { geo: G.shroomCap, mat: shroomCap, filter: s => !s.glow, cast: false }, { geo: G.shroomCap, mat: shroomGlow, filter: s => s.glow, cast: false }]);

  // ---------- thornwalls between the zones ----------
  const thornMat = new THREE.MeshStandardMaterial({ map: leaves, alphaTest: 0.45, side: THREE.DoubleSide, color: 0x3a1a14, roughness: 0.9 });
  const thornSpikes = new THREE.MeshStandardMaterial({ color: 0x2a140c, roughness: 0.7 });
  const walls = [];
  for (let zi = 2; zi < ZONES.length; zi++) {
    const rr = ZONES[zi].r0, items = [];
    for (let a = 0; a < Math.PI * 2; a += 1.9 / rr) {
      for (const dr of [-1.2, 0.6]) {
        const x = Math.cos(a) * (rr + dr + (R() - 0.5)), z = Math.sin(a) * (rr + dr + (R() - 0.5));
        items.push({ x, z, y: height(x, z) - 0.2, s: 1.5 + R() * 0.9, sy: 1.3 + R() * 0.5, ry: R() * 6.3 });
      }
    }
    const g = new THREE.Group();
    for (const [geo, mat] of [[G.bush, thornMat], [G.thorns, thornSpikes]]) {
      const im = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach((it, i) => { q4.setFromEuler(E.set(0, it.ry, 0)); m4.compose(v3.set(it.x, it.y, it.z), q4, s3.set(it.s, it.s * it.sy, it.s)); im.setMatrixAt(i, m4); });
      im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); g.add(im);
    }
    // a carved stone on each trail tells you what level opens the wall
    const signs = [];
    for (const pts of trails) {
      let best = null; for (const [x, z] of pts) if (Math.abs(Math.hypot(x, z) - rr) < 2.5) { best = [x, z]; break; }
      if (!best) continue;
      const a = Math.atan2(best[1], best[0]), sx = Math.cos(a) * (rr - 4) + Math.cos(a + 1.57) * 2.4, sz = Math.sin(a) * (rr - 4) + Math.sin(a + 1.57) * 2.4;
      signs.push({ x: sx, z: sz, y: height(sx, sz), a });
    }
    walls.push({ zone: zi, r: rr, group: g, signs, open: false, k: 1 });
    scene.add(g);
  }
  const atEdge = r => r > WORLD_R - 3;

  return {
    height, normalAt, pathAt, inPond, collide, addCollider, blocked, trails, trees, rocks, bushes, logs, ferns, walls, chunks, ground, water, groundMat, mats, G,
    updateChunks(px, pz, far) { for (const g of chunks.values()) g.visible = g.userData.c.distanceTo(new THREE.Vector2(px, pz)) < far + CH * 0.72; },
    atEdge,
    randomSpot(zi, R2 = Math.random) {   // somewhere an egg could lie: on open ground, not in the water, not on a trail
      const Z = ZONES[zi];
      for (let t = 0; t < 60; t++) {
        const a = R2() * 6.283, r = Math.sqrt(lerp(Math.pow(Z.r0 + 6, 2), Math.pow(Math.min(Z.r1, WORLD_R - 8) - 4, 2), R2())), x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (inPond(x, z) || pathAt(x, z) > 0.3 || blocked(x, z, 0.9) || normalAt(x, z).y < 0.9) continue;
        if (zi === 0 && r < 30) continue;
        return { x, z, y: height(x, z) };
      }
      return null;
    },
  };
}

// ---------- tree / plant / rock geometry (built once, then instanced) ----------
function makeTreeGeometries(R) {
  const out = {};
  const jitter = (g, amt, seed) => { const p = g.attributes.position, r = TX.rng(seed); for (let i = 0; i < p.count; i++) { const y = p.getY(i); const k = Math.sin(y * 2.1 + seed) * amt + (r() - 0.5) * amt * 0.4; p.setX(i, p.getX(i) * (1 + k)); p.setZ(i, p.getZ(i) * (1 + k)); } g.computeVertexNormals(); return g; };
  // flare the trunk base into roots
  const flare = (g, h0, k) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), f = 1 + k * Math.exp(-(y - h0) * 2.2); if (y < h0 + 2) { p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f); } } g.computeVertexNormals(); return g; };
  // foliage cards: normals point away from the crown centre so the canopy shades like a soft ball
  const sphereNormals = (g, cy, k = 0.75) => {
    const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.set(p.getX(i), (p.getY(i) - cy) * 0.8 + 1.2, p.getZ(i)).normalize(); const m = new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i)).lerp(v, k).normalize(); n.setXYZ(i, m.x, m.y, m.z); }
    return g;
  };
  // pine: tall trunk, drooping whorls of needle boughs
  out.pineTrunk = flare(jitter(new THREE.CylinderGeometry(0.05, 0.34, 17, 9, 8).translate(0, 8.5, 0), 0.04, 3), 0, 0.5);
  {
    const parts = [];
    for (let w = 0; w < 13; w++) {
      const y = 5.0 + w * 0.92, len = (1 - w / 13) * 3.6 + 0.6, n = 6 + (w < 8 ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const a = k / n * 6.283 + w * 0.7 + R() * 0.4;
        const card = new THREE.PlaneGeometry(1.6, len, 1, 3);
        // the bough droops towards its tip
        const p = card.attributes.position; for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + len / 2) / len; p.setZ(i, -t * t * len * 0.35); }
        card.translate(0, len / 2, 0); card.rotateX(-Math.PI / 2 + 0.28); card.rotateY(-a + Math.PI / 2); card.translate(0, y, 0);
        parts.push(card);
      }
    }
    for (const a of [0, Math.PI / 2]) { const c = new THREE.PlaneGeometry(1.4, 2.6); c.rotateY(a); c.translate(0, 17.2, 0); parts.push(c); }
    out.pineTop = sphereNormals(mergeGeometries(parts), 10, 0.55);
  }
  // oak: thick trunk, a few limbs, a big round crown of leaf clusters
  {
    const parts = [flare(jitter(new THREE.CylinderGeometry(0.28, 0.5, 6.5, 10, 5).translate(0, 3.25, 0), 0.05, 7), 0, 0.7)];
    for (let k = 0; k < 5; k++) {
      const a = k / 5 * 6.283 + R(), L = 2.6 + R();
      const b = new THREE.CylinderGeometry(0.07, 0.18, L, 6).translate(0, L / 2, 0);
      b.rotateZ(0.8 + R() * 0.3); b.rotateY(a); b.translate(0, 4.8 + R() * 1.4, 0); parts.push(b);
    }
    out.oakTrunk = mergeGeometries(parts.map(p => p.toNonIndexed()));
    const cards = [];
    for (let k = 0; k < 46; k++) {
      const u = R() * 6.283, v = Math.acos(2 * R() - 1), rr = 0.55 + 0.45 * Math.cbrt(R());
      const x = Math.sin(v) * Math.cos(u) * 4.4 * rr, y = 8.2 + Math.cos(v) * 2.9 * rr, z = Math.sin(v) * Math.sin(u) * 4.4 * rr;
      const s = 2.6 + R() * 1.4;
      for (const a of [0, Math.PI / 2]) { const c = new THREE.PlaneGeometry(s, s); c.rotateX((R() - 0.5) * 0.8); c.rotateY(a + u); c.translate(x, y, z); cards.push(c); }
    }
    out.oakTop = sphereNormals(mergeGeometries(cards), 8.2);
  }
  // birch: slim white trunk, small airy crown
  {
    out.birchTrunk = jitter(new THREE.CylinderGeometry(0.08, 0.2, 13, 8, 6).translate(0, 6.5, 0), 0.03, 11);
    const cards = [];
    for (let k = 0; k < 26; k++) {
      const u = R() * 6.283, v = Math.acos(2 * R() - 1), rr = 0.5 + 0.5 * Math.cbrt(R());
      const x = Math.sin(v) * Math.cos(u) * 2.2 * rr, y = 9.2 + Math.cos(v) * 3.6 * rr, z = Math.sin(v) * Math.sin(u) * 2.2 * rr;
      const s = 1.8 + R();
      for (const a of [0, Math.PI / 2]) { const c = new THREE.PlaneGeometry(s, s); c.rotateY(a + u); c.translate(x, y, z); cards.push(c); }
    }
    out.birchTop = sphereNormals(mergeGeometries(cards), 9.2);
  }
  // bush: a dome of leaf cards
  {
    const cards = [];
    for (let k = 0; k < 14; k++) {
      const u = R() * 6.283, v = Math.acos(R()), x = Math.sin(v) * Math.cos(u) * 0.6, y = 0.55 + Math.cos(v) * 0.5, z = Math.sin(v) * Math.sin(u) * 0.6;
      for (const a of [0, Math.PI / 2]) { const c = new THREE.PlaneGeometry(1.2, 1.2); c.rotateY(a + u); c.translate(x, y, z); cards.push(c); }
    }
    out.bush = sphereNormals(mergeGeometries(cards), 0.4, 0.8);
    const berries = [];
    for (let k = 0; k < 16; k++) { const u = R() * 6.283, v = Math.acos(R() * 0.9), b = new THREE.SphereGeometry(0.045, 6, 4); b.translate(Math.sin(v) * Math.cos(u) * 0.95, 0.5 + Math.cos(v) * 0.75, Math.sin(v) * Math.sin(u) * 0.95); berries.push(b); }
    out.berries = mergeGeometries(berries);
    const thorns = [];
    for (let k = 0; k < 40; k++) { const u = R() * 6.283, v = Math.acos(R() * 0.95), c = new THREE.ConeGeometry(0.03, 0.4, 4); c.rotateZ(Math.PI / 2); c.rotateZ(-(Math.PI / 2 - v)); c.rotateY(-u); c.translate(Math.sin(v) * Math.cos(u) * 0.9, 0.5 + Math.cos(v) * 0.8, Math.sin(v) * Math.sin(u) * 0.9); thorns.push(c); }
    out.thorns = mergeGeometries(thorns.map(t => t.toNonIndexed()));
  }
  // fern: arching fronds
  {
    const fr = [];
    for (let k = 0; k < 7; k++) {
      const c = new THREE.PlaneGeometry(0.55, 1.1, 1, 4);
      const p = c.attributes.position; for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + 0.55) / 1.1; p.setZ(i, -Math.sin(t * 1.6) * 0.45); }
      c.translate(0, 0.55, 0); c.rotateX(-0.95); c.rotateY(k / 7 * 6.283); fr.push(c);
    }
    out.fern = sphereNormals(mergeGeometries(fr), 0, 0.5);
  }
  // rocks: lumpy, flat-bottomed, mossy on top (vertex colour)
  out.rocks = [0, 1, 2].map(v => {
    const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position, sn = new SimplexNoise({ random: TX.rng(90 + v) });
    const col = new Float32Array(p.count * 3), vv = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      vv.fromBufferAttribute(p, i);
      const k = 1 + sn.noise3d(vv.x * 1.3, vv.y * 1.3, vv.z * 1.3) * 0.22 + sn.noise3d(vv.x * 4, vv.y * 4, vv.z * 4) * 0.06;
      vv.multiplyScalar(k); vv.y *= 0.62 + v * 0.12; if (vv.y < -0.15) vv.y = -0.15 + (vv.y + 0.15) * 0.2;
      p.setXYZ(i, vv.x * (1 + v * 0.15), vv.y, vv.z);
      const moss = clamp((vv.y - 0.15) * 2.4 + sn.noise3d(vv.x * 3, 0, vv.z * 3) * 0.4, 0, 1);
      col[i * 3] = lerp(1, 0.45, moss); col[i * 3 + 1] = lerp(1, 0.62, moss); col[i * 3 + 2] = lerp(1, 0.3, moss);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals(); return g;
  });
  // fallen log: a bark cylinder lying along x (rotated at instancing), with cut ends
  out.log = jitter(new THREE.CylinderGeometry(0.42, 0.46, 1, 12, 3, true), 0.04, 21);
  out.logEnds = mergeGeometries([new THREE.CircleGeometry(0.42, 12).rotateX(-Math.PI / 2).translate(0, 0.5, 0), new THREE.CircleGeometry(0.46, 12).rotateX(Math.PI / 2).translate(0, -0.5, 0)]);
  out.shroomStem = mergeGeometries([0, 1, 2].map(k => new THREE.CylinderGeometry(0.035, 0.05, 0.22, 6).translate(Math.cos(k * 2.1) * 0.12, 0.11, Math.sin(k * 2.1) * 0.12).scale(1 - k * 0.2, 1 - k * 0.2, 1 - k * 0.2)));
  out.shroomCap = mergeGeometries([0, 1, 2].map(k => new THREE.SphereGeometry(0.11, 10, 5, 0, 6.283, 0, 1.4).translate(Math.cos(k * 2.1) * 0.12, 0.21, Math.sin(k * 2.1) * 0.12).scale(1 - k * 0.2, 1 - k * 0.2, 1 - k * 0.2)));
  return out;
}
