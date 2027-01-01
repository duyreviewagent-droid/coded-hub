// Mountain-Of-Death? — the mountain: a winding trail cut into a cliff face, endless and streamed in chunks.
// Left of the trail a rock wall climbs away; right of it the ground drops into a valley far below.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------- noise
export function hash2(x, y, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h & 0xffffff) / 16777216;
}
export function vnoise(x, y, s, period = 0) {
  const fx = Math.floor(x), fy = Math.floor(y);
  let xi = fx, yi = fy, xi1 = fx + 1, yi1 = fy + 1;
  if (period > 0) { const m = v => ((v % period) + period) % period; xi = m(xi); yi = m(yi); xi1 = m(xi1); yi1 = m(yi1); }
  const xf = x - fx, yf = y - fy, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, s), b = hash2(xi1, yi, s), c = hash2(xi, yi1, s), d = hash2(xi1, yi1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, oct, s = 1, period = 0) {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let o = 0; o < oct; o++) { sum += amp * vnoise(x * f, y * f, s + o * 17, period ? period * f : 0); norm += amp; amp *= 0.5; f *= 2; }
  return sum / norm;
}
export function rng(seed) {   // mulberry32
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.r = (lo, hi) => lo + (hi - lo) * f();
  return f;
}
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- the mountain's shape
export const PATH_HALF = 5.0;      // half width of the trail
export const EDGE = PATH_HALF + 0.9; // past this (to the right) there is nothing under you
export const CHUNK = 60;
export const pathX = z => 22 * Math.sin(z * 0.0045) + 9 * Math.sin(z * 0.013 + 1.3) + 3 * Math.sin(z * 0.031);
export const pathSlope = z => pathX(z + 0.5) - pathX(z - 0.5);
export const baseY = z => -z * 0.10 + 6 * Math.sin(z * 0.004);
export function height(x, z) {
  const d = x - pathX(z);
  let h = baseY(z) + (fbm(x * 0.18, z * 0.18, 2, 5) - 0.5) * 0.25;
  const t = Math.max(0, Math.abs(d) - (PATH_HALF + 0.8));
  if (t > 0) {
    const n = fbm(x * 0.035, z * 0.035, 5, 9), n2 = fbm(x * 0.12, z * 0.12, 3, 13) - 0.5;
    if (d < 0) h += 48 * (1 - Math.exp(-t / 16)) + t * 0.45 + (n - 0.3) * t * 0.9 + n2 * Math.min(t, 10) * 0.6;
    else h -= 55 * (1 - Math.exp(-t / 9)) + t * 0.8 - (n - 0.4) * t * 0.5 - n2 * Math.min(t, 10) * 0.5;
  }
  return h;
}
const tmpN = new THREE.Vector3();
export function normal(x, z, out = tmpN) {
  const e = 0.6;
  return out.set(height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)).normalize();
}

// ---------------------------------------------------------------- procedural textures (tileable)
function canvasTex(n, fn, srgb) {
  const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), img = g.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const [r, gg, b] = fn(x, y), o = (y * n + x) * 4; img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = b; img.data[o + 3] = 255; }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function detailTextures() {
  const n = 256, P = 16, h = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = fbm(x / n * P, y / n * P, 5, 3, P);
  const albedo = canvasTex(n, (x, y) => { const v = Math.max(0, Math.min(255, 205 + (h[y * n + x] - 0.5) * 110)); return [v, v, v]; }, true);
  const nrm = canvasTex(n, (x, y) => {
    const l = h[y * n + (x + n - 1) % n], r = h[y * n + (x + 1) % n], u = h[((y + n - 1) % n) * n + x], d = h[((y + 1) % n) * n + x];
    const v = new THREE.Vector3((l - r) * 6, (u - d) * 6, 1).normalize();
    return [(v.x * 0.5 + 0.5) * 255, (v.y * 0.5 + 0.5) * 255, (v.z * 0.5 + 0.5) * 255];
  }, false);
  return { albedo, nrm };
}
export const TEX = detailTextures();

export const MAT = {
  ground: new THREE.MeshStandardMaterial({ vertexColors: true, map: TEX.albedo, normalMap: TEX.nrm, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.86, metalness: 0 }),
  rock: new THREE.MeshStandardMaterial({ color: 0x6e6965, map: TEX.albedo, normalMap: TEX.nrm, normalScale: new THREE.Vector2(1.6, 1.6), roughness: 0.92 }),
  bark: new THREE.MeshStandardMaterial({ color: 0x4a3426, map: TEX.albedo, normalMap: TEX.nrm, normalScale: new THREE.Vector2(2, 2), roughness: 0.95 }),
  snow: new THREE.MeshStandardMaterial({ color: 0xeef2f8, map: TEX.albedo, roughness: 0.75 }),
  crack: new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.5 }),
  ice: new THREE.MeshStandardMaterial({ color: 0x86aac0, roughness: 0.12, metalness: 0.05 }),
  needles: new THREE.MeshStandardMaterial({ color: 0x1b3524, roughness: 0.9 }),
  tree: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
  peak: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }),
};

// ---------------------------------------------------------------- terrain chunk
export function chunkMesh(k) {
  const z0 = -k * CHUNK, dz = 1.5, dx = 2.0, rows = Math.round(CHUNK / dz) + 1;
  const cmid = pathX(z0 - CHUNK / 2), xmin = Math.floor((cmid - 110) / dx) * dx, cols = Math.round(220 / dx) + 1;
  const pos = new Float32Array(rows * cols * 3), nor = new Float32Array(rows * cols * 3), col = new Float32Array(rows * cols * 3), uv = new Float32Array(rows * cols * 2);
  const n = new THREE.Vector3();
  let p = 0, q = 0;
  for (let j = 0; j < rows; j++) {
    const z = z0 - j * dz, c = pathX(z);
    for (let i = 0; i < cols; i++, p += 3, q += 2) {
      const x = xmin + i * dx, y = height(x, z);
      normal(x, z, n);
      pos[p] = x; pos[p + 1] = y; pos[p + 2] = z;
      nor[p] = n.x; nor[p + 1] = n.y; nor[p + 2] = n.z;
      uv[q] = x * 0.22; uv[q + 1] = z * 0.22;
      const slope = 1 - n.y, nv = fbm(x * 0.07, z * 0.07, 3, 21);
      const rock = smooth(0.30 + nv * 0.15, 0.55 + nv * 0.15, slope);
      let r = 0.9 * (0.94 + nv * 0.1), g = 0.93 * (0.94 + nv * 0.1), b = 0.98 * (0.94 + nv * 0.1);
      const rr = 0.30 * (0.8 + nv * 0.5), rg = 0.28 * (0.8 + nv * 0.5), rb = 0.27 * (0.8 + nv * 0.5);
      r = r * (1 - rock) + rr * rock; g = g * (1 - rock) + rg * rock; b = b * (1 - rock) + rb * rock;
      const d = Math.abs(x - c);
      if (d < PATH_HALF + 0.8) {   // packed, dirty snow on the trail itself
        const tr = (1 - smooth(PATH_HALF - 1.5, PATH_HALF + 0.8, d)) * 0.7, tv = 0.9 + fbm(x * 0.6, z * 0.6, 2, 4) * 0.2;
        r = r * (1 - tr) + 0.72 * tv * tr; g = g * (1 - tr) + 0.70 * tv * tr; b = b * (1 - tr) + 0.68 * tv * tr;
      }
      col[p] = r; col[p + 1] = g; col[p + 2] = b;
    }
  }
  const idx = new Uint32Array((rows - 1) * (cols - 1) * 6);
  let o = 0;
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
    const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
    idx[o++] = a; idx[o++] = b; idx[o++] = c; idx[o++] = b; idx[o++] = d; idx[o++] = c;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  const m = new THREE.Mesh(geo, MAT.ground);
  m.receiveShadow = true; m.castShadow = true;
  return m;
}

// ---------------------------------------------------------------- props
function colored(geo, hex) {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo.index ? geo.toNonIndexed() : geo;
}
export const TREE_GEO = (() => {
  const parts = [colored(new THREE.CylinderGeometry(0.18, 0.26, 3.2, 8).translate(0, 1.6, 0), 0x3b2a1e)];
  for (let k = 0; k < 5; k++) {
    const f = k / 4, h = 2.6 - f * 0.8, y = 2.0 + f * 5.2;
    parts.push(colored(new THREE.ConeGeometry(2.4 - f * 1.6, h, 12).translate(0, y, 0), 0x183222));
    parts.push(colored(new THREE.ConeGeometry(2.0 - f * 1.4, h * 0.38, 12).translate(0, y + h * 0.33, 0), 0xdde6ee));
  }
  for (const p of parts) { p.deleteAttribute('uv'); }
  return mergeGeometries(parts);
})();

function rockGeometry(seed) {
  const g = new THREE.IcosahedronGeometry(1, 4);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let r = 0.75 + fbm(v.x * 1.6 + 5, v.y * 1.6 + v.z * 1.3 + 5, 4, seed) * 0.55;
    if (v.y < -0.2) r *= 0.85 + (v.y + 1) * 0.18;
    p.setXYZ(i, v.x * r * 1.15, v.y * r * 0.78, v.z * r);
  }
  g.computeVertexNormals();
  g.computeBoundingBox();
  return g;
}
export const ROCKS = Array.from({ length: 6 }, (_, i) => rockGeometry(100 + i * 7));

export function peakMesh(seed, H, R) {
  const rings = 28, segs = 72, pos = [], col = [];
  const hp = (r, a) => {
    const t = r / R, n = fbm(Math.cos(a) * 3 + seed, Math.sin(a) * 3 + t * 4, 4, seed);
    const ridge = 1 - Math.abs(fbm(Math.cos(a) * 7 + 50, Math.sin(a) * 7 + t * 9, 4, seed + 3) * 2 - 1);
    return new THREE.Vector3(Math.cos(a) * r, H * Math.pow(Math.max(0, 1 - t), 1.5) * (0.65 + n * 0.5 + ridge * 0.25), Math.sin(a) * r);
  };
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= segs; j++) {
    const v = hp(i / rings * R, j / segs * Math.PI * 2); pos.push(v.x, v.y, v.z);
  }
  const idx = [];
  for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) { const a = i * (segs + 1) + j, b = a + 1, c = a + segs + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const nm = g.attributes.normal;
  for (let i = 0; i < nm.count; i++) {
    const y = pos[i * 3 + 1], slope = 1 - Math.abs(nm.getY(i));
    const s = smooth(H * 0.45 - 20, H * 0.45 + 20, y) * (1 - smooth(0.55, 0.8, slope));
    col.push(0.32 * (1 - s) + 0.93 * s, 0.31 * (1 - s) + 0.95 * s, 0.33 * (1 - s) + 0.98 * s);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return new THREE.Mesh(g, MAT.peak);
}

// ---------------------------------------------------------------- sky (also lights the scene as an environment map)
export function skyMesh(sunDir) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sun: { value: sunDir.clone().normalize() } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 sun; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir); float h = d.y;
        vec3 zen = vec3(0.10, 0.30, 0.68), hor = vec3(0.70, 0.80, 0.92), low = vec3(0.62, 0.68, 0.76);
        vec3 c = h > 0.0 ? mix(hor, zen, pow(h, 0.55)) : mix(hor, low, pow(min(1.0, -h * 4.0), 0.7));
        float s = max(dot(d, sun), 0.0);
        c += vec3(1.0, 0.85, 0.65) * (pow(s, 8.0) * 0.25 + pow(s, 64.0) * 0.6) + vec3(1.0, 0.97, 0.9) * smoothstep(0.9993, 0.9997, s) * 6.0;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(5000, 32, 16), m);
  s.frustumCulled = false; s.renderOrder = -10;
  return s;
}
