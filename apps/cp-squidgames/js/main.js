// Squid Games — engine, game flow, character creator, save/load.
import * as THREE from '../three/three.module.js';
import { EffectComposer } from '../three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from '../three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from '../three/addons/postprocessing/GTAOPass.js';
import { RoomEnvironment } from '../three/addons/environments/RoomEnvironment.js';
import * as AU from './audio.js';
import { Person, randomLook, strengthOf, massOf, buildName, SKIN } from './people.js';
import { CAST } from './cast.js';
import * as hall from './games/hall.js';
import * as rlgl from './games/rlgl.js';
import * as honeycomb from './games/honeycomb.js';
import * as tug from './games/tug.js';
import * as marbles from './games/marbles.js';
import * as bridge from './games/bridge.js';
import * as final from './games/final.js';
import * as pentathlon from './games/pentathlon.js';
import * as mingle from './games/mingle.js';
import * as hideseek from './games/hideseek.js';
import * as jumprope from './games/jumprope.js';
import * as skysquid from './games/skysquid.js';
import * as lightsout from './games/lightsout.js';
import * as recruit from './games/recruit.js';

const Q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
export const PRIZE_EACH = 100000000;

// ---------------- renderer ----------------
const canvasEl = $('c');
const renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: Q.has('shot') });
renderer.setPixelRatio(Math.min(devicePixelRatio, Q.has('lowres') ? 1 : 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.22, 0.5, 0.92);
let gtao = null;
const film = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, vig: { value: 0.9 }, grain: { value: 0.035 }, flash: { value: new THREE.Vector4(1, 0, 0, 0) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, vig, grain; uniform vec4 flash; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec2 d = vUv - .5;
      // a hint of lens chromatic aberration at the edges
      float ca = dot(d,d)*.006;
      vec3 c = vec3(texture2D(tDiffuse, vUv + d*ca).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - d*ca).b);
      c *= mix(1., smoothstep(.95, .2, length(d)*1.15), vig);
      c += (h(vUv*1000. + time) - .5) * grain;
      c = mix(c, flash.rgb, flash.a);
      gl_FragColor = vec4(c, 1.);
    }` });
composer.addPass(renderPass); composer.addPass(bloom); composer.addPass(new OutputPass()); composer.addPass(film);
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  if (E.camera) { E.camera.aspect = innerWidth / innerHeight; E.camera.updateProjectionMatrix(); }
});

// ---------------- input ----------------
const keys = new Set(), pressed = new Set();
const mouse = { x: 0, y: 0, nx: 0, ny: 0, down: false, clicked: false, dx: 0, dy: 0 };
addEventListener('keydown', e => {
  if (e.metaKey) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (!keys.has(k)) pressed.add(k);
  keys.add(k);
  if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.preventDefault();
  if (k === 'm') AU.setMuted(!AU.A.muted);
  AU.initAudio();
});
addEventListener('keyup', e => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; keys.delete(k); if (e.key === 'Shift') keys.delete('Shift'); });
addEventListener('blur', () => keys.clear());
addEventListener('mousemove', e => { mouse.dx += e.clientX - mouse.x; mouse.dy += e.clientY - mouse.y; mouse.x = e.clientX; mouse.y = e.clientY; mouse.nx = e.clientX / innerWidth * 2 - 1; mouse.ny = -(e.clientY / innerHeight) * 2 + 1; });
addEventListener('mousedown', e => { mouse.down = true; mouse.clicked = true; AU.initAudio(); });
addEventListener('mouseup', () => { mouse.down = false; });

// ---------------- HUD ----------------
let centerTimer = 0, subTimer = 0;
const hud = {
  show(on) { $('topbar').classList.toggle('on', on); },
  center(html, small = '', dur = 2.2) { $('center').innerHTML = html + (small ? `<small>${small}</small>` : ''); $('center').classList.add('on'); clearTimeout(centerTimer); if (dur) centerTimer = setTimeout(() => $('center').classList.remove('on'), dur * 1000); },
  clearCenter() { $('center').classList.remove('on'); },
  sub(html, dur = 3) { $('sub').innerHTML = html; $('sub').classList.add('on'); clearTimeout(subTimer); if (dur) subTimer = setTimeout(() => $('sub').classList.remove('on'), dur * 1000); },
  clearSub() { $('sub').classList.remove('on'); },
  hint(html) { $('hint').innerHTML = html || ''; },
  timer(sec) { const t = $('timer'); if (sec == null) { t.textContent = '--:--'; return; } sec = Math.max(0, sec); t.textContent = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`; },
  meter(v, lbl) { const m = $('meter'); if (v == null) { m.classList.remove('on'); return; } m.classList.add('on'); $('meterFill').style.width = (Math.max(0, Math.min(1, v)) * 100) + '%'; $('meterLbl').textContent = lbl || ''; },
  stats() { $('aliveN').textContent = E.aliveCount(); $('prizeN').textContent = won(E.state.prize); },
  /** the doll's chant, subtitled with an English translation */
  chantSub(dur) { hud.sub('<span class="ko">무궁화 꽃이 피었습니다</span><br><span class="ro">Mugunghwa kkochi pieotseumnida</span><br>“The rose of Sharon has bloomed”', dur); },
};
export const won = n => '₩' + Math.round(n).toLocaleString('en-US');
function panel(html) { const p = $('panel'); p.innerHTML = html; p.classList.add('on'); return p; }
function closePanel() { $('panel').classList.remove('on'); $('panel').innerHTML = ''; }
function fade(to, ms = 600) { const f = $('fade'); f.style.transition = `opacity ${ms}ms`; f.style.opacity = to; return wait(ms); }
export const wait = ms => new Promise(r => setTimeout(r, ms));
let flashV = 0, flashC = new THREE.Color();
function flash(color = '#fff', amt = 0.6) { flashC.set(color); flashV = amt; }

// ---------------- state ----------------
const SAVE = 'squidgames.save.v1';
const defaultState = () => ({ game: 0, prize: 0, look: null, alive: CAST.slice(), shape: null, num: 456, diff: 5, season: 1 });
export const pad3 = n => String(n).padStart(3, '0');
const E = {
  THREE, renderer, composer, envTex, keys, pressed, mouse, hud, panel, closePanel, fade, wait, flash, AU, Q,
  scene: null, camera: null, update: null, state: defaultState(), timeScale: 1,
  setScene(scene, camera) {
    if (E.scene && E.scene !== scene) disposeScene(E.scene);
    E.scene = scene; E.camera = camera; renderPass.scene = scene; renderPass.camera = camera;
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    if (!scene.environment) { scene.environment = envTex; scene.environmentIntensity = 0.35; }
    E.update = null; E.timeScale = 1;
    E.setAO(true);
  },
  /** ambient occlusion (soft contact shadows). Off for scenes with hundreds of people; radius in metres */
  setAO(on, radius = 0.6) {
    if (gtao) { composer.removePass(gtao); gtao.dispose(); gtao = null; }
    if (!on || Q.has('noao') || !E.scene) return;
    const v = renderer.getDrawingBufferSize(new THREE.Vector2());
    gtao = new GTAOPass(E.scene, E.camera, v.x, v.y);
    gtao.updateGtaoMaterial({ radius, distanceExponent: 1.5, thickness: radius * 1.5, scale: 1 });
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    gtao.blendIntensity = 0.9;
    composer.insertPass(gtao, 1);
  },
  setBloom(s, th = 0.92) { bloom.strength = s; bloom.threshold = th; },
  setExposure(v) { renderer.toneMappingExposure = v; },
  aliveCount() { return E.state.alive.length + 1; },
  look(num) { return num === E.state.num ? E.state.look : randomLook(num); },
  person(num, opts) { const me = num === E.state.num; const p = new Person(E.look(num), opts || (me ? {} : { low: true, key: num })); p.num = num; return p; },
  /** NPCs out: removes them, adds to the prize, updates HUD */
  eliminate(nums) { const s = new Set(nums); const before = E.state.alive.length; E.state.alive = E.state.alive.filter(n => !s.has(n)); E.state.prize += (before - E.state.alive.length) * PRIZE_EACH; hud.stats(); },
  strength: num => strengthOf(E.look(num)), mass: num => massOf(E.look(num)), buildName: num => buildName(E.look(num)),
  /** player body -> gameplay stats */
  stats(L = E.state.look) {
    const speed = 1.08 - 0.28 * L.build + 0.12 * (L.h - 1.75) - 0.25 * Math.max(0, L.age - 0.5) + 0.08 * L.muscle;
    const strength = strengthOf(L) / 95;
    const balance = 1 - 0.35 * L.build - 0.3 * Math.max(0, L.age - 0.5) + 0.1 * L.muscle - 0.1 * (L.h - 1.75);
    return { speed: Math.max(0.6, speed), strength, balance: Math.max(0.35, Math.min(1.1, balance)) };
  },
  drawBody,
  /** difficulty 1..10 as 0..1, and a lerp from the easy value to the hard value */
  D() { return ((E.state.diff ?? 5) - 1) / 9; },
  byD(easy, hard) { return easy + (hard - easy) * E.D(); },
};
window.E = E;
function disposeScene(s) {
  s.traverse(o => {
    if (o.geometry && !o.geometry.userData.keep) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { for (const k in m) if (m[k] && m[k].isTexture && m[k] !== envTex && !m[k].userData.keep) m[k].dispose(); m.dispose(); });
  });
}
function save() {
  try { localStorage.setItem(SAVE, JSON.stringify(E.state)); $('saved').classList.add('on'); setTimeout(() => $('saved').classList.remove('on'), 1200); } catch (e) { }
}
function loadSave() { try { const s = JSON.parse(localStorage.getItem(SAVE)); if (s && s.look) return s; } catch (e) { } return null; }
let checkpoint = null;
setInterval(() => { if (checkpoint && E.state.look) { try { localStorage.setItem(SAVE, JSON.stringify(checkpoint)); } catch (e) { } $('saved').classList.add('on'); setTimeout(() => $('saved').classList.remove('on'), 1200); } }, 30000);

// ---------------- main loop ----------------
const clock = new THREE.Clock();
let fpsT = 0, fpsN = 0; E.fps = 60;
function frame() {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, clock.getDelta());
  fpsT += dt; fpsN++; if (fpsT > 1) { E.fps = fpsN / fpsT; fpsT = 0; fpsN = 0; }
  Person.cam = E.camera ? E.camera.position : null;
  const sdt = dt * E.timeScale;
  if (E.update) E.update(sdt, dt);
  pressed.clear(); mouse.clicked = false; mouse.dx = 0; mouse.dy = 0;
  film.uniforms.time.value = (film.uniforms.time.value + dt) % 100;
  flashV = Math.max(0, flashV - dt * 2.5);
  film.uniforms.flash.value.set(flashC.r, flashC.g, flashC.b, flashV);
  if (E.scene) composer.render(dt);
}
requestAnimationFrame(frame);

// ---------------- body silhouette (cards) ----------------
function drawBody(cv, L, out = false) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  const s = H / 2.1, k = L.h;
  const foot = H - 6, top = foot - k * s;
  const sw = (0.2 + 0.05 * L.muscle + 0.04 * L.build) * s * (L.fem ? 0.9 : 1), ww = (0.13 + 0.12 * L.build) * s, hw = (L.fem ? 0.18 : 0.16) * s * (1 + 0.4 * L.build);
  const cx = W / 2, sy = top + 0.19 * k * s, hy = top + 0.48 * k * s;
  g.globalAlpha = out ? 0.35 : 1;
  g.fillStyle = '#1f7a72';
  // legs
  const lw = (0.07 + 0.06 * L.build) * s;
  g.fillRect(cx - hw * 0.75, hy, lw, foot - hy - 4); g.fillRect(cx + hw * 0.75 - lw, hy, lw, foot - hy - 4);
  g.fillStyle = '#fff'; g.fillRect(cx - hw * 0.75 - 2, foot - 5, lw + 4, 5); g.fillRect(cx + hw * 0.75 - lw - 2, foot - 5, lw + 4, 5);
  // torso
  g.fillStyle = '#1f7a72'; g.beginPath(); g.moveTo(cx - sw, sy); g.lineTo(cx + sw, sy); g.quadraticCurveTo(cx + ww * 1.2, (sy + hy) / 2, cx + hw, hy + 6); g.lineTo(cx - hw, hy + 6); g.quadraticCurveTo(cx - ww * 1.2, (sy + hy) / 2, cx - sw, sy); g.fill();
  // arms
  const aw = (0.045 + 0.04 * L.build + 0.04 * L.muscle) * s;
  g.save(); g.translate(cx - sw, sy + 3); g.rotate(0.12); g.fillRect(-aw, 0, aw, 0.36 * k * s); g.fillStyle = L.skin; g.fillRect(-aw, 0.36 * k * s, aw, 0.07 * s); g.restore();
  g.save(); g.translate(cx + sw, sy + 3); g.rotate(-0.12); g.fillStyle = '#1f7a72'; g.fillRect(0, 0, aw, 0.36 * k * s); g.fillStyle = L.skin; g.fillRect(0, 0.36 * k * s, aw, 0.07 * s); g.restore();
  // head + hair
  const hr = 0.11 * s;
  g.fillStyle = L.skin; g.beginPath(); g.ellipse(cx, top + hr * 1.1, hr * 0.85, hr * 1.05, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = L.hairC;
  if (L.hair === 'afro') { g.beginPath(); g.arc(cx, top + hr * 0.6, hr * 1.4, Math.PI, 0); g.fill(); }
  else if (L.hair !== 'bald') { g.beginPath(); g.ellipse(cx, top + hr * 0.75, hr * 0.92, hr * 0.8, 0, Math.PI, 0); g.fill(); if (L.hair === 'long' || L.hair === 'bob') g.fillRect(cx - hr * 0.95, top + hr * 0.7, hr * 1.9, hr * (L.hair === 'long' ? 2.2 : 1.2)); if (L.hair === 'long' || L.hair === 'bob') { g.fillStyle = L.skin; g.beginPath(); g.ellipse(cx, top + hr * 1.2, hr * 0.7, hr * 0.85, 0, 0, Math.PI * 2); g.fill(); } }
  g.globalAlpha = 1;
  if (out) { g.strokeStyle = '#e4467f'; g.lineWidth = 4; g.beginPath(); g.moveTo(8, 8); g.lineTo(W - 8, H - 8); g.moveTo(W - 8, 8); g.lineTo(8, H - 8); g.stroke(); }
}

// ---------------- screens ----------------
const S1 = [
  { mod: rlgl, name: 'RED LIGHT, GREEN LIGHT', ko: '무궁화 꽃이 피었습니다', en: '“The rose of Sharon has bloomed”', say: ['g1', 'g1rules'],
    rules: 'Move toward the finish line while the doll sings. When she turns around, <b>freeze</b>. Anyone caught moving is out. Cross the line before the clock hits zero.',
    keys: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / arrows to move · hold <kbd>Shift</kbd> to run (running takes longer to stop!)' },
  { mod: honeycomb, name: 'HONEYCOMB', ko: '달고나', en: '“Dalgona” — honeycomb candy', say: ['g2', 'g2rules'],
    rules: 'Carve your shape out of the honeycomb candy with a needle. Stay on the line and go slowly. Too fast, or off the line, and the candy cracks.',
    keys: 'Hold the <b>mouse button</b> and trace the outline · hold <kbd>L</kbd> to lick the back (softens the candy, 3 licks)' },
  { mod: tug, name: 'TUG OF WAR', ko: '줄다리기', en: '“Juldarigi” — tug of war', say: ['g3', 'g3rules'],
    rules: 'Pick 9 teammates. Heavier and stronger players pull harder. Pull in rhythm with your team to win.',
    keys: 'Press <kbd>Space</kbd> on every <b>HEAVE</b> beat · hold <kbd>S</kbd> to lean back when they surge · tap <kbd>W</kbd> when they stumble' },
  { mod: marbles, name: 'MARBLES', ko: '구슬치기', en: '“Guseulchigi” — marbles', say: ['g4', 'g4rules'],
    rules: 'Odd or even: one player hides marbles in a fist, the other guesses odd or even and bets. Take all 20 marbles to win.',
    keys: 'Use the buttons on screen' },
  { mod: bridge, name: 'GLASS BRIDGE', ko: '징검다리', en: '“Jinggeomdari” — stepping stones', say: ['g5', 'g5rules'],
    rules: 'Pick your place in line. Jump across 18 pairs of glass panels. One panel in each pair holds; the other breaks (there is a safety net far below).',
    keys: '<kbd>A</kbd>/<kbd>←</kbd> jump left · <kbd>D</kbd>/<kbd>→</kbd> jump right · <kbd>F</kbd> hurry the players ahead' },
  { mod: final, name: 'SQUID GAME', ko: '오징어 게임', en: '“Ojingeo geim” — the squid game', say: ['g6', 'g6rules'],
    rules: 'You attack. Hop on one foot outside the lines until you cross the squid\'s waist, then run and touch the squid\'s head. The defender will try to push you out.',
    keys: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to move · mash <kbd>Space</kbd> to push when you collide' },
];
// Seasons 2 and 3 are one continuous run: same players, same prize
const S23 = [
  { ...S1[0], season: 'SEASON 2' },
  { mod: pentathlon, name: 'SIX-LEGGED PENTATHLON', ko: '여섯 다리 5종 경기', en: '“Six-legged five-event race”', say: ['s2g2', 's2g2rules'], season: 'SEASON 2',
    rules: 'Your team is tied together at the legs. At five stations you play ddakji, flying stone, gonggi, spinning top and jegi. Clear all five before the clock runs out.',
    keys: 'Each station tells you what to press (mostly <kbd>Space</kbd> or the mouse)' },
  { mod: mingle, name: 'MINGLE', ko: '둥글게 둥글게', en: '“Round and round”', say: ['s2g3', 's2g3rules'], season: 'SEASON 2',
    rules: 'Ride the spinning platform. When the music stops a number is called (in Korean, with a translation). Get into a room with exactly that many people before the doors close.',
    keys: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to move · hold <kbd>Shift</kbd> to run' },
  { mod: hideseek, name: 'HIDE AND SEEK', ko: '숨바꼭질', en: '“Sumbakkokjil” — hide and seek', say: ['s3g4', 's3g4rules'], season: 'SEASON 3',
    rules: 'You are on the blue team. Find the key that matches the exit door and get out of the maze. Red-vest seekers will tag you if they catch you (no weapons, just a tag).',
    keys: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to move · hold <kbd>Shift</kbd> to run (uses stamina) · <kbd>E</kbd> to use a door' },
  { mod: jumprope, name: 'JUMP ROPE', ko: '줄넘기', en: '“Julleomgi” — jump rope', say: ['s3g5', 's3g5rules'], season: 'SEASON 3',
    rules: 'Two giant dolls swing a rope across a narrow bridge. Walk across and jump every time the rope swings under you. Jump the gap in the middle. There is a net far below.',
    keys: '<kbd>W</kbd> walk · <kbd>Space</kbd> jump' },
  { mod: skysquid, name: 'SKY SQUID GAME', ko: '하늘 오징어 게임', en: '“The squid game in the sky”', say: ['s3g6', 's3g6rules'], season: 'SEASON 3',
    rules: 'The last players stand on a round platform high in the air. Shove the others off the edge (into the net below). The last one standing wins.',
    keys: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move · <kbd>Space</kbd> shove (charge by holding)' },
];
const SEASONS = { 1: S1, 23: S23 };
const games = () => SEASONS[E.state.season || 1];
E.games = games;

async function titleScreen() {
  AU.music('title');
  await hall.title(E);
  hud.show(false); hud.hint('');
  const has = loadSave();
  panel(`<div class="title">
    <div class="logo">SQUID<br><span class="s">GAMES</span></div>
    <div class="shapes">○ △ □</div>
    <div class="ko-sub">오징어 게임 · <i>“The Squid Game”</i> — six children's games. ${CAST.length + 1} players. One winner.</div>
    ${has ? `<button class="btn big" id="cont">CONTINUE</button><br><span class="small" style="margin-left:10px">${has.season === 23 ? 'Seasons 2 + 3' : 'Season 1'} · Game ${has.game + 1} of 6 · ${has.alive.length + 1} players left</span><br>` : ''}
    <button class="btn ${has ? 'alt' : 'big'}" id="new">NEW GAME</button>
    <button class="btn alt" id="mute">${AU.A.muted ? 'SOUND: OFF' : 'SOUND: ON'}</button>
    <p class="small" style="margin-top:20px">No blood: eliminated players just drop out. &nbsp;<kbd>M</kbd> mute</p>
  </div>`);
  await fade(0);
  return new Promise(res => {
    $('new').onclick = () => { AU.initAudio(); AU.sfx.click(); res('new'); };
    if (has) $('cont').onclick = () => { AU.initAudio(); AU.sfx.click(); res('cont'); };
    $('mute').onclick = e => { AU.initAudio(); AU.setMuted(!AU.A.muted); e.target.textContent = AU.A.muted ? 'SOUND: OFF' : 'SOUND: ON'; };
  });
}

async function seasonPick() {
  panel(`<div class="card" style="max-width:820px"><h2>CHOOSE A SEASON</h2>
    <div class="choices">
      <div class="choice" data-s="1" style="width:300px;height:230px;flex-direction:column;font-size:20px;background:#1c1c22;color:#fff;box-shadow:inset 0 0 0 3px #e4467f">
        <b style="font-size:30px;letter-spacing:3px">SEASON 1</b><span class="small" style="margin-top:10px;line-height:1.6">Red Light, Green Light · Honeycomb<br>Tug of War · Marbles<br>Glass Bridge · Squid Game</span></div>
      <div class="choice" data-s="23" style="width:300px;height:230px;flex-direction:column;font-size:20px;background:#1c1c22;color:#fff;box-shadow:inset 0 0 0 3px #3ab0a0">
        <b style="font-size:30px;letter-spacing:3px">SEASONS 2 + 3</b><span class="small" style="margin-top:10px;line-height:1.6">Red Light, Green Light · Pentathlon · Mingle<br>Hide and Seek · Jump Rope<br>Sky Squid Game · O/X votes</span></div>
    </div></div>`);
  await fade(0);
  return new Promise(res => document.querySelectorAll('.choice').forEach(el => el.onclick = () => { AU.sfx.click(); E.state.season = +el.dataset.s; closePanel(); res(); }));
}

async function creator() {
  const L = randomLook(Math.floor(Math.random() * 99999), { num: E.state.num });
  const H = ['short', 'buzz', 'side', 'curly', 'afro', 'bald', 'long', 'bob', 'ponytail', 'bun'];
  const HC = ['#141010', '#3d2a1c', '#7a5233', '#c9a26b', '#8b8682', '#e6e2dc', '#6e2a18'];
  const preview = await hall.creatorStage(E);
  let p = null;
  const rebuild = () => { L.num = E.state.num; p = preview.set(L); stats(); };
  const stats = () => {
    const s = E.stats(L);
    $('stats').innerHTML = [['SPEED', s.speed / 1.25], ['STRENGTH', s.strength / 1.6], ['BALANCE', s.balance]].map(([n, v]) => `<div class="stat"><span style="width:80px">${n}</span><div class="bar"><i style="width:${Math.min(100, v * 100)}%"></i></div></div>`).join('') + `<div class="small" style="margin-top:6px">${buildName(L)} · ${L.h.toFixed(2)} m · ${massOf(L)} kg</div>`;
  };
  const seg = (id, opts, val, fn) => `<div class="seg" id="${id}">${opts.map(([v, l]) => `<button data-v="${v}" class="${v === val ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  panel(`<div class="creator"><div class="card">
    <h2 id="ptitle">PLAYER ${pad3(E.state.num)}</h2>
    <div class="row"><label>NUMBER</label><input id="num" type="number" min="1" max="456" value="${E.state.num}" style="pointer-events:auto;width:90px;font-size:20px;font-weight:800;background:#111;color:#fff;border:1px solid #444;border-radius:6px;padding:4px 8px;text-align:center"><span class="small">001 – 456</span><button class="btn alt" id="rnum" style="padding:6px 12px;font-size:11px;margin:0">RANDOM</button></div>
    <p class="small" style="margin-top:-8px">Make your body. Bigger bodies pull harder; lighter ones run faster.</p>
    <div class="row"><label>BODY</label>${seg('sex', [['0', 'Man'], ['1', 'Woman']], L.fem ? '1' : '0')}</div>
    <div class="row"><label>HEIGHT</label><input type="range" id="h" min="1.45" max="2.0" step="0.01" value="${L.h}"></div>
    <div class="row"><label>BUILD</label><input type="range" id="b" min="0" max="1" step="0.01" value="${L.build}"></div>
    <div class="row"><label>MUSCLE</label><input type="range" id="mu" min="0" max="1" step="0.01" value="${L.muscle}"></div>
    <div class="row"><label>AGE</label><input type="range" id="ag" min="0" max="1" step="0.01" value="${L.age}"></div>
    <div class="row"><label>SKIN</label><div>${SKIN.map(c => `<span class="swatch ${c === L.skin ? 'on' : ''}" data-c="${c}" style="background:${c}"></span>`).join(' ')}</div></div>
    <div class="row"><label>HAIR</label><div class="seg" id="hair">${H.map(h => `<button data-v="${h}" class="${h === L.hair ? 'on' : ''}">${h}</button>`).join('')}</div></div>
    <div class="row"><label>COLOR</label><div id="hc">${HC.map(c => `<span class="swatch ${c === L.hairC ? 'on' : ''}" data-c="${c}" style="background:${c}"></span>`).join(' ')}</div></div>
    <div class="row"><label>EXTRAS</label><div class="seg" id="ex"><button data-v="glasses" class="${L.glasses ? 'on' : ''}">glasses</button><button data-v="beard" class="${L.beard ? 'on' : ''}">beard</button></div></div>
    <div class="row"><label>DIFFICULTY</label><input type="range" id="df" min="1" max="10" step="1" value="${E.state.diff}"><b id="dfv" style="width:90px"></b></div>
    <div id="stats" style="margin:12px 0"></div>
    <div style="text-align:center"><button class="btn alt" id="rand">RANDOM</button><button class="btn" id="go">JOIN THE GAME</button></div>
  </div></div>`);
  rebuild();
  await fade(0);
  const P = $('panel');
  const on = (sel, ev, fn) => P.querySelectorAll(sel).forEach(el => el.addEventListener(ev, fn));
  let tm = 0; const later = () => { clearTimeout(tm); tm = setTimeout(rebuild, 60); };
  const DN = ['', 'Very easy', 'Easy', 'Easy', 'Normal-', 'Normal', 'Normal+', 'Hard', 'Hard', 'Very hard', 'Impossible'];
  const dfv = () => { $('dfv').textContent = E.state.diff + ' · ' + DN[E.state.diff]; };
  dfv(); on('#df', 'input', e => { E.state.diff = +e.target.value; dfv(); });
  on('#h', 'input', e => { L.h = +e.target.value; later(); });
  on('#b', 'input', e => { L.build = +e.target.value; later(); });
  on('#mu', 'input', e => { L.muscle = +e.target.value; later(); });
  on('#ag', 'input', e => { L.age = +e.target.value; later(); });
  on('#sex button', 'click', e => { L.fem = e.target.dataset.v === '1'; P.querySelectorAll('#sex button').forEach(b => b.classList.toggle('on', b === e.target)); rebuild(); });
  on('.row > div > .swatch', 'click', e => { if (e.target.parentElement.id === 'hc') return; L.skin = e.target.dataset.c; e.target.parentElement.querySelectorAll('.swatch').forEach(b => b.classList.toggle('on', b === e.target)); rebuild(); });
  on('#hc .swatch', 'click', e => { L.hairC = e.target.dataset.c; P.querySelectorAll('#hc .swatch').forEach(b => b.classList.toggle('on', b === e.target)); rebuild(); });
  on('#hair button', 'click', e => { L.hair = e.target.dataset.v; P.querySelectorAll('#hair button').forEach(b => b.classList.toggle('on', b === e.target)); rebuild(); });
  const setNum = n => { n = Math.max(1, Math.min(456, Math.round(n) || 1)); E.state.num = n; $('num').value = n; $('ptitle').textContent = 'PLAYER ' + pad3(n); later(); };
  on('#num', 'change', e => setNum(+e.target.value));
  on('#rnum', 'click', () => { AU.sfx.click(); setNum(1 + Math.floor(Math.random() * 456)); });
  on('#ex button', 'click', e => { const v = e.target.dataset.v; if (v === 'glasses') L.glasses = !L.glasses; else L.beard = L.beard ? null : 'stubble'; e.target.classList.toggle('on'); rebuild(); });
  return new Promise(res => {
    $('rand').onclick = () => { AU.sfx.click(); Object.assign(L, randomLook(Math.floor(Math.random() * 99999), { num: E.state.num })); closePanel(); creator().then(res); };
    $('go').onclick = () => { AU.sfx.click(); const n = E.state.num; E.state.look = { ...L, num: n }; E.state.alive = CAST.map(c => c === n ? 456 : c); res(); };
  });
}

async function announce(i) {
  const G = games()[i];
  hud.show(false); hud.hint('');
  AU.music('march');
  panel(`<div class="card" style="max-width:640px">
    <div class="shapes" style="margin:0 0 6px;font-size:28px">○ △ □</div>
    <h2>${G.season ? G.season + ' · ' : ''}GAME ${i + 1} OF 6</h2>
    <h1>${G.name}</h1>
    <p style="color:#ffd0a0;font-size:18px;margin-top:4px">${G.ko} <span class="small">· ${G.en}</span></p>
    <p style="margin-top:16px">${G.rules}</p>
    <p class="small" style="margin-top:12px">${G.keys}</p>
    <button class="btn big" id="ready" style="margin-top:18px">READY</button>
  </div>`);
  AU.say(...G.say);
  return new Promise(res => { $('ready').onclick = () => { AU.sfx.click(); closePanel(); res(); }; });
}

async function eliminatedScreen(i, what) {
  AU.music(null); AU.sfx.lose();
  await wait(600);
  panel(`<div class="card" style="max-width:560px">
    <h2 style="color:#ff5a5a">ELIMINATED</h2>
    <h1>PLAYER ${pad3(E.state.num)}</h1>
    <p>You were knocked out ${what ? 'during <b>' + what + '</b>' : `in Game ${i + 1}: <b>${games()[i].name}</b>`}.</p>
    <p class="small">${E.state.alive.length} players are still in. Prize so far: ${won(E.state.prize)}</p>
    <button class="btn big" id="retry">TRY ${what ? 'AGAIN' : 'GAME ' + (i + 1) + ' AGAIN'}</button><br>
    <button class="btn alt" id="title">TITLE</button>
  </div>`);
  return new Promise(res => { $('retry').onclick = () => { AU.sfx.click(); res('retry'); }; $('title').onclick = () => { AU.sfx.click(); res('title'); }; });
}

async function splitScreen() {
  AU.music('waltz');
  await hall.winner(E);
  const share = E.state.prize / E.aliveCount();
  panel(`<div class="card" style="max-width:600px"><h2>THE GAME IS OVER</h2><h1>EVERYONE GOES HOME</h1>
    <p>The majority voted to stop. The prize is split between the ${E.aliveCount()} survivors.</p>
    <p style="font-size:26px;color:#ffd65a;font-weight:800">Your share: ${won(share)}</p>
    <button class="btn big" id="again">PLAY AGAIN</button></div>`);
  try { localStorage.removeItem(SAVE); } catch (e) { }
  checkpoint = null;
  return new Promise(res => { $('again').onclick = () => { AU.sfx.click(); res(); }; });
}

async function winnerScreen() {
  AU.music('waltz'); AU.sfx.win();
  await hall.winner(E);
  AU.say('winner');
  panel(`<div class="card" style="max-width:600px">
    <div class="shapes" style="margin:0;font-size:28px">○ △ □</div>
    <h2>WINNER</h2>
    <h1>PLAYER ${pad3(E.state.num)}</h1>
    <p style="font-size:28px;color:#ffd65a;font-weight:800">${won(E.state.prize)}</p>
    <p>You survived all six games.</p>${E.state.bonus ? `<p class="small">Plus ₩${E.state.bonus.toLocaleString('en-US')} won in dorm games</p>` : ''}
    <button class="btn big" id="again">PLAY AGAIN</button>
  </div>`);
  try { localStorage.removeItem(SAVE); } catch (e) { }
  checkpoint = null;
  return new Promise(res => { $('again').onclick = () => { AU.sfx.click(); res(); }; });
}

async function run() {
  // test hooks: ?game=N jumps straight in; ?icon=1 renders the app icon
  if (Q.has('icon')) { await hall.icon(E); await fade(0, 10); return; }
  if (Q.has('lineup')) { await hall.lineup(E); await fade(0, 10); return; }
  if (Q.has('event')) { // test: ?event=lightsout|recruit|rps
    E.state = defaultState(); E.state.look = randomLook(4560, { num: 456 });
    E.state.alive = CAST.slice().sort(() => Math.random() - 0.5).slice(0, +(Q.get('n') || 190));
    const ev = Q.get('event');
    window.__result = ev === 'rps' ? await (async () => { await hall.lobby(E, 0); await (await import('./games/rps.js')).play(E); return true; })() : await ({ lightsout, recruit })[ev].play(E);
    return;
  }
  while (true) {
    let mode = 'new';
    if (Q.has('game')) {
      E.state = defaultState(); if (Q.has('diff')) E.state.diff = +Q.get('diff'); if (Q.has('num')) E.state.num = +Q.get('num'); E.state.look = randomLook(+(Q.get('seed') || 4560), { num: E.state.num });
      E.state.game = +Q.get('game'); E.state.season = +(Q.get('season') || 1);
      // pretend earlier games already removed some players
      const keep = (E.state.season === 23 ? [456, 250, 190, 120, 60, 30] : [456, 250, 190, 95, 48, 3])[E.state.game];
      E.state.alive = CAST.slice().sort(() => Math.random() - 0.5).slice(0, keep - 1); E.state.prize = (456 - keep) * PRIZE_EACH;
      mode = 'cont';
    } else {
      mode = await titleScreen();
      closePanel();
      await fade(1);
      if (mode === 'cont') E.state = loadSave();
      else { E.state = defaultState(); await seasonPick(); await fade(1); await creator(); closePanel(); await fade(1); }
    }
    AU.preloadChants();
    AU.preload(['welcome', 'g1', 'g1rules', 'begin', 'p' + pad3(E.state.num), 'you_pass', 'prize', 'next'].map(k => `voice/p/${k}.mp3`));
    if (E.state.game === 0 && mode === 'new') { await recruit.play(E); await hall.intro(E); }
    let quit = false;
    while (E.state.game < games().length && !quit) {
      const i = E.state.game;
      checkpoint = JSON.parse(JSON.stringify(E.state));
      save();
      // the night before Tug of War (Season 1) / Hide and Seek (Seasons 2+3): lights out
      if (i === (E.state.season === 23 ? 3 : 2) && !E.state.nightDone && !Q.has('skipintro')) {
        await fade(1, 400);
        const okN = await lightsout.play(E);
        hud.meter(null); hud.hint(''); hud.timer(null);
        if (!okN) {
          const r = await eliminatedScreen(i, 'LIGHTS OUT');
          closePanel(); await fade(1);
          if (r === 'retry') { E.state = JSON.parse(JSON.stringify(checkpoint)); continue; }
          quit = true; break;
        }
        E.state.nightDone = true; checkpoint.nightDone = true; save();
      }
      if (!Q.has('game') || !Q.has('skipintro')) { await hall.lobby(E, i); await announce(i); }
      await fade(1, 400);
      const ok = await games()[i].mod.play(E);
      hud.meter(null); hud.hint(''); hud.timer(null); hud.clearSub();
      if (Q.has('game') && Q.has('once')) { window.__result = ok; return; }
      if (!ok) {
        const r = await eliminatedScreen(i);
        closePanel();
        await fade(1);
        if (r === 'retry') { E.state = JSON.parse(JSON.stringify(checkpoint)); continue; }
        quit = true; break;
      }
      E.state.game++;
      save();
      if (E.state.game < games().length) {
        const r = await hall.intermission(E);
        if (r === 'stop') { quit = 'split'; break; }
      }
    }
    if (quit === 'split') { await splitScreen(); closePanel(); await fade(1); }
    else if (!quit) { await winnerScreen(); closePanel(); await fade(1); }
    if (Q.has('game')) return;
  }
}
run().catch(e => { console.error(e); document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;top:0;left:0;color:#f88;z-index:9;white-space:pre-wrap">${e.stack}</pre>`); });
