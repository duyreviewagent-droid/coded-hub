// Prologue: the recruiter at the subway station challenges you to ddakji (딱지치기). Flip his tile to win his card.
import * as THREE from '../../three/three.module.js';
import { concreteMaterial, Dust } from '../world.js';
import { Person, randomLook } from '../people.js';
import { gauge, tile } from './pentathlon.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

function station(scene) {
  scene.background = new THREE.Color('#14161a'); scene.fog = new THREE.Fog('#14161a', 14, 40);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 12), concreteMaterial(10, 105)); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.material.roughness = 0.35; scene.add(floor);
  // platform edge with the yellow safety line and the tracks below
  const edge = new THREE.Mesh(new THREE.BoxGeometry(40, 0.02, 0.4), new THREE.MeshStandardMaterial({ color: '#e8c21a', roughness: 0.6 })); edge.position.set(0, 0.01, -3.4); scene.add(edge);
  const pit = new THREE.Mesh(new THREE.BoxGeometry(40, 1.2, 4), new THREE.MeshStandardMaterial({ color: '#0c0c0e', roughness: 1 })); pit.position.set(0, -0.6, -5.6); scene.add(pit);
  // tiled wall with a station sign (Korean + English, as on real signs)
  const wc = document.createElement('canvas'); wc.width = 1024; wc.height = 256; const g = wc.getContext('2d');
  g.fillStyle = '#d9d6cc'; g.fillRect(0, 0, 1024, 256); g.strokeStyle = 'rgba(0,0,0,.12)'; for (let x = 0; x < 1024; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); } for (let y = 0; y < 256; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(1024, y); g.stroke(); }
  g.fillStyle = '#2a7a3a'; g.fillRect(0, 96, 1024, 26);
  const wt = new THREE.CanvasTexture(wc); wt.colorSpace = THREE.SRGBColorSpace; wt.wrapS = THREE.RepeatWrapping; wt.repeat.set(3, 1);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(40, 4), new THREE.MeshStandardMaterial({ map: wt, roughness: 0.5 })); wall.position.set(0, 2, 4.2); wall.rotation.y = Math.PI; scene.add(wall);
  const sc = document.createElement('canvas'); sc.width = 512; sc.height = 160; const sg = sc.getContext('2d');
  sg.fillStyle = '#1d3f7a'; sg.fillRect(0, 0, 512, 160); sg.fillStyle = '#fff'; sg.textAlign = 'center'; sg.font = 'bold 64px "Apple SD Gothic Neo", sans-serif'; sg.fillText('서울역', 256, 80); sg.font = 'bold 30px Helvetica'; sg.fillText('Seoul Station', 256, 130);
  const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.75), new THREE.MeshStandardMaterial({ map: st, emissive: '#fff', emissiveMap: st, emissiveIntensity: 0.5 })); sign.position.set(-2.5, 2.6, 4.15); sign.rotation.y = Math.PI; scene.add(sign);
  for (let x = -12; x <= 12; x += 8) { const pil = new THREE.Mesh(new THREE.BoxGeometry(0.7, 4, 0.7), concreteMaterial(1, 140)); pil.position.set(x, 2, 2.6); pil.castShadow = true; scene.add(pil); }
  const bench = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 0.5), new THREE.MeshStandardMaterial({ color: '#8a6a4a', roughness: 0.6 })); bench.position.set(3.5, 0.22, 3.6); bench.castShadow = true; scene.add(bench);
  for (let x = -15; x <= 15; x += 5) { const l = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.06, 0.2), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#eef4ff', emissiveIntensity: 2.5 })); l.position.set(x, 3.95, 0.5); scene.add(l); }
  scene.add(new THREE.HemisphereLight('#dfe6f2', '#4a4640', 0.4));
  const key = new THREE.SpotLight('#f4f6ff', 70, 20, 0.7, 0.5, 1.4); key.position.set(1.5, 3.9, 1.5); key.target.position.set(0, 0, 0); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0002; scene.add(key, key.target);
}

export async function play(E) {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.05, 100);
  E.setScene(scene, cam); E.setAO(true, 0.4);
  E.setExposure(1.0); E.setBloom(0.2, 0.9);
  station(scene);
  const dust = new Dust(scene, '#ddd');
  const me = E.person(E.state.num); me.position.set(0, 0, 0.8); me.object.rotation.y = Math.PI; scene.add(me.object);
  const rec = new Person(randomLook(77, { fem: false, h: 1.8, build: 0.25, muscle: 0.2, age: 0.35, hair: 'side', hairC: '#141010', beard: null, glasses: false, skin: '#eac0a2' }), { suit: '#262a33', plain: true, shoe: '#121212' });
  rec.position.set(0, 0, -0.8); scene.add(rec.object);
  // his briefcase
  const bc = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.32, 0.1), new THREE.MeshPhysicalMaterial({ color: '#2a1a10', roughness: 0.35, clearcoat: 0.6 })); bc.position.set(0.5, 0.16, -1.0); bc.castShadow = true; scene.add(bc);
  const blue = tile('#2a62d2'), red = tile('#d23a3a'); scene.add(blue, red);
  let t = 0, camP = V(2.2, 1.6, 1.8), camL = V(0, 0.8, 0);
  E.hud.show(false); E.hud.hint('');
  E.update = (dt, rdt) => { t += dt; me.update(dt); rec.update(dt); dust.update(dt, cam); cam.position.lerp(camP, 1 - Math.exp(-rdt * 2.5)); const l = cam.userData.l || (cam.userData.l = camL.clone()); l.lerp(camL, 1 - Math.exp(-rdt * 3)); cam.lookAt(l); };
  E.AU.music(null);
  const say = (ko, ro, en, d = 3.5) => E.hud.sub(`<span class="ko">${ko}</span> <span class="ro">(${ro})</span><br>“${en}”`, d);
  await E.fade(0, 900);
  say('딱지 한 판 하실래요?', 'Ttakji han pan hasillaeyo?', 'Care for a game of ddakji?');
  rec.setPose('point'); await E.wait(2200); rec.setPose('idle');
  E.panel(`<div class="card" style="margin-top:42vh;max-width:520px"><p>A man in a suit offers you a game of ddakji. Flip his tile and you win his card.</p><button class="btn big" id="play">PLAY</button><button class="btn alt" id="skip">SKIP</button></div>`);
  const choice = await new Promise(r => { document.getElementById('play').onclick = () => r('play'); document.getElementById('skip').onclick = () => r('skip'); if (E.Q.has('auto')) r('play'); });
  E.AU.sfx.click(); E.closePanel();
  if (choice === 'skip') { await E.fade(1, 500); return true; }
  const G = gauge('');
  const zw = E.byD(0.3, 0.12), sp = E.byD(0.8, 1.8);
  let won = false, round = 0;
  while (!won) {
    round++;
    // your throw: slam the blue tile onto his red one
    red.position.set(0, 0.006, 0); red.rotation.set(0, 0.2, 0);
    blue.position.set(0.05, 0.6, 0.35); blue.rotation.set(0.4, 0, 0);
    me.setPose('hands'); camP.set(1.5, 1.2, 0.15); camL.set(0, 0.15, 0);
    E.hud.hint('<b>Space</b> or click when the needle is in the green');
    const hit = await new Promise(res => {
      const a = 0.15 + Math.random() * (0.7 - zw); G.zone(a, zw); G.label('YOUR THROW'); G.show(true);
      let v = 0, dir = 1;
      const old = E.update;
      E.update = (dt, rdt) => { old(dt, rdt); v += dir * dt * sp; if (v > 1) { v = 1; dir = -1; } if (v < 0) { v = 0; dir = 1; } G.needle(v); if (E.pressed.has(' ') || E.mouse.clicked || (E.Q.has('auto') && v > a && v < a + zw)) { E.update = old; res(v >= a && v <= a + zw); } };
    });
    G.show(false); E.hud.hint('');
    for (let k = 0; k < 8; k++) { blue.position.y = 0.6 - k * 0.075; blue.position.z = 0.35 - k * 0.04; await E.wait(16); }
    E.AU.sfx.thump(); dust.puff(V(0, 0.03, 0), 4, 0.2);
    if (hit) {
      for (let k = 0; k <= 14; k++) { red.rotation.x = k / 14 * Math.PI; red.position.y = 0.006 + Math.sin(k / 14 * Math.PI) * 0.2; await E.wait(20); }
      E.AU.sfx.pop(); won = true;
    } else {
      E.AU.sfx.beep(false); E.hud.center('', 'It didn\'t flip', 1.2); await E.wait(900);
      // his turn: he usually flips yours
      blue.position.set(0, 0.006, 0); blue.rotation.set(0, -0.3, 0); red.position.set(-0.05, 0.6, -0.35); red.rotation.set(-0.4, 0, 0);
      rec.setPose('hands'); camP.set(-1.5, 1.2, -0.15); await E.wait(700);
      for (let k = 0; k < 8; k++) { red.position.y = 0.6 - k * 0.075; red.position.z = -0.35 + k * 0.04; await E.wait(16); }
      E.AU.sfx.thump();
      if (Math.random() < E.byD(0.55, 0.85)) {
        for (let k = 0; k <= 14; k++) { blue.rotation.x = k / 14 * Math.PI; blue.position.y = 0.006 + Math.sin(k / 14 * Math.PI) * 0.2; await E.wait(20); }
        say('제가 이겼네요. 한 번 더?', 'Jega igyeonneyo. Han beon deo?', 'I win. One more?', 2.6);
        await E.wait(1800);
      } else { E.hud.center('', 'His throw missed too', 1.2); await E.wait(900); }
      rec.setPose('idle'); me.setPose('idle');
    }
  }
  G.remove();
  me.setPose('cheer'); rec.setPose('idle'); camP.set(1.8, 1.5, 1.6); camL.set(0, 1.0, 0);
  say('축하합니다.', 'Chukahamnida.', 'Congratulations.', 2.5);
  await E.wait(1800);
  // the card: a circle, a triangle and a square, and a phone number
  E.panel(`<div class="card" style="max-width:460px;background:#d9c7a0;color:#3a2a14;border:none"><div style="font-size:64px;letter-spacing:22px;margin:10px 0">○△□</div><p style="color:#3a2a14;font-size:20px;letter-spacing:4px">010-XXXX-XXXX</p><p style="color:#5a4a2a" class="small">He hands you a card and walks away.</p><button class="btn big" id="call">CALL THE NUMBER</button></div>`);
  await new Promise(r => { document.getElementById('call').onclick = r; if (E.Q.has('auto')) r(); });
  E.AU.sfx.click(); E.closePanel();
  E.hud.sub('<span class="ko">이름과 생년월일을 말씀해 주세요.</span><br>“Please say your name and date of birth.”', 3);
  await E.wait(3200);
  await E.fade(1, 700);
  return true;
}
