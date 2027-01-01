(() => {
  'use strict';

  // ── Tunables (mirror server.js where noted) ─────────────────────────
  const PLAYER_SPEED = 260;       // px/sec, local prediction only
  const CAMO_RANGE = 110;         // must mirror server.js CAMO_RANGE
  const MOVE_SEND_INTERVAL = 70;  // ms between outgoing move packets
  const WORLD_SCALE = 1 / 40;     // server coordinates are px; 3D scene uses meters
  const toUnits = (px) => px * WORLD_SCALE;
  const fromUnits = (u) => u / WORLD_SCALE;

  // ── DOM shorthand ────────────────────────────────────────────────────
  const $ = (id) => document.getElementById(id);
  const screenLanding = $('screen-landing');
  const screenRoom = $('screen-room');
  const canvas = $('game-canvas');

  // ── Persistent identity (survives refresh so reconnect can find you) ─
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }
  let deviceId = localStorage.getItem('hs_deviceId');
  if (!deviceId) { deviceId = uuid(); localStorage.setItem('hs_deviceId', deviceId); }
  $('input-name').value = localStorage.getItem('hs_name') || '';

  const isTouchDevice = matchMedia('(pointer: coarse)').matches;

  // ── Room / game state ────────────────────────────────────────────────
  let ws = null;
  let me = null;              // { id, name }
  let roomCode = null;
  let hostId = null;
  let phase = 'lobby';
  let settings = null;
  let world = { w: 1700, h: 1100 };
  let zones = [];
  let props = [];
  let propTypes = {};
  const players = new Map();  // id -> merged { name, chatRole, gameRole, shots, shotsMax, ..., x, y, facing, camo, renderX, renderY }
  let hideEndAt = null, huntEndAt = null;
  let joinedRoomBefore = false;
  let manualClose = false;
  let lastJoinArgs = null; // { name, code } for reconnect

  // input
  const keys = new Set();
  let joyVec = { x: 0, y: 0 };
  let lastMoveSendAt = 0;
  let lastSentPos = null;
  let nearestPropForCamo = null;
  let footstepTimer = 0.32;
  let rafId = null;
  let lastFrameTime = null;

  // ── Small utils ──────────────────────────────────────────────────────
  function clampNum(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtClock(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(s / 60), r = s % 60;
    return `${m}:${String(r).padStart(2, '0')}`;
  }
  let toastTimer = null;
  function showToast(text, ms = 2200) {
    const el = $('toast');
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
  }
  function myPlayer() { return me ? players.get(me.id) : null; }
  function myGameRole() { const p = myPlayer(); return p ? p.gameRole : null; }

  // ── Audio unlock on first user gesture (autoplay policy) ──────────────
  function unlockAudioOnce() {
    GameAudio.unlock();
    if ($('chk-sound').checked) GameAudio.startMusic();
    document.removeEventListener('pointerdown', unlockAudioOnce);
  }
  document.addEventListener('pointerdown', unlockAudioOnce, { once: true });

  function syncSoundButtonLabel() {
    $('btn-toggle-sound').textContent = (GameAudio.musicEnabled || GameAudio.sfxEnabled) ? '🔊' : '🔇';
  }
  $('chk-sound').addEventListener('change', e => {
    const on = e.target.checked;
    GameAudio.setMusicEnabled(on);
    GameAudio.setSfxEnabled(on);
    syncSoundButtonLabel();
  });
  $('btn-toggle-sound').addEventListener('click', () => {
    const on = !(GameAudio.musicEnabled || GameAudio.sfxEnabled);
    $('chk-sound').checked = on;
    GameAudio.setMusicEnabled(on);
    GameAudio.setSfxEnabled(on);
    syncSoundButtonLabel();
  });

  // ══════════════════════════════════════════════════════════════════
  //  WebSocket plumbing
  // ══════════════════════════════════════════════════════════════════
  function wsUrl() { return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host; }

  // Online play needs this game's own server (server.js), i.e. the page must be served
  // over http(s). Inside Coded Hub the page is a local file origin, so only solo works.
  const onlineAvailable = false;
  let soloMode = false;
  let soloCpuCount = 3;

  function connect(onOpen) {
    manualClose = false;
    ws = soloMode ? HSOffline.connect(soloCpuCount) : new WebSocket(wsUrl());
    ws.addEventListener('open', () => onOpen && onOpen());
    ws.addEventListener('message', ev => {
      let msg; try { msg = JSON.parse(ev.data); } catch (_) { return; }
      handleMessage(msg);
    });
    ws.addEventListener('close', () => {
      stopLoop();
      if (manualClose) return;
      if (joinedRoomBefore) $('reconnect-banner').classList.remove('hidden');
    });
    ws.addEventListener('error', () => {});
  }

  function send(obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); }

  function joinRoom(name, code) {
    $('landing-error').textContent = '';
    soloMode = false;
    if (!onlineAvailable) {
      $('landing-error').textContent = "Online play needs the game's server, which isn't available here. Try 🤖 Play vs CPU!";
      return;
    }
    lastJoinArgs = { name, code };
    connect(() => send({ type: 'join', name, code, deviceId }));
  }

  $('btn-reconnect').addEventListener('click', () => {
    if (!lastJoinArgs) return;
    connect(() => send({ type: 'join', name: lastJoinArgs.name, code: roomCode || lastJoinArgs.code, deviceId }));
  });

  // ══════════════════════════════════════════════════════════════════
  //  Landing screen
  // ══════════════════════════════════════════════════════════════════
  function nameValue() { return ($('input-name').value || 'Player').trim().slice(0, 20) || 'Player'; }

  $('btn-create').addEventListener('click', () => {
    const name = nameValue();
    localStorage.setItem('hs_name', name);
    joinRoom(name, '');
  });
  $('btn-solo').addEventListener('click', () => {
    const name = nameValue();
    localStorage.setItem('hs_name', name);
    $('landing-error').textContent = '';
    soloMode = true;
    soloCpuCount = parseInt($('select-cpus').value, 10) || 3;
    lastJoinArgs = { name, code: '' };
    connect(() => send({ type: 'join', name, code: '', deviceId }));
  });
  $('btn-join').addEventListener('click', () => {
    const name = nameValue();
    const code = ($('input-code').value || '').trim().toUpperCase();
    if (code.length !== 4) { $('landing-error').textContent = 'Enter a 4-character room code.'; return; }
    localStorage.setItem('hs_name', name);
    joinRoom(name, code);
  });
  $('input-code').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase(); });
  $('input-name').addEventListener('keydown', e => { if (e.key === 'Enter') $('btn-create').click(); });
  $('input-code').addEventListener('keydown', e => { if (e.key === 'Enter') $('btn-join').click(); });

  // ══════════════════════════════════════════════════════════════════
  //  Message dispatch
  // ══════════════════════════════════════════════════════════════════
  function handleMessage(msg) {
    switch (msg.type) {
      case 'joined': onJoined(msg); break;
      case 'error': $('landing-error').textContent = msg.message; manualClose = true; if (ws) ws.close(); break;
      case 'playerList':
        hostId = msg.hostId; mergeMeta(msg.players); renderRoster(); updateHostUI();
        if (phase === 'hiding' || phase === 'hunting') updateGameHud();
        break;
      case 'lobbySettingsPreview': renderSettingsPreview(msg.settings); break;
      case 'system': addChatLine({ system: true, text: msg.text }); break;
      case 'chat': addChatLine(msg); break;
      case 'chatBlocked': showChatStatus(msg.message); break;
      case 'timedOut': showChatStatus(`You're timed out for ${Math.ceil((msg.mutedUntil - Date.now()) / 1000)}s.`); break;
      case 'kicked': showEjected('Kicked', 'You were kicked from the room.'); break;
      case 'banned': showEjected('Banned', 'You have been banned from this room.'); break;
      case 'phaseChange': onPhaseChange(msg); break;
      case 'snapshot': msg.players.forEach(applySnapshotEntry); break;
      case 'move': onRemoteMove(msg); break;
      case 'camoUpdate': onCamoUpdate(msg); break;
      case 'shotResult': onShotResult(msg); break;
      case 'roleChange': onRoleChange(msg); break;
    }
  }

  function onJoined(msg) {
    me = msg.you;
    roomCode = msg.roomCode;
    hostId = msg.hostId;
    world = msg.world || world;
    zones = msg.zones || [];
    props = msg.props || [];
    propTypes = msg.propTypes || {};
    joinedRoomBefore = true;
    lastJoinArgs = { name: me.name, code: roomCode };
    $('reconnect-banner').classList.add('hidden');
    $('lobby-code').textContent = soloMode ? 'SOLO vs CPU' : roomCode;
    $('btn-copy-code').classList.toggle('hidden', soloMode);
    $('cpu-controls').classList.toggle('hidden', !soloMode);

    players.clear();
    mergeMeta(msg.players);
    $('chat-log').innerHTML = '';
    (msg.chat || []).forEach(c => addChatLine(c));

    screenLanding.classList.remove('active');
    screenRoom.classList.add('active');

    if (msg.resume) applyResume(msg.resume);
    else { settings = msg.settings; showPhaseView(msg.phase || 'lobby'); }

    updateHostUI();
    renderRoster();
  }

  function mergeMeta(list) {
    list.forEach(p => {
      const existing = players.get(p.id) || { x: null, y: null, facing: 0, camo: null, renderX: null, renderY: null };
      Object.assign(existing, p);
      players.set(p.id, existing);
    });
    const ids = new Set(list.map(p => p.id));
    [...players.keys()].forEach(id => { if (!ids.has(id)) players.delete(id); });
  }

  function applySnapshotEntry(p) {
    const existing = players.get(p.id) || {};
    existing.x = p.x; existing.y = p.y; existing.facing = p.facing; existing.camo = p.camo; existing.gameRole = p.gameRole;
    if (me && p.id === me.id) { existing.renderX = p.x; existing.renderY = p.y; }
    else if (existing.renderX == null) { existing.renderX = p.x; existing.renderY = p.y; }
    players.set(p.id, existing);
  }

  function onRemoteMove(msg) {
    const p = players.get(msg.id);
    if (!p) return;
    p.x = msg.x; p.y = msg.y; p.facing = msg.facing;
    if (p.renderX == null) { p.renderX = msg.x; p.renderY = msg.y; }
  }

  function onCamoUpdate(msg) {
    const p = players.get(msg.id);
    if (!p) return;
    p.camo = msg.camo;
  }

  function onShotResult(msg) {
    spawnShotEffect(msg.x, msg.y, msg.hit);
    const my = myPlayer();
    let vol = 1;
    if (my && my.renderX != null) {
      const dist = Math.hypot(msg.x - my.renderX, msg.y - my.renderY);
      vol = GameAudio.proximityScale(dist, 900);
    }
    if (msg.hit) GameAudio.shootHit(vol); else GameAudio.shootMiss(vol);
  }

  function onRoleChange(msg) {
    const p = players.get(msg.id);
    if (p) {
      p.gameRole = msg.gameRole;
      p.shots = msg.shots; p.shotsMax = msg.shotsMax;
      p.camo = null;
      if (msg.x != null) { p.x = msg.x; p.y = msg.y; p.facing = msg.facing; p.renderX = msg.x; p.renderY = msg.y; }
    }
    if (me && msg.id === me.id) {
      // I just became a seeker — purge any hidden-hider positions I knew as a hider.
      // The server won't send me fresh updates for camouflaged hiders anymore, but
      // stale cached ones shouldn't keep rendering as a leftover advantage.
      players.forEach((other, oid) => {
        if (oid !== me.id && other.camo && typeof other.camo === 'object') other.camo = 'hidden';
      });
      showToast('🚨 You were caught! You are now a Seeker.');
      GameAudio.caughtStinger();
      updateGameHud();
    }
    renderRoster();
  }

  function applyResume(resume) {
    settings = resume.settings;
    if (resume.phase === 'results') { showPhaseView('results'); renderResults(resume); return; }
    if (resume.phase === 'hiding' || resume.phase === 'hunting') {
      hideEndAt = resume.hideEndAt; huntEndAt = resume.huntEndAt;
      const my = players.get(me.id) || {};
      Object.assign(my, {
        gameRole: resume.you.gameRole, x: resume.you.x, y: resume.you.y,
        renderX: resume.you.x, renderY: resume.you.y, camo: resume.you.camo,
        shots: resume.you.shots, shotsMax: resume.you.shotsMax,
      });
      players.set(me.id, my);
      (resume.snapshot || []).forEach(applySnapshotEntry);
      showPhaseView(resume.phase);
      return;
    }
    showPhaseView('lobby');
  }

  function onPhaseChange(msg) {
    if (msg.phase === 'lobby') {
      hostId = msg.hostId;
      mergeMeta(msg.players);
      players.forEach(p => { p.x = null; p.y = null; p.camo = null; p.renderX = null; p.renderY = null; });
      showPhaseView('lobby');
      renderRoster();
    } else if (msg.phase === 'hiding') {
      settings = msg.settings; hideEndAt = msg.hideEndAt; huntEndAt = null;
      mergeMeta(msg.players);
      renderRoster();
      showPhaseView('hiding');
      showToast(myGameRole() === 'seeker'
        ? '🙈 You are the Seeker! Sit tight while everyone hides…'
        : `🌳 Find cover! Aim at an object and press ${isTouchDevice ? 'the Camo button' : 'C'} to disguise.`);
    } else if (msg.phase === 'hunting') {
      huntEndAt = msg.huntEndAt;
      showPhaseView('hunting');
      GameAudio.phaseHunting();
      showToast(myGameRole() === 'seeker' ? '🔦 Go! Click/tap the arena to shoot.' : '👀 The seeker is loose. Stay hidden!');
    } else if (msg.phase === 'results') {
      showPhaseView('results');
      renderResults(msg);
      if (msg.winningSide === 'hiders') GameAudio.roundWinHiders(); else GameAudio.roundWinSeekers();
    }
  }

  function showPhaseView(p) {
    phase = p;
    $('view-lobby').classList.toggle('hidden', p !== 'lobby');
    $('view-game').classList.toggle('hidden', p !== 'hiding' && p !== 'hunting');
    $('view-results').classList.toggle('hidden', p !== 'results');
    if (p === 'hiding' || p === 'hunting') {
      requestAnimationFrame(() => { initScene(); resizeRenderer(); });
      startLoop();
      updateGameHud();
    } else {
      stopLoop();
    }
    if (p === 'lobby') updateHostUI();
  }

  // ══════════════════════════════════════════════════════════════════
  //  Lobby: settings + start
  // ══════════════════════════════════════════════════════════════════
  const sliderHide = $('setting-hide-seconds');
  const sliderShots = $('setting-shots');
  const sliderHunt = $('setting-hunt-limit');

  function readSliderSettings() {
    return {
      hideSeconds: parseInt(sliderHide.value, 10),
      seekerShots: parseInt(sliderShots.value, 10),
      huntLimitSeconds: parseInt(sliderHunt.value, 10),
    };
  }
  function refreshSliderLabels() {
    $('label-hide-seconds').textContent = `${sliderHide.value}s`;
    $('label-shots').textContent = sliderShots.value;
    $('label-hunt-limit').textContent = fmtClock(parseInt(sliderHunt.value, 10) * 1000);
  }
  [sliderHide, sliderShots, sliderHunt].forEach(el => {
    el.addEventListener('input', () => {
      refreshSliderLabels();
      if (me && me.id === hostId) send({ type: 'updateLobbySettings', settings: readSliderSettings() });
    });
  });
  refreshSliderLabels();

  function renderSettingsPreview(s) {
    if (me && me.id === hostId) return; // host edits directly, doesn't need the readonly preview
    const el = $('settings-preview');
    el.classList.remove('hidden');
    el.innerHTML = `⚙️ Host's settings — Hiding time: <strong>${s.hideSeconds}s</strong> ·
      Seeker shots: <strong>${s.seekerShots}</strong> · Hunt limit: <strong>${fmtClock(s.huntLimitSeconds * 1000)}</strong>`;
  }

  function populateSeekerPicker() {
    const sel = $('setting-seeker-pick');
    if (!sel) return;
    const prevVal = sel.value;
    sel.innerHTML = '<option value="">🎲 Random (default)</option>';
    [...players.values()].filter(p => p.connected).sort((a, b) => a.id - b.id).forEach(p => {
      const opt = document.createElement('option');
      opt.value = String(p.id);
      opt.textContent = p.name + (p.id === hostId ? ' (host)' : '');
      sel.appendChild(opt);
    });
    if ([...sel.options].some(o => o.value === prevVal)) sel.value = prevVal;
  }

  function updateHostUI() {
    const amHost = me && me.id === hostId;
    $('host-settings').classList.toggle('hidden', !amHost);
    $('non-host-msg').classList.toggle('hidden', !!amHost);
    if (!amHost) $('settings-preview').classList.remove('hidden');
    if (amHost) $('settings-preview').classList.add('hidden');
    const connectedCount = [...players.values()].filter(p => p.connected).length;
    $('lobby-count').textContent = `(${connectedCount}/8 players)`;
    if (amHost) {
      const enough = connectedCount >= 2;
      $('btn-start').disabled = !enough;
      $('start-hint').textContent = enough ? '' : 'Need at least 2 players to start.';
      populateSeekerPicker();
    }
  }

  $('btn-add-cpu').addEventListener('click', () => send({ type: 'addBot' }));
  $('btn-remove-cpu').addEventListener('click', () => send({ type: 'removeBot' }));
  $('btn-start').addEventListener('click', () => {
    const seekerVal = $('setting-seeker-pick').value;
    send({ type: 'startGame', settings: readSliderSettings(), seekerId: seekerVal ? parseInt(seekerVal, 10) : null });
  });
  $('btn-copy-code').addEventListener('click', () => {
    if (!roomCode) return;
    navigator.clipboard?.writeText(roomCode).then(() => showToast('Room code copied!', 1200)).catch(() => {});
  });
  $('btn-play-again').addEventListener('click', () => send({ type: 'playAgain' }));

  // ══════════════════════════════════════════════════════════════════
  //  Roster + chat + moderation
  // ══════════════════════════════════════════════════════════════════
  function renderRoster() {
    const roster = $('roster');
    const amAdmin = me && me.id === hostId;
    const myRow = myPlayer();
    const amMod = myRow && myRow.chatRole === 'mod';
    roster.innerHTML = '';
    [...players.values()].sort((a, b) => a.id - b.id).forEach(p => {
      const row = document.createElement('div');
      row.className = 'roster-row' + (p.connected ? '' : ' disconnected');
      let badges = '';
      if (p.id === hostId) badges += '<span class="r-badge badge-admin">ADMIN</span>';
      else if (p.chatRole === 'mod') badges += '<span class="r-badge badge-mod">MOD</span>';
      if (p.gameRole === 'seeker') badges += '<span class="r-badge badge-seeker">🔦 SEEKER</span>';
      else if (p.gameRole === 'hider') badges += '<span class="r-badge badge-hider">🌿 HIDER</span>';
      const shotsHtml = (p.gameRole === 'seeker') ? `<span class="r-shots">🔫${p.shots}/${p.shotsMax}</span>` : '';
      const canManage = me && p.id !== me.id && (amAdmin || (amMod && p.id !== hostId));
      row.innerHTML = `${badges}<span class="r-name">${esc(p.name)}</span>${shotsHtml}` +
        (canManage ? `<span class="r-menu-btn" data-id="${p.id}">⋮</span>` : '');
      roster.appendChild(row);
    });
    roster.querySelectorAll('.r-menu-btn').forEach(btn => {
      btn.addEventListener('click', e => openModMenu(e, parseInt(btn.dataset.id, 10)));
    });
    if (phase === 'lobby') populateSeekerPicker();
  }

  function openModMenu(evt, targetId) {
    evt.stopPropagation();
    const target = players.get(targetId);
    if (!target) return;
    const amAdmin = me.id === hostId;
    const menu = $('mod-menu');
    let html = `<div class="mod-menu-title">${esc(target.name)}</div>`;
    html += `<button data-act="timeout" data-s="60">⏱️ Timeout 1 min</button>`;
    html += `<button data-act="timeout" data-s="300">⏱️ Timeout 5 min</button>`;
    html += `<button data-act="timeout" data-s="600">⏱️ Timeout 10 min</button>`;
    html += `<button data-act="kick" class="danger">👢 Kick</button>`;
    if (amAdmin) {
      html += `<button data-act="ban" class="danger">⛔ Ban</button>`;
      html += target.chatRole === 'mod'
        ? `<button data-act="demote">➖ Remove Mod</button>`
        : `<button data-act="promote">🛡️ Make Mod</button>`;
    }
    menu.innerHTML = html;
    menu.classList.remove('hidden');
    const rect = evt.target.getBoundingClientRect();
    menu.style.top = Math.min(window.innerHeight - 220, rect.bottom + 4) + 'px';
    menu.style.left = Math.min(window.innerWidth - 190, rect.left - 140) + 'px';
    menu.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.act;
        if (act === 'timeout') send({ type: 'timeoutPlayer', targetId, seconds: parseInt(btn.dataset.s, 10) });
        else if (act === 'kick') send({ type: 'kickPlayer', targetId });
        else if (act === 'ban') send({ type: 'banPlayer', targetId });
        else if (act === 'promote') send({ type: 'promoteMod', targetId });
        else if (act === 'demote') send({ type: 'demoteMod', targetId });
        menu.classList.add('hidden');
      });
    });
  }
  document.addEventListener('click', () => $('mod-menu').classList.add('hidden'));

  function addChatLine(entry) {
    const log = $('chat-log');
    const line = document.createElement('div');
    if (entry.system) {
      line.className = 'chat-msg system';
      line.textContent = entry.text;
    } else {
      line.className = 'chat-msg';
      const author = players.get(entry.id);
      const roleClass = author && entry.id === hostId ? 'c-admin' : (author && author.chatRole === 'mod' ? 'c-mod' : '');
      const nameSpan = `<span class="c-name ${roleClass}">${esc(entry.name)}</span>`;
      line.innerHTML = `${nameSpan}: ${esc(entry.text)}`;
    }
    log.appendChild(line);
    log.scrollTop = log.scrollHeight;
  }

  let chatStatusTimer = null;
  function showChatStatus(text) {
    const el = $('chat-status');
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(chatStatusTimer);
    chatStatusTimer = setTimeout(() => el.classList.add('hidden'), 3000);
  }

  $('chat-form').addEventListener('submit', e => {
    e.preventDefault();
    const input = $('chat-input');
    const text = input.value.trim();
    if (!text) return;
    send({ type: 'chat', text });
    input.value = '';
  });

  function showEjected(title, message) {
    manualClose = true;
    if (ws) ws.close();
    $('ejected-title').textContent = title;
    $('ejected-message').textContent = message;
    $('ejected-modal').classList.remove('hidden');
  }
  $('btn-ejected-ok').addEventListener('click', () => location.reload());

  // Mobile roster drawer
  $('btn-toggle-roster').addEventListener('click', () => $('side-panel').classList.toggle('open'));
  $('btn-close-roster').addEventListener('click', () => $('side-panel').classList.remove('open'));

  // ══════════════════════════════════════════════════════════════════
  //  Results
  // ══════════════════════════════════════════════════════════════════
  function renderResults(msg) {
    const banner = $('winner-banner');
    banner.className = 'winner-banner ' + (msg.winningSide === 'hiders' ? 'side-hiders' : 'side-seekers');
    const names = (msg.winners || []).map(w => w.name).join(', ') || '—';
    banner.textContent = msg.winningSide === 'hiders'
      ? `🌿 Hiders win! ${names} survived the hunt.`
      : `🔦 Seekers win! ${names} cleared the arena.`;

    const list = $('results-list');
    list.innerHTML = '';
    (msg.hiders || []).forEach(h => {
      const row = document.createElement('div');
      row.className = 'result-row';
      row.innerHTML = `<span class="r-name">🌿 ${esc(h.name)}</span><span class="r-meta">Survived</span>`;
      list.appendChild(row);
    });
    (msg.seekers || []).forEach(s => {
      const row = document.createElement('div');
      row.className = 'result-row';
      const acc = s.shotsFired ? Math.round((s.hits / s.shotsFired) * 100) : 0;
      row.innerHTML = `<span class="r-name">🔦 ${esc(s.name)}</span><span class="r-meta">${s.hits} hit(s) / ${s.shotsFired} shot(s) · ${acc}%</span>`;
      list.appendChild(row);
    });

    const amHost = me && me.id === hostId;
    $('btn-play-again').classList.toggle('hidden', !amHost);
    $('results-non-host-msg').classList.toggle('hidden', !!amHost);
  }

  // ══════════════════════════════════════════════════════════════════
  //  3D scene: renderer, camera, lighting, ground, props, mecha-chameleons
  // ══════════════════════════════════════════════════════════════════
  let renderer, scene, camera3, aimCamera, sunLight;
  let sceneInited = false;
  const raycaster = new THREE.Raycaster();
  const mouseNDC = new THREE.Vector2(0, 0);
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const camLook = new THREE.Vector3();
  let camLookInit = false;

  const propMeshTemplates = {};      // type -> template Group, cloned per instance
  const propMeshList = [];           // [{ id, type, mesh }] — the real static decoys, for raycasting
  const entityObjects = new Map();   // playerId -> live scene entity record
  const shotEffectObjs = [];

  function roundRect(cx, x, y, w, h, r) {
    cx.beginPath();
    cx.moveTo(x + r, y);
    cx.arcTo(x + w, y, x + w, y + h, r);
    cx.arcTo(x + w, y + h, x, y + h, r);
    cx.arcTo(x, y + h, x, y, r);
    cx.arcTo(x, y, x + w, y, r);
    cx.closePath();
  }

  function makeTextSprite(text, { fontPx = 26, w = 256, h = 64, scaleX = 2.6, scaleY = 0.65, opacity = 1 } = {}) {
    const c = document.createElement('canvas');
    const dpr = 2;
    c.width = w * dpr; c.height = h * dpr;
    const cx = c.getContext('2d');
    cx.scale(dpr, dpr);
    cx.font = `600 ${fontPx}px sans-serif`;
    const textW = cx.measureText(text).width + 20;
    cx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(cx, w / 2 - textW / 2, h / 2 - 15, textW, 30, 8);
    cx.fill();
    cx.fillStyle = '#fff';
    cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.fillText(text, w / 2, h / 2);
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, opacity });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(scaleX, scaleY, 1);
    sprite.renderOrder = 999;
    return sprite;
  }

  function makeGrassTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const cx = c.getContext('2d');
    cx.fillStyle = '#2c4a34';
    cx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1600; i++) {
      const x = Math.random() * 256, y = Math.random() * 256;
      cx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
      cx.fillRect(x, y, 1.5, 1.5);
    }
    for (let i = 0; i < 12; i++) {
      const x = Math.random() * 256, y = Math.random() * 256, r = 18 + Math.random() * 34;
      const grd = cx.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(70,110,80,0.25)');
      grd.addColorStop(1, 'rgba(70,110,80,0)');
      cx.fillStyle = grd;
      cx.beginPath(); cx.arc(x, y, r, 0, Math.PI * 2); cx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(Math.max(1, Math.round(world.w / 40)), Math.max(1, Math.round(world.h / 40)));
    return tex;
  }

  // ── Prop factories (procedural — no external models) ──────────────────
  function stoneMat(c) { return new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, metalness: 0.05 }); }
  function woodMat(c) { return new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0.05 }); }
  function metalMat(c) { return new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, metalness: 0.7 }); }
  function plasticMat(c) { return new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.1 }); }
  function foliageMat(c) { return new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, metalness: 0 }); }

  const PROP_HEIGHTS = { tree: 2.4, bush: 0.6, rock: 0.75, crate: 0.85, barrel: 0.95, hay: 0.95, bench: 0.95, bin: 1.0, statue: 2.15, bucket: 0.5, tent: 0.9, mailbox: 1.2 };
  function propApproxHeight(type) { return PROP_HEIGHTS[type] || 1; }

  function buildPropTemplate(type) {
    const g = new THREE.Group();
    const add = (mesh, y = 0) => { mesh.position.y += y; mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh); return mesh; };
    switch (type) {
      case 'tree': {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.1, 7), woodMat(0x6b4a2f)), 0.55);
        add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.85, 1), foliageMat(0x3f7d43)), 1.5);
        add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 1), foliageMat(0x4d9150)), 2.1);
        break;
      }
      case 'bush': {
        for (let i = 0; i < 4; i++) {
          const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32 + Math.random() * 0.15, 0), foliageMat(i % 2 ? 0x3f7d43 : 0x4d9150));
          s.position.set((Math.random() - 0.5) * 0.5, 0.28 + Math.random() * 0.15, (Math.random() - 0.5) * 0.5);
          s.castShadow = true; g.add(s);
        }
        break;
      }
      case 'rock': {
        const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5, 0), stoneMat(0x8a8f92));
        r.rotation.set(Math.random(), Math.random(), Math.random());
        r.scale.set(1, 0.75, 0.9);
        add(r, 0.38);
        break;
      }
      case 'crate': {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), woodMat(0xa5763f));
        box.add(new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry), new THREE.LineBasicMaterial({ color: 0x5a3d20 })));
        add(box, 0.4);
        break;
      }
      case 'barrel': {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.9, 14), metalMat(0xa33a2f)), 0.45);
        [0.15, 0.75].forEach(y => {
          const band = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.03, 6, 20), metalMat(0x3a2a26));
          band.rotation.x = Math.PI / 2; band.position.y = y; g.add(band);
        });
        break;
      }
      case 'hay': {
        const bale = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.9, 12), woodMat(0xc9a13b));
        bale.rotation.z = Math.PI / 2;
        add(bale, 0.45);
        break;
      }
      case 'bench': {
        add(new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.4), woodMat(0x8a5a34)), 0.45);
        const back = add(new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, 0.08), woodMat(0x8a5a34)), 0.7);
        back.position.z = -0.16;
        [[-0.45, -0.15], [0.45, -0.15], [-0.45, 0.15], [0.45, 0.15]].forEach(([x, z]) => {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 0.08), metalMat(0x333333));
          leg.position.set(x, 0.22, z); leg.castShadow = true; g.add(leg);
        });
        break;
      }
      case 'bin': {
        add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 0.7), metalMat(0x4a4f52)), 0.45);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.08, 0.78), metalMat(0x3a3f42)), 0.94);
        break;
      }
      case 'statue': {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, 0.3, 8), stoneMat(0x8f8a7d)), 0.15);
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 1.3, 8), stoneMat(0x9c9686)), 0.95);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.4), stoneMat(0xa39d8c)), 1.85);
        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 0.22), stoneMat(0x8f8a7d));
        brow.position.set(0, 1.98, 0.22); brow.castShadow = true; g.add(brow);
        break;
      }
      case 'bucket': {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.45, 12), plasticMat(0x3d7fc4)), 0.22);
        break;
      }
      case 'tent': {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.85, 4), woodMat(0xcf7a3a));
        cone.rotation.y = Math.PI / 4;
        add(cone, 0.42);
        break;
      }
      case 'mailbox': {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), metalMat(0x555555)), 0.45);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.3, 0.5), metalMat(0xb43a3a)), 1.0);
        break;
      }
      default: {
        add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), stoneMat(0x999999)), 0.3);
      }
    }
    return g;
  }

  // ── Mecha Chameleon character ──────────────────────────────────────────
  function limb(x, y, z, len) {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    const platingC = 0xdfeee2, jointC = 0x9fb8a9;
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, len * 0.55, 7), new THREE.MeshStandardMaterial({ color: platingC, roughness: 0.35, metalness: 0.55 }));
    upper.position.y = -len * 0.275;
    grp.add(upper);
    const joint = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), new THREE.MeshStandardMaterial({ color: jointC, roughness: 0.4, metalness: 0.6 }));
    joint.position.y = -len * 0.55;
    grp.add(joint);
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.05, len * 0.5, 7), new THREE.MeshStandardMaterial({ color: platingC, roughness: 0.35, metalness: 0.55 }));
    lower.position.y = -len * 0.55 - len * 0.25;
    grp.add(lower);
    grp.traverse(o => { if (o.isMesh) o.castShadow = true; });
    return grp;
  }

  function buildChameleonTemplate() {
    const g = new THREE.Group();
    const platingMat = () => new THREE.MeshStandardMaterial({ color: 0xdfeee2, roughness: 0.35, metalness: 0.55 });
    const jointMat = new THREE.MeshStandardMaterial({ color: 0x9fb8a9, roughness: 0.4, metalness: 0.6 });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.55, 4, 10), platingMat());
    torso.position.y = 1.0;
    torso.castShadow = true;
    g.add(torso);

    const headGroup = new THREE.Group();
    headGroup.position.y = 1.55;
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), platingMat());
    cranium.scale.set(1, 0.9, 1.1);
    cranium.castShadow = true;
    headGroup.add(cranium);
    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.32, 8), platingMat());
    snout.rotation.x = Math.PI / 2;
    snout.position.set(0, -0.02, 0.28);
    snout.castShadow = true;
    headGroup.add(snout);

    const eyeTurrets = [];
    [-1, 1].forEach(side => {
      const turret = new THREE.Group();
      turret.position.set(side * 0.17, 0.12, 0.02);
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.14, 6), jointMat);
      stalk.rotation.z = side * 0.5;
      stalk.castShadow = true;
      turret.add(stalk);
      const eyeMat = new THREE.MeshStandardMaterial({ color: 0x38e0c8, emissive: 0x0d5c50, roughness: 0.3, metalness: 0.4 });
      const eyeball = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), eyeMat);
      eyeball.position.set(side * 0.09, 0.07, 0.05);
      turret.add(eyeball);
      turret.userData.eyeball = eyeball;
      headGroup.add(turret);
      eyeTurrets.push(turret);
    });
    g.add(headGroup);

    const leftArm = limb(-0.32, 1.28, 0, 0.62);
    const rightArm = limb(0.32, 1.28, 0, 0.62);
    const leftLeg = limb(-0.14, 0.78, 0, 0.75);
    const rightLeg = limb(0.14, 0.78, 0, 0.75);
    g.add(leftArm, rightArm, leftLeg, rightLeg);

    // curled tail: a chain of shrinking segments that spiral up and back
    const tailGroup = new THREE.Group();
    tailGroup.position.set(0, 1.05, -0.28);
    let parent = tailGroup;
    const tailSegs = [];
    for (let i = 0; i < 5; i++) {
      const segLen = 0.22 - i * 0.02;
      const seg = new THREE.Group();
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.06 - i * 0.008, 0.05 - i * 0.008, segLen, 6), platingMat());
      mesh.position.y = -segLen / 2;
      mesh.castShadow = true;
      seg.add(mesh);
      seg.position.y = i === 0 ? 0 : -segLen;
      seg.rotation.x = 0.5 + i * 0.28;
      parent.add(seg);
      parent = seg;
      tailSegs.push(seg);
    }
    g.add(tailGroup);

    g.userData.parts = { torso, cranium, snout, headGroup, eyeTurrets, leftArm, rightArm, leftLeg, rightLeg, tailGroup, tailSegs };
    return g;
  }

  function applyRoleLook(entity, gameRole, isMe) {
    const parts = entity.group.userData.parts;
    if (!parts) return;
    const seekerColor = 0xff8a80, hiderColor = isMe ? 0xffffff : 0xe3f3e6;
    const tint = gameRole === 'seeker' ? seekerColor : hiderColor;
    [parts.torso, parts.cranium, parts.snout, parts.leftArm, parts.rightArm, parts.leftLeg, parts.rightLeg].forEach(part => {
      part.traverse(o => { if (o.isMesh && o.material && o.material.color) o.material.color.setHex(tint); });
    });
    parts.eyeTurrets.forEach(t => {
      t.userData.eyeball.material.color.setHex(gameRole === 'seeker' ? 0xff3b30 : 0x38e0c8);
      t.userData.eyeball.material.emissive.setHex(gameRole === 'seeker' ? 0x5a0d09 : 0x0d5c50);
    });
    if (gameRole === 'seeker' && !entity.flashlight) {
      const spot = new THREE.SpotLight(0xfff4d6, 2.4, 22, Math.PI / 7, 0.4, 1.2);
      spot.position.set(0, 1.55, 0.15);
      spot.target.position.set(0, 1.1, 3);
      entity.group.add(spot, spot.target);
      entity.flashlight = spot;
    } else if (gameRole !== 'seeker' && entity.flashlight) {
      entity.group.remove(entity.flashlight, entity.flashlight.target);
      entity.flashlight = null;
    }
  }

  function animateWalk(entity, dt, movingAmount) {
    const parts = entity.group.userData.parts;
    if (!parts) return;
    entity.walkT = (entity.walkT || 0) + dt * (movingAmount > 0.01 ? 6 : 1.2);
    const amp = movingAmount > 0.01 ? 0.55 : 0.06;
    const t = entity.walkT;
    parts.leftArm.rotation.x = Math.sin(t) * amp;
    parts.rightArm.rotation.x = -Math.sin(t) * amp;
    parts.leftLeg.rotation.x = -Math.sin(t) * amp;
    parts.rightLeg.rotation.x = Math.sin(t) * amp;
    parts.tailGroup.rotation.y = Math.sin(t * 0.5) * 0.15;
    parts.headGroup.rotation.y = Math.sin(t * 0.3) * 0.1;
    parts.eyeTurrets.forEach((turret, i) => { turret.rotation.y = Math.sin(t * 0.7 + i) * 0.4; });
  }

  // ── Scene setup ─────────────────────────────────────────────────────────
  function initScene() {
    if (sceneInited) return;
    sceneInited = true;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0d1712);
    scene.fog = new THREE.Fog(0x16261c, 22, 92);

    camera3 = new THREE.PerspectiveCamera(60, 1, 0.1, 300);
    aimCamera = new THREE.PerspectiveCamera(60, 1, 0.1, 300); // never rendered — used only for stable raycasting

    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if ('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;
    else if ('outputEncoding' in renderer) renderer.outputEncoding = THREE.sRGBEncoding;

    scene.add(new THREE.HemisphereLight(0xcfe8d8, 0x14231a, 0.85));
    sunLight = new THREE.DirectionalLight(0xfff3d6, 1.15);
    sunLight.position.set(20, 30, 12);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1536, 1536);
    const sc = sunLight.shadow.camera;
    sc.left = -30; sc.right = 30; sc.top = 24; sc.bottom = -24; sc.far = 90;
    scene.add(sunLight, sunLight.target);

    const gw = toUnits(world.w), gh = toUnits(world.h);
    const groundMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(gw, gh, 1, 1),
      new THREE.MeshStandardMaterial({ map: makeGrassTexture(), roughness: 1, metalness: 0 }),
    );
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.set(gw / 2, 0, gh / 2);
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);

    const borderMat = new THREE.MeshStandardMaterial({ color: 0x24382c, roughness: 0.9 });
    const bt = 0.3;
    const mkWall = (w, h, x, z) => {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, h), borderMat);
      wall.position.set(x, 0.25, z);
      wall.receiveShadow = wall.castShadow = true;
      scene.add(wall);
    };
    mkWall(gw + bt * 2, bt, gw / 2, -bt / 2);
    mkWall(gw + bt * 2, bt, gw / 2, gh + bt / 2);
    mkWall(bt, gh + bt * 2, -bt / 2, gh / 2);
    mkWall(bt, gh + bt * 2, gw + bt / 2, gh / 2);

    zones.forEach(z => {
      const [x0, , x1] = z.rect;
      const sprite = makeTextSprite(z.label, { fontPx: 30, scaleX: 5.5, scaleY: 1.35, opacity: 0.85 });
      sprite.position.set(toUnits((x0 + x1) / 2), 3.4, toUnits(z.rect[1] + 40));
      scene.add(sprite);
    });

    props.forEach(pr => {
      const tmpl = propMeshTemplates[pr.type] || (propMeshTemplates[pr.type] = buildPropTemplate(pr.type));
      const mesh = tmpl.clone(true);
      mesh.position.set(toUnits(pr.x), 0, toUnits(pr.y));
      mesh.rotation.y = ((pr.id * 37) % 360) * Math.PI / 180;
      mesh.userData.propId = pr.id;
      scene.add(mesh);
      propMeshList.push({ id: pr.id, type: pr.type, mesh });
    });

    $('scene-loading').classList.add('hidden');
  }

  function resizeRenderer() {
    if (!renderer) return;
    const wrap = $('canvas-wrap');
    const w = wrap.clientWidth || 800, h = wrap.clientHeight || 500;
    renderer.setSize(w, h, false);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    camera3.aspect = w / Math.max(1, h);
    camera3.updateProjectionMatrix();
    aimCamera.aspect = camera3.aspect;
    aimCamera.updateProjectionMatrix();
  }
  window.addEventListener('resize', () => { if (sceneInited && (phase === 'hiding' || phase === 'hunting')) resizeRenderer(); });

  function findPropRoot(obj) {
    let o = obj;
    while (o) { if (o.userData && o.userData.propId != null) return o; o = o.parent; }
    return null;
  }

  // ── Entities: sync each connected player to a live 3D object ────────────
  function removeEntity(id) {
    const e = entityObjects.get(id);
    if (!e) return;
    scene.remove(e.group);
    entityObjects.delete(id);
  }

  function ensureEntity(id, p, wantKind) {
    let entity = entityObjects.get(id);
    if (entity && entity.kind === wantKind) return entity;
    if (entity) scene.remove(entity.group);

    let group;
    if (wantKind.startsWith('prop:')) {
      const type = wantKind.slice(5);
      const tmpl = propMeshTemplates[type] || (propMeshTemplates[type] = buildPropTemplate(type));
      group = tmpl.clone(true);
    } else {
      group = buildChameleonTemplate();
    }
    const height = wantKind.startsWith('prop:') ? propApproxHeight(wantKind.slice(5)) : 2.0;
    const nameSprite = makeTextSprite(p.name + (p.gameRole === 'seeker' ? ' 🔦' : ''));
    nameSprite.position.set(0, height + 0.35, 0);
    group.add(nameSprite);

    let teamRing = null;
    if (wantKind.startsWith('prop:')) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.5, 0.58, 24),
        new THREE.MeshBasicMaterial({ color: id === (me && me.id) ? 0xffffff : 0x4ade80, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.02;
      group.add(ring);
      teamRing = ring;
    }

    scene.add(group);
    entity = { group, kind: wantKind, nameSprite, teamRing, flashlight: null, walkT: Math.random() * 10, lastX: p.renderX, lastY: p.renderY, lastName: p.name, lastRole: p.gameRole };
    entityObjects.set(id, entity);
    return entity;
  }

  function syncEntities(dt) {
    const myId = me && me.id;
    players.forEach((p, id) => {
      if (!p.gameRole || p.renderX == null || p.camo === 'hidden') { removeEntity(id); return; }

      const wantKind = (p.camo && typeof p.camo === 'object') ? 'prop:' + p.camo.type : 'chameleon';
      const entity = ensureEntity(id, p, wantKind);

      if (entity.lastName !== p.name || entity.lastRole !== p.gameRole) {
        entity.group.remove(entity.nameSprite);
        const height = wantKind.startsWith('prop:') ? propApproxHeight(p.camo.type) : 2.0;
        entity.nameSprite = makeTextSprite(p.name + (p.gameRole === 'seeker' ? ' 🔦' : ''));
        entity.nameSprite.position.set(0, height + 0.35, 0);
        entity.group.add(entity.nameSprite);
        entity.lastName = p.name; entity.lastRole = p.gameRole;
      }

      entity.group.position.set(toUnits(p.renderX), 0, toUnits(p.renderY));

      if (wantKind === 'chameleon') {
        // Model's local forward is +Z; this aligns it to the (vx, vy)->(X, Z) travel
        // direction implied by `facing` (was off by 180°, making the model walk backward).
        entity.group.rotation.y = Math.PI / 2 - (p.facing || 0);
        applyRoleLook(entity, p.gameRole, id === myId);
        const moved = Math.hypot(p.renderX - entity.lastX, p.renderY - entity.lastY);
        animateWalk(entity, dt, moved);
      } else if (entity.teamRing) {
        entity.teamRing.visible = myGameRole() === 'hider';
      }
      entity.lastX = p.renderX; entity.lastY = p.renderY;
    });
    [...entityObjects.keys()].forEach(id => { if (!players.has(id)) removeEntity(id); });
  }

  // ── Camera: third-person chase cam ───────────────────────────────────────
  // `camera3` is the smoothly-lerping camera used for rendering — cinematic, but a
  // few frames behind the player after any turn/stop. `aimCamera` always snaps
  // straight to the *current* true position/facing with zero smoothing, so
  // aim-dependent logic (camo raycasting, shooting) is never a frame behind and
  // can't momentarily lose a target while the visual camera is still gliding in.
  function computeDesiredCameraTransform() {
    const my = myPlayer();
    const gw = toUnits(world.w), gh = toUnits(world.h);
    if (!my || my.renderX == null) {
      return { pos: new THREE.Vector3(gw / 2, 14, gh / 2 + 16), look: new THREE.Vector3(gw / 2, 0, gh / 2) };
    }
    const px = toUnits(my.renderX), pz = toUnits(my.renderY);
    const facing = my.facing || 0;
    const dist = 5.2, height = 3.6;
    return {
      pos: new THREE.Vector3(px - Math.cos(facing) * dist, height, pz - Math.sin(facing) * dist),
      look: new THREE.Vector3(px, 1.3, pz),
    };
  }

  function updateCamera(dt) {
    const { pos, look } = computeDesiredCameraTransform();
    if (!camLookInit) { camera3.position.copy(pos); camLook.copy(look); camLookInit = true; }
    const lerp = Math.min(1, dt * 5);
    camera3.position.lerp(pos, lerp);
    camLook.lerp(look, lerp);
    camera3.lookAt(camLook);

    aimCamera.position.copy(pos);
    aimCamera.lookAt(look);
  }

  // ── Shot effects ─────────────────────────────────────────────────────────
  function spawnShotEffect(px, py, hit) {
    const x = toUnits(px), z = toUnits(py);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.05, 0.12, 24),
      new THREE.MeshBasicMaterial({ color: hit ? 0xfbbf24 : 0xef4444, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.05, z);
    scene.add(ring);
    shotEffectObjs.push({ mesh: ring, mat: ring.material, start: performance.now(), dur: 650 });

    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 2.2, 6),
      new THREE.MeshBasicMaterial({ color: hit ? 0xfbbf24 : 0xef4444, transparent: true, opacity: 0.75 }),
    );
    beam.position.set(x, 1.1, z);
    scene.add(beam);
    shotEffectObjs.push({ mesh: beam, mat: beam.material, start: performance.now(), dur: 320 });
  }
  function updateShotEffects(now) {
    for (let i = shotEffectObjs.length - 1; i >= 0; i--) {
      const e = shotEffectObjs[i];
      const t = (now - e.start) / e.dur;
      if (t >= 1) { scene.remove(e.mesh); shotEffectObjs.splice(i, 1); continue; }
      e.mat.opacity = (1 - t) * 0.9;
      e.mesh.scale.setScalar(1 + t * 3);
    }
  }

  // ── Camo targeting: raycast at what you're actually aiming/pointing at ──
  function updateCamoTargetDesktop() {
    const my = myPlayer();
    const promptEl = $('camo-prompt');
    const reticleEl = $('camo-reticle');
    if (!my || my.gameRole !== 'hider' || my.x == null) {
      nearestPropForCamo = null; promptEl.classList.add('hidden'); reticleEl.classList.add('hidden');
      return;
    }
    if (my.camo) {
      promptEl.textContent = 'Press C to drop your disguise';
      promptEl.classList.remove('hidden');
      reticleEl.classList.add('hidden');
      nearestPropForCamo = null;
      return;
    }
    raycaster.setFromCamera(mouseNDC, aimCamera);
    const hits = raycaster.intersectObjects(propMeshList.map(p => p.mesh), true);
    let found = null;
    for (const hit of hits) {
      const root = findPropRoot(hit.object);
      if (!root) continue;
      const pr = props.find(p => p.id === root.userData.propId);
      if (!pr) continue;
      const d2 = (pr.x - my.x) ** 2 + (pr.y - my.y) ** 2;
      if (d2 <= CAMO_RANGE * CAMO_RANGE) { found = pr; break; }
    }
    if (!found) {
      // A pixel-precise mesh hit is easy to miss between adjacent small props — fall back to
      // whichever real prop in range is closest to where your cursor's aim meets the ground,
      // so pointing "in the general direction" of cover still works.
      const groundHit = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(groundPlane, groundHit)) {
        const aimX = fromUnits(groundHit.x), aimY = fromUnits(groundHit.z);
        let bestD2 = Infinity;
        props.forEach(pr => {
          if ((pr.x - my.x) ** 2 + (pr.y - my.y) ** 2 > CAMO_RANGE * CAMO_RANGE) return;
          const distToAim2 = (pr.x - aimX) ** 2 + (pr.y - aimY) ** 2;
          if (distToAim2 < bestD2) { bestD2 = distToAim2; found = pr; }
        });
      }
    }
    nearestPropForCamo = found;
    if (found) {
      const label = (propTypes[found.type] && propTypes[found.type].label) || found.type;
      promptEl.textContent = `Press C to disguise as a ${label}`;
      promptEl.classList.remove('hidden');
      const wp = new THREE.Vector3(toUnits(found.x), propApproxHeight(found.type) * 0.5, toUnits(found.y));
      wp.project(camera3);
      const rect = canvas.getBoundingClientRect();
      reticleEl.style.left = ((wp.x * 0.5 + 0.5) * rect.width) + 'px';
      reticleEl.style.top = ((-wp.y * 0.5 + 0.5) * rect.height) + 'px';
      reticleEl.classList.remove('hidden');
    } else {
      promptEl.classList.add('hidden');
      reticleEl.classList.add('hidden');
    }
  }

  function updateCamoTargetMobile() {
    const my = myPlayer();
    const promptEl = $('camo-prompt');
    if (!my || my.gameRole !== 'hider' || my.x == null) { nearestPropForCamo = null; promptEl.classList.add('hidden'); return; }
    if (my.camo) { promptEl.textContent = 'Press Camo to drop your disguise'; promptEl.classList.remove('hidden'); nearestPropForCamo = null; return; }
    const facing = my.facing || 0;
    const fx = Math.cos(facing), fy = Math.sin(facing);
    let best = null, bestScore = -Infinity;
    props.forEach(pr => {
      const dx = pr.x - my.x, dy = pr.y - my.y;
      const dist = Math.hypot(dx, dy);
      if (dist > CAMO_RANGE || dist < 1) return;
      const dot = (dx / dist) * fx + (dy / dist) * fy;
      if (dot < 0.35) return; // must be roughly in front of you (~70° cone)
      const score = dot - (dist / CAMO_RANGE) * 0.3;
      if (score > bestScore) { bestScore = score; best = pr; }
    });
    nearestPropForCamo = best;
    if (best) {
      const label = (propTypes[best.type] && propTypes[best.type].label) || best.type;
      promptEl.textContent = `Press Camo to disguise as a ${label}`;
      promptEl.classList.remove('hidden');
    } else promptEl.classList.add('hidden');
  }

  function handleCamoToggle() {
    const my = myPlayer();
    if (!my || my.gameRole !== 'hider') return;
    if (phase !== 'hiding' && phase !== 'hunting') return;
    if (my.camo) {
      my.camo = null;
      send({ type: 'camoOff' });
      GameAudio.camoOff();
    } else if (nearestPropForCamo) {
      my.camo = { propId: nearestPropForCamo.id, type: nearestPropForCamo.type };
      send({ type: 'camoOn', propId: nearestPropForCamo.id });
      GameAudio.camoOn();
    } else {
      showToast('No cover nearby!', 1200);
      GameAudio.noCover();
    }
  }

  function updateGameHud() {
    const my = myPlayer() || {};
    const roleEl = $('hud-role');
    if (my.gameRole === 'seeker') { roleEl.textContent = '🔦 Seeker'; roleEl.className = 'hud-pill role-seeker'; }
    else { roleEl.textContent = '🌿 Hider'; roleEl.className = 'hud-pill role-hider'; }

    const shotsEl = $('hud-shots');
    if (my.gameRole === 'seeker') { shotsEl.classList.remove('hidden'); shotsEl.textContent = `🔫 x${my.shots}`; }
    else shotsEl.classList.add('hidden');

    $('hud-phase').textContent = phase === 'hiding' ? '🙈 Hiding' : '🔦 Hunting';

    const blind = phase === 'hiding' && my.gameRole === 'seeker';
    $('blindfold-overlay').classList.toggle('hidden', !blind);

    if (isTouchDevice) {
      $('mobile-controls').classList.remove('hidden');
      $('btn-camo-mobile').classList.toggle('hidden', my.gameRole !== 'hider');
    }
    syncSoundButtonLabel();
  }

  // ══════════════════════════════════════════════════════════════════
  //  Game loop
  // ══════════════════════════════════════════════════════════════════
  function startLoop() {
    if (rafId) return;
    lastFrameTime = performance.now();
    rafId = requestAnimationFrame(loop);
  }
  function stopLoop() { if (rafId) cancelAnimationFrame(rafId); rafId = null; }
  function loop(now) {
    const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
    lastFrameTime = now;
    update(dt, now);
    if (renderer && scene && camera3) renderer.render(scene, camera3);
    rafId = requestAnimationFrame(loop);
  }

  function update(dt, now) {
    const my = myPlayer();
    if (my && my.gameRole) {
      const canMove = !(phase === 'hiding' && my.gameRole === 'seeker');
      if (canMove && document.activeElement !== $('chat-input')) {
        let vx = 0, vy = 0;
        if (keys.has('w') || keys.has('arrowup')) vy -= 1;
        if (keys.has('s') || keys.has('arrowdown')) vy += 1;
        if (keys.has('a') || keys.has('arrowleft')) vx -= 1;
        if (keys.has('d') || keys.has('arrowright')) vx += 1;
        if (joyVec.x || joyVec.y) { vx += joyVec.x; vy += joyVec.y; }
        const len = Math.hypot(vx, vy);
        if (len > 0.05) {
          const mag = Math.min(len, 1);
          vx /= len; vy /= len;
          my.x = clampNum((my.x ?? world.w / 2) + vx * PLAYER_SPEED * mag * dt, 0, world.w);
          my.y = clampNum((my.y ?? world.h / 2) + vy * PLAYER_SPEED * mag * dt, 0, world.h);
          my.facing = Math.atan2(vy, vx);
          my.renderX = my.x; my.renderY = my.y;
          footstepTimer += dt;
          if (footstepTimer > 0.32) { GameAudio.footstep(); footstepTimer = 0; }
        } else {
          footstepTimer = 0.32;
        }
      }
      if (now - lastMoveSendAt > MOVE_SEND_INTERVAL && my.x != null) {
        const changed = !lastSentPos || Math.abs(lastSentPos.x - my.x) > 0.4 || Math.abs(lastSentPos.y - my.y) > 0.4;
        if (changed) {
          send({ type: 'move', x: my.x, y: my.y, facing: my.facing });
          lastSentPos = { x: my.x, y: my.y };
          lastMoveSendAt = now;
        }
      }
      if (isTouchDevice) updateCamoTargetMobile(); else updateCamoTargetDesktop();
    }

    players.forEach((p, id) => {
      if (me && id === me.id) return;
      if (p.x == null || p.camo === 'hidden') return;
      if (p.renderX == null) { p.renderX = p.x; p.renderY = p.y; }
      const f = Math.min(1, dt * 10);
      p.renderX += (p.x - p.renderX) * f;
      p.renderY += (p.y - p.renderY) * f;
    });

    updateTimers();
    if (sceneInited) {
      syncEntities(dt);
      updateCamera(dt);
      updateShotEffects(now);
    }
  }

  function updateTimers() {
    const now = Date.now();
    if (phase === 'hiding' && hideEndAt) {
      const remain = hideEndAt - now;
      $('hud-timer').textContent = fmtClock(remain);
      $('blindfold-timer').textContent = Math.max(0, Math.ceil(remain / 1000));
    } else if (phase === 'hunting' && huntEndAt) {
      $('hud-timer').textContent = fmtClock(huntEndAt - now);
    }
  }

  // ══════════════════════════════════════════════════════════════════
  //  Input: keyboard, mouse/raycast, joystick, camo/shoot
  // ══════════════════════════════════════════════════════════════════
  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (document.activeElement === $('chat-input')) return;
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { keys.add(k); e.preventDefault(); }
    if (k === 'c' && !e.repeat) handleCamoToggle();
  });
  window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));

  canvas.addEventListener('pointermove', e => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const rect = canvas.getBoundingClientRect();
    mouseNDC.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  });

  canvas.addEventListener('pointerdown', e => {
    const my = myPlayer();
    if (!my || my.gameRole !== 'seeker' || phase !== 'hunting' || my.shots <= 0 || !sceneInited) return;
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, aimCamera);
    const hit = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(groundPlane, hit)) {
      send({ type: 'shoot', x: fromUnits(hit.x), y: fromUnits(hit.z) });
    }
  });

  // ── Mobile joystick ───────────────────────────────────────────────────
  const joyZone = $('joystick-zone');
  const joyKnob = $('joystick-knob');
  let joyActive = false, joyPointerId = null, joyCenter = { x: 0, y: 0 };
  const JOY_RADIUS = 50;

  joyZone.addEventListener('pointerdown', e => {
    e.stopPropagation();
    joyActive = true;
    joyPointerId = e.pointerId;
    joyZone.setPointerCapture(e.pointerId);
    const rect = joyZone.getBoundingClientRect();
    joyCenter = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    updateJoystick(e.clientX, e.clientY);
  });
  joyZone.addEventListener('pointermove', e => {
    if (!joyActive || e.pointerId !== joyPointerId) return;
    e.stopPropagation();
    updateJoystick(e.clientX, e.clientY);
  });
  function endJoystick(e) {
    if (e && e.pointerId !== joyPointerId) return;
    joyActive = false; joyPointerId = null;
    joyVec = { x: 0, y: 0 };
    joyKnob.style.transform = 'translate(-50%, -50%)';
  }
  joyZone.addEventListener('pointerup', endJoystick);
  joyZone.addEventListener('pointercancel', endJoystick);

  function updateJoystick(cx, cy) {
    let dx = cx - joyCenter.x, dy = cy - joyCenter.y;
    const dist = Math.min(JOY_RADIUS, Math.hypot(dx, dy));
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * dist, ky = Math.sin(angle) * dist;
    joyKnob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
    joyVec = { x: kx / JOY_RADIUS, y: ky / JOY_RADIUS };
  }

  $('btn-camo-mobile').addEventListener('pointerdown', e => { e.stopPropagation(); handleCamoToggle(); });
})();
