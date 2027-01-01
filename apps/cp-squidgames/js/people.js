// People: every player is one skinned mesh (3 materials: tracksuit, skin, hair) built from code, with a
// procedural pose system. Bodies vary in height, build, muscle, sex, age, skin tone, hair and face.
import * as THREE from '../three/three.module.js';
import { mergeGeometries } from '../three/addons/utils/BufferGeometryUtils.js';

export const SKIN = ['#f6d7c3', '#eac0a2', '#e0ac85', '#c68b62', '#a8704a', '#8d5a3b', '#6b4029', '#4e2d1d', '#f1c9a5', '#d9a17a'];
const HAIRC = ['#141010', '#1d1612', '#2c1d14', '#3d2a1c', '#5a3b22', '#7a5233', '#a77b4d', '#c9a26b', '#8b8682', '#c4c0bb', '#e6e2dc', '#6e2a18'];
const EYEC = ['#3a2416', '#4a2f1d', '#2b1a10', '#5b4a2e', '#3f5b6b', '#4e6b44', '#2f3b52'];
export const TEAL = '#1f7a72';
const GEO_CACHE = new Map();

let rng = Math.random;
const R = (a, b) => a + (b - a) * rng();
const pick = a => a[Math.floor(rng() * a.length)];

/** A random look. seed makes the same number always look the same. */
export function randomLook(seed, over = {}) {
  let s = (seed * 2654435761) >>> 0 || 1;
  rng = () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  for (let i = 0; i < 4; i++) rng();
  const fem = rng() < 0.42;
  const age = Math.pow(rng(), 1.6);              // most people young-ish, some old
  const L = {
    fem, age,
    h: fem ? R(1.5, 1.78) : R(1.6, 1.96),
    build: Math.pow(rng(), 1.4),                    // 0 skinny .. 1 heavy
    muscle: Math.pow(rng(), 2),                     // 0 .. 1 bodybuilder
    skin: pick(SKIN),
    hairC: age > 0.75 ? pick(HAIRC.slice(8, 11)) : age > 0.55 && rng() < 0.5 ? pick(HAIRC.slice(7, 10)) : pick(HAIRC.slice(0, 8).concat(rng() < 0.08 ? ['#6e2a18'] : [])),
    eye: pick(EYEC),
    glasses: rng() < 0.16,
    beard: !fem && rng() < 0.28 ? pick(['stubble', 'stubble', 'mustache', 'full', 'goatee']) : null,
    hair: fem ? pick(['long', 'long', 'bob', 'ponytail', 'bun', 'short', 'curly', 'afro']) : pick(['short', 'short', 'buzz', 'buzz', 'side', 'curly', 'afro', 'bald', 'long']),
    headS: R(0.94, 1.06),
    num: seed,
  };
  if (L.age > 0.8 && !fem && rng() < 0.5) L.hair = 'bald';
  Object.assign(L, over);
  rng = Math.random;
  return L;
}

/** strength used by tug of war etc: mass + muscle, minus age */
export function strengthOf(L) {
  const mass = massOf(L);
  return mass * (0.75 + 0.6 * L.muscle) * (1 - 0.45 * Math.max(0, L.age - 0.55)) * (L.fem ? 0.86 : 1);
}
export function massOf(L) { return Math.round(22 * L.h * L.h * (0.85 + 0.75 * L.build + 0.25 * L.muscle)); }
export function buildName(L) {
  if (L.muscle > 0.6) return 'muscular';
  if (L.build > 0.72) return 'heavy';
  if (L.build < 0.18) return 'skinny';
  if (L.age > 0.78) return 'elderly';
  return L.h > 1.82 ? 'tall' : L.h < 1.6 ? 'short' : 'average';
}

// ---------- textures ----------
let fabricN = null;
function fabricNormal() {
  if (fabricN) return fabricN;
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d');
  const h = new Float32Array(N * N);
  // soft vertical folds + knit grain
  const waves = Array.from({ length: 14 }, () => [Math.random() * 6.28, 1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 3), Math.random()]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v = 0; for (const [ph, fx, fy, a] of waves) v += a * Math.sin((x * fx + y * fy * 0.3) / N * 6.283 + ph + Math.sin(y / N * 6.283 * fy) * 0.8);
    h[y * N + x] = v * 0.5 + (x % 3 === 0 ? 0.25 : 0) + Math.random() * 0.15;
  }
  const im = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = h[y * N + (x + 1) % N] - h[y * N + (x - 1 + N) % N], dy = h[((y + 1) % N) * N + x] - h[((y - 1 + N) % N) * N + x];
    const l = Math.hypot(dx, dy, 2.5), i = (y * N + x) * 4;
    im.data[i] = (-dx / l * 0.5 + 0.5) * 255; im.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255; im.data[i + 2] = (2.5 / l * 0.5 + 0.5) * 255; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  fabricN = new THREE.CanvasTexture(cv); fabricN.userData.keep = true; fabricN.wrapS = fabricN.wrapT = THREE.RepeatWrapping; fabricN.repeat.set(3, 3);
  return fabricN;
}
// speckle overlays are made once and stamped onto every texture (456 people would be slow otherwise)
const overlays = {};
function overlay(w, h, amt, n, rib) {
  const key = [w, h, amt, n, rib].join();
  if (overlays[key]) return overlays[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  for (let i = 0; i < n; i++) {
    const v = Math.random() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${Math.random() * amt})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  if (rib) { g.fillStyle = 'rgba(0,0,0,.06)'; for (let x = 0; x < w; x += 3) g.fillRect(x, 0, 1, h); }
  return overlays[key] = c;
}
function noiseFill(g, x, y, w, h, base, ov) { g.fillStyle = base; g.fillRect(x, y, w, h); g.drawImage(ov, x, y, w, h); }
function shade(hex, f) {
  const c = new THREE.Color(hex); if (f > 0) c.lerp(new THREE.Color(1, 1, 1), f); else c.multiplyScalar(1 + f);
  return '#' + c.getHexString();
}
function clothesTexture(L, opts) {
  const S = opts.low ? 0.5 : 1;
  const cv = document.createElement('canvas'); cv.width = 512 * S; cv.height = 512 * S;
  const g = cv.getContext('2d'); g.scale(S, S);
  const base = opts.suit || TEAL;
  // torso region: top half. u=0 front centre, u=.5 back centre. canvas y 0 = top of torso (neck)
  noiseFill(g, 0, 0, 512, 256, base, overlay(512, 256, 0.07, 9000, true));
  // limb region: bottom-left quarter (u 0..0.5, v 0..0.5), stripe down the outside
  noiseFill(g, 0, 256, 256, 256, base, overlay(256, 256, 0.07, 4000, true));
  if (!opts.plain) {
    // zip + collar at the front (wraps at u=0/1)
    g.fillStyle = shade(base, -0.35); g.fillRect(0, 0, 3, 150); g.fillRect(509, 0, 3, 150);
    g.fillStyle = '#e8e8e2'; g.fillRect(0, 0, 512, 7);           // white collar trim
    // side stripes (u = .25 and .75)
    g.fillStyle = '#f2f2ec'; g.fillRect(124, 0, 8, 256); g.fillRect(380, 0, 8, 256);
    // waistband shading (pants start)
    g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(0, 168, 512, 4);
    g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(0, 172, 512, 3);
    // number patch, front left chest (u≈.07) and big on the back (u=.5)
    const num = String(L.num).padStart(3, '0');
    g.fillStyle = '#f4f4ef'; g.fillRect(22, 46, 52, 30);
    g.fillStyle = '#151515'; g.font = 'bold 25px Helvetica, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(num, 48, 62);
    g.fillStyle = '#f4f4ef'; g.fillRect(206, 44, 100, 60);
    g.fillStyle = '#151515'; g.font = 'bold 50px Helvetica, Arial'; g.fillText(num, 256, 76);
  }
  if (!opts.plain) { g.fillStyle = '#f2f2ec'; g.fillRect(61, 256, 7, 256); }
  // white (shoes, gloves) region
  g.fillStyle = '#ffffff'; g.fillRect(256, 256, 256, 256);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function faceTexture(L, low) {
  const W = 512, H = 256, S = low ? 0.5 : 1;
  const cv = document.createElement('canvas'); cv.width = W * S; cv.height = H * S;
  const g = cv.getContext('2d'); g.scale(S, S);
  noiseFill(g, 0, 0, W, H, L.skin, overlay(W, H, 0.05, 6000));
  const cx = W * 0.25, ey = H * 0.5;      // face centre (u=.25 faces +z); eye line on the equator
  // features are drawn at a small scale and stretched to wrap the front of the head
  g.save(); g.translate(cx, ey); g.scale(1.65, 1.3); g.translate(-cx, -ey);
  const sk = new THREE.Color(L.skin);
  const dark = shade(L.skin, -0.28), darker = shade(L.skin, -0.45);
  // soft shading: eye sockets, nose bridge, cheeks
  const rad = (x, y, r, c) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  rad(cx - 22, ey, 20, 'rgba(60,30,20,.22)'); rad(cx + 22, ey, 20, 'rgba(60,30,20,.22)');
  rad(cx - 30, ey + 30, 22, L.fem ? 'rgba(220,90,90,.18)' : 'rgba(200,90,80,.08)');
  rad(cx + 30, ey + 30, 22, L.fem ? 'rgba(220,90,90,.18)' : 'rgba(200,90,80,.08)');
  // eyes
  for (const s of [-1, 1]) {
    const x = cx + s * 21, y = ey + 2;
    g.fillStyle = '#f3efe8'; g.beginPath(); g.ellipse(x, y, 9.5, 4.6, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = L.eye; g.beginPath(); g.arc(x, y, 4.3, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#0b0705'; g.beginPath(); g.arc(x, y, 2, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(x + 1, y - 2.5, 1.6, 1.6);
    // upper lid + crease
    g.strokeStyle = L.fem ? '#120c0a' : darker; g.lineWidth = L.fem ? 2.2 : 1.6;
    g.beginPath(); g.ellipse(x, y + 1, 10, 5.6, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
    g.strokeStyle = 'rgba(60,30,20,.35)'; g.lineWidth = 1;
    g.beginPath(); g.ellipse(x, y - 1, 10, 7, 0, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    if (L.age > 0.6) { g.strokeStyle = 'rgba(60,30,20,.3)'; g.beginPath(); g.moveTo(x + s * 11, y); g.lineTo(x + s * 16, y + 3); g.moveTo(x + s * 11, y - 2); g.lineTo(x + s * 16, y - 4); g.stroke(); }
    // brow
    g.strokeStyle = L.hair === 'bald' && L.age > 0.7 ? '#9a948c' : L.hairC; g.lineWidth = L.fem ? 2.4 : 3.6; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x - s * 9, y - 10); g.quadraticCurveTo(x, y - 15, x + s * 11, y - 10); g.stroke();
  }
  // nose shading + nostrils
  g.strokeStyle = 'rgba(70,35,25,.28)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(cx - 5, ey + 4); g.quadraticCurveTo(cx - 7, ey + 18, cx - 8, ey + 24); g.stroke();
  g.fillStyle = 'rgba(40,20,15,.5)'; g.beginPath(); g.ellipse(cx - 5, ey + 27, 2.6, 1.6, 0, 0, 7); g.ellipse(cx + 5, ey + 27, 2.6, 1.6, 0, 0, 7); g.fill();
  // mouth
  const lip = L.fem ? '#b5525a' : shade('#a65a50', (sk.r - 0.6) * 0.5);
  g.fillStyle = lip; g.beginPath(); g.moveTo(cx - 13, ey + 41); g.quadraticCurveTo(cx, ey + 36, cx + 13, ey + 41); g.quadraticCurveTo(cx, ey + 47, cx - 13, ey + 41); g.fill();
  g.strokeStyle = 'rgba(40,15,12,.6)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(cx - 13, ey + 41); g.quadraticCurveTo(cx, ey + 42, cx + 13, ey + 41); g.stroke();
  if (L.age > 0.55) { g.strokeStyle = 'rgba(70,35,25,.25)'; g.lineWidth = 1.4; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx + s * 12, ey + 22); g.quadraticCurveTo(cx + s * 20, ey + 34, cx + s * 17, ey + 46); g.stroke(); } g.beginPath(); g.moveTo(cx - 15, ey - 26); g.lineTo(cx + 15, ey - 26); g.moveTo(cx - 12, ey - 31); g.lineTo(cx + 12, ey - 31); g.stroke(); }
  // beard
  if (L.beard) {
    const bc = L.hairC;
    if (L.beard === 'stubble' || L.beard === 'full') {
      for (let i = 0; i < (L.beard === 'full' ? 900 : 500); i++) {
        const a = Math.random() * Math.PI, r = 30 + Math.random() * 22;
        const x = cx + Math.cos(a) * r * 1.25, y = ey + 22 + Math.sin(a) * r * 0.95;
        if (y < ey + 30 && Math.abs(x - cx) < 20) continue;
        g.fillStyle = bc; g.globalAlpha = L.beard === 'full' ? 0.7 : 0.3; g.fillRect(x, y, 2, 2);
      }
      g.globalAlpha = 1;
    }
    if (L.beard === 'mustache' || L.beard === 'full' || L.beard === 'goatee') { g.fillStyle = bc; g.beginPath(); g.ellipse(cx, ey + 34, 15, 4, 0, 0, Math.PI * 2); g.fill(); }
    if (L.beard === 'goatee' || L.beard === 'full') { g.fillStyle = bc; g.beginPath(); g.ellipse(cx, ey + 54, 10, 8, 0, 0, Math.PI * 2); g.fill(); }
  }
  if (L.glasses) {
    g.strokeStyle = '#1a1a1a'; g.lineWidth = 2.6;
    for (const s of [-1, 1]) { g.beginPath(); g.roundRect(cx + s * 21 - 13, ey - 6, 26, 17, 5); g.stroke(); }
    g.beginPath(); g.moveTo(cx - 8, ey); g.lineTo(cx + 8, ey); g.stroke();
    g.beginPath(); g.moveTo(cx - 34, ey - 1); g.lineTo(cx - 64, ey - 3); g.moveTo(cx + 34, ey - 1); g.lineTo(cx + 64, ey - 3); g.stroke();
  }
  g.restore();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// ---------- geometry helpers ----------
const B = { root: 0, hips: 1, spine: 2, chest: 3, neck: 4, head: 5, shL: 6, elL: 7, haL: 8, shR: 9, elR: 10, haR: 11, hipL: 12, knL: 13, ftL: 14, hipR: 15, knR: 16, ftR: 17 };
export const BONES = B;

function prep(geo, color, uvFn, weightFn) {
  geo = geo.index ? geo : geo;
  const n = geo.attributes.position.count;
  const col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const c = new THREE.Color(color);
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < n; i++) {
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    const w = weightFn(p.getX(i), p.getY(i), p.getZ(i));
    for (let k = 0; k < 4; k++) { si[i * 4 + k] = w[k * 2] || 0; sw[i * 4 + k] = w[k * 2 + 1] || 0; }
    if (uvFn) { const [u, v] = uvFn(uv.getX(i), uv.getY(i)); uv.setXY(i, u, v); }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return geo;
}
/** a tapered limb hanging down from (0,0,0) to (0,-len,0) */
function limb(r0, r1, len, seg = 14) {
  const g = new THREE.CapsuleGeometry(1, len, seg > 10 ? 6 : 3, seg);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let y = p.getY(i);
    const t = THREE.MathUtils.clamp((len / 2 - y) / len, 0, 1);   // 0 top .. 1 bottom
    const r = r0 + (r1 - r0) * t;
    // the caps of a unit capsule: keep their roundness but at the end radius
    let yy = y;
    if (y > len / 2) yy = len / 2 + (y - len / 2) * r0; else if (y < -len / 2) yy = -len / 2 + (y + len / 2) * r1;
    p.setXYZ(i, p.getX(i) * r, yy - len / 2, p.getZ(i) * r);
  }
  g.computeVertexNormals();
  return g;
}
const W1 = b => () => [b, 1];
const blendY = (bTop, bBot, yTop, yBot) => (x, y) => { const t = THREE.MathUtils.clamp((yTop - y) / (yTop - yBot), 0, 1); return [bTop, 1 - t, bBot, t]; };

/** builds the skinned mesh for a look. opts.suit: tracksuit colour; opts.plain: no numbers/stripes (guards etc) */
export class Person {
  constructor(L, opts = {}) {
    this.L = L; this.opts = opts;
    const h = L.h, bd = L.build, mu = L.muscle, fem = L.fem, age = L.age;
    const k = h / 1.75;
    const hunch = Math.max(0, age - 0.7) * 0.6;
    const headR = 0.11 * Math.pow(k, 0.3) * L.headS;
    const ankle = 0.06 * k, shin = 0.235 * h, thigh = 0.245 * h;
    const hipY = ankle + shin + thigh;
    const shY = 0.815 * h, neckY = shY + 0.035 * k;
    const headY = h - headR * 1.12;
    const sw = 0.185 * k * (fem ? 0.88 : 1) * (1 + 0.22 * mu + 0.14 * bd);
    const ww = 0.13 * k * (1 + 0.95 * bd) * (fem ? 0.92 : 1) * (1 + 0.1 * mu);
    const hw = (fem ? 0.172 : 0.155) * k * (1 + 0.45 * bd);
    const ra = 0.046 * k * (1 + 0.55 * bd + 0.55 * mu) * (fem ? 0.86 : 1);
    const rt = 0.074 * k * (1 + 0.55 * bd + 0.3 * mu) * (fem ? 1.04 : 1);
    const upA = 0.175 * h, foA = 0.155 * h;
    this.dims = { h, headR, hipY, shY, neckY, headY, sw, hw, thigh, shin, ankle, upA, foA, hunch };
    // ---- bones ----
    const bones = [];
    const mk = (parent, x, y, z) => { const b = new THREE.Bone(); b.position.set(x, y, z); if (parent >= 0) bones[parent].add(b); bones.push(b); return b; };
    mk(-1, 0, 0, 0);                                     // root (feet on the ground)
    mk(B.root, 0, hipY, 0);                              // hips
    mk(B.hips, 0, 0.12 * k, 0);                          // spine
    mk(B.spine, 0, shY - hipY - 0.12 * k - 0.15 * k, 0); // chest
    mk(B.chest, 0, 0.15 * k + 0.035 * k, 0);             // neck
    mk(B.neck, 0, headY - neckY - headR * 0.35, 0);      // head pivot (at the jaw)
    const shX = sw * 0.86;
    for (const s of [1, -1]) {                           // left arm is +x (the person faces +z)
      mk(B.chest, s * shX, 0.15 * k - 0.065 * k, 0);
      mk(bones.length - 1, 0, -upA, 0);
      mk(bones.length - 1, 0, -foA, 0);
    }
    for (const s of [1, -1]) {
      mk(B.hips, s * hw * 0.55, -0.035 * k, 0);
      mk(bones.length - 1, 0, -thigh, 0);
      mk(bones.length - 1, 0, -shin, 0);
    }
    bones[0].updateMatrixWorld(true);
    const wp = i => bones[i].getWorldPosition(new THREE.Vector3());

    const suit = opts.suit || TEAL;
    const lo = !!opts.low, Q = n => lo ? Math.max(4, Math.round(n * 0.55)) : n;
    let geo, hit = opts.key != null && GEO_CACHE.get(opts.key);
    if (hit) { geo = hit.geo; } else {
    const clothes = [], skin = [], hair = [];
    // ---- torso (lathe) ----
    const crotch = hipY - 0.07 * k, waistY = hipY + 0.13 * k, chestY = shY - 0.13 * k;
    const prof = [
      [0.02, crotch - 0.01], [hw * 0.7, crotch], [hw * 0.98, hipY - 0.02], [hw, hipY + 0.04], [ww * 1.02, waistY], [ww * (1 + 0.15 * bd), (waistY + chestY) / 2],
      [sw * (fem ? 0.78 : 0.8) * (1 + 0.1 * mu), chestY], [sw * 0.86, shY - 0.04 * k], [sw * 0.5, shY + 0.04 * k], [0.085 * k, neckY + 0.035 * k], [0.065 * k, neckY + 0.05 * k]];
    const torso = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.001), y)), 32);
    {
      const p = torso.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i); let z = p.getZ(i);
        const depth = y > chestY - 0.05 ? 0.62 + 0.12 * mu : y > waistY ? 0.66 + 0.2 * bd : 0.72 + 0.12 * bd;
        z *= depth;
        // belly bulge and chest
        const gb = Math.exp(-Math.pow((y - (waistY + 0.03)) / (0.13 * k), 2));
        if (z > 0) z += bd * bd * 0.07 * k * gb * Math.min(1, z / (ww * 0.5));
        if (fem && z > 0) { const gc = Math.exp(-Math.pow((y - (chestY - 0.02)) / (0.06 * k), 2)); z += 0.045 * k * gc * Math.max(0, Math.cos(Math.atan2(Math.abs(x) - sw * 0.38, 0.05)) ** 2) * Math.max(0, 1 - Math.abs(Math.abs(x) - sw * 0.38) / (sw * 0.4)); }
        if (mu > 0.3 && z > 0) { const gc = Math.exp(-Math.pow((y - chestY) / (0.08 * k), 2)); z += (mu - 0.3) * 0.06 * k * gc; }
        // hunch: lean the upper back forward
        if (hunch > 0 && y > waistY) z += hunch * 0.35 * Math.pow((y - waistY) / (shY - waistY), 2) * 0.12;
        p.setZ(i, z);
      }
      torso.computeVertexNormals();
    }
    const yS = wp(B.spine).y, yC = wp(B.chest).y;
    clothes.push(prep(torso, '#ffffff', (u, v) => [u, 0.5 + v * 0.5], (x, y) => {
      if (y < yS) return blendY(B.spine, B.hips, yS, yS - 0.12 * k)(x, y);
      if (y > neckY - 0.01) return [B.neck, 0.6, B.chest, 0.4];
      return blendY(B.chest, B.spine, yC + 0.02, yS + 0.02)(x, y);
    }));
    // ---- neck + head ----
    const neck = new THREE.CylinderGeometry(0.058 * k * (1 + 0.4 * mu + 0.2 * bd), 0.066 * k * (1 + 0.4 * bd), headY - neckY, Q(14), 1, true);
    neck.translate(0, (headY + neckY) / 2 - headR * 0.25, 0.005);
    skin.push(prep(neck, '#ffffff', () => [0.75, 0.35], (x, y) => y < neckY + 0.02 ? [B.neck, 0.6, B.chest, 0.4] : [B.neck, 0.5, B.head, 0.5]));
    const head = new THREE.SphereGeometry(headR, lo ? 30 : 40, lo ? 20 : 28);
    {
      const p = head.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        x *= 0.86 * (1 + 0.08 * bd); y *= 1.1; z *= 0.98;
        // jaw narrows, chin forward, back of the skull rounder
        const jy = -y / headR;
        if (jy > 0.15) { const f = 1 - 0.28 * (jy - 0.15) * (fem ? 1.15 : 0.95) * (1 - 0.4 * bd); x *= f; if (z > 0) z *= 1 - 0.12 * (jy - 0.15); }
        if (z > 0 && Math.abs(y) < headR * 0.25) z *= 1.03;
        if (z < 0) z *= 1.04;
        p.setXYZ(i, x, y, z);
      }
      head.computeVertexNormals();
    }
    head.translate(0, headY, 0.008);
    skin.push(prep(head, '#ffffff', (u, v) => [u, v], W1(B.head)));
    const nose = new THREE.SphereGeometry(1, Q(12), Q(10));
    nose.scale(0.019 * k, 0.03 * k, 0.026 * k); nose.translate(0, headY - headR * 0.18, headR * 0.93);
    skin.push(prep(nose, '#ffffff', () => [0.25, 0.42], W1(B.head)));
    for (const s of [-1, 1]) {
      const ear = new THREE.SphereGeometry(1, Q(10), Q(8)); ear.scale(0.012, 0.03 * k, 0.022 * k); ear.translate(s * headR * 0.86 * (1 + 0.08 * bd), headY - headR * 0.05, -0.005);
      skin.push(prep(ear, shade(L.skin, -0.06), () => [0.75, 0.35], W1(B.head)));
    }
    // ---- arms ----
    for (const [s, bS, bE, bH] of [[1, B.shL, B.elL, B.haL], [-1, B.shR, B.elR, B.haR]]) {
      const sp = wp(bS), ep = wp(bE), hp = wp(bH);
      const upper = limb(ra * 1.12, ra * 0.88, upA - ra * 0.4, lo ? 10 : 14);
      if (s < 0) upper.rotateY(Math.PI);
      upper.translate(sp.x, sp.y, sp.z);
      clothes.push(prep(upper, '#ffffff', (u, v) => [u * 0.5, v * 0.5], (x, y) => y > sp.y - ra * 1.2 ? [bS, 0.75, B.chest, 0.25] : [bS, 1]));
      const fore = limb(ra * 0.86, ra * 0.62, foA - ra * 0.3, Q(14));
      if (s < 0) fore.rotateY(Math.PI);
      fore.translate(ep.x, ep.y + ra * 0.1, ep.z);
      clothes.push(prep(fore, '#ffffff', (u, v) => [u * 0.5, v * 0.5], (x, y) => y > ep.y - ra * 0.6 ? [bE, 0.6, bS, 0.4] : [bE, 1]));
      // palm (faces the thigh), four slightly curled fingers and a thumb
      const hw_ = 1 + 0.25 * mu + 0.15 * bd;
      const palm = new THREE.SphereGeometry(1, Q(12), Q(8));
      palm.scale(0.017 * k * hw_, 0.048 * k, 0.04 * k * hw_); palm.translate(hp.x, hp.y - 0.045 * k, hp.z);
      const parts = [palm];
      for (let f = 0; f < 4; f++) {
        const len = [0.042, 0.05, 0.047, 0.038][f] * k;
        const fg = new THREE.CapsuleGeometry(0.0072 * k * hw_, len, lo ? 1 : 2, lo ? 4 : 6);
        fg.translate(0, -len / 2, 0); fg.rotateZ(s * 0.28); fg.rotateX(-0.12 + f * 0.04);
        fg.translate(hp.x - s * 0.002, hp.y - 0.088 * k, hp.z + (0.024 - f * 0.016) * k * hw_);
        parts.push(fg);
      }
      const thumb = new THREE.CapsuleGeometry(0.0085 * k * hw_, 0.032 * k, lo ? 1 : 2, lo ? 4 : 6); thumb.translate(0, -0.016 * k, 0); thumb.rotateX(0.55); thumb.rotateZ(s * 0.35);
      thumb.translate(hp.x - s * 0.008, hp.y - 0.05 * k, hp.z + 0.034 * k);
      parts.push(thumb);
      skin.push(prep(mergeGeometries(parts), '#ffffff', () => [0.75, 0.35], W1(bH)));
    }
    // ---- legs ----
    for (const [s, bH, bK, bF] of [[1, B.hipL, B.knL, B.ftL], [-1, B.hipR, B.knR, B.ftR]]) {
      const hp = wp(bH), kp = wp(bK), fp = wp(bF);
      const th = limb(rt * 1.05, rt * 0.68, thigh - rt * 0.3, lo ? 10 : 14);
      if (s < 0) th.rotateY(Math.PI);
      th.translate(hp.x, hp.y, hp.z);
      clothes.push(prep(th, '#ffffff', (u, v) => [u * 0.5, v * 0.5], (x, y) => y > hp.y - rt ? [bH, 0.65, B.hips, 0.35] : [bH, 1]));
      const sh = limb(rt * 0.66, rt * 0.48, shin, Q(14));
      if (s < 0) sh.rotateY(Math.PI);
      sh.translate(kp.x, kp.y + rt * 0.1, kp.z);
      clothes.push(prep(sh, '#ffffff', (u, v) => [u * 0.5, v * 0.5], (x, y) => y > kp.y - rt * 0.6 ? [bK, 0.6, bH, 0.4] : [bK, 1]));
      // white slip-on shoe
      const shoe = new THREE.SphereGeometry(1, Q(18), Q(10), 0, Math.PI * 2, 0, Math.PI * 0.55);
      shoe.scale(0.05 * k, 0.085, 0.125 * k); shoe.translate(0, -0.012, 0);
      const sole = new THREE.CylinderGeometry(1, 1, 0.022, Q(18)); sole.scale(0.054 * k, 1, 0.132 * k);
      const sg = mergeGeometries([shoe, sole]);
      sg.translate(fp.x, 0.024, fp.z + 0.045 * k);
      clothes.push(prep(sg, opts.shoe || '#ffffff', () => [0.62, 0.25], W1(bF)));
    }
    // ---- hair ----
    const hg = hairGeometry(L, headR, headY, k, Q);
    if (hg) hair.push(prep(hg, L.hairC, null, W1(B.head)));

    const geos = [mergeGeometries(clothes.map(g => g.index ? g.toNonIndexed() : g)), mergeGeometries(skin.map(g => g.index ? g.toNonIndexed() : g))];
    if (hair.length) geos.push(mergeGeometries(hair.map(g => g.index ? g.toNonIndexed() : g)));
    geo = mergeGeometries(geos, true);
    geo.computeBoundingSphere();
    }
    if (hit) { this.clothesTex = hit.clothesTex; this.faceTex = hit.faceTex; }
    else {
      this.clothesTex = opts.noTex ? null : clothesTexture(L, opts);
      this.faceTex = faceTexture(L, lo);
      if (opts.key != null) {
        // the same player looks the same in every scene: keep their mesh and textures between games
        geo.userData.keep = true; this.faceTex.userData.keep = true; if (this.clothesTex) this.clothesTex.userData.keep = true;
        GEO_CACHE.set(opts.key, { geo, clothesTex: this.clothesTex, faceTex: this.faceTex });
      }
    }
    const mats = [
      new THREE.MeshPhysicalMaterial({ map: this.clothesTex, normalMap: fabricNormal(), normalScale: new THREE.Vector2(0.6, 0.6), color: opts.noTex ? suit : '#fff', vertexColors: true, roughness: 0.86, sheen: new THREE.Color(suit).getHSL({}).l < 0.2 ? 0.15 : 0.6, sheenRoughness: 0.6, sheenColor: new THREE.Color(suit).lerp(new THREE.Color('#fff'), 0.4) }),
      new THREE.MeshPhysicalMaterial({ map: this.faceTex, vertexColors: true, roughness: 0.52, clearcoat: 0.08, clearcoatRoughness: 0.6, sheen: 0.25, sheenColor: new THREE.Color('#ffb6a0') }),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 }),
    ];
    if (opts.suitTexMap) mats[0].map = opts.suitTexMap;
    this.mats = mats;
    const mesh = new THREE.SkinnedMesh(geo, mats);
    mesh.castShadow = true; mesh.receiveShadow = true;
    // a fixed bounding sphere (the pose never strays far) so off-screen people are culled cheaply
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, h * 0.5, 0), h * 0.95);
    mesh.add(bones[0]);
    mesh.bind(new THREE.Skeleton(bones));
    this.mesh = mesh; this.bones = bones;
    this.rest = bones.map(b => b.position.clone());
    this.object = new THREE.Group(); this.object.add(mesh);
    // pose state
    this.pose = 'idle'; this.phase = Math.random() * 10; this.speed = 0; this.t = Math.random() * 10;
    this.cur = bones.map(() => new THREE.Euler()); this.blend = 10;
    this.rootRot = new THREE.Euler(); this.rootY = 0; this.lean = 0;
    this.poseT = 0; this.opts2 = {};
  }
  get position() { return this.object.position; }
  setPose(p, o = {}) { if (p !== this.pose) { this.pose = p; this.poseT = 0; } this.opts2 = o; }
  setTint(c, amt) { for (const m of this.mats) { m.emissive = new THREE.Color(c); m.emissiveIntensity = amt; } }
  dispose() { if (!this.mesh.geometry.userData.keep) { this.mesh.geometry.dispose(); this.clothesTex?.dispose(); this.faceTex.dispose(); } this.mats.forEach(m => m.dispose()); }

  /** advance the procedural animation. speed (m/s) drives walk/run */
  update(dt) {
    // far-away people animate at a third of the rate (hundreds on screen at once)
    this._acc = (this._acc || 0) + dt; this._n = (this._n || 0) + 1;
    if (Person.cam && this.object.position.distanceToSquared(Person.cam) > 900 && this._n % 3 && this.pose !== 'fall') return;
    dt = this._acc; this._acc = 0;
    this.t += dt; this.poseT += dt;
    const d = this.dims, L = this.L, T = this.t, o = this.opts2;
    const tgt = this._tgt || (this._tgt = this.bones.map(() => [0, 0, 0]));
    for (const a of tgt) { a[0] = 0; a[1] = 0; a[2] = 0; }
    let rootX = 0, rootZ = 0, bob = 0, lift = 0, sway = 0;
    const breathe = Math.sin(T * 1.6 + L.num) * 0.025;
    const hunch = d.hunch;
    tgt[B.spine][0] = hunch * 0.5; tgt[B.chest][0] = 0.04 + breathe + hunch * 0.6; tgt[B.neck][0] = -hunch * 0.8;
    // arms hang slightly out (wider people further)
    const out = 0.07 + 0.12 * L.build + 0.08 * L.muscle;
    tgt[B.shL][2] = out; tgt[B.shR][2] = -out;
    tgt[B.elL][0] = -0.12; tgt[B.elR][0] = -0.12;
    const p = this.pose;
    if (p === 'walk' || p === 'run' || (p === 'freeze' && o.from)) {
      const run = p === 'run' || o.run;
      if (p !== 'freeze') this.phase += dt * this.speed / ((run ? 1.25 : 0.72) * d.h / 1.75) * Math.PI;
      const ph = this.phase, s = Math.sin(ph), c = Math.cos(ph);
      const A = run ? 0.75 : 0.42 * Math.min(1, this.speed / 1.2 + 0.25);
      tgt[B.hipL][0] = -s * A; tgt[B.hipR][0] = s * A;
      tgt[B.knL][0] = Math.max(0, c) * A * (run ? 2.2 : 1.4) + 0.05; tgt[B.knR][0] = Math.max(0, -c) * A * (run ? 2.2 : 1.4) + 0.05;
      tgt[B.ftL][0] = -tgt[B.knL][0] * 0.3 + s * 0.15; tgt[B.ftR][0] = -tgt[B.knR][0] * 0.3 - s * 0.15;
      tgt[B.shL][0] = s * A * 0.9; tgt[B.shR][0] = -s * A * 0.9;
      tgt[B.elL][0] = -(run ? 1.5 : 0.25) - Math.max(0, -s) * 0.3; tgt[B.elR][0] = -(run ? 1.5 : 0.25) - Math.max(0, s) * 0.3;
      tgt[B.spine][1] = s * 0.08; tgt[B.chest][1] = -s * 0.14;
      tgt[B.spine][0] += run ? 0.22 : 0.04;
      bob = Math.abs(c) * (run ? 0.06 : 0.025) - (run ? 0.03 : 0.012);
      sway = s * (run ? 0.01 : 0.02);
      if (p === 'freeze') { // caught mid-step: hold it, with a wobble that grows if standing on one foot
        const w = (0.006 + 0.02 * Math.abs(s)) * (o.shake ?? 1);
        tgt[B.spine][2] = Math.sin(T * 7.3) * w * 3; tgt[B.chest][2] = Math.sin(T * 5.1 + 1) * w * 2;
        tgt[B.shL][2] += Math.sin(T * 4) * w * 4; tgt[B.shR][2] -= Math.sin(T * 4.4) * w * 4;
      }
    } else if (p === 'idle') {
      tgt[B.hipL][2] = 0.03; tgt[B.hipR][2] = -0.03;
      sway = Math.sin(T * 0.7 + L.num) * 0.008;
      tgt[B.head][1] = Math.sin(T * 0.4 + L.num) * 0.3; tgt[B.head][0] = Math.sin(T * 0.31) * 0.06;
    } else if (p === 'nervous') {
      tgt[B.hipL][2] = 0.03; tgt[B.hipR][2] = -0.03;
      tgt[B.head][1] = Math.sin(T * 1.7 + L.num) * 0.5; tgt[B.shL][0] = -0.5; tgt[B.shR][0] = -0.5; tgt[B.elL][0] = -1.6; tgt[B.elR][0] = -1.6;
      tgt[B.shL][2] = -0.25; tgt[B.shR][2] = 0.25; sway = Math.sin(T * 9) * 0.004;
    } else if (p === 'fall') {
      // knees give, then falls back and lies there (no blood: they just faint and lie still)
      const f = Math.min(1, this.poseT / 0.9), e = f * f;
      const dir = o.dir ?? -1;
      rootX = dir * e * Math.PI / 2 * 0.98;
      tgt[B.knL][0] = Math.sin(f * Math.PI) * 0.9; tgt[B.knR][0] = Math.sin(f * Math.PI) * 0.7;
      tgt[B.shL][2] = 0.2 + e * 0.9; tgt[B.shR][2] = -0.2 - e * 1.1; tgt[B.shL][0] = -e * 0.3 * dir;
      tgt[B.head][0] = e * 0.25 * dir; tgt[B.head][1] = e * 0.5;
      lift = e * 0.08;
    } else if (p === 'sit') {
      tgt[B.hipL][0] = -1.5; tgt[B.hipR][0] = -1.5; tgt[B.knL][0] = 1.5; tgt[B.knR][0] = 1.5;
      bob = -(d.shin + d.ankle) + 0.45 - (o.low ? 0.45 : 0);
      tgt[B.shL][0] = -0.6; tgt[B.shR][0] = -0.6; tgt[B.elL][0] = -0.9; tgt[B.elR][0] = -0.9;
      tgt[B.head][1] = Math.sin(T * 0.4 + L.num) * 0.25;
    } else if (p === 'crouch') { // honeycomb: kneel over the tin
      tgt[B.hipL][0] = -1.2; tgt[B.hipR][0] = -1.2; tgt[B.knL][0] = 2.3; tgt[B.knR][0] = 2.3; tgt[B.ftL][0] = -1.0; tgt[B.ftR][0] = -1.0;
      bob = -d.thigh * 0.8; tgt[B.spine][0] = 0.5; tgt[B.chest][0] = 0.3; tgt[B.head][0] = 0.6;
      tgt[B.shL][0] = -0.9; tgt[B.shR][0] = -0.9; tgt[B.elL][0] = -1.1; tgt[B.elR][0] = -1.1;
    } else if (p === 'pull') { // tug of war: lean back, hands forward on the rope
      const effort = o.effort ?? 0.5, step = Math.sin(T * 6 + L.num) * 0.05 * effort;
      rootX = -(0.35 + 0.25 * effort);
      tgt[B.hipL][0] = -0.75 - step; tgt[B.hipR][0] = -0.25 + step; tgt[B.knL][0] = 0.9; tgt[B.knR][0] = 0.5;
      tgt[B.ftL][0] = 0.1; tgt[B.ftR][0] = 0.15;
      tgt[B.spine][0] = 0.25; tgt[B.chest][0] = 0.15;
      tgt[B.shL][0] = -1.1; tgt[B.shR][0] = -1.1; tgt[B.shL][2] = -0.1; tgt[B.shR][2] = 0.1;
      tgt[B.elL][0] = -0.2; tgt[B.elR][0] = -0.2;
      tgt[B.head][0] = -0.2 + Math.sin(T * 9) * 0.02 * effort;
      bob = -0.12;
    } else if (p === 'cheer') {
      const j = Math.max(0, Math.sin(T * 7 + L.num));
      tgt[B.shL][2] = 2.6 + Math.sin(T * 8) * 0.2; tgt[B.shR][2] = -2.6 - Math.sin(T * 8) * 0.2; tgt[B.elL][0] = -0.2; tgt[B.elR][0] = -0.2;
      lift = j * 0.1; tgt[B.head][0] = -0.2;
    } else if (p === 'sad') {
      tgt[B.spine][0] = 0.25; tgt[B.chest][0] = 0.2; tgt[B.head][0] = 0.55; tgt[B.shL][2] = 0.02; tgt[B.shR][2] = -0.02;
    } else if (p === 'jump') { // glass bridge
      const f = Math.min(1, this.poseT / (o.dur || 0.6));
      const prep = f < 0.18;
      tgt[B.hipL][0] = prep ? -0.7 : -0.4; tgt[B.hipR][0] = prep ? -0.7 : -0.2; tgt[B.knL][0] = prep ? 1.3 : 0.6; tgt[B.knR][0] = prep ? 1.3 : 0.9;
      tgt[B.shL][0] = prep ? 0.6 : -1.6; tgt[B.shR][0] = prep ? 0.6 : -1.6; tgt[B.spine][0] = prep ? 0.4 : 0.1;
      bob = prep ? -0.15 : 0;
    } else if (p === 'flail') { // falling (into the net)
      tgt[B.shL][2] = 2 + Math.sin(T * 14) * 0.6; tgt[B.shR][2] = -2 - Math.cos(T * 13) * 0.6;
      tgt[B.hipL][0] = Math.sin(T * 12) * 0.7; tgt[B.hipR][0] = -Math.sin(T * 12) * 0.7; tgt[B.knL][0] = 0.6; tgt[B.knR][0] = 0.6;
    } else if (p === 'lie') {
      rootX = (o.dir ?? -1) * Math.PI / 2 * 0.98; lift = 0.08;
      tgt[B.shL][2] = 1.1; tgt[B.shR][2] = -1.3; tgt[B.head][1] = 0.5;
    } else if (p === 'hop') { // squid game attacker: hop on one foot
      const j = Math.abs(Math.sin(T * 6));
      tgt[B.hipR][0] = -0.4; tgt[B.knR][0] = 1.9; lift = j * 0.12;
      tgt[B.shL][2] = 0.6; tgt[B.shR][2] = -0.6; tgt[B.knL][0] = 0.3 * (1 - j);
    } else if (p === 'push') {
      tgt[B.spine][0] = 0.4; tgt[B.shL][0] = -1.4; tgt[B.shR][0] = -1.4; tgt[B.elL][0] = -0.4; tgt[B.elR][0] = -0.4;
      tgt[B.hipL][0] = -0.6; tgt[B.hipR][0] = 0.3; tgt[B.knL][0] = 0.8; tgt[B.knR][0] = 0.3; bob = -0.08;
    } else if (p === 'hands') { // marbles: crouched, one fist held out
      tgt[B.hipL][0] = -1.2; tgt[B.hipR][0] = -1.2; tgt[B.knL][0] = 2.3; tgt[B.knR][0] = 2.3; tgt[B.ftL][0] = -1.0; tgt[B.ftR][0] = -1.0;
      bob = -d.thigh * 0.8; tgt[B.spine][0] = 0.35; tgt[B.chest][0] = 0.15; tgt[B.head][0] = 0.35;
      tgt[B.shR][0] = -1.25; tgt[B.elR][0] = -0.3; tgt[B.shR][2] = 0.1; tgt[B.shL][0] = -0.9; tgt[B.elL][0] = -1.1;
    } else if (p === 'point') {
      tgt[B.shR][0] = -1.5; tgt[B.elR][0] = -0.05;
    }
    if (o.look !== undefined) tgt[B.head][1] = o.look;
    // blend toward target
    const k = 1 - Math.exp(-dt * (o.snap ? 40 : this.blend));
    for (let i = 1; i < tgt.length; i++) {
      const c = this.cur[i];
      c.x += (tgt[i][0] - c.x) * k; c.y += (tgt[i][1] - c.y) * k; c.z += (tgt[i][2] - c.z) * k;
      this.bones[i].rotation.copy(c);
    }
    this.rootRot.x += (rootX - this.rootRot.x) * (p === 'fall' ? 1 : k);
    this.rootRot.z += (rootZ - this.rootRot.z) * k;
    this.bones[0].rotation.set(this.rootRot.x, 0, this.rootRot.z);
    this.bones[0].position.y = lift;
    this.bones[B.hips].position.y = this.rest[B.hips].y + bob;
    this.bones[B.hips].position.x = sway;
  }
}

function hairGeometry(L, r, y0, k, Q = n => n) {
  const st = L.hair;
  if (st === 'bald') {
    if (true) return null;
    const g = new THREE.SphereGeometry(r * 1.015, 28, 14, Math.PI * 0.85, Math.PI * 1.3, Math.PI * 0.42, Math.PI * 0.2);
    g.scale(0.88, 1.1, 1); g.translate(0, y0, 0); return g;
  }
  const parts = [];
  const cap = (scale, thetaLen, lumpy) => {
    const g = new THREE.SphereGeometry(r * scale, Q(36), Q(20), 0, Math.PI * 2, 0, thetaLen);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      x *= 0.9 * (1 + 0.08 * L.build); y *= 1.1;
      // hairline: lift the front edge above the forehead
      const front = z / (r * scale);
      if (front > 0.35 && y < r * 0.55) { const f = (front - 0.35) / 0.65; y = Math.max(y, r * (0.42 + 0.2 * f) - (st === 'long' || st === 'bob' ? r * 0.25 : 0)); z *= 0.98; }
      if (lumpy) { const n = Math.sin(x * 90) * Math.sin(y * 80) * Math.sin(z * 85); const s = 1 + n * lumpy; x *= s; y *= s; z *= s; }
      p.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    return g;
  };
  if (st === 'buzz') parts.push(cap(1.012, Math.PI * 0.56, 0.01));
  else if (st === 'short') parts.push(cap(1.06, Math.PI * 0.6, 0.03));
  else if (st === 'side') { const c = cap(1.07, Math.PI * 0.6, 0.02); c.rotateZ(0.06); parts.push(c); }
  else if (st === 'curly') parts.push(cap(1.12, Math.PI * 0.62, 0.07));
  else if (st === 'afro') { const g = new THREE.SphereGeometry(r * 1.45, Q(32), Q(20)); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const s = 1 + 0.05 * Math.sin(p.getX(i) * 70) * Math.sin(p.getY(i) * 60) * Math.sin(p.getZ(i) * 65); p.setXYZ(i, p.getX(i) * s * 0.95, p.getY(i) * s * 0.92 + r * 0.38, p.getZ(i) * s - r * 0.18); } g.computeVertexNormals(); parts.push(g); }
  else {
    parts.push(cap(1.07, Math.PI * 0.62, 0.015));
    if (st === 'long' || st === 'bob') {
      const len = st === 'long' ? r * 2.6 : r * 1.25;
      const back = new THREE.CylinderGeometry(r * 0.98, r * (st === 'bob' ? 1.06 : 0.9), len, Q(28), 4, true, Math.PI * 0.32, Math.PI * 1.36);
      back.scale(0.95, 1, 0.92); back.translate(0, -len / 2 + r * 0.15, -r * 0.08);
      parts.push(back);
    }
    if (st === 'ponytail') { const t = new THREE.CapsuleGeometry(r * 0.22, r * 1.6, 6, 12); t.rotateX(0.35); t.translate(0, -r * 0.55, -r * 1.12); parts.push(t); const tie = new THREE.SphereGeometry(r * 0.3, 12, 10); tie.translate(0, r * 0.25, -r * 0.98); parts.push(tie); }
    if (st === 'bun') { const b = new THREE.SphereGeometry(r * 0.42, 16, 12); b.translate(0, r * 0.75, -r * 0.75); parts.push(b); }
  }
  const g = mergeGeometries(parts.map(p => p.index ? p.toNonIndexed() : p));
  g.translate(0, y0, 0);
  return g;
}
