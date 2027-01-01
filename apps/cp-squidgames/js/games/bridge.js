// Game 5: Glass Bridge (징검다리). 18 pairs of panels; one of each pair is tempered glass.
import * as THREE from '../../three/three.module.js';
import { concreteMaterial, makeGuard, youTag } from '../world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const pad = n => String(n).padStart(3, '0');
const ROWS = 18, SP = 1.9, HGT = 22, PX = 0.78, NET = 3;
const rowZ = r => 1.4 + r * SP;

function orderPanel(E, n) {
  E.panel(`<div class="card" style="max-width:760px"><h2>CHOOSE A NUMBER</h2><p>This is your place in line. Players go across in this order.</p>
    <div class="grid" style="grid-template-columns:repeat(8,1fr)">${Array.from({ length: n }, (_, i) => `<div class="pc" data-n="${i + 1}" style="padding:14px 0;font-size:26px;font-weight:900">${i + 1}</div>`).join('')}</div></div>`);
  E.AU.say('choosenum');
  return new Promise(res => {
    document.querySelectorAll('.pc').forEach(el => el.onclick = () => { E.AU.sfx.click(); E.closePanel(); res(+el.dataset.n); });
    if (E.Q.has('auto')) document.querySelectorAll('.pc')[Math.min(n - 1, +(E.Q.get('order') || n) - 1)].click();
  });
}

export async function play(E) {
  const me = E.state.num;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 400);
  E.setScene(scene, cam);
  E.setExposure(1.0); E.setBloom(0.5, 0.75);
  scene.background = new THREE.Color('#05060a'); scene.fog = new THREE.FogExp2('#06070c', 0.012);
  // floor far below with a safety net over it
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), concreteMaterial(20, 40)); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const nc = document.createElement('canvas'); nc.width = nc.height = 128; const ng = nc.getContext('2d'); ng.strokeStyle = '#e8e2d0'; ng.lineWidth = 6; for (let i = 0; i <= 128; i += 32) { ng.beginPath(); ng.moveTo(i, 0); ng.lineTo(i, 128); ng.moveTo(0, i); ng.lineTo(128, i); ng.stroke(); }
  const ntex = new THREE.CanvasTexture(nc); ntex.wrapS = ntex.wrapT = THREE.RepeatWrapping; ntex.repeat.set(40, 60);
  const net = new THREE.Mesh(new THREE.PlaneGeometry(20, 50, 20, 50), new THREE.MeshStandardMaterial({ map: ntex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 }));
  net.rotation.x = -Math.PI / 2; net.position.set(0, NET, rowZ(ROWS / 2)); net.receiveShadow = true; scene.add(net);
  // sag the net in the middle
  { const p = net.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 10, y = p.getY(i) / 25; p.setZ(i, -(1 - x * x) * (1 - y * y) * 1.4); } net.geometry.computeVertexNormals(); }
  // start / end platforms on pillars
  const steel = new THREE.MeshStandardMaterial({ color: '#7c858c', metalness: 0.9, roughness: 0.35 });
  const plat = (z0, z1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(6, 0.6, z1 - z0), concreteMaterial(2, 120)); m.position.set(0, HGT - 0.3, (z0 + z1) / 2); m.receiveShadow = true; m.castShadow = true; scene.add(m); const pil = new THREE.Mesh(new THREE.BoxGeometry(2, HGT, 2), concreteMaterial(2, 90)); pil.position.set(0, HGT / 2 - 0.6, (z0 + z1) / 2); scene.add(pil); };
  plat(-9, 0); plat(rowZ(ROWS - 1) + 1.4, rowZ(ROWS - 1) + 9);
  // rails + panels
  for (const x of [-PX - 0.62, -PX + 0.62, PX - 0.62, PX + 0.62]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, rowZ(ROWS - 1) + 0.6), steel); r.position.set(x, HGT - 0.08, (rowZ(ROWS - 1)) / 2 + 0.4); r.castShadow = true; scene.add(r); }
  const glassM = new THREE.MeshPhysicalMaterial({ color: '#dff3ee', roughness: 0.02, transmission: 1, thickness: 0.03, ior: 1.52, transparent: true, envMapIntensity: 1.6, specularIntensity: 1 });
  const edgeM = new THREE.MeshStandardMaterial({ color: '#9fd6cf', roughness: 0.1, transparent: true, opacity: 0.5 });
  const tempered = Array.from({ length: ROWS }, () => Math.random() < 0.5 ? 0 : 1);   // 0 = left, 1 = right
  const panels = [];
  for (let r = 0; r < ROWS; r++) for (const s of [0, 1]) {
    const g = new THREE.Group();
    const pane = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.03, 1.2), glassM); g.add(pane);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.02, 1.22), edgeM); edge.position.y = -0.016; g.add(edge);
    g.position.set(s ? PX : -PX, HGT, rowZ(r)); scene.add(g);
    panels.push({ r, s, g, broken: false });
  }
  const panel = (r, s) => panels[r * 2 + s];
  // lights
  scene.add(new THREE.HemisphereLight('#3a4a6a', '#000', 0.35));
  for (let i = 0; i < 4; i++) { const sp = new THREE.SpotLight(i % 2 ? '#bfe8ff' : '#ffe0c0', 1400, 70, 0.32, 0.6, 1.4); sp.position.set((i % 2 ? 1 : -1) * 14, HGT + 26, rowZ(i * 5)); sp.target.position.set(0, HGT, rowZ(i * 5)); sp.castShadow = i < 2; if (sp.castShadow) { sp.shadow.mapSize.set(2048, 2048); sp.shadow.bias = -0.0003; } scene.add(sp, sp.target); }
  for (let i = 0; i < 40; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), new THREE.MeshBasicMaterial({ color: i % 3 ? '#ffe7b0' : '#9fd8ff' })); const a = i / 40 * Math.PI * 2; b.position.set(Math.cos(a) * 45, 10 + (i % 5) * 6, rowZ(9) + Math.sin(a) * 45); scene.add(b); }
  const guards = []; for (let i = 0; i < 2; i++) { const g = makeGuard(i ? 'square' : 'triangle', 980 + i); g.position.set(i ? 2.4 : -2.4, HGT, -1.4); g.object.rotation.y = Math.PI; scene.add(g.object); guards.push(g); }
  // shards
  const SH = 260, shardGeo = new THREE.BufferGeometry(); shardGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.18, 0, 0.04, 0.05, 0, 0.2], 3)); shardGeo.computeVertexNormals();
  const shards = new THREE.InstancedMesh(shardGeo, new THREE.MeshPhysicalMaterial({ color: '#e8fff8', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.65, side: THREE.DoubleSide, envMapIntensity: 2 }), SH);
  shards.frustumCulled = false; scene.add(shards);
  const sp = Array.from({ length: SH }, () => ({ life: 0, p: V(0, 0, 0), v: V(0, 0, 0), r: V(0, 0, 0), w: V(0, 0, 0) })); let si = 0;
  const shatter = (r, s) => {
    const pn = panel(r, s); pn.broken = true; pn.g.visible = false; E.AU.sfx.glass();
    for (let k = 0; k < 70; k++) { const o = sp[si++ % SH]; o.life = 4; o.p.set(pn.g.position.x + (Math.random() - 0.5) * 1.2, HGT, pn.g.position.z + (Math.random() - 0.5) * 1.2); o.v.set((Math.random() - 0.5) * 2, Math.random() * 1.5, (Math.random() - 0.5) * 2); o.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6); o.w.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12); }
  };

  E.hud.show(true); E.hud.stats();
  cam.position.set(6, HGT + 4, -10); cam.lookAt(0, HGT, rowZ(6));
  let tk = 0; E.update = dt => { tk += dt; cam.position.set(6 + Math.sin(tk * 0.1) * 2, HGT + 4, -10); cam.lookAt(0, HGT, rowZ(6)); guards.forEach(g => g.update(dt)); };
  await E.fade(0, 700);
  // like the show: 16 vests. If more are left, a lottery decides who plays
  if (E.state.alive.length > 15) {
    const keep = E.state.alive.slice().sort(() => Math.random() - 0.5).slice(0, 15);
    const out = E.state.alive.filter(n => !keep.includes(n));
    E.panel(`<div class="card"><h2>16 VESTS</h2><p>There are only 16 numbered vests for the Glass Bridge. A lottery picks who plays. You're in.</p><p class="small">${out.length} players are out.</p><button class="btn big" id="ok">OK</button></div>`);
    await new Promise(r => { document.getElementById('ok').onclick = () => { E.AU.sfx.click(); r(); }; if (E.Q.has('auto')) setTimeout(() => document.getElementById('ok').click(), 200); });
    E.closePanel(); E.eliminate(out);
  }
  const n = E.state.alive.length + 1;
  const myOrder = await orderPanel(E, n);
  const npcs = E.state.alive.slice().sort(() => Math.random() - 0.5);
  const line = npcs.slice(0, myOrder - 1).concat([me], npcs.slice(myOrder - 1));
  // ---- players on the start platform ----
  const players = line.map((num, i) => {
    const p = E.person(num); p.position.set((i % 3 - 1) * 0.9, HGT, -1.2 - Math.floor(i / 3) * 1.0); p.setPose(num === me ? 'idle' : 'nervous'); scene.add(p.object);
    return { p, num, isMe: num === me, row: -1, x: p.position.x, y: HGT, z: p.position.z, state: 'wait', jump: null, vy: 0, hes: 0 };
  });
  const meO = players.find(o => o.isMe);
  const tag = youTag(); scene.add(tag);
  const known = Array(ROWS).fill(null);
  let cur = 0, timeLeft = Math.round(E.byD(420, 180)), done = false, outcome = null, t = 0, endT = 0, hurry = false, sayN = 0;
  E.hud.hint('<b>A</b> / <b>←</b> jump left · <b>D</b> / <b>→</b> jump right · <b>F</b> hurry the players ahead');
  E.AU.music('bridge'); E.AU.say('begin');
  E.AU.preload(line.map(n => `voice/p/p${pad(n)}.mp3`));
  const startJump = (o, toRow, side) => {
    const from = V(o.x, o.y, o.z), to = toRow >= ROWS ? V(0, HGT, rowZ(ROWS - 1) + 2.4) : V(side ? PX : -PX, HGT, rowZ(toRow));
    o.jump = { from, to, t: 0, dur: 0.75, toRow, side }; o.state = 'jump'; o.p.setPose('jump', { dur: 0.75 }); E.AU.sfx.whoosh(0.4);
  };
  const decide = o => {
    const next = o.row + 1;
    if (next >= ROWS) return startJump(o, ROWS, 0);
    if (known[next] !== null) return startJump(o, next, known[next]);
    if (o.isMe) { o.state = 'choose'; return; }
    startJump(o, next, Math.random() < 0.5 ? 0 : 1);
  };
  E.debug = () => ({ cur, me: myOrder, timeLeft: Math.round(timeLeft), outcome, row: meO.row, known: known.map(k => k === null ? '.' : k).join('') });
  return new Promise(resolve => {
    E.update = (dt, rdt) => {
      t += dt;
      if (!done) timeLeft -= dt;
      E.hud.timer(timeLeft);
      if (E.pressed.has('f')) { hurry = true; E.hud.sub('You shout at them to hurry up.', 1.5); }
      // whose turn
      const o = players[cur];
      if (o && !done) {
        if (o.state === 'wait') { o.state = 'walk'; o.hes = o.isMe ? 0 : 0.6; o.x = 0; o.z = -0.6; o.p.setPose('idle'); }
        else if (o.state === 'walk') { o.hes -= dt; if (o.hes <= 0) { o.state = 'think'; o.hes = o.isMe ? 0 : (known[o.row + 1] !== null || o.row + 1 >= ROWS ? 0.25 : (hurry ? 0.5 : 1.2 + Math.random() * 2.8)); } }
        else if (o.state === 'think') { o.hes -= dt; o.p.setPose(o.isMe ? 'idle' : 'nervous'); if (o.hes <= 0) decide(o); }
        else if (o.state === 'choose') {
          o.p.setPose('idle');
          const k = E.pressed, auto = E.Q.has('auto') && Math.random() < dt * 2;
          if (k.has('a') || k.has('ArrowLeft') || (auto && Math.random() < 0.5)) startJump(o, o.row + 1, 0);
          else if (k.has('d') || k.has('ArrowRight') || auto) startJump(o, o.row + 1, 1);
          E.hud.center('', `Row ${o.row + 2} of ${ROWS}: left or right?`, 0.2);
        } else if (o.state === 'jump') {
          const j = o.jump; j.t += dt / j.dur;
          const e = Math.min(1, j.t);
          o.x = j.from.x + (j.to.x - j.from.x) * e; o.z = j.from.z + (j.to.z - j.from.z) * e; o.y = HGT + Math.sin(e * Math.PI) * 0.55;
          if (j.t >= 1) {
            o.y = HGT;
            if (j.toRow >= ROWS) { o.state = 'safe'; o.p.setPose(o.isMe ? 'cheer' : 'idle'); if (o.isMe) { E.AU.say('you_pass'); E.AU.sfx.win(); E.hud.center('<span style="color:#5df0a0">YOU MADE IT</span>', '', 3); } cur++; o.x = (cur % 3 - 1) * 1.0; o.z = rowZ(ROWS - 1) + 3 + Math.floor(cur / 3) * 0.9; }
            else if (tempered[j.toRow] === j.side) { o.row = j.toRow; known[j.toRow] = j.side; E.AU.sfx.land(); o.state = 'think'; o.hes = known[o.row + 1] !== null || o.row + 1 >= ROWS ? 0.15 : (o.isMe ? 0 : (hurry ? 0.4 : 1 + Math.random() * 3)); if (o.isMe && known[o.row + 1] === null) o.state = 'choose'; }
            else {
              shatter(j.toRow, j.side); known[j.toRow] = 1 - j.side;
              o.state = 'fall'; o.vy = 0; o.p.setPose('flail'); E.AU.sfx.scream();
              if (!o.isMe) { E.eliminate([o.num]); if (sayN++ < 6) setTimeout(() => E.AU.say('p' + pad(o.num)), 1500); }
              else { E.flash('#fff', 0.4); E.hud.center('<span style="color:#ff4a4a">IT BROKE</span>', '', 2.5); }
            }
          }
        }
      }
      // everyone
      for (const q of players) {
        if (q.state === 'fall') {
          q.vy -= 9.8 * dt; q.y += q.vy * dt;
          if (q.y < NET - 1.0) { q.y = NET - 1.0; if (q.vy < -3) { E.AU.sfx.net(); q.vy = -q.vy * 0.35; } else { q.vy = 0; q.state = 'net'; q.p.setPose('lie', { dir: -1 }); if (q.isMe) { endT = t; } else cur++; } }
        }
        q.p.position.set(q.x, q.y, q.z);
        if (q.state === 'safe') q.p.object.rotation.y = Math.PI; else q.p.object.rotation.y = 0;
        q.p.update(dt);
      }
      tag.position.set(meO.x, meO.y + meO.p.dims.h + 0.4, meO.z);
      guards.forEach(g => g.update(dt));
      for (let i = 0; i < SH; i++) { const s = sp[i]; if (s.life > 0) { s.life -= dt; s.v.y -= 9.8 * dt; s.p.addScaledVector(s.v, dt); s.r.addScaledVector(s.w, dt); if (s.p.y < NET - 0.8) { s.p.y = NET - 0.8; s.v.set(0, 0, 0); s.w.set(0, 0, 0); } } shards.setMatrixAt(i, new THREE.Matrix4().compose(s.p, new THREE.Quaternion().setFromEuler(new THREE.Euler(s.r.x, s.r.y, s.r.z)), s.life > 0 ? V(1, 1, 1) : V(0, 0, 0))); }
      shards.instanceMatrix.needsUpdate = true;
      // camera follows whoever is on the bridge
      const f = players[Math.min(cur, players.length - 1)];
      const watch = meO.state === 'fall' || meO.state === 'net' ? meO : f;
      const target = watch.state === 'fall' || watch.state === 'net' ? V(watch.x + 4, Math.max(watch.y + 6, NET + 6), watch.z - 5) : V(watch.x * 0.4 + 2.6, HGT + 3.2, watch.z - 5.2);
      cam.position.lerp(target, 1 - Math.exp(-rdt * 3));
      const look = V(watch.x, watch.y + 0.8, watch.z + (watch.state === 'fall' ? 0 : 3));
      cam.lookAt(look);
      // when my turn is over (or the time runs out) wrap up the rest quickly
      if (!done && meO.state === 'net' && t - endT > 2.5) { done = true; E.AU.say('p' + pad(me)); E.hud.center('<span style="color:#ff4a4a">ELIMINATED</span>', 'You fell into the net', 3); setTimeout(() => resolve(false), 3200); }
      if (!done && meO.state === 'safe') { E.timeScale = 3; hurry = true; if (cur >= players.length) finish(); }
      if (!done && timeLeft <= 0) {
        E.AU.sfx.buzzer(); E.AU.say('timeup');
        if (meO.state !== 'safe') { done = true; E.hud.center('<span style="color:#ff4a4a">TIME UP</span>', 'You didn\'t cross in time', 3); setTimeout(() => resolve(false), 3200); }
        else finish();
      }
    };
    function finish() {
      done = true;
      // anyone still not across when the bridge closes is out
      E.eliminate(players.filter(q => q.state !== 'safe' && !q.isMe && q.state !== 'net' && q.state !== 'fall').map(q => q.num));
      E.timeScale = 1;
      E.hud.center('<span style="color:#5df0a0">CLEARED</span>', `${players.filter(q => q.state === 'safe').length} players crossed`, 3);
      setTimeout(() => resolve(true), 3200);
    }
  });
}
