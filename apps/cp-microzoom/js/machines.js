'use strict';
// Spacecraft, the Moon lander, a Mars rover and black holes.

function blackHole(c, r, t, tilt) {
  // r = event horizon radius on screen. Shadow ≈ 2.6× wider; the glowing ring is light bent around it.
  c.globalCompositeOperation = 'lighter';
  glow(c, 0, 0, r * 3.6, [255, 120, 40], 0.25);
  c.globalCompositeOperation = 'source-over';
  const R = r * 2.6;
  c.save(); c.scale(1, 1);
  for (let i = 0; i < 14; i++) {
    const k = i / 14, a0 = t * 0.4 + i * 1.1;
    c.strokeStyle = `rgba(255,${150 + k * 80 | 0},${60 + k * 60 | 0},${0.12 + 0.16 * (1 - k)})`; c.lineWidth = R * 0.18 * (1 - k * 0.5);
    c.beginPath(); c.arc(0, 0, R * (1.05 + k * 0.25), a0, a0 + 4); c.stroke();
  }
  // brighter at the bottom (Doppler beaming)
  const g = c.createLinearGradient(0, -R, 0, R);
  g.addColorStop(0, 'rgba(255,140,40,0.45)'); g.addColorStop(1, 'rgba(255,230,160,1)');
  c.strokeStyle = g; c.lineWidth = R * 0.22; c.beginPath(); c.arc(0, 0, R * 1.1, 0, TAU); c.stroke();
  c.restore();
  // accretion disc crossing in front
  c.save(); c.scale(1, 0.18 * tilt + 0.05);
  const dg = c.createRadialGradient(0, 0, R * 1.2, 0, 0, R * 3.2);
  dg.addColorStop(0, 'rgba(255,220,150,0.8)'); dg.addColorStop(1, 'rgba(255,90,20,0)');
  c.fillStyle = dg; c.beginPath(); c.arc(0, 0, R * 3.2, 0, TAU); c.arc(0, 0, R * 1.15, 0, TAU, true); c.fill();
  c.restore();
  const sg = c.createRadialGradient(0, 0, R * 0.7, 0, 0, R);
  sg.addColorStop(0, '#000'); sg.addColorStop(1, 'rgba(0,0,0,0.85)');
  c.fillStyle = sg; c.beginPath(); c.arc(0, 0, R * 0.98, 0, TAU); c.fill();
  if (r > 25 && r < md() * 2) { c.strokeStyle = 'rgba(255,255,255,0.25)'; c.setLineDash([4, 6]); c.lineWidth = 1; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); c.setLineDash([]);
    if (r > 60) { c.fillStyle = 'rgba(255,255,255,0.55)'; c.font = '12px -apple-system, sans-serif'; c.textAlign = 'center'; c.fillText('event horizon', 0, -r - 6); } }
}

function panel(c, x, y, w, h) {
  const g = c.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, '#2a3f7a'); g.addColorStop(0.5, '#4664b0'); g.addColorStop(1, '#1d2d5c');
  c.fillStyle = g; c.fillRect(x, y, w, h);
  c.strokeStyle = 'rgba(200,210,255,0.35)'; c.lineWidth = Math.max(0.5, w * 0.02);
  const n = 6; for (let i = 1; i < n; i++) { c.beginPath(); c.moveTo(x + w * i / n, y); c.lineTo(x + w * i / n, y + h); c.stroke(); }
}
function drawISS(c, r) {
  const k = r;
  c.fillStyle = '#ccc'; c.fillRect(-k * 0.9, -k * 0.02, k * 1.8, k * 0.04); // truss
  for (const sx of [-1, 1]) for (const side of [-1, 1]) for (const m of [0.55, 0.8]) panel(c, sx * k * m - k * 0.06, side > 0 ? k * 0.04 : -k * 0.4, k * 0.12, k * 0.36);
  for (const [x, y, w, h] of [[-0.05, -0.25, 0.1, 0.5], [-0.25, -0.05, 0.5, 0.1], [-0.05, 0.25, 0.1, 0.2]]) {
    const g = c.createLinearGradient(x * k, 0, (x + w) * k, 0); g.addColorStop(0, '#9a9a9a'); g.addColorStop(0.5, '#f4f4f4'); g.addColorStop(1, '#8a8a8a');
    c.fillStyle = g; c.beginPath(); c.roundRect(x * k, y * k, w * k, h * k, k * 0.03); c.fill();
  }
  c.fillStyle = '#ddd'; for (const sx of [-1, 1]) c.fillRect(sx * k * 0.3 - k * 0.04, -k * 0.12, k * 0.08, k * 0.24);
}
function drawProbe(c, r) {
  const k = r;
  c.strokeStyle = '#bbb'; c.lineWidth = Math.max(1, k * 0.02);
  c.beginPath(); c.moveTo(0, 0); c.lineTo(k * 0.9, k * 0.3); c.moveTo(0, 0); c.lineTo(-k * 0.6, k * 0.5); c.moveTo(0, 0); c.lineTo(-k * 0.2, -k * 0.95); c.stroke();
  c.fillStyle = '#c9a548'; c.fillRect(-k * 0.12, -k * 0.08, k * 0.24, k * 0.18);
  const g = c.createRadialGradient(-k * 0.1, -k * 0.1, 0, 0, 0, k * 0.5); g.addColorStop(0, '#fff'); g.addColorStop(1, '#999');
  c.fillStyle = g; c.beginPath(); c.arc(0, -k * 0.05, k * 0.5, 0, TAU); c.fill();
  c.strokeStyle = '#777'; c.lineWidth = k * 0.02; c.beginPath(); c.arc(0, -k * 0.05, k * 0.5, 0, TAU); c.stroke();
  disc(c, 0, -k * 0.05, k * 0.05, '#666');
  disc(c, k * 0.05, k * 0.12, k * 0.06, '#d4af37');
}
function drawRover(c, r) {
  const k = r;
  c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(-k * 0.65, -k * 0.5, k * 1.4, k * 1.1);
  for (const sx of [-1, 1]) for (const y of [-0.45, 0, 0.45]) { disc(c, sx * k * 0.58, y * k, k * 0.13, '#333'); disc(c, sx * k * 0.58, y * k, k * 0.06, '#888'); }
  c.fillStyle = '#e8e8e8'; c.fillRect(-k * 0.45, -k * 0.4, k * 0.9, k * 0.8);
  c.fillStyle = '#c9c9c9'; c.fillRect(-k * 0.45, k * 0.1, k * 0.9, k * 0.3);
  c.fillStyle = '#b8a070'; c.fillRect(-k * 0.2, k * 0.42, k * 0.4, k * 0.25);
  c.strokeStyle = '#ddd'; c.lineWidth = k * 0.06; c.beginPath(); c.moveTo(k * 0.3, -k * 0.3); c.lineTo(k * 0.3, -k * 0.75); c.stroke();
  c.fillStyle = '#eee'; c.fillRect(k * 0.18, -k * 0.85, k * 0.24, k * 0.14); disc(c, k * 0.24, -k * 0.78, k * 0.04, '#235');
  c.strokeStyle = '#999'; c.lineWidth = k * 0.05; c.beginPath(); c.moveTo(-k * 0.4, -k * 0.3); c.lineTo(-k * 0.75, -k * 0.65); c.stroke();
}
function drawJWST(c, r) {
  const k = r;
  c.fillStyle = 'rgba(200,170,230,0.85)';
  for (let i = 0; i < 5; i++) { const s = 1 - i * 0.04; c.beginPath(); c.moveTo(-k * 0.95 * s, 0); c.lineTo(-k * 0.3 * s, -k * 0.55 * s); c.lineTo(k * 0.3 * s, -k * 0.55 * s); c.lineTo(k * 0.95 * s, 0); c.lineTo(k * 0.3 * s, k * 0.55 * s); c.lineTo(-k * 0.3 * s, k * 0.55 * s); c.closePath(); c.globalAlpha = 0.25 + i * 0.15; c.fill(); }
  c.globalAlpha = 1;
  const hx = k * 0.085, hy = hx * Math.sqrt(3) / 2;
  const cells = [[0, 0]]; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + Math.PI / 6; cells.push([Math.cos(a) * hy * 2, Math.sin(a) * hy * 2]); } for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + Math.PI / 6; const d = i % 2 ? hy * 2 * Math.sqrt(3) : hy * 4; cells.push([Math.cos(a) * d, Math.sin(a) * d]); }
  for (const [x, y] of cells.slice(1)) {
    c.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; c.lineTo(x + Math.cos(a) * hx * 0.95, y + Math.sin(a) * hx * 0.95); } c.closePath();
    const g = c.createLinearGradient(x - hx, y - hx, x + hx, y + hx); g.addColorStop(0, '#ffe9a0'); g.addColorStop(0.5, '#d4a020'); g.addColorStop(1, '#8a6008');
    c.fillStyle = g; c.fill();
  }
  c.strokeStyle = '#333'; c.lineWidth = Math.max(1, k * 0.015); c.beginPath(); c.moveTo(-k * 0.2, -k * 0.3); c.lineTo(0, -k * 0.05); c.lineTo(k * 0.2, -k * 0.3); c.stroke();
}
function drawLander(c, r) {
  const k = r;
  // regolith with footprints
  const R = rng(11);
  c.fillStyle = 'rgba(80,80,80,0.5)';
  for (let i = 0; i < 40; i++) { const a = R() * TAU, d = k * (0.6 + R() * 0.35); c.save(); c.translate(Math.cos(a) * d, Math.sin(a) * d); c.rotate(a); c.fillRect(-k * 0.015, -k * 0.03, k * 0.03, k * 0.06); c.restore(); }
  c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(k * 0.12, k * 0.12, k * 0.5, k * 0.45, 0, 0, TAU); c.fill();
  c.strokeStyle = '#c8c8c8'; c.lineWidth = k * 0.025;
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + Math.PI / 4; c.beginPath(); c.moveTo(Math.cos(a) * k * 0.2, Math.sin(a) * k * 0.2); c.lineTo(Math.cos(a) * k * 0.48, Math.sin(a) * k * 0.48); c.stroke(); disc(c, Math.cos(a) * k * 0.48, Math.sin(a) * k * 0.48, k * 0.05, '#bbb'); }
  c.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + Math.PI / 8; c.lineTo(Math.cos(a) * k * 0.27, Math.sin(a) * k * 0.27); } c.closePath();
  const g = c.createLinearGradient(-k * 0.3, -k * 0.3, k * 0.3, k * 0.3); g.addColorStop(0, '#fff2a8'); g.addColorStop(0.4, '#d9a830'); g.addColorStop(0.7, '#8a5a10'); g.addColorStop(1, '#e6c050');
  c.fillStyle = g; c.fill();
  c.strokeStyle = 'rgba(80,50,0,0.5)'; c.lineWidth = Math.max(0.5, k * 0.006); for (let i = 0; i < 10; i++) { c.beginPath(); c.moveTo(-k * 0.25 + i * k * 0.05, -k * 0.25); c.lineTo(-k * 0.2 + i * k * 0.04, k * 0.25); c.stroke(); }
  // flag
  c.strokeStyle = '#ddd'; c.lineWidth = k * 0.012; c.beginPath(); c.moveTo(k * 0.65, -k * 0.2); c.lineTo(k * 0.65, -k * 0.45); c.stroke();
  c.fillStyle = '#fff'; c.fillRect(k * 0.65, -k * 0.45, k * 0.2, k * 0.12);
  for (let i = 0; i < 4; i++) { c.fillStyle = '#c33'; c.fillRect(k * 0.65, -k * 0.45 + i * k * 0.03, k * 0.2, k * 0.015); }
  c.fillStyle = '#336'; c.fillRect(k * 0.65, -k * 0.45, k * 0.08, k * 0.06);
}
