// Game 4: Marbles (구슬치기). Odd or even (홀짝) against a partner you choose.
import * as THREE from '../../three/three.module.js';
import { stuccoMaterial, concreteMaterial, skyDome, makeGuard } from '../world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const pad = n => String(n).padStart(3, '0');
const MR = 0.017;

function partnerPanel(E) {
  const pool = E.state.alive.slice().sort(() => Math.random() - 0.5).slice(0, 32);   // the players near you
  E.panel(`<div class="card" style="max-width:1080px"><h2>CHOOSE A PARTNER</h2><p>Pick the player you want to team up with. You'll find out why when the game begins.</p>
    <div class="grid" id="pg">${pool.map(n => `<div class="pc" data-n="${n}"><canvas width="72" height="96"></canvas><div class="n">${pad(n)}</div><div class="k">${E.buildName(n)}</div></div>`).join('')}</div></div>`);
  document.querySelectorAll('#pg .pc').forEach(el => E.drawBody(el.querySelector('canvas'), E.look(+el.dataset.n)));
  return new Promise(res => {
    document.querySelectorAll('#pg .pc').forEach(el => el.onclick = () => { E.AU.sfx.click(); E.closePanel(); res(+el.dataset.n); });
    if (E.Q.has('auto')) document.querySelector('#pg .pc').click();
  });
}

function sign(text, sub, w = 2.2, h = 0.6, bg = '#1d4f8f') {
  const c = document.createElement('canvas'); c.width = 512; c.height = 140; const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 512, 140); g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 6; g.strokeRect(6, 6, 500, 128);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = 'bold 62px "Apple SD Gothic Neo", sans-serif'; g.fillText(text, 256, 78);
  g.font = 'bold 22px Helvetica'; g.fillStyle = '#ffe08a'; g.fillText(sub, 256, 118);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: '#fff', emissiveMap: t, emissiveIntensity: 0.25 }));
}

function buildAlley(scene) {
  scene.add(skyDome('#3b2a5a', '#ff9a4a'));
  scene.fog = new THREE.Fog('#d98a5a', 14, 40);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 8), concreteMaterial(10, 125)); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const cols = ['#d9c4a0', '#c9a98a', '#e0d0b8', '#b89a7a', '#cdb79a', '#d4b08c'];
  for (let i = -5; i <= 5; i++) for (const s of [-1, 1]) {
    const w = 3.6, h = 3.2 + ((i * 7 + s * 3) & 3) * 0.4, x = i * w;
    const house = new THREE.Mesh(new THREE.BoxGeometry(w - 0.05, h, 3), stuccoMaterial(cols[(i + 6 + (s > 0 ? 3 : 0)) % 6], 1.5));
    house.position.set(x, h / 2, s * 5); house.castShadow = true; house.receiveShadow = true; scene.add(house);
    // tiled roof edge
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.2, 0.9), new THREE.MeshStandardMaterial({ color: ['#3c5f7a', '#7a3c34', '#4a6a4a'][(i + 9) % 3], roughness: 0.7 }));
    roof.position.set(x, h + 0.05, s * 3.6); roof.rotation.x = s * 0.35; roof.castShadow = true; scene.add(roof);
    // door + warm window
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.9), new THREE.MeshStandardMaterial({ color: ['#5a7aa0', '#7a4a3a', '#3f6a5a'][(i + 7) % 3], roughness: 0.6, metalness: 0.2 }));
    door.position.set(x - 0.8, 0.95, s * 3.49); door.rotation.y = s > 0 ? Math.PI : 0; scene.add(door);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.7), new THREE.MeshStandardMaterial({ color: '#ffcf8a', emissive: '#ffb050', emissiveIntensity: (i + s) % 2 ? 1.2 : 0.1, roughness: 0.2 }));
    win.position.set(x + 0.7, 1.7, s * 3.49); win.rotation.y = s > 0 ? Math.PI : 0; scene.add(win);
  }
  const st = sign('구멍가게', 'CORNER STORE'); st.position.set(-3.6, 2.6, -3.48); scene.add(st);
  const st2 = sign('이발소', 'BARBER SHOP', 1.6, 0.45, '#8f1d2a'); st2.position.set(3.4, 2.4, 3.48); st2.rotation.y = Math.PI; scene.add(st2);
  // lamp post
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4.2, 10), new THREE.MeshStandardMaterial({ color: '#444', metalness: 0.6, roughness: 0.5 })); pole.position.set(2.2, 2.1, -3.1); pole.castShadow = true; scene.add(pole);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#ffd08a', emissiveIntensity: 3 })); bulb.position.set(2.2, 4.1, -2.8); scene.add(bulb);
  const lamp = new THREE.PointLight('#ffc070', 10, 9, 1.6); lamp.position.copy(bulb.position); scene.add(lamp);
  // sunset light low down the alley
  const sun = new THREE.DirectionalLight('#ffab6a', 3.2); sun.position.set(-30, 7, 6); sun.target.position.set(0, 0, 0); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  const c = sun.shadow.camera; c.left = -8; c.right = 8; c.top = 8; c.bottom = -8; c.near = 1; c.far = 80; sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target, new THREE.HemisphereLight('#ffb48a', '#4a3a3a', 0.9));
}

export async function play(E) {
  const me = E.state.num;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.02, 200);
  E.setScene(scene, cam);
  E.setExposure(1.0); E.setBloom(0.3, 0.85);
  buildAlley(scene);
  cam.position.set(3, 1.8, 4); cam.lookAt(0, 0.6, 0);
  const guards = [makeGuard('triangle', 970), makeGuard('square', 971)]; guards[0].position.set(-5, 0, 2.6); guards[1].position.set(5, 0, -2.6); guards[0].object.rotation.y = Math.PI / 2; guards[1].object.rotation.y = -Math.PI / 2; guards.forEach(g => scene.add(g.object));
  let tk = 0; E.update = dt => { tk += dt; cam.position.set(3 + Math.sin(tk * 0.1), 1.8, 4); cam.lookAt(0, 0.6, 0); guards.forEach(g => g.update(dt)); };
  E.hud.show(true); E.hud.stats();
  await E.fade(0, 600);
  const partner = await partnerPanel(E);
  // ---- the two players ----
  const P = E.person(me), Q = E.person(partner);
  P.position.set(0, 0, 0.62); P.object.rotation.y = Math.PI; P.setPose('crouch'); scene.add(P.object);
  Q.position.set(0, 0, -0.62); Q.object.rotation.y = 0; Q.setPose('crouch'); scene.add(Q.object);
  // ---- marbles ----
  const glass = new THREE.MeshPhysicalMaterial({ roughness: 0.04, transmission: 0.92, thickness: 0.02, ior: 1.5, color: '#fff', envMapIntensity: 1.5 });
  const shell = new THREE.InstancedMesh(new THREE.SphereGeometry(MR, 20, 14), glass, 20);
  const core = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(MR * 0.62, 1), new THREE.MeshStandardMaterial({ roughness: 0.3, emissiveIntensity: 0.15 }), 20);
  const hues = ['#e8332a', '#2a7ae8', '#2ab84a', '#f2c021', '#9a3ae8', '#ff7a1a', '#18c8c8'];
  for (let i = 0; i < 20; i++) core.setColorAt(i, new THREE.Color(hues[i % hues.length]));
  shell.castShadow = core.castShadow = true; scene.add(shell, core);
  const owner = Array.from({ length: 20 }, (_, i) => i < 10 ? 'me' : 'them');
  const pos = Array.from({ length: 20 }, () => V(0, 0, 0)), tgt = pos.map(() => V(0, 0, 0)), hidden = Array(20).fill(false);
  const pileSpot = (who, k) => { const a = k * 2.4, r = 0.012 + Math.sqrt(k) * 0.019; const c = who === 'me' ? V(0.16, 0, 0.13) : V(-0.16, 0, -0.13); return V(c.x + Math.cos(a) * r, MR, c.z + Math.sin(a) * r); };
  const handSpot = (who, k) => { const c = who === 'me' ? V(0.08, 0.42, 0.25) : V(-0.04, 0.42, -0.25); return V(c.x + (k % 3 - 1) * 0.022, c.y + Math.floor(k / 3) * 0.02, c.z + ((k * 7) % 3 - 1) * 0.012); };
  const layout = (hand = null, handN = 0) => {
    const cnt = { me: 0, them: 0 }; let hk = 0;
    for (let i = 0; i < 20; i++) {
      const w = owner[i];
      if (hand === w && hk < handN && !hidden[i]) { tgt[i].copy(handSpot(w, hk++)); }
      else tgt[i].copy(pileSpot(w, cnt[w]++));
    }
  };
  layout(); pos.forEach((p, i) => p.copy(tgt[i]));
  const count = w => owner.filter(o => o === w).length;
  const mm = new THREE.Matrix4(), qq = new THREE.Quaternion();
  let showHand = true, handFor = null;
  // ---- UI bar ----
  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;left:50%;bottom:70px;transform:translateX(-50%);pointer-events:auto;background:rgba(10,10,12,.82);border:1px solid rgba(255,255,255,.15);border-radius:14px;padding:16px 24px;text-align:center;min-width:min(460px,92vw);backdrop-filter:blur(8px)';
  document.getElementById('hud').appendChild(bar);
  const say = (ko, ro, en, dur = 2.6) => E.hud.sub(`<span class="ko">${ko}</span> <span class="ro">${ro}</span><br>“${en}”`, dur);
  const ask = html => new Promise(res => { bar.innerHTML = html; bar.style.display = 'block'; bar.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { E.AU.sfx.click(); res(b.dataset.a); }); });
  const numberPicker = (title, max, extra = '') => new Promise(res => {
    let n = Math.min(max, 1 + Math.floor(Math.random() * Math.min(3, max)));
    const draw = () => { bar.innerHTML = `<div class="small" style="letter-spacing:2px">${title}</div><div class="mrow"><button class="btn alt" data-d="-1">−</button><span class="num">${n}</span><button class="btn alt" data-d="1">+</button></div>${extra}<button class="btn" data-go="1">OK</button>`; bar.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { n = Math.max(1, Math.min(max, n + +b.dataset.d)); E.AU.sfx.marble(); draw(); }); bar.querySelector('[data-go]').onclick = () => { E.AU.sfx.click(); res(n); }; };
    draw();
    if (E.Q.has('auto')) setTimeout(() => bar.querySelector('[data-go]').click(), 300);
  });
  const status = () => E.hud.hint(`You <b>${count('me')}</b> marbles · Player ${pad(partner)} <b>${count('them')}</b> marbles`);
  const transfer = (from, to, n) => { let k = 0; for (let i = 19; i >= 0 && k < n; i--) if (owner[i] === from) { owner[i] = to; k++; } E.AU.sfx.rattle(4 + n); };
  // the partner reads you a little: if you keep hiding odd numbers, they lean odd
  const hist = [];
  let t = 0; const camP = V(2.3, 1.2, 0.5), camL = V(0, 0.45, 0);
  E.update = (dt) => {
    t += dt;
    for (let i = 0; i < 20; i++) {
      pos[i].lerp(tgt[i], 1 - Math.exp(-dt * 7));
      const vis = !(handFor && owner[i] === handFor && tgt[i].y > 0.1 && !showHand);
      mm.compose(pos[i], qq.setFromEuler(new THREE.Euler(i, i * 2, 0)), vis ? V(1, 1, 1) : V(0, 0, 0));
      shell.setMatrixAt(i, mm); core.setMatrixAt(i, mm);
    }
    shell.instanceMatrix.needsUpdate = core.instanceMatrix.needsUpdate = true;
    P.update(dt); Q.update(dt); guards.forEach(g => g.update(dt));
    const close = handFor && showHand;
    const hs = handFor ? handSpot(handFor, 0) : V(0, 0, 0);
    camP.lerp(close ? V(hs.x + 0.75, hs.y + 0.25, hs.z + 0.35) : V(3.3 + Math.sin(t * 0.2) * 0.1, 1.75, 0.7), 1 - Math.exp(-dt * 3));
    camL.lerp(close ? hs : V(0, 0.62, 0), 1 - Math.exp(-dt * 3));
    cam.position.copy(camP); cam.lookAt(camL);
  };
  E.AU.music('waltz'); E.AU.say('begin');
  say('홀짝 할래요?', '(Holjjak hallaeyo?)', 'Want to play odd or even?', 3);
  await E.wait(1500);
  status();
  let round = 0;
  const MAX = 24;
  while (count('me') > 0 && count('them') > 0 && round < MAX) {
    round++;
    const myTurn = round % 2 === 0;    // they hide first
    if (!myTurn) {
      // partner hides
      const k = 1 + Math.floor(Math.random() * Math.min(count('them'), 6));
      handFor = 'them'; showHand = false; layout('them', k); Q.setPose('hands'); E.AU.sfx.rattle(k);
      say('홀, 짝?', '(Hol, jjak?)', 'Odd or even?');
      const g = E.Q.has('auto') ? (Math.random() < 0.5 ? 'odd' : 'even') : await ask(`<div class="small" style="letter-spacing:2px">PLAYER ${pad(partner)} IS HIDING MARBLES IN A FIST</div><p style="margin:6px 0 10px">Guess:</p><button class="btn" data-a="odd">ODD (홀)</button><button class="btn" data-a="even">EVEN (짝)</button>`);
      const b = await numberPicker(`HOW MANY DO YOU BET? (you have ${count('me')})`, Math.min(count('me'), count('them')));
      bar.style.display = 'none';
      E.hud.sub(`You bet <b>${b}</b> on <b>${g.toUpperCase()}</b>…`, 1.6);
      await E.wait(1300);
      showHand = true; E.AU.sfx.marble();
      const right = (k % 2 === 1) === (g === 'odd');
      await E.wait(900);
      E.hud.center(`${k}`, right ? `${k % 2 ? 'Odd' : 'Even'} — you win ${b}` : `${k % 2 ? 'Odd' : 'Even'} — you lose ${b}`, 1.8);
      if (right) { E.AU.sfx.win(); transfer('them', 'me', b); } else { E.AU.sfx.lose(); transfer('me', 'them', b); }
    } else {
      // you hide
      const max = count('me');
      const k = await numberPicker(`HOW MANY DO YOU HIDE IN YOUR FIST? (you have ${max})`, max);
      bar.style.display = 'none';
      hist.push(k % 2);
      handFor = 'me'; showHand = false; layout('me', k); P.setPose('hands'); E.AU.sfx.rattle(k);
      await E.wait(1000);
      const oddLean = hist.length > 2 ? hist.reduce((a, b) => a + b, 0) / hist.length : 0.5;
      let g = Math.random() < 0.35 + oddLean * 0.3 ? 'odd' : 'even';
      if (Math.random() < E.byD(0, 0.3)) g = k % 2 ? 'odd' : 'even';   // harder partners read you better
      const b = Math.max(1, Math.min(count('them'), count('me'), Math.round(1 + Math.random() * Math.min(5, count('them') - 1))));
      if (g === 'odd') say(`홀! ${b}개.`, `(Hol! ${b}-gae.)`, `Odd! I bet ${b}.`); else say(`짝! ${b}개.`, `(Jjak! ${b}-gae.)`, `Even! I bet ${b}.`);
      await E.wait(2000);
      showHand = true; E.AU.sfx.marble();
      const right = (k % 2 === 1) === (g === 'odd');
      await E.wait(800);
      E.hud.center(`${k}`, right ? `They guessed right — you lose ${b}` : `They guessed wrong — you win ${b}`, 1.8);
      if (right) { E.AU.sfx.lose(); transfer('me', 'them', b); } else { E.AU.sfx.win(); transfer('them', 'me', b); }
    }
    await E.wait(900);
    handFor = null; layout(); P.setPose('crouch'); Q.setPose('crouch'); status();
    await E.wait(700);
  }
  bar.remove();
  const won = count('them') === 0 || (round >= MAX && count('me') > count('them'));
  if (round >= MAX && count('me') !== 0 && count('them') !== 0) { E.AU.say('timeup'); E.hud.center('TIME UP', 'Whoever has fewer marbles is out', 2.5); await E.wait(2600); }
  // the other pairs: one of each is out
  const others = E.state.alive.filter(n => n !== partner).sort(() => Math.random() - 0.5);
  const elim = []; for (let i = 0; i + 1 < others.length; i += 2) elim.push(others[i]);
  if (won) {
    E.eliminate([partner, ...elim]);
    Q.setPose('sad'); P.setPose('idle');
    say('괜찮아. 고마워.', '(Gwaenchana. Gomawo.)', 'It\'s okay. Thank you.', 3.5);
    E.AU.say('p' + pad(partner));
    E.hud.center('<span style="color:#5df0a0">YOU WIN</span>', `You took all of Player ${pad(partner)}'s marbles`, 3);
    await E.wait(3800);
    return true;
  }
  P.setPose('sad'); Q.setPose('idle');
  E.eliminate(elim);
  E.AU.say('p' + pad(me));
  E.hud.center('<span style="color:#ff4a4a">ELIMINATED</span>', 'You ran out of marbles', 3);
  await E.wait(3500);
  return false;
}
