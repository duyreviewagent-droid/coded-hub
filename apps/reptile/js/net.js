// net.js — Reptile-Seek multiplayer (up to 8 players, no game server: see p2p.js).
//
//   const n = new Net(RS);                 // RS = window.RS (needs RS.world, RS.scene, RS.camera, RS.renderer, RS.player)
//   if (!n.supported()) show(n.reason);    // "Online play needs …"
//   const code = await n.host(name, species);   await n.join(code, name, species);   // both throw Error {code, message}
//   n.update(dt)                           // every frame, AFTER RS.player.update(): sends own state at 12 Hz, moves the
//                                          // remote creatures, replays their actions, places name tags, syncs the box
//   n.setStats({ score, hp, alive })       // whenever they change (or set RS.score / RS.hp / RS.alive and Net reads them)
//   n.send('eat', { foodId })              // after the local player ate food (main.js already removed it locally)
//   n.send('chat', { text })               // shown to everyone (and echoed to yourself as a 'chat' event)
//   n.send('act', { kind })                // optional: 'attack' | 'special' | 'jump' | 'color' — normally not needed,
//                                          // Net picks actions up from RS.player.act by itself (n.autoActs = true)
//   n.onEvent(fn) -> unsubscribe           // fn({ type, from, name, data })
//   n.peers                                // Map id -> { id, name, species, creature, score, hp, alive, stale }
//   n.scoreboard()                         // [{ id, name, species, score, hp, alive, me, host }] sorted by score
//   n.leave()
//
// Event types: 'joined' {code, host, hostId, players, seed} · 'join' {species} · 'leave' {why:'left'|'lost'} ·
//   'chat' {text} · 'eat' {foodId} · 'eat-denied' {foodId, by} · 'host' {id, old, you} · 'box' {stage, half, nextAt} ·
//   'act' {kind} · 'species' {species} · 'error' {code, msg} · 'left' {} · any custom n.send(type, data) arrives as type.
//
// The HOST is authoritative for the red boundary box (clients get world.netBox = true and world.setBox(...)) and for
// food conflicts (first claim wins; the loser gets 'eat-denied'). RS.food (array or Map of {id, kind, pos, alive}) and
// RS.eatFood(id, byRemote) must exist and food ids must be the same on every machine (seeded).
import * as THREE from 'three';
import { Creature, SPECIES } from './creatures.js';
import { P2PRoom, support, newCode, cleanName, MAX } from './p2p.js';

const SEND_HZ = 12;           // own state packets per second
const DELAY = 120;            // ms: remote players are shown this far in the past (smooths jitter)
const EXTRAP = 250;           // ms: keep moving along the last velocity when packets stop, then hold
const STALE = 3000;           // ms without state: the tag dims
const BUF = 24;
const CHAT_MAX = 140, CHAT_BURST = 6, CHAT_WINDOW = 8000;
const BOX_RESYNC = 10;        // s: host re-sends the box this often (also on every shrink)
const ICON = { lizard: '🦎', frog: '🐸', chameleon: '🦎', komodo: '🐉' };
const V3 = THREE.Vector3, _v = new V3(), _w = new V3();
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const r3 = x => Math.round(x * 1000) / 1000;
const num = (x, d = 0) => (typeof x === 'number' && isFinite(x) ? x : d);
export const cleanText = s => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g, ' ').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);

export class Net {
  constructor(RS, opts = {}) {
    this.RS = RS;
    this.id = 1 + Math.floor(Math.random() * 2147483000);   // this session's player id (lowest id becomes next host)
    this.peers = new Map();
    this.room = null; this.code = null; this.connected = false; this.isHost = false; this.hostId = 0;
    this.name = 'Reptile'; this.species = 'lizard'; this.seed = opts.seed ?? null;
    this.reason = ''; this.stats = { score: 0, hp: 100, alive: true };
    this.eaten = new Map();   // foodId -> id of the player who ate it
    this.autoActs = true;     // pick up the local player's actions (tongue, bite, special, colour, jump) by itself
    this.remoteSounds = true; // play remote creatures' sounds through RS.audio
    this.tags = true;         // name tags over remote players
    this._fns = []; this._sendT = 0; this._boxT = 0; this._lastStage = -1; this._lastAct = {}; this._chatLog = new Map();
    this._layer = null; this._rect = null; this._rectT = 0;
  }

  supported() { const s = support(); this.reason = s.reason; return s.ok; }
  onEvent(fn) { this._fns.push(fn); return () => { this._fns = this._fns.filter(f => f !== fn); }; }
  get count() { return this.connected ? 1 + this.peers.size : 0; }
  get max() { return MAX; }

  async host(name, species) { return this._open(newCode(), true, name, species); }
  async join(code, name, species) {
    code = String(code || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (code.length !== 5) throw Object.assign(new Error('Room codes are 5 letters.'), { code: 'badcode' });
    try { return await this._open(code, false, name, species); }
    catch (e) { if (e.code !== 'noroom') throw e; return this._open(code, false, name, species); }   // relays can be slow: one retry
  }
  // get back into the same room after losing it (e.g. the network went away): if the host is gone, the lowest id hosts
  async rejoin() { if (!this._last) throw new Error('No room to go back to.'); const { code, name, species } = this._last; return this._open(code, false, name, species, true); }

  async _open(code, asHost, name, species, rejoin = false) {
    if (!this.supported()) throw Object.assign(new Error(this.reason), { code: 'unsupported' });
    this.leave(true);
    this.name = cleanName(name); this.species = SPECIES[species] ? species : (this.RS.player && this.RS.player.id) || 'lizard';
    const room = this.room = new P2PRoom({ id: this.id, name: this.name, info: { sp: this.species } });
    room.on = {
      peer: (p, fresh) => this.room === room && this._peer(p, fresh),
      peerLeave: (p, why) => this.room === room && this._peerLeave(p, why),
      host: (id, old) => this.room === room && this._host(id, old),
      data: (d, from) => { if (this.room === room && d && typeof d === 'object') try { this._data(d, from); } catch (e) { console.error('net', d.t, e); } },
      error: (code, msg) => { if (this.room !== room) return; this._emit('error', this.id, { code, msg }); this.leave(); },
    };
    const meta = asHost ? { seed: this.seed } : undefined;
    let r;
    try { r = await room.open(code, asHost, { meta, rejoin }); }
    catch (e) { if (this.room === room) { this.room = null; } throw e; }
    if (this.room !== room) throw Object.assign(new Error('Left the room.'), { code: 'cancelled' });
    this.code = r.code; this.connected = true; this.hostId = r.hostId; this.isHost = r.hostId === this.id;
    if (!asHost && r.meta && r.meta.seed != null) this.seed = r.meta.seed;
    this._last = { code: r.code, name: this.name, species: this.species };
    for (const p of r.players) this._peer(p, true);
    this._sendT = 0; this._boxT = 0; this._lastStage = -1;
    this._applyNetBox();
    this._emit('joined', this.id, { code: r.code, host: this.isHost, hostId: this.hostId, players: this.count, seed: this.seed });
    return r.code;
  }

  leave(quiet = false) {
    const was = !!this.room;
    if (this.room) { this.room.leave(); this.room = null; }
    for (const P of this.peers.values()) this._dropPeer(P);
    this.peers.clear(); this.eaten.clear();
    this.connected = false; this.isHost = false; this.hostId = 0; this.code = null;
    const w = this.RS.world; if (w) w.netBox = false;
    if (was && !quiet) this._emit('left', this.id, {});
  }

  setStats(s) { if (s) for (const k of ['score', 'hp', 'alive']) if (s[k] !== undefined) this.stats[k] = s[k]; }
  setSpecies(sp) { if (!SPECIES[sp] || sp === this.species) return; this.species = sp; if (this.room) this.room.setInfo({ sp }); }
  setName(name) { this.name = cleanName(name); if (this.room) this.room.setName(this.name); }

  send(type, data = {}) {
    if (!this.connected) return false;
    switch (type) {
      case 'eat': {
        const f = data.foodId; if (f == null) return false;
        const owner = this.eaten.get(f);
        if (owner != null && owner !== this.id) {   // somebody's claim got there first
          if (this.isHost) { this._emit('eat-denied', this.id, { foodId: f, by: owner }); return false; }
        } else this.eaten.set(f, this.id);
        this.room.send({ t: 'e', f });
        return true;
      }
      case 'chat': {
        const text = cleanText(data.text); if (!text) return false;
        if (!this._chatOk(this.id)) return false;
        this.room.send({ t: 'c', text });
        this._emit('chat', this.id, { text });
        return true;
      }
      case 'act': return this._act(String(data.kind || ''), data);
      default: this.room.send({ t: 'x', k: String(type).slice(0, 24), d: data }); return true;
    }
  }

  scoreboard() {
    const st = this._stats(), list = [];
    if (this.connected) list.push({ id: this.id, name: this.name, species: this.species, score: st.sc, hp: st.hp, alive: !!st.al, me: true, host: this.isHost });
    for (const P of this.peers.values()) list.push({ id: P.id, name: P.name, species: P.species, score: P.score, hp: P.hp, alive: P.alive, me: false, host: P.id === this.hostId });
    return list.sort((a, b) => b.score - a.score || a.id - b.id);
  }

  // ------------------------------------------------------------ per frame
  update(dt) {
    if (!this.room) return;
    dt = Math.min(dt || 0, .1);
    const RS = this.RS, nowL = performance.now();
    if (this.connected) {
      const pl = RS.player;
      if (pl && pl.id !== this.species) this.setSpecies(pl.id);
      if (this.autoActs && pl) this._capture(pl);
      this._sendT -= dt;
      if (this._sendT <= 0) { this._sendT = Math.max(0, this._sendT + 1 / SEND_HZ); this._sendState(); }
      if (this.isHost) this._hostTick(dt);
    }
    if (this.tags) this._layerOn();
    for (const P of this.peers.values()) {
      if (!this._ensureCreature(P)) continue;
      this._drive(P, dt, nowL);
      this._tag(P, nowL);
    }
  }

  // ------------------------------------------------------------ local player -> network
  _stats() {
    const RS = this.RS, s = this.stats;
    return { sc: num(RS.score, num(s.score)), hp: num(RS.hp, num(s.hp, 100)), al: (RS.alive !== undefined ? RS.alive : s.alive) ? 1 : 0 };
  }
  _sendState(to) {
    const c = this.RS.player; if (!c || !this.room) return;
    const st = this._stats();
    this.room.send({
      t: 's', ts: Math.round(performance.now()), sp: c.id,
      p: [r3(c.pos.x), r3(c.pos.y), r3(c.pos.z)], v: [r3(c.vel.x), r3(c.vel.z)], vy: r3(c.vy), yw: r3(c.yaw),
      a: c.air ? 1 : 0, w: c.swim ? 1 : 0, cm: c.act ? c.act.colorMode | 0 : 0, sc: st.sc, hp: Math.round(st.hp), al: st.al,
    }, to);
  }
  // the local player's actions, found by watching its action state change between frames (not from pl.events, which
  // Creature.update clears at its start, so an action fired from an input handler before update would be missed)
  _capture(pl) {
    const A = pl.act, o = this._prev, cur = { pl, tongue: A.tongue, lunge: A.lunge || 0, display: A.display || 0, croak: A.croak || 0, hiss: A.hiss || 0, cm: A.colorMode | 0, air: pl.air };
    this._prev = cur;
    if (!o || o.pl !== pl) return;
    const v3 = p => p ? [r3(p.x), r3(p.y), r3(p.z)] : null;
    if (cur.tongue && cur.tongue !== o.tongue) this._act('attack', { tg: cur.tongue.hit ? v3(cur.tongue.tgt) : null });
    if (cur.lunge > 0 && o.lunge <= 0) this._act('attack', { tg: v3(A.lungeTgt) });
    if (cur.display > o.display + 1e-3 || cur.croak > o.croak + 1e-3 || cur.hiss > o.hiss + 1e-3) this._act('special', {});
    if (cur.cm !== o.cm) this._act('color', { m: cur.cm });
    if (cur.air && !o.air && !pl.hopping && pl.vy > 0) this._act('jump', {});
  }
  _act(kind, data) {
    if (!['attack', 'special', 'jump', 'color'].includes(kind) || !this.connected) return false;
    const t = performance.now();
    if (t - (this._lastAct[kind] || -1e9) < 150) return false;   // the same action reported twice (auto + explicit)
    this._lastAct[kind] = t;
    const m = { t: 'a', k: kind };
    if (Array.isArray(data.tg)) m.tg = data.tg.slice(0, 3).map(Number);
    else if (data.target && data.target.isVector3) m.tg = [r3(data.target.x), r3(data.target.y), r3(data.target.z)];
    if (kind === 'color') m.m = data.m != null ? data.m | 0 : (this.RS.player && this.RS.player.act ? this.RS.player.act.colorMode | 0 : 0);
    if (kind === 'jump' && this.RS.player) m.yw = r3(this.RS.player.yaw);
    this.room.send(m);
    return true;
  }
  _hostTick(dt) {
    const w = this.RS.world; if (!w) return;
    this._boxT -= dt;
    if (w.box.stage !== this._lastStage || this._boxT <= 0) {
      const shrink = this._lastStage >= 0 && w.box.stage !== this._lastStage;
      this._lastStage = w.box.stage; this._boxT = BOX_RESYNC;
      this.room.send(this._boxMsg(false));
      if (shrink) this._emit('box', this.id, { stage: w.box.stage, half: w.box.target, nextAt: w.box.nextAt });
    }
  }
  _boxMsg(snap) {
    const w = this.RS.world, B = w.box;
    return { t: 'b', st: B.stage, na: r3(B.nextAt), h: r3(B.target), now: r3(w.time), snap: snap ? 1 : 0 };
  }
  _applyNetBox() { const w = this.RS.world; if (w) w.netBox = this.connected && !this.isHost; if (this.isHost) this._lastStage = -1; }

  // ------------------------------------------------------------ network -> game
  _peer(p, fresh) {
    let P = this.peers.get(p.id);
    const sp = SPECIES[p.info && p.info.sp] ? p.info.sp : 'lizard';
    if (!P) {
      P = { id: p.id, name: cleanName(p.name), species: sp, creature: null, score: 0, hp: 100, alive: true, stale: false, cm: 0,
        buf: [], off: null, lastTs: -1, lastRecv: 0, got: false, acts: [], wantJump: false, jumpT: 0, tag: null, tagText: '', tagVis: false };
      this.peers.set(p.id, P);
      this._emit('join', p.id, { species: sp });
      if (this.connected) {
        this._sendState(p.id);   // show up straight away for them
        if (this.isHost) this._sync(p.id);
      }
    } else {
      P.name = cleanName(p.name);
      if (P.species !== sp) { P.species = sp; this._killCreature(P); this._emit('species', p.id, { species: sp }); }
    }
  }
  _sync(to) {
    if (!this.RS.world) return;
    this.room.send({ t: 'sync', box: this._boxMsg(true), eaten: [...this.eaten].slice(-2000), seed: this.seed }, to);
  }
  _peerLeave(p, why) {
    const P = this.peers.get(p.id); if (!P) return;
    this._emit('leave', p.id, { why });
    this._dropPeer(P); this.peers.delete(p.id);
  }
  _host(id, old) {
    this.hostId = id; this.isHost = id === this.id;
    this._applyNetBox();
    if (this.isHost) { this._boxT = 0; }
    this._emit('host', id, { id, old, you: this.isHost });
  }
  _data(d, from) {
    let P = this.peers.get(from);
    if (!P) { const p = this.room.players().find(q => q.id === from); if (!p) return; this._peer(p, true); P = this.peers.get(from); }
    switch (d.t) {
      case 's': this._state(P, d); break;
      case 'a': {
        const kind = String(d.k);
        if (!['attack', 'special', 'jump', 'color'].includes(kind)) break;
        if (P.acts.length < 16) P.acts.push({ k: kind, tg: Array.isArray(d.tg) && d.tg.length === 3 ? d.tg.map(Number) : null, m: d.m | 0, yw: num(d.yw, NaN), at: performance.now() + DELAY });
        this._emit('act', from, { kind });
        break;
      }
      case 'c': {
        const text = cleanText(d.text);
        if (text && this._chatOk(from)) this._emit('chat', from, { text });
        break;
      }
      case 'e': this._eat(d.f, from); break;
      case 'ed': this.eaten.set(d.f, +d.by || from); this._removeFood(d.f); this._emit('eat-denied', this.id, { foodId: d.f, by: +d.by || from }); break;
      case 'b': if (from === this.hostId && !this.isHost) this._box(d); break;
      case 'sync': {
        if (from !== this.hostId || this.isHost) break;
        if (d.box) this._box(d.box);
        if (Array.isArray(d.eaten)) for (const e of d.eaten) { if (!Array.isArray(e)) continue; if (!this.eaten.has(e[0])) this.eaten.set(e[0], e[1]); this._removeFood(e[0]); }
        if (d.seed != null) this.seed = d.seed;
        break;
      }
      case 'x': this._emit(String(d.k).slice(0, 24), from, d.d); break;
    }
  }
  _chatOk(id) {
    const t = performance.now(), log = (this._chatLog.get(id) || []).filter(x => t - x < CHAT_WINDOW);
    if (log.length >= CHAT_BURST) { this._chatLog.set(id, log); return false; }
    log.push(t); this._chatLog.set(id, log); return true;
  }
  _eat(f, from) {
    if (f == null || (typeof f !== 'number' && typeof f !== 'string')) return;
    const owner = this.eaten.get(f);
    if (owner != null && owner !== from) {   // already eaten by someone else: the host turns the late claim down
      if (this.isHost) this.room.send({ t: 'ed', f, by: owner }, from);
      return;
    }
    if (owner === from) return;
    this.eaten.set(f, from);
    this._removeFood(f);
    this._emit('eat', from, { foodId: f });
  }
  _removeFood(f) {
    const RS = this.RS, F = RS.food; if (!F) return;
    const it = F instanceof Map ? F.get(f) : Array.isArray(F) ? F.find(o => o && o.id === f) : null;
    if (!it || it.alive === false) return;
    if (typeof RS.eatFood === 'function') RS.eatFood(f, true); else it.alive = false;
  }
  _box(d) {
    const w = this.RS.world; if (!w) return;
    const st = d.st | 0, half = num(d.h, w.box.target), nextAt = w.time + (num(d.na) - num(d.now));
    const shrink = st > (w.box.stage | 0);
    w.setBox(st, nextAt, half);
    if (d.snap) { w.box.half = half; if (w.placeWalls) w.placeWalls(); }
    if (shrink && !d.snap) {
      if (w.onShrink) try { w.onShrink(w.box); } catch (e) { console.error(e); }
      this._emit('box', this.hostId, { stage: st, half, nextAt });
    }
  }
  _state(P, d) {
    if (!Array.isArray(d.p) || d.p.length !== 3) return;
    const ts = num(d.ts); if (ts <= P.lastTs) return;   // old / reordered
    const nowL = performance.now(), sample = nowL - ts;
    P.off = P.off == null || sample < P.off ? sample : P.off + (sample - P.off) * .01;   // sender clock -> ours (min latency, slowly re-rising)
    P.lastTs = ts; P.lastRecv = nowL; P.stale = false;
    const v = Array.isArray(d.v) ? d.v : [0, 0];
    const s = { ts, x: num(d.p[0]), y: num(d.p[1]), z: num(d.p[2]), vx: num(v[0]), vz: num(v[1]), vy: num(d.vy), yaw: num(d.yw), air: !!d.a };
    P.buf.push(s); if (P.buf.length > BUF) P.buf.shift();
    P.score = num(d.sc); P.hp = num(d.hp, 100); P.alive = d.al !== 0; P.cm = d.cm | 0;
    if (SPECIES[d.sp] && d.sp !== P.species) { P.species = d.sp; this._killCreature(P); }
    if (!P.got) { P.got = true; P.snap = true; }
  }

  // ------------------------------------------------------------ remote creatures
  _ensureCreature(P) {
    const RS = this.RS; if (!RS.scene) return false;
    const c = P.creature;
    if (c && c.world === (RS.world || null) && c.root.parent === RS.scene) return true;
    if (c) this._killCreature(P);
    const n = new Creature(P.species, { world: RS.world || null });
    n.isRemote = true; n.netId = P.id; n.root.name = 'remote-' + P.id;
    n.root.visible = false;
    RS.scene.add(n.root);
    P.creature = n; P.snap = P.got;
    return true;
  }
  _killCreature(P) { if (P.creature) { try { P.creature.dispose(); } catch { P.creature.root.removeFromParent(); } P.creature = null; } }
  _dropPeer(P) { this._killCreature(P); if (P.tag) { P.tag.remove(); P.tag = null; } }

  // where the remote player was DELAY ms ago (interpolated), or a short extrapolation past the newest packet
  _sample(P, nowL, o) {
    const b = P.buf, n = b.length; if (!n) return null;
    const rt = nowL - P.off - DELAY;
    o.ext = false;
    if (rt <= b[0].ts || n === 1) { const s = rt <= b[0].ts ? b[0] : b[n - 1]; Object.assign(o, s); if (n === 1) this._extrap(o, s, rt); return o; }
    if (rt >= b[n - 1].ts) { Object.assign(o, b[n - 1]); this._extrap(o, b[n - 1], rt); return o; }
    let i = n - 2; while (i > 0 && b[i].ts > rt) i--;
    const a = b[i], c = b[i + 1], t = (rt - a.ts) / Math.max(1, c.ts - a.ts);
    o.x = a.x + (c.x - a.x) * t; o.y = a.y + (c.y - a.y) * t; o.z = a.z + (c.z - a.z) * t;
    o.vx = a.vx + (c.vx - a.vx) * t; o.vz = a.vz + (c.vz - a.vz) * t; o.vy = a.vy + (c.vy - a.vy) * t;
    o.yaw = a.yaw + angDiff(a.yaw, c.yaw) * t; o.air = t < .5 ? a.air : c.air;
    return o;
  }
  _extrap(o, s, rt) {
    const e = Math.min(EXTRAP, Math.max(0, rt - s.ts)) / 1000;
    if (e <= 0) return;
    o.x = s.x + s.vx * e; o.z = s.z + s.vz * e; o.ext = true;
    if (rt - s.ts > EXTRAP) { o.vx = 0; o.vz = 0; }   // gap too long: hold still until packets come back
  }
  _drive(P, dt, nowL) {
    const c = P.creature, sp = c.sp, S = c.S, RS = this.RS;
    c.root.visible = P.alive && P.got;
    if (!P.got) return;
    P.stale = nowL - P.lastRecv > STALE;
    const T = this._sample(P, nowL, P.T || (P.T = {}));
    if (!T) return;
    if (P.snap) { P.snap = false; c.reset(T.x, T.z, T.yaw); }
    // actions due now (they were sent DELAY ms ago, in step with the interpolated movement)
    while (P.acts.length && P.acts[0].at <= nowL) this._replay(P, P.acts.shift());
    const ex = T.x - c.pos.x, ez = T.z - c.pos.z, err = Math.hypot(ex, ez);
    if (err > Math.max(25 * S, 5)) { c.reset(T.x, T.z, T.yaw); return this._afterUpdate(P, c); }   // respawn / teleport
    // gentle positional pull (stronger when far off), so the gait stays natural but the error never builds up
    const big = Math.max(1.5 * S, .08);
    const pull = 1 - Math.exp(-dt * (err > big ? 6 : 1.5));
    c.pos.x += ex * pull; c.pos.z += ez * pull;
    // steer toward the target at the right speed
    const K = 2.5, dvx = T.vx + ex * K, dvz = T.vz + ez * K, dsp = Math.hypot(dvx, dvz);
    const walkV = sp.walk * S, runV = sp.run * S;
    const inp = { mx: 0, mz: 0, sprint: false, jump: false };
    if (dsp > .06 * walkV || err > .35 * S) {
      inp.sprint = dsp > walkV * 1.1;
      const m = clamp(dsp / (inp.sprint ? runV : walkV), .08, 1);
      inp.mx = dvx / (dsp || 1) * m; inp.mz = dvz / (dsp || 1) * m;
    } else {
      c.yaw += angDiff(c.yaw, T.yaw) * Math.min(1, dt * 6);   // standing: face where they face
    }
    if (Math.abs(angDiff(c.yaw, T.yaw)) > 2 && dsp < walkV) c.yaw = T.yaw;   // way off (e.g. turned on the spot): snap
    // jumps: replayed from 'jump' actions; as a fallback, follow a jump we can see in the state
    if (P.wantJump) { inp.jump = true; P.wantJump = false; P.jumpT = nowL; }
    else if (sp.id !== 'frog' && T.air && T.vy > .2 && !c.air && nowL - P.jumpT > 600) { inp.jump = true; P.jumpT = nowL; }
    c.update(dt, inp);
    if (sp.id === 'chameleon' && (c.act.colorMode | 0) !== P.cm) c.cycleColor(P.cm);
    this._afterUpdate(P, c);
  }
  _replay(P, a) {
    const c = P.creature;
    switch (a.k) {
      case 'attack': c.attack(a.tg ? new V3(a.tg[0], a.tg[1], a.tg[2]) : null); break;
      case 'special': if (c.sp.id !== 'chameleon') c.special(); break;   // chameleon colour comes with the state
      case 'color': if (c.sp.id === 'chameleon') { P.cm = a.m; c.cycleColor(a.m); } break;
      case 'jump': if (isFinite(a.yw)) c.yaw = a.yw; P.wantJump = true; break;
    }
  }
  _afterUpdate(P, c) {
    const A = this.remoteSounds && this.RS.audio, cam = this.RS.camera;
    if (!A || !cam || !c.events.length) return;
    const sp = c.id, S = c.S, d = cam.position.distanceTo(c.pos);
    if (d > Math.max(12, S * 40)) return;
    for (const e of c.events) {
      try {
        switch (e[0]) {
          case 'step': if (d < Math.max(2, S * 12) && A.footstep) A.footstep(sp, S, c.swim ? 'water' : 'leaves', c.pos); break;
          case 'jump': A.jump && A.jump(sp, S, c.pos); break;
          case 'land': A.land && A.land(sp, S, e[1] === 'water' ? 'water' : 'leaves', c.pos, e[2] || 0); break;
          case 'tongue': A.tongue && A.tongue(sp, c.pos); break;
          case 'bite': A.bite && A.bite(sp, c.pos); break;
          case 'display': case 'croak': case 'hiss': A.call && A.call(sp, c.pos); break;
        }
      } catch (err) { /* audio not ready */ }
    }
  }

  // ------------------------------------------------------------ name tags (HTML labels projected each frame)
  _layerOn() {
    if (this._layer && this._layer.isConnected) return;
    const d = this._layer = document.createElement('div');
    d.className = 'rs-nametags';
    d.setAttribute('aria-hidden', 'true');
    Object.assign(d.style, { position: 'fixed', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none', overflow: 'hidden', zIndex: '4' });
    document.body.appendChild(d);
  }
  _tag(P, nowL) {
    const RS = this.RS, cam = RS.camera, c = P.creature;
    if (!this.tags || !cam || !this._layer) { if (P.tag) P.tag.style.display = 'none'; return; }
    if (!P.tag) {
      const el = P.tag = document.createElement('div');
      Object.assign(el.style, { position: 'absolute', left: '0', top: '0', transformOrigin: '50% 100%', whiteSpace: 'nowrap', textAlign: 'center',
        font: '600 13px/1.2 -apple-system, system-ui, sans-serif', color: '#fff', textShadow: '0 1px 2px rgba(0,0,0,.9)',
        background: 'rgba(10,20,12,.45)', border: '1px solid rgba(255,255,255,.18)', borderRadius: '8px', padding: '2px 8px 3px', willChange: 'transform' });
      el.appendChild(document.createElement('div'));
      const sub = document.createElement('div'); Object.assign(sub.style, { font: '500 11px/1.2 -apple-system, system-ui, sans-serif', opacity: '.85' }); el.appendChild(sub);
      el.style.display = 'none';
      this._layer.appendChild(el);
    }
    const el = P.tag;
    if (!c || !c.root.visible) { if (P.tagVis) { el.style.display = 'none'; P.tagVis = false; } return; }
    const host = P.id === this.hostId ? ' ★' : '';
    const text = `${ICON[P.species] || ''} ${P.name}${host}|${SPECIES[P.species].name} · ${P.score}${P.stale ? ' · …' : ''}`;
    if (text !== P.tagText) { P.tagText = text; const [a, b] = text.split('|'); el.firstChild.textContent = a; el.lastChild.textContent = b; }
    const sp = c.sp, S = c.S;
    _v.copy(c.root.position); _v.y += S * (sp.standH * 2 + .15);
    const dist = cam.position.distanceTo(_v);
    _w.copy(_v).project(cam);
    if (_w.z > 1 || _w.z < -1 || dist > 150 || Math.abs(_w.x) > 1.3 || Math.abs(_w.y) > 1.3) { if (P.tagVis) { el.style.display = 'none'; P.tagVis = false; } return; }
    if (!this._rect || nowL - this._rectT > 1000) { this._rect = RS.renderer && RS.renderer.domElement ? RS.renderer.domElement.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight }; this._rectT = nowL; }
    const R = this._rect, x = R.left + (_w.x * .5 + .5) * R.width, y = R.top + (-_w.y * .5 + .5) * R.height;
    const K = Math.max(.15, Math.max(RS.player ? RS.player.S : .2, S) * 6);   // relative to the bigger of the two animals
    const s = clamp(K / Math.max(dist, 1e-3), .75, 1.2);
    const op = (dist < K * 4 ? 1 : Math.max(.55, 1 - (dist - K * 4) / (K * 25))) * (P.stale ? .6 : 1);
    if (!P.tagVis) { el.style.display = ''; P.tagVis = true; }
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${s.toFixed(3)})`;
    el.style.opacity = op.toFixed(2);
  }

  _emit(type, from, data) {
    const P = this.peers.get(from);
    const ev = { type, from, name: from === this.id ? this.name : P ? P.name : '', data: data || {} };
    for (const f of this._fns.slice()) try { f(ev); } catch (e) { console.error('net event handler', e); }
  }
}
