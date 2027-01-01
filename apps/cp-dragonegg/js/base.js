// Dragon-Egg — home camp in the glade: the campfire, the ring of hatching nests round it, a log cabin,
// the trader's stall, the Dragondex lectern and a wishing well. Lantern posts mark the edge of the glade.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './tex.js';

export const NEST_R = 6.6, MAX_NESTS = 8;

export function textSprite(text, { size = 0.5, color = '#f4ecd8', bg = 'rgba(20,14,8,0.0)', font = '600 64px Georgia, serif', w = 512, h = 128 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  sp.scale.set(size * w / h, size, 1);
  let last = null;
  sp.userData.set = (txt, col = color) => {
    if (txt === last) return; last = txt;
    g.clearRect(0, 0, w, h); if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    const tw = g.measureText(txt).width; if (tw > w - 24) { const px = parseFloat(font.match(/(\d+)px/)[1]) * (w - 24) / tw; g.font = font.replace(/\d+px/, Math.floor(px) + 'px'); }
    g.lineWidth = 10; g.strokeStyle = 'rgba(0,0,0,0.7)'; g.strokeText(txt, w / 2, h / 2 + 2);
    g.fillStyle = col; g.fillText(txt, w / 2, h / 2 + 2); t.needsUpdate = true;
  };
  sp.userData.set(text);
  return sp;
}

export function buildBase(scene, world) {
  const R = TX.rng(77);
  const plank = TX.plankTexture(), straw = TX.strawTexture(), rockT = TX.rockTexture();
  const wood = new THREE.MeshStandardMaterial({ map: plank, roughness: 0.85 });
  const logM = new THREE.MeshStandardMaterial({ map: world.mats.bark.map, roughness: 0.95 });
  const stone = new THREE.MeshStandardMaterial({ map: rockT, roughness: 0.9, color: 0xb8b0a4 });
  const strawM = new THREE.MeshStandardMaterial({ map: straw, roughness: 1 });
  const add = (m, x, y, z, ry = 0) => { m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
  const box = (w, h, d, mat) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);

  // ---------- campfire ----------
  const fire = new THREE.Group(); fire.position.set(0, 0, 0); scene.add(fire);
  for (let k = 0; k < 11; k++) { const a = k / 11 * 6.283, s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), stone); s.position.set(Math.cos(a) * 0.85, 0.08, Math.sin(a) * 0.85); s.scale.set(1, 0.7, 1.2); s.rotation.set(R(), R() * 6, R()); s.castShadow = s.receiveShadow = true; fire.add(s); }
  for (let k = 0; k < 5; k++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.1, 7), logM); l.rotation.z = Math.PI / 2 - 0.5; l.rotation.y = k / 5 * 6.283; l.position.y = 0.25; l.castShadow = true; fire.add(l); }
  const embers = new THREE.Mesh(new THREE.CircleGeometry(0.5, 16).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x200a04, emissive: 0xff4a10, emissiveIntensity: 1.2 })); embers.position.y = 0.03; fire.add(embers);
  const fireLight = new THREE.PointLight(0xff8a3a, 12, 22, 1.6); fireLight.position.set(0, 1.0, 0); scene.add(fireLight);
  world.addCollider({ x: 0, z: 0, r: 1.1 });
  // seats round the fire
  for (const a of [0.6, 2.4, 4.2]) { const l = add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 1.6, 9), logM), Math.cos(a) * 2.6, 0.2, Math.sin(a) * 2.6, -a); l.rotation.z = Math.PI / 2; l.rotation.order = 'YXZ'; l.rotation.y = -a + Math.PI / 2; world.addCollider({ x: Math.cos(a) * 2.6, z: Math.sin(a) * 2.6, r: 0.45 }); }

  // ---------- hatching nests ----------
  const nests = [];
  const ringGeo = new THREE.TorusGeometry(0.62, 0.17, 8, 22).rotateX(Math.PI / 2);
  const bowlPts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; bowlPts.push(new THREE.Vector2(0.15 + Math.sin(t * 1.5) * 0.45, 0.12 + t * t * 0.28)); }
  const bowlGeo = new THREE.LatheGeometry(bowlPts, 20);
  const strawTufts = [];
  for (let k = 0; k < 40; k++) { const a = R() * 6.283, c = new THREE.PlaneGeometry(0.03, 0.22); c.rotateZ((R() - 0.5) * 1.2); c.rotateY(a); c.translate(Math.cos(a) * 0.58, 0.38, Math.sin(a) * 0.58); strawTufts.push(c); }
  const tuftGeo = mergeGeometries(strawTufts);
  const tuftMat = new THREE.MeshStandardMaterial({ color: 0xcaa860, side: THREE.DoubleSide, roughness: 1 });
  for (let i = 0; i < MAX_NESTS; i++) {
    const a = i / MAX_NESTS * 6.283 + Math.PI / MAX_NESTS, x = Math.cos(a) * NEST_R, z = Math.sin(a) * NEST_R;
    const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
    const ring = new THREE.Mesh(ringGeo, stone); ring.position.y = 0.17; ring.castShadow = ring.receiveShadow = true; g.add(ring);
    const bowl = new THREE.Mesh(bowlGeo, strawM); bowl.material.side = THREE.DoubleSide; bowl.castShadow = bowl.receiveShadow = true; g.add(bowl);
    const tufts = new THREE.Mesh(tuftGeo, tuftMat); g.add(tufts);
    // warm glow under an egg while it incubates
    const heat = new THREE.PointLight(0xffa050, 0, 2.2, 2); heat.position.y = 0.6; g.add(heat);
    const label = textSprite('', { size: 0.34 }); label.position.y = 1.35; g.add(label);
    const lock = textSprite('', { size: 0.3, color: '#b9b0a0' }); lock.position.y = 0.9; g.add(lock);
    world.addCollider({ x, z, r: 0.75 });
    nests.push({ i, x, z, a, g, bowl, tufts, heat, label, lock, seat: new THREE.Vector3(x, 0.3, z) });
  }

  // ---------- log cabin ----------
  {
    const cx = -15, cz = -9, ry = Math.atan2(-cx, -cz);   // faces the fire
    const cab = new THREE.Group(); cab.position.set(cx, 0, cz); cab.rotation.y = ry; scene.add(cab);
    const W = 6, D = 5, HW = 2.6;
    const logGeo = new THREE.CylinderGeometry(0.17, 0.17, 1, 9); logGeo.rotateZ(Math.PI / 2);
    for (let y = 0.17; y < HW; y += 0.32) {
      for (const [len, px, pz, rot] of [[W + 0.5, 0, D / 2, 0], [W + 0.5, 0, -D / 2, 0], [D + 0.5, W / 2, 0, Math.PI / 2], [D + 0.5, -W / 2, 0, Math.PI / 2]]) {
        if (pz === D / 2 && Math.abs(px) < 0.1 && y < 2.0) {   // doorway in the front wall
          for (const s of [-1, 1]) { const m = new THREE.Mesh(logGeo, logM); m.scale.x = (len - 1.4) / 2; m.position.set(s * (0.7 + (len - 1.4) / 4), y + (rot ? 0.16 : 0), pz); m.castShadow = m.receiveShadow = true; cab.add(m); }
          continue;
        }
        const m = new THREE.Mesh(logGeo, logM); m.scale.x = len; m.rotation.y = rot; m.position.set(px, y + (rot ? 0.16 : 0), pz); m.castShadow = m.receiveShadow = true; cab.add(m);
      }
    }
    const roofM = new THREE.MeshStandardMaterial({ map: plank, color: 0x7a5a40, roughness: 0.9 });
    for (const s of [-1, 1]) { const r = box(W + 1.2, 0.12, D / 2 / Math.cos(0.6) + 0.5, roofM); r.position.set(0, HW + 0.75, s * (D / 4 + 0.05)); r.rotation.x = s * 0.6; r.castShadow = r.receiveShadow = true; cab.add(r); }
    const gable = new THREE.Shape(); gable.moveTo(-D / 2, 0); gable.lineTo(D / 2, 0); gable.lineTo(0, 1.6); gable.lineTo(-D / 2, 0);
    for (const s of [-1, 1]) { const gm = new THREE.Mesh(new THREE.ShapeGeometry(gable), wood); gm.rotation.y = Math.PI / 2; gm.position.set(s * W / 2, HW, 0); gm.material.side = THREE.DoubleSide; cab.add(gm); }
    const door = box(1.2, 2, 0.08, new THREE.MeshStandardMaterial({ map: plank, color: 0x5a3a24 })); door.position.set(0, 1, D / 2 - 0.05); cab.add(door);
    const winM = new THREE.MeshStandardMaterial({ color: 0x1a1208, emissive: 0xffa040, emissiveIntensity: 0 });
    for (const s of [-1, 1]) { const w = box(0.9, 0.7, 0.1, winM); w.position.set(s * 1.9, 1.5, D / 2 + 0.12); cab.add(w); }
    const chim = box(0.7, 2, 0.7, stone); chim.position.set(-W / 2 + 0.6, HW + 1.2, -0.8); chim.castShadow = true; cab.add(chim);
    world.addCollider({ x: cx, z: cz, hw: W / 2 + 0.2, hd: D / 2 + 0.2, rot: ry });
    cab.userData.win = winM;
    var cabin = cab;
  }

  // ---------- trader's stall ----------
  const shopPos = new THREE.Vector3(13, 0, -10);
  {
    const ry = Math.atan2(-shopPos.x, -shopPos.z);
    const st = new THREE.Group(); st.position.copy(shopPos); st.rotation.y = ry; scene.add(st);
    const counter = box(3.2, 1.0, 0.9, wood); counter.position.set(0, 0.5, 0.3); st.add(counter);
    for (const [x, z] of [[-1.6, -0.6], [1.6, -0.6], [-1.6, 0.8], [1.6, 0.8]]) { const p = box(0.12, 2.6, 0.12, wood); p.position.set(x, 1.3, z); st.add(p); }
    // striped awning
    const ac = document.createElement('canvas'); ac.width = 256; ac.height = 32; const ag = ac.getContext('2d');
    for (let i = 0; i < 8; i++) { ag.fillStyle = i % 2 ? '#e8dcc0' : '#a8302a'; ag.fillRect(i * 32, 0, 32, 32); }
    const at = new THREE.CanvasTexture(ac); at.colorSpace = THREE.SRGBColorSpace;
    const aw = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.9, 1, 1), new THREE.MeshStandardMaterial({ map: at, side: THREE.DoubleSide, roughness: 0.9 }));
    aw.rotation.x = -Math.PI / 2 + 0.35; aw.position.set(0, 2.7, 0.1); st.add(aw);
    // goods: crates, a barrel, jars, a hanging lantern
    const crate = box(0.6, 0.6, 0.6, wood); crate.position.set(-1.2, 1.3, 0.3); st.add(crate);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.85, 12), wood); barrel.position.set(2.1, 0.42, 0.6); st.add(barrel);
    for (let k = 0; k < 5; k++) { const j = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.2, 8), new THREE.MeshStandardMaterial({ color: [0x4a8a3a, 0xa83a8a, 0x3a6aa8, 0xd8a030, 0xff5a8a][k], roughness: 0.15, transparent: true, opacity: 0.85 })); j.position.set(-0.3 + k * 0.28, 1.1, 0.35); st.add(j); }
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffd080, emissive: 0xffa040, emissiveIntensity: 2 })); lantern.position.set(1.3, 2.25, 0.9); st.add(lantern);
    const sign = textSprite('TRADER', { size: 0.55, font: '700 72px Georgia, serif', color: '#ffe6b0' }); sign.position.set(0, 3.25, 0.6); st.add(sign);
    st.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
    world.addCollider({ x: shopPos.x, z: shopPos.z, hw: 1.8, hd: 0.9, rot: ry });
  }

  // ---------- Dragondex lectern ----------
  const dexPos = new THREE.Vector3(-12, 0, 10);
  {
    const ry = Math.atan2(-dexPos.x, -dexPos.z);
    const g = new THREE.Group(); g.position.copy(dexPos); g.rotation.y = ry; scene.add(g);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 1.05, 8), stone); ped.position.y = 0.52; g.add(ped);
    const top = box(0.8, 0.08, 0.6, stone); top.position.set(0, 1.1, 0); top.rotation.x = 0.35; g.add(top);
    const pages = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.44), new THREE.MeshStandardMaterial({ color: 0xf2e6c8, emissive: 0xffd890, emissiveIntensity: 0.35 })); pages.position.set(0, 1.18, 0.02); pages.rotation.x = 0.35; g.add(pages);
    const cover = box(0.68, 0.03, 0.5, new THREE.MeshStandardMaterial({ color: 0x5a1a14, roughness: 0.6 })); cover.position.set(0, 1.14, 0.02); cover.rotation.x = 0.35; g.add(cover);
    const sign = textSprite('DRAGONDEX', { size: 0.42, font: '700 64px Georgia, serif', color: '#ffe6b0' }); sign.position.set(0, 2.0, 0); g.add(sign);
    g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
    world.addCollider({ x: dexPos.x, z: dexPos.z, r: 0.5 });
  }

  // ---------- wishing well ----------
  const wellPos = new THREE.Vector3(12, 0, 11);
  {
    const g = new THREE.Group(); g.position.copy(wellPos); scene.add(g);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.05, 0.85, 20, 1, true), stone); ring.position.y = 0.42; ring.material.side = THREE.DoubleSide; g.add(ring);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.12, 8, 24).rotateX(Math.PI / 2), stone); lip.position.y = 0.86; g.add(lip);
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.92, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0a2830, roughness: 0.05, metalness: 0.4, emissive: 0x104040, emissiveIntensity: 0.4 })); water.position.y = 0.35; g.add(water);
    for (const s of [-1, 1]) { const p = box(0.14, 2.2, 0.14, wood); p.position.set(s * 0.95, 1.1, 0); g.add(p); }
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.8, 4), new THREE.MeshStandardMaterial({ map: plank, color: 0x6a4a30 })); roof.position.y = 2.55; roof.rotation.y = Math.PI / 4; g.add(roof);
    const sign = textSprite('WISHING WELL', { size: 0.36, font: '700 60px Georgia, serif', color: '#cfe8ff' }); sign.position.set(0, 3.3, 0); g.add(sign);
    g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
    world.addCollider({ x: wellPos.x, z: wellPos.z, r: 1.15 });
    var wellWater = water;
  }

  // ---------- lantern posts round the glade + trail signs ----------
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffa040, emissiveIntensity: 0 });
  const lamps = [];
  for (let k = 0; k < 16; k++) {
    const a = k / 16 * 6.283; const x = Math.cos(a) * 21, z = Math.sin(a) * 21;
    if (world.pathAt(x, z) > 0.05) continue;
    const p = box(0.12, 1.9, 0.12, wood); add(p, x, 0.95, z);
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.22), lampMat); add(l, x, 2.0, z);
    lamps.push(l);
    world.addCollider({ x, z, r: 0.18 });
  }
  const zoneNames = ['Whispering Woods'];
  for (const pts of world.trails) {
    const [x, z] = pts[4] || pts[pts.length - 1], a = Math.atan2(z, x);
    const sx = x + Math.cos(a + 1.57) * 2.2, sz = z + Math.sin(a + 1.57) * 2.2;
    const p = box(0.12, 1.6, 0.12, wood); add(p, sx, 0.8, sz);
    const b = box(1.3, 0.32, 0.06, wood); add(b, sx, 1.45, sz, -a);
    const t = textSprite('TO THE WOODS', { size: 0.22, font: '600 56px Georgia, serif' }); t.position.set(sx, 1.95, sz); scene.add(t);
    world.addCollider({ x: sx, z: sz, r: 0.15 });
  }

  return { fire, fireLight, embers, nests, shopPos, dexPos, wellPos, cabin, lampMat, lamps, wellWater };
}
