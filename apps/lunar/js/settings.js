// Persistent player settings (port of Settings.swift; localStorage instead of UserDefaults)
import { L10n, T } from './l10n.js';
import { isTouch } from './input.js';

const PREFIX = 'lunarsolar.';
const store = (() => { try { const k = '__t'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; } catch (e) { return null; } })();

export class Settings {
  constructor() {
    this.language = 0;
    this.quality = isTouch ? 1 : 2;   // 0 low, 1 medium, 2 high, 3 ultra
    this.brightness = 0;              // -4...4 (quarter stops)
    this.fov = 75;                    // 60...100
    this.sensitivity = 6;             // 1...20
    this.invertY = false;
    this.master = 9; this.music = 7; this.sfx = 9;
    this.subtitles = true; this.headBob = true;
    this.difficulty = 1;              // 0 easy, 1 normal, 2 nightmare
    this.storms = true;
    this.persist = true;
    const get = k => store ? store.getItem(PREFIX + k) : null;
    const i = (k, d) => { const v = get(k); return v == null || isNaN(+v) ? d : +v; };
    const b = (k, d) => { const v = get(k); return v == null ? d : v === 'true'; };
    if (get('language') == null) {
      const pref = (navigator.language || 'en').slice(0, 2);
      this.language = Math.max(0, ['en', 'es', 'fr', 'de', 'pt', 'it', 'ja', 'zh'].indexOf(pref));
    } else this.language = i('language', 0);
    this.quality = i('quality', this.quality); this.brightness = i('brightness', 0); this.fov = i('fov', 75);
    this.sensitivity = i('sensitivity', 6); this.invertY = b('invertY', false);
    this.master = i('master', 9); this.music = i('music', 7); this.sfx = i('sfx', 9);
    this.subtitles = b('subtitles', true); this.headBob = b('headBob', true); this.difficulty = i('difficulty', 1); this.storms = b('storms', true);
  }
  save() {
    if (!this.persist || !store) return;
    for (const k of Settings.rows) store.setItem(PREFIX + k, String(this[k]));
  }
  get sensitivityRadians() { return this.sensitivity * 0.00038; }
  get walkerSpeed() { return [0.9, 1.0, 1.1][this.difficulty]; }
  get detectMul() { return [0.8, 1.0, 1.25][this.difficulty]; }
  get drainMul() { return [0.75, 1.0, 1.3][this.difficulty]; }
  get extraWalkers() { return [-1, 0, 1][this.difficulty]; }

  label(id) {
    return T({ language: 'set.language', quality: 'set.graphics', brightness: 'set.brightness', fov: 'set.fov', sensitivity: 'set.sens',
      invertY: 'set.invert', master: 'set.master', music: 'set.music', sfx: 'set.sfx', subtitles: 'set.subs', headBob: 'set.bob',
      difficulty: 'set.diff', storms: 'set.weather' }[id] || id);
  }
  value(id) {
    const onoff = v => v ? T('on') : T('off');
    switch (id) {
      case 'language': return L10n.names[this.language];
      case 'quality': return T('q.' + this.quality);
      case 'brightness': return this.brightness === 0 ? '0' : (this.brightness > 0 ? '+' + this.brightness : String(this.brightness));
      case 'fov': return this.fov + '°';
      case 'sensitivity': return String(this.sensitivity);
      case 'invertY': return onoff(this.invertY);
      case 'master': return this.master * 10 + '%';
      case 'music': return this.music * 10 + '%';
      case 'sfx': return this.sfx * 10 + '%';
      case 'subtitles': return onoff(this.subtitles);
      case 'headBob': return onoff(this.headBob);
      case 'difficulty': return T('d.' + this.difficulty);
      case 'storms': return onoff(this.storms);
    }
    return '';
  }
  change(id, dir) {
    const wrap = (v, n) => (((v + dir) % n) + n) % n;
    const cl = (v, a, b) => Math.min(Math.max(v + dir, a), b);
    switch (id) {
      case 'language': this.language = wrap(this.language, L10n.names.length); break;
      case 'quality': this.quality = cl(this.quality, 0, 3); break;
      case 'brightness': this.brightness = cl(this.brightness, -4, 4); break;
      case 'fov': this.fov = Math.min(Math.max(this.fov + dir * 5, 60), 100); break;
      case 'sensitivity': this.sensitivity = cl(this.sensitivity, 1, 20); break;
      case 'invertY': this.invertY = !this.invertY; break;
      case 'master': this.master = cl(this.master, 0, 10); break;
      case 'music': this.music = cl(this.music, 0, 10); break;
      case 'sfx': this.sfx = cl(this.sfx, 0, 10); break;
      case 'subtitles': this.subtitles = !this.subtitles; break;
      case 'headBob': this.headBob = !this.headBob; break;
      case 'difficulty': this.difficulty = cl(this.difficulty, 0, 2); break;
      case 'storms': this.storms = !this.storms; break;
    }
    this.save();
  }
}
Settings.rows = ['language', 'quality', 'brightness', 'fov', 'sensitivity', 'invertY', 'master', 'music', 'sfx', 'subtitles', 'headBob', 'difficulty', 'storms'];
