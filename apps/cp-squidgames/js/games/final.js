// Game 6: the Squid Game (오징어 게임). You attack: hop until you cross the waist, then run to the head.
import * as THREE from '../../three/three.module.js';
import { sandMaterial, makeGuard, Dust, youTag } from '../world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const pad = n => String(n).padStart(3, '0');
// court (metres): square body z 0..6, triangle 6..10, circle head centred at z 11.6
const SQ = 3, TRI = 10.8, HEAD = V(0, 0, 11.6), HR = 1.9, GOAL = V(0, 0, 12.9);
const inSquare = (x, z) => Math.abs(x) <= SQ && z >= 0 && z <= 6;
const inTri = (x, z) => z > 6 && z <= TRI && Math.abs(x) <= SQ * (TRI - z) / (TRI - 6);
const inCircle = (x, z) => Math.hypot(x - HEAD.x, z - HEAD.z) <= HR;
export const inside = (x, z) => inSquare(x, z) || inTri(x, z) || inCircle(x, z);
const inWaist = (x, z) => x < -SQ + 0.7 && x > -SQ - 0.5 && z > 2.4 && z < 3.6;

function courtTexture() {
  const W = 1024, H = 1024, S = W / 16;  // 16 m square, centred at (0, 6)
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,0)'; g.clearRect(0, 0, W, H);
  const P = (x, z) => [W / 2 + x * S, H / 2 - (z - 6) * S];
  g.strokeStyle = 'rgba(245,245,240,.92)'; g.lineWidth = 7; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(...P(-SQ, 3.6)); g.lineTo(...P(-SQ, 6)); g.lineTo(...P(SQ, 6)); g.lineTo(...P(SQ, 0)); g.lineTo(...P(-SQ, 0)); g.lineTo(...P(-SQ, 2.4)); g.stroke();
  g.beginPath(); g.moveTo(...P(-SQ, 6)); g.lineTo(...P(0, TRI)); g.lineTo(...P(SQ, 6)); g.stroke();
  g.beginPath(); const [cx, cy] = P(HEAD.x, HEAD.z); g.arc(cx, cy, HR * S, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 5; g.beginPath(); const [gx, gy] = P(GOAL.x, GOAL.z); g.arc(gx, gy, 0.45 * S, 0, Math.PI * 2); g.stroke();
  // waist gap markers
  g.lineWidth = 5; g.beginPath(); g.moveTo(...P(-SQ - 0.5, 2.4)); g.lineTo(...P(-SQ, 2.4)); g.moveTo(...P(-SQ - 0.5, 3.6)); g.lineTo(...P(-SQ, 3.6)); g.stroke();
  // chalk breakup
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.6})`; g.fillRect(Math.random() * W, Math.random() * H, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export async function play(E) {
  const me = E.state.num;
  if (!E.state.alive.length) {
    E.hud.show(true); E.hud.stats();
    E.panel(`<div class="card"><h2>NO ONE LEFT</h2><p>Every other player is gone. There's no one left to play the final against.</p><button class="btn big" id="ok">CONTINUE</button></div>`);
    await E.fade(0, 300);
    await new Promise(r => document.getElementById('ok').onclick = r); E.closePanel();
    return true;
  }
  const rival = E.state.alive.slice().sort((a, b) => E.strength(b) - E.strength(a))[0];
  const extra = E.state.alive.filter(n => n !== rival);
  if (extra.length) E.eliminate(extra);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 300);
  E.setScene(scene, cam);
  E.setExposure(1.05); E.setBloom(0.45, 0.75);
  scene.background = new THREE.Color('#0a0d14'); scene.fog = new THREE.FogExp2('#101520', 0.03);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), sandMaterial(26, [118, 98, 80])); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  ground.material.roughness = 0.42; ground.material.color = new THREE.Color('#9a8a7c'); scene.add(ground);   // wet dirt
  const court = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshStandardMaterial({ map: courtTexture(), transparent: true, roughness: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  court.rotation.x = -Math.PI / 2; court.position.set(0, 0.01, 6); court.receiveShadow = true; scene.add(court);
  // puddles
  for (let i = 0; i < 26; i++) { const p = new THREE.Mesh(new THREE.CircleGeometry(0.4 + Math.random() * 1.2, 24), new THREE.MeshStandardMaterial({ color: '#2a2a30', roughness: 0.04, metalness: 0.6, transparent: true, opacity: 0.4, depthWrite: false })); p.rotation.x = -Math.PI / 2; p.scale.set(1, 0.6 + Math.random() * 0.6, 1); p.position.set((Math.random() - 0.5) * 22, 0.012, (Math.random() - 0.3) * 22); scene.add(p); }
  // floodlights
  scene.add(new THREE.HemisphereLight('#3a4a6a', '#120e0c', 0.45));
  for (const [x, z] of [[-10, -6], [10, 18]]) {
    const sp = new THREE.SpotLight('#dfe8ff', 900, 60, 0.6, 0.5, 1.5); sp.position.set(x, 14, z); sp.target.position.set(0, 0, 6); sp.castShadow = true; sp.shadow.mapSize.set(2048, 2048); sp.shadow.bias = -0.0003; scene.add(sp, sp.target);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 0.3), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#e8f0ff', emissiveIntensity: 4 })); lamp.position.set(x, 14, z); lamp.lookAt(0, 0, 6); scene.add(lamp);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 14, 10), new THREE.MeshStandardMaterial({ color: '#333', metalness: 0.7, roughness: 0.5 })); pole.position.set(x, 7, z); scene.add(pole);
  }
  const guards = []; for (let i = 0; i < 6; i++) { const g = makeGuard(['circle', 'triangle', 'square'][i % 3], 990 + i); const a = i / 6 * Math.PI * 2; g.position.set(Math.cos(a) * 10, 0, 6 + Math.sin(a) * 10); g.object.lookAt(0, 0, 6); scene.add(g.object); guards.push(g); }
  // rain
  const RN = 5000, rg = new THREE.BufferGeometry(), rp = new Float32Array(RN * 6);
  for (let i = 0; i < RN; i++) { const x = (Math.random() - 0.5) * 30, y = Math.random() * 16, z = (Math.random() - 0.5) * 30 + 6; rp.set([x, y, z, x + 0.02, y - 0.35, z + 0.02], i * 6); }
  rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  const rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: '#b8c8e0', transparent: true, opacity: 0.35 })); scene.add(rain);
  const dust = new Dust(scene, '#88a');

  const A = E.person(me), D = E.person(rival);
  scene.add(A.object, D.object);
  const tag = youTag(); scene.add(tag);
  const st = E.stats();
  const a = { x: 0, z: -1.6, hop: true, out: false, bal: 1, mash: 0 }, d = { x: -1.6, z: 3, out: false };
  const sA = E.strength(me), sD = E.strength(rival);
  let t = -3, ended = false, res = null, endT = 0, splashT = 0;
  E.hud.show(true); E.hud.stats();
  E.hud.hint('<b>W A S D</b> move · hop round to the <b>waist</b> (left side gap) · mash <b>Space</b> to push');
  E.AU.music('final'); E.AU.say('begin');
  E.hud.sub(`Your opponent: <b>Player ${pad(rival)}</b> (${E.buildName(rival)}, ${E.mass(rival)} kg)`, 4);
  const camP = V(0, 6, -9);
  E.debug = () => ({ a: [a.x.toFixed(1), a.z.toFixed(1)], hop: a.hop, d: [d.x.toFixed(1), d.z.toFixed(1)], bal: a.bal.toFixed(2), res });
  await E.fade(0, 700);
  return new Promise(resolve => {
    E.update = (dt, rdt) => {
      t += dt;
      if (t < 0) E.hud.center(String(Math.ceil(-t)), '', 0.4);
      const k = E.keys;
      if (t > 0 && !ended) {
        // ---- attacker (you) ----
        let ix = (k.has('d') || k.has('ArrowRight') ? 1 : 0) - (k.has('a') || k.has('ArrowLeft') ? 1 : 0);
        let iz = (k.has('w') || k.has('ArrowUp') ? 1 : 0) - (k.has('s') || k.has('ArrowDown') ? 1 : 0);
        if (E.Q.has('auto')) { const tx = a.hop ? (a.z < 2.4 && a.x > -SQ - 0.3 ? -SQ - 0.6 : a.z < 2.8 ? -SQ - 0.6 : 0) : GOAL.x, tz = a.hop ? (a.x > -SQ - 0.3 && a.z < 2 ? -0.6 : 3) : GOAL.z; ix = -Math.sign(tx - a.x) * (Math.abs(tx - a.x) > 0.2); iz = Math.sign(tz - a.z) * (Math.abs(tz - a.z) > 0.2); if (Math.random() < 0.5) E.pressed.add(' '); }
        const l = Math.hypot(ix, iz) || 1;
        const sp = (a.hop ? 1.35 : 3.1) * st.speed;
        const nx = a.x - ix / l * sp * dt, nz = a.z + iz / l * sp * dt;
        if (a.hop) {
          // hopping: outside the lines only, except through the waist
          if (!inside(nx, nz) || inWaist(nx, nz)) { a.x = nx; a.z = nz; }
          else if (!inside(nx, a.z) || inWaist(nx, a.z)) a.x = nx; else if (!inside(a.x, nz) || inWaist(a.x, nz)) a.z = nz;
          if (inside(a.x, a.z) && a.x > -SQ + 0.1) { a.hop = false; E.AU.sfx.bell(); E.hud.center('<span style="color:#5df0a0">TWO FEET!</span>', 'You crossed the waist — run for the head', 2); }
          if (ix || iz) { splashT -= dt; if (splashT < 0) { splashT = 0.32; E.AU.sfx.step(true, 0.12); } }
        } else { a.x = nx; a.z = nz; if (ix || iz) { splashT -= dt; if (splashT < 0) { splashT = 0.22; E.AU.sfx.step(true, 0.1); } } }
        if (E.pressed.has(' ')) a.mash = Math.min(1.6, a.mash + 0.22);
        a.mash = Math.max(0, a.mash - dt * 1.4);
        // ---- defender ----
        let tx, tz;
        if (a.hop) { // guard the waist, lean toward the attacker
          tx = -SQ + 0.6; tz = Math.max(0.6, Math.min(5.4, a.z));
          if (Math.hypot(a.x - d.x, a.z - d.z) < 2.2) { tx = a.x; tz = a.z; }
        } else { const gl = Math.hypot(GOAL.x - a.x, GOAL.z - a.z) || 1; tx = a.x + (GOAL.x - a.x) / gl * 0.9; tz = a.z + (GOAL.z - a.z) / gl * 0.9; }
        const dl = Math.hypot(tx - d.x, tz - d.z);
        const dsp = (a.hop ? 2.2 : 2.9) * E.byD(0.75, 1.15);
        if (dl > 0.05) { const mx = d.x + (tx - d.x) / dl * Math.min(dl, dsp * dt), mz = d.z + (tz - d.z) / dl * Math.min(dl, dsp * dt); if (inside(mx, mz)) { d.x = mx; d.z = mz; } else if (inside(mx, d.z)) d.x = mx; else if (inside(d.x, mz)) d.z = mz; }
        // ---- contact: pushing ----
        const cx = a.x - d.x, cz = a.z - d.z, cd = Math.hypot(cx, cz);
        if (cd < 0.72 && cd > 0.001) {
          const ux = cx / cd, uz = cz / cd;
          const pA = sA * (0.55 + 0.55 * a.mash) * (a.hop ? 0.55 : 1), pD = sD * E.byD(0.7, 1.3);
          const net = (pD - pA) / (pA + pD);
          a.x += ux * net * 1.8 * dt + ux * (0.72 - cd) * 0.5; a.z += uz * net * 1.8 * dt + uz * (0.72 - cd) * 0.5;
          d.x -= ux * -net * 1.8 * dt + ux * (0.72 - cd) * 0.5; d.z -= uz * -net * 1.8 * dt + uz * (0.72 - cd) * 0.5;
          if (a.hop) a.bal -= Math.max(0, net + 0.15) * dt * 1.3;
          if (Math.random() < dt * 4) { E.AU.sfx.grunt(0); dust.puff(V((a.x + d.x) / 2, 0.1, (a.z + d.z) / 2), 3, 0.5); }
          D.setPose('push'); E.hud.meter(0.5 - net * 0.5, a.hop ? 'BALANCE ' + Math.round(a.bal * 100) + '%' : 'PUSH! (Space)');
        } else { D.setPose(a.hop ? 'idle' : 'run'); E.hud.meter(a.hop ? a.bal : null, 'BALANCE'); }
        a.bal = Math.min(1, a.bal + dt * 0.08);
        // ---- results ----
        if (!a.hop && Math.hypot(a.x - GOAL.x, a.z - GOAL.z) < 0.55) { ended = true; res = true; E.hud.center('<span style="color:#5df0a0">YOU TOUCHED THE HEAD</span>', 'You win the Squid Game', 3); }
        else if (!a.hop && !inside(a.x, a.z)) { ended = true; res = false; A.setPose('fall', { dir: -1 }); E.hud.center('<span style="color:#ff4a4a">PUSHED OUT</span>', 'You left the lines', 3); }
        else if (a.hop && a.bal <= 0) { ended = true; res = false; A.setPose('fall', { dir: -1 }); E.hud.center('<span style="color:#ff4a4a">YOU FELL</span>', 'Your other foot touched down', 3); }
        else if (!inside(d.x, d.z) && !inWaist(d.x, d.z)) { ended = true; res = true; D.setPose('fall', { dir: -1 }); E.hud.center('<span style="color:#5df0a0">DEFENDER OUT</span>', `Player ${pad(rival)} left the lines`, 3); }
        if (ended) { endT = t; E.AU.sfx.buzzer(); if (res) E.AU.sfx.win(); else E.AU.sfx.lose(); }
      }
      // ---- people ----
      if (!ended || res) A.setPose(ended ? 'cheer' : a.hop ? 'hop' : 'run');
      A.speed = 2.8; D.speed = 2.6;
      A.position.set(a.x, 0, a.z); D.position.set(d.x, 0, d.z);
      A.object.rotation.y = Math.atan2(d.x - a.x, d.z - a.z) * 0.3 + (a.hop ? 0 : 0);
      D.object.rotation.y = Math.atan2(a.x - d.x, a.z - d.z);
      if (ended && !res) D.setPose('idle'); if (ended && res) D.setPose('sad');
      A.update(dt); D.update(dt); guards.forEach(g => g.update(dt));
      tag.position.set(a.x, A.dims.h + 0.45, a.z);
      // rain
      const p = rg.attributes.position.array;
      for (let i = 0; i < RN; i++) { const o = i * 6; p[o + 1] -= dt * 14; p[o + 4] -= dt * 14; if (p[o + 4] < 0) { p[o + 1] += 16; p[o + 4] += 16; } }
      rg.attributes.position.needsUpdate = true;
      dust.update(dt, cam);
      camP.lerp(V(a.x * 0.6, 6.5, a.z - 7.5), 1 - Math.exp(-rdt * 3)); cam.position.copy(camP); cam.lookAt(a.x * 0.7, 0.5, a.z + 4);
      if (ended && t - endT > 3.5 && res !== 'done') {
        const r = res; res = 'done';
        if (r) { E.eliminate([rival]); E.AU.say('p' + pad(rival)); setTimeout(() => resolve(true), 2200); }
        else { E.AU.say('p' + pad(me)); setTimeout(() => resolve(false), 2200); }
      }
    };
  });
}
