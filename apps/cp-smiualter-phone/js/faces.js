'use strict';
// Shaded, lit portraits (drawn at 100x100 and scaled). Realistic proportions, soft light from upper-left.
const FACES = {
  mom: { skin: '#e8b996', hair: '#4a2c1c', style: 'bun', shirt: '#7a3d52', lip: '#a8515a', iris: '#5a3a22', lashes: true, ear: '#e8d27a', age: 0.35 },
  dad: { skin: '#d9a57f', hair: '#2b2622', style: 'short', shirt: '#2f4f73', iris: '#3a4a5a', beard: true, age: 0.4 },
  grandma: { skin: '#efcfb6', hair: '#d9d9de', style: 'curly', shirt: '#6f5a8f', iris: '#4a6a7a', glasses: true, lip: '#b0667a', lashes: true, age: 0.9 },
  you: { skin: '#e2b590', hair: '#211a16', style: 'messy', shirt: '#2f5d48', iris: '#4a3222', hood: true, age: 0 },
  jayden: { skin: '#8a5a3c', hair: '#141110', style: 'short', shirt: '#b8621f', iris: '#2a1a10', age: 0 },
  mia: { skin: '#eec4a3', hair: '#9c4a26', style: 'long', shirt: '#524a9a', iris: '#3a6a3a', lashes: true, age: 0 },
  henderson: { skin: '#e6b89a', hair: '#cfcfcf', style: 'bald', shirt: '#56693a', iris: '#4a5a6a', glasses: true, mustache: true, age: 1 },
  karen: { skin: '#f0cdb0', hair: '#d4b061', style: 'bob', shirt: '#2a8a86', lip: '#b8465e', iris: '#3a5a8a', lashes: true, age: 0.4 },
};
function drawFace(ctx, who, mood = 'neutral', Sz = 96, o = {}) {
  ctx.save();
  const k = Sz / 100; ctx.scale(k, k);
  ctx.beginPath(); ctx.rect(0, 0, 100, 100); ctx.clip();
  if (who === 'biscuit') { drawDogFace(ctx, mood); ctx.restore(); return; }
  const f = FACES[who] || FACES.you, P = Paint, sh = P.shade;
  // backdrop: soft room blur
  const bgc = mood === 'angry' || mood === 'furious' || mood === 'yell' ? ['#5a3434', '#2a1616'] : mood === 'happy' ? ['#4a5a48', '#1e261e'] : ['#4a4552', '#1e1b24'];
  if (!o.nobg) { ctx.fillStyle = P.rad(ctx, 30, 20, 5, 110, [[0, bgc[0]], [1, bgc[1]]]); ctx.fillRect(0, 0, 100, 100); }
  // shoulders / clothing with fold shading
  ctx.fillStyle = P.lin(ctx, 0, 80, 100, 100, [[0, sh(f.shirt, 25)], [0.6, f.shirt], [1, sh(f.shirt, -35)]]);
  ctx.beginPath(); ctx.moveTo(6, 100); ctx.quadraticCurveTo(10, 82, 36, 78); ctx.lineTo(64, 78); ctx.quadraticCurveTo(90, 82, 94, 100); ctx.fill();
  if (f.hood) { ctx.fillStyle = sh(f.shirt, -20); ctx.beginPath(); ctx.moveTo(26, 82); ctx.quadraticCurveTo(50, 96, 74, 82); ctx.quadraticCurveTo(50, 90, 26, 82); ctx.fill(); ctx.strokeStyle = '#ddd8'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(44, 86); ctx.lineTo(43, 98); ctx.moveTo(56, 86); ctx.lineTo(57, 98); ctx.stroke(); }
  // hair (back layer)
  const hairG = P.lin(ctx, 20, 10, 80, 90, [[0, sh(f.hair, 35)], [0.5, f.hair], [1, sh(f.hair, -25)]]);
  ctx.fillStyle = hairG;
  if (f.style === 'long') { ctx.beginPath(); ctx.moveTo(22, 40); ctx.quadraticCurveTo(18, 88, 30, 92); ctx.lineTo(70, 92); ctx.quadraticCurveTo(82, 88, 78, 40); ctx.quadraticCurveTo(50, 8, 22, 40); ctx.fill(); }
  if (f.style === 'bob') { ctx.beginPath(); ctx.moveTo(22, 44); ctx.quadraticCurveTo(20, 74, 30, 76); ctx.lineTo(70, 76); ctx.quadraticCurveTo(80, 74, 78, 44); ctx.quadraticCurveTo(50, 8, 22, 44); ctx.fill(); }
  if (f.style === 'bun') { ctx.beginPath(); ctx.ellipse(52, 13, 13, 10, 0, 0, 7); ctx.fill(); }
  // neck with shadow under jaw
  ctx.fillStyle = P.lin(ctx, 0, 66, 0, 82, [[0, sh(f.skin, -45)], [1, sh(f.skin, -15)]]);
  ctx.fillRect(42, 64, 16, 18);
  // ears
  ctx.fillStyle = sh(f.skin, -12);
  ctx.beginPath(); ctx.ellipse(28, 50, 3.6, 7, -0.1, 0, 7); ctx.ellipse(72, 50, 3.6, 7, 0.1, 0, 7); ctx.fill();
  if (f.ear) { ctx.fillStyle = P.rad(ctx, 27, 58, 0, 3, [[0, '#fff6c8'], [1, f.ear]]); ctx.beginPath(); ctx.arc(28, 58.5, 1.8, 0, 7); ctx.arc(72, 58.5, 1.8, 0, 7); ctx.fill(); }
  // head: oval jaw, lit from upper-left
  ctx.fillStyle = P.rad(ctx, 42, 38, 4, 38, [[0, sh(f.skin, 22)], [0.55, f.skin], [1, sh(f.skin, -40)]], 50, 50);
  ctx.beginPath(); ctx.moveTo(28, 44); ctx.bezierCurveTo(27, 20, 73, 20, 72, 44); ctx.bezierCurveTo(72, 60, 64, 72, 50, 74); ctx.bezierCurveTo(36, 72, 28, 60, 28, 44); ctx.fill();
  // cheek warmth
  ctx.fillStyle = 'rgba(210,90,80,0.12)'; ctx.beginPath(); ctx.ellipse(37, 58, 6, 4, 0, 0, 7); ctx.ellipse(63, 58, 6, 4, 0, 0, 7); ctx.fill();
  // age lines
  if (f.age > 0.3) { ctx.strokeStyle = `rgba(90,50,30,${f.age * 0.25})`; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(40, 61); ctx.quadraticCurveTo(38, 66, 41, 69); ctx.moveTo(60, 61); ctx.quadraticCurveTo(62, 66, 59, 69); ctx.stroke(); }
  if (f.age > 0.8) { ctx.beginPath(); ctx.moveTo(38, 32); ctx.lineTo(62, 32); ctx.moveTo(40, 35); ctx.lineTo(60, 35); ctx.stroke(); }
  // expression table
  const M = {
    neutral: { bl: 0, br: 0, by: 0, lid: 0.15, mouth: 'line' }, happy: { bl: -2, br: -2, by: -2, lid: 0.25, mouth: 'smile', cheek: 1 },
    annoyed: { bl: 3, br: 3, by: 1.5, lid: 0.5, mouth: 'flat' }, angry: { bl: 6, br: 6, by: 2.5, lid: 0.35, mouth: 'frown' },
    furious: { bl: 8, br: 8, by: 3, lid: 0.25, mouth: 'yell' }, yell: { bl: 7, br: 7, by: 2, lid: 0.1, mouth: 'yell' },
    shock: { bl: -3, br: -3, by: -4, lid: -0.1, mouth: 'o' }, sad: { bl: -4, br: -4, by: -1, lid: 0.35, mouth: 'frown', sad: 1 },
    sus: { bl: 4, br: -3, by: 0, lid: 0.55, mouth: 'side' },
  }[mood] || { bl: 0, br: 0, by: 0, lid: 0.15, mouth: 'line' };
  // eye sockets shading
  ctx.fillStyle = 'rgba(80,40,30,0.13)'; ctx.beginPath(); ctx.ellipse(40, 46, 8, 5, 0, 0, 7); ctx.ellipse(60, 46, 8, 5, 0, 0, 7); ctx.fill();
  for (const ex of [40, 60]) {
    ctx.save(); ctx.beginPath(); ctx.ellipse(ex, 47, 5.6, 3.3, 0, 0, 7); ctx.clip();
    ctx.fillStyle = '#f4efe9'; ctx.fillRect(ex - 6, 43, 12, 8);
    const look = o.look != null ? o.look * 2.4 : mood === 'sus' ? 1.5 : 0;
    ctx.fillStyle = P.rad(ctx, ex + look, 47, 0.5, 3, [[0, '#111'], [0.35, '#111'], [0.4, f.iris], [1, sh(f.iris, -30)]]);
    ctx.beginPath(); ctx.arc(ex + look, 47, 2.9, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex + look - 1, 46, 0.9, 0, 7); ctx.fill();
    // upper lid
    ctx.fillStyle = sh(f.skin, -8); ctx.fillRect(ex - 6, 43.7 - 0.2, 12, 6.6 * Math.max(0, M.lid));
    ctx.restore();
    ctx.strokeStyle = f.lashes ? '#1a100a' : 'rgba(60,30,20,.7)'; ctx.lineWidth = f.lashes ? 1.3 : 0.9;
    ctx.beginPath(); ctx.ellipse(ex, 47 + 6.6 * Math.max(0, M.lid) * 0.5, 5.8, 3.4 - 6.6 * Math.max(0, M.lid) * 0.5, 0, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  }
  // brows
  ctx.strokeStyle = f.style === 'bald' ? '#b8b0a8' : sh(f.hair, -5); ctx.lineWidth = f.age > 0.8 ? 1.8 : 2.4; ctx.lineCap = 'round';
  ctx.beginPath();
  if (M.sad) { ctx.moveTo(34, 41 + M.by); ctx.quadraticCurveTo(40, 38 + M.by, 46, 38 + M.by); ctx.moveTo(54, 38 + M.by); ctx.quadraticCurveTo(60, 38 + M.by, 66, 41 + M.by); }
  else { ctx.moveTo(33.5, 40 + M.by - M.bl / 2); ctx.quadraticCurveTo(40, 38 + M.by - M.bl / 3, 46.5, 40 + M.by + M.bl / 2); ctx.moveTo(53.5, 40 + M.by + M.br / 2); ctx.quadraticCurveTo(60, 38 + M.by - M.br / 3, 66.5, 40 + M.by - M.br / 2); }
  ctx.stroke();
  if (M.bl > 4) { ctx.strokeStyle = 'rgba(90,40,30,.35)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(48.5, 40); ctx.lineTo(49.2, 44); ctx.moveTo(51.5, 40); ctx.lineTo(50.8, 44); ctx.stroke(); }
  // nose: shadow side + nostrils
  ctx.fillStyle = 'rgba(110,55,35,0.22)'; ctx.beginPath(); ctx.moveTo(50, 48); ctx.quadraticCurveTo(53, 55, 54, 59); ctx.quadraticCurveTo(50, 61, 47, 59); ctx.quadraticCurveTo(51, 56, 50, 48); ctx.fill();
  ctx.fillStyle = 'rgba(70,30,20,0.45)'; ctx.beginPath(); ctx.ellipse(47.5, 59.3, 1.3, 0.8, 0.3, 0, 7); ctx.ellipse(52.5, 59.3, 1.3, 0.8, -0.3, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.ellipse(49, 54, 0.9, 3, 0, 0, 7); ctx.fill();
  // mouth
  const lip = f.lip || sh(f.skin, -45);
  ctx.lineCap = 'round';
  if (M.mouth === 'smile') { ctx.fillStyle = '#5a2020'; ctx.beginPath(); ctx.moveTo(43, 64); ctx.quadraticCurveTo(50, 71, 57, 64); ctx.quadraticCurveTo(50, 66, 43, 64); ctx.fill(); ctx.fillStyle = '#f2ece4'; ctx.beginPath(); ctx.moveTo(44.5, 64.4); ctx.quadraticCurveTo(50, 66.5, 55.5, 64.4); ctx.quadraticCurveTo(50, 65.2, 44.5, 64.4); ctx.fill(); ctx.strokeStyle = lip; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(43, 64); ctx.quadraticCurveTo(50, 71.5, 57, 64); ctx.stroke(); }
  else if (M.mouth === 'o') { ctx.fillStyle = '#3a1414'; ctx.beginPath(); ctx.ellipse(50, 66, 3.5, 4.5, 0, 0, 7); ctx.fill(); ctx.strokeStyle = lip; ctx.lineWidth = 1.6; ctx.stroke(); }
  else if (M.mouth === 'yell') { ctx.fillStyle = '#3a1414'; ctx.beginPath(); ctx.moveTo(42, 64); ctx.quadraticCurveTo(50, 60, 58, 64); ctx.quadraticCurveTo(58, 72, 50, 72); ctx.quadraticCurveTo(42, 72, 42, 64); ctx.fill(); ctx.fillStyle = '#eee8e0'; ctx.fillRect(44.5, 62.8, 11, 1.8); ctx.fillStyle = '#b44'; ctx.beginPath(); ctx.ellipse(50, 70, 4, 1.8, 0, 0, 7); ctx.fill(); ctx.strokeStyle = lip; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(42, 64); ctx.quadraticCurveTo(50, 60, 58, 64); ctx.quadraticCurveTo(58, 72, 50, 72); ctx.quadraticCurveTo(42, 72, 42, 64); ctx.stroke(); }
  else {
    const y = 65, curve = M.mouth === 'frown' ? -2.2 : M.mouth === 'flat' ? 0 : 0.8;
    ctx.fillStyle = lip; ctx.beginPath(); ctx.moveTo(43.5, y); ctx.quadraticCurveTo(47, y - 1.8, 50, y - 1); ctx.quadraticCurveTo(53, y - 1.8, 56.5, y); ctx.quadraticCurveTo(50, y + 3.2 + curve, 43.5, y); ctx.fill();
    ctx.strokeStyle = 'rgba(70,25,20,.8)'; ctx.lineWidth = 0.9;
    ctx.beginPath();
    if (M.mouth === 'side') { ctx.moveTo(44, y + 0.5); ctx.quadraticCurveTo(51, y + 1, 57, y - 1.5); }
    else { ctx.moveTo(43.5, y + (curve < 0 ? 1 : 0)); ctx.quadraticCurveTo(50, y + curve, 56.5, y + (curve < 0 ? 1 : 0)); }
    ctx.stroke();
  }
  if (f.beard) { ctx.fillStyle = 'rgba(40,32,28,0.55)'; ctx.beginPath(); ctx.moveTo(30, 54); ctx.bezierCurveTo(32, 74, 44, 76, 50, 76); ctx.bezierCurveTo(56, 76, 68, 74, 70, 54); ctx.bezierCurveTo(66, 66, 58, 62, 50, 62); ctx.bezierCurveTo(42, 62, 34, 66, 30, 54); ctx.fill(); }
  if (f.mustache) { ctx.fillStyle = P.lin(ctx, 0, 60, 0, 64, [[0, '#eee'], [1, '#aaa']]); ctx.beginPath(); ctx.moveTo(50, 61); ctx.quadraticCurveTo(42, 59, 40, 64); ctx.quadraticCurveTo(45, 62.5, 50, 63); ctx.quadraticCurveTo(55, 62.5, 60, 64); ctx.quadraticCurveTo(58, 59, 50, 61); ctx.fill(); }
  // hair (front layer)
  ctx.fillStyle = hairG;
  ctx.beginPath();
  if (f.style === 'bald') { ctx.moveTo(28, 50); ctx.quadraticCurveTo(26, 36, 32, 32); ctx.lineTo(33, 46); ctx.closePath(); ctx.moveTo(72, 50); ctx.quadraticCurveTo(74, 36, 68, 32); ctx.lineTo(67, 46); ctx.closePath(); }
  else if (f.style === 'curly') { for (let i = 0; i < 11; i++) { const a = Math.PI + i / 10 * Math.PI; const x = 50 + Math.cos(a) * 25, y = 36 + Math.sin(a) * 18; ctx.moveTo(x + 7, y); ctx.arc(x, y, 7, 0, 7); } }
  else if (f.style === 'messy') { ctx.moveTo(27, 46); ctx.bezierCurveTo(22, 14, 78, 12, 73, 46); ctx.lineTo(70, 34); ctx.quadraticCurveTo(66, 38, 62, 31); ctx.quadraticCurveTo(58, 37, 52, 30); ctx.quadraticCurveTo(46, 38, 40, 31); ctx.quadraticCurveTo(35, 38, 31, 33); ctx.closePath(); }
  else if (f.style === 'short') { ctx.moveTo(27.5, 42); ctx.bezierCurveTo(26, 16, 74, 16, 72.5, 42); ctx.quadraticCurveTo(70, 30, 60, 29); ctx.quadraticCurveTo(46, 27, 34, 31); ctx.quadraticCurveTo(29, 34, 27.5, 42); }
  else if (f.style === 'bun') { ctx.moveTo(27.5, 46); ctx.bezierCurveTo(24, 16, 76, 16, 72.5, 46); ctx.quadraticCurveTo(68, 30, 50, 29); ctx.quadraticCurveTo(34, 30, 27.5, 46); }
  else { ctx.moveTo(26, 50); ctx.bezierCurveTo(22, 14, 78, 14, 74, 50); ctx.quadraticCurveTo(70, 30, 56, 28); ctx.quadraticCurveTo(40, 34, 30, 34); ctx.quadraticCurveTo(27, 40, 26, 50); }
  ctx.fill();
  // hair strands highlight
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 0.7;
  for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.moveTo(34 + i * 4, 26 + (i % 2)); ctx.quadraticCurveTo(38 + i * 4, 22, 44 + i * 4, 25); ctx.stroke(); }
  if (f.glasses) { ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 1.3; ctx.beginPath(); P.rr(ctx, 33, 42.5, 14, 9.5, 3); ctx.stroke(); ctx.beginPath(); P.rr(ctx, 53, 42.5, 14, 9.5, 3); ctx.stroke(); ctx.beginPath(); ctx.moveTo(47, 46); ctx.quadraticCurveTo(50, 44.5, 53, 46); ctx.moveTo(33, 46); ctx.lineTo(28.5, 45); ctx.moveTo(67, 46); ctx.lineTo(71.5, 45); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.fillRect(35, 43.5, 4, 7); ctx.fillRect(55, 43.5, 4, 7); }
  if (mood === 'angry' || mood === 'furious' || mood === 'yell') { ctx.fillStyle = 'rgba(220,40,40,0.16)'; ctx.beginPath(); ctx.ellipse(50, 50, 24, 26, 0, 0, 7); ctx.fill(); }
  if (mood === 'sad') { ctx.fillStyle = 'rgba(190,220,255,.7)'; ctx.beginPath(); ctx.ellipse(37, 53, 0.9, 1.8, 0, 0, 7); ctx.fill(); }
  // film grain + light falloff
  if (o.nobg) { ctx.restore(); return; }
  Paint.grain(ctx, 0, 0, 100, 100, 0.05, 3);
  ctx.fillStyle = Paint.rad(ctx, 50, 45, 30, 75, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.45)']]); ctx.fillRect(0, 0, 100, 100);
  ctx.restore();
}
function drawDogFace(ctx, mood) {
  const P = Paint;
  ctx.fillStyle = P.rad(ctx, 30, 20, 5, 110, [[0, '#4a4552'], [1, '#1e1b24']]); ctx.fillRect(0, 0, 100, 100);
  ctx.fillStyle = P.rad(ctx, 42, 40, 4, 40, [[0, '#e0a868'], [0.6, '#c08448'], [1, '#6e4520']], 50, 55);
  ctx.beginPath(); ctx.ellipse(50, 56, 28, 30, 0, 0, 7); ctx.fill();
  ctx.fillStyle = P.lin(ctx, 0, 30, 0, 90, [[0, '#8a5a2a'], [1, '#4a2e14']]);
  ctx.beginPath(); ctx.ellipse(22, 50, 9, 22, 0.25, 0, 7); ctx.ellipse(78, 50, 9, 22, -0.25, 0, 7); ctx.fill();
  ctx.fillStyle = P.rad(ctx, 50, 68, 2, 18, [[0, '#f6e0c0'], [1, '#d8b088']]); ctx.beginPath(); ctx.ellipse(50, 70, 15, 12, 0, 0, 7); ctx.fill();
  for (const ex of [39, 61]) { ctx.fillStyle = P.rad(ctx, ex - 1, 47, 0.5, 5, [[0, '#4a2a10'], [0.6, '#1a0e06'], [1, '#000']]); ctx.beginPath(); ctx.arc(ex, 48, 4.2, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex - 1.3, 46.6, 1.1, 0, 7); ctx.fill(); }
  ctx.fillStyle = P.rad(ctx, 48, 60, 0.5, 7, [[0, '#555'], [1, '#111']]); ctx.beginPath(); ctx.ellipse(50, 62, 6, 4.2, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = '#3a2210'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(50, 66); ctx.lineTo(50, 71); ctx.quadraticCurveTo(45, 75, 42, 72); ctx.moveTo(50, 71); ctx.quadraticCurveTo(55, 75, 58, 72); ctx.stroke();
  if (mood === 'happy') { ctx.fillStyle = P.lin(ctx, 0, 72, 0, 86, [[0, '#e87a8a'], [1, '#b84a5a']]); ctx.beginPath(); ctx.ellipse(52, 79, 5, 7, 0.1, 0, Math.PI); ctx.fill(); }
  Paint.grain(ctx, 0, 0, 100, 100, 0.05, 4);
}
