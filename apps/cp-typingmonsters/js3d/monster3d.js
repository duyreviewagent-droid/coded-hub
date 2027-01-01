// A 3D monster sculpted from a seed: displaced body, skin maps (scales / warts / fur shells), wet glowing eyes,
// horns, a jaw that opens with teeth, arms with claws and legs. Faces +z (toward the camera).
import * as THREE from "three";
import { SimplexNoise } from "three/addons/math/SimplexNoise.js";

const SKINS = [ // hide colours: mossy, slate, bone, swamp, charcoal, rust, blue-grey, ochre, bruise, lichen
  [0.24, 0.32, 0.20], [0.30, 0.33, 0.36], [0.52, 0.49, 0.42], [0.26, 0.30, 0.16], [0.14, 0.14, 0.15],
  [0.40, 0.20, 0.12], [0.22, 0.30, 0.38], [0.48, 0.36, 0.18], [0.30, 0.20, 0.30], [0.36, 0.42, 0.30]];
const EYES = [[1.0, 0.72, 0.18], [1.0, 0.32, 0.12], [0.55, 1.0, 0.45], [0.55, 0.75, 1.0], [1.0, 0.85, 0.55]];

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// skin maps painted on canvases: albedo, normal (from a height field), roughness. Wraps horizontally.
function skinMaps(r, type, base, size = 512) {
  const H = new Float32Array(size * size), ox = r() * 100, oy = r() * 100;
  const h = (x, y) => {
    const u = x / size * 8 + ox, v = y / size * 8 + oy;
    if (type === "scales") return (0.45 - Math.min(0.45, Tex.cells(u * 2.6, v * 3.4))) * 1.4 + Tex.fbm(u, v, 3) * 0.25;
    if (type === "warts") return Math.pow(Math.max(0, Tex.fbm(u * 2.2, v * 2.2, 4) - 0.45), 1.2) * 3 + Tex.ridged(u * 0.8, v * 1.6, 4) * 0.35;
    return Tex.fbm(u * 1.5, v * 6, 4) * 0.6 + Tex.noise(u * 12, v * 40) * 0.3;                     // fur / hide streaks
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const t = x / size; H[y * size + x] = h(x, y) * (1 - t) + h(x - size, y) * t; }
  const mk = () => { const c = document.createElement("canvas"); c.width = c.height = size; return c; };
  const ac = mk(), nc = mk(), rc = mk(), A = ac.getContext("2d").createImageData(size, size), N = nc.getContext("2d").createImageData(size, size), R = rc.getContext("2d").createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = y * size + x, o = k * 4, at = (xx, yy) => H[((yy + size) % size) * size + ((xx + size) % size)];
    const dx = (at(x + 1, y) - at(x - 1, y)) * 3.2, dy = (at(x, y + 1) - at(x, y - 1)) * 3.2, l = Math.hypot(dx, dy, 1);
    N.data[o] = (-dx / l * 0.5 + 0.5) * 255; N.data[o + 1] = (dy / l * 0.5 + 0.5) * 255; N.data[o + 2] = (1 / l * 0.5 + 0.5) * 255; N.data[o + 3] = 255;
    const mott = Tex.fbm(x / size * 5 + 30, y / size * 5, 4), hv = H[k], cav = Math.max(0.35, Math.min(1.15, 0.55 + hv * 0.7));
    const col = base.map((c, i) => Math.min(1, c * (0.6 + mott * 0.8) * cav + (i === 0 ? 0.03 : 0) * mott));
    A.data[o] = col[0] * 255; A.data[o + 1] = col[1] * 255; A.data[o + 2] = col[2] * 255; A.data[o + 3] = 255;
    const rough = type === "scales" ? 0.42 - hv * 0.15 : type === "warts" ? 0.5 - hv * 0.12 : 0.78;
    R.data[o] = R.data[o + 1] = R.data[o + 2] = Math.max(0.1, Math.min(1, rough + mott * 0.15)) * 255; R.data[o + 3] = 255;
  }
  ac.getContext("2d").putImageData(A, 0, 0); nc.getContext("2d").putImageData(N, 0, 0); rc.getContext("2d").putImageData(R, 0, 0);
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { map: tex(ac, true), normalMap: tex(nc), roughnessMap: tex(rc) };
}

function irisTexture(col, r) {
  const s = 256, c = document.createElement("canvas"); c.width = c.height = s; const g = c.getContext("2d");
  const cc = col.map(v => Math.round(v * 255));
  let gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, `rgb(${cc.map(v => Math.min(255, v + 60))})`); gr.addColorStop(0.55, `rgb(${cc})`); gr.addColorStop(0.9, `rgb(${cc.map(v => v * 0.35 | 0)})`); gr.addColorStop(1, "#000");
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
  g.strokeStyle = "rgba(0,0,0,0.35)"; g.lineWidth = 2; for (let i = 0; i < 70; i++) { const a = r() * 6.28; g.beginPath(); g.moveTo(s / 2 + Math.cos(a) * s * 0.12, s / 2 + Math.sin(a) * s * 0.12); g.lineTo(s / 2 + Math.cos(a + 0.1) * s * 0.46, s / 2 + Math.sin(a + 0.1) * s * 0.46); g.stroke(); }
  g.fillStyle = "#050302"; g.beginPath(); g.ellipse(s / 2, s / 2, s * 0.07, s * 0.36, 0, 0, 7); g.fill();     // slit pupil
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// fur: alpha strands for shell texturing
let furAlpha = null;
function furTexture() {
  if (furAlpha) return furAlpha;
  const s = 256, c = document.createElement("canvas"); c.width = c.height = s; const g = c.getContext("2d"), d = g.createImageData(s, s);
  for (let i = 0; i < s * s; i++) { const v = Math.random(); d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = Math.pow(v, 0.7) * 255; d.data[i * 4 + 3] = 255; }
  g.putImageData(d, 0, 0); furAlpha = new THREE.CanvasTexture(c); furAlpha.wrapS = furAlpha.wrapT = THREE.RepeatWrapping; furAlpha.magFilter = THREE.NearestFilter; return furAlpha;
}

function muscle(len, r0, r1, bulge, seedOff) {
  const pts = []; for (let i = 0; i <= 24; i++) { const t = i / 24, rr = (r0 + (r1 - r0) * t) * (1 + bulge * Math.sin(Math.PI * Math.min(1, t * 1.25)) ) * Math.sqrt(Math.sin(Math.PI * (0.02 + t * 0.96)));
    pts.push(new THREE.Vector2(Math.max(0.001, rr), -t * len)); }
  const g = new THREE.LatheGeometry(pts, 28), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + 0.08 * Tex.noise(v.x * 9 + seedOff, v.y * 9 + v.z * 7); p.setXYZ(i, v.x * k, v.y, v.z * k); }
  g.computeVertexNormals(); return g;
}
function taperedTube(curve, radius, segs, tip = 0.06) {
  const geo = new THREE.TubeGeometry(curve, segs, radius, 14, false), pos = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, c = curve.getPointAt(t), k = 1 - (1 - tip) * Math.pow(t, 0.85);
    for (let j = 0; j <= 14; j++) { const idx = i * 15 + j; v.fromBufferAttribute(pos, idx).sub(c).multiplyScalar(k).add(c); pos.setXYZ(idx, v.x, v.y, v.z); }
  }
  geo.computeVertexNormals(); return geo;
}

export function buildMonster(seed, boss) {
  const r = rng(seed * 31 + 5), simplex = new SimplexNoise({ random: r });
  const P = { w: 1 + r() * 0.35 + (boss ? 0.2 : 0), h: 1.05 + r() * 0.35, d: 0.8 + r() * 0.25, hunch: 0.15 + r() * 0.3, lump: 0.12 + r() * 0.12 };
  const skinType = ["scales", "warts", "fur", "fur", "warts", "scales"][Math.floor(r() * 6)];
  const base = SKINS[Math.floor(r() * SKINS.length)], eyeCol = EYES[Math.floor(r() * EYES.length)];
  const S = boss ? 1.1 : 0.9;                                      // overall size (metres-ish)
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const mats = [];

  // displaced blobs: a hunched torso and a head pushed forward over the shoulders
  const blobSurf = (sx, sy, sz, amp, off, hunch) => (d) => {
    const n = 1 + amp * simplex.noise3d(d.x * 1.3 + off, d.y * 1.3, d.z * 1.3) + amp * 0.35 * simplex.noise3d(d.x * 3.4 + 9 + off, d.y * 3.4, d.z * 3.4);
    const p = new THREE.Vector3(d.x * sx, d.y * sy, d.z * sz).multiplyScalar(n);
    if (hunch && p.y > 0) p.z += hunch * p.y * p.y;
    if (hunch && p.z > 0 && p.y < 0) p.z += 0.12 * Math.sin(-p.y * 2.5);
    if (hunch && p.y < -0.75 * sy) p.y = -0.75 * sy + (p.y + 0.75 * sy) * 0.3;
    if (!hunch && p.z > 0) p.z *= 0.8;                                 // flatter face
    return p.multiplyScalar(S);
  };
  const blob = (surfFn, segs) => { const g = new THREE.SphereGeometry(1, segs, Math.round(segs * 0.7)), ps = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < ps.count; i++) { v.fromBufferAttribute(ps, i).normalize(); const p = surfFn(v); ps.setXYZ(i, p.x, p.y, p.z); } g.computeVertexNormals(); return g; };
  const torsoSurf = blobSurf(P.w, P.h, P.d, P.lump, 0, P.hunch);
  const hw = 0.55 + r() * 0.15, hh = 0.5 + r() * 0.12, hd = 0.55;
  const headSurf0 = blobSurf(hw, hh, hd, 0.06, 40, 0);
  const headPos = new THREE.Vector3(0, P.h * 0.72 * S, (P.d * 0.55 + P.hunch * 0.3) * S);
  const surf = (d) => headSurf0(d).add(headPos);                   // eyes, mouth, horns, brow live on the head
  const geo = blob(torsoSurf, 150), headGeo = blob(headSurf0, 110);
  const maps = skinMaps(r, skinType, base);
  maps.map.repeat.set(3, 2); maps.normalMap.repeat.set(3, 2); maps.roughnessMap.repeat.set(3, 2);
  const skin = new THREE.MeshPhysicalMaterial({ ...maps, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 1, metalness: 0,
    sheen: skinType === "fur" ? 0.8 : 0.25, sheenRoughness: 0.6, sheenColor: new THREE.Color(...base.map(v => Math.min(1, v * 1.8))),
    clearcoat: skinType === "scales" ? 0.35 : skinType === "warts" ? 0.2 : 0, clearcoatRoughness: 0.4, emissive: 0x000000 });
  mats.push(skin);
  const bodyMesh = new THREE.Mesh(geo, skin); bodyMesh.castShadow = true; bodyMesh.receiveShadow = true; body.add(bodyMesh);
  const headMesh = new THREE.Mesh(headGeo, skin); headMesh.position.copy(headPos); headMesh.castShadow = true; headMesh.receiveShadow = true; body.add(headMesh);
  const legLen = 0.75 * S; body.position.y = legLen + 0.75 * P.h * S;

  // fur shells
  if (skinType === "fur") {
    const alpha = furTexture();
    for (let i = 1; i <= 12; i++) {
      const m = new THREE.MeshStandardMaterial({ map: maps.map, color: new THREE.Color(1, 1, 1).multiplyScalar(0.75 + i * 0.03), alphaMap: alpha, alphaTest: 0.25 + i / 12 * 0.7, roughness: 0.9, side: THREE.FrontSide });
      m.alphaMap.repeat.set(70, 50);
      const off = i * 0.0075 * S;
      m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>\n transformed += normal * ${off.toFixed(4)}; transformed.y -= ${(off * off * 12).toFixed(5)};`); };
      m.customProgramCacheKey = () => "fur" + i;
      const sm = new THREE.Mesh(geo, m); sm.receiveShadow = true; body.add(sm); mats.push(m);
      const hm = new THREE.Mesh(headGeo, m); hm.position.copy(headPos); hm.receiveShadow = true; body.add(hm);
    }
  }

  // eyes: socket, wet eyeball with clearcoat, glowing iris; brow ridge over them
  const ne = boss ? 3 + Math.floor(r() * 3) : [1, 2, 2, 2, 3][Math.floor(r() * 5)], eyes = [];
  const iris = irisTexture(eyeCol, r), er = (ne === 1 ? 0.2 : 0.12 + r() * 0.03) * S;
  for (let i = 0; i < ne; i++) {
    const ex = ne === 1 ? 0 : (i / (ne - 1) - 0.5) * 0.95, ey = 0.3 + (ne > 2 && i % 2 ? 0.14 : 0);
    const dir = new THREE.Vector3(ex, ey, 0.85).normalize(), p = surf(dir), n = dir.clone();
    const g = new THREE.Group(); g.position.copy(p).addScaledVector(n, -er * 0.35); g.lookAt(p.clone().add(new THREE.Vector3(ex * 0.3, 0, 1)));
    const socket = new THREE.Mesh(new THREE.SphereGeometry(er * 1.3, 32, 24), new THREE.MeshStandardMaterial({ color: 0x050302, roughness: 1 })); socket.scale.z = 0.5;
    const ballMat = new THREE.MeshPhysicalMaterial({ color: 0x1a0d08, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.03, emissive: new THREE.Color(...eyeCol), emissiveMap: iris, emissiveIntensity: 2.2, map: iris });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(er, 48, 32), ballMat); ball.rotation.y = -Math.PI / 2;      // put the iris (u=0.5) at the front
    const lid = new THREE.Mesh(new THREE.SphereGeometry(er * 1.12, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), skin); lid.rotation.x = -0.15; lid.scale.y = 0.05;
    g.add(socket, ball, lid); body.add(g); eyes.push({ g, lid, ball }); mats.push(ballMat);
  }
  const browY = 0.3 + 0.22;
  const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.07 * S, (ne === 1 ? 0.3 : 0.6) * S * hw, 8, 16), skin);
  brow.rotation.z = Math.PI / 2; brow.position.copy(surf(new THREE.Vector3(0, browY, 0.85).normalize())).add(new THREE.Vector3(0, 0, -0.03)); brow.castShadow = true; body.add(brow);

  // mouth: a dark recessed cavity with lips, gums, tongue, and teeth on an upper row and a hinged jaw
  const mdir = new THREE.Vector3(0, -0.35, 1).normalize(), mp = surf(mdir), mw = (0.26 + r() * 0.1) * S * hw / 0.6, mh = 0.16 * S;
  const mouth = new THREE.Group(); mouth.position.copy(mp).add(new THREE.Vector3(0, 0, -0.035 * S)); body.add(mouth);
  const cav = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d"), gr = g.createRadialGradient(64, 70, 4, 64, 64, 64);
    gr.addColorStop(0, "#000"); gr.addColorStop(0.55, "#1a0304"); gr.addColorStop(0.85, "#4a0e12"); gr.addColorStop(1, "#5a1418"); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const cavity = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshStandardMaterial({ map: cav, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -4 }));
  cavity.scale.set(mw, mh * 0.35, 1); cavity.position.z = 0.03 * S; mouth.add(cavity);
  const lipMat = skin, lips = new THREE.Mesh(new THREE.TorusGeometry(1, 0.07, 10, 48), lipMat); lips.scale.set(mw * 1.03, mh * 0.4, 0.22 * S); lips.position.z = 0.03 * S; lips.castShadow = true; mouth.add(lips);
  const gumMat = new THREE.MeshPhysicalMaterial({ color: 0x5a1418, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.15 });
  const toothMat = new THREE.MeshPhysicalMaterial({ color: 0xd2c4a0, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  const upper = new THREE.Group(), jaw = new THREE.Group(); mouth.add(upper, jaw); upper.position.z = jaw.position.z = 0.045 * S;
  const tongue = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshPhysicalMaterial({ color: 0x7a2630, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.1 }));
  tongue.scale.set(mw * 0.5, 0.03 * S, 0.08 * S); tongue.position.set(0, -0.015 * S, -0.06 * S); jaw.add(tongue);
  const nt = 8 + (boss ? 4 : 0);
  for (const [grp, sgn] of [[upper, 1], [jaw, -1]]) {
    for (let i = 0; i < nt; i++) {
      const u = (i + 0.5) / nt, x = (u * 2 - 1) * mw * 0.88, edge = Math.sqrt(1 - Math.pow(u * 2 - 1, 2));
      if (r() < 0.18) continue;                                            // a missing tooth here and there
      const len = (0.03 + 0.04 * edge * (0.6 + r() * 0.8) + ((i === 1 || i === nt - 2) ? 0.06 : 0)) * S, tooth = new THREE.Mesh(new THREE.ConeGeometry((0.012 + r() * 0.012) * S, len, 8), toothMat);
      tooth.position.set(x + (r() - 0.5) * 0.02 * S, sgn * (0.012 * S - len * 0.5), -0.01 * S * (1 - edge)); tooth.rotation.z = (sgn > 0 ? Math.PI : 0) + (r() - 0.5) * 0.4; tooth.rotation.x = (r() - 0.5) * 0.3; tooth.castShadow = true; grp.add(tooth);
    }
  }
  if (r() < 0.45) for (const sd of [-1, 1]) {
    const tusk = new THREE.Mesh(taperedTube(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(sd * 0.05, 0.18, 0.06), new THREE.Vector3(sd * 0.02, 0.32, 0.02)].map(v => v.multiplyScalar(S))), 0.045 * S, 20), toothMat);
    tusk.position.set(sd * mw * 0.8, -0.01 * S, 0.02 * S); jaw.add(tusk);
  }

  // horns
  const nh = boss ? 4 + Math.floor(r() * 3) : [0, 2, 2, 4][Math.floor(r() * 4)];
  const hornMat = new THREE.MeshPhysicalMaterial({ color: r() < 0.5 ? 0xb9a888 : 0x2a2420, roughness: 0.45, clearcoat: 0.3 });
  for (let i = 0; i < nh; i++) {
    const sd = i % 2 ? 1 : -1, row = Math.floor(i / 2), len = (0.45 + r() * 0.5 + (boss ? 0.25 : 0)) * S, curl = r() * 0.6 + 0.2;
    const base = surf(new THREE.Vector3(sd * (0.45 + row * 0.25), 0.8 - row * 0.2, 0.1).normalize());
    const pts = [new THREE.Vector3(0, -0.05, 0), new THREE.Vector3(sd * len * 0.25, len * 0.45, -len * 0.05), new THREE.Vector3(sd * len * 0.55, len * 0.8, -len * curl * 0.3), new THREE.Vector3(sd * len * (0.6 + curl * 0.3), len * (0.95 - curl * 0.4), len * curl * 0.2)];
    const horn = new THREE.Mesh(taperedTube(new THREE.CatmullRomCurve3(pts), 0.09 * S * (boss ? 1.2 : 1), 40), hornMat); horn.position.copy(base); horn.castShadow = true; body.add(horn);
  }
  mats.push(hornMat);

  // arms: shoulder -> elbow -> hand with three claws
  const arms = [];
  for (const sd of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.copy(torsoSurf(new THREE.Vector3(sd, 0.35, 0.2).normalize())).add(new THREE.Vector3(-sd * 0.18 * S, 0, 0)); body.add(sh);
    const ua = new THREE.Mesh(muscle(0.8 * S, 0.22 * S, 0.17 * S, 0.3, sd * 3), skin); ua.position.y = 0.08 * S; ua.castShadow = true; sh.add(ua);
    const el = new THREE.Group(); el.position.y = -0.68 * S; sh.add(el);
    const fa = new THREE.Mesh(muscle(0.78 * S, 0.19 * S, 0.13 * S, 0.35, sd * 5 + 1), skin); fa.position.y = 0.04 * S; fa.castShadow = true; el.add(fa);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.22 * S, 20, 14), skin); hand.position.y = -0.7 * S; hand.scale.set(1, 0.8, 1.1); el.add(hand);
    for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(taperedTube(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.12, 0.06), new THREE.Vector3(0, -0.2, 0.18)].map(v => v.multiplyScalar(S))), 0.035 * S, 12, 0.05), hornMat);
      c.position.set((k - 1) * 0.1 * S, -0.8 * S, 0.1 * S); c.castShadow = true; el.add(c); }
    arms.push({ sh, el, sd });
  }
  // legs
  const legs = [];
  for (const sd of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(sd * P.w * 0.45 * S, legLen, 0); root.add(hip);
    const leg = new THREE.Mesh(muscle(legLen * 1.05, 0.3 * S, 0.19 * S, 0.25, sd * 7 + 2), skin); leg.position.y = 0.05 * S; leg.castShadow = true; hip.add(leg);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.24 * S, 20, 12), skin); foot.scale.set(1, 0.45, 1.4); foot.position.set(0, -legLen + 0.08 * S, 0.1 * S); foot.castShadow = true; hip.add(foot);
    legs.push({ hip, sd });
  }

  root.traverse(o => { if (o.isMesh) o.frustumCulled = true; });
  const height = body.position.y + headPos.y + hh * S;
  const eyeY = body.position.y + (eyes[0] ? eyes[0].g.position.y : headPos.y);
  return { eyeY, root, body, eyes, jaw, upper, mouth, cavity, lips, mh, arms, legs, mats, height, S, boss, blinkT: 0,
    dispose() { root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); } }); mats.forEach(m => { ["map", "normalMap", "roughnessMap", "emissiveMap"].forEach(k => m[k] && m[k] !== furAlpha && m[k].dispose()); m.dispose(); }); } };
}

// pose the monster for this frame from the game's state object
export function animate(M, st, t, dt) {
  const walk = st.walking ? 1 : 0, breathe = Math.sin(t * 2.1) * 0.025;
  M.body.scale.set(1 + breathe * 0.6, 1 + breathe, 1 + breathe * 0.6);
  M.body.rotation.z = Math.sin(t * 1.3) * 0.04 + Math.sin(t * 3) * 0.03 * walk;
  M.body.rotation.x = (st.lunge || 0) * 0.35 + 0.06 * walk;
  M.root.position.y = Math.abs(Math.sin(t * 3)) * 0.06 * walk * M.S;
  for (const a of M.arms) { const sw = Math.sin(t * 3 + (a.sd > 0 ? Math.PI : 0)) * 0.35 * walk + Math.sin(t * 1.7) * 0.1;
    a.sh.rotation.x = -sw - (st.lunge || 0) * 1.3; a.sh.rotation.z = a.sd * (0.25 + (st.lunge || 0) * 0.4); a.el.rotation.x = -0.4 - (st.lunge || 0) * 0.6; }
  for (const l of M.legs) l.hip.rotation.x = Math.sin(t * 3 + (l.sd > 0 ? 0 : Math.PI)) * 0.3 * walk;
  const open = Math.max(0, Math.min(1, st.mouth || 0));
  M.jaw.rotation.x = open * 0.35; M.jaw.position.y = -open * M.mh * 1.1; M.upper.position.y = open * M.mh * 0.15;
  M.cavity.scale.y = M.mh * (0.35 + open * 1.25); M.cavity.position.y = -open * M.mh * 0.45; M.lips.scale.y = M.mh * (0.4 + open * 1.2); M.lips.position.y = M.cavity.position.y;
  M.blinkT = M.blinkT > 0 ? M.blinkT - dt : (Math.random() < dt * 0.3 ? 0.14 : 0);
  for (const e of M.eyes) e.lid.scale.y = M.blinkT > 0 ? 1 : 0.05 + open * 0.0;
  const hit = st.hitT || 0;
  for (const m of M.mats) if (m.emissive && m !== undefined && !m.emissiveMap) m.emissive.setRGB(hit * 0.5, hit * 0.45, hit * 0.4);
  // death: topple backwards and sink
  const dead = 1 - Math.max(0, st.alive == null ? 1 : st.alive);
  M.root.rotation.x = -dead * 1.2; M.root.position.y -= dead * M.height * 0.5;
}
