// Mine a Mountain — the interface: money, depth, buttons, shop, backpack, collection, settings, toasts.
import * as THREE from 'three';
import { ITEMS, ITEM, RELICS, RELIC, PICKS, UPGRADES, upgCost, DYNAMITE_PRICE, RARITY, fmt } from './items.js';
import { mountainName, mountainCost, wipeSave } from './game.js';

const SVG = {
  shop: '<svg viewBox="0 0 24 24"><path d="M3 4h2l2.4 10.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 1.9-1.4L21 8H6.2"/><circle cx="10" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/></svg>',
  bag: '<svg viewBox="0 0 24 24"><path d="M6 8h12l1 12H5z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/><path d="M8 12h8"/></svg>',
  trophy: '<svg viewBox="0 0 24 24"><path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8M9 17h6"/></svg>',
  auto: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 0 1 14-5.3L20 9"/><path d="M20 4v5h-5"/><path d="M20 12a8 8 0 0 1-14 5.3L4 15"/><path d="M4 20v-5h5"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  home: '<svg viewBox="0 0 24 24"><path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  speed: '<svg viewBox="0 0 24 24"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>',
  power: '<svg viewBox="0 0 24 24"><path d="M7 11V7a2 2 0 0 1 4 0v4M11 10V5a2 2 0 0 1 4 0v6M15 10V7a2 2 0 0 1 4 0v6a7 7 0 0 1-7 7h-1a6 6 0 0 1-6-6v-2a2 2 0 0 1 4 0"/></svg>',
  reach: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8" stroke-dasharray="3 3"/></svg>',
  sense: '<svg viewBox="0 0 24 24"><path d="M12 3v3M5.6 5.6l2 2M3 12h3M18.4 5.6l-2 2M21 12h-3"/><path d="M8 15a4 4 0 0 1 8 0v4H8z"/></svg>',
  luck: '<svg viewBox="0 0 24 24"><path d="M12 12c-2-4-7-4-7 0s5 4 7 0zm0 0c4-2 4-7 0-7s-4 5 0 7zm0 0c2 4 7 4 7 0s-5-4-7 0zm0 0c-4 2-4 7 0 7s4-5 0-7z"/><path d="M12 12l3 9"/></svg>',
  haggle: '<svg viewBox="0 0 24 24"><path d="M12 3v18M16 7c0-2-2-3-4-3s-4 1-4 3 2 3 4 3.5 4 1.5 4 3.5-2 3-4 3-4-1-4-3"/></svg>',
  rubble: '<svg viewBox="0 0 24 24"><path d="M3 19l3-6 4 2 3-5 4 3 4-2v8z"/><circle cx="8" cy="7" r="1.5"/><circle cx="15" cy="5" r="1"/></svg>',
  blast: '<svg viewBox="0 0 24 24"><path d="M12 2l2 6 6-3-3 6 5 2-6 2 3 6-6-3-1 6-2-6-6 3 3-6-5-2 6-2-3-6 6 3z"/></svg>',
  mountain: '<svg viewBox="0 0 24 24"><path d="M2 20 9 8l4 6 3-4 6 10z"/><path d="M8 10l1.5 1.5L11 10"/></svg>',
  music: '<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>',
};

export class UI {
  constructor() {
    this.root = document.getElementById('ui');
    this.icons = {};
    this.open = null; this.tab = 'picks';
    this.root.innerHTML = `
      <div id="fxText"></div>
      <div id="hudL">
        <div class="money"><span class="coin"></span><b id="money">0</b></div>
        <div class="rate" id="rate"></div>
      </div>
      <div id="hudC"><div class="mname" id="mname"></div><div class="depth" id="depth"></div></div>
      <div id="side">
        <button class="sbtn" data-p="shop" title="Shop">${SVG.shop}<span>Shop</span></button>
        <button class="sbtn" data-p="bag" title="Backpack">${SVG.bag}<span>Backpack</span><i class="badge" id="bagN"></i></button>
        <button class="sbtn" data-p="coll" title="Collection">${SVG.trophy}<span>Collection</span></button>
        <button class="sbtn dyn" id="dynBtn" title="Dynamite"><img id="dynImg"><span>Dynamite</span><i class="badge" id="dynN"></i></button>
        <button class="sbtn on" id="autoBtn" title="Auto-dig">${SVG.auto}<span>Auto-dig</span></button>
        <button class="sbtn" id="viewBtn" title="Zoom out / in">${SVG.eye}<span>View</span></button>
        <button class="sbtn" data-p="set" title="Settings">${SVG.gear}<span>Settings</span></button>
      </div>
      <div id="feed"></div>
      <div id="banner"></div>
      <div id="toast"></div>
      <div id="hint"></div>
      <div id="placing">Click a rock face to plant the dynamite · <b>Esc</b> to cancel</div>
      <div id="panel"><div class="ph"><h2 id="ptitle"></h2><button class="x" id="pclose">${SVG.close}</button></div><div class="ptabs" id="ptabs"></div><div class="pbody" id="pbody"></div></div>
      <div id="away"></div>
      <div id="marker"></div><div id="youTag"><b>⛏</b><span></span></div>`;
    this.$ = id => document.getElementById(id);
    this.root.querySelectorAll('[data-p]').forEach(b => b.addEventListener('click', () => this.toggle(b.dataset.p)));
    this.$('pclose').addEventListener('click', () => this.toggle(null));
    this.$('autoBtn').addEventListener('click', () => this.onAuto && this.onAuto());
    this.$('dynBtn').addEventListener('click', () => this.onDyn && this.onDyn());
    this.$('viewBtn').addEventListener('click', () => this.onView && this.onView());
    this.feedEl = this.$('feed');
  }
  bind(game, audio) { this.g = game; this.a = audio; this.money(); this.dyn(); this.backpack(); this.auto(); this.$('mname').textContent = mountainName(game.S.level); }
  setIcons(ic) { this.icons = ic; this.$('dynImg').src = ic.dynamite; }
  img(id) { return this.icons[id] ? `<img src="${this.icons[id]}">` : ''; }

  // ---------------------------------------------------------------- hud
  money() { if (!this.g) return; this.$('money').textContent = '$' + fmt(this.g.S.money); if (this.open === 'shop') this.shopAfford(); }
  hud(info) {
    const r = this.g.rate();
    this.$('rate').textContent = r > 0.01 ? `+$${fmt(r * 60)}/min` : '';
    const d = info.depth;
    this.$('depth').innerHTML = d > 0.6 ? `<b>${d.toFixed(1)} m</b> into the rock · ${info.rock}` : `Altitude <b>${Math.max(0, info.alt).toFixed(0)} m</b> · ${info.time}`;
  }
  dyn() { const n = this.g?.S.dyn || 0; this.$('dynN').textContent = n; this.$('dynN').style.display = n ? '' : 'none'; this.$('dynBtn').classList.toggle('empty', !n); }
  auto() { this.$('autoBtn').classList.toggle('on', !!this.g?.S.auto); this.$('autoBtn').querySelector('span').textContent = this.g?.S.auto ? 'Auto: ON' : 'Auto: OFF'; }
  hint(t) { this.$('hint').innerHTML = t || ''; this.$('hint').style.opacity = t ? 1 : 0; }
  placing(on) { this.$('placing').classList.toggle('show', on); document.body.classList.toggle('placing', on); }
  toast(msg, cls = '') {
    const el = document.createElement('div'); el.className = 'tst ' + cls; el.textContent = msg;
    this.$('toast').appendChild(el);
    setTimeout(() => el.classList.add('out'), 2600); setTimeout(() => el.remove(), 3200);
  }
  feed(it, qty) {
    const el = document.createElement('div'); el.className = 'fd';
    el.innerHTML = `${this.img(it.id)}<span style="color:${RARITY[it.rarity].color}">+${qty} ${it.name}</span><em>$${fmt(this.g.priceOf(it.id) * qty)}</em>`;
    this.feedEl.prepend(el);
    while (this.feedEl.children.length > 6) this.feedEl.lastChild.remove();
    setTimeout(() => el.classList.add('out'), 6000); setTimeout(() => el.remove(), 6800);
  }
  banner(it, qty, relic = false) {
    const b = this.$('banner'), R = RARITY[it.rarity];
    b.innerHTML = `<div class="bn r-${it.rarity}"><div class="bi">${this.img(it.id)}</div><div><div class="bt" style="color:${R.color}">${relic ? 'RELIC FOUND' : R.name.toUpperCase() + ' FIND!'}</div><div class="bname">${qty > 1 ? qty + ' × ' : ''}${it.name}</div><div class="bdesc">${it.desc}</div><div class="bval">Worth $${fmt(this.g.priceOf(it.id) * qty)}</div></div></div>`;
    b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
    clearTimeout(this.bT); this.bT = setTimeout(() => b.classList.remove('show'), 4200);
  }
  marker(p, kind = '') { this.mark = { p: p.clone(), t: 0, kind }; }
  updateMarker(dt, camera) {
    const el = this.$('marker');
    if (!this.mark) { el.style.opacity = 0; return; }
    this.mark.t += dt;
    const v = this.mark.p.clone().project(camera);
    el.className = this.mark.kind;
    el.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%,-50%) scale(${1 + Math.max(0, 0.6 - this.mark.t) })`;
    el.style.opacity = v.z < 1 ? Math.max(0, 1 - this.mark.t / 1.6) : 0;
    if (this.mark.t > 1.6) this.mark = null;
  }
  youTag(p, camera, depth) {
    const el = this.$('youTag');
    if (!p) { el.style.display = 'none'; return; }
    const v = p.clone().project(camera);
    el.style.display = v.z < 1 ? '' : 'none';
    el.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) translate(-50%,-100%)`;
    el.querySelector('span').textContent = `Your miner · ${Math.max(0, depth).toFixed(0)} m inside`;
  }
  away(text) {
    const a = this.$('away');
    a.innerHTML = `<div class="awin"><h3>Welcome back!</h3><p>${text}</p><button class="btn gold" id="awOk">Collect</button></div>`;
    a.classList.add('show');
    this.$('awOk').onclick = () => { a.classList.remove('show'); this.a.sell(6); };
  }

  // ---------------------------------------------------------------- panels
  toggle(p) {
    this.a?.click();
    this.open = this.open === p ? null : p;
    this.$('panel').classList.toggle('show', !!this.open);
    this.root.querySelectorAll('[data-p]').forEach(b => b.classList.toggle('act', b.dataset.p === this.open));
    if (this.open === 'shop') this.shop();
    if (this.open === 'bag') this.backpack();
    if (this.open === 'coll') this.collection();
    if (this.open === 'set') this.settings();
  }
  setPanel(title, tabs, body) {
    this.$('ptitle').textContent = title;
    this.$('ptabs').innerHTML = tabs || '';
    this.$('pbody').innerHTML = body;
    this.$('ptabs').querySelectorAll('[data-t]').forEach(b => b.onclick = () => { this.a.click(); this.tab = b.dataset.t; this.shop(); });
  }
  shop() {
    if (this.open !== 'shop') return;
    const g = this.g, S = g.S;
    const tabs = [['picks', 'Pickaxes'], ['upg', 'Upgrades'], ['sup', 'Dynamite'], ['mtn', 'Mountains']].map(([k, n]) => `<button data-t="${k}" class="${this.tab === k ? 'on' : ''}">${n}</button>`).join('');
    let body = '';
    if (this.tab === 'picks') {
      body = PICKS.map(p => {
        const own = S.owned.includes(p.id), eq = S.pick === p.id;
        return `<div class="card ${eq ? 'eq' : ''}"><div class="ci">${this.img('pick_' + p.id)}</div><div class="cb"><div class="cn">${p.name}</div><div class="cd">${p.desc}</div>
          <div class="stats"><span>Power <b>${p.power}</b></span><span>Speed <b>${p.speed.toFixed(2)}×</b></span><span>Width <b>${(p.radius * 2).toFixed(1)} m</b></span></div></div>
          <button class="btn ${own ? (eq ? 'ghost' : '') : 'gold'}" data-cost="${own ? 0 : p.price}" data-pick="${p.id}">${eq ? 'Equipped' : own ? 'Equip' : '$' + fmt(p.price)}</button></div>`;
      }).join('');
    } else if (this.tab === 'upg') {
      body = UPGRADES.map(u => {
        const lv = g.lv(u.id), max = lv >= u.max, c = upgCost(u, lv);
        return `<div class="card"><div class="ci ico">${SVG[u.icon]}</div><div class="cb"><div class="cn">${u.name} <small>Lv ${lv}/${u.max}</small></div><div class="cd">Now: ${lv ? u.desc(lv) : '—'}${max ? '' : ` → <b>${u.desc(lv + 1)}</b>`}</div>
          <div class="pips">${'<i class="on"></i>'.repeat(lv)}${'<i></i>'.repeat(u.max - lv)}</div></div>
          <button class="btn gold" ${max ? 'disabled' : ''} data-cost="${max ? 0 : c}" data-upg="${u.id}">${max ? 'MAX' : '$' + fmt(c)}</button></div>`;
      }).join('');
    } else if (this.tab === 'sup') {
      const pr = DYNAMITE_PRICE * (1 + S.level);
      body = `<div class="card big"><div class="ci">${this.img('dynamite')}</div><div class="cb"><div class="cn">Dynamite <small>you have ${S.dyn}</small></div><div class="cd">Plant it, light it, run. Blasts a ${(g.blastR * 2).toFixed(1)} m hole and everything inside it is yours. Upgrade "Bigger Blasts" for more.</div></div>
          <div class="col"><button class="btn gold" data-cost="${pr}" data-dyn="1">1 · $${fmt(pr)}</button><button class="btn gold" data-cost="${pr * 5}" data-dyn="5">5 · $${fmt(pr * 5)}</button><button class="btn gold" data-cost="${pr * 20}" data-dyn="20">20 · $${fmt(pr * 20)}</button></div></div>`;
    } else if (this.tab === 'mtn') {
      const c = mountainCost(S.level);
      body = `<div class="card big"><div class="ci ico">${SVG.mountain}</div><div class="cb"><div class="cn">Stake a new claim: ${mountainName(S.level + 1)}</div><div class="cd">Move to a fresh, untouched mountain. Everything you find there sells for <b>+50%</b> more (stacking). You keep your money left over, tools, upgrades and collection — the old mountain stays behind. +3 dynamite as a welcome gift.</div>
        <div class="stats"><span>Current: <b>${mountainName(S.level)}</b></span><span>Value bonus now <b>+${S.level * 50}%</b></span></div></div>
        <button class="btn gold" data-cost="${c}" id="newMtn">$${fmt(c)}</button></div>
        <div class="statsbox"><h4>This claim so far</h4><div>Digs <b>${fmt(S.stats.digs)}</b></div><div>Finds <b>${fmt(S.stats.finds)}</b></div><div>Deepest <b>${S.stats.deepest.toFixed(1)} m</b></div><div>Blasts <b>${S.stats.blasts}</b></div><div>Total earned <b>$${fmt(S.stats.earned)}</b></div></div>`;
    }
    this.setPanel('Assay & Trade — Shop', tabs, body);
    const B = this.$('pbody');
    B.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => g.buyPick(b.dataset.pick));
    B.querySelectorAll('[data-upg]').forEach(b => b.onclick = () => g.buyUpgrade(b.dataset.upg));
    B.querySelectorAll('[data-dyn]').forEach(b => b.onclick = () => g.buyDynamite(+b.dataset.dyn));
    const nm = this.$('newMtn'); if (nm) nm.onclick = () => { if (confirm(`Leave ${mountainName(S.level)} for ${mountainName(S.level + 1)}? This costs $${fmt(mountainCost(S.level))}.`)) g.newMountain(); };
    this.shopAfford();
  }
  shopAfford() { this.$('pbody').querySelectorAll('[data-cost]').forEach(b => b.classList.toggle('poor', +b.dataset.cost > this.g.S.money)); }
  backpack() {
    const S = this.g?.S; if (!S) return;
    const n = Object.values(S.items).reduce((a, b) => a + b, 0);
    this.$('bagN').textContent = n; this.$('bagN').style.display = n ? '' : 'none';
    if (this.open !== 'bag') return;
    const ids = Object.keys(S.items).sort((a, b) => this.g.priceOf(b) - this.g.priceOf(a));
    let total = 0; for (const id of ids) total += this.g.priceOf(id) * S.items[id];
    const body = `<div class="bagtop"><div>Backpack value <b>$${fmt(total)}</b></div><button class="btn gold" id="sellAll" ${ids.length ? '' : 'disabled'}>Sell all</button></div>
      <label class="chk"><input type="checkbox" id="autoSell" ${S.autoSell ? 'checked' : ''}> Auto-sell common finds (coal, copper, iron)</label>
      ${ids.length ? '' : '<p class="empty">Nothing yet. Your miner fills this as he digs — rarer things hide deeper in the mountain.</p>'}
      <div class="grid">${ids.map(id => {
        const it = ITEM[id] || RELIC[id], R = RARITY[it.rarity];
        return `<div class="slot r-${it.rarity}"><div class="si">${this.img(id)}<i>${S.items[id]}</i></div><div class="sn" style="color:${R.color}">${it.name}</div><div class="sv">$${fmt(this.g.priceOf(id))} each</div>
          <div class="sb"><button class="btn sm" data-s1="${id}">Sell 1</button><button class="btn sm gold" data-sa="${id}">All</button><button class="btn sm keep" data-k="${id}" title="Keep one for your collection (+sell bonus)">★ Keep</button></div></div>`;
      }).join('')}</div>`;
    this.setPanel('Backpack', '', body);
    const B = this.$('pbody');
    B.querySelectorAll('[data-s1]').forEach(b => b.onclick = () => this.g.sell(b.dataset.s1, 1));
    B.querySelectorAll('[data-sa]').forEach(b => b.onclick = () => this.g.sell(b.dataset.sa, 1e9));
    B.querySelectorAll('[data-k]').forEach(b => b.onclick = () => this.g.keep(b.dataset.k));
    this.$('sellAll').onclick = () => this.g.sellAll();
    this.$('autoSell').onchange = e => { S.autoSell = e.target.checked; };
  }
  collection() {
    if (this.open !== 'coll') return;
    const S = this.g.S;
    const all = [...ITEMS, ...RELICS];
    const have = all.filter(i => S.coll[i.id]).length;
    const body = `<div class="bagtop"><div>Collected <b>${have} / ${all.length}</b></div><div>Sell bonus <b>+${Math.round(this.g.collectionBonus() * 100)}%</b></div></div>
      <p class="sub">Keep one of each find (★ in the backpack) to fill your shelf. Every piece raises the price of everything you sell.</p>
      <div class="grid shelf">${all.map(it => {
        const n = S.coll[it.id] || 0, seen = S.seen[it.id], R = RARITY[it.rarity];
        return `<div class="slot ${n ? 'r-' + it.rarity : 'locked'}"><div class="si">${seen || n ? this.img(it.id) : '<b>?</b>'}${n ? `<i>${n}</i>` : ''}</div><div class="sn" style="color:${n ? R.color : '#776d60'}">${seen || n ? it.name : '???'}</div><div class="sv">${R.name}</div></div>`;
      }).join('')}</div>`;
    this.setPanel('Collection', '', body);
  }
  settings() {
    const a = this.a, S = this.g.S;
    const sl = (k, n) => `<label class="sl"><span>${n}</span><input type="range" min="0" max="1" step="0.01" value="${a.vol[k]}" data-v="${k}"></label>`;
    const body = `${sl('master', 'Master volume')}${sl('music', 'Music')}${sl('sfx', 'Sound effects')}
      <div class="keys"><h4>Controls</h4>
        <div><b>Click</b> the mountain — dig there</div><div><b>Click</b> a glint or relic — go get it</div><div><b>Drag</b> — look around · <b>Scroll</b> — zoom</div>
        <div><b>W A S D</b> or <b>arrow keys</b> — walk (digs through rock in the way) · <b>Shift</b> — run · <b>Space</b> — swing the pick</div><div>He goes back to digging on his own a few seconds after you let go (if Auto-dig is on)</div></div>
      <div class="danger"><button class="btn gold" id="stuck">Stuck? Climb out to the surface</button> <button class="btn" id="wipe">Start over (erase save)</button></div>`;
    this.setPanel('Settings', '', body);
    this.$('pbody').querySelectorAll('[data-v]').forEach(r => r.oninput = () => { a.vol[r.dataset.v] = +r.value; a.saveVol(); });
    this.$('stuck').onclick = () => { this.g.climbOut(); this.toggle(null); };
    this.$('wipe').onclick = () => { if (confirm('Erase all progress and start over on a new mountain?')) { this.g.nosave = true; wipeSave(); location.reload(); } };
  }
}
