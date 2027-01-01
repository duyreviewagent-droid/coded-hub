// LEVEL 1 — 06:47, your apartment. Alarm going off, gas on, the building's had it in for you since you moved in.
import * as THREE from 'three';
import { mat, solid, paint } from '../tex.js';
import * as B from '../build.js';
import { Flames, Burst, Sparker, Steam } from '../fx.js';
import { wall, inBox, distXZ, G, clamp, skylineCanvas } from './common.js';
import { hitMesh, decal, lightShaft, clutter, zone } from './kit.js';
import { buildCorridor, buildStairwell, buildLobby, ch1Ground, CH1 } from './building.js';

export default {
  id: 'apartment', name: 'The Building', clock: '06:47 AM', place: 'Your apartment building, 4th floor', music: 'apartment',
  tip: 'Something is off in here. Press V to scan for danger, and hold R to rewind if it goes wrong.',
  intro: 'Monday. You overslept. Something smells like gas.',
  build(W) {
    const R = W.root; const H = 2.7;
    const plaster = mat('plaster'), warm = mat('paintWarm'), tile = mat('tile'), tileF = mat('tileFloor'), wood = mat('wood');
    // ---------- floors & ceiling
    B.plane(0, 0, 12, 9, 0, wood, R);
    B.plane(0.05, 6.05, 2.95, 8.95, 0.003, tileF, R); // bathroom
    B.plane(4.65, 0.05, 9.5, 2.0, 0.003, tileF, R); // kitchen strip
    B.plane(0, 0, 12, 9, H, mat('plaster', { color: 0xf4f2ee }), R, false);
    W.surf(0, 0, 12, 9, 'wood'); W.surf(0, 6, 3, 9, 'tile'); W.surf(4.6, 0, 9.5, 2.0, 'tile');
    // ---------- walls
    const ext = { m: plaster, t: 0.2 };
    wall(W, 0, 0, 12, 0, { ...ext, holes: [{ a: 2.6, b: 4.2, y0: 0.9, y1: 2.2 }, { a: 9.6, b: 11.7, y0: 0.55, y1: 2.35 }] });
    wall(W, 0, 9, 12, 9, ext);
    wall(W, 0, 0, 0, 9, ext);
    wall(W, 12, 0, 12, 9, { ...ext, holes: [{ a: 7.55, b: 8.45, y0: 0, y1: 2.1 }] });
    wall(W, 0, 4, 4.6, 4, { m: warm, holes: [{ a: 3.3, b: 4.2, y0: 0, y1: 2.1 }] });
    wall(W, 4.6, 0, 4.6, 4, { m: plaster });
    wall(W, 0, 6, 4.6, 6, { m: plaster, holes: [{ a: 1.8, b: 2.6, y0: 0, y1: 2.1 }] });
    wall(W, 3, 6, 3, 9, { m: tile });
    wall(W, 4.6, 6, 4.6, 9, { m: plaster });
    // bathroom tile skin
    B.boxMM(0.1, 0, 6.08, 0.12, 2.0, 8.9, tile, R); B.boxMM(0.1, 0, 8.88, 2.92, 2.0, 8.9, tile, R); B.boxMM(0.1, 0, 6.07, 1.8, 2.0, 6.09, tile, R);
    // skirting boards
    const sk = solid(0xf4f2ec, 0.4);
    for (const [a, b, c, d] of [[0.1, 0.1, 4.53, 0.12], [4.67, 0.1, 11.9, 0.12], [0.1, 3.88, 3.3, 3.9], [4.2, 3.88, 4.53, 3.9], [0.1, 4.1, 4.6, 4.12], [0.1, 5.88, 1.8, 5.9], [2.6, 5.88, 4.6, 5.9], [4.67, 8.88, 11.9, 8.9], [11.88, 0.1, 11.9, 7.55], [11.88, 8.45, 11.9, 8.9]]) B.boxMM(a, 0, b, c, 0.09, d, sk, R, { cast: false });
    // windows: frames + glass + the city outside
    const frame = solid(0xf6f6f2, 0.35);
    for (const [a, b, y0, y1] of [[2.6, 4.2, 0.9, 2.2], [9.6, 11.7, 0.55, 2.35]]) {
      B.boxMM(a, y0 - 0.04, -0.12, b, y0, 0.16, frame, R); B.boxMM(a, y1, -0.1, b, y1 + 0.04, 0.1, frame, R);
      B.boxMM(a, y0, -0.03, a + 0.05, y1, 0.03, frame, R); B.boxMM(b - 0.05, y0, -0.03, b, y1, 0.03, frame, R); B.boxMM((a + b) / 2 - 0.025, y0, -0.03, (a + b) / 2 + 0.025, y1, 0.03, frame, R);
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(b - a, y1 - y0), B.M.glass); gl.position.set((a + b) / 2, (y0 + y1) / 2, 0); R.add(gl);
      // sheer curtains
      const cur = solid(0xf2ece0, 0.9, 0, { transparent: true, opacity: 0.55, side: THREE.DoubleSide });
      for (const cx of [a - 0.18, b + 0.18]) { const c = B.box(0.32, y1 - y0 + 0.4, 0.04, cur, cx, (y0 + y1) / 2 + 0.1, 0.18, R); c.castShadow = false; }
    }
    const sky = new THREE.CanvasTexture(skylineCanvas()); sky.colorSpace = THREE.SRGBColorSpace;
    const bd = new THREE.Mesh(new THREE.PlaneGeometry(90, 45), new THREE.MeshBasicMaterial({ map: sky, fog: false })); bd.position.set(6, 6, -30); R.add(bd);
    // ---------- bedroom
    B.bed(R, 1.15, 1.3); B.nightstand(R, 2.3, 0.35); B.wardrobe(R, 0.36, 3.15, Math.PI / 2);
    B.rug(R, 2.2, 2.6, 2.2, 1.4); B.picture(R, 1.15, 1.7, 0.11, 0, 0.9, 0.6, 1);
    W.col(0.25, 0, 0.2, 2.05, 0.7, 2.4); W.col(2.05, 0, 0.12, 2.55, 0.6, 0.58); W.col(0.05, 0, 2.55, 0.68, 2.1, 3.75);
    // alarm clock on the nightstand (glowing digits)
    const clockTex = paint(128, 48, (g) => { g.fillStyle = '#060606'; g.fillRect(0, 0, 128, 48); g.fillStyle = '#ff3020'; g.font = 'bold 34px Menlo'; g.fillText('6:47', 14, 36); });
    const ck = B.box(0.16, 0.07, 0.07, solid(0x111111, 0.4), 2.18, 0.6, 0.4, R); const ckf = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.05), new THREE.MeshBasicMaterial({ map: clockTex })); ckf.position.set(2.18, 0.6, 0.436); R.add(ckf);
    // bedroom door (open)
    B.door(R, 3.75, 4, 0, { open: -1.4 });
    // ---------- hallway
    B.picture(R, 1.0, 1.55, 4.08, 0, 0.6, 0.45, 2); B.door(R, 2.2, 6, Math.PI, { open: 1.3, color: 0xe8e4dc });
    // ---------- bathroom
    B.bathtub(R, 0.5, 7.6, Math.PI / 2); B.toilet(R, 2.45, 8.6, Math.PI); B.vanity(R, 1.25, 8.62, Math.PI);
    W.col(0.1, 0, 6.8, 0.9, 0.55, 8.4); W.col(2.2, 0, 8.25, 2.7, 0.8, 8.9); W.col(0.85, 0, 8.38, 1.65, 0.85, 8.9);
    // flooded floor
    const water = new THREE.Mesh(new THREE.PlaneGeometry(2.83, 2.83), new THREE.MeshPhysicalMaterial({ color: 0x8aa4b0, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.38, clearcoat: 1 }));
    water.rotation.x = -Math.PI / 2; water.position.set(1.515, 0.022, 7.5); R.add(water);
    W.surf(0.1, 6.1, 2.93, 8.93, 'wet');
    // hair dryer in the water, cord to the outlet by the door
    const dry = B.group(R, 1.15, 0.05, 6.75); dry.rotation.y = 0.6; B.cyl(0.045, 0.045, 0.2, solid(0x9a2a6a, 0.35), 0, 0, 0, dry, 14).rotation.z = Math.PI / 2; B.cyl(0.02, 0.025, 0.12, solid(0x9a2a6a, 0.35), 0.05, -0.02, 0.06, dry, 10).rotation.x = Math.PI / 2;
    const cordM = solid(0x111111, 0.6); const cpath = new THREE.CatmullRomCurve3([new THREE.Vector3(1.05, 0.03, 6.75), new THREE.Vector3(1.6, 0.03, 6.4), new THREE.Vector3(2.4, 0.03, 6.25), new THREE.Vector3(2.88, 0.15, 6.3), new THREE.Vector3(2.9, 0.35, 6.35)]);
    R.add(new THREE.Mesh(new THREE.TubeGeometry(cpath, 30, 0.004, 5), cordM));
    B.box(0.02, 0.11, 0.07, solid(0xf2f0ea, 0.4), 2.92, 0.35, 6.35, R);
    const plug = B.box(0.035, 0.03, 0.03, cordM, 2.89, 0.35, 6.35, R);
    const spark = new Sparker(R, 18);
    const live = c => c.ev('unplug') > c.T && ((c.T % 4.2 + 4.2) % 4.2) < 1.7;
    W.hazard({
      id: 'water', name: 'Flooded bathroom', at: new THREE.Vector3(1.2, 0.3, 6.8),
      info: 'The hair dryer fell in the water and it is still plugged in. It shorts out every few seconds. The outlet is right by the door.',
      pose(o, c) { const k = live(c) ? 1 : 0; spark.set(c.T, 1.1, 0.08, 6.75, k); plug.visible = c.ev('unplug') > c.T; water.material.emissive = water.material.emissive || new THREE.Color(); },
      kill(P, c) { if (live(c) && P.y < 0.25 && P.x > 0.1 && P.x < 2.93 && P.z > 6.12 && P.z < 8.93) return 'Electrocuted in the flooded bathroom'; return null; },
      sound(c, A) { if (live(c)) { A.loop('zapL', 'hum', { pos: { x: 1.1, y: 0.1, z: 6.75 }, gain: 0.7 }); A.loop('sparkL', 'sparks', { pos: { x: 1.1, y: 0.1, z: 6.75 }, gain: 0.9 }); } },
      cues: [{ every: 4.2, at: 0, s: 'zap', pos: { x: 1.1, y: 0.1, z: 6.75 }, gain: 0.8, when: c => c.ev('unplug') > c.T }],
    });
    W.mark({ x: 1.515, y: 0.03, z: 7.52, w: 2.83, d: 2.81, live: (T, c) => c.ev('unplug') > T && ((T % 4.2 + 4.2) % 4.2) < 1.7, label: 'LIVE' });
    W.inter({ id: 'unplug', at: new THREE.Vector3(2.88, 0.4, 6.35), r: 1.35, label: c => c.has('unplug') ? null : 'Unplug the hair dryer', act: c => { c.log('unplug'); c.sfx('knob', { x: 2.9, y: 0.35, z: 6.35 }); c.toast('Unplugged. The water is safe now.'); } });
    // keys on the vanity
    const keys = B.group(R, 1.0, 0.865, 8.55); const km = solid(0xc8c0a8, 0.25, 1); B.box(0.05, 0.004, 0.022, km, 0, 0, 0, keys); B.box(0.045, 0.004, 0.02, solid(0xb0a080, 0.3, 1), 0.04, 0, 0.02, keys); B.cyl(0.018, 0.018, 0.004, solid(0x2050a0, 0.4), -0.04, 0, 0, keys, 12);
    W.inter({ id: 'keys', at: new THREE.Vector3(1.0, 0.9, 8.55), r: 1.2, label: c => c.has('keys') ? null : 'Take your keys', act: c => { c.log('keys'); c.sfx('keys', { x: 1, y: 0.9, z: 8.5 }); } });
    W.pose(c => { keys.visible = !c.has('keys'); });

    // ---------- kitchen
    B.fridge(R, 5.1, 0.42); W.col(4.68, 0, 0.05, 5.52, 1.85, 0.8);
    B.counter(R, 5.55, 9.3, 0.36); W.col(5.55, 0, 0.05, 9.3, 0.94, 0.68);
    B.upperCabinets(R, 5.55, 9.3, 0.22);
    B.stove(R, 7.98, 0.37); B.sinkUnit(R, 6.75, 0.94, 0.36);
    B.box(3.75, 0.55, 0.01, mat('tile', { color: 0xdfe6ea }), 7.42, 1.22, 0.115, R);
    const toasterG = B.toaster(R, 5.95, 0.94, 0.35);
    B.box(0.3, 0.25, 0.2, solid(0x222222, 0.3), 9.0, 1.07, 0.35, R); // coffee machine
    // extinguisher on the wall by the fridge
    const ext2 = B.group(R, 4.75, 0.55, 2.4); B.cyl(0.075, 0.075, 0.5, solid(0xb81810, 0.35, 0.2), 0, 0, 0, ext2, 16); B.cyl(0.03, 0.04, 0.08, B.M.darkMetal, 0, 0.29, 0, ext2, 10); B.box(0.12, 0.02, 0.03, B.M.black, 0.05, 0.34, 0, ext2);
    // fire + gas logic (all pure functions of time and what you did)
    const flames = new Flames(R, 30); const steam = new Steam(R, 16, 0xffffff); const ignite = new Sparker(R, 8);
    const X0 = 5.9, STOVE = 7.6, SPEED = 0.13, GAS_LIMIT = 150;
    const fireStart = c => c.ev('kitchen') + 1.2;
    const fireOut = c => { const o = c.ev('fireout'); return o > fireStart(c) ? o : Infinity; };
    const reachT = c => fireStart(c) + (STOVE - X0) / SPEED;
    const front = c => X0 + SPEED * clamp(Math.min(c.T, fireOut(c)) - fireStart(c), 0, (STOVE - X0) / SPEED + 4);
    const explodeT = c => { const g = c.ev('gasoff'); let t = g > GAS_LIMIT ? GAS_LIMIT : Infinity; const r = reachT(c); if (r < fireOut(c) && g > r) t = Math.min(t, r); return t; };
    W.data.explodeT = explodeT;
    const fireball = B.sph(1, new THREE.MeshBasicMaterial({ color: 0xffb050, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }), 7.98, 1.2, 0.4, R, 24); fireball.castShadow = false;
    const boom = new THREE.PointLight(0xffa040, 0, 30, 1.5); boom.position.set(7.98, 1.5, 1); R.add(boom);
    const shards = new Burst(R, 60, { size: 0.08, mat: solid(0xcfe0ea, 0.05, 0, { transparent: true, opacity: 0.6 }), speed: 7, up: 4, life: 8, seed: 3 });
    W.hazard({
      id: 'kitchen', name: 'Toaster', at: new THREE.Vector3(5.95, 1.1, 0.35), trigger: P => P.x > 4.75 && P.z < 8.9,
      info: 'The toaster cord is frayed. Once it catches, the fire will crawl along the counter to the leaking gas stove.',
      pose(o, c) {
        const fs = fireStart(c), out = fireOut(c), fr = front(c); const pts = [];
        ignite.set(c.T, 5.75, 1.0, 0.3, c.T > fs - 1.2 && c.T < fs + 0.3 ? 1 : 0);
        if (c.T > fs) { const fade = c.T > out ? clamp(1 - (c.T - out) / 1.2, 0, 1) : 1; for (let x = X0 - 0.2; x <= fr; x += 0.22) pts.push({ x, y: 0.95, z: 0.32 + Math.sin(x * 9) * 0.12, s: fade * clamp((fr - x) * 2 + 0.4, 0, 1) }); }
        flames.set(c.T, pts);
        steam.set(c.T, (X0 + fr) / 2, 0.9, 0.5, c.T > out ? clamp(1.5 - (c.T - out) / 3, 0, 1) : 0, 2.2, 1.0);
        const ex = explodeT(c), te = c.T - ex; fireball.visible = te >= 0 && te < 2; if (fireball.visible) { const s = 0.3 + Math.min(1, te / 0.5) * 7; fireball.scale.setScalar(s); fireball.material.opacity = clamp(1 - te / 1.6, 0, 1); }
        boom.intensity = te >= 0 && te < 2 ? 4000 * (1 - te / 2) : 0; shards.set(te, 10.6, 1.4, 0.1);
      },
      kill(P, c) {
        if (c.T >= explodeT(c)) return 'Caught in a gas explosion';
        const fs = fireStart(c); if (c.T > fs && c.T < fireOut(c) + 0.5 && P.x > X0 - 0.5 && P.x < front(c) + 0.25 && P.z < 1.05 && P.y < 1.5) return 'Burned by the kitchen fire';
        return null;
      },
      sound(c, A) {
        const fs = fireStart(c); if (c.T > fs && c.T < fireOut(c) + 1) A.loop('fireL', 'fire', { pos: { x: (X0 + front(c)) / 2, y: 1, z: 0.4 }, gain: Math.min(1, 0.3 + (front(c) - X0) * 0.5) });
        if (c.ev('gasoff') > c.T && c.T < explodeT(c)) A.loop('gasL', 'hiss', { pos: { x: 7.98, y: 0.9, z: 0.5 }, gain: 0.35, ref: 1.5 });
      },
      cues: [
        { t: c => fireStart(c) - 1.0, s: 'sparks', pos: { x: 5.9, y: 1, z: 0.35 }, gain: 0.7 },
        { t: c => fireStart(c), s: 'whoomp', pos: { x: 5.9, y: 1, z: 0.35 } },
        { t: c => explodeT(c), s: 'explosion', gain: 1.2 },
        { t: c => explodeT(c) + 0.05, s: 'glass', pos: { x: 10.6, y: 1.4, z: 0 } },
      ],
    });
    W.mark({ x: 6.75, y: 0.0, z: 0.55, w: 2.6, d: 1.1, live: (T, c) => T > fireStart(c) && T < fireOut(c), label: 'FIRE', when: c => c.has('kitchen') });
    W.inter({ id: 'gasoff', at: new THREE.Vector3(7.98, 0.8, 0.7), r: 1.3, label: c => c.has('gasoff') ? null : 'Turn off the gas', act: c => { c.log('gasoff'); c.sfx('knob', { x: 7.98, y: 0.8, z: 0.7 }); c.toast('Gas off. The hissing stops.'); } });
    W.inter({ id: 'fireout', at: new THREE.Vector3(4.78, 0.8, 2.4), r: 1.3, label: c => (c.T > fireStart(c) && c.ev('fireout') > c.T) ? 'Use the fire extinguisher' : null, act: c => { c.log('fireout'); c.sfx('steam', { x: 6.2, y: 1, z: 0.5 }); c.toast('Fire\'s out.'); } });
    W.pose(c => { const k = R.getObjectByName('stove').getObjectByName('knob1'); if (k) k.rotation.y = c.has('gasoff') ? 0 : 1.4; });

    // microwave with a fork left in the bowl: an optional way to die
    const mw = B.group(R, 8.75, 0.94, 0.33); B.box(0.5, 0.3, 0.38, solid(0x222222, 0.3, 0.3), 0, 0.15, 0, mw); B.box(0.32, 0.2, 0.01, solid(0x0b1014, 0.05, 0.4), -0.06, 0.15, 0.19, mw); const mwL = B.box(0.08, 0.05, 0.01, B.emissive(0x30ff80, 0.4), 0.17, 0.22, 0.19, mw);
    const mwT = c => c.T - c.ev('mw');
    W.hazard({ id: 'mwH', name: 'Microwave', info: 'Last night\'s pasta is still in there. With a metal fork in it.', at: new THREE.Vector3(8.75, 1.2, 0.4), range: 30,
      pose(o, c) { const t = mwT(c); mwL.material.emissiveIntensity = t > 0 && t < 3 ? 3 + Math.sin(c.T * 40) * 2 : 0.4; mwSp.set(c.T, 8.7, 1.1, 0.45, t > 0.4 && t < 3 ? 1 : 0); },
      kill(P, c) { const t = mwT(c); if (t > 3 && t < 3.3 && distXZ(P, 8.75, 0.4) < 2.3) return 'Killed by an exploding microwave'; return null; },
      cues: [{ t: c => c.ev('mw'), s: 'ui', pos: { x: 8.75, y: 1.1, z: 0.4 } }, { t: c => c.ev('mw') + 0.5, s: 'sparks', pos: { x: 8.75, y: 1.1, z: 0.4 } }, { t: c => c.ev('mw') + 3, s: 'pop', pos: { x: 8.75, y: 1.1, z: 0.4 }, gain: 1.5 }] });
    const mwSp = new Sparker(R, 12);
    W.inter({ id: 'mw', at: new THREE.Vector3(8.75, 1.1, 0.5), r: 1.2, label: c => c.has('mw') ? null : 'Heat up breakfast', act: c => { c.log('mw'); } });
    // the hallway light switch has its cover plate missing
    clutter(W, 0.15, 1.2, 5.0, 'switch', Math.PI / 2);
    W.inter({ id: 'sw', at: new THREE.Vector3(0.18, 1.2, 5.0), r: 1.1, label: c => c.has('sw') ? null : 'Turn on the hallway light', act: c => { c.log('sw'); c.sfx('zap', { x: 0.2, y: 1.2, z: 5 }); } });
    W.hazard({ id: 'swH', name: 'Light switch', info: 'The cover plate is missing and the wires are bare. Don\'t touch it.', at: new THREE.Vector3(0.2, 1.2, 5.0), range: 20, pose() { }, kill(P, c) { return c.has('sw') ? 'Electrocuted by a bare light switch' : null; } });
    // lived-in detail
    clutter(W, 2.25, 0.555, 0.25, 'mug'); clutter(W, 6.3, 0.94, 0.4, 'mug', 0.6); clutter(W, 9.75, 0.48, 5.45, 'laptop', 1.2); clutter(W, 10.1, 0.48, 5.8, 'books', 0.3);
    clutter(W, 11.4, 0, 8.7, 'shoes', 1.4); clutter(W, 0.7, 0, 3.95, 'bag', 0.2); clutter(W, 1.7, 0.86, 8.5, 'bottle'); clutter(W, 7.3, 0.94, 0.45, 'bottle');
    clutter(W, 4.67, 1.2, 1.2, 'switch', Math.PI / 2); clutter(W, 9.4, 0.3, 8.92, 'outlet', Math.PI); clutter(W, 0.12, 0.3, 2.0, 'outlet', Math.PI / 2);
    decal(W, 7.2, 0.004, 1.3, 1.2, 0.8, { opacity: 0.5 }); decal(W, 2.0, 0.005, 7.4, 1.4, 1.2, { opacity: 0.6 }); decal(W, 10, 0.004, 7.8, 1.6, 1.2, { opacity: 0.35 });
    // sunbeams through the windows
    lightShaft(W, 3.4, 1.55, 0.05, 1.5, 1.2, 4.2, [0.35, -0.5, 0.8], 0xfff0d4, 0.05);
    lightShaft(W, 10.65, 1.45, 0.05, 2.0, 1.7, 5.2, [0.35, -0.5, 0.8], 0xfff0d4, 0.05);
    // ---------- living room
    B.couch(R, 8.6, 5.6, Math.PI / 2); W.col(8.1, 0, 4.5, 9.05, 0.95, 6.7);
    B.coffeeTable(R, 9.9, 5.6); W.col(9.4, 0, 5.3, 10.4, 0.48, 5.9);
    B.rug(R, 9.9, 5.6, 2.6, 2.0); B.plant(R, 11.5, 0.5, 1.4); W.col(11.25, 0, 0.25, 11.75, 0.5, 0.75);
    B.plant(R, 5.0, 8.5, 1.1); W.col(4.8, 0, 8.3, 5.2, 0.4, 8.7);
    B.picture(R, 6.6, 1.6, 8.9, Math.PI, 1.2, 0.8, 3);
    // bookshelf in the hallway (pivot on its front-bottom edge)
    const shelfRoot = B.bookshelf(R, 3.6, 5.63, Math.PI, 1.2, 1.55, 0.3);
    const books = new Burst(R, 26, { dims: [0.18, 0.04, 0.24], mat: solid(0x6a2a20, 0.7), speed: 1.6, up: 1.2, life: 99, seed: 11 });
    const shelfAng = c => { const t = c.T - c.ev('shelf') - 0.35; return t < 0 ? 0 : Math.min(Math.PI / 2, Math.PI / 2 * (t / 0.85) ** 2); };
    W.hazard({
      id: 'shelf', name: 'Bookshelf', obj: shelfRoot, ghost: true, at: new THREE.Vector3(3.6, 1.3, 5.5),
      info: 'Overloaded and not screwed to the wall. Walking past makes the floorboards rock it.',
      trigger: P => P.x < 4.6 && P.z > 4.12 && P.z < 5.95,
      pose(o, c, g) { o.getObjectByName('shelf').rotation.x = shelfAng(c); if (!g) books.set(c.T - c.ev('shelf') - 1.2, 3.6, 0.35, 4.6); },
      kill(P, c) { const t = c.T - c.ev('shelf') - 0.35; if (t < 0 || t > 0.9) return null; this.pose(shelfRoot, c, true); return hitMesh(P, shelfRoot, 0.02) ? 'Crushed by a falling bookshelf' : null; },
      colliders(c) { return shelfAng(c) >= Math.PI / 2 - 0.01 ? [[3.0, 0, 4.05, 4.2, 0.32, 5.63]] : []; },
      cues: [{ t: c => c.ev('shelf'), s: 'creak', pos: { x: 3.6, y: 1.5, z: 5.6 } }, { t: c => c.ev('shelf') + 1.2, s: 'crash_wood', pos: { x: 3.6, y: 0.4, z: 4.8 } }],
    });

    // ---------- ceiling fan in the bedroom
    const fanRoot = B.ceilingFan(R, 3.3, H, 2.3);
    const fanLight = new THREE.PointLight(0xffd6a0, 7, 0, 2); fanLight.position.y = -0.3; fanRoot.getObjectByName('fan').add(fanLight);
    const FAN_DROP = 2.7 - 0.3 - 0.25, FAN_T = Math.sqrt(2 * FAN_DROP / G);
    const fanShards = new Burst(R, 30, { size: 0.05, mat: solid(0xfff4e0, 0.1, 0, { transparent: true, opacity: 0.8 }), speed: 2.5, up: 1.5, life: 99, seed: 5, shape: 'tet' });
    W.hazard({
      id: 'fan', name: 'Ceiling fan', obj: fanRoot, ghost: true, at: new THREE.Vector3(3.3, 2.3, 2.3),
      info: 'The ceiling mount is cracked. It wobbles worse every second. Don\'t walk under it.',
      trigger: P => distXZ(P, 3.3, 2.3) < 0.95,
      pose(o, c, g) {
        const f = o.getObjectByName('fan'), bl = o.getObjectByName('blades'), tr = c.ev('fan'), t = c.T - tr;
        const spinT = Math.min(c.T, tr + FAN_T); bl.rotation.y = spinT * 7 + (t > FAN_T ? (1 - Math.exp(-(t - FAN_T) * 2)) * 2 : 0);
        if (t < 0) { const w = 0.012 + Math.min(c.T, 30) * 0.0012; f.position.y = -0.3; f.rotation.set(Math.sin(c.T * 7) * w, 0, Math.cos(c.T * 7) * w); }
        else if (t < FAN_T) { f.position.y = -0.3 - 0.5 * G * t * t; f.rotation.set(t * 0.6, 0, t * 0.3); }
        else { f.position.y = -0.3 - FAN_DROP; f.rotation.set(0.25, 0, 0.12); }
        if (!g) { fanShards.set(t - FAN_T, 3.3, 0.2, 2.3); fanLight.intensity = t > FAN_T + 0.05 ? 0 : 7; }
      },
      kill(P, c) { const t = c.T - c.ev('fan'); if (t < 0 || t > FAN_T + 0.04) return null; this.pose(fanRoot, c, true); return hitMesh(P, fanRoot.getObjectByName('fan'), 0.02) ? 'Crushed by a falling ceiling fan' : null; },
      cues: [{ t: () => 2.5, s: 'creak', pos: { x: 3.3, y: 2.5, z: 2.3 }, gain: 0.4 }, { t: c => c.ev('fan'), s: 'creak', pos: { x: 3.3, y: 2.5, z: 2.3 } }, { t: c => c.ev('fan') + FAN_T, s: 'crash_metal', pos: { x: 3.3, y: 0.3, z: 2.3 } }, { t: c => c.ev('fan') + FAN_T + 0.02, s: 'glass', pos: { x: 3.3, y: 0.3, z: 2.3 }, gain: 0.5 }],
      colliders(c) { return c.T - c.ev('fan') > FAN_T ? [[2.75, 0, 1.75, 3.85, 0.3, 2.85]] : []; },
    });

    // ---------- TV next to the front door
    const tvRoot = B.tv(R, 11.93, 1.5, 6.55, -Math.PI / 2);
    const TV_T = 0.48; const tvSp = new Sparker(R, 14);
    W.hazard({
      id: 'tv', name: 'Wall TV', obj: tvRoot, ghost: true, at: new THREE.Vector3(11.8, 1.5, 6.55),
      info: 'The bracket bolts are half out of the drywall. It\'ll come down on whoever walks past.',
      trigger: P => distXZ(P, 11.4, 6.6) < 1.75,
      pose(o, c, g) {
        const tv = o.getObjectByName('tv'), t = c.T - c.ev('tv') - 0.12;
        if (t < 0) { tv.position.set(0, 0, 0); tv.rotation.set(0, 0, 0); }
        else { const k = Math.min(t, TV_T); tv.position.set(0, -1.42 * (k / TV_T) ** 2, 0.15 + k * 1.3); tv.rotation.x = Math.min(Math.PI / 2, (k / TV_T) * Math.PI / 2); }
        if (!g) tvSp.set(c.T, 11.2, 0.1, 6.55, t > TV_T && t < TV_T + 6 ? 0.6 : 0);
      },
      kill(P, c) { const t = c.T - c.ev('tv') - 0.12; if (t < 0 || t > TV_T + 0.03) return null; this.pose(tvRoot, c, true); return hitMesh(P, tvRoot.getObjectByName('tv'), 0.03) ? 'Flattened by a falling 75-inch TV' : null; },
      cues: [{ t: c => c.ev('tv'), s: 'rope', pos: { x: 11.9, y: 1.6, z: 6.55 } }, { t: c => c.ev('tv') + 0.12 + TV_T, s: 'glass', pos: { x: 11.2, y: 0.1, z: 6.55 } }, { t: c => c.ev('tv') + 0.12 + TV_T, s: 'thud', pos: { x: 11.2, y: 0.1, z: 6.55 }, gain: 0.7 }],
      colliders(c) { return c.T - c.ev('tv') - 0.12 > TV_T ? [[10.7, 0, 5.9, 11.9, 0.1, 7.2]] : []; },
    });

    // ---------- front door
    const fd = B.door(R, 12, 8.0, -Math.PI / 2, { color: 0x3a3028, name: 'front' });
    W.hazard({ id: 'fdoorCol', name: '', at: new THREE.Vector3(12, 1, 8), pose() { }, colliders: c => c.has('exit') ? [] : [[11.86, 0, 7.55, 12.0, 2.1, 8.45]] });
    W.inter({
      id: 'exit', at: new THREE.Vector3(11.75, 1.0, 8.0), r: 1.2, label: c => c.has('exit') ? null : 'Leave for work',
      act: c => {
        if (!c.has('keys')) { c.sfx('locked', { x: 12, y: 1, z: 8 }); c.toast('Locked. Your keys are on the bathroom sink.'); return; }
        if (!c.has('gasoff')) { c.toast('You can\'t leave with the gas on. The whole building could go up.'); return; }
        c.log('exit'); c.sfx('door', { x: 12, y: 1, z: 8 });
      },
    });
    W.pose(c => { fd.getObjectByName('front').rotation.y = c.has('exit') ? -Math.min(1.2, (c.T - c.ev('exit')) * 2) : 0; });

    // ---------- lights
    const lamp = (x, z, int = 12) => { const l = new THREE.PointLight(0xffd8a8, int * 0.6, 0, 2); l.position.set(x, H - 0.25, z); R.add(l); B.cyl(0.16, 0.18, 0.06, solid(0xffffff, 0.3, 0, { emissive: 0xffe6c0, emissiveIntensity: 1.6 }), x, H - 0.03, z, R, 20).castShadow = false; return l; };
    lamp(2.3, 5.0, 8); lamp(1.5, 7.5, 10); lamp(7.2, 1.4, 14); lamp(8.5, 5.5, 16); lamp(11, 8, 6);
    W.sun({ dir: [-0.35, 0.5, -0.8], color: 0xffe2b8, intensity: 3.2, box: 10, center: [6, 0, 4.5] });
    W.env = { kind: 'indoor', exposure: 0.72, envInt: 0.3, hemi: [0xdfe8f0, 0x6a5a48, 0.25], bloom: 0.25, ao: true, room: [0.5, 3], amb: [{ name: 'room', gain: 0.5 }], bg: 0x0a0b0d, grade: [1.02, 1.0, 0.97] };

    // alarm clock: rings for the first few seconds
    W.hazard({ id: 'alarm', name: 'Alarm clock', at: new THREE.Vector3(2.18, 0.6, 0.4), pose() { }, sound(c, A) { if (c.T < 7) A.loop('alarmL', 'alarm', { pos: { x: 2.18, y: 0.6, z: 0.4 }, gain: 0.5 }); } });

    W.data.ceilFn = P => P.x < CH1.SX0 ? 2.7 : P.y + 2.0;
    W.spawn = { x: 3.4, y: 0, z: 0.9, yaw: Math.PI };
    // acts 2 and 3: the rest of the building
    buildCorridor(W); buildStairwell(W); buildLobby(W);
    W.ground = -100; W.groundFn = ch1Ground; W.fallCause = 'Fell to your death';
    W.checkpoint({ id: 'cp1', name: 'Stairwell, 4th floor', test: P => P.x > CH1.SX0 + 0.4 && P.y > -0.5 });
    W.checkpoint({ id: 'cp2', name: 'Lobby', test: P => P.x > CH1.LX0 + 0.5 && P.y < CH1.GY + 0.5 });
    const inLobby = c => c.P.x > CH1.LX0 && c.P.y < CH1.GY + 1;
    W.objectives = [
      { text: 'Grab your keys', sub: 'bathroom sink', done: c => c.has('keys'), to: { x: 1.0, y: 0.9, z: 8.5 } },
      { text: 'Turn off the gas stove', sub: 'kitchen', done: c => c.has('gasoff'), to: { x: 7.98, y: 0.9, z: 0.6 } },
      { text: 'Leave the apartment', sub: 'front door', done: c => c.has('exit'), to: { x: 12, y: 1, z: 8 } },
      { text: 'Get to the stairwell', sub: 'end of the corridor', done: c => c.P.x > CH1.SX0 || inLobby(c) || c.has('out'), to: { x: 40.5, y: 0, z: 8 } },
      { text: 'Walk down to the ground floor', sub: 'four floors — the elevator is broken', done: c => inLobby(c) || c.has('out'), to: c => { const y = c.P.y; if (y < -10.5) return { x: 45.8, y: -12, z: 8 }; const fl = Math.min(3, Math.floor(-y / 3 + 0.05)); const yf = -fl * 3; return c.P.y > yf - 1.45 && c.P.z > 3.3 ? { x: 44.4, y: yf - 1.5, z: 2.4 } : { x: 41.6, y: yf - 3, z: 7.5 }; } },
      { text: 'Get out of the building', sub: 'front doors', done: c => c.has('out'), to: { x: CH1.LX1 + 1, y: CH1.GY, z: 8 } },
    ];
    W.hazard({ id: 'out', name: '', at: null, trigger: P => P.x > CH1.LX1 + 0.5 && P.y < CH1.GY + 1, pose() { } });
    W.goal = c => c.has('out');
  },
};
