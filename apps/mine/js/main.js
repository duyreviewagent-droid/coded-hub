// Mine a Mountain — start-up, camera, input and the main loop.
import * as THREE from 'three';
import { World, CAMP, BEDROCK_Y } from './world.js';
import { Miner, loadMiner } from './miner.js';
import { U, terrainMaterial, makeSky, makeFarLand, makeForest, makeCamp } from './scene.js';
import { OreField, relicModel, sparkleTexture } from './ores.js';
import { FX } from './fx.js';
import { Audio } from './audio.js';
import { Game, loadState, mountainName } from './game.js';
import { UI } from './ui.js';
import { renderIcons } from './icons.js';
import { ROCKS, fmt } from './items.js';

const Q = new URLSearchParams(location.search);
const DBG = { manual: Q.has('manual'), nosave: Q.has('nosave') };
const lfill = document.getElementById('lfill'), lmsg = document.getElementById('lmsg');
const progress = async (p, msg) => { lfill.style.width = (p * 100) + '%'; lmsg.textContent = msg; await new Promise(r => setTimeout(r, 0)); };

const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !Q.has('nomsaa'), powerPreference: 'high-performance', preserveDrawingBuffer: DBG.manual });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x9fb4c8, 0.0024);
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 5000);

export const G = { state: 'loading', t: 0, hour: 9.5 };
const cam = { yaw: 2.4, pitch: 0.32, dist: 9, tgt: new THREE.Vector3(), want: new THREE.Vector3(), wantDist: 9, overview: false };

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

let belt, world, sky, far, forest, camp, miner, ores, fx, game, ui, S;
const audio = new Audio();
const relicGroup = new THREE.Group(); scene.add(relicGroup);
const glints = [];

async function boot() {
  S = loadState(DBG.nosave);
  if (Q.has('seed')) S.seed = +Q.get('seed');
  if (Q.has('money')) S.money = +Q.get('money');
  ui = new UI();
  await progress(0.05, 'Raising ' + mountainName(S.level) + '…');
  world = new World(S.seed, S.level);
  world.material = terrainMaterial();
  world.generate();
  // replay every dig from the save
  for (const c of S.carves) world.carveRaw(new THREE.Vector3(c[0], c[1], c[2]), c[3]);
  world.carves = S.carves;
  for (const id of S.takenD) if (world.deposits[id]) world.deposits[id].taken = true;
  for (const id of S.takenR) if (world.relics[id]) world.relics[id].taken = true;
  await progress(0.35, 'Carving rock…');
  world.buildAll(); world.dirty.clear();
  scene.add(world.group);
  await progress(0.55, 'Growing forests…');
  sky = makeSky(scene, renderer);
  far = makeFarLand(scene, S.seed);
  forest = makeForest(scene, world, far, 7);
  camp = makeCamp(scene, world);
  ores = new OreField(world, scene);
  // relics lying on the slopes, each with a little twinkle so you can spot them
  const sp = sparkleTexture();
  for (const r of world.relics) {
    const o = relicModel(r.relic.id);
    o.position.copy(r.pos); o.rotation.y = r.rot;
    o.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), r.n));
    o.userData.relic = r; o.visible = !r.taken;
    o.traverse(c => { if (c.isMesh) c.userData.relic = r; });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: sp, color: 0xfff2c0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.setScalar(0.6); s.position.set(0, 0.35, 0); s.userData.twinkle = Math.random() * 10; o.add(s);
    relicGroup.add(o);
  }
  await progress(0.7, 'Waking the miner…');
  const kit = await loadMiner();
  miner = new Miner(kit, scene);
  if (S.pos && world.sample(S.pos[0], S.pos[1] + 1, S.pos[2]) < 0) miner.pos.set(S.pos[0], S.pos[1], S.pos[2]);
  else { const x = CAMP.x - 4, z = CAMP.z - 5; miner.pos.set(x, world.ground(x, z, world.surfaceH(x, z) + 3, 0.2, 8) ?? 0.4, z); }
  miner.heading = Math.atan2(-miner.pos.x, -miner.pos.z);
  miner.setPick(S.pick);
  fx = new FX(scene, world, camera);
  belt = new THREE.PointLight(0xffc890, 0, 10, 1.6); scene.add(belt);
  await progress(0.85, 'Polishing gems…');
  ui.setIcons(renderIcons());
  game = new Game({ world, miner, fx, audio, ores, scene, S, nosave: DBG.nosave, ui });
  game.relicObjs = relicGroup.children;
  game.hourRef = () => G.hour;
  ui.bind(game, audio);
  ui.onAuto = () => { S.auto = !S.auto; ui.auto(); audio.click(); if (!S.auto && !game.goal?.player) game.goal = null; };
  ui.onDyn = () => { if (S.dyn <= 0) { ui.toast('No dynamite left — buy more in the shop'); ui.tab = 'sup'; if (ui.open !== 'shop') ui.toggle('shop'); else ui.shop(); return; } game.placing = game.placing ? null : 'dyn'; ui.placing(!!game.placing); audio.click(); };
  ui.onView = () => { cam.overview = !cam.overview; cam.wantDist = cam.overview ? 70 : 9; audio.click(); };
  G.hour = S.hour ?? 8.5;
  if (Q.has('hour')) G.hour = +Q.get('hour');
  cam.tgt.copy(miner.pos).y += 1.2; cam.want.copy(cam.tgt);
  cam.yaw = miner.heading + Math.PI + 0.5;
  if (Q.has('cam')) { const [y, p, d, x, yy, z] = Q.get('cam').split(',').map(Number); Object.assign(cam, { yaw: y, pitch: p, dist: d, wantDist: d, fixed: true }); cam.tgt.set(x, yy, z); cam.want.copy(cam.tgt); }
  await progress(1, 'Ready');
  // money earned while the game was closed
  const away = (Date.now() - (S.lastSave || Date.now())) / 1000;
  if (!DBG.nosave && S.auto && away > 60 && S.rate > 0) {
    const secs = Math.min(away, 8 * 3600), earn = Math.round(S.rate * secs * 0.5);
    if (earn > 0) { S.money += earn; ui.money(); setTimeout(() => ui.away(`Your miner kept swinging for <b>${fmtTime(secs)}</b> while you were away and earned <b>$${fmt(earn)}</b>.`), 600); }
  }
  ui.hint(S.tut ? '' : 'Your miner digs on his own — <b>click the mountain</b> to choose where · <b>W A S D</b> to walk him yourself · <b>Space</b> to swing · <b>drag</b> to look · <b>scroll</b> to zoom');
  G.state = 'play';
  document.getElementById('loading').classList.add('gone');
  addEventListener('beforeunload', () => game.save());
  document.addEventListener('visibilitychange', () => { if (document.hidden) game.save(); });
  if (!DBG.manual) requestAnimationFrame(frame);
}
const fmtTime = s => s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min` : `${Math.max(1, Math.floor(s / 60))} min`;

// ---------------------------------------------------------------- input
let drag = null;
const startAudio = () => audio.init();
canvas.addEventListener('pointerdown', e => { startAudio(); drag = { x: e.clientX, y: e.clientY, moved: 0, btn: e.button }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
  drag.moved += Math.abs(dx) + Math.abs(dy);
  if (drag.moved > 5) { cam.dragT = performance.now(); cam.yaw -= dx * 0.006; cam.pitch = Math.max(-0.15, Math.min(1.35, cam.pitch + dy * 0.005)); cam.fixed = false; }
});
canvas.addEventListener('pointerup', e => { if (drag && drag.moved <= 6 && drag.btn === 0) click(e.clientX, e.clientY); drag = null; });
canvas.addEventListener('wheel', e => { e.preventDefault(); cam.wantDist = Math.max(3, Math.min(110, cam.wantDist * Math.exp(e.deltaY * 0.0012))); cam.overview = cam.wantDist > 40; }, { passive: false });
canvas.addEventListener('contextmenu', e => e.preventDefault());
// WASD / arrow keys walk the miner (relative to the camera); Shift runs; Space swings at what's in front
const keys = new Set();
const MOVE = { w: 'f', arrowup: 'f', s: 'b', arrowdown: 'b', a: 'l', arrowleft: 'l', d: 'r', arrowright: 'r' };
addEventListener('keydown', e => {
  startAudio();
  if (!game || e.metaKey || e.ctrlKey || e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (k === 'escape') { if (game.placing) { game.placing = null; ui.placing(false); } else if (ui.open) ui.toggle(null); }
  if (MOVE[k] || k === ' ' || k === 'shift') { keys.add(MOVE[k] || k); e.preventDefault(); }
});
addEventListener('keyup', e => { const k = e.key.toLowerCase(); keys.delete(MOVE[k] || k); });
addEventListener('blur', () => keys.clear());
function manualInput() {
  const f = (keys.has('f') ? 1 : 0) - (keys.has('b') ? 1 : 0), r = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0);
  if (!f && !r) return { x: 0, z: 0, run: false, swing: keys.has(' ') };
  // camera forward on the ground plane
  const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = -fz, rz = fx;
  const x = fx * f + rx * r, z = fz * f + rz * r, l = Math.hypot(x, z);
  return { x: x / l, z: z / l, run: keys.has('shift'), swing: keys.has(' ') };
}
addEventListener('pointerdown', startAudio, { once: true });

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function inCut(p) {   // matches the shader's cutaway, so you can't click rock you can't see
  if (U.uCut.value <= 0) return false;
  const seg = U.uTgt.value.clone().sub(U.uCam.value), t = Math.max(0, Math.min(1, p.clone().sub(U.uCam.value).dot(seg) / seg.lengthSq()));
  const r = U.uCut.value * (1 - THREE.MathUtils.smoothstep(t, 0.78, 0.98));
  return p.distanceTo(U.uCam.value.clone().addScaledVector(seg, t)) < r;
}
function click(x, y) {
  if (!game) return;
  ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const terr = ray.intersectObjects(world.group.children, false).filter(h => !inCut(h.point));
  const tHit = terr[0];
  const tD = tHit ? tHit.distance : 1e9;
  // relics
  const rh = ray.intersectObjects(relicGroup.children, true).filter(h => h.object.userData.relic && !h.object.userData.relic.taken && h.distance < tD + 0.6)[0];
  if (rh && !game.placing) { game.orderRelic(rh.object.userData.relic); audio.click(); return; }
  // the camp shack opens the shop
  const ch = ray.intersectObject(camp.group, true)[0];
  if (ch && ch.distance < tD) { ui.toggle('shop'); return; }
  // ore you can see (exposed in a wall)
  if (!game.placing) {
    const oh = ray.intersectObjects(Object.values(ores.meshes), false).filter(h => !inCut(h.point) && h.distance < tD + 0.35)[0];
    if (oh) { const dep = world.deposits[oh.object.userData.map[oh.instanceId]]; if (dep && !dep.taken) { game.orderOre(dep); audio.click(); return; } }
  }
  if (!tHit) return;
  const n = tHit.face ? tHit.face.normal.clone().transformDirection(tHit.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
  const gn = world.grad(tHit.point.x, tHit.point.y, tHit.point.z).negate().normalize();
  if (gn.lengthSq() > 0.5) n.copy(gn);
  if (game.placing === 'dyn') { game.orderDynamite(tHit.point, n); game.placing = null; ui.placing(false); audio.click(); return; }
  game.orderDig(tHit.point, n);
  audio.click();
  if (!S.tut || S.tut < 2) { S.tut = 2; ui.hint(''); }
}

// ---------------------------------------------------------------- camera
function dampAngle(a, b, k) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; }
function updateCamera(dt) {
  const under = game.under > 0.45 && !cam.overview;
  if (!cam.fixed) {
    cam.want.copy(miner.pos); cam.want.y += under ? 1.45 : 1.25;
    if (cam.overview) cam.want.lerp(new THREE.Vector3(0, 12, 0), 0.6);
  }
  // in a tunnel the camera swings round behind the miner (unless you've just looked around yourself)
  if (under && !cam.fixed && !(game.manualT > 0) && performance.now() - (cam.dragT || 0) > 3500) {
    cam.yaw = dampAngle(cam.yaw, miner.heading + Math.PI + 0.35, 1 - Math.exp(-1.6 * dt));
    cam.pitch += (0.2 - cam.pitch) * (1 - Math.exp(-1.6 * dt));
  }
  cam.tgt.lerp(cam.want, 1 - Math.exp(-5 * dt));
  cam.dist += (cam.wantDist - cam.dist) * (1 - Math.exp(-4 * dt));
  const cp = Math.cos(cam.pitch);
  camera.position.set(cam.tgt.x + Math.sin(cam.yaw) * cp * cam.dist, cam.tgt.y + Math.sin(cam.pitch) * cam.dist, cam.tgt.z + Math.cos(cam.yaw) * cp * cam.dist);
  // in a tunnel: sit back along the path the miner dug (that space is open), a little above his head
  if (under && !cam.fixed && performance.now() - (cam.dragT || 0) > 3500 && game.trail.length > 3) {
    let acc = 0, pt = game.trail[game.trail.length - 1], prev = miner.pos;
    for (let i = game.trail.length - 1; i >= 0; i--) { acc += game.trail[i].distanceTo(prev); prev = game.trail[i]; pt = prev; if (acc > Math.min(5, cam.wantDist * 0.6)) break; }
    const hz = Math.hypot(pt.x - miner.pos.x, pt.z - miner.pos.z);
    if (hz < 1.5) { cam.tunnelPos = null; return regularCamera(dt, under); }   // trail goes straight up/down (a pit): use the normal camera
    const want = pt.clone(); want.y += 1.7;
    for (let k = 0; k < 6 && world.sample(want.x, want.y + 0.25, want.z) > -0.2; k++) want.y -= 0.2;
    cam.tunnelPos = cam.tunnelPos ? cam.tunnelPos.lerp(want, 1 - Math.exp(-2.5 * dt)) : want.clone();
    camera.position.copy(cam.tunnelPos);
    const d = camera.position.clone().sub(cam.tgt); cam.yaw = Math.atan2(d.x, d.z); cam.pitch = Math.asin(Math.max(-0.9, Math.min(0.9, d.y / Math.max(0.1, d.length()))));
    camFree = d.length();
  } else { cam.tunnelPos = null; regularCamera(dt, under); return; }
  finishCamera();
}
function regularCamera(dt, under) {
  // the camera never goes inside the rock: it slides in toward the miner instead
  if (!cam.overview && !cam.fixed) {
    const dir = camera.position.clone().sub(cam.tgt), L = dir.length(); dir.normalize();
    let free = L;
    for (let t = 0.3; t < L; t += 0.15) { const q = cam.tgt.clone().addScaledVector(dir, t); if (world.sample(q.x, q.y, q.z) > -0.38) { free = Math.max(0.55, t - 0.3); break; } }
    // squeezed against a slope outdoors? rise up and look down over it instead
    if (!under && free < Math.min(L, 4) && performance.now() - (cam.dragT || 0) > 1500) cam.pitch = Math.min(1.25, cam.pitch + dt * 1.4);
    camFree += (free - camFree) * (free < camFree ? 1 : 1 - Math.exp(-2.5 * dt));
    camera.position.copy(cam.tgt).addScaledVector(dir, Math.min(L, camFree));
  } else camFree = cam.dist;
  finishCamera();
}
function finishCamera() {
  // never under the valley floor
  const floor = (far && Math.max(Math.abs(camera.position.x), Math.abs(camera.position.z)) > 35) ? far.h(camera.position.x, camera.position.z) + 1 : -1e9;
  if (camera.position.y < floor) camera.position.y = floor;
  if (fx.shake > 0) camera.position.add(new THREE.Vector3((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)).multiplyScalar(fx.shake * 0.25));
  camera.lookAt(cam.tgt);
  U.uCam.value.copy(camera.position); U.uTgt.value.copy(miner.pos).y += 1.0;
  U.uCut.value = 0;
  camera.near = camFree < 1.5 && !cam.overview ? 0.05 : 0.1; camera.updateProjectionMatrix();
  ui.youTag(cam.overview && game.under > 0.4 ? miner.pos.clone().add(new THREE.Vector3(0, 1.2, 0)) : null, camera, (world.surfaceH(miner.pos.x, miner.pos.z) - miner.pos.y));
}

// ---------------------------------------------------------------- loop
let hudT = 0, camFree = 9;
function step(dt) {
  G.t += dt;
  U.uTime.value = G.t;
  G.hour = (G.hour + dt * 0.022) % 24;           // a day lasts ~18 minutes
  world.flush(12);
  game.manual = manualInput();
  game.update(dt);
  miner.update(dt);
  fx.update(dt, world);
  updateCamera(dt);
  sky.setTime(G.hour, miner.pos);
  // headlamp: on at night and underground
  const lampOn = Math.max(game.under, sky.night);
  miner.lamp.intensity = THREE.MathUtils.lerp(miner.lamp.intensity, lampOn > 0.3 ? 45 : 0, 1 - Math.exp(-6 * dt));
  belt.position.copy(miner.pos).add(new THREE.Vector3(0, 1.6, 0)); belt.intensity = THREE.MathUtils.lerp(belt.intensity, game.under > 0.4 ? 7 : 0, 1 - Math.exp(-4 * dt));
  miner.lens.material.color.setScalar(lampOn > 0.3 ? 1 : 0.35);
  if (camp) { camp.fireLight.intensity = (2.6 + Math.sin(G.t * 13) * 0.4 + Math.sin(G.t * 7.3) * 0.3) * (0.4 + sky.night); camp.flame.scale.y = 1 + Math.sin(G.t * 11) * 0.15; if (Math.random() < 0.3) fx.smoke(camp.flame.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.3, 0))); }
  for (const o of relicGroup.children) { const s = o.children[o.children.length - 1]; if (s.isSprite) { s.userData.twinkle += dt; const k = Math.max(0, Math.sin(s.userData.twinkle * 2.2)); s.material.opacity = k * k * 0.9; s.material.rotation += dt; } }
  updateGlints(dt);
  ui.updateMarker(dt, camera);
  const camDist = miner.pos.distanceTo(camp.group.position);
  audio.ambience(dt, { under: game.under, night: sky.night, camp: Math.max(0, 1 - camDist / 14), height: miner.pos.y });
  hudT -= dt;
  if (hudT <= 0) {
    hudT = 0.25;
    const depth = world.surfaceH(miner.pos.x, miner.pos.z) - miner.pos.y;
    const rk = ROCKS[world.rockIdAt(miner.pos.x, miner.pos.y + 1, miner.pos.z)] || ROCKS[world.rockIdAt(miner.pos.x, miner.pos.y - 0.4, miner.pos.z)];
    const h = Math.floor(G.hour), mm = Math.floor((G.hour % 1) * 60);
    ui.hud({ depth: game.under > 0.4 ? Math.max(depth, 0) : 0, rock: rk ? rk.name : 'Rock', alt: miner.pos.y, time: `${h % 12 || 12}:${String(mm).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}` });
  }
}
// ores your headlamp/ear can pick out through the rock: little twinkles you can click
const glintTex = sparkleTexture();
function updateGlints(dt) {
  const near = game.depositsNear(game.chest, game.senseR).slice(0, 10);
  while (glints.length < near.length) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintTex, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.renderOrder = 10; scene.add(s); glints.push(s);
  }
  glints.forEach((s, i) => {
    const d = near[i]; s.visible = !!d; if (!d) return;
    s.position.copy(d.pos);
    const tw = 0.5 + 0.5 * Math.sin(G.t * 3 + i * 1.7);
    s.material.color.set(d.item.color).lerp(new THREE.Color(1, 1, 1), 0.5);
    s.material.opacity = 0.35 + tw * 0.5;
    s.scale.setScalar(0.18 + tw * 0.12 + Math.log10(d.item.value) * 0.05);
  });
}
function render() { renderer.render(scene, camera); }
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  step(dt); render();
  requestAnimationFrame(frame);
}

window.MM = { G, cam, step, render, get world() { return world; }, get miner() { return miner; }, get game() { return game; }, get ui() { return ui; }, get fx() { return fx; }, scene, camera, renderer, THREE, click };
boot().catch(e => { console.error(e); lmsg.textContent = 'Error: ' + e.message; });
