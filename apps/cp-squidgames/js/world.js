// Shared scenery: procedural textures, the doll, the guards, the tree, dust and confetti-free effects.
import * as THREE from '../three/three.module.js';
import { Person, randomLook, BONES } from './people.js';

const texCache = {};
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function toTex(c, rep = 1, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 8; return t; }
// value noise
function makeNoise(seed = 1) {
  const p = new Uint8Array(512); let s = seed;
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  const f = t => t * t * (3 - 2 * t);
  return (x, y) => {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, xf = x - Math.floor(x), yf = y - Math.floor(y);
    const a = p[p[X] + Y] / 255, b = p[p[X + 1] + Y] / 255, c = p[p[X] + Y + 1] / 255, d = p[p[X + 1] + Y + 1] / 255;
    const u = f(xf), v = f(yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
/** tileable fractal height field -> {color canvas, normal canvas} */
function surface(size, colorFn, { oct = 5, scale = 8, seed = 3, bump = 2 } = {}) {
  const n = makeNoise(seed);
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let v = 0, a = 0.5, fr = scale / size;
    for (let o = 0; o < oct; o++) {
      // tileable: blend 4 samples
      const px = x * fr, py = y * fr, w = size * fr;
      const s = (n(px, py) * (w - px) * (w - py) + n(px - w, py) * px * (w - py) + n(px, py - w) * (w - px) * py + n(px - w, py - w) * px * py) / (w * w);
      v += s * a; a *= 0.5; fr *= 2;
    }
    H[y * size + x] = v;
  }
  const [cc, cg] = canvas(size, size), [nc, ng] = canvas(size, size);
  const ci = cg.createImageData(size, size), ni = ng.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, h = H[i];
    const [r, g, b] = colorFn(h, x, y, Math.random());
    ci.data[i * 4] = r; ci.data[i * 4 + 1] = g; ci.data[i * 4 + 2] = b; ci.data[i * 4 + 3] = 255;
    const hx = H[y * size + ((x + 1) % size)] - H[y * size + ((x - 1 + size) % size)];
    const hy = H[((y + 1) % size) * size + x] - H[((y - 1 + size) % size) * size + x];
    let nx = -hx * bump * size / 64, ny = -hy * bump * size / 64, nz = 1; const l = Math.hypot(nx, ny, nz);
    ni.data[i * 4] = (nx / l * 0.5 + 0.5) * 255; ni.data[i * 4 + 1] = (ny / l * 0.5 + 0.5) * 255; ni.data[i * 4 + 2] = (nz / l * 0.5 + 0.5) * 255; ni.data[i * 4 + 3] = 255;
  }
  cg.putImageData(ci, 0, 0); ng.putImageData(ni, 0, 0);
  return { color: cc, normal: nc };
}
export function sandMaterial(rep = 30, tint = [196, 160, 118]) {
  const key = 'sand' + tint.join();
  if (!texCache[key]) {
    const s = surface(512, (h, x, y, r) => { const k = 0.72 + h * 0.5 + (r - 0.5) * 0.14; const peb = r > 0.992 ? 0.7 : 1; return [tint[0] * k * peb, tint[1] * k * peb, tint[2] * k * peb]; }, { scale: 6, bump: 3, seed: 7 });
    texCache[key] = s;
  }
  const s = texCache[key];
  return new THREE.MeshStandardMaterial({ map: toTex(s.color, rep), normalMap: toTex(s.normal, rep, false), normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.97 });
}
export function concreteMaterial(rep = 8, tone = 120) {
  const key = 'conc' + tone;
  if (!texCache[key]) texCache[key] = surface(512, (h, x, y, r) => { const k = tone * (0.8 + h * 0.4) + (r - 0.5) * 10; return [k, k * 0.99, k * 0.97]; }, { scale: 10, bump: 1.2, seed: 11 });
  const s = texCache[key];
  return new THREE.MeshStandardMaterial({ map: toTex(s.color, rep), normalMap: toTex(s.normal, rep, false), roughness: 0.92 });
}
export function stuccoMaterial(color, rep = 2) {
  const c = new THREE.Color(color), key = 'stucco' + color;
  if (!texCache[key]) texCache[key] = surface(256, (h, x, y, r) => { const k = 0.8 + h * 0.35 + (r - 0.5) * 0.08; return [c.r * 255 * k, c.g * 255 * k, c.b * 255 * k]; }, { scale: 8, bump: 2.5, seed: 5 });
  const s = texCache[key];
  return new THREE.MeshStandardMaterial({ map: toTex(s.color, rep), normalMap: toTex(s.normal, rep, false), roughness: 0.95 });
}
/** the painted sky on the arena walls */
export function muralTexture(w = 2048, h = 512, seed = 1) {
  const [c, g] = canvas(w, h);
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#5f9ee0'); gr.addColorStop(0.6, '#8fc0ee'); gr.addColorStop(1, '#cfe5f7');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  let s = Math.abs(seed * 999) % 2147483646 + 1;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let k = 0; k < 18; k++) {
    const cx = r() * w, cy = h * (0.15 + r() * 0.55), cw = 120 + r() * 260;
    for (let i = 0; i < 26; i++) {
      const x = cx + (r() - 0.5) * cw, y = cy + (r() - 0.5) * cw * 0.18 - Math.abs(r()) * 20, rad = 20 + r() * 45;
      const gg = g.createRadialGradient(x, y - rad * 0.3, rad * 0.1, x, y, rad);
      gg.addColorStop(0, 'rgba(255,255,255,.95)'); gg.addColorStop(0.6, 'rgba(244,247,252,.8)'); gg.addColorStop(1, 'rgba(220,230,245,0)');
      g.fillStyle = gg; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
    }
  }
  // painted-on look: brush grain and a dirty skirting at the bottom
  for (let i = 0; i < 20000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? 0 : 255},${r() < 0.5 ? 0 : 255},255,${r() * 0.03})`; g.fillRect(r() * w, r() * h, 3, 1); }
  const sk = g.createLinearGradient(0, h * 0.9, 0, h); sk.addColorStop(0, 'rgba(120,100,80,0)'); sk.addColorStop(1, 'rgba(120,95,70,.55)'); g.fillStyle = sk; g.fillRect(0, h * 0.9, w, h * 0.1);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
export function skyDome(top = '#4f8fd6', bottom = '#cfe3f5', radius = 400) {
  const g = new THREE.SphereGeometry(radius, 32, 16);
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { top: { value: new THREE.Color(top) }, bot: { value: new THREE.Color(bottom) } },
    vertexShader: 'varying vec3 vp; void main(){ vp = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 vp; void main(){ float t = clamp(vp.y*1.4+.1,0.,1.); gl_FragColor = vec4(mix(bot,top,pow(t,.8)),1.); }' });
  const s = new THREE.Mesh(g, m); s.renderOrder = -1; return s;
}

// ---------- the doll ----------
function dollFace() {
  const [c, g] = canvas(1024, 512);
  g.fillStyle = '#f5d9c4'; g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`; g.fillRect(Math.random() * 1024, Math.random() * 512, 2, 2); }
  const cx = 256, ey = 262;
  const rad = (x, y, r, col) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  rad(cx - 62, ey + 62, 44, 'rgba(240,110,110,.55)'); rad(cx + 62, ey + 62, 44, 'rgba(240,110,110,.55)');
  for (const s of [-1, 1]) {
    const x = cx + s * 46, y = ey;
    g.fillStyle = '#fbfaf6'; g.beginPath(); g.ellipse(x, y, 25, 21, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#20140e'; g.beginPath(); g.arc(x, y + 1, 17, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#000'; g.beginPath(); g.arc(x, y + 1, 9, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 6, y - 6, 4.5, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#140c08'; g.lineWidth = 6; g.beginPath(); g.ellipse(x, y + 2, 27, 23, 0, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
    g.lineWidth = 3; for (let k = 0; k < 4; k++) { const a = Math.PI * (1.15 + k * 0.2); g.beginPath(); g.moveTo(x + Math.cos(a) * 27, y + Math.sin(a) * 23); g.lineTo(x + Math.cos(a) * 36, y + Math.sin(a) * 33); g.stroke(); }
    g.strokeStyle = '#2a1a12'; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 20, y - 42); g.quadraticCurveTo(x, y - 50, x + 20, y - 42); g.stroke();
  }
  g.fillStyle = '#c4545d'; g.beginPath(); g.moveTo(cx - 16, ey + 84); g.quadraticCurveTo(cx, ey + 76, cx + 16, ey + 84); g.quadraticCurveTo(cx, ey + 96, cx - 16, ey + 84); g.fill();
  g.fillStyle = 'rgba(160,90,70,.4)'; g.beginPath(); g.ellipse(cx - 6, ey + 48, 3, 2, 0, 0, 7); g.ellipse(cx + 6, ey + 48, 3, 2, 0, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** the giant doll. returns {group, head, eyes(set intensity), setEyes(on)} ~4.2 m tall */
export function makeDoll(o = {}) {
  const G = new THREE.Group();
  const plastic = (c, r = 0.42) => new THREE.MeshPhysicalMaterial({ color: c, roughness: r, clearcoat: 0.5, clearcoatRoughness: 0.35 });
  const skin = plastic('#f3d6c1', 0.45), dress = new THREE.MeshPhysicalMaterial({ color: '#e8752a', roughness: 0.75, sheen: 0.5, sheenColor: new THREE.Color('#ffb070') });
  const shirt = new THREE.MeshPhysicalMaterial({ color: '#f2c531', roughness: 0.8, sheen: 0.4, sheenColor: new THREE.Color('#fff0a0') });
  const hairM = new THREE.MeshPhysicalMaterial({ color: '#0e0b0a', roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25 });
  const sock = plastic('#f4f1ea', 0.7), shoe = plastic('#111', 0.25);
  const add = (geo, mat, x, y, z, parent = G) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
  // legs
  for (const s of [-1, 1]) {
    add(new THREE.CapsuleGeometry(0.13, 0.85, 6, 16), skin, s * 0.2, 0.75, 0);
    add(new THREE.CylinderGeometry(0.145, 0.14, 0.42, 18), sock, s * 0.2, 0.33, 0);
    const sh = add(new THREE.SphereGeometry(0.2, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), shoe, s * 0.2, 0.06, 0.07); sh.scale.set(0.85, 0.7, 1.35);
    add(new THREE.BoxGeometry(0.3, 0.04, 0.03), shoe, s * 0.2, 0.15, 0.1);
  }
  // dress (pinafore): flared skirt + bodice
  if (o.boy) { dress.color.set('#2d4f8f'); dress.sheenColor.set('#6a8fd0'); }
  const skirt = add(o.boy ? new THREE.CylinderGeometry(0.42, 0.5, 0.6, 40, 3, true) : new THREE.CylinderGeometry(0.42, 0.78, 0.95, 40, 3, true), dress, 0, o.boy ? 1.78 : 1.6, 0); skirt.material.side = THREE.DoubleSide;
  // pleats: wobble the hem
  { const p = skirt.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)); const y = p.getY(i); const f = 1 + 0.035 * Math.sin(a * 16) * (0.5 - y / 0.95); p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f); } skirt.geometry.computeVertexNormals(); }
  add(new THREE.CylinderGeometry(0.36, 0.42, 0.75, 32), shirt, 0, 2.38, 0);
  const bod = add(new THREE.CylinderGeometry(0.37, 0.425, 0.62, 32, 1, true, -0.9, 1.8), dress, 0, 2.33, 0.002); bod.material = dress;
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.09, 0.75, 0.04), dress, s * 0.2, 2.55, 0.3).rotation.x = -0.12;
  // arms
  for (const s of [-1, 1]) {
    const sl = add(new THREE.SphereGeometry(0.2, 18, 12), shirt, s * 0.46, 2.62, 0); sl.scale.set(1, 0.9, 1);
    const arm = add(new THREE.CapsuleGeometry(0.1, 0.78, 6, 14), skin, s * 0.52, 2.12, 0); arm.rotation.z = s * 0.1;
    add(new THREE.SphereGeometry(0.12, 14, 10), skin, s * 0.57, 1.66, 0.02).scale.set(0.8, 1.2, 0.7);
  }
  add(new THREE.CylinderGeometry(0.11, 0.13, 0.2, 16), skin, 0, 2.82, 0);
  // head: separate group so it can turn
  const head = new THREE.Group(); head.position.set(0, 2.9, 0); G.add(head);
  const hg = new THREE.SphereGeometry(0.5, 48, 32);
  { const p = hg.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (y < -0.1) { x *= 1 - (-y - 0.1) * 0.35; } p.setXYZ(i, x * 0.95, y * 0.98, z * 0.95); } hg.computeVertexNormals(); }
  const face = new THREE.Mesh(hg, new THREE.MeshPhysicalMaterial({ map: dollFace(), roughness: 0.45, clearcoat: 0.45, clearcoatRoughness: 0.4 }));
  face.position.y = 0.5; face.castShadow = true; head.add(face);
  // hair: bob with bangs + two pigtails with orange ties
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.53, 48, 28, 0, Math.PI * 2, 0, Math.PI * 0.62), hairM); cap.position.y = 0.52; cap.scale.set(0.97, 1, 0.98); cap.castShadow = true; head.add(cap);
  { const p = cap.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), y = p.getY(i); if (z > 0.25 && y < 0.25) p.setY(i, Math.max(y, 0.12 + (z - 0.25) * 0.15)); } cap.geometry.computeVertexNormals(); }
  const bob = o.boy ? new THREE.Group() : new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.56, 0.62, 40, 2, true, Math.PI * 0.3, Math.PI * 1.4), hairM); bob.position.set(0, 0.32, -0.02); if (bob.material) bob.material.side = THREE.DoubleSide; bob.castShadow = true; head.add(bob);
  for (const s of (o.boy ? [] : [-1, 1])) {
    const pt = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.32, 6, 12), hairM); pt.position.set(s * 0.56, 0.4, -0.12); pt.rotation.z = s * 0.5; pt.castShadow = true; head.add(pt);
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.035, 8, 16), dress); tie.position.set(s * 0.48, 0.55, -0.1); tie.rotation.y = Math.PI / 2; head.add(tie);
  }
  // scanning eyes: glowing discs just in front of the painted eyes
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#ff2a2a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const eyes = [];
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.CircleGeometry(0.05, 20), eyeMat); e.position.set(s * 0.155, 0.505, 0.47); e.rotation.y = s * 0.3; head.add(e); eyes.push(e); }
  const eyeLight = new THREE.PointLight('#ff3020', 0, 5, 2); eyeLight.position.set(0, 0.5, 0.8); head.add(eyeLight);
  return { group: G, head, eyes, setEyes(v) { eyeMat.opacity = v; eyeLight.intensity = v * 6; } };
}

// ---------- guards (pink suits, shape masks) ----------
export function makeGuard(shape = 'circle', seed = 900) {
  const L = randomLook(seed, { hair: 'bald', age: 0.2, beard: null, glasses: false, build: 0.35, muscle: 0.3, h: 1.8 });
  const p = new Person(L, { suit: '#d8417a', plain: true, shoe: '#151515' });
  const head = p.bones[BONES.head], d = p.dims;
  const hood = new THREE.Mesh(new THREE.SphereGeometry(d.headR * 1.22, 32, 20), new THREE.MeshPhysicalMaterial({ color: '#d8417a', roughness: 0.8, sheen: 0.6, sheenColor: new THREE.Color('#ff9ac0') }));
  hood.scale.set(0.92, 1.1, 1.02); hood.position.set(0, d.headR * 0.4, -0.01); hood.castShadow = true; head.add(hood);
  const mask = new THREE.Mesh(new THREE.SphereGeometry(d.headR * 1.08, 32, 20, Math.PI * 0.12, Math.PI * 0.76, Math.PI * 0.12, Math.PI * 0.72), new THREE.MeshPhysicalMaterial({ color: '#070707', roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.08 }));
  mask.rotation.y = Math.PI; mask.scale.set(0.9, 1.1, 1.05); mask.position.set(0, d.headR * 0.35, 0.03); head.add(mask);
  // the white shape
  const sh = new THREE.Shape(), hole = new THREE.Path(), r = d.headR * 0.42, w = 0.008;
  if (shape === 'circle') { sh.absarc(0, 0, r, 0, Math.PI * 2); hole.absarc(0, 0, r - w * 1.6, 0, Math.PI * 2, true); }
  else if (shape === 'triangle') { const pts = [0, 1, 2].map(i => [Math.sin(i * 2.094) * r * 1.15, Math.cos(i * 2.094) * r * 1.15]); sh.moveTo(...pts[0]); sh.lineTo(...pts[1]); sh.lineTo(...pts[2]); const q = pts.map(([x, y]) => [x * 0.8, y * 0.8]); hole.moveTo(...q[0]); hole.lineTo(...q[2]); hole.lineTo(...q[1]); }
  else { sh.moveTo(-r, -r); sh.lineTo(r, -r); sh.lineTo(r, r); sh.lineTo(-r, r); const q = r * 0.84; hole.moveTo(-q, -q); hole.lineTo(-q, q); hole.lineTo(q, q); hole.lineTo(q, -q); }
  sh.holes.push(hole);
  const sm = new THREE.Mesh(new THREE.ShapeGeometry(sh, 24), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff', emissiveIntensity: 0.4, roughness: 0.4 }));
  sm.position.set(0, d.headR * 0.42, d.headR * 1.13); head.add(sm);
  p.guard = true; p.blend = 6;
  return p;
}

// ---------- tree ----------
export function makeTree() {
  const G = new THREE.Group();
  const bark = new THREE.MeshStandardMaterial({ color: '#4a3726', roughness: 0.95 });
  const leaf = new THREE.MeshStandardMaterial({ color: '#4a6b2e', roughness: 0.9, flatShading: false });
  const branch = (from, dir, len, r, depth) => {
    const to = from.clone().addScaledVector(dir, len);
    const geo = new THREE.CylinderGeometry(r * 0.7, r, len, 8); geo.translate(0, len / 2, 0);
    const m = new THREE.Mesh(geo, bark); m.position.copy(from); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); m.castShadow = true; G.add(m);
    if (depth > 0) {
      for (let i = 0; i < 3; i++) {
        const d = dir.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.3, Math.random() * 0.5, (Math.random() - 0.5) * 1.3)).normalize();
        branch(to, d, len * (0.6 + Math.random() * 0.15), r * 0.62, depth - 1);
      }
    } else {
      const ico = new THREE.IcosahedronGeometry(0.9 + Math.random() * 0.6, 2);
      const p = ico.attributes.position; for (let i = 0; i < p.count; i++) { const s = 0.8 + Math.random() * 0.35; p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * 0.8, p.getZ(i) * s); }
      ico.computeVertexNormals();
      const f = new THREE.Mesh(ico, leaf); f.position.copy(to); f.castShadow = true; f.receiveShadow = true; G.add(f);
    }
  };
  branch(new THREE.Vector3(), new THREE.Vector3(0.05, 1, 0).normalize(), 3.2, 0.32, 3);
  return G;
}

// ---------- dust puffs ----------
export class Dust {
  constructor(scene, color = '#cbb08a') {
    this.n = 240; this.i = 0;
    const g = new THREE.PlaneGeometry(1, 1);
    const [c, x] = canvas(64, 64); const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    this.mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color, transparent: true, depthWrite: false, opacity: 0.6 });
    this.mesh = new THREE.InstancedMesh(g, this.mat, this.n); this.mesh.frustumCulled = false;
    this.p = []; for (let i = 0; i < this.n; i++) this.p.push({ life: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3(), s: 1 });
    scene.add(this.mesh); this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion();
    this.mesh.instanceColor = null;
  }
  puff(at, n = 14, spread = 1) {
    for (let k = 0; k < n; k++) {
      const p = this.p[this.i++ % this.n];
      p.life = 1; p.pos.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 0.6 * spread, Math.random() * 0.2, (Math.random() - 0.5) * 0.6 * spread));
      p.vel.set((Math.random() - 0.5) * 1.6 * spread, 0.3 + Math.random() * 0.8, (Math.random() - 0.5) * 1.6 * spread); p.s = 0.4 + Math.random() * 0.6;
    }
  }
  update(dt, camera) {
    this.q.copy(camera.quaternion);
    for (let i = 0; i < this.n; i++) {
      const p = this.p[i];
      if (p.life > 0) { p.life -= dt * 0.55; p.pos.addScaledVector(p.vel, dt); p.vel.multiplyScalar(1 - dt * 1.5); p.vel.y -= dt * 0.2; }
      const s = p.life > 0 ? p.s * (1.8 - p.life) * 1.4 : 0;
      this.m.compose(p.pos, this.q, new THREE.Vector3(s, s, s)); this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mat.opacity = 0.45;
  }
}

/** standard daylight rig */
export function sunRig(scene, { range = 40, at = new THREE.Vector3(), dir = new THREE.Vector3(-0.5, 1, -0.35), intensity = 3.2, color = '#fff4e2', size = 4096, hemi = ['#cfe6ff', '#8a7053', 1.1] } = {}) {
  const sun = new THREE.DirectionalLight(color, intensity);
  sun.position.copy(at).addScaledVector(dir.normalize(), 80); sun.target.position.copy(at);
  sun.castShadow = true; sun.shadow.mapSize.set(size, size);
  const c = sun.shadow.camera; c.left = -range; c.right = range; c.top = range; c.bottom = -range; c.near = 1; c.far = 200;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  const h = new THREE.HemisphereLight(hemi[0], hemi[1], hemi[2]); scene.add(h);
  return sun;
}

/** a floating "YOU" tag to pick the player out of a crowd */
export function youTag(text = 'YOU') {
  const c = document.createElement('canvas'); c.width = 128; c.height = 80; const g = c.getContext('2d');
  g.fillStyle = '#e4467f'; g.beginPath(); g.roundRect(14, 4, 100, 44, 12); g.fill();
  g.beginPath(); g.moveTo(52, 46); g.lineTo(76, 46); g.lineTo(64, 66); g.fill();
  g.fillStyle = '#fff'; g.font = 'bold 30px Helvetica'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 27);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set(0.64, 0.4, 1); s.renderOrder = 10;
  return s;
}
