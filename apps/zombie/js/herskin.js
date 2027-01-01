// Zombie_Apocalypse — [w10] Michelle's skin, face and clothes, baked into her own copy of the texture atlas.
// The one female body is a stylised cartoon next to the realistic men: huge eyes, thick black brows, a blotchy
// painted face (two tones across its UV seams), palms that dye to white gloves, and the same crop top and
// teal-striped joggers on every woman. Once per body, at load:
//  - shapeFace: the eyes (and the lids round them) shrunk ~15% about each eyeball by a smooth warp of the head (the
//    lids close in on the ball with it, so no hollow ring opens), the brows thinned to soft strokes;
//  - rasterOf: every texel of the atlas told which part of her it paints (by the bones its triangle hangs off: head,
//    neck, hands and forearms, upper arms, torso, legs, feet; the eyeball, brow and scalp pieces) and where on her
//    it is (bind space, and the head's own space for the face);
//  - bake: skin is skin by those bones (the colour test only blends the edges where skin meets cloth on one
//    island): one even tone with the painting's fine detail kept and its blotches and seams flattened, the face
//    shaded by hand (nose, sockets, lids, cheeks, lips), lighter palms, irises a size smaller in an off-white
//    sclera with the lid's shadow on it, soft feathered brows; and her clothes in one of four cuts (crop top and
//    joggers, a full top and jeans, a long-sleeved tee, a button-up shirt), the teal stripes and trims gone.
import * as THREE from 'three';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const boneIdx = (sk, re) => sk.bones.findIndex(b => re.test(b.name));
export const EYE_SCALE = 0.85;   // how much smaller her eyes are than the model's (looks.js / people.js can read it)
export const GARBS = ['crop', 'jeans', 'sleeve', 'shirt'];
export const garbOf = key => { let h = 2166136261; const s = String(key ?? ''); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); const r = ((h >>> 0) % 100); return r < 16 ? 0 : r < 44 ? 1 : r < 70 ? 2 : 3; };

// ---------------------------------------------------------------- the pieces of the mesh (once per geometry)
function piecesOf(geo, sk) {
  if (geo.userData.w10Pieces) return geo.userData.w10Pieces;
  const hi = boneIdx(sk, /Head$/), ti = boneIdx(sk, /HeadTop_End$/), pa = geo.attributes.position, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, ix = geo.index, n = pa.count;
  const rep = new Int32Array(n), seen = new Map();
  for (let i = 0; i < n; i++) { const k = pa.getX(i) + ',' + pa.getY(i) + ',' + pa.getZ(i); if (!seen.has(k)) seen.set(k, i); rep[i] = seen.get(k); }
  const par = new Int32Array(n); for (let i = 0; i < n; i++) par[i] = i;
  const find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let t = 0; t < ix.count; t += 3) { const a = find(rep[ix.getX(t)]), b = find(rep[ix.getX(t + 1)]), c = find(rep[ix.getX(t + 2)]); if (a !== c) par[a] = c; const bb = find(b); if (bb !== c) par[bb] = c; }
  const M = sk.boneInverses[hi], p = new THREE.Vector3(), st = new Map(), root = new Int32Array(n);
  const used = new Uint8Array(n); for (let t = 0; t < ix.count; t++) used[ix.getX(t)] = 1;
  for (let i = 0; i < n; i++) {
    root[i] = find(rep[i]); if (!used[i]) continue;
    let hw = 0; for (let j = 0; j < 4; j++) { const b = si.getComponent(i, j); if (b === hi || b === ti) hw += sw.getComponent(i, j); }
    p.fromBufferAttribute(pa, i).applyMatrix4(M);
    let s = st.get(root[i]); if (!s) st.set(root[i], s = { r: root[i], n: 0, hw: 0, x: 0, y: 0, z: 0, x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9 });
    s.n++; s.hw += hw; s.x += p.x; s.y += p.y; s.z += p.z; s.x0 = Math.min(s.x0, p.x); s.x1 = Math.max(s.x1, p.x); s.y0 = Math.min(s.y0, p.y); s.y1 = Math.max(s.y1, p.y); s.z0 = Math.min(s.z0, p.z); s.z1 = Math.max(s.z1, p.z);
  }
  // the same test eyeSplit uses: small, all head, on the front of the face, off to one side — two eyes (low), two brows
  const C = [...st.values()].filter(s => s.n >= 20 && s.n < 1500 && s.hw / s.n > 0.9 && s.x1 - s.x0 < 8 && s.z / s.n > 2 && Math.abs(s.x / s.n) > 0.8 && Math.abs(s.x / s.n) < 8).sort((a, b) => a.y / a.n - b.y / b.n);
  const side = (f) => [C.find(s => f(s.x)), C.filter(s => f(s.x))[1]];
  const [eL, bL] = side(x => x < 0), [eR, bR] = side(x => x > 0);
  const small = new Set([eL, eR, bL, bR].filter(Boolean));
  const big = [...st.values()].filter(s => s.hw / s.n > 0.9 && s.n > 150 && !small.has(s));   // the hair-and-scalp piece cleanFemale kept (and her teeth): never skin
  const res = { root, eyes: [eL, eR].filter(Boolean), brows: [bL, bR].filter(Boolean), scalp: new Set(big.map(s => s.r)), hi };
  res.kind = new Map(); for (const s of res.eyes) res.kind.set(s.r, 1); for (const s of res.brows) res.kind.set(s.r, 2); for (const r of res.scalp) res.kind.set(r, 3);
  geo.userData.w10Pieces = res; return res;
}

// ---------------------------------------------------------------- her eyes and brows reshaped (once per geometry)
// A smooth warp of the front of the head: everything within ~2.6 cm of an eye's middle is scaled by EYE_SCALE
// toward it (the eyeball and the lids together), easing out to nothing by ~5 cm; the brows are squashed to a thin
// arch. Before the eyes are split off and before anything measures her.
export function shapeFace(geo, sk) {
  if (geo.userData.w10Face || !geo.index) return;
  geo.userData.w10Face = true;
  const P = piecesOf(geo, sk); if (P.eyes.length < 2) return;
  const hi = P.hi, M = sk.boneInverses[hi], Mi = M.clone().invert(), pa = geo.attributes.position, n = pa.count, p = new THREE.Vector3();
  const eyeC = P.eyes.map(s => new THREE.Vector3(s.x / s.n, (s.y0 + s.y1) / 2, s.z0));
  const browSet = new Map(P.brows.map(s => [s.r, s]));
  const r0 = 2.5, r1 = 5.2, S = EYE_SCALE;
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pa, i).applyMatrix4(M);
    const b = browSet.get(P.root[i]);
    if (b) {   // a brow: a thinner arch, nudged a little down toward the (smaller) eye
      const cy = (b.y0 + b.y1) / 2, ex = (p.x - b.x / b.n) / Math.max(1, (b.x1 - b.x0) / 2);
      p.y = cy + (p.y - cy) * (0.52 - 0.12 * Math.abs(ex)) - 0.35;
    } else if (p.z > 3) {
      for (const c of eyeC) {
        const d = Math.hypot(p.x - c.x, (p.y - c.y) * 1.1); if (d >= r1) continue;
        const k = S + (1 - S) * smooth(r0, r1, d), zk = p.z > c.z - 0.5 ? 1 : 0;
        p.x = c.x + (p.x - c.x) * k; p.y = c.y + (p.y - c.y) * k; if (zk) p.z = c.z + (p.z - c.z) * (0.6 + 0.4 * k);
      }
    }
    p.applyMatrix4(Mi); pa.setXYZ(i, p.x, p.y, p.z);
  }
  pa.needsUpdate = true;
  geo.userData.w10EyeC = eyeC;
}

// ---------------------------------------------------------------- what every texel paints (once per geometry and size)
// Channels (Float32, sz*sz): bone groups H head, N neck, K hands+forearms, A upper arms, T torso+hips, L legs, F feet;
// bx by bz bind-space position (metres), hx hy hz head-space position (cm). piece: 0 body, 1 eyeball, 2 brow, 3 scalp.
const RAST = new WeakMap();
export function rasterOf(geo, sk, sz) {
  let byS = RAST.get(geo); if (!byS) RAST.set(geo, byS = new Map());
  if (byS.has(sz)) return byS.get(sz);
  const P = piecesOf(geo, sk), ua = geo.attributes.uv, pa = geo.attributes.position, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, ix = geo.index, n = pa.count;
  const grp = sk.bones.map(b => { const m = b.name; return /Head(Top_End)?$/.test(m) ? 0 : /Neck$/.test(m) ? 1 : /Hand|ForeArm/.test(m) ? 2 : /(Left|Right)Arm$/.test(m) ? 3 : /Spine|Shoulder|Hips/.test(m) ? 4 : /UpLeg$|Leg$/.test(m) ? 5 : /Foot|Toe/.test(m) ? 6 : 4; });
  const NC = 13, va = new Float32Array(n * NC), Mh = sk.boneInverses[P.hi], p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 4; j++) va[i * NC + grp[si.getComponent(i, j)]] += sw.getComponent(i, j);
    p.fromBufferAttribute(pa, i); va[i * NC + 7] = p.x; va[i * NC + 8] = p.y; va[i * NC + 9] = p.z;
    p.applyMatrix4(Mh); va[i * NC + 10] = p.x; va[i * NC + 11] = p.y; va[i * NC + 12] = p.z;
  }
  const N = sz * sz, ch = []; for (let c = 0; c < NC; c++) ch.push(new Float32Array(N));
  const piece = new Uint8Array(N), cov = new Uint8Array(N);
  for (let t = 0; t < ix.count; t += 3) {
    const a = ix.getX(t), b = ix.getX(t + 1), c = ix.getX(t + 2);
    const ax = ua.getX(a) * sz - 0.5, ay = ua.getY(a) * sz - 0.5, bx = ua.getX(b) * sz - 0.5, by = ua.getY(b) * sz - 0.5, cx = ua.getX(c) * sz - 0.5, cy = ua.getY(c) * sz - 0.5;
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(den) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(sz - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(sz - 1, Math.ceil(Math.max(ay, by, cy)));
    const pk = P.kind.get(P.root[a]) || 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      let w0 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / den, w1 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / den, w2 = 1 - w0 - w1;
      if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;
      w0 = Math.max(0, w0); w1 = Math.max(0, w1); w2 = Math.max(0, w2); const ws = w0 + w1 + w2; w0 /= ws; w1 /= ws; w2 /= ws;
      const q = y * sz + x; cov[q] = 1; piece[q] = pk;
      for (let k = 0; k < NC; k++) ch[k][q] = va[a * NC + k] * w0 + va[b * NC + k] * w1 + va[c * NC + k] * w2;
    }
  }
  // pad every island out by a few texels (mip maps and filtering read past the edges)
  for (let pass = 0; pass < 4; pass++) {
    const add = [];
    for (let y = 0; y < sz; y++) for (let x = 0; x < sz; x++) {
      const q = y * sz + x; if (cov[q]) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= sz || yy >= sz) continue; const r = yy * sz + xx; if (cov[r]) { add.push(q, r); break; } }
    }
    for (let i = 0; i < add.length; i += 2) { const q = add[i], r = add[i + 1]; cov[q] = 2; piece[q] = piece[r]; for (let k = 0; k < NC; k++) ch[k][q] = ch[k][r]; }
  }
  const [H, Nk, K, A, T, L, F, bx, by, bz, hx, hy, hz] = ch;
  const R = { sz, H, N: Nk, K, A, T, L, F, bx, by, bz, hx, hy, hz, piece, cov, eyeC: geo.userData.w10EyeC || null };
  byS.set(sz, R); return R;
}

// ---------------------------------------------------------------- small image helpers
const hsl = (r, g, b) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), dl = mx - mn, sat = mx ? dl / mx : 0; let hue = 0; if (dl > 0) { hue = mx === r ? ((g - b) / dl + 6) % 6 : mx === g ? (b - r) / dl + 2 : (r - g) / dl + 4; hue /= 6; } return [hue, sat, 0.299 * r + 0.587 * g + 0.114 * b, mx]; };
export const skinHue = (hue, sat, lum, r, g, b) => (r >= g && g >= b ? 1 : 0) * smooth(0.0, 0.02, hue) * (1 - smooth(0.095, 0.125, hue)) * smooth(0.14, 0.24, sat) * (1 - smooth(0.7, 0.8, sat)) * smooth(28, 48, lum);
const looseHue = (hue, sat, lum, r, g, b) => (r + 3 >= g && g + 3 >= b ? 1 : 0) * (hue < 0.5 ? 1 - smooth(0.13, 0.17, hue) : smooth(0.96, 0.99, hue)) * smooth(0.05, 0.12, sat) * (1 - smooth(0.82, 0.9, sat)) * smooth(18, 34, lum);
function blurMasked(v, m, sz, R, passes = 3) {   // a box blur of v weighted by m (so nothing outside the mask leaks in)
  const a = new Float32Array(v.length), w = new Float32Array(v.length), t = new Float32Array(v.length), u = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) { a[i] = v[i] * m[i]; w[i] = m[i]; }
  for (const arr of [a, w]) for (let pass = 0; pass < passes; pass++) {
    for (let y = 0; y < sz; y++) { let s = 0, c = 0; const row = y * sz; for (let x = -R; x < sz; x++) { if (x + R < sz) { s += arr[row + x + R]; c++; } if (x - R - 1 >= 0) { s -= arr[row + x - R - 1]; c--; } if (x >= 0) t[row + x] = s / c; } }
    for (let x = 0; x < sz; x++) { let s = 0, c = 0; for (let y = -R; y < sz; y++) { if (y + R < sz) { s += t[(y + R) * sz + x]; c++; } if (y - R - 1 >= 0) { s -= t[(y - R - 1) * sz + x]; c--; } if (y >= 0) arr[y * sz + x] = s / c; } }
  }
  for (let i = 0; i < v.length; i++) u[i] = w[i] > 1e-4 ? a[i] / w[i] : v[i];
  return { v: u, w };
}
const hash2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }

// ---------------------------------------------------------------- the bake
// d: the atlas's sRGB bytes (sz*sz*4), changed in place. tone: [r,g,b] she's painted in. garb: 0..3.
// Returns { skin: Float32 0..1 (how much of each texel is skin), top: Uint8 (her top, sleeves and all) }.
const BASE = new WeakMap();   // per geometry+size: what doesn't depend on tone or garb (the measured paint)
export function bake(d, geo, sk, sz, tone, garb = 0) {
  const R = rasterOf(geo, sk, sz), N = sz * sz;
  const { H, N: Nk, K, A, T, L, F, bx, by, bz, hx, hy, hz, piece, cov } = R;
  // --- what the painting is, texel by texel
  const L0 = new Float32Array(N), hw = new Float32Array(N), lw = new Float32Array(N), cyan = new Float32Array(N), yel = new Float32Array(N), lip = new Float32Array(N);
  for (let q = 0; q < N; q++) {
    const p = q * 4, r = d[p], g = d[p + 1], b = d[p + 2], [hue, sat, lum, mx] = hsl(r, g, b);
    L0[q] = lum; hw[q] = skinHue(hue, sat, lum, r, g, b); lw[q] = looseHue(hue, sat, lum, r, g, b);
    cyan[q] = smooth(0.4, 0.44, hue) * (1 - smooth(0.56, 0.6, hue)) * smooth(0.18, 0.3, sat) * smooth(40, 70, mx);
    yel[q] = sat > 0.45 && hue > 0.1 && hue < 0.2 && mx > 110 ? 1 : 0;
    lip[q] = (hue > 0.93 || hue < 0.035) * smooth(0.3, 0.45, sat) * smooth(40, 70, lum);
  }
  // --- where skin is: by bone (head and neck but not her eyes, brows or scalp; hands and forearms), the colour test only at the edges
  const skin = new Float32Array(N), core = new Float32Array(N);
  for (let q = 0; q < N; q++) {
    if (!cov[q]) continue;
    const pk = piece[q], head = pk ? 0 : Math.min(1, H[q]), hand = Math.min(1, K[q]);
    const c = clamp(head + hand * (garb === 2 ? smooth(0.5, 0.53, Math.abs(bx[q])) : 1), 0, 1);   // (a long sleeve covers the forearm to the wrist)
    core[q] = c;
    let edge = Math.max(hw[q], (Nk[q] + A[q]) * lw[q]);
    edge = Math.min(1, edge);
    skin[q] = pk ? 0 : Math.max(c * (1 - 0.85 * cyan[q]), edge * (1 - c));
  }
  // --- garments (the regions to repaint as cloth)
  const top = new Uint8Array(N), fab = new Float32Array(N), pants = new Float32Array(N);
  let topL = 0, topN = 0; const yc = [0, 0, 0]; let yn = 0;
  for (let q = 0; q < N; q++) {
    if (!cov[q] || piece[q]) continue;
    if (T[q] > 0.5 && hw[q] < 0.05 && cyan[q] < 0.1 && L0[q] < 200 && L0[q] > 12 && H[q] < 0.2) { topL += L0[q]; topN++; }
    if (yel[q]) { yc[0] += d[q * 4]; yc[1] += d[q * 4 + 1]; yc[2] += d[q * 4 + 2]; yn++; }
  }
  topL = topN ? topL / topN : 60; const yC = yn ? yc.map(v => v / yn) : [235, 200, 50];
  for (let q = 0; q < N; q++) {
    if (!cov[q] || piece[q]) continue;
    const t = T[q] + A[q] * 0.0, y = by[q], ax = Math.abs(bx[q]);
    const inTop = T[q] > 0.5 && H[q] < 0.3 && Nk[q] < 0.5 && L[q] < 0.5;
    let f = 0;
    if (inTop) {
      const chest = y > 1.205 && ax < 0.085 && bz[q] > 0.0;   // the neckline's skin stays skin
      if (garb === 0) f = y > 1.19 && !chest ? skin[q] : 0;          // crop: only the armholes' skin border
      else f = chest ? 0 : skin[q];                                  // a full top: the midriff and the armholes
      if (cyan[q] > 0.05) f = Math.max(f, cyan[q]);
      top[q] = 1;
    }
    if (garb === 2 && (A[q] > 0.3 || (K[q] > 0.3 && ax < 0.53))) { f = Math.max(f, A[q] > 0.3 ? 1 : smooth(0.535, 0.515, ax)); top[q] = 1; }
    if (garb === 3 && A[q] > 0.3 && ax < 0.235) { f = Math.max(f, smooth(0.24, 0.225, ax)); top[q] = 1; }
    if ((garb === 2 || garb === 3) && A[q] > 0.3 && top[q] === 0 && ax < 0.25) top[q] = 1;
    fab[q] = clamp(f, 0, 1); void t;
    if (!inTop && (L[q] > 0.3 || T[q] > 0.3) && cyan[q] > 0.05) pants[q] = cyan[q];
  }
  // --- skin: one even tone, the painting's fine detail kept, its blotches and seams flattened
  const sm = new Float32Array(N); for (let q = 0; q < N; q++) sm[q] = skin[q] > 0.5 && fab[q] < 0.5 ? 1 : 0;
  const BL = blurMasked(L0, sm, sz, 5, 3).v, BLb = blurMasked(L0, sm, sz, 14, 2).v;
  let ml = 0, mn = 0; for (let q = 0; q < N; q++) if (sm[q] && core[q] > 0.5) { ml += L0[q]; mn++; } ml = mn ? ml / mn : 120;
  const EC = R.eyeC;
  for (let q = 0; q < N; q++) {
    const w = skin[q]; if (w < 0.004 && fab[q] < 0.004 && pants[q] < 0.004 && piece[q] !== 1 && piece[q] !== 2) continue;
    const p = q * 4;
    if (piece[q] === 1 || piece[q] === 2) continue;   // (eyes and brows below)
    if (w > 0.004) {
      const ratio = L0[q] / Math.max(4, BL[q]); let dev = ratio - 1;
      dev *= 0.35 + 0.65 * smooth(0.1, 0.32, Math.abs(dev));   // mottling calmed, real lines (lids, lips, knuckles) kept
      let det = clamp(1 + dev, 0.24, 1.1);
      let sr = 1, sg = 1, sb = 1;
      if (K[q] > 0.3 && H[q] < 0.3) { const lo = clamp(Math.pow(BLb[q] / ml, 0.35), 0.9, 1.22); det *= lo; if (lo > 1.04) { sg *= 0.985; sb *= 0.98; } }   // palms and fingertips a little lighter and pinker
      if (H[q] > 0.5 && hz[q] > 2) {   // the face, shaded by hand (head space, cm)
        const X = hx[q], Y = hy[q], Z = hz[q], ax = Math.abs(X);
        let sh = 1;
        // the nose: shadowed down its sides and under the tip, the nostrils darker, the bridge a touch lighter
        sh *= 1 - 0.13 * smooth(0.6, 1.4, ax) * (1 - smooth(1.9, 2.8, ax)) * smooth(3.4, 4.6, Y) * (1 - smooth(7.5, 9.5, Y)) * smooth(10.6, 11.6, Z);
        sh *= 1 - 0.16 * (1 - smooth(0.4, 1.9, ax)) * smooth(2.9, 3.4, Y) * (1 - smooth(3.9, 4.6, Y));
        sh *= 1 + 0.05 * (1 - smooth(0.2, 0.7, ax)) * smooth(5.5, 7, Y) * (1 - smooth(9, 10.5, Y));
        if (EC) for (const c of EC) {   // the sockets: the lid crease and the corners a shade deeper
          const dx = X - c.x, dy = Y - c.y, r = Math.hypot(dx * 0.9, dy * 1.15);
          sh *= 1 - 0.1 * smooth(1.5, 2.3, r) * (1 - smooth(2.6, 3.8, r)) * (dy > -0.5 ? 1 : 0.55);
          sh *= 1 - 0.06 * (1 - smooth(0.6, 1.6, Math.abs(dx + Math.sign(c.x) * 2.1))) * (1 - smooth(0.3, 1.4, Math.abs(dy)));
        }
        sh *= 1 - 0.07 * smooth(-1.5, -2.4, Y) * (Z > 6 ? 1 : 0);   // under the chin
        // cheeks a little warmer, the forehead a little paler
        const ck = Math.exp(-((ax - 4.4) ** 2 + (Y - 4.6) ** 2) / 4.5);
        sr *= 1 + 0.035 * ck; sg *= 1 - 0.02 * ck; sb *= 1 - 0.015 * ck;
        det *= sh;
      }
      if (H[q] > 0.5 && hz[q] <= 2) { const ear = Math.exp(-((Math.abs(hx[q]) - 7.6) ** 2) / 2) * (1 - smooth(4, 10, Math.abs(hy[q] - 7))); sr *= 1 + 0.03 * ear; sb *= 1 - 0.02 * ear; }
      const lp = H[q] > 0.5 ? lip[q] : 0;
      let cr = tone[0] * det * sr, cg = tone[1] * det * sg, cb = tone[2] * det * sb;
      if (lp > 0.01) { const k = Math.min(1, lp * 1.2); cr = cr * (1 - k) + tone[0] * det * 0.98 * k; cg = cg * (1 - k) + tone[1] * det * 0.8 * k; cb = cb * (1 - k) + tone[2] * det * 0.82 * k; }
      d[p] = d[p] + (Math.min(255, cr) - d[p]) * w; d[p + 1] = d[p + 1] + (Math.min(255, cg) - d[p + 1]) * w; d[p + 2] = d[p + 2] + (Math.min(255, cb) - d[p + 2]) * w;
    }
    if (fab[q] > 0.004) {   // her top's cloth, grey (the dye colours it): a soft knit and the folds the light finds
      const kn = 1 + 0.035 * (vnoise(bx[q] * 900, by[q] * 900) - 0.5) + 0.03 * Math.sin((bx[q] + by[q] * 0.3) * 1400);
      const det = clamp(L0[q] / Math.max(4, BL[q]), 0.85, 1.08);
      let g = topL * kn * det;
      if (garb === 3) {   // a button-up: the placket down the front, its buttons, a breast pocket
        const fx = bx[q], fz = bz[q], fy = by[q];
        if (fz > 0) {
          const pl = 1 - smooth(0.006, 0.009, Math.abs(fx)); g *= 1 - 0.12 * pl * (Math.abs(Math.abs(fx) - 0.0075) < 0.0018 ? 1 : 0.3);
          const bt = Math.abs(fx) < 0.005 ? 1 - smooth(0.0025, 0.004, Math.hypot(fx, ((fy - 1.0) % 0.07 + 0.07) % 0.07 - 0.035)) : 0; g = g * (1 - bt) + Math.min(255, topL * 1.7) * bt;
          const px = fx - 0.065, py = fy - 1.245; if (Math.abs(px) < 0.034 && Math.abs(py) < 0.04) { const e = Math.min(0.034 - Math.abs(px), 0.04 - Math.abs(py)); g *= e < 0.002 ? 0.86 : py > 0.03 ? 0.93 : 1; }
        }
      }
      if (garb === 2 && K[q] > 0.3) g *= 1 - 0.12 * smooth(0.505, 0.525, Math.abs(bx[q]));   // the cuff
      const k = fab[q], v = Math.min(240, g);
      d[p] = d[p] + (v - d[p]) * k; d[p + 1] = d[p + 1] + (v - d[p + 1]) * k; d[p + 2] = d[p + 2] + (v * 1.01 - d[p + 2]) * k;
    }
    if (pants[q] > 0.004) {   // the teal stripes: trouser cloth like the rest of the leg (the dye then colours it)
      const kk = clamp(BLb[q] > 0 ? 1 : 1, 0.8, 1.1), k = pants[q], v = [yC[0] * kk, yC[1] * kk, yC[2] * kk];
      d[p] = d[p] + (v[0] - d[p]) * k; d[p + 1] = d[p + 1] + (v[1] - d[p + 1]) * k; d[p + 2] = d[p + 2] + (v[2] - d[p + 2]) * k;
    }
  }
  // jeans: twill, a darker outer seam, worn lighter at the thighs and knees, the hems darker
  if (garb === 1) for (let q = 0; q < N; q++) {
    if (!cov[q] || piece[q] || !(L[q] > 0.4 || T[q] > 0.3 && by[q] < 1.0)) continue;
    const p = q * 4, [hue, sat, , mx] = hsl(d[p], d[p + 1], d[p + 2]); if (!(sat > 0.45 && hue > 0.1 && hue < 0.2 && mx > 110)) continue;
    const X = bx[q], Y = by[q], Z = bz[q], tw = 1 + 0.05 * Math.sin((Y * 1 + X * 0.6 + Z * 0.6) * 2600);
    const side = Math.abs(Math.abs(Math.atan2(Z, Math.abs(X) - 0.09)) - Math.PI / 2) < 0.12 ? 0.86 : 1;
    const fade = 1 + 0.1 * Math.exp(-((Y - 0.78) ** 2) / 0.006) * (Z > 0 ? 1 : 0.4) + 0.07 * Math.exp(-((Y - 0.5) ** 2) / 0.002) * (Z > 0 ? 1 : 0);
    const k = tw * side * fade * (Y < 0.2 ? 0.88 : 1);
    d[p] = Math.min(255, d[p] * k); d[p + 1] = Math.min(255, d[p + 1] * k); d[p + 2] = Math.min(255, d[p + 2] * k);
  }
  // --- the eyeballs: the iris a size smaller, the white off-white, the upper lid's shadow across the top
  eyesPaint(d, R, sz);
  // --- the brows: soft strokes, fading into the skin at their edges (the skin's colour is the tone the dye scales)
  browsPaint(d, R, sz, tone);
  return { skin, top, core };
}
function eyesPaint(d, R, sz) {
  const { piece, hx, hy } = R, N = sz * sz, ids = [];
  for (let q = 0; q < N; q++) if (piece[q] === 1 && R.cov[q] === 1) ids.push(q);
  if (!ids.length) return;
  // each eye's texels: split by side; the iris is its darkest texels, its middle their centroid (in texel space)
  for (const sgn of [-1, 1]) {
    const E = ids.filter(q => Math.sign(hx[q]) === sgn); if (E.length < 10) continue;
    const L = E.map(q => 0.299 * d[q * 4] + 0.587 * d[q * 4 + 1] + 0.114 * d[q * 4 + 2]), srt = L.slice().sort((a, b) => a - b), thr = srt[Math.floor(srt.length * 0.35)];
    let cx = 0, cy = 0, cn = 0, wr = 0, wg = 0, wb = 0, wn = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, hy0 = 1e9, hy1 = -1e9;
    E.forEach((q, i) => { const x = q % sz, y = (q / sz) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); hy0 = Math.min(hy0, hy[q]); hy1 = Math.max(hy1, hy[q]); if (L[i] <= thr) { cx += x; cy += y; cn++; } else if (L[i] > srt[Math.floor(srt.length * 0.8)]) { wr += d[q * 4]; wg += d[q * 4 + 1]; wb += d[q * 4 + 2]; wn++; } });
    if (!cn) continue; cx /= cn; cy /= cn; const white = wn ? [wr / wn, wg / wn, wb / wn] : [235, 235, 235];
    const W = x1 - x0 + 3, Hh = y1 - y0 + 3, src = new Float32Array(W * Hh * 3);
    for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { const xx = clamp(x0 - 1 + x, 0, sz - 1), yy = clamp(y0 - 1 + y, 0, sz - 1), q = (yy * sz + xx) * 4, o = (y * W + x) * 3; src[o] = d[q]; src[o + 1] = d[q + 1]; src[o + 2] = d[q + 2]; }
    const samp = (x, y) => {   // bilinear, texel space; off the island: the white
      const u = x - (x0 - 1), v = y - (y0 - 1); if (u < 0 || v < 0 || u > W - 1.001 || v > Hh - 1.001) return white;
      const i0 = Math.floor(u), j0 = Math.floor(v), fu = u - i0, fv = v - j0, o = (a, b, c) => src[((j0 + b) * W + i0 + a) * 3 + c];
      return [0, 1, 2].map(c => (o(0, 0, c) * (1 - fu) + o(1, 0, c) * fu) * (1 - fv) + (o(0, 1, c) * (1 - fu) + o(1, 1, c) * fu) * fv);
    };
    const Z = 1 / 0.8;   // the painted iris, drawn 20% smaller about its own middle
    for (const q of E) {
      const x = q % sz, y = (q / sz) | 0, sx = cx + (x - cx) * Z, sy = cy + (y - cy) * Z; let c = samp(sx, sy);
      const lum = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
      if (lum > 150) c = [c[0] * 0.92, c[1] * 0.895, c[2] * 0.87];   // the white isn't paper white
      const up = smooth(0.45, 1, (hy[q] - hy0) / Math.max(0.01, hy1 - hy0));   // the upper lid's shadow
      const k = 1 - 0.32 * up, p = q * 4;
      d[p] = c[0] * k; d[p + 1] = c[1] * k; d[p + 2] = c[2] * k;
    }
  }
}
function browsPaint(d, R, sz, tone) {
  const { piece, hx, hy } = R, N = sz * sz;
  for (const sgn of [-1, 1]) {
    const E = []; for (let q = 0; q < N; q++) if (piece[q] === 2 && Math.sign(hx[q]) === sgn) E.push(q);
    if (E.length < 6) continue;
    let x0 = 1e9, x1 = -1e9; for (const q of E) { x0 = Math.min(x0, hx[q]); x1 = Math.max(x1, hx[q]); }
    const NB = 12, lo = new Float32Array(NB).fill(1e9), hi = new Float32Array(NB).fill(-1e9), bin = x => clamp(Math.floor((x - x0) / Math.max(0.01, x1 - x0) * NB), 0, NB - 1);
    for (const q of E) { const b = bin(hx[q]); lo[b] = Math.min(lo[b], hy[q]); hi[b] = Math.max(hi[b], hy[q]); }
    for (let b = 0; b < NB; b++) if (lo[b] > hi[b]) { lo[b] = lo[Math.max(0, b - 1)]; hi[b] = hi[Math.max(0, b - 1)]; }
    for (const q of E) {
      const X = hx[q], Y = hy[q], b = bin(X), mid = (lo[b] + hi[b]) / 2, hh = Math.max(0.05, (hi[b] - lo[b]) / 2);
      const along = sgn < 0 ? (x1 - X) / Math.max(0.01, x1 - x0) : (X - x0) / Math.max(0.01, x1 - x0);   // 0 at the nose end, 1 at the tail
      const across = Math.abs(Y - mid + 0.12 * hh) / hh, width = 0.85 - 0.45 * smooth(0.55, 1, along);
      const ang = (0.9 - 1.1 * along) * sgn, s = Math.sin(((X * Math.cos(ang) + Y * Math.sin(ang)) * 9.5) + vnoise(X * 3, Y * 3) * 3);
      const dens = (1 - smooth(width * 0.45, width, across)) * (0.72 + 0.28 * s) * (0.55 + 0.45 * smooth(0.0, 0.25, along)) * (1 - 0.35 * smooth(0.8, 1, along));
      const hair = [62, 46, 36], k = clamp(dens, 0, 0.92), p = q * 4;
      d[p] = tone[0] * (1 - k) + hair[0] * k; d[p + 1] = tone[1] * (1 - k) + hair[1] * k; d[p + 2] = tone[2] * (1 - k) + hair[2] * k;
    }
  }
}

// ---------------------------------------------------------------- [w10] her skin's finish: pores and a roughness by part
// One normal map and one roughness map per atlas (desktop: the normal map; everywhere: the roughness).
const FIN = new WeakMap();
export function finishMaps(src, geo, sk, sz, skin, top, phone) {
  const key = src.map && src.map.image; let byG = FIN.get(key); if (!byG) FIN.set(key, byG = new Map());
  const gk = (top ? Array.prototype.reduce.call(top, (a, v, i) => v ? (a + i * 7) % 1000003 : a, 0) : 0) + (phone ? 'm' : '');
  if (byG.has(gk)) return byG.get(gk);
  const R = rasterOf(geo, sk, sz), N = sz * sz, out = {};
  // roughness (green channel): skin 0.52-0.62 (the T-zone and lips glossier), cloth matte, the rest as it was
  if (src.roughnessMap && src.roughnessMap.image) {
    const im = src.roughnessMap.image, cv = document.createElement('canvas'); cv.width = cv.height = sz; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, sz, sz);
    const D = g.getImageData(0, 0, sz, sz), d = D.data;
    for (let q = 0; q < N; q++) {
      const p = q * 4, s = skin[q], rf = d[p + 1] / 255 * (src.roughness ?? 1);
      let r = rf;
      if (s > 0.01) { let sr = 0.6; if (R.H[q] > 0.5 && R.hz[q] > 2) { const ax = Math.abs(R.hx[q]), Y = R.hy[q]; sr -= 0.08 * (1 - smooth(1.2, 2.6, ax)) * smooth(4, 6, Y) * (1 - smooth(15, 17, Y)); sr -= 0.1 * (1 - smooth(1.6, 2.6, ax)) * smooth(0.4, 1.2, Y) * (1 - smooth(2.6, 3.2, Y)); } r = rf + (sr - rf) * s; }
      if (top[q] && s < 0.5) r = Math.max(r, 0.86);
      d[p] = d[p + 1] = d[p + 2] = Math.round(clamp(r, 0, 1) * 255); d[p + 3] = 255;
    }
    g.putImageData(D, 0, 0);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.flipY = src.roughnessMap.flipY; t.wrapS = src.roughnessMap.wrapS; t.wrapT = src.roughnessMap.wrapT;
    out.rough = t;
  }
  // normal map (desktop): the model's own, with pores and fine creases on the skin and a knit on the cloth
  if (!phone) {
    const NS = 1024, sc = NS / sz, h = new Float32Array(NS * NS);
    const rnd = (() => { let a = 99173; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; })();
    const skinAt = (x, y) => skin[Math.min(sz - 1, (y / sc) | 0) * sz + Math.min(sz - 1, (x / sc) | 0)];
    for (let n = 0; n < 52000; n++) {   // pores: little pits, only on skin
      const cx = rnd() * NS, cy = rnd() * NS; if (skinAt(cx, cy) < 0.5) continue;
      const r = 0.6 + rnd() * 0.9, dd = 0.35 + rnd() * 0.45;
      for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) { if (x < 0 || y < 0 || x >= NS || y >= NS) continue; const qq = Math.hypot(x - cx, y - cy) / r; if (qq < 1) h[y * NS + x] -= dd * (1 - qq * qq); }
    }
    for (let y = 0; y < NS; y++) for (let x = 0; x < NS; x++) {
      const q = ((y / sc) | 0) * sz + ((x / sc) | 0);
      if (top[q] && skin[q] < 0.5 || R.L[q] > 0.5 && skin[q] < 0.5) h[y * NS + x] += 0.22 * Math.sin(x * 1.9) * Math.sin(y * 1.9 + Math.sin(x * 0.7));   // a knit / a weave
      else if (skin[q] > 0.5) h[y * NS + x] += (hash2(x, y) - 0.5) * 0.12;
    }
    const nm = src.normalMap && src.normalMap.image, cv = document.createElement('canvas'); cv.width = cv.height = NS; const g = cv.getContext('2d', { willReadFrequently: true });
    if (nm) g.drawImage(nm, 0, 0, NS, NS); else { g.fillStyle = 'rgb(128,128,255)'; g.fillRect(0, 0, NS, NS); }
    const D = g.getImageData(0, 0, NS, NS), d = D.data, Hh = (x, y) => h[clamp(y, 0, NS - 1) * NS + clamp(x, 0, NS - 1)];
    for (let y = 0; y < NS; y++) for (let x = 0; x < NS; x++) {
      const p = (y * NS + x) * 4, nx = (Hh(x - 1, y) - Hh(x + 1, y)) * 0.9, ny = (Hh(x, y - 1) - Hh(x, y + 1)) * 0.9;
      if (nx === 0 && ny === 0) continue;
      let ox = d[p] / 127.5 - 1 + nx, oy = d[p + 1] / 127.5 - 1 + ny, oz = d[p + 2] / 127.5 - 1; const l = Math.hypot(ox, oy, oz) || 1; ox /= l; oy /= l; oz /= l;
      d[p] = (ox * 0.5 + 0.5) * 255; d[p + 1] = (oy * 0.5 + 0.5) * 255; d[p + 2] = (oz * 0.5 + 0.5) * 255;
    }
    g.putImageData(D, 0, 0);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; const s0 = src.normalMap; if (s0) { t.flipY = s0.flipY; t.wrapS = s0.wrapS; t.wrapT = s0.wrapT; } else t.flipY = src.map.flipY;
    t.anisotropy = 4; out.nrm = t;
  }
  byG.set(gk, out); return out;
}
// the mask looks.js's dye reads: r her top (sleeves and all), g her head, b her feet, a her skin
export function maskTexture(MK, skin, top, sz, like) {
  const cv = document.createElement('canvas'); cv.width = cv.height = sz; const g = cv.getContext('2d'), D = g.createImageData(sz, sz), d = D.data;
  for (let q = 0, p = 0; q < sz * sz; q++, p += 4) { d[p] = top[q] ? 255 : MK.torso[p + 3]; d[p + 1] = MK.head[p + 3]; d[p + 2] = MK.feet ? MK.feet[p + 3] : 0; d[p + 3] = Math.round(clamp(skin[q], 0, 1) * 255); }
  g.putImageData(D, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.flipY = like.flipY; t.colorSpace = THREE.NoColorSpace; t.wrapS = like.wrapS; t.wrapT = like.wrapT; t.premultiplyAlpha = false;
  return t;
}
// debug: the raster as pictures
export function debugRaster(geo, sk, sz) {
  const R = rasterOf(geo, sk, sz), N = sz * sz, mk = f => { const cv = document.createElement('canvas'); cv.width = cv.height = sz; const g = cv.getContext('2d'), D = g.createImageData(sz, sz); for (let q = 0; q < N; q++) { const c = f(q); D.data.set([c[0], c[1], c[2], 255], q * 4); } g.putImageData(D, 0, 0); return cv.toDataURL(); };
  return {
    cls: mk(q => R.cov[q] ? [R.H[q] * 255 + R.F[q] * 255, R.K[q] * 255 + R.T[q] * 200 + R.L[q] * 100, R.A[q] * 255 + R.T[q] * 120 + R.N[q] * 255 + R.piece[q] * 80] : [0, 0, 0]),
    by: mk(q => R.cov[q] ? [clamp((R.by[q] - 0.9) / 0.5, 0, 1) * 255, clamp(Math.abs(R.bx[q]) / 0.6, 0, 1) * 255, R.bz[q] > 0 ? 255 : 0] : [0, 0, 0]),
  };
}
