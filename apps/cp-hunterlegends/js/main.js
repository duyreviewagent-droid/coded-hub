// The Hunter-Legends — a realistic dungeon crawler. You are a hunter (the motion-captured human from HUNTER),
// you take missions from the Hunter's Hall into torch-lit dungeons, cut down the undead with melee and bow,
// use artifacts and power-ups, and collect gear in eight rarities from Trash to HUNTER. Diamonds pay for it all.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as AU from './audio.js';
import { Level, THEMES, TILE, WALL_H } from './dungeon.js';
import { loadHumans, Body, Spider, GRIP, PROTO } from './actors.js';
import { setEnv, RARITIES, R, makeItem, rollRarity, baseOf, powerOf, perk, meleeModel, bowModel, drawBow, arrowModel, artifactModel, armorKit, INFUSIONS, ROMAN, isCrossbow, dexKey, ARTIFACTS, MELEE, BOWS, ARMORS } from './items.js';
import { makeFX, PSCALE } from './fx.js';
import { glowSprite, blobShadow, splatterTex, rng } from './tex.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as UI from './ui.js';

const Q = new URLSearchParams(location.search);


const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const $ = id => document.getElementById(id);
const V3 = () => new THREE.Vector3();

// ------------------------------------------------------------------ save ------------------------------------------------------------------
const SAVE_KEY = 'hunterlegends.v1', FRESH = Q.has('fresh');
function newSave() {
  const s = { v: 1, diamonds: 30, emeralds: 0, level: 1, xp: 0, inv: [], eq: {}, done: {}, diffUnlocked: 0, lastMission: 0, lastDiff: 0, potion: 1, set: { music: 0.7, sfx: 1, q: 1, shake: 1, nums: 1, fps: 0, hitbox: 0 }, stats: { kills: 0, bosses: 0, hunter: 0, best: 0 } };
  // a hunter starts with a plain sword, a shortbow, a leather tunic and a horn
  const sw = makeItem('melee', 'sword', R.common, 1), bw = makeItem('bow', 'shortbow', R.common, 1), ar = makeItem('armor', 'garb', R.common, 1), hn = makeItem('artifact', 'horn', R.common, 1);
  s.inv.push(sw, bw, ar, hn); s.eq = { melee: sw.uid, bow: bw.uid, armor: ar.uid, a1: hn.uid };
  s.dex = {}; for (const it of s.inv) s.dex[dexKey(it)] = (s.dex[dexKey(it)] || 0) | (1 << it.rarity);
  return s;
}
let save = newSave();
// the HUNTER-dex remembers every base × material × rarity you have ever owned
function dexAdd(it) { save.dex = save.dex || {}; const k = dexKey(it); const was = save.dex[k] || 0, now = was | (1 << it.rarity); if (now !== was) { save.dex[k] = now; if (!was && G.state === 'mission') num(H.pos.clone().setY(2.6), 'NEW in HUNTER-dex!', 'heal', '#ffd34a'); } }
if (!FRESH) try { const j = JSON.parse(localStorage.getItem(SAVE_KEY)); if (j && j.v === 1) { save = Object.assign(newSave(), j); if (save.tutDone === undefined && (save.level > 1 || save.inv.length > 4)) save.tutDone = true; } } catch (e) { }
for (const it of save.inv) { if (!it.mat) it.mat = 'iron'; save.dex = save.dex || {}; save.dex[dexKey(it)] = (save.dex[dexKey(it)] || 0) | (1 << it.rarity); }
save.set = Object.assign(newSave().set, save.set);
function persist(flash = true) {
  if (FRESH) return;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); if (flash) { $('saved').style.opacity = 1; setTimeout(() => $('saved').style.opacity = 0, 1200); } } catch (e) { }
}
setInterval(() => { if (G.state === 'hall' || G.state === 'mission') persist(); }, 30000);
const itemBy = uid => save.inv.find(i => i.uid === uid);
const eq = slot => save.eq[slot] ? itemBy(save.eq[slot]) : null;

// ------------------------------------------------------------------ renderer ------------------------------------------------------------------
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.12;
setEnv(scene.environment);
const camera = new THREE.PerspectiveCamera(36, 1, 0.5, 120);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: +(Q.get('msaa') || 0) }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.55, 0.5, 0.82);
composer.addPass(bloom);
// The final pass does three jobs in one go: tone mapping (ACES, as OutputPass would), edge smoothing (FXAA —
// far cheaper than 4x MSAA on a half-float target, which cost ~6 ms a frame), and a filmic camera grade:
// cool shadows / warm highlights, a gentle S-curve, a lens vignette and fine moving grain.
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uCool: { value: new THREE.Color(0x8aa0c8) }, uWarm: { value: new THREE.Color(0xffd8a8) }, uAmt: { value: 1 }, uExp: { value: 1.15 }, uAA: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uAmt, uExp, uAA; uniform vec2 uRes; uniform vec3 uCool, uWarm; varying vec2 vUv;
    vec3 hlRRTFit(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
    vec3 tm(vec3 c) {
      const mat3 IM = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
      const mat3 OM = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
      c *= uExp / 0.6; return clamp(OM * hlRRTFit(IM * c), 0.0, 1.0);
    }
    vec3 T(vec2 uv) { return tm(texture2D(tDiffuse, uv).rgb); }
    float L(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
    void main() {
      vec2 px = 1.0 / uRes;
      vec3 cM = T(vUv);
      vec3 c = cM;
      if (uAA > 0.5) {
        vec3 nw = T(vUv + vec2(-1.0, -1.0) * px), ne = T(vUv + vec2(1.0, -1.0) * px), sw = T(vUv + vec2(-1.0, 1.0) * px), se = T(vUv + vec2(1.0, 1.0) * px);
        float lNW = L(nw), lNE = L(ne), lSW = L(sw), lSE = L(se), lM = L(cM);
        float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE))), lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
        if (lMax - lMin > max(0.04, lMax * 0.125)) {
          vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));
          float red = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
          dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), -8.0, 8.0) * px;
          vec3 a = 0.5 * (T(vUv - dir / 6.0) + T(vUv + dir / 6.0));
          vec3 b = a * 0.5 + 0.25 * (T(vUv - dir * 0.5) + T(vUv + dir * 0.5));
          float lB = L(b); c = (lB < lMin || lB > lMax) ? a : b;
        }
      }
      vec2 d = vUv - 0.5;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(c, c * mix(uCool, uWarm, smoothstep(0.05, 0.6, l)) * 1.08, 0.35 * uAmt);
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.22 * uAmt);
      c *= mix(1.0, smoothstep(0.92, 0.18, length(d * vec2(1.0, 0.82))) * 0.55 + 0.45, uAmt);
      float n = fract(sin(dot(floor(vUv * uRes) + fract(uTime) * 91.7, vec2(12.9898, 78.233))) * 43758.5453);
      c += (n - 0.5) * 0.012 * uAmt * (1.0 - l * 0.6);
      c = mix(pow(max(c, 0.0), vec3(0.41666)) * 1.055 - vec3(0.055), c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
      gl_FragColor = vec4(c, 1.0);
    }`,
});
grade.material.toneMapped = false;   // this pass does its own tone mapping
composer.addPass(grade);

const hemi = new THREE.HemisphereLight(0x6a5a48, 0x100c08, 0.35); scene.add(hemi);
// the hunter's light: a warm spot from high above that throws real shadows around them
const spot = new THREE.SpotLight(0xffe2b8, 520, 34, 0.6, 0.75, 1.6);
spot.castShadow = !Q.has('noshadow'); spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0004; spot.shadow.normalBias = 0.03; spot.shadow.camera.near = 3; spot.shadow.camera.far = 26;
scene.add(spot, spot.target);
// a fixed pool of torch lights moved to the torches nearest the hunter (a fixed light count = no shader recompiles)
const torchLights = []; for (let i = 0; i < +(Q.get('lights') || 8); i++) { const l = new THREE.PointLight(0xff9a48, 0, 13, 1.8); scene.add(l); torchLights.push(l); }
const flashLights = []; for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffffff, 0, 12, 2); scene.add(l); flashLights.push({ l, t: 0, max: 1, i0: 0 }); }
function flash(p, col, inten = 30, life = 0.3, dist = 12) {
  const f = flashLights.reduce((a, b) => (a.t < b.t ? a : b));
  f.l.color.set(col); f.l.position.set(p.x, (p.y || 0) + 1.2, p.z); f.l.distance = dist; f.t = life; f.max = life; f.i0 = inten;
}
scene.fog = new THREE.FogExp2(0x070605, 0.03);
const fx = makeFX(scene);
// game-clock timers: they pause with the game and die with the level
const timers = [];
function later(fn, ms) { timers.push({ t: ms / 1000, fn }); }
function runTimers(dt) { for (let i = timers.length - 1; i >= 0; i--) { const T = timers[i]; T.t -= dt; if (T.t <= 0) { timers.splice(i, 1); T.fn(); } } }

function applyQuality() {
  const q = +save.set.q, dpr = Math.min(window.devicePixelRatio || 1, 2);
  G.pr = G.prMax = q === 0 ? 1 : q === 1 ? Math.min(dpr, 1.5) : dpr;
  renderer.setPixelRatio(G.pr);
  grade.uniforms.uAmt.value = q > 0 && !Q.has('nograde') ? 1 : 0; grade.uniforms.uAA.value = Q.has('msaa') ? 0 : 1; bloom.enabled = q > 0 && !Q.has('nobloom');
  spot.shadow.mapSize.set(q === 0 ? 512 : q === 1 ? 1024 : 2048, q === 0 ? 512 : q === 1 ? 1024 : 2048);
  if (spot.shadow.map) { spot.shadow.map.dispose(); spot.shadow.map = null; }
  resize();
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); composer.setPixelRatio(G.pr || 1); composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  grade.uniforms.uRes.value.set(w * (G.pr || 1), h * (G.pr || 1));
  PSCALE.value = h * (G.pr || 1) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
}
addEventListener('resize', resize);

// ------------------------------------------------------------------ state ------------------------------------------------------------------
const G = {
  state: 'loading', paused: false, t: 0, pr: 1, shake: 0, hitStop: 0, zoom: 1,
  mission: null, diff: 0, mlvl: 1, lives: 3, kills: 0, loot: [], roomsCleared: 0, bossDead: false, startT: 0,
  aim: new THREE.Vector3(), aimGround: new THREE.Vector3(), mouse: new THREE.Vector2(), mouseIn: false,
  manual: Q.has('manual'), god: Q.has('god'),
};
const H = { pos: V3(), vel: V3(), yaw: 0, hp: 100, maxHp: 100, r: 0.42, roll: 0, rollCd: 0, rollDir: V3(), inv: 0,
  atk: 0, atkDur: 0, atkHit: 0, atkDone: true, combo: 0, comboT: 0, aiming: false, draw: 0, arrows: 40, potCd: 0, art: [0, 0, 0],
  buffs: {}, jy: 0, jv: 0, air: false, counter: 0, pdT: -9, kv: V3(), fireArrows: 0, ironhide: 0, haste: 0, totem: null, spirit: null, blades: null, stepAcc: 0, dead: false, markKills: 0, scale: 1, barrier: 0, regenAcc: 0 };
let hero = null;   // the Body
let level = null;
const enemies = [], projectiles = [], drops = [], interactables = [], props = [];

// ------------------------------------------------------------------ input ------------------------------------------------------------------
const keys = new Set(); let lmb = false, rmb = false;
addEventListener('keydown', e => {
  if (e.repeat && !['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) return;
  AU.init(); AU.start();
  if (e.code === 'Tab') e.preventDefault();
  if (UI.anyOpen()) { if (e.code === 'Escape' || e.code === 'KeyI' || e.code === 'Tab') { UI.closeAll(); resume(); } return; }
  keys.add(e.code);
  if (G.state !== 'hall' && G.state !== 'mission') return;
  if (e.code === 'KeyP' || e.code === 'Escape') { pauseGame(); return; }
  if (G.paused) return;
  if (e.code === 'KeyI' || e.code === 'Tab') { openPanel('inv'); return; }
  if (e.code === 'Space') { e.preventDefault(); doJump(); }
  if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); doRoll(); }
  if (e.code === 'KeyE' || e.code === 'KeyQ') drinkPotion();
  if (e.code === 'Digit1') useArtifact(0); if (e.code === 'Digit2') useArtifact(1); if (e.code === 'Digit3') useArtifact(2);
  if (e.code === 'KeyF') interact();
  if (e.code === 'KeyM') $('mini').classList.toggle('big');
  if (e.code === 'KeyH') { save.set.hitbox = +save.set.hitbox ? 0 : 1; persist(false); toast(+save.set.hitbox ? 'Hitboxes shown' : 'Hitboxes hidden', '#ffe040', 'H toggles'); }
});
addEventListener('keyup', e => keys.delete(e.code));
$('mapBtn').addEventListener('pointerdown', e => { e.stopPropagation(); AU.init(); if (G.state === 'hall' && !G.paused && !UI.anyOpen()) { openPanel('missions'); AU.click(); } });
$('invBtn').addEventListener('pointerdown', e => { e.stopPropagation(); AU.init(); if ((G.state === 'hall' || G.state === 'mission') && !G.paused && !UI.anyOpen()) { openPanel('inv'); AU.click(); } });
addEventListener('blur', () => { keys.clear(); lmb = rmb = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => { AU.init(); AU.start(); if (e.button === 0) lmb = true; if (e.button === 2) rmb = true; });
addEventListener('pointerup', e => { if (e.button === 0) lmb = false; if (e.button === 2) rmb = false; });
addEventListener('pointermove', e => { G.mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); G.mouseIn = true; const c = $('crosshair'); c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; });
canvas.addEventListener('wheel', e => { G.zoom = clamp(G.zoom + Math.sign(e.deltaY) * 0.08, 0.7, 1.35); }, { passive: true });
const ray = new THREE.Raycaster(), plane0 = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), planeA = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.1);
function updateAim() {
  if (G.bot || G.aimLock) return;   // the autopilot / tests aim for themselves
  ray.setFromCamera(G.mouse, camera);
  ray.ray.intersectPlane(plane0, G.aimGround) || G.aimGround.copy(H.pos);
  ray.ray.intersectPlane(planeA, G.aim) || G.aim.copy(H.pos);
}

// ------------------------------------------------------------------ hunter ------------------------------------------------------------------
const heroParts = { melee: null, melee2: null, bow: null, kit: null, bowHold: null, bowBack: null };
const SKIN = { top: null };
function heroLook() {
  const kit = armorKit(eq('armor'));
  return { ...kit.dye, beard: true, kit };
}
function buildHero() {
  const look = heroLook();
  hero = new Body(look);
  scene.add(hero.pivot);
  equipVisuals();
}
function equipVisuals() {
  if (!hero) return;
  for (const k of ['melee', 'melee2', 'bowHold', 'bowBack']) if (heroParts[k]) { heroParts[k].parent && heroParts[k].parent.remove(heroParts[k]); heroParts[k] = null; }
  if (heroParts.kit) for (const p of heroParts.kit.parts) p.holder.parent && p.holder.parent.remove(p.holder);
  const kit = armorKit(eq('armor'));
  hero.dress({ ...kit.dye, beard: true });
  for (const p of kit.parts) p.holder = hero.attach(p.bone, p.obj);
  heroParts.kit = kit;
  const m = eq('melee');
  if (m) {
    heroParts.melee = hero.attach('RightHand', meleeModel(m), GRIP.R.pos, GRIP.R.rot);
    if (baseOf(m).dual) heroParts.melee2 = hero.attach('LeftHand', meleeModel(m), GRIP.L.pos, GRIP.L.rot);
  }
  const b = eq('bow'); heroParts.bowModel = null;
  if (b) {
    const bm = bowModel(b); heroParts.bowModel = bm;
    heroParts.bowBack = hero.attach('Spine2', bm, [0.0, 0.05, -0.2], [0, Math.PI / 2, 0.5]);
  }
  // an infused weapon glows in its type's colour
  for (const [part, it] of [[heroParts.melee, m], [heroParts.melee2, m], [heroParts.bowModel, b]]) if (part && it && it.inf) part.traverse(o => { if (o.isMesh && o.material && o.material.emissive) { o.material = o.material.clone(); o.material.emissive.setHex(INFUSIONS[it.inf.id].hex); o.material.emissiveIntensity = 0.25 + it.inf.lvl * 0.25; } });
  hero.armorWeight = { plate: 1, chain: 0.8, scale: 0.9, bone: 0.6 }[kit.look] || 0;
  recalc();
}
function bowToHand(on) {
  const bm = heroParts.bowModel; if (!bm) return;
  if (heroParts.melee) heroParts.melee.visible = !on; if (heroParts.melee2) heroParts.melee2.visible = !on;
  if (on && bm.parent && bm.parent === heroParts.bowBack) { heroParts.bowBack.remove(bm); heroParts.bowHold = hero.attach('LeftHand', bm, [-0.01, 0.08, 0.03], [0, 0, Math.PI / 2]); }
  if (!on && heroParts.bowHold && bm.parent === heroParts.bowHold) { heroParts.bowHold.remove(bm); heroParts.bowHold.parent.remove(heroParts.bowHold); heroParts.bowHold = null; heroParts.bowBack.add(bm); drawBow(bm, 0); }
}
// derived numbers from gear and level
const ST = {};
function recalc() {
  const a = eq('armor'), m = eq('melee'), b = eq('bow');
  const items = [a, m, b, eq('a1'), eq('a2'), eq('a3')].filter(Boolean);
  const sum = id => items.reduce((s, it) => s + perk(it, id), 0);
  const aP = a ? powerOf(a) : 1, ab = a ? baseOf(a) : { def: 0, hp: 0, spd: 0 };
  ST.maxHp = Math.round((100 + (save.level - 1) * 6 + ab.hp * aP) * (1 + sum('vigor')));
  ST.def = Math.min(0.75, ab.def * (0.7 + aP * 0.3));
  ST.speed = 5.0 * (1 + ab.spd + sum('feet'));
  ST.regen = sum('regen'); ST.thorns = sum('thorns'); ST.finder = sum('finder'); ST.cool = Math.min(0.5, sum('cool')); ST.barrier = sum('barrier'); ST.lucky = sum('lucky');
  ST.maxArrows = 99 + Math.round(sum('quiver')); ST.amp = sum('amp');
  if (m) { const mb = baseOf(m), P = powerOf(m); ST.mDmg = mb.dmg * P * (1 + perk(m, 'sharp')); ST.mSpd = mb.spd * (1 + perk(m, 'swift')); ST.reach = mb.reach; ST.arc = mb.arc; ST.style = mb.style; ST.slam = !!mb.slam; ST.stun = !!mb.stun; }
  else { ST.mDmg = 1; ST.mSpd = 2.2; ST.reach = 1.4; ST.arc = 90; ST.style = 'fists'; ST.slam = false; ST.stun = false; }   // bare hands: 1 damage
  if (b) { const bb = baseOf(b), P = powerOf(b); ST.bDmg = bb.dmg * P * (1 + perk(b, 'power')); ST.draw = bb.draw * (1 - perk(b, 'quickdraw')); ST.shots = bb.shots + Math.round(perk(b, 'multi')); ST.aSpeed = bb.speed; ST.pierce = (bb.pierce || 0) + Math.round(perk(b, 'pierce')); ST.cross = isCrossbow(b); }
  H.maxHp = ST.maxHp; H.hp = Math.min(H.hp, H.maxHp);
}
const sprinting = () => (keys.has('ShiftLeft') || keys.has('ShiftRight')) && !H.aiming && H.atk <= 0 && !H.dead && (G.state === 'mission' || G.state === 'hall');
const effSpeed = () => ST.speed * (sprinting() ? 1.6 : 1) * (H.haste > 0 ? 1.6 : 1) * (H.buffs.haste ? 1.5 : 1) * (H.aiming ? 0.45 : 1) * (H.atk > 0 ? 0.4 : 1);

// ------------------------------------------------------------------ enemies ------------------------------------------------------------------
const LOOKS = {
  zombie: { top: [0x18160e, 0x4a4434], bottom: [0x16140e, 0x3a3020], shoes: [0x100c08, 0x2a2016], hat: null, skin: [0x5c7a50, 1, 0.8], beard: false, eyes: 0x8aff6a },
  runner: { top: [0x1a1a1c, 0x5a5a60], bottom: [0x141416, 0x3a3a40], shoes: [0x0e0e10, 0x2a2a2e], hat: null, skin: [0x98a0b0, 1, 0.6], beard: false, eyes: 0xff3a2a },
  archer: { top: [0x0c1a10, 0x3a4c30], bottom: [0x141810, 0x3a3a28], shoes: [0x100c08, 0x2a2016], hat: null, skin: [0x8a8a86, 0.4], beard: false, eyes: 0xffd040 },
  cultist: { top: [0x260406, 0x8a161a], bottom: [0x1c0406, 0x5a1014], shoes: [0x0c0606, 0x2a1414], hat: null, skin: [0x8a8494, 0.4], beard: false, eyes: 0xff8a20 },
  brute: { top: [0x1a1410, 0x4a3a2c], bottom: [0x16120e, 0x3a2e22], shoes: [0x100c08, 0x2a2016], hat: null, skin: [0x74667c, 1, 0.8], beard: false, eyes: 0xffd040 },
  guard: { top: [0x140f0a, 0x4a3826], bottom: [0x100c08, 0x30261a], shoes: [0x0c0a08, 0x2a2016], hat: null, skin: [0x707866, 0.6], beard: false, eyes: 0xffa040 },
  knight: { top: [0x101014, 0x3a3a44], bottom: [0x101014, 0x34343c], shoes: [0x0c0c0e, 0x2a2a2e], hat: null, skin: [0x6a7488, 0.6], beard: false, eyes: 0x6ac8ff },
};
// hp/dmg at mission level 1; spd m/s; reach m; cd seconds between attacks; xp; dia [min,max]
const FOES = {
  zombie: { name: 'Zombie', look: 'zombie', loco: { idle: 'Zombie_Idle', walk: 'Zombie_Walk', run: 'Zombie_Walk' }, hp: 30, dmg: 8, spd: 1.3, reach: 1.55, cd: 1.5, atk: ['Zombie_Scratch'], hitAt: 0.45, xp: 6, dia: [0, 2], r: 0.42, undead: true },
  runner: { name: 'Ghoul', look: 'runner', loco: { idle: 'Zombie_Idle', walk: 'Walk', run: 'run' }, hp: 16, dmg: 6, spd: 4.3, reach: 1.45, cd: 1.1, atk: ['Zombie_Scratch'], hitAt: 0.4, xp: 5, dia: [0, 2], r: 0.4, undead: true },
  archer: { name: 'Hollow Archer', look: 'archer', loco: { idle: 'idle', walk: 'walk', run: 'run' }, hp: 22, dmg: 8, spd: 2.6, ranged: 'arrow', range: 13, keep: 7.5, cd: 2.3, atk: ['Pistol_Shoot'], aim: 'Pistol_Aim_Neutral', hitAt: 0.15, xp: 7, dia: [1, 2], r: 0.4, undead: true, hood: true, bow: true },
  cultist: { name: 'Ember Cultist', look: 'cultist', loco: { idle: 'Spell_Simple_Idle', walk: 'walk', run: 'run' }, hp: 26, dmg: 10, spd: 2.3, ranged: 'fire', range: 11, keep: 6.5, cd: 2.6, atk: ['Spell_Simple_Shoot'], hitAt: 0.35, xp: 8, dia: [1, 3], r: 0.4, hood: true, robe: true },
  brute: { name: 'Bone Brute', look: 'brute', loco: { idle: 'Zombie_Idle', walk: 'Zombie_Walk', run: 'Zombie_Walk' }, hp: 95, dmg: 20, spd: 1.8, reach: 2.3, cd: 2.4, atk: ['Punch_Cross', 'Melee_Hook'], hitAt: 0.42, xp: 18, dia: [2, 5], r: 0.6, scale: 1.35, slam: 2.6, undead: true, kit: 'brute' },
  knight: { name: 'Hollow Knight', look: 'knight', loco: { idle: 'Idle_Sword', walk: 'walk', run: 'run' }, hp: 55, dmg: 12, spd: 3.0, reach: 2.1, cd: 1.6, atk: ['Sword_Regular_A', 'Sword_Regular_B'], hitAt: 0.38, xp: 14, dia: [2, 4], r: 0.45, undead: true, kit: 'knight', sword: 'sword' },
  guard: { name: 'Shield Guard', look: 'guard', loco: { idle: 'Idle_Sword', walk: 'walk', run: 'walk' }, hp: 48, dmg: 12, spd: 2.2, reach: 2.0, cd: 1.9, atk: ['Sword_Regular_A', 'Sword_Regular_C'], hitAt: 0.38, xp: 16, dia: [2, 4], r: 0.5, undead: true, kit: 'knight', sword: 'mace', shield: true },
  spider: { name: 'Cave Spider', spider: true, hp: 18, dmg: 7, spd: 4.8, reach: 1.4, cd: 1.0, hitAt: 0.3, xp: 5, dia: [0, 2], r: 0.45, size: 1, leap: true },
  // bosses
  gravekeeper: { name: 'The Gravekeeper', boss: true, look: 'brute', loco: { idle: 'Zombie_Idle', walk: 'Zombie_Walk', run: 'Zombie_Walk' }, hp: 560, dmg: 22, spd: 2.0, reach: 3.6, cd: 2.2, atk: ['Sword_Attack', 'Melee_Hook'], hitAt: 0.45, xp: 220, dia: [40, 60], r: 1.0, scale: 2.1, slam: 4.2, undead: true, kit: 'brute', sword: 'hammer', summon: 'zombie', eyes: 0xffc020 },
  warlock: { name: 'The Ash Warlock', boss: true, look: 'cultist', loco: { idle: 'Spell_Simple_Idle', walk: 'walk', run: 'run' }, hp: 760, dmg: 22, spd: 2.4, ranged: 'fire', range: 15, keep: 8, cd: 1.5, atk: ['Spell_Simple_Shoot'], hitAt: 0.35, xp: 260, dia: [50, 70], r: 0.8, scale: 1.6, hood: true, robe: true, nova: 'fire', blink: true, volley: 5, eyes: 0xff6a10 },
  warden: { name: 'The Frozen Warden', boss: true, look: 'knight', loco: { idle: 'Idle_Sword', walk: 'walk', run: 'run' }, hp: 1050, dmg: 30, spd: 3.0, reach: 3.4, cd: 1.6, atk: ['Sword_Regular_A', 'Sword_Regular_B', 'Sword_Regular_C'], hitAt: 0.4, xp: 300, dia: [60, 80], r: 0.95, scale: 1.9, undead: true, kit: 'warden', sword: 'broadsword', nova: 'frost', charge: true, eyes: 0x8ae0ff },
  brood: { name: 'The Broodmother', boss: true, spider: true, hp: 980, dmg: 26, spd: 4.2, reach: 3.2, cd: 1.4, hitAt: 0.3, xp: 320, dia: [60, 90], r: 1.6, size: 3.2, leap: true, summon: 'spider', web: true },
  colossus: { name: 'The Colossus', boss: true, giant: true, look: 'knight', loco: { idle: 'Idle_Sword', walk: 'walk', run: 'walk' }, hp: 4200, dmg: 40, spd: 2.3, reach: 6.2, cd: 2.3, atk: ['Sword_Attack', 'Sword_Regular_B', 'Melee_Hook'], hitAt: 0.45, xp: 1500, dia: [300, 400], r: 2.0, scale: 4.2, slam: 7, undead: true, kit: 'king', sword: 'broadsword', storm: true, summon: 'knight', eyes: 0xb04aff },
  king: { name: 'The Hollow King', boss: true, look: 'knight', loco: { idle: 'Idle_Sword', walk: 'walk', run: 'run' }, hp: 1500, dmg: 34, spd: 3.3, reach: 3.6, cd: 1.3, atk: ['Sword_Regular_A', 'Sword_Regular_B', 'Sword_Regular_C', 'Sword_Attack'], hitAt: 0.4, xp: 500, dia: [100, 140], r: 1.0, scale: 2.0, undead: true, kit: 'king', sword: 'katana', storm: true, summon: 'knight', charge: true, eyes: 0xff3a1a },
};
// ------------------------------------------------------------------ the three maps: 1-1…1-8, 2-1…2-10, 3-1…3-25 ------------------------------------------------------------------
// Levels unlock in order. 1-8, 2-10 and 3-25 are the boss levels (3-25 is the gigantic one). Beating map 1 opens maps 2 and 3.
export const MAPS = [
  { name: 'The Hollow Marches', n: 8, lvl: [1, 7], themes: ['crypt', 'crypt', 'mines', 'crypt', 'mines', 'crypt', 'mines', 'crypt'], boss: 'gravekeeper', tint: '#c8a868', desc: 'Graveyards and old mine shafts on the edge of the hunting grounds.' },
  { name: 'The Frozen Deep', n: 10, lvl: [7, 16], themes: ['frost', 'frost', 'temple', 'frost', 'temple', 'frost', 'temple', 'frost', 'temple', 'frost'], boss: 'warden', tint: '#9ac0e0', desc: 'Ice-bound catacombs and drowned temples beneath the mountains.' },
  { name: "The Hunter's Spire", n: 25, lvl: [12, 40], themes: ['spire', 'mines', 'temple', 'frost', 'crypt'], boss: 'colossus', tint: '#d08070', desc: 'The long climb to the top of the first hunter\'s tower — and the giant waiting there.' },
];
const THEME_FOES = {
  crypt: ['zombie', 'zombie', 'runner', 'spider', 'guard'], mines: ['zombie', 'cultist', 'brute', 'spider', 'guard'], frost: ['zombie', 'archer', 'guard', 'runner', 'knight', 'brute'],
  temple: ['spider', 'spider', 'cultist', 'archer', 'runner'], spire: ['knight', 'archer', 'cultist', 'brute', 'runner', 'guard'],
};
const LEVEL_NAMES = {
  crypt: ['Gravewood Gate', 'The Bone Cellars', "Mourners' Hall", 'The Weeping Ossuary', 'Lantern Row', 'The Sexton\'s Path', 'Tomb of Nine Bells', 'The Charnel Stair', 'Ashen Chapel', 'The Quiet Vault'],
  mines: ['Cinder Shaft', 'The Slag Tunnels', 'Molten Deep', 'Foreman\'s Folly', 'The Ember Vein', 'Bellows Cavern', 'The Burning Seam', 'Coalheart'],
  frost: ['Rime Gate', 'The Frozen Stair', 'Hall of Icicles', 'The Pale Crypt', 'Glacier Tombs', 'The Snowbound Way', 'Whitewind Hollow', 'The Shiver Vault'],
  temple: ['The Drowned Steps', 'Moss Sanctum', 'The Sunken Court', 'Weeping Idol', 'Tidecaller\'s Shrine', 'The Green Dark', 'Silk Halls', 'The Nest Below'],
  spire: ['The Black Landing', 'Iron Gallery', 'Hall of Banners', 'The Red Library', 'The Long Stair', 'Throne Approach', 'The Crimson Walk', 'Tower Heart'],
};
export const LEVELS = [];
MAPS.forEach((M, mi) => {
  for (let k = 1; k <= M.n; k++) {
    const t = (k - 1) / Math.max(1, M.n - 1), boss = k === M.n;
    const theme = boss && mi === 2 ? 'spire' : M.themes[(k - 1) % M.themes.length];
    const lvl = Math.round(M.lvl[0] + (M.lvl[1] - M.lvl[0]) * t);
    let foes = THEME_FOES[theme].slice();
    if (mi === 0 && k <= 2) foes = ['zombie', 'zombie', 'runner'];
    else if (mi === 0 && k <= 4) foes = foes.filter(f => f !== 'guard');
    const names = LEVEL_NAMES[theme];
    LEVELS.push({
      id: `${mi + 1}-${k}`, map: mi, n: k, theme, lvl, foes,
      name: boss ? (mi === 2 ? 'The Colossus' : FOES[M.boss].name.replace('The ', 'Lair of the ')) : names[(k * 7 + mi * 3) % names.length],
      rooms: Math.min(12, 6 + Math.floor(k / (mi === 2 ? 4 : 2)) + mi), boss: boss ? M.boss : null, giant: boss && mi === 2,
      minis: boss ? 1 : 1 + (k > 3 ? 1 : 0) + (mi > 0 && k > 5 ? 1 : 0),
      desc: boss ? (mi === 2 ? 'A giant of iron and shadow, taller than the walls. Bring your best.' : `The ${MAPS[mi].name.replace('The ', '')} boss.`) : `${THEMES[theme].name.replace('The ', '')} · mini-bosses: ${1 + (k > 3 ? 1 : 0) + (mi > 0 && k > 5 ? 1 : 0)}`,
    });
  }
});
export const MISSIONS = LEVELS;
// the tutorial: a short crypt with weak zombies, one hut and the orb hunt, with a guide box walking you through it
export const TUTORIAL = { id: 'T', map: -1, n: 0, theme: 'crypt', lvl: 1, foes: ['zombie'], name: "The Hunter's Trial", rooms: 5, boss: null, minis: 0, tutorial: true, desc: 'Learn the hunt.' };   // older code and the test scripts index levels as "missions"
export const levelIndex = id => LEVELS.findIndex(L => L.id === id);
// difficulties I to VIII: each adds levels to every monster and better odds of rare gear; VIII is where HUNTER gear drops
const ROMAN8 = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
export const DIFFS = ROMAN8.map((name, i) => ({ name, add: [0, 4, 9, 15, 21, 28, 36, 45][i], boost: i * 0.4, hp: 1 + i * 0.07, dmg: 1 + i * 0.06,
  desc: i === 0 ? 'The hunt begins.' : i === 7 ? '+45 levels · HUNTER gear drops' : `+${[0, 4, 9, 15, 21, 28, 36, 45][i]} levels · better loot` }));

const pool = {};
function lookFor(type) {
  const F = FOES[type], L = { ...LOOKS[F.look] };
  if (F.eyes) L.eyes = F.eyes;
  if (type === 'warden') { L.top = [0x18202a, 0x6a8aa8]; L.skin = [0x8ab0d0, 0.6]; }
  if (type === 'king') { L.top = [0x0a0808, 0x2a2018]; L.bottom = [0x0a0808, 0x221a14]; }
  if (type === 'warlock') { L.top = [0x0a0404, 0x3a0a0a]; }
  if (type === 'colossus') { L.top = [0x08060c, 0x2a2034]; L.bottom = [0x08060c, 0x201a28]; L.skin = [0x6a6080, 0.7]; }
  return L;
}
function hoodMesh(col) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.95, side: THREE.DoubleSide });
  const h = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), m); h.scale.set(1, 1.15, 1.1); g.add(h);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.16, 10), m); tip.position.set(0, 0.14, -0.1); tip.rotation.x = -0.7; g.add(tip);
  const drape = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 0.24, 14, 1, true, Math.PI * 0.75, Math.PI * 1.5), m); drape.position.set(0, -0.12, -0.02); g.add(drape);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
// a heater shield: painted planks on an iron rim with a boss in the middle, braced in front of the chest
let shieldGeo = null;
function shieldMesh() {
  if (!shieldGeo) {
    const sh = new THREE.Shape(); sh.moveTo(-0.27, 0.3); sh.lineTo(0.27, 0.3); sh.lineTo(0.27, 0.02); sh.quadraticCurveTo(0.25, -0.26, 0, -0.42); sh.quadraticCurveTo(-0.25, -0.26, -0.27, 0.02); sh.closePath();
    const face = new THREE.ExtrudeGeometry(sh, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 10 });
    const rim = new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.03, bevelSegments: 1, curveSegments: 10 }); rim.translate(0, 0, -0.012);
    const boss = new THREE.SphereGeometry(0.075, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2); boss.rotateX(Math.PI / 2); boss.translate(0, 0.02, 0.045);
    shieldGeo = { face, rim, boss };
  }
  const g = new THREE.Group();
  if (!shieldGeo.tex) {   // painted planks: seams, chipped paint showing the wood, a pale chevron
    const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
    g.fillStyle = '#5e1810'; g.fillRect(0, 0, N, N);
    for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '120,40,30'},${Math.random() * 0.12})`; g.fillRect(Math.random() * N, Math.random() * N, 1 + Math.random() * 3, 6 + Math.random() * 20); }
    g.strokeStyle = '#d8ccb0'; g.lineWidth = 22; g.beginPath(); g.moveTo(30, 120); g.lineTo(128, 200); g.lineTo(226, 120); g.stroke();
    for (let x = 0; x < N; x += 52) { g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x, 0, 3, N); }
    // chipped paint: ragged little flakes, thickest round the rim where blows land
    for (let i = 0; i < 260; i++) { const edge = Math.random() < 0.6, a = Math.random() * 6.28, rr = edge ? 100 + Math.random() * 28 : Math.random() * 110; const x = 128 + Math.cos(a) * rr, y = 128 + Math.sin(a) * rr, w = 1 + Math.random() * (edge ? 6 : 4); g.fillStyle = `rgba(${96 + Math.random() * 30},${66 + Math.random() * 20},${40 + Math.random() * 14},${0.6 + Math.random() * 0.4})`; g.beginPath(); for (let k = 0; k < 6; k++) { const b = k / 6 * 6.28, q = w * (0.4 + Math.random() * 0.8); k ? g.lineTo(x + Math.cos(b) * q, y + Math.sin(b) * q * 0.6) : g.moveTo(x + Math.cos(b) * q, y + Math.sin(b) * q * 0.6); } g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1 / 0.62, 1 / 0.78); t.offset.set(0.44, 0.54); t.anisotropy = 4;
    shieldGeo.tex = t;
  }
  const paint = new THREE.MeshStandardMaterial({ map: shieldGeo.tex, roughness: 0.82 }), iron = new THREE.MeshStandardMaterial({ color: 0x4a4a4e, metalness: 0.9, roughness: 0.45, envMap: scene.environment });
  g.add(new THREE.Mesh(shieldGeo.face, paint), new THREE.Mesh(shieldGeo.rim, iron), new THREE.Mesh(shieldGeo.boss, iron));
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function makeFoeBody(type) {
  const F = FOES[type];
  if (F.spider) {
    const sp = new Spider(F.size || 1, type === 'brood' ? 0x2a1210 : [0x1c140e, 0x22160c, 0x1a1a1a][Math.floor(Math.random() * 3)]);
    return { spider: sp, pivot: sp.pivot };
  }
  const b = new Body({ ...lookFor(type), scale: F.scale || 1 }, F.loco);
  if (F.hood) b.attach('Head', hoodMesh(type === 'archer' ? 0x1a2414 : type === 'warlock' ? 0x140404 : 0x4a0a0e), [0, 0.07, -0.01]);
  if (F.robe) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.36, 0.95, 16, 3, true), new THREE.MeshStandardMaterial({ color: type === 'warlock' ? 0x1a0606 : 0x4a0c10, roughness: 0.92, side: THREE.DoubleSide })); m.castShadow = true; b.attach('Hips', m, [0, -0.38, 0]); }
  if (F.kit) {
    const rar = type === 'colossus' ? R.mythic : F.kit === 'king' ? R.hunter : F.kit === 'warden' ? R.rare : F.kit === 'knight' ? R.common : R.trash;
    const kit = armorKit({ kind: 'armor', base: F.kit === 'brute' ? 'bone' : 'plate', rarity: rar, level: 1, up: 0, q: 1, perks: [] });
    for (const p of kit.parts) if (!(p.obj.isGroup && p.obj.children.length === 7)) b.attach(p.bone, p.obj);   // (skip the quiver)
  }
  if (F.sword) { const it = { kind: 'melee', base: F.sword, rarity: type === 'king' ? R.hunter : type === 'colossus' ? R.mythic : type === 'warden' ? R.rare : type === 'gravekeeper' ? R.uncommon : 0 }; b.weapon = b.attach('RightHand', meleeModel(it), GRIP.R.pos, GRIP.R.rot); }
  if (F.shield) b.shield = b.attach('Spine2', shieldMesh(), [0.1, 0.0, 0.34], [0, 0, 0]);
  if (F.bow) { const bm = bowModel({ kind: 'bow', base: 'huntingbow', rarity: 0 }); b.attach('LeftHand', bm, [-0.01, 0.08, 0.03], [0, 0, Math.PI / 2]); }
  // the dead wear dull, old iron (not the bright steel the hunter polishes)
  if (type !== 'king') b.pivot.traverse(o => { if (o.isMesh && o.material.metalness > 0.5 && !o.material.userData.dulled) { o.material = o.material.clone(); o.material.userData.dulled = true; o.material.color.multiplyScalar(0.5); o.material.roughnessMap = null; o.material.roughness = Math.max(o.material.roughness, 0.58); o.material.envMapIntensity = 0.5; } });
  const mats = []; b.root.traverse(o => { if (o.isMesh) mats.push(o.material); });
  b.pivot.traverse(o => { if (o.isMesh && !mats.includes(o.material)) { o.material = o.material.clone(); mats.push(o.material); } });
  return { body: b, pivot: b.pivot, mats };
}
function getFoe(type) {
  const p = pool[type] || (pool[type] = []);
  return p.pop() || makeFoeBody(type);
}
// mini-bosses: a bigger, much tougher, named version of a monster (or a smaller echo of a boss), with its own health bar
const MINI_NAMES = ['Grimjaw', 'Old Rot', 'Hollowmaw', 'Bonecrusher', 'Ashgrin', 'Morrow', 'Skullcleaver', 'Vexis', 'Gallowtooth', 'Murk', 'Kragg', 'Sallow'];
const MINI_TITLES = { zombie: 'the Bloated', runner: 'the Swift', spider: 'Queen of Webs', brute: 'the Mountain', knight: 'the Oathbreaker', guard: 'the Wall', archer: 'the Deadeye', cultist: 'the Burning' };
function miniF(type) {
  const F = FOES[type];
  if (F.boss) return { ...F, mini: true, name: 'Echo of ' + F.name.replace('The ', 'the '), scale: F.scale ? F.scale * 0.75 : undefined, size: F.size ? F.size * 0.6 : undefined, r: F.r * 0.75, reach: F.reach ? F.reach * 0.8 : F.reach, slam: F.slam ? F.slam * 0.8 : F.slam, hp: F.hp * 0.32, dmg: F.dmg * 0.75, xp: F.xp * 0.4, dia: [20, 32] };
  G.miniUsed = G.miniUsed || new Set(); const free = MINI_NAMES.filter(n => !G.miniUsed.has(n)); const nm = (free.length ? free : MINI_NAMES)[Math.floor(Math.random() * (free.length || MINI_NAMES.length))]; G.miniUsed.add(nm);
  return { ...F, mini: true, name: nm + ' ' + (MINI_TITLES[type] || 'the Dread'),
    scale: F.spider ? undefined : (F.scale || 1) * 1.45, size: F.spider ? (F.size || 1) * 1.9 : undefined, r: F.r * (F.spider ? 1.8 : 1.4), reach: F.reach ? F.reach * (F.spider ? 1.6 : 1.3) : F.reach,
    slam: F.slam ? F.slam * 1.25 : F.slam, hp: F.hp * 7, dmg: F.dmg * 1.6, xp: F.xp * 8, dia: [F.dia[0] * 4 + 8, F.dia[1] * 4 + 14], spd: F.spd * 0.92 };
}
function spawnFoe(type, pos, { elite = false, rise = true, room = null, mini = false, guardian = false } = {}) {
  const F = mini ? miniF(type) : FOES[type], L = G.mlvl, D = DIFFS[G.diff];
  const f = getFoe(type);
  const hpF = (1 + (L - 1) * 0.16) * D.hp * (elite ? 2.6 : 1), dmgF = (1 + (L - 1) * 0.085) * D.dmg * (elite ? 1.35 : 1);
  const e = { type, F, ...f, pos: pos.clone(), yaw: Math.random() * 6, vel: V3(), kv: V3(), hp: F.hp * hpF, maxHp: F.hp * hpF, dmg: F.dmg * dmgF, r: F.r * (F.boss ? 1 : 1),
    state: 'rise', t: 0, cd: 1 + Math.random(), atkT: 0, atkDur: 0, atkHitDone: false, burn: 0, burnDps: 0, slow: 0, stun: 0, flash: 0, elite, room, dead: false, deadT: 0,
    groanT: 2 + Math.random() * 6, leapT: 0, leap: null, special: 4 + Math.random() * 3, special2: 8, mark: false, summonT: 10, phase: 0 };
  e.riseY = F.spider ? WALL_H : -1.9;
  e.guardian = guardian;
  e.pivot.scale.setScalar(F.scale || F.size || 1); if (e.spider) e.spider.size = F.size || 1;
  e.pivot.position.set(pos.x, rise ? e.riseY : 0, pos.z);
  e.pivot.visible = true;
  if (e.body) { e.body.setSpeed(0); e.body.lw = [1, 0, 0]; e.body.ov = null; e.body.one = null; for (const m of e.mats) if (m.emissive && m.userData.e0 !== undefined) { m.emissive.setHex(m.userData.e0); m.emissiveIntensity = m.userData.ei0; } }
  if (elite || mini) { e.aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: mini ? 0xffa020 : 0x9a4aff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.6 })); e.aura.scale.set(3, 3, 1); e.aura.position.y = 1; e.pivot.add(e.aura); }
  if (!rise) e.state = 'chase';
  scene.add(e.pivot);
  if (rise) { if (F.spider) fx.dust(new THREE.Vector3(pos.x, WALL_H - 0.3, pos.z), 6, [0.5, 0.5, 0.5]); else { fx.dust(pos, 18, [0.32, 0.28, 0.22], 0.8); } }
  enemies.push(e);
  if (F.boss && !mini) { G.boss = e; AU.bossRoar(pos, F.spider ? 1.3 : F.giant ? 0.55 : 1); AU.setMode('boss'); banner(F.name, F.giant ? 'Gigantic boss' : 'Boss'); G.shake = Math.max(G.shake, F.giant ? 1.2 : 0.6); }
  if (mini) { AU.bossRoar(pos, 1.3); toast(F.name, '#ffb040', guardian ? 'Mini-boss · guards the portal' : 'Mini-boss'); }
  return e;
}
function releaseFoe(e) {
  scene.remove(e.pivot);
  if (e.aura) { e.pivot.remove(e.aura); e.aura = null; }
  if (e.body) { e.body.pivot.rotation.set(0, 0, 0); if (e.body.one) { e.body.one.stop(); e.body.one = null; } }
  if (e.stuck) { for (const m of e.stuck) dropArrow(m); e.stuck = null; }
  const F0 = FOES[e.type]; e.pivot.position.y = 0; e.pivot.scale.setScalar((F0.scale || F0.size || 1)); if (e.spider) e.spider.size = F0.size || 1;
  (pool[e.type] || (pool[e.type] = [])).push({ body: e.body, spider: e.spider, pivot: e.pivot, mats: e.mats });
}
const glowTex = glowSprite('255,255,255');

// ------------------------------------------------------------------ levels ------------------------------------------------------------------
function clearWorld() {
  timers.length = 0;
  for (const e of enemies) releaseFoe(e); enemies.length = 0;
  for (const p of projectiles) scene.remove(p.mesh); projectiles.length = 0;
  for (const d of drops) removeDrop(d, true); drops.length = 0;
  for (const i of interactables) if (i.obj) scene.remove(i.obj); interactables.length = 0;
  for (const p of props) scene.remove(p); props.length = 0;
  if (H.totem) { scene.remove(H.totem.mesh); H.totem = null; } if (H.spirit) { scene.remove(H.spirit.mesh); H.spirit = null; } if (H.blades) { scene.remove(H.blades.g); H.blades = null; }
  if (level) { level.dispose(); level = null; }
  G.dummies = []; G.boxes = []; G.bell = null; G.trainRoom = null; $('trainMeter').classList.add('hidden');
  clearSplats(); for (const T of traps) scene.remove(T.g); traps.length = 0; for (const o of orbs) scene.remove(o.g); orbs.length = 0; for (const h of huts) scene.remove(h.man.pivot); huts.length = 0; G.frame = null; checkpoints.length = 0;
  G.boss = null; $('boss').classList.add('hidden');
  UI.clearLabels();
}
function applyTheme(T) {
  scene.fog.color.set(T.fog); scene.fog.density = T.fogD; G.fogD = T.fogD;
  hemi.color.set(T.amb[0]); hemi.groundColor.set(T.amb[1]); hemi.intensity = T.amb[2];
  for (const l of torchLights) l.color.set(T.torch);
}
function enterHall() {
  clearWorld();
  G.state = 'hall'; G.mission = null; G.tut = null; tutBox(false); $('mapBtn').classList.remove('hidden'); G.mlvl = Math.max(1, save.level);
  level = new Level(scene, { theme: 'hall', hall: true, seed: 7 });
  applyTheme(THEMES.hall);
  const rm = level.rooms[0], c = level.roomCenter(rm);
  buildHall(rm);
  H.pos.set(c.x, 0, c.z + 2); H.yaw = Math.PI; H.dead = false; H.hp = H.maxHp; H.arrows = Math.max(H.arrows, 60);
  if (hero) hero.pivot.visible = true;
  AU.setMode('hall'); AU.setIntensity(0);
  showHUD(true); $('quest').querySelector('.t').textContent = "The Hunter's Hall"; $('qD').textContent = ''; $('qS').innerHTML = 'Walk to the <b>Mission Table</b> and press <kbd>F</kbd>.<br>Practise in the <b>Training Grounds</b> through the south door.';
  fade(0);
  persist(false);
}
function buildHall(rm) {
  const S = TILE, x0 = rm.x * S, z0 = rm.z * S, w = rm.w * S, h = rm.h * S;
  const wood = new THREE.MeshStandardMaterial({ color: 0x5a3a20, roughness: 0.7 }), dark = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, metalness: 0.9, roughness: 0.45 });
  const add = (o, x, z) => { o.position.x = x; o.position.z = z; o.traverse(m => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; } }); scene.add(o); props.push(o); return o; };
  // the mission table with a parchment map, candles
  { const g = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 2.0), wood); top.position.y = 0.95; g.add(top);
    for (const [lx, lz] of [[-1.5, -0.8], [1.5, -0.8], [-1.5, 0.8], [1.5, 0.8]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.95, 0.14), wood); l.position.set(lx, 0.47, lz); g.add(l); }
    const map = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.7), new THREE.MeshStandardMaterial({ map: UI.mapTexture(), roughness: 0.9 })); map.rotation.x = -Math.PI / 2; map.position.y = 1.015; g.add(map);
    for (const [cx, cz] of [[-1.4, -0.75], [1.35, 0.7]]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.22, 10), new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.6 })); c.position.set(cx, 1.12, cz); g.add(c); const fl = new THREE.Sprite(level.flameMat); fl.scale.set(0.12, 0.2, 1); fl.position.set(cx, 1.3, cz); g.add(fl); }
    add(g, x0 + w / 2, z0 + 3.2);
    interactables.push({ kind: 'missions', pos: new THREE.Vector3(x0 + w / 2, 0, z0 + 3.2), r: 2.6, label: "The Hunter's Map", obj: null });
  }
  // the merchant's stall (west) with an NPC
  { const g = new THREE.Group();
    const counter = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.0, 2.6), wood); counter.position.y = 0.5; g.add(counter);
    const awn = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 3.0), new THREE.MeshStandardMaterial({ color: 0x6a1a1a, roughness: 0.9 })); awn.position.set(-0.3, 2.5, 0); awn.rotation.z = 0.2; g.add(awn);
    for (const pz of [-1.4, 1.4]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.5, 0.1), wood); p.position.set(0.35, 1.25, pz); g.add(p); }
    for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), new THREE.MeshStandardMaterial({ color: [0x8a3aff, 0x3a8aff, 0xffae2e, 0x5fd35f][i], roughness: 0.4, metalness: 0.5, emissive: [0x4a1a8a, 0x1a3a8a, 0x8a5a10, 0x2a6a2a][i], emissiveIntensity: 0.5 })); c.position.set(0, 1.2, -0.9 + i * 0.6); c.rotation.y = i; g.add(c); }
    add(g, x0 + 2.4, z0 + h / 2);
    const npc = new Body({ top: [0x1a0a2a, 0x5a3a7a], bottom: [0x1a1218, 0x4a3a40], shoes: [0x100c08, 0x2a2016], hat: [0x2a1a3a, 0x6a4a8a], beard: true });
    npc.pivot.position.set(x0 + 1.2, 0, z0 + h / 2); npc.pivot.rotation.y = Math.PI / 2; scene.add(npc.pivot); props.push(npc.pivot); G.npcs = [npc];
    npc.A.idle2 = npc.mixer.clipAction(PROTO.clips.Idle_FoldArms);
    interactables.push({ kind: 'shop', pos: new THREE.Vector3(x0 + 3.2, 0, z0 + h / 2), r: 2.2, label: 'Merchant' });
  }
  // the blacksmith (east): anvil, glowing forge, NPC hammering
  { const g = new THREE.Group();
    const anvil = new THREE.Group(); const ab = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.5, 0.35), dark); ab.position.y = 0.25; anvil.add(ab); const at = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.9), dark); at.position.y = 0.6; anvil.add(at); const horn = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.4, 10), dark); horn.rotation.x = Math.PI / 2; horn.position.set(0, 0.6, 0.62); anvil.add(horn); g.add(anvil);
    const forge = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.0, 1.4), level.wallMat); forge.position.set(1.0, 0.5, -1.6); g.add(forge);
    const coals = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 1.1), new THREE.MeshStandardMaterial({ color: 0x200a02, emissive: 0xff5a10, emissiveIntensity: 2.5, roughness: 1 })); coals.position.set(1.0, 1.02, -1.6); g.add(coals);
    const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.8, 1.2, 4), level.wallMat); hood.position.set(1.0, 2.3, -1.6); hood.rotation.y = Math.PI / 4; g.add(hood);
    add(g, x0 + w - 3.0, z0 + h / 2);
    G.forge = new THREE.Vector3(x0 + w - 2.0, 1.1, z0 + h / 2 - 1.6);
    level.torches.push({ p: G.forge.clone(), fl: null, ph: 3, base: 0, forge: true });
    const npc = new Body({ top: [0x2a1a10, 0x8a6a4a], bottom: [0x1a120a, 0x4a3a2a], shoes: [0x100c08, 0x2a2016], hat: null, beard: true });
    npc.pivot.position.set(x0 + w - 3.0, 0, z0 + h / 2 - 0.9); npc.pivot.rotation.y = 0; scene.add(npc.pivot); props.push(npc.pivot); G.npcs.push(npc);
    npc.hammer = npc.attach('RightHand', meleeModel({ kind: 'melee', base: 'mace', rarity: 1 }), GRIP.R.pos, GRIP.R.rot);
    interactables.push({ kind: 'smith', pos: new THREE.Vector3(x0 + w - 3.0, 0, z0 + h / 2), r: 2.4, label: 'Blacksmith' });
  }
  // the armory chest (south-west) and a training dummy (south-east)
  { const c = level.makeChest(x0 + 3.5, z0 + h - 2.2, 'gold', wood, dark); c.gp.rotation.y = 0;
    interactables.push({ kind: 'inv', pos: new THREE.Vector3(c.x, 0, c.z), r: 2.0, label: 'Armory Chest' }); }
  { const g = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.0, 8), wood); post.position.y = 1.0; g.add(post);
    const straw = new THREE.MeshStandardMaterial({ color: 0xb89a5a, roughness: 1 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.9, 12), straw); body.position.y = 1.25; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), straw); head.position.y = 1.92; g.add(head);
    const arms = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 8), wood); arms.rotation.z = Math.PI / 2; arms.position.y = 1.5; g.add(arms);
    add(g, x0 + w - 3.5, z0 + h - 3.0);
    G.dummies = [{ pos: new THREE.Vector3(x0 + w - 3.5, 0, z0 + h - 3.0), obj: g, wob: 0, r: 0.45 }];
  }
  const tr = level.rooms.find(r => r.kind === 'training'); if (tr) buildTraining(tr, wood, dark);
}
// ------------------------------------------------------------------ the Training Grounds (below the Hall) ------------------------------------------------------------------
function makeDummy(x, z, wood, armored = false) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.0, 8), wood); post.position.y = 1.0; g.add(post);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 0.14, 10), wood); base.position.y = 0.07; g.add(base);
  const straw = new THREE.MeshStandardMaterial({ color: 0xb89a5a, roughness: 1 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.9, 12), straw); body.position.y = 1.25; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), straw); head.position.y = 1.92; g.add(head);
  const arms = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 8), wood); arms.rotation.z = Math.PI / 2; arms.position.y = 1.5; g.add(arms);
  for (const y of [1.0, 1.5]) { const rope = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.018, 6, 20), new THREE.MeshStandardMaterial({ color: 0x6a5030, roughness: 1 })); rope.rotation.x = Math.PI / 2; rope.position.y = y; g.add(rope); }
  if (armored) {
    const iron = new THREE.MeshStandardMaterial({ color: 0x5a5a62, metalness: 0.85, roughness: 0.45 });
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.29, 0.6, 14, 1, true, -1.3, 2.6), iron); plate.position.y = 1.35; g.add(plate);
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), iron); helm.position.y = 1.95; g.add(helm);
  }
  g.position.set(x, 0, z); g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } }); scene.add(g); props.push(g);
  level.colliders.push({ x, z, r: 0.35 });
  const d = { pos: new THREE.Vector3(x, 0, z), obj: g, wob: 0, r: 0.45, armored };
  G.dummies.push(d); return d;
}
let targetTex = null;
function makeTarget(x, z, wood, moving = false) {
  if (!targetTex) {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g2 = c.getContext('2d');
    g2.fillStyle = '#d8c49a'; g2.fillRect(0, 0, 256, 256);
    for (const [r, col] of [[124, '#e8dcc0'], [104, '#2a2a2a'], [84, '#f0ecdc'], [64, '#2a5aa8'], [44, '#c8281e'], [22, '#f2c830']]) { g2.fillStyle = col; g2.beginPath(); g2.arc(128, 128, r, 0, 7); g2.fill(); }
    for (let i = 0; i < 1500; i++) { g2.fillStyle = `rgba(90,60,20,${Math.random() * 0.15})`; g2.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 3, 1); }
    targetTex = new THREE.CanvasTexture(c); targetTex.colorSpace = THREE.SRGBColorSpace;
  }
  const g = new THREE.Group();
  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.18, 32), [new THREE.MeshStandardMaterial({ color: 0xb89a5a, roughness: 1 }), new THREE.MeshStandardMaterial({ map: targetTex, roughness: 0.95 }), new THREE.MeshStandardMaterial({ color: 0xb89a5a, roughness: 1 })]);
  face.rotation.x = Math.PI / 2; face.rotation.y = 0; face.position.y = 1.35; g.add(face);
  for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.6, 0.07), wood); leg.position.set(s * 0.45, 0.8, -0.18); leg.rotation.z = s * 0.12; leg.rotation.x = -0.15; g.add(leg); }
  g.position.set(x, 0, z); g.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(g); props.push(g);
  const d = { pos: new THREE.Vector3(x, 0, z), obj: g, wob: 0, r: 0.62, target: true, moving, x0: x };
  G.dummies.push(d); return d;
}
function buildTraining(rm, wood, dark) {
  const S = TILE, x0 = rm.x * S, z0 = rm.z * S, w = rm.w * S, h = rm.h * S;
  G.trainRoom = rm; G.trainLog = []; G.trainBest = 0; G.boxes = [];
  // melee: a row of straw dummies and one in armour
  for (let k = 0; k < 3; k++) makeDummy(x0 + 3.5 + k * 2.8, z0 + h - 4, wood);
  makeDummy(x0 + 3.5 + 3 * 2.8, z0 + h - 4, wood, true);
  // archery: targets along the north wall, facing you as you shoot up the room; one slides on a rail
  for (let k = 0; k < 3; k++) makeTarget(x0 + 5 + k * 3.6, z0 + 1.5, wood);
  makeTarget(x0 + w / 2, z0 + 6.2, wood, true);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(7, 0.08, 0.12), dark); rail.position.set(x0 + w / 2, 0.06, z0 + 6.4); scene.add(rail); props.push(rail);
  // things to smash: crates and pots that come back
  const crateGeo = new THREE.BoxGeometry(0.8, 0.8, 0.8), potGeo = new THREE.SphereGeometry(0.3, 12, 10), clay = new THREE.MeshStandardMaterial({ color: 0x8a5a3a, roughness: 0.75 });
  const crateMat = level.inst && level.inst.crate ? level.inst.crate.material : wood;
  for (let k = 0; k < 6; k++) {
    const pot = k % 2 === 1, x = x0 + w - 2.2 - (k % 3) * 1.5, z = z0 + h - 4.5 + Math.floor(k / 3) * 1.6;
    const m = new THREE.Mesh(pot ? potGeo : crateGeo, pot ? clay : crateMat); m.position.set(x, pot ? 0.3 : 0.4, z); m.scale.y = pot ? 1.25 : 1; m.castShadow = m.receiveShadow = true; scene.add(m); props.push(m);
    G.boxes.push({ m, x, z, r: pot ? 0.32 : 0.45, pot, dead: false, t: 0 });
  }
  // two braziers light the yard
  const iron = new THREE.MeshStandardMaterial({ color: 0x2a2624, metalness: 0.85, roughness: 0.5 });
  for (const [bx, bz] of [[x0 + 1.4, z0 + 1.6], [x0 + w - 1.4, z0 + 1.6], [x0 + 1.4, z0 + h - 1.4], [x0 + w - 1.4, z0 + h - 1.4]]) {
    const g = new THREE.Group(); g.position.set(bx, 0, bz);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.25, 0.35, 12, 1, true), iron); bowl.position.y = 1.15; g.add(bowl);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.12, 1.05, 8), iron); leg.position.y = 0.52; g.add(leg);
    const coals = new THREE.Mesh(new THREE.CircleGeometry(0.4, 12), new THREE.MeshBasicMaterial({ color: 0xff6a20 })); coals.rotation.x = -Math.PI / 2; coals.position.y = 1.26; g.add(coals);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(g); props.push(g);
    level.colliders.push({ x: bx, z: bz, r: 0.5 });
    level.torches.push({ p: new THREE.Vector3(bx, 1.6, bz), ph: Math.random() * 100, forge: true, brazier: true });
  }
  // the practice bell
  const bell = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 0.1), dark); frame.position.y = 2.1; bell.add(frame);
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.1, 0.1), wood); p.position.set(s * 0.55, 1.05, 0); bell.add(p); }
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.3, 0.42, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0xb08a3a, metalness: 0.9, roughness: 0.3, side: THREE.DoubleSide })); cup.position.y = 1.78; bell.add(cup);
  bell.position.set(x0 + 1.6, 0, z0 + h / 2); bell.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(bell); props.push(bell);
  G.bell = { obj: bell, cup, swing: 0 };
  interactables.push({ kind: 'bell', pos: bell.position.clone().add(new THREE.Vector3(1.1, 0, 0)), r: 1.8, label: 'Ring the bell — 3 practice zombies' });
  // a sign over the doorway
  const sc = document.createElement('canvas'); sc.width = 512; sc.height = 128; const sg = sc.getContext('2d');
  sg.fillStyle = '#3a2412'; sg.fillRect(0, 0, 512, 128); sg.strokeStyle = '#1a0e06'; sg.lineWidth = 10; sg.strokeRect(5, 5, 502, 118);
  sg.font = 'bold 58px Georgia'; sg.fillStyle = '#e8c878'; sg.textAlign = 'center'; sg.fillText('TRAINING GROUNDS', 256, 84);
  const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), new THREE.MeshStandardMaterial({ map: st, roughness: 0.8 })); sign.position.set(39.5 * S / 2 * 2 / 2 + 0, 2.9, z0 + 0.06); sign.position.x = 39.5 * S; scene.add(sign); props.push(sign);
}
function inTraining() { const rm = G.trainRoom; if (!rm || G.state !== 'hall') return false; const i = H.pos.x / TILE, j = H.pos.z / TILE; return i >= rm.x && i < rm.x + rm.w && j >= rm.z - 1 && j < rm.z + rm.h; }
function trainHit(dmg) { if (!G.trainLog) return; G.trainLog.push({ t: G.t, d: dmg }); G.trainBest = Math.max(G.trainBest || 0, dmg); }
function smashBox(b) {
  b.dead = true; b.t = 0; b.m.visible = false;
  const p = new THREE.Vector3(b.x, 0.4, b.z); fx.debris(p, b.m.material, b.pot ? 12 : 9, 3); fx.dust(p, 10, [0.4, 0.35, 0.3], 0.6);
  b.pot ? AU.breakPot(p) : AU.breakWood(p);
}
function ringBell() {
  G.bell.swing = 1; AU.clang(); later(() => AU.clang(), 260);
  for (const e of enemies) if (!e.dead && e.practice) e.hp = 0;
  const rm = G.trainRoom;
  for (let k = 0; k < 3; k++) later(() => {
    if (G.state !== 'hall') return;
    const p = new THREE.Vector3((rm.x + 3 + k * 3) * TILE, 0, (rm.z + rm.h - 4.5) * TILE);
    const e = spawnFoe('zombie', p, { rise: true }); e.practice = true; e.dmg = 0;
  }, 300 + k * 350);
  toast('Practice zombies!', '#ffd080', "They can't hurt you");
}
function stepTraining(dt) {
  if (!G.dummies) return;
  for (const d of G.dummies) {
    if (d.moving) { d.pos.x = d.x0 + Math.sin(G.t * 0.9) * 3; d.obj.position.x = d.pos.x; }
  }
  for (const b of G.boxes || []) if (b.dead) { b.t += dt; if (b.t > 4) { b.dead = false; b.m.visible = true; b.m.scale.setScalar(0.01); } } else if (b.m.scale.x < 1) { const k = Math.min(1, b.m.scale.x + dt * 4); b.m.scale.set(k, b.pot ? k * 1.25 : k, k); }
  if (G.bell) { G.bell.swing *= Math.exp(-dt * 2); G.bell.cup.rotation.z = Math.sin(G.t * 9) * 0.5 * G.bell.swing; }
  // the meter: damage over the last 5 seconds
  const on = inTraining(); $('trainMeter').classList.toggle('hidden', !on);
  if (on) {
    G.trainLog = G.trainLog.filter(h => G.t - h.t < 5);
    const tot = G.trainLog.reduce((a, h) => a + h.d, 0), span = G.trainLog.length ? Math.max(1, G.t - G.trainLog[0].t) : 1;
    $('trainMeter').innerHTML = `<b>Training Grounds</b><span>Damage (5 s) <i>${Math.round(tot)}</i></span><span>DPS <i>${Math.round(tot / span)}</i></span><span>Best hit <i>${Math.round(G.trainBest || 0)}</i></span>`;
  }
  // practice zombies need the monster step even in the Hall
  if (enemies.length) stepEnemies(dt);
}

function startMission(mi, diff, run = null) {
  const M = mi === 'tut' ? TUTORIAL : MISSIONS[mi];
  if (mi === 'tut') { mi = -1; diff = 0; } else { save.lastMission = mi; save.lastDiff = diff; }
  if (!run && save.run && !M.tutorial) save.run = null;   // starting a level fresh drops the old checkpoint
  fade(1);
  setTimeout(() => {
    clearWorld();
    G.mission = M; G.mi = mi; G.diff = diff; G.mlvl = M.lvl + DIFFS[diff].add; G.lives = 3; G.emrGot = 0; G.miniUsed = new Set(); G.kills = 0; G.loot = []; G.roomsCleared = 0; G.bossDead = false; G.startT = G.t; G.diaGot = 0;
    const seed = run ? run.seed : Q.has('seed') ? +Q.get('seed') : (Math.random() * 1e9) | 0; G.seed = seed;
    level = new Level(scene, { theme: M.theme, rooms: M.rooms, big: M.giant, seed });
    // everything placed in the level from here on uses the level's seed, so a saved checkpoint rebuilds the same level
    LR = rng(seed ^ 0x9e3779b9);
    applyTheme(THEMES[M.theme]);
    const st = level.rooms[0], c = level.roomCenter(st);
    H.pos.copy(c); H.yaw = Math.PI; H.dead = false; recalc(); H.hp = H.maxHp; H.arrows = Math.max(H.arrows, 40); H.potCd = 0; H.art = [0, 0, 0]; H.buffs = {}; H.fireArrows = 0;
    G.checkpoint = c.clone();
    // a Shrine of Fortune in a middle room
    const mid = level.rooms[Math.floor(level.rooms.length / 2)];
    if (mid && mid.kind !== 'boss') addShrine(level.roomCenter(mid));
    for (const ch of level.chests) interactables.push({ kind: 'chest', pos: new THREE.Vector3(ch.x, 0, ch.z), r: 1.8, label: ch.kind === 'gold' ? 'Golden Chest' : 'Chest', chest: ch });
    if (!M.tutorial) buildTraps();
    placeOrbs();
    startTutorial(M.tutorial);
    // the giant's arena: six iron braziers full of fire light the fight
    if (M.giant) {
      const rm = level.rooms.find(r => r.kind === 'boss'), iron = new THREE.MeshStandardMaterial({ color: 0x2a2624, metalness: 0.85, roughness: 0.5 });
      for (const [fx_, fz] of [[0.12, 0.15], [0.88, 0.15], [0.12, 0.85], [0.88, 0.85], [0.5, 0.08], [0.5, 0.92]]) {
        const x = (rm.x + rm.w * fx_) * TILE, z = (rm.z + rm.h * fz) * TILE; if (!level.open(x, z)) continue;
        const g = new THREE.Group(); g.position.set(x, 0, z);
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.3, 0.4, 12, 1, true), iron); bowl.position.y = 1.3; g.add(bowl);
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 1.2, 8), iron); leg.position.y = 0.6; g.add(leg);
        const coals = new THREE.Mesh(new THREE.CircleGeometry(0.5, 12), new THREE.MeshBasicMaterial({ color: 0xff6a20 })); coals.rotation.x = -Math.PI / 2; coals.position.y = 1.42; g.add(coals);
        g.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(g); props.push(g);
        level.colliders.push({ x, z, r: 0.6 });
        level.torches.push({ p: new THREE.Vector3(x, 1.8, z), ph: LR() * 100, forge: true, brazier: true });
      }
    }
    // mini-bosses: spread through the middle rooms (map 2 and 3 sometimes send an echo of a boss)
    const ECHO = { crypt: 'gravekeeper', mines: 'warlock', frost: 'warden', temple: 'brood', spire: 'king' };
    const mids = level.spawns.filter(sp => sp.room.kind === 'room').sort(() => LR() - 0.5);
    for (let k = 0; k < Math.min(M.minis, mids.length); k++) mids[k].mini = M.map > 0 && M.n > 4 && LR() < 0.3 ? ECHO[M.theme] : M.foes[Math.floor(LR() * M.foes.length)];
    // prewarm some bodies so the first fights don't hitch
    if (!M.tutorial) placeCheckpoints();
    for (const t of new Set(M.foes)) for (let k = 0; k < 3; k++) { const f = makeFoeBody(t); (pool[t] || (pool[t] = [])).push(f); }
    if (run) resumeRun(run);
    G.state = 'mission'; $('mapBtn').classList.add('hidden');
    AU.setMode('dungeon'); AU.setIntensity(0);
    showHUD(true);
    $('qT').textContent = (M.tutorial ? 'Tutorial' : M.id) + ' · ' + M.name; $('qD').textContent = 'Difficulty ' + DIFFS[diff].name + ' · Level ' + G.mlvl; $('qD').style.color = diff === 7 ? 'var(--r-hunter)' : 'var(--gold)';
    updateQuest();
    banner(M.tutorial ? M.name : M.id + '  ' + M.name, run ? `Continuing from checkpoint ${run.cp + 1}` : 'Difficulty ' + DIFFS[diff].name + ' · Level ' + G.mlvl);
    renderer.compile(scene, camera);
    fade(0);
  }, 650);
}
function updateQuest() {
  if (!G.mission) return;
  const total = level.spawns.length;
  const minis = enemies.filter(e => e.F.mini && !e.dead).length;
  $('qS').innerHTML = G.bossDead ? 'The way is open — step into the <b style="color:#c890ff">purple portal</b> (<kbd>F</kbd>).' : `${G.mission.boss ? `Find and slay <b>${FOES[G.mission.boss].name}</b>` : `${(G.orbs || 0) < 3 ? 'Collect the <b style="color:#c890ff">purple orbs</b>' : 'Bring the orbs to the <b style="color:#c890ff">broken portal</b>'} ${[0, 1, 2].map(i => `<span style="color:${i < (G.orbs || 0) ? '#c890ff' : '#4a3a5a'}">●</span>`).join('')} ${G.orbs || 0} / 3`}${huts.length ? `<br>Villagers freed ${G.saved || 0} / ${huts.length}` : ''}<br>Rooms cleared ${G.roomsCleared} / ${total} · Lives ${G.lives}`;
  const lv = $('lives'); lv.innerHTML = ''; for (let i = 0; i < 3; i++) { const h = document.createElement('i'); if (i >= G.lives) h.className = 'off'; lv.appendChild(h); }
}
function addShrine(p) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.85, 0.5, 8), level.wallMat); base.position.y = 0.25; g.add(base);
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.32, 1.1, 8), level.wallMat); col.position.y = 1.05; g.add(col);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), new THREE.MeshStandardMaterial({ color: 0x8ff0ff, emissive: 0x2ac8ff, emissiveIntensity: 2, roughness: 0.1 })); gem.position.y = 2.0; g.add(gem);
  g.position.copy(p); g.position.x += 2; g.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(g); props.push(g);
  level.colliders.push({ x: g.position.x, z: g.position.z, r: 0.8 });
  interactables.push({ kind: 'shrine', pos: g.position.clone(), r: 2.0, label: 'Shrine of Fortune', gem, used: 0 });
}

// ------------------------------------------------------------------ combat: the hunter ------------------------------------------------------------------
const tmpV = V3(), tmpV2 = V3();
function faceAim() { H.yaw = Math.atan2(G.aimGround.x - H.pos.x, G.aimGround.z - H.pos.z); }
const SWINGS = { fists: ['Punch_Jab', 'Punch_Cross'], light: ['Sword_Regular_A', 'Sword_Regular_B', 'Sword_Regular_C'], heavy: ['Sword_Attack', 'Sword_Regular_B'], thrust: ['Punch_Jab', 'Sword_Regular_C'] };
const HIT_AT = { Punch_Cross: 0.32, Sword_Regular_A: 0.32, Sword_Regular_B: 0.3, Sword_Regular_C: 0.36, Sword_Attack: 0.42, Punch_Jab: 0.3 };
function startSwing() {
  if (H.atk > 0 || H.roll > 0 || H.dead) return;
  const set = SWINGS[ST.style] || SWINGS.light;
  if (G.t - H.comboT > 0.9) H.combo = 0;
  const clip = set[H.combo % set.length]; H.combo++; H.comboT = G.t;
  const spd = ST.mSpd * (H.buffs.haste ? 1.3 : 1);
  const dur = 1 / spd;                                  // one swing, start to recovered
  const clipDur = PROTO.clips[clip].duration;
  const ovSpeed = clipDur * 0.85 / dur;                 // play most of the clip inside that time
  const hitTime = (HIT_AT[clip] || 0.35) * clipDur / ovSpeed;
  hero.overlay(clip, { speed: ovSpeed });
  if (G.tut) G.tut.swings++;
  H.atk = dur; H.atkDur = dur; H.atkHitAt = dur - hitTime; H.atkDone = false; H.atkClip = clip; H.swing = null;
  H.atkWin = Math.min(0.13, dur * 0.22);               // the blade is "live" this long, sweeping across its arc
  H.finisher = H.combo % 3 === 0 && ST.style !== 'fists';                       // every third swing in a combo is a finisher
  faceAim();
  AU.swing(ST.style === 'heavy' || H.finisher ? 1 : 0, 0.9 + Math.random() * 0.2);
}

// ------------------------------------------------------------------ hitboxes ------------------------------------------------------------------
// Every monster's hurtbox is one or two upright cylinders shaped like its body: a person is one cylinder round the
// torso; a spider is two — the head and thorax at its pivot, and the big abdomen trailing behind it.
const HB = [{ x: 0, z: 0, r: 0, y0: 0, y1: 0 }, { x: 0, z: 0, r: 0, y0: 0, y1: 0 }];
function hurtbox(e) {
  const F = e.F, y0 = e.pivot.position.y;
  if (F.spider) {
    const s = F.size || 1, fx_ = Math.sin(e.yaw), fz = Math.cos(e.yaw);
    Object.assign(HB[0], { x: e.pos.x + fx_ * 0.08 * s, z: e.pos.z + fz * 0.08 * s, r: 0.36 * s, y0, y1: y0 + 0.75 * s });
    Object.assign(HB[1], { x: e.pos.x - fx_ * 0.5 * s, z: e.pos.z - fz * 0.5 * s, r: 0.44 * s, y0, y1: y0 + 0.85 * s });
    HB.n = 2;
  } else { Object.assign(HB[0], { x: e.pos.x, z: e.pos.z, r: e.r, y0, y1: y0 + 1.85 * (F.scale || 1) }); HB.n = 1; }
  return HB;
}
// can it be hit at all? (a corpse can't; a monster still clawing out of the floor can once it's half out)
const hittable = e => !e.dead && (e.state !== 'rise' || e.t > 0.5);
// does a swing from (o) facing (yaw), reaching (reach) and covering relative angles a0..a1, touch circle (c)?
function swingTouches(o, yaw, reach, a0, a1, c) {
  const dx = c.x - o.x, dz = c.z - o.z, d = Math.hypot(dx, dz);
  if (d - c.r > reach) return false;
  if (d < c.r + 0.05) return true;                                   // standing inside it
  const rel = angDiff(yaw, Math.atan2(dx, dz)), w = Math.asin(Math.min(1, c.r / d));
  return rel + w >= a0 && rel - w <= a1;
}
// a moving point (a → b, radius pr) against a circle: closest approach on the segment
function segTouches(ax, az, bx, bz, cx, cz, r) {
  const vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz;
  const t = L2 > 0 ? clamp(((cx - ax) * vx + (cz - az) * vz) / L2, 0, 1) : 0;
  return Math.hypot(ax + vx * t - cx, az + vz * t - cz) < r;
}
// is the hunter inside a monster's strike? (reach from the monster's centre to the hunter's body, half-angle in radians)
function heroInStrike(e, reach, half) {
  const hr = H.r * H.scale, dx = H.pos.x - e.pos.x, dz = H.pos.z - e.pos.z, d = Math.hypot(dx, dz);
  if (d - hr > reach) return false;
  if (d < hr + e.r * 0.6) return true;
  return Math.abs(angDiff(e.yaw, Math.atan2(dx, dz))) <= half + Math.asin(Math.min(1, hr / d));
}

// the blade's live window: it sweeps from one side of its arc to the other, and each monster can be cut once per swing
function swingTick() {
  const m = eq('melee'), reach = ST.reach * (H.buffs.giant ? 1.5 : 1) * H.scale, arc = Math.min(THREE.MathUtils.degToRad(ST.arc), Math.PI * 2);
  const live = H.atkHitAt + H.atkWin / 2;
  if (!H.swing) {
    const side = H.combo % 2 ? 1 : -1;
    H.swing = { hit: new Set(), hits: 0, side, crit: H.counter > 0 || Math.random() < perk(m, 'crit') };
    const col = H.counter > 0 ? 0xffd060 : m && m.rarity >= R.legendary ? RARITIES[m.rarity].hex : 0xe8eeff;
    fx.slash(H.pos, H.yaw, Math.min(arc, Math.PI * 1.9), reach, col, 1.0 * H.scale, side * 0.25);
    if (H.finisher && !ST.slam) fx.slash(H.pos, H.yaw, Math.min(arc, Math.PI * 1.9) * 0.9, reach * 0.8, col, 1.25 * H.scale, -side * 0.3);
    if (ST.slam) { fx.shock(H.pos, 0xd8c8a8, reach * 1.3); fx.dust(H.pos, 24, [0.35, 0.3, 0.25], 1.2); G.shake = Math.max(G.shake, 0.35); AU.slam(H.pos); }
  }
  const S = H.swing;
  // how far across the arc the blade has travelled (a spear thrust and a hammer slam land all at once)
  const prog = ST.style === 'thrust' || ST.slam ? 1 : clamp((live - H.atk) / H.atkWin, 0, 1);
  const a0 = S.side > 0 ? -arc / 2 : arc / 2 - arc * prog, a1 = S.side > 0 ? -arc / 2 + arc * prog : arc / 2;
  for (const e of enemies) {
    if (!hittable(e) || S.hit.has(e)) continue;
    const hb = hurtbox(e); let touch = false;
    // the blade is drawn sweeping in front, but it catches anything in reach on every side — no need to turn
    for (let k = 0; k < hb.n && !touch; k++) touch = swingTouches(H.pos, H.yaw, reach, -Math.PI, Math.PI, hb[k]);
    if (!touch) continue;
    S.hit.add(e); S.hits++;
    const dx = e.pos.x - H.pos.x, dz = e.pos.z - H.pos.z;
    let dmg = ST.mDmg * (S.crit ? 3 : 1) * (H.finisher ? 1.5 : 1);
    // a cut from behind: the monster faces away from the hunter
    const behind = Math.abs(angDiff(e.yaw, Math.atan2(-dx, -dz))) > 2.2 && e.state !== 'rise';
    if (behind) { dmg *= e.F.boss ? 1.25 : 1.75; num(e.pos.clone().setY(2.5 * (e.F.scale || 1)), 'BACKSTAB', 'crit', '#ffb040'); }
    if (ST.style === 'fists') dmg = 1 / dmgMult(e);   // bare hands always do exactly 1
    hitEnemy(e, dmg, { crit: S.crit || behind, src: 'melee', item: m, dir: tmpV.set(dx, 0, dz).normalize().clone(), knock: 2.5 + perk(m, 'knock') * 6 + (ST.style === 'heavy' ? 2 : 0) + (H.finisher ? 3 : 0) });
    if (S.hits === 1) { G.hitStop = ST.style === 'heavy' || H.finisher ? 0.075 : 0.045; G.shake = Math.max(G.shake, ST.style === 'heavy' || H.finisher ? 0.25 : 0.12); }
  }
  if (prog >= 1) {
    H.atkDone = true;
    // breakables and the training dummy (whole arc)
    hitBreakables(H.pos, H.yaw, reach, Math.PI * 2);
    for (const d of G.dummies || []) { const c = { x: d.pos.x, z: d.pos.z, r: d.target ? 0.4 : 0.35 }; if (swingTouches(H.pos, H.yaw, reach, -Math.PI, Math.PI, c)) { hitDummy(d, ST.style === 'fists' ? 1 : ST.mDmg * (S.crit ? 3 : 1) * dmgMult(null) * (H.finisher ? 1.5 : 1), S.crit); S.hits++; } }
    for (const b of G.boxes || []) if (!b.dead && swingTouches(H.pos, H.yaw, reach, -Math.PI, Math.PI, b)) smashBox(b);
    if (S.hits && H.counter > 0) H.counter = 0;   // a counter-attack is spent on the swing that lands
  }
}
function hitDummy(d, dmg, crit, p = null) {
  if (d.armored) dmg *= 0.5;
  d.wob = 1; num(d.pos.clone().setY(d.target ? 2.2 : 2.1), Math.round(dmg), crit ? 'crit' : '');
  AU.hit(d.pos, { crit, armor: !!d.armored, undead: false });
  if (d.armored) fx.sparks(d.pos.clone().setY(1.4), 10); else fx.dust((p || d.pos).clone().setY(1.3), 6, [0.7, 0.6, 0.35], 0.4);
  trainHit(dmg);
}
function hitBreakables(p, dir, reach, arc) {
  for (const b of level.breakables) {
    if (b.dead) continue;
    const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz);
    if (d - b.r > reach) continue;
    if (arc < Math.PI * 1.9 && d > b.r && Math.abs(angDiff(dir, Math.atan2(dx, dz))) > arc / 2 + Math.asin(Math.min(1, b.r / d))) continue;
    breakIt(b);
  }
}
function breakIt(b) {
  b.dead = true;
  const M = new THREE.Matrix4().makeScale(0, 0, 0); b.im.setMatrixAt(b.idx, M); b.im.instanceMatrix.needsUpdate = true;
  const p = new THREE.Vector3(b.x, 0.4, b.z);
  fx.debris(p, b.im.material, b.kind === 'urn' ? 12 : 9, 3); fx.dust(p, 10, [0.4, 0.35, 0.3], 0.6);
  b.kind === 'urn' ? AU.breakPot(p) : AU.breakWood(p);
  if (b.kind === 'powder') { powderBlast(p); return; }
  // what's inside
  const r = Math.random();
  if (r < 0.45) dropDiamonds(p, 1 + Math.floor(Math.random() * 3));
  else if (r < 0.62) dropThing('arrows', p);
  else if (r < 0.7) dropThing('food', p);
  else if (r < 0.74) dropThing('power', p);
  else if (r < 0.75) dropEmeralds(p, 1);
}
function dmgMult(e) {
  let k = 1;
  if (H.buffs.strength) k *= 2;
  if (H.buffs.giant) k *= 1.5;
  if (e && e.mark) k *= 1.5;
  return k;
}
function hitEnemy(e, dmg, { crit = false, src = 'melee', item = null, dir = null, knock = 2, noPerks = false, color = null } = {}) {
  if (e.dead) return;
  // a raised shield stops cuts and arrows from the front — unless a heavy weapon smashes the guard open
  if (e.F.shield && dir && (src === 'melee' || src === 'arrow') && e.state !== 'attack' && e.stun <= 0 && e.state !== 'rise' && Math.abs(angDiff(e.yaw, Math.atan2(-dir.x, -dir.z))) < 1.15) {
    const sp = e.pos.clone().addScaledVector(dir, -e.r * 0.9).setY(1.2 * (e.F.scale || 1));
    if (src === 'melee' && (ST.style === 'heavy' || H.finisher)) {
      e.stun = 1.6; e.guardT = 1.6; e.kv.addScaledVector(dir, 4);
      fx.sparks(sp, 30, 0xffe0a0, 6); AU.clang(); AU.hit(e.pos, { armor: true, heavy: 1 });
      num(e.pos.clone().setY(2.5), 'GUARD BROKEN', 'crit', '#ffd060');
      if (e.body) e.body.play('Hit_Knockback', { speed: 1.2 });
      dmg *= 0.5;
    } else {
      fx.sparks(sp, 16, 0xffe0a0, 4); AU.clang();
      num(e.pos.clone().setY(2.3), 'BLOCKED', '', '#c8d0dc');
      if (src === 'melee') { G.hitStop = 0.06; H.vel.addScaledVector(dir, -4); }
      return 'blocked';
    }
  }
  e.lastDir = dir ? dir.clone() : null; e.lastKnock = knock;
  let d = dmg * dmgMult(e);
  if (item && e.F.undead) d *= 1 + perk(item, 'smite');
  // emerald infusions
  const inf = item && item.inf && !noPerks ? item.inf : null, L = inf ? inf.lvl : 0;
  if (inf && inf.id === 'holy' && e.F.undead) d *= 1 + [0, 0.4, 0.7, 1][L];
  if (inf && inf.id === 'shadow' && Math.random() < [0, 0.1, 0.15, 0.2][L]) { d *= 3; crit = true; fx.burst(e.pos.clone().setY(1.2), 0x9a4aff, 30, 3); fx.smoke(e.pos, 6, [0.08, 0.02, 0.12], 1); num(e.pos.clone().setY(2.6 * (e.F.scale || 1)), 'SHADOW STRIKE', 'crit', '#c890ff'); AU.magic('spirit'); }
  if (G.god) d *= 50;
  e.hp -= d; e.flash = 1;
  if (item && perk(item, 'mark')) e.mark = true;
  if (dir && !e.F.boss) { e.kv.addScaledVector(dir, knock * (e.F.scale ? 1 / e.F.scale : 1)); }
  else if (dir && e.F.boss) e.kv.addScaledVector(dir, knock * 0.08);
  if (!noPerks && item) {
    const fire = perk(item, 'fire'); if (fire) { e.burn = 3; e.burnDps = Math.max(e.burnDps, d * fire); }
    const fr = perk(item, 'freeze'); if (fr) { e.slow = Math.max(e.slow, 2); e.slowK = fr; }
    const ch = perk(item, 'chain'); if (ch && Math.random() < ch) chainLightning(e, d * 0.5, 3);
  }
  if (ST.stun && src === 'melee' && !e.F.boss && Math.random() < 0.3) e.stun = Math.max(e.stun, 0.8);
  if (inf) {
    const hp = e.pos.clone().setY(1.1 * (e.F.scale || 1));
    if (inf.id === 'fire') { e.burn = 3; e.burnDps = Math.max(e.burnDps, d * [0, 0.25, 0.4, 0.6][L] / 3); fx.fire(hp, 3, 1); }
    if (inf.id === 'frost') { e.slow = Math.max(e.slow, 2); e.slowK = Math.max(e.slowK || 0, [0, 0.3, 0.45, 0.6][L]); fx.frost(e.pos, 14, 0.8); }
    if (inf.id === 'storm' && Math.random() < [0, 0.22, 0.32, 0.45][L]) chainLightning(e, d * 0.5, 3);
    if (inf.id === 'venom') { e.poison = 4; e.poisonDps = Math.min((e.poisonDps || 0) + d * [0, 0.35, 0.55, 0.8][L] / 4, d * 1.5); fx.ichor(hp, dir || tmpV.set(0, 0, 1), 6, [0.25, 0.7, 0.1]); }
    if (inf.id === 'holy') { healHero(d * [0, 0.02, 0.03, 0.04][L], false); fx.sparkle(hp, 0xffe680, 8, 0.4, 0.8, 0.5); }
  }
  if (H.buffs.vampire) healHero(d * 0.2, false);
  num(e.pos.clone().setY((e.F.scale || 1) * 1.9 + (e.F.size ? e.F.size * 0.4 - 1.2 : 0)), Math.round(d), crit ? 'crit' : '', color);
  AU.hit(e.pos, { crit, heavy: ST.style === 'heavy' ? 1 : 0, armor: !!e.F.kit, undead: !!e.F.undead });
  const hp = e.pos.clone().setY(1.2 * (e.F.scale || 1));
  if (e.F.spider) fx.ichor(hp, dir || tmpV.set(0, 0, 1), 10, [0.18, 0.22, 0.06]);
  else if (e.F.kit) fx.sparks(hp, 10);
  else fx.ichor(hp, dir || tmpV.set(0, 0, 1), 10, e.F.undead ? undefined : [0.16, 0.03, 0.03]);
  if (!e.F.kit && src !== 'magic' && Math.random() < 0.55) splat(e, dir, 0.35 + Math.random() * 0.35);
  if (e.state === 'rise') { e.state = 'chase'; e.pivot.position.y = 0; }
  if (e.hp <= 0) killEnemy(e, item);
  else if (!e.F.boss && e.body && Math.random() < 0.5 && e.state !== 'attack') { e.body.play(Math.random() < 0.5 ? 'Hit_Chest' : 'Hit_Head', { speed: 1.4 }); e.stagger = 0.3; }
}
function chainLightning(from, dmg, n) {
  let src = from; const hit = new Set([from]);
  for (let k = 0; k < n; k++) {
    let best = null, bd = 7;
    for (const e of enemies) { if (e.dead || hit.has(e)) continue; const d = e.pos.distanceTo(src.pos); if (d < bd) { bd = d; best = e; } }
    if (!best) break;
    fx.bolt(src.pos.clone().setY(1.2), best.pos.clone().setY(1.2)); hit.add(best);
    hitEnemy(best, dmg, { src: 'magic', noPerks: true, color: '#9fd8ff' }); src = best;
  }
  AU.lightning(from.pos);
}
function killEnemy(e, item) {
  e.dead = true; e.deadT = 0; e.state = 'dead';
  G.kills++; save.stats.kills++;
  if (e.body) { e.body.overlayOff(); e.body.play('Death_D', { hold: true, speed: e.F.boss ? 0.7 : 1.1 }); }
  // the body is thrown the way the killing blow pushed it, and turns to fall backwards along that line
  if (e.lastDir && !e.F.boss) { e.kv.copy(e.lastDir).multiplyScalar(3 + Math.min(8, e.lastKnock || 2) * 0.6); e.fallYaw = Math.atan2(-e.lastDir.x, -e.lastDir.z); }
  splat(e, e.lastDir, (e.F.size || e.F.scale || 1) * (e.F.kit ? 0.6 : 1.1), true);
  if (e.practice) { AU.enemyDie(e.pos, 'zombie'); G.kills--; save.stats.kills--; return; }
  AU.enemyDie(e.pos, e.F.spider ? 'spider' : e.F.kit === 'brute' ? 'brute' : 'zombie');
  // perks on kill
  const m = eq('melee'), b = eq('bow');
  const leech = perk(item, 'leech'); if (leech) healHero(H.maxHp * leech);
  const boom = perk(item, 'boom'); if (boom) explodeAt(e.pos, e.maxHp * boom, 3, 0xff8a30);
  if (item && perk(item, 'mark')) { H.markKills++; if (H.markKills % 10 === 0) { dropDiamonds(e.pos, 12); banner("Hunter's Mark", 'Diamond rain'); } }
  // rewards
  gainXP(e.F.xp * (1 + (G.mlvl - 1) * 0.08) * (e.elite ? 3 : 1));
  const [d0, d1] = e.F.dia; dropDiamonds(e.pos, Math.round((d0 + Math.random() * (d1 - d0 + 1)) * (e.elite ? 3 : 1) * (1 + ST.finder) * (H.buffs.magnet ? 2 : 1)));
  if (Math.random() < 0.22) dropThing('arrows', e.pos);
  if (Math.random() < 0.08) dropThing('food', e.pos);
  if (Math.random() < (e.elite ? 0.6 : 0.045)) dropThing('power', e.pos);
  if (!e.F.boss && Math.random() < (e.elite ? 0.6 : 0.075)) dropGear(e.pos, e.elite ? 2 : 0);
  if (!e.F.boss) dropEmeralds(e.pos, e.elite ? 1 + (Math.random() < 0.5 ? 1 : 0) : Math.random() < 0.015 ? 1 : 0);
  if (e.F.boss && !e.F.mini) bossDefeated(e);
  if (e.F.mini) { later(() => dropGear(e.pos, 3, true), 300); dropEmeralds(e.pos, 1 + Math.floor(Math.random() * 2)); banner(e.F.name, 'Mini-boss slain'); }
  if (e.room) checkRoom(e.room);
}
function checkRoom(rm) {
  const sp = level.spawns.find(s => s.room === rm);
  if (!sp || sp.cleared) return;
  if (enemies.some(e => e.room === rm && !e.dead)) return;
  if (sp.pending > 0) return;
  sp.cleared = true; G.roomsCleared++;
  G.checkpoint = level.roomCenter(rm);
  updateQuest();
  if (rm.kind !== 'boss') { AU.setIntensity(0); }
}
function bossDefeated(e) {
  G.bossDead = true; save.stats.bosses++;
  $('boss').classList.add('hidden');
  AU.victory(); AU.setMode('dungeon'); AU.setIntensity(0);
  banner('Victory', FOES[e.type].name + ' has fallen');
  G.shake = 0.8; flash(e.pos, 0xffd080, 80, 1.2, 25);
  // boss loot: three items, higher rarity floor; the Hunter's Spire on HUNTER difficulty favours HUNTER gear
  const n = 3 + (G.diff >= 3 ? 1 : 0) + (e.F.giant ? 2 : 0);
  for (let i = 0; i < n; i++) later(() => dropGear(e.pos, i === 0 ? 3 : 2, true), 300 + i * 250);
  dropDiamonds(e.pos, Math.round((e.F.dia[0] + Math.random() * (e.F.dia[1] - e.F.dia[0])) * (1 + G.diff * 0.5)));
  dropEmeralds(e.pos, (3 + G.diff + Math.floor(Math.random() * 3)) * (e.F.giant ? 3 : 1));
  // remove all remaining minions
  for (const o of enemies) if (!o.dead && o !== e) { o.hp = 0; killEnemy(o, null); }
  // the exit portal
  later(() => spawnPortal(level.roomCenter(level.rooms.find(r => r.kind === 'boss'))), 1500);
  levelBeaten();
}
// ------------------------------------------------------------------ the purple orbs: collect three to open the portal (normal levels) ------------------------------------------------------------------
const orbs = [];
const orbGeo = new THREE.SphereGeometry(0.32, 32, 20), orbShell = new THREE.SphereGeometry(0.42, 32, 20);
const orbMat = new THREE.MeshStandardMaterial({ color: 0x6a1aaa, emissive: 0xa040ff, emissiveIntensity: 2.2, roughness: 0.15, metalness: 0.1 });
const orbShellMat = new THREE.MeshPhysicalMaterial({ color: 0xd8b0ff, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0, clearcoat: 1, depthWrite: false });
function freeSpot(rm, clear = 1.2) {
  for (let t = 0; t < 40; t++) {
    const q = new THREE.Vector3((rm.x + 1 + LR() * (rm.w - 2)) * TILE, 0, (rm.z + 1 + LR() * (rm.h - 2)) * TILE);
    if (level.open(q.x, q.z) && [[1, 0], [-1, 0], [0, 1], [0, -1], [0.75, 0.75], [-0.75, 0.75], [0.75, -0.75], [-0.75, -0.75]].every(([a, b]) => level.open(q.x + a * clear, q.z + b * clear)) && !level.colliders.some(c => Math.hypot(c.x - q.x, c.z - q.z) < c.r + clear) && !level.breakables.some(b => Math.hypot(b.x - q.x, b.z - q.z) < clear + 0.4) && !traps.some(T => Math.abs(T.x - q.x) < 1.2 + clear && Math.abs(T.z - q.z) < 1.2 + clear) && !orbs.some(o => o.pos.distanceTo(q) < 3) && !huts.some(h => h.pos.distanceTo(q) < 4)) return q;
  }
  return null;
}
function placeOrbs() {
  for (const o of orbs) scene.remove(o.g); orbs.length = 0; G.orbs = 0; G.placed = 0;
  for (const h of huts) { scene.remove(h.g); if (h.man) scene.remove(h.man.pivot); } huts.length = 0; G.saved = 0;
  const sc = level.roomCenter(level.rooms[0]);
  const cands = level.rooms.filter(r => r.kind !== 'start').map(r => ({ r, d: level.roomCenter(r).distanceTo(sc) })).sort((a, b) => a.d - b.d);
  if (!G.mission.boss) {
    // the broken portal waits in the far room; the three orbs are spread along the way there
    const far = level.rooms.find(r => r.kind === 'boss') || cands[cands.length - 1].r;
    G.frame = makePortalFrame(level.roomCenter(far));
    const rest = cands.filter(c => c.r !== far);
    const picks = [...new Set([Math.floor(rest.length * 0.2), Math.floor(rest.length * 0.5), Math.floor(rest.length * 0.85)])].map(i => rest[i]).filter(Boolean);
    for (let k = 0; picks.length < 3 && k < rest.length; k++) if (!picks.includes(rest[k])) picks.push(rest[k]);
    for (const { r: rm } of picks.slice(0, 3)) {
      const p = freeSpot(rm, 0.6) || level.roomCenter(rm);
      const g = new THREE.Group(); g.position.set(p.x, 1.3, p.z);
      const core = new THREE.Mesh(orbGeo, orbMat); g.add(core);
      g.add(new THREE.Mesh(orbShell, orbShellMat));
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xa050ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.75 })); halo.scale.set(3, 3, 1); g.add(halo);
      const pool = new THREE.Mesh(new THREE.CircleGeometry(1.4, 32), new THREE.MeshBasicMaterial({ map: glowTex, color: 0x8a30ff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.5 })); pool.rotation.x = -Math.PI / 2; pool.position.y = -1.27; g.add(pool);
      scene.add(g);
      orbs.push({ g, core, halo, pool, pos: new THREE.Vector3(p.x, 0, p.z), ph: LR() * 6, got: false, placed: false });
    }
  }
  // trapped villagers: locked in huts in a few rooms
  const hutRooms = G.mission.tutorial ? cands.filter(c => c.r.kind === 'room').slice(0, 1).map(c => c.r) : cands.filter(c => c.r.kind === 'room' || c.r.kind === 'treasure').map(c => c.r).sort(() => LR() - 0.5).slice(0, 2 + Math.floor(LR() * 2) + (G.mission.map > 0 ? 1 : 0));
  for (const rm of hutRooms) { const p = freeSpot(rm, 1.6); if (p) makeHut(p); }
}
// the portal before it's whole: a cracked ring of stone and iron with three empty sockets, dead and dark
const SOCKETS = [Math.PI / 2, Math.PI / 2 + 2.094, Math.PI / 2 + 4.189];
function makePortalFrame(p) {
  const g = new THREE.Group();
  const stone = level.wallMat;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.16, 12, 56), new THREE.MeshStandardMaterial({ color: 0x24202a, metalness: 0.7, roughness: 0.55 })); ring.position.y = 1.55; g.add(ring);
  for (const a of [-0.6, 0.6]) { const pil = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.2, 0.5), stone); pil.position.set(Math.sin(a) * 1.5, 0.6, 0); g.add(pil); }
  const sockets = SOCKETS.map(a => { const s = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), new THREE.MeshStandardMaterial({ color: 0x0a0810, roughness: 0.4, metalness: 0.5 })); s.position.set(Math.cos(a) * 1.35, 1.55 + Math.sin(a) * 1.35, 0.05); g.add(s); return s; });
  const cracks = new THREE.Mesh(new THREE.CircleGeometry(1.2, 40), new THREE.MeshBasicMaterial({ color: 0x1a0a2a, transparent: true, opacity: 0.5, depthWrite: false })); cracks.position.y = 1.55; g.add(cracks);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.position.copy(p); g.rotation.y = 0; scene.add(g); props.push(g);
  level.colliders.push({ x: p.x + 1.5, z: p.z, r: 0.35 }, { x: p.x - 1.5, z: p.z, r: 0.35 });
  const it = { kind: 'frame', pos: p.clone(), r: 2.6, label: 'Broken portal — needs 3 orbs', obj: g, sockets };
  interactables.push(it);
  return it;
}
// a wooden hut with a barred front: a villager trapped inside, calling for help
const huts = [];
function makeHut(p) {
  const g = new THREE.Group(); g.position.copy(p); g.rotation.y = (LR() - 0.5) * 0.7;   // barred front toward the camera, so you can see who is inside
  const wood = level.inst && level.inst.crate ? level.inst.crate.material : new THREE.MeshStandardMaterial({ color: 0x5a3a20, roughness: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a1c10, roughness: 0.9 }), iron = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, metalness: 0.85, roughness: 0.5 });
  const W = 2.2, D = 2.0, Hh = 2.0;
  for (const [x, z, w, d] of [[0, -D / 2, W, 0.12], [-W / 2, 0, 0.12, D], [W / 2, 0, 0.12, D]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, Hh, d), wood); m.position.set(x, Hh / 2, z); g.add(m); }
  for (const x of [-W / 2, W / 2]) for (const z of [-D / 2, D / 2]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, Hh + 0.1, 0.18), dark); post.position.set(x, (Hh + 0.1) / 2, z); g.add(post); }
  // a slanted plank roof over the back half only, so you can see in from above
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 0.3, 0.1, D * 0.62), wood); roof.position.set(0, Hh + 0.25, -D * 0.2); roof.rotation.x = -0.35; g.add(roof);
  const lantern = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffb060, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7 })); lantern.scale.set(1.8, 1.8, 1); lantern.position.set(-W / 2 + 0.35, 1.6, -D / 2 + 0.3); g.add(lantern);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd090 })); flame.position.copy(lantern.position); g.add(flame);
  const straw = new THREE.Mesh(new THREE.CircleGeometry(0.8, 16), new THREE.MeshStandardMaterial({ color: 0x8a7a40, roughness: 1 })); straw.rotation.x = -Math.PI / 2; straw.position.set(0.3, 0.02, -0.2); g.add(straw);
  const bars = new THREE.Group();
  for (let i = 0; i < 7; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, Hh - 0.1, 6), iron); b.position.set(-W / 2 + 0.25 + i * (W - 0.5) / 6, Hh / 2, D / 2); bars.add(b); }
  for (const y of [0.25, Hh - 0.25]) { const r = new THREE.Mesh(new THREE.BoxGeometry(W - 0.2, 0.06, 0.06), iron); r.position.set(0, y, D / 2); bars.add(r); }
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.08), new THREE.MeshStandardMaterial({ color: 0x8a6a2a, metalness: 0.9, roughness: 0.35 })); lock.position.set(0, 1.0, D / 2 + 0.06); bars.add(lock);
  g.add(bars);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(g); props.push(g);
  // the villager: plain clothes in earthy colours
  const tops = [[0x2a1e14, 0x8a6a48], [0x1a2a1a, 0x5a7a4a], [0x2a1a1a, 0x8a4a3a], [0x1a1a2a, 0x4a5a7a], [0x2a2414, 0x9a8a5a]];
  const man = new Body({ top: tops[Math.floor(LR() * tops.length)], bottom: [0x1a140e, 0x4a3a2a], shoes: [0x100c08, 0x2a2016], hat: LR() < 0.5 ? [0x2a1a10, 0x6a5030] : null, beard: LR() < 0.5 });
  const fwd = new THREE.Vector3(Math.sin(g.rotation.y), 0, Math.cos(g.rotation.y));
  man.pivot.position.copy(p).addScaledVector(fwd, 0.35); man.pivot.rotation.y = g.rotation.y; scene.add(man.pivot);
  // the hut is solid: three colliders along it
  const side = new THREE.Vector3(fwd.z, 0, -fwd.x);
  for (const k of [-0.7, 0, 0.7]) level.colliders.push({ x: p.x + side.x * k, z: p.z + side.z * k, r: 0.85 });
  const h = { g, bars, man, pos: p.clone(), fwd, freed: false, t: 0, callT: 1 + LR() * 3 };
  huts.push(h);
  interactables.push({ kind: 'hut', pos: p.clone().addScaledVector(fwd, 1.4), r: 2.2, label: 'Break the lock — free the villager', hut: h });
}
function freeHut(it) {
  const h = it.hut; if (h.freed) return;
  h.freed = true; it.done = true; h.t = 0; G.saved = (G.saved || 0) + 1; save.stats.saved = (save.stats.saved || 0) + 1;
  hero.overlay('Sword_Regular_B', { speed: 1.4 }); AU.clang();
  later(() => {
    // the bars burst outward
    h.g.remove(h.bars); const wp = h.pos.clone().addScaledVector(h.fwd, 1.0).setY(1);
    fx.sparks(wp, 26, 0xffd080, 5); fx.debris(wp, h.bars.children[0].material, 8, 4); AU.breakWood(wp);
    h.man.play('Yes', { speed: 1 });
    toast('Villager freed!', '#ffd860', `${G.saved} saved this level`);
    // a rescued villager pays in diamonds
    const n = 10 + Math.floor(Math.random() * 8) + Math.round(G.mlvl * 0.8);
    later(() => { dropDiamonds(h.pos.clone().addScaledVector(h.fwd, 1.6), n); if (Math.random() < 0.3) dropEmeralds(h.pos.clone().addScaledVector(h.fwd, 1.6), 1); num(h.pos.clone().setY(2.6), 'Thank you, hunter!', 'heal', '#ffe8a0'); AU.diamond(5); }, 600);
    updateQuest();
  }, 250);
}
function stepHuts(dt) {
  for (const h of huts) {
    h.man.update(dt);
    if (!h.freed) {
      h.callT -= dt;
      if (h.callT <= 0 && h.pos.distanceTo(H.pos) < 16) { h.callT = 3 + Math.random() * 3; num(h.pos.clone().setY(2.9), 'Help!', '', '#ffe8a0'); h.man.overlay('Interact', { speed: 1 }); }
      continue;
    }
    h.t += dt;
    if (h.t > 0.9 && h.t < 2.6) { h.man.pivot.position.addScaledVector(h.fwd, dt * 1.3); h.man.setSpeed(1.3); } else h.man.setSpeed(0);
    if (h.t > 3.2 && h.man.pivot.visible) {   // home safe: a column of light carries them back to the Hall
      if (!h.lit) { h.lit = true; fx.sparkle(h.man.pivot.position.clone().setY(0.5), 0xffe8a0, 60, 0.5, 2.5, 1.2); AU.portal(); }
      const k = Math.max(0, 1 - (h.t - 3.2) / 0.8); h.man.pivot.scale.set(k, 1 + (1 - k) * 0.5, k);
      if (k <= 0) h.man.pivot.visible = false;
    }
  }
}
function stepOrbs(dt) {
  let i = 0;
  for (const o of orbs) {
    if (o.placed) continue;
    if (o.flying) {   // flying from the hunter into its socket
      o.ft += dt; const k = Math.min(1, o.ft / 0.7), e = k * k * (3 - 2 * k);
      const to = o.socket.getWorldPosition(tmpV2);
      o.g.position.lerpVectors(o.from, to, e); o.g.position.y += Math.sin(k * Math.PI) * 1.2;
      if (Math.random() < dt * 60) fx.glow.emit(o.g.position.x, o.g.position.y, o.g.position.z, rnd(0.3), rnd(0.3), rnd(0.3), 0.5, 0.06, 0.01, 0.75, 0.35, 1, 1, 0, 1);
      if (k >= 1) { o.placed = true; o.socket.material = orbMat; o.socket.scale.setScalar(1.4); scene.remove(o.g); fx.burst(to.clone(), 0xb070ff, 30, 2.5); AU.orb(++G.placed); flash(to, 0xa040ff, 40, 0.4); if (G.placed >= 3) later(() => assemblePortal(), 500); }
      continue;
    }
    if (o.got) {   // carried: the orbs circle the hunter's shoulders
      const a = G.t * 2.2 + i * 2.094; i++;
      o.g.position.set(H.pos.x + Math.cos(a) * 0.75, 2.0 * H.scale + Math.sin(G.t * 3 + i) * 0.1, H.pos.z + Math.sin(a) * 0.75);
      continue;
    }
    o.g.position.y = 1.3 + Math.sin(G.t * 2 + o.ph) * 0.15; o.core.rotation.y += dt * 2;
    o.halo.material.opacity = 0.6 + Math.sin(G.t * 4 + o.ph) * 0.2;
    if (Math.random() < dt * 25) { const a = Math.random() * 6.28, r = 0.6 + Math.random() * 0.4; fx.glow.emit(o.pos.x + Math.cos(a) * r, o.g.position.y + (Math.random() - 0.5) * 0.8, o.pos.z + Math.sin(a) * r, -Math.cos(a) * 0.5, 0.3, -Math.sin(a) * 0.5, 0.9, 0.05, 0.01, 0.75, 0.35, 1, 1, 0, 1); }
    if (!H.dead && Math.hypot(H.pos.x - o.pos.x, H.pos.z - o.pos.z) < 1.0 + H.r) {
      o.got = true; G.orbs++;
      o.g.scale.setScalar(0.42); o.g.remove(o.pool); o.halo.scale.set(1.6, 1.6, 1);
      fx.burst(o.g.position.clone(), 0xb070ff, 60, 4); fx.sparkle(H.pos.clone().setY(1), 0xc890ff, 30); flash(o.pos, 0xa040ff, 50, 0.6);
      AU.orb(G.orbs);
      toast(`Purple orb ${G.orbs} / 3`, '#c890ff', G.orbs < 3 ? 'Find the others' : 'Bring them to the broken portal!');
      if (G.frame) G.frame.label = G.orbs < 3 ? `Broken portal — needs 3 orbs (${G.orbs} / 3)` : 'Place the orbs — repair the portal';
      updateQuest();
    }
  }
}
// at the frame with all three: the orbs fly into the sockets, then the portal wakes
function placeOrbsInFrame(it) {
  if (G.orbs < 3) { AU.error(); toast(`The portal needs 3 orbs`, '#c890ff', `You have ${G.orbs}`); return; }
  it.done = true; it.label = '';
  orbs.forEach((o, k) => later(() => { o.flying = true; o.ft = 0; o.from = o.g.position.clone(); o.socket = it.sockets[k]; o.g.scale.setScalar(0.6); }, k * 380));
  hero.overlay('Spell_Simple_Shoot', { speed: 1 });
}
function assemblePortal() {
  const it = G.frame; if (!it) return;
  G.bossDead = true; AU.victory(); AU.setIntensity(0);
  banner('The portal is whole', 'Step through it');
  G.shake = Math.max(G.shake, 0.4); fx.shock(it.pos, 0xb070ff, 6); fx.burst(it.pos.clone().setY(1.5), 0xc890ff, 120, 6);
  scene.remove(it.obj); interactables.splice(interactables.indexOf(it), 1);
  spawnPortal(it.pos, true);
  levelBeaten();
}
// ------------------------------------------------------------------ tutorial ------------------------------------------------------------------
const TUT_STEPS = [
  { t: 'Move with <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd>', ok: T => T.moved > 5 },
  { t: 'Aim with the mouse and <b>left-click</b> to swing your sword — three times', ok: T => T.swings >= 3 },
  { t: 'Hold <b>right-click</b> to draw your bow, then let go to shoot', ok: T => T.shots >= 1 },
  { t: 'Press <kbd>Space</kbd> to jump. Jumping clears barrels, spike traps and ground slams', ok: T => (T.jumps || 0) >= 1 },
  { t: 'Press <kbd>Enter</kbd> to dodge-roll. Roll through a hit at the last moment for a <b>Perfect Dodge</b>', ok: T => T.rolls >= 1 },
  { t: 'Zombies! Kill them. Hits from behind do extra damage', go: T => { const f = new THREE.Vector3(Math.sin(H.yaw), 0, Math.cos(H.yaw)); T.foes = []; for (const s of [-1, 1]) { const p = H.pos.clone().addScaledVector(f, 5).add(new THREE.Vector3(f.z * s * 1.5, 0, -f.x * s * 1.5)); if (!level.open(p.x, p.z)) p.copy(H.pos).add(new THREE.Vector3(s * 3, 0, -3)); const e = spawnFoe('zombie', p, { rise: true }); e.hp = e.maxHp = 18; T.foes.push(e); } }, ok: T => T.foes && T.foes.every(e => e.dead) },
  { t: 'Press <kbd>E</kbd> to drink your health potion. It refills by itself', ok: T => T.potion },
  { t: 'Press <kbd>1</kbd> to blow your artifact, the Thunder Horn. Artifacts go on keys 1, 2 and 3', ok: T => T.art },
  { t: 'Find the <b style="color:#c890ff">purple orbs</b>. They are the purple dots on your minimap (top right). Walk into one to pick it up', ok: () => G.orbs >= 1 },
  { t: 'A villager is trapped in a hut (the yellow dot on the minimap). Go to it and press <kbd>F</kbd> to break the lock. Freed villagers pay you in <span class="dia">diamonds</span>', ok: () => G.saved >= 1 },
  { t: 'Collect the other two <b style="color:#c890ff">purple orbs</b>', ok: () => G.orbs >= 3 },
  { t: 'Bring all three orbs to the <b style="color:#c890ff">broken portal</b> in the last room and press <kbd>F</kbd> to repair it', ok: () => G.bossDead },
  { t: 'Step into the portal and press <kbd>F</kbd>', ok: () => false },
];
function startTutorial(on) {
  G.tut = on ? { i: 0, moved: 0, swings: 0, shots: 0, rolls: 0, potion: false, art: false, wait: 0.6 } : null;
  tutBox(on);
}
function tutBox(on) { $('tut').classList.toggle('hidden', !on); if (on) showTutStep(); }
function showTutStep() { const T = G.tut; $('tutN').textContent = `Tutorial · ${T.i + 1} / ${TUT_STEPS.length}`; $('tutT').innerHTML = TUT_STEPS[T.i].t; $('tut').classList.remove('pop'); void $('tut').offsetWidth; $('tut').classList.add('pop'); }
function stepTutorial(dt) {
  const T = G.tut; if (!T || G.state !== 'mission') return;
  if (T.wait > 0) { T.wait -= dt; if (T.wait <= 0 && TUT_STEPS[T.i].go) TUT_STEPS[T.i].go(T); return; }
  if (TUT_STEPS[T.i].ok(T) && T.i < TUT_STEPS.length - 1) { T.i++; T.wait = 0.9; AU.levelUp(); showTutStep(); }
}
function skipTutorial() { save.tutDone = true; persist(false); G.tut = null; tutBox(false); UI.closeAll(); resume(); fade(1); setTimeout(enterHall, 500); }
// level placement draws from its own seeded generator (not Math.random — three.js uses that for every object id),
// so a checkpoint can rebuild exactly the same level
let LR = Math.random;
// ------------------------------------------------------------------ checkpoints: touch a banner and the game remembers this spot ------------------------------------------------------------------
const checkpoints = [];
function placeCheckpoints() {
  for (const c of checkpoints) scene.remove(c.g); checkpoints.length = 0;
  const sc = level.roomCenter(level.rooms[0]);
  const path = level.rooms.filter(r => r.kind === 'room').map(r => ({ r, d: level.roomCenter(r).distanceTo(sc) })).sort((a, b) => a.d - b.d);
  const n = path.length >= 7 ? 3 : 2, used = new Set();
  for (let k = 1; k <= n; k++) {
    const pick = path[Math.min(path.length - 1, Math.floor(path.length * k / (n + 1)))]; if (!pick || used.has(pick.r)) continue; used.add(pick.r);
    const p = freeSpot(pick.r, 0.8) || level.roomCenter(pick.r);
    const g = new THREE.Group(); g.position.copy(p);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 0.32, 8), level.wallMat); base.position.y = 0.16; g.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 2.6, 8), new THREE.MeshStandardMaterial({ color: 0x2a2624, metalness: 0.8, roughness: 0.5 })); pole.position.y = 1.6; g.add(pole);
    const bannerMat = new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 0.95, side: THREE.DoubleSide });
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.1, 1, 6), bannerMat); cloth.position.set(0.38, 2.15, 0); g.add(cloth);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.1, 0.16, 10, 1, true), pole.material); bowl.position.y = 2.95; g.add(bowl);
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffa040, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 })); flame.scale.set(1.6, 2.0, 1); flame.position.y = 3.2; g.add(flame);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(g); props.push(g);
    level.colliders.push({ x: p.x, z: p.z, r: 0.45 });
    checkpoints.push({ g, cloth, bannerMat, flame, pos: p.clone(), on: false, i: checkpoints.length });
  }
}
function lightCheckpoint(c, quiet = false) {
  c.on = true; c.bannerMat.color.setHex(0x8a1a12); c.bannerMat.emissive = new THREE.Color(0x2a0402); c.flame.material.opacity = 0.9;
  level.torches.push({ p: c.pos.clone().setY(3.15), ph: Math.random() * 100, forge: true });
  G.checkpoint = c.pos.clone().add(new THREE.Vector3(0, 0, 1.2));
  if (!quiet) { AU.portal(); fx.burst(c.pos.clone().setY(3), 0xffb050, 40, 3); fx.sparkle(c.pos.clone().setY(1), 0xffd080, 30); toast(`Checkpoint ${c.i + 1} / ${checkpoints.length}`, '#ffd080', 'Game saved here'); }
}
function stepCheckpoints(dt) {
  for (const c of checkpoints) {
    c.cloth.rotation.y = Math.sin(G.t * 1.6 + c.i) * 0.15;
    if (c.on) { if (Math.random() < dt * 15) fx.fire(c.pos.clone().setY(3.05), 1, 0.7); continue; }
    if (!H.dead && Math.hypot(H.pos.x - c.pos.x, H.pos.z - c.pos.z) < 1.9) { lightCheckpoint(c); saveRun(c.i); }
  }
}
// what a checkpoint remembers: the level, its seed, which orbs you carry, who you freed, which rooms are clear
function saveRun(cp) {
  if (!G.mission || G.mission.tutorial) return;
  save.run = { mi: G.mi, diff: G.diff, seed: G.seed, cp, lives: G.lives, orbs: orbs.map((o, i) => o.got ? i : -1).filter(i => i >= 0), freed: huts.map((h, i) => h.freed ? i : -1).filter(i => i >= 0),
    cleared: level.spawns.map((sp, i) => sp.cleared ? i : -1).filter(i => i >= 0), arrows: H.arrows, t: Date.now() };
  persist();
}
function resumeRun(R) {
  G.lives = R.lives || 3; H.arrows = Math.max(H.arrows, R.arrows || 40);
  for (const i of R.cleared || []) { const sp = level.spawns[i]; if (sp) { sp.woke = true; sp.cleared = true; G.roomsCleared++; } }
  for (const i of R.orbs || []) { const o = orbs[i]; if (!o) continue; o.got = true; G.orbs++; o.g.scale.setScalar(0.42); o.g.remove(o.pool); o.halo.scale.set(1.6, 1.6, 1); }
  if (G.frame) G.frame.label = G.orbs < 3 ? `Broken portal — needs 3 orbs (${G.orbs} / 3)` : 'Place the orbs — repair the portal';
  for (const i of R.freed || []) { const h = huts[i]; if (!h) continue; h.freed = true; h.t = 99; h.g.remove(h.bars); h.man.pivot.visible = false; G.saved++; const it = interactables.find(x => x.hut === h); if (it) it.done = true; }
  for (const c of checkpoints) if (c.i <= R.cp) lightCheckpoint(c, true);
  H.pos.copy(G.checkpoint); G.snapCam = true;
}
export function runInfo() { const R = save.run; if (!R || !LEVELS[R.mi]) return null; const L = LEVELS[R.mi]; return { R, text: `${L.id} ${L.name} · checkpoint ${R.cp + 1} · difficulty ${DIFFS[R.diff].name}` }; }
// progress: the next level unlocks; beating a boss level on a difficulty unlocks the next difficulty; map 1's boss opens maps 2 and 3
function levelBeaten() {
  const M = G.mission; save.lv = save.lv || {}; save.run = null;
  if (M.tutorial) { save.tutDone = true; persist(); return; }
  const first = !save.lv[M.id];
  if (!save.lv[M.id] || save.lv[M.id] < G.diff + 1) save.lv[M.id] = G.diff + 1;
  if (M.boss && save.diffUnlocked < Math.min(7, G.diff + 1)) { save.diffUnlocked = Math.min(7, G.diff + 1); later(() => banner('New difficulty unlocked', 'Difficulty ' + DIFFS[save.diffUnlocked].name), 3500); }
  if (first && M.id === '1-8') later(() => banner('Two new maps unlocked', MAPS[1].name + ' · ' + MAPS[2].name), 6000);
  persist();
}
// the way out: a weird purple portal — a stone-and-iron ring round a swirling, warping hole in the air
const portalU = { uT: { value: 0 } };
const portalMat = new THREE.ShaderMaterial({
  uniforms: portalU, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float uT; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    void main(){
      vec2 d = vUv - 0.5; float r = length(d) * 2.0; if (r > 1.0) discard;
      float a = atan(d.y, d.x);
      float sw = a * 3.0 + r * 9.0 - uT * 3.5;                       // spiral arms that pull inwards
      float arms = 0.5 + 0.5 * sin(sw + n(vec2(a * 2.0, r * 4.0 - uT)) * 4.0);
      float cloud = n(vec2(a * 3.0 + uT * 0.7, r * 6.0 - uT * 2.0)) * 0.6 + n(d * 9.0 + uT * 0.4) * 0.4;
      vec3 deep = vec3(0.12, 0.0, 0.25), mid = vec3(0.55, 0.12, 0.95), hot = vec3(0.95, 0.6, 1.0);
      vec3 c = mix(deep, mid, arms * cloud);
      c = mix(c, hot, pow(arms * cloud, 3.0) * 1.4);
      c += hot * smoothstep(0.75, 1.0, r) * 0.9;                     // a bright rim
      c *= mix(0.25, 1.0, smoothstep(0.0, 0.5, r));                   // a dark eye in the middle
      gl_FragColor = vec4(c * 0.85, smoothstep(1.0, 0.92, r));
    }`,
});
function spawnPortal(p, orbsIn = false) {
  const g = new THREE.Group();
  if (orbsIn) for (const a of SOCKETS) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), orbMat); s.position.set(Math.cos(a) * 1.35, 1.55 + Math.sin(a) * 1.35, 0.08); g.add(s); }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.14, 14, 56), new THREE.MeshStandardMaterial({ color: 0x1a1020, emissive: 0x9a3aff, emissiveIntensity: 1.6, metalness: 0.85, roughness: 0.35 })); ring.position.y = 1.55; g.add(ring);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.05, 8, 56), new THREE.MeshStandardMaterial({ color: 0x2a2030, metalness: 0.9, roughness: 0.4 })); ring2.position.y = 1.55; g.add(ring2);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.3, 64), portalMat); disc.position.y = 1.55; g.add(disc);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x9a4aff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5 })); glow.scale.set(6, 6, 1); glow.position.y = 1.55; g.add(glow);
  g.position.copy(p); scene.add(g); props.push(g);
  interactables.push({ kind: 'portal', pos: p.clone(), r: 2.2, label: 'Purple Portal — leave the level', obj: g, disc, ring });
  AU.portal(); fx.burst(p.clone().setY(1.5), 0xb070ff, 80, 5); flash(p, 0x9a4aff, 60, 1.2, 16);
  updateQuest();
}
function explodeAt(p, dmg, rad, col = 0xff8a30, fromHero = true) {
  fx.burst(p.clone().setY(0.8), col, 50, 5, 0.6, 0.2); fx.smoke(p, 8, [0.1, 0.08, 0.07], 1.2); fx.shock(p, col, rad); flash(p, col, 60, 0.35);
  AU.explode(p); G.shake = Math.max(G.shake, 0.35);
  if (fromHero) for (const e of enemies) { if (e.dead) continue; const d = e.pos.distanceTo(p); if (d < rad + e.r) hitEnemy(e, dmg * (1 - d / (rad + e.r) * 0.5), { src: 'magic', noPerks: true, dir: tmpV.subVectors(e.pos, p).setY(0).normalize().clone(), knock: 6, color: '#ffb060' }); }
  else { const d = H.pos.distanceTo(p); if (d < rad + H.r) hurtHero(dmg, p); }
}

// ------------------------------------------------------------------ wounds: arrows that stay in, puddles that stay on the floor ------------------------------------------------------------------
function stickArrow(p, e, c) {
  const m = p.mesh, dir = p.vel.clone().normalize();
  // the arrow goes in where it met the body, its tip buried a hand's width deep
  const hx = p.pos.x - c.x, hz = p.pos.z - c.z, hl = Math.hypot(hx, hz) || 1;
  const y = clamp(p.pos.y, c.y0 + (c.y1 - c.y0) * 0.3, c.y1 - 0.12);
  const at = new THREE.Vector3(c.x + hx / hl * c.r * 0.9, y, c.z + hz / hl * c.r * 0.9).addScaledVector(dir, -0.22);
  m.position.copy(at); m.lookAt(at.clone().add(dir));
  // ride the bone it hit so it falls with the body
  let host = e.pivot;
  if (e.body) { const h = (y - c.y0) / (e.F.scale || 1); host = e.body.B[h > 1.5 ? 'Head' : h > 1.05 ? 'Spine2' : 'Hips'] || e.pivot; }
  else if (e.spider) host = e.spider.body;
  host.updateWorldMatrix(true, false); host.attach(m);
  (e.stuck || (e.stuck = [])).push(m);
  if (e.stuck.length > 6) dropArrow(e.stuck.shift());
}
function dropArrow(m) { if (m.parent) m.parent.remove(m); m.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }

const splats = [], splatMats = {};
const splatGeo = new THREE.PlaneGeometry(1, 1);
function splat(e, dir, size = 0.5, big = false) {
  if (!level) return;
  const col = e.F.spider ? 0x3a4010 : e.F.undead ? 0x1c2410 : 0x3a0808, v = Math.floor(Math.random() * 3), key = col + '|' + v;
  const mat = splatMats[key] || (splatMats[key] = new THREE.MeshStandardMaterial({ map: splatterTex(3 + v * 7), color: col, transparent: true, opacity: 0.85, depthWrite: false, roughness: 0.12, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3 }));
  let s = splats.length < 90 ? null : splats.shift();
  if (!s) { s = new THREE.Mesh(splatGeo, mat); s.rotation.x = -Math.PI / 2; s.receiveShadow = true; }
  s.material = mat;
  const off = dir ? 0.4 + Math.random() * 0.8 : 0;
  s.position.set(e.pos.x + (dir ? dir.x * off : 0) + rnd(0.3), 0.014 + splats.length * 0.00005, e.pos.z + (dir ? dir.z * off : 0) + rnd(0.3));
  s.rotation.z = Math.random() * 6.28;
  const k = size * (big ? 1.8 : 1); s.scale.set(k * (0.8 + Math.random() * 0.5), k * (0.6 + Math.random() * 0.6), 1);
  if (!level.open(s.position.x, s.position.z)) return;
  scene.add(s); splats.push(s);
}
function clearSplats() { for (const s of splats) scene.remove(s); splats.length = 0; }

// ------------------------------------------------------------------ hazards: powder kegs and spike traps ------------------------------------------------------------------
function powderBlast(p) {
  const rad = 3.4, L = G.mlvl || 1;
  later(() => {
    const col = 0xff7a30; fx.burst(p.clone().setY(0.8), col, 70, 6, 0.7, 0.22); fx.shock(p, col, rad); flash(p, col, 90, 0.45, 16); AU.explode(p, 1.3);
    fx.debris(p, level.inst.powder.material, 10, 5);
    fx.smoke(p, 20, [0.08, 0.07, 0.06], 2.2); fx.fire(p.clone().setY(0.5), 8, 2); G.shake = Math.max(G.shake, 0.7);
    for (const e of enemies) { if (!hittable(e)) continue; const d = Math.hypot(e.pos.x - p.x, e.pos.z - p.z); if (d < rad + e.r) { hitEnemy(e, 45 * (1 + (L - 1) * 0.16) * (1 - d / (rad + e.r) * 0.5), { src: 'magic', noPerks: true, dir: tmpV.subVectors(e.pos, p).setY(0).normalize().clone(), knock: 10, color: '#ffb060' }); e.burn = 2.5; e.burnDps = Math.max(e.burnDps, 4 * (1 + (L - 1) * 0.16)); } }
    const dh = Math.hypot(H.pos.x - p.x, H.pos.z - p.z);
    if (dh < rad + H.r && G.state === 'mission') hurtHero(H.maxHp * 0.3 * (1 - dh / (rad + H.r) * 0.5) / (1 - ST.def), null, p);
    // the blast sets off kegs next to it
    for (const b of level.breakables) if (!b.dead && Math.hypot(b.x - p.x, b.z - p.z) < rad) { if (b.kind === 'powder') later(() => !b.dead && breakIt(b), 140 + Math.random() * 120); else breakIt(b); }
  }, 90);
}

const traps = [];
let spikeGeo = null, plateGeo = null, trapMat = null, plateMat = null;
function buildTraps() {
  for (const T of traps) scene.remove(T.g); traps.length = 0;
  if (!level || G.state === 'hall') return;
  if (!spikeGeo) {
    const parts = [];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const c = new THREE.ConeGeometry(0.06, 0.62, 6); c.translate((i - 1.5) * 0.42 + (j % 2) * 0.1, 0.31, (j - 1.5) * 0.42); parts.push(c); }
    spikeGeo = mergeGeometries(parts);
    plateGeo = new THREE.BoxGeometry(1.86, 0.05, 1.86);
    trapMat = new THREE.MeshStandardMaterial({ color: 0x9a9690, metalness: 0.9, roughness: 0.38 });
    plateMat = new THREE.MeshStandardMaterial({ color: 0x2e2a26, metalness: 0.7, roughness: 0.6 });
  }
  if (trapMat.envMap !== scene.environment) { trapMat.envMap = scene.environment; trapMat.needsUpdate = true; }
  const near = (x, z, d) => level.chests.some(c => Math.hypot(c.x - x, c.z - z) < d) || interactables.some(it => it.pos.distanceTo(tmpV.set(x, 0, z)) < d) || level.colliders.some(c => Math.hypot(c.x - x, c.z - z) < c.r + d * 0.5) || level.breakables.some(b => Math.hypot(b.x - x, b.z - z) < 1.2);
  for (const rm of level.rooms) {
    if (rm.kind !== 'room') continue;
    const n = Math.floor(LR() * 3);
    for (let k = 0, tries = 0; k < n && tries < 20; tries++) {
      const i = rm.x + 1 + Math.floor(LR() * (rm.w - 2)), j = rm.z + 1 + Math.floor(LR() * (rm.h - 2));
      const x = (i + 0.5) * TILE, z = (j + 0.5) * TILE;
      if (!level.open(x, z) || !level.open(x + 0.9, z + 0.9) || !level.open(x - 0.9, z - 0.9) || near(x, z, 2.2) || traps.some(t => Math.hypot(t.x - x, t.z - z) < 3)) continue;
      const g = new THREE.Group(); g.position.set(x, 0, z);
      const plate = new THREE.Mesh(plateGeo, plateMat); plate.position.y = 0.012; plate.receiveShadow = true; g.add(plate);
      const sp = new THREE.Mesh(spikeGeo, trapMat); sp.position.y = -0.64; sp.castShadow = true; g.add(sp);
      scene.add(g);
      traps.push({ g, sp, x, z, t: LR() * 3, phase: 'wait', wait: 2.2 + LR() * 1.6, hit: new Set() });
      k++;
    }
  }
}
// each trap: wait → a click and the tips peek (warning) → spikes shoot up and hurt anything on the plate → slowly sink
function stepTraps(dt) {
  for (const T of traps) {
    T.t += dt;
    const dh = Math.hypot(H.pos.x - T.x, H.pos.z - T.z);
    if (T.phase === 'wait') { T.sp.position.y = lerp(T.sp.position.y, -0.64, 1 - Math.exp(-dt * 4)); if (T.t > T.wait && dh < 16) { T.phase = 'warn'; T.t = 0; AU.trap(T.g.position, 0); } }
    else if (T.phase === 'warn') { T.sp.position.y = lerp(-0.64, -0.52, Math.min(1, T.t / 0.15)) + Math.sin(T.t * 60) * 0.008; if (T.t > 0.6) { T.phase = 'up'; T.t = 0; T.hit.clear(); AU.trap(T.g.position, 1); fx.dust(T.g.position, 8, [0.35, 0.32, 0.28], 0.6); } }
    else if (T.phase === 'up') {
      T.sp.position.y = lerp(-0.52, 0, Math.min(1, T.t / 0.05));
      if (T.t < 0.35) {
        const on = (x, z, r) => Math.abs(x - T.x) < 0.93 + r * 0.5 && Math.abs(z - T.z) < 0.93 + r * 0.5;
        if (!T.hit.has(H) && on(H.pos.x, H.pos.z, H.r) && H.jy < 0.45 && G.state === 'mission' && !H.dead) { T.hit.add(H); hurtHero(H.maxHp * 0.2 / (1 - ST.def), null, null); fx.ichor(H.pos.clone().setY(0.4), tmpV.set(0, 1, 0), 8, [0.16, 0.03, 0.03]); }
        for (const e of enemies) if (hittable(e) && !T.hit.has(e) && !e.leap && on(e.pos.x, e.pos.z, e.r)) { T.hit.add(e); hitEnemy(e, e.maxHp * (e.F.boss ? 0.04 : 0.45), { src: 'trap', noPerks: true, color: '#d0d0d0' }); if (!e.F.boss) e.stun = Math.max(e.stun, 0.5); }
      }
      if (T.t > 1.1) { T.phase = 'wait'; T.t = 0; T.wait = 2.4 + Math.random() * 1.8; AU.trap(T.g.position, 2); }
    }
  }
}

// ------------------------------------------------------------------ hitbox view (Settings → Show hitboxes, or H) ------------------------------------------------------------------
const hbView = { rings: [], on: false };
const hbGeo = new THREE.RingGeometry(0.94, 1, 40), hbMatE = new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.8, depthTest: false }), hbMatH = new THREE.MeshBasicMaterial({ color: 0x40ff60, transparent: true, opacity: 0.8, depthTest: false });
const hbArc = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xffe040, transparent: true, opacity: 0.25, depthTest: false, side: THREE.DoubleSide }));
hbArc.rotation.x = -Math.PI / 2; hbArc.renderOrder = 9;
function stepHitboxView() {
  const on = !!+save.set.hitbox && (G.state === 'mission' || G.state === 'hall');
  let n = 0;
  const ring = (x, z, r, y, mat) => { let m = hbView.rings[n]; if (!m) { m = new THREE.Mesh(hbGeo, mat); m.rotation.x = -Math.PI / 2; m.renderOrder = 10; hbView.rings.push(m); scene.add(m); } m.material = mat; m.visible = true; m.position.set(x, y, z); m.scale.setScalar(r); n++; };
  if (on) {
    ring(H.pos.x, H.pos.z, H.r * H.scale, 0.06, hbMatH); ring(H.pos.x, H.pos.z, H.r * H.scale, 1.9 * H.scale, hbMatH);
    for (const e of enemies) { if (!hittable(e)) continue; const hb = hurtbox(e); for (let k = 0; k < hb.n; k++) { ring(hb[k].x, hb[k].z, hb[k].r, hb[k].y0 + 0.06, hbMatE); ring(hb[k].x, hb[k].z, hb[k].r, hb[k].y1, hbMatE); } }
  }
  for (let k = n; k < hbView.rings.length; k++) hbView.rings[k].visible = false;
  // the reach of the equipped weapon, as a fan on the floor
  if (on) {
    const reach = ST.reach * (H.buffs.giant ? 1.5 : 1) * H.scale, arc = Math.PI * 2;
    if (hbArc.userData.k !== reach + '|' + arc) { hbArc.geometry.dispose(); hbArc.geometry = new THREE.RingGeometry(0.05, reach, 40, 1, Math.PI / 2 - arc / 2, arc); hbArc.userData.k = reach + '|' + arc; }
    if (!hbArc.parent) scene.add(hbArc);
    hbArc.position.set(H.pos.x, 0.07, H.pos.z); hbArc.rotation.z = H.yaw - Math.PI; hbArc.material.opacity = H.atk > 0 && !H.atkDone ? 0.45 : 0.16;
  } else if (hbArc.parent) scene.remove(hbArc);
}

// bow
function fireBow() {
  const b = eq('bow'); if (!b) return;
  const free = !!H.buffs.rapid, hallFree = G.state === 'hall';   // in the Hall arrows are free (practice)
  if (H.arrows <= 0 && !free && !hallFree) { AU.error(); toast('Out of arrows!', '#ff8a6a'); return; }
  const k = free ? 1 : clamp(H.draw / ST.draw, 0, 1);
  if (k < 0.18) return;
  if (!free && !hallFree) H.arrows--;
  faceAim();
  const n = ST.shots, spread = n > 1 ? (b.base === 'harp' ? 0.5 : 0.18) : 0;
  const fire = H.fireArrows > 0; if (fire) H.fireArrows--;
  const dmg = ST.bDmg * (0.3 + 0.7 * k);
  const crit = Math.random() < perk(b, 'crit');
  for (let i = 0; i < n; i++) {
    const a = H.yaw + (n > 1 ? (i / (n - 1) - 0.5) * spread : 0);
    const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    const p = H.pos.clone().addScaledVector(dir, 0.6).setY(1.35 * H.scale);
    const m = arrowModel(fire); m.position.copy(p); m.lookAt(p.clone().add(dir)); scene.add(m);
    projectiles.push({ kind: 'arrow', hero: true, mesh: m, pos: p, vel: dir.multiplyScalar(ST.aSpeed * (0.6 + 0.4 * k)), dmg: dmg * (crit ? 3 : 1), crit, pierce: ST.pierce, life: 2.5, hit: new Set(), fire, item: b, ric: perk(b, 'ricochet') });
  }
  AU.bowShot(k, ST.cross); if (G.tut) G.tut.shots++;
  hero.overlay('Pistol_Shoot', { speed: 1.6 });
  H.draw = 0; H.shotT = 0.25;
}

// jumping: a real hop (about a metre) — clears barrels, crates, spike plates and ground slams
function doJump() {
  if (H.air || H.roll > 0 || H.dead || G.paused || (G.state !== 'mission' && G.state !== 'hall')) return;
  H.air = true; H.jv = 6.4; H.jy = 0.01;
  hero.play('Jump_Start', { speed: 1.8, fade: 0.05 }); later(() => { if (H.air) hero.play('Jump_air', { hold: true, fade: 0.12 }); }, 140);
  AU.roll(); fx.dust(H.pos, 6, [0.4, 0.36, 0.3], 0.5);
  if (G.tut) G.tut.jumps = (G.tut.jumps || 0) + 1;
}
function doRoll() {
  if (H.roll > 0 || H.rollCd > 0 || H.dead || H.air || G.state === 'dead') return;
  const mv = moveInput();
  if (mv.lengthSq() < 0.01) mv.set(Math.sin(H.yaw), 0, Math.cos(H.yaw));
  H.rollDir.copy(mv.normalize()); H.yaw = Math.atan2(mv.x, mv.z);
  H.roll = 0.55; H.rollCd = 1.0; H.inv = Math.max(H.inv, 0.42);
  H.atk = 0; hero.overlayOff(); if (H.aiming) { H.aiming = false; bowToHand(false); }
  hero.play('Roll', { speed: PROTO.clips.Roll.duration / 0.6, fade: 0.06 });
  AU.roll(); fx.dust(H.pos, 8, [0.4, 0.36, 0.3], 0.6); if (G.tut) G.tut.rolls++;
}
function drinkPotion() {
  if (H.potCd > 0 || H.dead) { if (H.potCd > 0) AU.error(); return; }
  if (G.tut) G.tut.potion = true;
  H.potCd = 18; healHero(H.maxHp * 0.6); AU.potion(); hero.overlay('Consume', { speed: 1.6 });
  fx.sparkle(H.pos.clone().setY(1), 0xff6a6a, 30);
  const bar = ST.barrier; if (bar) { H.barrier = 4; H.barrierK = bar; }
}
function healHero(n, show = true) {
  const before = H.hp; H.hp = Math.min(H.maxHp, H.hp + n);
  if (show && H.hp - before >= 1) num(H.pos.clone().setY(2.2), '+' + Math.round(H.hp - before), 'heal');
}
function hurtHero(dmg, from, fromP = null) {
  if (H.dead || G.state !== 'mission') return;
  if (H.inv > 0 || H.buffs.shield || G.god) { if (H.buffs.shield) fx.sparkle(H.pos.clone().setY(1.2), 0xffd060, 6); return; }
  let d = dmg * (1 - ST.def);
  if (H.ironhide > 0) d *= 0.3;
  if (H.barrier > 0) d *= 1 - H.barrierK;
  H.hp -= d; H.inv = 0.25;
  const why = from && from.type ? from.type : fromP ? 'blast' : 'trap'; (G.hurtLog || (G.hurtLog = {}))[why] = Math.round(((G.hurtLog || {})[why] || 0) + d);
  // big blows shove the hunter back
  if (fromP) { const k = clamp(dmg / H.maxHp * 18, 0.5, 6); H.kv.set(H.pos.x - fromP.x, 0, H.pos.z - fromP.z).normalize().multiplyScalar(k); }
  num(H.pos.clone().setY(2.1), Math.round(d), 'hurt');
  AU.hurt(); G.shake = Math.max(G.shake, 0.3);
  $('hurtV').style.opacity = 0.9; setTimeout(() => $('hurtV').style.opacity = 0, 160);
  if (ST.thorns && from && from.hp !== undefined && !from.dead) hitEnemy(from, d * ST.thorns, { src: 'magic', noPerks: true, color: '#aaffaa' });
  if (H.atk <= 0 && H.roll <= 0) hero.play('Hit_Chest', { speed: 1.8 });
  if (H.hp <= 0) heroDie();
}
function heroDie() {
  H.dead = true; H.hp = 0; G.lives--;
  hero.overlayOff(); hero.play('Death_D', { hold: true });
  AU.death(); AU.setIntensity(0);
  updateQuest();
  later(() => {
    $('deadSub').textContent = G.lives > 0 ? `${G.lives} ${G.lives === 1 ? 'life' : 'lives'} left on this mission.` : 'No lives left. The mission has failed — but you keep everything you found.';
    $('dRevive').classList.toggle('hidden', G.lives <= 0);
    if (G.lives <= 0) save.run = null; else if (save.run) { save.run.lives = G.lives; persist(false); }
    UI.open('dead'); G.paused = true;
  }, 2200);
}
function revive() {
  UI.closeAll(); G.paused = false;
  H.dead = false; H.hp = H.maxHp; H.inv = 2.5; hero.stopOne(); hero.one && hero.one.stop(); hero.one = null;
  H.pos.copy(G.checkpoint); fx.burst(H.pos.clone().setY(1), 0xffd080, 50, 3); AU.portal();
  // push nearby enemies back
  for (const e of enemies) if (!e.dead && e.pos.distanceTo(H.pos) < 6) e.kv.add(tmpV.subVectors(e.pos, H.pos).setY(0).normalize().multiplyScalar(10));
}

// artifacts
function useArtifact(i) {
  const it = eq('a' + (i + 1)); if (!it || H.dead) return;
  if (H.art[i] > 0) { AU.error(); return; }
  if (G.tut) G.tut.art = true;
  const b = baseOf(it), P = powerOf(it) * (1 + perk(it, 'amp') + ST.amp);
  H.art[i] = G.state === 'hall' ? 1 : b.cd / (1 + (powerOf(it) - 1) * 0.25) * (1 - ST.cool);   // 1 s in the Hall, to try them out
  const p = H.pos.clone();
  switch (b.fx || it.base) {
    case 'horn': {
      AU.horn(); fx.shock(p, 0xd8e0ff, 7, 0.5); fx.ring(p, 0xd8e0ff, 60, 9); G.shake = 0.4;
      for (const e of enemies) { if (e.dead) continue; const d = e.pos.distanceTo(p); if (d < 6.5) { hitEnemy(e, b.pow * P * 0.5, { src: 'magic', noPerks: true, dir: tmpV.subVectors(e.pos, p).setY(0).normalize().clone(), knock: 14, color: '#d8e0ff' }); e.stun = Math.max(e.stun, 2); } }
      hero.overlay('Spell_Simple_Shoot', { speed: 1.5 });
      break;
    }
    case 'totem': {
      if (H.totem) scene.remove(H.totem.mesh);
      const m = artifactModel(it); m.scale.setScalar(3); m.position.copy(p).setY(0.6); scene.add(m);
      const ring = new THREE.Mesh(new THREE.RingGeometry(3.8, 4, 64), new THREE.MeshBasicMaterial({ color: 0x7aff8a, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = -0.55; m.add(ring); ring.scale.setScalar(1 / 3);
      H.totem = { mesh: m, pos: p, t: 8, heal: b.pow * P * 0.6 + H.maxHp * 0.03 };
      AU.magic('heal'); break;
    }
    case 'firequiver': H.fireArrows = 5; AU.magic('haste'); fx.fire(p.clone().setY(1.2), 6); toast('Fire Quiver: 5 burning arrows', '#ff9a40'); break;
    case 'lightning': {
      const list = enemies.filter(e => !e.dead && e.pos.distanceTo(p) < 13).sort((a, c) => a.pos.distanceTo(p) - c.pos.distanceTo(p)).slice(0, 4);
      for (const e of list) { fx.bolt(e.pos.clone().setY(9), e.pos.clone().setY(0.3), 0xbfe8ff, 0.3); flash(e.pos, 0x9fd8ff, 40, 0.2); hitEnemy(e, b.pow * P, { src: 'magic', noPerks: true, color: '#9fd8ff' }); e.stun = Math.max(e.stun, 0.6); }
      AU.lightning(p); hero.overlay('Spell_Simple_Shoot', { speed: 1.5 }); if (!list.length) toast('No enemies in range', '#aaa'); break;
    }
    case 'frost': {
      fx.frost(p, 120, 5.5); fx.shock(p, 0xbfe8ff, 6, 0.6); AU.magic('frost');
      for (const e of enemies) { if (e.dead) continue; if (e.pos.distanceTo(p) < 5.5) { hitEnemy(e, b.pow * P, { src: 'magic', noPerks: true, color: '#bfe8ff' }); e.slow = 3; e.slowK = 0.85; } }
      break;
    }
    case 'lantern': {
      if (H.spirit) scene.remove(H.spirit.mesh);
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x7ad8ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); m.scale.setScalar(0.9); scene.add(m);
      H.spirit = { mesh: m, t: 20, fire: 0, dmg: b.pow * P, pos: p.clone().setY(2.2) }; AU.magic('spirit'); break;
    }
    case 'boots': H.haste = 5; AU.magic('haste'); fx.sparkle(p, 0xffe070, 30); break;
    case 'ironhide': H.ironhide = 6; AU.magic('iron'); fx.sparkle(p.clone().setY(1), 0xaab0c0, 40); break;
    case 'meteor': {
      const tp = G.aimGround.clone(); if (tp.distanceTo(p) > 16) tp.sub(p).setLength(16).add(p);
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6, 1), new THREE.MeshStandardMaterial({ color: 0x2a1a10, emissive: 0xff5a10, emissiveIntensity: 1.5, roughness: 0.8 })); m.position.copy(tp).add(new THREE.Vector3(-3, 16, -6)); scene.add(m);
      projectiles.push({ kind: 'meteor', hero: true, mesh: m, pos: m.position, vel: tp.clone().sub(m.position).divideScalar(0.85), target: tp, dmg: b.pow * P, life: 0.85, hit: new Set() });
      AU.fireball(tp); hero.overlay('Spell_Simple_Shoot', { speed: 1.5 }); break;
    }
    case 'blades': {
      if (H.blades) scene.remove(H.blades.g);
      const g = new THREE.Group(); for (let k = 0; k < 3; k++) { const s = meleeModel({ kind: 'melee', base: 'daggers', rarity: it.rarity }); s.rotation.z = Math.PI / 2; const h = new THREE.Group(); h.add(s); s.position.x = 2.0; h.rotation.y = k / 3 * Math.PI * 2; g.add(h); }
      scene.add(g); H.blades = { g, t: 6, tick: 0, dmg: b.pow * P }; AU.magic('blades'); break;
    }
    case 'vortex': {
      const tp = G.aimGround.clone(); if (tp.distanceTo(p) > 14) tp.sub(p).setLength(14).add(p);
      H.vortex = { p: tp, t: 2.5, dmg: b.pow * P }; AU.magic('vortex'); hero.overlay('Spell_Simple_Shoot', { speed: 1.5 }); break;
    }
    case 'flask': healHero(H.maxHp * b.pow * Math.min(1.6, P)); givePower(['strength', 'haste', 'shield', 'rapid', 'vampire'][Math.floor(Math.random() * 5)]); AU.potion(); break;
  }
  fx.sparkle(p.clone().setY(1.2), RARITIES[it.rarity].hex, 16);
}
const POWERS = {
  strength: { name: 'Strength', col: '#ff5a3a', t: 15, desc: 'Double damage' },
  haste: { name: 'Haste', col: '#ffe070', t: 15, desc: 'Faster moves and attacks' },
  shield: { name: 'Divine Shield', col: '#ffd34a', t: 8, desc: 'Untouchable' },
  rapid: { name: 'Rapid Fire', col: '#7aff8a', t: 12, desc: 'Instant draw, free arrows' },
  vampire: { name: 'Vampirism', col: '#ff2a5a', t: 15, desc: 'Damage heals you' },
  magnet: { name: 'Diamond Magnet', col: '#6ae8ff', t: 20, desc: 'Pulls diamonds, doubles drops' },
  giant: { name: 'Giant', col: '#c08aff', t: 12, desc: 'Huge size, reach and damage' },
};
function givePower(id) {
  const P = POWERS[id]; H.buffs[id] = P.t;
  AU.powerup(); toast(P.name + ' — ' + P.desc, P.col, 'Power-up');
  fx.burst(H.pos.clone().setY(1.2), new THREE.Color(P.col).getHex(), 40, 3);
}

// ------------------------------------------------------------------ drops ------------------------------------------------------------------
const diaGeo = new THREE.OctahedronGeometry(0.11, 0); diaGeo.scale(1, 1.3, 1);
const diaMat = new THREE.MeshStandardMaterial({ color: 0x9ff4ff, emissive: 0x1ab8e8, emissiveIntensity: 1.6, metalness: 0.2, roughness: 0.05 });
const blob = new THREE.MeshBasicMaterial({ map: blobShadow(), transparent: true, depthWrite: false });
function dropDiamonds(p, n) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(diaGeo, diaMat); m.position.set(p.x, 1, p.z); scene.add(m);
    drops.push({ kind: 'dia', mesh: m, pos: m.position, vel: new THREE.Vector3(rnd(2.5), 4 + Math.random() * 3, rnd(2.5)), t: 0, n: 1 });
  }
}
const emrGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.2, 8, 1); { const q = emrGeo.attributes.position; for (let k = 0; k < q.count; k++) { const y = q.getY(k); if (Math.abs(y) > 0.09) { q.setX(k, q.getX(k) * 0.6); q.setZ(k, q.getZ(k) * 0.6); } } emrGeo.computeVertexNormals(); }
const emrMat = new THREE.MeshStandardMaterial({ color: 0x6affa0, emissive: 0x0aa848, emissiveIntensity: 1.5, metalness: 0.2, roughness: 0.05 });
function dropEmeralds(p, n) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(emrGeo, emrMat); m.position.set(p.x, 1, p.z); scene.add(m);
    drops.push({ kind: 'emr', mesh: m, pos: m.position, vel: new THREE.Vector3(rnd(2), 5 + Math.random() * 2, rnd(2)), t: 0, n: 1 });
  }
  if (n) { fx.sparkle(p.clone().setY(1), 0x5aff9a, 20); }
}
function dropThing(kind, p) {
  let m;
  if (kind === 'arrows') { m = new THREE.Group(); for (let i = 0; i < 4; i++) { const a = arrowModel(); a.rotation.y = rnd(0.2); a.position.x = (i - 1.5) * 0.04; m.add(a); } const band = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 12), new THREE.MeshStandardMaterial({ color: 0x5a3a1a })); m.add(band); }
  if (kind === 'food') { m = new THREE.Group(); const bread = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.18, 4, 10), new THREE.MeshStandardMaterial({ color: 0xc08a40, roughness: 0.8 })); bread.rotation.z = Math.PI / 2; m.add(bread); }
  let power = null;
  if (kind === 'power') {
    const ids = Object.keys(POWERS); power = ids[Math.floor(Math.random() * ids.length)];
    m = new THREE.Group(); const c = new THREE.Color(POWERS[power].col);
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 2, roughness: 0.2 })); m.add(core);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 })); halo.scale.setScalar(1.3); m.add(halo);
  }
  m.position.set(p.x, 0.6, p.z); scene.add(m);
  const d = { kind, mesh: m, pos: m.position, vel: new THREE.Vector3(rnd(2), 4, rnd(2)), t: 0, power };
  if (power) d.label = UI.label(POWERS[power].name, POWERS[power].col);
  drops.push(d);
}
function rollGearFor(level, extraMin = 0, boss = false) {
  const kinds = ['melee', 'bow', 'armor', 'artifact'];
  const kind = kinds[Math.floor(Math.random() * kinds.length)];
  const D = DIFFS[G.diff] || DIFFS[0];
  let rar = rollRarity(ST.lucky, extraMin, D.boost + (G.mission ? G.mission.lvl / 40 : 0));
  // the Spire's king on HUNTER difficulty: a real shot at HUNTER gear
  if (boss && G.mission && G.mission.giant && G.bossDead && G.diff >= 6 && Math.random() < 0.12) rar = R.hunter;
  if (boss && G.diff === 7 && Math.random() < 0.02) rar = R.hunter;
  return makeItem(kind, null, rar, level + Math.round(rnd(1)));
}
function dropGear(p, minRar = 0, boss = false, item = null) {
  const it = item || rollGearFor(G.mlvl, minRar, boss);
  const g = new THREE.Group();
  const model = it.kind === 'melee' ? meleeModel(it) : it.kind === 'bow' ? bowModel(it) : it.kind === 'armor' ? UI.armorDropModel(it) : artifactModel(it);
  if (it.kind === 'melee' || it.kind === 'bow') { model.rotation.set(Math.PI / 2, 0, Math.random() * 6); model.position.y = 0.08; }
  else model.position.y = 0.3;
  g.add(model);
  if (it.rarity >= R.rare) { const beam = fx.beam(new THREE.Vector3(), RARITIES[it.rarity].hex, it.rarity >= R.legendary ? 8 : 5); scene.remove(beam); beam.position.set(0, beam.position.y, 0); g.add(beam); }
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: RARITIES[it.rarity].hex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 })); halo.scale.setScalar(1.6); halo.position.y = 0.2; g.add(halo);
  g.position.set(p.x, 0, p.z); scene.add(g);
  const d = { kind: 'gear', mesh: g, pos: g.position, vel: new THREE.Vector3(rnd(2.5), 5, rnd(2.5)), t: 0, item: it, y: 0.6 };
  g.position.y = 0.6;
  d.label = UI.label(it.name, RARITIES[it.rarity].col, it.rarity === R.hunter);
  drops.push(d);
  if (it.rarity >= R.legendary) { AU.loot(it.rarity); flash(p, RARITIES[it.rarity].hex, 40, 0.8); }
  return d;
}
function removeDrop(d, keepList) {
  scene.remove(d.mesh); if (d.label) UI.unlabel(d.label);
  if (!keepList) drops.splice(drops.indexOf(d), 1);
}
function pickup(d) {
  if (d.kind === 'dia') { save.diamonds += d.n; G.diaGot = (G.diaGot || 0) + d.n; AU.diamond(1); }
  else if (d.kind === 'emr') { save.emeralds = (save.emeralds || 0) + d.n; G.emrGot = (G.emrGot || 0) + d.n; AU.emerald(); num(H.pos.clone().setY(2.2), '+1 emerald', 'dia', '#7affa8'); }
  else if (d.kind === 'arrows') { const n = 8 + Math.floor(Math.random() * 6); H.arrows = Math.min(ST.maxArrows, H.arrows + n); AU.arrowsPick(); num(H.pos.clone().setY(2), '+' + n + ' arrows', 'dia'); }
  else if (d.kind === 'food') { healHero(H.maxHp * 0.15); AU.potion(); }
  else if (d.kind === 'power') givePower(d.power);
  else if (d.kind === 'gear') {
    const it = d.item; it.isNew = true; save.inv.push(it); G.loot.push(it); dexAdd(it);
    AU.loot(it.rarity);
    toast(it.name, RARITIES[it.rarity].col, RARITIES[it.rarity].name + ' ' + it.kind, it.rarity === R.hunter);
    if (it.rarity === R.hunter) { save.stats.hunter++; banner('HUNTER', it.name); G.shake = 0.5; }
    persist(false);
  }
  removeDrop(d);
}

// ------------------------------------------------------------------ interaction ------------------------------------------------------------------
function nearestInteract() {
  let best = null, bd = 1e9;
  for (const it of interactables) { if (it.done) continue; const d = Math.hypot(it.pos.x - H.pos.x, it.pos.z - H.pos.z); if (d < it.r && d < bd) { bd = d; best = it; } }
  return best;
}
function interact() {
  const it = nearestInteract(); if (!it || H.dead) return;
  if (it.kind === 'missions') openPanel('missions');
  else if (it.kind === 'shop') openPanel('shop');
  else if (it.kind === 'smith') openPanel('smith');
  else if (it.kind === 'inv') openPanel('inv');
  else if (it.kind === 'chest') openChest(it);
  else if (it.kind === 'shrine') useShrine(it);
  else if (it.kind === 'portal') finishMission();
  else if (it.kind === 'frame') placeOrbsInFrame(it);
  else if (it.kind === 'hut') freeHut(it);
  else if (it.kind === 'bell') ringBell();
}
function openChest(it) {
  const ch = it.chest; if (ch.open) return;
  ch.open = true; it.done = true; AU.chest();
  hero.play('Chest_Open', { speed: 2 });
  const p = new THREE.Vector3(ch.x, 0.6, ch.z);
  later(() => {
    fx.sparkle(p, 0xffe0a0, 40);
    dropDiamonds(p, ch.kind === 'gold' ? 12 + Math.floor(Math.random() * 10) : 4 + Math.floor(Math.random() * 6));
    const n = ch.kind === 'gold' ? 2 : 1;
    for (let i = 0; i < n; i++) dropGear(p, ch.kind === 'gold' ? R.uncommon : 0);
    if (Math.random() < 0.5) dropThing('arrows', p);
    dropEmeralds(p, ch.kind === 'gold' ? 1 + Math.floor(Math.random() * 2) : Math.random() < 0.3 ? 1 : 0);
  }, 350);
}
function useShrine(it) {
  const cost = Math.round((15 + G.mlvl * 3) * (1 + it.used * 0.6));
  if (save.diamonds < cost) { AU.error(); toast(`The shrine asks for ${cost} diamonds`, '#8ff0ff'); return; }
  save.diamonds -= cost; it.used++;
  AU.buy(); fx.burst(it.pos.clone().setY(2), 0x8ff0ff, 60, 3); flash(it.pos, 0x6ae8ff, 50, 0.6);
  if (Math.random() < 0.5) givePower(Object.keys(POWERS)[Math.floor(Math.random() * 7)]);
  else dropGear(it.pos, R.rare);
  it.label = `Shrine of Fortune (${Math.round((15 + G.mlvl * 3) * (1 + it.used * 0.6))} 💎)`;
}
function finishMission() {
  G.state = 'victory'; persist();
  const secs = Math.round(G.t - G.startT);
  $('rTitle').textContent = 'Mission Complete';
  const nx = LEVELS[G.mi + 1], nextOK = nx && (nx.map === G.mission.map || G.mission.tutorial);
  $('rNext').classList.toggle('hidden', !nextOK); $('rNext').textContent = nextOK ? `Next level · ${nx.id}` : '';
  $('rNext').onclick = () => { UI.closeAll(); resume(); startMission(G.mi + 1, G.diff); };
  if (G.mission.tutorial) { tutBox(false); $('rTitle').textContent = 'Tutorial Complete!'; $('rSub').innerHTML = `You're ready, hunter.<br><span style="font-size:14px">Back in the Hall: the <b>Map</b> (or the Mission Table) picks your next level · the <b>Merchant</b> sells gear boxes for diamonds · the <b>Blacksmith</b> upgrades gear and infuses weapons with emeralds · <b>I</b> opens your inventory.</span>`; UI.lootList($('rLoot'), G.loot); UI.open('result'); return; }
  $('rTitle').textContent = G.mission.boss ? (G.mission.giant ? 'The Colossus Has Fallen' : 'Boss Defeated') : 'Level Complete';
  $('rSub').innerHTML = `${G.mission.id} · ${G.mission.name} · Difficulty ${DIFFS[G.diff].name}<br>${G.kills} slain · ${Math.floor(secs / 60)}m ${secs % 60}s · <span class="dia">${G.diaGot || 0}</span> <span class="emr">${G.emrGot || 0}</span> collected`;
  UI.lootList($('rLoot'), G.loot);
  UI.open('result');
}

// ------------------------------------------------------------------ XP ------------------------------------------------------------------
const xpNeed = l => Math.round(60 * Math.pow(l, 1.45));
function gainXP(n) {
  save.xp += n;
  while (save.xp >= xpNeed(save.level)) { save.xp -= xpNeed(save.level); save.level++; recalc(); H.hp = H.maxHp; AU.levelUp(); banner('Level ' + save.level, '+6 max health · stronger drops in the Hall shop'); fx.ring(H.pos, 0xc8f060, 60, 4); }
}

// ------------------------------------------------------------------ UI helpers ------------------------------------------------------------------
function toast(text, col = '#fff', small = '', hunter = false) {
  const t = document.createElement('div'); t.className = 'toast' + (hunter ? ' hunter' : ''); t.style.setProperty('--c', col);
  t.innerHTML = (small ? `<small>${small}</small>` : '') + text;
  $('toasts').prepend(t); while ($('toasts').children.length > 6) $('toasts').lastChild.remove();
  setTimeout(() => { t.style.transition = 'opacity 0.5s'; t.style.opacity = 0; setTimeout(() => t.remove(), 600); }, 3800);
}
let bannerT = 0;
function banner(big, small = '') { $('bBig').textContent = big; $('bSmall').textContent = small; $('banner').style.opacity = 1; clearTimeout(bannerT); bannerT = setTimeout(() => $('banner').style.opacity = 0, 2600); }
function fade(v) { $('fade').style.opacity = v; }
const numPool = [];
function num(p, text, cls = '', color = null) {
  if (!+save.set.nums) return;
  const d = numPool.find(n => !n.live) || (() => { const e = document.createElement('div'); $('nums').appendChild(e); const n = { el: e }; numPool.push(n); return n; })();
  d.live = true; d.t = 0; d.p = p.clone().add(new THREE.Vector3(rnd(0.3), 0, rnd(0.3))); d.el.className = 'num ' + cls; d.el.textContent = text; d.el.style.color = color || '';
}
function updateNums(dt) {
  for (const n of numPool) {
    if (!n.live) continue;
    n.t += dt; if (n.t > 0.9) { n.live = false; n.el.style.opacity = 0; continue; }
    tmpV.copy(n.p); tmpV.y += n.t * 1.2; tmpV.project(camera);
    const x = (tmpV.x * 0.5 + 0.5) * innerWidth, y = (-tmpV.y * 0.5 + 0.5) * innerHeight;
    const s = n.t < 0.12 ? 1 + (0.12 - n.t) * 6 : 1;
    n.el.style.transform = `translate(${x}px, ${y}px) translate(-50%,-50%) scale(${s})`; n.el.style.opacity = n.t > 0.6 ? (0.9 - n.t) / 0.3 : 1;
  }
}
function showHUD(on) { $('hud').classList.toggle('hidden', !on); }
function openPanel(name) {
  G.paused = true; AU.pause(true); lmb = rmb = false; keys.clear();
  UI.open(name);
}
function resume() { G.paused = false; AU.pause(false); }
function pauseGame() {
  G.paused = true; AU.pause(true);
  $('pauseSub').textContent = G.mission ? `${G.mission.id} · ${G.mission.name} · Difficulty ${DIFFS[G.diff].name}` : "The Hunter's Hall";
  $('pLeave').classList.toggle('hidden', !G.mission);
  const nu = UI.undoCount(); $('pUndo').innerHTML = `Undo Salvage${nu ? ` <span class="cnt">${nu}</span>` : ''}`; $('pUndo').classList.toggle('dis', !nu);
  UI.open('pause');
}

// ------------------------------------------------------------------ simulation ------------------------------------------------------------------
function moveInput() {
  const v = new THREE.Vector3();
  if (keys.has('KeyW') || keys.has('ArrowUp')) v.z -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) v.z += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) v.x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) v.x += 1;
  if (G.bot) v.copy(G.botMove);
  return v.lengthSq() > 0 ? v.normalize() : v;
}
let flowT = 0, torchT = 0;
// ?auto=1 — a test autopilot: fights whatever is near, otherwise walks to the next room, then the boss, then the portal
G.bot = Q.has('auto'); G.botMove = V3();
function bot(dt) {
  if (!G.bot || !level || H.dead) { G.botMove.set(0, 0, 0); return; }
  const near = enemies.filter(e => !e.dead && e.state !== 'rise').sort((a, b) => a.pos.distanceTo(H.pos) - b.pos.distanceTo(H.pos))[0];
  lmb = false; rmb = false; G.botMove.set(0, 0, 0);
  G.botEq = (G.botEq || 0) - dt;
  if (G.botEq <= 0) { G.botEq = 5; let ch = false; for (const k of ['melee', 'bow', 'armor']) { const best = save.inv.filter(i => i.kind === k).sort((a, b) => powerOf(b) - powerOf(a))[0]; if (best && save.eq[k] !== best.uid) { save.eq[k] = best.uid; ch = true; } } const arts = save.inv.filter(i => i.kind === 'artifact').sort((a, b) => powerOf(b) - powerOf(a)).slice(0, 3); arts.forEach((a, i) => { if (save.eq['a' + (i + 1)] !== a.uid) { save.eq['a' + (i + 1)] = a.uid; ch = true; } }); if (ch) { equipVisuals(); UI.refresh(); } }
  if (H.hp < H.maxHp * 0.4 && H.potCd <= 0) drinkPotion();
  // dodge like a player would: roll through a blow that's about to land (now and then — players miss too)
  if (H.rollCd <= 0 && H.roll <= 0) for (const e of enemies) if (!e.dead && e.state === 'attack' && !e.F.ranged && e.atkT > e.atkDur * e.F.hitAt * 0.55 && e.atkT < e.atkDur * e.F.hitAt && e.pos.distanceTo(H.pos) < e.F.reach + 1) { if ((e.botDodge ??= Math.random() < 0.5)) { G.botMove.set(e.pos.z - H.pos.z, 0, H.pos.x - e.pos.x).normalize(); doRoll(); return; } }
  // step off a spike plate that's about to fire
  for (const T of traps) if (T.phase !== 'wait' && Math.abs(H.pos.x - T.x) < 1.6 && Math.abs(H.pos.z - T.z) < 1.6) { G.botMove.set(H.pos.x - T.x, 0, H.pos.z - T.z).normalize(); return; }
  if (near && near.pos.distanceTo(H.pos) < 14) {
    G.aimGround.copy(near.pos); G.aim.copy(near.pos).setY(1.1);
    const d = near.pos.distanceTo(H.pos);
    const guarded = near.F.shield && near.state !== 'attack' && near.stun <= 0 && ST.style !== 'heavy' && Math.abs(angDiff(near.yaw, Math.atan2(H.pos.x - near.pos.x, H.pos.z - near.pos.z))) < 1.15;
    if (guarded && d < 4) { const side = (G.botFlank || (G.botFlank = 1)); G.botMove.set(near.pos.z - H.pos.z, 0, H.pos.x - near.pos.x).normalize().multiplyScalar(side); if (H.rollCd <= 0 && d < 2.6) doRoll(); if (Math.random() < dt * 0.3) G.botFlank = -side; }
    else if (d < ST.reach + near.r * 0.6) lmb = true;
    else if (d > 6 && H.arrows > 0 && (G.t % 4) < 1.2) rmb = true;
    else G.botMove.subVectors(near.pos, H.pos).setY(0).normalize();
    for (let i = 0; i < 3; i++) if (H.art[i] <= 0 && eq('a' + (i + 1)) && d < 6) useArtifact(i);
    G.botStuck = 0;
    return;
  }
  // loot first
  const gear = drops.find(d => d.kind !== 'dia' && d.kind !== 'emr' && d.pos.distanceTo(H.pos) < 12 && d.t < 25);
  let target = gear ? gear.pos : null;
  if (!target) { const it = interactables.find(i => i.kind === 'portal'); if (it) { target = it.pos; if (it.pos.distanceTo(H.pos) < 2) { interact(); return; } } }
  { const ht = interactables.find(i => i.kind === 'hut' && !i.done && i.pos.distanceTo(H.pos) < 7); if (ht && !target) { if (ht.pos.distanceTo(H.pos) < 1.6) { interact(); return; } target = ht.pos; } }
  if (!target) { const o = orbs.filter(o => !o.got).sort((a, b) => a.pos.distanceTo(H.pos) - b.pos.distanceTo(H.pos))[0]; if (o) target = o.pos; }
  if (!target && G.frame && interactables.includes(G.frame) && !G.frame.done && G.orbs >= 3) { target = G.frame.pos; if (G.frame.pos.distanceTo(H.pos) < 2.2) { interact(); return; } }
  if (!target) { const sp = level.spawns.find(s => !s.woke && s.room.kind !== 'boss') || level.spawns.find(s => !s.woke) || level.spawns.find(s => s.room.kind === 'boss'); if (sp) target = level.roomCenter(sp.room); }
  if (!target) return;
  const dir = level.pathDir(H.pos, target, tmpV2) || tmpV2.subVectors(target, H.pos).setY(0).normalize();
  G.botMove.copy(dir);
  // unstick: if we have barely moved for 2 s, sidestep and swing (breaks crates in the way)
  G.botCheck = (G.botCheck || 0) + dt;
  if (G.botCheck > 2) { G.botCheck = 0; if (G.botLast && G.botLast.distanceTo(H.pos) < 0.6) G.botSide = 0.8; G.botLast = H.pos.clone(); }
  if (G.botSide > 0) { G.botSide -= dt; G.botMove.set(-dir.z, 0, dir.x).multiplyScalar(Math.sin(G.t * 0.7) > 0 ? 1 : -1); lmb = true; }
  G.aimGround.copy(H.pos).addScaledVector(dir, 3);
}
function step(dt) {
  if (G.state === 'mission' || G.state === 'hall') bot(dt);
  if (G.state === 'loading' || G.state === 'title') { G.t += dt; titleCam(dt); return; }
  if (G.paused) return;
  if (G.hitStop > 0) { G.hitStop -= dt; dt *= 0.15; }
  if (G.slow > 0) { G.slow -= dt; dt *= 0.35; canvas.classList.toggle('slowmo', G.slow > 0); }
  G.t += dt;
  runTimers(dt);
  updateAim();
  stepHero(dt);
  if (G.state === 'mission') { stepSpawns(); stepEnemies(dt); stepTraps(dt); stepOrbs(dt); stepHuts(dt); stepCheckpoints(dt); stepTutorial(dt); }
  stepProjectiles(dt);
  stepDrops(dt);
  stepArtifacts(dt);
  stepWorld(dt);
  fx.update(dt);
  updateCamera(dt);
  updateHUD(dt);
  updateNums(dt);
  stepHitboxView();
  UI.updateLabels(camera, drops);
}
function stepHero(dt) {
  const mv = moveInput();
  H.rollCd -= dt; H.inv -= dt; H.counter -= dt; H.potCd -= dt; H.haste -= dt; H.ironhide -= dt; H.barrier -= dt;
  for (let i = 0; i < 3; i++) H.art[i] -= dt;
  for (const k of Object.keys(H.buffs)) { H.buffs[k] -= dt; if (H.buffs[k] <= 0) delete H.buffs[k]; }
  // giant scale
  const tScale = H.buffs.giant ? 1.5 : 1; H.scale = lerp(H.scale, tScale, 1 - Math.exp(-dt * 5)); hero.pivot.scale.setScalar(H.scale);
  if (ST.regen && !H.dead) { H.regenAcc += ST.regen * dt; if (H.regenAcc > 1) { healHero(Math.floor(H.regenAcc), false); H.regenAcc %= 1; } }
  if (H.dead) { hero.setSpeed(0); hero.update(dt); placeHero(); return; }
  let speed = 0;
  if (H.roll > 0) {
    H.roll -= dt;
    const v = 9.5 * (H.roll > 0.15 ? 1 : H.roll / 0.15);
    H.pos.addScaledVector(H.rollDir, v * dt); speed = 0;
  } else {
    // attacking
    const busyUI = UI.anyOpen();
    if (lmb && !busyUI && !H.aiming) startSwing();
    if (H.atk > 0) {
      H.atk -= dt;
      faceAimSoft(dt);
      if (!H.atkDone && H.atk <= H.atkHitAt + H.atkWin / 2) swingTick();
      if (H.atk <= 0) { hero.overlayOff(); }
    }
    // bow
    if (rmb && eq('bow') && H.atk <= 0 && !busyUI) {
      if (!H.aiming) { H.aiming = true; H.draw = 0; bowToHand(true); hero.overlay('Pistol_Aim_Neutral', { loop: true, speed: 1 }); AU.bowDraw(); }
      H.draw += dt * (H.buffs.rapid ? 6 : 1) * (H.buffs.haste ? 1.3 : 1);
      faceAimSoft(dt * 2);
      if (heroParts.bowModel) drawBow(heroParts.bowModel, clamp(H.draw / ST.draw, 0, 1));
      $('crosshair').style.opacity = 1; $('crosshair').style.transform = `scale(${1.6 - clamp(H.draw / ST.draw, 0, 1) * 0.7})`;
      if (H.buffs.rapid && H.draw >= 0.12) { fireBow(); hero.overlay('Pistol_Aim_Neutral', { loop: true }); }
    } else if (H.aiming) {
      H.aiming = false; fireBow(); $('crosshair').style.opacity = 0;
      later(() => { if (!H.aiming) bowToHand(false); }, 350);
    }
    const want = mv.clone().multiplyScalar(effSpeed());
    H.vel.lerp(want, 1 - Math.exp(-dt * 14));
    H.pos.addScaledVector(H.vel, dt);
    speed = H.vel.length(); if (G.tut) G.tut.moved += speed * dt;
    // sprinting costs 0.01% of max health every second — armour, shields and potions can't stop it
    if (sprinting() && speed > 1) { H.hp -= H.maxHp * 0.0001 * dt; H.sprintFx = (H.sprintFx || 0) + dt; if (H.sprintFx > 0.12) { H.sprintFx = 0; fx.dust(H.pos, 2, [0.4, 0.36, 0.3], 0.5); } if (H.hp <= 0 && G.state === 'mission') heroDie(); else if (H.hp <= 0) H.hp = 1; }
    if (speed > 0.3 && H.atk <= 0 && !H.aiming) { const ty = Math.atan2(H.vel.x, H.vel.z); H.yaw += angDiff(H.yaw, ty) * (1 - Math.exp(-dt * 14)); }
    if (H.aiming && H.atk <= 0) faceAimSoft(dt);
  }
  if (H.kv.lengthSq() > 0.01) { H.pos.addScaledVector(H.kv, dt); H.kv.multiplyScalar(Math.exp(-dt * 9)); }
  if (H.air) {
    H.jv -= 19 * dt; H.jy += H.jv * dt;
    if (H.jy <= 0) { H.jy = 0; H.jv = 0; H.air = false; hero.stopOne(); hero.play('Jump_Land', { speed: 2.2, fade: 0.05 }); fx.dust(H.pos, 10, [0.4, 0.36, 0.3], 0.7); AU.step(1, hero.armorWeight || 0); AU.step(0.8, hero.armorWeight || 0); }
  }
  level.collide(H.pos, H.r * H.scale, H.jy);
  // push out of living enemies
  for (const e of enemies) { if (e.dead) continue; const dx = H.pos.x - e.pos.x, dz = H.pos.z - e.pos.z, d = Math.hypot(dx, dz), m = H.r + e.r; if (d < m && d > 1e-3) { const k = (m - d) * 0.5; H.pos.x += dx / d * k; H.pos.z += dz / d * k; } }
  // footsteps
  H.stepAcc += speed * dt; if (H.stepAcc > (speed > 3 ? 1.05 : 0.75)) { H.stepAcc = 0; AU.step(Math.min(1, speed / 4), hero.armorWeight || 0); }
  hero.setSpeed(speed / H.scale);
  hero.update(dt);
  placeHero();
  // HUNTER gear smoulders
  if (eq('melee') && eq('melee').rarity === R.hunter && heroParts.melee && Math.random() < dt * 30) { heroParts.melee.getWorldPosition(tmpV); fx.glow.emit(tmpV.x + rnd(0.2), tmpV.y + Math.random() * 0.6, tmpV.z + rnd(0.2), rnd(0.2), 0.5, rnd(0.2), 0.8, 0.05, 0.01, 1, 0.5, 0.1, 1, -0.3, 1); }
  const mi = eq('melee');
  if (mi && mi.inf && heroParts.melee && Math.random() < dt * (6 + mi.inf.lvl * 8)) { heroParts.melee.getWorldPosition(tmpV); const c = new THREE.Color(INFUSIONS[mi.inf.id].hex); fx.glow.emit(tmpV.x + rnd(0.15), tmpV.y + 0.2 + Math.random() * 0.6, tmpV.z + rnd(0.15), rnd(0.2), mi.inf.id === 'frost' || mi.inf.id === 'venom' ? -0.2 : 0.5, rnd(0.2), 0.7, 0.05, 0.01, c.r, c.g, c.b, 1, mi.inf.id === 'venom' ? 2 : -0.3, 1); }
  if (H.buffs.shield && Math.random() < dt * 40) fx.glow.emit(H.pos.x + rnd(0.6), 0.2 + Math.random() * 1.8, H.pos.z + rnd(0.6), 0, 0.4, 0, 0.6, 0.08, 0.01, 1, 0.85, 0.3, 1, 0, 1);
  if (H.haste > 0 && speed > 1 && Math.random() < dt * 30) fx.dust(H.pos, 1, [0.6, 0.55, 0.3], 0.4);
  // interaction prompt
  const it = nearestInteract();
  const pr = $('prompt');
  if (it && !H.dead) { pr.innerHTML = `<kbd>F</kbd> ${it.label}`; pr.style.opacity = 1; } else pr.style.opacity = 0;
  AU.listener(H.pos.x, H.pos.z);
}
function faceAimSoft(dt) { const ty = Math.atan2(G.aimGround.x - H.pos.x, G.aimGround.z - H.pos.z); H.yaw += angDiff(H.yaw, ty) * (1 - Math.exp(-dt * 25)); }
function placeHero() { hero.pivot.position.copy(H.pos); hero.pivot.position.y = H.jy; hero.pivot.rotation.y = H.yaw; }

// room triggers: wake a room's monsters when the hunter comes close
function stepSpawns() {
  for (const sp of level.spawns) {
    if (sp.woke) continue;
    const rm = sp.room, c = level.roomCenter(rm);
    const inside = H.pos.x > (rm.x - 1) * TILE && H.pos.x < (rm.x + rm.w + 1) * TILE && H.pos.z > (rm.z - 1) * TILE && H.pos.z < (rm.z + rm.h + 1) * TILE;
    if (!inside) continue;
    sp.woke = true;
    const M = G.mission;
    if (rm.kind === 'boss') {
      if (M.boss) spawnFoe(M.boss, c, { rise: true, room: rm });
      else if (M.tutorial) spawnFoe('zombie', c, { rise: true, room: rm });
      else spawnFoe(sp.miniType || M.foes[Math.floor(Math.random() * M.foes.length)], c, { rise: true, room: rm, mini: true, guardian: true });
      for (let k = 0; k < (M.tutorial ? 1 : 2 + Math.min(4, G.diff)); k++) spawnFoe(M.foes[k % M.foes.length], sp.pts[k % sp.pts.length], { room: rm });
      continue;
    }
    if (sp.mini) later(() => { if (G.state === 'mission' && level === sp.lvl) spawnFoe(sp.mini, c.clone().add(new THREE.Vector3(rnd(1), 0, rnd(1))), { room: rm, mini: true }); }, 400);
    const n = M.tutorial ? 2 : Math.round(Math.min(12, 2 + rm.w * rm.h / 18 + M.map * 0.7 + M.n * 0.06 + Math.min(4, G.diff) * 0.6) * (rm.kind === 'treasure' ? 0.6 : 1));
    sp.pending = n;
    // staggered: monsters claw out of the floor over a second or two
    for (let k = 0; k < n; k++) later(() => {
      if (G.state !== 'mission' || level !== sp.lvl) return;
      const t = M.foes[Math.floor(Math.random() * M.foes.length)];
      spawnFoe(t, sp.pts[k % sp.pts.length].clone().add(new THREE.Vector3(rnd(0.5), 0, rnd(0.5))), { elite: !M.tutorial && Math.random() < 0.06 + G.diff * 0.02, room: rm });
      sp.pending--;
    }, k * 160 + Math.random() * 300);
    sp.lvl = level;
    AU.setIntensity(1);
  }
}
const sepV = V3(), dirV = V3();
function stepEnemies(dt) {
  flowT -= dt; if (flowT <= 0) { flowT = 0.25; level.updateFlow(H.pos); }
  let fighting = 0;
  // only three melee monsters may swing at once — the rest jostle and wait their turn
  G.attackers = 0; for (const e of enemies) if (!e.dead && e.state === 'attack' && !e.F.ranged && !e.F.boss) G.attackers++;
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i], F = e.F;
    e.t += dt;
    if (e.flash > 0) { e.flash -= dt * 6; setFlash(e, Math.max(0, e.flash)); }
    if (e.dead) {
      e.deadT += dt;
      // the corpse slides with the blow, scraping to a stop, and stays a while before sinking into the floor
      if (e.kv.lengthSq() > 0.001) { e.pos.addScaledVector(e.kv, dt); e.kv.multiplyScalar(Math.exp(-dt * 5)); level.collide(e.pos, e.r * 0.7); if (Math.random() < dt * 20) fx.dust(e.pos, 1, [0.32, 0.28, 0.22], 0.4); }
      if (e.fallYaw !== undefined) e.yaw += angDiff(e.yaw, e.fallYaw) * (1 - Math.exp(-dt * 14));
      e.pivot.position.x = e.pos.x; e.pivot.position.z = e.pos.z; e.pivot.rotation.y = e.yaw;
      if (e.body) e.body.update(dt);
      if (e.spider) { e.spider.body.rotation.z = Math.min(Math.PI, e.deadT * 6); e.spider.update(dt, e.pos, e.yaw, 0); }
      const corpses = enemies.length > 26 ? 3 : 7;
      if (e.deadT > corpses) e.pivot.position.y -= dt * 0.6;
      if (e.deadT > corpses + 2.5) { releaseFoe(e); enemies.splice(i, 1); }
      continue;
    }
    const toH = dirV.subVectors(H.pos, e.pos).setY(0), dist = toH.length();
    if (e.state !== 'rise' && dist < 18) fighting++;
    // status
    if (e.burn > 0) { e.burn -= dt; e.hp -= e.burnDps * dt; if (Math.random() < dt * 20) fx.fire(e.pos.clone().setY(1 + Math.random()), 1, 0.7); if (e.hp <= 0) { killEnemy(e, null); continue; } }
    if (e.poison > 0) { e.poison -= dt; e.hp -= e.poisonDps * dt; if (e.poison <= 0) e.poisonDps = 0; if (Math.random() < dt * 10) fx.glow.emit(e.pos.x + rnd(0.3), 0.5 + Math.random() * 1.2 * (e.F.scale || 1), e.pos.z + rnd(0.3), 0, 0.6, 0, 0.8, 0.06, 0.02, 0.4, 1, 0.2, 0.8, -0.2, 1); if (e.hp <= 0) { killEnemy(e, null); continue; } }
    if (e.slow > 0) { e.slow -= dt; if (Math.random() < dt * 8) fx.frost(e.pos, 1, 0.5); }
    if (e.stun > 0) e.stun -= dt;
    if (H.vortex && H.vortex.t > 0) { const d = tmpV.subVectors(H.vortex.p, e.pos).setY(0); const l = d.length(); if (l < 7.5 && l > 0.4) e.kv.addScaledVector(d.normalize(), dt * (F.boss ? 3 : 22)); }
    const slowK = e.slow > 0 ? 1 - (e.slowK || 0.4) : 1;
    let spd = 0;
    if (e.state === 'rise') {
      const k = Math.min(1, e.t / (F.spider ? 0.9 : 1.0));
      e.pivot.position.y = e.riseY * (1 - k) * (F.spider ? 1 : 1);
      if (!F.spider && Math.random() < dt * 20) fx.dust(e.pos, 1, [0.3, 0.26, 0.2], 0.6);
      if (k >= 1) { e.state = 'chase'; e.cd = Math.max(e.cd, 0.6 + Math.random() * 0.8); e.pivot.position.y = 0; if (F.spider) AU.hiss(e.pos); else if (Math.random() < 0.5) AU.groan(e.pos); }
    } else if (e.stun > 0 || e.stagger > 0) {
      e.stagger -= dt;
    } else if (e.state === 'attack') {
      e.atkT += dt;
      if (!F.spider) e.yaw += angDiff(e.yaw, Math.atan2(toH.x, toH.z)) * (1 - Math.exp(-dt * (e.atkT < e.atkDur * F.hitAt * 0.7 ? (F.shield ? 3 : 6) : 1)));
      // melee monsters step into the blow while winding up (a real swing carries the body forward)
      if (!F.ranged && e.atkT < e.atkDur * F.hitAt && dist > F.reach * 0.7 && !H.dead) {
        const lunge = F.spd * (F.spider ? 0.9 : F.boss ? 0.45 : 0.5) * slowK;
        e.pos.x += Math.sin(e.yaw) * lunge * dt; e.pos.z += Math.cos(e.yaw) * lunge * dt; spd = lunge;
      }
      if (!e.atkHitDone && e.atkT >= e.atkDur * F.hitAt) { e.atkHitDone = true; enemyStrike(e, dist); }
      if (e.atkT >= e.atkDur) { e.state = 'chase'; e.cd = F.cd * (0.8 + Math.random() * 0.4); }
    } else if (e.leap) {
      const L = e.leap; L.t += dt; const k = Math.min(1, L.t / L.dur);
      e.pos.lerpVectors(L.from, L.to, k); e.pivot.position.y = Math.sin(k * Math.PI) * L.h;
      if (k >= 1) { e.leap = null; e.pivot.position.y = 0; fx.dust(e.pos, 10, [0.35, 0.3, 0.25], 0.8 * (F.size || 1)); if (Math.hypot(H.pos.x - e.pos.x, H.pos.z - e.pos.z) < 1.0 * (F.size || 1) + H.r * H.scale && H.jy < 0.6 && !dodged(e)) hurtHero(e.dmg * 1.2, e, e.pos); if (F.boss) { fx.shock(e.pos, 0x8a7a5a, 5); G.shake = 0.5; AU.slam(e.pos); } e.cd = F.cd; }
    } else {
      // chase / keep distance
      e.cd -= dt;
      const sees = dist < 22 && level.sees(e.pos, H.pos);
      let mvDir = null;
      if (F.ranged) {
        if (sees && dist < F.range) {
          // back off to their favourite range, but not when cornered (and never faster than a walk)
          if (dist < F.keep - 1 && dist > 3.2) { mvDir = tmpV2.copy(toH).normalize().multiplyScalar(-0.55); if (!level.open(e.pos.x + mvDir.x * 2, e.pos.z + mvDir.z * 2)) mvDir = null; }
          else if (dist > F.keep + 1.5) mvDir = tmpV2.copy(toH).normalize();
          if (e.cd <= 0 && !H.dead) startEnemyAttack(e);
        } else mvDir = sees ? tmpV2.copy(toH).normalize() : level.flowDir(e.pos, tmpV2);
      } else {
        if (dist < F.reach + H.r * 0.5 && e.cd <= 0 && !H.dead && (F.boss || G.attackers < 3)) { startEnemyAttack(e); G.attackers++; }
        else if (F.leap && e.cd <= 0 && dist > 2.5 && dist < 7 && sees && !H.dead && Math.random() < dt * 2) startLeap(e);
        else if (dist > F.reach * 0.8) mvDir = sees && dist < 10 ? tmpV2.copy(toH).normalize() : level.flowDir(e.pos, tmpV2) || (sees ? tmpV2.copy(toH).normalize() : null);
      }
      if (H.dead) mvDir = null;
      // boss specials
      if (F.boss) bossSpecials(e, dt, dist, sees);
      if (mvDir) {
        spd = F.spd * slowK * (e.enraged ? 1.4 : 1);
        e.vel.lerp(sepV.copy(mvDir).multiplyScalar(spd), 1 - Math.exp(-dt * 8));
        // shield guards turn slowly behind their shield — that's the way round them
        const turn = F.shield ? Math.min(2.2 * dt, 1) : 1 - Math.exp(-dt * 8);
        if (F.shield) { const want = Math.atan2(toH.x, toH.z), dd = angDiff(e.yaw, want); e.yaw += clamp(dd, -2.2 * dt, 2.2 * dt); }
        else e.yaw += angDiff(e.yaw, Math.atan2(F.ranged && dist < F.range && sees ? toH.x : e.vel.x, F.ranged && dist < F.range && sees ? toH.z : e.vel.z)) * turn;
      } else { e.vel.multiplyScalar(Math.exp(-dt * 10)); if (dist < 25) { const dd = angDiff(e.yaw, Math.atan2(toH.x, toH.z)); e.yaw += F.shield ? clamp(dd, -2.2 * dt, 2.2 * dt) : dd * (1 - Math.exp(-dt * 6)); } }
      e.pos.addScaledVector(e.vel, dt);
      spd = e.vel.length();
      e.groanT -= dt; if (e.groanT <= 0 && dist < 16) { e.groanT = 4 + Math.random() * 7; F.spider ? AU.chitter(e.pos) : (F.undead || F.kit) && AU.groan(e.pos, F.kit === 'brute' ? 'brute' : 'zombie', F.boss ? 0.6 : 1); }
    }
    // knockback, separation
    if (e.kv.lengthSq() > 0.001) { e.pos.addScaledVector(e.kv, dt); e.kv.multiplyScalar(Math.exp(-dt * 7)); }
    for (let j = 0; j < enemies.length; j++) {
      const o = enemies[j]; if (o === e || o.dead) continue;
      const dx = e.pos.x - o.pos.x, dz = e.pos.z - o.pos.z, d = Math.hypot(dx, dz), m = (e.r + o.r) * 0.9;
      if (d < m && d > 1e-3) { const k = (m - d) * 0.5; e.pos.x += dx / d * k; e.pos.z += dz / d * k; }
    }
    { const dx = e.pos.x - H.pos.x, dz = e.pos.z - H.pos.z, d = Math.hypot(dx, dz), m = e.r + H.r * 0.8; if (d < m && d > 1e-3 && !e.leap) { e.pos.x = H.pos.x + dx / d * m; e.pos.z = H.pos.z + dz / d * m; } }
    if (!e.leap) level.collide(e.pos, e.r * 0.9);
    // animate
    e.pivot.position.x = e.pos.x; e.pivot.position.z = e.pos.z; e.pivot.rotation.y = e.yaw;
    if (e.body) { e.body.setSpeed(spd / (F.scale || 1)); e.body.update(dt * (e.slow > 0 ? 0.6 : 1) * (e.stun > 0 ? 0.2 : 1)); }
    if (e.spider) e.spider.update(dt, e.pos, e.yaw, spd, e.state === 'attack' ? Math.sin(Math.min(1, e.atkT / e.atkDur) * Math.PI) : e.leap ? 0.6 : 0);
    if (e.aura) e.aura.material.opacity = 0.45 + Math.sin(G.t * 6) * 0.15;
    // a giant shakes the ground with every stride
    if (F.giant && spd > 0.3) { e.strideT = (e.strideT || 0) + spd * dt; if (e.strideT > 2.4) { e.strideT = 0; G.shake = Math.max(G.shake, 0.35); AU.slam(e.pos); fx.dust(e.pos, 14, [0.3, 0.27, 0.24], 2); } }
    // the shield drops to the side while the guard swings or reels — the moment to strike
    if (e.body && e.body.shield) { const open = e.state === 'attack' || e.stun > 0 || e.state === 'rise'; const sh = e.body.shield; const k = 1 - Math.exp(-dt * 10); sh.position.x = lerp(sh.position.x, open ? 0.26 : 0.1, k); sh.position.z = lerp(sh.position.z, open ? 0.12 : 0.34, k); sh.position.y = lerp(sh.position.y, open ? -0.32 : 0, k); sh.rotation.y = lerp(sh.rotation.y, open ? 1.2 : 0, k); }
    if (e.mark && Math.random() < dt * 6) fx.glow.emit(e.pos.x, 2.3 * (F.scale || 1), e.pos.z, 0, 0.2, 0, 0.5, 0.18, 0.05, 1, 0.6, 0.1, 1, 0, 1);
  }
  const bar = G.boss && !G.boss.dead ? G.boss : enemies.find(o => o.F.mini && !o.dead && o.state !== 'rise' && o.pos.distanceTo(H.pos) < 18);
  $('boss').classList.toggle('hidden', !bar); $('boss').classList.toggle('minib', !!(bar && bar.F.mini));
  if (bar) { $('bossName').textContent = bar.F.name; $('bossFill').style.width = (Math.max(0, bar.hp / bar.maxHp) * 100) + '%'; }
  if (!G.boss || G.boss.dead) AU.setIntensity(fighting > 0 ? Math.min(1.3, 0.6 + fighting * 0.12) : 0);
}
function setFlash(e, k) {
  if (e.mats) for (const m of e.mats) if (m.emissive && !m.userData.keepEmissive) { if (m.userData.e0 === undefined) { m.userData.e0 = m.emissive.getHex(); m.userData.ei0 = m.emissiveIntensity; } if (k > 0) { m.emissive.setRGB(k * 0.8, k * 0.75, k * 0.7); m.emissiveIntensity = 1; } else { m.emissive.setHex(m.userData.e0); m.emissiveIntensity = m.userData.ei0; } }
  if (e.spider) e.spider.pivot.traverse(o => { if (o.isMesh && o.material.emissive && o.material.emissiveIntensity < 2) o.material.emissive.setRGB(k * 0.6, k * 0.6, k * 0.6); });
}
function startEnemyAttack(e) {
  const F = e.F;
  e.state = 'attack'; e.atkT = 0; e.atkHitDone = false;
  if (F.spider) { e.atkDur = 0.55; AU.hiss(e.pos); return; }
  const clip = F.atk[Math.floor(Math.random() * F.atk.length)];
  const base = PROTO.clips[clip].duration;
  const speed = F.ranged ? 1.2 : (F.boss ? 1.0 : 1.15);
  if (F.ranged) e.atkDur = e.body.overlay(clip, { speed }) ; else e.atkDur = e.body.play(clip, { speed, fade: 0.1 });
  e.atkClip = clip;
  if (F.boss && !F.ranged) { fx.ring(e.pos, 0xff4020, 20, 0.5); }
}
function enemyStrike(e, dist) {
  const F = e.F;
  if (F.ranged) {
    const from = e.pos.clone().setY(1.4 * (F.scale || 1)); const to = H.pos.clone().setY(1.1);
    // lead the target a little
    to.addScaledVector(H.vel, dist / 20);
    const n = F.volley && Math.random() < 0.6 ? F.volley : 1;
    for (let k = 0; k < n; k++) {
      const dir = to.clone().sub(from).setY(0).normalize(); const a = Math.atan2(dir.x, dir.z) + (n > 1 ? (k / (n - 1) - 0.5) * 0.7 : 0);
      dir.set(Math.sin(a), 0, Math.cos(a));
      if (F.ranged === 'arrow') { const m = arrowModel(); m.position.copy(from); m.lookAt(from.clone().add(dir)); scene.add(m); projectiles.push({ kind: 'arrow', hero: false, mesh: m, pos: from.clone(), vel: dir.multiplyScalar(24), dmg: e.dmg, life: 2, src: e }); AU.bowShot(0.6); }
      else { const m = fireballMesh(F.boss ? 0.35 : 0.22); m.position.copy(from); scene.add(m); projectiles.push({ kind: 'fire', hero: false, mesh: m, pos: from.clone(), vel: dir.multiplyScalar(F.boss ? 13 : 11), dmg: e.dmg, life: 2.5, src: e }); AU.fireball(e.pos); }
    }
    return;
  }
  if (F.slam) {
    const p = e.pos.clone().add(new THREE.Vector3(Math.sin(e.yaw), 0, Math.cos(e.yaw)).multiplyScalar(F.reach * 0.6));
    fx.shock(p, 0xa08a6a, F.slam, 0.4); fx.dust(p, 20, [0.35, 0.3, 0.25], 1.2 * (F.scale || 1)); AU.slam(p); G.shake = Math.max(G.shake, F.boss ? 0.5 : 0.25);
    if (Math.hypot(H.pos.x - p.x, H.pos.z - p.z) - H.r * H.scale < F.slam * 0.75 && H.jy < 0.35) { if (!dodged(e)) hurtHero(e.dmg, e, p); }
    for (const b of level.breakables) if (!b.dead && Math.hypot(b.x - p.x, b.z - p.z) < F.slam * 0.75) breakIt(b);
    return;
  }
  // the strike lands on whatever is inside its reach and arc right now — step back or roll through it
  const half = F.spider ? 0.75 : e.atkClip === 'Zombie_Scratch' ? 0.8 : 1.0;
  if (heroInStrike(e, F.reach + 0.15, half)) { if (!dodged(e)) hurtHero(e.dmg, e, e.pos); }
  else AU.swing(0, 0.8);
}
// rolling through a blow that would have landed: a perfect dodge slows time and readies a counter-attack
function dodged(e) {
  if (H.roll <= 0 || H.inv <= 0) return false;
  if (G.t - H.pdT > 1.2) {
    H.pdT = G.t; H.counter = 2.2; G.slow = 0.55;
    num(H.pos.clone().setY(2.4), 'PERFECT DODGE', 'crit', '#ffd060');
    fx.sparkle(H.pos.clone().setY(1), 0xffd060, 24, 1.2, 1.5, 0.8); AU.perfect();
  }
  return true;
}
function startLeap(e) {
  const to = H.pos.clone(); const from = e.pos.clone();
  e.leap = { from, to, t: 0, dur: 0.55 * Math.sqrt(from.distanceTo(to) / 5) + 0.15, h: 1.4 * (e.F.size || 1) };
  e.yaw = Math.atan2(to.x - from.x, to.z - from.z);
  AU.hiss(e.pos);
}
function bossSpecials(e, dt, dist, sees) {
  const F = e.F;
  e.special -= dt; e.summonT -= dt;
  const frac = e.hp / e.maxHp;
  if (F.storm && frac < 0.3 && !e.enraged) { e.enraged = true; banner(F.name, 'is enraged!'); AU.bossRoar(e.pos, 0.8); for (const m of e.mats) if (m.emissive) m.userData.keepEmissive = false; }
  if (F.summon && e.summonT <= 0 && enemies.filter(o => !o.dead && !o.F.boss).length < 8) {
    e.summonT = F.spider ? 10 : 14; const n = (F.spider ? 3 : 2) + G.diff;
    for (let k = 0; k < n; k++) { const a = Math.random() * 6.28; const p = e.pos.clone().add(new THREE.Vector3(Math.cos(a) * 3.5, 0, Math.sin(a) * 3.5)); if (level.open(p.x, p.z)) spawnFoe(F.summon, p, { room: e.room }); }
    if (!F.spider) { e.body.play('Spell_Simple_Shoot', { speed: 1 }); AU.bossRoar(e.pos, 1.2); }
  }
  if (e.special <= 0 && e.state !== 'attack') {
    e.special = 6 + Math.random() * 4;
    if (F.nova === 'fire') { // ring of fireballs
      for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a)); const m = fireballMesh(0.28); const p = e.pos.clone().setY(1.2); m.position.copy(p); scene.add(m); projectiles.push({ kind: 'fire', hero: false, mesh: m, pos: p, vel: dir.multiplyScalar(8), dmg: e.dmg * 0.8, life: 3, src: e }); }
      AU.fireball(e.pos); e.body.play('Spell_Simple_Shoot', { speed: 1.1 }); flash(e.pos, 0xff6a20, 60, 0.5);
    }
    if (F.nova === 'frost') {
      fx.frost(e.pos, 150, 7); fx.shock(e.pos, 0xbfe8ff, 8, 0.7); AU.magic('frost'); flash(e.pos, 0x9fd8ff, 60, 0.5);
      if (dist < 7.5) { hurtHero(e.dmg * 0.6, e); H.chill = 3; }
    }
    if (F.blink && Math.random() < 0.6) {
      const rm = e.room; for (let t = 0; t < 10; t++) { const p = new THREE.Vector3((rm.x + 1 + Math.random() * (rm.w - 2)) * TILE, 0, (rm.z + 1 + Math.random() * (rm.h - 2)) * TILE); if (level.open(p.x, p.z) && p.distanceTo(H.pos) > 6) { fx.smoke(e.pos, 14, [0.08, 0.04, 0.04], 1.5); fx.burst(e.pos.clone().setY(1), 0xff6a20, 30, 3); e.pos.copy(p); fx.burst(p.clone().setY(1), 0xff6a20, 30, 3); break; } }
    }
    if (F.storm) { // lightning strikes chase the hunter
      for (let k = 0; k < (e.enraged ? 6 : 4); k++) later(() => { if (e.dead || G.state !== 'mission') return; const p = H.pos.clone().add(new THREE.Vector3(rnd(1.2), 0, rnd(1.2))); telegraph(p, 1.6, 0.8, () => { fx.bolt(p.clone().setY(10), p.clone().setY(0.1), 0xff8a5a, 0.3); flash(p, 0xff8a5a, 60, 0.25); AU.lightning(p); if (H.pos.distanceTo(p) < 1.7) hurtHero(e.dmg * 0.7, null); }); }, k * 450);
    }
    if (F.web) { // web shots that slow
      for (let k = 0; k < 3; k++) { const dir = new THREE.Vector3().subVectors(H.pos, e.pos).setY(0).normalize(); const a = Math.atan2(dir.x, dir.z) + (k - 1) * 0.3; dir.set(Math.sin(a), 0, Math.cos(a)); const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshStandardMaterial({ color: 0xe8e8e0, roughness: 0.9 })); const p = e.pos.clone().setY(0.9); m.position.copy(p); scene.add(m); projectiles.push({ kind: 'web', hero: false, mesh: m, pos: p, vel: dir.multiplyScalar(12), dmg: e.dmg * 0.4, life: 2, src: e }); }
    }
    if (F.charge && dist > 5 && sees) { e.leap = { from: e.pos.clone(), to: H.pos.clone().sub(e.pos).setY(0).setLength(Math.max(0, dist - 1.5)).add(e.pos), t: 0, dur: 0.5, h: 0.2 }; e.body.play('Sword_Regular_C', { speed: 1.3 }); fx.dust(e.pos, 14, [0.4, 0.4, 0.45], 1); }
  }
}
const telegraphs = [];
function telegraph(p, r, t, fn) {
  const m = new THREE.Mesh(new THREE.RingGeometry(r * 0.9, r, 40), new THREE.MeshBasicMaterial({ color: 0xff3a1a, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(p.x, 0.05, p.z); scene.add(m);
  const fill = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ color: 0xff3a1a, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false })); fill.rotation.x = -Math.PI / 2; fill.position.set(p.x, 0.04, p.z); scene.add(fill);
  telegraphs.push({ m, fill, t, max: t, fn });
}
const fireTex = glowSprite('255,150,60');
function fireballMesh(r) {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(r * 0.6, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe0a0 })); g.add(core);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: fireTex, color: 0xff7a20, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); s.scale.setScalar(r * 5); g.add(s);
  return g;
}

function stepProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i]; p.life -= dt;
    if (p.stuck) { if (p.life <= 0) { if (p.mesh.parent) p.mesh.parent.remove(p.mesh); projectiles.splice(i, 1); } continue; }
    if (p.kind === 'meteor') {
      p.pos.addScaledVector(p.vel, dt); p.mesh.rotation.x += dt * 5; fx.fire(p.pos, 3, 1.5); fx.smoke(p.pos, 1, [0.1, 0.08, 0.06], 0.8);
      if (p.life <= 0) { explodeAt(p.target, p.dmg, 3.5, 0xff6a20); for (const e of enemies) if (!e.dead && e.pos.distanceTo(p.target) < 3.5) { e.burn = 3; e.burnDps = p.dmg * 0.15; } scene.remove(p.mesh); projectiles.splice(i, 1); }
      continue;
    }
    p.vel.y -= (p.kind === 'arrow' ? 1.5 : 0) * dt;
    const step = p.vel.length() * dt, n = Math.max(1, Math.ceil(step / 0.3));
    let done = false;
    for (let s = 0; s < n && !done; s++) {
      const ax = p.pos.x, az = p.pos.z;
      p.pos.addScaledVector(p.vel, dt / n);
      if (p.kind === 'fire' && Math.random() < 0.6) fx.fire(p.pos, 1, 0.6);
      if (p.fire && Math.random() < 0.5) fx.fire(p.pos, 1, 0.4);
      if (!level.open(p.pos.x, p.pos.z) || p.pos.y < 0.05) {
        if (p.kind === 'arrow') { p.stuck = true; p.life = 4; AU.arrowHit(p.pos, true); fx.sparks(p.pos, 4, 0xffd0a0, 1.5); if (p.fire) explodeAt(p.pos, p.dmg * 0.6, 2, 0xff6a20, p.hero); }
        else { if (p.kind === 'fire') { fx.burst(p.pos, 0xff7a20, 16, 2); fx.smoke(p.pos, 3); AU.explode(p.pos, 0.3); } scene.remove(p.mesh); projectiles.splice(i, 1); }
        done = true; break;
      }
      if (p.hero) {
        for (const e of enemies) {
          if (!hittable(e) || p.hit.has(e)) continue;
          // swept test against the hurtbox (the arrow can't skip through a thin monster between frames).
          // From this camera an arrow over a spider's back reads as a hit, so the height allowance is generous.
          const hb = hurtbox(e); let c = null;
          for (let k = 0; k < hb.n && !c; k++) if (p.pos.y < hb[k].y1 + 1.0 && segTouches(ax, az, p.pos.x, p.pos.z, hb[k].x, hb[k].z, hb[k].r + 0.08)) c = hb[k];
          if (c) {
            p.hit.add(e);
            const res = hitEnemy(e, p.dmg, { crit: p.crit, src: 'arrow', item: p.item, dir: p.vel.clone().setY(0).normalize(), knock: 1.5 + perk(p.item, 'knock') * 5 });
            if (res === 'blocked') { p.vel.set(-p.vel.x * 0.25 + rnd(2), 3, -p.vel.z * 0.25 + rnd(2)); p.mesh.rotation.z += 1; p.life = 0.6; p.hero = false; p.dead = true; done = true; break; }
            AU.arrowHit(p.pos);
            if (p.fire) { e.burn = 3; e.burnDps = Math.max(e.burnDps, p.dmg * 0.4); explodeAt(p.pos, p.dmg * 0.6, 2, 0xff6a20); }
            if (p.ric && Math.random() < p.ric) { const nx = enemies.find(o => !o.dead && !p.hit.has(o) && o.pos.distanceTo(p.pos) < 9); if (nx) { const d = nx.pos.clone().sub(p.pos).setY(0).normalize(); p.vel.copy(d.multiplyScalar(p.vel.length())); p.mesh.lookAt(p.pos.clone().add(p.vel)); continue; } }
            if (p.pierce > 0) { p.pierce--; continue; }
            stickArrow(p, e, c); projectiles.splice(i, 1); done = true; break;
          }
        }
        if (!done) for (const b of level.breakables) { if (!b.dead && p.pos.y < 1.1 && segTouches(ax, az, p.pos.x, p.pos.z, b.x, b.z, b.r + 0.05)) { breakIt(b); scene.remove(p.mesh); projectiles.splice(i, 1); done = true; break; } }
        if (!done) for (const d of G.dummies || []) if (p.pos.y < 2.1 && segTouches(ax, az, p.pos.x, p.pos.z, d.pos.x, d.pos.z, d.target ? 0.55 : 0.4)) {
          hitDummy(d, p.dmg * dmgMult(null), p.crit, p.pos);
          if (d.target) { const dist = Math.hypot(p.pos.x - d.pos.x, Math.abs(p.pos.y - 1.35)); if (dist < 0.14) num(d.pos.clone().setY(2.6), 'BULLSEYE!', 'crit', '#ffd040'); }
          p.stuck = true; p.life = 6; if (d.moving || d.wob !== undefined) { d.obj.attach(p.mesh); } done = true; break;
        }
        if (!done) for (const b of G.boxes || []) if (!b.dead && p.pos.y < 1 && segTouches(ax, az, p.pos.x, p.pos.z, b.x, b.z, b.r)) { smashBox(b); scene.remove(p.mesh); projectiles.splice(i, 1); done = true; break; }
      } else {
        if (!p.dead && !H.dead && p.pos.y < H.jy + 1.9 * H.scale && p.pos.y > H.jy - 0.1 && segTouches(ax, az, p.pos.x, p.pos.z, H.pos.x, H.pos.z, H.r * H.scale + (p.kind === 'arrow' ? 0.06 : 0.15))) {
          // rolling: the shot passes straight through
          if (H.roll > 0 && H.inv > 0) { if (!p.grazed) { p.grazed = true; dodged(p.src || { pos: p.pos }); } continue; }
          hurtHero(p.dmg, p.src, p.pos);
          if (p.kind === 'fire') { fx.burst(p.pos, 0xff7a20, 16, 2); AU.explode(p.pos, 0.3); }
          if (p.kind === 'web') { H.chill = 2.5; fx.dust(p.pos, 8, [0.9, 0.9, 0.85], 0.6); }
          scene.remove(p.mesh); projectiles.splice(i, 1); done = true; break;
        }
        // a fireball that meets a powder keg sets it off
        if (p.kind === 'fire') for (const b of level.breakables) if (!b.dead && b.kind === 'powder' && segTouches(ax, az, p.pos.x, p.pos.z, b.x, b.z, b.r + 0.15)) { breakIt(b); fx.burst(p.pos, 0xff7a20, 16, 2); scene.remove(p.mesh); projectiles.splice(i, 1); done = true; break; }
        if (done) break;
      }
    }
    if (done) continue;
    if (p.kind === 'arrow') p.mesh.lookAt(tmpV.copy(p.pos).add(p.vel));
    if (p.life <= 0) { scene.remove(p.mesh); projectiles.splice(i, 1); }
  }
  for (let i = telegraphs.length - 1; i >= 0; i--) {
    const T = telegraphs[i]; T.t -= dt; const k = 1 - T.t / T.max; T.fill.scale.setScalar(k); T.m.material.opacity = 0.4 + Math.sin(G.t * 30) * 0.2;
    if (T.t <= 0) { scene.remove(T.m, T.fill); T.fn(); telegraphs.splice(i, 1); }
  }
}
function stepDrops(dt) {
  const mag = H.buffs.magnet ? 22 : 3.2;
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i]; d.t += dt;
    if (d.vel) {
      d.vel.y -= 16 * dt; d.pos.addScaledVector(d.vel, dt);
      const fy = d.kind === 'gear' ? 0.02 : d.kind === 'dia' || d.kind === 'emr' ? 0.14 : 0.25;
      if (d.pos.y < fy) { d.pos.y = fy; d.vel.y *= -0.35; d.vel.x *= 0.6; d.vel.z *= 0.6; if (Math.abs(d.vel.y) < 0.6) d.vel = null; }
    }
    if (!d.settled) { const y = d.pos.y; level.collide(d.pos, d.kind === 'gear' ? 0.45 : 0.2); d.pos.y = y; if (!d.vel) d.settled = true; }
    if (d.kind === 'dia' || d.kind === 'emr') { d.mesh.rotation.y += dt * 3; }
    else if (d.kind === 'power') { d.mesh.position.y = 0.6 + Math.sin(G.t * 3 + i) * 0.15; d.mesh.rotation.y += dt * 2; }
    else if (d.kind === 'gear') { d.mesh.children[0].rotation.z += dt * 0.6; if (d.item.rarity === R.hunter && Math.random() < dt * 30) fx.glow.emit(d.pos.x + rnd(0.3), 0.2, d.pos.z + rnd(0.3), 0, 1, 0, 1, 0.07, 0.01, 1, 0.55, 0.1, 1, -0.4, 0.5); }
    const dist = Math.hypot(H.pos.x - d.pos.x, H.pos.z - d.pos.z);
    if (H.dead || d.t < 0.5) continue;
    if ((d.kind === 'dia' || d.kind === 'emr' || d.kind === 'arrows' || d.kind === 'food') && dist < mag) { d.pos.x = lerp(d.pos.x, H.pos.x, Math.min(1, dt * 10)); d.pos.z = lerp(d.pos.z, H.pos.z, Math.min(1, dt * 10)); d.pos.y = lerp(d.pos.y, 1, dt * 6); }
    if (dist < (d.kind === 'gear' ? 1.25 : 0.95)) pickup(d);
  }
}
function stepArtifacts(dt) {
  if (H.totem) { H.totem.t -= dt; H.totem.mesh.rotation.y += dt; if (H.pos.distanceTo(H.totem.pos) < 4) { H.totemAcc = (H.totemAcc || 0) + H.totem.heal * dt; if (H.totemAcc > 1) { healHero(H.totemAcc); H.totemAcc = 0; } if (Math.random() < dt * 10) fx.sparkle(H.pos.clone().setY(0.5), 0x7aff8a, 2); } if (H.totem.t <= 0) { scene.remove(H.totem.mesh); H.totem = null; } }
  if (H.spirit) {
    const S = H.spirit; S.t -= dt; S.fire -= dt;
    const tgt = H.pos.clone().add(new THREE.Vector3(Math.cos(G.t * 1.5) * 1.4, 2.3 + Math.sin(G.t * 3) * 0.2, Math.sin(G.t * 1.5) * 1.4));
    S.pos.lerp(tgt, 1 - Math.exp(-dt * 6)); S.mesh.position.copy(S.pos);
    if (Math.random() < dt * 20) fx.glow.emit(S.pos.x, S.pos.y, S.pos.z, rnd(0.2), rnd(0.2), rnd(0.2), 0.5, 0.15, 0.02, 0.5, 0.85, 1, 1, 0, 1);
    if (S.fire <= 0) { const e = enemies.filter(o => !o.dead && o.state !== 'rise' && o.pos.distanceTo(H.pos) < 12).sort((a, b) => a.pos.distanceTo(H.pos) - b.pos.distanceTo(H.pos))[0]; if (e) { S.fire = 0.7; fx.bolt(S.pos.clone(), e.pos.clone().setY(1.2), 0x7ad8ff, 0.15); hitEnemy(e, S.dmg, { src: 'magic', noPerks: true, color: '#9fe8ff' }); } }
    if (S.t <= 0) { scene.remove(S.mesh); H.spirit = null; }
  }
  if (H.blades) {
    const B = H.blades; B.t -= dt; B.tick -= dt; B.g.position.copy(H.pos).setY(1.0); B.g.rotation.y += dt * 7;
    if (B.tick <= 0) { B.tick = 0.3; for (const e of enemies) { if (e.dead) continue; const d = e.pos.distanceTo(H.pos); if (d < 2.6 + e.r && d > 1.2) hitEnemy(e, B.dmg, { src: 'magic', noPerks: true, dir: tmpV.subVectors(e.pos, H.pos).setY(0).normalize().clone(), knock: 3, color: '#e0e0ff' }); } }
    if (B.t <= 0) { scene.remove(B.g); H.blades = null; }
  }
  if (H.vortex) { const V = H.vortex; V.t -= dt; for (let k = 0; k < 6; k++) { const a = Math.random() * 6.28, r = 1 + Math.random() * 6; fx.glow.emit(V.p.x + Math.cos(a) * r, 0.3 + Math.random(), V.p.z + Math.sin(a) * r, -Math.cos(a) * r * 2, 0, -Math.sin(a) * r * 2, 0.4, 0.1, 0.02, 0.7, 0.4, 1, 1, 0, 0); } V.tick = (V.tick || 0) - dt; if (V.tick <= 0) { V.tick = 0.5; for (const e of enemies) if (!e.dead && e.pos.distanceTo(V.p) < 3) hitEnemy(e, V.dmg, { src: 'magic', noPerks: true, color: '#c08aff' }); } if (V.t <= 0) H.vortex = null; }
  if (H.chill > 0) { H.chill -= dt; H.vel.multiplyScalar(Math.exp(-dt * 6)); }
}
function stepWorld(dt) {
  // torch light pool → nearest torches; flicker
  torchT -= dt;
  if (torchT <= 0 && level) { torchT = 0.2; const list = level.torches.slice().sort((a, b) => a.p.distanceToSquared(H.pos) - b.p.distanceToSquared(H.pos)); G.nearTorches = list.slice(0, torchLights.length); }
  if (G.nearTorches) G.nearTorches.forEach((T, i) => {
    const l = torchLights[i]; const fl = 0.82 + Math.sin(G.t * 11 + T.ph) * 0.06 + Math.sin(G.t * 23 + T.ph * 2) * 0.05 + Math.random() * 0.06;
    l.position.copy(T.p).add(T.forge ? tmpV.set(0, 0, 0) : tmpV.set(0, 0.1, 0)); l.intensity = (T.brazier ? 60 : T.forge ? 22 : 14) * fl; l.distance = T.brazier ? 20 : T.forge ? 9 : 13;
    if (T.fl) T.fl.scale.set(T.base * (0.9 + fl * 0.15), T.base * 1.5 * fl, 1);
    if (T.halo) T.halo.scale.setScalar(2.6 * (0.9 + fl * 0.12));
  });
  for (const T of (level ? level.torches : [])) { if (T.fl && Math.random() < dt * 3) fx.glow.emit(T.p.x + rnd(0.05), T.p.y + 0.25, T.p.z + rnd(0.05), rnd(0.15), 0.8, rnd(0.15), 0.8, 0.03, 0.005, 1, 0.6, 0.2, 1, -0.2, 0.5); if (T.forge && Math.random() < dt * (T.brazier ? 45 : 20)) fx.fire(T.brazier ? T.p.clone().setY(1.45) : T.p, T.brazier ? 2 : 1, T.brazier ? 1.6 : 0.8); }
  // dust hanging in the air, only seen where light catches it
  if (level && G.state !== 'title') for (let k = 0; k < 2; k++) if (Math.random() < dt * 14) {
    const x = H.pos.x + rnd(8), z = H.pos.z + rnd(6) - 1, y = 0.3 + Math.random() * 2.6;
    if (level.open(x, z)) { const w = G.state === 'hall' ? [1, 0.82, 0.55] : [0.75, 0.68, 0.55]; fx.glow.emit(x, y, z, rnd(0.08), rnd(0.05), rnd(0.08), 5 + Math.random() * 3, 0.018, 0.018, w[0] * 0.5, w[1] * 0.5, w[2] * 0.5, 0.5, 0, 0.1); }
  }
  for (const f of flashLights) { if (f.t > 0) { f.t -= dt; f.l.intensity = f.i0 * Math.max(0, f.t / f.max); } else f.l.intensity = 0; }
  // the hunter's light follows from above
  spot.position.set(H.pos.x - 1.5, 11, H.pos.z + 4); spot.target.position.set(H.pos.x, 0, H.pos.z - 0.5); spot.target.updateMatrixWorld();
  // chests open
  if (level) for (const c of level.chests) if (c.open && c.t < 1) { c.t = Math.min(1, c.t + dt * 2.5); c.lid.rotation.x = -c.t * 1.9; }
  portalU.uT.value = G.t;
  for (const it of interactables) { if (it.kind === 'portal') { it.ring.rotation.z += dt * 0.6; it.obj.rotation.y = Math.atan2(camera.position.x - it.pos.x, camera.position.z - it.pos.z) * 0.6; it.disc.scale.setScalar(1 + Math.sin(G.t * 3) * 0.03); if (Math.random() < dt * 40) { const a = Math.random() * 6.28; fx.glow.emit(it.pos.x + Math.cos(a) * 1.6, 1.55 + Math.sin(a) * 1.6, it.pos.z, -Math.cos(a) * 1.4, -Math.sin(a) * 1.4, 0, 1.0, 0.07, 0.01, 0.7, 0.35, 1, 1, 0, 0.5); } } if (it.kind === 'shrine') { it.gem.rotation.y += dt * 1.5; it.gem.position.y = 2 + Math.sin(G.t * 2) * 0.1; } }
  // NPCs in the Hall
  if (G.npcs && G.state === 'hall') for (const n of G.npcs) { n.setSpeed(0); n.update(dt); }
  if (G.npcs && G.state === 'hall' && G.npcs[1]) { const n = G.npcs[1]; n.hamT = (n.hamT || 0) - dt; if (n.hamT <= 0) { n.hamT = 1.6; n.overlay('Sword_Regular_B', { speed: 1.1 }); later(() => { if (G.state === 'hall' && G.forge) { fx.sparks(new THREE.Vector3(G.npcs[1].pivot.position.x, 0.75, G.npcs[1].pivot.position.z + 0.7), 12, 0xffb050, 3); if (H.pos.distanceTo(G.npcs[1].pivot.position) < 12) AU.clang(); } }, 380); } }
  for (const d of G.dummies || []) { d.wob = Math.max(0, d.wob - dt * 2); d.obj.rotation.z = Math.sin(G.t * 20) * d.wob * (d.target ? 0.05 : 0.12); }
  if (G.state === 'hall') stepTraining(dt);
  if (level) AU.ambience(dt, { torchDist: G.nearTorches && G.nearTorches[0] ? G.nearTorches[0].p.distanceTo(H.pos) : 20, kind: level.themeId, hall: G.state === 'hall' });
}
const camPos = V3(), camLook = V3();
function updateCamera(dt) {
  // pull back to take in a giant
  const gb = G.boss && !G.boss.dead && G.boss.F.giant && G.boss.state !== 'rise' ? G.boss : null;
  G.camGiant = lerp(G.camGiant || 1, gb && gb.pos.distanceTo(H.pos) < 30 ? 1.75 : 1, 1 - Math.exp(-dt * 1.5));
  const z = G.zoom * (H.buffs.giant ? 1.15 : 1) * G.camGiant;
  if (G.fogD) scene.fog.density = G.fogD / G.camGiant;
  const aimOff = tmpV.subVectors(G.aimGround, H.pos).setY(0); if (aimOff.length() > 6) aimOff.setLength(6);
  const look = tmpV2.copy(H.pos).addScaledVector(aimOff, 0.12);
  const want = new THREE.Vector3(look.x, 13.5 * z, look.z + 10 * z);
  if (camPos.lengthSq() === 0 || G.snapCam) { camPos.copy(want); camLook.copy(look); G.snapCam = false; }
  camPos.lerp(want, 1 - Math.exp(-dt * 6)); camLook.lerp(look, 1 - Math.exp(-dt * 6));
  camera.position.copy(camPos); camera.lookAt(camLook.x, 0.8, camLook.z);
  if (G.shake > 0 && +save.set.shake) { camera.position.x += rnd(G.shake * 0.35); camera.position.y += rnd(G.shake * 0.25); camera.position.z += rnd(G.shake * 0.2); }
  G.shake = Math.max(0, G.shake - dt * 2.2);
  if (level) level.cut.uP.value.copy(H.pos);
}
function titleCam(dt) {
  if (!level) return;
  const c = level.roomCenter(level.rooms[0]);
  const a = G.t * 0.05;
  camera.position.set(c.x + Math.sin(a) * 9, 4.5, c.z + 8 + Math.cos(a) * 2); camera.lookAt(c.x, 1.5, c.z - 2);
  level.cut.uOn.value = 0;
  stepWorld(dt); fx.update(dt);
  if (hero) { hero.setSpeed(0); hero.update(dt); }
  if (G.npcs) for (const n of G.npcs) n.update(dt);
}

// ------------------------------------------------------------------ HUD ------------------------------------------------------------------
const mini = $('miniC').getContext('2d');
let hudT = 0;
function updateHUD(dt) {
  hudT -= dt; if (hudT > 0) return; hudT = 0.05;
  const hp = Math.max(0, H.hp / H.maxHp);
  $('orbFill').style.height = (hp * 100) + '%'; $('orbTxt').textContent = Math.ceil(Math.max(0, H.hp)); $('orb').classList.toggle('low', hp < 0.3 && !H.dead);
  $('diaN').textContent = save.diamonds; $('emrN').textContent = save.emeralds || 0;
  $('arrowsN').textContent = eq('bow') ? (H.buffs.rapid || G.state === 'hall' ? '∞' : H.arrows) : '';
  const cd = (id, t, max) => { const el = $(id).querySelector('.cd'); el.style.setProperty('--a', (t > 0 ? t / max * 360 : 0) + 'deg'); };
  cd('sPot', H.potCd, 18); cd('sRoll', H.rollCd, 1.0);
  for (let i = 0; i < 3; i++) { const it = eq('a' + (i + 1)); if (it) { const b = baseOf(it); cd('sA' + (i + 1), H.art[i], b.cd / (1 + (powerOf(it) - 1) * 0.25) * (1 - ST.cool)); } }
  $('xpFill').style.width = (save.xp / xpNeed(save.level) * 100) + '%'; $('lvl').textContent = 'Lv ' + save.level;
  // buffs
  const bl = []; for (const [k, t] of Object.entries(H.buffs)) bl.push([POWERS[k].name, POWERS[k].col, t]);
  if (H.haste > 0) bl.push(['Haste Boots', '#ffe070', H.haste]); if (H.ironhide > 0) bl.push(['Iron Hide', '#aab0c0', H.ironhide]); if (H.fireArrows > 0) bl.push(['Fire Arrows ×' + H.fireArrows, '#ff9a40', 0]);
  const html = bl.map(([n, c, t]) => `<div style="--c:${c}"><i></i>${n}${t ? ' · ' + Math.ceil(t) + 's' : ''}</div>`).join('');
  if ($('buffs').innerHTML !== html) $('buffs').innerHTML = html;
  if (+save.set.fps || Q.has('fps')) $('fps').textContent = `${G.fps | 0} fps · res ${(G.pr || 1).toFixed(2)} · ${enemies.length} foes`; else $('fps').textContent = '';
  drawMini();
}
function drawMini() {
  if (!level) return;
  const big = $('mini').classList.contains('big');
  const W = 400, c = mini, s = big ? 5 : 9; // px per tile
  c.clearRect(0, 0, W, W);
  const ci = H.pos.x / TILE, cj = H.pos.z / TILE;
  if (!level.seen) level.seen = new Uint8Array(level.W * level.H);
  const R2 = 7; for (let j = Math.floor(cj - R2); j <= cj + R2; j++) for (let i = Math.floor(ci - R2); i <= ci + R2; i++) if (i >= 0 && j >= 0 && i < level.W && j < level.H && (i - ci) ** 2 + (j - cj) ** 2 < R2 * R2) level.seen[j * level.W + i] = 1;
  c.save(); c.translate(W / 2, W / 2);
  for (let j = 0; j < level.H; j++) for (let i = 0; i < level.W; i++) {
    const v = level.g[j * level.W + i]; if (!v || !level.seen[j * level.W + i]) continue;
    const x = (i - ci) * s, y = (j - cj) * s; if (Math.abs(x) > W / 2 + s || Math.abs(y) > W / 2 + s) continue;
    c.fillStyle = v === 2 ? '#3a3024' : '#8a7a5e'; c.fillRect(x, y, s + 0.5, s + 0.5);
  }
  const dot = (x, z, col, r) => { c.fillStyle = col; c.beginPath(); c.arc((x / TILE - ci) * s, (z / TILE - cj) * s, r, 0, 7); c.fill(); };
  for (const it of interactables) if (!it.done && level.seen[Math.floor(it.pos.z / TILE) * level.W + Math.floor(it.pos.x / TILE)]) dot(it.pos.x, it.pos.z, it.kind === 'portal' ? '#c070ff' : it.kind === 'hut' || it.kind === 'frame' ? 'rgba(0,0,0,0)' : it.kind === 'shrine' ? '#6ae8ff' : '#ffd34a', 6);
  for (const d of drops) if (d.kind === 'gear') dot(d.pos.x, d.pos.z, RARITIES[d.item.rarity].col, 4);
  for (const h of huts) if (!h.freed) dot(h.pos.x, h.pos.z, '#ffe8a0', 5);
  for (const c of checkpoints) if (level.seen[Math.floor(c.pos.z / TILE) * level.W + Math.floor(c.pos.x / TILE)]) dot(c.pos.x, c.pos.z, c.on ? '#ff6a3a' : '#8a6a5a', 4);
  if (G.frame && interactables.includes(G.frame)) { dot(G.frame.pos.x, G.frame.pos.z, '#3a1a5a', 9); dot(G.frame.pos.x, G.frame.pos.z, G.orbs >= 3 ? '#c070ff' : '#7a5a9a', 5); }
  for (const o of orbs) if (!o.got) { dot(o.pos.x, o.pos.z, '#b060ff', 7 + Math.sin(G.t * 5) * 1.5); dot(o.pos.x, o.pos.z, '#f0d8ff', 3); }
  for (const e of enemies) if (!e.dead) dot(e.pos.x, e.pos.z, e.F.boss ? '#ff2a2a' : '#e04a3a', e.F.boss ? 9 : 4);
  c.rotate(-H.yaw + Math.PI); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -11); c.lineTo(7, 8); c.lineTo(0, 4); c.lineTo(-7, 8); c.closePath(); c.fill();
  c.restore();
}

// ------------------------------------------------------------------ main loop ------------------------------------------------------------------
let last = performance.now(), fpsAcc = 0, fpsN = 0;
// keep it smooth: if frames drop below ~50 fps, render at a slightly lower resolution; creep back up when there's room
const AR = { t: 0, n: 0, hold: 0 };
function autoRes(dt) {
  if (G.manual || Q.has('timerloop') || G.state === 'loading' || G.paused || save.set.autoRes === 0 || Q.has('noar')) return;
  AR.t += dt; AR.n++; AR.hold -= dt;
  if (AR.t < 2) return;
  const fps = AR.n / AR.t; AR.t = 0; AR.n = 0;
  if (fps < 50 && G.pr > 0.7) { G.pr = Math.max(0.7, G.pr - 0.15); AR.hold = 12; renderer.setPixelRatio(G.pr); resize(); }
  else if (fps > 58 && G.pr < G.prMax && AR.hold <= 0) { G.pr = Math.min(G.prMax, G.pr + 0.1); AR.hold = 4; renderer.setPixelRatio(G.pr); resize(); }
}
if (Q.has('hb')) setInterval(() => console.log('hb', G.state, G.t.toFixed(1), (G.fps | 0), G.paused, document.hidden, renderer.info.render.frame), 2000);
// ?gpub=1: time the real GPU cost of a frame (forced to finish with a 1-pixel read) under a few settings
if (Q.has('gpub')) setTimeout(() => {
  const gl = renderer.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const time = n => { composer.render(); sync(); const t0 = performance.now(); for (let i = 0; i < n; i++) { composer.render(); sync(); } return ((performance.now() - t0) / n).toFixed(2); };
  const msaa = k => { for (const rt of [composer.renderTarget1, composer.renderTarget2]) { rt.samples = k; rt.dispose(); } };
  const out = ['res ' + G.pr + ' ' + innerWidth + 'x' + innerHeight];
  time(80); out.push('now ' + time(60));
  msaa(4); grade.uniforms.uAA.value = 0; out.push('msaa4 ' + time(40)); msaa(0); grade.uniforms.uAA.value = 1;
  bloom.enabled = false; out.push('nobloom ' + time(40)); bloom.enabled = true;
  grade.uniforms.uAA.value = 0; out.push('noFXAA ' + time(40)); grade.uniforms.uAA.value = 1;
  spot.castShadow = false; out.push('noshadow ' + time(40)); spot.castShadow = true;
  out.push('now2 ' + time(60));
  console.log('gpu', out.join(' | '));
}, +(Q.get('gpub')) * 1000 || 9000);
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  autoRes((now - (frame.prev || now)) / 1000); frame.prev = now;
  fpsAcc += dt; fpsN++; if (fpsAcc > 1.5) { G.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  step(dt);
  render();
  if (!G.manual) Q.has('timerloop') ? setTimeout(() => frame(performance.now()), 16) : requestAnimationFrame(frame);
}
const STRESS = +(Q.get('stress') || 1);   // benchmarking: draw each frame N times so costs show under the 60 fps cap
function render() { grade.uniforms.uTime.value = G.t; if (level && level.surfU) level.surfU.uTime.value = G.t; for (let i = 0; i < STRESS; i++) composer.render(); }

// ------------------------------------------------------------------ boot ------------------------------------------------------------------
const TIPS = ['Waking the dead…', 'Sharpening blades…', 'Stringing bows…', 'Hiding diamonds in urns…', 'Lighting the torches…'];
async function boot() {
  applyQuality();
  let ti = 0; const tipI = setInterval(() => $('loadTip').textContent = TIPS[++ti % TIPS.length], 900);
  await loadHumans(p => $('loadBar').style.width = (p * 100) + '%');
  clearInterval(tipI);
  buildHero();
  UI.init(API);
  // the title scene: the Hall, the hunter standing at the mission table
  level = new Level(scene, { theme: 'hall', hall: true, seed: 7 }); applyTheme(THEMES.hall); buildHall(level.rooms[0]);
  const c = level.roomCenter(level.rooms[0]); H.pos.set(c.x, 0, c.z); H.yaw = 0.3; placeHero();
  G.state = 'title';
  $('loading').classList.add('hidden');
  if (Q.has('demo')) return demo(Q.get('demo'));
  if (Q.has('go')) { $('loading').classList.add('hidden'); const g = Q.get('go'); if (g === 'hall') { level.cut.uOn.value = 1; enterHall(); G.snapCam = true; if (Q.has('loot')) for (let i = 0; i < +Q.get('loot'); i++) { const it = makeItem(['melee', 'bow', 'armor', 'artifact'][i % 4], null, i % 8, 5); save.inv.push(it); } if (Q.has('panel')) openPanel(Q.get('panel')); } else { const [m, d] = g.split(',').map(Number); startMission(m, d || 0); } return; }
  $('title').classList.remove('hidden'); refreshContinue();
  AU.setMode('title');
}
function play() {
  AU.init(); AU.start();
  $('title').classList.add('hidden');
  if (!save.tutDone) { startMission('tut', 0); return; }
  fade(1); setTimeout(() => { if (level) level.cut.uOn.value = 1; enterHall(); G.snapCam = true; }, 500);
}
$('bPlay').onclick = play;
function refreshContinue() { const ri = runInfo(); $('bCont').classList.toggle('hidden', !ri); if (ri) $('bContT').textContent = ri.text; }
$('bCont').onclick = () => { const ri = runInfo(); if (!ri) return; AU.init(); AU.start(); $('title').classList.add('hidden'); startMission(ri.R.mi, ri.R.diff, ri.R); };
$('bTut').onclick = () => { AU.init(); AU.start(); $('title').classList.add('hidden'); startMission('tut', 0); };
$('tutSkip').onclick = skipTutorial;
$('bHow').onclick = () => UI.open('howto');
$('bSet').onclick = () => UI.open('settings');
$('bReset').onclick = () => { if (confirm('Erase your hunter and start over? All gear and diamonds will be lost.')) { save = newSave(); API.save = save; persist(false); equipVisuals(); UI.refresh(); } };
$('pResume').onclick = () => { UI.closeAll(); resume(); };
$('pInv').onclick = () => { UI.closeAll(); UI.open('inv'); };
$('pSet').onclick = () => UI.open('settings', true);
$('pUndo').onclick = () => UI.open('undo', true);
$('pDex').onclick = () => UI.open('dex', true);
$('bDex').onclick = () => { AU.init(); UI.open('dex'); };
$('pHow').onclick = () => UI.open('howto', true);
$('pLeave').onclick = () => { UI.closeAll(); resume(); fade(1); setTimeout(enterHall, 500); };
$('pTitle').onclick = () => { persist(); location.reload(); };
$('dRevive').onclick = () => { revive(); resume(); };
$('dLeave').onclick = () => { UI.closeAll(); resume(); fade(1); setTimeout(enterHall, 500); };
$('rHall').onclick = () => { UI.closeAll(); resume(); fade(1); setTimeout(enterHall, 500); };

// the API the panels use
const API = {
  dexAdd,
  runInfo, continueRun: () => { const ri = runInfo(); if (ri) { UI.closeAll(); resume(); startMission(ri.R.mi, ri.R.diff, ri.R); } },
  get save() { return save; }, set save(v) { save = v; },
  persist, equipVisuals, recalc, ST, H, MISSIONS, DIFFS, MAPS, LEVELS, bossName: t => FOES[t].name, startMission: (m, d) => { UI.closeAll(); resume(); startMission(m, d); },
  onClose: () => resume(), toast, applyQuality, xpNeed,
  setVolumes: () => { AU.setMusic(+save.set.music); AU.setSfx(+save.set.sfx); },
  sfx: AU, rollGear: (kind, minR, lvl, luckBoost) => { const r = rollRarity(ST.lucky + luckBoost, minR, 0); return makeItem(kind, null, r, lvl); },
  level: () => save.level,
};

// test hooks
window.HL = { traps, orbs, huts, checkpoints, saveRun, runInfo, get breakIt() { return breakIt; }, get killEnemy() { return killEnemy; }, setInput: (l, r) => { lmb = l; rmb = r; }, G, H, ST, get save() { return save; }, enemies, drops, projectiles, interactables, get level() { return level; }, get hero() { return hero; }, step, render, renderer, scene, camera, spawnFoe, dropGear, startMission, enterHall, play, givePower, useArtifact, MISSIONS, FOES, GRIP, equipVisuals, UI, makeItem, R, PROTO, fx, bloom, spot, torchLights };
async function demo(d) {
  G.manual = true;
  if (d === 'grip' || d === 'hero') { level.cut.uOn.value = 0; enterHall(); G.state = 'hall'; G.paused = false; }
}
boot().then(() => { if (!G.manual) Q.has('timerloop') ? setTimeout(() => frame(performance.now()), 16) : requestAnimationFrame(frame); }).catch(e => { console.error(e); $('loadTip').textContent = 'Error: ' + e.message; });
