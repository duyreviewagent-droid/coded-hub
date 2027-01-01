// Season 3, game 5: Jump Rope (줄넘기). Two giant dolls swing a rope across a narrow bridge.
// Real rope geometry: near the middle the rope sweeps low (jump it); a little further out it sweeps at
// body height (time your walk so you're not there when it comes round).
import * as THREE from '../../three/three.module.js';
import { concreteMaterial, makeDoll, makeGuard, youTag } from '../world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const pad = n => String(n).padStart(3, '0');
const BY = 12, LEN = 26, ZC = 13, GAP = 0.8, CY = 4, R = 4.12, G = 9.8;

export async function play(E) {
  const me = E.state.num;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 300);
  E.setScene(scene, cam);
  E.setExposure(1.0); E.setBloom(0.35, 0.8);
  scene.background = new THREE.Color('#0d1018'); scene.fog = new THREE.FogExp2('#0f1220', 0.018);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), concreteMaterial(20, 50)); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  // safety net
  const nc = document.createElement('canvas'); nc.width = nc.height = 64; const ng = nc.getContext('2d'); ng.strokeStyle = '#e0dccc'; ng.lineWidth = 4; ng.strokeRect(0, 0, 64, 64);
  const nt = new THREE.CanvasTexture(nc); nt.wrapS = nt.wrapT = THREE.RepeatWrapping; nt.repeat.set(30, 40);
  const net = new THREE.Mesh(new THREE.PlaneGeometry(14, 40), new THREE.MeshStandardMaterial({ map: nt, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide })); net.rotation.x = -Math.PI / 2; net.position.set(0, 2.5, ZC); scene.add(net);
  // bridge: narrow walkway with a gap in the middle, start/end platforms
  const deck = new THREE.MeshStandardMaterial({ color: '#8f8a82', roughness: 0.6 });
  const plank = (z0, z1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.25, z1 - z0), deck); m.position.set(0, BY - 0.125, (z0 + z1) / 2); m.castShadow = true; m.receiveShadow = true; scene.add(m); };
  plank(0, ZC - GAP / 2); plank(ZC + GAP / 2, LEN);
  const plat = (z0, z1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(5, 0.5, z1 - z0), concreteMaterial(2, 120)); m.position.set(0, BY - 0.25, (z0 + z1) / 2); m.receiveShadow = true; scene.add(m); };
  plat(-7, 0); plat(LEN, LEN + 7);
  for (const z of [0, LEN]) { const p = new THREE.Mesh(new THREE.BoxGeometry(1.6, BY, 1.6), concreteMaterial(2, 80)); p.position.set(0, BY / 2 - 0.5, z + (z ? 3 : -3)); scene.add(p); }
  // the two dolls on side towers, swinging the rope
  const yh = makeDoll(), cs = makeDoll({ boy: true });
  for (const [d, s] of [[yh, -1], [cs, 1]]) {
    d.group.scale.setScalar(1.85); d.group.position.set(s * 6.2, BY, ZC); d.group.rotation.y = -s * Math.PI / 2; scene.add(d.group);
    const tw = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.6, BY, 24), concreteMaterial(2, 90)); tw.position.set(s * 6.2, BY / 2 - 0.02, ZC); tw.receiveShadow = true; scene.add(tw);
  }
  // lights
  scene.add(new THREE.HemisphereLight('#5a6a9a', '#100c0a', 0.55));
  const key = new THREE.SpotLight('#fff2e0', 450, 60, 0.55, 0.5, 1.4); key.position.set(10, BY + 22, ZC - 4); key.target.position.set(0, BY, ZC); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0003; scene.add(key, key.target);
  const rim = new THREE.SpotLight('#ff7ab0', 500, 60, 0.6, 0.6, 1.4); rim.position.set(-12, BY + 10, ZC + 10); rim.target.position.set(0, BY, ZC); scene.add(rim, rim.target);
  const guards = [makeGuard('square', 1030), makeGuard('circle', 1031)]; guards[0].position.set(1.6, BY, -2); guards[1].position.set(-1.6, BY, LEN + 2); guards.forEach(g => scene.add(g.object));
  // the rope: a curve from hand to hand through the swept midpoint
  const ropeMat = new THREE.MeshStandardMaterial({ color: '#f0e6d0', roughness: 0.8 });
  let rope = null;
  const handL = V(-6.2 + 1.0, BY + CY, ZC), handR = V(6.2 - 1.0, BY + CY, ZC);
  const drawRope = th => {
    const mid = V(0, BY + CY - R * Math.cos(th), ZC + R * Math.sin(th));
    const hl = handL.clone().add(V(0, -Math.cos(th) * 0.5, Math.sin(th) * 0.5)), hr = handR.clone().add(V(0, -Math.cos(th) * 0.5, Math.sin(th) * 0.5));
    const curve = new THREE.QuadraticBezierCurve3(hl, V(0, mid.y * 2 - (hl.y + hr.y) / 2, mid.z * 2 - (hl.z + hr.z) / 2), hr);
    if (rope) { rope.geometry.dispose(); scene.remove(rope); }
    rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.045, 6), ropeMat); rope.castShadow = true; scene.add(rope);
  };
  // players
  const all = [me, ...E.state.alive];
  const ppl = all.map((n, i) => { const p = E.person(n); scene.add(p.object); return { p, n, isMe: n === me, z: -1 - (i % 8) * 0.6, y: BY, vy: 0, air: false, out: false, safe: false, fall: false, start: i * 0.75 + Math.random() * 0.4, err: 0, wait: false, doom: Math.random() < E.byD(0.32, 0.45) }; });
  const meO = ppl[0]; meO.z = -0.6; meO.start = 0;
  const tag = youTag(); scene.add(tag);
  const st = E.stats();
  let th = Math.PI, t = -3, timeLeft = Math.round(E.byD(200, 130)), ended = false, sayN = 0;
  const period = () => E.byD(2.7, 1.5) * (1 - Math.min(0.2, Math.max(0, t) / 400));
  const ropeH = dz => Math.abs(dz) >= R ? 99 : CY - Math.sqrt(R * R - dz * dz);   // rope height above the deck when it sweeps past dz
  const timeTo = (dz, w) => { if (Math.abs(dz) >= R) return 99; const a = Math.asin(dz / R); let d = (a - th) % (Math.PI * 2); if (d < 0) d += Math.PI * 2; return d / w; };
  E.hud.show(true); E.hud.stats();
  E.hud.hint('<b>W</b> walk · <b>Space</b> jump · jump the rope in the middle · don\'t be near the edges of its swing when it comes round');
  E.AU.music('final'); E.AU.say('begin');
  const camP = V(2.6, BY + 3.4, -6);
  E.debug = () => ({ z: meO.z.toFixed(1), out: meO.out, safe: meO.safe, t: t.toFixed(1), outs: ppl.filter(o => o.out).length });
  return new Promise(async resolve => {
    const fall = (o, why) => {
      if (o.out || o.safe) return;
      o.out = true; o.fall = true; o.vy = 1.5; o.p.setPose('flail'); E.AU.sfx.whoosh(1); if (why === 'rope') E.AU.sfx.thump();
      if (!o.isMe) { E.eliminate([o.n]); if (sayN++ < 5) setTimeout(() => E.AU.say('p' + pad(o.n)), 1400); }
      else { E.flash('#fff', 0.35); E.hud.center('<span style="color:#ff4a4a">' + (why === 'rope' ? 'THE ROPE GOT YOU' : 'YOU FELL IN THE GAP') + '</span>', '', 3); }
    };
    E.update = (dt, rdt) => {
      t += dt;
      if (t < 0) { E.hud.center(String(Math.ceil(-t)), '', 0.4); }
      const w = Math.PI * 2 / period();
      const prevTh = th;
      if (t > -1) th += w * dt;
      drawRope(th);
      if (t > 0 && !ended) { timeLeft -= dt; E.hud.timer(timeLeft); }
      const ropeZ = a => ZC + R * Math.sin(a);
      // rope bottom passes: crossing check for each player (only on the low half of the swing)
      for (const o of ppl) {
        if (o.out || o.safe) continue;
        const k = E.keys;
        // --- movement ---
        let vz = 0, jump = false;
        if (o.isMe) {
          if (t > 0 && !ended) { vz = (k.has('w') || k.has('ArrowUp') ? 1.45 : 0) * st.speed - (k.has('s') || k.has('ArrowDown') ? 1 : 0); jump = E.pressed.has(' '); }
          if (E.Q.has('auto') && t > 0) { const dz = o.z - ZC, tt = timeTo(dz, w), h = ropeH(dz), ah = ropeH(dz + 0.7); vz = 1.4; if (!(h > 0.5 && h < 2.2) && ah > 0.5 && ah < 2.2 && tt < 1.3 && tt > 0.05) vz = 0; jump = (tt < 0.16 && h < 0.55 && !o.air) || (Math.abs(o.z - (ZC - GAP / 2)) < 0.25 && !o.air); }
          // coaching on the easier settings
          if (E.state.diff <= 6 && !ended) { const dz = o.z - ZC, tt = timeTo(dz, w), h = ropeH(dz), ah = ropeH(dz + 0.7); const msg = h < 0.55 && tt < 0.45 ? '<span style="color:#5df0a0">JUMP!</span>' : (h > 0.5 && h < 2.2) ? (tt < 0.9 ? '<span style="color:#ff4a4a">MOVE!</span>' : 'KEEP GOING') : (ah > 0.5 && ah < 2.2 && tt < 1.2) ? '<span style="color:#ffd65a">WAIT…</span>' : ''; if (msg !== o.msg) { o.msg = msg; if (msg) E.hud.center(msg, '', 0); else E.hud.clearCenter(); } }
        } else if (t > o.start) {
          // NPCs: wait outside the high band until the rope has just passed, jump it in the middle
          const dz = o.z - ZC, tt = timeTo(dz, w), h = ropeH(dz), ahead = ropeH(dz + 0.6);
          vz = 1.35;
          if ((ahead > 0.5 && ahead < 2.2 || h > 0.5 && h < 2.2) && tt < 1.05 && tt > 0.05) vz = 0;
          // a few freeze up at the rope and don't jump (decided up front, so about as many fall as in the show)
          if (h < 0.55 && tt < 0.14 && !o.air && !o.doom) jump = true;
          if (Math.abs(o.z - (ZC - GAP / 2)) < 0.2 && !o.air && Math.random() < E.byD(0.97, 0.88)) jump = true;
        }
        if (jump && !o.air) { o.air = true; o.vy = 3.6; o.p.setPose('jump', { dur: 0.7 }); }
        if (o.air) { vz = Math.max(vz, 1.6); o.vy -= G * dt; o.y += o.vy * dt; if (o.y <= BY) { o.y = BY; o.air = false; o.vy = 0; } }
        o.z += vz * dt;
        // gap: feet with nothing under them
        if (!o.air && o.z > ZC - GAP / 2 + 0.1 && o.z < ZC + GAP / 2 - 0.1) fall(o, 'gap');
        // rope crossing this frame?
        const dz = o.z - ZC;
        if (Math.abs(dz) < R) {
          const a = Math.asin(dz / R);
          let d0 = (a - prevTh) % (Math.PI * 2); if (d0 < 0) d0 += Math.PI * 2;
          if (d0 <= th - prevTh) {
            const h = Math.max(0.03, ropeH(dz));
            const feet = o.y - BY, head = feet + o.p.dims.h;
            if (h > feet - 0.02 && h < head) fall(o, 'rope');
            else if (o.isMe && h < 0.6) E.AU.sfx.whoosh(0.25);
          }
        }
        if (o.z > LEN + 0.5) { o.safe = true; o.p.setPose(o.isMe ? 'cheer' : 'idle'); if (o.isMe) { E.AU.say('you_pass'); E.AU.sfx.win(); E.hud.center('<span style="color:#5df0a0">ACROSS!</span>', '', 2.5); } }
        o.p.speed = vz; if (!o.air) o.p.setPose(vz > 0.1 ? 'walk' : 'nervous');
      }
      for (const o of ppl) {
        if (o.fall) { o.vy -= G * dt; o.y += o.vy * dt; if (o.y < 2.2) { o.y = 2.2; if (o.vy < -3) { E.AU.sfx.net(); o.vy = -o.vy * 0.3; } else { o.vy = 0; o.fall = false; o.p.setPose('lie', { dir: -1 }); } } }
        o.p.position.set(o.safe ? (ppl.indexOf(o) % 4 - 1.5) * 0.9 : 0, o.y, o.safe ? Math.min(o.z, LEN + 1.5 + (ppl.indexOf(o) % 5)) : o.z);
        o.p.object.rotation.y = 0;
        o.p.update(dt);
      }
      guards.forEach(g => g.update(dt));
      tag.position.set(0, meO.y + meO.p.dims.h + 0.4, meO.p.position.z);
      // camera from the side so the swing reads clearly
      const fz = meO.out ? meO.z : meO.p.position.z;
      camP.lerp(V(2.6, (meO.fall ? Math.max(meO.y, 6) : BY) + 3.4, fz - 5.5), 1 - Math.exp(-rdt * 3)); cam.position.copy(camP); cam.lookAt(0, meO.fall ? meO.y : BY + 1.0, fz + 3);
      if (!ended) {
        if (meO.out && !meO.fall && meO.y <= 2.3) { ended = true; E.AU.say('p' + pad(me)); setTimeout(() => resolve(false), 3000); }
        else if (meO.safe && ppl.every(o => o.out || o.safe || t > timeLeft + 999)) { ended = true; finish(true); }
        else if (meO.safe) { E.timeScale = 3; }
        if (!ended && timeLeft <= 0) { ended = true; E.AU.sfx.buzzer(); E.AU.say('timeup'); if (meO.safe) finish(true); else { E.hud.center('<span style="color:#ff4a4a">TIME UP</span>', 'You didn\'t get across', 3); setTimeout(() => resolve(false), 3200); } }
      }
    };
    function finish() {
      E.timeScale = 1;
      E.eliminate(ppl.filter(o => !o.safe && !o.isMe && !o.out).map(o => o.n));
      E.hud.center('<span style="color:#5df0a0">CLEARED</span>', `${ppl.filter(o => o.safe).length} players made it across`, 3);
      setTimeout(() => resolve(true), 3200);
    }
    await E.fade(0, 700);
  });
}
