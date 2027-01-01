// HUD overlay (ported from HUD.swift) plus the iPad touch controls.
import { palette, rgbCss } from './textures.js';
import { fmt } from './util.js';

const $ = (id) => document.getElementById(id);

export class HUD {
  constructor(touch) {
    this.touch = touch;
    this.toastUntil = 0; this.savedUntil = 0;
    this.graphW = 520; this.graphH = 110;
    this.gc = $('graph'); this.gctx = this.gc.getContext('2d');
    this.feed = [];
    for (let i = 0; i < 7; i++) {
      const d = document.createElement('div'); d.className = 'feedline'; d.style.opacity = String(1 - i * 0.12);
      $('feed').appendChild(d); this.feed.push(d);
    }
    this.cache = {};
    this.buildHelp();
    $('hint').textContent = touch
      ? 'tap the floor to aim & drop  ·  tap a ball to follow  ·  drag to orbit  ·  pinch to zoom'
      : 'SPACE drop  ·  click the floor to aim  ·  type a number  ·  ↑↓ seed  ·  R random  ·  H help';
    this.resize();
    this.setGraph('Drop a seed to begin', [], 1, 1);
  }

  set(id, text, color) {
    const k = id + '|' + text + '|' + (color || '');
    if (this.cache[id] === k) return;
    this.cache[id] = k;
    const el = $(id); el.textContent = text;
    if (color !== undefined) el.style.color = color;
  }

  buildHelp() {
    const body = $('helpbody');
    const p = [
      'Every ball carries a number. On its first real bounce it gives birth to the next',
      'number in its Collatz (hailstone) sequence: half of it if it is even, 3n+1 if odd.',
      'The chain keeps going until a ball numbered 1 lands and the chime rings.',
      'Nobody has proved that every seed gets there. So far, every seed ever tried has.',
      '',
      'Solid balls are even and striped balls are odd. The colour is the number\'s size band',
      '(1, 2–3, 4–7, 8–15, …), so a halving always steps down exactly one colour.',
      'Size grows with the number, and so does weight.',
    ];
    const keys = this.touch ? [
      ['DROP', 'drop the seed from the gantry', '×5', 'drop 5 in a row'],
      ['tap the floor', 'aim the gantry there and drop', 'tap a ball', 'follow it'],
      ['123', 'type a seed', '−1 +1', '±1 (hold to run)'],
      ['<span class="op">÷</span>2 ×2', 'halve / double the seed', 'RND', 'random seed'],
      ['SLOW', 'slow motion', 'AUTO', 'auto-rain seeds'],
      ['drag / pinch', 'orbit / zoom', 'CINE', 'cinematic orbit'],
      ['MUSIC', 'music on/off', 'VOL', 'volume'],
      ['HUD', 'hide the HUD', 'CLEAR', 'clear the pen'],
    ] : [
      ['SPACE / RETURN', 'drop the seed from the gantry', 'SHIFT+SPACE', 'drop 5 in a row'],
      ['click the floor', 'aim the gantry there and drop', 'click a ball', 'follow it'],
      ['0–9, ⌫', 'type a seed', '↑ ↓', '±1 (⇧ ±10)   ← →  ÷2 / ×2'],
      ['R', 'random seed', 'A', 'auto-rain seeds'],
      ['T', 'slow motion', 'C', 'clear the pen'],
      ['drag / scroll', 'orbit / zoom', 'V', 'cinematic orbit'],
      ['M', 'music on/off', '− =', 'volume'],
      ['TAB', 'hide the HUD', 'H', 'this card    F  let go of a ball'],
    ];
    let html = p.map(s => `<div class="hp">${s || '&nbsp;'}</div>`).join('');
    html += '<div class="hp">&nbsp;</div><table class="keys">';
    for (const k of keys) html += `<tr><td class="k">${k[0]}</td><td>${k[1]}</td><td class="k">${k[2]}</td><td>${k[3]}</td></tr>`;
    html += '</table><div class="legend">';
    for (let i = 0; i < 10; i++) {
      const lo = 1 << i, hi = (1 << (i + 1)) - 1;
      html += `<div class="lg"><div class="dot" style="background:${rgbCss(palette[i])}"></div><div>${i === 0 ? '1' : `${lo}–${hi}`}</div></div>`;
    }
    html += '</div>';
    if (this.touch) html += '<div class="hp tapclose">tap anywhere on this card to close it</div>';
    body.innerHTML = html;
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = this.graphW + 28, H = this.graphH + 44;
    this.gc.width = W * dpr; this.gc.height = H * dpr;
    this.gc.style.width = W + 'px'; this.gc.style.height = H + 'px';
    this.gdpr = dpr;
    document.body.classList.toggle('narrow', window.innerWidth < 1250);
    if (this.lastGraph) this.setGraph(...this.lastGraph);
  }

  update(st, now) {
    this.set('seed', st.typing ? st.seedText + '▏' : st.seedText, st.typing ? 'rgb(255,217,115)' : '#fff');
    this.set('seedInfo', st.seedInfo);
    this.set('s_balls', `BALLS  ${st.balls} / ${st.maxBalls}`);
    this.set('s_running', `CHAINS RUNNING  ${st.running}`);
    this.set('s_longest', st.longest);
    this.set('s_highest', st.highest);
    this.set('s_spawned', `BALLS BORN  ${fmt(st.spawned)}`);
    this.set('s_flags', st.flags.join('  ·  '));
    const tA = Math.max(0, Math.min(1, (this.toastUntil - now) / 0.6));
    $('toast').style.opacity = tA;
    $('saved').style.opacity = Math.max(0, Math.min(1, (this.savedUntil - now) / 0.5));
  }

  /** The hailstone plot of the watched chain (log scale), with the full length known up front. */
  setGraph(title, values, total, peak) {
    this.lastGraph = [title, values, total, peak];
    this.set('graphTitle', title);
    const c = this.gctx, d = this.gdpr, W = this.graphW, H = this.graphH;
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, W + 28, H + 44);
    if (!values.length) { this.set('graphNow', ''); return; }
    // origin: bottom-left of plot at (14, H + 30)
    const ox = 14, oy = H + 30;
    c.strokeStyle = 'rgba(255,255,255,0.2)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(ox, oy); c.lineTo(ox + W, oy); c.stroke();
    const top = Math.log2(Math.max(2, peak));
    c.strokeStyle = 'rgb(255,199,89)'; c.lineWidth = 2; c.lineJoin = 'round';
    c.beginPath();
    let lx = 0, ly = 0;
    values.forEach((v, i) => {
      const x = ox + W * i / Math.max(1, total - 1);
      const y = oy - H * (Math.log2(v) / top);
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      lx = x; ly = y;
    });
    c.stroke();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(lx, ly, 4, 0, Math.PI * 2); c.fill();
    this.set('graphNow', `${fmt(values[values.length - 1])}   step ${values.length - 1}/${total - 1}`);
  }

  pushFeed(text, color) {
    for (let i = this.feed.length - 1; i > 0; i--) {
      this.feed[i].textContent = this.feed[i - 1].textContent;
      this.feed[i].style.color = this.feed[i - 1].style.color;
    }
    this.feed[0].textContent = text; this.feed[0].style.color = color;
  }

  showToast(t, sub = '', color = '#fff', duration = 3, now = 0) {
    $('toastMain').textContent = t; $('toastMain').style.color = color;
    $('toastSub').textContent = sub;
    this.toastUntil = now + duration;
  }

  flashSaved(now) { this.savedUntil = now + 1.4; }
  toggleHelp() { this.setHelp(!this.helpVisible); }
  setHelp(on) { this.helpVisible = on; $('help').style.display = on ? 'block' : 'none'; }
  get visible() { return !document.body.classList.contains('hudhidden'); }
  set visible(v) { document.body.classList.toggle('hudhidden', !v); }
}
