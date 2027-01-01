// The city around the site: street grid, ~2,500 buildings (glass towers downtown, concrete and brick further out),
// a river, parks, hills on the horizon, moving traffic, and street lights + lit windows at night.
import * as THREE from '../vendor/three.module.js';
import { rng } from './shifts.js';

export const BLOCK = 140, STREET = 22;

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, rep = true) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; }

// facade tiles: 4 windows wide × 4 storeys (12 m × 14 m)
function facade(kind, r) {
  const [c, g] = canvas(256, 256), [e, ge] = canvas(256, 256);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, 256, 256);
  const cols = 4, rows = 4, cw = 256 / cols, rh = 256 / rows;
  if (kind === 'glass') {
    g.fillStyle = '#5b6d80'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const v = 70 + r() * 30; g.fillStyle = `rgb(${v * 0.75},${v * 0.92},${v * 1.1})`;
      g.fillRect(x * cw + 2, y * rh + 2, cw - 4, rh - 9);
      g.fillStyle = 'rgba(30,36,44,.9)'; g.fillRect(x * cw, y * rh + rh - 7, cw, 7);   // spandrel
      if (r() < 0.38) { const w = r(); ge.fillStyle = w < 0.6 ? `rgba(255,${215 + r() * 30},${150 + r() * 50},1)` : `rgba(${190 + r() * 40},${220 + r() * 30},255,1)`; ge.globalAlpha = 0.5 + r() * 0.5; ge.fillRect(x * cw + 3, y * rh + 3, cw - 6, rh - 11); }
    }
    g.fillStyle = '#2a3038'; for (let x = 0; x <= cols; x++) g.fillRect(x * cw - 1, 0, 2, 256);
  } else {
    const wall = kind === 'brick' ? [120 + r() * 30, 62 + r() * 15, 48 + r() * 10] : [168 + r() * 30, 160 + r() * 26, 146 + r() * 22];
    g.fillStyle = `rgb(${wall.join(',')})`; g.fillRect(0, 0, 256, 256);
    // grime / brick texture
    for (let i = 0; i < 2500; i++) { const s = 0.85 + r() * 0.3; g.fillStyle = `rgba(${wall[0] * s | 0},${wall[1] * s | 0},${wall[2] * s | 0},.6)`; g.fillRect(r() * 256, r() * 256, kind === 'brick' ? 6 : 3, kind === 'brick' ? 2 : 3); }
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const ww = cw * (kind === 'brick' ? 0.42 : 0.6), wh = rh * 0.5, ox = x * cw + (cw - ww) / 2, oy = y * rh + rh * 0.22;
      g.fillStyle = '#2c333b'; g.fillRect(ox, oy, ww, wh);
      g.fillStyle = 'rgba(160,180,200,.25)'; g.fillRect(ox + 2, oy + 2, ww - 4, wh * 0.4);
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(ox - 1, oy + wh, ww + 2, 3);
      if (r() < 0.42) { ge.fillStyle = `rgba(255,${190 + r() * 50},${110 + r() * 60},1)`; ge.globalAlpha = 0.45 + r() * 0.55; ge.fillRect(ox + 1, oy + 1, ww - 2, wh - 2); }
    }
    g.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < rows; y++) g.fillRect(0, y * rh + rh - 3, 256, 3);
  }
  return { map: tex(c), em: tex(e) };
}

function patchFacade(mat) {
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vRoof;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        vec3 scl = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vec2 fuv = abs(normal.x) > 0.5 ? vec2(position.z * scl.z, position.y * scl.y) : vec2(position.x * scl.x, position.y * scl.y);
        float hsh = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        vec2 tuv = fuv / vec2(12.0, 14.0) + vec2(floor(hsh * 4.0) * 0.25, floor(fract(hsh * 7.0) * 4.0) * 0.25);
        vMapUv = tuv; vEmissiveMapUv = tuv;
        vRoof = step(0.5, normal.y);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRoof;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nif (vRoof > 0.5) diffuseColor.rgb = vec3(0.30, 0.30, 0.29);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (vRoof > 0.5) totalEmissiveRadiance *= 0.0;');
  };
}

export class City {
  constructor(scene) {
    this.scene = scene; const r = this.r = rng(4242);
    // the site's block is centred on the world origin, so the whole city sits half a block off
    this.group = new THREE.Group(); this.group.position.set(-BLOCK / 2, 0, -BLOCK / 2); scene.add(this.group);
    this.buildGround(); this.buildBuildings(); this.buildTraffic(); this.buildLights(); this.buildHills();
  }
  buildGround() {
    const r = this.r, [c, g] = canvas(1024, 1024), s = 1024 / BLOCK, st = STREET * s, sw = 4 * s;
    g.fillStyle = '#7d7b76'; g.fillRect(0, 0, 1024, 1024);            // lots / plazas
    for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${90 + r() * 40},${88 + r() * 40},${84 + r() * 30},.35)`; g.fillRect(r() * 1024, r() * 1024, 4 + r() * 20, 4 + r() * 20); }
    // streets along the left and top edge of each tile
    g.fillStyle = '#9d9a94'; g.fillRect(0, 0, 1024, st); g.fillRect(0, 0, st, 1024);          // sidewalk band
    g.fillStyle = '#34363a'; g.fillRect(0, sw, 1024, st - 2 * sw); g.fillRect(sw, 0, st - 2 * sw, 1024); // asphalt
    for (let i = 0; i < 6000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? 20 : 70},${r() < 0.5 ? 22 : 72},${r() < 0.5 ? 25 : 75},.3)`; const x = r() * 1024; g.fillRect(x, sw + r() * (st - 2 * sw), 3, 3); g.fillRect(sw + r() * (st - 2 * sw), x, 3, 3); }
    g.fillStyle = '#e6c33a'; g.fillRect(0, st / 2 - 2, 1024, 2.5); g.fillRect(st / 2 - 2, 0, 2.5, 1024);  // centre line
    g.fillStyle = '#d8d8d8';
    for (let x = st; x < 1024; x += 40) { g.fillRect(x, sw + (st - 2 * sw) * 0.25, 18, 2); g.fillRect(x, sw + (st - 2 * sw) * 0.75, 18, 2); g.fillRect(sw + (st - 2 * sw) * 0.25, x, 2, 18); g.fillRect(sw + (st - 2 * sw) * 0.75, x, 2, 18); }
    for (let k = 0; k < 9; k++) { g.fillRect(st + 4 + k * 10, sw, 5, st - 2 * sw); g.fillRect(sw, st + 4 + k * 10, st - 2 * sw, 5); } // crosswalks
    const t = tex(c); t.repeat.set(12000 / BLOCK, 12000 / BLOCK);
    this.groundMat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000), this.groundMat);
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    // line the texture's streets up with the block grid (streets centred on multiples of BLOCK)
    t.offset.set(((STREET / 2 - 6000) / BLOCK) % 1, ((-STREET / 2 - 6000) / BLOCK) % 1);
    this.group.add(ground);
    // far ground beyond the city
    const far = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), new THREE.MeshStandardMaterial({ color: 0x6b6d62, roughness: 1 }));
    far.rotation.x = -Math.PI / 2; far.position.y = -0.4; this.group.add(far);
    // river
    const water = new THREE.Mesh(new THREE.PlaneGeometry(260, 30000), new THREE.MeshStandardMaterial({ color: 0x2b4150, roughness: 0.08, metalness: 0.3 }));
    water.rotation.x = -Math.PI / 2; water.position.set(this.riverX = 1260, 0.15, 0); this.group.add(water);
    const bank = new THREE.Mesh(new THREE.PlaneGeometry(300, 30000), new THREE.MeshStandardMaterial({ color: 0x7c7a70, roughness: 1 }));
    bank.rotation.x = -Math.PI / 2; bank.position.set(1260, 0.08, 0); this.group.add(bank);
  }
  blockKind(bx, bz) {
    const x = bx * BLOCK + BLOCK / 2, z = bz * BLOCK + BLOCK / 2;
    if (Math.abs(x - 1260) < 200) return 'river';
    if (bx === 0 && bz === 0) return 'site';
    const h = Math.abs(Math.sin(bx * 12.9898 + bz * 78.233) * 43758.5453) % 1;
    if (h < 0.05) return 'park';
    return 'city';
  }
  buildBuildings() {
    const r = this.r, kinds = ['glass', 'concrete', 'brick'];
    const lists = { glass: [], concrete: [], brick: [] };
    const parks = [];
    const N = 19;
    for (let bx = -N; bx < N; bx++) for (let bz = -N; bz < N; bz++) {
      const x0 = bx * BLOCK + STREET / 2, z0 = bz * BLOCK + STREET / 2, w = BLOCK - STREET;
      const cx = x0 + w / 2, cz = z0 + w / 2, dist = Math.hypot(cx, cz);
      if (dist > 2650) continue;
      const k = this.blockKind(bx, bz);
      if (k === 'river' || k === 'site') continue;
      if (k === 'park') { parks.push([cx, cz, w]); continue; }
      // downtown is off to the north-west; the blocks right around the site are mid-rise so you can see out
      const dd = Math.hypot(cx + 900, cz + 1000), down = Math.max(0, 1 - dd / 1000), mid = Math.max(0, 1 - Math.min(dist, dd) / 2200);
      const split = r() < 0.35 ? 1 : r() < 0.6 ? 2 : 4;
      const lots = split === 1 ? [[0, 0, 1, 1]] : split === 2 ? (r() < 0.5 ? [[0, 0, 0.5, 1], [0.5, 0, 1, 1]] : [[0, 0, 1, 0.5], [0, 0.5, 1, 1]]) : [[0, 0, 0.5, 0.5], [0.5, 0, 1, 0.5], [0, 0.5, 0.5, 1], [0.5, 0.5, 1, 1]];
      for (const [a, b, c, d] of lots) {
        const set = 2 + r() * 6;
        const lx = x0 + a * w + set, lz = z0 + b * w + set, lw = (c - a) * w - set * 2, ld = (d - b) * w - set * 2;
        let h = (8 + r() * 25) * (0.6 + mid) + down * down * (30 + Math.pow(r(), 1.6) * 230);
        if (r() < 0.04 * down) h += 120;
        if (dist < 520) h = Math.min(h, 18 + dist * 0.1 + r() * 20);
        const kind = h > 70 ? (r() < 0.75 ? 'glass' : 'concrete') : h > 30 ? (r() < 0.6 ? 'concrete' : r() < 0.5 ? 'glass' : 'brick') : (r() < 0.6 ? 'brick' : 'concrete');
        // tall towers get a setback podium
        if (h > 110 && r() < 0.6) {
          lists[kind === 'glass' ? 'concrete' : kind].push([lx + lw / 2, lz + ld / 2, lw, 18 + r() * 12, ld]);
          lists[kind].push([lx + lw / 2, lz + ld / 2, lw * 0.7, h, ld * 0.7]);
        } else lists[kind].push([lx + lw / 2, lz + ld / 2, lw, h, ld]);
        if (h > 40 && r() < 0.5) lists.concrete.push([lx + lw / 2 + (r() - 0.5) * lw * 0.3, lz + ld / 2 + (r() - 0.5) * ld * 0.3, lw * 0.25, h + 3 + r() * 4, ld * 0.25]); // roof plant
      }
    }
    // neighbours on the site block: a low warehouse to the north
    lists.brick.push([114, 30, 22, 10, 30]);
    this.mats = [];
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    for (const k of kinds) {
      const f = facade(k, r);
      const mat = new THREE.MeshStandardMaterial({ map: f.map, emissiveMap: f.em, emissive: 0xffffff, emissiveIntensity: 0, roughness: k === 'glass' ? 0.18 : 0.88, metalness: k === 'glass' ? 0.55 : 0.0, envMapIntensity: k === 'glass' ? 1.2 : 0.5 });
      patchFacade(mat); this.mats.push(mat);
      const L = lists[k], im = new THREE.InstancedMesh(box, mat, L.length), m = new THREE.Matrix4(), col = new THREE.Color();
      L.forEach(([x, z, w, h, d], i) => { m.makeScale(w, h, d).setPosition(x, 0, z); im.setMatrixAt(i, m); const v = 0.85 + r() * 0.3; im.setColorAt(i, col.setRGB(v, v * (0.97 + r() * 0.06), v * (0.95 + r() * 0.1))); });
      im.castShadow = false; im.receiveShadow = true;
      this.group.add(im);
    }
    this.lists = lists;
    // parks: grass + tree blobs
    const grass = new THREE.MeshStandardMaterial({ color: 0x4f6b3a, roughness: 1 });
    const tree = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x3b5a2c, roughness: 1, flatShading: true }), parks.length * 40);
    let ti = 0; const m = new THREE.Matrix4();
    for (const [cx, cz, w] of parks) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, w), grass); p.rotation.x = -Math.PI / 2; p.position.set(cx, 0.1, cz); this.group.add(p);
      for (let k = 0; k < 40; k++) { const s = 3 + r() * 4; m.makeScale(s, s * 1.1, s).setPosition(cx + (r() - 0.5) * w * 0.9, s, cz + (r() - 0.5) * w * 0.9); tree.setMatrixAt(ti++, m); }
    }
    tree.count = ti; this.group.add(tree);
  }
  buildHills() {
    const r = this.r, g = new THREE.BufferGeometry(), pos = [], idx = [];
    const n = 96, R0 = 9000, R1 = 14000;
    for (let i = 0; i <= n; i++) {
      const a = i / n * Math.PI * 2, h = 250 + Math.sin(a * 3 + 1) * 160 + Math.sin(a * 7) * 90 + r() * 120;
      pos.push(Math.cos(a) * R0, -5, Math.sin(a) * R0, Math.cos(a) * R1, h, Math.sin(a) * R1);
      if (i < n) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    this.hills = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x55604e, roughness: 1, side: THREE.DoubleSide }));
    this.group.add(this.hills);
  }
  // cars drive the streets within ~800 m of the site
  buildTraffic() {
    const r = this.r, N = 420;
    this.cars = [];
    const geo = new THREE.BoxGeometry(1.9, 1.45, 4.5).translate(0, 0.75, 0);
    this.carMesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.6 }), N);
    const palette = [0xe8e8e8, 0x1a1a1a, 0x9a9da2, 0x23314a, 0x7a1414, 0xf2f2f0, 0x3c3f44, 0xd8b23a, 0x2a4a2a];
    const col = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const axis = r() < 0.5 ? 'x' : 'z', line = Math.round((r() - 0.5) * 12) * BLOCK, dir = r() < 0.5 ? 1 : -1;
      const lane = (dir > 0 ? 1 : -1) * (2.2 + (r() < 0.5 ? 0 : 3.4));
      const isBus = r() < 0.04;
      this.cars.push({ axis, line: line + lane, dir, s: (r() - 0.5) * 1700, v: (9 + r() * 6) * (isBus ? 0.7 : 1), bus: isBus, stop: 0 });
      this.carMesh.setColorAt(i, col.set(isBus ? 0xc8a020 : palette[Math.floor(r() * palette.length)]));
    }
    this.group.add(this.carMesh);
    // head/tail lights (night)
    const lp = new Float32Array(N * 2 * 3), lc = new Float32Array(N * 2 * 3);
    for (let i = 0; i < N; i++) { lc.set([1, 0.95, 0.8], i * 6); lc.set([1, 0.1, 0.05], i * 6 + 3); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3)); lg.setAttribute('color', new THREE.BufferAttribute(lc, 3));
    this.carLights = new THREE.Points(lg, new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, fog: false }));
    this.carLights.frustumCulled = false; this.carLights.visible = false; this.group.add(this.carLights);
  }
  buildLights() {
    const pts = [];
    for (let k = -12; k <= 12; k++) for (let s = -1800; s <= 1800; s += 35) {
      const off = STREET / 2 - 3;
      for (const o of [-off, off]) { pts.push(k * BLOCK + o, 8, s); pts.push(s, 8, k * BLOCK + o); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.streetLights = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffb35a, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0.9, depthWrite: false, fog: true }));
    this.streetLights.visible = false; this.group.add(this.streetLights);
  }
  setNight(n, preset) {
    for (const m of this.mats) m.emissiveIntensity = n >= 1 ? 1.6 : n > 0 ? n * 0.6 : 0;
    this.streetLights.visible = this.carLights.visible = n > 0.1;
    this.streetLights.material.opacity = Math.min(1, n * 1.2);
    this.hills.material.color.set(n >= 1 ? 0x0c0e12 : preset.overcast ? 0x6b726f : 0x5d6a5a);
    this.groundMat.color.set(n >= 1 ? 0x6a6660 : 0xffffff);
  }
  update(dt) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    const lp = this.carLights.geometry.attributes.position.array;
    const lim = 900;
    this.cars.forEach((c, i) => {
      // pulse at intersections like traffic lights
      const pos = c.s + c.dir * c.v * dt;
      const crossing = Math.floor((c.s + BLOCK / 2) / BLOCK) !== Math.floor((pos + BLOCK / 2) / BLOCK);
      if (crossing && c.stop <= 0 && Math.random() < 0.3) c.stop = 4 + Math.random() * 10;
      if (c.stop > 0) c.stop -= dt; else c.s = pos;
      if (c.s > lim) c.s -= lim * 2; if (c.s < -lim) c.s += lim * 2;
      const x = c.axis === 'x' ? c.s : c.line, z = c.axis === 'x' ? c.line : c.s;
      q.setFromAxisAngle(up, c.axis === 'x' ? (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (c.dir > 0 ? 0 : Math.PI));
      s.set(1, c.bus ? 2 : 1, c.bus ? 2.6 : 1);
      m.compose(p.set(x, 0, z), q, s); this.carMesh.setMatrixAt(i, m);
      const fx = c.axis === 'x' ? c.dir : 0, fz = c.axis === 'z' ? c.dir : 0, L = c.bus ? 5.8 : 2.3;
      lp[i * 6] = x + fx * L; lp[i * 6 + 1] = 0.8; lp[i * 6 + 2] = z + fz * L;
      lp[i * 6 + 3] = x - fx * L; lp[i * 6 + 4] = 0.8; lp[i * 6 + 5] = z - fz * L;
    });
    this.carMesh.instanceMatrix.needsUpdate = true;
    if (this.carLights.visible) this.carLights.geometry.attributes.position.needsUpdate = true;
  }
}
