// Season 3 final: the Sky Squid Game. A round platform high in the air; shove the others off (into the net).
import * as THREE from '../../three/three.module.js';
import { concreteMaterial, skyDome, makeGuard, Dust, youTag } from '../world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const pad = n => String(n).padStart(3, '0');
const TOP = 30, G = 9.8;

export async function play(E) {
  const me = E.state.num;
  const rivals = E.state.alive.slice().sort(() => Math.random() - 0.5).slice(0, Math.min(6, E.state.alive.length));
  if (!rivals.length) {
    E.hud.show(true); E.hud.stats();
    E.panel(`<div class="card"><h2>NO ONE LEFT</h2><p>Every other player is gone. You are the last one standing.</p><button class="btn big" id="ok">CONTINUE</button></div>`);
    await E.fade(0, 300); await new Promise(r => document.getElementById('ok').onclick = r); E.closePanel();
    return true;
  }
  const extra = E.state.alive.filter(n => !rivals.includes(n));
  if (extra.length) {
    E.hud.show(true); E.hud.stats();
    E.panel(`<div class="card"><h2>THE TOWER</h2><p>The tower top only holds 7 players. A lottery picks who goes up. You're in.</p><p class="small">${extra.length} players are out.</p><button class="btn big" id="ok">GO UP</button></div>`);
    await E.fade(0, 300); await new Promise(r => { document.getElementById('ok').onclick = () => { E.AU.sfx.click(); r(); }; if (E.Q.has('auto')) setTimeout(() => document.getElementById('ok').click(), 200); }); E.closePanel(); await E.fade(1, 300);
    E.eliminate(extra);
  }
  const PR = E.byD(6.0, 4.4);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 600);
  E.setScene(scene, cam);
  E.setExposure(1.0); E.setBloom(0.3, 0.85);
  scene.add(skyDome('#1d2c5a', '#f09a6a', 500)); scene.fog = new THREE.Fog('#c98a7a', 60, 260);
  // a sea of cloud far below, the net, the pillar
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ color: '#d8c4c0', roughness: 1 })); ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const nc = document.createElement('canvas'); nc.width = nc.height = 64; const ng = nc.getContext('2d'); ng.strokeStyle = '#efe9da'; ng.lineWidth = 4; ng.strokeRect(0, 0, 64, 64);
  const nt = new THREE.CanvasTexture(nc); nt.wrapS = nt.wrapT = THREE.RepeatWrapping; nt.repeat.set(40, 40);
  const net = new THREE.Mesh(new THREE.CircleGeometry(22, 48), new THREE.MeshStandardMaterial({ map: nt, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide })); net.rotation.x = -Math.PI / 2; net.position.y = 6; scene.add(net);
  const pillarM = concreteMaterial(3, 130);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(PR * 0.55, PR * 0.75, TOP, 32), pillarM); pillar.position.y = TOP / 2 - 0.4; pillar.castShadow = true; scene.add(pillar);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(PR, PR * 0.9, 0.8, 64), concreteMaterial(2, 160)); top.position.y = TOP - 0.4; top.receiveShadow = true; top.castShadow = true; scene.add(top);
  // the squid painted on top
  const sc = document.createElement('canvas'); sc.width = sc.height = 512; const sg = sc.getContext('2d'); sg.strokeStyle = 'rgba(255,255,255,.9)'; sg.lineWidth = 8;
  sg.beginPath(); sg.arc(256, 130, 70, 0, 7); sg.stroke(); sg.beginPath(); sg.moveTo(160, 290); sg.lineTo(256, 200); sg.lineTo(352, 290); sg.closePath(); sg.stroke(); sg.strokeRect(170, 290, 172, 150);
  const st_ = new THREE.CanvasTexture(sc); st_.colorSpace = THREE.SRGBColorSpace;
  const paint = new THREE.Mesh(new THREE.CircleGeometry(PR * 0.95, 64), new THREE.MeshStandardMaterial({ map: st_, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); paint.rotation.x = -Math.PI / 2; paint.position.y = TOP + 0.01; scene.add(paint);
  for (const [x, z] of [[-30, 25], [34, 18]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(3, 4, TOP + 6, 24), pillarM); p.position.set(x, TOP / 2, z); scene.add(p); }
  const sun = new THREE.DirectionalLight('#ffc89a', 3); sun.position.set(-40, TOP + 30, -30); sun.target.position.set(0, TOP, 0); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera; c.left = -10; c.right = 10; c.top = 10; c.bottom = -10; c.near = 10; c.far = 150; sun.shadow.bias = -0.0003; scene.add(sun, sun.target);
  scene.add(new THREE.HemisphereLight('#a8b8ff', '#c08070', 0.9));
  const dust = new Dust(scene, '#ddd');
  // fighters
  const all = [me, ...rivals];
  const F = all.map((n, i) => {
    const p = E.person(n); scene.add(p.object);
    const a = i / all.length * Math.PI * 2;
    return { p, n, isMe: n === me, x: Math.sin(a) * PR * 0.55, z: Math.cos(a) * PR * 0.55, y: TOP, vx: 0, vz: 0, vy: 0, yaw: a + Math.PI, mass: E.mass(n) * (n === me ? 1 : E.byD(0.85, 1.2)), charge: 0, dash: 0, falling: false, out: false, think: Math.random(), target: null, cool: 0 };
  });
  const meF = F[0];
  const tag = youTag(); scene.add(tag);
  const st = E.stats();
  let t = -3, ended = false, sayN = 0;
  E.hud.show(true); E.hud.stats();
  E.hud.hint('<b>W A S D</b> move · hold <b>Space</b> to charge, release to shove · stay away from the edge');
  E.AU.music('final'); E.AU.say('begin');
  E.hud.sub(`${rivals.length} opponents. Last one on the platform wins.`, 3.5);
  const camP = V(0, TOP + 9, -12);
  E.debug = () => ({ left: F.filter(f => !f.out).length, me: meF.out ? 'out' : 'in', t: t.toFixed(1) });
  return new Promise(async resolve => {
    E.update = (dt, rdt) => {
      t += dt;
      if (t < 0) E.hud.center(String(Math.ceil(-t)), '', 0.4);
      const k = E.keys;
      const alive = F.filter(f => !f.out);
      for (const f of F) {
        if (f.falling) {
          f.vy -= G * dt; f.y += f.vy * dt; f.x += f.vx * dt; f.z += f.vz * dt;
          if (f.y < 6.6) { f.y = 6.6; if (f.vy < -4) { E.AU.sfx.net(); f.vy = -f.vy * 0.3; } else { f.vy = 0; f.vx *= 0.5; f.vz *= 0.5; f.falling = false; f.p.setPose('lie', { dir: -1 }); } }
          f.p.position.set(f.x, f.y, f.z); f.p.update(dt); continue;
        }
        if (f.out) { f.p.update(dt); continue; }
        let ax = 0, az = 0, wantDash = false;
        f.cool -= dt;
        if (t > 0 && !ended) {
          if (f.isMe) {
            const ix = (k.has('d') || k.has('ArrowRight') ? 1 : 0) - (k.has('a') || k.has('ArrowLeft') ? 1 : 0), iz = (k.has('w') || k.has('ArrowUp') ? 1 : 0) - (k.has('s') || k.has('ArrowDown') ? 1 : 0);
            const r = Math.hypot(f.x, f.z) || 1, fx = -f.x / r, fz = -f.z / r;   // forward = toward the centre (camera looks that way)
            const l = Math.hypot(ix, iz) || 1;
            ax = (fx * iz - fz * ix) / l; az = (fz * iz + fx * ix) / l;
            if (k.has(' ')) f.charge = Math.min(1, f.charge + dt * 1.4);
            else if (f.charge > 0.05) { wantDash = true; }
            if (E.Q.has('auto')) { const tg = alive.filter(o => o !== f).sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z))[0]; if (tg) { const dx = tg.x - f.x, dz = tg.z - f.z, dl = Math.hypot(dx, dz); ax = dx / dl; az = dz / dl; if (dl < 2.2) { f.charge = Math.min(1, f.charge + dt * 2); if (f.charge > 0.7) wantDash = true; } } }
          } else {
            // AI: pick a target (the player more often on harder settings), approach, charge, shove; back off the edge
            f.think -= dt;
            if (f.think <= 0 || !f.target || f.target.out) { f.think = 1 + Math.random() * 2; const opts = alive.filter(o => o !== f); f.target = (Math.random() < E.byD(0.3, 0.6) && !meF.out) ? meF : opts[Math.floor(Math.random() * opts.length)]; }
            const tg = f.target;
            if (tg) {
              const dx = tg.x - f.x, dz = tg.z - f.z, dl = Math.hypot(dx, dz) || 1;
              ax = dx / dl; az = dz / dl;
              if (dl < 2.4 && f.cool <= 0) { f.charge = Math.min(1, f.charge + dt * E.byD(1.0, 1.8)); if (f.charge > 0.55 + Math.random() * 0.3) wantDash = true; }
            }
            const r = Math.hypot(f.x, f.z); if (r > PR - 1.2) { ax -= f.x / r * 1.5; az -= f.z / r * 1.5; }
          }
        }
        const spd = (f.isMe ? 2.6 * st.speed : 2.4 * E.byD(0.85, 1.1)) * (f.charge > 0 ? 0.5 : 1);
        f.vx += (ax * spd - f.vx) * Math.min(1, dt * 6) * (f.dash > 0 ? 0.1 : 1); f.vz += (az * spd - f.vz) * Math.min(1, dt * 6) * (f.dash > 0 ? 0.1 : 1);
        if (Math.hypot(ax, az) > 0.1 && f.dash <= 0) f.yaw = Math.atan2(ax, az);
        if (wantDash) { const p = 3 + f.charge * 7; f.vx = Math.sin(f.yaw) * p; f.vz = Math.cos(f.yaw) * p; f.dash = 0.35; f.charge = 0; f.cool = 1.2; E.AU.sfx.whoosh(0.35); }
        f.dash -= dt;
        f.x += f.vx * dt; f.z += f.vz * dt;
        if (f.dash <= 0) { f.vx *= 1 - dt * 3; f.vz *= 1 - dt * 3; }
      }
      // collisions: momentum exchange weighted by mass
      for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) {
        const a = F[i], b = F[j]; if (a.out || b.out || a.falling || b.falling) continue;
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
        if (d < 0.75 && d > 0.001) {
          const nx = dx / d, nz = dz / d, rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
          const push = (0.75 - d) / 2; a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
          if (rel > 0) {
            const imp = 2 * rel / (1 / a.mass + 1 / b.mass) * 0.9;
            a.vx -= imp / a.mass * nx; a.vz -= imp / a.mass * nz; b.vx += imp / b.mass * nx; b.vz += imp / b.mass * nz;
            if (rel > 2) { E.AU.sfx.thump(); E.AU.sfx.grunt(0); dust.puff(V((a.x + b.x) / 2, TOP + 0.6, (a.z + b.z) / 2), 5, 0.4); a.dash = b.dash = 0.25; }
          }
        }
      }
      // over the edge?
      for (const f of F) {
        if (f.out) continue;
        if (Math.hypot(f.x, f.z) > PR) {
          f.out = true; f.falling = true; f.vy = 0.5; f.p.setPose('flail'); E.AU.sfx.scream(); E.AU.sfx.whoosh(1.4);
          if (!f.isMe) { E.eliminate([f.n]); if (sayN++ < 6) setTimeout(() => E.AU.say('p' + pad(f.n)), 1600); E.hud.center('', `Player ${pad(f.n)} went over`, 1.5); }
          else { E.flash('#fff', 0.35); E.hud.center('<span style="color:#ff4a4a">YOU WENT OVER</span>', '', 3); }
        }
        if (!f.falling && !f.out) {
          f.p.position.set(f.x, TOP, f.z); f.p.object.rotation.y = f.yaw;
          const sp = Math.hypot(f.vx, f.vz); f.p.speed = sp;
          f.p.setPose(f.charge > 0.05 ? 'push' : f.dash > 0 ? 'push' : sp > 0.3 ? (sp > 3 ? 'run' : 'walk') : 'idle');
          f.p.update(dt);
        }
      }
      tag.visible = !meF.out; tag.position.set(meF.x, TOP + meF.p.dims.h + 0.4, meF.z);
      E.hud.meter(meF.charge > 0 ? meF.charge : null, 'SHOVE POWER');
      dust.update(dt, cam);
      // camera: behind the player, looking across the platform
      const r = Math.max(0.5, Math.hypot(meF.x, meF.z)), ox = meF.x / r, oz = meF.z / r;
      if (!meF.falling && !meF.out) camP.lerp(V(meF.x + ox * 6, TOP + 5.5, meF.z + oz * 6), 1 - Math.exp(-rdt * 3));
      else camP.lerp(V(meF.x + 6, Math.max(meF.y + 8, 14), meF.z + 6), 1 - Math.exp(-rdt * 2));
      cam.position.copy(camP);
      cam.lookAt(meF.out ? V(meF.x, meF.y, meF.z) : V(meF.x - ox * 3, TOP + 0.5, meF.z - oz * 3));
      if (!ended) {
        if (meF.out && !meF.falling) { ended = true; E.AU.say('p' + pad(me)); E.AU.sfx.lose(); setTimeout(() => resolve(false), 2800); }
        else if (!meF.out && F.every(f => f === meF || f.out)) { ended = true; meF.p.setPose('cheer'); E.AU.sfx.win(); E.hud.center('<span style="color:#5df0a0">LAST ONE STANDING</span>', '', 3); setTimeout(() => resolve(true), 3500); }
      }
    };
    await E.fade(0, 700);
  });
}
