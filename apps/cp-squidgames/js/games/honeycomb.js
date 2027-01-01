// Game 2: Honeycomb (달고나). Carve a shape out of a dalgona candy with a needle.
import * as THREE from '../../three/three.module.js';
import { sandMaterial, concreteMaterial, makeGuard } from '../world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const R = 0.06;            // candy radius (m)
const TEX = 1024, PX = TEX / (2 * R * 1.1); // texture pixels per metre (candy fills 1/1.1 of the texture)
const pad = n => String(n).padStart(3, '0');

/** outline of a shape as points in metres around the centre */
function outline(shape) {
  const pts = [], add = (x, y) => pts.push([x, y]);
  const S = 0.028;
  const poly = (vs, n = 40) => { for (let i = 0; i < vs.length; i++) { const a = vs[i], b = vs[(i + 1) % vs.length]; for (let k = 0; k < n; k++) add(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n); } };
  if (shape === 'circle') { for (let i = 0; i < 220; i++) { const a = i / 220 * Math.PI * 2; add(Math.cos(a) * S, Math.sin(a) * S); } }
  else if (shape === 'triangle') poly([0, 1, 2].map(i => [Math.sin(i * 2.0944) * S * 1.15, Math.cos(i * 2.0944) * S * 1.15 - S * 0.12]), 80);
  else if (shape === 'star') { const vs = []; for (let i = 0; i < 10; i++) { const r = i % 2 ? S * 0.48 : S * 1.12, a = i / 10 * Math.PI * 2; vs.push([Math.sin(a) * r, Math.cos(a) * r]); } poly(vs, 26); }
  else { // umbrella: canopy with 4 scallops, handle with a hook
    const cs = S * 1.1, top = S * 0.15;
    for (let i = 0; i <= 80; i++) { const a = Math.PI - i / 80 * Math.PI; add(Math.cos(a) * cs, top + Math.sin(a) * cs * 0.85); }
    for (let s = 0; s < 4; s++) { const x0 = cs - s * cs / 2, x1 = x0 - cs / 2; for (let i = 0; i <= 18; i++) { const a = i / 18 * Math.PI; add((x0 + x1) / 2 + Math.cos(a) * cs / 4, top - Math.sin(a) * cs * 0.16); } }
    // handle (down from centre, hook to the left) drawn as an out-and-back stroke
    const hw = S * 0.08, hx = 0;
    const path = []; for (let i = 0; i <= 30; i++) path.push([hx, top - S * 0.16 - i / 30 * S * 0.95]);
    for (let i = 0; i <= 20; i++) { const a = i / 20 * Math.PI; path.push([hx - S * 0.18 + Math.cos(a) * S * 0.18, top - S * 1.11 - Math.sin(a) * S * 0.18]); }
    path.forEach(p => add(p[0] + hw, p[1])); path.reverse().forEach(p => add(p[0] - hw, p[1]));
    return pts;
  }
  return pts;
}

function candyCanvas(shape, pts) {
  const c = document.createElement('canvas'); c.width = c.height = TEX; const g = c.getContext('2d');
  const C = TEX / 2, r = R * PX;
  // caramel: darker at the rim, bubbles everywhere
  const gr = g.createRadialGradient(C, C, r * 0.1, C, C, r);
  gr.addColorStop(0, '#c99047'); gr.addColorStop(0.7, '#b9792f'); gr.addColorStop(0.92, '#97561c'); gr.addColorStop(1, '#6a3510');
  g.fillStyle = '#00000000'; g.fillRect(0, 0, TEX, TEX);
  g.fillStyle = gr; g.beginPath(); g.arc(C, C, r, 0, Math.PI * 2); g.fill();
  for (let i = 0; i < 3500; i++) {
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r * 0.97, x = C + Math.cos(a) * d, y = C + Math.sin(a) * d, s = Math.random() * Math.random() * 7 + 0.6;
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,220,150' : '120,60,10'},${0.12 + Math.random() * 0.25})`;
    g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.fill();
  }
  // the pressed shape
  g.strokeStyle = 'rgba(95,45,8,.75)'; g.lineWidth = 5; g.lineJoin = 'round'; g.beginPath();
  pts.forEach(([x, y], i) => { const px = C + x * PX, py = C - y * PX; i ? g.lineTo(px, py) : g.moveTo(px, py); });
  if (shape !== 'umbrella') g.closePath(); g.stroke();
  g.strokeStyle = 'rgba(255,215,140,.35)'; g.lineWidth = 2; g.stroke();
  return c;
}

export async function play(E) {
  const shape = E.state.shape || 'circle';
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.02, 200);
  E.setScene(scene, cam); E.setAO(true, 0.012);
  E.setExposure(1.0); E.setBloom(0.15, 0.95);
  // the playground: pastel painted floor, giant slide shapes far behind, other players crouched over their tins
  scene.background = new THREE.Color('#f0cfd9'); scene.fog = new THREE.Fog('#f0cfd9', 8, 40);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), sandMaterial(40, [214, 186, 150])); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const pastel = ['#f7a9c4', '#9fd3f0', '#ffe08a', '#a8e0b6', '#d5b4f0'];
  for (let i = 0; i < 18; i++) {
    const m = new THREE.Mesh(i % 3 === 0 ? new THREE.CylinderGeometry(1.2, 1.2, 3 + Math.random() * 4, 24) : i % 3 === 1 ? new THREE.BoxGeometry(3, 2 + Math.random() * 5, 3) : new THREE.ConeGeometry(1.8, 4, 4), new THREE.MeshStandardMaterial({ color: pastel[i % 5], roughness: 0.6 }));
    const a = i / 18 * Math.PI * 2; m.position.set(Math.cos(a) * 22, 1.5, Math.sin(a) * 22 - 4); m.castShadow = true; scene.add(m);
  }
  const sun = new THREE.DirectionalLight('#fff4e6', 2.2); sun.position.set(3, 8, 4); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera; sc.left = -6; sc.right = 6; sc.top = 6; sc.bottom = -6; sc.near = 0.5; sc.far = 30; sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.01; scene.add(sun);
  scene.add(new THREE.HemisphereLight('#fff0f4', '#a08060', 1.0));
  const close = new THREE.SpotLight('#fff6e8', 2.2, 3, 0.5, 0.7, 1); close.position.set(0.25, 0.9, 0.35); close.target.position.set(0, 0, 0); close.castShadow = true; close.shadow.mapSize.set(2048, 2048); close.shadow.bias = -0.00005; close.shadow.camera.near = 0.1; scene.add(close, close.target);
  // others around (the player is the camera)
  const others = [];
  const nums = E.state.alive.slice(0, 24);
  nums.forEach((n, i) => {
    const p = E.person(n); const a = i / nums.length * Math.PI * 2 + 0.3, d = 2.4 + (i % 3) * 1.6;
    p.position.set(Math.cos(a) * d, 0, Math.sin(a) * d - 1.6); p.object.rotation.y = Math.random() * 6.28; p.setPose('crouch'); scene.add(p.object); others.push({ p, n, fail: false });
  });
  const guards = []; for (let i = 0; i < 3; i++) { const g = makeGuard(['square', 'circle', 'triangle'][i], 950 + i); g.position.set(-3 + i * 3, 0, -6); scene.add(g.object); guards.push(g); }
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), sandMaterial(1.5, [150, 128, 104])); patch.rotation.x = -Math.PI / 2; patch.position.y = 0.0005; patch.receiveShadow = true; scene.add(patch);
  // tin + candy
  const tin = new THREE.Group(); scene.add(tin);
  const metal = new THREE.MeshPhysicalMaterial({ color: '#a7abb0', metalness: 1, roughness: 0.38, clearcoat: 0.2 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.004, 64), metal); base.position.y = 0.002; base.receiveShadow = true; tin.add(base);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.004, 10, 64), metal); rim.rotation.x = Math.PI / 2; rim.position.y = 0.01; tin.add(rim);
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.018, 64, 1, true), metal); wall.position.y = 0.009; tin.add(wall);
  const pts = outline(shape);
  const cc = candyCanvas(shape, pts), ctex = new THREE.CanvasTexture(cc); ctex.colorSpace = THREE.SRGBColorSpace; ctex.anisotropy = 8;
  const g2 = cc.getContext('2d');
  const candyMat = new THREE.MeshPhysicalMaterial({ map: ctex, transparent: true, alphaTest: 0.5, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.25, sheen: 0.3, sheenColor: new THREE.Color('#ffcf80') });
  const candy = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.98, 0.004, 96), [new THREE.MeshPhysicalMaterial({ color: '#8a4a12', roughness: 0.4 }), candyMat, candyMat]);
  // map the cap UVs so the texture lies flat
  candy.position.y = 0.0065; candy.castShadow = true; candy.receiveShadow = true; tin.add(candy);
  {
    const uv = candy.geometry.attributes.uv, p = candy.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i)) > 0.0019) uv.setXY(i, 0.5 + p.getX(i) / (2 * R * 1.1), 0.5 - p.getZ(i) / (2 * R * 1.1));
  }
  // needle
  const needle = new THREE.Group(); scene.add(needle);
  const steel = new THREE.MeshPhysicalMaterial({ color: '#e6e8ea', metalness: 1, roughness: 0.15 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0007, 0.00005, 0.075, 12), steel); shaft.position.y = 0.0375; needle.add(shaft);
  const eye = new THREE.Mesh(new THREE.TorusGeometry(0.0012, 0.0003, 6, 12), steel); eye.position.y = 0.075; needle.add(eye);
  needle.rotation.set(0.35, 0, -0.25);
  const nsh = new THREE.Mesh(new THREE.SphereGeometry(0.001, 8, 6), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.25 })); scene.add(nsh);

  cam.position.set(0, 0.24, 0.13); cam.lookAt(0, 0, -0.005);
  // ---- state ----
  const N = pts.length, carved = new Float32Array(N);
  const tol = E.byD(0.0075, 0.0032), vmax = E.byD(0.18, 0.07);
  let stress = 0, licks = Math.round(E.byD(6, 2)), lickT = 0, timeLeft = Math.round(E.byD(300, 160)), ended = false, broke = false, won = false, last = null, scratchT = 0;
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.0085);
  E.hud.show(true); E.hud.stats();
  E.hud.hint('Hold the <b>mouse button</b> and trace the line slowly · hold <b>L</b> to lick (' + licks + ' left)');
  E.AU.music('tension');
  E.AU.say('begin');
  E.hud.center(`YOUR SHAPE: ${{ circle: '○', triangle: '△', star: '☆', umbrella: '☂' }[shape]}`, shape.toUpperCase(), 2.5);
  // NPC outcomes, revealed over time
  const failP = { circle: 0.1, triangle: 0.18, star: 0.3, umbrella: 0.45 };
  const fates = E.state.alive.map(n => ({ n, fail: Math.random() < failP[['circle', 'triangle', 'star', 'umbrella'][n % 4]], at: 8 + Math.random() * 130 }));
  E.AU.preload(fates.filter(f => f.fail).map(f => `voice/p/p${pad(f.n)}.mp3`));
  const drawGroove = (i, a) => { const [x, y] = pts[i]; g2.fillStyle = `rgba(70,30,5,${a})`; g2.beginPath(); g2.arc(TEX / 2 + x * PX, TEX / 2 - y * PX, 3.2, 0, Math.PI * 2); g2.fill(); };
  const crack = (x, y, len, w = 2) => {
    g2.strokeStyle = 'rgba(40,15,0,.85)'; g2.lineWidth = w; g2.beginPath(); let px = TEX / 2 + x * PX, py = TEX / 2 - y * PX; g2.moveTo(px, py);
    let a = Math.random() * Math.PI * 2; for (let i = 0; i < 6; i++) { a += (Math.random() - 0.5) * 1.2; px += Math.cos(a) * len / 6; py += Math.sin(a) * len / 6; g2.lineTo(px, py); } g2.stroke();
    ctex.needsUpdate = true;
  };
  let sayN = 0, autoI = 0;
  E.debug = () => ({ stress: +stress.toFixed(2), prog: carved.reduce((a, b) => a + (b >= 1 ? 1 : 0), 0) / N, timeLeft, ended, won, broke });
  return new Promise(async resolve => {
    let t = 0;
    E.update = (dt, rdt) => {
      t += dt;
      if (!ended) timeLeft -= dt;
      E.hud.timer(timeLeft);
      if (E.Q.has('auto') && !ended) { // test bot: trace the outline slowly
        autoI = (autoI + rdt * 40) % N; const [ax, ay] = pts[Math.floor(autoI)]; const v = new THREE.Vector3(ax, 0.0085, -ay).project(cam);
        E.mouse.nx = v.x; E.mouse.ny = v.y; E.mouse.down = true;
      }
      // needle follows the mouse over the candy
      ray.setFromCamera(new THREE.Vector2(E.mouse.nx, E.mouse.ny), cam);
      const hit = new THREE.Vector3(); ray.ray.intersectPlane(plane, hit);
      const press = E.mouse.down && !ended;
      if (hit) {
        hit.x = Math.max(-0.09, Math.min(0.09, hit.x)); hit.z = Math.max(-0.09, Math.min(0.09, hit.z));
        needle.position.set(hit.x, press ? 0.0065 : 0.012, hit.z);
        nsh.position.set(hit.x + 0.004, 0.0088, hit.z + 0.002);
      }
      if (E.keys.has('l') && licks > 0 && lickT <= 0 && !ended) { licks--; lickT = 6; E.AU.sfx.pop(); E.hud.sub('You lick the back of the candy. It softens for a few seconds.', 2.5); E.hud.hint(`Hold the <b>mouse button</b> and trace the line slowly · hold <b>L</b> to lick (${licks} left)`); }
      lickT -= dt;
      const soft = lickT > 0 ? 0.45 : 1;
      if (press && hit) {
        let x = hit.x, y = -hit.z;
        const onCandy = Math.hypot(x, y) < R;
        if (last && onCandy) {
          const mv = Math.hypot(x - last[0], y - last[1]);
          const speed = mv / Math.max(1e-3, rdt);
          // nearest point on the outline
          let best = 1e9, bi = 0; for (let i = 0; i < N; i++) { const d = (pts[i][0] - x) ** 2 + (pts[i][1] - y) ** 2; if (d < best) { best = d; bi = i; } }
          let d = Math.sqrt(best);
          // the needle settles into the pressed groove when you're close (a lot on easy, a little on hard)
          if (d < tol * 3) { const pull = E.byD(0.85, 0.35); x += (pts[bi][0] - x) * pull; y += (pts[bi][1] - y) * pull; d *= 1 - pull; }
          if (mv > 0.00005) {
            scratchT -= rdt; if (scratchT < 0) { scratchT = 0.05; E.AU.sfx.scratch(0.03 + Math.min(0.06, speed * 0.5)); }
            if (d < tol) {
              for (let i = 0; i < N; i++) { const dd = Math.hypot(pts[i][0] - x, pts[i][1] - y); if (dd < tol * 1.2 && carved[i] < 1) { carved[i] = Math.min(1, carved[i] + Math.min(1, mv / 0.0012) * E.byD(0.7, 0.3)); drawGroove(i, 0.15 + carved[i] * 0.35); } }
              ctex.needsUpdate = true;
            } else {
              stress += (d - tol) * E.byD(10, 45) * Math.min(1, mv / 0.001) * soft;       // carving off the line
            }
            if (speed > vmax) stress += (speed - vmax) * 3 * rdt * soft;      // going too fast
          }
          if (stress > 0.6 && Math.random() < rdt * stress * 2) { crack(x, y, 20 + stress * 40); E.AU.sfx.crack(); }
        }
        last = onCandy ? [x, y] : null;
      } else last = null;
      stress = Math.max(0, stress - dt * E.byD(0.3, 0.1));
      const prog = carved.reduce((a, b) => a + (b >= 1 ? 1 : 0), 0) / N;
      E.hud.meter(stress, stress > 0.6 ? 'CAREFUL!' : stress > 0.3 ? 'CRACKING' : `CARVED ${Math.round(prog * 100)}%`);
      if (!ended && stress >= 1) {
        ended = true; broke = true;
        // crack straight through the shape
        for (let i = 0; i < 4; i++) crack((Math.random() - 0.5) * 0.03, (Math.random() - 0.5) * 0.03, 220, 4);
        E.AU.sfx.crack(); setTimeout(() => E.AU.sfx.snap(), 120);
        candy.rotation.z = 0.04; candy.position.y = 0.007;
        E.flash('#000', 0.3);
        E.hud.center('<span style="color:#ff4a4a">CRACKED</span>', 'The shape broke', 3);
        setTimeout(() => { E.AU.say('p' + pad(E.state.num)); E.hud.center('<span style="color:#ff4a4a">ELIMINATED</span>', '', 3); }, 1200);
        setTimeout(() => resolve(false), 4500);
      }
      if (!ended && prog >= E.byD(0.85, 0.95)) {
        ended = true; won = true;
        E.AU.sfx.snap(); E.AU.sfx.win(); E.AU.say('you_pass');
        // the outside breaks away; lift the shape
        const sh = new THREE.Shape(); pts.forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y));
        const piece = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.004, bevelEnabled: false }), candyMat); piece.rotation.x = -Math.PI / 2; piece.position.y = 0.0045; piece.castShadow = true;
        const pg = piece.geometry, uv = pg.attributes.uv, pp = pg.attributes.position; for (let i = 0; i < pp.count; i++) uv.setXY(i, 0.5 + pp.getX(i) / (2 * R * 1.1), 0.5 + pp.getY(i) / (2 * R * 1.1));
        tin.add(piece); candy.material[1] = candy.material[2] = new THREE.MeshPhysicalMaterial({ map: ctex, transparent: true, alphaTest: 0.5, roughness: 0.5, color: '#b88' });
        candy.position.y = 0.003; candy.scale.set(1.0, 0.6, 1.0);
        let lt = 0; const lift = () => { lt += 0.016; piece.position.y = 0.0045 + Math.min(0.03, lt * 0.03); piece.rotation.z = lt * 0.4; if (lt < 1.5) requestAnimationFrame(lift); }; lift();
        E.hud.center('<span style="color:#5df0a0">PASSED</span>', 'You carved it out', 3);
        setTimeout(() => resolve(true), 4200);
      }
      if (!ended && timeLeft <= 0) {
        ended = true; E.AU.sfx.buzzer(); E.AU.say('timeup');
        E.hud.center('<span style="color:#ff4a4a">TIME UP</span>', 'The shape wasn\'t finished', 3);
        setTimeout(() => { E.AU.say('p' + pad(E.state.num)); }, 1500);
        setTimeout(() => resolve(false), 4500);
      }
      // other players' fates
      for (const f of fates) if (!f.done && (t > f.at || (won && t > 0))) {
        f.done = true;
        if (f.fail) { E.eliminate([f.n]); if (sayN < 5 && !won) { sayN++; E.AU.say('p' + pad(f.n)); } const o = others.find(o => o.n === f.n); if (o) { o.p.setPose('sad'); o.fail = true; } }
      }
      others.forEach(o => o.p.update(dt)); guards.forEach(g => g.update(dt));
      // slight hand tremble on the camera
      cam.position.set(Math.sin(t * 1.3) * 0.0015, 0.24 + Math.sin(t * 0.9) * 0.001, 0.13);
      cam.lookAt(0, 0, -0.005);
    };
    await E.fade(0, 700);
  });
}
