// Crystalize — the hexagon-prism player, the five crystals (with sky beams), jump pads, the portal and particles.
import * as THREE from 'three';
import { radial } from './tex.js';
import { CRYSTALS } from './stages.js';

// ---- particles (one pool, additive, per-particle colour/size/life) ----------------------------------
export class Particles {
  constructor(scene, n = 1500) {
    this.n = n; this.i = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3); this.size = new Float32Array(n); this.alpha = new Float32Array(n);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n); this.grav = new Float32Array(n); this.drag = new Float32Array(n);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1)); g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { map: { value: radial('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 64) }, scale: { value: 600 } },
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA;
        uniform float scale; void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec3 vC; varying float vA; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * t.a * vA, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.mesh = new THREE.Points(g, m); this.mesh.frustumCulled = false; scene.add(this.mesh);
  }
  emit(x, y, z, vx, vy, vz, color, size, life, grav = 0, drag = 0.5) {
    const i = this.i = (this.i + 1) % this.n;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3);
    this.col.set([color.r, color.g, color.b], i * 3); this.size[i] = size; this.life[i] = life; this.max[i] = life; this.grav[i] = grav; this.drag[i] = drag;
  }
  burst(p, color, n, speed = 6, size = 0.5, life = 1.2, grav = -4) {
    for (let k = 0; k < n; k++) {
      const u = Math.random() * 6.283, v = Math.acos(2 * Math.random() - 1), s = speed * (0.3 + Math.random() * 0.7);
      this.emit(p.x, p.y, p.z, Math.sin(v) * Math.cos(u) * s, Math.cos(v) * s, Math.sin(v) * Math.sin(u) * s, color, size * (0.5 + Math.random()), life * (0.5 + Math.random() * 0.8), grav, 1.2);
    }
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= k; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k - this.grav[i] * dt; this.vel[i * 3 + 2] *= k;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const f = this.life[i] / this.max[i]; this.alpha[i] = Math.min(1, f * 2.5) * Math.min(1, (1 - f) * 12);
    }
    const g = this.mesh.geometry; g.attributes.position.needsUpdate = true; g.attributes.alpha.needsUpdate = true; g.attributes.color.needsUpdate = true; g.attributes.size.needsUpdate = true;
  }
}

// ---- crystal geometry: hexagonal column with pointed ends, plus a cluster ------------------------------
function crystalGeo(r = 0.42, h0 = -1.0, h1 = 1.25) {
  const pts = [new THREE.Vector2(0, h0), new THREE.Vector2(r * 0.85, h0 + 0.55), new THREE.Vector2(r, 0.2), new THREE.Vector2(r * 0.92, h1 - 0.6), new THREE.Vector2(0, h1)];
  const g = new THREE.LatheGeometry(pts, 6); g.computeVertexNormals();
  return g.toNonIndexed();
}

const beamMat = (color) => new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color(color) }, t: { value: 0 }, op: { value: 1 } },
  vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `uniform vec3 color; uniform float t, op; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
    void main(){ float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); float fade = pow(1.0 - vUv.y, 1.3) * smoothstep(0.0, 0.01, vUv.y);
      float pulse = 0.75 + 0.25 * sin(vUv.y * 60.0 - t * 4.0);
      gl_FragColor = vec4(color * edge * fade * pulse * op * 1.4, 1.0); }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false,
});

export function makeCrystal(kind, Q8) {
  const C = CRYSTALS[kind], col = new THREE.Color(C.color);
  const g = new THREE.Group();
  const m = new THREE.MeshPhysicalMaterial({ color: col.clone().lerp(new THREE.Color(1, 1, 1), 0.15), emissive: col, emissiveIntensity: 1.6, roughness: 0.04, metalness: 0.05, clearcoat: 1, iridescence: 0.7, iridescenceIOR: 1.5, flatShading: true, ior: 1.7 });
  const spin = new THREE.Group(); g.add(spin);
  const main = new THREE.Mesh(crystalGeo(), m); main.castShadow = true; spin.add(main);
  for (let k = 0; k < 4; k++) {
    const s = new THREE.Mesh(crystalGeo(0.2, -0.45, 0.6), m), a = k / 4 * Math.PI * 2 + 0.4;
    s.position.set(Math.cos(a) * 0.38, -0.65, Math.sin(a) * 0.38); s.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6); spin.add(s);
  }
  // halo + ground ring
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radial('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.75, toneMapped: false }));
  halo.scale.setScalar(4.2); g.add(halo);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.35, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  ring.position.y = -1.55; g.add(ring);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: radial('rgba(255,255,255,0.8)', 'rgba(255,255,255,0)'), color: col, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6 }));
  pool.position.y = -1.57; g.add(pool);
  // the beam that rises into the sky so you can spot it across the city
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 260, 16, 1, true).translate(0, 130, 0), beamMat(C.color));
  beam.position.y = -1.5; g.add(beam);
  return { group: g, spin, beam, halo, ring, kind, color: col, m };
}

// mini shard that orbits the player once collected
export function makeShard(kind) {
  const col = new THREE.Color(CRYSTALS[kind].color);
  const m = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 2.2, roughness: 0.1, flatShading: true });
  const s = new THREE.Mesh(crystalGeo(0.13, -0.3, 0.38), m);
  return s;
}

// ---- the player: a person built from hexagonal prisms --------------------------------------------------
// glass hex-prism torso with a light core, hex-prism head with eyes, hex-prism arms and legs on joints.
const hexPrism = (r, h, y0 = 0) => new THREE.CylinderGeometry(r, r, h, 6, 1).rotateY(Math.PI / 6).translate(0, y0 + h / 2, 0);
export function makePlayer(Q8) {
  const g = new THREE.Group();                 // at the feet, rotated to face travel direction
  const tilt = new THREE.Group(); g.add(tilt); // whole-body lean / flips
  const hips = new THREE.Group(); hips.position.y = 0.95; tilt.add(hips);
  const limbMat = new THREE.MeshPhysicalMaterial({ color: 0x9fd2f2, roughness: 0.22, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.1, iridescence: 0.6, iridescenceIOR: 1.3, flatShading: true, emissive: 0x1d5f9a, emissiveIntensity: 0.25, envMapIntensity: 1.6 });
  const jointMat = new THREE.MeshStandardMaterial({ color: 0x2b3e52, roughness: 0.4, metalness: 0.7, flatShading: true });
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x9feaff, toneMapped: false, transparent: true, opacity: 0.9 });
  const part = (geo, mat, parent, edges = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; parent.add(m); if (edges) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat); e.scale.setScalar(1.003); m.add(e); } return m; };
  // torso: the big glass hex prism (thick-glass look: tinted back faces, then a reflective front shell)
  const torsoGeo = hexPrism(0.33, 0.66, 0.02);
  const backMat = new THREE.MeshPhysicalMaterial({ color: 0x3f8fd0, roughness: 0.15, transparent: true, opacity: 0.6, side: THREE.BackSide, flatShading: true, emissive: 0x1a5fa8, emissiveIntensity: 0.35, depthWrite: false });
  const bodyMat = new THREE.MeshPhysicalMaterial({ color: 0xbfe6ff, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.4, iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessRange: [200, 600], flatShading: true, envMapIntensity: 2.2, emissive: 0x2a7fd8, emissiveIntensity: 0.12, depthWrite: false });
  const chest = new THREE.Group(); hips.add(chest);
  const back = new THREE.Mesh(torsoGeo, backMat); back.renderOrder = 1; chest.add(back);
  const body = new THREE.Mesh(torsoGeo, bodyMat); body.renderOrder = 3; body.castShadow = true; chest.add(body);
  const tEdges = new THREE.LineSegments(new THREE.EdgesGeometry(torsoGeo), edgeMat); tEdges.scale.setScalar(1.003); chest.add(tEdges);
  const core = new THREE.Mesh(hexPrism(0.11, 0.3, 0.2), new THREE.MeshBasicMaterial({ color: 0x9be8ff, toneMapped: false })); core.renderOrder = 2; chest.add(core);
  const coreHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radial('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), color: 0x6fd6ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5, toneMapped: false }));
  coreHalo.position.y = 0.35; coreHalo.scale.setScalar(1.3); chest.add(coreHalo);
  part(hexPrism(0.27, 0.06, -0.03), jointMat, chest, false);                 // belt
  part(hexPrism(0.3, 0.05, 0.68), jointMat, chest, false);                   // collar
  // head
  const neck = new THREE.Group(); neck.position.y = 0.72; chest.add(neck);
  part(hexPrism(0.07, 0.08, 0), jointMat, neck, false);
  const head = new THREE.Group(); head.position.y = 0.07; neck.add(head);
  part(hexPrism(0.19, 0.3, 0), limbMat, head);
  part(hexPrism(0.2, 0.04, 0.3), jointMat, head, false);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xeaffff, toneMapped: false });
  const eyes = [];
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.CircleGeometry(0.035, 6), eyeMat); e.position.set(sx * 0.065, 0.17, 0.166); head.add(e); eyes.push(e); }
  // limbs: pivot groups so rotation.x swings them
  const limb = (parent, x, y, r1, l1, r2, l2, endGeo) => {
    const upper = new THREE.Group(); upper.position.set(x, y, 0); parent.add(upper);
    part(new THREE.SphereGeometry(r1 * 1.15, 6, 4), jointMat, upper, false);
    part(hexPrism(r1, l1, -l1), limbMat, upper);
    const lower = new THREE.Group(); lower.position.y = -l1; upper.add(lower);
    part(new THREE.SphereGeometry(r2 * 1.1, 6, 4), jointMat, lower, false);
    part(hexPrism(r2, l2, -l2), limbMat, lower);
    const end = new THREE.Group(); end.position.y = -l2; lower.add(end);
    part(endGeo, jointMat, end, false);
    return { upper, lower, end };
  };
  const footGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.24, 6, 1).rotateX(Math.PI / 2).rotateZ(Math.PI / 6).scale(1, 0.55, 1).translate(0, -0.03, 0.06);
  const handGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.1, 6).translate(0, -0.05, 0);
  const legL = limb(hips, -0.15, 0, 0.1, 0.44, 0.085, 0.44, footGeo), legR = limb(hips, 0.15, 0, 0.1, 0.44, 0.085, 0.44, footGeo);
  const armL = limb(chest, -0.42, 0.6, 0.075, 0.32, 0.065, 0.3, handGeo), armR = limb(chest, 0.42, 0.6, 0.075, 0.32, 0.065, 0.3, handGeo);
  armL.upper.rotation.z = -0.12; armR.upper.rotation.z = 0.12;
  // soft glow on the ground under you
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: radial('rgba(120,220,255,0.6)', 'rgba(120,220,255,0)'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
  const light = new THREE.PointLight(0x7fd8ff, 4, 8, 2); light.position.y = 0.4; chest.add(light);
  const orbit = new THREE.Group(); orbit.position.y = 1.25; g.add(orbit);
  return { group: g, tilt, hips, chest, neck, head, eyes, legL, legR, armL, armR, body, back, core, coreHalo, glow, light, orbit, R: 0.36, H: 2.05, bodyMat, phase: 0, face: 0, flip: 0, blink: 2 };
}

// ---- jump pad ------------------------------------------------------------------------------------------
let arrowTex = null;
function chevrons() {
  if (arrowTex) return arrowTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d');
  g.strokeStyle = '#fff'; g.lineWidth = 9; g.lineCap = 'round';
  for (let y = 40; y < 256; y += 64) { g.beginPath(); g.moveTo(10, y + 20); g.lineTo(32, y); g.lineTo(54, y + 20); g.stroke(); }
  arrowTex = new THREE.CanvasTexture(c); arrowTex.wrapT = THREE.RepeatWrapping; return arrowTex;
}
export function makePad() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.45, 0.16, 6), new THREE.MeshStandardMaterial({ color: 0x2a2f36, metalness: 0.85, roughness: 0.3 }));
  base.position.y = 0.08; base.receiveShadow = true; g.add(base);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.1, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x6fe3ff, toneMapped: false }));
  ring.position.y = 0.17; g.add(ring);
  const inner = new THREE.Mesh(new THREE.CircleGeometry(0.85, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1fa8d8, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
  inner.position.y = 0.165; g.add(inner);
  const tex = chevrons().clone(); tex.needsUpdate = true; tex.wrapT = THREE.RepeatWrapping;
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 4, 6, 1, true).translate(0, 2.17, 0), new THREE.MeshBasicMaterial({ map: tex, color: 0x6fe3ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  g.add(col);
  return { group: g, ring, tex, col };
}

// ---- portal: five pedestals around a standing ring; the crystals fly in and open it --------------------
const swirl = () => new THREE.ShaderMaterial({
  uniforms: { t: { value: 0 }, op: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform float t, op; varying vec2 vUv;
    void main(){ vec2 p = vUv * 2.0 - 1.0; float r = length(p); float a = atan(p.y, p.x);
      float s = sin(a * 5.0 + r * 14.0 - t * 3.5) * 0.5 + 0.5; float s2 = sin(a * 3.0 - r * 9.0 + t * 2.2) * 0.5 + 0.5;
      vec3 c1 = vec3(1.0,0.2,0.4), c2 = vec3(0.2,0.5,1.0), c3 = vec3(0.7,0.3,1.0), c4 = vec3(0.2,1.0,0.6);
      vec3 col = mix(mix(c1, c2, s), mix(c3, c4, s2), 0.5 + 0.5*sin(t*0.7 + r*4.0));
      col = mix(col, vec3(1.0), smoothstep(0.35, 0.0, r) * 0.85);
      float edge = smoothstep(1.0, 0.86, r);
      gl_FragColor = vec4(col * edge * op * (0.9 + 0.6 * s * s2), 1.0); }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
});

export function makePortal(plaza, Q8) {
  const g = new THREE.Group(); g.position.set(plaza.x, plaza.y, plaza.z);
  const stone = new THREE.MeshStandardMaterial({ color: 0x55585e, roughness: 0.55, metalness: 0.4 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xc8a050, roughness: 0.25, metalness: 1 });
  // arch ring standing upright, facing ±z
  const ringG = new THREE.Group(); ringG.position.y = 4.1; g.add(ringG);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.34, 20, 96), stone); ring.castShadow = true; ringG.add(ring);
  const inlay = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.36, 6, 96, Math.PI * 2), new THREE.MeshStandardMaterial({ color: 0x0, emissive: 0x6fd6ff, emissiveIntensity: 0, roughness: 0.3, wireframe: true, transparent: true, opacity: 0.4 }));
  ringG.add(inlay);
  const sockets = [];
  for (let k = 0; k < 5; k++) {
    const a = Math.PI / 2 + k / 5 * Math.PI * 2;
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.3, 0.3, 6).rotateX(Math.PI / 2), gold);
    s.position.set(Math.cos(a) * 3.3, Math.sin(a) * 3.3, 0); ringG.add(s); sockets.push(s);
  }
  // feet
  for (const sx of [-1, 1]) { const f = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.2, 1.4), stone); f.position.set(sx * 2.3, 0.6, 0); f.castShadow = true; g.add(f); }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(3.0, 64), swirl()); ringG.add(disc);
  const discLight = new THREE.PointLight(0xb08cff, 0, 30, 2); discLight.position.y = 4; g.add(discLight);
  // pedestals with ghost crystals
  const peds = [];
  for (let k = 0; k < 5; k++) {
    const a = -Math.PI / 2 + k / 5 * Math.PI * 2, x = Math.cos(a) * 6, z = Math.sin(a) * 6;
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 1.2, 6), stone); p.position.set(x, 0.6, z); p.castShadow = true; g.add(p);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.5, 0.12, 6), gold); cap.position.set(x, 1.26, z); g.add(cap);
    const col = new THREE.Color(CRYSTALS[k].color);
    const ghost = new THREE.Mesh(crystalGeo(0.3, -0.6, 0.8), new THREE.MeshBasicMaterial({ color: col, wireframe: true, transparent: true, opacity: 0.25, toneMapped: false }));
    ghost.position.set(x, 2.1, z); g.add(ghost);
    const real = makeShard(k); real.scale.setScalar(2.4); real.visible = false; real.position.set(x, 2.1, z); g.add(real);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 6).translate(0, 0.5, 0).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: col, toneMapped: false, transparent: true, opacity: 0 }));
    beam.position.set(x, 2.1, z); g.add(beam);
    peds.push({ x, z, ghost, real, beam, col, sock: sockets[k] });
  }
  return { group: g, ringG, ring, inlay, disc, discLight, peds, sockets };
}
