// The Hunter-Legends — dungeons. A tile grid (2 m tiles) of rooms joined by wide corridors, built into a few
// merged meshes (floor, walls, wall tops) plus instanced props, torches and pools of light. Also holds the
// collision grid and the flow field the monsters use to find the hunter.
import * as THREE from 'three';
import { masonry, rng, webTex, splatTex, noise } from './tex.js';

// world-space variation map (shared by every level): r = soft light/dark patches, g = grime, b = wet spots
let MAC = null;
function macroTex() {
  if (MAC) return MAC;
  const N = 256, a = noise(N, 4, 901, 3), b = noise(N, 4, 902, 5), c = noise(N, 3, 903, 4), d = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { d[i * 4] = a[i] * 255; d[i * 4 + 1] = b[i] * 255; d[i * 4 + 2] = c[i] * 255; d[i * 4 + 3] = 255; }
  MAC = new THREE.DataTexture(d, N, N); MAC.wrapS = MAC.wrapT = THREE.RepeatWrapping; MAC.magFilter = THREE.LinearFilter; MAC.minFilter = THREE.LinearMipmapLinearFilter; MAC.generateMipmaps = true; MAC.needsUpdate = true;
  return MAC;
}

export const TILE = 2, WALL_H = 3.6;

export const THEMES = {
  hall: { name: "Hunter's Hall", floor: ['plank', { a: 0x2c1c12, b: 0x523a26, grout: 0x100a06 }], wall: ['brick', { a: 0x4a4038, b: 0x7a6a58, grout: 0x1a1612, mossAmt: 0.1 }], fog: 0x0a0806, fogD: 0.018, amb: [0x6a5a48, 0x1a120a, 0.35], torch: 0xffa050, deco: 'hall', wetness: 0, mist: 0 },
  crypt: { name: 'The Rotting Crypt', floor: ['flag', { a: 0x3c3c38, b: 0x6c6a62, grout: 0x161612, moss: 0x2a3a1a, mossAmt: 0.55 }], wall: ['brick', { a: 0x3a3a36, b: 0x66645a, grout: 0x141410, moss: 0x26361a, mossAmt: 0.5 }], fog: 0x070a07, fogD: 0.03, amb: [0x405a48, 0x0a0c08, 0.32], torch: 0xff9a48, deco: 'crypt', wetness: 0.45 },
  mines: { name: 'The Ember Mines', floor: ['rock', { a: 0x2a1e16, b: 0x5a4434, grout: 0x0c0806, ember: 0.9 }], wall: ['rock', { a: 0x2c2018, b: 0x5e4836, grout: 0x0a0604, ember: 0.6 }], fog: 0x120804, fogD: 0.028, amb: [0x6a3a20, 0x0c0604, 0.32], torch: 0xff8a30, deco: 'mines', wetness: 0.1, mist: 0.3 },
  frost: { name: 'The Frost Catacombs', floor: ['flag', { a: 0x40485a, b: 0x7a8496, grout: 0x161a22, frost: 0.6 }], wall: ['brick', { a: 0x3a4252, b: 0x6c7488, grout: 0x12161e, frost: 0.55 }], fog: 0x0a1018, fogD: 0.03, amb: [0x5a7aa0, 0x0a0c12, 0.36], torch: 0x9ad0ff, deco: 'frost', wetness: 0.6, mist: 0.5 },
  temple: { name: 'The Sunken Temple', floor: ['flag', { a: 0x5a4e36, b: 0x9a8a62, grout: 0x1a160e, moss: 0x2e4a1e, mossAmt: 0.65, wet: 0.8 }], wall: ['brick', { a: 0x5a4e38, b: 0x8e7e5a, grout: 0x1a160e, moss: 0x2a4418, mossAmt: 0.6, wet: 0.5 }], fog: 0x06100c, fogD: 0.03, amb: [0x4a7a5a, 0x081008, 0.34], torch: 0x7affd0, deco: 'temple', wetness: 0.9, mist: 0.5 },
  spire: { name: "The Hunter's Spire", floor: ['flag', { a: 0x141216, b: 0x34303a, grout: 0x2a1e12 }], wall: ['brick', { a: 0x18161c, b: 0x3a3440, grout: 0x050405 }], fog: 0x0c0406, fogD: 0.026, amb: [0x7a3a3a, 0x080406, 0.34], torch: 0xff4a30, deco: 'spire', wetness: 0.3 },
};

// ---------- layout ----------
export function generate({ seed, rooms: nRooms = 10, hall = false, big = false }) {
  const r = rng(seed);
  const W = big || nRooms > 9 ? 92 : 72, H = W, g = new Uint8Array(W * H);   // 0 rock, 1 floor, 2 pillar
  const rooms = [];
  const carve = (x0, z0, w, h) => { for (let z = z0; z < z0 + h; z++) for (let x = x0; x < x0 + w; x++) if (x > 0 && z > 0 && x < W - 1 && z < H - 1) g[z * W + x] = 1; };
  if (hall) {
    const rm = { x: 30, z: 30, w: 12, h: 9, kind: 'hall' }; rooms.push(rm); carve(rm.x, rm.z, rm.w, rm.h);
    // the Training Grounds: a room below the Hall, through a doorway beside the dummy
    const tr = { x: 29, z: 42, w: 15, h: 10, kind: 'training' }; rooms.push(tr); carve(tr.x, tr.z, tr.w, tr.h);
    carve(38, 39, 3, 3);
  } else {
    // walk a chain of rooms outward so the boss is far from the start; side rooms branch off it
    let cx = W / 2, cz = H - 12, dir = -Math.PI / 2;
    for (let i = 0; i < nRooms && rooms.length < nRooms; i++) {
      const boss = i === nRooms - 1;
      let w = boss ? (big ? 18 : 13) : 6 + Math.floor(r() * 6), h = boss ? (big ? 16 : 11) : 6 + Math.floor(r() * 5);
      let placed = null;
      for (let tries = 0; tries < (boss ? 240 : 60) && !placed; tries++) {
        if (boss && tries && tries % 60 === 0) { w = Math.max(12, w - 2); h = Math.max(10, h - 2); }   // shrink a little if the arena won't fit
        const a = dir + (r() - 0.5) * (boss ? 4.5 : 2.2), dist = (boss ? 13 + w * 0.4 : 11) + r() * 6;
        const x = Math.round(cx + Math.cos(a) * dist - w / 2), z = Math.round(cz + Math.sin(a) * dist - h / 2);
        if (x < 2 || z < 2 || x + w > W - 2 || z + h > H - 2) continue;
        if (rooms.some(o => x < o.x + o.w + 3 && x + w + 3 > o.x && z < o.z + o.h + 3 && z + h + 3 > o.z)) continue;
        placed = { x, z, w, h, kind: i === 0 ? 'start' : boss ? 'boss' : 'room' };
      }
      if (!placed) { if (rooms.length === 0) { placed = { x: cx - 4, z: cz - 6, w: 8, h: 7, kind: 'start' }; } else break; }
      rooms.push(placed); carve(placed.x, placed.z, placed.w, placed.h);
      const pc = rooms.length > 1 ? rooms[rooms.length - 2] : null;
      if (pc) corridor(pc, placed);
      cx = placed.x + placed.w / 2; cz = placed.z + placed.h / 2;
      dir += (r() - 0.5) * 1.2;
    }
    // if the chain ran out of space before the boss room, find a full-size arena spot anywhere: far from the start,
    // close to some room, and dig a corridor to it
    if (rooms[rooms.length - 1].kind !== 'boss') {
      const st = rooms[0], sx = st.x + st.w / 2, sz = st.z + st.h / 2;
      let best = null, bs = -1e9;
      for (const [bw, bh] of big ? [[18, 16], [16, 14], [14, 12]] : [[13, 11], [11, 10]]) {
        for (let tries = 0; tries < 1500; tries++) {
          const x = 2 + Math.floor(r() * (W - bw - 4)), z = 2 + Math.floor(r() * (H - bh - 4));
          if (rooms.some(o => x < o.x + o.w + 3 && x + bw + 3 > o.x && z < o.z + o.h + 3 && z + bh + 3 > o.z)) continue;
          const cx2 = x + bw / 2, cz2 = z + bh / 2;
          const near = Math.min(...rooms.map(o => Math.hypot(o.x + o.w / 2 - cx2, o.z + o.h / 2 - cz2)));
          const sc = Math.hypot(cx2 - sx, cz2 - sz) - near * 1.5;
          if (sc > bs) { bs = sc; best = { x, z, w: bw, h: bh, kind: 'boss' }; }
        }
        if (best) break;
      }
      if (best) {
        const link = rooms.slice().sort((a, b) => Math.hypot(a.x + a.w / 2 - best.x - best.w / 2, a.z + a.h / 2 - best.z - best.h / 2) - Math.hypot(b.x + b.w / 2 - best.x - best.w / 2, b.z + b.h / 2 - best.z - best.h / 2))[0];
        rooms.push(best); carve(best.x, best.z, best.w, best.h); corridor(link, best);
      } else rooms[rooms.length - 1].kind = 'boss';
    }
    // a couple of loot side rooms
    for (let k = 0; k < 3; k++) {
      const base = rooms[1 + Math.floor(r() * (rooms.length - 2))]; if (!base) break;
      const w = 5 + Math.floor(r() * 3), h = 5 + Math.floor(r() * 3);
      for (let tries = 0; tries < 30; tries++) {
        const a = r() * Math.PI * 2, dist = 10 + r() * 4;
        const x = Math.round(base.x + base.w / 2 + Math.cos(a) * dist - w / 2), z = Math.round(base.z + base.h / 2 + Math.sin(a) * dist - h / 2);
        if (x < 2 || z < 2 || x + w > W - 2 || z + h > H - 2) continue;
        if (rooms.some(o => x < o.x + o.w + 2 && x + w + 2 > o.x && z < o.z + o.h + 2 && z + h + 2 > o.z)) continue;
        const rm = { x, z, w, h, kind: 'treasure' }; rooms.push(rm); carve(x, z, w, h); corridor(base, rm); break;
      }
    }
  }
  function corridor(a, b) {   // L-shaped, 2 tiles wide (4 m), with a little wiggle
    const ax = Math.floor(a.x + a.w / 2), az = Math.floor(a.z + a.h / 2), bx = Math.floor(b.x + b.w / 2), bz = Math.floor(b.z + b.h / 2);
    const horizFirst = r() < 0.5;
    const hx = (z, x0, x1) => { for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) carve(x, z - 1, 1, 2); };
    const vz = (x, z0, z1) => { for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) carve(x - 1, z, 2, 1); };
    if (horizFirst) { hx(az, ax, bx); vz(bx, az, bz); } else { vz(ax, az, bz); hx(bz, ax, bx); }
  }
  // pillars in the big rooms
  for (const rm of rooms) {
    if (rm.w >= 9 && rm.h >= 8 && rm.kind !== 'hall' && rm.kind !== 'training') {
      for (const [fx, fz] of [[0.25, 0.28], [0.75, 0.28], [0.25, 0.72], [0.75, 0.72]]) {
        const x = Math.floor(rm.x + rm.w * fx), z = Math.floor(rm.z + rm.h * fz);
        g[z * W + x] = 2;
      }
    }
  }
  return { W, H, g, rooms, r };
}

// ---------- the built level ----------
export class Level {
  constructor(scene, opts) {
    this.scene = scene; this.theme = THEMES[opts.theme]; this.themeId = opts.theme;
    Object.assign(this, generate(opts));
    this.group = new THREE.Group(); scene.add(this.group);
    this.torches = []; this.colliders = []; this.breakables = []; this.chests = []; this.spawns = []; this.pools = []; this.decals = [];
    this.cut = { uP: { value: new THREE.Vector3() }, uOn: { value: 1 } };
    this.flow = new Int16Array(this.W * this.H);
    this.build();
  }
  at(x, z) { const i = Math.floor(x / TILE), j = Math.floor(z / TILE); if (i < 0 || j < 0 || i >= this.W || j >= this.H) return 0; return this.g[j * this.W + i]; }
  open(x, z) { return this.at(x, z) === 1; }
  tileCenter(i, j) { return new THREE.Vector3((i + 0.5) * TILE, 0, (j + 0.5) * TILE); }
  roomCenter(rm) { return new THREE.Vector3((rm.x + rm.w / 2) * TILE, 0, (rm.z + rm.h / 2) * TILE); }
  roomAt(x, z) { const i = x / TILE, j = z / TILE; return this.rooms.find(rm => i >= rm.x && i < rm.x + rm.w && j >= rm.z && j < rm.z + rm.h); }

  // Every stone surface goes through here. Three things are added to the standard material:
  //  - the wall "cut-away": wall fragments between the camera and the hunter are dithered out (walls, caps)
  //  - contact shadow: floors darken where they meet walls and in corners, walls darken toward the floor,
  //    read from a blurred map of the tile grid (one texture lookup — no screen-space AO pass)
  //  - large-scale variation: soft light/dark patches, grime stains and wet spots in world space,
  //    so the 4 m texture repeat stops reading as a pattern
  surfMat(m, { cut = false, ao = null } = {}) {
    if (new URLSearchParams(location.search).has('noao')) ao = null;
    const U = this.surfU;
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn;').replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vWp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz; vWn = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
        #else
          vWp = (modelMatrix * vec4(transformed, 1.0)).xyz; vWn = normalize(mat3(modelMatrix) * objectNormal);
        #endif`);
      let frag = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vWp; varying vec3 vWn; uniform vec3 uP; uniform float uOn; uniform sampler2D uAO; uniform sampler2D uMac; uniform vec2 uAOSize; uniform float uWet; uniform float uMist; uniform float uTime;
        float bayer4(vec2 p){ ivec2 q = ivec2(mod(p, 4.0)); int i = q.x + q.y * 4;
          float m[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.); return (m[i] + 0.5) / 16.0; }`);
      if (cut) frag = frag.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (uOn > 0.5) {
          float dz = vWp.z - uP.z, dx = abs(vWp.x - uP.x);
          float w = 3.0 + dz * 0.45;
          float k = smoothstep(w, w - 1.6, dx) * smoothstep(0.2, 1.4, dz) * smoothstep(11.0, 8.0, dz) * smoothstep(0.3, 0.9, vWp.y - uP.y);
          if (k * 0.92 > bayer4(gl_FragCoord.xy)) discard;
        }`);
      if (ao) frag = frag.replace('#include <map_fragment>', `#include <map_fragment>
        vec2 macUv = ${ao === 'floor' ? 'vWp.xz' : 'vec2(vWp.x + vWp.z, vWp.y * 1.3)'} * 0.045;
        vec3 mac = texture2D(uMac, macUv).rgb, mac2 = texture2D(uMac, macUv * 4.7 + 0.37).rgb;
        diffuseColor.rgb *= 0.8 + mac.r * 0.3 + mac2.r * 0.12;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.68, 0.6), smoothstep(0.52, 0.78, mac.g) * 0.55);
        ${ao === 'floor' ? `
        float ao = texture2D(uAO, vWp.xz / uAOSize).r;
        diffuseColor.rgb *= mix(0.3, 1.0, smoothstep(0.18, 0.92, ao));` : `
        float ao = texture2D(uAO, (vWp.xz + vWn.xz * 0.6) / uAOSize).r;
        float base = smoothstep(0.0, 1.5, vWp.y) * 0.55 + 0.45;
        diffuseColor.rgb *= base * mix(0.5, 1.0, smoothstep(0.12, 0.7, ao)) * mix(0.8, 1.0, smoothstep(${WALL_H.toFixed(1)}, 2.2, vWp.y));`}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor * (0.8 + mac2.b * 0.4) - uWet * smoothstep(0.58, 0.8, mac.b) * 0.55${ao === 'floor' ? '' : ' * smoothstep(1.2, 0.0, vWp.y)'}, 0.05, 1.0);`);
      // a low mist drifting over the floor and the foot of the walls: gathered into banks, lit by whatever light
      // falls there (it glows by torches and vanishes in the dark). Only on stone surfaces, so it stays cheap.
      if (ao && U.uMist.value > 0) frag = frag.replace('#include <fog_fragment>', `
        float bank = texture2D(uMac, vWp.xz * 0.028 + vec2(uTime * 0.004, uTime * 0.0025)).g * 0.6 + texture2D(uMac, vWp.xz * 0.07 - vec2(uTime * 0.006, 0.0)).r * 0.4;
        float mist = exp(-vWp.y * 2.2) * smoothstep(0.42, 0.75, bank) * uMist;
        float mlum = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * 2.0 + vec3(mlum) * 0.9 + gl_FragColor.rgb * 0.3, mist);
        #include <fog_fragment>`);
      sh.fragmentShader = frag;
    };
    m.customProgramCacheKey = () => 'surf' + (cut ? 'c' : '') + (ao || '') + (U.uMist.value > 0 ? 'm' : '');
    return m;
  }
  cutMat(m) { return this.surfMat(m, { cut: true }); }
  // a blurred open/solid map of the grid (4 texels per tile): ~1 in the open, ~0.5 along a wall, lower in corners
  buildAO() {
    const W = this.W, H = this.H, g = this.g, R = 4, w = W * R, h = H * R;
    let a = new Float32Array(w * h), b = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = g[Math.floor(y / R) * W + Math.floor(x / R)] === 1 ? 1 : 0;
    const blur = (src, dst, rad, horiz) => {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let s = 0, n = 0;
        for (let k = -rad; k <= rad; k++) { const xx = horiz ? x + k : x, yy = horiz ? y : y + k; if (xx < 0 || yy < 0 || xx >= w || yy >= h) { n++; continue; } s += src[yy * w + xx]; n++; }
        dst[y * w + x] = s / n;
      }
    };
    for (let pass = 0; pass < 2; pass++) { blur(a, b, 3, true); blur(b, a, 3, false); }
    const d = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) { const v = Math.round(Math.min(1, a[i]) * 255); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
    const t = new THREE.DataTexture(d, w, h); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  }
  build() {
    const T = this.theme, W = this.W, H = this.H, g = this.g;
    const fl = masonry(T.floor[0], T.floor[1], 101 + this.themeId.length), wl = masonry(T.wall[0], T.wall[1], 202 + this.themeId.length);
    this.surfU = { uP: this.cut.uP, uOn: this.cut.uOn, uAO: { value: this.buildAO() }, uMac: { value: macroTex() }, uAOSize: { value: new THREE.Vector2(W * TILE, H * TILE) }, uWet: { value: T.wetness ?? 0.2 }, uMist: { value: T.mist ?? 0.4 }, uTime: { value: 0 } };
    this.floorMat = this.surfMat(new THREE.MeshStandardMaterial({ map: fl.map, normalMap: fl.normalMap, roughnessMap: fl.roughnessMap, normalScale: new THREE.Vector2(1.1, 1.1) }), { ao: 'floor' });
    if (fl.emissiveMap) { this.floorMat.emissiveMap = fl.emissiveMap; this.floorMat.emissive = new THREE.Color(0xffffff); this.floorMat.emissiveIntensity = 1.4; }
    this.wallMat = this.surfMat(new THREE.MeshStandardMaterial({ map: wl.map, normalMap: wl.normalMap, roughnessMap: wl.roughnessMap, normalScale: new THREE.Vector2(1.3, 1.3) }), { cut: true, ao: 'wall' });
    if (wl.emissiveMap) { this.wallMat.emissiveMap = wl.emissiveMap; this.wallMat.emissive = new THREE.Color(0xffffff); this.wallMat.emissiveIntensity = 1.2; }
    const capMat = this.cutMat(new THREE.MeshStandardMaterial({ map: wl.map, normalMap: wl.normalMap, color: 0x4a4440, roughness: 0.95 }));
    // floor: one quad per floor tile, world-mapped UVs (one texture repeat = 4 m)
    // geometry is split into 8x8-tile chunks so the camera and the shadow light skip what they can't see
    const chunks = new Map(), CH = 8;
    const chunk = (i, j) => { const k = (i / CH | 0) + ',' + (j / CH | 0); let c = chunks.get(k); if (!c) chunks.set(k, c = { F: { p: [], n: [], u: [] }, Wl: { p: [], n: [], u: [] }, C: { p: [], n: [], u: [] } }); return c; };
    let F, Wl, C;
    const quad = (B, a, b, c, d, n, ua, ub, uc, ud) => {
      B.p.push(...a, ...b, ...c, ...a, ...c, ...d); for (let k = 0; k < 6; k++) B.n.push(...n);
      B.u.push(...ua, ...ub, ...uc, ...ua, ...uc, ...ud);
    };
    const S = TILE, U = 4, Ht = WALL_H;
    const solid = (i, j) => i < 0 || j < 0 || i >= W || j >= H || g[j * W + i] === 0;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const v = g[j * W + i], x0 = i * S, z0 = j * S, x1 = x0 + S, z1 = z0 + S;
      ({ F, Wl, C } = chunk(i, j));
      if (v >= 1) {
        quad(F, [x0, 0, z0], [x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [0, 1, 0], [x0 / U, z0 / U], [x0 / U, z1 / U], [x1 / U, z1 / U], [x1 / U, z0 / U]);
        // walls on each edge that faces rock
        if (solid(i, j - 1)) quad(Wl, [x0, 0, z0], [x1, 0, z0], [x1, Ht, z0], [x0, Ht, z0], [0, 0, 1], [x0 / 3, 0], [x1 / 3, 0], [x1 / 3, Ht / 3], [x0 / 3, Ht / 3]);
        if (solid(i, j + 1)) quad(Wl, [x1, 0, z1], [x0, 0, z1], [x0, Ht, z1], [x1, Ht, z1], [0, 0, -1], [x1 / 3, 0], [x0 / 3, 0], [x0 / 3, Ht / 3], [x1 / 3, Ht / 3]);
        if (solid(i - 1, j)) quad(Wl, [x0, 0, z1], [x0, 0, z0], [x0, Ht, z0], [x0, Ht, z1], [1, 0, 0], [z1 / 3, 0], [z0 / 3, 0], [z0 / 3, Ht / 3], [z1 / 3, Ht / 3]);
        if (solid(i + 1, j)) quad(Wl, [x1, 0, z0], [x1, 0, z1], [x1, Ht, z1], [x1, Ht, z0], [-1, 0, 0], [z0 / 3, 0], [z1 / 3, 0], [z1 / 3, Ht / 3], [z0 / 3, Ht / 3]);
      } else {
        let near = false; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (!solid(i + di, j + dj)) near = true;
        if (near) quad(C, [x0, Ht, z0], [x0, Ht, z1], [x1, Ht, z1], [x1, Ht, z0], [0, 1, 0], [x0 / U, z0 / U], [x0 / U, z1 / U], [x1 / U, z1 / U], [x1 / U, z0 / U]);
      }
    }
    const mk = (B, mat, shadow) => {
      if (!B.p.length) return null;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(B.u, 2));
      const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.castShadow = shadow; this.group.add(m); return m;
    };
    for (const c of chunks.values()) { mk(c.F, this.floorMat, false); mk(c.Wl, this.wallMat, true); mk(c.C, capMat, false); }
    // a skirting band of darker stone where wall meets floor reads as weight
    this.decorate();
  }

  decorate() {
    const T = this.theme, r = this.r, W = this.W, H = this.H, g = this.g, S = TILE;
    const deco = T.deco;
    const stone = this.wallMat;
    const wood = new THREE.MeshStandardMaterial({ map: masonry('plank', { a: 0x3a2412, b: 0x6a4626, grout: 0x140a04 }, 77, 256).map, roughness: 0.8 });
    const iron = new THREE.MeshStandardMaterial({ color: 0x2c2c30, metalness: 0.9, roughness: 0.5 });
    const clay = new THREE.MeshStandardMaterial({ color: deco === 'frost' ? 0x6a7a8a : deco === 'spire' ? 0x2a2026 : 0x8a5a3a, roughness: 0.75 });
    const bone = new THREE.MeshStandardMaterial({ color: 0x8a8068, roughness: 0.8 });
    const flameMat = new THREE.SpriteMaterial({ map: this.flameTex(), color: T.torch, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.flameMat = flameMat;
    this.haloMat = new THREE.SpriteMaterial({ map: this.haloTex(), color: T.torch, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.16 });
    const bound = (i, j) => i >= 0 && j >= 0 && i < W && j < H;
    const isFloor = (i, j) => bound(i, j) && g[j * W + i] === 1;
    const occupied = new Set();
    const take = (i, j) => { const k = j * W + i; if (occupied.has(k)) return false; occupied.add(k); return true; };
    // --- pillars: a stone column with a base and capital
    const colGeo = new THREE.CylinderGeometry(0.55, 0.6, WALL_H, 16, 1, true);
    { const uv = colGeo.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 1.2, uv.getY(k) * WALL_H / 3); }
    const capGeo = new THREE.BoxGeometry(1.5, 0.35, 1.5);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (g[j * W + i] === 2) {
      const p = this.tileCenter(i, j);
      const c = new THREE.Mesh(colGeo, stone); c.position.set(p.x, WALL_H / 2, p.z); c.castShadow = c.receiveShadow = true; this.group.add(c);
      for (const y of [0.17, WALL_H - 0.17]) { const b = new THREE.Mesh(capGeo, stone); b.position.set(p.x, y, p.z); b.castShadow = b.receiveShadow = true; this.group.add(b); }
      take(i, j);
    }
    // --- wall torches: an iron sconce, a flame sprite, an ember glow; lights come from a pool in main
    const sconceGeo = new THREE.CylinderGeometry(0.08, 0.04, 0.25, 8), armGeo = new THREE.BoxGeometry(0.05, 0.05, 0.35), stickGeo = new THREE.CylinderGeometry(0.035, 0.03, 0.45, 6);
    const placeTorch = (x, y, z, nx, nz) => {
      const grp = new THREE.Group(); grp.position.set(x, y, z); grp.rotation.y = Math.atan2(nx, nz);
      const arm = new THREE.Mesh(armGeo, iron); arm.position.set(0, -0.15, 0.12); grp.add(arm);
      const st = new THREE.Mesh(stickGeo, wood); st.position.set(0, 0, 0.28); st.rotation.x = 0.25; grp.add(st);
      const cup = new THREE.Mesh(sconceGeo, iron); cup.position.set(0, 0.17, 0.32); grp.add(cup);
      const fl = new THREE.Sprite(flameMat); fl.scale.set(0.42, 0.62, 1); fl.position.set(0, 0.48, 0.33); grp.add(fl);
      // the smoky air round the flame glows: a wide, faint halo
      const halo = new THREE.Sprite(this.haloMat); halo.scale.set(2.6, 2.6, 1); halo.position.set(0, 0.45, 0.45); grp.add(halo);
      this.group.add(grp);
      const wp = new THREE.Vector3(); fl.getWorldPosition(wp);
      this.torches.push({ p: wp, fl, halo, ph: r() * 100, base: 0.42 });
    };
    for (const rm of this.rooms) {
      // torches on the north wall (the one the camera faces) and some on side walls
      const nT = Math.max(2, Math.floor(rm.w / 4));
      for (let k = 0; k < nT; k++) {
        const i = rm.x + Math.round((k + 0.5) / nT * rm.w - 0.5), j = rm.z;
        if (isFloor(i, j) && bound(i, j - 1) && g[(j - 1) * W + i] === 0) placeTorch((i + 0.5) * S, 2.3, j * S, 0, 1);
      }
      for (const side of [-1, 1]) {
        const i = side < 0 ? rm.x : rm.x + rm.w - 1, j = rm.z + Math.floor(rm.h / 2);
        if (isFloor(i, j) && bound(i + side, j) && g[j * W + i + side] === 0 && r() < 0.8) placeTorch(side < 0 ? i * S : (i + 1) * S, 2.3, (j + 0.5) * S, -side, 0);
      }
    }
    // corridor torches: every ~8 tiles along walls of non-room floor
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
      if (!isFloor(i, j) || this.roomOf(i, j)) continue;
      if (g[(j - 1) * W + i] === 0 && (i * 7 + j * 13) % 9 === 0) placeTorch((i + 0.5) * S, 2.3, j * S, 0, 1);
    }
    // --- breakables (barrels, crates, urns) and dressing, instanced
    const barrelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.95, 14); { const p = barrelGeo.attributes.position; for (let k = 0; k < p.count; k++) { const y = p.getY(k); const s = 1 + 0.12 * Math.cos(y / 0.95 * Math.PI); p.setX(k, p.getX(k) * s); p.setZ(k, p.getZ(k) * s); } barrelGeo.computeVertexNormals(); }
    const crateGeo = new THREE.BoxGeometry(0.85, 0.85, 0.85);
    const urnGeo = new THREE.LatheGeometry([[0, 0], [0.18, 0.02], [0.28, 0.2], [0.3, 0.38], [0.2, 0.6], [0.12, 0.66], [0.15, 0.72], [0.13, 0.74]].map(([x, y]) => new THREE.Vector2(x, y)), 16);
    // powder kegs: barrels painted oxblood with a black band (they explode when broken)
    const powderMat = wood.clone(); powderMat.color = new THREE.Color(0xa83020); powderMat.roughness = 0.7;
    const kegGeo = barrelGeo.clone(); { const p = kegGeo.attributes.position, c = new Float32Array(p.count * 3); for (let k = 0; k < p.count; k++) { const y = p.getY(k), band = Math.abs(y - 0.18) < 0.07 || Math.abs(y + 0.18) < 0.07; const v = band ? 0.18 : 1; c[k * 3] = c[k * 3 + 1] = c[k * 3 + 2] = v; } kegGeo.setAttribute('color', new THREE.BufferAttribute(c, 3)); powderMat.vertexColors = true; }
    const kinds = { barrel: { geo: barrelGeo, mat: wood, y: 0.475, hp: 2 }, crate: { geo: crateGeo, mat: wood, y: 0.425, hp: 2 }, urn: { geo: urnGeo, mat: clay, y: 0, hp: 1 }, powder: { geo: kegGeo, mat: powderMat, y: 0.475, hp: 1 } };
    const list = [];
    for (const rm of this.rooms) {
      if (rm.kind === 'hall' || rm.kind === 'training') continue;
      const n = 3 + Math.floor(r() * 5);
      for (let k = 0; k < n; k++) {
        // cluster against walls
        const edge = Math.floor(r() * 4);
        let i = rm.x + Math.floor(r() * rm.w), j = rm.z + Math.floor(r() * rm.h);
        if (edge === 0) j = rm.z; if (edge === 1) j = rm.z + rm.h - 1; if (edge === 2) i = rm.x; if (edge === 3) i = rm.x + rm.w - 1;
        if (!isFloor(i, j) || !take(i, j)) continue;
        let kind = ['barrel', 'crate', 'urn', 'urn', 'barrel'][Math.floor(r() * 5)];
        if (kind === 'barrel' && rm.kind !== 'start' && r() < 0.4) kind = 'powder';
        const cnt = kind === 'urn' ? 2 + Math.floor(r() * 2) : kind === 'powder' ? 1 + Math.floor(r() * 3) : 1 + Math.floor(r() * 2);
        for (let c = 0; c < cnt; c++) list.push({ kind, x: (i + 0.25 + r() * 0.5) * S, z: (j + 0.25 + r() * 0.5) * S, rot: r() * 6 });
      }
    }
    this.inst = {};
    for (const [kind, K] of Object.entries(kinds)) {
      const items = list.filter(b => b.kind === kind);
      const im = new THREE.InstancedMesh(K.geo, K.mat, Math.max(1, items.length)); im.count = items.length; im.castShadow = im.receiveShadow = true;
      const M = new THREE.Matrix4(), q = new THREE.Quaternion();
      items.forEach((b, k) => { M.compose(new THREE.Vector3(b.x, K.y, b.z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.rot), new THREE.Vector3(1, 1, 1)); im.setMatrixAt(k, M); b.im = im; b.idx = k; b.hp = K.hp; b.r = kind === 'urn' ? 0.3 : 0.45; this.breakables.push(b); });
      this.group.add(im); this.inst[kind] = im;
    }
    // bones, rubble, candles, cobwebs — pure dressing
    const boneGeo = new THREE.CapsuleGeometry(0.03, 0.32, 2, 6), skullGeo = new THREE.SphereGeometry(0.1, 10, 8);
    const rubbleGeo = new THREE.DodecahedronGeometry(0.18, 0);
    const dress = (geo, mat, n, fn) => { const im = new THREE.InstancedMesh(geo, mat, n); im.receiveShadow = true; im.castShadow = true; const M = new THREE.Matrix4(); let c = 0; for (let k = 0; k < n; k++) { const m = fn(M); if (m) im.setMatrixAt(c++, M); } im.count = c; this.group.add(im); };
    const floorSpot = () => { for (let t = 0; t < 30; t++) { const rm = this.rooms[Math.floor(r() * this.rooms.length)]; const i = rm.x + Math.floor(r() * rm.w), j = rm.z + Math.floor(r() * rm.h); if (isFloor(i, j)) return [(i + r()) * S, (j + r()) * S]; } return null; };
    const q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
    if (deco !== 'hall') {
      dress(boneGeo, bone, 70, M => { const s = floorSpot(); if (!s) return false; e.set(Math.PI / 2, r() * 6, 0); M.compose(new THREE.Vector3(s[0], 0.03, s[1]), q.setFromEuler(e), one); return true; });
      dress(skullGeo, bone, 26, M => { const s = floorSpot(); if (!s) return false; e.set(r() * 0.5, r() * 6, r() * 0.5); M.compose(new THREE.Vector3(s[0], 0.08, s[1]), q.setFromEuler(e), new THREE.Vector3(1, 0.9, 1.2)); return true; });
      dress(rubbleGeo, stone, 120, M => { const s = floorSpot(); if (!s) return false; e.set(r() * 6, r() * 6, r() * 6); const sc = 0.5 + r() * 1.3; M.compose(new THREE.Vector3(s[0], 0.06 * sc, s[1]), q.setFromEuler(e), new THREE.Vector3(sc, sc * 0.7, sc)); return true; });
    }
    // cobwebs in upper corners
    const webMat = new THREE.MeshBasicMaterial({ map: webTex(), transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: deco === 'spire' ? 0.3 : 0.8 });
    for (const rm of this.rooms) for (const [ci, cj, rot] of [[rm.x, rm.z, 0], [rm.x + rm.w, rm.z, -Math.PI / 2]]) {
      if (r() < 0.35) continue;
      const w = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), webMat);
      w.position.set(ci * S + (rot ? -0.56 : 0.56), WALL_H - 0.56, cj * S + 0.05); w.rotation.set(0, 0, rot ? Math.PI / 2 : Math.PI); this.group.add(w);
    }
    // chests in treasure rooms and one in the start's neighbour
    for (const rm of this.rooms) {
      const n0 = rm.kind === 'treasure' ? 2 : rm.kind === 'boss' ? 0 : (r() < 0.25 ? 1 : 0), n = rm.kind === 'training' ? 0 : n0;
      for (let k = 0; k < n; k++) {
        const i = rm.x + 1 + Math.floor(r() * (rm.w - 2)), j = rm.z + 1;
        if (!isFloor(i, j) || !take(i, j)) continue;
        this.chests.push(this.makeChest((i + 0.5) * S, (j + 0.5) * S, rm.kind === 'treasure' ? 'gold' : 'wood', wood, iron));
      }
    }
    // theme dressing
    this.themeDress({ isFloor, take, wood, iron, stone, bone, floorSpot });
    // enemy spawn groups per room (not the start, not the hall)
    for (const rm of this.rooms) {
      if (rm.kind === 'start' || rm.kind === 'hall' || rm.kind === 'training') continue;
      const pts = [];
      for (let t = 0; t < 40 && pts.length < 12; t++) { const i = rm.x + Math.floor(r() * rm.w), j = rm.z + Math.floor(r() * rm.h); if (isFloor(i, j)) pts.push(new THREE.Vector3((i + 0.2 + r() * 0.6) * S, 0, (j + 0.2 + r() * 0.6) * S)); }
      this.spawns.push({ room: rm, pts, woke: false });
    }
    // floor decals: grime and puddles
    const st = splatTex(3);
    const decal = new THREE.MeshStandardMaterial({ map: st, color: deco === 'mines' ? 0x0a0604 : 0x05070a, transparent: true, opacity: 0.55, depthWrite: false, roughness: 0.25, polygonOffset: true, polygonOffsetFactor: -2 });
    for (let k = 0; k < 40; k++) { const s = floorSpot(); if (!s) continue; const d = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), decal); d.rotation.set(-Math.PI / 2, 0, r() * 6); const sc = 1 + r() * 3; d.scale.set(sc, sc * (0.6 + r() * 0.6), 1); d.position.set(s[0], 0.012, s[1]); d.receiveShadow = true; this.group.add(d); }
  }
  roomOf(i, j) { return this.rooms.find(rm => i >= rm.x && i < rm.x + rm.w && j >= rm.z && j < rm.z + rm.h); }

  themeDress({ isFloor, take, wood, iron, stone, bone, floorSpot }) {
    const deco = this.theme.deco, r = this.r, S = TILE;
    if (deco === 'crypt' || deco === 'spire') {
      // sarcophagi along walls
      const lid = new THREE.BoxGeometry(1.0, 0.75, 2.1), top = new THREE.BoxGeometry(1.1, 0.14, 2.2);
      for (const rm of this.rooms) if (rm.kind === 'room' && r() < 0.6) {
        const i = rm.x + 1 + Math.floor(r() * (rm.w - 2)), j = rm.z + rm.h - 2;
        if (!isFloor(i, j) || !take(i, j)) continue;
        const gp = new THREE.Group(); gp.position.set((i + 0.5) * S, 0, (j + 0.5) * S);
        const a = new THREE.Mesh(lid, stone); a.position.y = 0.375; const b = new THREE.Mesh(top, stone); b.position.y = 0.82; b.rotation.y = (r() - 0.5) * 0.2;
        a.castShadow = b.castShadow = a.receiveShadow = b.receiveShadow = true; gp.add(a, b); this.group.add(gp);
        this.colliders.push({ x: gp.position.x, z: gp.position.z, r: 0.9 });
      }
    }
    if (deco === 'spire' || deco === 'hall') {
      // banners on the north walls
      const banMat = new THREE.MeshStandardMaterial({ color: deco === 'spire' ? 0x6a0e12 : 0x2a3a5a, roughness: 0.9, side: THREE.DoubleSide });
      const trim = new THREE.MeshStandardMaterial({ color: 0xc89a3a, metalness: 1, roughness: 0.35 });
      for (const rm of this.rooms) for (let k = 0; k < 2; k++) {
        const i = rm.x + 1 + Math.floor((k + 0.5) * (rm.w - 2) / 2);
        const ban = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.8, 1, 6), banMat); ban.position.set((i + 1) * S, 2.2, rm.z * S + 0.06);
        const p = ban.geometry.attributes.position; for (let v = 0; v < p.count; v++) { if (p.getY(v) < -0.85) p.setY(v, -0.9 + Math.abs(p.getX(v)) * 0.3); p.setZ(v, Math.sin(p.getY(v) * 3) * 0.03); } ban.geometry.computeVertexNormals();
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6), trim); rod.rotation.z = Math.PI / 2; rod.position.set(ban.position.x, 3.12, ban.position.z + 0.02);
        ban.castShadow = true; this.group.add(ban, rod);
      }
    }
    if (deco === 'mines') {
      // timber supports along corridors and rooms, minecart rails
      const post = new THREE.BoxGeometry(0.28, WALL_H, 0.28), beam = new THREE.BoxGeometry(1, 0.3, 0.3);
      for (const rm of this.rooms) {
        for (const fx of [0, 1]) {
          const x = (rm.x + fx * rm.w) * S + (fx ? -0.15 : 0.15);
          for (const z of [(rm.z + 1) * S, (rm.z + rm.h - 1) * S]) { const m = new THREE.Mesh(post, wood); m.position.set(x, WALL_H / 2, z); m.castShadow = true; this.group.add(m); }
        }
        const b = new THREE.Mesh(beam, wood); b.scale.x = rm.w * S; b.position.set((rm.x + rm.w / 2) * S, WALL_H - 0.15, (rm.z + 1) * S); this.group.add(b);
      }
      // glowing crystals of ore
      const oreMat = new THREE.MeshStandardMaterial({ color: 0x40e8ff, emissive: 0x1ab8e8, emissiveIntensity: 1.4, roughness: 0.2 });
      for (let k = 0; k < 30; k++) { const s = floorSpot(); if (!s) continue; const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.15 + r() * 0.15), oreMat); c.scale.y = 2; c.position.set(s[0], 0.15, s[1]); c.rotation.set(r(), r(), r()); this.group.add(c); }
    }
    if (deco === 'frost') {
      const ice = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.85, emissive: 0x2a5a80, emissiveIntensity: 0.4 });
      for (let k = 0; k < 60; k++) { const s = floorSpot(); if (!s) continue; const h = 0.3 + r() * 1.1; const c = new THREE.Mesh(new THREE.ConeGeometry(0.12 + r() * 0.15, h, 6), ice); c.position.set(s[0], h / 2, s[1]); c.rotation.set((r() - 0.5) * 0.5, r() * 6, (r() - 0.5) * 0.5); c.castShadow = true; this.group.add(c); }
    }
    if (deco === 'temple') {
      // shallow pools of still water in big rooms
      const water = new THREE.MeshStandardMaterial({ color: 0x0a1a16, roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.85 });
      for (const rm of this.rooms) if (rm.kind === 'room' && rm.w >= 7 && rm.h >= 6) {
        const w = (rm.w - 4) * S * 0.6, h = (rm.h - 4) * S * 0.5;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), water); m.rotation.x = -Math.PI / 2; m.position.set((rm.x + rm.w / 2) * S, 0.02, (rm.z + rm.h / 2) * S); this.group.add(m);
        this.pools.push({ x: m.position.x, z: m.position.z, w, h });
      }
      // hanging vines on north walls
      const vine = new THREE.MeshStandardMaterial({ color: 0x2a4a1a, roughness: 0.9, side: THREE.DoubleSide });
      for (let k = 0; k < 40; k++) { const rm = this.rooms[Math.floor(r() * this.rooms.length)]; const x = (rm.x + r() * rm.w) * S; const l = 1 + r() * 1.8; const v = new THREE.Mesh(new THREE.PlaneGeometry(0.25, l), vine); v.position.set(x, WALL_H - l / 2, rm.z * S + 0.08); this.group.add(v); }
    }
  }
  flameTex() {
    const c = document.createElement('canvas'); c.width = 64; c.height = 96; const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 66, 2, 32, 58, 34);
    gr.addColorStop(0, 'rgba(255,255,230,1)'); gr.addColorStop(0.25, 'rgba(255,210,120,0.9)'); gr.addColorStop(0.6, 'rgba(255,110,30,0.45)'); gr.addColorStop(1, 'rgba(255,60,0,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(32, 2); g.bezierCurveTo(52, 40, 60, 70, 32, 92); g.bezierCurveTo(4, 70, 12, 40, 32, 2); g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  makeChest(x, z, kind, wood, iron) {
    const gp = new THREE.Group(); gp.position.set(x, 0, z); gp.rotation.y = Math.PI;
    const gold = new THREE.MeshStandardMaterial({ color: 0xd4a53a, metalness: 1, roughness: 0.3 });
    const band = kind === 'gold' ? gold : iron;
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.55, 0.7), wood); body.position.y = 0.275; gp.add(body);
    for (const bx of [-0.4, 0.4]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.57, 0.72), band); b.position.set(bx, 0.28, 0); gp.add(b); }
    const lid = new THREE.Group(); lid.position.set(0, 0.55, -0.35); gp.add(lid);
    const lidM = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 1.1, 14, 1, false, 0, Math.PI), wood); lidM.rotation.z = Math.PI / 2; lidM.rotation.y = Math.PI / 2; lidM.position.z = 0.35; lid.add(lidM);
    lidM.rotation.set(0, 0, Math.PI / 2); lidM.rotateX(Math.PI / 2);
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.05), band); lock.position.set(0, 0.5, 0.37); gp.add(lock);
    gp.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
    this.group.add(gp);
    this.colliders.push({ x, z, r: 0.65 });
    return { x, z, gp, lid, kind, open: false, t: 0 };
  }

  // ---------- collision ----------
  // push a circle (x,z,rad) out of rock tiles, pillars and round colliders; returns the corrected position
  collide(p, rad, high = 0) {   // high: how far off the floor (a jumping hunter clears barrels and crates)
    const S = TILE;
    for (let it = 0; it < 2; it++) {
      const i0 = Math.floor((p.x - rad) / S), i1 = Math.floor((p.x + rad) / S), j0 = Math.floor((p.z - rad) / S), j1 = Math.floor((p.z + rad) / S);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const v = (i < 0 || j < 0 || i >= this.W || j >= this.H) ? 0 : this.g[j * this.W + i];
        if (v === 1) continue;
        if (v === 2) { const c = this.tileCenter(i, j); const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = rad + 0.62; if (d < m && d > 1e-4) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; } continue; }
        const cx = Math.max(i * S, Math.min(p.x, (i + 1) * S)), cz = Math.max(j * S, Math.min(p.z, (j + 1) * S));
        const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
        if (d < rad) { if (d > 1e-5) { p.x = cx + dx / d * rad; p.z = cz + dz / d * rad; } else { p.x += 0.01; } }
      }
    }
    for (const c of this.colliders) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = rad + c.r; if (d < m && d > 1e-4) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; } }
    if (high < 0.85) for (const b of this.breakables) { if (b.dead) continue; const dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz), m = rad + b.r; if (d < m && d > 1e-4) { p.x = b.x + dx / d * m; p.z = b.z + dz / d * m; } }
    return p;
  }
  // straight line of sight across open tiles
  sees(a, b) {
    const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.5);
    for (let k = 1; k < n; k++) { const t = k / n; if (this.at(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) !== 1) return false; }
    return true;
  }
  // flow field: tile distance to the hunter (BFS, capped), -1 = unreached
  updateFlow(p) {
    const W = this.W, H = this.H, f = this.flow; f.fill(-1);
    const si = Math.floor(p.x / TILE), sj = Math.floor(p.z / TILE); if (si < 0 || sj < 0 || si >= W || sj >= H) return;
    const q = new Int32Array(W * H); let h = 0, t = 0; q[t++] = sj * W + si; f[sj * W + si] = 0;
    while (h < t) {
      const k = q[h++], i = k % W, j = (k / W) | 0, d = f[k]; if (d > 60) continue;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue; const nk = nj * W + ni; if (this.g[nk] !== 1 || f[nk] >= 0) continue; f[nk] = d + 1; q[t++] = nk; }
    }
  }
  // direction to walk from p to get closer to the hunter (by the flow field)
  flowDir(p, out) {
    const W = this.W, i = Math.floor(p.x / TILE), j = Math.floor(p.z / TILE), f = this.flow;
    const here = f[j * W + i]; let best = here < 0 ? 1e9 : here, bx = 0, bz = 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const ni = i + di, nj = j + dj; const v = f[nj * W + ni]; if (v < 0) continue;
      if (di && dj && (this.g[j * W + ni] !== 1 || this.g[nj * W + i] !== 1)) continue;
      if (v < best) { best = v; bx = di; bz = dj; }
    }
    if (!bx && !bz) return null;
    // aim at that tile's centre so they round corners instead of scraping walls
    out.set((i + bx + 0.5) * TILE - p.x, 0, (j + bz + 0.5) * TILE - p.z).normalize();
    return out;
  }
  // direction from p toward target t along open tiles (for the test autopilot)
  pathDir(p, t, out) {
    const W = this.W, H = this.H, key = Math.floor(t.x / TILE) + ',' + Math.floor(t.z / TILE);
    if (this._pk !== key) {
      this._pk = key; const f = this._pf || (this._pf = new Int16Array(W * H)); f.fill(-1);
      const si = Math.floor(t.x / TILE), sj = Math.floor(t.z / TILE), q = new Int32Array(W * H); let h = 0, n = 0; q[n++] = sj * W + si; f[sj * W + si] = 0;
      while (h < n) { const k = q[h++], i = k % W, j = (k / W) | 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue; const nk = nj * W + ni; if (this.g[nk] !== 1 || f[nk] >= 0) continue; f[nk] = f[k] + 1; q[n++] = nk; } }
    }
    const saved = this.flow; this.flow = this._pf; const r = this.flowDir(p, out); this.flow = saved; return r;
  }
  haloTex() {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,0.45)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
  }
  dispose() {
    this.scene.remove(this.group);
    this.group.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    if (this.surfU) this.surfU.uAO.value.dispose();
  }
}
