// Hazard toolkit: falling things, toppling things, moving things, live zones and pits. Every one of them kills by
// testing your body (a capsule) against the actual meshes of the object, so the hitbox is the thing you see.
import * as THREE from 'three';
import { solid, mat, paint } from '../tex.js';
import * as B from '../build.js';
import { Sparker, Steam, Flames, Burst, hash } from '../fx.js';
import { G, clamp, predict } from './common.js';

const _inv = new THREE.Matrix4(), _p = new THREE.Vector3(), _box = new THREE.Box3();
/** does the player's body touch any visible mesh of obj? (pad widens the body a little) */
export function hitMesh(P, obj, pad = 0) {
  obj.updateWorldMatrix(true, true); let hit = false;
  const n = 5, y0 = P.y + 0.12, y1 = P.y + P.h - 0.1;
  obj.traverseVisible(o => {
    if (hit || !o.isMesh || o.isInstancedMesh || o.userData.noHit) return;
    const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); const bb = g.boundingBox;
    const sc = o.matrixWorld.getMaxScaleOnAxis(); const r = (P.r * 0.85 + pad) / sc;
    _inv.copy(o.matrixWorld).invert();
    for (let k = 0; k < n; k++) {
      _p.set(P.x, y0 + (y1 - y0) * k / (n - 1), P.z).applyMatrix4(_inv);
      const dx = Math.max(bb.min.x - _p.x, 0, _p.x - bb.max.x), dy = Math.max(bb.min.y - _p.y, 0, _p.y - bb.max.y), dz = Math.max(bb.min.z - _p.z, 0, _p.z - bb.max.z);
      if (dx * dx + dy * dy + dz * dz < r * r) { hit = true; return; }
    }
  });
  return hit;
}
/** world-space bounding box of an object as a collider [x0,y0,z0,x1,y1,z1] */
export function boxOf(obj, shrink = 0.05) { obj.updateWorldMatrix(true, true); _box.setFromObject(obj); return [_box.min.x + shrink, _box.min.y, _box.min.z + shrink, _box.max.x - shrink, _box.max.y - shrink, _box.max.z - shrink]; }

let _blob; const blobMat = () => _blob || (_blob = new THREE.MeshBasicMaterial({ color: 0, transparent: true, depthWrite: false, map: B.blobTex() }));

/** something hanging/mounted high that drops — aimed at where you'll be (predict rect) or straight down */
export function faller(W, o) {
  const { id, name, info, obj, x, y, z, ground = 0, delay = 0.25, aim = null, trigger, cause, wobble = 0.004, restRot = [0.12, 0.3, 0.05], start = 'creak', landS = 'thud', landS2 = null, gain = 1.2, debris = null } = o;
  const H = y - ground, FT = Math.sqrt(2 * H / G);
  const land = c => c.evd(id) || { x, z };
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), blobMat().clone()); sh.rotation.x = -Math.PI / 2; sh.scale.setScalar(o.shadow || 1.4); W.root.add(sh);
  const deb = debris ? new Burst(W.root, debris.n || 20, { size: debris.size || 0.07, mat: debris.mat || solid(0x888888, 0.6), speed: debris.speed || 2.5, up: 2, life: 99, seed: hash(x * 7 + z) * 100 | 0, gy: ground, shape: debris.shape || 'tet' }) : null;
  let col = null, colKey = '';
  return W.hazard({
    id, name, info, obj, ghost: true, at: new THREE.Vector3(x, y, z), range: o.range || 60,
    trigger, predict: aim ? (P => predict(P, FT + delay, ...aim)) : null,
    pose(ob, c, g) {
      const t = c.T - c.ev(id) - delay, L = land(c);
      if (t < 0) { ob.position.set(x, y, z); ob.rotation.set(Math.sin(c.T * 9 + x) * wobble * (c.ev(id) <= c.T ? 6 : 1), 0, Math.cos(c.T * 7 + z) * wobble); }
      else if (t < FT) { const f = t / FT; ob.position.set(x + (L.x - x) * f, y - 0.5 * G * t * t, z + (L.z - z) * f); ob.rotation.set(t * restRot[0] * 4, t * restRot[1] * 2, t * restRot[2] * 4); }
      else { ob.position.set(L.x, ground, L.z); ob.rotation.set(restRot[0] * 0.3, restRot[1], restRot[2] * 0.3); }
      if (!g) { sh.visible = t > -0.1 && t < FT; sh.position.set(L.x, ground + 0.012, L.z); sh.material.opacity = clamp(t / FT, 0, 1) * 0.85; if (deb) deb.set(t - FT, L.x, ground + 0.2, L.z); }
    },
    kill(P, c) { const t = c.T - c.ev(id) - delay; if (t < 0 || t > FT + 0.04) return null; this.pose(obj, c, true); return hitMesh(P, obj, 0.02) ? cause : null; },
    colliders(c) {
      const t = c.T - c.ev(id) - delay; if (t < FT || o.noCollide) return []; const L = land(c), k = L.x + ',' + L.z;
      if (k !== colKey) { const keep = [obj.position.clone(), obj.rotation.clone()]; obj.position.set(L.x, ground, L.z); obj.rotation.set(restRot[0] * 0.3, restRot[1], restRot[2] * 0.3); col = boxOf(obj, 0.08); obj.position.copy(keep[0]); obj.rotation.copy(keep[1]); colKey = k; }
      return [col];
    },
    cues: [{ t: c => c.ev(id), s: start, pos: { x, y, z }, gain }, { t: c => c.ev(id) + delay + FT, s: landS, posf: c => ({ ...land(c), y: ground + 0.3 }), gain: gain * 1.2 }, ...(landS2 ? [{ t: c => c.ev(id) + delay + FT + 0.02, s: landS2, posf: c => ({ ...land(c), y: ground + 0.3 }), gain }] : [])],
  });
}

/** something tall that tips over. obj = group whose child named 'tip' pivots at the group origin and falls toward local +z */
export function toppler(W, o) {
  const { id, name, info, obj, trigger, delay = 0.3, fall = 0.85, maxA = Math.PI / 2, cause, start = 'creak', landS = 'crash_wood', gain = 1, every = 0 } = o;
  const tip = obj.getObjectByName('tip');
  const ang = c => { const t = c.T - c.ev(id) - delay; return t < 0 ? 0 : Math.min(maxA, maxA * (t / fall) ** 2); };
  let col = null;
  const at = obj.position.clone(); at.y += 1;
  return W.hazard({
    id, name, info, obj, ghost: true, at, range: 50, trigger,
    pose(ob, c) { const tp = ob.getObjectByName('tip'); const t = c.T - c.ev(id) - delay; tp.rotation.x = ang(c) + (t < 0 && c.ev(id) <= c.T ? Math.sin(c.T * 30) * 0.015 : 0); },
    kill(P, c) { const t = c.T - c.ev(id) - delay; if (t < 0 || t > fall + 0.04) return null; this.pose(obj, c, true); return hitMesh(P, obj, 0.02) ? cause : null; },
    colliders(c) { if (c.T - c.ev(id) - delay < fall || o.noCollide) return []; if (!col) { const a = tip.rotation.x; tip.rotation.x = maxA; col = boxOf(obj, 0.1); tip.rotation.x = a; } return [col]; },
    cues: [{ t: c => c.ev(id), s: start, pos: at, gain }, { t: c => c.ev(id) + delay + fall, s: landS, pos: at, gain: gain * 1.2 }],
  });
}

/** a moving thing on a path. path(T) → {x,y,z,ry,rx,rz}; danger(T) says when touching it kills */
export function mover(W, o) {
  const { id, name, info, obj, path, danger = () => true, cause, solidWhen = null, loop = null, loopGain = 1, loopRate = 1, cues = [], range = 80 } = o;
  const P0 = path(0, { T: 0, ev: () => Infinity, evd: () => null, has: () => false });
  return W.hazard({
    id, name, info, obj, ghost: o.ghost !== false, at: o.at || new THREE.Vector3(P0.x, (P0.y || 0) + 1, P0.z), range, trigger: o.trigger, predict: o.predict,
    pose(ob, c) { const p = path(c.T, c); ob.visible = p.hide ? false : true; ob.position.set(p.x, p.y || 0, p.z); ob.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0); if (o.onPose) o.onPose(ob, c, p); },
    kill(P, c) { if (!danger(c.T, c)) return null; const p = path(c.T, c); if (p.hide || Math.hypot(p.x - P.x, p.z - P.z) > (o.reach || 8)) return null; this.pose(obj, c, true); return hitMesh(P, obj, 0.03) ? cause : null; },
    colliders(c) { if (!solidWhen || !solidWhen(c.T, c)) return []; this.pose(obj, c, true); return [boxOf(obj, 0.05)]; },
    sound(c, A) { if (!loop) return; const p = path(c.T, c); if (p.hide) return; const on = o.loopWhen ? o.loopWhen(c.T, c) : true; if (on) A.loop(id + 'L', loop, { pos: { x: p.x, y: (p.y || 0) + 0.8, z: p.z }, gain: loopGain, rate: loopRate, ref: o.ref || 4 }); },
    cues,
  });
}

/** an area that is deadly while live(T): electrified water, steam jets, flame bursts */
export function zone(W, o) {
  const { id, name, info, rect = null, circle = null, live, maxY = 0.35, minY = -9, cause, fx = 'spark', fxAt, sound = fx === 'spark' ? 'sparks' : fx === 'steam' ? 'hiss' : 'fire', cueS = fx === 'spark' ? 'zap' : fx === 'steam' ? 'steam' : 'whoomp', period = null } = o;
  const at = fxAt || (rect ? { x: (rect[0] + rect[2]) / 2, y: 0.3, z: (rect[1] + rect[3]) / 2 } : { x: circle[0], y: 0.3, z: circle[1] });
  const sp = fx === 'spark' ? new Sparker(W.root, 18) : null; const st = fx === 'steam' ? new Steam(W.root, 18, 0xeeeeee) : null; const fl = fx === 'fire' ? new Flames(W.root, 18) : null;
  const fy = o.floorY ?? at.y - 0.05;
  W.mark(rect ? { x: (rect[0] + rect[2]) / 2, y: fy, z: (rect[1] + rect[3]) / 2, w: rect[2] - rect[0], d: rect[3] - rect[1], live: (T, c) => live(T, c), label: o.markLabel || (fx === 'spark' ? 'LIVE' : fx === 'steam' ? 'STEAM' : 'FIRE') } : { x: circle[0], y: fy, z: circle[1], r: circle[2], live: (T, c) => live(T, c), label: o.markLabel || 'LIVE' });
  const inside = P => rect ? (P.x > rect[0] - P.r * 0.4 && P.x < rect[2] + P.r * 0.4 && P.z > rect[1] - P.r * 0.4 && P.z < rect[3] + P.r * 0.4) : Math.hypot(P.x - circle[0], P.z - circle[1]) < circle[2] + P.r * 0.5;
  return W.hazard({
    id, name, info, at: new THREE.Vector3(at.x, at.y + 0.5, at.z), range: 50,
    pose(ob, c) {
      const k = live(c.T, c) ? 1 : 0;
      if (sp) sp.set(c.T, at.x, at.y, at.z, k ? 1 : 0.05);
      if (st) st.set(c.T, at.x, at.y, at.z, k ? 1.4 : 0.08, o.steamH || 2.4, o.steamW || 0.6);
      if (fl) { const pts = []; if (k && rect) for (let x = rect[0]; x <= rect[2]; x += 0.4) for (let z = rect[1]; z <= rect[3]; z += 0.6) pts.push({ x, y: at.y - 0.3, z, s: 1 }); fl.set(c.T, pts.slice(0, 18)); }
      if (o.onPose) o.onPose(c, k);
    },
    kill(P, c) { if (!live(c.T, c) || P.y > maxY || P.y < minY) return null; return inside(P) ? cause : null; },
    sound(c, A) { if (live(c.T, c)) A.loop(id + 'L', sound, { pos: at, gain: o.loopGain || 1 }); },
    cues: period ? [{ every: period[0], at: period[1], s: cueS, pos: at, gain: 0.9 }] : (o.cues || []),
  });
}

/** a hole you can fall into (shaft, missing stairs, roof edge). floor = where you land (deep = death) */
export function pit(W, o) {
  const { id, name, info, rect, floor, cause, open = () => true, top = 0 } = o;
  W.holes.push({ x0: rect[0], z0: rect[1], x1: rect[2], z1: rect[3], floor, m: o.m ?? 0.2 });
  W.mark({ x: (rect[0] + rect[2]) / 2, y: top, z: (rect[1] + rect[3]) / 2, w: rect[2] - rect[0], d: rect[3] - rect[1], always: true, label: o.markLabel || 'DEADLY DROP', live: () => true });
  return W.hazard({ id, name, info, at: new THREE.Vector3((rect[0] + rect[2]) / 2, top + 0.5, (rect[1] + rect[3]) / 2), range: 40, pose() { }, kill(P) { if (P.x > rect[0] && P.x < rect[2] && P.z > rect[1] && P.z < rect[3] && P.y < top - 1.6) return cause; return null; } });
}

// ============================== realism helpers ==============================
let _grime = null;
function grimeTex() {
  if (_grime) return _grime;
  _grime = paint(256, 256, (g, W2, H2) => { g.clearRect(0, 0, W2, H2); for (let i = 0; i < 70; i++) { const x = hash(i) * W2, y = hash(i + 50) * H2, r = 10 + hash(i + 9) * 60; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(40,32,22,${0.08 + hash(i + 3) * 0.12})`); gr.addColorStop(1, 'rgba(40,32,22,0)'); g.fillStyle = gr; g.fillRect(0, 0, W2, H2); } });
  return _grime;
}
/** a soft dirt/stain decal on a floor (horizontal) or wall (vertical: ry given) */
export function decal(W, x, y, z, w, h, { ry = null, opacity = 1, color = 0xffffff } = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: grimeTex(), transparent: true, opacity, depthWrite: false, color, polygonOffset: true, polygonOffsetFactor: -2 }));
  if (ry === null) { m.rotation.x = -Math.PI / 2; m.rotation.z = hash(x + z) * 6; } else m.rotation.y = ry;
  m.position.set(x, y, z); m.renderOrder = 1; W.root.add(m); return m;
}
/** a volumetric-looking shaft of sunlight with floating dust */
export function lightShaft(W, x, y, z, w, h, len, dir, color = 0xfff0d0, strength = 0.08) {
  const geo = new THREE.BoxGeometry(w, h, len); geo.translate(0, 0, len / 2);
  const t = paint(64, 256, (g, W2, H2) => { const gr = g.createLinearGradient(0, 0, 0, H2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, W2, H2); });
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: strength, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, alphaMap: t }));
  // alphaMap runs along v: remap uvs so the shaft fades with distance from the window
  const uv = geo.attributes.uv, pos = geo.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 1 - pos.getZ(i) / len);
  m.position.set(x, y, z); m.lookAt(x + dir[0], y + dir[1], z + dir[2]); m.userData.noHit = true; W.root.add(m);
  // dust motes drifting in it
  const n = 160, pts = new Float32Array(n * 3); const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  const dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xfff4e0, size: 0.012, transparent: true, opacity: 0.7, depthWrite: false })); dust.frustumCulled = false; W.root.add(dust);
  const d = new THREE.Vector3(...dir).normalize();
  W.pose(c => { for (let i = 0; i < n; i++) { const f = hash(i) * len; const ox = (hash(i + 7) - 0.5) * w, oy = (hash(i + 13) - 0.5) * h; const drift = Math.sin(c.T * 0.3 + i) * 0.08; pts[i * 3] = x + d.x * f + ox + drift; pts[i * 3 + 1] = y + d.y * f + oy + Math.sin(c.T * 0.2 + i * 3) * 0.1; pts[i * 3 + 2] = z + d.z * f + drift * 0.5; } dg.attributes.position.needsUpdate = true; });
  return m;
}
/** clutter: small realistic objects scattered on a surface */
export function clutter(W, x, y, z, kind, ry = 0) {
  const g = B.group(W.root, x, y, z); g.rotation.y = ry;
  if (kind === 'mug') { B.cyl(0.04, 0.036, 0.095, solid(0xe8e2d6, 0.3), 0, 0.048, 0, g, 16); const h = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.007, 6, 12, Math.PI), solid(0xe8e2d6, 0.3)); h.position.set(0.045, 0.05, 0); h.rotation.z = -Math.PI / 2; g.add(h); }
  else if (kind === 'books') { for (let i = 0; i < 3; i++) B.box(0.22 - i * 0.02, 0.035, 0.16, solid([0x7a2420, 0x24405a, 0xc9b28a][i], 0.7), 0, 0.02 + i * 0.036, 0, g).rotation.y = (hash(x + i) - 0.5) * 0.4; }
  else if (kind === 'laptop') { B.box(0.33, 0.015, 0.23, solid(0x8a8c90, 0.3, 0.8), 0, 0.008, 0, g); const s = B.box(0.33, 0.22, 0.01, solid(0x8a8c90, 0.3, 0.8), 0, 0.12, -0.12, g); s.rotation.x = -0.3; }
  else if (kind === 'bottle') { B.cyl(0.035, 0.035, 0.22, solid(0x2a5a2a, 0.05, 0, { transparent: true, opacity: 0.8 }), 0, 0.11, 0, g, 12); B.cyl(0.013, 0.02, 0.07, solid(0x2a5a2a, 0.05), 0, 0.25, 0, g, 10); }
  else if (kind === 'shoes') { for (const s2 of [-0.07, 0.07]) B.rbox(0.1, 0.08, 0.27, 0.035, solid(0x2a2420, 0.6), s2, 0.04, 0, g); }
  else if (kind === 'box') { B.box(0.5, 0.4, 0.4, solid(0xa8865a, 0.85), 0, 0.2, 0, g); B.box(0.5, 0.005, 0.06, solid(0xc8b080, 0.5), 0, 0.401, 0, g); }
  else if (kind === 'bag') { B.rbox(0.36, 0.28, 0.16, 0.05, solid(0x3a3028, 0.7), 0, 0.14, 0, g); }
  else if (kind === 'switch') { B.box(0.08, 0.12, 0.01, solid(0xf2f0ea, 0.4), 0, 0, 0, g); B.box(0.02, 0.035, 0.012, solid(0xf8f8f4, 0.3), 0, 0, 0.008, g); }
  else if (kind === 'outlet') { B.box(0.08, 0.12, 0.01, solid(0xf2f0ea, 0.4), 0, 0, 0, g); for (const yy of [-0.025, 0.025]) B.box(0.03, 0.02, 0.012, solid(0x333333, 0.5), 0, yy, 0.006, g); }
  else if (kind === 'radiator') { for (let i = 0; i < 10; i++) B.box(0.05, 0.6, 0.1, solid(0xe8e6e0, 0.4, 0.3), -0.3 + i * 0.065, 0.4, 0, g); B.box(0.68, 0.04, 0.06, solid(0xe8e6e0, 0.4, 0.3), 0, 0.12, 0, g); }
  else if (kind === 'mailbox') { for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) { B.box(0.28, 0.2, 0.02, solid(0xb8a060, 0.3, 0.9), -0.75 + k * 0.3, 0.3 + r * 0.22, 0, g); B.box(0.04, 0.02, 0.01, B.M.black, -0.75 + k * 0.3, 0.3 + r * 0.22, 0.012, g); } }
  return g;
}
/** a fluorescent/ceiling light with a real light; flick(T) 0..1 */
export function ceilingLight(W, x, y, z, { color = 0xfff2dc, intensity = 10, size = [0.6, 0.6], flicker = null, tube = false } = {}) {
  const m = B.box(size[0], 0.05, size[1], new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: color, emissiveIntensity: 2.2, roughness: 0.4 }), x, y - 0.025, z, W.root, { cast: false });
  const l = new THREE.PointLight(color, intensity, 0, 2); l.position.set(x, y - 0.3, z); W.root.add(l);
  if (flicker) W.pose(c => { const k = flicker(c.T); l.intensity = intensity * k; m.material.emissiveIntensity = 2.2 * k; });
  return { mesh: m, light: l };
}
export { THREE };
