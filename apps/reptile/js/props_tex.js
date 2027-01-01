// Canvas textures for props.js: a 4x4 leaf/flower/feather atlas and an orb-web-with-dew texture.
import * as THREE from 'three';
import { RNG } from './tex.js';

const N = 4, W = 2048, CW = W / N;
export const CELL = { paddle: 0, monstera: 1, heart: 2, caladium: 3, strap: 4, brom: 5, clover: 6, straw: 7, orchid: 8, passion: 9, moss: 10, frond: 11, feather: 12, petal: 13, spray: 14, fern: 15 };
// uv rectangle of a cell. Things are drawn with their base at the bottom of the cell (v0) and tip at the top (v1).
export function cellUV(i) { const cx = i % N, cy = Math.floor(i / N), p = 4 / W; return { u0: cx / N + p, u1: (cx + 1) / N - p, v0: 1 - (cy + 1) / N + p, v1: 1 - cy / N - p }; }

function speckle(g, r, n, cols, s0, s1) { for (let k = 0; k < n; k++) { g.fillStyle = cols[(r() * cols.length) | 0]; g.globalAlpha = .05 + r() * .12; g.beginPath(); g.arc(r() * CW, r() * CW, s0 + r() * s1, 0, 7); g.fill(); } g.globalAlpha = 1; }
// leaf outline from base (y=CW-6) to tip (y=6): half width (px) = wf(t)
function outline(g, wf, cx = CW / 2, steps = 60, wob) {
  const Y = t => CW - 6 - t * (CW - 12);
  g.beginPath(); g.moveTo(cx, Y(0));
  for (let i = 0; i <= steps; i++) { const t = i / steps; g.lineTo(cx + wf(t) * (wob ? wob(t, 1) : 1), Y(t)); }
  for (let i = steps; i >= 0; i--) { const t = i / steps; g.lineTo(cx - wf(t) * (wob ? wob(t, -1) : 1), Y(t)); }
  g.closePath();
}
function veins(g, wf, n, ang, col, lw, cx = CW / 2, curve = .5) {
  const Y = t => CW - 6 - t * (CW - 12);
  g.strokeStyle = col; g.lineWidth = lw;
  for (let k = 1; k < n; k++) { const t = k / n * .95; for (const s of [-1, 1]) { const t2 = Math.min(1, t + ang); g.beginPath(); g.moveTo(cx, Y(t)); g.quadraticCurveTo(cx + s * wf(t2) * curve, Y(t + ang * .35), cx + s * wf(t2) * .96, Y(t2)); g.stroke(); } }
}
function midrib(g, col, w0, w1, cx = CW / 2) { const gr = g.createLinearGradient(0, CW, 0, 0); gr.addColorStop(0, col); gr.addColorStop(1, col); g.fillStyle = col; g.beginPath(); g.moveTo(cx - w0, CW - 4); g.lineTo(cx - w1, 8); g.lineTo(cx + w1, 8); g.lineTo(cx + w0, CW - 4); g.fill(); }
function vgrad(g, a, b, c) { const gr = g.createLinearGradient(0, CW, 0, 0); gr.addColorStop(0, a); gr.addColorStop(.5, b); gr.addColorStop(1, c || b); return gr; }
function bleed(g, col) { g.fillStyle = col; g.globalAlpha = 4 / 255; g.fillRect(0, 0, CW, CW); g.globalAlpha = 1; }

const painters = [
  // 0 paddle: banana / heliconia / bird of paradise
  (g, r) => {
    const wf = t => CW * .47 * Math.pow(Math.sin(Math.min(1, t * 1.05) * Math.PI), .55) * (t < .06 ? t / .06 * .6 + .4 : 1);
    bleed(g, '#3c6a22'); outline(g, wf); g.save(); g.clip();
    g.fillStyle = vgrad(g, '#3d6b20', '#4a7d28', '#3f7022'); g.fillRect(0, 0, CW, CW);
    const gr = g.createLinearGradient(0, 0, CW, 0); gr.addColorStop(0, 'rgba(10,30,0,.35)'); gr.addColorStop(.45, 'rgba(255,255,200,.07)'); gr.addColorStop(.55, 'rgba(255,255,200,.07)'); gr.addColorStop(1, 'rgba(10,30,0,.35)'); g.fillStyle = gr; g.fillRect(0, 0, CW, CW);
    g.globalAlpha = .22; for (let k = 0; k < 140; k++) { const t = k / 140; g.strokeStyle = k % 5 ? '#2c5216' : '#6c9a3a'; g.lineWidth = k % 5 ? .8 : 1.4; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(CW / 2, CW - 6 - t * (CW - 12)); g.lineTo(CW / 2 + s * CW * .5, CW - 6 - (t + .07) * (CW - 12)); g.stroke(); } }
    g.globalAlpha = 1; speckle(g, r, 900, ['#1d3a0c', '#8ab050', '#5a6a20'], .5, 2);
    g.restore(); midrib(g, '#b9c98a', 7, 1.5);
    g.globalCompositeOperation = 'destination-out'; // a few tears
    for (let k = 0; k < 5; k++) { const t = .2 + r() * .7, s = r() < .5 ? -1 : 1, y = CW - 6 - t * (CW - 12); g.beginPath(); g.moveTo(CW / 2 + s * CW * .5, y - 6); g.lineTo(CW / 2 + s * (CW * .12 + r() * CW * .2), y - 40); g.lineTo(CW / 2 + s * CW * .5, y + 2); g.fill(); }
    g.globalCompositeOperation = 'source-over';
  },
  // 1 monstera
  (g, r) => {
    const wf = t => CW * .48 * Math.pow(Math.sin(Math.min(1, t * .98 + .02) * Math.PI), .7) * (1 - .25 * Math.max(0, .15 - t) / .15);
    bleed(g, '#24501a'); outline(g, wf); g.save(); g.clip();
    g.fillStyle = vgrad(g, '#23501a', '#2d5f1f', '#2a5a1c'); g.fillRect(0, 0, CW, CW); speckle(g, r, 600, ['#163a0c', '#5a8a3a'], .5, 2.5);
    veins(g, wf, 9, .08, 'rgba(170,200,120,.45)', 3); g.restore(); midrib(g, '#a8c080', 8, 2);
    g.globalCompositeOperation = 'destination-out';
    for (let k = 1; k < 9; k++) { const t = k / 9.2, y = CW - 6 - t * (CW - 12); for (const s of [-1, 1]) {
      g.beginPath(); g.moveTo(CW / 2 + s * CW * .5, y - 4); g.lineTo(CW / 2 + s * wf(t) * .5, y - 12); g.lineTo(CW / 2 + s * wf(t) * .52, y - 2); g.lineTo(CW / 2 + s * CW * .5, y + 10); g.fill();
      if (k > 1 && k < 8) { g.beginPath(); g.ellipse(CW / 2 + s * wf(t) * .25, y - 18, 9 + r() * 5, 18 + r() * 8, s * .5, 0, 7); g.fill(); } } }
    g.globalCompositeOperation = 'source-over';
  },
  // 2 heart: philodendron / elephant ear / anthurium / ivy
  (g, r) => {
    const wf = t => t < .22 ? CW * (.34 + t * .7) : CW * .5 * Math.pow(Math.max(0, 1 - (t - .22) / .78), .75) * 1.0;
    bleed(g, '#2c5a1a'); outline(g, wf); g.save(); g.clip();
    g.fillStyle = vgrad(g, '#2a5818', '#33661f', '#2e5f1c'); g.fillRect(0, 0, CW, CW); speckle(g, r, 600, ['#183c0c', '#6a9a40'], .5, 2.5);
    g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.moveTo(CW / 2, CW * .74); g.lineTo(CW / 2 - 70, CW); g.lineTo(CW / 2 + 70, CW); g.fill(); g.globalCompositeOperation = 'source-over';
    veins(g, wf, 8, .14, 'rgba(190,220,140,.5)', 3, CW / 2, .4); g.restore();
    g.fillStyle = '#b8cc90'; g.beginPath(); g.moveTo(CW / 2 - 6, CW * .75); g.lineTo(CW / 2 - 1.5, 10); g.lineTo(CW / 2 + 1.5, 10); g.lineTo(CW / 2 + 6, CW * .75); g.fill();
  },
  // 3 caladium
  (g, r) => {
    const wf = t => t < .22 ? CW * (.34 + t * .7) : CW * .5 * Math.pow(Math.max(0, 1 - (t - .22) / .78), .75);
    bleed(g, '#c07080'); outline(g, wf); g.save(); g.clip();
    g.fillStyle = '#3c6e26'; g.fillRect(0, 0, CW, CW);
    const gr = g.createRadialGradient(CW / 2, CW * .72, 10, CW / 2, CW * .6, CW * .45); gr.addColorStop(0, '#c83a50'); gr.addColorStop(.45, '#e07a8a'); gr.addColorStop(.75, '#f0d8d8'); gr.addColorStop(1, 'rgba(240,230,230,0)');
    g.fillStyle = gr; g.fillRect(0, 0, CW, CW); speckle(g, r, 300, ['#f8f0f0', '#3a6a20'], 1, 4);
    g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.moveTo(CW / 2, CW * .74); g.lineTo(CW / 2 - 70, CW); g.lineTo(CW / 2 + 70, CW); g.fill(); g.globalCompositeOperation = 'source-over';
    veins(g, wf, 8, .14, 'rgba(180,20,40,.8)', 4, CW / 2, .4); g.restore();
    g.fillStyle = '#b01c34'; g.beginPath(); g.moveTo(CW / 2 - 7, CW * .75); g.lineTo(CW / 2 - 1.5, 10); g.lineTo(CW / 2 + 1.5, 10); g.lineTo(CW / 2 + 7, CW * .75); g.fill();
  },
  // 4 strap / lanceolate: ginger, orchid leaves, bamboo, pandanus
  (g, r) => {
    const wf = t => CW * .46 * Math.pow(Math.sin(Math.min(1, t * 1.0) * Math.PI * .5 + Math.PI * .5 * Math.min(1, t)), .8) * (t < .1 ? .5 + t * 5 : 1) * (1 - Math.pow(t, 3));
    bleed(g, '#3a6a22'); outline(g, wf); g.save(); g.clip();
    g.fillStyle = vgrad(g, '#356020', '#447528', '#3c6c22'); g.fillRect(0, 0, CW, CW);
    g.globalAlpha = .25; g.strokeStyle = '#25480f'; g.lineWidth = 1; for (let k = -6; k <= 6; k++) { if (!k) continue; g.beginPath(); g.moveTo(CW / 2 + k * 18, CW); g.quadraticCurveTo(CW / 2 + k * 20, CW / 2, CW / 2 + k * 3, 8); g.stroke(); }
    g.globalAlpha = 1; speckle(g, r, 500, ['#1a3a0a', '#7aa048'], .5, 2); g.restore(); midrib(g, '#a8c078', 6, 1);
  },
  // 5 bromeliad strap: red base, spiny edge, cross banding
  (g, r) => {
    const wf = t => CW * .44 * (1 - Math.pow(t, 2.2)) * (t < .05 ? .7 + t * 6 : 1);
    bleed(g, '#6a7a2a'); outline(g, wf, CW / 2, 60, (t, s) => 1 + .05 * ((Math.floor(t * 50) % 2))); g.save(); g.clip();
    g.fillStyle = vgrad(g, '#8a1f2a', '#4c7228', '#55802c'); g.fillRect(0, 0, CW, CW);
    g.globalAlpha = .18; for (let k = 0; k < 30; k++) { g.fillStyle = k % 2 ? '#e8f0d0' : '#20400c'; g.fillRect(0, k * 17, CW, 5 + r() * 5); }
    g.globalAlpha = 1; speckle(g, r, 400, ['#1a3a0a', '#c0d090'], .5, 2); g.restore();
    g.strokeStyle = 'rgba(30,60,10,.4)'; g.lineWidth = 2; g.beginPath(); g.moveTo(CW / 2, CW); g.lineTo(CW / 2, 10); g.stroke();
  },
  // 6 clover trefoil (seen from above)
  (g, r) => {
    bleed(g, '#3c6a24');
    for (let k = 0; k < 3; k++) { g.save(); g.translate(CW / 2, CW / 2); g.rotate(k * 2.094 - Math.PI / 2); g.translate(CW * .2, 0);
      g.fillStyle = '#3d6e24'; g.beginPath(); g.moveTo(-CW * .2, 0); g.bezierCurveTo(-CW * .05, -CW * .26, CW * .3, -CW * .26, CW * .26, -CW * .03); g.lineTo(CW * .2, 0); g.lineTo(CW * .26, CW * .03); g.bezierCurveTo(CW * .3, CW * .26, -CW * .05, CW * .26, -CW * .2, 0); g.fill();
      g.strokeStyle = 'rgba(210,230,190,.55)'; g.lineWidth = 7; g.beginPath(); g.moveTo(CW * .02, -CW * .1); g.lineTo(CW * .1, 0); g.lineTo(CW * .02, CW * .1); g.stroke();
      g.strokeStyle = 'rgba(160,200,120,.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(-CW * .2, 0); g.lineTo(CW * .22, 0); g.stroke(); g.restore(); }
  },
  // 7 strawberry trifoliate, serrated
  (g, r) => {
    bleed(g, '#3a6820');
    for (let k = 0; k < 3; k++) { g.save(); g.translate(CW / 2, CW * .55); g.rotate(-Math.PI / 2 + (k - 1) * .95); const L = CW * (k === 1 ? .42 : .36), w = L * .32;
      g.fillStyle = k === 1 ? '#3b6a22' : '#36621f'; g.beginPath(); g.moveTo(0, 0);
      for (let i = 0; i <= 20; i++) { const t = i / 20, x = L * t, y = -w * Math.sin(t * Math.PI) * (i % 2 ? 1.1 : .92); g.lineTo(x, y); }
      for (let i = 20; i >= 0; i--) { const t = i / 20, x = L * t, y = w * Math.sin(t * Math.PI) * (i % 2 ? 1.1 : .92); g.lineTo(x, y); }
      g.fill(); g.strokeStyle = 'rgba(20,50,8,.6)'; g.lineWidth = 2; for (let i = 2; i < 19; i += 2) { const x = L * i / 20; g.beginPath(); g.moveTo(x * .6, 0); g.lineTo(x, -w * Math.sin(i / 20 * Math.PI) * .95); g.moveTo(x * .6, 0); g.lineTo(x, w * Math.sin(i / 20 * Math.PI) * .95); g.stroke(); }
      g.strokeStyle = 'rgba(170,200,120,.6)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(L, 0); g.stroke(); g.restore(); }
  },
  // 8 orchid flower (white/pink phalaenopsis), seen from front
  (g, r) => {
    bleed(g, '#f0d8e8'); const c = CW / 2; const pet = (a, L, w, col1, col2) => { g.save(); g.translate(c, c); g.rotate(a); const gr = g.createLinearGradient(0, 0, L, 0); gr.addColorStop(0, col1); gr.addColorStop(1, col2); g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * .3, -w, L * .9, -w * .9, L, 0); g.bezierCurveTo(L * .9, w * .9, L * .3, w, 0, 0); g.fill();
      g.strokeStyle = 'rgba(200,80,160,.25)'; g.lineWidth = 1.5; for (let k = -3; k <= 3; k++) { g.beginPath(); g.moveTo(8, 0); g.quadraticCurveTo(L * .5, k * w * .2, L * .95, k * w * .12); g.stroke(); } g.restore(); };
    pet(-Math.PI / 2, CW * .44, CW * .12, '#f4e6f0', '#fbf6fa'); pet(Math.PI * .5 - .7, CW * .42, CW * .1, '#f2e2ee', '#faf4f8'); pet(Math.PI * .5 + .7, CW * .42, CW * .1, '#f2e2ee', '#faf4f8');
    pet(-.15, CW * .46, CW * .2, '#f0d6e6', '#fcf6fa'); pet(Math.PI + .15, CW * .46, CW * .2, '#f0d6e6', '#fcf6fa');
    g.fillStyle = '#c0306a'; g.beginPath(); g.ellipse(c, c + CW * .12, CW * .08, CW * .12, 0, 0, 7); g.fill(); g.fillStyle = '#e8c040'; g.beginPath(); g.ellipse(c, c + CW * .02, CW * .04, CW * .03, 0, 0, 7); g.fill();
    g.fillStyle = '#f8f0f0'; g.beginPath(); g.ellipse(c, c - CW * .02, CW * .03, CW * .04, 0, 0, 7); g.fill();
    for (let k = 0; k < 120; k++) { const a = r() * 6.28, d = CW * (.05 + r() * .13); g.fillStyle = 'rgba(190,40,110,.5)'; g.beginPath(); g.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, 1 + r() * 2, 0, 7); g.fill(); }
  },
  // 9 passion flower
  (g, r) => {
    bleed(g, '#e8e0f0'); const c = CW / 2;
    for (let k = 0; k < 10; k++) { g.save(); g.translate(c, c); g.rotate(k / 10 * 6.283); g.fillStyle = k % 2 ? '#f2eef4' : '#dfe6d8'; g.beginPath(); g.ellipse(CW * .26, 0, CW * .22, CW * .07, 0, 0, 7); g.fill(); g.restore(); }
    for (let k = 0; k < 140; k++) { const a = k / 140 * 6.283; g.lineWidth = 2.5; const L = CW * (.3 + (k % 3) * .02);
      const gr = g.createLinearGradient(c, c, c + Math.cos(a) * L, c + Math.sin(a) * L); gr.addColorStop(0, '#3a0a3a'); gr.addColorStop(.3, '#f4f0f4'); gr.addColorStop(.5, '#6a2a8a'); gr.addColorStop(.75, '#f0eaf4'); gr.addColorStop(1, '#5a3a9a');
      g.strokeStyle = gr; g.beginPath(); g.moveTo(c, c); g.quadraticCurveTo(c + Math.cos(a + .1) * L * .6, c + Math.sin(a + .1) * L * .6, c + Math.cos(a + .05) * L, c + Math.sin(a + .05) * L); g.stroke(); }
    g.fillStyle = '#8ab040'; g.beginPath(); g.arc(c, c, CW * .06, 0, 7); g.fill();
    for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283; g.fillStyle = '#d8c040'; g.beginPath(); g.ellipse(c + Math.cos(a) * CW * .1, c + Math.sin(a) * CW * .1, CW * .035, CW * .018, a, 0, 7); g.fill(); }
    for (let k = 0; k < 3; k++) { const a = k / 3 * 6.283 + .5; g.strokeStyle = '#5a3a20'; g.lineWidth = 5; g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(a) * CW * .07, c + Math.sin(a) * CW * .07); g.stroke(); }
  },
  // 10 hanging moss strands (attachment at TOP of cell)
  (g, r) => {
    bleed(g, '#8a9a78');
    for (let k = 0; k < 120; k++) { let x = CW * (.15 + r() * .7), y = 0; const L = CW * (.4 + r() * .6), col = ['#8c9a7c', '#a4b090', '#6e7c60', '#b8c2a8'][(r() * 4) | 0];
      g.strokeStyle = col; g.lineWidth = 1 + r() * 2.2; g.beginPath(); g.moveTo(x, y); const ph = r() * 6, amp = 4 + r() * 10;
      for (let i = 1; i <= 30; i++) { const yy = L * i / 30; g.lineTo(x + Math.sin(i * .5 + ph) * amp * i / 30 + (r() - .5) * 3, yy); } g.stroke();
      g.lineWidth = .8; for (let i = 0; i < 6; i++) { const yy = r() * L, xx = x + Math.sin(yy / L * 15 + ph) * amp * yy / L; g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx + (r() - .5) * 22, yy + 8 + r() * 14); g.stroke(); } }
  },
  // 11 dry palm frond (pinnate, browns)
  (g, r) => {
    bleed(g, '#8a6a3a');
    for (let k = 0; k < 46; k++) { const t = k / 46, y = CW - 10 - t * (CW - 20), L = CW * .48 * Math.sin(Math.min(1, t * 1.1 + .1) * Math.PI) + 10;
      if (r() < .1) continue;
      for (const s of [-1, 1]) { g.save(); g.translate(CW / 2, y); g.scale(s, 1); g.rotate(-.55 - r() * .15);
        const gr = g.createLinearGradient(0, 0, L, 0); gr.addColorStop(0, '#8e6c3c'); gr.addColorStop(.7, '#a6844c'); gr.addColorStop(1, '#5a4024'); g.fillStyle = gr;
        g.beginPath(); g.moveTo(0, -3); g.quadraticCurveTo(L * .5, -9, L, -1); g.lineTo(L, 1); g.quadraticCurveTo(L * .5, 6, 0, 3); g.fill();
        g.strokeStyle = 'rgba(60,40,20,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(L, 0); g.stroke(); g.restore(); } }
    g.fillStyle = '#6a4e2c'; g.beginPath(); g.moveTo(CW / 2 - 7, CW); g.lineTo(CW / 2 - 1.5, 6); g.lineTo(CW / 2 + 1.5, 6); g.lineTo(CW / 2 + 7, CW); g.fill();
  },
  // 12 feather (white-grey, tinted per instance)
  (g, r) => {
    bleed(g, '#e0e0e0'); const c = CW / 2;
    for (let k = 0; k < 260; k++) { const t = k / 260, y = CW - 30 - t * (CW - 50), L = CW * .2 * Math.sin(Math.min(1, t * 1.1 + .05) * Math.PI * .9 + .25) * (t < .12 ? .4 : 1);
      for (const s of [-1, 1]) { const LL = L * (s < 0 ? .75 : 1.05), v = 200 + r() * 55; g.strokeStyle = `rgba(${v},${v},${v},${t < .12 ? .55 : .95})`; g.lineWidth = 1.6;
        if (r() < .015) continue; g.beginPath(); g.moveTo(c, y); g.quadraticCurveTo(c + s * LL * .5, y - 6, c + s * LL, y - 22 - L * .2); g.stroke(); } }
    const gr = g.createLinearGradient(0, CW, 0, 0); gr.addColorStop(0, '#f8f4ec'); gr.addColorStop(1, '#8a8478'); g.strokeStyle = gr; g.lineWidth = 5; g.beginPath(); g.moveTo(c, CW - 4); g.lineTo(c, 12); g.stroke();
  },
  // 13 petal (white with faint veins, tinted)
  (g, r) => {
    const wf = t => CW * .45 * Math.pow(Math.sin(Math.min(1, t * .85 + .05) * Math.PI * .62 + .2), 1.2) * (t < .1 ? .3 + t * 7 : 1);
    bleed(g, '#f0e8e8'); outline(g, wf, CW / 2, 60, (t, s) => 1 + (t > .85 ? .04 * Math.sin(t * 90) : 0)); g.save(); g.clip();
    g.fillStyle = vgrad(g, '#f6eaea', '#fbf6f4', '#ffffff'); g.fillRect(0, 0, CW, CW);
    g.strokeStyle = 'rgba(180,140,150,.25)'; g.lineWidth = 1.5; for (let k = -10; k <= 10; k++) { g.beginPath(); g.moveTo(CW / 2, CW); g.quadraticCurveTo(CW / 2 + k * 14, CW / 2, CW / 2 + k * 22, 0); g.stroke(); }
    speckle(g, r, 200, ['#e0c8c8', '#ffffff'], .5, 2); g.restore();
  },
  // 14 leaf spray: twig with small leaves (shrubs, bamboo, ivy)
  (g, r) => {
    bleed(g, '#3a6a22'); const cols = [['#4a7a26', '#2c5214'], ['#55862c', '#335c18'], ['#3e6c1e', '#264a10']];
    g.strokeStyle = '#4a3a24'; g.lineWidth = 5; g.beginPath(); g.moveTo(CW / 2, CW); g.quadraticCurveTo(CW * .46, CW / 2, CW / 2, 30); g.stroke();
    const lf = (x, y, a, L, w, col) => { g.save(); g.translate(x, y); g.rotate(a); const gr = g.createLinearGradient(0, -w, 0, w); gr.addColorStop(0, col[0]); gr.addColorStop(1, col[1]); g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * .3, -w, L * .8, -w * .6, L, 0); g.bezierCurveTo(L * .8, w * .6, L * .3, w, 0, 0); g.fill();
      g.strokeStyle = 'rgba(210,230,160,.4)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 0); g.lineTo(L, 0); g.stroke(); g.lineWidth = .8; for (let k = 1; k < 6; k++) { const px = L * k / 6.5; g.beginPath(); g.moveTo(px, 0); g.lineTo(px + L * .08, -w * .5); g.moveTo(px, 0); g.lineTo(px + L * .08, w * .5); g.stroke(); } g.restore(); };
    for (let k = 0; k < 11; k++) { const t = k / 11, y = CW - 40 - t * (CW - 90), s = k % 2 ? 1 : -1; lf(CW / 2, y, -Math.PI / 2 + s * (.75 + r() * .4), 120 + r() * 60, 34 + r() * 14, cols[(r() * 3) | 0]); }
    lf(CW / 2, 34, -Math.PI / 2, 120, 36, cols[1]);
  },
  // 15 fern frond (tree fern)
  (g, r) => {
    bleed(g, '#3e6a20'); g.strokeStyle = '#4a5a22'; g.lineWidth = 5; g.beginPath(); g.moveTo(CW / 2, CW); g.lineTo(CW / 2, 6); g.stroke();
    for (let k = 0; k < 30; k++) { const y = CW - 14 - k * 16.5, L = CW * .46 * Math.sin((k + 3) / 34 * Math.PI) + 6;
      for (const s of [-1, 1]) { g.save(); g.translate(CW / 2, y); g.scale(s, 1); g.rotate(-.3);
        g.strokeStyle = '#3e5a1c'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 0); g.lineTo(L, 0); g.stroke();
        for (let q = 1; q < 14; q++) { const x = L * q / 14, pl = 7 * Math.sin((1 - q / 14) * Math.PI * .5 + .3); g.fillStyle = (q + k) % 3 ? '#4c7e24' : '#578a2a'; g.beginPath(); g.ellipse(x, -pl * .6, 4.5, pl, -.5, 0, 7); g.fill(); g.beginPath(); g.ellipse(x, pl * .6, 4.5, pl, .5, 0, 7); g.fill(); }
        g.restore(); } }
  },
];

export function leafAtlas() {
  const c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d');
  painters.forEach((p, i) => { g.save(); g.translate((i % N) * CW, Math.floor(i / N) * CW); g.beginPath(); g.rect(0, 0, CW, CW); g.clip(); p(g, RNG(100 + i)); g.restore(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// orb web with dew; anchor threads run to the four corners
export function webTexture() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), r = RNG(77), cx = S / 2, cy = S * .47;
  g.fillStyle = 'rgba(230,235,240,0.016)'; g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(235,240,245,.85)'; g.lineWidth = 1.1;
  const corners = [[2, 2], [S - 2, 4], [S - 3, S - 2], [3, S - 4]];
  const frame = []; for (let k = 0; k < 7; k++) { const a = k / 7 * 6.283 + .2, d = S * (.36 + r() * .08); frame.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d]); }
  g.beginPath(); frame.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.stroke();
  for (const [x, y] of corners) { let best = frame[0], bd = 1e9; for (const f of frame) { const d = Math.hypot(f[0] - x, f[1] - y); if (d < bd) { bd = d; best = f; } } g.beginPath(); g.moveTo(best[0], best[1]); g.lineTo(x, y); g.stroke(); }
  const NS = 28, spokes = []; for (let k = 0; k < NS; k++) { const a = k / NS * 6.283 + (r() - .5) * .08; let lo = 0, hi = S; // spoke hits frame polygon: approximate by radius
    const d = S * .38; spokes.push([a, d]); g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d); g.stroke(); }
  g.lineWidth = .9; let rad = 14; const pts = [];
  while (rad < S * .37) { for (let k = 0; k < NS; k++) { const [a] = spokes[k], [a2] = spokes[(k + 1) % NS], r1 = rad + k / NS * 7, r2 = rad + (k + 1) / NS * 7;
      const x1 = cx + Math.cos(a) * r1, y1 = cy + Math.sin(a) * r1, x2 = cx + Math.cos(a2) * r2, y2 = cy + Math.sin(a2) * r2;
      g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo((x1 + x2) / 2 - Math.cos((a + a2) / 2) * 1.5, (y1 + y2) / 2 - Math.sin((a + a2) / 2) * 1.5, x2, y2); g.stroke();
      if (r() < .45) pts.push([x1 + (x2 - x1) * r(), y1 + (y2 - y1) * r()]); }
    rad += 7; }
  g.fillStyle = 'rgba(240,240,240,.7)'; g.beginPath(); g.arc(cx, cy, 10, 0, 7); g.fill();
  for (const [x, y] of pts) { const s = .8 + r() * r() * 3.2; const gr = g.createRadialGradient(x - s * .3, y - s * .3, 0, x, y, s); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.5, 'rgba(200,215,225,.85)'); gr.addColorStop(1, 'rgba(120,140,150,.6)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
