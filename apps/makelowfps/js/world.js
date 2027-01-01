// MAKE LOW FPS — the room. A gamer's bedroom at night, built from real-world sizes (metres) with
// procedurally painted PBR textures: oak floor, plaster walls, fabric, brushed metal, a rainy city outside.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

export const ROOM = { x0: -3.5, x1: 3.5, z0: -3, z1: 3, h: 2.7 };
export const WIN = { z0: -0.8, z1: 0.8, y0: 0.9, y1: 2.2 };   // window in the west wall

let seed = 1234567;
export const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * (seed / 2147483647); };

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, { srgb = true, repeat = null, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

// ---------- textures ----------
function oakFloor() {
  const S = 2048, col = canvas(S, S), rough = canvas(S, S), c = col.getContext('2d'), r = rough.getContext('2d');
  const plankW = S / 16;          // 2.4 m square → 15 cm planks
  r.fillStyle = '#7a7a7a'; r.fillRect(0, 0, S, S);
  for (let i = 0; i < 16; i++) {
    let y = -rnd(0, S * 0.6);
    while (y < S) {
      const len = rnd(S * 0.45, S * 0.9), x = i * plankW;
      const hue = rnd(25, 30), sat = rnd(28, 36), lig = rnd(31, 39);
      const g = c.createLinearGradient(x, 0, x + plankW, 0);
      g.addColorStop(0, hsl(hue, sat, lig - 2)); g.addColorStop(0.5, hsl(hue, sat, lig + 2)); g.addColorStop(1, hsl(hue, sat, lig - 3));
      c.fillStyle = g; c.fillRect(x, y, plankW, len);
      // grain: long wavy strokes along the plank
      c.save(); c.beginPath(); c.rect(x, y, plankW, len); c.clip();
      for (let k = 0; k < 46; k++) {
        const gx = x + rnd(0, plankW), amp = rnd(1, 6), fr = rnd(0.004, 0.02), ph = rnd(0, 6);
        c.strokeStyle = hsl(hue - 4, sat + 8, lig - rnd(6, 16), rnd(0.12, 0.38)); c.lineWidth = rnd(0.6, 2.2);
        c.beginPath();
        for (let yy = y; yy <= y + len; yy += 14) c.lineTo(gx + Math.sin(yy * fr + ph) * amp + Math.sin(yy * fr * 3.1) * amp * 0.3, yy);
        c.stroke();
      }
      if (rnd() < 0.35) { // a knot
        const kx = x + rnd(10, plankW - 10), ky = y + rnd(20, len - 20);
        for (let k = 6; k > 0; k--) { c.strokeStyle = hsl(hue - 6, sat + 10, lig - 18 + k, 0.35); c.lineWidth = 1.2; c.beginPath(); c.ellipse(kx, ky, k * 2.2, k * 4.5, 0, 0, 7); c.stroke(); }
      }
      c.restore();
      // the gap between boards
      c.fillStyle = 'rgba(20,10,4,.85)'; c.fillRect(x, y, plankW, 2); c.fillRect(x, y, 2, len);
      r.fillStyle = `rgb(${rnd(95, 140)},${0},0)`; r.fillStyle = `hsl(0,0%,${rnd(36, 52)}%)`; r.fillRect(x + 2, y + 2, plankW - 2, len - 2);
      y += len;
    }
  }
  // fine scuffs on the lacquer
  for (let i = 0; i < 2500; i++) { r.strokeStyle = `rgba(255,255,255,${rnd(0.03, 0.1)})`; r.lineWidth = 1; const x = rnd(0, S), y = rnd(0, S), a = rnd(0, 6); r.beginPath(); r.moveTo(x, y); r.lineTo(x + Math.cos(a) * rnd(4, 30), y + Math.sin(a) * rnd(4, 30)); r.stroke(); }
  return { map: tex(col, { repeat: [7 / 2.4, 6 / 2.4] }), roughnessMap: tex(rough, { srgb: false, repeat: [7 / 2.4, 6 / 2.4] }) };
}
function plaster(base = [224, 219, 210]) {
  const S = 512, c = canvas(S, S), x = c.getContext('2d'), b = canvas(S, S), bx = b.getContext('2d');
  const img = x.createImageData(S, S), bi = bx.createImageData(S, S);
  for (let i = 0; i < S * S; i++) {
    const px = i % S, py = (i / S) | 0;
    const n = (Math.sin(px * 0.05) * Math.sin(py * 0.043) + Math.sin(px * 0.13 + py * 0.07)) * 0.8 + rnd(-1.6, 1.6);
    img.data[i * 4] = base[0] + n; img.data[i * 4 + 1] = base[1] + n; img.data[i * 4 + 2] = base[2] + n; img.data[i * 4 + 3] = 255;
    const bn = 128 + rnd(-12, 12); bi.data[i * 4] = bi.data[i * 4 + 1] = bi.data[i * 4 + 2] = bn; bi.data[i * 4 + 3] = 255;
  }
  x.putImageData(img, 0, 0); bx.putImageData(bi, 0, 0);
  return { map: tex(c, { repeat: [3, 1.5] }), bumpMap: tex(b, { srgb: false, repeat: [3, 1.5] }) };
}
function fabric(h, s, l, rep = 4, stripe = 0) {
  const S = 256, c = canvas(S, S), x = c.getContext('2d');
  x.fillStyle = hsl(h, s, l); x.fillRect(0, 0, S, S);
  for (let i = 0; i < S; i += 2) {
    x.fillStyle = `rgba(0,0,0,${rnd(0.04, 0.12)})`; x.fillRect(0, i, S, 1);
    x.fillStyle = `rgba(255,255,255,${rnd(0.02, 0.07)})`; x.fillRect(i, 0, 1, S);
  }
  if (stripe) for (let i = 0; i < S; i += S / stripe) { x.fillStyle = 'rgba(255,255,255,.08)'; x.fillRect(i, 0, S / stripe / 3, S); }
  return tex(c, { repeat: [rep, rep] });
}
function rugTex() {
  const S = 1024, c = canvas(S, S * 0.7), x = c.getContext('2d'), W = S, H = S * 0.7;
  x.fillStyle = '#5a2c28'; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#c9a46a'; x.lineWidth = 10; x.strokeRect(30, 30, W - 60, H - 60);
  x.strokeStyle = '#1f2a3a'; x.lineWidth = 22; x.strokeRect(60, 60, W - 120, H - 120);
  for (let i = 0; i < 9; i++) { x.save(); x.translate(W / 2, H / 2); x.rotate(i * Math.PI / 4.5); x.fillStyle = i % 2 ? '#c9a46a' : '#2b3d55'; x.beginPath(); x.ellipse(0, 0, 210 - i * 18, 70 - i * 6, 0, 0, 7); x.fill(); x.restore(); }
  for (let i = 0; i < 40000; i++) { x.fillStyle = `rgba(${rnd() < .5 ? '0,0,0' : '255,240,220'},${rnd(0.03, 0.09)})`; x.fillRect(rnd(0, W), rnd(0, H), 2, 2); }
  return tex(c);
}
function poster(kind) {
  const W = 512, H = 720, c = canvas(W, H), x = c.getContext('2d');
  if (kind === 0) { // synthwave sunset — an original "NEON DRIFT" poster
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#1b0b3a'); g.addColorStop(0.55, '#c2307a'); g.addColorStop(0.75, '#ff9a3c'); g.addColorStop(1, '#170b2b');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = '#ffd65a'; x.beginPath(); x.arc(W / 2, H * 0.55, 150, Math.PI, 0); x.fill();
    x.fillStyle = '#170b2b'; for (let i = 0; i < 8; i++) x.fillRect(0, H * 0.45 + i * 18, W, 4 + i);
    x.strokeStyle = '#ff4fd8'; x.lineWidth = 2; for (let i = -10; i <= 10; i++) { x.beginPath(); x.moveTo(W / 2, H * 0.62); x.lineTo(W / 2 + i * 90, H); x.stroke(); }
    for (let i = 0; i < 8; i++) { const y = H * 0.62 + Math.pow(i / 8, 2) * H * 0.38; x.beginPath(); x.moveTo(0, y); x.lineTo(W, y); x.stroke(); }
    x.font = 'bold 74px Bebas, Impact, sans-serif'; x.fillStyle = '#fff'; x.textAlign = 'center'; x.fillText('NEON DRIFT', W / 2, 110);
    x.font = '22px Oswald, sans-serif'; x.fillText('MIDNIGHT EDITION', W / 2, 146);
  } else if (kind === 1) { // mountain print
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#dfe8ec'); g.addColorStop(1, '#9fb5bf'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    for (let l = 0; l < 4; l++) { x.fillStyle = ['#7d95a1', '#5c7480', '#3c5260', '#22323d'][l]; x.beginPath(); x.moveTo(0, H); let y = H * (0.45 + l * 0.12); for (let px = 0; px <= W; px += 16) { y += rnd(-22, 22); y = Math.min(H * (0.5 + l * 0.12), Math.max(H * (0.3 + l * 0.1), y)); x.lineTo(px, y); } x.lineTo(W, H); x.fill(); }
    x.fillStyle = '#22323d'; x.font = '28px Oswald, sans-serif'; x.textAlign = 'center'; x.fillText('S U M M I T', W / 2, 70);
  } else { // game tournament poster
    x.fillStyle = '#0d1117'; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 30; i++) { x.strokeStyle = `hsla(${190 + i * 3},90%,60%,${0.6 - i * 0.018})`; x.lineWidth = 3; x.beginPath(); x.arc(W / 2, H * 0.45, 40 + i * 9, 0, 7); x.stroke(); }
    x.font = 'bold 96px Bebas, Impact, sans-serif'; x.fillStyle = '#5df2ff'; x.textAlign = 'center'; x.fillText('LAN 2026', W / 2, H * 0.85);
    x.font = '24px Oswald, sans-serif'; x.fillStyle = '#fff'; x.fillText('BRING YOUR OWN RIG', W / 2, H * 0.92);
  }
  return tex(c);
}
function skyline() {
  const W = 2048, H = 1024, c = canvas(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#03050c'); g.addColorStop(0.55, '#0d1424'); g.addColorStop(0.8, '#2a2333'); g.addColorStop(1, '#1a1522');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // moon behind clouds
  const mg = x.createRadialGradient(1500, 220, 10, 1500, 220, 160); mg.addColorStop(0, 'rgba(220,230,255,.9)'); mg.addColorStop(0.15, 'rgba(200,215,255,.35)'); mg.addColorStop(1, 'rgba(120,140,200,0)');
  x.fillStyle = mg; x.fillRect(1300, 40, 400, 400);
  for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(40,45,60,${rnd(0.1, 0.3)})`; x.beginPath(); x.ellipse(rnd(0, W), rnd(80, 420), rnd(80, 300), rnd(14, 40), 0, 0, 7); x.fill(); }
  for (let layer = 0; layer < 3; layer++) {
    let px = -20;
    while (px < W) {
      const bw = rnd(50, 150) * (1 + layer * 0.3), bh = rnd(120, 520) * (1 - layer * 0.15), top = H - bh - layer * 30;
      const shade = 8 + layer * 7;
      x.fillStyle = `rgb(${shade},${shade + 2},${shade + 8})`; x.fillRect(px, top, bw, bh + 60);
      for (let wy = top + 12; wy < H; wy += 16) for (let wx = px + 8; wx < px + bw - 8; wx += 13) {
        if (rnd() < 0.28) { x.fillStyle = rnd() < 0.8 ? `rgba(255,${rnd(190, 225)},${rnd(120, 170)},${rnd(0.5, 0.95)})` : `rgba(160,200,255,${rnd(0.5, 0.9)})`; x.fillRect(wx, wy, 7, 9); }
      }
      if (rnd() < 0.2) { x.fillStyle = '#ff2a2a'; x.fillRect(px + bw / 2 - 2, top - 8, 4, 4); }
      px += bw + rnd(4, 30);
    }
  }
  return tex(c);
}

// ---------- helpers ----------
const shadowAll = o => o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
function rbox(w, h, d, mat, r = 0.01, seg = 2) { return new THREE.Mesh(r > 0 ? new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2)) : new THREE.BoxGeometry(w, h, d), mat); }
function at(m, x, y, z, parent) { m.position.set(x, y, z); if (parent) parent.add(m); return m; }

/** The whole room. Returns everything main.js needs to animate and to make lag with. */
export function buildRoom(scene) {
  const colliders = [];   // {x0,x1,z0,z1,y1} boxes the player and balls bump into
  const solid = (x0, x1, z0, z1, y1, y0 = 0) => colliders.push({ x0, x1, z0, z1, y0, y1 });
  const stations = [];
  const station = (id, root, name, verb) => { const s = { id, root, name, verb }; root.traverse(o => { if (o.isMesh) o.userData.station = s; }); stations.push(s); return s; };

  // ---- materials ----
  const fl = oakFloor();
  const M = {
    floor: new THREE.MeshStandardMaterial({ ...fl, roughness: 1, metalness: 0, color: 0xffffff }),
    wall: new THREE.MeshStandardMaterial({ ...plaster([206, 208, 214]), bumpScale: 0.25, roughness: 0.92 }),
    accent: new THREE.MeshStandardMaterial({ ...plaster([46, 58, 74]), bumpScale: 0.25, roughness: 0.9 }),
    ceiling: new THREE.MeshStandardMaterial({ map: plaster([236, 234, 230]).map, roughness: 0.95 }),
    trim: new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.4 }),
    walnut: new THREE.MeshStandardMaterial({ color: 0x8a5a3a, roughness: 0.45, map: fabric(24, 35, 26, 2) }),
    oak: new THREE.MeshStandardMaterial({ color: 0xb08860, roughness: 0.55 }),
    blackMetal: new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.35, metalness: 0.8 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xb9bdc4, roughness: 0.22, metalness: 1 }),
    plastic: new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.55 }),
    plasticW: new THREE.MeshStandardMaterial({ color: 0xe8e8e6, roughness: 0.5 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.12, envMapIntensity: 1.5, depthWrite: false }),
    tintGlass: new THREE.MeshPhysicalMaterial({ color: 0x8090a0, roughness: 0.05, transparent: true, opacity: 0.22, depthWrite: false, envMapIntensity: 1.2 }),
    duvet: new THREE.MeshStandardMaterial({ map: fabric(215, 18, 38, 6), roughness: 0.95 }),
    sheet: new THREE.MeshStandardMaterial({ map: fabric(40, 10, 88, 8), roughness: 0.95 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x18191d, roughness: 0.38, map: fabric(0, 0, 14, 10) }),
    red: new THREE.MeshStandardMaterial({ color: 0xb3141c, roughness: 0.45 }),
    cardboard: new THREE.MeshStandardMaterial({ color: 0xa57a4c, roughness: 0.9, map: fabric(32, 40, 48, 3, 6) }),
    crate: new THREE.MeshStandardMaterial({ color: 0xc49a66, roughness: 0.75, map: fabric(30, 35, 55, 2, 3) }),
    pot: new THREE.MeshStandardMaterial({ color: 0xd8d2c8, roughness: 0.7 }),
    leaf: new THREE.MeshStandardMaterial({ color: 0x2f6b2a, roughness: 0.6, side: THREE.DoubleSide }),
    soil: new THREE.MeshStandardMaterial({ color: 0x2a1c12, roughness: 1 }),
    screenOff: new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.12, metalness: 0.3 }),
  };

  const room = new THREE.Group(); scene.add(room);
  const { x0, x1, z0, z1, h } = ROOM;
  // floor + ceiling
  const floor = at(new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), M.floor), 0, 0, 0, room); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  const ceil = at(new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), M.ceiling), 0, h, 0, room); ceil.rotation.x = Math.PI / 2; ceil.receiveShadow = true;
  // walls: thin boxes so they cast shadows (the moon only gets in through the window)
  const T = 0.12;
  const wall = (w, hh, mat, x, y, z, ry) => { const m = at(new THREE.Mesh(new THREE.BoxGeometry(w, hh, T), mat), x, y, z, room); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; return m; };
  wall(x1 - x0, h, M.accent, 0, h / 2, z0 - T / 2, 0);            // north (behind the desk) — dark accent wall
  wall(x1 - x0, h, M.wall, 0, h / 2, z1 + T / 2, 0);              // south
  wall(z1 - z0, h, M.wall, x1 + T / 2, h / 2, 0, Math.PI / 2);   // east
  // west wall with the window hole
  const ww = (zA, zB, yA, yB) => wall(zB - zA, yB - yA, M.wall, x0 - T / 2, (yA + yB) / 2, (zA + zB) / 2, Math.PI / 2);
  ww(z0, WIN.z0, 0, h); ww(WIN.z1, z1, 0, h); ww(WIN.z0, WIN.z1, 0, WIN.y0); ww(WIN.z0, WIN.z1, WIN.y1, h);
  // trim
  const trimRun = (len, x, z, ry, y = 0.05, hh = 0.1) => { const m = at(new THREE.Mesh(new THREE.BoxGeometry(len, hh, 0.018), M.trim), x, y, z, room); m.rotation.y = ry; m.receiveShadow = true; };
  trimRun(x1 - x0, 0, z0 + 0.009, 0); trimRun(x1 - x0, 0, z1 - 0.009, 0); trimRun(z1 - z0, x1 - 0.009, 0, Math.PI / 2); trimRun(z1 - z0, x0 + 0.009, 0, Math.PI / 2);
  trimRun(x1 - x0, 0, z0 + 0.009, 0, h - 0.04, 0.08); trimRun(x1 - x0, 0, z1 - 0.009, 0, h - 0.04, 0.08); trimRun(z1 - z0, x1 - 0.009, 0, Math.PI / 2, h - 0.04, 0.08); trimRun(z1 - z0, x0 + 0.009, 0, Math.PI / 2, h - 0.04, 0.08);
  solid(-99, x0, -99, 99, 9); solid(x1, 99, -99, 99, 9); solid(-99, 99, -99, z0, 9); solid(-99, 99, z1, 99, 9);

  // ---- window, glass and the city outside ----
  const win = new THREE.Group(); room.add(win);
  const fw = 0.06, wz = (WIN.z0 + WIN.z1) / 2, wy = (WIN.y0 + WIN.y1) / 2, wW = WIN.z1 - WIN.z0, wH = WIN.y1 - WIN.y0;
  const frameBar = (w, hh, y, z) => { const m = at(rbox(0.14, hh, w, M.trim, 0.008), x0 - 0.02, y, z, win); m.castShadow = true; };
  frameBar(wW + fw * 2, fw, WIN.y0 - fw / 2, wz); frameBar(wW + fw * 2, fw, WIN.y1 + fw / 2, wz); frameBar(fw, wH, wy, WIN.z0 - fw / 2); frameBar(fw, wH, wy, WIN.z1 + fw / 2);
  frameBar(0.04, wH, wy, wz); frameBar(wW, 0.04, wy + 0.15, wz);
  at(rbox(0.26, 0.035, wW + 0.24, M.trim, 0.01), x0 + 0.06, WIN.y0 - 0.075, wz, win).castShadow = true; // sill
  const glass = at(new THREE.Mesh(new THREE.PlaneGeometry(wW, wH), M.glass), x0 - 0.03, wy, wz, win); glass.rotation.y = Math.PI / 2;
  const sky = new THREE.MeshBasicMaterial({ map: skyline(), fog: false });
  const city = at(new THREE.Mesh(new THREE.PlaneGeometry(90, 45), sky), x0 - 32, 6, 0, scene); city.rotation.y = Math.PI / 2;
  const ground = at(new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.3, metalness: 0.2 })), x0 - 20, -4, 0, scene); ground.rotation.x = -Math.PI / 2;
  // curtains
  const curtainMat = new THREE.MeshStandardMaterial({ map: fabric(350, 20, 22, 3), roughness: 0.95, side: THREE.DoubleSide });
  for (const side of [-1, 1]) {
    const g = new THREE.PlaneGeometry(0.5, 2.3, 24, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 40) * 0.03);
    g.computeVertexNormals();
    const cm = at(new THREE.Mesh(g, curtainMat), x0 + 0.08, 1.38, wz + side * (wW / 2 + 0.35), room); cm.rotation.y = Math.PI / 2; cm.castShadow = true;
  }
  const rod = at(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 2.6), M.blackMetal), x0 + 0.1, 2.5, wz, room); rod.rotation.x = Math.PI / 2;
  const windowHit = at(new THREE.Mesh(new THREE.PlaneGeometry(wW, wH), new THREE.MeshBasicMaterial({ visible: false })), x0 + 0.01, wy, wz, room); windowHit.rotation.y = Math.PI / 2;
  const winStation = station('window', windowHit, 'Window', 'Make it storm (+ rain, lightning)');
  winStation.extra = [glass];

  // ---- desk, chair, gaming PC ----
  const desk = new THREE.Group(); room.add(desk);
  at(rbox(1.7, 0.04, 0.75, M.walnut, 0.01), 0, 0.73, -2.62, desk);
  for (const sx of [-0.8, 0.8]) { at(rbox(0.06, 0.71, 0.66, M.blackMetal, 0.01), sx, 0.355, -2.62, desk); }
  at(rbox(1.5, 0.05, 0.03, M.blackMetal, 0.005), 0, 0.62, -2.95, desk);
  solid(-0.85, 0.85, -3, -2.24, 0.75);
  // mouse pad, keyboard (real keycaps), mouse
  at(rbox(0.9, 0.003, 0.4, new THREE.MeshStandardMaterial({ color: 0x0d0e11, roughness: 0.95 }), 0.002), 0.05, 0.751, -2.45, desk);
  const kb = new THREE.Group(); at(kb, -0.08, 0.755, -2.45, desk);
  at(rbox(0.44, 0.022, 0.14, M.blackMetal, 0.006), 0, 0.011, 0, kb);
  const keyGeo = new RoundedBoxGeometry(0.0165, 0.01, 0.0165, 1, 0.003);
  const keys = new THREE.InstancedMesh(keyGeo, new THREE.MeshStandardMaterial({ color: 0x24262b, roughness: 0.6 }), 23 * 6);
  let ki = 0; const km = new THREE.Matrix4();
  for (let r = 0; r < 6; r++) for (let cI = 0; cI < 23; cI++) { if (cI > 14 && cI < 16) continue; km.makeTranslation(-0.205 + cI * 0.0187, 0.027, -0.054 + r * 0.0205); keys.setMatrixAt(ki++, km); }
  keys.count = ki; keys.castShadow = true; kb.add(keys);
  const kbGlow = new THREE.MeshBasicMaterial({ color: 0x00ffd5 });
  at(new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.002, 0.13), kbGlow), 0, 0.023, 0, kb);
  const mouse = at(new THREE.Mesh(new THREE.SphereGeometry(0.035, 24, 16), M.plastic), 0.3, 0.765, -2.44, desk); mouse.scale.set(0.9, 0.45, 1.6);
  station('keys', kb, 'Keyboard', 'Type something');
  // monitor
  const mon = new THREE.Group(); at(mon, 0, 0.75, -2.8, desk);
  at(rbox(0.25, 0.012, 0.2, M.blackMetal, 0.006), 0, 0.006, 0, mon);
  at(rbox(0.05, 0.3, 0.025, M.blackMetal, 0.008), 0, 0.15, -0.03, mon);
  at(rbox(0.74, 0.44, 0.035, M.plastic, 0.012), 0, 0.42, 0, mon);
  const monC = canvas(1280, 720), monTex = tex(monC);
  const monScreen = at(new THREE.Mesh(new THREE.PlaneGeometry(0.715, 0.405), new THREE.MeshStandardMaterial({ map: monTex, emissiveMap: monTex, emissive: 0xffffff, emissiveIntensity: 0.85, roughness: 0.25, color: 0x000000 })), 0, 0.42, 0.0185, mon);
  station('pc', mon, 'Gaming PC', 'Open GRAPHICS SETTINGS');
  solid(-0.38, 0.38, -2.84, -2.76, 1.2, 0.75);         // monitor panel
  // desk lamp
  const dl = new THREE.Group(); at(dl, -0.68, 0.75, -2.78, desk);
  at(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.02, 32), M.blackMetal), 0, 0.01, 0, dl);
  const arm1 = at(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.42), M.blackMetal), 0.05, 0.2, 0, dl); arm1.rotation.z = -0.3;
  const arm2 = at(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.36), M.blackMetal), 0.2, 0.43, 0.05, dl); arm2.rotation.z = 1.1;
  const head = at(new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.12, 32, 1, true), M.blackMetal), 0.35, 0.36, 0.08, dl); head.rotation.z = 0.5;
  at(new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 8), new THREE.MeshBasicMaterial({ color: 0xfff1d6 })), 0.34, 0.33, 0.08, dl);
  const deskLight = new THREE.SpotLight(0xffd9a8, 6, 3, 0.75, 0.6, 2); deskLight.position.set(-0.34, 1.08, -2.7); deskLight.target.position.set(-0.2, 0.75, -2.45);
  scene.add(deskLight, deskLight.target);
  // speakers, mug, headphones stand
  for (const sx of [-0.55, 0.55]) { const sp = at(rbox(0.12, 0.2, 0.14, M.plastic, 0.01), sx, 0.85, -2.85, desk); at(new THREE.Mesh(new THREE.CircleGeometry(0.035, 24), M.blackMetal), 0, -0.03, 0.0705, sp); at(new THREE.Mesh(new THREE.CircleGeometry(0.018, 24), M.blackMetal), 0, 0.055, 0.0705, sp); }
  const mug = at(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.037, 0.1, 32), new THREE.MeshStandardMaterial({ color: 0xe6e1d6, roughness: 0.25 })), 0.6, 0.8, -2.5, desk);
  const handle = at(new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.007, 8, 20), mug.material), 0.045, 0, 0, mug); handle.rotation.y = 0;
  at(new THREE.Mesh(new THREE.CircleGeometry(0.036, 24), new THREE.MeshStandardMaterial({ color: 0x2b170b, roughness: 0.1 })), 0, 0.04, 0, mug).rotation.x = -Math.PI / 2;
  shadowAll(desk);
  monScreen.castShadow = false;

  // gaming PC tower (the crypto miner lives in here)
  const tower = new THREE.Group(); at(tower, 1.12, 0, -2.6, room);
  at(rbox(0.23, 0.5, 0.48, M.blackMetal, 0.01), 0, 0.27, 0, tower);
  for (const sz of [-0.2, 0.2]) for (const sx of [-0.09, 0.09]) at(new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.02), M.plastic), sx, 0.01, sz, tower);
  const tGlass = at(new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.44), M.tintGlass), -0.1155, 0.27, 0, tower); tGlass.rotation.y = -Math.PI / 2;
  // inside: motherboard, GPU, 3 RGB fans
  at(new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.4, 0.4), new THREE.MeshStandardMaterial({ color: 0x0f1a12, roughness: 0.6 })), 0.1, 0.28, 0.0, tower);
  at(rbox(0.12, 0.05, 0.3, M.plastic, 0.005), 0.03, 0.2, -0.02, tower);
  const rgbMat = new THREE.MeshBasicMaterial({ color: 0xff00aa });
  at(new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.005, 0.28), rgbMat), -0.03, 0.2, -0.02, tower);
  const fans = [];
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Group(); at(f, 0, 0.13 + i * 0.13, 0.225, tower);
    at(new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.004, 8, 40), rgbMat), 0, 0, 0, f);
    const blades = new THREE.Group(); f.add(blades);
    for (let b = 0; b < 7; b++) { const bl = at(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.012, 0.002), new THREE.MeshStandardMaterial({ color: 0x2a2a30, transparent: true, opacity: 0.85 })), 0, 0, 0, blades); bl.geometry.translate(0.025, 0, 0); bl.rotation.z = b * Math.PI * 2 / 7; bl.rotation.x = 0.4; }
    fans.push(blades);
  }
  at(new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.46), new THREE.MeshStandardMaterial({ color: 0x090a0c, roughness: 0.3, transparent: true, opacity: 0.55 })), 0, 0.27, 0.2405, tower);
  const lcd = at(new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.09), new THREE.MeshBasicMaterial({ color: 0x113322 })), 0, 0.44, 0.242, tower);
  const towerLight = new THREE.PointLight(0xff00aa, 0.6, 1.6, 2); towerLight.position.set(1.0, 0.3, -2.4); scene.add(towerLight);
  shadowAll(tower); tGlass.castShadow = false;
  solid(0.99, 1.25, -2.85, -2.35, 0.52);
  station('miner', tower, 'Gaming PC tower', 'Start a CRYPTO MINER (+GPU load)');

  // gaming chair
  const chair = new THREE.Group(); at(chair, 0.05, 0, -1.85, room); chair.rotation.y = 0.15;
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2, leg = at(rbox(0.3, 0.03, 0.04, M.blackMetal, 0.008), Math.cos(a) * 0.15, 0.07, Math.sin(a) * 0.15, chair); leg.rotation.y = -a; at(new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 8), M.plastic), Math.cos(a) * 0.3, 0.028, Math.sin(a) * 0.3, chair); }
  at(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.36), M.steel), 0, 0.26, 0, chair);
  at(rbox(0.52, 0.1, 0.5, M.leather, 0.04, 3), 0, 0.48, 0, chair);
  const back = at(rbox(0.5, 0.8, 0.1, M.leather, 0.045, 3), 0, 0.93, 0.24, chair); back.rotation.x = 0.12;
  at(rbox(0.12, 0.62, 0.012, M.red, 0.005), 0, 0.93, 0.29, chair).rotation.x = 0.12;
  for (const sx of [-0.27, 0.27]) { at(rbox(0.06, 0.03, 0.3, M.plastic, 0.01), sx, 0.7, 0.02, chair); at(new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.18), M.blackMetal), sx, 0.6, 0.04, chair); }
  shadowAll(chair);
  solid(-0.25, 0.35, -2.15, -1.55, 0.55);
  station('chair', chair, 'Gaming chair', 'Spin it');

  // ---- bed + laptop ----
  const bed = new THREE.Group(); at(bed, 2.73, 0, -1.9, room);
  at(rbox(1.55, 0.26, 2.1, M.oak, 0.02), 0, 0.15, 0, bed);
  at(rbox(1.45, 0.22, 2.0, M.sheet, 0.06, 3), 0, 0.38, 0, bed);
  const duv = at(rbox(1.5, 0.08, 1.4, M.duvet, 0.04, 3), 0, 0.5, 0.32, bed); duv.rotation.x = 0.01;
  at(rbox(1.55, 1.0, 0.08, M.oak, 0.02), 0, 0.5, -1.05, bed);
  for (const sx of [-0.36, 0.36]) at(rbox(0.6, 0.14, 0.38, M.sheet, 0.06, 4), sx, 0.56, -0.8, bed).rotation.x = -0.25;
  shadowAll(bed);
  solid(1.95, 3.5, -2.96, -0.84, 0.54);
  solid(1.95, 3.5, -3.0, -2.9, 1.0);                  // headboard
  const lap = new THREE.Group(); at(lap, 2.45, 0.545, -1.35, room); lap.rotation.y = -0.5;
  const alu = new THREE.MeshStandardMaterial({ color: 0x9da2aa, roughness: 0.3, metalness: 0.9 });
  at(rbox(0.32, 0.015, 0.22, alu, 0.005), 0, 0.0075, 0, lap);
  at(new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.1), new THREE.MeshStandardMaterial({ color: 0x111113, roughness: 0.6 })), 0, 0.0155, -0.02, lap).rotation.x = -Math.PI / 2;
  const lid = new THREE.Group(); at(lid, 0, 0.015, -0.11, lap); lid.rotation.x = -0.32;
  at(rbox(0.32, 0.21, 0.008, alu, 0.004), 0, 0.105, -0.004, lid);
  const lapC = canvas(800, 500), lapTex = tex(lapC);
  at(new THREE.Mesh(new THREE.PlaneGeometry(0.29, 0.18), new THREE.MeshBasicMaterial({ map: lapTex })), 0, 0.105, 0.0005, lid);
  shadowAll(lap);
  station('laptop', lap, 'Laptop', 'Open 10 more browser tabs (+CPU)');

  // ---- TV on a low cabinet (south wall) ----
  const tvG = new THREE.Group(); at(tvG, 0, 0, 2.78, room);
  at(rbox(1.7, 0.48, 0.42, M.walnut, 0.01), 0, 0.26, 0, tvG);
  at(new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.003, 0.4), M.blackMetal), 0, 0.02, 0, tvG);
  at(rbox(1.3, 0.76, 0.045, M.plastic, 0.01), 0, 1.05, 0.1, tvG);
  const tvC = canvas(640, 360), tvTex = tex(tvC);
  const tvScreen = at(new THREE.Mesh(new THREE.PlaneGeometry(1.27, 0.715), new THREE.MeshBasicMaterial({ map: tvTex })), 0, 1.05, 0.074, tvG); tvScreen.rotation.y = Math.PI;
  at(rbox(0.3, 0.02, 0.18, M.plastic, 0.005), 0, 0.51, 0.08, tvG);
  at(rbox(0.05, 0.18, 0.04, M.plastic, 0.005), 0, 0.6, 0.12, tvG);
  // game console + a plant on the cabinet
  at(rbox(0.3, 0.06, 0.24, M.plasticW, 0.01), -0.55, 0.53, -0.02, tvG);
  shadowAll(tvG); tvScreen.castShadow = false;
  tvG.rotation.y = 0;
  solid(-0.85, 0.85, 2.57, 3, 0.5);
  solid(-0.66, 0.66, 2.84, 2.92, 1.44, 0.66);          // TV panel
  station('tv', tvG, 'TV', 'Play 4K static (+CPU)');

  // ---- coffee table + rug + candle pack ----
  const rug = at(new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.8), new THREE.MeshStandardMaterial({ map: rugTex(), roughness: 1 })), -0.6, 0.004, 0.9, room); rug.rotation.x = -Math.PI / 2; rug.receiveShadow = true;
  const ct = new THREE.Group(); at(ct, -0.9, 0, 0.9, room);
  at(rbox(1.0, 0.04, 0.55, M.oak, 0.012), 0, 0.42, 0, ct);
  for (const [sx, sz] of [[-0.45, -0.22], [0.45, -0.22], [-0.45, 0.22], [0.45, 0.22]]) at(rbox(0.04, 0.4, 0.04, M.oak, 0.006), sx, 0.2, sz, ct);
  at(rbox(0.9, 0.02, 0.45, M.oak, 0.006), 0, 0.12, 0, ct);
  shadowAll(ct);
  solid(-1.42, -0.38, 0.6, 1.2, 0.44);
  const cpack = new THREE.Group(); at(cpack, -0.75, 0.44, 0.85, room);
  at(rbox(0.22, 0.09, 0.14, new THREE.MeshStandardMaterial({ color: 0x8a2433, roughness: 0.8 }), 0.004), 0, 0.045, 0, cpack);
  for (let i = 0; i < 3; i++) at(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.12, 16), new THREE.MeshStandardMaterial({ color: 0xf3ecdc, roughness: 0.7 })), -0.05 + i * 0.05, 0.11, 0, cpack);
  shadowAll(cpack);
  station('candles', cpack, 'Pack of candles', 'Light 8 candles (+lights)');
  // a game controller and remote on the table
  at(rbox(0.15, 0.03, 0.09, M.plastic, 0.015), -1.15, 0.455, 0.95, room).castShadow = true;

  // ---- bookshelf ----
  const shelf = new THREE.Group(); at(shelf, -1.75, 0, 2.82, room);
  at(rbox(0.9, 1.8, 0.02, M.walnut, 0.004), 0, 0.9, 0.15, shelf);
  for (const sx of [-0.44, 0.44]) at(rbox(0.02, 1.8, 0.32, M.walnut, 0.004), sx, 0.9, 0, shelf);
  for (let s = 0; s < 5; s++) {
    at(rbox(0.88, 0.02, 0.3, M.walnut, 0.004), 0, 0.02 + s * 0.44, 0, shelf);
    if (s === 4) break;
    let bx = -0.4;
    while (bx < 0.36) {
      const bw = rnd(0.025, 0.05), bh = rnd(0.2, 0.33);
      if (rnd() < 0.12) { bx += 0.06; continue; }
      const b = at(rbox(bw, bh, rnd(0.17, 0.23), new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(rnd(), rnd(0.3, 0.6), rnd(0.18, 0.45)), roughness: 0.7 }), 0.003), bx + bw / 2, 0.03 + s * 0.44 + bh / 2, -0.02, shelf);
      if (rnd() < 0.08) b.rotation.z = 0.2;
      bx += bw + 0.003;
    }
  }
  shadowAll(shelf);
  solid(-2.22, -1.28, 2.64, 3, 1.82);

  // ---- plant ----
  const plant = new THREE.Group(); at(plant, -3.15, 0, -2.7, room);
  at(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.36, 32), M.pot), 0, 0.18, 0, plant);
  at(new THREE.Mesh(new THREE.CircleGeometry(0.16, 24), M.soil), 0, 0.35, 0, plant).rotation.x = -Math.PI / 2;
  const leafGeo = new THREE.SphereGeometry(0.1, 12, 8); leafGeo.scale(0.45, 0.05, 1.2); leafGeo.translate(0, 0, 0.11);
  for (let i = 0; i < 38; i++) {
    const stem = new THREE.Group(); at(stem, 0, 0.35, 0, plant);
    const a = rnd(0, Math.PI * 2), tilt = rnd(0.2, 1.1), len = rnd(0.35, 0.95);
    stem.rotation.set(0, a, 0);
    const st = at(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, len), new THREE.MeshStandardMaterial({ color: 0x4d6b2a })), 0, len / 2, 0, stem);
    stem.rotateX(tilt);
    const lf = at(new THREE.Mesh(leafGeo, M.leaf), 0, len, 0, stem); lf.rotation.x = -tilt - rnd(0.2, 0.8); lf.scale.setScalar(rnd(1.1, 2.0));
  }
  shadowAll(plant);
  solid(-3.35, -2.95, -2.9, -2.5, 1.2);

  // ---- posters ----
  const posterAt = (k, x, y, z, ry, s = 1) => { const p = at(new THREE.Mesh(new THREE.PlaneGeometry(0.5 * s, 0.7 * s), new THREE.MeshStandardMaterial({ map: poster(k), roughness: 0.35 })), x, y, z, room); p.rotation.y = ry; p.receiveShadow = true; return p; };
  posterAt(0, -1.6, 1.65, z0 + 0.005, 0); posterAt(2, 1.75, 1.65, z0 + 0.005, 0); posterAt(1, x1 - 0.005, 1.6, -1.6, -Math.PI / 2, 1.1);

  // ---- door + light switch ----
  const door = new THREE.Group(); at(door, 2.3, 0, z1 - 0.01, room);
  at(rbox(0.9, 2.05, 0.04, new THREE.MeshStandardMaterial({ color: 0xece9e2, roughness: 0.45 }), 0.008), 0, 1.025, 0, door);
  for (const [w, hh, x, y] of [[1.0, 0.06, 0, 2.08], [0.06, 2.1, -0.48, 1.05], [0.06, 2.1, 0.48, 1.05]]) at(new THREE.Mesh(new THREE.BoxGeometry(w, hh, 0.05), M.trim), x, y, 0, door);
  for (const yy of [0.55, 1.45]) at(rbox(0.66, 0.7, 0.012, new THREE.MeshStandardMaterial({ color: 0xe4e0d8, roughness: 0.5 }), 0.004), 0, yy, -0.022, door);
  const knob = at(new THREE.Mesh(new THREE.SphereGeometry(0.028, 16, 12), M.steel), -0.36, 1.0, -0.05, door);
  shadowAll(door);
  const sw = new THREE.Group(); at(sw, 1.65, 1.2, z1 - 0.008, room);
  at(rbox(0.08, 0.12, 0.012, M.plasticW, 0.004), 0, 0, 0, sw);
  const toggle = at(rbox(0.02, 0.04, 0.012, M.plasticW, 0.004), 0, 0, -0.01, sw);
  station('switch', sw, 'Light switch', 'Ceiling light on / off');

  // ---- wall mirror (east wall): you can see yourself in it ----
  const mframe = new THREE.Group(); at(mframe, x1 - 0.02, 0, 1.0, room);
  at(rbox(0.04, 1.84, 0.98, M.blackMetal, 0.01), 0, 1.17, 0, mframe);
  shadowAll(mframe);

  // ---- the lag-maker boxes ----
  const ballBox = new THREE.Group(); at(ballBox, -2.75, 0, 2.25, room); ballBox.rotation.y = 0.4;
  const bw = 0.5;
  for (const [w, hh, d, x, y, z] of [[bw, 0.42, 0.01, 0, 0.21, -bw / 2], [bw, 0.42, 0.01, 0, 0.21, bw / 2], [0.01, 0.42, bw, -bw / 2, 0.21, 0], [0.01, 0.42, bw, bw / 2, 0.21, 0], [bw, 0.01, bw, 0, 0.005, 0]]) at(new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), M.cardboard), x, y, z, ballBox);
  for (const [r, z, s] of [[0.5, -bw / 2 - 0.12, 1], [-0.6, bw / 2 + 0.12, -1]]) { const flap = at(new THREE.Mesh(new THREE.BoxGeometry(bw, 0.01, 0.24), M.cardboard), 0, 0.43, z, ballBox); flap.rotation.x = r; }
  const ballCols = [0xff3b3b, 0x2f9bff, 0xffd400, 0x22d36b, 0xff7a1a, 0xc04cff];
  for (let i = 0; i < 26; i++) at(new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), new THREE.MeshPhysicalMaterial({ color: ballCols[i % 6], roughness: 0.25, clearcoat: 1 })), rnd(-0.2, 0.2), rnd(0.3, 0.4), rnd(-0.2, 0.2), ballBox);
  shadowAll(ballBox);
  solid(-3.1, -2.4, 1.9, 2.6, 0.42);
  station('balls', ballBox, 'Box of bouncy balls', 'Dump 150 bouncy balls (+physics)');

  const lampCrate = new THREE.Group(); at(lampCrate, -2.25, 0, -2.6, room);
  at(rbox(0.62, 0.46, 0.46, M.crate, 0.01), 0, 0.23, 0, lampCrate);
  for (const y of [0.08, 0.23, 0.38]) at(new THREE.Mesh(new THREE.BoxGeometry(0.63, 0.05, 0.47), M.crate), 0, y, 0, lampCrate);
  const lampLabel = canvas(256, 128), ll = lampLabel.getContext('2d'); ll.fillStyle = '#e8dcc0'; ll.fillRect(0, 0, 256, 128); ll.fillStyle = '#222'; ll.font = 'bold 54px Oswald, sans-serif'; ll.textAlign = 'center'; ll.fillText('LAMPS', 128, 72); ll.font = '20px Oswald'; ll.fillText('FRAGILE · 10 PCS', 128, 104);
  at(new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), new THREE.MeshStandardMaterial({ map: tex(lampLabel), roughness: 0.9 })), 0, 0.26, 0.236, lampCrate);
  shadowAll(lampCrate);
  solid(-2.57, -1.93, -2.84, -2.36, 0.47);
  station('lamps', lampCrate, 'Crate of floor lamps', 'Set up a lamp (+shadow light)');

  const mirrorBox = new THREE.Group(); at(mirrorBox, x1 - 0.12, 0, 2.3, room); mirrorBox.rotation.z = 0.06;
  at(rbox(0.08, 1.3, 0.95, M.cardboard, 0.01), 0, 0.65, 0, mirrorBox);
  const mLabel = canvas(256, 256), ml = mLabel.getContext('2d'); ml.fillStyle = '#efe6d2'; ml.fillRect(0, 0, 256, 256); ml.fillStyle = '#c33'; ml.font = 'bold 50px Oswald'; ml.textAlign = 'center'; ml.fillText('MIRRORS', 128, 100); ml.fillStyle = '#222'; ml.font = '26px Oswald'; ml.fillText('GLASS — THIS SIDE UP', 128, 150); ml.font = '60px sans-serif'; ml.fillText('↑', 128, 225);
  const mlm = at(new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), new THREE.MeshStandardMaterial({ map: tex(mLabel), roughness: 0.9 })), -0.041, 0.8, 0, mirrorBox); mlm.rotation.y = -Math.PI / 2;
  shadowAll(mirrorBox);
  solid(3.3, 3.5, 1.8, 2.8, 1.3);
  station('mirrors', mirrorBox, 'Mirror delivery', 'Stand up another mirror (+reflections)');

  // ---- lights ----
  const ceilLamp = new THREE.Group(); at(ceilLamp, 0, h, 0.1, room);
  at(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 48), M.trim), 0, -0.01, 0, ceilLamp);
  const dome = at(new THREE.Mesh(new THREE.SphereGeometry(0.19, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe2b8, emissiveIntensity: 2.2, roughness: 0.6, transparent: true, opacity: 0.96 })), 0, -0.02, 0, ceilLamp);
  dome.rotation.x = Math.PI; dome.scale.y = 0.45;
  const ceilLight = new THREE.PointLight(0xffd9a8, 6.5, 0, 2); ceilLight.position.set(0, h - 0.18, 0.1); ceilLight.castShadow = true;
  ceilLight.shadow.bias = -0.002; ceilLight.shadow.normalBias = 0.02; ceilLight.shadow.radius = 4;
  scene.add(ceilLight);
  const ledMat = new THREE.MeshBasicMaterial({ color: 0x8a3bff });
  at(new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.012, 0.012), ledMat), 0, h - 0.1, z0 + 0.03, room);
  const ledLight = new THREE.PointLight(0x8a3bff, 3, 6, 1.6); ledLight.position.set(0, h - 0.25, z0 + 0.3); scene.add(ledLight);
  const monLight = new THREE.PointLight(0x9fc4ff, 1.2, 2.5, 2); monLight.position.set(0, 1.2, -2.5); scene.add(monLight);
  const moon = new THREE.DirectionalLight(0x8fa6e0, 1.3); moon.position.set(x0 - 9, 6.5, 2.2); moon.target.position.set(-1, 0, 0.6);
  moon.castShadow = true; moon.shadow.camera.left = -5; moon.shadow.camera.right = 5; moon.shadow.camera.top = 5; moon.shadow.camera.bottom = -5; moon.shadow.camera.near = 1; moon.shadow.camera.far = 30; moon.shadow.bias = -0.0005; moon.shadow.normalBias = 0.03;
  scene.add(moon, moon.target);
  const amb = new THREE.HemisphereLight(0x9aa8c8, 0x302418, 0.12); scene.add(amb);

  return {
    colliders, stations, M, fans, lcd, rgbMat, kbGlow, ledMat, ledLight, towerLight, toggle, monitorScreen: monScreen,
    screens: { mon: { c: monC, t: monTex }, lap: { c: lapC, t: lapTex }, tv: { c: tvC, t: tvTex, mesh: tvScreen } },
    lights: { ceil: ceilLight, ceilDome: dome, desk: deskLight, led: ledLight, mon: monLight, moon, amb },
    city, sky, wallMirrorSpot: { x: x1 - 0.045, y: 1.17, z: 1.0, w: 0.9, h: 1.76, ry: -Math.PI / 2 },
  };
}

/** A real, working mirror (renders the whole room a second time, every frame). */
export function makeMirror(w, h, scale) {
  const g = new THREE.PlaneGeometry(w, h);
  const r = new Reflector(g, { clipBias: 0.003, textureWidth: Math.max(64, innerWidth * devicePixelRatio * scale) | 0, textureHeight: Math.max(64, innerHeight * devicePixelRatio * scale) | 0, color: 0xb8bcc0 });
  r.camera.layers.enable(1);   // the mirror sees your head; your own eyes don't
  return r;
}
export function standingMirror(scale) {
  const g = new THREE.Group();
  const frame = new THREE.MeshStandardMaterial({ color: 0xc9a96a, roughness: 0.3, metalness: 0.9 });
  g.add(at(rbox(0.66, 1.66, 0.04, frame, 0.015), 0, 0.95, -0.025));
  const legM = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.5 });
  const leg = at(rbox(0.04, 1.0, 0.04, legM, 0.008), 0, 0.45, -0.3, g); leg.rotation.x = 0.35;
  for (const sx of [-0.28, 0.28]) at(rbox(0.04, 0.05, 0.3, legM, 0.008), sx, 0.025, -0.05, g);
  shadowAll(g);
  const m = makeMirror(0.6, 1.6, scale); at(m, 0, 0.95, 0.0, g);
  g.userData.mirror = m;
  return g;
}
export function floorLamp() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x1d1e22, roughness: 0.35, metalness: 0.8 });
  at(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.03, 32), metal), 0, 0.015, 0, g);
  at(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.5), metal), 0, 0.77, 0, g);
  const shade = at(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.3, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0xf4ead7, emissive: 0xffc98a, emissiveIntensity: 0.9, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })), 0, 1.58, 0, g);
  shadowAll(g); shade.castShadow = false;
  const bulb = at(new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 8), new THREE.MeshBasicMaterial({ color: 0xfff3dd })), 0, 1.55, 0, g);
  const L = new THREE.PointLight(0xffcf96, 4.5, 0, 2); L.position.set(0, 1.5, 0); L.castShadow = true; L.shadow.bias = -0.003; L.shadow.normalBias = 0.02; g.add(L);
  g.userData.light = L;
  return g;
}
export function candle() {
  const g = new THREE.Group();
  const h = 0.08 + Math.random() * 0.1;
  g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, h, 20), new THREE.MeshStandardMaterial({ color: 0xf2ead8, roughness: 0.6, emissive: 0x331a00, emissiveIntensity: 0.4 })), 0, h / 2, 0));
  g.children[0].castShadow = true;
  const flame = at(new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffc070 })), 0, h + 0.016, 0, g); flame.scale.y = 2.3;
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xff9a40, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.setScalar(0.14); glow.position.set(0, h + 0.02, 0); g.add(glow);
  const L = new THREE.PointLight(0xff9a48, 0.35, 2.4, 2); L.position.set(0, h + 0.05, 0); g.add(L);
  g.userData = { flame, glow, light: L, ph: Math.random() * 100 };
  return g;
}
let _glow;
function glowTex() {
  if (_glow) return _glow;
  const c = canvas(64, 64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,200,120,.5)'); g.addColorStop(1, 'rgba(255,150,50,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); _glow = new THREE.CanvasTexture(c); return _glow;
}
