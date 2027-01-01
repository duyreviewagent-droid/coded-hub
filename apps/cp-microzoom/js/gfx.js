'use strict';
// Bigger drawing tools: textured globes, spiral galaxies, glowing stars, gas clouds.

const LIGHT = (() => { const v = [-0.55, -0.42, 0.72], l = Math.hypot(...v); return v.map(x => x / l); })();

// A globe seen from (lat0, lon0). fn(lonDeg, latDeg) → [r,g,b]. Lit from the upper left, with optional air glow.
function globeSprite(n, key, px, fn, o = {}) {
  return sprite(n, key, px, (g, R) => {
    const img = g.createImageData(px, px), d = img.data;
    const lat0 = (o.lat0 || 0) * Math.PI / 180, lon0 = (o.lon0 || 0) * Math.PI / 180;
    const sl = Math.sin(lat0), cl = Math.cos(lat0);
    const amb = o.amb ?? 0.12, night = o.night;
    for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
      const x = (i + 0.5 - R) / R, y = (j + 0.5 - R) / R, rr = x * x + y * y;
      if (rr > 1) continue;
      const z = Math.sqrt(1 - rr);
      // inverse orthographic
      const lat = Math.asin(z * sl - y * cl);
      const lon = lon0 + Math.atan2(x, z * cl + y * sl);
      let col = fn(lon * 180 / Math.PI, lat * 180 / Math.PI, x, y, z);
      let L = x * LIGHT[0] + y * LIGHT[1] + z * LIGHT[2];
      L = o.flat ? 1 : Math.max(0, L);
      let k = amb + (1 - amb) * Math.pow(L, o.gamma || 0.9);
      if (o.limb) k *= 1 - o.limb * (1 - z);
      const idx = (j * px + i) * 4;
      let r = col[0] * k, gg = col[1] * k, b = col[2] * k;
      if (night && L < 0.08) { const nl = night(lon * 180 / Math.PI, lat * 180 / Math.PI); r += nl[0] * (0.08 - L) * 12; gg += nl[1] * (0.08 - L) * 12; b += nl[2] * (0.08 - L) * 12; }
      if (o.air) { const a = Math.pow(1 - z, 3) * o.air[3]; r = lerp(r, o.air[0] * (0.3 + L), a); gg = lerp(gg, o.air[1] * (0.3 + L), a); b = lerp(b, o.air[2] * (0.3 + L), a); }
      d[idx] = r; d[idx + 1] = gg; d[idx + 2] = b;
      d[idx + 3] = rr > 0.996 ? 255 * (1 - (rr - 0.996) / 0.004) : 255;
    }
    g.putImageData(img, 0, 0);
  });
}
// sample an equirectangular texture (ImageData) at lon/lat
function sampler(tex) {
  const { width: w, height: h, data } = tex;
  return (lon, lat) => {
    let u = ((lon + 180) / 360) % 1; if (u < 0) u += 1;
    const v = clamp((90 - lat) / 180, 0, 0.9999);
    const x = u * w, y = v * h, xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi;
    const i00 = (yi * w + xi) * 4, i10 = (yi * w + (xi + 1) % w) * 4, y1 = Math.min(h - 1, yi + 1);
    const i01 = (y1 * w + xi) * 4, i11 = (y1 * w + (xi + 1) % w) * 4;
    const out = [0, 0, 0];
    for (let k = 0; k < 3; k++) out[k] = lerp(lerp(data[i00 + k], data[i10 + k], fx), lerp(data[i01 + k], data[i11 + k], fx), fy);
    return out;
  };
}
function equirect(w, h, paint) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); paint(g, w, h);
  return g.getImageData(0, 0, w, h);
}
function polyLonLat(g, w, h, pts) {
  g.beginPath();
  pts.forEach(([lon, lat], i) => { const x = (lon + 180) / 360 * w, y = (90 - lat) / 180 * h; i ? g.lineTo(x, y) : g.moveTo(x, y); });
  g.closePath(); g.fill();
}
// craters painted once onto a flat lon/lat map, then looked up per pixel (fast)
function craters(seed, count, maxR) {
  const key = seed + ':' + count + ':' + maxR;
  craters.cache = craters.cache || {};
  if (craters.cache[key]) return craters.cache[key];
  const w = 1024, h = 512, R = rng(seed);
  const tex = equirect(w, h, g => {
    g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < count; i++) {
      const lon = R() * 360 - 180, lat = Math.asin(R() * 2 - 1) * 180 / Math.PI, cr = (Math.pow(R(), 2.2) * maxR + 0.01) * 180 / Math.PI;
      const x = (lon + 180) / 360 * w, y = (90 - lat) / 180 * h, ry = cr / 180 * h, rx = Math.min(w / 4, ry / Math.max(0.15, Math.cos(lat * Math.PI / 180)));
      for (const dx of [-w, 0, w]) {
        g.save(); g.translate(x + dx, y); g.scale(rx / ry, 1);
        const gr = g.createRadialGradient(-ry * 0.25, ry * 0.2, ry * 0.1, 0, 0, ry * 1.25);
        gr.addColorStop(0, 'rgba(88,88,88,1)'); gr.addColorStop(0.7, 'rgba(112,112,112,1)'); gr.addColorStop(0.8, 'rgba(150,150,150,1)'); gr.addColorStop(1, 'rgba(128,128,128,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(0, 0, ry * 1.25, 0, TAU); g.fill(); g.restore();
      }
    }
  });
  return (craters.cache[key] = sampler(tex));
}
function craterK(list, lon, lat) { return list(lon * 180 / Math.PI, lat * 180 / Math.PI)[0] / 128; }

// ---------- stars ----------
const STARCOL = { blue: [170, 200, 255], white: [240, 244, 255], yellow: [255, 236, 190], orange: [255, 190, 120], red: [255, 130, 90] };
function starDraw(col, o = {}) {
  return (c, r, t, n) => {
    c.globalCompositeOperation = 'lighter';
    glow(c, 0, 0, r * (o.halo || 4), col, 0.35);
    glow(c, 0, 0, r * 1.6, col, 0.6);
    c.globalCompositeOperation = 'source-over';
    const R = rng(hashStr(n.id));
    ball(c, 0, 0, r, mix(col, [255, 255, 255], 0.45), [255, 255, 255], mix(col, [0, 0, 0], 0.25), 0, 0);
    if (r > 30) {
      // boiling surface
      c.save(); clipCircle(c, r); c.globalAlpha = 0.18;
      for (let i = 0; i < 70; i++) {
        const a = R() * TAU, d = Math.sqrt(R()) * r, s = r * (0.05 + R() * 0.12);
        disc(c, Math.cos(a + t * 0.02) * d, Math.sin(a + t * 0.02) * d, s * (0.8 + 0.2 * Math.sin(t * 2 + i)), i % 2 ? '#fff' : rgba(mix(col, [0, 0, 0], 0.5)));
      }
      c.restore();
      const g = c.createRadialGradient(0, 0, r * 0.6, 0, 0, r);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, rgba(mix(col, [60, 0, 0], 0.6), 0.6));
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
    }
    if (r < 40) {
      c.globalCompositeOperation = 'lighter';
      c.strokeStyle = rgba(col, 0.35); c.lineWidth = 1;
      const L = r * 6 + 8;
      c.beginPath(); c.moveTo(-L, 0); c.lineTo(L, 0); c.moveTo(0, -L); c.lineTo(0, L); c.stroke();
      c.globalCompositeOperation = 'source-over';
    }
  };
}

// ---------- galaxies ----------
function galaxySprite(n, px, o) {
  return sprite(n, 'gal' + px, px, (g, R) => {
    const Rn = rng(o.seed || 1);
    g.globalCompositeOperation = 'lighter';
    // disc haze
    for (let i = 0; i < 6; i++) glow(g, 0, 0, R * (0.95 - i * 0.12), o.haze || [120, 130, 170], 0.08);
    const arms = o.arms || 2, wind = o.wind || 3.2, stars = (o.stars || 9000) * (px / 1024) * (px / 1024);
    for (let i = 0; i < stars; i++) {
      const arm = i % arms, f = Math.pow(Rn(), o.conc || 0.75);
      let ang = arm / arms * TAU + Math.log(1 + f * 9) * wind + (Rn() - 0.5) * (o.spread || 0.9) * (1.15 - f);
      if (o.irregular) ang = Rn() * TAU;
      const rr = f * R * 0.93;
      let x = Math.cos(ang) * rr + (Rn() - 0.5) * R * 0.05, y = Math.sin(ang) * rr + (Rn() - 0.5) * R * 0.05;
      if (o.bar && f < 0.28) { const b = (Rn() - 0.5) * R * 0.5; x = b; y = (Rn() - 0.5) * R * 0.08; }
      if (o.irregular) { x *= 1 + 0.6 * Math.sin(ang * 2 + 1); y *= 0.7 + 0.4 * Math.cos(ang * 3); }
      const young = Rn() < (o.young ?? 0.35) * f;
      const col = young ? (Rn() < 0.25 ? [255, 120, 170] : [150, 185, 255]) : (f < 0.3 ? [255, 220, 170] : [235, 230, 255]);
      const s = Rn() < 0.04 ? 2.2 : 1.1;
      g.fillStyle = rgba(col, 0.35 + Rn() * 0.5); g.fillRect(x, y, s * px / 1024 + 0.4, s * px / 1024 + 0.4);
      if (young && Rn() < 0.04) glow(g, x, y, R * 0.02, col, 0.25);
    }
    glow(g, 0, 0, R * (o.core || 0.32), o.coreCol || [255, 215, 160], 0.95);
    glow(g, 0, 0, R * 0.08, [255, 245, 225], 1);
    if (o.bar) { g.save(); g.scale(1, 0.25); glow(g, 0, 0, R * 0.32, [255, 210, 150], 0.6); g.restore(); }
    // dust lanes
    if (o.dust !== false && !o.irregular) {
      g.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 1800 * (px / 1024); i++) {
        const arm = i % arms, f = 0.12 + Rn() * 0.8;
        const ang = arm / arms * TAU + Math.log(1 + f * 9) * wind - 0.22 + (Rn() - 0.5) * 0.18;
        const rr = f * R * 0.93;
        g.fillStyle = `rgba(30,18,12,${0.05 + Rn() * 0.07})`;
        g.beginPath(); g.arc(Math.cos(ang) * rr, Math.sin(ang) * rr, R * (0.006 + Rn() * 0.014), 0, TAU); g.fill();
      }
    }
  });
}
function drawGalaxy(c, r, n, o) {
  const big = r > 380 ? 2048 : 1024;
  const s = galaxySprite(n, big, o);
  c.save(); c.rotate(o.rot || 0); c.scale(1, o.tilt || 1);
  c.globalCompositeOperation = 'lighter';
  blit(c, s, r);
  c.restore();
}
function ellipticalDraw(col, o = {}) {
  return (c, r, t, n) => {
    c.save(); c.rotate(o.rot || 0.4); c.scale(1, o.flat || 0.75);
    c.globalCompositeOperation = 'lighter';
    glow(c, 0, 0, r, col, 0.55); glow(c, 0, 0, r * 0.45, col, 0.7); glow(c, 0, 0, r * 0.12, [255, 245, 230], 0.9);
    c.restore();
    if (o.jet) {
      c.save(); c.rotate(-0.55); c.globalCompositeOperation = 'lighter';
      const g = c.createLinearGradient(0, 0, r * 0.7, 0);
      g.addColorStop(0, 'rgba(170,200,255,0.9)'); g.addColorStop(1, 'rgba(120,150,255,0)');
      c.fillStyle = g; c.beginPath(); c.moveTo(0, -r * 0.006); c.lineTo(r * 0.7, -r * 0.02); c.lineTo(r * 0.7, r * 0.02); c.lineTo(0, r * 0.006); c.fill();
      for (let i = 1; i < 6; i++) glow(c, r * 0.1 * i, 0, r * 0.02, [170, 200, 255], 0.5 / i + 0.1);
      c.restore();
    }
  };
}

// a cloud of glowing gas built from many soft puffs
function nebulaSprite(n, px, o) {
  return sprite(n, 'neb' + px, px, (g, R) => {
    const Rn = rng(o.seed || 3);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < (o.puffs || 260); i++) {
      const a = Rn() * TAU, d = Math.pow(Rn(), o.conc || 0.7) * R * 0.85;
      const x = Math.cos(a) * d * (o.sx || 1), y = Math.sin(a) * d * (o.sy || 1);
      const col = o.cols[(Rn() * o.cols.length) | 0];
      glow(g, x, y, R * (0.05 + Rn() * 0.22) * (1 - d / R * 0.5), col, 0.08 + Rn() * 0.12);
    }
    g.globalCompositeOperation = 'source-over';
    if (o.dust) for (let i = 0; i < o.dust; i++) {
      const a = Rn() * TAU, d = Math.sqrt(Rn()) * R * 0.75;
      const x = Math.cos(a) * d, y = Math.sin(a) * d;
      const gr = g.createRadialGradient(x, y, 0, x, y, R * (0.04 + Rn() * 0.12));
      gr.addColorStop(0, 'rgba(10,5,8,0.5)'); gr.addColorStop(1, 'rgba(10,5,8,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, R * 0.16, 0, TAU); g.fill();
    }
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < (o.stars || 80); i++) {
      const a = Rn() * TAU, d = Math.sqrt(Rn()) * R * 0.9;
      g.fillStyle = `rgba(255,255,255,${0.3 + Rn() * 0.7})`; g.fillRect(Math.cos(a) * d, Math.sin(a) * d, 1.2, 1.2);
    }
  });
}
