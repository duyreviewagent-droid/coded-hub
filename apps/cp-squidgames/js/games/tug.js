// Game 3: Tug of War (줄다리기). Draft a team by body type, then pull in rhythm.
import * as THREE from '../../three/three.module.js';
import { concreteMaterial, makeGuard, Dust, youTag } from '../world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TOP = 6, EDGE = 1.6, LOSE = 2.2;
const pad = n => String(n).padStart(3, '0');

function draftPanel(E, need) {
  const me = E.state.num;
  // the players still looking for a team (a random 40 of everyone left)
  const pool = E.state.alive.slice().sort(() => Math.random() - 0.5).slice(0, 40).sort((a, b) => E.strength(b) - E.strength(a));
  const maxS = Math.max(...pool.map(n => E.strength(n)), E.strength(me));
  const sel = new Set();
  const html = `<div class="card" style="max-width:1080px">
    <h2>PICK YOUR TEAM</h2><p>Choose <b>${need}</b> teammates. Heavier, stronger players pull harder. You can see everyone's body.</p>
    <div class="grid" id="dg">${pool.map(n => `<div class="pc" data-n="${n}"><canvas width="72" height="96"></canvas><div class="n">${pad(n)}</div><div class="k">${E.buildName(n)} · ${E.mass(n)}kg</div><div class="st"><i style="width:${E.strength(n) / maxS * 100}%"></i></div></div>`).join('')}</div>
    <p id="tsum" class="small"></p>
    <button class="btn alt" id="auto">PICK FOR ME</button><button class="btn big" id="dgo">START</button></div>`;
  E.panel(html);
  document.querySelectorAll('#dg .pc').forEach(el => { const n = +el.dataset.n; E.drawBody(el.querySelector('canvas'), E.look(n)); });
  const upd = () => {
    const s = [...sel, me].reduce((a, n) => a + E.strength(n), 0);
    document.getElementById('tsum').textContent = `${sel.size}/${need} picked · team strength ${Math.round(s)}`;
    document.querySelectorAll('#dg .pc').forEach(el => { el.classList.toggle('sel', sel.has(+el.dataset.n)); el.classList.toggle('dis', !sel.has(+el.dataset.n) && sel.size >= need); });
  };
  upd();
  return new Promise(res => {
    document.querySelectorAll('#dg .pc').forEach(el => el.onclick = () => { const n = +el.dataset.n; if (sel.has(n)) sel.delete(n); else if (sel.size < need) sel.add(n); E.AU.sfx.click(); upd(); });
    document.getElementById('auto').onclick = () => { sel.clear(); pool.slice().sort(() => Math.random() - 0.5).slice(0, need).forEach(n => sel.add(n)); E.AU.sfx.click(); upd(); };
    document.getElementById('dgo').onclick = () => { if (sel.size < need) { pool.filter(n => !sel.has(n)).sort(() => Math.random() - 0.5).slice(0, need - sel.size).forEach(n => sel.add(n)); } E.AU.sfx.click(); E.closePanel(); res([...sel]); };
    if (E.Q.has('auto')) document.getElementById('auto').click(), document.getElementById('dgo').click();
  });
}

export async function play(E) {
  const me = E.state.num;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 300);
  E.setScene(scene, cam);
  E.setExposure(1.0); E.setBloom(0.35, 0.8);
  scene.background = new THREE.Color('#08090b'); scene.fog = new THREE.FogExp2('#0b0c10', 0.025);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 80), concreteMaterial(14, 60)); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  // the two towers
  const conc = concreteMaterial(3, 85);
  for (const s of [-1, 1]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(12, TOP, 3.4), conc); t.position.set(s * (EDGE + 6), TOP / 2, 0); t.castShadow = true; t.receiveShadow = true; scene.add(t);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.06, 3.4), new THREE.MeshStandardMaterial({ color: '#ffd23a', roughness: 0.6 })); lip.position.set(s * (EDGE + 0.1), TOP + 0.03, 0); scene.add(lip);
    // stairs/railings at the back
    const rail = new THREE.Mesh(new THREE.BoxGeometry(12, 0.05, 0.05), new THREE.MeshStandardMaterial({ color: '#888', metalness: 0.8, roughness: 0.4 })); rail.position.set(s * (EDGE + 6), TOP + 1, -1.65); scene.add(rail);
  }
  // foam pit in the gap (kid-friendly: they land in foam)
  const pastel = ['#f7a9c4', '#9fd3f0', '#ffe08a', '#a8e0b6', '#ffffff'];
  const foam = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), new THREE.MeshStandardMaterial({ roughness: 0.95 }), 700);
  const M = new THREE.Matrix4(), Qt = new THREE.Quaternion(), col = new THREE.Color();
  for (let i = 0; i < 700; i++) { M.compose(V((Math.random() - 0.5) * 3.0, Math.random() * 1.6, (Math.random() - 0.5) * 7), Qt.setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3)), V(1, 1, 1)); foam.setMatrixAt(i, M); foam.setColorAt(i, col.set(pastel[i % 5])); }
  foam.receiveShadow = true; scene.add(foam);
  // lights: two hard spots on the teams, cool fill, haze
  for (const s of [-1, 1]) { const sp = new THREE.SpotLight('#fff3dd', 380, 40, 0.5, 0.5, 1.4); sp.position.set(s * 7, 20, 6); sp.target.position.set(s * 6, TOP, 0); sp.castShadow = true; sp.shadow.mapSize.set(2048, 2048); sp.shadow.bias = -0.0003; scene.add(sp, sp.target); }
  scene.add(new THREE.HemisphereLight('#4a5a7a', '#111', 0.5));
  const pitL = new THREE.PointLight('#ff6fa3', 10, 14, 1.6); pitL.position.set(0, 3, 2); scene.add(pitL);
  const guards = []; for (let i = 0; i < 4; i++) { const g = makeGuard(['circle', 'triangle', 'square', 'circle'][i], 960 + i); g.position.set((i < 2 ? -1 : 1) * (12 + (i % 2) * 2), 0, 4); g.object.rotation.y = 0; scene.add(g.object); guards.push(g); }

  cam.position.set(0, 9, 19); cam.lookAt(0, TOP, 0);
  E.hud.show(true); E.hud.stats();
  // ---- draft ----
  const total = E.state.alive.length + 1;
  const size = Math.max(2, Math.min(10, Math.floor(total / 2)));
  let ticker = 0; E.update = dt => { ticker += dt; cam.position.set(Math.sin(ticker * 0.1) * 3, 9, 19); cam.lookAt(0, TOP, 0); guards.forEach(g => g.update(dt)); };
  await E.fade(0, 600);
  const mates = await draftPanel(E, size - 1);
  const team = [mates[0], me, ...mates.slice(1)];
  const rest = E.state.alive.filter(n => !team.includes(n));
  // opponents: a fair-strength random team from the rest
  rest.sort(() => Math.random() - 0.5);
  const opp = rest.slice(0, size);
  const others = rest.slice(size);
  const S = ns => ns.reduce((a, n) => a + E.strength(n), 0);
  const Sus = S(team), Sthem = S(opp) * (opp.length < size ? size / Math.max(1, opp.length) : 1);
  // ---- people on the towers ----
  const mk = (nums, side) => nums.map((n, i) => { const p = E.person(n); p.object.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2; p.setPose('pull', { effort: 0.5 }); scene.add(p.object); return { p, n, side, i, fall: 0, fallen: false, y: TOP, vy: 0, fx: 0 }; });
  const us = mk(team, -1), them = mk(opp, 1);
  const all = us.concat(them);
  const tag = youTag(); scene.add(tag);
  // the rope: braided texture
  const rc = document.createElement('canvas'); rc.width = 64; rc.height = 16; const rg = rc.getContext('2d'); rg.fillStyle = '#c8a46a'; rg.fillRect(0, 0, 64, 16); for (let x = -16; x < 64; x += 8) { rg.strokeStyle = 'rgba(90,60,25,.6)'; rg.lineWidth = 2; rg.beginPath(); rg.moveTo(x, 0); rg.lineTo(x + 16, 16); rg.stroke(); }
  const rtex = new THREE.CanvasTexture(rc); rtex.wrapS = rtex.wrapT = THREE.RepeatWrapping; rtex.repeat.set(80, 1); rtex.colorSpace = THREE.SRGBColorSpace;
  const curve = new THREE.CatmullRomCurve3([V(-15, TOP + 1.0, 0.25), V(-EDGE, TOP + 1.0, 0.25), V(0, TOP + 0.85, 0.25), V(EDGE, TOP + 1.0, 0.25), V(15, TOP + 1.0, 0.25)]);
  const rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 120, 0.035, 10), new THREE.MeshStandardMaterial({ map: rtex, roughness: 0.9 })); rope.castShadow = true; scene.add(rope);
  const marker = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.45, 0.02), new THREE.MeshStandardMaterial({ color: '#e0202a', roughness: 0.8, side: THREE.DoubleSide })); scene.add(marker);
  const dust = new Dust(scene, '#ddd');

  // ---- match ----
  let x = 0, v = 0, sync = 0.45, beatT = 0, beatN = 0, hitThis = false, t = -3, ended = false, result = null, surge = 0, surgeNext = 0, stumble = 0, brace = false, lastHeave = -9, finT = 0, shake = 0;
  const BEAT = 0.9;
  E.hud.hint('<b>Space</b> on every HEAVE · hold <b>S</b> when they surge · tap <b>W</b> when they stumble');
  E.AU.music(null);
  E.AU.say('begin');
  const ring = document.createElement('div');
  ring.style.cssText = 'position:fixed;left:50%;top:64%;transform:translate(-50%,-50%);width:120px;height:120px;border-radius:50%;border:4px solid #fff;pointer-events:none;display:flex;align-items:center;justify-content:center;font-weight:900;letter-spacing:2px;font-size:15px;text-shadow:0 2px 6px #000';
  document.getElementById('hud').appendChild(ring);
  E.debug = () => ({ x: +x.toFixed(2), sync: +sync.toFixed(2), t: +t.toFixed(1), Sus: Math.round(Sus), Sthem: Math.round(Sthem), result });
  return new Promise(resolve => {
    E.update = (dt, rdt) => {
      t += dt;
      const k = E.keys;
      if (t < 0) { E.hud.center(String(Math.ceil(-t)), '', 0.5); }
      else if (!ended) {
        // the beat
        beatT += dt;
        if (beatT >= BEAT) { beatT -= BEAT; beatN++; if (!hitThis) sync = Math.max(0, sync - 0.14); hitThis = false; E.AU.sfx.heave(); }
        const phase = beatT / BEAT, near = Math.min(beatT, BEAT - beatT);
        if (E.pressed.has(' ') || (E.Q.has('auto') && near < 0.05 && !hitThis && Math.random() < 0.9)) {
          if (near < E.byD(0.22, 0.1) && !hitThis) { hitThis = true; sync = Math.min(1, sync + 0.16); lastHeave = t; all.forEach(o => o.side < 0 && Math.random() < 0.4 && E.AU.sfx.grunt(-0.5)); }
          else if (!E.Q.has('auto')) sync = Math.max(0, sync - 0.06);
        }
        // opponent surges: the first right at the start, then every so often
        if (t > 0.3 && surgeNext === 0) { surge = 5.5; surgeNext = 12 + Math.random() * 6; E.hud.center('<span style="color:#ff6a6a">THEY SURGE!</span>', 'Hold S to lean back', 2); E.AU.sfx.crowd(0.05, 1.5); }
        if (surge > 0) { surge -= dt; if (surge <= 0) { stumble = 1.6; E.hud.center('<span style="color:#5df0a0">THEY STUMBLE!</span>', 'Tap W — three steps forward!', 1.6); } }
        else { surgeNext -= dt; if (surgeNext <= 0) { surge = 3.5; surgeNext = 11 + Math.random() * 8; E.hud.center('<span style="color:#ff6a6a">THEY SURGE!</span>', 'Hold S to lean back', 1.8); E.AU.sfx.crowd(0.05, 1.5); } }
        brace = k.has('s') || k.has('ArrowDown') || (E.Q.has('auto') && surge > 0);
        if (stumble > 0) { stumble -= dt; if (E.pressed.has('w') || E.pressed.has('ArrowUp') || (E.Q.has('auto') && stumble < 1.2)) { v += 0.75; stumble = 0; E.AU.sfx.thump(); E.hud.center('<span style="color:#5df0a0">PULL!</span>', '', 1); all.forEach(o => o.side < 0 && E.AU.sfx.grunt(-0.5)); } }
        // forces
        const fUs = Sus * (0.5 + 0.6 * sync) * (brace ? (surge > 0 ? 1.45 : 0.75) : 1);
        const fThem = Sthem * E.byD(0.68, 1.08) * (surge > 0 ? 1.35 : 1) * (stumble > 0 ? 0.6 : 1) * (1 + 0.04 * Math.sin(t * 0.7));
        const ratio = (fUs - fThem) / (fUs + fThem);
        v += ratio * 1.3 * dt; v *= 1 - 1.4 * dt; x += v * dt;
        shake = Math.min(1, Math.abs(v) * 2);
        if (Math.random() < dt * 0.8) E.AU.sfx.creak();
        // ring UI
        const pr = 1 - phase;
        ring.style.width = ring.style.height = (70 + pr * 90) + 'px';
        ring.style.borderColor = near < 0.16 ? '#5df0a0' : 'rgba(255,255,255,.55)';
        ring.textContent = near < 0.16 ? 'HEAVE' : '';
        E.hud.meter(0.5 + x / (2 * LOSE), surge > 0 ? (brace ? 'BRACING' : 'HOLD S!') : `TEAM SYNC ${Math.round(sync * 100)}%`);
        if (x >= LOSE) { ended = true; result = true; }
        if (x <= -LOSE) { ended = true; result = false; }
      }
      if (ended) {
        finT += dt;
        ring.style.display = 'none';
        // the losing side is dragged over the edge
        x += (result ? 1 : -1) * dt * 1.8;
        if (finT > 0.05 && finT < 0.1) { E.AU.sfx.crowd(0.07, 2.5); E.AU.sfx.scream(); E.hud.center(result ? '<span style="color:#5df0a0">YOU WIN</span>' : '<span style="color:#ff4a4a">YOU LOSE</span>', result ? 'The other team goes over the edge' : 'Your team gets pulled off', 3); }
      }
      // place people along the rope
      for (const o of all) {
        if (!o.fallen) {
          const gx = o.side * (EDGE + 0.9 + o.i * 0.95) - x;
          o.fx = gx;
          const over = o.side < 0 ? gx > -EDGE + 0.2 : gx < EDGE - 0.2;
          if (over) { o.fallen = true; o.vy = 0; o.p.setPose('flail'); E.AU.sfx.whoosh(0.9); }
          o.p.position.set(gx, TOP, 0);
          const winning = (o.side < 0) === (x > 0);
          o.p.setPose('pull', { effort: 0.4 + 0.5 * (o.side < 0 ? sync : 0.6) + (brace && o.side < 0 ? 0.3 : 0) });
        } else {
          o.vy -= 9.8 * dt; o.y += o.vy * dt;
          o.fx += (o.side < 0 ? 1 : -1) * dt * 0.6;
          if (o.y < 1.4) { o.y = 1.4; if (o.vy < -2) { E.AU.sfx.thud(0.3); dust.puff(V(o.fx, 1.6, 0), 8); } o.vy = Math.abs(o.vy) > 2 ? -o.vy * 0.3 : 0; if (o.vy === 0) o.p.setPose('lie', { dir: -1 }); }
          o.p.position.set(o.fx, o.y - 0.9, 0);
        }
        o.p.update(dt);
      }
      const mo = us[1]; tag.position.set(mo.p.position.x, mo.p.position.y + mo.p.dims.h + 0.45, 0); tag.visible = !ended || finT < 3;
      guards.forEach(g => g.update(dt));
      rope.position.x = -x * 0.0; marker.position.set(-x, TOP + 0.85 + Math.abs(x) * 0.02, 0.25);
      dust.update(dt, cam);
      // camera: side view, nudged toward the action
      const meO = us[1];
      cam.position.set(-x * 0.3 + Math.sin(t * 0.17) * 1.5 + (Math.random() - 0.5) * shake * 0.05, 8.6 - (ended ? Math.min(3, finT) : 0), 14.5);
      cam.lookAt(-x * 0.5, TOP - (ended ? Math.min(3, finT) : 0) * 0.8, 0);
      if (ended && finT > 4.5 && result !== 'done') {
        const r = result; result = 'done';
        ring.remove();
        const outs = (r ? opp : team.filter(n => n !== me));
        E.eliminate(outs);
        // the other matches: about half of the remaining players
        const elim = []; for (let i = 0; i + 1 < others.length; i += 2) elim.push(Math.random() < 0.5 ? others[i] : others[i + 1]);
        E.eliminate(elim);
        if (r) { E.AU.say('you_pass'); setTimeout(() => resolve(true), 1500); }
        else { E.AU.say('p' + pad(me)); E.hud.center('<span style="color:#ff4a4a">ELIMINATED</span>', '', 3); setTimeout(() => resolve(false), 2500); }
      }
    };
  });
}
