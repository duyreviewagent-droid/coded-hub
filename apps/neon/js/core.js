// neon/seek — the whole game as one Room. Online, server.js wraps Rooms with lobbies; PLAY SOLO runs a Room right
// inside the page. Hiders hide, seekers seek, everyone is in the dark, and every 5–20 seconds the neon flashes on
// for 2 seconds. Positions come from each player's own client (checked here); computer players are driven here.
import { MAPS } from './maps.js';
import { world, move, sees, path, collide, EYE, EYE_CROUCH, TAG_RANGE } from './sim.js';

export const SLOTS = 10;                       // humans + computer players in one room
export const FLASH = { min: 5, max: 20, warn: 1.0, dur: 2.0 };
export const HIDE_TIME = 18, END_TIME = 9;
export const COLORS = ['#ff2bd6', '#22e8ff', '#b6ff2b', '#ffb02b', '#8a5bff', '#ff3b5c', '#2bffa0', '#ffe92b', '#ff7a2b', '#5b8cff'];
const BOT_NAMES = ['VOLT', 'GLITCH', 'ECHO', 'NOVA', 'PIXEL', 'STATIC', 'LUMEN', 'HEX', 'RAVE', 'FUZZ', 'BLINK', 'ZAP'];
// computer players: how far a seeker spots you during a flash, how far it hears running / walking, reaction delay,
// and how likely a hider is to bolt when a seeker gets close
export const DIFF = [
  { name: 'Easy', see: 13, glow: 2.4, hearRun: 8, hearWalk: 2.5, react: 1.0, tagDelay: 0.55, flee: 0.35, turn: 5 },
  { name: 'Normal', see: 21, glow: 3.0, hearRun: 13, hearWalk: 4.5, react: 0.6, tagDelay: 0.3, flee: 0.6, turn: 8 },
  { name: 'Hard', see: 32, glow: 3.6, hearRun: 18, hearWalk: 6.5, react: 0.32, tagDelay: 0.12, flee: 0.85, turn: 12 },
];
export const ROLE = { hide: 0, seek: 1, out: 2 };

export function newPlayer(o = {}) {
  return { id: o.id ?? 0, ws: o.ws ?? null, name: o.name ?? 'PLAYER', color: o.color ?? '#22e8ff', bot: !!o.bot, room: null,
    x: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, crouch: false, run: false, moving: false, stam: 1,
    role: 'hide', score: 0, tags: 0, wins: 0, rounds: 0, seekCount: 0, tagCD: 0, lastIn: 0, ai: null, survT: 0, gotAt: 0 };
}
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];

export class Room {
  constructor({ code = 'SOLO', solo = false, pub = false, name = '', out = () => { }, settings = {} }) {
    this.code = code; this.solo = solo; this.public = pub; this.name = String(name || '').slice(0, 24);
    this.out = out;
    this.players = new Map();
    this.settings = { map: -1, cpus: solo ? 5 : 3, diff: 1, time: 150, seekers: 1, infect: false, role: 'seek', ...settings };
    this.phase = 'lobby'; this.t = 0; this.phaseT = 0; this.tl = 0;
    this.mapId = 0; this.lastMap = -1; this.round = 0;
    this.fl = { state: 0, next: 1e9, until: 0 };
    this.snapAcc = 0; this.nextBot = 1000; this.feed = [];
  }
  // ------------------------------------------------------------ membership
  humans() { return [...this.players.values()].filter(p => !p.bot); }
  bots() { return [...this.players.values()].filter(p => p.bot); }
  host() { return this.humans()[0] || null; }
  canJoin() { return this.humans().length < SLOTS && (this.phase === 'lobby' || this.phase === 'end' || this.players.size < SLOTS); }
  listing() { return { code: this.code, name: this.name || (this.host()?.name ?? '?') + "'s lobby", n: this.humans().length, max: SLOTS, phase: this.phase, map: this.settings.map < 0 ? 'Random' : MAPS[this.settings.map].name }; }
  pub(p) { return { id: p.id, name: p.name, color: p.color, bot: p.bot, host: p === this.host(), score: p.score, tags: p.tags, wins: p.wins, role: p.role }; }
  join(p) {
    p.room = this; p.score = p.score || 0;
    if (!p.color || [...this.players.values()].some(q => q.color === p.color)) p.color = COLORS.find(c => ![...this.players.values()].some(q => q.color === c)) || p.color;
    // joining mid-round: you watch until the next round
    p.role = this.phase === 'hide' || this.phase === 'seek' ? 'out' : 'hide';
    this.players.set(p.id, p);
    if (this.phase === 'lobby' && !this.solo) this.syncBots();
    this.send(p, { t: 'joined', code: this.code, id: p.id, solo: this.solo, pub: this.public });
    this.pushRoom();
    if (this.phase === 'hide' || this.phase === 'seek') this.send(p, this.roundMsg(p));
    if (!this.solo) this.say(`${p.name} joined`);
  }
  leave(p) {
    this.players.delete(p.id);
    if (!this.humans().length) return;
    this.say(`${p.name} left`);
    this.pushRoom();
    if (this.phase === 'seek' || this.phase === 'hide') this.checkEnd();
  }
  send(p, m) { if (!p.bot) this.out(p, m); }
  bcast(m) { for (const p of this.players.values()) this.send(p, m); }
  say(s) { this.bcast({ t: 'chat', sys: true, s }); }
  pushRoom() { this.bcast({ t: 'room', code: this.code, pub: this.public, phase: this.phase, settings: this.settings, round: this.round, players: [...this.players.values()].map(p => this.pub(p)) }); }

  // ------------------------------------------------------------ messages from a player
  handle(p, m) {
    switch (m.t) {
      case 'in': return this.input(p, m);
      case 'tag': return this.tryTag(p);
      case 'chat': { const s = String(m.s ?? '').replace(/[<>]/g, '').trim().slice(0, 140); if (s) this.bcast({ t: 'chat', id: p.id, name: p.name, color: p.color, s }); return; }
      case 'set': {
        if (p !== this.host() || !(m.k in this.settings)) return;
        const v = m.v, k = m.k;
        if (k === 'map') this.settings.map = Math.max(-1, Math.min(MAPS.length - 1, v | 0));
        else if (k === 'cpus') { this.settings.cpus = Math.max(0, Math.min(SLOTS - 1, v | 0)); if (this.phase === 'lobby') this.syncBots(); }
        else if (k === 'diff') this.settings.diff = Math.max(0, Math.min(2, v | 0));
        else if (k === 'time') this.settings.time = [90, 120, 150, 180, 240].includes(+v) ? +v : 150;
        else if (k === 'seekers') this.settings.seekers = Math.max(1, Math.min(3, v | 0));
        else if (k === 'infect') this.settings.infect = !!v;
        else if (k === 'role') this.settings.role = v === 'hide' ? 'hide' : 'seek';
        this.pushRoom(); return;
      }
      case 'start': if ((p === this.host() || this.solo) && (this.phase === 'lobby' || this.phase === 'end')) this.startRound(); return;
      case 'lobby': if ((p === this.host()) && this.phase !== 'lobby') { this.phase = 'lobby'; for (const q of this.players.values()) q.role = 'hide'; this.syncBots(); this.pushRoom(); this.bcast({ t: 'lobby' }); } return;
    }
  }
  input(p, m) {
    if (!(this.phase === 'hide' || this.phase === 'seek') || p.role === 'out') return;
    if (p.role === 'seek' && this.phase === 'hide') return;          // blindfolded
    const x = +m.x, z = +m.z; if (!isFinite(x) || !isFinite(z)) return;
    const dt = Math.max(0.03, this.t - p.lastIn); p.lastIn = this.t;
    const d = Math.hypot(x - p.x, z - p.z);
    if (d > 8 * dt + 0.6) { this.send(p, { t: 'pos', x: p.x, z: p.z }); return; }   // too fast: snap them back
    const m2 = MAPS[this.mapId];
    p.x = Math.max(-m2.W / 2, Math.min(m2.W / 2, x)); p.z = Math.max(-m2.D / 2, Math.min(m2.D / 2, z));
    p.yaw = +m.yaw || 0; p.pitch = +m.pitch || 0; p.crouch = !!m.cr && p.role === 'hide'; p.run = !!m.run && !p.crouch; p.moving = !!m.mv;
  }

  // ------------------------------------------------------------ rounds
  syncBots() {
    const want = Math.max(0, Math.min(SLOTS - this.humans().length, this.settings.cpus));
    let bots = this.bots();
    while (bots.length > want) { this.players.delete(bots.pop().id); }
    const used = new Set(bots.map(b => b.name));
    while (bots.length < want) {
      const b = newPlayer({ id: this.nextBot++, name: BOT_NAMES.find(n => !used.has(n)) || 'BOT' + this.nextBot, bot: true });
      used.add(b.name); b.room = this;
      b.color = COLORS.find(c => ![...this.players.values()].some(q => q.color === c)) || pick(COLORS);
      this.players.set(b.id, b); bots.push(b);
    }
  }
  startRound() {
    this.syncBots();
    const all = [...this.players.values()];
    if (all.length < 2) { this.say('You need at least 2 players — add computer players in the lobby settings.'); return; }
    let mp = this.settings.map;
    if (mp < 0) { const ch = MAPS.map(m => m.id).filter(i => i !== this.lastMap); mp = pick(ch); }
    this.mapId = mp; this.lastMap = mp; this.round++;
    const m = MAPS[mp];
    // who seeks: in solo you pick; online it rotates (whoever has sought least, humans first)
    const nSeek = Math.max(1, Math.min(this.settings.seekers, all.length - 1));
    let seekers;
    if (this.solo) {
      const me = this.humans()[0];
      seekers = this.settings.role === 'seek' ? [me] : [];
      const rest = all.filter(p => p !== me).sort(() => Math.random() - 0.5);
      while (seekers.length < nSeek) seekers.push(rest.shift());
    } else {
      seekers = all.slice().sort((a, b) => (a.seekCount - b.seekCount) || ((a.bot - b.bot)) || (Math.random() - 0.5)).slice(0, nSeek);
    }
    const ss = m.seekSpawn, hs = m.hideSpawn.slice().sort(() => Math.random() - 0.5);
    let si = 0, hi = 0;
    for (const p of all) {
      p.role = seekers.includes(p) ? 'seek' : 'hide';
      if (p.role === 'seek') p.seekCount++;
      const s = p.role === 'seek' ? ss[si++ % ss.length] : hs[hi++ % hs.length];
      p.x = s[0] + rnd(-0.8, 0.8); p.z = s[1] + rnd(-0.8, 0.8); p.vx = p.vz = 0; p.stam = 1; p.crouch = false; p.run = false;
      p.yaw = p.role === 'seek' ? Math.atan2(-(0 - p.x), -(0 - p.z)) : rnd(0, 6.28);
      collide(m, p);
      p.tagCD = 0; p.survT = 0; p.gotAt = 0; p.rounds++;
      p.ai = p.bot ? { mode: 'idle', path: null, pi: 0, think: rnd(0, 0.3), timer: 0, target: null, seen: null, wait: 0, spot: null, fleeCD: 0, relocate: rnd(22, 40) } : null;
    }
    this.phase = 'hide'; this.phaseT = HIDE_TIME; this.feed = [];
    this.scheduleFlash(true);
    this.pushRoom();
    for (const p of this.humans()) this.send(p, this.roundMsg(p));
  }
  roundMsg(p) { return { t: 'round', map: this.mapId, phase: this.phase, tl: this.phaseT, round: this.round, you: { x: p.x, z: p.z, yaw: p.yaw, role: p.role }, roles: [...this.players.values()].map(q => [q.id, ROLE[q.role]]) }; }
  scheduleFlash(first) { this.fl.state = 0; this.fl.next = this.t + (first ? rnd(4, 8) : rnd(FLASH.min, FLASH.max)); this.fl.warned = false; }
  checkEnd() {
    if (this.phase !== 'seek' && this.phase !== 'hide') return;
    const ps = [...this.players.values()];
    const hiders = ps.filter(p => p.role === 'hide'), seekers = ps.filter(p => p.role === 'seek');
    if (!hiders.length) return this.endRound('seek');
    if (!seekers.length) return this.endRound('hide');
  }
  endRound(winner) {
    this.phase = 'end'; this.phaseT = END_TIME; this.fl.state = 0;
    const ps = [...this.players.values()];
    for (const p of ps) {
      if (p.role === 'hide') { p.score += 150; p.wins += winner === 'hide' ? 1 : 0; }
      if (p.role === 'seek' && winner === 'seek') { p.score += 75; p.wins++; }
    }
    const res = ps.map(p => ({ id: p.id, name: p.name, color: p.color, bot: p.bot, role: p.role, tags: p.tags, score: p.score, surv: Math.round(p.survT), got: p.gotAt }))
      .sort((a, b) => b.score - a.score);
    this.bcast({ t: 'end', winner, res, round: this.round, map: this.mapId, solo: this.solo });
    this.pushRoom();
  }

  // ------------------------------------------------------------ tagging
  tagTarget(p) {
    const m = MAPS[this.mapId];
    let best = null, bd = 1e9;
    for (const q of this.players.values()) {
      if (q.role !== 'hide') continue;
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
      if (d > TAG_RANGE + (p.bot ? 0 : 0.35)) continue;
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
      if (d > 0.7 && (dx * fx + dz * fz) / d < 0.25) continue;
      if (!sees(m, p.x, p.z, 1.1, q.x, q.z, q.crouch ? 0.6 : 1.1)) continue;
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }
  tryTag(p) {
    if (this.phase !== 'seek' || p.role !== 'seek' || p.tagCD > 0) return;
    p.tagCD = 0.7;
    const q = this.tagTarget(p);
    this.bcast({ t: 'lunge', id: p.id, hit: !!q });
    if (q) this.tagged(p, q);
  }
  tagged(p, q) {
    p.tags++; p.score += 100;
    q.gotAt = Math.round(this.settings.time - this.phaseT);
    q.role = this.settings.infect ? 'seek' : 'out';
    if (q.ai) { q.ai = { mode: 'idle', path: null, pi: 0, think: 0.5, timer: 0, target: null, seen: null, wait: 0.6, spot: null, fleeCD: 0, relocate: 30 }; }
    const left = [...this.players.values()].filter(x => x.role === 'hide').length;
    this.bcast({ t: 'tag', by: p.id, who: q.id, left, role: ROLE[q.role] });
    this.pushRoom();
    this.checkEnd();
  }

  // ------------------------------------------------------------ the clock
  tick(dt) {
    this.t += dt;
    if (this.phase === 'lobby') return;
    this.phaseT -= dt;
    if (this.phase === 'end') {
      if (this.phaseT <= 0 && !this.solo) { this.phase = 'lobby'; for (const q of this.players.values()) q.role = 'hide'; this.pushRoom(); this.bcast({ t: 'lobby' }); }
      return;
    }
    // the neon flash cycle
    const f = this.fl;
    if (f.state === 0 && !f.warned && this.t >= f.next - FLASH.warn) { f.warned = true; f.state = 1; this.bcast({ t: 'warn', in: FLASH.warn }); }
    if (f.state <= 1 && this.t >= f.next) { f.state = 2; f.until = this.t + FLASH.dur; this.bcast({ t: 'flash', dur: FLASH.dur }); }
    if (f.state === 2 && this.t >= f.until) { this.scheduleFlash(false); this.bcast({ t: 'dark' }); }

    const m = MAPS[this.mapId];
    for (const p of this.players.values()) {
      p.tagCD = Math.max(0, p.tagCD - dt);
      if (p.bot) this.bot(p, dt, m);
      if (this.phase === 'seek' && p.role === 'hide') { p.survT += dt; p.score += dt; }
    }
    if (this.phase === 'hide' && this.phaseT <= 0) { this.phase = 'seek'; this.phaseT = this.settings.time; this.bcast({ t: 'phase', phase: 'seek', tl: this.phaseT }); }
    else if (this.phase === 'seek' && this.phaseT <= 0) return this.endRound('hide');

    this.snapAcc += dt;
    if (this.snapAcc >= 1 / 15) {
      this.snapAcc = 0;
      const ps = [...this.players.values()].map(p => [p.id, Math.round(p.x * 100) / 100, Math.round(p.z * 100) / 100, Math.round(p.yaw * 100) / 100, (p.crouch ? 1 : 0) | (p.run ? 2 : 0) | (p.moving ? 4 : 0), ROLE[p.role], Math.round(p.pitch * 100) / 100]);
      this.bcast({ t: 'snap', ps, ph: this.phase, tl: Math.max(0, Math.round(this.phaseT * 10) / 10), fl: f.state });
    }
  }

  // ------------------------------------------------------------ computer players
  bot(p, dt, m) {
    const a = p.ai; if (!a || p.role === 'out') return;
    const D = DIFF[this.settings.diff], w = world(this.mapId);
    const inp = { f: 0, s: 0, run: false, crouch: false };
    a.think -= dt; a.wait = Math.max(0, a.wait - dt);
    if (p.role === 'seek') {
      if (this.phase === 'hide') { p.moving = false; return; }
      if (a.think <= 0) { a.think = 0.15; this.seekThink(p, a, D, m, w); }
      if (a.wait > 0) { p.yaw += dt * 1.6; }          // looking around
      else if (a.path) this.follow(p, a, inp, D, dt);
      // tag anyone in reach
      if (p.tagCD <= 0) {
        const q = this.tagTarget(p);
        if (q) { a.tagT = (a.tagT ?? D.tagDelay) - dt; if (a.tagT <= 0) { a.tagT = D.tagDelay; this.tryTag(p); } }
        else a.tagT = D.tagDelay;
      }
    } else {
      if (a.think <= 0) { a.think = 0.2; this.hideThink(p, a, D, m, w); }
      if (a.path) this.follow(p, a, inp, D, dt);
      else { inp.crouch = true; if (a.face != null) p.yaw += angDiff(p.yaw, a.face) * Math.min(1, dt * 3); }
    }
    move(m, p, inp, dt, p.role === 'seek');
    p.moving = Math.hypot(p.vx, p.vz) > 0.5;
  }
  follow(p, a, inp, D, dt) {
    const wp = a.path[a.pi];
    if (!wp) { a.path = null; return; }
    const dx = wp[0] - p.x, dz = wp[1] - p.z, d = Math.hypot(dx, dz);
    if (d < 0.35) { a.pi++; if (a.pi >= a.path.length) { a.path = null; a.arrived = true; } return; }
    const want = Math.atan2(-dx, -dz);
    p.yaw += angDiff(p.yaw, want) * Math.min(1, dt * D.turn);
    const ok = Math.abs(angDiff(p.yaw, want)) < 0.9;
    inp.f = ok ? 1 : 0.2; inp.run = a.run && p.stam > 0.15; inp.crouch = !!a.sneak;
    if (a.stuckT == null) a.stuckT = 0;
    if (Math.hypot(p.vx, p.vz) < 0.3) { a.stuckT += dt; if (a.stuckT > 1.2) { a.stuckT = 0; a.path = null; } } else a.stuckT = 0;
  }
  go(p, a, x, z, run, sneak = false) {
    const pt = path(world(this.mapId), p.x, p.z, x, z);
    a.path = pt && pt.length ? pt : null; a.pi = 0; a.run = run; a.sneak = sneak; a.arrived = false;
    return !!a.path;
  }
  seekThink(p, a, D, m, w) {
    const flash = this.fl.state === 2;
    let best = null, bd = 1e9, how = '';
    for (const q of this.players.values()) {
      if (q.role !== 'hide') continue;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      const qh = q.crouch ? 0.7 : 1.3;
      // sight: anywhere in the flash (if in front-ish and not blocked), or very close in the dark
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), front = d < 0.1 ? 1 : ((q.x - p.x) * fx + (q.z - p.z) * fz) / d;
      const range = flash ? D.see * (q.crouch ? 0.7 : 1) : D.glow;
      if (d < range && (front > -0.2 || d < 1.8) && sees(m, p.x, p.z, EYE, q.x, q.z, qh)) { if (d < bd) { bd = d; best = q; how = 'see'; } continue; }
      // hearing: running is loud, walking is quiet, crouching is silent
      const loud = q.moving && (q.run ? D.hearRun : q.crouch ? 0 : D.hearWalk);
      if (loud && d < loud && how !== 'see' && d < bd) { bd = d; best = q; how = 'hear'; }
    }
    if (best) {
      const fresh = !a.seen || a.seenId !== best.id;
      if (fresh && !a.reactT) { a.reactT = this.t + D.react; }
      if (a.reactT && this.t < a.reactT) return;
      a.reactT = 0; a.seenId = best.id;
      const err = how === 'hear' ? 1.6 : 0;
      a.seen = [best.x + rnd(-err, err), best.z + rnd(-err, err)];
      a.lostT = 0;
      if (!a.path || !a.chasing || Math.hypot(a.path[a.path.length - 1][0] - a.seen[0], a.path[a.path.length - 1][1] - a.seen[1]) > 1.2) { this.go(p, a, a.seen[0], a.seen[1], true); a.chasing = true; }
      return;
    }
    a.reactT = 0;
    if (a.chasing && !a.path) { a.chasing = false; a.seen = null; a.wait = rnd(0.8, 1.8); return; }   // reached the last sighting: look around
    if (!a.path && a.wait <= 0) {
      // patrol: likely hiding spots, ones we haven't checked lately
      a.checked = a.checked || [];
      const spots = w.hides.filter(h => Math.hypot(h.x - p.x, h.z - p.z) > 4 && !a.checked.some(c => Math.hypot(c[0] - h.x, c[1] - h.z) < 5));
      const s = spots.length ? pick(spots) : pick(w.hides);
      a.checked.push([s.x, s.z]); if (a.checked.length > 8) a.checked.shift();
      this.go(p, a, s.x, s.z, Math.random() < 0.25);
      a.chasing = false;
    }
  }
  hideThink(p, a, D, m, w) {
    const seekers = [...this.players.values()].filter(q => q.role === 'seek');
    // pick a spot during the hide phase
    if (!a.spot) {
      const ss = MAPS[this.mapId].seekSpawn[0];
      const taken = this.bots().filter(b => b !== p && b.ai?.spot).map(b => b.ai.spot);
      const cand = w.hides.filter(h => Math.hypot(h.x - ss[0], h.z - ss[1]) > 12 && !taken.some(t => Math.hypot(t.x - h.x, t.z - h.z) < 4));
      cand.sort((x, y) => (y.q + Math.random() * 0.5) - (x.q + Math.random() * 0.5));
      const s = cand[Math.floor(Math.random() * Math.min(6, cand.length))] || pick(w.hides);
      a.spot = s; this.go(p, a, s.x, s.z, this.phase === 'hide');
      return;
    }
    if (a.arrived && a.face == null) {
      // face out of the corner, away from the walls
      let bx = 0, bz = 0;
      for (let k = 0; k < 8; k++) { const ang = k / 8 * Math.PI * 2, dx = Math.sin(ang), dz = Math.cos(ang); if (!sees(m, p.x, p.z, 1, p.x + dx * 2, p.z + dz * 2, 1)) { bx -= dx; bz -= dz; } }
      a.face = Math.atan2(-bx, -bz);
    }
    if (this.phase !== 'seek') return;
    a.fleeCD = Math.max(0, a.fleeCD - 0.2); a.relocate -= 0.2;
    let near = null, nd = 1e9;
    for (const s of seekers) { const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < nd) { nd = d; near = s; } }
    if (!near) return;
    const seen = sees(m, near.x, near.z, EYE, p.x, p.z, p.crouch ? EYE_CROUCH : EYE);
    if (nd < 6.5 && (seen || nd < 3.2) && a.fleeCD <= 0) {
      a.fleeCD = 4;
      if (Math.random() < D.flee) {
        // bolt for a spot on the far side of us from the seeker
        const cand = w.hides.filter(h => { const d = Math.hypot(h.x - near.x, h.z - near.z); return d > 11 && d < 30 && ((h.x - p.x) * (p.x - near.x) + (h.z - p.z) * (p.z - near.z)) > 0; });
        const s = cand.length ? pick(cand) : null;
        if (s) { a.spot = s; a.face = null; this.go(p, a, s.x, s.z, true); }
      }
      return;
    }
    // now and then sneak to a new spot while it's dark and nobody's around
    if (a.relocate <= 0 && this.fl.state === 0 && nd > 14 && !a.path) {
      a.relocate = rnd(25, 45);
      const cand = w.hides.filter(h => Math.hypot(h.x - near.x, h.z - near.z) > 12 && Math.hypot(h.x - p.x, h.z - p.z) < 14);
      if (cand.length) { const s = pick(cand); a.spot = s; a.face = null; this.go(p, a, s.x, s.z, false, false); }
    }
  }

  // ------------------------------------------------------------ solo saves
  save() { return { round: this.round, settings: this.settings, ps: [...this.players.values()].map(p => ({ name: p.name, bot: p.bot, score: Math.round(p.score), tags: p.tags, wins: p.wins, color: p.color })) }; }
  restore(d, me) {
    this.round = d.round | 0; Object.assign(this.settings, d.settings || {});
    const mine = (d.ps || []).find(q => !q.bot); if (mine) { me.score = mine.score; me.tags = mine.tags; me.wins = mine.wins; }
    for (const q of (d.ps || []).filter(q => q.bot).slice(0, SLOTS - 1)) {
      const b = newPlayer({ id: this.nextBot++, name: q.name, bot: true, color: q.color }); b.room = this; b.score = q.score; b.tags = q.tags; b.wins = q.wins;
      this.players.set(b.id, b);
    }
  }
}
export function angDiff(a, b) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
