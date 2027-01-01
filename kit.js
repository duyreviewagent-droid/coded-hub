// Every game shares one website address, so each one gets its own drawer for saves (in the apps each game has its own address).
(function () {
  const id = window.__HUB && window.__HUB.id; if (!id || window.__hubStore) return; window.__hubStore = true;
  const P = 'hub:' + id + ':';
  for (const name of ['localStorage', 'sessionStorage']) {
    let real; try { real = window[name]; } catch (e) { continue; } if (!real) continue;
    const keys = () => { const o = []; for (let i = 0; i < real.length; i++) { const k = real.key(i); if (k.startsWith(P)) o.push(k.slice(P.length)); } return o; };
    const api = {
      getItem: k => real.getItem(P + k), setItem: (k, v) => real.setItem(P + k, v), removeItem: k => real.removeItem(P + k),
      clear: () => keys().forEach(k => real.removeItem(P + k)), key: i => { const k = keys()[i]; return k === undefined ? null : k; }
    };
    const box = new Proxy({}, {
      get: (t, k) => typeof k !== 'string' ? undefined : k === 'length' ? keys().length : Object.hasOwn(api, k) ? api[k] : (api.getItem(k) ?? undefined),
      set: (t, k, v) => { api.setItem(k, v); return true; }, deleteProperty: (t, k) => { api.removeItem(k); return true; },
      has: (t, k) => k in api || real.getItem(P + String(k)) !== null, ownKeys: () => keys(),
      getOwnPropertyDescriptor: (t, k) => { const v = typeof k === 'string' ? real.getItem(P + k) : null; return v === null ? undefined : { value: v, writable: true, enumerable: true, configurable: true }; }
    });
    try { Object.defineProperty(window, name, { configurable: true, get: () => box }); } catch (e) { }
  }
  try { const F = IDBFactory.prototype; for (const m of ['open', 'deleteDatabase']) { const f = F[m]; F[m] = function (n, ...a) { return f.call(this, P + n, ...a); }; } } catch (e) { }
})();
// iPad Safari has no mouse capture: games that ask for it must not crash
if (!Element.prototype.requestPointerLock) Element.prototype.requestPointerLock = function () { };
// Injected into every game page by the Game Hub app: a Home button, and on iPad an on-screen pad for keyboard games.
(function () {
  if (window.__hubKit) return; window.__hubKit = true;
  const H = window.__HUB || { apps: [] };
  // games can reach sites that block other pages (myinstants, Audius…) through the app: fetch(__hubProxy('https://…'))
  // ---- Sound: play even with the iPad's silent switch on, and wake every game's audio on the first tap/key ----
  // On iPad, 'ambient' mixes with a video or music playing in another app instead of stopping it; once the app reports
  // that nothing else is playing we switch to 'playback' so sound still works with the silent switch on.
  const IOS = H.platform === 'ios';
  let micOn = false;
  const setSession = t => { try { if (navigator.audioSession && !micOn) navigator.audioSession.type = t; } catch (e) { } };
  // iPad: a game starts in 'ambient', which mixes with another app's video instead of stopping it. While in 'ambient', the
  // app can tell for sure whether another app is playing (iOS's "secondary audio should be silenced" hint; our own ambient
  // sound never sets it). Nothing else playing: switch to 'playback' so games are heard with the silent switch on.
  // If a video then starts, iOS interrupts the game's 'playback' sound: we drop back to 'ambient', muted, until it stops.
  let mode = IOS ? 'ambient' : 'playback';
  setSession(mode);
  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = c => { try { if (c && c.audio && navigator.audioSession) { navigator.audioSession.type = 'play-and-record'; micOn = true; } } catch (e) { } return gum(c); };
  }
  const ctxs = new Set();
  const DUCK = 0; // game goes silent while another app (a video, music) plays sound; the video is never touched
  let duck = 1, other = null;
  const media = new Set(), seen = new WeakSet(), want = new WeakMap(), vd = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume');
  const applyVol = el => { try { if (!seen.has(el)) { seen.add(el); media.add(new WeakRef(el)); } vd.set.call(el, Math.min(1, (want.has(el) ? want.get(el) : 1) * duck)); } catch (e) { } };
  if (vd && vd.set) {
    Object.defineProperty(HTMLMediaElement.prototype, 'volume', { configurable: true, enumerable: vd.enumerable, get() { return want.has(this) ? want.get(this) : vd.get.call(this); }, set(v) { want.set(this, +v); applyVol(this); } });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { applyVol(this); return play.apply(this, arguments); };
    addEventListener('play', e => { if (e.target instanceof HTMLMediaElement) applyVol(e.target); }, true);
  }
  // called by the Game Hub app about once a second: is another app (a video, music) playing sound right now?
  window.__hubDuck = on => {
    on = !!on;
    if (IOS) {
      if (mode === 'playback') return;               // in 'playback' the hint also fires from our own sound: not trusted
      if (!on) { mode = 'playback'; setSession('playback'); }
    }
    setDuck(on);
  };
  const setDuck = on => {
    if (on === other) return; other = on; duck = on ? DUCK : 1;
    if (location.search.includes('hubdebug')) console.log('HUBDUCK ' + on + ' mode=' + mode + ' contexts=' + ctxs.size);
    for (const m of ctxs) if (m.g) try {
      const gn = m.g.gain, t = m.c.currentTime; gn.cancelScheduledValues(0);
      if (m.c.state === 'running') { gn.setValueAtTime(gn.value, t); gn.linearRampToValueAtTime(duck, t + 0.3); } else { gn.value = duck; gn.setValueAtTime(duck, t); }
    } catch (e) { m.g.gain.value = duck; }
    for (const r of media) { const el = r.deref(); if (el) applyVol(el); else media.delete(r); }
  };
  for (const N of ['AudioContext', 'webkitAudioContext']) {
    const C = window[N]; if (!C || C.__hub) continue;
    const W = class extends C {
      constructor(...a) {
        super(...a); const me = { c: this, ran: this.state === 'running', was: this.state }; ctxs.add(me);
        this.addEventListener && this.addEventListener('statechange', () => {
          const s = this.state;
          if (s === 'running') me.ran = true;
          // iPad: sound stopped without the game asking = another app (a video) took over the speakers
          else if (IOS && me.was === 'running' && s !== 'closed' && !this.__hubSelf) interrupted();
          me.was = s;
        });
        // every game's sound goes through one hub volume knob, so it can be turned down while a video plays elsewhere
        try { const real = super.destination, g = super.createGain(); g.gain.value = duck; g.connect(real); for (const k of ['maxChannelCount', 'numberOfOutputs']) Object.defineProperty(g, k, { get: () => real[k] }); me.g = g; this.__hubOut = g; } catch (e) { }
      }
      get destination() { return this.__hubOut || super.destination; }
      suspend() { this.__hubSelf = true; return super.suspend(); }
      resume() { this.__hubSelf = false; return super.resume(); }
    };
    W.__hub = true; window[N] = W;
  }
  // Many games build their reverb at a fixed 44.1 or 48 kHz; iPads run at 48 kHz and Macs often at 44.1, and a mismatched
  // reverb throws and kills the game's whole sound setup. Resample it to the device's rate instead.
  try {
    const CN = window.ConvolverNode, d = CN && Object.getOwnPropertyDescriptor(CN.prototype, 'buffer');
    if (d && d.set && !CN.__hub) {
      CN.__hub = true;
      Object.defineProperty(CN.prototype, 'buffer', {
        configurable: true, enumerable: d.enumerable, get: d.get, set(b) {
          const sr = this.context && this.context.sampleRate;
          if (b && sr && b.sampleRate !== sr) {
            const k = b.sampleRate / sr, n = Math.max(1, Math.floor(b.length / k)), o = this.context.createBuffer(b.numberOfChannels, n, sr);
            for (let c = 0; c < b.numberOfChannels; c++) { const s = b.getChannelData(c), t = o.getChannelData(c); for (let i = 0; i < n; i++) { const x = i * k, j = x | 0, f = x - j; t[i] = (s[j] || 0) * (1 - f) + (s[j + 1] || 0) * f; } }
            b = o;
          }
          d.set.call(this, b);
        }
      });
    }
  } catch (e) { }
  // the game's sound was cut off by another app: mix in quietly ('ambient', muted) until the app reports the other sound stopped
  const interrupted = () => {
    mode = 'ambient'; setSession('ambient'); setDuck(true);
    setTimeout(() => { for (const m of ctxs) if (m.c.state !== 'running' && m.c.state !== 'closed' && !m.c.__hubSelf) m.c.resume().catch(() => { }); }, 300);
  };
  window.__hubAudioInfo = () => JSON.stringify({ mode, session: navigator.audioSession ? navigator.audioSession.type + '/' + navigator.audioSession.state : 'none', other, duck, ctxs: [...ctxs].map(m => m.c.state + '@' + m.c.sampleRate + ' g=' + (m.g ? m.g.gain.value.toFixed(2) : '-')), page: location.host });
  let silent = null;
  const wake = () => {
    if (!micOn) setSession(mode);
    for (const m of ctxs) {
      const s = m.c.state;
      // only nudge contexts that never got going, or that iOS interrupted; a game that paused its own audio is left alone
      if (s === 'closed' || s === 'running') continue;
      if (!m.ran || s === 'interrupted') m.c.resume().catch(() => { });
      if (!m.ran) try { const b = m.c.createBuffer(1, 1, 22050), src = m.c.createBufferSource(); src.buffer = b; src.connect(m.c.destination); src.start(0); } catch (e) { }
    }
    if (!silent) try { silent = new Audio('data:audio/wav;base64,UklGRqQAAABXQVZFZm10IBAAAAABAAEAIlYAAESsAAACABAAZGF0YYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=='); silent.play().catch(() => { }); } catch (e) { }
  };
  for (const t of ['touchstart', 'touchend', 'pointerdown', 'mousedown', 'click', 'keydown']) addEventListener(t, wake, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) for (const m of ctxs) if (m.c.state === 'interrupted') m.c.resume().catch(() => { }); });
  if (window.top !== window) return;
  const host = H.id;
  if (location.search.includes('hubdebug')) setTimeout(() => console.log('HUBDEBUG secure=' + window.isSecureContext + ' media=' + !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)), 1500);
  if (host === 'hub') return;
  const app = H.apps.find(a => a.id === host) || H.apps.find(a => a.url && location.href.startsWith(a.url));
  const touch = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && /iPad|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document);
  const ready = f => document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', f) : f();
  const KEY = { Space: ' ', Enter: 'Enter', Escape: 'Escape', ShiftLeft: 'Shift', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight' };
  const keyOf = c => KEY[c] || (c.startsWith('Key') ? c.slice(3).toLowerCase() : c.startsWith('Digit') ? c.slice(5) : c);
  const KC = { Space: 32, Enter: 13, Escape: 27, ShiftLeft: 16, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
  const down = new Set();
  const send = (type, code) => {
    const kc = KC[code] || (code.startsWith('Key') ? code.charCodeAt(3) : 0);
    const ev = new KeyboardEvent(type, { code, key: keyOf(code), keyCode: kc, which: kc, bubbles: true, cancelable: true, shiftKey: code === 'ShiftLeft' && type === 'keydown' });
    (document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body || document).dispatchEvent(ev);
  };
  const press = c => { if (!down.has(c)) { down.add(c); send('keydown', c); } };
  const release = c => { if (down.has(c)) { down.delete(c); send('keyup', c); } };
  ready(() => {
    const css = document.createElement('style');
    css.textContent = `#hubHome{position:fixed;z-index:2147483646;top:calc(6px + env(safe-area-inset-top));left:calc(8px + env(safe-area-inset-left));width:38px;height:30px;border-radius:15px;border:1px solid rgba(255,255,255,.3);background:rgba(0,0,0,.3);color:#fff;font:17px/28px system-ui;text-align:center;-webkit-user-select:none;user-select:none;cursor:pointer;opacity:.7;transition:opacity .6s}
    #hubHome.rest{opacity:.22}
    .hubPad.away{visibility:hidden!important;pointer-events:none!important}
    .hubPad{opacity:.55;transition:opacity .2s} .hubPad:active,.hubPad.touched{opacity:.95}
    .hubPad{position:fixed;z-index:2147483645;-webkit-user-select:none;user-select:none;touch-action:none}
    .hubStick{width:136px;height:136px;border-radius:50%;background:rgba(255,255,255,.08);border:2px solid rgba(255,255,255,.28)}
    .hubKnob{position:absolute;left:50%;top:50%;width:64px;height:64px;margin:-32px 0 0 -32px;border-radius:50%;background:rgba(255,255,255,.32);border:2px solid rgba(255,255,255,.55);pointer-events:none}
    .hubBtns{display:flex;flex-wrap:wrap-reverse;gap:12px;justify-content:flex-end;max-width:330px}
    .hubBtn{min-width:62px;height:62px;padding:0 10px;border-radius:31px;display:flex;align-items:center;justify-content:center;font:700 14px system-ui;color:#fff;background:rgba(255,255,255,.14);border:2px solid rgba(255,255,255,.4);text-shadow:0 1px 3px #000}
    .hubBtn.big{min-width:104px;height:104px;border-radius:52px;font-size:19px}
    .hubBtn.on{background:rgba(255,255,255,.42)}
    body.hubKeys .hubPad{display:none!important} body:focus{outline:none}`;
    document.head.appendChild(css);
    const home = document.createElement('div'); home.id = 'hubHome'; home.textContent = '⌂';
    home.addEventListener('click', e => { e.stopPropagation(); location.href = H.home; });
    home.addEventListener('touchend', e => { e.preventDefault(); e.stopPropagation(); location.href = H.home; });
    document.body.appendChild(home);
    // Nothing of ours may sit on top of the game's own buttons or text: the ⌂ button picks a free corner and fades
    // when not in use, and the touch pad hides while it would cover something the game shows you to tap.
    const ours = new Set([home]);
    const tappable = e => {
      for (let i = 0; e && i < 5; i++, e = e.parentElement) {
        if (e === document.body || e === document.documentElement || e.tagName === 'CANVAS') return false;
        const rr = e.getBoundingClientRect(); if (rr.width * rr.height > innerWidth * innerHeight * 0.4) return false; // a full-screen layer, not a control
        if (/^(BUTTON|A|INPUT|SELECT|TEXTAREA|LABEL|VIDEO)$/.test(e.tagName) || e.getAttribute('role') === 'button' || e.hasAttribute('onclick')) return true;
        const cs = getComputedStyle(e); if (cs.cursor === 'pointer') return true;
      }
      return false;
    };
    const textAt = e => e && e !== document.body && e.tagName !== 'CANVAS' && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1);
    const hitAt = (x, y, strict) => {
      for (const e of document.elementsFromPoint(x, y)) {
        if ([...ours].some(o => o.contains(e))) continue;
        return tappable(e) || (strict && textAt(e));
      }
      return false;
    };
    const covers = (el, strict) => {
      const r = el.getBoundingClientRect(); if (!r.width) return false;
      const pts = [[.5, .5], [.15, .15], [.85, .15], [.15, .85], [.85, .85]];
      return pts.some(([fx, fy]) => hitAt(r.left + r.width * fx, r.top + r.height * fy, strict));
    };
    const SPOTS = [['left', 'top'], ['right', 'top'], ['left', 'bottom'], ['right', 'bottom']];
    let spot = 0;
    const placeHome = () => {
      for (let i = 0; i < SPOTS.length; i++) {
        const [h, v] = SPOTS[(spot + i) % SPOTS.length];
        home.style.left = home.style.right = home.style.top = home.style.bottom = '';
        home.style[h] = `calc(8px + env(safe-area-inset-${h}))`; home.style[v] = `calc(6px + env(safe-area-inset-${v}))`;
        if (!covers(home, true)) { spot = (spot + i) % SPOTS.length; return; }
      }
    };
    let restT; const wakeHome = () => { home.classList.remove('rest'); clearTimeout(restT); restT = setTimeout(() => home.classList.add('rest'), 3500); };
    wakeHome(); addEventListener('touchstart', wakeHome, { capture: true, passive: true }); addEventListener('mousemove', wakeHome, { passive: true });
    const pads = [];
    const tidy = () => {
      try {
        placeHome();
        // the pad steps aside whenever any part of it would cover one of the game's own buttons (its own touch
        // controls, a menu, a BUY button...) and comes back once that's gone
        if (pads.length) { const block = pads.some(p => covers(p, false)); for (const p of pads) p.classList.toggle('away', block); }
      } catch (e) { }
    };
    setTimeout(tidy, 300); setInterval(tidy, 900); addEventListener('resize', tidy);
    // a real keyboard (Mac, or an iPad keyboard): hide the touch pad while it's in use; touching the screen brings it back.
    // ` (backquote) goes back to the menu from any game.
    addEventListener('keydown', e => {
      if (!e.isTrusted) return;
      const t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      if (e.code === 'Backquote' && !typing && !e.metaKey && !e.ctrlKey) { e.preventDefault(); e.stopImmediatePropagation(); location.href = H.home; return; }
      if (!/^(Meta|Control|Alt)/.test(e.code)) document.body.classList.add('hubKeys');
    }, true);
    addEventListener('touchstart', e => { if (e.isTrusted) document.body.classList.remove('hubKeys'); }, { capture: true, passive: true });
    // make sure key presses reach the page right away (iPad keyboards send nothing until something has focus)
    if (!document.activeElement || document.activeElement === document.body) { if (!document.body.hasAttribute('tabindex')) document.body.setAttribute('tabindex', '-1'); try { document.body.focus({ preventScroll: true }); } catch (e) { } }
    if (!touch || !app || !app.pad) return;
    const P = app.pad;
    const stick = (side, map) => {
      const el = document.createElement('div'); el.className = 'hubPad hubStick';
      el.style.cssText = `bottom:calc(36px + env(safe-area-inset-bottom));${side}:calc(36px + env(safe-area-inset-${side}))`;
      const k = document.createElement('div'); k.className = 'hubKnob'; el.appendChild(k); document.body.appendChild(el); pads.push(el); ours.add(el);
      const codes = map === 'arrows' ? ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] : ['KeyW', 'KeyS', 'KeyA', 'KeyD'];
      let id = null;
      const set = t => {
        const b = el.getBoundingClientRect(), R = b.width / 2; let dx = t.clientX - b.left - R, dy = t.clientY - b.top - R; const L = Math.hypot(dx, dy); if (L > R) { dx *= R / L; dy *= R / L; }
        k.style.transform = `translate(${dx}px,${dy}px)`; const th = R * 0.35;
        (dy < -th ? press : release)(codes[0]); (dy > th ? press : release)(codes[1]); (dx < -th ? press : release)(codes[2]); (dx > th ? press : release)(codes[3]);
      };
      const end = () => { id = null; k.style.transform = ''; codes.forEach(release); };
      el.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); const t = e.changedTouches[0]; id = t.identifier; set(t); }, { passive: false });
      el.addEventListener('touchmove', e => { e.preventDefault(); e.stopPropagation(); for (const t of e.changedTouches) if (t.identifier === id) set(t); }, { passive: false });
      el.addEventListener('touchend', e => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === id) end(); }, { passive: false });
      el.addEventListener('touchcancel', end);
    };
    if (P.left) stick('left', P.left);
    if (P.right) stick('right', P.right);
    if (P.buttons) {
      const box = document.createElement('div'); box.className = 'hubPad hubBtns';
      box.style.cssText = P.right ? `right:calc(210px + env(safe-area-inset-right));bottom:calc(30px + env(safe-area-inset-bottom))` : `right:calc(30px + env(safe-area-inset-right));bottom:calc(30px + env(safe-area-inset-bottom))`;
      for (const [code, label, mode] of P.buttons) {
        const b = document.createElement('div'); b.className = 'hubBtn' + (mode === 'big' ? ' big' : ''); b.textContent = label;
        b.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); b.classList.add('on'); press(code); if (mode !== 'hold') setTimeout(() => { release(code); }, 80); }, { passive: false });
        const up = e => { e.preventDefault(); b.classList.remove('on'); if (mode === 'hold') release(code); };
        b.addEventListener('touchend', up, { passive: false }); b.addEventListener('touchcancel', up);
        box.appendChild(b);
      }
      document.body.appendChild(box); pads.push(box); ours.add(box);
    }
    tidy();
  });
})();
