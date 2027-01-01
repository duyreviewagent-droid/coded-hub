// Season 2, game 2: Six-Legged Pentathlon. Five tied-together players, five traditional games.
import * as THREE from '../../three/three.module.js';
import { concreteMaterial, makeGuard, Dust, youTag } from '../world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const pad = n => String(n).padStart(3, '0');
const ST = [0, 9, 18, 27, 36];
const NAMES = [['딱지치기', 'Ddakjichigi', 'Ddakji — flip the tile'], ['비석치기', 'Biseokchigi', 'Flying stone'], ['공기놀이', 'Gonggi-nori', 'Gonggi — jacks'], ['팽이치기', 'Paengichigi', 'Spinning top'], ['제기차기', 'Jegichagi', 'Jegi — kick the shuttlecock']];

/** a timing gauge: a needle sweeps a bar; returns { el, set(zoneStart, zoneW), needle(v) } */
export function gauge(label) {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:50%;bottom:110px;transform:translateX(-50%);width:420px;pointer-events:none;text-align:center';
  el.innerHTML = `<div style="font-size:12px;letter-spacing:3px;margin-bottom:6px;text-shadow:0 1px 3px #000" class="gl">${label}</div><div style="position:relative;height:22px;background:rgba(0,0,0,.65);border:1px solid rgba(255,255,255,.3);border-radius:11px;overflow:hidden"><div class="gz" style="position:absolute;top:0;bottom:0;background:linear-gradient(#5df0a0,#2ab070)"></div><div class="gn" style="position:absolute;top:-2px;bottom:-2px;width:4px;background:#fff;box-shadow:0 0 8px #fff"></div></div>`;
  document.getElementById('hud').appendChild(el);
  return {
    el, label(t) { el.querySelector('.gl').innerHTML = t; },
    zone(a, w) { const z = el.querySelector('.gz'); z.style.left = a * 100 + '%'; z.style.width = w * 100 + '%'; },
    needle(v) { el.querySelector('.gn').style.left = `calc(${v * 100}% - 2px)`; },
    show(on) { el.style.display = on ? 'block' : 'none'; }, remove() { el.remove(); },
  };
}

export function tile(color) {
  // a folded paper ddakji: a square with a crossed fold
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, 128, 128); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(128, 128); g.moveTo(128, 0); g.lineTo(0, 128); g.stroke();
  for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.08})`; g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.012, 0.14), new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 }));
  m.castShadow = true; return m;
}

export async function play(E) {
  const me = E.state.num;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.05, 300);
  E.setScene(scene, cam);
  E.setExposure(1.0); E.setBloom(0.2, 0.9);
  scene.background = new THREE.Color('#d9e6ef'); scene.fog = new THREE.Fog('#d9e6ef', 30, 90);
  // a sports hall: blue running track painted on a pale floor
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 60), concreteMaterial(12, 175)); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.material.roughness = 0.6; scene.add(floor);
  const track = new THREE.Mesh(new THREE.PlaneGeometry(52, 4), new THREE.MeshStandardMaterial({ color: '#3d74c4', roughness: 0.7 })); track.rotation.x = -Math.PI / 2; track.position.set(18, 0.005, 0); track.receiveShadow = true; scene.add(track);
  for (const z of [-2, 2]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(52, 0.08), new THREE.MeshBasicMaterial({ color: '#fff' })); l.rotation.x = -Math.PI / 2; l.position.set(18, 0.008, z); scene.add(l); }
  const pastel = ['#f7a9c4', '#ffe08a', '#a8e0b6', '#9fd3f0', '#d5b4f0'];
  ST.forEach((x, i) => { const pad_ = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.02, 48), new THREE.MeshStandardMaterial({ color: pastel[i], roughness: 0.7 })); pad_.position.set(x, 0.01, 3.4); pad_.receiveShadow = true; scene.add(pad_); });
  const sun = new THREE.DirectionalLight('#fff', 2.6); sun.position.set(10, 30, 15); sun.target.position.set(18, 0, 0); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera; sc.left = -30; sc.right = 30; sc.top = 20; sc.bottom = -20; sc.far = 80; sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.02; scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight('#f2f6ff', '#9a9080', 1.1));
  const guards = []; for (let i = 0; i < 5; i++) { const g = makeGuard(['circle', 'triangle', 'square'][i % 3], 1000 + i); g.position.set(ST[i] + 2.6, 0, 6.2); g.object.rotation.y = Math.PI; scene.add(g.object); guards.push(g); }
  const dust = new Dust(scene, '#eee');
  // ---- the team, tied at the ankles ----
  const mates = E.state.alive.slice().sort(() => Math.random() - 0.5).slice(0, 4);
  const team = [mates[0], mates[1], me, mates[2], mates[3]].filter(n => n !== undefined);
  const ppl = team.map((n, i) => { const p = E.person(n); p.setPose('idle'); scene.add(p.object); return p; });
  const ties = [];
  for (let i = 0; i < ppl.length - 1; i++) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 8), new THREE.MeshStandardMaterial({ color: '#c8a46a', roughness: 0.9 })); t.rotation.z = Math.PI / 2; scene.add(t); ties.push(t); }
  const tag = youTag(); scene.add(tag);
  const meP = ppl[team.indexOf(me)];
  let teamX = -6;
  const placeTeam = (moving, dt) => {
    ppl.forEach((p, i) => { p.position.set(teamX + (i - 2) * 0.55 * 0 , 0, (i - (ppl.length - 1) / 2) * 0.55); p.object.rotation.y = Math.PI / 2; p.speed = moving ? 1.0 : 0; p.setPose(moving ? 'walk' : 'idle'); p.update(dt); });
    ties.forEach((t, i) => { t.position.set(teamX, 0.12, (i + 0.5 - (ppl.length - 1) / 2) * 0.55); t.rotation.set(Math.PI / 2, 0, 0); });
    tag.position.set(meP.position.x, meP.dims.h + 0.4, meP.position.z);
  };
  // ---- station props ----
  const props = new THREE.Group(); scene.add(props);
  const camP = V(-12, 4, 8), camL = V(-6, 1, 0);
  let timeLeft = Math.round(E.byD(330, 150)), t = 0, over = false;
  E.hud.show(true); E.hud.stats();
  E.AU.music('tension'); E.AU.say('begin');
  const G = gauge('');
  G.show(false);
  let tick = () => { };
  E.update = (dt, rdt) => {
    t += dt; if (!over) timeLeft -= dt; E.hud.timer(timeLeft);
    tick(dt, rdt);
    guards.forEach(g => g.update(dt)); dust.update(dt, cam);
    cam.position.lerp(camP, 1 - Math.exp(-rdt * 2.5)); const l = cam.userData.l || (cam.userData.l = camL.clone()); l.lerp(camL, 1 - Math.exp(-rdt * 3)); cam.lookAt(l);
    if (!over && timeLeft <= 0) { over = true; }
  };
  await E.fade(0, 700);
  const auto = E.Q.has('auto');
  const press = () => E.pressed.has(' ') || E.mouse.clicked || (auto && Math.random() < 0.06);
  /** sweep a needle; resolves with whether Space was pressed inside the zone */
  const sweep = (label, zoneW, speed, z0 = null) => new Promise(res => {
    const a = z0 ?? (0.15 + Math.random() * (0.7 - zoneW)); G.zone(a, zoneW); G.label(label); G.show(true);
    let v = 0, dir = 1;
    tick = dt => { placeTeam(false, dt); v += dir * dt * speed; if (v > 1) { v = 1; dir = -1; } if (v < 0) { v = 0; dir = 1; } G.needle(v); if (over) { tick = () => placeTeam(false, 0); res(false); } else if (press() && (!auto || Math.abs(v - (a + zoneW / 2)) < zoneW / 2)) { tick = d => placeTeam(false, d); res(v >= a && v <= a + zoneW); } };
  });
  const walkTo = x => new Promise(res => {
    E.hud.hint('Hold <b>W</b> to walk together (keep in step!)');
    camP.set(x - 8, 4, 9); camL.set(x - 2, 0.8, 0);
    tick = dt => {
      const go = E.keys.has('w') || E.keys.has('ArrowUp') || auto;
      if (go) { teamX = Math.min(x, teamX + dt * 1.3); if (Math.random() < dt * 3) E.AU.sfx.step(false, 0.08); }
      placeTeam(go && teamX < x, dt);
      if (teamX >= x || over) { E.hud.hint(''); res(); }
    };
  });
  const zw = E.byD(0.26, 0.09), sp = E.byD(0.9, 2.2);
  let ok = true;
  for (let s = 0; s < 5 && ok && !over; s++) {
    await walkTo(ST[s] - 0.6);
    if (over) break;
    const [ko, ro, en] = NAMES[s];
    E.hud.sub(`<span class="ko">${ko}</span> <span class="ro">(${ro})</span><br>“${en}”`, 3);
    E.hud.center(`STATION ${s + 1}`, en, 1.6);
    props.clear();
    const sx = ST[s], sz = 3.4;
    camP.set(sx + 1.6, 1.6, sz + 2.4); camL.set(sx, 0.2, sz);
    let done = false;
    if (s === 0) { // ddakji: slam your tile to flip theirs
      const theirs = tile('#d23a3a'); theirs.position.set(sx, 0.006, sz); props.add(theirs);
      const mine = tile('#2a62d2'); props.add(mine);
      while (!done && !over) {
        mine.position.set(sx + 0.1, 0.7, sz + 0.1); mine.rotation.set(0.3, 0, 0);
        E.hud.hint('<b>Space</b> when the needle is in the green: slam!');
        const hit = await sweep('POWER', zw, sp);
        if (over) break;
        // slam down
        for (let k = 0; k < 8; k++) { mine.position.y = 0.7 - k * 0.085; await E.wait(16); }
        E.AU.sfx.thump(); dust.puff(V(sx, 0.05, sz), 4, 0.2);
        if (hit) { for (let k = 0; k <= 12; k++) { theirs.rotation.x = k / 12 * Math.PI; theirs.position.y = 0.006 + Math.sin(k / 12 * Math.PI) * 0.15; await E.wait(20); } E.AU.sfx.pop(); done = true; }
        else { E.hud.center('', 'It didn\'t flip — try again', 1); E.AU.sfx.beep(false); await E.wait(500); }
      }
    } else if (s === 1) { // flying stone: aim then power
      const target = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 0.06), new THREE.MeshStandardMaterial({ color: '#9a948a', roughness: 0.9 })); target.position.set(sx + 3.6, 0.16, sz); target.castShadow = true; props.add(target);
      const stone = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.12), target.material); stone.castShadow = true; props.add(stone);
      camP.set(sx - 1.2, 1.4, sz + 1.6); camL.set(sx + 2.4, 0.2, sz);
      while (!done && !over) {
        stone.position.set(sx, 0.9, sz + 0.2); target.rotation.set(0, Math.PI / 2, 0); target.position.y = 0.16;
        E.hud.hint('<b>Space</b> to set the aim, then the power');
        const aim = await sweep('AIM', zw * 1.2, sp * 1.1, 0.5 - zw * 0.6); if (over) break;
        const pow = await sweep('POWER', zw * 1.2, sp * 1.3); if (over) break;
        G.show(false); E.AU.sfx.whoosh(0.6);
        const miss = !(aim && pow), off = miss ? (Math.random() < 0.5 ? -1 : 1) * 0.6 : 0;
        for (let k = 0; k <= 30; k++) { const f = k / 30; stone.position.set(sx + f * 3.6, 0.9 * (1 - f) + Math.sin(f * Math.PI) * 0.7, sz + 0.2 + f * (off - 0.2)); stone.rotation.y = f * 9; await E.wait(16); }
        if (!miss) { E.AU.sfx.thud(0.4); for (let k = 0; k <= 10; k++) { target.rotation.z = -k / 10 * Math.PI / 2; target.position.y = 0.16 - k / 10 * 0.12; await E.wait(20); } done = true; }
        else { E.AU.sfx.land(); E.hud.center('', 'Missed — try again', 1); await E.wait(500); }
      }
    } else if (s === 2) { // gonggi: toss and catch, several in a row
      const stones = []; for (let i = 0; i < 5; i++) { const g = new THREE.Mesh(new THREE.IcosahedronGeometry(0.018, 1), new THREE.MeshStandardMaterial({ color: pastel[i], roughness: 0.4 })); g.position.set(sx + (i - 2) * 0.06, 0.02, sz); g.castShadow = true; props.add(g); stones.push(g); }
      camP.set(sx + 0.7, 0.9, sz + 0.9); camL.set(sx, 0.2, sz);
      const need = Math.round(E.byD(2, 3));
      let row = 0;
      while (row < need && !over) {
        E.hud.hint(`Catch the stone: <b>Space</b> in the green (${row}/${need})`);
        const st_ = stones[row % 5]; st_.position.y = 0.5;
        const hit = await sweep('CATCH', Math.min(0.5, zw * 1.9), sp * 0.8); if (over) break;
        if (hit) { row++; E.AU.sfx.tink(); st_.position.set(sx - 0.2 + row * 0.04, 0.3, sz + 0.15); }
        else { row = Math.max(0, row - 1); E.AU.sfx.marble(); st_.position.set(sx + ((row % 5) - 2) * 0.06, 0.02, sz); E.hud.center('', 'Dropped one — keep going', 1); await E.wait(400); }
      }
      done = row >= need;
    } else if (s === 3) { // spinning top: wind up, release in the zone, spin long enough
      const top = new THREE.Group(); const body = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.12, 24), new THREE.MeshStandardMaterial({ color: '#c0392b', roughness: 0.4 })); body.rotation.x = Math.PI; body.position.y = 0.06; top.add(body);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 24), new THREE.MeshStandardMaterial({ color: '#f1c40f', roughness: 0.4 })); cap.position.y = 0.125; top.add(cap); body.castShadow = true; props.add(top);
      camP.set(sx + 0.9, 0.8, sz + 1.0); camL.set(sx, 0.1, sz);
      while (!done && !over) {
        top.position.set(sx, 0.6, sz); top.rotation.set(0, 0, 0);
        E.hud.hint('<b>Space</b> in the green to throw the top');
        const hit = await sweep('THROW', zw, sp * 1.2); if (over) break;
        G.show(false); E.AU.sfx.whoosh(0.4);
        for (let k = 0; k < 10; k++) { top.position.y = 0.6 - k * 0.06; await E.wait(16); }
        top.position.y = 0; E.AU.sfx.tink();
        const spin = hit ? 3.6 + Math.random() : 0.8 + Math.random() * 1.5; let tt = 0;
        while (tt < spin) { tt += 0.016; const w = Math.max(0, 1 - tt / spin); top.rotation.y += 0.6 * w + 0.05; top.rotation.z = (1 - w) * 0.35 * Math.sin(tt * 9); E.hud.center('', `Spinning ${tt.toFixed(1)} s`, 0.2); await E.wait(16); }
        top.rotation.z = 1.2; E.AU.sfx.tink();
        if (spin >= 3) done = true; else { E.hud.center('', 'It fell over too soon — try again', 1); await E.wait(500); }
      }
    } else { // jegi: kick it up several times in a row
      const jegi = new THREE.Group(); const base = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.012, 12), new THREE.MeshStandardMaterial({ color: '#d4a017', metalness: 0.6, roughness: 0.4 })); jegi.add(base);
      for (let i = 0; i < 8; i++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.12), new THREE.MeshStandardMaterial({ color: pastel[i % 5], side: THREE.DoubleSide })); f.position.y = 0.06; f.rotation.y = i / 8 * Math.PI; jegi.add(f); }
      props.add(jegi);
      camP.set(meP.position.x + 2.2, 1.3, meP.position.z + 2.2); camL.set(meP.position.x, 0.6, meP.position.z);
      const need = Math.round(E.byD(1, 3)); let row = 0;
      while (row < need && !over) {
        E.hud.hint(`Kick it: <b>Space</b> when it drops into the green (${row}/${need})`);
        jegi.position.set(meP.position.x + 0.3, 1.6, meP.position.z);
        const hit = await sweep('KICK', Math.min(0.5, zw * 1.9), sp * 0.8); if (over) break;
        if (hit) { row++; E.AU.sfx.pop(); for (let k = 0; k < 12; k++) { jegi.position.y = 0.3 + Math.sin(k / 12 * Math.PI) * 1.2; await E.wait(16); } }
        else { row = Math.max(0, row - 1); E.AU.sfx.land(); jegi.position.y = 0.01; E.hud.center('', 'It hit the floor — try again', 1); await E.wait(500); }
      }
      done = row >= need;
    }
    G.show(false); E.hud.hint('');
    if (done) { E.AU.sfx.bell(); E.hud.center(`<span style="color:#5df0a0">${s + 1} / 5 CLEARED</span>`, '', 1.4); ppl.forEach(p => p.setPose('cheer')); await E.wait(1200); }
    else ok = false;
  }
  G.remove();
  tick = d => { ppl.forEach(p => p.update(d)); };
  // other teams: about a third run out of time
  const others = E.state.alive.filter(n => !team.includes(n)).sort(() => Math.random() - 0.5);
  const failed = []; for (let i = 0; i + 4 < others.length; i += 5) if (Math.random() < E.byD(0.22, 0.4)) failed.push(...others.slice(i, i + 5));
  if (!over && ok) {
    over = true;
    E.eliminate(failed);
    E.AU.say('you_pass'); E.AU.sfx.win();
    ppl.forEach(p => p.setPose('cheer'));
    E.hud.center('<span style="color:#5df0a0">ALL FIVE CLEARED</span>', `Your team finished with ${Math.floor(timeLeft)} s left`, 3);
    await E.wait(3500);
    return true;
  }
  E.AU.sfx.buzzer(); E.AU.say('timeup');
  E.eliminate(failed.concat(team.filter(n => n !== me)));
  ppl.forEach(p => p.setPose('sad'));
  E.hud.center('<span style="color:#ff4a4a">TIME UP</span>', 'Your team didn\'t finish all five games', 3);
  await E.wait(1500); E.AU.say('p' + pad(me));
  await E.wait(2500);
  return false;
}
