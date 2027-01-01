// The rare death: its hand comes out through your chest with your heart in it. Heart, torn shirt, bones and blood.
import * as THREE from 'three';
const N3 = (x, y, z) => Math.sin(x * 1.7 + y * 2.3) * Math.cos(y * 1.9 - z * 2.1) * 0.6 + Math.sin(x * 4.1 - z * 3.7 + 1.3) * Math.cos(y * 4.7 + x) * 0.3 + Math.sin(z * 9.1 + y * 8.3) * Math.cos(x * 8.7) * 0.12;
const ss = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

function buildHeart() { // about 12 cm, point down; +z is the front
  const g = new THREE.Group(), wet = o => new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.2, ...o });
  const geo = new THREE.SphereGeometry(1, 110, 80), p = geo.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color(), fat = new THREE.Color(0xb98a45), red = new THREE.Color(0x6a0d0b), dark = new THREE.Color(0x2c0405);
  const shape = (x, y, z) => { // unit sphere -> heart muscle
    const lo = ss(0.25, -1, y), k = 1 - lo * 0.62; let X = x * 0.044 * k, Y = y * (y < 0 ? 0.066 : 0.043), Z = z * 0.036 * k; X += lo * lo * 0.016; Z += lo * 0.006;
    const gr = Math.exp(-(((x - 0.18 + y * 0.35) / 0.13) ** 2)) * ss(-0.1, 0.5, Math.abs(z)) * ss(0.55, 0.1, y); const av = Math.exp(-(((y - 0.42 + x * 0.12) / 0.10) ** 2)); // the grooves between the chambers
    const s = 1 - gr * 0.075 - av * 0.10 + N3(x * 2.2, y * 2.2, z * 2.2) * 0.035 + N3(x * 9, y * 5, z * 9) * 0.008 + ss(0.35, 0.7, y) * Math.abs(x) * 0.22; return [X * s, Y * (1 + ss(0.4, 0.8, y) * Math.abs(x) * 0.25), Z * s, gr, av]; };
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), [X, Y, Z, gr, av] = shape(x, y, z); p.setXYZ(i, X, Y, Z); const n = N3(x * 6, y * 6, z * 6); c.copy(red).lerp(dark, 0.35 + n * 0.5).lerp(fat, Math.min(0.85, Math.max(0, gr * 0.75 + av * 0.95 + n * 0.5 - 0.35))); col.set([c.r, c.g, c.b], i * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals(); g.add(new THREE.Mesh(geo, wet({ vertexColors: true })));
  const tube = (pts, r, colr, seg = 40, open = true) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(...q))), seg, r, 14), wet({ color: colr, side: THREE.DoubleSide })); const a = m.geometry.attributes.position; if (open) for (let i = 0; i < a.count; i++) { const e = i / a.count; const k = 1 + Math.sin(i * 2.4) * 0.05 * ss(0.8, 1, e) * 4; a.setXYZ(i, a.getX(i), a.getY(i) + Math.sin(i * 5.1) * 0.0025 * ss(0.93, 1, e) * k, a.getZ(i)); } m.geometry.computeVertexNormals(); g.add(m); return m; };
  tube([[0.004, 0.028, 0], [0.002, 0.052, 0.002], [-0.008, 0.070, -0.004], [-0.022, 0.074, -0.012]], 0.0125, 0x5e1c17); // aorta, torn off
  tube([[-0.010, 0.030, 0.014], [-0.002, 0.050, 0.017], [0.014, 0.063, 0.008]], 0.0105, 0x47222c); tube([[0.026, 0.026, -0.006], [0.030, 0.050, -0.010], [0.029, 0.062, -0.010]], 0.0085, 0x2e1826); tube([[-0.026, 0.024, -0.012], [-0.040, 0.036, -0.018]], 0.006, 0x5a2030, 16);
  // the vessels that lie on the surface, branching
  const on = (x, y, side, up = 1.012) => { const z = Math.sqrt(Math.max(0, 1 - x * x - y * y)) * side, q = shape(x, y, z); return [q[0] * up, q[1] * up, q[2] * up]; };
  for (const [a, b2, w, side, cc] of [[0.10, 0.35, 0.0019, 1, 0x7c1512], [0.0, 0.3, 0.0015, 1, 0x35182c], [-0.05, 0.2, 0.0014, -1, 0x7c1512]]) { const L = [], q = i => [a + (1 - i) * 0.0 + i * b2 + Math.sin(i * 9) * 0.035, 0.40 - i * 1.15]; for (let i = 0; i <= 10; i++) { const [x, y] = q(i / 10); L.push(on(x, y, side)); } tube(L, w, cc, 60, false);
    for (let k = 1; k < 5; k++) for (const d of [-1, 1]) { const [x0, y0] = q(k * 0.18), B = []; for (let i = 0; i <= 5; i++) { const t = i / 5; B.push(on(x0 + d * t * 0.36 * (1 - k * 0.09), y0 - t * 0.25 + Math.sin(t * 6 + k) * 0.03, side, 1.008)); } tube(B, w * 0.5, cc, 18, false); } }
  // strings of tissue still hanging on
  for (let i = 0; i < 9; i++) { const a = i * 2.1, x = Math.cos(a) * 0.02, z = Math.sin(a) * 0.012; tube([[x, 0.040, z], [x * 1.5, 0.050, z * 1.8], [x * 2.2 + 0.004, 0.036 - (i % 4) * 0.012, z * 2.8], [x * 2.3, 0.020 - (i % 5) * 0.015, z * 3]], 0.0007 + (i % 3) * 0.0004, 0x5a0d0c, 14, false); }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; }); return g;
}

function shirtTex() { // knitted cloth, soaked round the hole
  const S = 1024, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d'); x.fillStyle = '#39424a'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < S; i += 3) { x.fillStyle = `rgba(0,0,0,${0.10 + (i % 2) * 0.09})`; x.fillRect(i, 0, 1, S); x.fillRect(0, i, S, 1); } for (let i = 0; i < 5000; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},.05)`; x.fillRect(Math.random() * S, Math.random() * S, 3, 9); }
  const cx = S / 2, cy = S * 0.46; for (const [r, a] of [[250, 0.75], [170, 0.95], [105, 1]]) { const g = x.createRadialGradient(cx, cy, 10, cx, cy, r); g.addColorStop(0, `rgba(48,2,2,${a})`); g.addColorStop(0.75, `rgba(62,4,3,${a * 0.8})`); g.addColorStop(1, 'rgba(60,4,3,0)'); x.fillStyle = g; x.fillRect(0, 0, S, S); }
  for (let i = 0; i < 26; i++) { const X = cx + (Math.random() - 0.5) * 230, L = 120 + Math.random() * 330, w = 5 + Math.random() * 13; const g = x.createLinearGradient(0, cy, 0, cy + L); g.addColorStop(0, 'rgba(56,3,3,.95)'); g.addColorStop(1, 'rgba(56,3,3,.35)'); x.fillStyle = g; x.beginPath(); x.roundRect(X, cy, w, L, w / 2); x.fill(); x.beginPath(); x.arc(X + w / 2, cy + L, w * 0.8, 0, 7); x.fill(); }
  for (let i = 0; i < 160; i++) { const a = Math.random() * 7, r = 90 + Math.random() * 330; x.fillStyle = 'rgba(60,4,3,.85)'; x.beginPath(); x.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1 + Math.random() * 6, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function buildChest() { // your own body, seen from your eyes. y = 0 is the floor, you face -z
  const g = new THREE.Group(), R = [[0.80, 0.172, 0.118], [0.95, 0.170, 0.115], [1.10, 0.166, 0.112], [1.22, 0.182, 0.126], [1.32, 0.196, 0.128], [1.39, 0.198, 0.110], [1.44, 0.165, 0.085], [1.475, 0.085, 0.066], [1.50, 0.070, 0.062]], W = 96, Hh = 80, P = [], UV = [], I = [];
  const at = y => { let i = 0; while (i < R.length - 2 && y > R[i + 1][0]) i++; const t = ss(0, 1, (y - R[i][0]) / (R[i + 1][0] - R[i][0])); return [1, 2].map(k => R[i][k] + (R[i + 1][k] - R[i][k]) * t); };
  for (let j = 0; j <= Hh; j++) { const y = 0.80 + 0.70 * j / Hh, [rx, rz] = at(y); for (let i = 0; i <= W; i++) { const a = i / W * Math.PI * 2, sx = Math.sin(a), cz = Math.cos(a), q = 0.86; // a = PI faces forward (-z)
    let x = Math.sign(sx) * Math.abs(sx) ** q * rx, z = Math.sign(cz) * Math.abs(cz) ** q * rz; const fold = Math.sin(y * 46 + Math.sin(a * 3) * 2.4) * 0.0035 + Math.sin(a * 17 + y * 12) * 0.0025; x *= 1 + fold * 5; z *= 1 + fold * 7;
    const d = Math.hypot(x - 0.02, y - 1.24); if (z < 0) z -= 0.030 * Math.exp(-((d / 0.075) ** 2)); P.push(x, y, z); UV.push(i / W * 2 - 0.5, 0.54 + (y - 1.24) * 1.7); } }
  for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) { const m = j * (W + 1) + i; I.push(m, m + 1, m + W + 1, m + 1, m + W + 2, m + W + 1); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); geo.setIndex(I); geo.computeVertexNormals();
  const tex = shirtTex(), cloth = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, side: THREE.DoubleSide }), plain = new THREE.MeshStandardMaterial({ color: 0x343c43, roughness: 0.9 }); g.add(new THREE.Mesh(geo, cloth));
  for (const s of [-1, 1]) { const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.26, 8, 18), plain); arm.position.set(s * 0.235, 1.25, -0.015); arm.rotation.set(0.25, 0, s * 0.22); g.add(arm); }
  const flesh = new THREE.MeshPhysicalMaterial({ color: 0x3a0505, roughness: 0.25, clearcoat: 1, side: THREE.DoubleSide }), bone = new THREE.MeshPhysicalMaterial({ color: 0xb89c80, roughness: 0.4, clearcoat: 0.7 }), rag = new THREE.MeshStandardMaterial({ color: 0x250607, roughness: 0.5, side: THREE.DoubleSide });
  const H = new THREE.Vector3(0.02, 1.24, -0.148), hole = new THREE.Group(); hole.position.copy(H); g.add(hole);
  const rim = new THREE.TorusGeometry(0.046, 0.013, 14, 60), rp = rim.attributes.position; for (let i = 0; i < rp.count; i++) { const n = N3(rp.getX(i) * 90, rp.getY(i) * 90, rp.getZ(i) * 90); rp.setXYZ(i, rp.getX(i) * (1 + n * 0.16), rp.getY(i) * (1 + n * 0.16), rp.getZ(i) - 0.006 + n * 0.008); } rim.computeVertexNormals(); hole.add(new THREE.Mesh(rim, flesh));
  for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + Math.sin(i * 7) * 0.25, sh = new THREE.Mesh(new THREE.ConeGeometry(0.0055 + (i % 3) * 0.0015, 0.045 + (i % 4) * 0.010, 6, 3), bone); sh.position.set(Math.cos(a) * 0.043, Math.sin(a) * 0.043, -0.016); sh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a) * 0.75, Math.sin(a) * 0.75, -0.8).normalize()); hole.add(sh); }
  const fl = [], fi = []; for (let i = 0; i < 15; i++) { const a = i / 15 * 6.283, w = 0.17, r0 = 0.050, r1 = 0.080 + (i * 7 % 5) * 0.009, b = fl.length / 3; for (const [q, r, z] of [[a - w, r0, 0], [a + w, r0, 0], [a - w * 0.6, (r0 + r1) / 2, -0.026], [a + w * 0.7, (r0 + r1) / 2, -0.024], [a + 0.05, r1, -0.020 - (i % 3) * 0.014]]) fl.push(Math.cos(q) * r, Math.sin(q) * r, z); fi.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4); }
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fl, 3)); fg.setIndex(fi); fg.computeVertexNormals(); hole.add(new THREE.Mesh(fg, rag)); g.userData = { hole, tex }; return g;
}

function buildBlood(N = 420) {
  const m = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshPhysicalMaterial({ color: 0x5c0504, roughness: 0.15, clearcoat: 1 }), N); m.frustumCulled = false; const P = Array.from({ length: N }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), r: 0 })), o = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(); let k = 0;
  const spray = (at, dir, n, spread, sp) => { for (let i = 0; i < n; i++) { const q = P[k++ % N]; q.on = true; q.p.copy(at); const s = sp * (0.35 + Math.random() * 0.8); q.v.set(dir.x + (Math.random() - .5) * spread, dir.y + (Math.random() - .5) * spread, dir.z + (Math.random() - .5) * spread).multiplyScalar(s); q.r = 0.0011 + Math.random() ** 3 * 0.0042; } };
  const step = dt => { P.forEach((q, i) => { if (!q.on) { o.scale.setScalar(0); o.position.set(0, -9, 0); } else { if (q.p.y > 0.008) { q.v.y -= 9.8 * dt; q.v.multiplyScalar(1 - dt * 0.6); q.p.addScaledVector(q.v, dt); const l = q.v.length(); o.quaternion.setFromUnitVectors(up, d.copy(q.v).divideScalar(l || 1)); o.scale.set(q.r, q.r * (1 + Math.min(5, l * 1.3)), q.r); } else { q.p.y = 0.006; o.quaternion.identity(); o.scale.set(q.r * 2.5, 0.001, q.r * 2.5); } o.position.copy(q.p); } o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.instanceMatrix.needsUpdate = true; };
  step(0); return { mesh: m, spray, step };
}
let kit = null;
export function heartKit() { if (!kit) { kit = { heart: buildHeart(), chest: buildChest(), blood: buildBlood() }; } return kit; }
