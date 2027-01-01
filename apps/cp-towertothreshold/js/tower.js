// Tower, To, Threshold — turns the level data into the 3D tower, moves its moving parts,
// and answers the collision questions (what's under my feet, what am I walking into, what's hiding the camera).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildLevel, PHYS, SECTIONS } from './level.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------- textures: dark poured concrete, and a cracked version for the slabs that give way ----------
function concrete(seed, cracks) {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#2a2a2b'; g.fillRect(0, 0, N, N);
  const img = g.getImageData(0, 0, N, N), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 16; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  for (let k = 0; k < 140; k++) {   // blotches and pour marks
    const x = rnd() * N, y = rnd() * N, r = 6 + rnd() * 40;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const v = rnd() < 0.5 ? 0 : 255;
    gr.addColorStop(0, `rgba(${v},${v},${v},${0.03 + rnd() * 0.04})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let k = 0; k < 400; k++) { g.fillStyle = `rgba(0,0,0,${0.2 + rnd() * 0.3})`; g.fillRect(rnd() * N, rnd() * N, 1 + rnd() * 2, 1 + rnd() * 2); }   // pits
  if (cracks) {
    g.lineCap = 'round';
    for (let k = 0; k < 9; k++) {
      let x = rnd() * N, y = rnd() * N, a = rnd() * Math.PI * 2;
      g.strokeStyle = 'rgba(0,0,0,0.85)'; g.lineWidth = 1.5 + rnd() * 2.5; g.beginPath(); g.moveTo(x, y);
      for (let j = 0; j < 14; j++) { a += (rnd() - 0.5) * 1.1; x += Math.cos(a) * 14; y += Math.sin(a) * 14; g.lineTo(x, y); }
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
function textTex(text, color = '#cfcac2', w = 512, h = 128, size = 64) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.font = `200 ${size}px -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color;
  if (g.letterSpacing !== undefined) g.letterSpacing = `${size * 0.3}px`;
  g.fillText(text, w / 2, h / 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function createTower(scene) {
  const L = buildLevel();
  const group = new THREE.Group(); scene.add(group);
  const texA = concrete(11, false), texC = concrete(29, true);
  const mats = {
    static: new THREE.MeshStandardMaterial({ color: 0x8a8784, map: texA, roughness: 0.62, metalness: 0.05 }),
    crumble: new THREE.MeshStandardMaterial({ color: 0x9a7f68, map: texC, roughness: 0.85, metalness: 0 }),
    ice: new THREE.MeshPhysicalMaterial({ color: 0xa9d6ec, roughness: 0.04, metalness: 0, transmission: 0, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.82 }),
    move: new THREE.MeshStandardMaterial({ color: 0x77808a, map: texA, roughness: 0.4, metalness: 0.45 }),
    spin: new THREE.MeshStandardMaterial({ color: 0x77808a, map: texA, roughness: 0.4, metalness: 0.45 }),
  };
  const stripMats = SECTIONS.map(s => new THREE.MeshBasicMaterial({ color: new THREE.Color(s.color).multiplyScalar(1.6), toneMapped: false, fog: true }));
  const warnMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff6a2a).multiplyScalar(1.3), toneMapped: false });
  const iceStrip = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xbfeaff).multiplyScalar(1.8), toneMapped: false });

  // glowing bars along the four top edges: in the dark, this is how you read the tower
  function edgeGeo(len, dep, th = 0.035) {
    const parts = [];
    for (const [w, d, x, z] of [[len, th, 0, dep / 2], [len, th, 0, -dep / 2], [th, dep, len / 2, 0], [th, dep, -len / 2, 0]]) {
      const b = new THREE.BoxGeometry(w + th, th, d + th); b.translate(x, 0.004, z); parts.push(b);
    }
    return mergeGeometries(parts);
  }

  const P = L.pieces.map(d => {
    const kind = d.kind;
    const m = new THREE.Group();
    const mat = kind === 'blink' ? mats.static.clone() : (mats[kind] || mats.static);
    const body = new THREE.Mesh(new THREE.BoxGeometry(d.len, d.h, d.dep), mat);
    body.position.y = -d.h / 2; body.castShadow = true; body.receiveShadow = true;
    const sm = kind === 'crumble' ? warnMat : kind === 'ice' ? iceStrip : kind === 'blink' ? stripMats[d.sec].clone() : stripMats[d.sec];
    const strip = new THREE.Mesh(edgeGeo(d.len, d.dep), sm);
    m.add(body, strip);
    if (d.bounce) {   // a springy pad: rubber disc with a bright ring
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.08, 40), new THREE.MeshStandardMaterial({ color: 0x1d2a16, roughness: 0.9 }));
      pad.position.y = 0.04; pad.receiveShadow = true;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.025, 8, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x9dff5a).multiplyScalar(1.7), toneMapped: false }));
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.085;
      m.add(pad, ring);
    }
    if (kind === 'spin') {   // a hub so you can see where it turns
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(SECTIONS[d.sec].color).multiplyScalar(1.4), toneMapped: false }));
      hub.position.y = 0.03; m.add(hub);
    }
    m.position.set(d.x, d.top, d.z); m.rotation.y = d.yaw;
    group.add(m);
    return {
      d, m, body, strip, x: d.x, y: d.top, z: d.z, yaw: d.yaw, theta: d.theta,
      dx: 0, dy: 0, dz: 0, dyaw: 0, solid: true, alpha: 1,
      cr: 0, crState: 'ok', fallY: 0, fallV: 0, shake: 0,
    };
  });

  // the column everything spirals round
  const coreH = L.top + 7;
  const coreTex = concrete(53, false); coreTex.repeat.set(10, coreH / 6);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(PHYS.coreR, PHYS.coreR, coreH, 64, 1), new THREE.MeshStandardMaterial({ color: 0x5c5a58, map: coreTex, roughness: 0.75 }));
  core.position.y = coreH / 2; core.receiveShadow = true; core.castShadow = false; group.add(core);
  // faint seams round the column every 2 m, and a glowing band where each section begins
  for (let yy = 2; yy < coreH; yy += 2) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(PHYS.coreR + 0.005, 0.012, 4, 96), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 1 }));
    ring.rotation.x = Math.PI / 2; ring.position.y = yy; group.add(ring);
  }
  SECTIONS.forEach((s, i) => {
    const y0 = i === 0 ? 0.6 : SECTIONS[i - 1].top + 1.2;
    const band = new THREE.Mesh(new THREE.TorusGeometry(PHYS.coreR + 0.01, 0.03, 6, 128), new THREE.MeshBasicMaterial({ color: new THREE.Color(s.color).multiplyScalar(1.5), toneMapped: false }));
    band.rotation.x = Math.PI / 2; band.position.y = y0; group.add(band);
  });
  // height marks painted on the column every 10 m, facing the path
  const marks = [];
  for (let h = 10; h < L.top; h += 10) {
    const p = P.find(q => q.d.top >= h); if (!p) break;
    const th = p.d.theta - 0.25;
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.4), new THREE.MeshBasicMaterial({ map: textTex(`${h} M`, '#bdb7ae'), transparent: true, depthWrite: false, opacity: 0.75 }));
    pl.position.set(Math.cos(th) * (PHYS.coreR + 0.02), h + 0.6, Math.sin(th) * (PHYS.coreR + 0.02));
    pl.lookAt(Math.cos(th) * 10, h + 0.6, Math.sin(th) * 10);
    group.add(pl); marks.push(pl);
  }
  // section names on the column where each section starts
  SECTIONS.forEach((s, i) => {
    const y0 = i === 0 ? 0 : SECTIONS[i - 1].top;
    const p = P.find(q => q.d.top >= y0 + 1.5) || P[0];
    const th = p.d.theta + 0.1;
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.8), new THREE.MeshBasicMaterial({ map: textTex(s.name, '#' + new THREE.Color(s.color).getHexString(), 1024, 160, 110), transparent: true, depthWrite: false, toneMapped: false }));
    pl.position.set(Math.cos(th) * (PHYS.coreR + 0.03), y0 + 2.6, Math.sin(th) * (PHYS.coreR + 0.03));
    pl.lookAt(Math.cos(th) * 10, y0 + 2.6, Math.sin(th) * 10);
    group.add(pl);
  });

  // sweepers: a post with an arm that swings round low over the slab — jump it or get thrown off
  const S = L.sweepers.map(sw => {
    const g = new THREE.Group(); g.position.set(sw.x, sw.y, sw.z);
    const metal = new THREE.MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.35, metalness: 0.8 });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.75, 20), metal); post.position.y = 0.375; post.castShadow = true;
    const armG = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.BoxGeometry(sw.arm, 0.22, 0.16), metal); bar.position.set(sw.arm / 2, 0.45, 0); bar.castShadow = true;
    const glow = new THREE.Mesh(new THREE.BoxGeometry(sw.arm, 0.03, 0.17), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3a2a).multiplyScalar(1.6), toneMapped: false }));
    glow.position.set(sw.arm / 2, 0.45, 0);
    armG.add(bar, glow); g.add(post, armG); group.add(g);
    return { ...sw, g, armG, ang: sw.phase, cool: 0 };
  });

  // checkpoints: a ring on the slab and a soft column of light; it turns the section's colour once reached
  const CP = L.checkpoints.map((c, i) => {
    const g = new THREE.Group(); g.position.set(c.x, c.y, c.z);
    const col = new THREE.Color(SECTIONS[i].color);
    const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x777777), toneMapped: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.035, 8, 64), ringMat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.03;
    const beamMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { col: { value: new THREE.Color(0x555555) }, t: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 col; uniform float t; varying vec2 vUv; void main(){ float a = pow(1.0 - vUv.y, 2.2) * (0.55 + 0.1 * sin(t * 2.0 + vUv.y * 9.0)); gl_FragColor = vec4(col * a, a); }',
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.75, 7, 48, 1, true), beamMat); beam.position.y = 3.5;
    const label = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshBasicMaterial({ map: textTex(`CHECKPOINT ${i + 1}`, '#d8d2c8', 1024, 160, 80), transparent: true, depthWrite: false, opacity: 0.8 }));
    label.position.y = 2.3; g.add(ring, beam, label); group.add(g);
    return { ...c, g, ring, ringMat, beamMat, label, col, on: false };
  });
  function setCheckpoint(n) {
    CP.forEach((c, i) => {
      c.on = i < n;
      c.ringMat.color.copy(c.on ? c.col.clone().multiplyScalar(1.8) : new THREE.Color(0x777777));
      c.beamMat.uniforms.col.value.copy(c.on ? c.col : new THREE.Color(0x555555));
    });
  }

  // the threshold: a doorway full of white light at the very top
  const D = L.door;
  const fin = P[P.length - 1];
  const tan = new THREE.Vector3(-Math.sin(D.theta), 0, Math.cos(D.theta));
  const doorPos = new THREE.Vector3(D.x, D.y, D.z).addScaledVector(tan, fin.d.len / 2 - 0.5);
  const door = new THREE.Group(); door.position.copy(doorPos);
  door.rotation.y = Math.atan2(tan.x, tan.z);   // its local +z points along the path, away from you
  {
    const frameM = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4, metalness: 0.3 });
    const w = D.w, h = D.h, t = 0.22;
    for (const [sx, sy, px, py] of [[t, h + t, -w / 2 - t / 2, (h + t) / 2], [t, h + t, w / 2 + t / 2, (h + t) / 2], [w + 2 * t, t, 0, h + t / 2]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, 0.4), frameM); b.position.set(px, py, 0); b.castShadow = true; door.add(b);
    }
    const light = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff6e8).multiplyScalar(2.2), toneMapped: false, side: THREE.DoubleSide }));
    light.position.y = h / 2; door.add(light);
    const spill = new THREE.PointLight(0xfff0dc, 18, 12, 1.6); spill.position.set(0, h * 0.55, -0.8); door.add(spill);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.5), new THREE.MeshBasicMaterial({ map: textTex('THRESHOLD', '#f2ede4', 1024, 160, 90), transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    sign.position.set(0, h + 0.75, 0); sign.rotation.y = Math.PI; door.add(sign);
  }
  group.add(door);

  // ---------- moving parts ----------
  const blinkPeriod = sp => 3.6 / sp;
  function update(t, dt, onEvent) {
    for (const p of P) {
      const d = p.d, ox = p.x, oy = p.y, oz = p.z, oyaw = p.yaw;
      if (d.kind === 'move' && d.axis === 't') {
        p.theta = d.theta + d.amp * Math.sin(t * d.speed + d.phase);
        p.x = Math.cos(p.theta) * d.r0; p.z = Math.sin(p.theta) * d.r0; p.yaw = -p.theta - Math.PI / 2;
      } else if (d.kind === 'move' && d.axis === 'y') {
        p.y = d.top + d.amp * (0.5 - 0.5 * Math.cos(t * d.speed + d.phase));
      } else if (d.kind === 'spin') {
        p.yaw = d.yaw + t * d.speed;
      } else if (d.kind === 'blink') {
        const T = blinkPeriod(d.speed), ph = ((t / T + d.phase) % 1 + 1) % 1;
        // on for 70% of the cycle (neighbours are half a cycle apart, so both are there for a moment); flickers for the last half second before it goes
        const onFor = 0.7, warn = 0.5 / T;
        const wasSolid = p.solid;
        p.solid = ph < onFor;
        const flick = ph > onFor - warn && ph < onFor ? (Math.sin(t * 40) > 0 ? 1 : 0.25) : 1;
        const a = p.solid ? flick : ph < onFor + 0.05 ? 0.15 : 0.06;
        p.alpha = a;
        p.body.material.transparent = true; p.body.material.opacity = 0.15 + 0.85 * (p.solid ? 1 : 0) * (flick > 0.5 ? 1 : 0.55);
        p.strip.material.color.setRGB(...new THREE.Color(SECTIONS[d.sec].color).multiplyScalar(1.6 * a).toArray());
        p.body.castShadow = p.solid;
        if (wasSolid && !p.solid) onEvent && onEvent('blinkOff', p);
      } else if (d.kind === 'crumble') {
        if (p.crState === 'shake') {
          p.cr += dt; p.shake = p.cr;
          if (p.cr > 0.6) { p.crState = 'fall'; p.cr = 0; p.fallV = 0; p.solid = false; onEvent && onEvent('crumble', p); }
        } else if (p.crState === 'fall') {
          p.cr += dt; p.fallV += 14 * dt; p.fallY += p.fallV * dt;
          if (p.cr > 3.2) { p.crState = 'back'; p.cr = 0; p.fallY = 0; }
        } else if (p.crState === 'back') {
          p.cr += dt;
          if (p.cr > 0.5) { p.crState = 'ok'; p.solid = true; p.cr = 0; }
        }
      }
      p.dx = p.x - ox; p.dy = p.y - oy; p.dz = p.z - oz; p.dyaw = p.yaw - oyaw;
      // draw
      let jx = 0, jz = 0;
      if (p.crState === 'shake') { const k = 0.02 + p.cr * 0.06; jx = (Math.random() - 0.5) * k; jz = (Math.random() - 0.5) * k; }
      p.m.position.set(p.x + jx, p.y - p.fallY, p.z + jz); p.m.rotation.y = p.yaw;
      if (p.crState === 'fall') { p.m.rotation.x = p.cr * 0.6; p.m.rotation.z = p.cr * 0.35; }
      else if (p.crState === 'back') { p.m.rotation.x = p.m.rotation.z = 0; p.m.scale.setScalar(Math.max(0.01, p.cr / 0.5)); }
      else if (p.m.scale.x !== 1) { p.m.scale.setScalar(1); p.m.rotation.x = p.m.rotation.z = 0; }
      p.m.visible = !(p.crState === 'fall' && p.cr > 2.4);
    }
    for (const s of S) {
      s.ang += s.speed * dt; s.armG.rotation.y = s.ang; s.cool = Math.max(0, s.cool - dt);
    }
    for (const c of CP) c.beamMat.uniforms.t.value = t;
  }
  function touch(p) { if (p && p.d.kind === 'crumble' && p.crState === 'ok') { p.crState = 'shake'; p.cr = 0; return true; } return false; }

  // ---------- collision ----------
  // position relative to a slab, in the slab's own axes (x along its length, z across)
  const toLocal = (p, x, z) => { const dx = x - p.x, dz = z - p.z, c = Math.cos(p.yaw), s = Math.sin(p.yaw); return [dx * c - dz * s, dx * s + dz * c]; };
  const toWorld = (p, lx, lz) => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw); return [p.x + lx * c + lz * s, p.z - lx * s + lz * c]; };
  const near = (p, x, z, r) => Math.abs(x - p.x) < (p.d.len + p.d.dep) * 0.5 + r + 0.2 && Math.abs(z - p.z) < (p.d.len + p.d.dep) * 0.5 + r + 0.2;

  // the highest surface under a circle of radius r, no higher than y + up (or the floor at 0)
  function ground(x, y, z, r = PHYS.footR, up = PHYS.stepUp) {
    let best = 0, piece = null;
    for (const p of P) {
      if (!p.solid || p.y > y + up || p.y < best || !near(p, x, z, r)) continue;
      const [lx, lz] = toLocal(p, x, z);
      const ex = Math.max(0, Math.abs(lx) - p.d.len / 2), ez = Math.max(0, Math.abs(lz) - p.d.dep / 2);
      if (ex * ex + ez * ez <= r * r) { best = p.y; piece = p; }
    }
    return { y: best, piece };
  }
  // push a standing body (feet y, height h) out of slabs, the column and posts; returns true if it hit something
  function push(pos, r = PHYS.bodyR, h = PHYS.height) {
    let hit = false;
    for (const p of P) {
      if (!p.solid || !near(p, pos.x, pos.z, r)) continue;
      const top = p.y, bot = p.y - p.d.h;
      if (top <= pos.y + PHYS.stepUp || bot >= pos.y + h) continue;
      const [lx, lz] = toLocal(p, pos.x, pos.z);
      const hx = p.d.len / 2, hz = p.d.dep / 2;
      const cx = clamp(lx, -hx, hx), cz = clamp(lz, -hz, hz);
      let nx = lx - cx, nz = lz - cz, dd = Math.hypot(nx, nz);
      if (dd >= r) continue;
      if (dd < 1e-5) {   // centre inside: leave by the nearest side
        const ox = hx - Math.abs(lx), oz = hz - Math.abs(lz);
        if (ox < oz) { nx = Math.sign(lx) || 1; nz = 0; dd = -ox; } else { nz = Math.sign(lz) || 1; nx = 0; dd = -oz; }
      } else { nx /= dd; nz /= dd; }
      const [wx, wz] = toWorld(p, cx + nx * r, cz + nz * r);
      if (dd < 0) { const [ax, az] = toWorld(p, lx + nx * (r - dd), lz + nz * (r - dd)); pos.x = ax; pos.z = az; }
      else { pos.x = wx; pos.z = wz; }
      hit = true;
    }
    // the column
    const rr = Math.hypot(pos.x, pos.z), min = PHYS.coreR + r;
    if (rr < min && pos.y < coreH) { const k = min / Math.max(rr, 1e-4); pos.x *= k; pos.z *= k; hit = true; }
    for (const s of S) {   // sweeper posts
      const dx = pos.x - s.x, dz = pos.z - s.z, dd = Math.hypot(dx, dz), m = r + 0.16;
      if (dd < m && pos.y < s.y + 0.75 && pos.y + h > s.y) { pos.x = s.x + dx / dd * m; pos.z = s.z + dz / dd * m; hit = true; }
    }
    // door frame posts
    return hit;
  }
  // a slab bottom just above your head?
  function ceiling(x, headY, z, r = 0.2) {
    for (const p of P) {
      if (!p.solid || !near(p, x, z, r)) continue;
      const bot = p.y - p.d.h;
      if (headY < bot || headY > bot + 0.4) continue;
      const [lx, lz] = toLocal(p, x, z);
      if (Math.abs(lx) < p.d.len / 2 + r && Math.abs(lz) < p.d.dep / 2 + r) return bot;
    }
    return null;
  }
  // sweeper arms: returns a knock-back velocity if an arm is hitting you
  function sweepHit(pos, h = PHYS.height) {
    for (const s of S) {
      if (s.cool > 0 || pos.y > s.y + 0.6 || pos.y + h < s.y + 0.3) continue;
      const dx = pos.x - s.x, dz = pos.z - s.z, dist = Math.hypot(dx, dz);
      if (dist > s.arm + PHYS.bodyR || dist < 0.1) continue;
      // three.js rotation.y: local +x → (cos a, -sin a)
      const ax = Math.cos(s.ang), az = -Math.sin(s.ang);
      const along = dx * ax + dz * az, across = -dx * az + dz * ax;
      if (along < 0 || Math.abs(across) > PHYS.bodyR + 0.08) continue;
      // which way the arm is moving at that point
      const sg = Math.sign(s.speed);
      const vx = sg * az, vz = sg * -ax;   // d/da of (cos a, -sin a) = (-sin a, -cos a) = (az, -ax)
      const k = Math.abs(s.speed) * dist + 3.2;
      s.cool = 0.5;
      return { vx: vx * k + dx / dist * 1.5, vz: vz * k + dz / dist * 1.5, vy: 3.6 };
    }
    return null;
  }
  // camera: how far along from → to before something solid is in the way
  function rayHit(from, to) {
    let best = 1;
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    // the column (infinite cylinder up to its top)
    {
      const a = dx * dx + dz * dz, b = 2 * (from.x * dx + from.z * dz), c = from.x * from.x + from.z * from.z - (PHYS.coreR + 0.25) ** 2;
      const disc = b * b - 4 * a * c;
      if (a > 1e-6 && disc > 0) { const t = (-b - Math.sqrt(disc)) / (2 * a); if (t > 0 && t < best && from.y + dy * t < coreH) best = t; }
    }
    for (const p of P) {
      if (!p.solid) continue;
      const mx = (from.x + to.x) / 2, mz = (from.z + to.z) / 2, span = Math.hypot(dx, dz) / 2 + p.d.len;
      if (Math.abs(p.x - mx) > span || Math.abs(p.z - mz) > span) continue;
      const [lx0, lz0] = toLocal(p, from.x, from.z), [lx1, lz1] = toLocal(p, to.x, to.z);
      const o = [lx0, from.y - (p.y - p.d.h / 2), lz0], dv = [lx1 - lx0, dy, lz1 - lz0], hs = [p.d.len / 2 + 0.12, p.d.h / 2 + 0.12, p.d.dep / 2 + 0.12];
      let t0 = 0, t1 = best;
      for (let i = 0; i < 3 && t0 <= t1; i++) {
        if (Math.abs(dv[i]) < 1e-8) { if (Math.abs(o[i]) > hs[i]) t0 = 2; continue; }
        let a = (-hs[i] - o[i]) / dv[i], b = (hs[i] - o[i]) / dv[i]; if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      }
      if (t0 <= t1 && t0 > 0.02 && t0 < best) best = t0;
    }
    return best;
  }
  // did you walk through the door?
  const doorInv = new THREE.Matrix4();
  function inDoor(pos) {
    door.updateMatrixWorld(); doorInv.copy(door.matrixWorld).invert();
    const l = pos.clone().applyMatrix4(doorInv);
    return Math.abs(l.x) < D.w / 2 && l.z > -0.15 && l.z < 0.6 && l.y > -0.5 && l.y < 1;
  }
  // door posts are solid too
  function pushDoor(pos, r = PHYS.bodyR) {
    door.updateMatrixWorld(); doorInv.copy(door.matrixWorld).invert();
    const l = pos.clone().applyMatrix4(doorInv);
    if (l.y > D.h + 0.3 || l.y < -1 || Math.abs(l.z) > 0.2 + r) return;
    for (const sx of [-1, 1]) {
      const cx = sx * (D.w / 2 + 0.11), ex = l.x - cx;
      if (Math.abs(ex) < 0.11 + r) { l.x = cx + Math.sign(ex || -sx) * (0.11 + r); }
    }
    const w = l.applyMatrix4(door.matrixWorld); pos.x = w.x; pos.z = w.z;
  }

  const start = (() => {   // stand on the floor just in front of the first slab
    const f = P[0];
    const th = f.d.theta - (f.d.len / 2 + 1.6) / f.d.r0;
    return { x: Math.cos(th) * f.d.r0, y: 0, z: Math.sin(th) * f.d.r0, yaw: Math.atan2(-Math.sin(th), Math.cos(th)) };
  })();
  // facing along the path from a checkpoint
  const spawnAt = n => {
    if (n <= 0) return start;
    const c = CP[n - 1], p = P[c.piece];
    return { x: c.x, y: c.y, z: c.z, yaw: Math.atan2(-Math.sin(p.d.theta), Math.cos(p.d.theta)) };
  };

  return { L, P, S, CP, toLocal, toWorld, door, doorPos, group, update, touch, ground, push, pushDoor, ceiling, sweepHit, rayHit, inDoor, setCheckpoint, spawnAt, start, coreH, top: L.top };
}
