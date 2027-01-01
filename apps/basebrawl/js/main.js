// main.js — Base Brawl: renderer, menus, the match (rules, players, camera, HUD), CPU players and online play.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { World, TEAM_COLORS, TEAM_NAMES, RARITY, HALF } from './world.js';
import { MAPS, mapById } from './maps.js';
import { FX } from './fx.js';
import { Combat, raySphere } from './combat.js';
import { Player, stepMove, SLOTS } from './player.js';
import { Avatar, randomLook, itemIcon } from './avatar.js';
import { loadModels } from './models.js';
import { Bot, Nav, DIFFS } from './bots.js';
import { ITEMS, byId, rollItem, RARITY_CSS, RARITY_NAMES, freshSlot } from './items.js';
import { Audio } from './audio.js';
import { Net, support as netSupport } from './net.js';
import { RNG } from './tex.js';
import { Post, makeClouds } from './post.js';
import { texReady, setAnisotropy } from './pbr.js';

const Q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const store = { get(k, d) { try { const v = localStorage.getItem('basebrawl.' + k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v) { if (Q.has('nosave')) return; try { localStorage.setItem('basebrawl.' + k, JSON.stringify(v)); } catch { } } };
const NAMES = ['Blaze', 'Pixel', 'Rocket', 'Nova', 'Tank', 'Echo', 'Ziggy', 'Bolt', 'Maverick', 'Juno', 'Rex', 'Scout', 'Comet', 'Bandit', 'Sparky', 'Turbo', 'Ace', 'Fizz', 'Gizmo', 'Rumble'];
const settings = Object.assign({ name: 'You', master: 85, sfx: 90, music: 45, sens: 100, assist: true, invert: false, quality: 'high', map: 'nature', count: 4, diff: 'medium', diffs: null }, store.get('settings', {}));
const saveSettings = () => store.set('settings', settings);
const stats = Object.assign({ wins: 0, games: 0, kills: 0, gold: 0 }, store.get('stats', {}));

// ------------------------------------------------------------ renderer
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const QUAL = { low: { pr: .75, sh: 1024 }, medium: { pr: 1, sh: 2048 }, high: { pr: 1.25, sh: 2048 }, ultra: { pr: 2, sh: 4096 } };
function applyQuality() { const q = QUAL[settings.quality] || QUAL.high; renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.pr)); post.setQuality(settings.quality); resize(); }
const camera = new THREE.PerspectiveCamera(70, 1, .1, 900);
function resize() { renderer.setSize(innerWidth, innerHeight, false); post.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
const post = new Post(renderer); setAnisotropy(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
addEventListener('resize', resize);

const audio = new Audio();
const unlockAudio = () => { audio.unlock(); applyVolumes(); };
addEventListener('pointerdown', unlockAudio); addEventListener('keydown', unlockAudio);
function applyVolumes() { audio.setVolumes({ master: settings.master / 100, sfx: settings.sfx / 100, music: settings.music / 100 }); }

// ------------------------------------------------------------ scene setup per map
class Stage {
  constructor(def, nBases, seed) {
    this.def = def;
    const scene = this.scene = new THREE.Scene();
    const sky = new Sky(); sky.scale.setScalar(4000);
    const u = sky.material.uniforms; u.turbidity.value = def.sky.turb; u.rayleigh.value = def.sky.ray; u.mieCoefficient.value = .005; u.mieDirectionalG.value = .8;
    const phi = THREE.MathUtils.degToRad(90 - def.sky.elev), th = THREE.MathUtils.degToRad(def.sky.azim);
    const sunDir = this.sunDir = new THREE.Vector3().setFromSphericalCoords(1, phi, th);
    u.sunPosition.value.copy(sunDir);
    scene.add(sky);
    this.clouds = makeClouds(sunDir, def.clouds || {}); scene.add(this.clouds);
    // environment light from the sky
    const pm = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene(); const sky2 = sky.clone(); envScene.add(sky2);
    this.env = pm.fromScene(envScene, 0, .1, 1000).texture; scene.environment = this.env; scene.environmentIntensity = .55;
    pm.dispose();
    scene.fog = new THREE.FogExp2(def.fog[0], def.fog[1] * .55);
    const hemi = new THREE.HemisphereLight(def.hemi[0], def.hemi[1], def.hemi[2] * .6); scene.add(hemi);
    const sun = this.sun = new THREE.DirectionalLight(def.sun[0], def.sun[1]);
    sun.castShadow = true; const q = QUAL[settings.quality] || QUAL.high;
    sun.shadow.mapSize.set(q.sh, q.sh); const sc = sun.shadow.camera; sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 260;
    sun.shadow.bias = -.0004; sun.shadow.normalBias = .04;
    scene.add(sun, sun.target);
    renderer.toneMappingExposure = def.exposure;
    this.world = new World(scene, def, { seed, nBases, quality: settings.quality });
    this.fx = new FX(scene, this.world);
    this.fx.setWeather(def.weather || null);
  }
  follow(p) { this.sun.position.copy(p).addScaledVector(this.sunDir, 120); this.sun.target.position.copy(p); }
  tick(t, cam) { this.clouds.userData.tick(t, cam.position); this.world.setCamera(cam.position); }
  dispose() { this.world.dispose(); this.env.dispose(); this.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
}

// ------------------------------------------------------------ input
const keys = new Set(); let fireClick = false, fireEdgeQueued = false, rmb = false, wheel = 0;
const typing = () => document.activeElement && document.activeElement.tagName === 'INPUT' && document.activeElement.type === 'text';
addEventListener('keydown', e => {
  if (typing()) return;
  if (game && game.playing && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if (!keys.has(e.code)) { keys.add(e.code); onKey(e.code); }
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); fireClick = false; rmb = false; });
canvas.addEventListener('mousedown', e => { if (e.button === 0) { fireClick = true; fireEdgeQueued = true; } if (e.button === 2) rmb = true; });
addEventListener('mouseup', e => { if (e.button === 0) fireClick = false; if (e.button === 2) rmb = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => { if (rmb && game && game.playing && game.me) { game.lookDX += e.movementX; game.lookDY += e.movementY; } });
addEventListener('wheel', e => { wheel += Math.sign(e.deltaY); }, { passive: true });
function onKey(code) {
  if (!game) return;
  if ((code === 'Escape' || code === 'KeyP') && game.started && !game.over) { togglePause(); return; }
  if (!game.playing) return;
  const me = game.me; if (!me) return;
  if (code === 'KeyF' || code === 'Enter' || code === 'NumpadEnter') fireEdgeQueued = true;
  if (/^Digit[1-5]$/.test(code)) game.switchSlot(me, +code.slice(5) - 1, true);
  if (code === 'KeyQ') game.cycle(me, -1);
  if (code === 'KeyX') game.cycle(me, 1);
  if (code === 'KeyR') game.combat.reload(me);
  if (code === 'KeyE') game.interact(me);
  if (code === 'KeyV') game.zoom = !game.zoom;
}

// ------------------------------------------------------------ the match
let game = null;
class Game {
  constructor(cfg) {
    // cfg: { map, seed, slots:[{id, name, base, look, bot: diff|null, human, owner}], myId, net }
    this.cfg = cfg; this.net = cfg.net || null; this.myId = cfg.myId;
    this.stage = new Stage(mapById(cfg.map), cfg.slots.length, cfg.seed);
    this.scene = this.stage.scene; this.world = this.stage.world; this.fx = this.stage.fx;
    this.combat = new Combat(this);
    this.nav = new Nav(this.world);
    this.players = []; this.bots = [];
    this.rand = RNG(cfg.seed + 99);
    for (const s of cfg.slots) {
      const local = s.owner === cfg.myId;
      const P = new Player({ id: s.id, name: s.name, base: s.base, look: s.look, color: TEAM_COLORS[s.base], local, human: !s.bot });
      if (s.bot) { P.diff = s.bot; if (DIFFS[s.bot].hp) P.maxHp = P.hp = DIFFS[s.bot].hp; }
      this.scene.add(P.avatar.root);
      this.players.push(P);
      if (s.bot && local) { P.bot = new Bot(this, P, s.bot); this.bots.push(P.bot); }
      if (!local) P.netT = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, vel: new THREE.Vector3() };
    }
    this.me = this.players.find(P => P.id === cfg.myId && !P.bot) || null;
    for (const P of this.players) this.spawn(P, true);
    this.time = 0; this.clock = -3.5; this.started = false; this.playing = false; this.over = false; this.paused = false; this.sudden = false;
    this.camYaw = 0; this.camPitch = -.12; this.lookDX = 0; this.lookDY = 0; this.zoom = false;
    this.camPos = new THREE.Vector3(); this.spectate = null; this.stateT = 0; this.coreSyncT = 0;
    this.feedEl = $('feed'); this.lootEl = $('loot');
    this.lastCount = 4;
    if (this.me) { this.camYaw = this.me.yaw; }
    this.hudBuilt = false;
    audio.music(this.stage.def.music); audio.ambience(this.stage.def.music);
    if (this.net) this.net.on.msg = (d, from) => this.onNet(d, from);
    if (this.net) this.net.on.host = (id) => this.onHostChange(id);
    if (this.net) this.net.on.left = (id) => this.onLeft(id);
  }
  // ---------- helpers used by combat / bots
  playerById(id) { return this.players.find(P => P.id === id); }
  targets() { return this.players.filter(P => P.alive).concat(this.combat.decoys()); }
  teamColor(P) { return TEAM_COLORS[P.base]; }
  baseOwner(i) { return this.players.find(P => P.base === i && !P.eliminated); }
  makeDecoyAvatar(P) { const a = new Avatar(P.look, P.name, TEAM_COLORS[P.base]); a.setItem(P.item); return a; }
  onSlotsChanged(P) { if (P.cur >= 0 && !P.slots[P.cur]) { const i = P.slots.findIndex(Boolean); if (i >= 0) this.switchSlot(P, i); else P.avatar.setItem(null); } if (P === this.me) this.hudSlots(); }
  switchSlot(P, i, user = false) {
    if (i < 0 || i >= SLOTS || i === P.cur && P.avatar.itemKey === (P.slots[i] && P.slots[i].id)) return;
    if (user && !P.slots[i]) return;
    P.cur = i; P.reloadT = 0; P.useT = 0; P.burst = 0; P.spin = 0; P.fireCd = Math.max(P.fireCd, .18); P.beamOn = null;
    audio.loop('beam' + P.id, 'flame', P.pos, false); audio.loop('spin' + P.id, 'minigun_spin', P.pos, false);
    P.avatar.setItem(P.item);
    if (P === this.me) { audio.play('switch', null, { vol: .5 }); this.hudSlots(); }
  }
  cycle(P, d) { for (let k = 1; k <= SLOTS; k++) { const i = (P.cur + d * k + SLOTS * 2) % SLOTS; if (P.slots[i]) { this.switchSlot(P, i); return; } } }
  toast(P, text) { if (P === this.me) showToast(text); }
  banner(text, color = '#fff') { const b = $('banner'); b.textContent = text; b.style.color = color; b.style.opacity = 1; clearTimeout(this._bt); this._bt = setTimeout(() => b.style.opacity = 0, 2200); }
  // damage direction: a red arc around the crosshair pointing towards whoever hurt you, plus a small flinch
  onHurt(Q, dmg, from) {
    if (Q !== this.me || !(dmg > 0)) return;
    this.fx.shake = Math.max(this.fx.shake, Math.min(.45, dmg / 70)); this.fx.recoil(Math.min(.025, dmg / 2500), (Math.random() - .5) * .01, 8);
    if (!from || from === Q || !from.pos) return;
    if (!this._dmgEls) this._dmgEls = Array.from({ length: 4 }, () => { const e = document.createElement('div'); e.style.cssText = 'position:fixed;left:50%;top:50%;width:300px;height:300px;margin:-150px 0 0 -150px;border-radius:50%;border-top:7px solid rgba(255,45,30,.9);filter:blur(1.5px);pointer-events:none;opacity:0;transition:opacity 1.1s ease-in;z-index:20'; document.body.appendChild(e); return e; });
    const e = this._dmgEls[this._dmgI = ((this._dmgI || 0) + 1) % 4];
    const dx = from.pos.x - Q.pos.x, dz = from.pos.z - Q.pos.z, y = this.camYaw;
    const ang = Math.atan2(dx * -Math.cos(y) + dz * Math.sin(y), dx * Math.sin(y) + dz * Math.cos(y));
    e.style.transition = 'none'; e.style.opacity = Math.min(1, .45 + dmg / 40); e.style.transform = `rotate(${ang}rad)`;
    void e.offsetWidth; e.style.transition = 'opacity 1.1s ease-in'; e.style.opacity = 0;
  }
  hitMarker(head) { const h = $('hitm'); h.className = head ? 'head' : ''; h.style.opacity = 1; clearTimeout(this._hm); this._hm = setTimeout(() => h.style.opacity = 0, 140); audio.play(head ? 'headshot' : 'hit_body', null, { vol: .35, rate: 1.4 }); }

  spawn(P, first = false) {
    const B = this.world.bases[P.base];
    const n = this.players.filter(Q => Q.base === P.base).indexOf(P);
    const x = B.spawn.x + (n % 2) * 1.5, z = B.spawn.z;
    P.reset();
    if (P.diff && DIFFS[P.diff].hp) P.maxHp = P.hp = DIFFS[P.diff].hp;
    P.pos.set(x, this.world.support(x, z, B.y + 3), z);
    P.yaw = Math.atan2(-B.x, -B.z); P.pitch = 0;
    P.avatar.root.visible = true; P.avatar.setItem(P.item); P.avatar.setHealth(P.hp, P.maxHp, 0);
    if (P === this.me) { this.camYaw = P.yaw; this.camPitch = -.1; this.hudSlots(); }
    if (P.bot) { P.bot.path = null; P.bot.target = null; P.bot.claimed = null; P.bot.looted = Math.max(0, P.bot.looted - 2); }
    if (!first && P.local) this.send({ t: 'spawn', p: P.id });
  }
  send(d) { if (this.net) this.net.send(d); }

  // ---------- chests, treasure
  interact(P) {
    let best = null, bd = 2.6;
    for (const c of this.world.chests) { if (c.open) continue; const d = Math.hypot(c.x - P.pos.x, c.z - P.pos.z) + Math.abs(c.y - P.pos.y); if (d < bd) { bd = d; best = c; } }
    if (best) this.openChest(P, best);
  }
  openChest(P, ch) {
    if (ch.open) return;
    this.world.setChestOpen(ch, true); ch.reopen = 55;
    audio.play(ch.rarity >= 3 ? 'chest_epic' : 'chest_open', ch.mesh.position);
    const col = new THREE.Color(RARITY[ch.rarity].color);
    for (let i = 0; i < 30; i++) this.fx.add.emit(ch.x, ch.y + .6, ch.z, (Math.random() - .5) * 3, 2 + Math.random() * 4, (Math.random() - .5) * 3, 1, .35, .05, col.r, col.g, col.b, 1, 5);
    this.fx.light(ch.x, ch.y + 1, ch.z, RARITY[ch.rarity].color, 20, .6, 10);
    this.send({ t: 'chest', i: ch.i, p: P.id });
    if (!P.local) return;
    const n = ch.rarity >= 3 ? 2 : 1 + (Math.random() < .35 ? 1 : 0);
    const got = [];
    for (let k = 0; k < n; k++) {
      let it = rollItem(Math.random, ch.rarity);
      if (k === 1 && Math.random() < .5) it = ITEMS.filter(i => i.type === 'heal')[(Math.random() * 6) | 0];
      if (ch.starter && k === 0) it = ITEMS.filter(i => i.rarity <= 1 && (i.type === 'gun' || i.type === 'throw'))[(Math.random() * 30) | 0] || it;
      const dropped = P.give(it); got.push(it);
      if (P === this.me) lootLine(it, dropped);
    }
    // ammo top-up for guns you hold
    for (const s of P.slots) if (s && s.it.type === 'gun') s.ammo += Math.ceil(s.it.mag * .5);
    if (P.slots[P.cur] == null) this.onSlotsChanged(P);
    P.avatar.setItem(P.item);
    if (P === this.me) this.hudSlots();
  }
  takeTreasure(P, tr, send = true) {
    if (tr.taken) return; tr.taken = true; tr.mesh.visible = false; tr.back = 60;
    const val = { coins: 25, gem: 50, ruby: 75, pearl: 60, gold_bar: 100, crown: 250 }[tr.kind] || 25;
    if (P.local) { P.gold += val; if (tr.kind === 'crown') P.shield = Math.min(100, P.shield + 50); if (tr.kind === 'gem' || tr.kind === 'ruby') P.hp = Math.min(P.maxHp, P.hp + 15); }
    if (P === this.me) { audio.play(tr.kind === 'coins' || tr.kind === 'gold_bar' ? 'coin' : 'gem', null); lootLine({ name: `+${val} gold (${tr.kind.replace('_', ' ')})`, icon: tr.kind === 'crown' ? '👑' : tr.kind === 'coins' ? '🪙' : '💎', rarity: tr.kind === 'crown' ? 4 : 2 }); }
    else audio.play('coin', tr.mesh.position, { vol: .5 });
    for (let i = 0; i < 16; i++) this.fx.add.emit(tr.x, tr.y + .5, tr.z, (Math.random() - .5) * 3, 2 + Math.random() * 3, (Math.random() - .5) * 3, .7, .25, .05, 1, .85, .3, 1, 6);
    if (send) this.send({ t: 'tre', i: tr.i, p: P.id });
  }

  // ---------- life & death
  kill(Q, from, o = {}) {
    if (!Q.alive) return;
    Q.alive = false; Q.deaths++; Q.hp = 0;
    if (Q.local && !Q.decoy) {
      const B = this.world.bases[Q.base];
      Q.respawnT = B.core.dead ? -1 : 5;
      if (B.core.dead) Q.eliminated = true;
    }
    const killer = from && from !== Q ? from : (Q.lastAttacker && Q.lastAttacker !== Q ? Q.lastAttacker : null);
    if (killer) { killer.kills++; if (killer.local) killer.gold += 50; }
    this._deathFx(Q, o);
    this.feed(killer ? `<b style="color:${css(killer)}">${esc(killer.name)}</b> ${weaponIcon(killer)} <b style="color:${css(Q)}">${esc(Q.name)}</b>` : `<b style="color:${css(Q)}">${esc(Q.name)}</b> was knocked out`);
    if (Q.local) this.send({ t: 'die', p: Q.id, by: killer ? killer.id : 0, el: Q.eliminated ? 1 : 0, i: o.imp ? [o.imp.x, o.imp.y, o.imp.z] : null });
    if (Q === this.me) { this.spectate = killer || null; audio.play('lose', null, { vol: .4 }); }
    if (killer === this.me) audio.play('alert', null, { vol: .35 });
    // drop: a loot chest-burst of what they had (one random item lands as a pickup for whoever walks over)
    this.checkWin();
  }
  _deathFx(Q, o) {
    Q.avatar.root.visible = false;
    const imp = o.imp ? new THREE.Vector3().copy(o.imp).multiplyScalar(.6) : new THREE.Vector3();
    this.fx.addLoose(Q.avatar.breakApart(this.scene, imp));
    audio.play('die', Q === this.me ? null : Q.pos);
    audio.loop('beam' + Q.id, 'flame', Q.pos, false); audio.loop('spin' + Q.id, 'minigun_spin', Q.pos, false); audio.loop('jet' + Q.id, 'jetpack', Q.pos, false);
  }
  coreDestroyed(B, by) {
    if (B.core.dead) return;
    B.core.dead = true; B.core.hp = 0;
    this.fx.explosion(B.core.pos, 7, 'frag'); audio.play('core_break', B.core.pos);
    B.core.crystal.visible = false; B.core.ring.visible = false;
    for (let i = 0; i < 30; i++) this.fx.chunk(B.core.pos, new THREE.Vector3((Math.random() - .5) * 14, 5 + Math.random() * 10, (Math.random() - .5) * 14), B.color, .3);
    const owner = this.players.find(P => P.base === B.i);
    if (by && by.local) by.coreDmg += 1;
    this.banner(`${TEAM_NAMES[B.i]} core destroyed!`, '#' + new THREE.Color(B.color).getHexString());
    if (owner === this.me) showToast('Your core is gone — no more respawns!');
    for (const P of this.players) if (P.base === B.i && !P.alive && P.local) { P.eliminated = true; P.respawnT = -1; }
    this.send({ t: 'coredead', b: B.i });
    this.checkWin();
  }
  checkWin() {
    if (this.over) return;
    if (this.net && !this.net.isHost) return;
    const inGame = this.players.filter(P => !P.eliminated && (P.alive || !this.world.bases[P.base].core.dead));
    if (inGame.length <= 1 && this.started) this.finish(inGame[0] || null);
  }
  finish(winner) {
    if (this.over) return;
    this.over = true; this.playing = false; this.winner = winner;
    if (this.net && this.net.isHost) this.send({ t: 'over', w: winner ? winner.id : 0, s: this.players.map(P => [P.id, P.kills, P.deaths, P.gold]) });
    setTimeout(() => showResults(this), 2200);
    this.banner(winner ? `${winner.name} wins!` : 'Draw!', winner ? css(winner) : '#fff');
    audio.music(winner === this.me ? 'victory' : 'defeat');
    audio.play(winner === this.me ? 'win' : 'lose');
  }
  feed(html) { const d = document.createElement('div'); d.innerHTML = html; this.feedEl.prepend(d); while (this.feedEl.children.length > 6) this.feedEl.lastChild.remove(); setTimeout(() => d.remove(), 7000); }

  // ---------- networking
  onNet(d, from) {
    const P = d.p != null ? this.playerById(d.p) : null;
    switch (d.t) {
      case 'st': for (const a of d.a) { const R = this.playerById(a[0]); if (!R || R.local) continue; const T = R.netT; T.pos.set(a[1], a[2], a[3]); R.yaw = a[4]; R.pitch = a[5]; T.vel.set(a[6], a[7], a[8]); R.hp = a[9]; R.shield = a[10]; if (a[11] !== R.avatar.itemKey) { R.avatar.setItem(a[11] ? byId[a[11]] : null); R.slots[0] = a[11] ? freshSlot(byId[a[11]]) : null; R.cur = 0; } R.invis = a[12] & 1 ? 1 : 0; R.jetting = !!(a[12] & 2); R.beamOn = a[12] & 4 ? byId[a[11]] : null; R.onGround = !!(a[12] & 8); if (!R.alive && a[12] & 16) { R.alive = true; R.avatar.root.visible = true; R.pos.copy(T.pos); } } break;
      case 'shot': this.combat.remoteShot(d); break;
      case 'proj': if (P) { if (d.call) this.combat.spawnProj(P, d.i, new THREE.Vector3(...d.x), new THREE.Vector3(...d.v), false, { speed: 20, grav: 1, radius: 0, dmg: 0, fuse: 0, bounce: .2, model: 'marker', fx: 'none', callStrike: d.i, sticky: true }); else this.combat.spawnProj(P, d.i, new THREE.Vector3(...d.x), new THREE.Vector3(...d.v), false); if (!d.call) audio.play(byId[d.i]?.snd || 'grenade_throw', P.pos); P.avatar.throwAnim(); } break;
      case 'dmg': { const T = this.playerById(d.to); if (T && T.local) this.combat.applyDamage(T, d.d, this.playerById(d.f), { head: d.h, imp: d.i ? new THREE.Vector3(...d.i) : null, kind: d.k }); break; }
      case 'blk': { const B = this.world.bases[d.b]; const blk = B && B.blocks[d.k]; if (blk && blk.hp > 0) { this.combat.breakBlock(blk, false); this.nav.refresh(blk.x, blk.z, 2); } break; }
      case 'core': { const B = this.world.bases[d.b]; if (B) this.combat.hitCore(B, d.d, this.playerById(d.p), false); break; }
      case 'cores': if (!this.net.isHost) d.h.forEach((h, i) => { const B = this.world.bases[i]; if (B && !B.core.dead) B.core.hp = Math.min(B.core.hp, h); }); break;
      case 'coredead': { const B = this.world.bases[d.b]; if (B) this.coreDestroyed(B, null); break; }
      case 'place': if (P) { const o = this.combat.place(P, d.i, new THREE.Vector3(...d.x), d.y, false); o.netId = `${P.id}:${d.id}`; } break;
      case 'unplace': { const o = this.combat.placed.find(o => o.netId === d.n); if (o) { o.local = false; this.combat._removePlaced(o, true); } break; }
      case 'swing': if (P) { P.avatar.swing(); audio.play('swing', P.pos, { vol: .6 }); } break;
      case 'buff': if (P) { P[{ speed: 'speedBuff', jetpack: 'jetpack', invis: 'invis', rage: 'rage', jump: 'jumpBuff', bubble: 'bubble' }[d.k]] = d.d; } break;
      case 'fxs': { const T = this.playerById(d.to); if (T && T.local) T.fx[d.k] = d.v; break; }
      case 'chest': { const c = this.world.chests[d.i]; if (c && !c.open && P) this.openChest(P, c); break; }
      case 'tre': { const t = this.world.treasures[d.i]; if (t && P) this.takeTreasure(P, t, false); break; }
      case 'die': if (P && P.alive) { P.eliminated = !!d.el; this.kill(P, this.playerById(d.by), { imp: d.i ? new THREE.Vector3(...d.i) : null }); } else if (P) P.eliminated = !!d.el; break;
      case 'spawn': if (P) { P.alive = true; P.avatar.root.visible = true; P.hp = P.maxHp; P.pos.copy(P.netT.pos); } break;
      case 'over': if (!this.over) { for (const [id, k, de, g] of d.s) { const R = this.playerById(id); if (R) { R.kills = k; R.deaths = de; R.gold = g; } } this.finish(this.playerById(d.w)); } break;
    }
  }
  onHostChange(id) {
    if (id !== this.net.id) return;
    // we run the CPU players now
    for (const P of this.players) if (!P.human && !P.bot) { P.local = true; P.bot = new Bot(this, P, P.diff || this.cfg.slots.find(s => s.id === P.id)?.bot || 'medium'); this.bots.push(P.bot); P.netT = null; }
    showToast('You are the host now');
  }
  onLeft(id) {
    const P = this.players.find(Q => Q.id === id && Q.human); if (!P) return;
    if (P.alive) this.kill(P, null);
    P.eliminated = true; P.respawnT = -1; this.feed(`${esc(P.name)} left the game`);
    this.checkWin();
  }
  _sendState(dt) {
    if (!this.net) return;
    this.stateT -= dt; if (this.stateT > 0) return; this.stateT = 1 / 15;
    const a = [];
    for (const P of this.players) if (P.local && P.alive) a.push([P.id, +P.pos.x.toFixed(2), +P.pos.y.toFixed(2), +P.pos.z.toFixed(2), +P.yaw.toFixed(3), +P.pitch.toFixed(3), +P.vel.x.toFixed(1), +P.vel.y.toFixed(1), +P.vel.z.toFixed(1), Math.round(P.hp), Math.round(P.shield), P.item ? P.item.id : 0, (P.invis > 0 ? 1 : 0) | (P.jetting ? 2 : 0) | (P.beamOn ? 4 : 0) | (P.onGround ? 8 : 0) | 16]);
    if (a.length) this.send({ t: 'st', a });
    if (this.net.isHost) { this.coreSyncT -= 1 / 15; if (this.coreSyncT <= 0) { this.coreSyncT = 1; this.send({ t: 'cores', h: this.world.bases.map(B => Math.round(B.core.hp)) }); } }
  }

  // ---------- frame
  update(dt) {
    const t = performance.now() / 1000;
    if (!this.paused) {
      this.clock += dt;
      if (!this.started) {
        const n = Math.ceil(-this.clock);
        if (n !== this.lastCount) { this.lastCount = n; if (n > 0) { $('count').textContent = n; audio.play('countdown'); } }
        if (this.clock >= 0) { this.started = this.playing = true; $('count').textContent = 'GO!'; audio.play('go'); setTimeout(() => $('count').textContent = '', 900); }
      } else if (!this.over) this.time += dt;
      if (this.started && !this.over) {
        if (this.time > 480 && !this.sudden) { this.sudden = true; this.banner('Sudden death!', '#ff5a4a'); audio.play('alert'); }
        if (this.sudden && (!this.net || this.net.isHost)) for (const B of this.world.bases) if (!B.core.dead) { B.core.hp -= dt * 6; if (B.core.hp <= 0) this.coreDestroyed(B, null); }
        if (this.time > 600 && (!this.net || this.net.isHost)) for (const B of this.world.bases) if (!B.core.dead) this.coreDestroyed(B, null);
        // overtime: one minute after the cores shatter, the best fighter still standing wins
        if (this.time > 660 && (!this.net || this.net.isHost)) { const left = this.players.filter(P => !P.eliminated); left.sort((a, b) => (b.kills * 100 + b.gold / 10 + (b.alive ? b.hp : 0)) - (a.kills * 100 + a.gold / 10 + (a.alive ? a.hp : 0))); this.finish(left[0] || null); }
      }
      this._simPlayers(dt);
      this.combat.update(dt);
      this.world.update(dt, t);
      // chests close again, treasure comes back
      for (const c of this.world.chests) if (c.open) { c.reopen -= dt; if (c.reopen <= 0) { this.world.setChestOpen(c, false); c.rarity = c.starter ? 0 : Math.min(4, (Math.random() * Math.random() * 5) | 0); } }
      for (const tr of this.world.treasures) if (tr.taken) { tr.back -= dt; if (tr.back <= 0) { tr.taken = false; tr.mesh.visible = true; } }
      this._sendState(dt);
    }
    this._camera(dt);
    this.fx.update(this.paused ? 0 : dt, camera);
    this.stage.follow(this.me && this.me.alive ? this.me.pos : this.camPos);
    // music intensity
    let inten = 0; if (this.me) for (const P of this.players) if (P !== this.me && P.alive && P.pos.distanceTo(this.me.pos) < 30) inten += .35;
    audio.musicIntensity(Math.min(1, inten + (this.sudden ? .5 : 0)));
    const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); audio.setListener(camera.position, fwd);
    this._hud(dt);
  }
  _simPlayers(dt) {
    const fire = window.__testFire || fireClick || keys.has('KeyF') || keys.has('Enter') || keys.has('NumpadEnter');
    const edge = fireEdgeQueued; fireEdgeQueued = false;
    if (wheel && this.me && this.playing) { this.cycle(this.me, wheel > 0 ? 1 : -1); } wheel = 0;
    const extras = { onJump: P => { if (P === this.me || P.pos.distanceTo(camera.position) < 25) audio.play('jump', P === this.me ? null : P.pos, { vol: .5 }); }, onLand: (P, v) => { if (v < -8) { P.avatar.landT = 1; audio.play('land', P === this.me ? null : P.pos, { vol: Math.min(1, -v / 18) }); } if (v < -24 && P.local) this.combat.applyDamage(P, (-v - 24) * 4, null); } };
    for (const P of this.players) {
      // timers
      for (const k of ['speedBuff', 'jetpack', 'invis', 'rage', 'jumpBuff', 'bubble', 'spawnProt', 'hurtT', 'inSmoke']) if (P[k] > 0) P[k] = Math.max(0, P[k] - dt);
      for (const k in P.fx) if (P.fx[k] > 0) P.fx[k] = Math.max(0, P.fx[k] - dt);
      if (!P.alive) {
        if (P.local && this.started && !this.over && P.respawnT > 0) { P.respawnT -= dt; if (P.respawnT <= 0) { if (this.world.bases[P.base].core.dead) { P.eliminated = true; P.respawnT = -1; this.checkWin(); } else this.spawn(P); } }
        continue;
      }
      if (P.local) {
        let input = { mx: 0, mz: 0, jump: false, jumpEdge: false, sprint: false }, f = false, e = false;
        if (!this.playing) { /* frozen during countdown */ }
        else if (P.bot) { input = P.bot.update(dt); f = P.bot.fireHeld; e = P.bot.fireEdge; }
        else if (P === this.me) {
          input.mz = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
          input.mx = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
          input.jump = keys.has('Space'); input.jumpEdge = keys.has('Space') && !this._jumpHeld; this._jumpHeld = keys.has('Space');
          input.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
          P.yaw = this.camYaw; P.pitch = this.aimPitch ?? 0;
          f = fire; e = edge;
          if (P.useT > 0) P.useHold = fire;
        }
        stepMove(P, input, dt, this.world, extras);
        if (this.playing) this.combat.use(P, dt, f, e);
        // damage over time
        if (P.fx.burn > 0) { P._dot = (P._dot || 0) + dt; if (Math.random() < .5) this.fx.fire(P.pos, .4); }
        if (P.fx.poison > 0) P._dot = (P._dot || 0) + dt;
        if (P._dot > .5) { P._dot = 0; this.combat.applyDamage(P, (P.fx.burn > 0 ? 6 : 0) + (P.fx.poison > 0 ? 5 : 0), P.lastAttacker || null); }
        // footsteps
        const sp = Math.hypot(P.vel.x, P.vel.z);
        if (P.onGround && sp > 1) { P._step = (P._step || 0) + dt * sp; if (P._step > 2.4) { P._step = 0; if (P === this.me || P.pos.distanceTo(camera.position) < 22) audio.play('footstep', P === this.me ? null : P.pos, { surface: this.world.surface, vol: P === this.me ? .35 : .5 }); } }
        // treasure pickup
        for (const tr of this.world.treasures) if (!tr.taken && Math.abs(tr.x - P.pos.x) < 1.2 && Math.abs(tr.z - P.pos.z) < 1.2 && Math.abs(tr.y - P.pos.y) < 2) this.takeTreasure(P, tr);
        if (P.hp > 0 && P.hp < P.maxHp && P.lastHitT != null) { P.lastHitT += dt; if (P.lastHitT > 8) P.hp = Math.min(P.maxHp, P.hp + dt * 4); }
      } else if (P.netT) {
        // smooth towards the latest network state (with a little prediction)
        const T = P.netT; T.pos.addScaledVector(T.vel, dt);
        if (P.pos.distanceTo(T.pos) > 8) P.pos.copy(T.pos); else P.pos.lerp(T.pos, Math.min(1, dt * 12));
        P.vel.copy(T.vel); P.moving = Math.hypot(T.vel.x, T.vel.z) > .5;
        if (P.beamOn) { const m = this.combat.muzzle(P); const d = new THREE.Vector3(Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), Math.cos(P.yaw) * Math.cos(P.pitch)); this.combat._beamFx(P, P.beamOn, m, d); }
      }
      // avatar
      const av = P.avatar;
      av.root.position.copy(P.pos); av.root.rotation.y = P.yaw;
      av.animate(dt, Math.hypot(P.vel.x, P.vel.z), P.onGround, P.pitch, P.vel.y);
      av.setHealth(P.hp, P.maxHp, P.shield);
      const inv = P.invis > 0 ? (P === this.me ? .6 : .97) : 0; if (inv !== P._inv) { P._inv = inv; av.setInvisible(inv); }
      if (P.bubble > 0) { if (!P._bub) { P._bub = new THREE.Mesh(new THREE.SphereGeometry(1.3, 20, 14), new THREE.MeshStandardMaterial({ color: 0x80d0ff, transparent: true, opacity: .25, roughness: .1, emissive: 0x2060a0, emissiveIntensity: .5 })); this.scene.add(P._bub); } P._bub.visible = true; P._bub.position.set(P.pos.x, P.pos.y + 1, P.pos.z); } else if (P._bub) P._bub.visible = false;
      if (P.jetting) { this.fx.add.emit(P.pos.x - Math.sin(P.yaw) * .3, P.pos.y + .9, P.pos.z - Math.cos(P.yaw) * .3, (Math.random() - .5), -6, (Math.random() - .5), .25, .4, .1, 1, .6, .2, 1); } audio.loop('jet' + P.id, 'jetpack', P.pos, !!P.jetting);
      if (P.fx.slow > 0 && Math.random() < .2) this.fx.add.emit(P.pos.x, P.pos.y + 1 + Math.random(), P.pos.z, 0, .5, 0, .6, .2, .05, .7, .9, 1, .8);
      if (P.rage > 0 && Math.random() < .3) this.fx.add.emit(P.pos.x, P.pos.y + 1 + Math.random(), P.pos.z, 0, 1, 0, .4, .3, .05, 1, .2, .1, .7);
      av.showTag(P !== this.me && P.invis <= 0 && P.alive);
    }
    // aim assist pulls slightly towards a nearby enemy under the crosshair
  }
  _camera(dt) {
    const me = this.me;
    const sens = settings.sens / 100;
    if (me && me.alive && this.playing) {
      const zoomed = this.zoom && me.item && me.item.zoom;
      const zf = zoomed ? 1 / me.item.zoom : 1;
      const lx = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
      const ly = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
      this._lookV = (this._lookV || 0); const target = lx * 2.8 * sens * zf;
      this._lookV += (target - this._lookV) * Math.min(1, dt * (lx ? 10 : 18));
      this.camYaw -= this._lookV * dt;
      this.camPitch += ly * 1.6 * sens * zf * dt * (settings.invert ? -1 : 1);
      this.camYaw -= this.lookDX * .0032 * sens * zf; this.camPitch -= this.lookDY * .0032 * sens * zf * (settings.invert ? -1 : 1);
      this.lookDX = this.lookDY = 0;
      this.camPitch = Math.max(-1.25, Math.min(1.2, this.camPitch));
      if (settings.assist) this._assist(dt);
      const rk = this.fx.rk;   // weapon recoil: kicks the view up, then settles back
      camera.fov += ((zoomed ? 70 / me.item.zoom : 70) + rk.fov - camera.fov) * Math.min(1, dt * 12); camera.updateProjectionMatrix();
      $('scope').style.display = zoomed && camera.fov < 40 ? 'block' : 'none';
      me.avatar.root.visible = !(zoomed && camera.fov < 40);
      const head = new THREE.Vector3(me.pos.x, me.pos.y + 1.65, me.pos.z);
      const pv = Math.max(-1.3, Math.min(1.3, this.camPitch + rk.p)), yv = this.camYaw + rk.y;
      const cp = Math.cos(pv), sp = Math.sin(pv);
      const fwd = new THREE.Vector3(Math.sin(yv) * cp, sp, Math.cos(yv) * cp);
      const right = new THREE.Vector3(-Math.cos(this.camYaw), 0, Math.sin(this.camYaw));
      const dist = zoomed ? .3 : 4.3, side = zoomed ? 0 : .75;
      const piv = head.clone().addScaledVector(right, side);
      const back = fwd.clone().negate();
      const hit = this.world.ray(piv, back, dist + .3);
      const d = hit ? Math.max(.4, hit.t - .3) : dist;
      const want = piv.clone().addScaledVector(back, Math.min(d, dist) + (hit ? 0 : rk.back)).add(new THREE.Vector3(0, .35, 0));
      this.camPos.lerp(want, Math.min(1, dt * 25)); if (this.camPos.distanceTo(want) > 3) this.camPos.copy(want);
      camera.position.copy(this.camPos);
      camera.lookAt(this.camPos.clone().add(fwd));
      // what the crosshair is on -> aim point
      const o = camera.position.clone(), dir = fwd.clone();
      const skip = o.distanceTo(head) + .3;
      const wh = this.world.ray(o.clone().addScaledVector(dir, skip), dir, 250);
      let t = wh ? wh.t + skip : 250;
      for (const P of this.targets()) { if (P === me) continue; for (const [hy, r] of [[1.6, .24], [1.05, .4], [.42, .32]]) { const tt = raySphere(o, dir, P.pos.x, P.pos.y + hy, P.pos.z, r); if (tt != null && tt < t && tt > skip) t = tt; } }
      me.aimPoint.copy(o).addScaledVector(dir, t);
      // the body pitch that points the arm at the aim point
      const m = me.aimPoint.clone().sub(head); this.aimPitch = Math.atan2(m.y, Math.hypot(m.x, m.z));
      // head bob + sway while walking/sprinting, slow breathing when still (visual only: the aim point is already set)
      const spd = Math.hypot(me.vel.x, me.vel.z), mv = me.onGround && spd > .5 && !zoomed ? Math.min(1.5, spd / 6) : 0;
      this._bobA = (this._bobA || 0) + (mv - (this._bobA || 0)) * Math.min(1, dt * 8);
      this._bobP = (this._bobP || 0) + dt * 1.31 * Math.max(spd, 2);
      const ba = this._bobA, ph = this._bobP, br = performance.now() / 1000;
      camera.position.y += (Math.abs(Math.sin(ph)) - .5) * .07 * ba; camera.position.addScaledVector(right, Math.cos(ph) * .04 * ba);
      camera.rotateZ(Math.cos(ph) * .007 * ba); camera.rotateX(Math.sin(br * 1.3) * .0015 * (1 - ba) + (Math.abs(Math.sin(ph)) - .5) * .004 * ba);
      if (me.avatar.landT > 0) camera.position.y -= me.avatar.landT * .12;
      // crosshair style
      const it = me.item; $('cross').className = it && (it.type === 'melee' || it.type === 'heal' || it.type === 'buff') ? 'melee' : '';
    } else {
      // dead / eliminated / before start: orbit or follow someone
      const alive = this.players.filter(P => P.alive);
      let F = this.spectate && this.spectate.alive ? this.spectate : (me && me.alive ? me : alive[0]);
      if (me && !me.alive && this.started && (keys.has('ArrowLeft') || keys.has('ArrowRight')) && !this._specKey) { this._specKey = true; const i = alive.indexOf(F); F = this.spectate = alive[(i + (keys.has('ArrowRight') ? 1 : alive.length - 1)) % alive.length]; } else if (!keys.has('ArrowLeft') && !keys.has('ArrowRight')) this._specKey = false;
      if (!this.started && me) F = me;
      const tgt = F ? F.pos.clone().setY(F.pos.y + 1.6) : new THREE.Vector3(0, 5, 0);
      this._orb = (this._orb || 0) + dt * .25;
      const a = !this.started && me ? this.camYaw + Math.PI + Math.sin(this._orb) * .3 : this._orb;
      const want = tgt.clone().add(new THREE.Vector3(Math.sin(a) * -7, 3, Math.cos(a) * -7));
      if (!this.started && me) want.copy(tgt).add(new THREE.Vector3(-Math.sin(this.camYaw) * 5, 1.5, -Math.cos(this.camYaw) * 5));
      this.camPos.lerp(want, Math.min(1, dt * 4)); camera.position.copy(this.camPos); camera.lookAt(tgt);
      camera.fov = 70; camera.updateProjectionMatrix(); $('scope').style.display = 'none';
    }
    if (this.testCam) { camera.position.copy(this.testCam.pos); camera.lookAt(this.testCam.look); }
    // shake
    // shake: smooth layered noise, amplitude grows with the square of the trauma (fx.shake falls off with distance)
    const s = this.fx.shake; if (s > 0) {
      const t = performance.now() / 1000, a = s * s * .8 + s * .2;
      const nx = Math.sin(t * 37.1) * .6 + Math.sin(t * 61.7 + 1.3) * .4, ny = Math.sin(t * 41.3 + 2.1) * .6 + Math.sin(t * 73.9 + .7) * .4, nr = Math.sin(t * 29.3 + 4) * .7 + Math.sin(t * 53.1) * .3;
      camera.position.x += nx * a * .1; camera.position.y += ny * a * .1;
      camera.rotateX(ny * a * .012); camera.rotateY(nx * a * .012); camera.rotateZ(nr * a * .018);
    }
  }
  _assist(dt) {
    const me = this.me; if (!me.item || !['gun', 'beam'].includes(me.item.type)) return;
    let best = null, ba = .07;
    const e = new THREE.Vector3(me.pos.x, me.pos.y + 1.6, me.pos.z);
    for (const P of this.targets()) {
      if (P === me || P.base === me.base || P.invis > 0) continue;
      const d = P.pos.distanceTo(me.pos); if (d > 80) continue;
      const yaw = Math.atan2(P.pos.x - me.pos.x, P.pos.z - me.pos.z);
      let dy = yaw - this.camYaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
      if (Math.abs(dy) < ba && this.world.clear(e, new THREE.Vector3(P.pos.x, P.pos.y + 1.2, P.pos.z))) { ba = Math.abs(dy); best = { dy, P, d }; }
    }
    if (best) {
      this.camYaw += best.dy * Math.min(1, dt * 3.5);
      const want = Math.atan2(best.P.pos.y + 1.1 - (me.pos.y + 1.6), best.d) + .02;
      if (Math.abs(want - this.camPitch) < .2) this.camPitch += (want - this.camPitch) * Math.min(1, dt * 2.5);
    }
  }

  // ---------- HUD
  hudSlots() {
    const me = this.me; if (!me) return;
    const hb = $('hotbar'); hb.innerHTML = '';
    me.slots.forEach((s, i) => {
      const d = document.createElement('div'); d.className = 'hs' + (i === me.cur ? ' cur' : '');
      d.innerHTML = `<span class="k">${i + 1}</span>` + (s ? `<span class="ic">${itemIcon(s.it, 54)}</span><span class="am" data-i="${i}"></span><span class="rar" style="background:${RARITY_CSS[s.it.rarity]}"></span>` : '');
      hb.appendChild(d);
    });
    const it = me.item;
    $('itemname').innerHTML = it ? `<span style="color:${RARITY_CSS[it.rarity]}">${it.name}</span><small>${RARITY_NAMES[it.rarity]} · ${describe(it)}</small>` : '';
  }
  _hud(dt) {
    const me = this.me;
    // cores
    const cores = $('cores');
    if (!this.hudBuilt) {
      this.hudBuilt = true; cores.innerHTML = '';
      for (const B of this.world.bases) { const P = this.players.find(Q => Q.base === B.i); const d = document.createElement('div'); d.className = 'core' + (P === me ? ' me' : ''); d.innerHTML = `<span style="color:#${new THREE.Color(B.color).getHexString()}">◆ ${esc(P ? P.name : TEAM_NAMES[B.i])}</span> <span class="st"></span><div class="bar"><i style="background:#${new THREE.Color(B.color).getHexString()}"></i></div>`; cores.appendChild(d); B.el = d; }
      this.hudSlots();
    }
    for (const B of this.world.bases) {
      const P = this.players.find(Q => Q.base === B.i);
      B.el.classList.toggle('dead', B.core.dead && (!P || !P.alive));
      B.el.querySelector('i').style.width = Math.max(0, B.core.hp / B.core.max * 100) + '%';
      B.el.querySelector('.st').textContent = P ? (P.eliminated ? '✖ OUT' : !P.alive ? '💀' : B.core.dead ? '⚠ no core' : '') : '';
    }
    const left = Math.max(0, 480 - this.time), rem = this.time > 600 ? Math.max(0, 660 - this.time) : this.sudden ? Math.max(0, 600 - this.time) : left, mm = Math.floor(rem / 60), ss = Math.floor(rem % 60);
    $('timer').textContent = this.started ? (this.time > 600 ? `OVERTIME ${mm}:${String(Math.max(0, ss)).padStart(2, '0')}` : this.sudden ? `SUDDEN DEATH ${mm}:${String(Math.max(0, ss)).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`) : '';
    $('timer').className = this.sudden ? 'sd' : '';
    if (!me) return;
    $('hpbar').querySelector('i').style.width = Math.max(0, me.hp / me.maxHp * 100) + '%';
    $('hpbar').querySelector('span').textContent = `${Math.ceil(Math.max(0, me.hp))} HP`;
    $('shbar').querySelector('i').style.width = me.shield + '%';
    $('shbar').querySelector('span').textContent = me.shield > 0 ? `${Math.ceil(me.shield)} shield` : '';
    $('gold').textContent = `🪙 ${me.gold}   ⚔️ ${me.kills}`;
    const buffs = [];
    if (me.speedBuff > 0) buffs.push(`👟 ${me.speedBuff | 0}`); if (me.jetpack > 0) buffs.push(`🎒 ${me.jetpack | 0} (hold Space)`); if (me.invis > 0) buffs.push(`👻 ${me.invis | 0}`);
    if (me.rage > 0) buffs.push(`🥤 ${me.rage | 0}`); if (me.jumpBuff > 0) buffs.push(`🦘 ${me.jumpBuff | 0}`); if (me.bubble > 0) buffs.push(`🫧 ${me.bubble | 0}`);
    if (me.fx.burn > 0) buffs.push('🔥 burning'); if (me.fx.slow > 0) buffs.push('🧊 frozen'); if (me.fx.poison > 0) buffs.push('☠️ poisoned'); if (me.fx.root > 0) buffs.push('🪤 trapped'); if (me.fx.stun > 0) buffs.push('⚡ stunned');
    const bh = buffs.map(b => `<b>${b}</b>`).join(''); if (bh !== this._bh) { this._bh = bh; $('buffs').innerHTML = bh; }
    // ammo
    const s = me.slots[me.cur]; let am = '';
    if (s) {
      const it = s.it;
      if (it.type === 'gun') am = me.reloadT > 0 ? `<span class="rl">Reloading…</span>` : `${s.mag}<small> / ${s.ammo}</small>`;
      else if (it.type === 'beam') am = `${Math.ceil(s.fuel / it.fuel * 100)}<small>% fuel</small>`;
      else if (s.count != null) am = `×${s.count}` + (it.what === 'c4' && me.c4Detonate ? '<br><span class="rl">Fire = detonate</span>' : '');
      if (me.useT > 0) am = `<span class="rl">Using… ${me.useT.toFixed(1)}s (hold)</span>`;
    }
    if (am !== this._am) { this._am = am; $('ammo').innerHTML = am; }
    document.querySelectorAll('#hotbar .am').forEach(el => { const sl = me.slots[+el.dataset.i]; if (!sl) return; el.textContent = sl.it.type === 'gun' ? sl.mag : sl.it.type === 'beam' ? Math.ceil(sl.fuel / sl.it.fuel * 100) + '%' : sl.count != null ? '×' + sl.count : ''; });
    // prompt
    let pr = '';
    if (me.alive) { for (const c of this.world.chests) if (!c.open && Math.hypot(c.x - me.pos.x, c.z - me.pos.z) + Math.abs(c.y - me.pos.y) < 2.6) { pr = `<kbd>E</kbd> Open <span style="color:${RARITY_CSS[c.rarity]}">${RARITY_NAMES[c.rarity]} chest</span>`; break; } }
    if (pr !== this._pr) { this._pr = pr; $('prompt').innerHTML = pr; $('prompt').style.display = pr ? 'block' : 'none'; }
    // damage vignette, flash
    $('vig').style.opacity = me.alive ? Math.min(1, me.hurtT * 2 + (me.hp < 30 ? .35 + Math.sin(performance.now() / 200) * .1 : 0)) : 0;
    $('flash').style.opacity = Math.min(1, me.fx.flash / 1.5);
    // death screen
    const dead = $('dead');
    if (!me.alive && this.started && !this.over) {
      dead.style.display = 'flex';
      $('deadT').textContent = me.eliminated ? 'Eliminated' : 'Knocked out!';
      $('deadS').textContent = me.eliminated ? 'Your core was destroyed. Spectating — ← → to switch.' : `Back at your base in ${Math.max(0, Math.ceil(me.respawnT))}…`;
    } else dead.style.display = 'none';
    // scoreboard
    const board = $('board');
    if (keys.has('Tab')) { board.style.display = 'block'; board.innerHTML = scoreTable(this); } else board.style.display = 'none';
    this._mini();
  }
  _mini() {
    const c = $('mini'), x = c.getContext('2d'), S = c.width, me = this.me;
    if (!this._miniBg) {
      // render a top-down height/colour map once
      const bg = document.createElement('canvas'); bg.width = bg.height = 128; const b = bg.getContext('2d'); const img = b.createImageData(128, 128);
      const gcol = new THREE.Color(this.stage.def.ground.color);
      for (let i = 0; i < 128; i++) for (let j = 0; j < 128; j++) {
        const wx = (i / 128 - .5) * HALF * 2, wz = (j / 128 - .5) * HALF * 2, k = (j * 128 + i) * 4;
        const h = this.world.ground(wx, wz); let col = gcol.clone().multiplyScalar(.7 + h * .04);
        if (this.world.def.water != null && h < this.world.def.water) col = new THREE.Color(this.world.def.ice ? 0xcfe6f2 : 0x2a6a8a);
        if (!this.nav.free(wx, wz)) col.multiplyScalar(.45);
        img.data[k] = col.r * 255; img.data[k + 1] = col.g * 255; img.data[k + 2] = col.b * 255; img.data[k + 3] = 255;
      }
      b.putImageData(img, 0, 0); this._miniBg = bg;
    }
    x.clearRect(0, 0, S, S); x.globalAlpha = .9; x.drawImage(this._miniBg, 0, 0, S, S); x.globalAlpha = 1;
    const m = v => (v / (HALF * 2) + .5) * S;
    for (const B of this.world.bases) { x.fillStyle = '#' + new THREE.Color(B.color).getHexString(); x.globalAlpha = B.core.dead ? .3 : 1; x.beginPath(); x.arc(m(B.x), m(B.z), 12, 0, 7); x.fill(); x.globalAlpha = 1; x.strokeStyle = '#fff'; x.lineWidth = 2; x.stroke(); }
    for (const ch of this.world.chests) if (!ch.open) { x.fillStyle = RARITY_CSS[ch.rarity]; x.fillRect(m(ch.x) - 4, m(ch.z) - 4, 8, 8); }
    for (const P of this.players) {
      if (!P.alive || (P.invis > 0 && P !== me)) continue;
      if (P !== me && me && me.alive && P.pos.distanceTo(me.pos) > 60 && !P.moving === false && P.fireCd <= 0) { /* far & quiet: still shown */ }
      x.save(); x.translate(m(P.pos.x), m(P.pos.z)); x.rotate(-P.yaw + Math.PI);
      x.fillStyle = '#' + new THREE.Color(TEAM_COLORS[P.base]).getHexString(); x.strokeStyle = P === me ? '#fff' : '#000'; x.lineWidth = 2.5;
      x.beginPath(); x.moveTo(0, -11); x.lineTo(8, 8); x.lineTo(0, 4); x.lineTo(-8, 8); x.closePath(); x.fill(); x.stroke(); x.restore();
    }
  }
  dispose() {
    this.combat.clear();
    for (const P of this.players) { audio.loop('beam' + P.id, 'flame', null, false); audio.loop('spin' + P.id, 'minigun_spin', null, false); audio.loop('jet' + P.id, 'jetpack', null, false); }
    this.stage.dispose();
    if (this.net) { this.net.on.msg = null; this.net.on.host = null; this.net.on.left = null; }
  }
  render(dt = 0) { this.stage.tick(performance.now() / 1000, camera); post.render(this.scene, camera, dt); }
}

// ------------------------------------------------------------ UI helpers
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function css(P) { return '#' + new THREE.Color(TEAM_COLORS[P.base]).getHexString(); }
function weaponIcon(P) { const it = P.item; return it ? itemIcon(it, 26) : '💥'; }
function describe(it) {
  switch (it.type) {
    case 'gun': return it.proj ? `${it.P.dmg} dmg${it.P.radius ? ' · explosive' : ''}${it.P.homing ? ' · homing' : ''}` : `${it.dmg}${it.pellets ? '×' + it.pellets : ''} dmg · ${it.auto ? 'automatic' : 'semi-auto'}${it.zoom ? ' · V to zoom' : ''}`;
    case 'throw': return `${it.P.dmg ? it.P.dmg + ' dmg · ' : ''}${it.P.fx && it.P.fx !== 'frag' && it.P.fx !== 'none' ? it.P.fx : it.P.radius ? 'explodes' : 'thrown'}`;
    case 'melee': return `${it.dmg} dmg melee`;
    case 'beam': return `${it.dps} dmg/s · hold to use`;
    case 'place': return 'place it in front of you';
    case 'heal': return `${it.hp ? '+' + it.hp + ' HP ' : ''}${it.shield ? '+' + it.shield + ' shield' : ''} · hold`;
    case 'buff': return `${it.dur ? it.dur + 's power-up' : 'grapple: aim at a wall and fire'}`;
    case 'call': return 'throw the marker, strike from the sky';
  }
  return '';
}
function lootLine(it, dropped) {
  const d = document.createElement('div'); d.style.borderLeftColor = RARITY_CSS[it.rarity];
  d.innerHTML = `${it.type ? itemIcon(it, 30) : it.icon} <span style="color:${RARITY_CSS[it.rarity]}">${esc(it.name)}</span>` + (dropped ? ` <small style="color:#aaa">(dropped ${esc(dropped.it.name)})</small>` : '');
  $('loot').prepend(d); setTimeout(() => d.remove(), 4000);
  while ($('loot').children.length > 5) $('loot').lastChild.remove();
}
let toastT = 0;
function showToast(t) { const e = $('toast'); e.textContent = t; e.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => e.style.opacity = 0, 2600); }
function scoreTable(g) {
  const rows = g.players.slice().sort((a, b) => (b.kills - a.kills) || (b.gold - a.gold));
  return `<table><tr><th>Player</th><th>Kills</th><th>KOs</th><th>Gold</th><th>Core</th></tr>` + rows.map(P => `<tr><td style="color:${css(P)}">${esc(P.name)}${P.bot || P.diff ? ` <small style="color:#999">CPU ${DIFFS[P.diff]?.name || ''}</small>` : ''}</td><td>${P.kills}</td><td>${P.deaths}</td><td>${P.gold}</td><td>${g.world.bases[P.base].core.dead ? '✖' : Math.ceil(g.world.bases[P.base].core.hp)}</td></tr>`).join('') + '</table>';
}
function screen(id) { for (const s of document.querySelectorAll('.screen')) if (s.id !== 'load') s.classList.toggle('on', s.id === id || (id === 'hud' && s.id === 'hud')); if (id !== 'hud' && game && game.started && id !== 'pause' && id !== 'results' && id !== 'settings' && id !== 'help') $('hud').classList.remove('on'); }
function togglePause() {
  if (!game) return;
  if (game.net) { // online can't pause the world: just show the menu
    $('pause').classList.toggle('on'); return;
  }
  game.paused = !game.paused; $('pause').classList.toggle('on', game.paused);
}

// ------------------------------------------------------------ title backdrop
let backdrop = null, demoT = 0;
function showTitle() {
  if (game) { game.dispose(); game = null; }
  if (net) { net.leave(); net = null; }
  screen('title'); $('hud').classList.remove('on');
  if (!backdrop) backdrop = new Stage(mapById(settings.map), 4, 7);
  audio.music('menu'); audio.ambience(null);
  $('stats').textContent = `Wins ${stats.wins} · Matches ${stats.games} · Knockouts ${stats.kills} · Gold ${stats.gold}`;
}
function renderBackdrop(dt) {
  demoT += dt * .05;
  const r = 70; camera.position.set(Math.cos(demoT) * r, 30, Math.sin(demoT) * r);
  camera.fov = 60; camera.updateProjectionMatrix();
  camera.lookAt(0, 0, 0);
  backdrop.world.update(dt, performance.now() / 1000); backdrop.fx.update(dt, camera); backdrop.follow(new THREE.Vector3(0, 0, 0));
  renderer.toneMappingExposure = backdrop.def.exposure;
  backdrop.tick(performance.now() / 1000, camera);
  post.render(backdrop.scene, camera, dt);
}

// ------------------------------------------------------------ setup screen
const MAP_ART = { nature: 'linear-gradient(160deg,#5c8a3a,#2c4a22)', paintball: 'linear-gradient(160deg,#ff3a8a,#3ac8ff 60%,#ffe03a)', junkyard: 'linear-gradient(160deg,#8a6a4a,#3a3a3a)', town: 'linear-gradient(160deg,#9a4b36,#5a5f66)', canyon: 'linear-gradient(160deg,#d8954a,#9a4a32)', winter: 'linear-gradient(160deg,#eef4fa,#7a98b8)', spring: 'linear-gradient(160deg,#f7b8d4,#62943a)', summer: 'linear-gradient(160deg,#3ad8e8,#e2c58e)', fall: 'linear-gradient(160deg,#e8701a,#7a3a1a)' };
const MAP_ICON = { nature: '🌲', paintball: '🎨', junkyard: '🚗', town: '🏙️', canyon: '🌵', winter: '❄️', spring: '🌸', summer: '🏖️', fall: '🎃' };
function buildSetup() {
  const maps = $('maps'); maps.innerHTML = '';
  for (const m of MAPS) {
    const b = document.createElement('button'); b.className = 'mapcard' + (m.id === settings.map ? ' sel' : ''); b.style.background = MAP_ART[m.id];
    b.innerHTML = `${m.season ? `<span class="season">${m.season}</span>` : ''}<span style="position:absolute;top:22%;left:0;right:0;text-align:center;font-size:38px">${MAP_ICON[m.id]}</span><span class="nm">${m.name}</span>`;
    b.onclick = () => { settings.map = m.id; saveSettings(); buildSetup(); audio.play('ui'); };
    maps.appendChild(b);
  }
  $('mapblurb').textContent = mapById(settings.map).blurb;
  const counts = $('counts'); counts.innerHTML = '';
  for (const n of [2, 3, 4]) { const b = document.createElement('button'); b.textContent = `${n} players`; b.className = n === settings.count ? 'sel' : ''; b.onclick = () => { settings.count = n; saveSettings(); buildSetup(); audio.play('ui'); }; counts.appendChild(b); }
  const diffs = $('diffs'); diffs.innerHTML = '';
  for (const [k, D] of Object.entries(DIFFS)) { const b = document.createElement('button'); b.innerHTML = `<span class="d-${k}">${D.name}</span>`; b.className = k === settings.diff ? 'sel' : ''; b.onclick = () => { settings.diff = k; settings.diffs = null; saveSettings(); buildSetup(); audio.play('ui'); }; diffs.appendChild(b); }
  const slots = $('slots'); slots.innerHTML = '';
  for (let i = 0; i < settings.count; i++) {
    const d = document.createElement('div'); d.className = 'slot';
    const col = '#' + new THREE.Color(TEAM_COLORS[i]).getHexString();
    if (i === 0) d.innerHTML = `<div class="team" style="color:${col}">${TEAM_NAMES[i]} base</div><div>🙂 ${esc(settings.name)}${settings.name === 'You' ? '' : ' (you)'}</div>`;
    else {
      const cur = (settings.diffs && settings.diffs[i]) || settings.diff;
      d.innerHTML = `<div class="team" style="color:${col}">${TEAM_NAMES[i]} base</div><div>🤖 CPU</div><select>${Object.entries(DIFFS).map(([k, D]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${D.name}</option>`).join('')}</select>`;
      d.querySelector('select').onchange = e => { settings.diffs = settings.diffs || {}; settings.diffs[i] = e.target.value; saveSettings(); };
    }
    slots.appendChild(d);
  }
  $('setupNote').textContent = settings.diff === 'impossible' ? 'Impossible CPUs are nearly unbeatable. Good luck!' : '';
}

// ------------------------------------------------------------ start a match
function startGame(cfg) {
  $('load').classList.add('on'); $('load').querySelector('.msg').textContent = `Building ${mapById(cfg.map).name}…`; $('load').querySelector('.bar i').style.width = '60%';
  setTimeout(() => {
    try {
      if (game) game.dispose();
      game = new Game(cfg);
      screen('hud'); $('hud').classList.add('on');
      $('results').classList.remove('on'); $('pause').classList.remove('on');
      renderer.toneMappingExposure = game.stage.def.exposure;
      // compile while hidden
      renderer.compile(game.scene, camera);
    } catch (e) { console.error(e); $('load').querySelector('.err').textContent = e.stack || e; return; }
    $('load').querySelector('.msg').textContent = 'Loading textures…';
    Promise.race([texReady(), new Promise(r => setTimeout(r, 20000))]).then(() => $('load').classList.remove('on'));
  }, 30);
}
function offlineConfig() {
  const rnd = RNG((Math.random() * 1e9) | 0);
  const myId = 1; const slots = [];
  const names = NAMES.slice().sort(() => Math.random() - .5);
  for (let i = 0; i < settings.count; i++) {
    const look = i === 0 ? myLook() : randomLook(rnd, TEAM_COLORS[i]);
    const diff = i === 0 ? (Q.get('auto') || null) : (settings.diffs && settings.diffs[i]) || settings.diff;
    slots.push({ id: i + 1, name: i === 0 ? settings.name : `${names[i]}`, base: i, look, bot: diff, owner: myId });
  }
  return { map: settings.map, seed: (Math.random() * 1e6) | 0, slots, myId };
}
function myLook() { const l = settings.look || randomLook(RNG(42), 0); settings.look = l; saveSettings(); return Object.assign({}, l, { shirt: TEAM_COLORS[0] }); }
function showResults(g) {
  if (game !== g) return;
  const me = g.me, won = g.winner && g.winner === me;
  if (!g.counted) { g.counted = true; stats.games++; if (won) stats.wins++; if (me) { stats.kills += me.kills; stats.gold += me.gold; } store.set('stats', stats); }
  $('resT').textContent = won ? 'Victory!' : g.winner ? `${g.winner.name} wins` : 'Draw';
  $('resT').style.color = won ? '#ffd84a' : '#fff';
  $('resS').textContent = `${mapById(g.cfg.map).name} · ${Math.floor(g.time / 60)}:${String(Math.floor(g.time % 60)).padStart(2, '0')}`;
  const rows = g.players.slice().sort((a, b) => (b === g.winner) - (a === g.winner) || (b.kills - a.kills) || (b.gold - a.gold));
  $('resTable').innerHTML = `<tr><th>#</th><th>Player</th><th>Knockouts</th><th>Times out</th><th>Gold</th><th>Damage</th></tr>` + rows.map((P, i) => `<tr><td>${i + 1}</td><td style="color:${css(P)};text-align:left">${esc(P.name)}${P.diff ? ` <small style="color:#999">CPU ${DIFFS[P.diff].name}</small>` : ''}</td><td>${P.kills}</td><td>${P.deaths}</td><td>${P.gold}</td><td>${Math.round(P.dmgDone)}</td></tr>`).join('');
  $('results').classList.add('on');
  $('resAgain').style.display = g.net && !g.net.isHost ? 'none' : '';
}

// ------------------------------------------------------------ online
let net = null;
function onlineScreen() {
  screen('online');
  $('onStart').style.display = ''; $('onLobby').style.display = 'none';
  $('onName').value = settings.name;
  const sp = netSupport(); $('onMsg').textContent = sp.ok ? 'Up to 4 players. Empty places are filled with CPUs.' : sp.reason;
}
async function goOnline(code) {
  settings.name = $('onName').value.trim() || settings.name; saveSettings();
  $('onMsg').textContent = code ? `Looking for room ${code.toUpperCase()}…` : 'Making a room…';
  net = new Net();
  net.on.players = list => lobbyList(list);
  net.on.start = d => { const cfg = Object.assign({}, d.cfg, { myId: net.id, net }); startGame(cfg); };
  net.on.error = m => { $('onMsg').textContent = m; };
  net.on.host = () => lobbyList(net.players);
  try { if (code) await net.join(code, settings.name, myLook()); else await net.host(settings.name, myLook()); }
  catch (e) { $('onMsg').textContent = e.message || String(e); net = null; return; }
  $('onStart').style.display = 'none'; $('onLobby').style.display = '';
  $('onRoom').textContent = net.code;
  lobbyList(net.players);
}
function lobbyList(list) {
  if (!net) return;
  $('onList').innerHTML = list.map((p, i) => `<div style="color:#${new THREE.Color(TEAM_COLORS[i] ?? 0xffffff).getHexString()}">${i < 4 ? TEAM_NAMES[i] : ''} · ${esc(p.name)}${p.me ? ' (you)' : ''}${p.id === net.room.hostId ? ' 👑 host' : ''}</div>`).join('');
  const host = net.isHost;
  $('onWait').textContent = host ? '' : 'Waiting for the host to start…';
  const ho = $('onHostOpts');
  if (!host) { ho.innerHTML = ''; return; }
  if (!ho.dataset.built) {
    ho.dataset.built = 1;
    ho.innerHTML = `<div class="label">Map</div><select id="onMap" style="font:inherit;padding:6px;border-radius:8px;background:#111;color:#fff">${MAPS.map(m => `<option value="${m.id}" ${m.id === settings.map ? 'selected' : ''}>${m.name}${m.season ? ' (' + m.season + ')' : ''}</option>`).join('')}</select>
      <div class="label">Fill empty places with CPUs</div><select id="onFill" style="font:inherit;padding:6px;border-radius:8px;background:#111;color:#fff"><option value="0">No CPUs</option>${Object.entries(DIFFS).map(([k, D]) => `<option value="${k}" ${k === 'medium' ? 'selected' : ''}>${D.name} CPUs (up to 4 fighters)</option>`).join('')}</select>
      <div class="row" style="margin-top:16px"><button class="primary" id="onGo">Start match ▶</button></div>`;
    $('onGo').onclick = () => hostStart();
  }
}
function hostStart() {
  const list = net.players.slice(0, 4);
  const fill = $('onFill').value; const map = $('onMap').value;
  if (list.length < 2 && fill === '0') { $('onWait').textContent = 'You need at least 2 fighters — wait for a friend or add CPUs.'; return; }
  const rnd = RNG((Math.random() * 1e9) | 0); const slots = [];
  list.forEach((p, i) => slots.push({ id: p.id, name: p.name, base: i, look: Object.assign({}, p.info.look || randomLook(rnd, 0), { shirt: TEAM_COLORS[i] }), bot: null, owner: p.id }));
  if (fill !== '0') { const names = NAMES.slice().sort(() => Math.random() - .5); for (let i = slots.length; i < 4; i++) slots.push({ id: 100 + i, name: names[i], base: i, look: randomLook(rnd, TEAM_COLORS[i]), bot: fill, owner: net.id }); }
  const cfg = { map, seed: (Math.random() * 1e6) | 0, slots };
  net.send({ t: 'start', cfg });
  startGame(Object.assign({}, cfg, { myId: net.id, net }));
}

// ------------------------------------------------------------ settings / help
function buildSettings() {
  $('sName').value = settings.name;
  $('sMaster').value = settings.master; $('sSfx').value = settings.sfx; $('sMusic').value = settings.music; $('sSens').value = settings.sens;
  $('sAssist').checked = settings.assist; $('sInvert').checked = settings.invert;
  const q = $('sQual'); q.innerHTML = '';
  for (const k of ['low', 'medium', 'high', 'ultra']) { const b = document.createElement('button'); b.textContent = k[0].toUpperCase() + k.slice(1); b.className = k === settings.quality ? 'sel' : ''; b.onclick = () => { settings.quality = k; saveSettings(); applyQuality(); buildSettings(); }; q.appendChild(b); }
}
for (const [id, key] of [['sMaster', 'master'], ['sSfx', 'sfx'], ['sMusic', 'music'], ['sSens', 'sens']]) $(id).oninput = e => { settings[key] = +e.target.value; saveSettings(); applyVolumes(); };
$('sAssist').onchange = e => { settings.assist = e.target.checked; saveSettings(); };
$('sInvert').onchange = e => { settings.invert = e.target.checked; saveSettings(); };
$('sName').oninput = e => { settings.name = e.target.value.trim().slice(0, 20) || 'You'; saveSettings(); };
function buildHelp() {
  const order = ['gun', 'throw', 'melee', 'beam', 'place', 'heal', 'buff', 'call'];
  $('itemlist').innerHTML = ITEMS.slice().sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || a.rarity - b.rarity).map(it => `<div style="border-color:${RARITY_CSS[it.rarity]}">${itemIcon(it, 32)} ${esc(it.name)}</div>`).join('');
}
let returnTo = 'title';
$('bPlay').onclick = () => { audio.play('ui'); buildSetup(); screen('setup'); };
$('setupBack').onclick = () => { audio.play('ui_back'); screen('title'); };
$('bStart').onclick = $('bStart2').onclick = () => { audio.play('go'); startGame(offlineConfig()); };
$('bOnline').onclick = () => { audio.play('ui'); onlineScreen(); };
$('onBack').onclick = () => { audio.play('ui_back'); if (net) { net.leave(); net = null; } $('onHostOpts').dataset.built = ''; $('onHostOpts').innerHTML = ''; screen('title'); };
$('bHost').onclick = () => goOnline(null);
$('bJoin').onclick = () => goOnline($('onCode').value);
$('bHelp').onclick = () => { audio.play('ui'); buildHelp(); returnTo = 'title'; screen('help'); };
$('helpBack').onclick = () => { audio.play('ui_back'); if (returnTo === 'pause') { $('help').classList.remove('on'); $('pause').classList.add('on'); } else screen('title'); };
$('bSettings').onclick = () => { audio.play('ui'); buildSettings(); returnTo = 'title'; screen('settings'); };
$('setBack').onclick = () => { audio.play('ui_back'); if (returnTo === 'pause') { $('settings').classList.remove('on'); $('pause').classList.add('on'); } else screen('title'); };
$('pResume').onclick = () => togglePause();
$('pSettings').onclick = () => { buildSettings(); returnTo = 'pause'; $('pause').classList.remove('on'); $('settings').classList.add('on'); };
$('pHelp').onclick = () => { buildHelp(); returnTo = 'pause'; $('pause').classList.remove('on'); $('help').classList.add('on'); };
$('pQuit').onclick = () => { $('pause').classList.remove('on'); showTitle(); };
$('resAgain').onclick = () => { $('results').classList.remove('on'); if (game && game.net) { if (game.net.isHost) { const n = game.net; game.dispose(); game = null; screen('online'); $('onStart').style.display = 'none'; $('onLobby').style.display = ''; net = n; lobbyList(n.players); } } else startGame(offlineConfig()); };
$('resMenu').onclick = () => { $('results').classList.remove('on'); showTitle(); };

// ------------------------------------------------------------ main loop
let last = performance.now(), fpsN = 0, fpsT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000; last = now; dt = Math.min(dt, 1 / 20);
  try {
    if (game) { game.update(dt); game.render(dt); }
    else if (backdrop) renderBackdrop(dt);
  } catch (e) { console.error(e); }
  fpsN++; fpsT += dt; if (fpsT > 1) { window.__fps = fpsN / fpsT; fpsN = 0; fpsT = 0; }
}

// test hooks
window.BB = { edge() { fireEdgeQueued = true; }, get game() { return game; }, THREE, settings, audio, startGame, offlineConfig, ITEMS, byId, MAPS };

applyQuality(); applyVolumes();
await loadModels().catch(e => console.warn('models', e));
try {
  backdrop = new Stage(mapById(settings.map), 4, 7);
  $('load').querySelector('.bar i').style.width = '100%';
  $('load').classList.remove('on');
  if (Q.get('play')) {   // ?play=<map>&n=4&diff=hard  : straight into a match (testing)
    settings.map = Q.get('play'); settings.count = +(Q.get('n') || 4); settings.diff = Q.get('diff') || 'medium'; settings.diffs = null;
    startGame(offlineConfig());
  } else showTitle();
} catch (e) { console.error(e); $('load').querySelector('.err').textContent = 'Something went wrong while loading:\n' + (e.stack || e); }
requestAnimationFrame(frame);
