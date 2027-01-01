// In-page "server" for solo play vs CPU players — no network at all.
// It is a port of server.js's room/game logic (same message protocol, same rules,
// same timers and hit radius) running behind a fake WebSocket, plus CPU players
// ("bots") that are ordinary room members. Bots get their information the same way
// a real client does — through the filtered messages the room sends them — so a
// CPU seeker can't see camouflaged hiders either (it only gets a small "hunch" when
// it is right next to one, standing in for a human noticing an out-of-place prop).
(() => {
  'use strict';
  const { WORLD_W, WORLD_H, PROP_TYPES, ZONES, generateProps, randomSpawn } = window.HSArena;

  // ── Constants (mirror server.js) ─────────────────────────────────
  const MAX_PLAYERS_PER_ROOM = 8;
  const MIN_PLAYERS_TO_START = 2;
  const MAX_CHAT_HISTORY = 200;
  const MAX_TIMEOUT_SECONDS = 3600;
  const DEFAULT_TIMEOUT_SECONDS = 60;
  const HIDE_SECONDS_MIN = 30, HIDE_SECONDS_MAX = 180, HIDE_SECONDS_DEFAULT = 60;
  const SHOTS_MIN = 1, SHOTS_MAX = 10, SHOTS_DEFAULT = 5;
  const HUNT_LIMIT_MIN = 60, HUNT_LIMIT_MAX = 900, HUNT_LIMIT_DEFAULT = 240;
  const CAMO_RANGE = 110;
  const CAMO_COOLDOWN_MS = 500;
  const SHOT_HIT_RADIUS = 52;
  const MOVE_SPEED_CAP = 480;

  const BOT_NAMES = ['Ziggy', 'Pebble', 'Mango', 'Twig', 'Biscuit', 'Nova', 'Clover', 'Rusty', 'Pixel', 'Juniper', 'Sprout', 'Tango'];
  const BOT_SPEED = 230;          // px/sec (a human moves 260)
  const BOT_TICK_MS = 100;

  const props = generateProps();

  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function distanceSq(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function gauss() { return (Math.random() + Math.random() + Math.random() - 1.5) / 1.5 * 1.7; } // ~N(0,1)
  function formatDuration(seconds) {
    if (seconds < 60) return `${seconds}s`;
    const mins = Math.floor(seconds / 60), secs = seconds % 60;
    if (mins < 60) return secs ? `${mins}m ${secs}s` : `${mins}m`;
    const hrs = Math.floor(mins / 60), remMins = mins % 60;
    return remMins ? `${hrs}h ${remMins}m` : `${hrs}h`;
  }

  // ── Room (single, local) ─────────────────────────────────────────
  let nextId = 1;
  const room = {
    code: 'SOLO', hostId: null, players: new Map(), phase: 'lobby',
    settings: { hideSeconds: HIDE_SECONDS_DEFAULT, seekerShots: SHOTS_DEFAULT, huntLimitSeconds: HUNT_LIMIT_DEFAULT },
    settingsPreview: null, chat: [], hideEndAt: null, huntEndAt: null,
    hideTimer: null, huntTimer: null, lastResults: null,
  };

  function publicPlayer(p) {
    return {
      id: p.id, name: p.name, connected: p.connected, chatRole: p.chatRole, gameRole: p.gameRole,
      blocked: !!p.blocked, mutedUntil: p.mutedUntil || 0, shots: p.shots, shotsMax: p.shotsMax,
      caughtCount: p.caughtCount || 0, timesCaught: p.timesCaught || 0,
    };
  }
  function broadcastRoom(room, msg, excludeId) {
    const s = JSON.stringify(msg);
    room.players.forEach((p, id) => { if (id !== excludeId && p.ws && p.ws.readyState === 1) p.ws.send(s); });
  }
  function broadcastFiltered(room, msg, { excludeId, blindRole } = {}) {
    const s = JSON.stringify(msg);
    room.players.forEach((p, id) => {
      if (id === excludeId) return;
      if (blindRole && p.gameRole === blindRole) return;
      if (p.ws && p.ws.readyState === 1) p.ws.send(s);
    });
  }
  function sendTo(player, msg) { if (player && player.ws && player.ws.readyState === 1) player.ws.send(JSON.stringify(msg)); }
  function sendPlayerList(room) { broadcastRoom(room, { type: 'playerList', hostId: room.hostId, players: [...room.players.values()].map(publicPlayer) }); }
  function connectedPlayers(room) { return [...room.players.values()].filter(p => p.connected); }
  function hiders(room) { return connectedPlayers(room).filter(p => p.gameRole === 'hider'); }
  function seekers(room) { return connectedPlayers(room).filter(p => p.gameRole === 'seeker'); }

  function resetPlayerForLobby(p) {
    p.gameRole = null; p.x = null; p.y = null; p.facing = 0; p.camo = null;
    p.shots = 0; p.shotsMax = 0; p.caughtCount = 0; p.timesCaught = 0;
    p.lastMoveAt = 0; p.lastCamoAt = 0;
    if (p.bot) p.bot.reset();
  }
  function clearRoomTimers(room) {
    if (room.hideTimer) { clearTimeout(room.hideTimer); room.hideTimer = null; }
    if (room.huntTimer) { clearTimeout(room.huntTimer); room.huntTimer = null; }
  }
  function resetRoomToLobby(room, systemText) {
    clearRoomTimers(room);
    room.phase = 'lobby'; room.hideEndAt = null; room.huntEndAt = null; room.lastResults = null;
    room.players.forEach(resetPlayerForLobby);
    broadcastRoom(room, { type: 'phaseChange', phase: 'lobby', hostId: room.hostId, players: [...room.players.values()].map(publicPlayer) });
    if (systemText) broadcastRoom(room, { type: 'system', text: systemText });
  }
  function endRound(room, winningSide) {
    clearRoomTimers(room);
    room.phase = 'results';
    const finalHiders = hiders(room).map(p => ({ id: p.id, name: p.name }));
    const finalSeekers = seekers(room).map(p => ({ id: p.id, name: p.name, shotsFired: p.shotsFired || 0, hits: p.hits || 0 }));
    const winners = winningSide === 'hiders' ? finalHiders : finalSeekers;
    room.lastResults = { winningSide, winners, hiders: finalHiders, seekers: finalSeekers };
    const text = winningSide === 'hiders'
      ? `🌿 The hiders survive! ${finalHiders.map(h => h.name).join(', ') || 'Everyone'} won the round!`
      : `🔦 The seekers cleared the arena! ${finalSeekers.map(s => s.name).join(', ') || 'The seekers'} won the round!`;
    broadcastRoom(room, { type: 'phaseChange', phase: 'results', winningSide, winners, hiders: finalHiders, seekers: finalSeekers });
    broadcastRoom(room, { type: 'system', text });
    stopBotTicker();
  }
  function checkRoundEnd(room) {
    if (room.phase !== 'hunting') return;
    const h = hiders(room), s = seekers(room);
    if (h.length === 0) { endRound(room, 'seekers'); return; }
    if (s.length === 0) { endRound(room, 'hiders'); return; }
    if (s.every(p => p.shots <= 0)) { endRound(room, 'hiders'); return; }
  }
  function visibleSnapshot(room, viewerIsSeeker) {
    return connectedPlayers(room)
      .filter(p => !(viewerIsSeeker && p.gameRole === 'hider' && p.camo))
      .map(p => ({ id: p.id, x: p.x, y: p.y, facing: p.facing, camo: p.camo, gameRole: p.gameRole }));
  }
  function startHunting(room) {
    if (room.phase !== 'hiding') return;
    room.phase = 'hunting';
    room.huntEndAt = Date.now() + room.settings.huntLimitSeconds * 1000;
    broadcastRoom(room, { type: 'phaseChange', phase: 'hunting', huntEndAt: room.huntEndAt });
    connectedPlayers(room).forEach(p => sendTo(p, { type: 'snapshot', players: visibleSnapshot(room, p.gameRole === 'seeker') }));
    room.huntTimer = setTimeout(() => { if (room.phase === 'hunting') endRound(room, 'hiders'); }, room.settings.huntLimitSeconds * 1000);
  }
  function startGame(room, rawSettings, forcedSeekerId) {
    const players = connectedPlayers(room);
    const hideSeconds = clamp(parseInt(rawSettings.hideSeconds, 10) || HIDE_SECONDS_DEFAULT, HIDE_SECONDS_MIN, HIDE_SECONDS_MAX);
    const seekerShots = clamp(parseInt(rawSettings.seekerShots, 10) || SHOTS_DEFAULT, SHOTS_MIN, SHOTS_MAX);
    const huntLimitSeconds = clamp(parseInt(rawSettings.huntLimitSeconds, 10) || HUNT_LIMIT_DEFAULT, HUNT_LIMIT_MIN, HUNT_LIMIT_MAX);
    room.settings = { hideSeconds, seekerShots, huntLimitSeconds };
    const forcedIdx = forcedSeekerId != null ? players.findIndex(p => p.id === forcedSeekerId) : -1;
    const seekerIdx = forcedIdx !== -1 ? forcedIdx : Math.floor(Math.random() * players.length);
    players.forEach((p, i) => {
      const spawn = randomSpawn();
      p.x = spawn.x; p.y = spawn.y; p.facing = 0; p.camo = null;
      p.caughtCount = 0; p.timesCaught = 0; p.shotsFired = 0; p.hits = 0;
      p.lastCamoAt = 0; p.lastMoveAt = Date.now();
      if (i === seekerIdx) { p.gameRole = 'seeker'; p.shots = seekerShots; p.shotsMax = seekerShots; }
      else { p.gameRole = 'hider'; p.shots = 0; p.shotsMax = 0; }
      if (p.bot) p.bot.reset();
    });
    room.phase = 'hiding';
    room.hideEndAt = Date.now() + hideSeconds * 1000;
    room.settingsPreview = null;
    broadcastRoom(room, { type: 'phaseChange', phase: 'hiding', hideEndAt: room.hideEndAt, settings: room.settings, players: [...room.players.values()].map(publicPlayer) });
    const hiderSnapshot = players.filter(p => p.gameRole === 'hider').map(p => ({ id: p.id, x: p.x, y: p.y, facing: p.facing, camo: p.camo, gameRole: p.gameRole }));
    broadcastFiltered(room, { type: 'snapshot', players: hiderSnapshot }, { blindRole: 'seeker' });
    room.hideTimer = setTimeout(() => startHunting(room), hideSeconds * 1000);
    startBotTicker();
  }
  function removePlayer(playerId, exitReason) {
    const player = room.players.get(playerId);
    if (!player) return;
    room.players.delete(playerId);
    if (player.bot) player.ws.readyState = 3;
    sendPlayerList(room);
    const text = exitReason === 'kicked' ? `${player.name} was kicked from the room.`
      : exitReason === 'banned' ? `${player.name} was banned from the room.`
      : `${player.name} left the room.`;
    broadcastRoom(room, { type: 'system', text });
    checkRoundEnd(room);
  }

  // ── Message handler (same protocol as server.js) ─────────────────
  function handle(player, msg) {
    if (!room.players.has(player.id)) return;
    switch (msg.type) {
      case 'chat': {
        if (player.blocked) { sendTo(player, { type: 'chatBlocked', message: "You're blocked from chatting in this room." }); return; }
        if (player.mutedUntil && Date.now() < player.mutedUntil) {
          sendTo(player, { type: 'chatBlocked', message: `You're timed out for ${Math.ceil((player.mutedUntil - Date.now()) / 1000)}s.` });
          return;
        }
        const text = String(msg.text || '').slice(0, 300).trim();
        if (!text) return;
        const entry = { id: player.id, name: player.name, text, ts: Date.now() };
        room.chat.push(entry);
        if (room.chat.length > MAX_CHAT_HISTORY) room.chat.shift();
        broadcastRoom(room, { type: 'chat', ...entry });
        break;
      }
      case 'updateLobbySettings': {
        if (player.id !== room.hostId || room.phase !== 'lobby') return;
        const s = msg.settings || {};
        room.settingsPreview = {
          hideSeconds: clamp(parseInt(s.hideSeconds, 10) || HIDE_SECONDS_DEFAULT, HIDE_SECONDS_MIN, HIDE_SECONDS_MAX),
          seekerShots: clamp(parseInt(s.seekerShots, 10) || SHOTS_DEFAULT, SHOTS_MIN, SHOTS_MAX),
          huntLimitSeconds: clamp(parseInt(s.huntLimitSeconds, 10) || HUNT_LIMIT_DEFAULT, HUNT_LIMIT_MIN, HUNT_LIMIT_MAX),
        };
        break;
      }
      case 'startGame': {
        if (player.id !== room.hostId || room.phase !== 'lobby') return;
        if (connectedPlayers(room).length < MIN_PLAYERS_TO_START) {
          sendTo(player, { type: 'error', message: `You need at least ${MIN_PLAYERS_TO_START} players to start.` });
          return;
        }
        const forcedSeekerId = msg.seekerId != null ? parseInt(msg.seekerId, 10) : null;
        startGame(room, msg.settings || room.settingsPreview || room.settings, forcedSeekerId);
        break;
      }
      case 'move': {
        if (room.phase !== 'hiding' && room.phase !== 'hunting') return;
        if (room.phase === 'hiding' && player.gameRole === 'seeker') return;
        if (!player.gameRole) return;
        const x = clamp(Number(msg.x), 0, WORLD_W), y = clamp(Number(msg.y), 0, WORLD_H);
        if (!isFinite(x) || !isFinite(y)) return;
        const now = Date.now();
        const dt = Math.max(0.016, (now - (player.lastMoveAt || now)) / 1000);
        const dist = Math.sqrt(distanceSq(x, y, player.x ?? x, player.y ?? y));
        if (dist / dt > MOVE_SPEED_CAP * 3) return;
        player.x = x; player.y = y; player.facing = isFinite(Number(msg.facing)) ? Number(msg.facing) : player.facing;
        player.lastMoveAt = now;
        if (room.phase === 'hiding') {
          broadcastFiltered(room, { type: 'move', id: player.id, x: player.x, y: player.y, facing: player.facing }, { excludeId: player.id, blindRole: 'seeker' });
        } else {
          const hideFromSeekers = player.gameRole === 'hider' && !!player.camo;
          room.players.forEach((p, id) => {
            if (id === player.id || !p.connected || !p.ws) return;
            if (hideFromSeekers && p.gameRole === 'seeker') return;
            sendTo(p, { type: 'move', id: player.id, x: player.x, y: player.y, facing: player.facing });
          });
        }
        break;
      }
      case 'camoOn': {
        if (room.phase !== 'hiding' && room.phase !== 'hunting') return;
        if (player.gameRole !== 'hider') return;
        const now = Date.now();
        if (now - (player.lastCamoAt || 0) < CAMO_COOLDOWN_MS) return;
        const prop = props.find(pr => pr.id === parseInt(msg.propId, 10));
        if (!prop || player.x == null) return;
        if (distanceSq(player.x, player.y, prop.x, prop.y) > CAMO_RANGE * CAMO_RANGE) return;
        player.camo = { propId: prop.id, type: prop.type };
        player.lastCamoAt = now;
        if (room.phase === 'hiding') {
          broadcastFiltered(room, { type: 'camoUpdate', id: player.id, camo: player.camo }, { excludeId: player.id, blindRole: 'seeker' });
        } else {
          room.players.forEach((p, id) => {
            if (id === player.id || !p.connected || !p.ws) return;
            sendTo(p, p.gameRole === 'seeker' ? { type: 'camoUpdate', id: player.id, camo: 'hidden' } : { type: 'camoUpdate', id: player.id, camo: player.camo });
          });
        }
        break;
      }
      case 'camoOff': {
        if (player.gameRole !== 'hider' || !player.camo) return;
        const now = Date.now();
        if (now - (player.lastCamoAt || 0) < CAMO_COOLDOWN_MS) return;
        player.camo = null; player.lastCamoAt = now;
        broadcastRoom(room, { type: 'camoUpdate', id: player.id, camo: null }, player.id);
        broadcastRoom(room, { type: 'move', id: player.id, x: player.x, y: player.y, facing: player.facing }, player.id);
        break;
      }
      case 'shoot': {
        if (room.phase !== 'hunting') return;
        if (player.gameRole !== 'seeker' || player.shots <= 0) return;
        const x = clamp(Number(msg.x), 0, WORLD_W), y = clamp(Number(msg.y), 0, WORLD_H);
        if (!isFinite(x) || !isFinite(y)) return;
        player.shotsFired = (player.shotsFired || 0) + 1;
        let target = null, bestD2 = Infinity;
        hiders(room).forEach(h => {
          if (h.x == null) return;
          const d2 = distanceSq(x, y, h.x, h.y);
          if (d2 <= SHOT_HIT_RADIUS * SHOT_HIT_RADIUS && d2 < bestD2) { bestD2 = d2; target = h; }
        });
        if (target) {
          player.hits = (player.hits || 0) + 1;
          player.caughtCount = (player.caughtCount || 0) + 1;
          target.timesCaught = (target.timesCaught || 0) + 1;
          target.gameRole = 'seeker'; target.camo = null;
          target.shots = room.settings.seekerShots; target.shotsMax = room.settings.seekerShots;
          broadcastRoom(room, { type: 'shotResult', shooterId: player.id, x, y, hit: true, targetId: target.id, shotsLeft: player.shots });
          broadcastRoom(room, { type: 'roleChange', id: target.id, gameRole: 'seeker', shots: target.shots, shotsMax: target.shotsMax, x: target.x, y: target.y, facing: target.facing });
          broadcastRoom(room, { type: 'system', text: `🎯 ${player.name} caught ${target.name}! ${target.name} is now a seeker with ${target.shotsMax} shots.` });
          sendPlayerList(room);
          checkRoundEnd(room);
        } else {
          player.shots -= 1;
          broadcastRoom(room, { type: 'shotResult', shooterId: player.id, x, y, hit: false, shotsLeft: player.shots });
          broadcastRoom(room, { type: 'system', text: player.shots > 0
            ? `💨 ${player.name} fired and missed! (${player.shots} shot${player.shots === 1 ? '' : 's'} left)`
            : `💨 ${player.name} fired and missed — out of ammo!` });
          sendPlayerList(room);
          checkRoundEnd(room);
        }
        break;
      }
      case 'playAgain': {
        if (player.id !== room.hostId || room.phase !== 'results') return;
        resetRoomToLobby(room);
        break;
      }
      case 'promoteMod': case 'demoteMod': {
        if (player.id !== room.hostId) return;
        const target = room.players.get(parseInt(msg.targetId, 10));
        if (!target || target.id === room.hostId) return;
        target.chatRole = msg.type === 'promoteMod' ? 'mod' : 'normal';
        sendPlayerList(room);
        broadcastRoom(room, { type: 'system', text: msg.type === 'promoteMod' ? `${target.name} was made a mod.` : `${target.name} is no longer a mod.` });
        break;
      }
      case 'timeoutPlayer': {
        const target = room.players.get(parseInt(msg.targetId, 10));
        if (!target || target.id === player.id || player.id !== room.hostId) return;
        const seconds = clamp(parseInt(msg.seconds, 10) || DEFAULT_TIMEOUT_SECONDS, 1, MAX_TIMEOUT_SECONDS);
        target.mutedUntil = Date.now() + seconds * 1000;
        sendPlayerList(room);
        broadcastRoom(room, { type: 'system', text: `${target.name} was timed out from chat for ${formatDuration(seconds)}.` });
        break;
      }
      case 'kickPlayer': case 'banPlayer': {
        // Only CPU players can be removed in solo play.
        const target = room.players.get(parseInt(msg.targetId, 10));
        if (!target || !target.bot || player.id !== room.hostId) return;
        removePlayer(target.id, msg.type === 'kickPlayer' ? 'kicked' : 'banned');
        break;
      }
      // ── solo-only: manage CPU players from the lobby ──
      case 'addBot': {
        if (player.id !== room.hostId || room.phase !== 'lobby') return;
        if (room.players.size >= MAX_PLAYERS_PER_ROOM) { sendTo(player, { type: 'system', text: 'The room is full (8 players max).' }); return; }
        const b = addBot();
        sendPlayerList(room);
        broadcastRoom(room, { type: 'system', text: `${b.name} joined the room.` });
        break;
      }
      case 'removeBot': {
        if (player.id !== room.hostId || room.phase !== 'lobby') return;
        const bots = [...room.players.values()].filter(p => p.bot);
        if (bots.length > 1) removePlayer(bots[bots.length - 1].id, null);
        break;
      }
    }
  }

  // ══════════════════════════════════════════════════════════════════
  //  CPU players
  // ══════════════════════════════════════════════════════════════════
  function addBot() {
    const used = new Set([...room.players.values()].map(p => p.name));
    const base = BOT_NAMES.find(n => !used.has('🤖 ' + n)) || ('Bot' + nextId);
    const id = nextId++;
    const p = {
      id, name: '🤖 ' + base, connected: true, chatRole: 'normal', mutedUntil: 0, blocked: false,
      gameRole: null, x: null, y: null, facing: 0, camo: null,
      shots: 0, shotsMax: 0, caughtCount: 0, timesCaught: 0, shotsFired: 0, hits: 0, lastMoveAt: 0, lastCamoAt: 0,
    };
    p.bot = new Bot(p);
    p.ws = { readyState: 1, send: s => { if (p.ws.readyState === 1) p.bot.onMessage(JSON.parse(s)); } };
    room.players.set(id, p);
    return p;
  }

  class Bot {
    constructor(p) { this.p = p; this.reset(); }
    reset() {
      this.known = new Map();   // id -> { x, y, camo, gameRole, seenAt }
      this.suspects = [];       // [{x, y, at}] — where a hider was last seen before vanishing
      this.goal = null;         // {x, y}
      this.goalProp = null;     // prop to disguise as on arrival
      this.state = 'idle';
      this.nextShotAt = 0;
      this.reactAt = 0;
      this.lockId = null;
      this.relocateAt = Date.now() + rnd(12000, 30000);
      this.lastSend = 0;
      this.jitter = rnd(-0.6, 0.6);
    }
    onMessage(msg) {
      const now = Date.now();
      const upd = (id, o) => { const k = this.known.get(id) || {}; Object.assign(k, o); this.known.set(id, k); };
      switch (msg.type) {
        case 'snapshot': msg.players.forEach(e => upd(e.id, { x: e.x, y: e.y, camo: e.camo, gameRole: e.gameRole, seenAt: now })); break;
        case 'move': upd(msg.id, { x: msg.x, y: msg.y, seenAt: now }); break;
        case 'camoUpdate': {
          const k = this.known.get(msg.id);
          if (msg.camo === 'hidden' && k && k.x != null) this.suspects.push({ x: k.x, y: k.y, at: now });
          upd(msg.id, { camo: msg.camo });
          break;
        }
        case 'roleChange': upd(msg.id, { gameRole: msg.gameRole, camo: null, x: msg.x, y: msg.y, seenAt: now }); break;
        case 'playerList': msg.players.forEach(e => upd(e.id, { gameRole: e.gameRole })); break;
        case 'shotResult':
          if (this.p.gameRole === 'hider' && this.p.camo && !msg.hit &&
              distanceSq(msg.x, msg.y, this.p.x, this.p.y) < 140 * 140 && Math.random() < 0.55) {
            this.state = 'flee'; this.fleeFrom = { x: msg.x, y: msg.y }; // near miss — panic and relocate
          }
          if (msg.hit && msg.targetId) this.suspects = this.suspects.filter(s => distanceSq(s.x, s.y, msg.x, msg.y) > 80 * 80);
          break;
      }
    }
    act(type, extra) { handle(this.p, Object.assign({ type }, extra)); }
    stepToward(gx, gy, dt) {
      const p = this.p;
      const dx = gx - p.x, dy = gy - p.y, d = Math.hypot(dx, dy);
      if (d < 6) return true;
      const step = Math.min(d, BOT_SPEED * dt);
      // gentle curve so they don't move on rails
      const ang = Math.atan2(dy, dx) + Math.sin(Date.now() / 700 + this.p.id) * 0.25 * Math.min(1, d / 200);
      const nx = clamp(p.x + Math.cos(ang) * step, 20, WORLD_W - 20), ny = clamp(p.y + Math.sin(ang) * step, 20, WORLD_H - 20);
      this.act('move', { x: nx, y: ny, facing: ang });
      return false;
    }
    pickHideProp(awayFrom) {
      // Prefer a prop far from danger; hide just beside it (within camo range).
      let best = null, bestScore = -Infinity;
      for (let i = 0; i < 14; i++) {
        const pr = props[Math.floor(Math.random() * props.length)];
        const travel = Math.hypot(pr.x - this.p.x, pr.y - this.p.y);
        let score = Math.random() * 200 - Math.max(0, travel - 700);
        if (awayFrom) score += Math.min(500, Math.hypot(pr.x - awayFrom.x, pr.y - awayFrom.y));
        // don't stack on another hider's spot
        this.known.forEach((k, id) => { if (id !== this.p.id && k.gameRole === 'hider' && k.x != null && distanceSq(k.x, k.y, pr.x, pr.y) < 150 * 150) score -= 300; });
        room.players.forEach(q => { if (q.bot && q !== this.p && q.bot.goal && q.gameRole === 'hider' && distanceSq(q.bot.goal.x, q.bot.goal.y, pr.x, pr.y) < 180 * 180) score -= 400; });
        if (score > bestScore) { bestScore = score; best = pr; }
      }
      const a = Math.random() * Math.PI * 2, r = rnd(25, 60);
      this.goalProp = best;
      this.goal = { x: clamp(best.x + Math.cos(a) * r, 20, WORLD_W - 20), y: clamp(best.y + Math.sin(a) * r, 20, WORLD_H - 20) };
    }
    tick(dt) {
      const p = this.p;
      if (!p.gameRole || p.x == null) return;
      if (p.gameRole === 'hider') this.tickHider(dt); else this.tickSeeker(dt);
    }
    nearestSeeker() {
      let best = null, bd = Infinity;
      this.known.forEach((k, id) => {
        if (k.gameRole !== 'seeker' || k.x == null || id === this.p.id) return;
        const d = Math.hypot(k.x - this.p.x, k.y - this.p.y);
        if (d < bd) { bd = d; best = k; }
      });
      return best ? { k: best, d: bd } : null;
    }
    tickHider(dt) {
      const p = this.p, now = Date.now();
      if (this.state === 'flee') {
        if (p.camo) { if (now - p.lastCamoAt >= CAMO_COOLDOWN_MS) this.act('camoOff'); return; }
        this.pickHideProp(this.fleeFrom); this.state = 'travel';
      }
      if (this.state === 'idle') { this.pickHideProp(null); this.state = 'travel'; }
      if (this.state === 'travel') {
        if (this.stepToward(this.goal.x, this.goal.y, dt)) {
          if (now - p.lastCamoAt < CAMO_COOLDOWN_MS) return;
          // disguise as the prop beside us (re-pick nearest one in range if needed)
          let pr = this.goalProp;
          if (!pr || distanceSq(pr.x, pr.y, p.x, p.y) > CAMO_RANGE * CAMO_RANGE) {
            pr = props.reduce((b, q) => (distanceSq(q.x, q.y, p.x, p.y) < distanceSq(b.x, b.y, p.x, p.y) ? q : b), props[0]);
          }
          this.act('camoOn', { propId: pr.id });
          this.state = 'hidden';
          this.relocateAt = now + rnd(15000, 40000);
        }
        return;
      }
      if (this.state === 'hidden') {
        if (!p.camo) { this.state = 'travel'; return; }
        if (room.phase !== 'hunting') return;
        const s = this.nearestSeeker();
        // A seeker closing in makes some CPUs lose their nerve and bolt.
        if (s && s.d < 120 && Math.random() < dt * 0.35) { this.state = 'flee'; this.fleeFrom = { x: s.k.x, y: s.k.y }; return; }
        // Every so often, sneak to a new spot while no seeker is near.
        if (now > this.relocateAt) {
          if (!s || s.d > 380) { this.state = 'flee'; this.fleeFrom = s ? { x: s.k.x, y: s.k.y } : null; }
          else this.relocateAt = now + rnd(5000, 12000);
        }
      }
    }
    tickSeeker(dt) {
      const p = this.p, now = Date.now();
      if (room.phase !== 'hunting') return; // blindfolded while hiders hide
      const canShoot = now >= this.nextShotAt && p.shots > 0;
      this.suspects = this.suspects.filter(s => now - s.at < 25000);

      // 1) A visible hider: chase it and shoot (after a human-ish reaction delay).
      let vis = null, vd = Infinity, visId = null;
      this.known.forEach((k, id) => {
        if (id === p.id || k.gameRole !== 'hider' || k.camo || k.x == null || now - (k.seenAt || 0) > 1500) return;
        const d = Math.hypot(k.x - p.x, k.y - p.y);
        if (d < vd && d < 650) { vd = d; vis = k; visId = id; }
      });
      if (vis) {
        if (this.lockId !== visId) { this.lockId = visId; this.reactAt = now + rnd(450, 1100); }
        if (vd > 160) this.stepToward(vis.x, vis.y, dt);
        else this.act('move', { x: p.x, y: p.y, facing: Math.atan2(vis.y - p.y, vis.x - p.x) });
        if (canShoot && now >= this.reactAt && vd < 300) {
          const err = 14 + vd * 0.06;
          this.act('shoot', { x: vis.x + gauss() * err, y: vis.y + gauss() * err });
          this.nextShotAt = now + rnd(1400, 2400);
          this.reactAt = now + rnd(300, 700);
        }
        return;
      }
      this.lockId = null;

      // 2) A "hunch": standing right beside a disguised hider, a sharp seeker may notice
      //    the out-of-place prop. (The only peek at hidden state; rarer when low on ammo.)
      if (canShoot) {
        const careful = p.shots <= 1 ? 0.35 : 1;
        for (const h of hiders(room)) {
          if (!h.camo || h.x == null) continue;
          const d = Math.hypot(h.x - p.x, h.y - p.y);
          if (d < 100 && Math.random() < dt * 0.12 * careful * (1 - d / 100)) {
            this.act('move', { x: p.x, y: p.y, facing: Math.atan2(h.y - p.y, h.x - p.x) });
            this.act('shoot', { x: h.x + gauss() * 40, y: h.y + gauss() * 40 });
            this.nextShotAt = now + rnd(2000, 3500);
            return;
          }
        }
      }

      // 3) Check where someone was last seen vanishing; otherwise sweep the zones.
      if (this.suspects.length) {
        const s = this.suspects.reduce((b, q) => (distanceSq(q.x, q.y, p.x, p.y) < distanceSq(b.x, b.y, p.x, p.y) ? q : b));
        if (this.stepToward(s.x, s.y, dt) || distanceSq(s.x, s.y, p.x, p.y) < 70 * 70) {
          if (canShoot && p.shots > 1 && Math.random() < 0.6) {
            this.act('shoot', { x: s.x + gauss() * 35, y: s.y + gauss() * 35 });
            this.nextShotAt = now + rnd(1800, 3000);
          }
          this.suspects.splice(this.suspects.indexOf(s), 1);
        }
        return;
      }
      if (!this.goal || this.stepToward(this.goal.x, this.goal.y, dt)) {
        const z = ZONES[Math.floor(Math.random() * ZONES.length)];
        const [x0, y0, x1, y1] = z.rect;
        this.goal = { x: rnd(x0 + 40, x1 - 40), y: rnd(y0 + 40, y1 - 40) };
      }
    }
  }

  let botTimer = null, lastBotTick = 0;
  function startBotTicker() {
    if (botTimer) return;
    lastBotTick = Date.now();
    botTimer = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(0.25, (now - lastBotTick) / 1000);
      lastBotTick = now;
      if (room.phase !== 'hiding' && room.phase !== 'hunting') return;
      [...room.players.values()].forEach(p => { if (p.bot && room.players.has(p.id)) p.bot.tick(dt); });
    }, BOT_TICK_MS);
  }
  function stopBotTicker() { if (botTimer) clearInterval(botTimer); botTimer = null; }

  // ══════════════════════════════════════════════════════════════════
  //  Fake WebSocket the client uses in solo mode
  // ══════════════════════════════════════════════════════════════════
  class OfflineSocket {
    constructor(cpuCount) {
      this.readyState = 0;
      this._l = { open: [], message: [], close: [], error: [] };
      this._cpuCount = cpuCount;
      setTimeout(() => { this.readyState = 1; this._emit('open', {}); }, 0);
    }
    addEventListener(t, fn) { (this._l[t] || (this._l[t] = [])).push(fn); }
    _emit(t, ev) { (this._l[t] || []).forEach(fn => { try { fn(ev); } catch (e) { setTimeout(() => { throw e; }); } }); }
    _deliver(s) { setTimeout(() => { if (this.readyState === 1) this._emit('message', { data: s }); }, 0); }
    send(raw) {
      if (this.readyState !== 1) return;
      let msg; try { msg = JSON.parse(raw); } catch (_) { return; }
      if (msg.type === 'join') { this._join(msg); return; }
      if (this._player) handle(this._player, msg);
    }
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      if (this._player) { this._player.ws = null; }
      setTimeout(() => this._emit('close', {}), 0);
    }
    _join(msg) {
      const name = String(msg.name || 'Player').slice(0, 20).trim() || 'Player';
      // Fresh solo room each time (bots kept if the human re-joins).
      const human = [...room.players.values()].find(p => !p.bot);
      let player = human;
      if (!player) {
        const id = nextId++;
        player = {
          id, name, connected: true, chatRole: 'admin', mutedUntil: 0, blocked: false,
          gameRole: null, x: null, y: null, facing: 0, camo: null,
          shots: 0, shotsMax: 0, caughtCount: 0, timesCaught: 0, shotsFired: 0, hits: 0, lastMoveAt: 0, lastCamoAt: 0,
        };
        room.players.set(id, player);
        room.hostId = id;
        const n = clamp(this._cpuCount | 0, 1, MAX_PLAYERS_PER_ROOM - 1);
        for (let i = 0; i < n; i++) addBot();
      }
      player.name = name;
      player.ws = { readyState: 1, send: s => this._deliver(s) };
      this._player = player;
      this._deliver(JSON.stringify({
        type: 'joined', you: { id: player.id, name: player.name }, roomCode: room.code, hostId: room.hostId,
        phase: room.phase, settings: room.settings, settingsPreview: room.settingsPreview,
        players: [...room.players.values()].map(publicPlayer), chat: room.chat,
        world: { w: WORLD_W, h: WORLD_H }, zones: ZONES, props, propTypes: PROP_TYPES,
        limits: { hideSeconds: [HIDE_SECONDS_MIN, HIDE_SECONDS_MAX], seekerShots: [SHOTS_MIN, SHOTS_MAX], huntLimitSeconds: [HUNT_LIMIT_MIN, HUNT_LIMIT_MAX] },
      }));
      sendPlayerList(room);
    }
  }

  window.HSOffline = {
    connect(cpuCount) { return new OfflineSocket(cpuCount); },
    _room: room, // for tests/debugging
  };
})();
