import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { buildWorld, loadModels, loadTextures, model, digitTex, decal, onPier, rng, W, H, PD, PW } from './world.js';
import { loadMonster } from './monster.js';
import { FX, flashCookie, makeDust, makeHandLight, loadHand } from './view.js';
import * as SND from './audio.js';
import { heartKit } from './heart.js';

const Q = new URLSearchParams(location.search), $ = s => document.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, rnd = (a, b) => a + Math.random() * (b - a), chance = p => Math.random() < p;

// ---------------- the four difficulties ----------------
// clues: F painted facing you, B painted on the far side (look back), key locked box, blind dropped behind you, mirror, uv, flash
const DIFF = {
  easy: { name: 'EASY', L: 21, lit: 0.85, away: [15, 28], near: [5, 7], appear: [4.5, 8], stand: 1.5, speed: 5, stare: 1.15, clues: { F: 1, B: 1, key: 1 } },
  normal: { name: 'NORMAL', L: 28, lit: 0.65, away: [11, 22], near: [6, 9], appear: [3.4, 6.5], stand: 1.1, speed: 6.2, stare: 0.85, clues: { F: 1, B: 1, key: 1, blind: 1, mirror: 1 } },
  hard: { name: 'HARD', L: 39, lit: 0.45, away: [8, 17], near: [6, 11], appear: [2.6, 5], stand: 0.8, speed: 7.6, stare: 0.62, clues: { F: 1, B: 2, key: 1, blind: 1, mirror: 1, uv: 1, flash: 1 } },
  nightmare: { name: 'NIGHTMARE', L: 50, lit: 0.25, away: [6, 13], near: [7, 13], appear: [1.9, 3.8], stand: 0.55, speed: 9.5, stare: 0.45, clues: { F: 1, B: 3, key: 1, blind: 2, mirror: 1, uv: 1, flash: 1 } },
};
// touch screens (iPad, iPhone): on-screen buttons and touch wording; a real keyboard hides them again
const PHONE = Math.min(screen.width, screen.height) < 600; let touch = Q.has('touch') || (navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches);
const setTouch = on => { touch = on; document.body.classList.toggle('touch', on); }; setTouch(touch); document.body.classList.toggle('hub', !!window.__HUB || Q.has('hub'));
const len = D => Object.values(D.clues).reduce((a, b) => a + b, 0);

// ---------------- save ----------------
const KEY = 'turnaround.v1', NOSAVE = Q.has('nosave');
let save = { best: {}, set: { master: 0.9, music: 0.7, sfx: 1, gfx: touch && PHONE ? 1 : 2, bright: 1, sens: 1, mic: 1 } };
if (!NOSAVE) try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) save = { ...save, ...s, set: { ...save.set, ...s.set } }; } catch { }
if (Q.has('gfx')) save.set.gfx = +Q.get('gfx');
const persist = () => { if (!NOSAVE) try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { } };
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------------- renderer ----------------
const canvas = $('#c'), renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.04, 70);
const tall = f => camera.aspect >= 1 ? f : Math.min(104, 2 * Math.atan(Math.tan(f * Math.PI / 360) / Math.pow(camera.aspect, 0.9)) * 180 / Math.PI); // upright screens: see further up and down, so the walls still fit
let scene, composer, fx, M, resScale = 1;
function setupComposer() {
  const g = save.set.gfx; const base = Math.min(devicePixelRatio, [0.7, 0.85, 1.1, 1.6][g]); renderer.setPixelRatio(base * resScale); renderer.setSize(innerWidth, innerHeight, false); renderer.toneMappingExposure = 1.4 * save.set.bright;
  if (composer) { composer.passes.forEach(p => p.dispose?.()); composer.dispose(); }
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio(), { type: THREE.HalfFloatType, samples: g >= 3 ? 4 : g === 2 ? 2 : 0 })); composer.addPass(new RenderPass(scene, camera));
  if (g >= 2) { const ao = new GTAOPass(scene, camera, innerWidth, innerHeight); ao.blendIntensity = 1; ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 8, distanceFallOff: 1, screenSpaceRadius: false }); ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 8 }); composer.addPass(ao); }
  if (g > 0) composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.42, 0.55, 0.85));
  composer.addPass(new OutputPass()); fx = new ShaderPass(FX); composer.addPass(fx);
}
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); if (composer) { renderer.setSize(innerWidth, innerHeight, false); composer.setSize(innerWidth, innerHeight); } });

// ---------------- a run ----------------
let G = null; const keys = {}, look = { x: 0, y: 0, sx: 0, sy: 0 };
const EYE = 1.62;
function disposeScene(s) { s.remove(M.root); s.traverse(o => { if (o.isReflector) o.dispose?.(); }); }
function archGeo() { // the glass inside the arched frame
  const s = new THREE.Shape(), w = 0.225, b = -0.41, a = 0.125; s.moveTo(-w, b); s.lineTo(w, b); s.lineTo(w, a); s.absarc(0, a, w, 0, Math.PI, false); s.lineTo(-w, b); return new THREE.ShapeGeometry(s, 40);
}
// what metal, wet skin and varnish see around them: the corridor itself, photographed once
let envRT = null, pm = null;
function reflect(world) {
  const rt = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType }), cc = new THREE.CubeCamera(0.1, 40, rt), L = [], z = world.L * 0.5, f = scene.fog; scene.fog = null; for (let i = -1; i <= 1; i++) { const l = new THREE.PointLight(0xffb878, 5, 9, 1.6); l.position.set(i % 2 ? 0.95 : -0.95, 2.0, z + i * 3.4); scene.add(l); L.push(l); } const w = new THREE.PointLight(0xfff2dd, 3, 8, 1.5); w.position.set(0, 1.4, z); scene.add(w); L.push(w);
  cc.position.set(0, 1.35, z); const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; scene.add(cc); cc.update(renderer, scene); renderer.toneMapping = tm; scene.remove(cc, ...L); scene.fog = f; pm = pm || new THREE.PMREMGenerator(renderer); envRT?.dispose(); envRT = pm.fromCubemap(rt.texture); rt.dispose(); scene.environment = envRT.texture; scene.environmentIntensity = 0.3;
}
function newRun(dk, demo) {
  const D = DIFF[dk], N = len(D), seed = Q.has('seed') ? +Q.get('seed') : (Math.random() * 1e9) | 0, R = rng(seed);
  const code = Array.from({ length: N }, () => 1 + Math.floor(R() * 9)); // no zero: the flashing light has to be countable
  if (scene) disposeScene(scene);
  scene = new THREE.Scene(); scene.background = new THREE.Color(0x020202); scene.fog = new THREE.FogExp2(0x050504, 0.075);
  const world = buildWorld(scene, D.L, seed, { aniso: renderer.capabilities.getMaxAnisotropy(), lit: D.lit, code: code.join('') });
  scene.add(new THREE.HemisphereLight(0x7d7a76, 0x3a2a1a, 0.42));
  const pool = []; for (let i = 0; i < 5; i++) { const l = new THREE.PointLight(0xffb070, 0, 7.5, 1.7); l.position.y = -50; scene.add(l); pool.push({ l, s: null, cur: 0 }); }
  const flash = new THREE.SpotLight(0xfff0da, 0, 30, 0.66, 0.75, 1.15); flash.castShadow = save.set.gfx > 0; flash.shadow.mapSize.setScalar(save.set.gfx >= 2 ? 2048 : 1024); flash.shadow.camera.near = 0.15; flash.shadow.bias = -0.0004; flash.shadow.normalBias = 0.012; flash.shadow.radius = 3; if (flash.castShadow) flash.map = flashCookie(); scene.add(flash, flash.target);
  const fill = new THREE.PointLight(0xffe2c4, 0, 3.6, 2), rim = new THREE.PointLight(0xa9c4ff, 0, 7, 1.5), red = new THREE.PointLight(0xff1408, 0, 16, 1.1), uvL = new THREE.PointLight(0x5a20ff, 0, 9, 1.4), day = new THREE.PointLight(0xff2a14, 0, 14, 1.3), bounce = new THREE.PointLight(0xffe0bd, 0, 7, 1.5); scene.add(bounce);
  day.position.set(0, 1.5, -0.55); red.position.y = 2.5; uvL.position.y = 2.4; scene.add(fill, rim, red, uvL, day);
  const dust = makeDust(), hand = makeHandLight(); scene.add(dust, camera); camera.clear(); camera.add(hand); hand.visible = !demo;
  scene.add(M.root); M.blood.value = 0; heartKit().heart.removeFromParent(); M.root.visible = false; M.root.rotation.y = Math.PI;

  reflect(world);

  // ---- hide the code in the hallway
  const items = [], shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1));[a[i], a[j]] = [a[j], a[i]]; } return a; };
  const last = world.piers[world.piers.length - 1].z, F = shuffle(world.piers.map(p => ({ p, f: 'F' }))), B = shuffle(world.piers.filter(p => !(p.z === last && p.s === -1)).map(p => ({ p, f: 'B' })));
  const order = shuffle(code.map((_, i) => i)), blood = '#5c0a06', notes = Array(N).fill(null), kinds = Array(N).fill('');
  const add = o => { items.push(o); return o; };
  const paint = (slot, i, col, extra = {}, mat = {}) => { const m = decal(digitTex(i + 1, code[i], col, R), 0.36, 0.576, mat); onPier(m, slot.p, slot.f, 1.5); scene.add(m); return add({ kind: 'digit', i, face: slot.f, z: m.position.z, x: m.position.x, y: 1.5, mesh: m, ...extra }); };
  const metal = new THREE.MeshStandardMaterial({ color: 0x8a7440, metalness: 1, roughness: 0.38 });
  for (const kind in D.clues) for (let c = 0; c < D.clues[kind]; c++) {
    const i = order.pop(); kinds[i] = kind;
    if (kind === 'F') paint(F.pop(), i, blood);
    if (kind === 'B') paint(B.pop(), i, blood);
    if (kind === 'uv') {
      const it = paint(B.pop(), i, '#b48cff', { uv: true, off: true }, { emissive: 0x7a3cff, emissiveIntensity: 0, opacity: 0.05 }); it.mesh.material.emissiveMap = it.mesh.material.map;
      const s = B.pop(), fuse = new THREE.Group(); const gl = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 18), new THREE.MeshPhysicalMaterial({ color: 0xa9793a, roughness: 0.12, transparent: true, opacity: 0.75, emissive: 0x331800 })); fuse.add(gl); for (const q of [-1, 1]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.03, 18), metal); e.position.y = q * 0.058; fuse.add(e); } const nail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.09), world.mats.wood); nail.position.set(0, -0.085, -0.02); fuse.add(nail); fuse.traverse(o => o.castShadow = true); onPier(fuse, s.p, 'B', 1.32); fuse.position.z -= 0.05; scene.add(fuse); add({ kind: 'fuse', face: 'B', z: fuse.position.z, x: fuse.position.x, y: 1.32, mesh: fuse });
      const b = F.pop(), pb = model('power_box_01'); pb.scale.setScalar(0.95); onPier(pb, b.p, 'F', 1.45); pb.position.z += 0.04; scene.add(pb); let door = null; pb.traverse(o => { if (/door/.test(o.name) && !door) door = o; }); add({ kind: 'fusebox', face: 'F', z: pb.position.z, x: pb.position.x, y: 1.45, mesh: pb, door });
    }
    if (kind === 'key') {
      const s = F.pop(), box = new THREE.Group(), wd = world.mats.door, mk = (w, h, d, x, y, z, p = box, m = wd) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); q.castShadow = q.receiveShadow = true; p.add(q); return q; };
      mk(0.40, 0.52, 0.015, 0, 0, 0.008); for (const q of [-1, 1]) { mk(0.018, 0.52, 0.12, q * 0.191, 0, 0.06); mk(0.40, 0.018, 0.12, 0, q * 0.251, 0.06); }
      const dg = decal(digitTex(i + 1, code[i], blood, R), 0.27, 0.432); dg.position.z = 0.019; box.add(dg);
      const piv = new THREE.Group(); piv.position.set(-0.2, 0, 0.125); box.add(piv); mk(0.40, 0.52, 0.018, 0.2, 0, 0, piv); mk(0.05, 0.07, 0.03, 0.36, 0, 0.02, piv, metal); const hole = mk(0.007, 0.02, 0.003, 0.36, -0.005, 0.0365, piv, new THREE.MeshBasicMaterial({ color: 0 })); hole.castShadow = false;
      onPier(box, s.p, 'F', 1.45); scene.add(box); const inside = add({ kind: 'digit', i, face: 'F', z: box.position.z, x: box.position.x, y: 1.45, mesh: dg, off: true }); add({ kind: 'box', face: 'F', z: box.position.z, x: box.position.x, y: 1.45, mesh: box, piv, inside });
      const k = B.pop(), key = new THREE.Group(), ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0055, 10, 24), metal), sh = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.085, 12), metal); ring.position.y = -0.02; sh.position.y = -0.083; key.add(ring, sh); for (const [y, w] of [[-0.108, 0.026], [-0.12, 0.02]]) { const t = new THREE.Mesh(new THREE.BoxGeometry(w, 0.008, 0.006), metal); t.position.set(w / 2, y, 0); key.add(t); } const hook = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.05, 8).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 1, roughness: 0.6 })); key.add(hook); const tag = decal(new THREE.Texture(), 0.05, 0.08, { transparent: false, map: null, color: 0x8d1f14, side: THREE.DoubleSide }); tag.position.set(-0.03, -0.07, 0.004); tag.rotation.z = 0.25; key.add(tag); key.scale.setScalar(1.5); key.traverse(o => o.castShadow = true); onPier(key, k.p, 'B', 1.52); key.position.z -= 0.03; scene.add(key); add({ kind: 'key', face: 'B', z: key.position.z, x: key.position.x, y: 1.4, mesh: key });
    }
    if (kind === 'blind') { // lies behind you, and only exists while you are not looking (the mirror can see it)
      const z = D.L * (0.28 + 0.3 * c + R() * 0.12), n = decal(digitTex(i + 1, code[i], '#26201a', R), 0.2, 0.28, { transparent: false, color: 0xa09070 }); n.rotation.set(-Math.PI / 2, 0, 0.4); n.position.set(0.1, 0.03, z); n.layers.set(2); scene.add(n); add({ kind: 'blind', i, face: 'D', z, x: 0.1, y: 0.03, mesh: n, armed: false });
    }
    if (kind === 'mirror') { // painted so that it only shows in the glass by the exit
      const m = decal(digitTex(i + 1, code[i], '#8c0f08', R, true), 0.40, 0.64, { emissive: 0x4a0502, emissiveIntensity: 0.6 }); onPier(m, { s: -1, x: -(W - PD / 2), z: last }, 'B', 1.55); m.layers.set(2); scene.add(m);
      const g = new THREE.Group(), fr = model('ornate_mirror_01'); fr.scale.setScalar(1.1); g.add(fr); const px = save.set.gfx >= 2 ? 1024 : 512, rf = new Reflector(archGeo(), { textureWidth: px * 0.7 | 0, textureHeight: px, color: 0x8f938c, clipBias: 0.001 }); rf.position.set(0, 0, 0.034); rf.camera.layers.enable(2); g.add(rf); g.position.set(-1.0, 1.55, 0.02); scene.add(g); add({ kind: 'mirror', i, face: 'F', z: 0, x: -1.0, y: 1.53, mesh: rf, grp: g }); world.mirror = rf;
    }
  }
  G = { dk, D, N, L: D.L, code, notes, kinds, world, items, pool, flash, fill, rim, red, uvL, day, bounce, dust, hand, demo,
    z: D.L - 1.9, vz: 0, back: false, yaw: 0, t: 0, bob: 0, stepS: 0, inv: { key: false, fuse: false }, zoom: null, zoomT: 0, pad: '', open: false, openT: 0, alive: true, won: false, paused: false,
    m: { s: 'away', t: 0, next: rnd(...D.away) + 4, d: 8, appearAt: rnd(...D.appear), breathT: 1, stepT: 0, reach: 0 }, lookT: 0, looks: 0, fear: 0, glitch: 0, shake: 0, beat: 0, dim: 1, whisperT: rnd(18, 30), eventT: rnd(12, 24), flashT: 14, flashQ: null, msgT: 0, blackT: 0 };
  camera.layers.set(0); camera.fov = tall(70); camera.updateProjectionMatrix(); world.lcd('- '.repeat(Math.min(N, 10)).trim());
  if (Q.has('z')) G.z = +Q.get('z'); if (Q.has('back')) { G.back = true; G.yaw = Math.PI; }
  setupComposer(); if (!demo) { renderHUD(); msg(`Find the ${N} numbers. Type them into the door at the end.`, 6); } return G;
}

// ---------------- HUD ----------------
function msg(t, secs = 3) { const e = $('#msg'); e.textContent = t; e.style.opacity = 1; if (G) G.msgT = secs; }
const TASK = { F: n => `${n} painted on a pillar in front of you`, B: n => `${n} painted on the far side of pillars. Look back.`, key: () => '1 in a locked box. The key hangs behind a pillar. Look back.', blind: n => `${n} dropped behind you. Only there while you DON'T look. Walk backwards.`, mirror: () => '1 only shows in the mirror beside the exit', uv: () => '1 in invisible paint. Needs power: find the fuse, then the fuse box.', flash: () => `1 is a red light behind you. Count the flashes, ${touch ? 'tap' : 'click'} the red slot to write it down.` };
function renderHUD() {
  $('#slots').innerHTML = G.notes.map((n, i) => `<div class="slot ${n !== null ? 'got' : ''} ${G.kinds[i] === 'flash' ? 'red' : ''}" data-i="${i}"><i>${i + 1}</i>${n !== null ? n : G.kinds[i] === 'flash' ? '?' : ''}</div>`).join('');
  $('#slots').querySelectorAll('.red').forEach(e => e.onclick = ev => { ev.stopPropagation(); const i = +e.dataset.i; G.notes[i] = ((G.notes[i] || 0) % 9) + 1; SND.uiBeep(900, 0.03, 0.05); renderHUD(); });
  let h = ''; for (const k in TASK) { const all = G.kinds.map((q, i) => q === k ? i : -1).filter(i => i >= 0); if (!all.length) continue; const left = all.filter(i => G.notes[i] === null).length; h += `<div class="${left ? '' : 'ok'}">${TASK[k](left || all.length)}</div>`; } $('#tasks').innerHTML = h;
  $('#inv').innerHTML = (G.inv.key ? '<span>Key</span>' : '') + (G.inv.fuse ? '<span>Fuse</span>' : '');
}
function found(i) { if (G.notes[i] !== null) return; G.notes[i] = G.code[i]; SND.sample('rummage', { vol: 0.4, rate: 1.3 }); SND.uiBeep(392, 0.5, 0.05, 'sine'); renderHUD(); const e = $('#slots').children[i]; e.classList.add('pop'); msg(G.notes.every(n => n !== null) ? 'That is all of them. Get to the door.' : `Number ${i + 1} is ${G.code[i]}`, 2.6); if (chance(0.3)) G.m.next = Math.min(G.m.next, G.m.t + rnd(1, 4)); }

// ---------------- input ----------------
addEventListener('touchend', () => SND.resume(), { passive: true });
const FWD = new Set(['KeyW', 'ArrowUp']), BCK = new Set(['KeyS', 'ArrowDown']), TAP = 0.19;
const held = { f: -1, b: -1 };
function turn(back) { if (G.back === back || G.zoom || G.hide) return; G.back = back; SND.sample('rummage', { vol: 0.22, rate: 0.8 }); SND.step({ vol: 0.5 }); if (back) G.looks++; }
addEventListener('keydown', e => {
  if (FWD.has(e.code) || BCK.has(e.code) || e.code === 'Space') e.preventDefault(); SND.resume(); if (e.repeat) return; if (e.isTrusted && touch) setTouch(false); keys[e.code] = true;
  if (!G || G.demo) return; if (e.code === 'Escape' && G.alive && !G.won) { if (G.zoom) return unzoom(); return pause(!G.paused); } if (G.paused || !G.alive || G.won) return;
  if (G.hide) { if (FWD.has(e.code) || BCK.has(e.code) || e.code === 'KeyE' || e.code === 'Space') climbOut(); return; }
  if (G.zoom === 'pad') { const d = /^(?:Digit|Numpad)(\d)$/.exec(e.code); if (d) return press(d[1]); if (e.code === 'Backspace') return press('C'); if (e.code === 'Enter' || e.code === 'NumpadEnter') return press('OK'); }
  if (G.zoom && (BCK.has(e.code) || FWD.has(e.code) || e.code === 'KeyE')) return unzoom();
  if (FWD.has(e.code)) held.f = G.t; if (BCK.has(e.code)) held.b = G.t; if (e.code === 'KeyE' || e.code === 'Space') interact();
});
addEventListener('keyup', e => { keys[e.code] = false; if (!G) return; for (const [set, k, back] of [[FWD, 'f', false], [BCK, 'b', true]]) if (set.has(e.code)) { if (held[k] >= 0 && G.t - held[k] < TAP && !G.paused && G.alive && !G.won) turn(back); held[k] = -1; } });
document.addEventListener('visibilitychange', () => { if (document.hidden) { held.f = held.b = -1; pause(true); micOff(); } else if (G && !G.demo) micOn(); });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; held.f = held.b = -1; if (G && !G.demo && G.alive && !G.won && !NOSAVE) pause(true); });
const aim = (x, y) => { look.x = clamp(x / innerWidth * 2 - 1, -1, 1); look.y = clamp(y / innerHeight * 2 - 1, -1, 1); };
addEventListener('pointermove', e => { if (e.pointerType !== 'touch') aim(e.clientX, e.clientY); });
canvas.addEventListener('contextmenu', e => e.preventDefault());
const ray = new THREE.Raycaster();
function useAt() { // click or tap on the scene
  if (!G || G.demo || G.paused || !G.alive || G.won) return;
  if (G.zoom === 'pad') { ray.setFromCamera({ x: look.x, y: -look.y }, camera); const h = ray.intersectObjects(G.world.keys)[0]; if (h) press(h.object.userData.key); return; }
  if (G.hide) return climbOut(); if (G.zoom) return unzoom(); interact();
}
// a finger: drag to aim the torch, tap to use. On the keypad a tap counts at once, like a real key.
const fing = { id: null, x: 0, y: 0, moved: 0, t: 0 };
canvas.addEventListener('pointerdown', e => {
  SND.resume(); if (e.pointerType !== 'touch') { aim(e.clientX, e.clientY); return useAt(); }
  if (!touch) setTouch(true); if (G && G.zoom === 'pad') { aim(e.clientX, e.clientY); return useAt(); }
  if (fing.id === null) Object.assign(fing, { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, t: performance.now() });
});
addEventListener('pointermove', e => { if (e.pointerId !== fing.id) return; const dx = e.clientX - fing.x, dy = e.clientY - fing.y; fing.x = e.clientX; fing.y = e.clientY; fing.moved += Math.hypot(dx, dy); const u = Math.min(innerWidth, 900) * 0.3; look.x = clamp(look.x + dx / u, -1, 1); look.y = clamp(look.y + dy / u, -1, 1); });
addEventListener('pointerup', e => { if (e.pointerId !== fing.id) return; fing.id = null; if (fing.moved < 12 && performance.now() - fing.t < 350) { aim(e.clientX, e.clientY); useAt(); } });
addEventListener('pointercancel', e => { if (e.pointerId === fing.id) fing.id = null; });
for (const ev of ['touchstart', 'touchmove']) canvas.addEventListener(ev, e => e.preventDefault(), { passive: false });
for (const [id, k] of [['#tfwd', 'f'], ['#tback', 'b']]) { // walk while the finger is down: starts at once, never turns you
  const el = $(id), up = () => { held[k] = -1; el.classList.remove('on'); };
  el.addEventListener('pointerdown', e => { e.preventDefault(); SND.resume(); if (!G || G.paused || !G.alive || G.won || G.zoom) return; try { el.setPointerCapture(e.pointerId); } catch { } held[k] = G.t - TAP - 0.01; el.classList.add('on'); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, up);
}
$('#tturn').addEventListener('pointerdown', e => { e.preventDefault(); SND.resume(); if (G && !G.paused && G.alive && !G.won) turn(!G.back); });
$('#tleave').addEventListener('pointerdown', e => { e.preventDefault(); if (G) { if (G.hide) climbOut(); else unzoom(); } });
$('#trun').addEventListener('pointerdown', e => { e.preventDefault(); if (G) G.runBtn = !G.runBtn; });
$('#tpause').addEventListener('click', () => pause(true));
$('#prompt').onclick = () => { if (!G) return; if (G.hide) climbOut(); else if (G.zoom) unzoom(); else interact(); };

// ---------------- using things ----------------
const facing = () => Math.abs(G.yaw) < 0.6 ? 'F' : G.yaw > Math.PI - 0.6 ? 'B' : '';
function target() { // what E would use right now
  if (!G.alive || G.zoom || G.hide || G.won) return null; const f = facing(); if (!f) return null; let best = null, bd = 9;
  if (f === 'F' && !G.open && G.z < 2.1) { if (look.x > -0.25 || !G.items.some(i => i.kind === 'mirror')) return { kind: 'pad', text: 'Use the keypad' }; }
  for (const it of G.items) { if (it.done || it.kind === 'digit') continue; if (it.kind === 'blind') { if (f === 'F' && it.armed && Math.abs(G.z - it.z) < 0.55) return it; continue; } if (it.face !== f) continue; const d = f === 'F' ? G.z - it.z : it.z - G.z; if (d > 0.15 && d < 2.3) { const q = d + Math.abs(it.x / W - look.x) * 0.8; if (q < bd) { bd = q; best = it; } } }
  if (!best && !G.open) for (const c of G.world.closets) if (Math.abs(c.z - G.z) < 0.8) return { kind: 'closet', c, text: 'Hide in the wardrobe' };
  return best;
}
const LABEL = { key: 'Take the key', fuse: 'Take the fuse', blind: 'Something is under your heel. Pick it up', mirror: 'Look into the mirror' };
function label(t) { if (t.text) return t.text; if (t.kind === 'box') return G.inv.key ? 'Unlock the box' : 'Locked. It needs a key'; if (t.kind === 'fusebox') return G.inv.fuse ? 'Put the fuse in' : 'A fuse is missing'; return LABEL[t.kind]; }
function interact() {
  const it = target(); if (!it) return;
  if (it.kind === 'pad') { G.zoom = 'pad'; G.pad = ''; held.f = held.b = -1; showPad(); return; }
  if (it.kind === 'closet') return climbIn(it.c);
  if (it.kind === 'mirror') { G.zoom = 'mirror'; held.f = held.b = -1; G.mirrorT = 0; return; }
  if (it.kind === 'key') { it.done = true; it.mesh.visible = false; G.inv.key = true; SND.sample('keys', { vol: 0.9 }); msg('A key. Something here is locked.'); G.m.appearAt = Math.min(G.m.appearAt, G.lookT + 1.8); }
  if (it.kind === 'fuse') { it.done = true; it.mesh.visible = false; G.inv.fuse = true; SND.sample('glass', { vol: 0.25, rate: 1.7 }); msg('A fuse. Find the fuse box.'); G.m.appearAt = Math.min(G.m.appearAt, G.lookT + 1.8); }
  if (it.kind === 'box') { if (!G.inv.key) { SND.sample('metal_hit', { vol: 0.4, rate: 1.4 }); return msg('Locked. The key must be on the far side of a pillar.'); } G.inv.key = false; it.done = true; it.open = 0.01; SND.sample('keys', { vol: 0.8 }); setTimeout(() => SND.sample('door_open', { vol: 0.8 }), 350); setTimeout(() => { it.inside.off = false; }, 900); }
  if (it.kind === 'fusebox') { if (!G.inv.fuse) { SND.sample('metal_hit', { vol: 0.4 }); return msg('Dead. The fuse is missing.'); } G.inv.fuse = false; it.done = true; it.open = 0.01; SND.sample('metal_hit', { vol: 0.8 }); SND.zap(); G.uv = true; msg('Purple light... something behind you is glowing.', 4); for (const q of G.items) if (q.uv) { q.off = false; q.mesh.material.opacity = 1; q.mesh.material.emissiveIntensity = 2.2; } }
  if (it.kind === 'blind') { it.done = true; it.mesh.visible = false; found(it.i); G.m.next = Math.min(G.m.next, G.m.t + 1.2); }
  renderHUD();
}
const showPad = () => G.world.lcd(G.pad.padEnd(G.N, '-').split('').join(G.N > 5 ? '' : ' '));
function unzoom() { G.zoom = null; }
function press(k) {
  if (G.open || G.padLock) return; const key = G.world.keys.find(q => q.userData.key === k); if (key) { key.position.z = 0.037; setTimeout(() => { key.position.z = 0.042; }, 110); }
  if (k === 'C') { G.pad = G.pad.slice(0, -1); SND.uiBeep(500, 0.06, 0.08); return showPad(); } if (k !== 'OK') { if (G.pad.length < G.N) G.pad += k; SND.uiBeep(1050 + +k * 40, 0.07, 0.09); showPad(); if (G.pad.length < G.N) return; }
  if (G.pad.length < G.N) return SND.uiBeep(200, 0.15, 0.1); G.padLock = true;
  setTimeout(() => { if (!G || !G.alive) return; G.padLock = false; if (G.pad === G.code.join('')) return openExit(); G.world.lcd('WRONG', '#ff4030'); G.pad = ''; for (let i = 0; i < 3; i++) setTimeout(() => SND.uiBeep(170, 0.2, 0.2, 'sawtooth'), i * 230); setTimeout(() => G && G.zoom === 'pad' && !G.open && showPad(), 1300); if (G.m.s === 'away') G.m.next = 0; G.dim = 0; }, 380);
}
function openExit() { G.open = true; G.openT = 0; G.zoom = null; G.world.lcd('OPEN'); G.world.led.material.color.set(0x20ff30); SND.uiBeep(1320, 0.12, 0.1, 'sine'); setTimeout(() => SND.uiBeep(1760, 0.2, 0.1, 'sine'), 140); setTimeout(() => { SND.sample('door_bang', { vol: 1, rate: 0.6 }); SND.sample('creak', { vol: 0.8, rate: 0.55 }); }, 500); msg("DON'T LOOK BACK. WALK.", 6); G.m.s = 'end'; G.m.t = 0; G.m.d = Math.min(12, G.L - G.z - 0.6); setTimeout(() => SND.sample('whisper', { vol: 1.4, pos: behind(1.2) }), 1800); }

// ---------------- the thing behind you ----------------
// ---------------- hiding ----------------
function climbIn(c) {
  const m = G.m; if (m.s === 'rush' || m.s === 'stand' || m.s === 'stare') return msg('Too late. It can see you.', 2);
  G.hide = { c, t: 0, seen: 0, heard: 0 }; G.back = false; held.f = held.b = -1; G.runBtn = false; G.vz = 0; c.open = 1; SND.sample('door_open', { vol: 0.7, rate: 1.1 }); setTimeout(() => SND.sample('door_close', { vol: 0.6, rate: 1.2 }), 480);
  if (m.s === 'near') startHunt(Math.max(m.d, 2.2)); else m.next = Math.min(m.next, m.t + rnd(3, 7)); msg(MIC.on ? 'Stay quiet. It can hear you.' : "Don't stay in here too long.", 3.5);
}
function climbOut() { const h = G.hide; if (!h || h.t < 0.5) return; const m = G.m; h.c.open = 1; G.hide = null; G.yaw = 0; SND.sample('door_open', { vol: 0.8, rate: 1 });
  if (m.s === 'hunt') { const d = m.z - G.z; m.d = clamp(Math.abs(d), 1, room()); setState('near'); m.until = rnd(...G.D.near) + 1; m.breathT = 0.6; m.reachAt = 99; if (d < 0.6) { G.glitch = 0.9; SND.glitchHit(0.9); } } } // come out while it is there and it is behind you again
function startHunt(d) { const m = G.m; setState('hunt'); m.z = G.z + Math.min(d, Math.max(1.2, room())); m.wait = 0; m.gone = 0; m.stepT = 0; m.breathT = 0.4; m.turn = 0; }
function hunt(dt) { // it walks past the slats, stops, listens
  const m = G.m, h = G.hide, at = new THREE.Vector3(0, 1.6, m.z), dz = m.z - G.z, again = h.seen >= 1; if (dz < 0.15 && m.wait < (again ? 1.4 : 2.4)) { m.wait += dt; m.v = 0; m.turn = lerp(m.turn, 1, 1 - Math.exp(-dt * 3)); if (again && m.wait > 1.3) return found2(); } else { m.v = 0.95; m.z -= dt * m.v; m.turn = lerp(m.turn, 0, 1 - Math.exp(-dt * 3)); }
  if (m.v && (m.stepT -= dt) <= 0) { m.stepT = 0.53; SND.step({ vol: 1.3, heavy: 1, pos: at }); } if ((m.breathT -= dt) <= 0) { m.breathT = rnd(2.2, 3.2); SND.breath(at, 1.8); if (chance(0.5)) SND.sample('z_growl', { vol: 0.8, rate: 0.6, pos: at }); }
  if (Math.abs(dz) < 4.5 && MIC.loud > 0.5) { h.heard += dt; if (h.heard > 0.45) return found2(); } else h.heard = Math.max(0, h.heard - dt * 0.5);
  if (dz < -5) { h.seen++; setState('away'); m.next = rnd(9, 14); m.appearAt = rnd(...G.D.appear); msg('It walked past. Get out before it comes back.', 4); }
}
function found2() { G.hide.c.open = 1; G.hide.c.rip = true; G.yaw = G.hide.c.s * Math.PI / 2; SND.sample('wood_break', { vol: 1.5, rate: 0.8 }); SND.sample('door_bang', { vol: 1.5, rate: 0.8 }); kill('closet'); }

const behind = (d, x = 0) => new THREE.Vector3(x, 1.6, Math.min(G.z + d, G.L - 0.4));
const room = () => Math.max(0.95, G.L - 0.55 - G.z); // how far back the corridor goes from here
// the rare one: each time it comes up behind you there is a 2% chance it does not wait for you to look
const HEART = Q.has('heart') ? +Q.get('heart') : 0.02;
function setState(s) { G.m.s = s; G.m.t = 0; if (s === 'near') G.m.heart = Math.random() < HEART ? rnd(2.5, 4.5) : 0; }
function monster(dt, looking) {
  const m = G.m, D = G.D; m.t += dt;
  if (m.s === 'end') { // the door is open and it has stopped being patient
    m.d = Math.max(1.0, m.d - dt * 2.2); m.stepT -= dt; if (m.stepT <= 0) { m.stepT = 0.24; SND.step({ vol: 1.5, heavy: 1, pos: behind(m.d) }); if (chance(0.25)) SND.sample('z_growl', { vol: 1.3, rate: 0.7, pos: behind(m.d) }); } if (looking) kill(); return;
  }
  if (m.s === 'hunt') return hunt(dt);
  if (looking) {
    G.lookT += dt; if (m.s === 'near') setState('stare');
    if (m.s === 'away' && G.lookT > m.appearAt) { setState('stand'); m.d = Math.min(room(), rnd(8.5, 13)); m.pop = true; M.twist = chance(0.5) ? Math.PI * 0.9 : 0; G.glitch = 0.9; SND.glitchHit(0.9); SND.sample('hit_bone', { vol: 1, rate: 0.7, pos: behind(m.d) }); for (const s of G.world.sconces) if (Math.abs(s.z - G.z - m.d) < 3) { s.dead = 5; SND.zap(new THREE.Vector3(s.x, s.y, s.z)); } }
    if (m.s === 'stand') { M.twist = lerp(M.twist, 0, 1 - Math.exp(-dt * 5)); if (m.t > D.stand + (m.d < 4 ? 0.5 : 0)) { setState('rush'); SND.sample('z_yell', { vol: 1.8, rate: 0.62, dist: 0.5, pos: behind(m.d) }); } }
    if (m.s === 'stare') { if (m.t < dt * 1.5) { SND.sting(1); G.glitch = 1; G.shake = 0.4; } if (m.t > D.stare) return kill(); }
    if (m.s === 'rush') { m.d -= dt * D.speed * (1 + 0.25 * Math.sin(m.t * 19)); m.stepT -= dt; if (m.stepT <= 0) { m.stepT = 0.17; SND.step({ vol: 1.6, heavy: 1, pos: behind(m.d) }); } if (m.d < 1.0) return kill(); }
    return;
  }
  G.lookT = 0; M.twist = 0;
  if (m.s === 'stand' || m.s === 'rush' || m.s === 'stare') { // you turned away in time: it stops, right there
    if (m.s !== 'stand') { G.shake = 0.35; SND.sample('v_gasp_f', { vol: 0.8, rate: 0.8 }); } m.d = clamp(m.d, 0.95, 5); setState('near'); m.until = rnd(...D.near); m.breathT = 0.8; m.appearAt = rnd(...D.appear);
  } else if (m.s === 'away') {
    if (MIC.loud > 0.25) m.next -= dt * MIC.loud * 5; if (MIC.shout > 0.6 && m.next > m.t + 1.2) { m.next = m.t + 1.2; if (!G.toldLoud) { G.toldLoud = true; msg('It heard you.', 2.5); } } // loud: sooner. quiet: the normal time
    if (G.running) m.next -= dt * 1.2; if (m.t > m.next && G.hide) return startHunt(7);
    if (m.t > m.next && !G.back) { setState('near'); m.until = rnd(...D.near) + 2; m.d = Math.min(room(), 7); m.breathT = 2.4; SND.sample('door_open', { vol: 0.5, rate: 0.6, pos: behind(8) }); m.reachAt = chance(0.45) ? rnd(3, 5) : 99; }
  } else if (m.s === 'near') {
    const to = 0.95; if (m.d > to) { m.d = Math.max(to, m.d - dt * 1.7); m.stepT -= dt; if (m.stepT <= 0) { m.stepT = 0.62; SND.step({ vol: 1.1, heavy: 1, pos: behind(m.d) }); } }
    m.breathT -= dt; if (m.breathT <= 0) { m.breathT = rnd(2.9, 3.8); SND.breath(behind(m.d, rnd(-0.4, 0.4)), 1.7); if (chance(0.3)) SND.sample(chance(0.5) ? 'z_growl' : 'z_moan', { vol: 0.8, rate: 0.6, pos: behind(m.d) }); }
    if (m.t > m.reachAt && !G.zoom) { m.reachAt = 99; m.reach = 1.5; SND.sample('hit_bone', { vol: 0.8, rate: 0.5 }); SND.sting(0.55); G.glitch = 0.5; G.shake = 0.25; } // fingers come round your face
    if (m.heart && m.t > m.heart && m.d < 1.3 && !G.zoom && !G.back && G.yaw < 0.3) return kill('heart');
    if (m.t > m.until && !m.heart) { setState('away'); m.next = rnd(...D.away); m.appearAt = rnd(...D.appear); SND.sample('creak', { vol: 0.5, rate: 0.7, pos: behind(4) }); }
  }
  m.reach = Math.max(0, m.reach - dt);
}
function kill(how = 'look') { if (!G.alive) return; G.alive = false; G.how = how; G.killT = 0; G.zoom = null; G.dim = 1; $('#hud').classList.add('hide'); G.blackAt = how === 'heart' ? 4.75 : 1.55; G.overAt = how === 'heart' ? 6.4 : 3;
  if (how === 'heart') { G.rip = { beat: 0.45, n: 0, stage: 0, pitch: camera.rotation.x, pv: 0, sc: 1 }; SND.sample('hit_heavy', { vol: 1.6, rate: 0.6 }); SND.sample('hit_bone', { vol: 1.5, rate: 0.6 }); setTimeout(() => { SND.sample('squish', { vol: 1.6, rate: 0.6 }); SND.sample('wood_break', { vol: 0.8, rate: 1.3 }); SND.sample('v_gasp_f', { vol: 1.4, rate: 0.7 }); }, 90); SND.sting(1.1); G.glitch = 0.9; setTimeout(() => SND.sample('metal_fall', { vol: 0.5, rate: 1.1 }), 420); return; }
  SND.screech(1.25); setTimeout(() => SND.sample('squish', { vol: 1.3, rate: 0.7 }), 900); setTimeout(() => SND.sample('bodyfall', { vol: 1.4, rate: 0.8 }), 1500); G.glitch = 1; }

// ---------------- frame ----------------
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
function update(dt) {
  G.t += dt; const w = G.world, m = G.m; if (G.demo) return demoFrame(dt);
  const target0 = !G.alive && G.how === 'closet' ? G.hide.c.s * Math.PI / 2 : G.back ? Math.PI : 0, dy = target0 - G.yaw; G.yaw += clamp(dy, -1, 1) * Math.min(1, dt * 9) * (Math.abs(dy) > 1 ? 1.15 : 1); if (Math.abs(dy) < 0.004) G.yaw = target0;
  const looking = G.back && G.yaw > 1.9;
  // move: forward is always toward the exit, back is always away from it, whichever way you are looking
  let want = 0; if (G.alive && !G.won && !G.zoom && !G.hide) { if (held.f >= 0 && G.t - held.f > TAP) want = G.back ? -1.25 : -1.85; else if (held.b >= 0 && G.t - held.b > TAP) want = G.back ? 1.75 : 1.2; }
  G.running = false; if (want && !G.tired && (keys.ShiftLeft || keys.ShiftRight || G.runBtn)) { G.running = true; want *= 1.8; }
  G.wind = clamp((G.wind ?? 1) + (G.running ? -dt / 5 : dt / 7), 0, 1); if (G.wind <= 0) { G.tired = true; G.runBtn = false; SND.sample('v_pant', { vol: 0.9 }); } if (G.tired && G.wind > 0.35) G.tired = false; if (G.alive && !G.won && G.wind < 0.7 && (G.pantT = (G.pantT ?? 0) - dt) < 0) { G.pantT = 1.5; SND.sample('v_pant', { vol: 0.75 * (1 - G.wind), rate: 0.95 }); }
  G.vz = lerp(G.vz, want, 1 - Math.exp(-dt * 8)); const oz = G.z; G.z = clamp(G.z + G.vz * dt, G.open && G.openT > 1.6 ? -1 : 1.15, G.L - 1.0); const sp = Math.abs(G.z - oz) / Math.max(dt, 1e-4);
  G.bob += sp * dt; G.str = lerp(G.str ?? 0.72, G.running ? 1.05 : 0.72, 1 - Math.exp(-dt * 5)); G.stp = (G.stp ?? 0) + sp * dt / G.str; if (G.stp - G.stepS > 1) { G.stepS = G.stp; SND.step({ vol: G.running ? 1 : 0.55 }); }
  if (G.alive && !G.won) monster(dt, looking); const near = m.s === 'near' || m.s === 'stare' || m.s === 'end' || (m.s === 'hunt' && Math.abs(m.z - G.z) < 5), hot = m.s === 'rush' || m.s === 'stand' || m.s === 'stare';

  // clues
  const f = facing(), dir = camera.getWorldDirection(v1);
  if (G.alive && !G.won) for (const it of G.items) {
    if (it.kind === 'digit' && !it.off && G.notes[it.i] === null && it.face === f) { const d = f === 'F' ? G.z - it.z : it.z - G.z; if (d > 0.25 && d < 4.2) { v2.set(it.x, it.y, it.z).sub(camera.position).normalize(); if (v2.dot(dir) > 0.82) { it.see = (it.see || 0) + dt; if (it.see > 0.45) found(it.i); } } }
    if (it.kind === 'blind' && !it.armed && G.z < it.z - 1.7) { it.armed = true; SND.sample('rummage', { vol: 1.3, rate: 0.8, pos: behind(1.7) }); SND.sample('bodyfall', { vol: 0.35, rate: 1.4, pos: behind(1.7) }); msg(`Something dropped behind you. Hold ${touch ? 'AWAY' : 'S'} and back up. Don't look.`, 5); }
    if (it.kind === 'blind' && it.armed && !it.done && looking && it.see !== 1 && Math.abs(it.z - G.z) < 4) { it.see = 1; msg("It isn't there when you look.", 3); }
    if (it.open && it.open < 1) { it.open = Math.min(1, it.open + dt * 1.1); const e = 1 - (1 - it.open) ** 3; if (it.piv) it.piv.rotation.y = -e * 2.0; if (it.door) it.door.rotation.y = -e * 1.7; }
  }
  if (G.zoom === 'mirror') { G.mirrorT += dt; if (G.mirrorT > 1.1) { const it = G.items.find(q => q.kind === 'mirror'); if (!it.seen) { it.seen = true; found(it.i); } } if (G.mirrorT > 1.6 && !G.mirrorScare) { G.mirrorScare = true; if (m.s === 'away') { setState('near'); m.until = rnd(...G.D.near); m.reachAt = 99; } m.d = Math.min(1.3, room()); m.breathT = 0.5; SND.glitchHit(1); SND.sting(0.9); G.glitch = 0.8; } }

  // red lamp: flashes the digit, with a knock for each
  if (G.kinds.includes('flash') && G.alive) { if (!G.flashQ) { if ((G.flashT -= dt) < 0) G.flashQ = { n: G.code[G.kinds.indexOf('flash')], t: 0, k: 0 }; } else { const q = G.flashQ; q.t += dt; const k = Math.floor(q.t / 0.72); if (k < q.n && q.k <= k) { q.k = k + 1; SND.sample('door_bang', { vol: 0.75, rate: 0.7, pos: behind(3) }); } G.red.intensity = k < q.n && q.t % 0.72 < 0.36 ? 16 : 0; if (k >= q.n) { G.flashQ = null; G.flashT = rnd(9, 13); } } G.red.position.z = Math.min(G.L - 0.3, G.z + 3); }

  // whispers and noises: always from behind, always trying to make you turn
  if (G.alive && !G.won && !G.open) { if ((G.whisperT -= dt) < 0) { G.whisperT = rnd(16, 34); SND.sample('whisper', { vol: near ? 1.2 : 0.8, pos: behind(near ? 0.8 : 3, rnd(-0.6, 0.6)) }); } if ((G.eventT -= dt) < 0) { G.eventT = rnd(11, 26); const k = Math.random(); if (k < 0.22) SND.sample('v_cry_f', { vol: 0.5, rate: 0.75, muffle: 0.5, pos: behind(9) }); else if (k < 0.36) SND.sample('v_laugh_f', { vol: 0.45, rate: 0.65, muffle: 0.4, pos: behind(8) }); else if (k < 0.62) { const d = w.doors.reduce((a, b) => Math.abs(b.z - G.z - 1) < Math.abs(a.z - G.z - 1) ? b : a); SND.sample('door_bang', { vol: 1.5, rate: 0.8, pos: new THREE.Vector3(d.x, 1.2, d.z) }); setTimeout(() => SND.sample('door_bang', { vol: 1.2, rate: 0.8, pos: new THREE.Vector3(d.x, 1.2, d.z) }), 260); G.shake = 0.25; } else if (k < 0.8) SND.sample('metal_fall', { vol: 0.6, rate: 0.7, pos: behind(7) }); else { G.dim = 0; SND.zap(behind(2)); } } }

  // exit
  if (G.open) { G.openT += dt; const e = clamp((G.openT - 0.5) / 1.8, 0, 1); w.exitPivot.rotation.y = (1 - (1 - e) ** 2) * 1.75; w.beyond.visible = true; G.day.color.set(0xe8f2ff); G.day.position.set(0, 1.5, -0.55); G.day.intensity = e * 14; if (G.z < -0.35 && !G.won && G.alive) win(); }

  // camera
  G.zoomT = lerp(G.zoomT, G.zoom ? 1 : 0, 1 - Math.exp(-dt * 6)); const k = 1 - Math.exp(-dt * 9); look.sx = lerp(look.sx, look.x, k); look.sy = lerp(look.sy, look.y, k);
  const br = Math.sin(G.t * 1.4) * 0.006, sway = Math.sin(G.stp * Math.PI), sh = G.shake = Math.max(0, G.shake - dt); const go = Math.min(1, sp), big = 1 + (G.runA = lerp(G.runA ?? 0, G.running ? 1 : 0, 1 - Math.exp(-dt * 6))) * 1.5, tv = (G.yaw - (G.oy ?? G.yaw)) / Math.max(dt, 1e-3); G.oy = G.yaw; G.tv = lerp(G.tv ?? 0, tv, 1 - Math.exp(-dt * 14)); const mid = Math.sin(clamp(G.yaw, 0, Math.PI)) * Math.min(1, Math.abs(G.tv) / 4);
  camera.position.set(sway * 0.016 * big + mid * 0.05, EYE + br - (0.5 + 0.5 * Math.cos(G.stp * Math.PI * 2)) * 0.024 * go * big - mid * 0.045, G.z - mid * 0.04); fx.uniforms.blur.value = clamp(G.tv * 0.0022, -0.02, 0.02);
  camera.rotation.set(-look.sy * 0.42 + (Math.random() - .5) * sh * 0.05, G.yaw - look.sx * 0.62, sway * 0.005 * big + G.tv * 0.007 + (Math.random() - .5) * sh * 0.05, 'YXZ'); camera.rotation.x += Math.sin(G.stp * Math.PI * 2) * 0.004 * go * big - mid * 0.05;
  G.hideT = clamp((G.hideT ?? 0) + (G.hide ? dt : -dt) / 0.55, 0, 1); if (G.hide) { G.hide.t += dt; G.hc = G.hide.c; G.z = lerp(G.z, G.hc.z, 1 - Math.exp(-dt * 7)); } if (G.hideT > 0 && G.hc) { const e = G.hideT * G.hideT * (3 - 2 * G.hideT), c = G.hc; camera.position.lerp(v2.set(c.s * (W - 0.19), 1.60 + br, c.z), e); camera.rotation.y = lerp(camera.rotation.y, c.s * Math.PI / 2 - look.sx * 0.55, e); camera.rotation.x = lerp(camera.rotation.x, -look.sy * 0.2, e); }
  for (const c of w.closets) { c.open = Math.max(0, c.open - dt / 1.05); const q = c.rip ? 1 : Math.sin(Math.min(1, (1 - Math.abs(c.open * 2 - 1)) * 1.3) * Math.PI / 2); c.ang = lerp(c.ang, c.rip ? 1.9 : q * 1.75, 1 - Math.exp(-dt * (c.rip ? 25 : 10))); c.doors[0].rotation.y = -c.ang; c.doors[1].rotation.y = c.ang; }
  let fov = 70 + G.runA * 5; if (G.zoomT > 0.005 && (G.zoom || G.lastZoom)) { G.lastZoom = G.zoom || G.lastZoom; const z = G.zoomT, pad = G.lastZoom === 'pad'; camera.position.lerp(pad ? v2.set(0.98, 1.36, 0.60) : v2.set(-1.10, 1.60, 0.95), z); camera.rotation.x *= 1 - z; camera.rotation.y = lerp(camera.rotation.y, pad ? 0 : -0.10, z) - (pad ? 0 : look.sx * 0.05 * z); fov = lerp(70, pad ? 46 : 48, z); } else G.lastZoom = null;

  // the body itself
  const vis = !G.alive || m.s === 'hunt' || (looking && m.s !== 'away') || (near && (m.reach > 0 || G.zoom === 'mirror' || (w.mirror && G.z < 6))); M.root.visible = vis;
  const pace = clamp(((G.pd ?? m.d) - m.d) / Math.max(dt, 1e-3), 0, 11); G.pd = m.d;
  if (!G.alive) (G.how === 'heart' ? ripFrame : killFrame)(dt);
  else if (m.s === 'hunt') { const sd = G.hide ? G.hide.c.s : 1; M.root.position.set(-sd * 0.12 + sd * m.turn * 0.28, 0, m.z); M.root.rotation.y = Math.PI - sd * m.turn * 1.45; M.pose(G.t, dt, 'loom', m.v || 0); }
  else if (vis) { M.root.rotation.y = Math.PI; const reach = m.reach > 0 && !looking, out = reach ? Math.max(0, 0.9 - m.reach) * 0.5 + Math.max(0, m.reach - 1.2) : 0; M.root.position.set(reach ? 0 : Math.sin(m.t * 0.7) * 0.02, reach ? 0.05 : 0, G.zoom === 'mirror' ? 2.7 : G.z + (reach ? 0.5 + out * 0.6 : m.d)); if (m.pop) { m.pop = false; M.pose(G.t, 1, 'stand'); }
    M.pose(G.t, dt, reach ? 'kill' : m.s === 'rush' ? 'rush' : m.s === 'stand' && m.d > 3 ? 'stand' : 'loom', G.zoom === 'mirror' ? 0 : pace); if (reach) hands(0, 0.30 - out * 0.5, 0.205 + out * 0.25, -0.06, true); }
  fov = tall(fov); if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); } lights(dt, near, hot);
  // fear: everything you feel when it is close, so you can play with the sound off too
  const fearT = !G.alive ? 1 : m.s === 'hunt' ? clamp(1.15 - Math.abs(m.z - G.z) * 0.13, 0.25, 1) : m.s === 'near' ? clamp(1.25 - m.d * 0.16, 0.35, 0.95) : hot || m.s === 'end' ? 1 : looking ? clamp(G.lookT / m.appearAt, 0, 1) * 0.6 : 0.1; G.fear = lerp(G.fear, fearT, 1 - Math.exp(-dt * 2.4)); G.glitch = Math.max(0, G.glitch - dt * 1.5);
  if (G.alive && !G.won && (G.beat -= dt) < 0 && G.fear > 0.25) { G.beat = lerp(1.15, 0.42, G.fear); SND.heartbeat(0.25 + G.fear * 0.75); $('#edge').style.opacity = G.fear * 0.9; setTimeout(() => $('#edge').style.opacity = G ? G.fear * 0.45 : 0, 130); } if (G.fear <= 0.25) $('#edge').style.opacity = 0;
  fx.uniforms.vign.value = 0.62; const S = SND.setLoop; S('amb', G.won || !G.alive ? 0 : 0.85 - G.fear * 0.4); S('ten', G.alive && !G.won ? (near ? 0.75 : looking ? 0.4 : 0) : 0, 1.6); S('chase', G.alive && !G.won && (m.s === 'rush' || m.s === 'end') ? 0.9 : 0, 0.3); S('vent', 0.10); S('buzz', 0.008); S('esc', G.won ? 0.9 : 0, 3);
  if (G.alive && !G.won) { const t = target(), p = $('#prompt'), txt = G.zoom ? '' : G.hide ? (touch ? '' : '<b>E</b>Climb out') : t ? `<b>${touch ? 'TAP' : 'E'}</b>${label(t)}` : ''; if (p.dataset.t !== txt) { p.dataset.t = txt; p.innerHTML = txt; } $('#msg').classList.toggle('hide', G.zoom === 'pad'); $('#padhelp').classList.toggle('hide', !G.zoom); $('#padhelp').textContent = touch ? (G.zoom === 'pad' ? 'Tap the keys' : '') : G.zoom === 'pad' ? 'Type the code or click the keys. S steps back.' : 'S steps back'; if (touch) { const h = $('#hud'); h.classList.toggle('zoomed', !!G.zoom || !!G.hide); $('#tleave').textContent = G.hide ? 'Climb out' : 'Step back'; $('#trun').classList.toggle('on', !!G.runBtn); h.classList.toggle('back', G.back); } $('#hud').classList.toggle('hidden', !!G.hide); }
  if (G.alive && !G.won) { const st = $('#stam'); st.style.opacity = G.wind < 0.99 ? 1 : 0; st.firstChild.style.width = G.wind * 100 + '%'; st.classList.toggle('low', !!G.tired); const nz = $('#noise'); nz.classList.toggle('hide', !MIC.on); if (MIC.on) { nz.lastChild.firstChild.style.width = clamp(MIC.loud, 0.02, 1) * 100 + '%'; nz.classList.toggle('low', MIC.loud > 0.25); } }
  if (G.msgT > 0 && (G.msgT -= dt) <= 0) $('#msg').style.opacity = 0; if (!G.alive) { G.killT += dt; $('#black').style.opacity = clamp((G.killT - G.blackAt) / (G.how === 'heart' ? 0.7 : 0.12), 0, 1); if (G.killT > G.overAt && !G.over) { G.over = true; lose(); } }
  if (G.won) { $('#white').style.opacity = clamp((G.wonT += dt) / 1.6, 0, 1); G.z -= dt * 0.7; if (G.wonT > 2.4 && !G.over) { G.over = true; winScreen(); } }
}
// smooth camera shake: like a head being shaken, not like static
const shk = (t, s) => Math.sin(t * 31 + s * 4) * 0.5 + Math.sin(t * 53 + s * 7) * 0.3 + Math.sin(t * 17 + s) * 0.4;
const vf = new THREE.Vector3(), vr = new THREE.Vector3(), vt = new THREE.Vector3(), vp = new THREE.Vector3(), va = new THREE.Vector3(), vb = new THREE.Vector3();
// both hands come round your head. yaw = where you look, ahead/side/up = where the wrists end up
function hands(yaw, ahead, side, up, fromBehind) {
  vf.set(-Math.sin(yaw), 0, -Math.cos(yaw)); vr.set(Math.cos(yaw), 0, -Math.sin(yaw)); M.root.updateMatrixWorld(true);
  for (const [n, q] of [['L', fromBehind ? -1 : 1], ['R', fromBehind ? 1 : -1]]) { const w = Math.sin(G.t * 9 + q) * 0.006; vt.copy(camera.position).addScaledVector(vf, ahead).addScaledVector(vr, q * (side + w)); vt.y += up + w;
    vp.copy(vr).multiplyScalar(q * 0.8); vp.y -= 0.7; M.limb('arm', 'arm' + n, 'fore' + n, 'hand' + n, vt, vp); if (fromBehind) { va.copy(vf).multiplyScalar(0.75).addScaledVector(vr, -q * 0.55); va.y += 0.22; } else { va.copy(vf).multiplyScalar(-0.55).addScaledVector(vr, -q * 0.12); va.y += 0.8; } vb.copy(vr).multiplyScalar(-q).addScaledVector(vf, fromBehind ? -0.5 : -0.35); M.aimHand(n, va, vb); }
}
function killFrame(dt) { // it is in your face
  const t = G.killT, hid = G.how === 'closet'; if (!hid) G.yaw = G.back ? Math.PI : G.yaw; const yaw = G.yaw, cx = hid ? G.hide.c.s * (W - 0.19) : 0; vf.set(-Math.sin(yaw), 0, -Math.cos(yaw));
  const pull = 1 - (1 - clamp(t / 0.17, 0, 1)) ** 3, dist = lerp(1.7, 0.42, pull) - Math.min(0.14, Math.max(0, t - 0.4) * 0.12) + Math.sin(t * 21) * 0.012 * Math.exp(-t * 1.5), drop = Math.max(0, t - 0.8), q = 0.022 * Math.max(0.3, 1.2 - t);
  camera.position.set(cx + shk(t, 1) * q, EYE - drop * 0.35 + shk(t, 2) * q, G.z + shk(t, 3) * q); camera.rotation.set(shk(t, 4) * q + drop * 0.3 + 0.10 * Math.exp(-t * 7), yaw + shk(t, 5) * q, Math.sin(t * 26) * 0.05 * Math.exp(-t * 0.6) + drop * 0.4, 'YXZ');
  M.root.rotation.y = yaw; M.root.position.set(cx, 0, G.z).addScaledVector(vf, 0.8); M.pose(G.t, t < 0.03 ? 0.6 : dt, 'kill');
  const h = M.b.head.localToWorld(v2.set(0, 0.03, 0.06)); M.root.position.x += cx + vf.x * dist - h.x; M.root.position.y += EYE - h.y; M.root.position.z += G.z + vf.z * dist - h.z; hands(yaw, 0.27 + (1 - pull) * 0.5, 0.205 + (1 - pull) * 0.2, -0.17 - (1 - pull) * 0.25, false);
  G.glitch = t < 0.12 ? 0.8 : Math.random() < 0.06 ? 0.5 : 0.05;
}
// it reaches through your back, and shows you what it took
const ease = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
function ripFrame(dt) {
  const t = G.killT, r = G.rip, K = heartKit(), z = G.z; if (!K.chest.parent || K.chest.parent !== scene) { scene.add(K.chest, K.blood.mesh); M.b.handR.add(K.heart); K.heart.position.set(0.066, -0.118, 0.020); K.heart.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0))); K.heart.rotateZ(0.22); K.heart.rotateX(-0.25); K.heart.visible = K.chest.visible = true; for (const p of [0, 1, 2]) K.blood.step(1); }
  K.chest.position.set(0, 0, z + 0.075); K.chest.rotation.x = 0; M.blood.value = 1; G.yaw = 0;
  // the blow, then the slow lift, then the squeeze
  const out = 1 - Math.exp(-Math.max(0, t - 0.06) * 24) * Math.cos(Math.max(0, t - 0.06) * 22), up = ease(1.25, 2.35, t), crush = ease(3.35, 3.6, t), fall = Math.max(0, t - 3.95), tr = Math.sin(t * 37) * 0.0025 + Math.sin(t * 7.3) * 0.004;
  M.root.rotation.y = Math.PI; M.root.position.set(-0.13, 0, z + 0.40); M.grip = 0.42 + 0.16 * r.sc + crush * 0.75; M.pose(G.t, t < 0.03 ? 1 : dt, 'rip');
  vt.set(0.015 + tr, lerp(1.235, 1.455, up) + tr, z + lerp(0.10, -0.30, out) - up * 0.035); vp.set(0.35, -1, 0.1); M.limb('arm', 'armR', 'foreR', 'handR', vt, vp); va.set(-0.05, 0.20 + up * 0.35, -1); vb.set(-0.12, 1, 0.30 + up * 0.35); M.aimHand('R', va, vb);
  // the heart: a quick double beat that slows down, and stops
  if (t > r.beat && t < 3.3) { r.n++; r.beat = t + 0.50 + r.n * 0.085; r.at = t; SND.heartbeat(1.25); K.heart.getWorldPosition(v1); v1.y += 0.07; K.blood.spray(v1, va.set(-0.1, 1, -0.05), 26, 0.55, 1.25 - r.n * 0.1); }
  const b = t - (r.at ?? -9), puls = Math.exp(-(((b - 0.07) / 0.045) ** 2)) * 0.6 + Math.exp(-(((b - 0.21) / 0.06) ** 2)); r.sc = puls; const sq = 1 - puls * 0.10; K.heart.scale.set(sq * (1 - crush * 0.42), (1 - puls * 0.05) * (1 + crush * 0.16), sq * (1 - crush * 0.38));
  if (r.stage === 0 && t > 0.10) { r.stage = 1; v1.set(0.02, 1.24, z - 0.09); K.blood.spray(v1, va.set(0, 0.35, -1), 170, 1.3, 2.4); G.glitch = 0.8; } if (r.stage === 1 && t > 3.38) { r.stage = 2; K.heart.getWorldPosition(v1); K.blood.spray(v1, va.set(0, 0.5, 0.2), 190, 2.2, 1.7); SND.sample('squish', { vol: 1.8, rate: 0.55 }); SND.sample('z_growl', { vol: 1.5, rate: 0.55, pos: behind(0.5) }); SND.glitchHit(0.8); } if (r.stage === 2 && t > 4.6) { r.stage = 3; SND.sample('bodyfall', { vol: 1.5, rate: 0.75 }); }
  if (t > 0.2 && t < 4 && Math.random() < dt * 34) { v1.set(0.02 + rnd(-0.03, 0.03), 1.20, z - 0.10 - Math.random() * 0.24); K.blood.spray(v1, va.set(0, -0.4, 0), 1, 0.3, 0.3); } K.blood.step(dt);
  // you: thrown forward, looking down, breath gone, then nothing holds you up
  const want = lerp(-1.02, -0.30, up), sub = Math.max(1, Math.ceil(dt / 0.012)); for (let i = 0; i < sub; i++) { const h = dt / sub; r.pv += ((want - r.pitch) * 95 - r.pv * 12) * h; r.pitch += r.pv * h; } const jolt = Math.exp(-t * 7), pant = Math.sin(t * 6.2) * 0.006 * (1 - crush);
  camera.position.set(shk(t, 1) * 0.02 * jolt, EYE + 0.035 * Math.sin(Math.min(1, t / 0.25) * Math.PI) + pant - fall * fall * 0.75, z - 0.05 * (1 - Math.exp(-t * 14)) - shk(t, 3) * 0.012 * jolt); camera.rotation.set(r.pitch + shk(t, 4) * 0.03 * jolt + pant * 1.4 + fall * 0.25, shk(t, 5) * 0.03 * jolt + Math.sin(t * 1.9) * 0.012, 0.05 * Math.sin(t * 1.3) * (1 - jolt) + fall * 0.55, 'YXZ'); K.chest.position.y = -fall * fall * 0.75;
  G.glitch = Math.max(0.02, G.glitch); G.fade = ease(2.6, 4.6, t) * 0.55;
}
const adaptRay = new THREE.Raycaster(); adaptRay.far = 8;
function adapt(dt) { if (((G.adN = (G.adN || 0) + 1) & 3) === 1) { adaptRay.set(camera.position, G.flash.target.position.clone().sub(camera.position).normalize()); const h = adaptRay.intersectObject(G.world.wallMesh, false)[0]; G.adD = h ? h.distance : 8; const f = adaptRay.intersectObject(G.world.floorMesh, false)[0], q = f && (!h || f.distance < h.distance) ? f : h; if (q) { G.bhit = G.bhit || { p: new THREE.Vector3(), c: new THREE.Color() }; G.bhit.p.copy(q.point).addScaledVector(q.face.normal, 0.95); G.bhit.c.set(q === f ? 0xff9a78 : 0xffe6bf); } else G.bhit = null; } const want = clamp(4 + (Math.min(G.adD, M.root.visible && G.yaw > 1.5 ? G.m.d + 0.2 : 9) - 0.6) * 5.6, 3.2, 44); return G.ad = lerp(G.ad ?? want, want, 1 - Math.exp(-dt * 7)); }
function lights(dt, near, hot) {
  const w = G.world, d = G.dim = Math.min(1, G.dim + dt * 0.45), gone = G.open ? 0 : 1;
  for (const s of w.sconces) { s.dead = Math.max(0, s.dead - dt); let t = s.on && !s.dead ? s.base * gone : 0; if (t && s.flick && Math.sin(G.t * (5 + s.flick * 9)) * Math.sin(G.t * 2.3 + s.flick * 40) > 0.55) t *= Math.random() < 0.5 ? 0.15 : 0.8; if (near || hot) t *= Math.random() < 0.12 ? 0.05 : 0.45; t *= d < 0.35 ? 0 : d; s.lv = lerp(s.lv, t, 1 - Math.exp(-dt * 22)); s.bulb.material.color.setRGB(0.03 + s.lv * 2.1, 0.025 + s.lv * 1.25, 0.02 + s.lv * 0.6); }
  const ref = G.z + (G.yaw > 1.5 ? 2.5 : -2.5), on = w.sconces.filter(s => s.on).sort((a, b) => Math.abs(a.z - ref) - Math.abs(b.z - ref)).slice(0, G.pool.length); for (const p of G.pool) if (p.s && !on.includes(p.s)) p.s = null; for (const s of on) if (!G.pool.some(p => p.s === s)) { const p = G.pool.find(p => !p.s); if (p) { p.s = s; p.l.position.set(s.x, s.y, s.z); } } for (const p of G.pool) p.l.intensity = p.s ? p.s.lv * 4.2 : 0;
  // torch
  const e = camera.matrixWorld; camera.updateMatrixWorld(); const fl = (near || hot) && Math.random() < 0.07 ? 0.25 : 1, kill = !G.alive; G.flash.intensity = (kill ? 5 : G.zoom === 'mirror' ? 34 : G.zoom ? 3.2 : adapt(dt)) * fl * (d < 0.25 ? 0.15 : 1); G.flash.position.set(0.17, -0.13, -0.42).applyMatrix4(e); if (kill) G.flash.position.set(0.10, 0.06, 0.12).applyMatrix4(e); if (G.zoom) G.flash.position.set(0.1, 0.12, 0.1).applyMatrix4(e); G.flash.target.position.set(G.zoom || kill ? 0 : look.sx * 0.5, -0.02 - look.sy * 0.2, -4).applyMatrix4(e); if (G.zoom === 'mirror') { G.flash.position.set(0.25, 0.1, 0.1).applyMatrix4(e); G.flash.target.position.set(-0.3, -0.1, 4).applyMatrix4(e); } G.fill.position.copy(camera.position).add(v1.set(0, -0.4, 0)); G.fill.intensity = kill ? 0.5 : (G.m.reach > 0 ? 1.6 : 0.7) * fl; G.hand.visible = !G.zoom && !kill; G.hand.userData.lensMat.color.setScalar(0.4 + fl);
  G.hand.position.set(0.2 + Math.sin(G.bob * 4.36) * 0.005, -0.19 + Math.cos(G.bob * 8.7) * 0.003, -0.36); G.hand.rotation.set(0.05 - look.sy * 0.12, 0.09 - look.sx * 0.12, 0);
  G.rim.intensity = M.root.visible && G.alive && G.yaw > 1.5 ? 2.6 : 0; G.rim.position.set(0.5, 2.5, Math.min(G.L - 0.15, M.root.position.z + 0.9)); if (G.zoom === 'mirror' && M.root.visible) { G.rim.intensity = 3.4; G.rim.position.set(0.1, 2.0, M.root.position.z - 0.9); } G.uvL.intensity = G.uv ? 3.2 : 0; if (G.uv) G.uvL.position.z = G.items.find(i => i.uv).z - 1.2;
  G.hand.position.x += clamp(-(G.tv ?? 0) * 0.010, -0.09, 0.09) + Math.sin(G.stp * Math.PI) * 0.010 * (G.runA ?? 0); G.hand.position.y -= Math.abs(Math.sin(G.stp * Math.PI)) * 0.016 * (G.runA ?? 0) + Math.min(0.05, Math.abs(G.tv ?? 0) * 0.006); G.hand.rotation.z = clamp((G.tv ?? 0) * 0.05, -0.35, 0.35); // the torch hand trails behind a turn
  // light that comes back off whatever the torch hits, and the exit sign's own glow
  { const h = G.bhit, on = h && !G.zoom && !kill; G.bounce.intensity = lerp(G.bounce.intensity, on ? Math.min(5.5, G.flash.intensity * 0.14 + 0.35) * fl : 0, 0.3); if (on) { G.bounce.position.lerp(v1.copy(h.p), 0.35); G.bounce.color.lerp(h.c, 0.2); } scene.environmentIntensity = 0.10 + 0.26 * Math.min(1, d) * gone; if (!G.open) { G.day.position.set(0, 2.35, 0.28); G.day.intensity = 0.55 * (d < 0.35 ? 0.4 : 1); }
    v2.set(look.sx * 0.5 - 0.02, -0.03 - look.sy * 0.2, -4).applyMatrix4(camera.projectionMatrix); fx.uniforms.beam.value.set(v2.x / 2 + 0.5, v2.y / 2 + 0.5, G.zoom || kill || G.hideT > 0.3 ? 0 : 0.030 * fl); }
  if (G.hideT > 0.3) { G.bounce.intensity = 0; G.hand.visible = false; if (!kill) { const s = G.hc.s; G.flash.intensity = 0; const mz = G.m.s === 'hunt' ? G.m.z : G.z; G.fill.intensity = 1.5 * Math.max(0, G.hideT * 2 - 1); G.fill.position.set(s * 0.72, 1.75, mz - 0.45); G.rim.intensity = 2.4; G.rim.position.set(-s * 0.6, 2.6, mz + 0.7); } }
  if (kill && G.how === 'heart') { G.flash.position.set(0.16, 0.10, 0.10).applyMatrix4(e); G.flash.target.position.set(0, -0.1, -1).applyMatrix4(e); G.flash.intensity = 3; G.fill.intensity = 0.4; G.fill.position.set(-0.5, 1.75, G.z - 0.35); }
  const u = G.dust.material.uniforms; u.time.value = G.t; u.cam.value.copy(camera.position); camera.getWorldDirection(u.dir.value); u.on.value = G.zoom ? 0 : fl; u.px.value = renderer.getPixelRatio();
  SND.listener(camera);
}
function demoFrame(dt) { G.z = 13 + Math.sin(G.t * 0.12) * 1.2; G.yaw = Math.PI; camera.position.set(0, EYE, 5.2 + Math.sin(G.t * 0.12) * 0.5); camera.rotation.set(Math.sin(G.t * 0.3) * 0.01, Math.PI + Math.sin(G.t * 0.17) * 0.05, 0, 'YXZ'); const c = G.t % 11; M.root.visible = c > 4; M.root.position.set(0.05, 0, camera.position.z + (c > 9.6 ? 2.6 : 6)); M.root.rotation.y = Math.PI; M.pose(G.t, dt, c > 9.6 ? 'loom' : 'stand'); const z = G.z; G.z = camera.position.z; lights(dt, c > 9.4 && c < 9.9, false); G.z = z; G.hand.visible = false; G.flash.intensity = 13; if (c > 9.55 && c < 9.8) G.glitch = 0.7; G.glitch = Math.max(0, G.glitch - dt * 2); G.fear = 0.3; SND.setLoop('amb', 0.8); for (const k of ['ten', 'chase', 'esc']) SND.setLoop(k, 0); }

// ---------------- microphone: only how loud it is, measured here and thrown away ----------------
const MIC = { on: false, loud: 0, shout: 0, floor: -60, lv: null };
async function micOn() { if (!save.set.mic || (Q.has('mute') && !Q.has('mic')) || MIC.lv || MIC.busy) return; MIC.busy = true; MIC.lv = await SND.micLevel(); MIC.on = !!MIC.lv; MIC.busy = false; MIC.floor = -60; MIC.age = 0; if (MIC.on && (!G || G.demo)) micOff(); }
function micOff() { MIC.lv?.stop(); MIC.lv = null; MIC.on = false; MIC.loud = MIC.shout = 0; }
function micFrame(dt) { if (!MIC.lv) return; const db = MIC.lv.db(); if (!isFinite(db)) return; MIC.age += dt; if (MIC.age < 0.6) { MIC.floor = Math.max(-75, Math.min(-38, db)); return; } // learn how quiet the room is, slowly upwards, quickly downwards
  MIC.floor = clamp(MIC.floor + (db < MIC.floor ? (db - MIC.floor) * Math.min(1, dt * 3) : dt * 0.35), -75, -32); const over = clamp((db - Math.max(MIC.floor + 12, -48)) / 22, 0, 1); MIC.loud = over > MIC.loud ? lerp(MIC.loud, over, 1 - Math.exp(-dt * 18)) : Math.max(over, MIC.loud - dt * 1.3); MIC.shout = lerp(MIC.shout, MIC.loud, 1 - Math.exp(-dt * 6)); }

// ---------------- screens ----------------
const show = id => { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('hide', s.id !== id); };
function best() { for (const k in DIFF) { const e = document.querySelector(`[data-best="${k}"]`); if (e) e.textContent = save.best[k] ? 'Best ' + fmt(save.best[k]) : 'Not escaped yet'; } }
function title() { micOff(); newRun('easy', true); $('#hud').classList.add('hide'); $('#black').style.opacity = $('#white').style.opacity = $('#edge').style.opacity = 0; best(); sub('mainmenu'); show('title'); }
const sub = id => { for (const q of ['mainmenu', 'diffmenu', 'how', 'settings']) $('#' + q).classList.toggle('hide', q !== id); };
function start(d) { SND.resume(); micOn(); $('#black').style.opacity = 1; show(''); held.f = held.b = -1; setTimeout(() => { newRun(d); $('#hud').classList.remove('hide'); $('#white').style.opacity = 0; $('#black').style.opacity = 0; SND.sample('door_close', { vol: 1.2, rate: 0.7, pos: behind(1) }); last = performance.now(); }, 60); }
function pause(on) { if (!G || G.demo || !G.alive || G.won) return; G.paused = on; held.f = held.b = -1; show(on ? 'pause' : ''); if (on) for (const k of ['ten', 'chase']) SND.setLoop(k, 0); }
const DEAD = { look: 'You turned around.', heart: 'It took your heart.', closet: 'It found you.' };
function lose() { $('#dead h1').textContent = DEAD[G.how]; const n = G.notes.filter(x => x !== null).length; $('#deadstat').textContent = `${G.how === 'heart' ? 'It did not wait for you to look. · ' : ''}${G.D.name} · ${n} of ${G.N} numbers found · lasted ${fmt(G.t)}`; show('dead'); $('#black').style.opacity = 0.0; G.paused = true; }
function win() { G.won = true; G.wonT = 0; G.time = G.t; SND.sample('door_close', { vol: 1.4, rate: 0.6, pos: behind(0.6) }); $('#hud').classList.add('hide'); }
function winScreen() { const b = save.best[G.dk], rec = !b || G.time < b; if (rec) { save.best[G.dk] = Math.round(G.time * 10) / 10; persist(); } $('#winstat').textContent = `${G.D.name} · ${fmt(G.time)}${rec ? ' · new best' : ''} · looked back ${G.looks} times`; show('win'); G.paused = true; }
document.addEventListener('click', e => { const b = e.target.closest('[data-go]'), d = e.target.closest('[data-diff]'); if (b || d) { SND.resume(); SND.uiBeep(140, 0.12, 0.1, 'sine'); } if (d) return start(d.dataset.diff); if (!b) return; const g = b.dataset.go; if (g === 'title') title(); else if (g === 'retry') start(G.dk); else if (g === 'resume') pause(false); else sub(g); });
for (const el of document.querySelectorAll('[data-set]')) { const k = el.dataset.set; el.value = save.set[k]; el.oninput = () => { save.set[k] = +el.value; persist(); Object.assign(SND.A.vol, { master: save.set.master, music: save.set.music, sfx: save.set.sfx }); SND.setVolumes(); if (k === 'mic' && !save.set.mic) micOff(); renderer.toneMappingExposure = 1.4 * save.set.bright; if (k === 'gfx') { resScale = 1; setupComposer(); } }; }

// ---------------- go ----------------
let last = performance.now();
// keep it smooth: if frames take too long, draw a little smaller (never below 60%)
const perf = { t: 0, n: 0 };
function autoRes(ms) { if (ms > 250 || !G || G.paused || document.hidden) return; perf.t += ms; if (++perf.n < 50) return; const avg = perf.t / perf.n; perf.t = perf.n = 0; if (avg > 18.3 && resScale > 0.6 && !G.zoom) { resScale = Math.max(0.6, resScale * clamp(Math.sqrt(17.5 / avg), 0.75, 0.93)); setupComposer(); } }
function frame(now) { requestAnimationFrame(frame); autoRes(now - last); const dt = clamp((now - last) / 1000, 0, 0.05); last = now; if (!G) return; micFrame(dt); if (!G.paused) update(dt); const u = fx.uniforms; u.time.value = now / 1000 % 100; u.fear.value = G.fear * 0.8; u.glitch.value = G.glitch; u.hurt.value = G.alive ? 0 : 0.5; u.dark.value = G.alive ? 0 : G.fade || 0; if (!G.paused || !G.over) composer.render(dt); }
(async () => {
  Object.assign(SND.A.vol, { master: save.set.master, music: save.set.music, sfx: save.set.sfx });
  const [mm] = await Promise.all([loadMonster(), loadHand(), loadTextures(), loadModels(['ornate_mirror_01', 'industrial_wall_sconce', 'vintage_grandfather_clock_01', 'power_box_01', 'hanging_picture_frame_01', 'hanging_picture_frame_03', 'fancy_picture_frame_01', 'painted_wooden_chair_01', 'vintage_suitcase', 'GothicCommode_01', 'wheelchair_01']), SND.initAudio(Q.has('mute')), document.fonts.load('40px "Special Elite"'), document.fonts.load('40px "Bebas Neue"'), document.fonts.load('16px Oswald')]); M = mm;
  if (Q.has('go')) { show(''); newRun(Q.get('go')); $('#hud').classList.remove('hide'); } else title();
  window.__cam = () => camera; window.__ta = { get G() { return G; }, M, held, turn, interact, press, kill, look, update, target, unzoom, DIFF, start, setState, MIC, climbIn, climbOut, heartKit }; last = performance.now(); requestAnimationFrame(frame); window.done = 1; if (Q.has('fps')) { let n = 0; const f = () => { n++; requestAnimationFrame(f); }; f(); setInterval(() => { console.log('fps', n / 2, 'audio', SND.A.ready, G.m.s, innerWidth + 'x' + innerHeight, renderer.getPixelRatio()); n = 0; }, 2000); }
})().catch(e => { console.error(e.stack || e); $('#loading').textContent = 'COULD NOT LOAD'; });
