// Renders every item, relic and pickaxe once into a little picture for the menus (real 3D, same materials).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ITEMS, RELICS, PICKS } from './items.js';
import { pieceGeometry, pieceMaterial, relicModel } from './ores.js';
import { pickaxeModel } from './miner.js';
import { rng } from './world.js';

export function renderIcons() {
  const S = 160;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(S, S); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.1;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(r);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(2, 3, 2.5); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffe0b0, 1.2); rim.position.set(-3, 1, -2); scene.add(rim);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
  const out = {};
  const shoot = (obj, id, yaw = 0.6, pitch = 0.45) => {
    scene.add(obj);
    const box = new THREE.Box3().setFromObject(obj), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3()).length();
    const d = sz / (2 * Math.tan(15 * Math.PI / 180)) * 0.9;
    cam.position.set(c.x + Math.sin(yaw) * Math.cos(pitch) * d, c.y + Math.sin(pitch) * d, c.z + Math.cos(yaw) * Math.cos(pitch) * d);
    cam.lookAt(c);
    r.render(scene, cam);
    out[id] = r.domElement.toDataURL('image/png');
    scene.remove(obj);
  };
  const R = rng(77);
  for (const it of ITEMS) {
    const g = new THREE.Group(), geo = pieceGeometry(it), mat = pieceMaterial(it);
    const n = it.kind === 'crystal' ? 4 : it.kind === 'lump' ? 3 : it.kind === 'nugget' ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geo, mat);
      if (n > 1) { m.position.set((R() - 0.5) * 0.14, 0, (R() - 0.5) * 0.14); m.rotation.set((R() - 0.5) * 0.8, R() * 6, (R() - 0.5) * 0.8); m.scale.setScalar(0.7 + R() * 0.5); }
      g.add(m);
    }
    if (it.kind === 'fossil') g.rotation.x = 0.9;
    shoot(g, it.id);
  }
  for (const rl of RELICS) shoot(relicModel(rl.id), rl.id);
  for (const p of PICKS) { const m = pickaxeModel(p.id); m.rotation.z = -0.7; shoot(m, 'pick_' + p.id, 0, 0.1); }
  // a stick of dynamite
  {
    const g = new THREE.Group(); const red = new THREE.MeshStandardMaterial({ color: 0xb3261e, roughness: 0.6 });
    for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.26, 16), red); c.position.x = (i - 1) * 0.062; g.add(c); }
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, 0.065), new THREE.MeshStandardMaterial({ color: 0x222222 })));
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.18, 4), new THREE.MeshStandardMaterial({ color: 0xd8d0b0 })); f.position.y = 0.2; g.add(f);
    g.rotation.z = 0.5; shoot(g, 'dynamite', 0.3, 0.2);
  }
  r.dispose(); r.forceContextLoss?.();
  return out;
}
