'use strict';
// Realistic-looking procedural painting helpers: materials, light, shadow, grain.
const Paint = (() => {
  const cache = {};
  function noiseCanvas(size = 256, alpha = 0.08, seed = 1) {
    const k = size + ':' + alpha + ':' + seed; if (cache[k]) return cache[k];
    const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
    const id = x.createImageData(size, size); let s = seed * 9301 + 49297;
    for (let i = 0; i < id.data.length; i += 4) { s = (s * 9301 + 49297) % 233280; const v = s / 233280 * 255; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = alpha * 255; }
    x.putImageData(id, 0, 0); cache[k] = c; return c;
  }
  function grain(ctx, x, y, w, h, alpha = 0.06, seed = 1) {
    ctx.save(); ctx.globalCompositeOperation = 'overlay'; ctx.fillStyle = ctx.createPattern(noiseCanvas(256, alpha * 4, seed), 'repeat'); ctx.fillRect(x, y, w, h); ctx.restore();
  }
  function lin(ctx, x0, y0, x1, y1, stops) { const g = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, c]) => g.addColorStop(o, c)); return g; }
  function rad(ctx, x, y, r0, r1, stops, x1, y1) { const g = ctx.createRadialGradient(x, y, r0, x1 == null ? x : x1, y1 == null ? y : y1, r1); stops.forEach(([o, c]) => g.addColorStop(o, c)); return g; }
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function shadow(ctx, blur, col = 'rgba(0,0,0,.45)', ox = 0, oy = 6) { ctx.shadowBlur = blur; ctx.shadowColor = col; ctx.shadowOffsetX = ox; ctx.shadowOffsetY = oy; }
  function noShadow(ctx) { ctx.shadowBlur = 0; ctx.shadowColor = 'transparent'; ctx.shadowOffsetX = ctx.shadowOffsetY = 0; }
  // wood: planks with grain lines
  function wood(ctx, x, y, w, h, base = '#7a5232', dark = '#4a2e1a', vertical = false, seed = 3) {
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = base; ctx.fillRect(x, y, w, h);
    let s = seed;
    const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const L = vertical ? w : h;
    for (let i = 0; i < 70; i++) {
      const p = r() * L; ctx.strokeStyle = `rgba(${r() < .5 ? '30,15,5' : '255,220,170'},${0.05 + r() * 0.1})`; ctx.lineWidth = 0.6 + r() * 2.2;
      ctx.beginPath();
      if (vertical) { ctx.moveTo(x + p, y); ctx.bezierCurveTo(x + p + r() * 8 - 4, y + h * .3, x + p + r() * 8 - 4, y + h * .7, x + p + r() * 6 - 3, y + h); }
      else { ctx.moveTo(x, y + p); ctx.bezierCurveTo(x + w * .3, y + p + r() * 8 - 4, x + w * .7, y + p + r() * 8 - 4, x + w, y + p + r() * 6 - 3); }
      ctx.stroke();
    }
    for (let i = 0; i < 3; i++) { const kx = x + r() * w, ky = y + r() * h; ctx.fillStyle = rad(ctx, kx, ky, 0, 10, [[0, dark], [1, 'transparent']]); ctx.beginPath(); ctx.ellipse(kx, ky, vertical ? 5 : 12, vertical ? 12 : 5, 0, 0, 7); ctx.fill(); }
    grain(ctx, x, y, w, h, 0.05, seed);
    ctx.restore();
  }
  // painted drywall with subtle texture
  function wall(ctx, x, y, w, h, base = '#8a8478') {
    ctx.fillStyle = base; ctx.fillRect(x, y, w, h); grain(ctx, x, y, w, h, 0.05, 7);
  }
  function tiles(ctx, x, y, w, h, tw = 60, th = 30, col = '#e9ece9', grout = '#b9bdb8') {
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = grout; ctx.fillRect(x, y, w, h);
    for (let r = 0; r * th < h; r++) for (let c = -1; c * tw < w; c++) {
      const tx = x + c * tw + (r % 2 ? tw / 2 : 0), ty = y + r * th;
      ctx.fillStyle = lin(ctx, tx, ty, tx, ty + th, [[0, '#fff'], [0.15, col], [1, shade(col, -12)]]);
      rr(ctx, tx + 1.5, ty + 1.5, tw - 3, th - 3, 3); ctx.fill();
    }
    ctx.restore();
  }
  function carpet(ctx, x, y, w, h, base = '#6a6258') { ctx.fillStyle = base; ctx.fillRect(x, y, w, h); grain(ctx, x, y, w, h, 0.18, 11); grain(ctx, x, y, w, h, 0.12, 5); }
  function granite(ctx, x, y, w, h, base = '#3a3634') {
    ctx.fillStyle = base; ctx.fillRect(x, y, w, h);
    let s = 17; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < w * h / 60; i++) { ctx.fillStyle = `rgba(${r() < .5 ? '255,255,255' : '0,0,0'},${r() * 0.25})`; ctx.fillRect(x + r() * w, y + r() * h, 1 + r() * 2, 1 + r() * 2); }
  }
  function steel(ctx, x, y, w, h, r = 10) {
    ctx.save(); rr(ctx, x, y, w, h, r); ctx.clip();
    ctx.fillStyle = lin(ctx, x, y, x + w, y + h, [[0, '#9aa1a7'], [0.35, '#d8dde0'], [0.5, '#aab1b6'], [0.8, '#e2e6e8'], [1, '#8e959a']]); ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 0.15; for (let i = 0; i < h; i += 2) { ctx.fillStyle = i % 4 ? '#fff' : '#000'; ctx.fillRect(x, y + i, w, 1); }
    ctx.restore();
  }
  function vignette(ctx, W, H, strength = 0.55) { ctx.fillStyle = rad(ctx, W / 2, H / 2, Math.min(W, H) * 0.35, Math.max(W, H) * 0.75, [[0, 'rgba(0,0,0,0)'], [1, `rgba(0,0,0,${strength})`]]); ctx.fillRect(0, 0, W, H); }
  function glow(ctx, x, y, r, col) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = rad(ctx, x, y, 0, r, [[0, col], [1, 'rgba(0,0,0,0)']]); ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.restore(); }
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16); let r = (n >> 16) + amt, g = ((n >> 8) & 255) + amt, b = (n & 255) + amt;
    r = Math.max(0, Math.min(255, r)); g = Math.max(0, Math.min(255, g)); b = Math.max(0, Math.min(255, b));
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }
  // sky by in-game minute of day (for windows)
  function sky(ctx, x, y, w, h, minute) {
    const t = clamp((minute - 900) / 240, 0, 1); // 3pm → 7pm
    const top = mixc('#6fa8dc', '#1b2340', t), mid = mixc('#b9d7ee', '#d9785a', Math.min(1, t * 1.4)), bot = mixc('#e6eef2', '#f2b36a', Math.min(1, t * 1.2));
    ctx.fillStyle = lin(ctx, x, y, x, y + h, [[0, top], [0.6, mid], [1, bot]]); ctx.fillRect(x, y, w, h);
  }
  function mixc(a, b, t) { const A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16); const c = i => Math.round(((A >> i) & 255) * (1 - t) + ((B >> i) & 255) * t); return `rgb(${c(16)},${c(8)},${c(0)})`; }
  function minuteNow() { return START_MIN + (S ? (S.pcTime + S.pathTime) / 60 : 0); }
  // a hand gripping the side of something: palm below, four fingertips curling round the edge, thumb on the face
  function hand(ctx, x, y, side = 1, skin = '#e2b590', sc = 1) {
    ctx.save(); ctx.translate(x, y); ctx.scale(side * sc, sc);
    const sk = rad(ctx, 30, 40, 5, 150, [[0, shade(skin, 18)], [0.6, skin], [1, shade(skin, -45)]]);
    // wrist + sleeve
    ctx.fillStyle = lin(ctx, 0, 120, 120, 220, [[0, '#2f5d48'], [1, '#1b3a2c']]); ctx.beginPath(); ctx.moveTo(-40, 240); ctx.quadraticCurveTo(-30, 150, 10, 130); ctx.lineTo(90, 150); ctx.quadraticCurveTo(110, 200, 100, 260); ctx.fill();
    ctx.fillStyle = sk; ctx.beginPath(); ctx.moveTo(-10, 150); ctx.bezierCurveTo(-40, 90, -30, 20, 10, -10); ctx.lineTo(70, -20); ctx.bezierCurveTo(95, 30, 100, 100, 80, 150); ctx.closePath(); ctx.fill();
    // fingers curling around the edge (seen from the front, behind the object)
    for (let i = 0; i < 4; i++) {
      const fy = -30 + i * 30;
      ctx.fillStyle = rad(ctx, 40, fy, 2, 30, [[0, shade(skin, 10)], [1, shade(skin, -35)]]);
      ctx.beginPath(); ctx.ellipse(46, fy, 22, 13, -0.15, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(90,40,20,.25)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(30, fy, 10, -1, 1); ctx.stroke();
    }
    // thumb over the front
    ctx.fillStyle = rad(ctx, 5, 70, 2, 50, [[0, shade(skin, 15)], [1, shade(skin, -30)]]);
    ctx.beginPath(); ctx.moveTo(-15, 120); ctx.bezierCurveTo(-30, 70, -10, 20, 18, 10); ctx.bezierCurveTo(34, 8, 36, 30, 24, 42); ctx.bezierCurveTo(10, 60, 10, 90, 20, 120); ctx.fill();
    ctx.fillStyle = 'rgba(255,230,220,.55)'; ctx.beginPath(); ctx.ellipse(20, 24, 7, 10, 0.5, 0, 7); ctx.fill(); // nail
    ctx.strokeStyle = 'rgba(90,40,20,.25)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(4, 60); ctx.quadraticCurveTo(12, 66, 20, 60); ctx.stroke();
    grain(ctx, -50, -50, 170, 300, 0.05, 12);
    ctx.restore();
  }
  // realistic kitchen trash: crumpled paper, banana peel, soda can, egg shells, chip wrapper, tea bag
  function trash(ctx, x, y, k, rot = 0, sc = 1) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(sc, sc);
    shadow(ctx, 6, 'rgba(0,0,0,.45)', 2, 4);
    if (k === 0) { ctx.fillStyle = rad(ctx, -6, -6, 2, 30, [[0, '#ffffff'], [1, '#c8c4bc']]); ctx.beginPath(); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28, r = 22 + ((i * 7) % 5) * 2; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); noShadow(ctx); ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 1; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(-15 + i * 5, -14); ctx.lineTo(-5 + i * 3, 12); ctx.stroke(); } }
    else if (k === 1) { ctx.fillStyle = lin(ctx, -40, 0, 40, 0, [[0, '#8a6a1a'], [0.4, '#f0d040'], [1, '#6a4a10']]); for (const a of [-0.9, 0, 0.9]) { ctx.save(); ctx.rotate(a); ctx.beginPath(); ctx.ellipse(0, -22, 10, 26, 0, 0, 7); ctx.fill(); ctx.restore(); } noShadow(ctx); ctx.fillStyle = '#3a2a10'; ctx.fillRect(-4, -6, 8, 10); for (let i = 0; i < 8; i++) { ctx.fillStyle = 'rgba(60,40,10,.5)'; ctx.fillRect(-18 + i * 5, -30 + (i * 7) % 20, 2, 2); } }
    else if (k === 2) { ctx.fillStyle = lin(ctx, -14, 0, 14, 0, [[0, '#6a0e14'], [0.3, '#e0343c'], [0.5, '#ff9a9a'], [0.7, '#c0232b'], [1, '#5a0a10']]); ctx.beginPath(); ctx.moveTo(-14, -30); ctx.lineTo(14, -30); ctx.lineTo(12, 0); ctx.lineTo(16, 30); ctx.lineTo(-14, 30); ctx.lineTo(-10, 2); ctx.closePath(); ctx.fill(); noShadow(ctx); ctx.fillStyle = lin(ctx, -14, 0, 14, 0, [[0, '#777'], [0.5, '#eee'], [1, '#666']]); ctx.fillRect(-14, -34, 28, 5); ctx.fillStyle = '#fff'; ctx.font = '700 8px system-ui'; ctx.save(); ctx.rotate(-Math.PI / 2); ctx.fillText('FIZZ', -8, 3); ctx.restore(); }
    else if (k === 3) { for (let i = 0; i < 3; i++) { ctx.save(); ctx.translate(i * 16 - 16, (i % 2) * 8); ctx.rotate(i); ctx.fillStyle = rad(ctx, -3, -3, 1, 14, [[0, '#fff8ee'], [1, '#d8c4a4']]); ctx.beginPath(); ctx.moveTo(-12, 0); ctx.quadraticCurveTo(0, -18, 12, 0); ctx.lineTo(8, -2); ctx.lineTo(4, 3); ctx.lineTo(0, -3); ctx.lineTo(-4, 3); ctx.lineTo(-8, -2); ctx.closePath(); ctx.fill(); ctx.restore(); } noShadow(ctx); }
    else if (k === 4) { ctx.fillStyle = lin(ctx, -30, -20, 30, 20, [[0, '#f0a020'], [0.45, '#ffd860'], [0.55, '#ffffff'], [0.65, '#e89018'], [1, '#a05a08']]); ctx.beginPath(); ctx.moveTo(-32, -16); ctx.lineTo(28, -22); ctx.lineTo(34, 14); ctx.lineTo(-26, 20); ctx.closePath(); ctx.fill(); noShadow(ctx); ctx.strokeStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.moveTo(-20, -10); ctx.lineTo(20, 12); ctx.moveTo(0, -18); ctx.lineTo(-6, 18); ctx.stroke(); }
    else { ctx.fillStyle = rad(ctx, 0, 0, 2, 20, [[0, '#a8744a'], [1, '#5a3a1a']]); ctx.beginPath(); ctx.ellipse(0, 0, 16, 20, 0.3, 0, 7); ctx.fill(); noShadow(ctx); ctx.strokeStyle = '#eee'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -20); ctx.quadraticCurveTo(10, -40, 24, -38); ctx.stroke(); ctx.fillStyle = '#f4efe4'; ctx.fillRect(22, -44, 12, 10); }
    noShadow(ctx); ctx.restore();
  }
  function steam(ctx, x, y, t, n = 3, h = 80) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) { const k = ((t * 0.4 + i / n) % 1); const sx = x + Math.sin(t * 1.3 + i * 2) * 12 * k + (i - n / 2) * 10, sy = y - k * h; ctx.fillStyle = `rgba(255,255,255,${0.10 * (1 - k)})`; ctx.beginPath(); ctx.arc(sx, sy, 8 + k * 18, 0, 7); ctx.fill(); }
    ctx.restore();
  }
  return { hand, trash, steam, grain, lin, rad, rr, shadow, noShadow, wood, wall, tiles, carpet, granite, steel, vignette, glow, shade, sky, mixc, minuteNow, noiseCanvas };
})();
