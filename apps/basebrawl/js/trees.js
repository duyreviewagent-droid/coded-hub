// trees.js — procedural realistic trees, bushes and grass.
// Trees: recursive tapered branches (photo bark) + alpha-tested leaf cards painted on canvas (hundreds of individual
// leaves / needles per card), with normals bent away from the crown centre so canopies shade like volumes.
// A few templates per kind are generated once and drawn with InstancedMesh. Leaves sway in the wind.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RNG } from './tex.js';
import { ptex } from './pbr.js';

export const wind = { value: 0 };     // seconds; world ticks it

// ------------------------------------------------------------------ leaf card textures
const texCache = new Map();
function leafPath(x, l, w) {   // a pointed leaf from (0,0) to (0,-l)
  x.beginPath(); x.moveTo(0, 0);
  x.quadraticCurveTo(w, -l * .45, 0, -l); x.quadraticCurveTo(-w, -l * .45, 0, 0); x.closePath();
}
function hsl(h, s, l, a = 1) { return `hsla(${h},${s}%,${l}%,${a})`; }
export function leafTex(kind) {
  if (texCache.has(kind)) return texCache.get(kind);
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), r = RNG(kind.length * 977 + kind.charCodeAt(0));
  const pal = {
    oak: [[95, 105], [38, 55], [20, 34]], round: [[88, 100], [40, 55], [22, 36]], birch: [[68, 82], [45, 62], [30, 44]],
    autumn: [[8, 48], [70, 90], [32, 50]], cherry: [[330, 345], [55, 75], [78, 90]], bush: [[92, 108], [35, 50], [18, 30]],
    pine: [[120, 140], [25, 40], [14, 24]], snowpine: [[125, 145], [20, 32], [14, 22]], palm: [[78, 92], [45, 60], [22, 34]],
  }[kind] || [[95, 105], [38, 55], [20, 34]];
  const col = (dl = 0, a = 1) => hsl(pal[0][0] + r() * (pal[0][1] - pal[0][0]), pal[1][0] + r() * (pal[1][1] - pal[1][0]), pal[2][0] + r() * (pal[2][1] - pal[2][0]) + dl, a);
  x.lineCap = 'round';
  if (kind === 'pine' || kind === 'snowpine') {
    // a spray of needled twigs fanning up from the bottom centre
    for (let t = 0; t < 7; t++) {
      const a0 = -Math.PI / 2 + (t - 3) * .32 + (r() - .5) * .15, L = S * (.55 + r() * .35);
      const bx = S / 2 + (r() - .5) * 30, by = S;
      x.strokeStyle = '#3b2a1c'; x.lineWidth = 3; x.beginPath(); x.moveTo(bx, by);
      const ex = bx + Math.cos(a0) * L, ey = by + Math.sin(a0) * L; x.lineTo(ex, ey); x.stroke();
      for (let k = 0; k < 70; k++) {
        const f = k / 70, px = bx + (ex - bx) * f, py = by + (ey - by) * f;
        for (const sd of [-1, 1]) {
          const na = a0 + sd * (.9 + r() * .4) - .25 * sd, nl = 22 + r() * 18 * (1 - f * .5);
          x.strokeStyle = col(-4 + f * 8); x.lineWidth = 1.6 + r();
          x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(na) * nl, py + Math.sin(na) * nl); x.stroke();
        }
      }
      if (kind === 'snowpine' && t % 2 === 0) {   // snow resting on some twigs
        for (let k = 0; k < 9; k++) { const f = .1 + k / 30, px = bx + (ex - bx) * f, py = by + (ey - by) * f; x.fillStyle = `rgba(245,248,252,${.75 + r() * .25})`; x.beginPath(); x.ellipse(px + (r() - .5) * 10, py - 4 - r() * 6, 6 + r() * 8, 3 + r() * 3, a0 + Math.PI / 2, 0, 7); x.fill(); }
      }
    }
  } else if (kind === 'palm') {
    // one long frond: rachis along x, leaflets hanging both sides
    x.strokeStyle = '#6b6a3a'; x.lineWidth = 5; x.beginPath(); x.moveTo(0, S / 2); x.lineTo(S, S / 2); x.stroke();
    for (let k = 0; k < 60; k++) {
      const f = k / 60, px = f * S, ll = S * .42 * Math.sin(Math.PI * (.08 + f * .92)) + 10;
      for (const sd of [-1, 1]) {
        x.save(); x.translate(px, S / 2); x.rotate(sd * (1.25 + r() * .25) + .35 * sd * f); x.fillStyle = col(); leafPath(x, ll, 7 + r() * 3); x.fill(); x.restore();
      }
    }
  } else if (kind === 'cherry') {
    for (let k = 0; k < 5; k++) { x.strokeStyle = '#4a3428'; x.lineWidth = 3 + r() * 2; x.beginPath(); x.moveTo(S / 2, S); x.quadraticCurveTo(r() * S, S * .6, r() * S, r() * S * .5); x.stroke(); }
    for (let k = 0; k < 380; k++) {   // blossoms: 5 petals each, a few green leaves between
      const px = 40 + r() * (S - 80), py = 40 + r() * (S - 80);
      if (Math.hypot(px - S / 2, py - S / 2) > S * .46) continue;
      if (r() < .15) { x.save(); x.translate(px, py); x.rotate(r() * 6.3); x.fillStyle = hsl(100, 40, 35); leafPath(x, 22, 9); x.fill(); x.restore(); continue; }
      const pr = 6 + r() * 5; x.fillStyle = col();
      for (let p = 0; p < 5; p++) { const a = p / 5 * 6.283 + r(); x.beginPath(); x.ellipse(px + Math.cos(a) * pr * .7, py + Math.sin(a) * pr * .7, pr * .62, pr * .45, a, 0, 7); x.fill(); }
      x.fillStyle = '#c0507a'; x.beginPath(); x.arc(px, py, 2, 0, 7); x.fill();
    }
  } else {
    // broadleaf cluster: twigs from the bottom, leaves along them; darker leaves underneath, light ones on top
    const twigs = [];
    for (let k = 0; k < 9; k++) {
      const a = -Math.PI / 2 + (r() - .5) * 2.1, L = S * (.3 + r() * .25), sx = S / 2 + (r() - .5) * 60, sy = S * .98;
      const ex = sx + Math.cos(a) * L, ey = sy + Math.sin(a) * L;
      x.strokeStyle = '#3e2f22'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(sx, sy); x.lineTo(ex, ey); x.stroke();
      twigs.push([sx, sy, ex, ey]);
    }
    const n = kind === 'bush' ? 260 : 210, big = kind === 'birch' ? .75 : kind === 'round' ? .9 : 1;
    for (let pass = 0; pass < 2; pass++) for (let k = 0; k < n / 2; k++) {
      const tw = twigs[(r() * twigs.length) | 0], f = .25 + r() * .8;
      let px = tw[0] + (tw[2] - tw[0]) * f + (r() - .5) * 70, py = tw[1] + (tw[3] - tw[1]) * f + (r() - .5) * 70;
      if (px < 30 || px > S - 30 || py < 30 || py > S - 20) continue;
      const l = (30 + r() * 22) * big, w = l * (kind === 'oak' ? .5 : .42);
      x.save(); x.translate(px, py); x.rotate((r() - .5) * 3.6 + Math.PI);
      const g = x.createLinearGradient(0, 0, 0, -l); const d = pass ? 6 : -6;
      const base = col(d - 4), tip = col(d + 6); g.addColorStop(0, base); g.addColorStop(1, tip);
      x.fillStyle = g; leafPath(x, l, w); x.fill();
      if (kind === 'oak') { // lobes
        x.fillStyle = tip; for (let lb = 1; lb < 4; lb++) { x.beginPath(); x.ellipse(0, -l * lb / 4.2, w * .55, l * .1, 0, 0, 7); x.fill(); }
      }
      x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = 1; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -l * .9); x.stroke();
      x.restore();
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  texCache.set(kind, t); return t;
}
function birchTex() {
  if (texCache.has('birchbark')) return texCache.get('birchbark');
  const W = 256, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), r = RNG(55);
  x.fillStyle = '#e6e1d6'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 400; i++) { x.fillStyle = `rgba(${150 + r() * 60},${140 + r() * 60},${120 + r() * 60},.25)`; x.fillRect(r() * W, r() * H, 3 + r() * 30, 1 + r() * 2); }
  for (let i = 0; i < 70; i++) { x.fillStyle = `rgba(30,26,22,${.6 + r() * .4})`; const w = 8 + r() * 40; x.beginPath(); x.ellipse(r() * W, r() * H, w, 1.5 + r() * 3.5, 0, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  texCache.set('birchbark', t); return t;
}

// dry late-season corn stalks for the corn maze: a strip of stalks with drooping leaves and a few cobs
export function cornMat() {
  const k = 'corn'; if (matCache.has(k)) return matCache.get(k);
  const W = 512, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), r = RNG(91);
  x.lineCap = 'round';
  for (let i = 0; i < 16; i++) {
    const sx = 10 + i * 31 + (r() - .5) * 14, top = 20 + r() * 60, lean = (r() - .5) * 20;
    const col = `hsl(${40 + r() * 12},${40 + r() * 20}%,${42 + r() * 14}%)`;
    x.strokeStyle = col; x.lineWidth = 6 + r() * 3; x.beginPath(); x.moveTo(sx, H); x.quadraticCurveTo(sx + lean * .3, H / 2, sx + lean, top); x.stroke();
    for (let l = 0; l < 7; l++) {   // long leaves arching out and down
      const y = H - 60 - l * (H - top - 60) / 7, sd = l % 2 ? 1 : -1, L = 60 + r() * 50;
      x.strokeStyle = `hsl(${38 + r() * 18},${35 + r() * 25}%,${38 + r() * 18}%)`; x.lineWidth = 7 + r() * 4;
      x.beginPath(); x.moveTo(sx + lean * (1 - y / H), y); x.quadraticCurveTo(sx + sd * L * .6, y - 30 - r() * 20, sx + sd * L, y + 10 + r() * 30); x.stroke();
    }
    if (r() < .7) { const cy = H * .45 + r() * 80; x.fillStyle = `hsl(${42 + r() * 8},${45}%,${50 + r() * 10}%)`; x.beginPath(); x.ellipse(sx + 7, cy, 6, 22, .25, 0, 7); x.fill(); }
    x.strokeStyle = '#d8c070'; x.lineWidth = 2; for (let t = 0; t < 5; t++) { x.beginPath(); x.moveTo(sx + lean, top); x.lineTo(sx + lean + (r() - .5) * 26, top - 12 - r() * 18); x.stroke(); }  // tassel
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.wrapS = THREE.RepeatWrapping;
  const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: .45, side: THREE.DoubleSide, roughness: .9 });
  swayShader(m, .02);
  matCache.set(k, m); return m;
}

// baled straw: fine, mostly horizontal stalks; world.js projects UVs at 1 m per repeat
export function hayMat() {
  const k = 'hay'; if (matCache.has(k)) return matCache.get(k);
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), r = RNG(17);
  x.fillStyle = '#a88a48'; x.fillRect(0, 0, S, S); x.lineCap = 'round';
  for (let i = 0; i < 5200; i++) {
    const px = r() * S, py = r() * S, L = 20 + r() * 70, a = (r() - .5) * .5 + (r() < .1 ? r() * 3 : 0);
    x.strokeStyle = `hsl(${40 + r() * 10},${45 + r() * 25}%,${45 + r() * 30}%)`; x.lineWidth = 1 + r() * 1.6; x.globalAlpha = .7 + r() * .3;
    for (const ox of [-S, 0, S]) { x.beginPath(); x.moveTo(px + ox, py); x.lineTo(px + ox + Math.cos(a) * L, py + Math.sin(a) * L); x.stroke(); }
  }
  for (const y of [S * .3, S * .7]) { x.globalAlpha = .9; x.strokeStyle = '#6a5a3a'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, y); x.lineTo(S, y + 3); x.stroke(); }  // twine
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 1, normalMap: ptex('forest_leaves_02', 'nor'), normalScale: new THREE.Vector2(.6, .6) });
  m.userData.tile = 1.1;
  matCache.set(k, m); return m;
}
export function pumpkinGeo() {
  const g = new THREE.SphereGeometry(1, 28, 16), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
    const rib = 1 - .09 * Math.pow(Math.abs(Math.sin(a * 5)), .6);
    const dip = 1 - .35 * Math.pow(Math.max(0, Math.abs(y) - .55) / .45, 2);   // dimples top and bottom
    p.setXYZ(i, x * rib, y * .78 * dip, z * rib);
  }
  g.computeVertexNormals(); return g;
}

// ------------------------------------------------------------------ materials
const matCache = new Map();
function swayShader(m, amp, keepNormal = false) {
  m.onBeforeCompile = sh => {
    sh.uniforms.uWind = wind;
    // leaf cards: both faces use the bent (outward) normal, so a canopy shades like one soft volume
    if (keepNormal) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);');
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec4 ip = vec4(0.0);
  #ifdef USE_INSTANCING
  ip = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  #endif
  float ph = ip.x * .21 + ip.z * .17;
  float h = max(0.0, transformed.y);
  float s = sin(uWind * 1.3 + ph) * .6 + sin(uWind * 2.9 + ph * 1.7 + transformed.x) * .4;
  transformed.x += s * ${amp.toFixed(4)} * h;
  transformed.z += cos(uWind * 1.1 + ph * 1.3) * ${(amp * .6).toFixed(4)} * h;
  transformed.y += sin(uWind * 4.0 + position.x * 3.0 + position.z * 2.0) * .015 * h * .2;
}`);
  };
  m.customProgramCacheKey = () => 'sway' + amp + keepNormal;
}
export function leafMat(kind) {
  const k = 'leaf' + kind; if (matCache.has(k)) return matCache.get(k);
  const m = new THREE.MeshStandardMaterial({ map: leafTex(kind), alphaTest: .45, side: THREE.DoubleSide, roughness: .78, metalness: 0, envMapIntensity: .6 });
  // a touch of light through the leaves
  m.emissive = new THREE.Color(kind === 'cherry' ? 0x3a1a26 : kind === 'autumn' ? 0x2a1606 : 0x0c1606);
  swayShader(m, kind === 'palm' ? .02 : .012, true);
  matCache.set(k, m); return m;
}
export function barkMat(kind) {
  const k = 'bark' + kind; if (matCache.has(k)) return matCache.get(k);
  let m;
  if (kind === 'birch') m = new THREE.MeshStandardMaterial({ map: birchTex(), roughness: .85 });
  else {
    const name = kind === 'pine' || kind === 'snowpine' ? 'pine_bark' : kind === 'palm' ? 'palm_tree_bark' : kind === 'cherry' ? 'sakura_bark' : 'bark_brown_02';
    m = new THREE.MeshStandardMaterial({ map: ptex(name, 'diff'), normalMap: ptex(name, 'nor'), roughnessMap: ptex(name, 'arm'), aoMap: kind === 'palm' ? null : ptex(name, 'arm'), roughness: 1, color: kind === 'dead' ? 0x9a9088 : kind === 'palm' ? 0xc8b8a0 : 0xffffff });
  }
  swayShader(m, .003);
  matCache.set(k, m); return m;
}

// ------------------------------------------------------------------ geometry builders
const _v = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion();
// a tapered tube along a list of points
function tube(pts, r0, r1, seg = 7, uScale = 1, vTile = 1.2) {
  const pos = [], nor = [], uv = [], idx = [];
  let vAcc = 0;
  const N = pts.length;
  let prevSide = new THREE.Vector3(1, 0, 0);
  for (let i = 0; i < N; i++) {
    const p = pts[i], dir = (i < N - 1 ? _v.subVectors(pts[i + 1], p) : _v.subVectors(p, pts[i - 1])).clone().normalize();
    let side = prevSide.clone().sub(dir.clone().multiplyScalar(prevSide.dot(dir)));
    if (side.lengthSq() < 1e-4) side = new THREE.Vector3(0, 0, 1).cross(dir); side.normalize(); prevSide = side;
    const up = new THREE.Vector3().crossVectors(dir, side).normalize();
    const r = r0 + (r1 - r0) * (i / (N - 1));
    if (i > 0) vAcc += p.distanceTo(pts[i - 1]);
    for (let k = 0; k <= seg; k++) {
      const a = k / seg * Math.PI * 2, cx = Math.cos(a), sy = Math.sin(a);
      const n = side.clone().multiplyScalar(cx).addScaledVector(up, sy);
      pos.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r); nor.push(n.x, n.y, n.z);
      uv.push(k / seg * uScale, vAcc / vTile);
    }
  }
  for (let i = 0; i < N - 1; i++) for (let k = 0; k < seg; k++) {
    const a = i * (seg + 1) + k, b = a + seg + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}
// one leaf card: quad centred at c, facing roughly `face`, size s; normals bent towards `out` (away from crown centre)
function card(c, face, upHint, s, out, bend = .75, aspect = 1, anchorBottom = true) {
  const n = face.clone().normalize();
  let right = new THREE.Vector3().crossVectors(upHint, n); if (right.lengthSq() < 1e-4) right.set(1, 0, 0); right.normalize();
  const up = new THREE.Vector3().crossVectors(n, right).normalize();
  const hw = s * .5 * aspect, h = s;
  const y0 = anchorBottom ? 0 : -h / 2, y1 = y0 + h;
  const P = [[-hw, y0], [hw, y0], [hw, y1], [-hw, y1]].map(([a, b]) => c.clone().addScaledVector(right, a).addScaledVector(up, b));
  const nn = n.clone().lerp(out.clone().normalize(), bend).normalize();
  const pos = [], nor = [], uv = [[0, 0], [1, 0], [1, 1], [0, 1]].flat();
  for (const p of P) { pos.push(p.x, p.y, p.z); nor.push(nn.x, nn.y, nn.z); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

// ------------------------------------------------------------------ tree templates (unit: metres, base at origin)
function broadleaf(kind, seed) {
  const r = RNG(seed), bark = [], leaves = [];
  const H = kind === 'birch' ? 6.5 + r() * 2 : kind === 'round' ? 4 + r() : 5 + r() * 2.2;
  const R0 = kind === 'birch' ? .17 : .3 + r() * .08;
  const crownC = new THREE.Vector3(0, H + 1.6, 0);
  const cardS = kind === 'cherry' ? 1.9 : kind === 'birch' ? 1.5 : 2.1;
  // trunk: a slightly wandering line
  const tp = []; let p = new THREE.Vector3(), lean = new THREE.Vector3((r() - .5) * .3, 1, (r() - .5) * .3).normalize();
  for (let i = 0; i <= 5; i++) { tp.push(p.clone()); p.addScaledVector(lean, H / 5); lean.x += (r() - .5) * .15; lean.z += (r() - .5) * .15; lean.normalize(); }
  // root flare
  bark.push(tube([new THREE.Vector3(0, -.3, 0), new THREE.Vector3(0, .5, 0)], R0 * 1.6, R0, 8, 1, 1.2));
  bark.push(tube(tp, R0, R0 * .45, 8, 1, 1.2));
  const branch = (start, dir, len, rad, depth) => {
    const pts = [start.clone()]; let q = start.clone(), d = dir.clone();
    for (let i = 0; i < 3; i++) { d.y += .08; d.x += (r() - .5) * .25; d.z += (r() - .5) * .25; d.normalize(); q = q.clone().addScaledVector(d, len / 3); pts.push(q); }
    bark.push(tube(pts, rad, rad * .55, depth > 1 ? 4 : 6, 1, 1.2));
    if (depth >= 2 || len < .9) {
      const nCards = depth >= 2 ? 6 + ((r() * 4) | 0) : 6;
      for (let k = 0; k < nCards; k++) {
        const f = .35 + r() * .65, at = pts[0].clone().lerp(q, f).add(new THREE.Vector3((r() - .5) * .5, (r() - .3) * .5, (r() - .5) * .5));
        const out = at.clone().sub(crownC);
        const face = new THREE.Vector3(r() - .5, (r() - .5) * .6, r() - .5);
        const upH = out.clone().normalize().add(new THREE.Vector3(0, .6, 0)).normalize();
        leaves.push(card(at, face, upH, cardS * (.75 + r() * .5), out.add(new THREE.Vector3(0, 1.2, 0)), .8, 1, false));
      }
      return;
    }
    const kids = 2 + ((r() * 2.2) | 0);
    for (let k = 0; k < kids; k++) {
      const a = r() * Math.PI * 2, spread = .5 + r() * .5;
      const nd = d.clone().add(new THREE.Vector3(Math.cos(a) * spread, (r() - .2) * .4, Math.sin(a) * spread)).normalize();
      branch(pts[1 + ((r() * 2.99) | 0)], nd, len * (.6 + r() * .15), rad * .55, depth + 1);
    }
  };
  const nMain = kind === 'birch' ? 6 : 5 + ((r() * 2) | 0);
  for (let i = 0; i < nMain; i++) {
    const f = (kind === 'birch' ? .45 : .55) + (i / nMain) * .42, at = tp[0].clone().lerp(tp[5], f);
    const a = i * 2.4 + r(), d = new THREE.Vector3(Math.cos(a), kind === 'birch' ? .9 : .55 + r() * .5, Math.sin(a)).normalize();
    branch(at, d, (kind === 'birch' ? 1.8 : 2.6) * (1.1 - f * .4) * (kind === 'round' ? .8 : 1), R0 * .55, 0);
  }
  // fill the top of the crown
  for (let k = 0; k < 34; k++) {
    const at = crownC.clone().add(new THREE.Vector3((r() - .5) * 4.2, (r() - .3) * 2.4, (r() - .5) * 4.2));
    const out = at.clone().sub(crownC).add(new THREE.Vector3(0, 1.4, 0));
    leaves.push(card(at, new THREE.Vector3(r() - .5, r() * .5, r() - .5), new THREE.Vector3(0, 1, 0), cardS * (.8 + r() * .5), out, .85, 1, false));
  }
  return { bark: mergeGeometries(bark), leaves: mergeGeometries(leaves), h: H };
}
function conifer(kind, seed) {
  const r = RNG(seed), bark = [], leaves = [];
  const H = 9 + r() * 5, R0 = .26 + r() * .06;
  bark.push(tube([new THREE.Vector3(0, -.3, 0), new THREE.Vector3(0, .4, 0)], R0 * 1.5, R0, 8, 1, 1.2));
  bark.push(tube([new THREE.Vector3(0, 0, 0), new THREE.Vector3((r() - .5) * .2, H * .5, (r() - .5) * .2), new THREE.Vector3(0, H, 0)], R0, .03, 7, 1, 1.4));
  const start = H * (.18 + r() * .08);
  for (let y = start; y < H - .3; y += .42 + r() * .18) {
    const f = (y - start) / (H - start), L = (1 - f) * 3.2 + .45, n = 5 + ((r() * 3) | 0);
    for (let k = 0; k < n; k++) {
      const a = k / n * 6.283 + r() * .8 + y, d = new THREE.Vector3(Math.cos(a), -.15 - r() * .15 + f * .3, Math.sin(a)).normalize();
      const s = new THREE.Vector3(0, y, 0), e = s.clone().addScaledVector(d, L);
      bark.push(tube([s, s.clone().lerp(e, .5).add(new THREE.Vector3(0, .05, 0)), e], .045 * (1 - f * .5) + .01, .012, 3, .3, 1));
      // needle cards lying along the branch, tilted slightly up
      const segs = Math.max(1, Math.round(L / .9));
      for (let j = 0; j < segs; j++) {
        const at = s.clone().lerp(e, (j + .2) / segs);
        const horiz = new THREE.Vector3(d.x, 0, d.z).normalize();
        const face = new THREE.Vector3(0, 1, 0).addScaledVector(horiz, -.25 + (r() - .5) * .4).normalize();
        leaves.push(card(at, face, d, Math.min(1.6, L / segs + .7), new THREE.Vector3(d.x, .9, d.z), .55, 1.1, true));
        if (r() < .55) leaves.push(card(at.clone().add(new THREE.Vector3(0, .05, 0)), new THREE.Vector3(-d.z, 0, d.x), d, Math.min(1.3, L / segs + .4), new THREE.Vector3(d.x, .6, d.z), .7, 1, true));
      }
    }
  }
  // top tuft
  for (let k = 0; k < 4; k++) leaves.push(card(new THREE.Vector3(0, H - .9, 0), new THREE.Vector3(Math.cos(k * 1.6), 0, Math.sin(k * 1.6)), new THREE.Vector3(0, 1, 0), 1.3, new THREE.Vector3(Math.cos(k * 1.6), 1, Math.sin(k * 1.6)), .6, .7, true));
  return { bark: mergeGeometries(bark), leaves: mergeGeometries(leaves), h: H };
}
function palm(seed) {
  const r = RNG(seed), bark = [], leaves = [];
  const H = 7 + r() * 3, la = r() * 6.28, lean = .25 + r() * .35;
  const pts = []; for (let i = 0; i <= 8; i++) { const f = i / 8; pts.push(new THREE.Vector3(Math.cos(la) * lean * H * f * f * .5, H * f, Math.sin(la) * lean * H * f * f * .5)); }
  bark.push(tube(pts, .24, .17, 9, 1, .9));
  const top = pts[8];
  const n = 14 + ((r() * 4) | 0);
  for (let i = 0; i < n; i++) {
    const a = i / n * 6.283 + r() * .3, L = 3.4 + r() * 1.4, droop = .25 + r() * .6;
    const seg = 7, pos = [], nor = [], uv = [], idx = [];
    const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), side = new THREE.Vector3(-dir.z, 0, dir.x);
    for (let k = 0; k <= seg; k++) {
      const f = k / seg, along = dir.clone().multiplyScalar(L * f).add(new THREE.Vector3(0, .6 * f - droop * f * f * L * .45 + .2, 0));
      const c = top.clone().add(along), w = 1.35 * Math.sin(Math.PI * Math.min(1, .15 + f)) + .12;
      const tilt = new THREE.Vector3(0, -.25 * f, 0);
      for (const sd of [-1, 0, 1]) { const p = c.clone().addScaledVector(side, sd * w).add(tilt).add(new THREE.Vector3(0, -Math.abs(sd) * w * .55, 0)); pos.push(p.x, p.y, p.z); nor.push(dir.x * .3 + side.x * sd * .4, 1, dir.z * .3 + side.z * sd * .4); uv.push(f, (sd + 1) / 2); }
      if (k < seg) { const b = k * 3; idx.push(b, b + 1, b + 4, b, b + 4, b + 3, b + 1, b + 2, b + 5, b + 1, b + 5, b + 4); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    leaves.push(g);
  }
  // coconuts
  for (let i = 0; i < 4; i++) { const s = new THREE.SphereGeometry(.17, 8, 6); s.translate(top.x + (r() - .5) * .5, top.y - .35, top.z + (r() - .5) * .5); bark.push(s); }
  return { bark: mergeGeometries(bark), leaves: mergeGeometries(leaves), h: H, top };
}
function deadTree(seed) {
  const r = RNG(seed), bark = [];
  const H = 5 + r() * 3;
  bark.push(tube([new THREE.Vector3(0, -.3, 0), new THREE.Vector3((r() - .5) * .3, H * .5, (r() - .5) * .3), new THREE.Vector3((r() - .5) * .6, H, (r() - .5) * .6)], .28, .06, 7, 1, 1.2));
  const br = (s, d, L, rad, dep) => {
    const e = s.clone().addScaledVector(d, L), m = s.clone().lerp(e, .5).add(new THREE.Vector3((r() - .5) * .3, (r() - .5) * .3, (r() - .5) * .3));
    bark.push(tube([s, m, e], rad, rad * .4, 4, .5, 1));
    if (dep < 2) for (let k = 0; k < 2; k++) { const a = r() * 6.28; br(m.clone().lerp(e, r()), d.clone().add(new THREE.Vector3(Math.cos(a) * .7, .3, Math.sin(a) * .7)).normalize(), L * .55, rad * .5, dep + 1); }
  };
  for (let i = 0; i < 5; i++) { const a = r() * 6.28, y = H * (.4 + r() * .5); br(new THREE.Vector3(0, y, 0), new THREE.Vector3(Math.cos(a), .5 + r() * .4, Math.sin(a)).normalize(), 2 + r() * 1.5, .1, 0); }
  return { bark: mergeGeometries(bark), leaves: null, h: H };
}
function bushT(kind, seed) {
  const r = RNG(seed), leaves = [], bark = [];
  const c = new THREE.Vector3(0, .55, 0);
  for (let k = 0; k < 4; k++) { const a = r() * 6.28; bark.push(tube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(Math.cos(a) * .4, .7, Math.sin(a) * .4)], .03, .015, 3, .3, 1)); }
  for (let k = 0; k < 26; k++) {
    const dir = new THREE.Vector3(r() - .5, r() * .8, r() - .5).normalize(), at = c.clone().addScaledVector(dir, .3 + r() * .45);
    leaves.push(card(at, new THREE.Vector3(r() - .5, r() * .4, r() - .5), new THREE.Vector3(0, 1, 0), .8 + r() * .4, at.clone().sub(new THREE.Vector3(0, .1, 0)), .85, 1, false));
  }
  return { bark: mergeGeometries(bark), leaves: mergeGeometries(leaves), h: 1.2 };
}

const tplCache = new Map();
export function templates(kind) {
  if (tplCache.has(kind)) return tplCache.get(kind);
  const list = [];
  for (let i = 0; i < (kind === 'bush' ? 3 : 4); i++) {
    const seed = 1000 + i * 37 + kind.length * 101;
    list.push(kind === 'pine' || kind === 'snowpine' ? conifer(kind, seed) : kind === 'palm' ? palm(seed) : kind === 'dead' ? deadTree(seed) : kind === 'bush' ? bushT(kind, seed) : broadleaf(kind, seed));
  }
  tplCache.set(kind, list); return list;
}

// ------------------------------------------------------------------ a forest: collects placements, then builds instanced meshes
export class Forest {
  constructor() { this.items = new Map(); }   // key kind|tpl -> [{x,y,z,s,ry,leafKind}]
  add(kind, x, y, z, s, ry, rnd, leafKind = kind) {
    const T = templates(kind), t = (rnd() * T.length) | 0, key = kind + '|' + t + '|' + leafKind;
    if (!this.items.has(key)) this.items.set(key, { kind, t, leafKind, list: [] });
    this.items.get(key).list.push({ x, y, z, s, ry });
    return T[t];
  }
  build(group) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    for (const { kind, t, leafKind, list } of this.items.values()) {
      const tpl = templates(kind)[t];
      const parts = [[tpl.bark, barkMat(kind === 'bush' ? 'oak' : kind)]];
      if (tpl.leaves) parts.push([tpl.leaves, leafMat(leafKind)]);
      for (const [geo, mat] of parts) {
        if (!geo) continue;
        const im = new THREE.InstancedMesh(geo, mat, list.length);
        im.castShadow = true; im.receiveShadow = true;
        const col = new THREE.Color();
        list.forEach((it, i) => {
          e.set(0, it.ry, 0); q.setFromEuler(e); sc.setScalar(it.s); p.set(it.x, it.y, it.z);
          m.compose(p, q, sc); im.setMatrixAt(i, m);
          col.setScalar(.85 + ((it.x * 13.1 + it.z * 7.7) % 1 + 1) % 1 * .3); im.setColorAt(i, col);
        });
        im.computeBoundingSphere();
        group.add(im);
      }
    }
  }
}

// ------------------------------------------------------------------ grass: instanced blade clumps in 16 m chunks near the camera
export class Grass {
  constructor(world, color, density = 1.6, ok = null) {
    this.chunks = [];
    const S = 16, half = world.constructor.HALF ?? 80;
    // clump geometry: 9 curved blades
    const pos = [], col = [], idx = [], r = RNG(4);
    for (let b = 0; b < 14; b++) {
      const a = r() * 6.28, ox = (r() - .5) * .4, oz = (r() - .5) * .4, h = .16 + r() * .26, w = .012 + r() * .012, bend = (r() - .2) * .18;
      const dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx;
      const base = pos.length / 3;
      const segs = 4;
      for (let k = 0; k <= segs; k++) {
        const f = k / segs, ww = w * (1 - f * .85), y = h * f, off = bend * f * f;
        const yel = r() < .25 ? .12 : 0; for (const sd of [-1, 1]) { pos.push(ox + sx * ww * sd + dx * off, y, oz + sz * ww * sd + dz * off); const sh = .3 + f * .7; col.push(sh * (1 + yel * f), sh * (1 + yel * .6 * f), sh * (1 - yel * f)); }
      }
      for (let k = 0; k < segs; k++) { const i = base + k * 2; idx.push(i, i + 1, i + 3, i, i + 3, i + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    // normals point up: blades light like the ground they grow from, no dark flicker
    const nor = new Float32Array(pos.length); for (let i = 1; i < nor.length; i += 3) nor[i] = 1; g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    const m = new THREE.MeshStandardMaterial({ color, vertexColors: true, roughness: .9, side: THREE.DoubleSide });
    m.onBeforeCompile = sh => {
      sh.uniforms.uWind = wind; sh.uniforms.uCam = this.camU;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind; uniform vec3 uCam;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec4 ip = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float d = distance(ip.xz, uCam.xz);
  float fade = 1.0 - smoothstep(30.0, 44.0, d);
  transformed *= fade;
  float h = transformed.y;
  float ph = ip.x * .35 + ip.z * .23;
  transformed.x += (sin(uWind * 1.8 + ph) * .7 + sin(uWind * 3.7 + ph * 2.1) * .3) * .12 * h * h * 4.0;
  transformed.z += cos(uWind * 1.5 + ph * 1.3) * .08 * h * h * 4.0;
}`);
    };
    m.customProgramCacheKey = () => 'grass';
    m.userData.noAO = true;
    this.mat = m; this.camU = { value: new THREE.Vector3() };
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), SC = new THREE.Vector3(), P = new THREE.Vector3(), C = new THREE.Color();
    const rr = RNG(world.seed * 31 + 7);
    for (let cx = -half; cx < half; cx += S) for (let cz = -half; cz < half; cz += S) {
      const want = Math.round(S * S * density), mats = [];
      for (let i = 0; i < want * 1.3 && mats.length < want; i++) {
        const x = cx + rr() * S, z = cz + rr() * S;
        const y = world.ground(x, z);
        if (ok && !ok(x, z, y)) continue;
        if (world.def.water != null && y < world.def.water + .15) continue;
        let bad = false; world.queryBoxes(x - .25, z - .25, x + .25, z + .25, b => { if (b.min.y < y + .3 && b.max.y > y - .1) bad = true; }); if (bad) continue;
        if (world.baseSpots.some(b => Math.abs(x - b.x) < 11.5 && Math.abs(z - b.z) < 11.5)) continue;
        E.set((rr() - .5) * .2, rr() * 6.28, (rr() - .5) * .2); Q.setFromEuler(E); SC.setScalar(.7 + rr() * .7); P.set(x, y - .02, z);
        M.compose(P, Q, SC); mats.push(M.clone());
      }
      if (!mats.length) continue;
      const im = new THREE.InstancedMesh(g, m, mats.length);
      mats.forEach((mm, i) => { im.setMatrixAt(i, mm); C.setHSL(0, 0, .8 + rr() * .35); C.r *= .92 + rr() * .16; im.setColorAt(i, C); });
      im.receiveShadow = true; im.castShadow = false; im.frustumCulled = true; im.computeBoundingSphere();
      world.group.add(im);
      this.chunks.push({ im, x: cx + S / 2, z: cz + S / 2 });
    }
  }
  update(cam) {
    this.camU.value.copy(cam);
    for (const c of this.chunks) c.im.visible = Math.hypot(c.x - cam.x, c.z - cam.z) < 56;
  }
}
