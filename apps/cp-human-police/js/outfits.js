// human-Police — clothes and kit.
// The officer is HUMAN's man with his wedding suit repainted into a navy police uniform (light-blue shirt,
// black tie, black shoes), the cowboy hat cut away and a real peaked police cap, badge, duty belt, holster,
// radio and chest torch fitted to his body. Robbers get dark clothes, a knitted beanie and a holdall.
// Every piece is measured against the model's own mesh, so it fits whichever body it goes on.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp } from './people.js';

// ---------------------------------------------------------------- texture repainting
function repaint(tex, fn) {
  const img = tex.image, w = img.width, h = img.height;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, w, h), d = id.data;
  const out = [0, 0, 0, 255];
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, gg = d[i + 1] / 255, b = d[i + 2] / 255;
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), v = mx, s = mx ? (mx - mn) / mx : 0;
    let hh = 0;
    if (mx > mn) { if (mx === r) hh = ((gg - b) / (mx - mn) + 6) % 6; else if (mx === gg) hh = (b - r) / (mx - mn) + 2; else hh = (r - gg) / (mx - mn) + 4; hh *= 60; }
    out[3] = 255;
    fn(r, gg, b, hh, s, v, out);
    d[i] = clamp(out[0], 0, 1) * 255; d[i + 1] = clamp(out[1], 0, 1) * 255; d[i + 2] = clamp(out[2], 0, 1) * 255; d[i + 3] = out[3];
  }
  g.putImageData(id, 0, 0);
  const t = tex.clone(); t.image = c; t.needsUpdate = true; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;
const NAVY = [0.085, 0.11, 0.17];
function navy(r, g, b, ref, o) { const k = clamp(lum(r, g, b) / ref, 0.45, 1.5); o[0] = NAVY[0] * k; o[1] = NAVY[1] * k; o[2] = NAVY[2] * k; }

function meshesOf(root) { const m = []; root.traverse(o => { if (o.isMesh) m.push(o); }); return m; }
const matName = o => (o.name + ' ' + (o.material && o.material.name));

// ---------------------------------------------------------------- measuring a body
// where a vertex really is: skinned meshes are drawn through their bones (the file's bind matrices don't
// match its raw vertex positions exactly, so raw positions are off by centimetres)
function vert(m, i, v) { if (m.isSkinnedMesh) m.getVertexPosition(i, v); else v.fromBufferAttribute(m.geometry.attributes.position, i); return v.applyMatrix4(m.matrixWorld); }
// extents of a model's vertices (bind pose, world space) between two heights
export function slice(root, y0, y1, test = () => true, maxX = 9) {
  const v = new THREE.Vector3(), r = { minX: 1e9, maxX: -1e9, minZ: 1e9, maxZ: -1e9, n: 0 };
  root.updateMatrixWorld(true);
  for (const m of meshesOf(root)) {
    if (!test(m)) continue;
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      vert(m, i, v);
      if (v.y < y0 || v.y > y1 || Math.abs(v.x) > maxX) continue;
      r.minX = Math.min(r.minX, v.x); r.maxX = Math.max(r.maxX, v.x); r.minZ = Math.min(r.minZ, v.z); r.maxZ = Math.max(r.maxZ, v.z); r.n++;
    }
  }
  return r;
}
function topOf(root, test) {
  const v = new THREE.Vector3(); let top = -1e9;
  root.updateMatrixWorld(true);
  for (const m of meshesOf(root)) { if (!test(m)) continue; const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { vert(m, i, v); top = Math.max(top, v.y); } }
  return top;
}
// fasten an object to a bone; its position/rotation are given in world space with the body at rest
function mount(bone, obj) {
  bone.updateWorldMatrix(true, false);
  obj.updateMatrix();
  obj.matrix.premultiply(bone.matrixWorld.clone().invert());
  obj.matrix.decompose(obj.position, obj.quaternion, obj.scale);
  bone.add(obj);
  obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return obj;
}

// ---------------------------------------------------------------- materials (shared)
const canvasTex = (w, h, draw, srgb = true, rep = [1, 1]) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
};
let M = null;
function mats() {
  if (M) return M;
  const noise = (g, w, h, a) => { const d = g.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) { const n = (Math.random() - 0.5) * a; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; } g.putImageData(d, 0, 0); };
  // wool gabardine for the cap
  const wool = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#1a2233'; g.fillRect(0, 0, w, h); for (let i = 0; i < 400; i++) { g.strokeStyle = `rgba(255,255,255,${0.02 + Math.random() * 0.03})`; g.beginPath(); const x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); g.lineTo(x + 6, y + 6); g.stroke(); } noise(g, w, h, 10); }, true, [3, 1]);
  // the black-and-white chequered cap band
  const check = canvasTex(512, 64, (g, w, h) => {
    g.fillStyle = '#0c0c0e'; g.fillRect(0, 0, w, h);
    const n = 24, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2 === 0) { g.fillStyle = '#e8e6e0'; g.fillRect(i * s, 6 + j * (h - 12) / 3, s, (h - 12) / 3); }
    g.fillStyle = '#0c0c0e'; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6);
    noise(g, w, h, 14);
  }, true, [1, 1]);
  // knitted rib for beanies (tinted per robber)
  const knit = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 8) { const gr = g.createLinearGradient(x, 0, x + 8, 0); gr.addColorStop(0, '#8a8a8a'); gr.addColorStop(0.5, '#ffffff'); gr.addColorStop(1, '#8a8a8a'); g.fillStyle = gr; g.fillRect(x, 0, 8, h); }
    for (let y = 0; y < h; y += 6) { g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, y, w, 1); }
    noise(g, w, h, 18);
  }, true, [6, 2]);
  const nylon = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#cfcfcf'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 3) { g.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.04})`; g.fillRect(0, y, w, 1); } for (let x = 0; x < w; x += 3) { g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(x, 0, 1, h); } noise(g, w, h, 12); }, true, [3, 3]);
  M = {
    cap: new THREE.MeshStandardMaterial({ map: wool, roughness: 0.85 }),
    band: new THREE.MeshStandardMaterial({ map: check, roughness: 0.7 }),
    patent: new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.18, metalness: 0.1, side: THREE.DoubleSide }),
    leather: new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.42 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xd8b25a, roughness: 0.28, metalness: 1 }),
    silver: new THREE.MeshStandardMaterial({ color: 0xcfd3d8, roughness: 0.25, metalness: 1 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.3, metalness: 1 }),
    plastic: new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.55 }),
    lens: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4e0, emissiveIntensity: 0, roughness: 0.1 }),
    knit, nylon,
  };
  return M;
}

// ---------------------------------------------------------------- the officer
export function dressOfficer(person) {
  const root = person.root, B = person.B, K = mats();
  for (const o of meshesOf(root)) {
    const n = matName(o), m = o.material;
    if (/Outfit_Top/.test(n)) {
      o.material = m.clone();
      o.material.map = repaint(m.map, (r, g, b, h, s, v, out) => {
        if (s < 0.24 && v > 0.6) { const k = clamp(lum(r, g, b) / 0.8, 0.6, 1.15); out[0] = 0.5 * k; out[1] = 0.62 * k; out[2] = 0.78 * k; }   // shirt: police blue
        else if (h > 10 && h < 45 && v < 0.45 && s > 0.35) { out[0] = out[1] = 0.03; out[2] = 0.035; }                                                     // tie and buttons: black
        else navy(r, g, b, 0.55, out);                                                                                                                   // jacket, waistcoat, flower: navy
      });
    } else if (/Outfit_Bottom/.test(n)) {
      o.material = m.clone();
      o.material.map = repaint(m.map, (r, g, b, h, s, v, out) => { if (v < 0.3) { out[0] = out[1] = out[2] = 0.025; } else navy(r, g, b, 0.6, out); });
    } else if (/Footwear/.test(n)) {
      o.material = m.clone();
      o.material.map = repaint(m.map, (r, g, b, h, s, v, out) => { const k = clamp(lum(r, g, b) / 0.4, 0.5, 1.4); out[0] = out[1] = out[2] = 0.035 * k; });
      o.material.roughness = 0.5; o.material.metalnessMap = null; o.material.metalness = 0;
    } else if (/Headwear/.test(n)) {
      o.visible = false;   // the cowboy hat (his hair is part of it): the police cap replaces it
    }
  }
  root.updateMatrixWorld(true);
  const head = B.Head.getWorldPosition(new THREE.Vector3());
  const isHead = m => /Wolf3D_Head/.test(m.name);
  const top = topOf(root, isHead);
  const hs = slice(root, top - 0.07, top - 0.03, isHead);
  const cx = (hs.minX + hs.maxX) / 2, cz = (hs.minZ + hs.maxZ) / 2;
  const rx = (hs.maxX - hs.minX) / 2, rz = (hs.maxZ - hs.minZ) / 2;
  person.fit = { head, top, cx, cz, rx, rz };
  // ---- peaked police cap ----
  {
    const cap = new THREE.Group();
    const r = Math.max(rx, rz) + 0.014, H = 0.05;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.99, H, 40, 1, true), K.band);
    band.position.y = H / 2; cap.add(band);
    const prof = [];
    prof.push(new THREE.Vector2(r * 0.99, H - 0.002), new THREE.Vector2(r * 1.06, H + 0.025), new THREE.Vector2(r * 1.2, H + 0.06), new THREE.Vector2(r * 1.24, H + 0.075), new THREE.Vector2(r * 1.2, H + 0.085), new THREE.Vector2(r * 0.9, H + 0.09), new THREE.Vector2(0.001, H + 0.092));
    const crown = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), K.cap); cap.add(crown);
    const lining = new THREE.Mesh(new THREE.CircleGeometry(r * 0.99, 32).rotateX(Math.PI / 2), K.plastic); lining.position.y = 0.004; cap.add(lining);
    // patent-leather peak
    const sh = new THREE.Shape();
    sh.absarc(0, 0, r * 0.98, Math.PI * 0.08, Math.PI * 0.92, false);
    sh.absellipse(0, 0, r * 0.98, r * 0.98 + 0.065, Math.PI * 0.92, Math.PI * 0.08, true);
    const peak = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.005, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 2, curveSegments: 24 }), K.patent);
    peak.rotation.x = Math.PI / 2 + 0.3; peak.position.set(0, 0.006, 0); cap.add(peak);
    // chin strap and cap badge
    const strap = new THREE.Mesh(new THREE.TorusGeometry(r * 1.005, 0.0035, 6, 40, Math.PI * 0.9), K.patent);
    strap.rotation.x = Math.PI / 2; strap.rotation.z = Math.PI * 0.05; strap.position.y = 0.006; cap.add(strap);
    const bs = new THREE.Shape(); const R = 0.022;
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, rr = i % 2 ? R * 0.55 : R; bs[i ? 'lineTo' : 'moveTo'](Math.sin(a) * rr, Math.cos(a) * rr); }
    const badge = new THREE.Mesh(new THREE.ExtrudeGeometry(bs, { depth: 0.003, bevelEnabled: true, bevelSize: 0.001, bevelThickness: 0.001, bevelSegments: 1 }), K.gold);
    badge.position.set(0, H + 0.035, r * 1.13); badge.rotation.x = -0.35; cap.add(badge);
    cap.position.set(cx, top - 0.105, cz - 0.004); cap.rotation.x = -0.08;
    mount(B.Head, cap);
    person.cap = cap;
  }
  // ---- chest: badge, name bar, radio, torch ----
  {
    const y = head.y - 0.32;
    const ch = slice(root, y - 0.02, y + 0.02, m => /Outfit_Top/.test(matName(m)), 0.17);
    const zf = ch.maxZ, w = (ch.maxX - ch.minX) / 2, cxx = (ch.maxX + ch.minX) / 2;
    const shieldS = new THREE.Shape();
    shieldS.moveTo(0, 0.034); shieldS.quadraticCurveTo(0.018, 0.04, 0.026, 0.03); shieldS.lineTo(0.025, 0.002); shieldS.quadraticCurveTo(0.02, -0.024, 0, -0.036);
    shieldS.quadraticCurveTo(-0.02, -0.024, -0.025, 0.002); shieldS.lineTo(-0.026, 0.03); shieldS.quadraticCurveTo(-0.018, 0.04, 0, 0.034);
    const shield = new THREE.Mesh(new THREE.ExtrudeGeometry(shieldS, { depth: 0.003, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 2 }), K.silver);
    shield.position.set(cxx + w * 0.42, y + 0.03, zf - 0.012); shield.rotation.y = 0.18;
    mount(B.Spine2, shield);
    const star = new THREE.Mesh(new THREE.CircleGeometry(0.009, 5), K.gold); star.position.set(cxx + w * 0.42 + 0.0007, y + 0.03, zf - 0.007); star.rotation.y = 0.18;
    mount(B.Spine2, star);
    const name = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.012, 0.003), K.silver); name.position.set(cxx - w * 0.42, y + 0.005, zf - 0.008); name.rotation.y = -0.18;
    mount(B.Spine2, name);
    // chest torch (its light is added by the game)
    const torch = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.012, 0.075, 16).rotateX(Math.PI / 2), K.plastic); torch.add(body);
    const head2 = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.015, 0.025, 16).rotateX(Math.PI / 2), K.plastic); head2.position.z = 0.045; torch.add(head2);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.016, 16), K.lens); lens.position.z = 0.0585; torch.add(lens);
    const clip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.03), K.plastic); clip.position.set(0, 0, -0.01); torch.add(clip);
    torch.position.set(cxx - w * 0.5, y + 0.07, zf + 0.01); torch.rotation.y = -0.05;
    mount(B.Spine2, torch);
    person.torch = torch; person.torchLens = lens;
    // shoulder radio mic
    const yS = head.y - 0.2;
    const sh2 = slice(root, yS - 0.02, yS + 0.02, m => /Outfit_Top/.test(matName(m)), 0.2);
    const mic = new THREE.Mesh(new RoundedBoxGeometry(0.045, 0.06, 0.022, 2, 0.006), K.plastic);
    mic.position.set(sh2.maxX - 0.07, yS + 0.01, sh2.maxZ - 0.02); mic.rotation.set(-0.3, 0.2, 0.15);
    mount(B.Spine2, mic);
    const cord = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.003, 5, 12, Math.PI), K.plastic);
    cord.position.set(sh2.maxX - 0.08, yS - 0.03, sh2.maxZ - 0.03); cord.rotation.set(0, 1.4, 0.4);
    mount(B.Spine2, cord);
  }
  // ---- duty belt with holster, radio, cuff case ----
  {
    const hips = B.Hips.getWorldPosition(new THREE.Vector3());
    const y = hips.y + 0.03;
    const wb = slice(root, y - 0.015, y + 0.015, m => /Outfit/.test(matName(m)), 0.2);
    const cx2 = (wb.maxX + wb.minX) / 2, cz2 = (wb.maxZ + wb.minZ) / 2, rx2 = (wb.maxX - wb.minX) / 2 + 0.012, rz2 = (wb.maxZ - wb.minZ) / 2 + 0.012;
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.055, 48, 1, true), K.leather);
    belt.scale.set(rx2, 1, rz2); belt.position.set(cx2, y, cz2);
    belt.material = K.leather.clone(); belt.material.side = THREE.DoubleSide;
    mount(B.Hips, belt);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.008), K.silver); buckle.position.set(cx2, y, cz2 + rz2 + 0.002);
    mount(B.Hips, buckle);
    const onBelt = (a, mesh, out = 0.02, dy = 0) => {   // a: angle round the waist (0 = front, + = his left)
      mesh.position.set(cx2 + Math.sin(a) * (rx2 + out), y + dy, cz2 + Math.cos(a) * (rz2 + out)); mesh.rotation.y = a;
      mount(B.Hips, mesh);
    };
    // holster with the pistol grip showing (his right hip)
    const hol = new THREE.Group();
    hol.add(new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.17, 0.045, 2, 0.01), K.leather)); hol.children[0].position.y = -0.07;
    const grip = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.08, 0.05, 2, 0.008), K.plastic); grip.position.set(0, 0.03, -0.012); grip.rotation.x = -0.25; hol.add(grip);
    onBelt(-Math.PI / 2 - 0.15, hol, 0.03);
    const radio = new THREE.Group();
    radio.add(new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.11, 0.035, 2, 0.008), K.plastic));
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.005, 0.07, 6), K.plastic); ant.position.set(0.018, 0.085, 0); radio.add(ant);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.003, 6, 4), new THREE.MeshBasicMaterial({ color: 0x33ff55 })); led.position.set(-0.018, 0.057, 0.0); radio.add(led);
    onBelt(Math.PI / 2 + 0.25, radio, 0.025, -0.02);
    onBelt(Math.PI - 0.35, new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.06, 0.035, 2, 0.008), K.leather), 0.015, -0.01);   // cuff case
    onBelt(Math.PI + 0.35, new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.07, 0.03, 2, 0.008), K.leather), 0.015, -0.01);   // glove pouch
    onBelt(0.6, new THREE.Mesh(new RoundedBoxGeometry(0.035, 0.08, 0.03, 2, 0.008), K.leather), 0.012, -0.015);          // torch pouch
  }
}

// ---------------------------------------------------------------- robbers and passers-by
export const HAT_COLORS = { black: 0x1a1a1c, red: 0x8e1a17, grey: 0x6d6e72, green: 0x2f4a2a, blue: 0x1f3a7a, orange: 0xc4541a, white: 0xd8d6d0 };
export const BAG_COLORS = { black: 0x141416, red: 0x7a1414, blue: 0x1b2f63, tan: 0x7a5a36 };
export const CLOTHES = [[0.1, 0.1, 0.11], [0.09, 0.1, 0.14], [0.11, 0.11, 0.09], [0.14, 0.08, 0.08], [0.16, 0.16, 0.17]];

export function tintClothes(person, top, bottom) {
  for (const o of meshesOf(person.root)) {
    const n = matName(o);
    // dark street clothes: cotton and denim, not shiny (some outfits are leather, which went chrome in the torch)
    if (/Outfit_Top/.test(n) && top) { o.material = o.material.clone(); o.material.color.setRGB(...top); o.material.metalness = 0; o.material.metalnessMap = null; o.material.roughness = Math.max(0.75, o.material.roughness); }
    if (/Outfit_Bottom/.test(n) && bottom) { o.material = o.material.clone(); o.material.color.setRGB(...bottom); o.material.metalness = 0; o.material.metalnessMap = null; o.material.roughness = Math.max(0.7, o.material.roughness); }
  }
}
// a knitted beanie pulled down over the hair
export function addBeanie(person, color) {
  const K = mats(), root = person.root, B = person.B;
  root.updateMatrixWorld(true);
  const isHead = m => /Wolf3D_Head/.test(m.name);   // the skull itself; the hair gets squashed under the knit
  const top = topOf(root, isHead);
  const hs = slice(root, top - 0.07, top - 0.03, isHead);
  const cx = (hs.minX + hs.maxX) / 2, cz = (hs.minZ + hs.maxZ) / 2;
  const r = Math.max(hs.maxX - hs.minX, hs.maxZ - hs.minZ) / 2 + 0.02;
  const mat = new THREE.MeshStandardMaterial({ map: K.knit, color, roughness: 0.95 });
  const g = new THREE.Group();
  const prof = [new THREE.Vector2(r * 1.02, 0), new THREE.Vector2(r * 1.04, 0.035), new THREE.Vector2(r * 1.03, 0.05)];
  for (let i = 1; i <= 12; i++) { const a = i / 12 * Math.PI / 2; prof.push(new THREE.Vector2(Math.cos(a) * r * 1.0 + 0.0001, 0.05 + Math.sin(a) * r * 0.78)); }
  const dome = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), mat); g.add(dome);
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(r * 1.05, 0.012, 8, 40), mat); cuff.rotation.x = Math.PI / 2; cuff.position.y = 0.022; cuff.scale.z = 2.2; g.add(cuff);
  g.position.set(cx, top - 0.112, cz - 0.01); g.rotation.x = -0.16; g.scale.set(1, 1, 1.08);
  mount(B.Head, g);
  person.beanie = g;
  return g;
}
// a holdall carried in the left hand (dropped when they're caught). It lives in the scene, not on the bone:
// every frame it hangs straight down from the palm, swinging a little with the stride.
export function addBag(person, color, scene) {
  const K = mats();
  const mat = new THREE.MeshStandardMaterial({ map: K.nylon, color, roughness: 0.75 });
  const bag = new THREE.Group(), inner = new THREE.Group(); bag.add(inner);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.3, 6, 16).rotateZ(Math.PI / 2), mat); body.scale.set(1, 1, 0.85); inner.add(body);
  const zip = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.008, 0.01), K.plastic); zip.position.y = 0.105; inner.add(zip);
  for (const sx of [-1, 1]) { const h = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.008, 6, 12, Math.PI), mat); h.position.set(sx * 0.035, 0.1, 0); h.rotation.y = 0.1 * sx; inner.add(h); }
  inner.position.y = -0.17;   // handles meet at the bag's origin
  bag.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(bag);
  bag.userData.held = true; bag.userData.swing = 0;
  person.bag = bag;
  return bag;
}
const hv = new THREE.Vector3(), hv2 = new THREE.Vector3();
export function hangBag(person, dt) {
  const bag = person.bag; if (!bag || !bag.userData.held) return;
  person.B.LeftHand.getWorldPosition(hv); person.B.LeftHandMiddle1.getWorldPosition(hv2);
  hv.lerp(hv2, 0.85);
  bag.position.copy(hv);
  const sw = Math.sin(person.phase * Math.PI * 2) * 0.18 * Math.min(1, person.speed / 2);
  bag.rotation.set(sw * 0.6, person.yaw + Math.PI / 2, sw, 'YXZ');
  bag.visible = person.visible;
}
// put the bag down on the floor where it is
export function dropBag(person) {
  const bag = person.bag; if (!bag || !bag.userData.held) return null;
  bag.userData.held = false;
  bag.position.y = 0.11 + 0.17 - 0.012;   // resting on its side panel, slightly squashed
  bag.rotation.set(0, bag.rotation.y + (Math.random() - 0.5) * 0.8, 0);
  return bag;
}
// handcuffs between the wrists (world space, updated each frame)
export function makeCuffs(scene) {
  const K = mats(), g = new THREE.Group();
  for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.0055, 8, 20), K.steel); r.position.x = s * 0.05; r.rotation.y = Math.PI / 2; g.add(r); }
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.04, 6).rotateZ(Math.PI / 2), K.steel); g.add(chain);
  g.visible = false; scene.add(g);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
const ca = new THREE.Vector3(), cb = new THREE.Vector3();
export function placeCuffs(cuffs, person) {
  person.B.LeftHand.getWorldPosition(ca); person.B.RightHand.getWorldPosition(cb);
  cuffs.position.copy(ca).add(cb).multiplyScalar(0.5);
  cuffs.lookAt(cb); cuffs.rotateY(Math.PI / 2);
  const d = ca.distanceTo(cb); cuffs.children[0].position.x = -d / 2; cuffs.children[1].position.x = d / 2; cuffs.children[2].scale.x = Math.max(0.2, (d - 0.07) / 0.04);
}
