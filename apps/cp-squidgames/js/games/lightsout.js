// Night event: Lights Out (소등). The dorm goes dark and troublemakers start shoving people over.
// Survive until the lights come back: keep moving, stay away from them, or climb up onto a bunk.
// No blood: anyone knocked down three times just stays down ("knocked out") and is out of the game.
import * as THREE from '../../three/three.module.js';
import { buildHall } from './hall.js';
import { makeGuard, Dust, youTag } from '../world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const pad = n => String(n).padStart(3, '0');
const HX = 19, HZ0 = -12, HZ1 = 15;

export async function play(E) {
  const me = E.state.num;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 200);
  E.setScene(scene, cam); E.setAO(false);
  E.setExposure(0.95); E.setBloom(0.6, 0.6); scene.environmentIntensity = 0.02;
  const H = buildHall(scene, { dark: true });
  // emergency lighting: dim blue moonlight, red exit lamps, a flickering tube
  const moon = new THREE.HemisphereLight('#2a3a68', '#050508', 0.2); scene.add(moon);
  const reds = [];
  for (const [x, z] of [[-18, 14], [18, 14], [-18, -8], [18, -8], [0, 15]]) { const l = new THREE.PointLight('#ff2a1a', 22, 20, 1.5); l.position.set(x, 4, z); scene.add(l); reds.push(l); const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.1), new THREE.MeshBasicMaterial({ color: '#ff3020' })); lamp.position.copy(l.position); scene.add(lamp); }
  const flick = new THREE.SpotLight('#dfe8ff', 0, 40, 0.8, 0.6, 1.5); flick.position.set(0, 15, 2); flick.target.position.set(0, 0, 0); flick.castShadow = true; flick.shadow.mapSize.set(1024, 1024); scene.add(flick, flick.target);
  const dust = new Dust(scene, '#888');
  // just enough light to see the people right around you
  const near = new THREE.PointLight('#8aa0d8', 9, 9, 1.6); scene.add(near);
  // bunks you can climb onto: the front edge of the stacks along the back and side walls
  const bunks = [];
  for (let i = 0; i < 30; i++) bunks.push(V(-18.5 + i * 1.26, 1.9, -14.2));
  for (let i = 0; i < 16; i++) { bunks.push(V(-19.6, 1.9, -11 + i * 1.05)); bunks.push(V(19.6, 1.9, -11 + i * 1.05)); }
  // people
  const alive = E.state.alive.slice();
  const nT = Math.max(3, Math.min(14, Math.round(alive.length * 0.05 * E.byD(0.7, 1.4))));
  const all = [me, ...alive];
  const P = all.map((n, i) => {
    const p = E.person(n); scene.add(p.object);
    const o = { p, n, isMe: n === me, x: (Math.random() - 0.5) * 30, z: -6 + Math.random() * 18, vx: 0, vz: 0, hp: 3, stun: 0, out: false, bunk: null, climb: 0, trouble: false, target: null, think: 0, yaw: Math.random() * 6 };
    if (o.isMe) { o.x = 0; o.z = 4; }
    return o;
  });
  // troublemakers: the biggest players
  P.slice(1).sort((a, b) => E.strength(b.n) - E.strength(a.n)).slice(0, nT).forEach(o => { o.trouble = true; });
  const meO = P[0];
  const tag = youTag(); scene.add(tag);
  const st = E.stats();
  const guards = [makeGuard('circle', 1050), makeGuard('square', 1051)]; guards[0].position.set(-6, 0, 16); guards[1].position.set(6, 0, 16); guards.forEach(g => { g.object.rotation.y = Math.PI; scene.add(g.object); });
  let t = -4, dur = Math.round(E.byD(40, 70)), ended = false, sayN = 0, lightsOn = false, flickT = 0;
  // a share of the others go down regardless of how the player does (decided up front, like the show)
  const victimsWanted = Math.round(alive.length * E.byD(0.12, 0.18));
  let victims = 0;
  E.hud.show(true); E.hud.stats();
  E.hud.hint('<b>W A S D</b> move · <b>Shift</b> run · <b>E</b> near a bunk to climb up / down · survive until the lights come back');
  E.AU.music(null);
  E.hud.center('LIGHTS OUT', 'Something is wrong. Stay alert.', 3);
  E.hud.sub('<span class="ko">소등</span> <span class="ro">(sodeung)</span><br>“Lights out”', 3);
  const camP = V(0, 6, 12);
  E.debug = () => ({ t: t.toFixed(1), hp: meO.hp, out: meO.out, down: P.filter(o => o.out).length, bunk: !!meO.bunk });
  await E.fade(0, 900);
  return new Promise(resolve => {
    const knock = (o, by) => {
      if (o.out || o.stun > 0) return;
      o.hp--; o.stun = 1.2; o.vx += (o.x - by.x) * 3; o.vz += (o.z - by.z) * 3;
      E.AU.sfx.thump(); E.AU.sfx.grunt((o.x - meO.x) / 15);
      dust.puff(V(o.x, 0.2, o.z), 4, 0.5);
      if (o.bunk) { o.bunk = null; o.climb = 0; }
      if (o.isMe) { E.flash('#ff2020', 0.35); E.hud.center('<span style="color:#ff6a6a">SHOVED!</span>', `${o.hp} left`, 1.2); }
      if (o.hp <= 0) {
        o.out = true; o.p.setPose('lie', { dir: -1 });
        if (!o.isMe) { victims++; E.eliminate([o.n]); if (sayN++ < 3) E.AU.sfx.scream(); }
      } else o.p.setPose('fall', { dir: -1 });
    };
    E.update = (dt, rdt) => {
      t += dt;
      if (t < 0) { flickT -= dt; if (flickT < 0) { flickT = 0.08 + Math.random() * 0.5; flick.intensity = Math.random() < 0.4 ? 260 : 0; H.tube.emissiveIntensity = flick.intensity ? 2 : 0; if (flick.intensity) E.AU.sfx.tick(); } }
      else if (!lightsOn) {
        flick.intensity = 0; H.tube.emissiveIntensity = 0;
        if (t < 0.1) { E.AU.music('tension'); E.AU.sfx.buzzer(); E.AU.sfx.crowd(0.08, 3); E.AU.sfx.scream(); }
        // red lamps pulse
        reds.forEach((l, i) => l.intensity = 10 + Math.sin(t * 4 + i) * 6);
        E.hud.timer(dur - t);
        if (t >= dur) {
          lightsOn = true; flick.intensity = 420; H.tube.emissiveIntensity = 3; moon.intensity = 1; scene.environmentIntensity = 0.35; E.AU.sfx.bell(); E.AU.music(null);
          E.hud.center('<span style="color:#5df0a0">LIGHTS ON</span>', 'The guards step in. It\'s over.', 3);
          // make sure the night took about as many as it should
          const left = P.filter(o => !o.out && !o.isMe && !o.trouble).sort(() => Math.random() - 0.5).slice(0, Math.max(0, victimsWanted - victims));
          left.forEach(o => { o.out = true; o.p.setPose('lie', { dir: -1 }); }); E.eliminate(left.map(o => o.n));
          if (!ended) { ended = true; setTimeout(() => { E.AU.say('you_pass'); resolve(true); }, 3500); }
        }
      }
      const k = E.keys, active = t > 0 && !lightsOn;
      for (const o of P) {
        if (o.out) { o.p.update(dt); continue; }
        o.stun -= dt;
        let ax = 0, az = 0, spd = 0;
        if (o.isMe) {
          if (o.climb > 0) { o.climb -= dt; if (o.climb <= 0 && o.target) { o.bunk = o.target; o.x = o.bunk.x; o.z = o.bunk.z; } }
          if (!ended && o.stun <= 0 && !o.bunk && o.climb <= 0) {
            ax = (k.has('d') || k.has('ArrowRight') ? 1 : 0) - (k.has('a') || k.has('ArrowLeft') ? 1 : 0);
            az = (k.has('s') || k.has('ArrowDown') ? 1 : 0) - (k.has('w') || k.has('ArrowUp') ? 1 : 0);
            spd = (k.has('Shift') ? 4.2 : 2.2) * st.speed;
            if (E.Q.has('auto') && active) { const th = P.filter(q => q.trouble && !q.out).sort((a, b) => Math.hypot(a.x - o.x, a.z - o.z) - Math.hypot(b.x - o.x, b.z - o.z))[0]; if (th && Math.hypot(th.x - o.x, th.z - o.z) < 6) { ax = Math.sign(o.x - th.x); az = Math.sign(o.z - th.z); spd = 4; } }
          }
          if (E.pressed.has('e') && active) {
            if (o.bunk) { o.bunk = null; o.z += 1.2; E.AU.sfx.step(false, 0.1); }
            else { const b = bunks.find(b => Math.hypot(b.x - o.x, b.z - o.z) < 1.4 && !P.some(q => q.bunk === b)); if (b) { o.target = b; o.climb = 1.3; E.AU.sfx.creak(); E.hud.center('', 'Climbing up…', 1.2); } }
          }
        } else if (o.trouble) {
          // hunt whoever is closest; sometimes the player
          o.think -= dt;
          if (active && (o.think <= 0 || !o.target || o.target.out)) {
            o.think = 2 + Math.random() * 3;
            const cand = P.filter(q => q !== o && !q.out && !q.trouble).sort((a, b) => Math.hypot(a.x - o.x, a.z - o.z) - Math.hypot(b.x - o.x, b.z - o.z));
            o.target = (!meO.out && Math.random() < E.byD(0.25, 0.5) && Math.hypot(meO.x - o.x, meO.z - o.z) < 14) ? meO : cand[Math.floor(Math.random() * Math.min(4, cand.length))];
          }
          if (active && o.target && o.stun <= 0) {
            const q = o.target, dx = q.x - o.x, dz = q.z - o.z, d = Math.hypot(dx, dz) || 1;
            ax = dx / d; az = dz / d; spd = 3.3 * E.byD(0.85, 1.1);
            const reach = q.bunk ? 1.3 : 0.75;
            if (d < reach) { if (q.bunk) { o.pull = (o.pull || 0) + dt; if (o.pull > E.byD(5, 2.5)) { o.pull = 0; knock(q, o); } } else knock(q, o); o.think = Math.min(o.think, 0.6); }
          }
        } else if (active && o.stun <= 0) {
          // everyone else: run from troublemakers nearby, otherwise huddle
          let fx = 0, fz = 0;
          for (const q of P) if (q.trouble && !q.out) { const dx = o.x - q.x, dz = o.z - q.z, d = Math.hypot(dx, dz); if (d < 5) { fx += dx / (d * d + 0.1); fz += dz / (d * d + 0.1); } }
          const f = Math.hypot(fx, fz); if (f > 0.05) { ax = fx / f; az = fz / f; spd = 3; }
        }
        o.vx += (ax * spd - o.vx) * Math.min(1, dt * 6); o.vz += (az * spd - o.vz) * Math.min(1, dt * 6);
        if (!o.bunk) { o.x = Math.max(-HX, Math.min(HX, o.x + o.vx * dt)); o.z = Math.max(HZ0, Math.min(HZ1, o.z + o.vz * dt)); }
        const sp = Math.hypot(o.vx, o.vz);
        if (sp > 0.2) o.yaw = Math.atan2(o.vx, o.vz);
        o.p.position.set(o.x, o.bunk ? o.bunk.y : o.climb > 0 ? (1.3 - o.climb) * 1.4 : 0, o.z);
        o.p.object.rotation.y = o.bunk ? 0 : o.yaw;
        o.p.speed = sp;
        if (o.stun <= 0 || o.stun > 1) o.p.setPose(o.bunk ? 'sit' : o.climb > 0 ? 'jump' : sp > 0.3 ? (sp > 3 ? 'run' : 'walk') : active ? 'nervous' : 'idle', { low: true });
        o.p.update(dt);
      }
      guards.forEach(g => g.update(dt));
      tag.position.set(meO.x, meO.p.position.y + meO.p.dims.h + 0.4, meO.z); tag.visible = !meO.out;
      near.position.set(meO.x, 3.2, meO.z + 1);
      dust.update(dt, cam);
      E.hud.meter(meO.hp / 3, meO.bunk ? 'ON A BUNK' : `HITS LEFT ${meO.hp}`);
      camP.lerp(V(meO.x, 5.5, meO.z + 7.5), 1 - Math.exp(-rdt * 4)); cam.position.copy(camP); cam.lookAt(meO.x, 1, meO.z - 2);
      if (meO.out && !ended) { ended = true; E.AU.say('p' + pad(me)); E.hud.center('<span style="color:#ff4a4a">KNOCKED OUT</span>', 'You stayed down until morning', 3); setTimeout(() => resolve(false), 3500); }
    };
  });
}
