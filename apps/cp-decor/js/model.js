// Decor data model (port of Model.swift + Presets.swift). Plain objects so the project saves as JSON.

let _uid = 0;
export function uid() {
  return (Date.now().toString(36) + '-' + (++_uid).toString(36) + '-' + Math.random().toString(36).slice(2, 8));
}
export const clone = o => JSON.parse(JSON.stringify(o));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// MARK: Look — everything about how a clip LOOKS. All numbers are 0 = untouched.

export const COLOR_KEYS = ['exposure', 'contrast', 'highlights', 'shadows', 'fade', 'temperature', 'tint', 'saturation', 'vibrance', 'hue',
  'shadowX', 'shadowY', 'midX', 'midY', 'highX', 'highY'];
export const EFFECT_KEYS = ['sharpen', 'blur', 'dreamy', 'bloom', 'halation', 'chroma', 'vignette', 'grain', 'grainSize', 'lightLeak', 'vhs', 'letterbox'];
export const FRAME_KEYS = ['zoom', 'panX', 'panY', 'rotate'];
export const ALL_KEYS = [...COLOR_KEYS, ...EFFECT_KEYS, ...FRAME_KEYS];

export function newLook() {
  const l = {};
  for (const k of ALL_KEYS) l[k] = 0;
  l.grainSize = 0.3; l.zoom = 1; l.flipH = false; l.flipV = false;
  return l;
}
export const NEUTRAL = Object.freeze(newLook());

/** Tolerant decoding: any field missing in an older save takes its default. */
export function fixLook(o) {
  const l = newLook();
  if (o && typeof o === 'object') {
    for (const k of ALL_KEYS) if (typeof o[k] === 'number' && isFinite(o[k])) l[k] = o[k];
    l.flipH = !!o.flipH; l.flipV = !!o.flipV;
  }
  return l;
}
export function lerpLook(a, b, t) {
  const o = { ...a };
  for (const k of ALL_KEYS) o[k] = a[k] + (b[k] - a[k]) * t;
  if (t >= 0.5) { o.flipH = b.flipH; o.flipV = b.flipV; }
  return o;
}
/** Copy the colour + effect part of `src`, keep this look's framing. */
export function withStyle(l, src) {
  const o = { ...l };
  for (const k of COLOR_KEYS) o[k] = src[k];
  for (const k of EFFECT_KEYS) o[k] = src[k];
  return o;
}
export const isColorNeutral = l => COLOR_KEYS.every(k => l[k] === NEUTRAL[k]);
export const hasFraming = l => l.zoom !== 1 || l.panX !== 0 || l.panY !== 0 || l.rotate !== 0 || l.flipH || l.flipV;

// MARK: transitions + moments

export const TRANSITIONS = [
  ['cut', 'Cut', 'scissors'], ['crossfade', 'Crossfade', 'halfcircle'], ['dipBlack', 'Dip to Black', 'moon'], ['flash', 'Flash', 'sun'],
  ['zoom', 'Zoom In', 'zoomin'], ['slideLeft', 'Slide', 'arrowLeftSq'], ['slideUp', 'Slide Up', 'arrowUpSq'], ['whip', 'Whip Pan', 'wind'],
  ['blurDissolve', 'Blur', 'drop'], ['glitch', 'Glitch', 'ecg'], ['spin', 'Spin', 'spin'],
].map(([id, label, icon]) => ({ id, label, icon }));
export const TRANS = Object.fromEntries(TRANSITIONS.map(t => [t.id, t]));

export const MOMENTS = [
  ['flash', 'Flash', 'sun', 0.35], ['shake', 'Shake', 'shake', 0.6], ['zoomPunch', 'Zoom Punch', 'expand', 0.5], ['glitch', 'Glitch', 'ecg', 0.6],
  ['rgbSplit', 'RGB Split', 'hex', 0.6], ['invert', 'Invert', 'halfcircleR', 1.0], ['mono', 'B&W Hit', 'filters', 1.0], ['blur', 'Blur Pulse', 'aqi', 0.6],
  ['strobe', 'Strobe', 'bulb', 1.0], ['pixelate', 'Pixelate', 'grid', 0.6], ['mirror', 'Mirror', 'split', 1.0], ['glow', 'Glow Burst', 'sparkles', 0.6],
].map(([id, label, icon, def]) => ({ id, label, icon, def }));
export const MOM = Object.fromEntries(MOMENTS.map(m => [m.id, m]));

// MARK: titles

export const FONTS = [
  ['clean', '500 {S}px "Helvetica Neue", Helvetica, Arial, sans-serif'],
  ['bold', '700 {S}px Futura, "Futura PT", "Century Gothic", "Trebuchet MS", sans-serif'],
  ['serif', '600 {S}px Baskerville, "Baskerville Old Face", "Libre Baskerville", Georgia, serif'],
  ['elegant', '400 {S}px Didot, "Bodoni 72", "Bodoni MT", "Times New Roman", serif'],
  ['mono', '700 {S}px Menlo, "SF Mono", Monaco, Consolas, monospace'],
  ['script', '700 {S}px "Snell Roundhand", "Apple Chancery", "Brush Script MT", cursive'],
  ['neon', '800 {S}px "Avenir Next", Avenir, "Segoe UI", sans-serif'],
  ['condensed', '900 {S}px "HelveticaNeue-CondensedBlack", "Helvetica Neue Condensed Black", "Arial Narrow", "Impact", sans-serif'],
].map(([id, css]) => ({ id, label: id[0].toUpperCase() + id.slice(1), css }));
export const FONT = Object.fromEntries(FONTS.map(f => [f.id, f]));
export const fontCSS = (id, size) => (FONT[id] || FONT.clean).css.replace('{S}', size.toFixed(2));
export const condensedStretch = id => id === 'condensed';

export const ANIMS = [['none', 'None'], ['fade', 'Fade'], ['pop', 'Pop'], ['rise', 'Rise'], ['typewriter', 'Typewriter'], ['blurIn', 'Blur In'], ['track', 'Spread']]
  .map(([id, label]) => ({ id, label }));

export function newTitle(o = {}) {
  return Object.assign({ id: uid(), text: 'Your Title', start: 0, duration: 3, font: 'clean', size: 0.09, color: '#FFFFFF', x: 0.5, y: 0.5,
    anim: 'fade', shadow: true, box: false, spacing: 0 }, o);
}

export const TITLE_STYLES = [
  ['Big Title', { font: 'bold', size: 0.13, anim: 'pop', text: 'BIG TITLE' }],
  ['Elegant', { font: 'elegant', size: 0.11, anim: 'track', text: 'Elegant', spacing: 0.2 }],
  ['Subtitle', { font: 'clean', size: 0.05, y: 0.86, box: true, anim: 'fade', text: 'A subtitle line' }],
  ['Lower Third', { font: 'condensed', size: 0.06, x: 0.26, y: 0.8, anim: 'rise', text: 'NAME HERE' }],
  ['Neon', { font: 'neon', size: 0.12, color: '#FF4FD8', anim: 'fade', text: 'NEON' }],
  ['Typewriter', { font: 'mono', size: 0.06, anim: 'typewriter', text: 'once upon a time…' }],
  ['Script', { font: 'script', size: 0.12, color: '#FFE7B0', anim: 'blurIn', text: 'Summer' }],
  ['Cinema Serif', { font: 'serif', size: 0.07, anim: 'rise', spacing: 0.4, text: 'CHAPTER ONE' }],
].map(([name, o]) => ({ name, style: newTitle(o) }));

export const SWATCHES = ['#FFFFFF', '#FFE7B0', '#E8C27A', '#FF8A73', '#FF4FD8', '#7FE3FF', '#8CF2B5', '#111111'];

// MARK: music

export function newMusic(o) {
  return Object.assign({ id: uid(), path: '', name: '', start: 0, offset: 0, duration: 1, mediaDuration: 1, volume: 0.9, fadeIn: 0.5, fadeOut: 1.5, loop: false }, o);
}

export const LIBRARY = [
  { id: 'lofi', name: 'Lo-Fi Haze', mood: 'chill · warm keys', bpm: 78 },
  { id: 'drive', name: 'Golden Drive', mood: 'upbeat · sunny', bpm: 112 },
  { id: 'cinema', name: 'Velvet Cinema', mood: 'cinematic · slow', bpm: 66 },
  { id: 'night', name: 'Night Pulse', mood: 'synthwave · neon', bpm: 100 },
];

// MARK: clips

export const FITS = [['fill', 'Fill'], ['fit', 'Fit'], ['blur', 'Fit + Blur']].map(([id, label]) => ({ id, label }));

export function newClip(o) {
  return Object.assign({ id: uid(), path: '', name: '', mediaDuration: 1, sourceIn: 0, sourceOut: 1, speed: 1, freeze: null, volume: 1, muted: false,
    fit: 'fill', look: newLook(), keys: [], transition: { kind: 'cut', duration: 0.6 }, preset: null, presetAmount: 1 }, o);
}
export const clipLength = c => c.freeze != null ? c.freeze : Math.max(0.04, (c.sourceOut - c.sourceIn) / c.speed);

/** Look at `t` seconds into the clip (keyframes eased between). */
export function lookAt(c, t) {
  if (!c.keys.length) return c.look;
  const k = c.keys.slice().sort((a, b) => a.t - b.t);
  if (t <= k[0].t) return k[0].look;
  if (t >= k[k.length - 1].t) return k[k.length - 1].look;
  for (let i = 0; i < k.length - 1; i++) {
    if (t >= k[i].t && t <= k[i + 1].t) {
      const span = Math.max(1e-6, k[i + 1].t - k[i].t);
      const u = (t - k[i].t) / span;
      return lerpLook(k[i].look, k[i + 1].look, u * u * (3 - 2 * u));
    }
  }
  return c.look;
}
/** Source-media time shown at `t` seconds into the clip. */
export function sourceTime(c, t) {
  if (c.freeze != null) return c.sourceIn;
  return Math.min(c.sourceOut, c.sourceIn + Math.max(0, t) * c.speed);
}

// MARK: project

export const ASPECTS = [
  ['wide', '16:9', 16 / 9], ['vertical', '9:16', 9 / 16], ['square', '1:1', 1], ['portrait', '4:5', 0.8], ['cinema', '21:9', 2.4],
].map(([id, label, ratio]) => ({ id, label, ratio }));
export const ASPECT = Object.fromEntries(ASPECTS.map(a => [a.id, a]));
/** Render size with the SHORT side = `short` pixels (rounded to even numbers). */
export function aspectSize(id, short) {
  const r = (ASPECT[id] || ASPECT.wide).ratio;
  const w = r >= 1 ? short * r : short, h = r >= 1 ? short : short / r;
  return { w: Math.round(w / 2) * 2, h: Math.round(h / 2) * 2 };
}

export function newProject(o = {}) {
  return Object.assign({ version: 1, clips: [], moments: [], titles: [], music: [], media: [], aspect: 'wide', fps: 30, videoVolume: 1 }, o);
}

/** Make a loaded JSON project safe to use (missing fields take defaults). */
export function fixProject(p) {
  const q = newProject();
  if (!p || typeof p !== 'object') return q;
  q.aspect = ASPECT[p.aspect] ? p.aspect : 'wide';
  q.fps = [24, 25, 30, 60].includes(p.fps) ? p.fps : 30;
  q.videoVolume = typeof p.videoVolume === 'number' ? p.videoVolume : 1;
  q.media = (p.media || []).filter(m => m && m.path).map(m => ({ id: m.id || uid(), path: m.path, name: m.name || 'Media', duration: +m.duration || 1, isAudio: !!m.isAudio }));
  q.clips = (p.clips || []).filter(c => c && c.path).map(c => {
    const n = newClip(c);
    n.look = fixLook(c.look);
    n.keys = (c.keys || []).map(k => ({ id: k.id || uid(), t: +k.t || 0, look: fixLook(k.look) }));
    n.transition = { kind: TRANS[c.transition?.kind] ? c.transition.kind : 'cut', duration: +(c.transition?.duration ?? 0.6) };
    return n;
  });
  q.moments = (p.moments || []).filter(m => m && MOM[m.kind]).map(m => Object.assign({ id: uid(), strength: 0.8 }, m));
  q.titles = (p.titles || []).map(t => newTitle(t));
  q.music = (p.music || []).filter(m => m && m.path).map(m => newMusic(m));
  return q;
}

/** Real transition length between clip i and i+1 (0 for a cut). */
export function transitionLength(p, i) {
  if (i < 0 || i + 1 >= p.clips.length || p.clips[i].transition.kind === 'cut') return 0;
  const lim = Math.min(clipLength(p.clips[i]), clipLength(p.clips[i + 1])) * 0.45;
  return Math.max(0, Math.min(p.clips[i].transition.duration, lim));
}
export function starts(p) {
  const s = [];
  let t = 0;
  for (let i = 0; i < p.clips.length; i++) { s.push(t); t += clipLength(p.clips[i]) - transitionLength(p, i); }
  return s;
}
export function videoDuration(p) {
  if (!p.clips.length) return 0;
  const s = starts(p), l = p.clips.length - 1;
  return s[l] + clipLength(p.clips[l]);
}
export function clipIndex(p, t, s = starts(p)) {
  if (!p.clips.length) return null;
  for (let i = p.clips.length - 1; i >= 0; i--) if (t >= s[i] - 1e-6) return i;
  return 0;
}

/** Splits whatever clip is at timeline time `t`. Returns the index of the right-hand piece. Mutates `p`. */
export function splitProject(p, t, minPiece) {
  const i = clipIndex(p, t);
  if (i == null) return null;
  const local = t - starts(p)[i];
  const a = clone(p.clips[i]);
  const len = clipLength(a);
  if (!(local > minPiece - 1e-6 && local < len - minPiece + 1e-6)) {
    return local <= minPiece ? i : (i + 1 < p.clips.length ? i + 1 : null);
  }
  const b = clone(a);
  b.id = uid();
  const boundary = clone(lookAt(a, local));
  if (a.freeze != null) {
    const f = a.freeze;
    a.freeze = local; b.freeze = f - local;
  } else {
    const s = sourceTime(a, local);
    a.sourceOut = s; b.sourceIn = s;
  }
  if (a.keys.length) {
    const ak = a.keys.filter(k => k.t < local), bk = a.keys.filter(k => k.t > local);
    a.keys = [...ak, { id: uid(), t: local, look: boundary }];
    b.keys = [{ id: uid(), t: 0, look: clone(boundary) }, ...bk.map(k => ({ id: uid(), t: k.t - local, look: clone(k.look) }))];
  }
  a.transition = { kind: 'cut', duration: a.transition.duration };
  p.clips[i] = a;
  p.clips.splice(i + 1, 0, b);
  return i + 1;
}

export function timecode(t, fps) {
  const tt = Math.max(0, t);
  const m = Math.floor(tt / 60), s = Math.floor(tt) % 60;
  const f = Math.floor((tt - Math.floor(tt)) * fps);
  const p2 = n => String(n).padStart(2, '0');
  return `${p2(m)}:${p2(s)}:${p2(Math.min(f, fps - 1))}`;
}
export const pct = v => (v * 100).toFixed(0);
export const secs = v => v.toFixed(1) + 's';
export const signed = v => (v >= 0 ? '+' : '') + (v * 100).toFixed(0);
export const fmtNum = v => String(+v.toFixed(2));

// MARK: ready-made looks. Each one only sets colour + effects; a clip's framing is never touched.

function preset(name, group, o) { return { name, group, look: Object.assign(newLook(), o) }; }
export const LOOK_GROUPS = ['Cinematic', 'Film', 'Mood', 'Retro', 'Clean'];
export const PRESETS = [
  preset('Teal & Orange', 'Cinematic', { contrast: 0.35, saturation: 0.1, shadowX: -0.55, shadowY: -0.35, highX: 0.45, highY: 0.25, temperature: 0.1, vignette: 0.35, highlights: -0.2, letterbox: 0 }),
  preset('Blockbuster', 'Cinematic', { contrast: 0.55, exposure: -0.1, saturation: -0.05, vibrance: 0.25, shadowX: -0.6, shadowY: -0.4, highX: 0.35, highY: 0.3, bloom: 0.25, vignette: 0.45, letterbox: 1, sharpen: 0.3 }),
  preset('Moody', 'Cinematic', { exposure: -0.35, contrast: 0.3, saturation: -0.35, shadows: -0.25, highlights: -0.3, shadowX: -0.3, shadowY: -0.5, temperature: -0.15, fade: 0.15, vignette: 0.6 }),
  preset('Bleach Bypass', 'Cinematic', { contrast: 0.7, saturation: -0.6, highlights: 0.1, shadows: -0.2, sharpen: 0.4, grain: 0.2, vignette: 0.3 }),
  preset('Noir', 'Cinematic', { saturation: -1, contrast: 0.7, exposure: -0.1, vignette: 0.7, grain: 0.35, highlights: 0.15, shadows: -0.3 }),
  preset('Epic Gold', 'Cinematic', { contrast: 0.4, temperature: 0.35, highX: 0.6, highY: 0.55, shadowX: -0.25, shadowY: -0.45, bloom: 0.35, halation: 0.25, vignette: 0.45, letterbox: 1 }),
  preset('Golden Film', 'Film', { temperature: 0.3, contrast: 0.2, fade: 0.18, saturation: 0.1, highX: 0.5, highY: 0.6, shadowX: -0.2, shadowY: 0.15, grain: 0.35, halation: 0.35, vignette: 0.25 }),
  preset('Soft Portrait', 'Film', { contrast: -0.1, fade: 0.15, saturation: -0.1, temperature: 0.12, tint: 0.08, highlights: -0.25, midX: 0.2, midY: 0.35, grain: 0.2, dreamy: 0.15, halation: 0.15 }),
  preset('Seventies', 'Film', { temperature: 0.45, tint: 0.1, saturation: -0.15, fade: 0.35, contrast: -0.1, hue: -6, shadowX: 0.3, shadowY: 0.5, grain: 0.5, grainSize: 0.6, vignette: 0.4, lightLeak: 0.25 }),
  preset('Faded Film', 'Film', { fade: 0.5, contrast: -0.15, saturation: -0.3, temperature: 0.05, shadowX: -0.2, shadowY: -0.25, grain: 0.3 }),
  preset('Super 8', 'Film', { temperature: 0.4, contrast: 0.25, saturation: 0.15, fade: 0.2, grain: 0.75, grainSize: 0.8, vignette: 0.7, blur: 0.08, lightLeak: 0.45, halation: 0.3 }),
  preset('Cine Night', 'Film', { exposure: -0.2, contrast: 0.3, temperature: -0.3, shadowX: -0.4, shadowY: -0.55, halation: 0.55, bloom: 0.25, grain: 0.3, vignette: 0.45 }),
  preset('Golden Hour', 'Mood', { temperature: 0.6, exposure: 0.1, vibrance: 0.3, highX: 0.55, highY: 0.6, bloom: 0.35, lightLeak: 0.35, dreamy: 0.15, vignette: 0.2 }),
  preset('Dreamy', 'Mood', { exposure: 0.2, contrast: -0.25, fade: 0.2, dreamy: 0.6, bloom: 0.4, saturation: -0.1, tint: 0.12, midX: 0.3, midY: -0.3, highlights: 0.1 }),
  preset('Vaporwave', 'Mood', { tint: 0.4, temperature: -0.2, saturation: 0.4, hue: -18, shadowX: 0.2, shadowY: -0.7, highX: -0.6, highY: 0.1, chroma: 0.35, bloom: 0.35, fade: 0.15 }),
  preset('Cyberpunk', 'Mood', { contrast: 0.45, tint: 0.35, temperature: -0.35, vibrance: 0.6, shadowX: -0.4, shadowY: -0.6, highX: 0.35, highY: -0.65, bloom: 0.5, chroma: 0.25, halation: 0.3, vignette: 0.4 }),
  preset('Arctic', 'Mood', { temperature: -0.55, saturation: -0.3, exposure: 0.15, contrast: 0.1, highlights: 0.15, fade: 0.1, shadowX: -0.4, shadowY: -0.4, bloom: 0.2 }),
  preset('Forest', 'Mood', { temperature: -0.05, tint: -0.25, saturation: -0.1, contrast: 0.25, shadowX: -0.15, shadowY: 0.5, midX: -0.15, midY: 0.25, fade: 0.12, vignette: 0.35, hue: 5 }),
  preset('Rose', 'Mood', { tint: 0.3, temperature: 0.15, fade: 0.18, contrast: -0.05, saturation: -0.05, highX: 0.6, highY: -0.2, dreamy: 0.2, bloom: 0.2 }),
  preset("VHS '89", 'Retro', { vhs: 0.8, saturation: 0.25, contrast: 0.1, fade: 0.12, temperature: 0.05, blur: 0.05, grain: 0.3 }),
  preset('Polaroid', 'Retro', { fade: 0.3, temperature: 0.2, tint: -0.1, saturation: -0.2, contrast: 0.1, highX: 0.3, highY: 0.4, shadowX: -0.35, shadowY: 0.1, vignette: 0.35, grain: 0.25, lightLeak: 0.15 }),
  preset('Sepia', 'Retro', { saturation: -0.85, temperature: 0.5, fade: 0.25, midX: 0.5, midY: 0.4, grain: 0.4, vignette: 0.5 }),
  preset('Silent Film', 'Retro', { saturation: -1, contrast: 0.5, fade: 0.2, grain: 0.9, grainSize: 0.7, vignette: 0.85, blur: 0.12, exposure: 0.1 }),
  preset('Camcorder', 'Retro', { vhs: 0.4, sharpen: 0.6, saturation: 0.3, temperature: -0.1, contrast: 0.2, chroma: 0.25 }),
  preset('Vivid', 'Clean', { vibrance: 0.6, contrast: 0.25, saturation: 0.15, sharpen: 0.35, shadows: 0.15, highlights: -0.15 }),
  preset('Natural Pop', 'Clean', { vibrance: 0.35, contrast: 0.15, shadows: 0.2, highlights: -0.25, sharpen: 0.2, temperature: 0.05 }),
  preset('Matte', 'Clean', { fade: 0.3, contrast: -0.1, saturation: -0.15, highlights: -0.15 }),
  preset('Crisp B&W', 'Clean', { saturation: -1, contrast: 0.4, shadows: 0.1, highlights: 0.1, sharpen: 0.4 }),
  preset('Bright & Airy', 'Clean', { exposure: 0.35, contrast: -0.15, shadows: 0.35, saturation: -0.1, temperature: -0.05, fade: 0.08, bloom: 0.15 }),
];
export const presetNamed = n => PRESETS.find(p => p.name === n) || null;
