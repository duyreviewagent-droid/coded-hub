// Game 1: Red Light, Green Light (무궁화 꽃이 피었습니다).
import * as THREE from '../../three/three.module.js';
import { sandMaterial, muralTexture, skyDome, makeDoll, makeTree, makeGuard, Dust, sunRig } from '../world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const FINISH = 60, DOLL_Z = 67, HALF_W = 22;
const pad = n => String(n).padStart(3, '0');

export function buildArena(E, scene) {
  scene.add(skyDome('#5d9be0', '#d4e8f8'));
  scene.fog = new THREE.Fog('#cfe2f4', 90, 220);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(52, 96), sandMaterial(18));
  ground.rotation.x = -Math.PI / 2; ground.position.z = 32; ground.receiveShadow = true; scene.add(ground);
  // painted-sky walls
  const H = 18;
  const wall = (len, x, z, ry, rep) => {
    const t = muralTexture(2048, 512, Math.round(x + z * 3)); t.repeat.set(rep, 1);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, H), new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }));
    m.position.set(x, H / 2, z); m.rotation.y = ry; m.receiveShadow = true; scene.add(m);
  };
  wall(96, -26, 32, Math.PI / 2, 1.3); wall(96, 26, 32, -Math.PI / 2, 1.3); wall(52, 0, 80, Math.PI, 0.8); wall(52, 0, -16, 0, 0.8);
  // start and finish lines (chalk)
  const chalk = len => { const c = document.createElement('canvas'); c.width = 1024; c.height = 16; const g = c.getContext('2d'); for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(255,255,255,${0.4 + Math.random() * 0.6})`; g.fillRect(Math.random() * 1024, 2 + Math.random() * 12, 2, 2); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); };
  for (const z of [0, FINISH]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(48, 0.28), chalk()); l.rotation.x = -Math.PI / 2; l.position.set(0, 0.01, z); scene.add(l); }
  const doll = makeDoll(); doll.group.scale.setScalar(2.1); doll.group.position.set(0, 0, DOLL_Z); doll.group.rotation.y = Math.PI; scene.add(doll.group);
  doll.head.rotation.y = Math.PI;
  const tree = makeTree(); tree.scale.setScalar(1.6); tree.position.set(1.5, 0, DOLL_Z + 7); scene.add(tree);
  sunRig(scene, { range: 48, at: V(0, 0, 30), dir: V(-0.45, 1, -0.55), intensity: 3.4, size: 4096 });
  return { doll, update() { } };
}

export async function play(E) {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 600);
  E.setScene(scene, cam); E.setAO(false);
  E.setExposure(1.0); E.setBloom(0.22, 0.9);
  const A = buildArena(E, scene);
  const dust = new Dust(scene);
  const me = E.state.num, st = E.stats();
  // ---- players ----
  const all = [me, ...E.state.alive];
  const P = all.map((n, i) => {
    const p = E.person(n);
    const isMe = n === me;
    // 455 others spread over the start area in loose rows
    const x = isMe ? 0 : (Math.random() * 2 - 1) * (HALF_W - 1), z = isMe ? -3 : -1.2 - Math.random() * 12;
    p.position.set(x, 0, z); p.setPose('idle'); scene.add(p.object);
    const L = p.L;
    const runner = Math.random() < 0.35 && L.build < 0.7;
    // fates are decided up front so about as many fall as in the show (~44%), however the reds land:
    // 'caught' players slip up on one particular red, 'slow' ones never make it in time, 'ok' ones get through
    const r = Math.random(), fate = isMe ? null : r < 0.34 ? 'caught' : r < 0.44 ? 'slow' : 'ok';
    return { p, n, isMe, x, z, v: 0, vx: 0, fate, red: fate === 'caught' ? 1 + Math.floor(Math.pow(Math.random(), 1.5) * 12) : 0,
      speed: isMe ? 0 : fate === 'slow' ? 0.45 + Math.random() * 0.4 : runner ? 2.6 + Math.random() * 0.7 : 1.7 + Math.random() * 0.7 - L.build * 0.2,
      run: runner, react: 0.04 + Math.random() * 0.16, wander: Math.random() * 6, out: false, safe: false, stopAt: 0, moving: false, panic: false, outT: 0, puffed: false, home: FINISH + 1 + Math.random() * 6 };
  });
  const meP = P[0];
  // guards on the sides
  const guards = [];
  for (let i = 0; i < 6; i++) { const g = makeGuard(['circle', 'triangle', 'square'][i % 3], 930 + i); const s = i % 2 ? 1 : -1; g.position.set(s * 24, 0, 6 + Math.floor(i / 2) * 22); g.object.rotation.y = -s * Math.PI / 2; scene.add(g.object); guards.push(g); }

  // ---- lasers (the doll tags players; no blood, they just drop) ----
  const lasers = [];
  const laserMat = new THREE.MeshBasicMaterial({ color: '#ff2020', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const eyePos = () => A.doll.eyes[0].getWorldPosition(new THREE.Vector3()).lerp(A.doll.eyes[1].getWorldPosition(new THREE.Vector3()), 0.5);
  function zap(o) {
    if (o.out || o.safe) return;
    o.out = true; o.outT = 0; o.v = 0;
    const from = eyePos(), to = V(o.x, o.p.dims.shY - 0.15, o.z);
    const len = from.distanceTo(to);
    const g = new THREE.CylinderGeometry(0.025, 0.025, len, 6, 1, true); g.translate(0, len / 2, 0); g.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(g, laserMat); m.position.copy(from); m.lookAt(to); scene.add(m);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), laserMat); dot.position.copy(to); scene.add(dot);
    lasers.push({ m, dot, life: 0.22 });
    E.AU.sfx.zap(Math.max(-1, Math.min(1, (o.x - meP.x) / 20)));
    o.p.setPose('fall', { dir: o.panic ? 1 : -1 });
    if (!o.isMe) { E.eliminate([o.n]); if (sayQ < 4) { sayQ++; E.AU.say('p' + pad(o.n)); } }
  }
  let sayQ = 0, redN = 0;

  // ---- doll state machine ----
  let phase = 'intro', pt = 0, phaseLen = 4, chantLen = 0, timeLeft = Math.round(E.byD(170, 85)), started = false, watching = false, firstRed = true, ended = false, meDone = false, outcome = null;
  const turn = { from: Math.PI, to: Math.PI, t: 1, dur: 0.5 };
  function setPhase(p, len) { phase = p; pt = 0; phaseLen = len; }
  function green() {
    const sp = Math.floor(Math.random() * 5), rate = E.byD(0.8, 0.95) + Math.random() * E.byD(0.15, 0.4);
    chantLen = E.AU.chant(sp, rate);
    E.hud.chantSub(chantLen + 0.2);
    setPhase('green', chantLen);
    sayQ = 0;
  }
  function turnHead(to, dur) { turn.from = A.doll.head.rotation.y; turn.to = to; turn.t = 0; turn.dur = dur; E.AU.sfx.turn(); }

  E.hud.show(true); E.hud.stats(); E.hud.timer(timeLeft);
  E.hud.hint('<b>W A S D</b> move · hold <b>Shift</b> to run · <b>freeze</b> when she turns');
  E.AU.music(null);
  E.AU.preload(P.slice(1).map(o => `voice/p/p${pad(o.n)}.mp3`).concat([`voice/p/p${pad(me)}.mp3`]));

  E.debug = () => ({ phase, pt: +pt.toFixed(2), timeLeft: +timeLeft.toFixed(1), z: +meP.z.toFixed(1), out: meP.out, safe: meP.safe, outs: P.filter(o => o.out).length, safeN: P.filter(o => o.safe).length });
  let camYaw = 0, shadowT = 0;
  const camPos = V(0, 2.4, -8);
  const stepT = { t: 0 };
  return new Promise(async resolve => {
    E.update = (dt, rdt) => {
      pt += dt;
      // --- doll ---
      if (turn.t < 1) { turn.t = Math.min(1, turn.t + dt / turn.dur); const e = turn.t < 0.5 ? 2 * turn.t * turn.t : 1 - Math.pow(-2 * turn.t + 2, 2) / 2; A.doll.head.rotation.y = turn.from + (turn.to - turn.from) * e; }
      const facing = Math.abs(Math.atan2(Math.sin(A.doll.head.rotation.y), Math.cos(A.doll.head.rotation.y))) < 0.35;
      if (phase === 'intro') {
        if (pt > 1 && !started) { started = true; E.AU.say('begin'); E.hud.center('GET READY', '', 2); }
        if (pt > phaseLen) { green(); E.AU.music('tension'); }
      } else if (phase === 'green') {
        timeLeft -= dt;
        if (pt > phaseLen) { const td = E.byD(0.75, 0.38); turnHead(0, td); setPhase('turning', td + E.byD(0.3, 0.06)); redN++; P.forEach(o => { o.stopAt = o.fate === 'caught' && o.red === redN ? 1.2 + Math.random() * 1.5 : o.react; }); }
      } else if (phase === 'turning') {
        timeLeft -= dt;
        if (pt > phaseLen) { setPhase('red', 2.4 + Math.random() * 2.8); watching = true; E.AU.sfx.scan(); E.hud.center('<span style="color:#ff4a4a">RED LIGHT</span>', '', 0.9); }
      } else if (phase === 'red') {
        timeLeft -= dt;
        A.doll.head.rotation.y = Math.sin(pt * 2.3) * 0.12;
        if (Math.random() < dt * 0.6) E.AU.sfx.scan();
        // the first time someone is caught, a few others panic and run (and get caught too)
        if (firstRed && pt > 0.8 && P.some(o => o.out && !o.isMe)) {
          firstRed = false;
          // the panickers are players who were going to be caught later anyway
          const cand = P.filter(o => !o.out && !o.safe && o.fate === 'caught' && o.red > redN);
          for (let i = 0; i < Math.min(cand.length, 12 + Math.floor(Math.random() * 12)); i++) { const o = cand[Math.floor(Math.random() * cand.length)]; if (!o.panic) { o.panic = true; o.red = redN; o.panicAt = pt + Math.random() * 1.2; } }
          E.AU.sfx.scream();
        }
        if (pt > phaseLen) { watching = false; turnHead(Math.PI, 0.45); setPhase('back', 0.45); }
      } else if (phase === 'back') {
        timeLeft -= dt;
        if (pt > phaseLen) green();
      } else if (phase === 'timeup') {
        if (pt > 0.3) { const left = P.filter(o => !o.out && !o.safe); if (left.length) { for (let k = 0; k < 8 && left.length; k++) zap(left.splice(Math.floor(Math.random() * left.length), 1)[0]); pt = 0.15; } else if (!outcome) outcome = meP.safe ? 'pass' : 'out'; }
      }
      A.doll.setEyes(watching ? 0.8 + Math.sin(pt * 20) * 0.2 : 0);
      if (timeLeft <= 0 && phase !== 'timeup' && phase !== 'intro') { timeLeft = 0; watching = true; setPhase('timeup', 99); E.AU.say('timeup'); E.AU.sfx.buzzer(); turnHead(0, 0.4); E.hud.center('<span style="color:#ff4a4a">TIME UP</span>', '', 2); }
      E.hud.timer(timeLeft);
      const canMove = phase === 'green' || phase === 'turning' || phase === 'red' || phase === 'back' || phase === 'intro' && false;
      const sinceRed = phase === 'turning' ? pt : phase === 'red' ? pt + 0.65 : 0;
      const detecting = watching && (phase === 'red' || phase === 'timeup');

      // --- the player ---
      if (!meP.out && !meP.safe) {
        const k = E.keys;
        let ix = (k.has('d') || k.has('ArrowRight') ? 1 : 0) - (k.has('a') || k.has('ArrowLeft') ? 1 : 0);
        let iz = (k.has('w') || k.has('ArrowUp') ? 1 : 0) - (k.has('s') || k.has('ArrowDown') ? 1 : 0);
        if (E.Q.has('auto')) { ix = 0; iz = phase === 'green' && pt < phaseLen - 0.4 ? 1 : 0; }
        if (phase === 'intro' || phase === 'timeup') { ix = 0; iz = 0; }
        const run = k.has('Shift');
        const top = (run ? 3.4 : 1.6) * st.speed;
        const l = Math.hypot(ix, iz) || 1;
        const tvz = iz / l * top, tvx = -ix / l * top;  // camera looks down +z, so screen-right is -x
        // momentum: running takes longer to stop (balance helps)
        const acc = (run || meP.v > 2 ? 8.5 : 14) * (0.75 + 0.35 * st.balance);
        const dvz = tvz - meP.v, dvx = tvx - meP.vx;
        meP.v += Math.sign(dvz) * Math.min(Math.abs(dvz), acc * dt);
        meP.vx += Math.sign(dvx) * Math.min(Math.abs(dvx), acc * dt);
        meP.z += meP.v * dt; meP.x += meP.vx * dt;
        meP.x = Math.max(-HALF_W, Math.min(HALF_W, meP.x)); meP.z = Math.max(-12, meP.z);
        const sp = Math.hypot(meP.v, meP.vx);
        if (detecting && sp > E.byD(0.35, 0.1)) zap(meP);
        if (meP.z > FINISH + 0.4 && !meP.out) {
          meP.safe = true; meDone = true; E.AU.say('you_pass'); E.AU.sfx.win();
          E.hud.center('<span style="color:#5df0a0">PASSED</span>', 'Press <kbd>Space</kbd> to skip to the end', 3);
          E.hud.hint('<b>Space</b> skip to the end');
        }
        meP.p.speed = sp;
        if (sp > 0.05) { meP.p.setPose(meP.v > 2.2 ? 'run' : 'walk'); meP.p.object.rotation.y = Math.atan2(meP.vx, Math.max(0.01, meP.v)) * (meP.v < 0 ? 0 : 1); stepT.t += dt * sp * 0.9; if (stepT.t > 0.55) { stepT.t = 0; E.AU.sfx.step(true, 0.07 + sp * 0.02); } }
        else meP.p.setPose(phase === 'red' ? 'freeze' : 'idle', { from: true, run: false });
      }
      if (meDone && E.pressed.has(' ') && phase !== 'timeup') { timeLeft = Math.min(timeLeft, 0.01); }
      if (meDone && phase !== 'timeup') E.timeScale = 3;

      // --- NPCs ---
      // spatial hash so 456 people can keep apart cheaply
      const grid = new Map(), key = (x, z) => (Math.floor(x / 0.8) + 100) * 1000 + Math.floor(z / 0.8) + 100;
      for (let i = 1; i < P.length; i++) { const o = P[i]; if (o.out || o.safe) continue; const k = key(o.x, o.z); let b = grid.get(k); if (!b) grid.set(k, b = []); b.push(o); }
      shadowT -= rdt;
      if (shadowT < 0) { shadowT = 0.5; for (const o of P) o.p.mesh.castShadow = o.isMe || o.p.object.position.distanceToSquared(cam.position) < 1300; }
      for (let i = 1; i < P.length; i++) {
        const o = P[i];
        if (o.out) { o.outT += dt; if (o.outT > 0.85 && !o.puffed) { o.puffed = true; if (o.p.object.position.distanceToSquared(cam.position) < 900) dust.puff(V(o.x, 0.2, o.z - 0.8 * (o.panic ? -1 : 1)), 8, 1.2); E.AU.sfx.thud(0.25 * Math.max(0.05, 1 - Math.hypot(o.x - meP.x, o.z - meP.z) / 30)); } if (o.outT < 1.5) o.p.update(dt); continue; }
        if (o.safe) { if (o.z < o.home) { o.z += dt * 1.4; o.p.speed = 1.4; o.p.setPose('walk'); o.p.position.set(o.x, 0, o.z); } else o.p.setPose(Math.sin(o.n) > 0.4 ? 'cheer' : 'idle'); o.p.update(dt); continue; }
        let target = 0;
        if (phase === 'green' && pt > o.react) target = o.speed;
        else if (phase === 'back') target = 0;
        else if (phase === 'turning' && pt < o.stopAt) target = o.speed;
        else if (phase === 'red' && sinceRed < o.stopAt) target = o.speed;
        if (phase === 'green' && timeLeft < 25 && o.fate !== 'slow') target = Math.max(target, 3.4);      // sprint at the end
        // someone fated to slip up must not reach the line first
        if (o.fate === 'caught' && o.z > FINISH - 4 && o.red > redN) o.red = redN + 1;
        if (o.panic && phase === 'red' && pt > o.panicAt) target = -3;
        const dec = o.fate === 'caught' ? (o.run ? 8 : 13) : 22;
        const dv = target - o.v; o.v += Math.sign(dv) * Math.min(Math.abs(dv), dec * dt);
        o.wander += dt * 0.5;
        const sideways = Math.abs(o.v) > 0.2 ? Math.sin(o.wander) * 0.25 : 0;
        // keep apart
        let px = 0;
        const gx = Math.floor(o.x / 0.8) + 100, gz = Math.floor(o.z / 0.8) + 100;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const bucket = grid.get((gx + a) * 1000 + gz + b); if (!bucket) continue; for (const q of bucket) { if (q === o) continue; const dx = o.x - q.x, dz = o.z - q.z; if (Math.abs(dx) < 0.8 && Math.abs(dz) < 0.8) { const d = Math.hypot(dx, dz) || 0.1; px += dx / d * (0.8 - d); } } }
        o.x += (sideways + px * 2) * dt; o.z += o.v * dt;
        o.x = Math.max(-HALF_W, Math.min(HALF_W, o.x));
        // trembling on one leg during red: someone occasionally loses balance
        if (detecting && Math.abs(o.v) > 0.15 && (o.fate === 'caught' || phase === 'timeup')) zap(o);
        if (o.z > FINISH + 0.5) { o.safe = true; }
        o.p.speed = Math.abs(o.v);
        if (Math.abs(o.v) > 0.05) { o.p.setPose(Math.abs(o.v) > 2.0 ? 'run' : 'walk'); o.p.object.rotation.y = o.v < 0 ? Math.PI : 0; }
        else o.p.setPose(phase === 'red' || phase === 'turning' ? 'freeze' : 'idle', { from: true, run: o.run, shake: 1 + o.p.L.age });
        o.p.position.set(o.x, 0, o.z);
        o.p.update(dt);
      }
      meP.p.position.set(meP.x, 0, meP.z); meP.p.update(dt);
      if (meP.out && !meP.puffed && meP.outT > 0.85) { meP.puffed = true; dust.puff(V(meP.x, 0.2, meP.z - 0.8), 16, 1.2); E.AU.sfx.thud(0.6); }
      if (meP.out) meP.outT += dt;
      guards.forEach(g => g.update(dt));
      for (let i = lasers.length - 1; i >= 0; i--) { const l = lasers[i]; l.life -= rdt; if (l.life <= 0) { scene.remove(l.m, l.dot); l.m.geometry.dispose(); lasers.splice(i, 1); } }
      dust.update(dt, cam);

      // --- camera ---
      if (!meP.out) {
        const tgt = meDone ? V(0, 6, FINISH + 6) : V(meP.x * 0.9, 2.3, meP.z - 4.6);
        camPos.lerp(tgt, 1 - Math.exp(-rdt * (meDone ? 1.5 : 6)));
        cam.position.copy(camPos);
        if (meDone) cam.lookAt(0, 0.5, FINISH - 25); else cam.lookAt(meP.x, 1.5, meP.z + 8);
      } else {
        const t = meP.outT;
        camPos.lerp(V(meP.x + 2.2, 1.2 + t * 0.7, meP.z - 2.5 - t * 0.4), 1 - Math.exp(-rdt * 2));
        cam.position.copy(camPos); cam.lookAt(meP.x, 0.3, meP.z - 0.6);
        if (t > 0.05 && t < 0.1) { E.flash('#ff2020', 0.35); E.AU.say('p' + pad(me)); E.hud.center('<span style="color:#ff4a4a">ELIMINATED</span>', `Player ${pad(me)} moved on a red light`, 3.5); E.hud.hint(''); }
        if (t > 4 && !ended) { ended = true; resolve(false); }
      }
      if (outcome && !ended) {
        ended = true;
        const outs = P.filter(o => o.out).length;
        E.hud.center(meP.safe ? '<span style="color:#5df0a0">CLEARED</span>' : '<span style="color:#ff4a4a">ELIMINATED</span>', `${outs} players were eliminated`, 3);
        setTimeout(() => resolve(meP.safe), 3200);
      }
    };
    await E.fade(0, 800);
  });
}
