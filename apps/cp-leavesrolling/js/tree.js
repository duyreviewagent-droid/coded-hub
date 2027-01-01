// LEAVES-rolling — trees, grown procedurally from a seed.
// Wood: tapered tubes along curved branches (real bark photos, Poly Haven CC0, or painted barks).
// Leaves: one atlas drawn on a canvas — for each species a twig "sprig" (what grows on the tree)
// and a single leaf (what falls and gets raked). Every leaf is an instance of one quad.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SPECIES, TIER, VARIANTS, speciesById } from './data.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
export function rng(seed) { let s = (seed >>> 0) || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// ---------------------------------------------------------------- leaf atlas
export const SHAPES = ['birch', 'oak', 'heart', 'maple', 'willow', 'oval', 'fan', 'round', 'fine', 'blossom', 'bells', 'lance', 'sword', 'needle'];
const COLS = 8, ROWS = 4, TILE = 256;
export const TILE_UV = new THREE.Vector2(1 / COLS, 1 / ROWS);
// sprig tiles fill rows 0–1, single leaves rows 2–3 (uv origin is bottom-left, canvas origin top-left)
export function tileUV(shape, single) {
  const i = SHAPES.indexOf(shape) + (single ? 16 : 0), col = i % COLS, row = Math.floor(i / COLS);
  return [col / COLS, 1 - (row + 1) / ROWS];
}

// a leaf outline, pointing up the canvas from (0,0), length 1 — returns polygon points
function outline(shape) {
  const P = [], N = 90;
  const prof = (w, opt = {}) => {   // width profile along the midrib, mirrored
    const L = [], R = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N; let x = w(t);
      if (opt.teeth) x *= 1 + opt.teeth * (i % 4 < 2 ? 1 : -1) * Math.sin(Math.PI * t);
      L.push([-x, -t]); R.push([x, -t]);
    }
    return R.concat(L.reverse());
  };
  const polar = (rf, a0 = -Math.PI * 0.5, cx = 0, cy = -0.45, sc = 0.55) => {   // r(θ) around a centre
    for (let i = 0; i <= 240; i++) { const a = a0 + i / 240 * Math.PI * 2, r = rf(a); P.push([cx + Math.cos(a) * r * sc, cy + Math.sin(a) * r * sc]); }
    return P;
  };
  const s = (t, p = 1) => Math.pow(Math.sin(Math.PI * clamp(t, 0, 1)), p);
  switch (shape) {
    case 'birch': return prof(t => 0.36 * Math.pow(t, 0.35) * Math.pow(1 - t, 0.9) * 1.9, { teeth: 0.06 });
    case 'oval': return prof(t => 0.3 * s(t, 0.75) * (1 - 0.2 * t));
    case 'round': return prof(t => 0.46 * s(Math.pow(t, 0.8), 0.6), { teeth: 0.03 });
    case 'willow': return prof(t => 0.075 * s(t, 0.8));
    case 'lance': return prof(t => 0.11 * s(Math.pow(t, 0.7), 0.9));
    case 'sword': return prof(t => 0.07 * (t < 0.9 ? 1 : (1 - t) / 0.1) * (0.6 + 0.4 * Math.min(1, t * 6)));
    case 'oak': return prof(t => (0.1 + 0.27 * s(t, 0.6)) * (1 + 0.42 * Math.sin(t * Math.PI * 9 - 0.6)) * (t > 0.06 ? 1 : t / 0.06));
    case 'heart': return prof(t => 0.5 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 1.1) * (t < 0.12 ? 0.75 + 2 * t : 1) * (1 - 0.15 * t), { teeth: 0.035 });
    case 'maple': return polar(a => { const b = a + Math.PI / 2, lobe = Math.pow(Math.abs(Math.cos(2.5 * b)), 0.7); const back = Math.abs(Math.sin(b * 0.5)) > 0.93 ? 0.35 : 1; return (0.42 + 0.58 * lobe) * back * (1 + 0.04 * Math.sin(b * 30)); });
    case 'fine': return polar(a => { const b = a + Math.PI / 2, lobe = Math.pow(Math.abs(Math.cos(3.5 * b)), 2.6); const back = Math.abs(Math.sin(b * 0.5)) > 0.9 ? 0.3 : 1; return (0.18 + 0.82 * lobe) * back * (1 + 0.05 * Math.sin(b * 44)); });
    case 'fan': return polar(a => { const b = a + Math.PI / 2; const w = Math.abs(Math.sin(b * 0.5)); if (w > 0.78) return 0.08 + (1 - w) * 0.4; const notch = Math.abs(b - Math.PI) < 0.1 ? 0.7 : 1; return (0.95 + 0.05 * Math.sin(b * 60)) * notch; }, -Math.PI * 0.5, 0, -0.08, 0.8);
    case 'blossom': return polar(a => { const p = Math.abs(Math.cos(2.5 * (a + Math.PI / 2))); const notch = 1 - 0.18 * Math.pow(Math.max(0, Math.cos(5 * (a + Math.PI / 2) * 2)), 30); return (0.35 + 0.65 * Math.pow(p, 0.45)) * notch; }, 0, 0, -0.5, 0.5);
    default: return prof(t => 0.3 * s(t));
  }
}
// draw one leaf (or blossom) into a context at x,y, length L, rotation a; shade 0..1 lightness
function drawLeaf(g, shape, x, y, L, a, shade = 1, rnd = Math.random) {
  g.save(); g.translate(x, y); g.rotate(a); g.scale(L, L);
  if (shape === 'needle') {   // a bundle of five needles
    for (let i = 0; i < 5; i++) {
      const ang = (i - 2) * 0.13 + (rnd() - 0.5) * 0.08, len = 0.9 + rnd() * 0.15;
      g.strokeStyle = `rgb(${200 * shade | 0},${215 * shade | 0},${205 * shade | 0})`; g.lineWidth = 0.035; g.lineCap = 'round';
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(Math.sin(ang) * 0.4, -0.5, Math.sin(ang) * len, -Math.cos(ang) * len); g.stroke();
    }
    g.fillStyle = '#7a6a55'; g.fillRect(-0.04, -0.06, 0.08, 0.1);
    g.restore(); return;
  }
  if (shape === 'bells') {   // jacaranda: a loose cluster of trumpet flowers
    for (let i = 0; i < 6; i++) {
      const bx = (rnd() - 0.5) * 0.55, by = -0.2 - rnd() * 0.65, ba = (rnd() - 0.5) * 1.6;
      g.save(); g.translate(bx, by); g.rotate(ba);
      const gr = g.createLinearGradient(0, 0, 0, -0.32); gr.addColorStop(0, `rgb(${150 * shade | 0},${150 * shade | 0},${160 * shade | 0})`); gr.addColorStop(1, `rgb(${245 * shade | 0},${240 * shade | 0},${250 * shade | 0})`);
      g.fillStyle = gr; g.beginPath(); g.moveTo(-0.04, 0); g.quadraticCurveTo(-0.07, -0.2, -0.15, -0.32); g.quadraticCurveTo(0, -0.38, 0.15, -0.32); g.quadraticCurveTo(0.07, -0.2, 0.04, 0); g.closePath(); g.fill();
      g.restore();
    }
    g.restore(); return;
  }
  const pts = outline(shape);
  const isFlower = shape === 'blossom';
  // body: lighter along the midrib, darker toward the edge (gives the blade some curvature)
  const gr = isFlower ? g.createRadialGradient(0, -0.5, 0.02, 0, -0.5, 0.55) : g.createLinearGradient(-0.35, 0, 0.35, 0);
  const c = v => `rgb(${v * shade | 0},${v * shade | 0},${v * shade | 0})`;
  if (isFlower) { gr.addColorStop(0, c(170)); gr.addColorStop(0.25, c(255)); gr.addColorStop(1, c(232)); }
  else { gr.addColorStop(0, c(178)); gr.addColorStop(0.5, c(238)); gr.addColorStop(1, c(170)); }
  g.fillStyle = gr; g.beginPath(); pts.forEach(([px, py], i) => i ? g.lineTo(px, py) : g.moveTo(px, py)); g.closePath(); g.fill();
  g.strokeStyle = c(120); g.lineWidth = 0.012; g.stroke();
  g.save(); g.clip();
  if (isFlower) {   // stamens
    for (let i = 0; i < 14; i++) { const aa = rnd() * 6.28, rr = 0.06 + rnd() * 0.08; g.fillStyle = c(110); g.beginPath(); g.arc(Math.cos(aa) * rr, -0.5 + Math.sin(aa) * rr, 0.012, 0, 6.28); g.fill(); }
  } else {
    // veins: midrib and side veins (palmate leaves radiate from the stalk)
    g.strokeStyle = c(150); g.lineCap = 'round';
    const palm = shape === 'maple' || shape === 'fine' || shape === 'fan';
    if (palm) {
      const n = shape === 'fan' ? 22 : shape === 'fine' ? 7 : 5;
      for (let i = 0; i < n; i++) { const aa = -Math.PI / 2 + (i - (n - 1) / 2) * (shape === 'fan' ? 0.07 : shape === 'fine' ? 0.9 : 1.25); g.lineWidth = shape === 'fan' ? 0.006 : 0.016; g.beginPath(); g.moveTo(0, -0.02); g.lineTo(Math.cos(aa) * 0.9, -0.45 + Math.sin(aa) * 0.9 + 0.45); g.stroke(); }
    } else {
      g.lineWidth = 0.02; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -1); g.stroke();
      const side = shape === 'willow' || shape === 'sword' ? 0 : shape === 'lance' ? 7 : 9;
      g.lineWidth = 0.008;
      for (let i = 1; i <= side; i++) { const t = i / (side + 1); for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(0, -t); g.quadraticCurveTo(sx * 0.15, -t - 0.06, sx * 0.5, -t - 0.18); g.stroke(); } }
    }
    // a few blemishes and spots
    for (let i = 0; i < 18; i++) { g.fillStyle = `rgba(0,0,0,${0.04 + rnd() * 0.06})`; g.beginPath(); g.arc((rnd() - 0.5) * 0.6, -rnd(), 0.004 + rnd() * 0.02, 0, 6.28); g.fill(); }
  }
  g.restore();
  if (!isFlower) { g.strokeStyle = c(115); g.lineWidth = 0.025; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 0.12); g.stroke(); }   // stalk
  g.restore();
}
let atlasTex = null;
export function leafAtlas() {
  if (atlasTex) return atlasTex;
  const c = document.createElement('canvas'); c.width = COLS * TILE; c.height = ROWS * TILE;
  const g = c.getContext('2d');
  SHAPES.forEach((shape, i) => {
    const r = rng(77 + i * 13);
    // sprig: a twig with leaves on alternate sides, some in shadow
    let col = i % COLS, row = Math.floor(i / COLS);
    let ox = col * TILE, oy = row * TILE;
    g.save(); g.beginPath(); g.rect(ox, oy, TILE, TILE); g.clip();
    const flower = shape === 'blossom' || shape === 'bells', needle = shape === 'needle';
    const n = flower ? 7 : needle ? 9 : shape === 'willow' || shape === 'sword' ? 9 : shape === 'fine' || shape === 'maple' ? 5 : 7;
    const L = flower ? 70 : needle ? 70 : shape === 'willow' ? 110 : shape === 'sword' ? 120 : shape === 'fan' ? 72 : shape === 'maple' || shape === 'fine' ? 95 : shape === 'heart' || shape === 'round' ? 74 : 80;
    g.strokeStyle = '#4a4038'; g.lineWidth = 4; g.lineCap = 'round';
    const bx = ox + TILE / 2, by = oy + TILE - 8;
    g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(bx - 10, oy + TILE * 0.5, bx + 6, oy + 30); g.stroke();
    for (let k = 0; k < n; k++) {
      const t = 0.15 + 0.85 * k / (n - 1);
      const px = bx + (Math.sin(t * 3) * 6) - 5 * t, py = by - t * (TILE - 40);
      const side = k % 2 ? 1 : -1;
      const ang = side * (0.6 + r() * 0.5) * (shape === 'willow' ? 0.5 : 1) + (shape === 'willow' ? Math.PI : 0) * 0;
      const shade = 0.68 + r() * 0.32;
      drawLeaf(g, shape, px + side * 4, py, L * (0.75 + r() * 0.3) * (k === n - 1 ? 0.9 : 1), ang + (k === n - 1 ? -ang * 0.8 : 0), shade, r);
    }
    g.restore();
    // single leaf
    const j = i + 16; col = j % COLS; row = Math.floor(j / COLS); ox = col * TILE; oy = row * TILE;
    g.save(); g.beginPath(); g.rect(ox, oy, TILE, TILE); g.clip();
    const single = shape === 'willow' || shape === 'sword' || shape === 'lance' ? 225 : shape === 'needle' ? 200 : shape === 'fan' ? 180 : shape === 'bells' ? 220 : 205;
    drawLeaf(g, shape, ox + TILE / 2, oy + TILE - 18, single, 0, 1, r);
    g.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  atlasTex = t;
  atlasTex.canvas = c;
  return t;
}
// a small image of one tile (for the roll reel and the tree book)
export function tileImage(shape, single = true, tint = '#6a9a3a', size = 96) {
  const src = leafAtlas().canvas, i = SHAPES.indexOf(shape) + (single ? 16 : 0);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  g.drawImage(src, (i % COLS) * TILE, Math.floor(i / COLS) * TILE, TILE, TILE, 0, 0, size, size);
  g.globalCompositeOperation = 'multiply'; g.fillStyle = tint; g.fillRect(0, 0, size, size);
  g.globalCompositeOperation = 'destination-in'; g.drawImage(src, (i % COLS) * TILE, Math.floor(i / COLS) * TILE, TILE, TILE, 0, 0, size, size);
  return c.toDataURL();
}

// ---------------------------------------------------------------- leaf material (sprigs + fallen leaves share it)
export const WIND = { time: { value: 0 }, wind: { value: 1 } };
export function leafMaterial(opts = {}) {
  const m = new THREE.MeshStandardMaterial({ map: leafAtlas(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.62, metalness: 0, envMapIntensity: 0.8 });
  const shake = { value: 0 }, center = { value: new THREE.Vector3() };
  m.userData = { shake, center };
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = WIND.time; sh.uniforms.uWind = WIND.wind; sh.uniforms.uShake = shake; sh.uniforms.uCenter = center;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 aTile; attribute float aSway;
        uniform float uTime, uWind, uShake; uniform vec3 uCenter;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        vMapUv = uv * vec2(${TILE_UV.x}, ${TILE_UV.y}) + aTile;`)
      .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
        ${opts.canopy ? `{ vec3 ip = (instanceMatrix * vec4(0.0,0.0,0.0,1.0)).xyz; vec3 outN = normalize(ip - uCenter + vec3(0.0, 0.6, 0.0));
          transformedNormal = normalize(mix(transformedNormal, normalMatrix * outN, 0.7)); }` : ''}`)
      .replace('#include <project_vertex>', `
        vec4 ip4 = instanceMatrix * vec4(transformed, 1.0);
        float ph = uTime * 1.6 + ip4.x * 0.9 + ip4.z * 0.7 + ip4.y * 0.4;
        float flutter = sin(uTime * 7.0 + ip4.x * 13.0 + ip4.y * 7.0) * 0.35;
        vec3 sway = vec3(sin(ph) + flutter, sin(ph * 1.3) * 0.35, cos(ph * 0.8) + flutter * 0.6) * (0.025 * uWind + uShake * 0.09) * aSway;
        sway += vec3(sin(uTime * 31.0 + ip4.y * 5.0), 0.0, cos(uTime * 27.0 + ip4.x * 5.0)) * uShake * 0.05 * aSway;
        ip4.xyz += sway;
        vec4 mvPosition = modelViewMatrix * ip4;
        gl_Position = projectionMatrix * mvPosition;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        ${opts.canopy ? 'normal = normalize(vNormal);' : ''}`)   // canopy: no flipping on back faces — the crown shades as one soft mass
      // thin leaves let light through: brighten what's lit from behind
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * 0.2;`);
  };
  m.customProgramCacheKey = () => 'leaf' + (opts.canopy ? 'C' : 'F');
  return m;
}
export function leafDepthMaterial() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafAtlas(), alphaTest: 0.45 });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aTile;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = uv * vec2(${TILE_UV.x}, ${TILE_UV.y}) + aTile;`);
  };
  m.customProgramCacheKey = () => 'leafDepth';
  return m;
}

// ---------------------------------------------------------------- bark
const texLoader = new THREE.TextureLoader();
const barkCache = {};
function photoBark(name) {
  const ld = (f, srgb) => { const t = texLoader.load(`assets/tex/${name}_${f}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { map: ld('diff', true), normalMap: ld('nor'), roughnessMap: ld('arm') };
}
function paintedBark(kind) {
  const W = 512, c = document.createElement('canvas'); c.width = c.height = W;
  const g = c.getContext('2d'), r = rng(kind.length * 31);
  if (kind === 'birch') {   // chalk-white with black horizontal lenticels and dark patches
    g.fillStyle = '#e9e6dc'; g.fillRect(0, 0, W, W);
    for (let i = 0; i < 2500; i++) { const v = 200 + r() * 55 | 0; g.fillStyle = `rgba(${v},${v},${v - 8},0.25)`; g.fillRect(r() * W, r() * W, 2 + r() * 6, 1 + r() * 2); }
    for (let i = 0; i < 110; i++) { g.fillStyle = `rgba(20,18,16,${0.5 + r() * 0.5})`; const w = 8 + r() * 50, h = 1.5 + r() * 4; g.beginPath(); g.ellipse(r() * W, r() * W, w, h, 0, 0, 6.28); g.fill(); }
    for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(30,26,22,${0.55 + r() * 0.3})`; const x = r() * W, y = r() * W; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 7; k++) g.lineTo(x + (r() - 0.5) * 70, y + (r() - 0.5) * 40); g.fill(); }
  } else {                  // rainbow eucalyptus: vertical strips of green, blue, purple, orange, maroon
    const cols = ['#5b9a45', '#9ac35a', '#3e7f8f', '#5d5fa8', '#9a4f8f', '#d27a2f', '#b94a2c', '#7a3a2a', '#c9b64a'];
    for (let x = 0; x < W;) { const w = 10 + r() * 60; g.fillStyle = cols[Math.floor(r() * cols.length)]; g.fillRect(x, 0, w + 2, W); x += w; }
    for (let i = 0; i < 260; i++) { g.fillStyle = cols[Math.floor(r() * cols.length)] + '99'; const x = r() * W, y = r() * W; g.beginPath(); g.ellipse(x, y, 4 + r() * 18, 20 + r() * 90, 0, 0, 6.28); g.fill(); }
    for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.12})`; g.fillRect(r() * W, r() * W, 1, 3 + r() * 10); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return { map: t };
}
export function barkMaterial(kind) {
  if (barkCache[kind]) return barkCache[kind];
  let m;
  const P = (name, color, rough = 1) => { const b = photoBark(name); return new THREE.MeshStandardMaterial({ ...b, color, roughness: rough, normalScale: new THREE.Vector2(1.2, 1.2) }); };
  switch (kind) {
    case 'birch': m = new THREE.MeshStandardMaterial({ ...paintedBark('birch'), roughness: 0.8 }); break;
    case 'rainbow': m = new THREE.MeshStandardMaterial({ ...paintedBark('rainbow'), roughness: 0.55 }); break;
    case 'willow': m = P('bark_willow', 0xb9ad9c); break;
    case 'beech': m = P('bark_willow', 0xa9a8a2); m.normalScale.set(0.35, 0.35); break;     // smooth grey
    case 'cherry': m = P('bark_brown_02', 0x8a5c55); break;                                   // reddish
    case 'dragon': m = P('bark_willow', 0xb8b0a2); m.normalScale.set(0.5, 0.5); break;       // pale and smooth
    case 'bristle': m = P('bark_willow', 0xd8cfc2); m.normalScale.set(2, 2); break;           // weathered silver
    default: m = P('bark_brown_02', 0xffffff);
  }
  barkCache[kind] = m;
  return m;
}

// ---------------------------------------------------------------- tree shapes
// trunk: [length, base radius], levels of branching, kids per level, spread angle (rad), up/droop tendencies
const FORMS = {
  oak:      { trunk: [2.4, 0.26], leader: false, levels: 3, kids: [6, 4, 3], spread: [0.95, 0.75, 0.7], up: [0, 0.35, 0.15, 0.1], droop: [0, 0.15, 0.3, 0.4], len: 3.2, lenK: [0.62, 0.6, 0.6], wobble: 0.22, start: 0.75, leafLevel: 2, sprig: 0.72, spotsPerTwig: 3 },
  round:    { trunk: [2.0, 0.21], leader: false, levels: 3, kids: [5, 4, 3], spread: [0.75, 0.7, 0.65], up: [0, 0.5, 0.25, 0.15], droop: [0, 0.1, 0.2, 0.3], len: 2.8, lenK: [0.65, 0.6, 0.6], wobble: 0.16, start: 0.7, leafLevel: 2, sprig: 0.7, spotsPerTwig: 3 },
  birch:    { trunk: [7.2, 0.15], leader: true, levels: 3, kids: [11, 3, 2], spread: [0.75, 0.6, 0.6], up: [0.1, 0.25, 0.0, -0.25], droop: [0, 0.2, 0.5, 0.8], len: 2.0, lenK: [0.6, 0.65, 0.6], wobble: 0.14, start: 0.3, leafLevel: 2, sprig: 0.7, spotsPerTwig: 3 },
  weeping:  { trunk: [2.6, 0.27], leader: false, levels: 3, kids: [6, 4, 4], spread: [0.8, 0.6, 0.4], up: [0, 0.65, -0.6, -1.4], droop: [0, 0.1, 1.4, 2.2], len: 2.8, lenK: [0.8, 0.85, 0.8], wobble: 0.1, start: 0.85, leafLevel: 2, sprig: 0.95, spotsPerTwig: 4 },
  upright:  { trunk: [7.6, 0.2], leader: true, levels: 3, kids: [12, 3, 2], spread: [0.55, 0.5, 0.55], up: [0.15, 0.7, 0.4, 0.2], droop: [0, 0.05, 0.1, 0.2], len: 2.0, lenK: [0.6, 0.6, 0.6], wobble: 0.14, start: 0.28, leafLevel: 2, sprig: 0.75, spotsPerTwig: 3 },
  spread:   { trunk: [1.4, 0.2], leader: false, levels: 3, kids: [5, 4, 3], spread: [1.15, 0.85, 0.7], up: [0, 0.2, 0.05, 0.05], droop: [0, 0.05, 0.15, 0.25], len: 3.0, lenK: [0.65, 0.6, 0.6], wobble: 0.24, start: 0.8, leafLevel: 2, sprig: 0.8, spotsPerTwig: 3 },
  umbrella: { trunk: [2.4, 0.34], leader: false, fork: true, levels: 4, kids: [3, 2, 2, 2], spread: [0.6, 0.45, 0.4, 0.35], up: [0, 1.2, 1.1, 1.0, 0.9], droop: [0, 0, 0, 0, 0], len: 1.6, lenK: [0.82, 0.8, 0.78, 0.75], wobble: 0.05, start: 1, leafLevel: 4, sprig: 1.0, spotsPerTwig: 5, tuft: true },
  gnarled:  { trunk: [2.2, 0.36], leader: false, levels: 3, kids: [4, 3, 3], spread: [0.9, 0.8, 0.7], up: [0, 0.25, 0.2, 0.2], droop: [0, 0.1, 0.1, 0.2], len: 2.3, lenK: [0.65, 0.6, 0.6], wobble: 0.5, start: 0.6, leafLevel: 2, sprig: 0.6, spotsPerTwig: 4, twist: true },
};

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const tmpQ = new THREE.Quaternion();
function randUnit(r) { const u = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - u * u); return V(Math.cos(a) * s, u, Math.sin(a) * s); }

// grows the skeleton: returns wood geometry and the spots where sprigs hang
export function buildTree(formName, seed) {
  const F = FORMS[formName], r = rng(seed);
  const parts = [], spots = [];
  let maxR = 0, top = 0;
  function branch(origin, dir, len, r0, lvl) {
    const segs = lvl === 0 ? 12 : lvl === 1 ? 7 : 5;
    const pts = [origin.clone()], rads = [r0];
    const p = origin.clone(), d = dir.clone();
    const rEnd = lvl === 0 ? r0 * (F.leader ? 0.12 : 0.55) : r0 * 0.3;
    for (let i = 1; i <= segs; i++) {
      const t = i / segs, step = len / segs;
      d.y += (F.up[lvl] - F.droop[lvl] * t) * step * 0.45;
      d.addScaledVector(randUnit(r), F.wobble * (lvl === 0 ? 0.35 : 1) * Math.sqrt(step));
      if (F.twist) d.applyAxisAngle(V(0, 1, 0), 0.12);
      d.normalize();
      p.addScaledVector(d, step);
      pts.push(p.clone()); rads.push(lerp(r0, rEnd, Math.pow(t, lvl === 0 ? 0.8 : 1)));
      maxR = Math.max(maxR, Math.hypot(p.x, p.z)); top = Math.max(top, p.y);
    }
    parts.push(tube(pts, rads, lvl, lvl === 0 && !F.fork));
    if (lvl < F.levels) {
      const n = F.kids[lvl];
      for (let k = 0; k < n; k++) {
        let t = F.fork ? 1 : lvl === 0 ? lerp(F.start, F.leader ? 0.96 : 1, (k + r() * 0.6) / n) : lerp(0.3, 0.97, (k + r() * 0.8) / n);
        const fi = t * segs, i0 = Math.min(segs - 1, Math.floor(fi)), f = fi - i0;
        const at = pts[i0].clone().lerp(pts[i0 + 1], f), rad = lerp(rads[i0], rads[i0 + 1], f);
        const pd = pts[Math.min(segs, i0 + 1)].clone().sub(pts[i0]).normalize();
        // child direction: tilt away from the parent by `spread`, round it by the golden angle
        const az = k * 2.39996 + r() * 0.7 + lvl;
        const side = V(1, 0, 0); if (Math.abs(pd.x) > 0.9) side.set(0, 0, 1);
        const perp = side.cross(pd).normalize().applyAxisAngle(pd, az);
        const cd = pd.clone().applyAxisAngle(perp, F.spread[lvl] * (0.8 + r() * 0.4));
        let cl = (lvl === 0 ? F.len : len * F.lenK[lvl - 1] * 1.4) * (0.75 + r() * 0.45);
        if (F.leader && lvl === 0) cl *= lerp(1.15, 0.35, t);     // cone: long branches low, short ones at the top
        branch(at, cd, cl, Math.max(0.012, rad * (F.fork ? 0.78 : 0.62)), lvl + 1);
      }
    }
    if (lvl >= F.leafLevel || (lvl === F.levels)) {
      const per = F.tuft ? F.spotsPerTwig : F.spotsPerTwig;
      for (let k = 0; k < per; k++) {
        const t = F.tuft ? 1 : 0.35 + 0.65 * (k + r()) / per;
        const fi = t * segs, i0 = Math.min(segs - 1, Math.floor(fi));
        const at = pts[i0].clone().lerp(pts[i0 + 1], fi - i0);
        const dd = pts[i0 + 1].clone().sub(pts[i0]).normalize();
        spots.push({ p: at, d: dd });
      }
    }
  }
  const trunkDir = V((r() - 0.5) * 0.12, 1, (r() - 0.5) * 0.12).normalize();
  branch(V(0, -0.05, 0), trunkDir, F.trunk[0], F.trunk[1], 0);
  const geo = mergeGeometries(parts);
  return { geo, spots, height: top, radius: maxR, form: F };
}
// one tapered tube along points; trunk gets a flared base where it meets the ground
function tube(pts, rads, lvl, flare) {
  const n = pts.length, R = lvl === 0 ? 12 : lvl === 1 ? 8 : lvl === 2 ? 6 : 5;
  const pos = [], nor = [], uv = [], idx = [];
  let T = pts[1].clone().sub(pts[0]).normalize();
  let N = Math.abs(T.y) < 0.9 ? V(0, 1, 0).cross(T).normalize() : V(1, 0, 0).cross(T).normalize();
  let s = 0;
  const around = Math.max(1, Math.round(2 * Math.PI * rads[0] / 0.9));
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      const T2 = pts[Math.min(n - 1, i + 1)].clone().sub(pts[i - 1]).normalize();
      tmpQ.setFromUnitVectors(T, T2); N.applyQuaternion(tmpQ); T = T2;
      s += pts[i].distanceTo(pts[i - 1]);
    }
    const B = T.clone().cross(N).normalize();
    let rad = rads[i];
    if (flare && i <= 1) rad *= i === 0 ? 1.7 : 1.15;
    for (let j = 0; j <= R; j++) {
      const a = j / R * Math.PI * 2;
      // roots: a bumpy, buttressed base
      const bump = flare && i === 0 ? 1 + 0.18 * Math.sin(a * 5) : 1;
      const nx = N.x * Math.cos(a) + B.x * Math.sin(a), ny = N.y * Math.cos(a) + B.y * Math.sin(a), nz = N.z * Math.cos(a) + B.z * Math.sin(a);
      pos.push(pts[i].x + nx * rad * bump, pts[i].y + ny * rad * bump, pts[i].z + nz * rad * bump);
      nor.push(nx, ny, nz);
      uv.push(j / R * around, s / 1.6);
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < R; j++) {
    const a = i * (R + 1) + j, b = a + R + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------- a planted tree
const QUAD = (() => { const g = new THREE.PlaneGeometry(1, 1); g.translate(0, 0.5, 0); return g; })();   // pivots at the stalk
export class Tree {
  constructor(scene, { sp, variant, x, z, rot = 0, seed, growth = 0, slots = null, sprigs, ...opts }) {
    this.sp = speciesById(sp); this.spId = sp; this.variant = variant; this.seed = seed;
    this.x = x; this.z = z; this.rot = rot; this.growth = growth;
    const T = TIER[this.sp.r];
    this.sprigs = sprigs || T.sprigs;
    const built = buildTree(this.sp.form, seed);
    this.height = built.height; this.radius = built.radius;
    this.group = new THREE.Group(); this.group.position.set(x, 0, z); this.group.rotation.y = rot;
    this.wood = new THREE.Mesh(built.geo, barkMaterial(this.sp.bark));
    this.wood.castShadow = true; this.wood.receiveShadow = true;
    this.group.add(this.wood);
    // pick sprig spots evenly from the candidates
    const r = rng(seed * 7 + 3), all = built.spots.slice();
    for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
    while (all.length < this.sprigs) all.push(...all.slice(0, this.sprigs - all.length).map(s => ({ p: s.p.clone().add(randUnit(r).multiplyScalar(0.25)), d: s.d })));
    this.spots = all.slice(0, this.sprigs);
    // the canopy: every sprig slot is a little cluster of leaf cards, so crowns read as solid masses
    this.leafMat = leafMaterial({ canopy: true });
    this.leafMat.userData.center.value.set(0, built.height * 0.62, 0);
    const N = this.sprigs, C = this.C = opts.cards || 5;
    this.leaves = new THREE.InstancedMesh(QUAD, this.leafMat, N * C);
    this.leaves.customDepthMaterial = leafDepthMaterial();
    this.leaves.castShadow = !opts.backdrop; this.leaves.receiveShadow = true; this.leaves.frustumCulled = false;
    const tile = tileUV(this.sp.leaf, false), aTile = new Float32Array(N * C * 2), aSway = new Float32Array(N * C);
    const cols = (VARIANTS.find(v => v.id === variant).colors || this.sp.colors).map(c => new THREE.Color(c));
    this.base = [];   // each card's resting transform
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), up = V(0, 1, 0);
    const size = built.form.sprig * (this.sp.leaf === 'sword' ? 1.15 : 1);
    const centre = V(0, built.height * 0.55, 0);
    for (let i = 0; i < N; i++) {
      const s0 = this.spots[i];
      const out = s0.p.clone().sub(centre).normalize();
      for (let c = 0; c < C; c++) {
        const j = i * C + c;
        aTile[j * 2] = tile[0]; aTile[j * 2 + 1] = tile[1]; aSway[j] = 0.6 + r() * 0.8;
        // spread round the spot, a little more outward than inward
        const p = s0.p.clone().add(randUnit(r).multiplyScalar(size * 0.45)).addScaledVector(out, size * 0.15 * r());
        let dir = s0.d.clone().multiplyScalar(0.4).add(out).add(randUnit(r).multiplyScalar(0.6)).normalize();
        if (this.sp.form === 'weeping') dir = V(out.x * 0.3 + (r() - 0.5) * 0.3, -1, out.z * 0.3 + (r() - 0.5) * 0.3).normalize();
        if (built.form.tuft) dir = V(out.x * 0.7 + (r() - 0.5) * 0.5, 1, out.z * 0.7 + (r() - 0.5) * 0.5).normalize();
        q.setFromUnitVectors(up, dir);
        q.multiply(new THREE.Quaternion().setFromAxisAngle(up, r() * Math.PI * 2));
        const k = size * (0.75 + r() * 0.45);
        this.base.push({ p, q: q.clone(), k });
        // inner cards sit in the crown's own shade
        const inner = clamp(s0.p.distanceTo(centre) / Math.max(1, built.radius), 0.4, 1);
        const col = cols[0].clone().lerp(cols[1], r()).multiplyScalar((0.75 + r() * 0.35) * (0.7 + 0.3 * inner));
        this.leaves.setColorAt(j, col);
        sc.setScalar(0); m4.compose(p, q, sc); this.leaves.setMatrixAt(j, m4);
      }
    }
    this.cols = cols;
    this.leaves.geometry = QUAD.clone();
    this.wood.castShadow = !opts.backdrop;
    this.leaves.geometry.setAttribute('aTile', new THREE.InstancedBufferAttribute(aTile, 2));
    this.leaves.geometry.setAttribute('aSway', new THREE.InstancedBufferAttribute(aSway, 1));
    this.group.add(this.leaves);
    // how grown each sprig is (0 = bare, 1 = ripe and ready to fall)
    this.slots = slots ? Float32Array.from(slots) : new Float32Array(N).fill(0);
    if (!slots && growth > 0.99) for (let i = 0; i < N; i++) this.slots[i] = r();
    this.shake = 0; this.dirty = true;
    this.applyGrowth();
    scene.add(this.group);
    this.regrow = T.regrow; this.growTime = T.grow;
  }
  applyGrowth() {
    const g = this.growth, e = 1 - Math.pow(1 - g, 2);
    this.scale = lerp(0.14, 1, e);
    this.group.scale.setScalar(this.scale);
  }
  // how many sprigs the tree can carry at its current size
  capacity() { return Math.floor(this.sprigs * clamp((this.growth - 0.15) / 0.75, 0, 1)); }
  ripeCount() { let n = 0; const cap = this.capacity(); for (let i = 0; i < cap; i++) if (this.slots[i] >= 1) n++; return n; }
  update(dt, speed) {
    if (this.growth < 1) { this.growth = Math.min(1, this.growth + dt * speed / this.growTime); this.applyGrowth(); }
    const cap = this.capacity(), rate = dt * speed / this.regrow;
    for (let i = 0; i < cap; i++) if (this.slots[i] < 1) { this.slots[i] = Math.min(1, this.slots[i] + rate); this.dirty = true; }
    this.shake = Math.max(0, this.shake - dt * 1.6);
    this.leafMat.userData.shake.value = this.shake * this.shake;
    if (this.shake > 0) this.wood.rotation.z = Math.sin(performance.now() * 0.025) * this.shake * 0.012;
    if (this.dirty) this.writeMatrices();
  }
  writeMatrices() {
    const m4 = new THREE.Matrix4(), sc = new THREE.Vector3(), cap = this.capacity();
    for (let j = 0; j < this.base.length; j++) {
      const i = Math.floor(j / this.C), b = this.base[j], v = i < cap ? this.slots[i] : 0;
      // a sprig unfolds as it grows: small and curled → full size
      sc.setScalar(v <= 0 ? 0 : b.k * (0.25 + 0.75 * Math.pow(v, 0.7)));
      m4.compose(b.p, b.q, sc); this.leaves.setMatrixAt(j, m4);
    }
    this.leaves.instanceMatrix.needsUpdate = true; this.dirty = false;
  }
  // world position of sprig i (for leaves that drop from it)
  sprigWorld(i, out = V()) { return out.copy(this.base[i * this.C + Math.floor(Math.random() * this.C)].p).multiplyScalar(this.scale).applyAxisAngle(V(0, 1, 0), this.rot).add(V(this.x, 0, this.z)); }
  // drop ripe sprigs: returns the indices that let go (all of them on a shake, a few on a breeze)
  release(fraction = 1, rnd = Math.random) {
    const out = [], cap = this.capacity();
    for (let i = 0; i < cap; i++) if (this.slots[i] >= 1 && rnd() < fraction) { this.slots[i] = 0; out.push(i); }
    if (out.length) this.dirty = true;
    return out;
  }
  // a ray from the camera: does it hit this tree (its trunk or crown)?
  hit(ray) {
    const h = this.height * this.scale, R = Math.max(0.6, this.radius * this.scale * 0.85);
    const o = ray.origin, d = ray.direction, ox = o.x - this.x, oz = o.z - this.z;
    const a = d.x * d.x + d.z * d.z, b = 2 * (ox * d.x + oz * d.z), c = ox * ox + oz * oz - R * R;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const t = (-b - Math.sqrt(disc)) / (2 * a), y = o.y + d.y * t;
    if (t > 0 && y > 0 && y < h) return t;
    const t2 = (-b + Math.sqrt(disc)) / (2 * a), y2 = o.y + d.y * t2;
    if (t2 > 0 && y2 > 0 && y2 < h) return t2;
    return null;
  }
  dispose(scene) {
    scene.remove(this.group);
    this.wood.geometry.dispose(); this.leaves.geometry.dispose(); this.leaves.dispose(); this.leafMat.dispose();
  }
  toSave() { return { sp: this.spId, variant: this.variant, x: +this.x.toFixed(2), z: +this.z.toFixed(2), rot: +this.rot.toFixed(3), seed: this.seed, growth: +this.growth.toFixed(4), slots: Array.from(this.slots, v => +v.toFixed(3)) }; }
}
export { SPECIES };
