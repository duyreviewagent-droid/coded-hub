// HUD + menus drawn with HTML on top of the 3D view (port of HUD.swift; same layout and fonts)
import { L10n, T, TF } from './l10n.js';
import { image } from './textures.js';
import { clamp01, smoothstep } from './util.js';

const el = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); return e; };

function vignetteURL() {
  const s = 256;
  const c = image(s, s, (x, y) => {
    const dx = (x / s - 0.5) * 2, dy = (y / s - 0.5) * 2;
    const r = Math.sqrt(dx * dx + dy * dy) / 1.4142;
    return [0, 0, 0, Math.pow(smoothstep(0.35, 1.0, r), 1.4)];
  }, true);
  return c.toDataURL();
}

class Bar {
  constructor(parent, title, width, color) {
    this.node = el('div', 'bar', parent);
    this.node.style.width = width + 'px';
    this.label = el('div', 'barlabel', this.node); this.label.textContent = title;
    this.bg = el('div', 'barbg', this.node);
    this.fill = el('div', 'barfill', this.bg); this.fill.style.background = color;
    this._v = -1; this._c = ''; this._t = '';
  }
  set(v, color, text) {
    v = clamp01(v);
    if (Math.abs(v - this._v) > 0.001) { this._v = v; this.fill.style.transform = `scaleX(${v})`; }
    if (color && color !== this._c) { this._c = color; this.fill.style.background = color; }
    if (text != null && text !== this._t) { this._t = text; this.label.textContent = text; }
  }
}

export class HUD {
  constructor(root) {
    this.root = root;
    const vig = vignetteURL();
    this.vignette = el('div', 'ov vignette', root); this.vignette.style.backgroundImage = `url(${vig})`;
    this.maskOverlay = el('div', 'ov mask', root); this.maskOverlay.style.backgroundImage = `url(${vig})`;
    this.red = el('div', 'ov red', root);
    this.flash = el('div', 'ov flash', root);
    this.hud = el('div', 'hudroot', root);
    this.phaseLabel = el('div', 'phase', this.hud);
    this.phaseTimer = el('div', 'phasetimer', this.hud);
    this.objective = el('div', 'objective', this.hud);
    this.inventory = el('div', 'inventory', this.hud);
    this.atmo = new Bar(this.hud, 'ATMOSPHERE', 200, '#34c759'); this.atmo.node.classList.add('atmo');
    this.rad = new Bar(this.hud, 'RADIATION DOSE', 200, '#ffcc00'); this.rad.node.classList.add('rad');
    this.stamina = new Bar(this.hud, '', 180, 'rgba(230,230,230,0.9)'); this.stamina.node.classList.add('stamina');
    this.crosshair = el('div', 'crosshair', this.hud);
    this.prompt = el('div', 'prompt', this.hud);
    this.progressBG = el('div', 'progressbg', this.hud);
    this.progress = el('div', 'progress', this.progressBG);
    this.message = el('div', 'message', this.hud);
    this.subMessage = el('div', 'submessage', this.hud);
    this.subtitle = el('div', 'subtitle', this.hud);
    this.hidden = el('div', 'hiddenlabel', this.hud);
    this.compass = el('div', 'compass', this.hud);
    this.compassLabels = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].map(t => { const l = el('div', 'clabel' + (t.length === 1 ? ' big' : ''), this.compass); l.textContent = t; return l; });
    this.plantMarker = el('div', 'cmarker plant', this.compass);
    this.shelterMarker = el('div', 'cmarker shelter', this.compass);
    this.black = el('div', 'ov black', root);
    this.menu = el('div', 'menu', root);
    this.menuShade = el('div', 'ov shade', this.menu);
    this.title = el('div', 'mtitle', this.menu);
    this.titleSub = el('div', 'mtitlesub', this.menu);
    this.body = el('div', 'mbody', this.menu);
    this.hint = el('div', 'mhint', this.menu);
    this.itemsNode = el('div', 'items', this.menu);
    this.messageTime = 0; this.subtitleTime = 0; this.subtitlesEnabled = true;
    this.menuBuilder = null;
    this.onItem = null; // (id, dir) => void
    this.alphas = new Map();
    this.setAlpha(this.red, 0); this.setAlpha(this.black, 0); this.setAlpha(this.flash, 0); this.setAlpha(this.maskOverlay, 0);
    this.lastW = 0; this.lastH = 0;
    this.applyFonts();
  }
  setAlpha(e, a) {
    a = Math.round(clamp01(a) * 1000) / 1000;
    if (this.alphas.get(e) === a) return;
    this.alphas.set(e, a);
    e.style.opacity = a;
  }
  text(e, t) { if (e._t !== t) { e._t = t; e.textContent = t; } }
  show(e, on) { if (e._on !== on) { e._on = on; e.style.display = on ? '' : 'none'; } }

  applyFonts() {
    document.documentElement.classList.toggle('cjk', L10n.lang >= 6);
    document.documentElement.lang = ['en', 'es', 'fr', 'de', 'pt', 'it', 'ja', 'zh'][L10n.lang];
    this.text(this.hidden, T('hud.hidden'));
  }

  clearItems() { this.itemsNode.innerHTML = ''; }
  addButton(id, text, y, size = 26) {
    const b = el('button', 'mbutton', this.itemsNode);
    b.textContent = text;
    b.style.fontSize = size + 'px';
    b.style.top = (this.h - y) + 'px';
    b.style.height = (size * 1.7) + 'px';
    b.dataset.id = id;
    b.addEventListener('click', e => { e.stopPropagation(); this.onItem && this.onItem(id, 0); });
    return b;
  }
  addRow(id, label, value, y) {
    const row = el('div', 'mrow', this.itemsNode);
    row.style.top = (this.h - y) + 'px';
    const l = el('div', 'mrowlabel', row); l.textContent = label;
    const v = el('div', 'mrowvalue', row); v.innerHTML = `<span>‹</span><b></b><span>›</span>`; v.querySelector('b').textContent = value;
    v.addEventListener('click', e => {
      e.stopPropagation();
      const r = v.getBoundingClientRect();
      this.onItem && this.onItem(id, e.clientX < r.left + r.width / 2 ? -1 : 1);
    });
  }
  addLabel(cls, text, y, size) {
    const d = el('div', cls, this.itemsNode); d.textContent = text; d.style.top = (this.h - y) + 'px'; if (size) d.style.fontSize = size + 'px';
    return d;
  }

  get w() { return window.innerWidth; }
  get h() { return window.innerHeight; }
  layout() {
    if (this.w !== this.lastW || this.h !== this.lastH) {
      this.lastW = this.w; this.lastH = this.h;
      if (this.menuOpen && this.menuBuilder) this.menuBuilder();
    }
  }

  showMessage(text, sub = '', color = '#fff', time = 4) {
    this.text(this.message, text); this.message.style.color = color;
    this.text(this.subMessage, sub);
    this.setAlpha(this.message, 1); this.setAlpha(this.subMessage, 1);
    this.messageTime = time;
  }
  showSubtitle(text, time = 4) {
    if (!this.subtitlesEnabled) return;
    this.text(this.subtitle, text); this.setAlpha(this.subtitle, 1); this.subtitleTime = time;
  }
  tick(dt) {
    if (this.messageTime > 0) {
      this.messageTime -= dt;
      const a = clamp01(this.messageTime / 0.8);
      this.setAlpha(this.message, a); this.setAlpha(this.subMessage, a);
    }
    if (this.subtitleTime > 0) { this.subtitleTime -= dt; this.setAlpha(this.subtitle, clamp01(this.subtitleTime / 0.6)); }
  }

  setMenu(title, { sub = '', body = '', hint = '', shade = 0.55, titleColor = '#fff' } = {}) {
    if (title != null) {
      this.menuOpen = true;
      this.menu.style.display = 'block';
      this.text(this.title, title); this.title.style.color = titleColor;
      this.text(this.titleSub, sub);
      this.text(this.body, body);
      this.text(this.hint, hint);
      this.show(this.hint, !!hint);
      this.menuShade.style.opacity = shade;
      this.hud.style.display = 'none';
    } else {
      this.menuOpen = false;
      this.menu.style.display = 'none';
      this.hud.style.display = '';
      this.clearItems();
      this.menuBuilder = null;
    }
  }

  /** yaw: camera heading; markers: world bearings. N = -Z is yaw 0. */
  setCompass(yaw, plantBearing, plantDist, shelterBearing, shelterName) {
    const span = Math.PI / 2.2;
    const rel = b => { let d = b - yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
    this.compassLabels.forEach((l, i) => {
      const r = rel(-i * Math.PI / 4);
      this.show(l, Math.abs(r) <= span);
      l.style.transform = `translate(${(-r / span * 220).toFixed(1)}px, 0) translate(-50%, -50%)`;
    });
    const rp = rel(plantBearing);
    this.show(this.plantMarker, Math.abs(rp) <= span);
    this.plantMarker.style.transform = `translate(${(-rp / span * 220).toFixed(1)}px, 0) translate(-50%, 0)`;
    this.text(this.plantMarker, '▲ ' + TF('hud.plant', Math.round(plantDist * 3.28084).toLocaleString('en-US')));
    if (shelterBearing != null) {
      const rs = rel(shelterBearing);
      this.show(this.shelterMarker, Math.abs(rs) <= span);
      this.shelterMarker.style.transform = `translate(${(-rs / span * 220).toFixed(1)}px, 0) translate(-50%, 0)`;
      this.text(this.shelterMarker, '⌂ ' + shelterName);
    } else this.show(this.shelterMarker, false);
  }
}
