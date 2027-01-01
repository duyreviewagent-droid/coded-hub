// Season 2, game 3: Mingle (둥글게 둥글게). Ride the carousel; when a number is called, get into a room
// with exactly that many people.
import * as THREE from '../../three/three.module.js';
import { concreteMaterial, stuccoMaterial, makeGuard, youTag } from '../world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const pad = n => String(n).padStart(3, '0');
const PLAT = 9, WALL = 21, DOORS = 40;
const KO = { 2: ['둘', 'Dul', 'Two'], 3: ['셋', 'Set', 'Three'], 4: ['넷', 'Net', 'Four'], 5: ['다섯', 'Daseot', 'Five'], 6: ['여섯', 'Yeoseot', 'Six'], 7: ['일곱', 'Ilgop', 'Seven'], 8: ['여덟', 'Yeodeol', 'Eight'], 9: ['아홉', 'Ahop', 'Nine'], 10: ['열', 'Yeol', 'Ten'] };

function countSprite() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); s.scale.set(1.3, 0.65, 1);
  s.set = (txt, col) => { const g = c.getContext('2d'); g.clearRect(0, 0, 128, 64); g.fillStyle = 'rgba(0,0,0,.7)'; g.beginPath(); g.roundRect(4, 4, 120, 56, 10); g.fill(); g.fillStyle = col; g.font = 'bold 36px Helvetica'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 64, 34); t.needsUpdate = true; };
  return s;
}

export async function play(E) {
  const me = E.state.num;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 300);
  E.setScene(scene, cam); E.setAO(E.state.alive.length < 120);
  E.setExposure(1.0); E.setBloom(0.2, 0.95);
  scene.background = new THREE.Color('#1a1020'); scene.fog = new THREE.Fog('#1a1020', 30, 70);
  // round hall, pastel striped walls, the carousel in the middle
  const floor = new THREE.Mesh(new THREE.CircleGeometry(WALL + 1, 64), concreteMaterial(10, 120)); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.material.roughness = 0.4; scene.add(floor);
  const wc = document.createElement('canvas'); wc.width = 1024; wc.height = 64; const wg = wc.getContext('2d'); ['#f7a9c4', '#9fd3f0', '#ffe08a', '#a8e0b6', '#d5b4f0'].forEach((c, i, a) => { for (let k = i; k < 40; k += a.length) { wg.fillStyle = c; wg.fillRect(k * 25.6, 0, 25.6, 64); } });
  const wt = new THREE.CanvasTexture(wc); wt.colorSpace = THREE.SRGBColorSpace;
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(WALL + 0.3, WALL + 0.3, 7, 64, 1, true), new THREE.MeshStandardMaterial({ map: wt, side: THREE.BackSide, roughness: 0.8 })); wall.position.y = 3.5; wall.receiveShadow = true; scene.add(wall);
  const plat = new THREE.Group(); scene.add(plat);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(PLAT, PLAT, 0.3, 64), new THREE.MeshStandardMaterial({ color: '#d94f7a', roughness: 0.5 })); disc.position.y = 0.15; disc.receiveShadow = true; disc.castShadow = true; plat.add(disc);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(PLAT - 0.15, PLAT - 0.15, 0.02, 64), new THREE.MeshStandardMaterial({ color: '#c98aa0', roughness: 0.6 })); top.position.y = 0.31; top.receiveShadow = true; plat.add(top);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 8, 24), new THREE.MeshStandardMaterial({ color: '#e8c24a', metalness: 0.7, roughness: 0.3 })); pole.position.y = 4; plat.add(pole);
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(4, 2, 24), new THREE.MeshStandardMaterial({ color: '#f7a9c4', roughness: 0.6 })); canopy.position.y = 8.6; plat.add(canopy);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, b = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#ffd890', emissiveIntensity: 3 })); b.position.set(Math.sin(a) * 3.8, 7.7, Math.cos(a) * 3.8); plat.add(b); }
  // doors
  const doors = [];
  for (let i = 0; i < DOORS; i++) {
    const a = i / DOORS * Math.PI * 2, x = Math.sin(a) * WALL, z = Math.cos(a) * WALL;
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = a + Math.PI; scene.add(g);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.6, 0.2), new THREE.MeshStandardMaterial({ color: '#f4f0e8', roughness: 0.6 })); frame.position.y = 1.3; g.add(frame);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 0.08), new THREE.MeshStandardMaterial({ color: ['#3a6ae8', '#e83a5a', '#2ab070', '#e8a53a'][i % 4], roughness: 0.5 })); door.position.set(0, 1.1, -0.08); g.add(door);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.3), new THREE.MeshBasicMaterial({ color: '#fff' })); plate.position.set(0, 2.85, -0.11); plate.rotation.y = Math.PI; g.add(plate);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#40ff80', emissiveIntensity: 0 })); lamp.position.set(0, 3.1, -0.12); g.add(lamp);
    const cs = countSprite(); cs.position.set(x * 0.9, 3.6, z * 0.9); scene.add(cs); cs.visible = false;
    doors.push({ i, pos: V(x * 0.94, 0, z * 0.94), door, lamp, cs, n: 0, open: false, members: [] });
  }
  scene.add(new THREE.HemisphereLight('#ffd8e8', '#302030', 0.45));
  const key = new THREE.SpotLight('#fff0e0', 260, 50, 0.9, 0.5, 1.4); key.position.set(0, 22, 0); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0003; scene.add(key);
  for (let i = 0; i < 4; i++) { const p = new THREE.PointLight(['#ff8ab0', '#8ad0ff', '#ffe08a', '#a8ffb0'][i], 18, 30, 1.6); const a = i / 4 * Math.PI * 2; p.position.set(Math.sin(a) * 11, 5, Math.cos(a) * 11); scene.add(p); }
  const guards = []; for (let i = 0; i < 4; i++) { const g = makeGuard(['circle', 'triangle', 'square', 'circle'][i], 1010 + i); const a = (i + 0.5) / 4 * Math.PI * 2; g.position.set(Math.sin(a) * (WALL - 1.2), 0, Math.cos(a) * (WALL - 1.2)); g.object.rotation.y = a + Math.PI; scene.add(g.object); guards.push(g); }
  // people
  const all = [me, ...E.state.alive];
  const P = all.map((n, i) => {
    const p = E.person(n); scene.add(p.object);
    const a = i / all.length * Math.PI * 2 + Math.random() * 0.1, r = 2 + Math.random() * (PLAT - 2.6);
    return { p, n, isMe: n === me, lx: Math.sin(a) * r, lz: Math.cos(a) * r, x: 0, z: 0, room: null, target: null, delay: 0, speed: 2.6 + Math.random() * 1.4, inside: false, out: false };
  });
  const meO = P[0];
  const tag = youTag(); scene.add(tag);
  let ang = 0, spin = 0, phase = 'spin', pt = 0, phaseLen = 10, N = 4, timeLeft = 0, round = 0, rounds = Math.round(E.byD(2, 3)), ended = false, outcome = null;
  const st = E.stats();
  E.hud.show(true); E.hud.stats();
  E.hud.hint('<b>W A S D</b> move · <b>Shift</b> run · walk into a door to enter the room');
  const camP = V(0, 10, -12);
  const resetRound = () => {
    round++; phase = 'spin'; pt = 0; phaseLen = 7 + Math.random() * 6; spin = 0;
    doors.forEach(d => { d.n = 0; d.members = []; d.open = false; d.lamp.material.emissiveIntensity = 0; d.cs.visible = false; d.door.position.x = 0; });
    const alive = P.filter(o => !o.out);
    alive.forEach((o, i) => { const a = i / alive.length * Math.PI * 2 + Math.random() * 0.2, r = 2 + Math.random() * (PLAT - 2.6); o.lx = Math.sin(a) * r; o.lz = Math.cos(a) * r; o.inside = false; o.room = null; o.target = null; o.p.object.visible = true; });
    E.AU.music('mingle');
    E.hud.center(`ROUND ${round}`, 'Round and round…', 2);
  };
  const call = () => {
    const alive = P.filter(o => !o.out).length;
    // a number that leaves some players out, but not everyone
    const minN = Math.max(2, Math.ceil(alive * 1.05 / DOORS)); const opts = []; for (let k = minN; k <= Math.min(10, minN + 4); k++) if (alive % k !== 0 || alive <= 6) opts.push(k);
    N = opts.length ? opts[Math.floor(Math.random() * opts.length)] : 2;
    phase = 'call'; pt = 0; timeLeft = E.byD(40, 18);
    E.AU.music(null); E.AU.sfx.bell();
    setTimeout(() => E.AU.clip(`voice/k/n${N}.m4a`), 300);
    const [ko, ro, en] = KO[N];
    E.hud.sub(`<span class="ko">${ko}!</span> <span class="ro">(${ro}!)</span><br>“${en}!”`, 4);
    E.hud.center(`<span style="color:#ffd65a">${N}</span>`, `Get in a room with exactly ${N}`, 3);
    doors.forEach(d => { d.open = true; d.cs.visible = true; d.cs.set(`0/${N}`, '#fff'); d.door.position.x = 0.7; });
    E.AU.sfx.crowd(0.06, 2);
    // NPCs form groups by who is near; leftovers try anyway
    const npcs = P.filter(o => !o.out && !o.isMe).sort((a, b) => Math.atan2(a.x, a.z) - Math.atan2(b.x, b.z));
    const free = doors.slice().sort(() => Math.random() - 0.5);
    for (let i = 0; i < npcs.length; i += N) {
      const grp = npcs.slice(i, i + N);
      const cx = grp.reduce((a, o) => a + o.x, 0) / grp.length, cz = grp.reduce((a, o) => a + o.z, 0) / grp.length;
      free.sort((a, b) => Math.hypot(a.pos.x - cx, a.pos.z - cz) - Math.hypot(b.pos.x - cx, b.pos.z - cz));
      const d = free.shift();
      grp.forEach(o => { o.target = d; o.delay = 0.3 + Math.random() * E.byD(2.4, 0.9); if (Math.random() < E.byD(0.1, 0.16)) o.delay += 60; /* some panic and never find a room */ });
    }
  };
  const enter = (o, d) => {
    if (!d.open || d.n >= N) return false;
    d.n++; d.members.push(o); o.inside = true; o.room = d; o.p.object.visible = false;
    d.cs.set(`${d.n}/${N}`, d.n === N ? '#5df0a0' : '#fff');
    if (d.n >= N) { d.open = false; d.door.position.x = 0; d.lamp.material.emissiveIntensity = 3; E.AU.sfx.thud(0.2); }
    if (o.isMe) { E.AU.sfx.click(); E.hud.center(`ROOM ${d.i + 1}`, `${d.n} of ${N} inside`, 1.6); }
    return true;
  };
  E.debug = () => ({ phase, N, round, me: meO.inside ? meO.room.n : 'outside', alive: P.filter(o => !o.out).length });
  resetRound();
  return new Promise(async resolve => {
    E.update = (dt, rdt) => {
      pt += dt;
      if (phase === 'spin') { spin = Math.min(0.5, spin + dt * 0.15); if (pt > phaseLen) call(); }
      else spin = Math.max(0, spin - dt * 0.6);
      ang += spin * dt;
      if (phase === 'call') {
        timeLeft -= dt; E.hud.timer(timeLeft);
        // rooms fill up as NPCs arrive
        if (timeLeft <= 0) {
          phase = 'close'; pt = 0; E.AU.say('doors'); E.AU.sfx.buzzer();
          doors.forEach(d => { d.open = false; d.door.position.x = 0; d.lamp.material.emissive.set(d.n === N ? '#40ff80' : '#ff3040'); d.lamp.material.emissiveIntensity = d.n ? 3 : 0; });
        }
      }
      if (phase === 'close' && pt > 2.5 && !ended) {
        // anyone outside, or in a room with the wrong number, is out
        const outs = P.filter(o => !o.out && (!o.inside || o.room.n !== N));
        outs.forEach(o => { o.out = true; o.p.object.visible = true; o.p.setPose('sad'); });
        E.eliminate(outs.filter(o => !o.isMe).map(o => o.n));
        if (meO.out) { ended = true; E.AU.say('p' + pad(me)); E.hud.center('<span style="color:#ff4a4a">ELIMINATED</span>', meO.inside ? `Your room had ${meO.room.n}, not ${N}` : 'You didn\'t get into a room', 3); setTimeout(() => resolve(false), 3500); }
        else if (round >= rounds) { ended = true; E.AU.say('you_pass'); E.AU.sfx.win(); E.hud.center('<span style="color:#5df0a0">SURVIVED</span>', `${outs.length} were left out`, 3); setTimeout(() => resolve(true), 3500); }
        else { phase = 'wait'; pt = 0; E.hud.center('<span style="color:#5df0a0">SAFE</span>', `${outs.length} were left out. Next round…`, 2.5); }
      }
      if (phase === 'wait' && pt > 3) { P.filter(o => o.out).forEach(o => o.p.object.visible = false); resetRound(); }
      // --- movement ---
      const k = E.keys, c = Math.cos(spin * dt), s = Math.sin(spin * dt);
      for (const o of P) {
        if (o.out || o.inside) { o.p.update(dt); continue; }
        // ride the platform while on it
        const onPlat = Math.hypot(o.lx, o.lz) < PLAT;
        if (onPlat) { const nx = o.lx * c + o.lz * s, nz = -o.lx * s + o.lz * c; o.lx = nx; o.lz = nz; }
        let vx = 0, vz = 0;
        if (o.isMe) {
          if (phase !== 'close') {
            const ix = (k.has('d') || k.has('ArrowRight') ? 1 : 0) - (k.has('a') || k.has('ArrowLeft') ? 1 : 0), iz = (k.has('w') || k.has('ArrowUp') ? 1 : 0) - (k.has('s') || k.has('ArrowDown') ? 1 : 0);
            const l = Math.hypot(ix, iz) || 1, spd = (k.has('Shift') ? 4.2 : 2.0) * st.speed;
            // camera looks from behind-the-player toward the centre; rotate input to match
            const yaw = Math.atan2(-o.lx, -o.lz);
            const fx = Math.sin(yaw), fz = Math.cos(yaw);
            vx = (fx * iz - fz * ix) / l * spd; vz = (fz * iz + fx * ix) / l * spd;
            if (E.Q.has('auto') && phase === 'call') { const best = doors.filter(d => d.open && d.n < N).sort((a, b) => (b.n - a.n) * 3 + Math.hypot(a.pos.x - o.lx, a.pos.z - o.lz) - Math.hypot(b.pos.x - o.lx, b.pos.z - o.lz))[0]; if (best) { const dx = best.pos.x - o.lx, dz = best.pos.z - o.lz, dl = Math.hypot(dx, dz) || 1; vx = dx / dl * 4; vz = dz / dl * 4; } }
          }
        } else if (phase === 'call' && o.target && pt > o.delay) {
          let d = o.target;
          if (!d.open || d.n >= N) { const alt = doors.filter(q => q.open && q.n < N).sort((a, b) => Math.hypot(a.pos.x - o.lx, a.pos.z - o.lz) - Math.hypot(b.pos.x - o.lx, b.pos.z - o.lz))[0]; if (alt) d = o.target = alt; }
          const dx = d.pos.x - o.lx, dz = d.pos.z - o.lz, dl = Math.hypot(dx, dz) || 1;
          vx = dx / dl * o.speed; vz = dz / dl * o.speed;
        } else if (phase === 'spin' && Math.random() < dt * 0.3) { o.lx += (Math.random() - 0.5) * 0.4; o.lz += (Math.random() - 0.5) * 0.4; }
        o.lx += vx * dt; o.lz += vz * dt;
        const r = Math.hypot(o.lx, o.lz); if (r > WALL - 0.6) { o.lx *= (WALL - 0.6) / r; o.lz *= (WALL - 0.6) / r; }
        if (phase === 'call') for (const d of doors) if (d.open && Math.hypot(d.pos.x - o.lx, d.pos.z - o.lz) < 0.9) { if (enter(o, d)) break; }
        o.x = o.lx; o.z = o.lz;
        const sp = Math.hypot(vx, vz);
        o.p.speed = sp; o.p.setPose(sp > 0.2 ? (sp > 3 ? 'run' : 'walk') : phase === 'call' ? 'nervous' : 'idle');
        if (sp > 0.2) o.p.object.rotation.y = Math.atan2(vx, vz); else if (onPlat) o.p.object.rotation.y -= spin * dt;
        o.p.position.set(o.x, Math.hypot(o.x, o.z) < PLAT ? 0.32 : 0, o.z);
        o.p.update(dt);
      }
      plat.rotation.y = -ang;
      guards.forEach(g => g.update(dt));
      tag.visible = !meO.inside && !meO.out; tag.position.set(meO.x, (Math.hypot(meO.x, meO.z) < PLAT ? 0.32 : 0) + meO.p.dims.h + 0.4, meO.z);
      // camera behind the player, looking in toward the centre
      const r = Math.max(1, Math.hypot(meO.x, meO.z)), ox = meO.x / r, oz = meO.z / r;
      const cr = Math.min(r + 7, WALL - 1.5) - r; camP.lerp(V(meO.x + ox * cr, 8, meO.z + oz * cr), 1 - Math.exp(-rdt * 3));
      cam.position.copy(camP); cam.lookAt(meO.x - ox * (10 - cr), 0.5, meO.z - oz * (10 - cr));
    };
    await E.fade(0, 700);
  });
}
