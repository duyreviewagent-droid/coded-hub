'use strict';
// Every character and object is drawn with canvas paths here. Units are relative to a size "s".
const ART = (() => {
  const TAU = Math.PI * 2;
  function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function mix(hex, to, a) { const c = rgb(hex), d = rgb(to); return `rgb(${c.map((v, i) => Math.round(v + (d[i] - v) * a)).join(',')})`; }
  const light = (h, a) => mix(h, '#ffffff', a), dark = (h, a) => mix(h, '#000000', a);
  function ell(c, x, y, rx, ry, rot = 0) { c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU); }

  // ---------- skins ----------
  const SKINS = [
    { id: 'classic', name: 'Baby Shark', price: 0, body: '#ffcf2e', belly: '#fff3c4', acc: [] },
    { id: 'pinky', name: 'Pinky', price: 50, body: '#ff8fc2', belly: '#ffe3f0', acc: ['bow', 'lashes'] },
    { id: 'bluey', name: 'Blue Cap', price: 80, body: '#3f8cff', belly: '#d9e9ff', acc: ['cap'] },
    { id: 'melon', name: 'Watermelon', price: 120, body: '#3bb85a', belly: '#ff6b7d', pattern: 'melon', acc: [] },
    { id: 'candy', name: 'Candy Cane', price: 160, body: '#ffffff', belly: '#ffe6f0', pattern: 'candy', acc: ['bowtie'] },
    { id: 'pirate', name: 'Pirate', price: 200, body: '#8a9bb0', belly: '#eef2f6', acc: ['pirate'] },
    { id: 'ninja', name: 'Ninja', price: 240, body: '#3a3f55', belly: '#c9cde0', acc: ['ninja'] },
    { id: 'robot', name: 'Robo-Shark', price: 280, body: '#b8c4d0', belly: '#e8eef4', pattern: 'robot', acc: ['antenna'] },
    { id: 'astro', name: 'Astronaut', price: 330, body: '#f4f6fb', belly: '#ffffff', acc: ['helmet'] },
    { id: 'dino', name: 'Dino', price: 380, body: '#7ccc4a', belly: '#e6f7c8', pattern: 'spots', acc: ['spikes'] },
    { id: 'unicorn', name: 'Unicorn', price: 450, body: '#f7f0ff', belly: '#ffffff', acc: ['mane', 'horn'] },
    { id: 'rainbow', name: 'Rainbow', price: 550, body: '#ff6b6b', belly: '#ffffff', pattern: 'rainbow', acc: ['shades'] },
    { id: 'galaxy', name: 'Galaxy', price: 700, body: '#3b2a7a', belly: '#b9a8ff', pattern: 'galaxy', acc: [] },
    { id: 'king', name: 'King Shark', price: 900, body: '#ffc93c', belly: '#fff6d0', pattern: 'gold', acc: ['crown'] },
  ];
  const FAMILY = {
    mommy: { body: '#ff8fc2', belly: '#ffe3f0', acc: ['bow', 'lashes'] },
    daddy: { body: '#3f8cff', belly: '#d9e9ff', acc: ['cap'] },
    grandma: { body: '#6fd18f', belly: '#e3f9e9', acc: ['glasses', 'flower'] },
    grandpa: { body: '#b48cff', belly: '#efe6ff', acc: ['glasses', 'mustache'] },
    grump: { body: '#6f7f99', belly: '#c9d2e0', acc: [] },
    speedy: { body: '#5a73b8', belly: '#c7d3f0', acc: ['stripe'] },
    hammer: { body: '#7b6f99', belly: '#d6cfe6', acc: ['hammer'] },
    pirate: { body: '#6f7f99', belly: '#c9d2e0', acc: ['pirate'] },
    boss: { body: '#4f5f80', belly: '#b8c3d8', acc: ['captain', 'scar'] },
    sulk: { body: '#7d5bb5', belly: '#ddd0f2', acc: ['crown', 'stripe'] },
  };

  // ---------- the shark ----------
  function bodyPath(c, s, hammer) {
    c.beginPath();
    c.moveTo(1.12 * s, 0.08 * s);
    c.bezierCurveTo(1.1 * s, -0.45 * s, 0.65 * s, -0.72 * s, 0.15 * s, -0.66 * s);
    c.bezierCurveTo(-0.35 * s, -0.6 * s, -0.8 * s, -0.28 * s, -1.08 * s, -0.1 * s);
    c.lineTo(-1.08 * s, 0.1 * s);
    c.bezierCurveTo(-0.8 * s, 0.3 * s, -0.3 * s, 0.62 * s, 0.2 * s, 0.6 * s);
    c.bezierCurveTo(0.7 * s, 0.58 * s, 1.1 * s, 0.45 * s, 1.12 * s, 0.08 * s);
    c.closePath();
  }
  function star(c, x, y, r, n = 5, inner = 0.45) {
    c.beginPath();
    for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + i * Math.PI / n, rr = i % 2 ? r * inner : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    c.closePath();
  }

  // o: {x, y, s, face, tilt, t, skin, mood, flash, blink, look, mouth, alpha, dance}
  function shark(c, o) {
    const s = o.s, t = o.t || 0, skin = o.skin, body = skin.body, mood = o.mood || 'happy';
    const outline = dark(body, 0.35), wag = Math.sin(t * (o.swim || 8)) * 0.28;
    c.save();
    c.translate(o.x, o.y);
    if (o.alpha != null) c.globalAlpha *= o.alpha;
    c.scale(o.face < 0 ? -1 : 1, 1);
    c.rotate((o.tilt || 0) + (o.dance ? Math.sin(t * 10) * 0.25 : 0));
    if (o.squash) c.scale(1 + o.squash, 1 - o.squash);
    c.lineJoin = 'round'; c.lineCap = 'round';

    // shadow-ish glow under (soft)
    // tail
    c.save(); c.translate(-1.0 * s, 0); c.rotate(wag);
    c.beginPath(); c.moveTo(0.05 * s, -0.13 * s);
    c.quadraticCurveTo(-0.3 * s, -0.3 * s, -0.58 * s, -0.74 * s);
    c.quadraticCurveTo(-0.45 * s, -0.22 * s, -0.33 * s, 0);
    c.quadraticCurveTo(-0.45 * s, 0.25 * s, -0.52 * s, 0.56 * s);
    c.quadraticCurveTo(-0.25 * s, 0.3 * s, 0.05 * s, 0.13 * s); c.closePath();
    c.fillStyle = skin.pattern === 'rainbow' ? '#b06bff' : skin.pattern === 'galaxy' ? '#2a1d5c' : dark(body, 0.08); c.fill();
    c.strokeStyle = outline; c.lineWidth = 0.05 * s; c.stroke();
    c.restore();
    // dorsal fin
    c.beginPath(); c.moveTo(0.08 * s, -0.64 * s);
    c.quadraticCurveTo(-0.08 * s, -1.06 * s, -0.42 * s, -1.08 * s);
    c.quadraticCurveTo(-0.3 * s, -0.82 * s, -0.48 * s, -0.5 * s); c.closePath();
    c.fillStyle = skin.pattern === 'rainbow' ? '#ff9f43' : skin.pattern === 'galaxy' ? '#2a1d5c' : dark(body, 0.06); c.fill();
    c.strokeStyle = outline; c.lineWidth = 0.05 * s; c.stroke();
    // little back fin
    c.beginPath(); c.moveTo(-0.62 * s, 0.28 * s); c.quadraticCurveTo(-0.72 * s, 0.5 * s, -0.86 * s, 0.52 * s); c.quadraticCurveTo(-0.8 * s, 0.35 * s, -0.82 * s, 0.2 * s); c.closePath();
    c.fillStyle = dark(body, 0.1); c.fill(); c.stroke();

    // body
    bodyPath(c, s);
    if (skin.pattern === 'rainbow') {
      const g = c.createLinearGradient(-1.1 * s, 0, 1.1 * s, 0);
      ['#b06bff', '#4d96ff', '#3ccf6e', '#ffd93d', '#ff9f43', '#ff6b6b'].forEach((col, i) => g.addColorStop(i / 5, col));
      c.fillStyle = g;
    } else if (skin.pattern === 'gold') {
      const g = c.createLinearGradient(0, -0.7 * s, 0, 0.6 * s);
      g.addColorStop(0, '#fff2a8'); g.addColorStop(0.45, '#ffc93c'); g.addColorStop(1, '#d48a00'); c.fillStyle = g;
    } else if (skin.pattern === 'galaxy') {
      const g = c.createRadialGradient(0.2 * s, -0.2 * s, 0.1 * s, 0, 0, 1.2 * s);
      g.addColorStop(0, '#7b4fd6'); g.addColorStop(0.6, '#3b2a7a'); g.addColorStop(1, '#1a1240'); c.fillStyle = g;
    } else c.fillStyle = body;
    c.fill();
    c.save(); bodyPath(c, s); c.clip();
    // patterns
    const P = skin.pattern;
    if (P === 'melon') {
      c.strokeStyle = '#1f7a3a'; c.lineWidth = 0.09 * s;
      for (let i = -3; i < 4; i++) { c.beginPath(); c.moveTo(i * 0.32 * s, -0.8 * s); c.quadraticCurveTo(i * 0.32 * s + 0.12 * s, -0.2 * s, i * 0.32 * s, 0.3 * s); c.stroke(); }
    } else if (P === 'candy') {
      c.fillStyle = '#ff4f7b';
      for (let i = -6; i < 6; i++) { c.beginPath(); c.moveTo(i * 0.36 * s, -0.8 * s); c.lineTo(i * 0.36 * s + 0.16 * s, -0.8 * s); c.lineTo(i * 0.36 * s - 0.44 * s, 0.8 * s); c.lineTo(i * 0.36 * s - 0.6 * s, 0.8 * s); c.fill(); }
    } else if (P === 'spots') {
      c.fillStyle = dark(body, 0.22);
      [[-0.6, -0.2, 0.12], [-0.3, -0.42, 0.09], [0.0, -0.45, 0.11], [-0.85, 0.0, 0.07], [-0.4, -0.05, 0.08], [0.3, -0.5, 0.07]].forEach(([x, y, r]) => { ell(c, x * s, y * s, r * s, r * s * 0.8); c.fill(); });
    } else if (P === 'galaxy') {
      for (let i = 0; i < 22; i++) {
        const x = ((i * 37) % 21 / 21 * 2.2 - 1.1) * s, y = ((i * 53) % 13 / 13 * 1.2 - 0.6) * s;
        c.fillStyle = `rgba(255,255,255,${0.5 + 0.5 * Math.sin(t * 3 + i)})`;
        star(c, x, y, (i % 3 === 0 ? 0.05 : 0.025) * s, 4, 0.4); c.fill();
      }
    } else if (P === 'robot') {
      c.strokeStyle = 'rgba(70,85,100,0.55)'; c.lineWidth = 0.025 * s;
      for (const x of [-0.7, -0.25, 0.25]) { c.beginPath(); c.moveTo(x * s, -0.8 * s); c.lineTo(x * s, 0.8 * s); c.stroke(); }
      c.fillStyle = '#7d8a98';
      for (const x of [-0.78, -0.62, -0.33, -0.17, 0.17]) for (const y of [-0.35, 0.05]) { ell(c, x * s, y * s, 0.025 * s, 0.025 * s); c.fill(); }
    }
    // belly
    ell(c, 0.25 * s, 0.52 * s, 1.0 * s, 0.34 * s, -0.04);
    c.fillStyle = skin.belly; c.fill();
    if (P === 'melon') {
      c.strokeStyle = '#fff'; c.lineWidth = 0.06 * s; ell(c, 0.25 * s, 0.52 * s, 1.0 * s, 0.34 * s, -0.04); c.stroke();
      c.fillStyle = '#2b1a1a';
      [[-0.2, 0.36], [0.15, 0.4], [0.5, 0.36], [-0.5, 0.3], [0.8, 0.3]].forEach(([x, y]) => { ell(c, x * s, y * s, 0.035 * s, 0.055 * s, 0.4); c.fill(); });
    }
    // light and shade
    let g = c.createRadialGradient(0.45 * s, -0.42 * s, 0.05 * s, 0.4 * s, -0.4 * s, 0.85 * s);
    g.addColorStop(0, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(-1.2 * s, -1 * s, 2.4 * s, 2 * s);
    g = c.createLinearGradient(0, 0.1 * s, 0, 0.65 * s);
    g.addColorStop(0, 'rgba(0,30,60,0)'); g.addColorStop(1, 'rgba(0,30,60,0.22)');
    c.fillStyle = g; c.fillRect(-1.2 * s, -1 * s, 2.4 * s, 2 * s);
    if (P === 'gold') for (let i = 0; i < 4; i++) {
      const k = (t * 0.7 + i * 0.27) % 1, x = (-0.8 + 1.6 * ((i * 0.37) % 1)) * s, y = (-0.4 + 0.5 * ((i * 0.61) % 1)) * s;
      c.fillStyle = `rgba(255,255,255,${Math.sin(k * Math.PI)})`; star(c, x, y, 0.09 * s * Math.sin(k * Math.PI), 4, 0.25); c.fill();
    }
    c.restore();
    bodyPath(c, s); c.strokeStyle = outline; c.lineWidth = 0.055 * s; c.stroke();

    // gills
    c.strokeStyle = dark(body, 0.3); c.globalAlpha *= 0.6; c.lineWidth = 0.035 * s;
    for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo((0.22 - i * 0.1) * s, -0.12 * s); c.quadraticCurveTo((0.17 - i * 0.1) * s, 0.02 * s, (0.22 - i * 0.1) * s, 0.16 * s); c.stroke(); }
    c.globalAlpha /= 0.6;

    // pectoral fin (flaps)
    c.save(); c.translate(0.12 * s, 0.4 * s); c.rotate(0.35 + Math.sin(t * 7) * 0.3);
    c.beginPath(); c.moveTo(0.02 * s, 0); c.quadraticCurveTo(-0.12 * s, 0.38 * s, -0.48 * s, 0.44 * s); c.quadraticCurveTo(-0.32 * s, 0.14 * s, -0.16 * s, -0.04 * s); c.closePath();
    c.fillStyle = skin.pattern === 'rainbow' ? '#4d96ff' : skin.pattern === 'galaxy' ? '#2a1d5c' : dark(body, 0.04); c.fill();
    c.strokeStyle = outline; c.lineWidth = 0.05 * s; c.stroke();
    c.restore();

    if (o.hammer) { // hammerhead sides
      c.beginPath(); ell(c, 0.72 * s, -0.25 * s, 0.22 * s, 0.42 * s, 0.25); c.fillStyle = body; c.fill(); c.strokeStyle = outline; c.stroke();
    }
    // eye
    const ex = 0.58 * s, ey = -0.2 * s, er = 0.21 * s;
    if (o.hammer) { ell(c, 0.82 * s, -0.55 * s, er * 0.8, er * 0.8); } else ell(c, ex, ey, er, er * 1.05);
    const eyeX = o.hammer ? 0.82 * s : ex, eyeY = o.hammer ? -0.55 * s : ey, eR = o.hammer ? er * 0.8 : er;
    if (mood === 'dizzy') {
      c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#223'; c.lineWidth = 0.035 * s; c.stroke();
      c.beginPath(); for (let a = 0; a < 12; a += 0.3) c.lineTo(eyeX + Math.cos(a + t * 8) * a * 0.012 * s * 1.4, eyeY + Math.sin(a + t * 8) * a * 0.012 * s * 1.4); c.stroke();
    } else if (o.blink) {
      c.strokeStyle = '#223'; c.lineWidth = 0.05 * s; c.beginPath(); c.moveTo(eyeX - eR * 0.8, eyeY); c.quadraticCurveTo(eyeX, eyeY + eR * 0.6, eyeX + eR * 0.8, eyeY); c.stroke();
    } else if (mood === 'love') {
      c.fillStyle = '#fff'; c.fill();
      heartPath(c, eyeX, eyeY + eR * 0.1, eR * 0.8); c.fillStyle = '#ff4f7b'; c.fill();
    } else {
      c.fillStyle = '#fff'; c.fill(); c.strokeStyle = 'rgba(30,30,60,0.35)'; c.lineWidth = 0.025 * s; c.stroke();
      const lx = (o.lookX || 0.4) * 0.07 * s, ly = (o.lookY || 0) * 0.06 * s;
      ell(c, eyeX + lx, eyeY + ly + 0.02 * s, eR * 0.66, eR * 0.72); c.fillStyle = '#1b1b34'; c.fill();
      ell(c, eyeX + lx + 0.05 * s, eyeY + ly - 0.04 * s, eR * 0.26, eR * 0.26); c.fillStyle = '#fff'; c.fill();
      ell(c, eyeX + lx - 0.04 * s, eyeY + ly + 0.08 * s, eR * 0.12, eR * 0.12); c.fill();
      if (mood === 'grumpy') { // heavy lid + brow
        c.save(); ell(c, eyeX, eyeY, eR * 1.02, eR * 1.07); c.clip();
        c.fillStyle = dark(body, 0.1); c.beginPath(); c.moveTo(eyeX - eR * 1.2, eyeY - eR * 1.3); c.lineTo(eyeX + eR * 1.2, eyeY - eR * 1.3); c.lineTo(eyeX + eR * 1.2, eyeY - eR * 0.05); c.lineTo(eyeX - eR * 1.2, eyeY - eR * 0.55); c.fill();
        c.restore();
        c.strokeStyle = '#2a2238'; c.lineWidth = 0.085 * s;
        c.beginPath(); c.moveTo(eyeX - eR * 1.2, eyeY - eR * 1.25); c.lineTo(eyeX + eR * 1.15, eyeY - eR * 0.55); c.stroke();
      }
    }
    if (skin.acc.includes('lashes') && !o.blink) {
      c.strokeStyle = '#2a2238'; c.lineWidth = 0.03 * s;
      for (let i = 0; i < 3; i++) { const a = -2.0 + i * 0.4; c.beginPath(); c.moveTo(ex + Math.cos(a) * er, ey + Math.sin(a) * er); c.lineTo(ex + Math.cos(a) * er * 1.35, ey + Math.sin(a) * er * 1.35); c.stroke(); }
    }
    // cheeks
    if (mood !== 'grumpy') { ell(c, 0.66 * s, 0.13 * s, 0.11 * s, 0.065 * s); c.fillStyle = 'rgba(255,90,130,0.42)'; c.fill(); }
    // mouth
    c.strokeStyle = '#3a1d2a'; c.lineWidth = 0.05 * s;
    const mouth = o.mouth || (mood === 'grumpy' ? 'grump' : 'smile');
    if (mouth === 'open' || mouth === 'sing') {
      const op = mouth === 'sing' ? 0.07 + 0.04 * Math.abs(Math.sin(t * 9)) : 0.1;
      ell(c, 0.86 * s, 0.27 * s, 0.11 * s, op * s); c.fillStyle = '#7a1f3d'; c.fill();
      ell(c, 0.86 * s, 0.27 * s + op * s * 0.5, 0.07 * s, op * s * 0.45); c.fillStyle = '#ff7f9f'; c.fill();
    } else if (mouth === 'grump') {
      c.beginPath(); c.moveTo(0.66 * s, 0.33 * s); c.quadraticCurveTo(0.86 * s, 0.18 * s, 1.04 * s, 0.3 * s); c.stroke();
      c.fillStyle = '#fff';
      for (const x of [0.74, 0.86, 0.97]) { c.beginPath(); const y = 0.27 * s - (x === 0.86 ? 0.02 * s : 0); c.moveTo((x - 0.035) * s, y); c.lineTo((x + 0.035) * s, y); c.lineTo(x * s, y + 0.06 * s); c.closePath(); c.fill(); }
    } else {
      c.beginPath(); c.moveTo(0.68 * s, 0.22 * s); c.quadraticCurveTo(0.86 * s, 0.4 * s, 1.03 * s, 0.22 * s); c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0.8 * s, 0.29 * s); c.lineTo(0.86 * s, 0.29 * s); c.lineTo(0.83 * s, 0.335 * s); c.fill();
    }
    // accessories
    for (const a of skin.acc) accessory(c, a, s, t, body);
    if (o.flash > 0) { c.globalCompositeOperation = 'lighter'; bodyPath(c, s); c.fillStyle = `rgba(255,255,255,${o.flash * 0.7})`; c.fill(); c.globalCompositeOperation = 'source-over'; }
    c.restore();
  }

  function heartPath(c, x, y, r) {
    c.beginPath();
    c.moveTo(x, y + r * 0.9);
    c.bezierCurveTo(x - r * 1.4, y - r * 0.1, x - r * 0.7, y - r * 1.1, x, y - r * 0.45);
    c.bezierCurveTo(x + r * 0.7, y - r * 1.1, x + r * 1.4, y - r * 0.1, x, y + r * 0.9);
    c.closePath();
  }

  function accessory(c, a, s, t, body) {
    c.lineWidth = 0.04 * s; c.strokeStyle = 'rgba(40,20,40,0.7)';
    switch (a) {
      case 'bow': {
        c.save(); c.translate(0.15 * s, -0.72 * s); c.rotate(-0.2);
        c.fillStyle = '#ff3f8e';
        c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-0.3 * s, -0.3 * s, -0.32 * s, 0.05 * s); c.quadraticCurveTo(-0.15 * s, 0.12 * s, 0, 0); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(0.3 * s, -0.3 * s, 0.32 * s, 0.05 * s); c.quadraticCurveTo(0.15 * s, 0.12 * s, 0, 0); c.fill(); c.stroke();
        ell(c, 0, 0, 0.08 * s, 0.08 * s); c.fillStyle = '#ff77ad'; c.fill(); c.stroke();
        c.restore(); break;
      }
      case 'cap': {
        c.save(); c.translate(0.35 * s, -0.6 * s); c.rotate(0.12);
        c.beginPath(); c.arc(0, 0.08 * s, 0.38 * s, Math.PI, 0); c.closePath(); c.fillStyle = '#ff4757'; c.fill(); c.stroke();
        c.beginPath(); c.moveTo(0.3 * s, 0.06 * s); c.quadraticCurveTo(0.65 * s, 0.02 * s, 0.7 * s, 0.13 * s); c.lineTo(0.3 * s, 0.12 * s); c.fillStyle = '#c0303e'; c.fill(); c.stroke();
        ell(c, 0, -0.3 * s, 0.05 * s, 0.04 * s); c.fillStyle = '#fff'; c.fill();
        c.restore(); break;
      }
      case 'glasses': {
        c.strokeStyle = '#5a3a1a'; c.lineWidth = 0.045 * s;
        ell(c, 0.58 * s, -0.2 * s, 0.27 * s, 0.27 * s); c.fillStyle = 'rgba(200,230,255,0.25)'; c.fill(); c.stroke();
        c.beginPath(); c.moveTo(0.31 * s, -0.24 * s); c.lineTo(-0.05 * s, -0.3 * s); c.stroke(); break;
      }
      case 'flower': {
        c.save(); c.translate(0.05 * s, -0.68 * s);
        c.fillStyle = '#fff5f9';
        for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + t * 0.5; ell(c, Math.cos(a) * 0.12 * s, Math.sin(a) * 0.12 * s, 0.09 * s, 0.09 * s); c.fill(); }
        ell(c, 0, 0, 0.07 * s, 0.07 * s); c.fillStyle = '#ffcf2e'; c.fill();
        c.restore(); break;
      }
      case 'mustache': {
        c.fillStyle = '#f2f2f2';
        c.beginPath(); c.moveTo(0.85 * s, 0.17 * s); c.quadraticCurveTo(0.7 * s, 0.32 * s, 0.6 * s, 0.22 * s); c.quadraticCurveTo(0.72 * s, 0.2 * s, 0.85 * s, 0.13 * s);
        c.quadraticCurveTo(1.0 * s, 0.2 * s, 1.08 * s, 0.26 * s); c.quadraticCurveTo(0.98 * s, 0.32 * s, 0.85 * s, 0.17 * s); c.fill(); c.stroke(); break;
      }
      case 'bowtie': {
        c.save(); c.translate(0.55 * s, 0.5 * s); c.fillStyle = '#ff4f7b';
        c.beginPath(); c.moveTo(0, 0); c.lineTo(-0.16 * s, -0.1 * s); c.lineTo(-0.16 * s, 0.1 * s); c.closePath(); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(0, 0); c.lineTo(0.16 * s, -0.1 * s); c.lineTo(0.16 * s, 0.1 * s); c.closePath(); c.fill(); c.stroke();
        ell(c, 0, 0, 0.05 * s, 0.05 * s); c.fill(); c.restore(); break;
      }
      case 'pirate': case 'captain': {
        c.save(); c.translate(0.3 * s, -0.68 * s); c.rotate(0.08);
        c.fillStyle = a === 'captain' ? '#1d2440' : '#2b2b35';
        c.beginPath(); c.moveTo(-0.55 * s, 0.05 * s); c.quadraticCurveTo(-0.45 * s, -0.45 * s, 0, -0.42 * s); c.quadraticCurveTo(0.45 * s, -0.45 * s, 0.55 * s, 0.05 * s); c.quadraticCurveTo(0, -0.1 * s, -0.55 * s, 0.05 * s); c.fill(); c.stroke();
        c.strokeStyle = '#ffd34d'; c.lineWidth = 0.035 * s;
        c.beginPath(); c.moveTo(-0.5 * s, 0.0); c.quadraticCurveTo(0, -0.14 * s, 0.5 * s, 0.0); c.stroke();
        // anchor badge
        c.strokeStyle = '#ffd34d'; c.lineWidth = 0.035 * s;
        c.beginPath(); c.moveTo(0, -0.33 * s); c.lineTo(0, -0.15 * s); c.moveTo(-0.07 * s, -0.27 * s); c.lineTo(0.07 * s, -0.27 * s);
        c.moveTo(-0.08 * s, -0.19 * s); c.quadraticCurveTo(0, -0.1 * s, 0.08 * s, -0.19 * s); c.stroke();
        c.restore(); break;
      }
      case 'scar': {
        c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 0.03 * s;
        c.beginPath(); c.moveTo(0.2 * s, -0.45 * s); c.lineTo(0.35 * s, -0.25 * s); c.moveTo(0.22 * s, -0.33 * s); c.lineTo(0.31 * s, -0.38 * s); c.stroke(); break;
      }
      case 'ninja': {
        c.fillStyle = '#e8343b';
        c.beginPath(); c.moveTo(-0.1 * s, -0.62 * s); c.quadraticCurveTo(0.5 * s, -0.66 * s, 0.98 * s, -0.36 * s); c.lineTo(1.02 * s, -0.24 * s); c.quadraticCurveTo(0.5 * s, -0.52 * s, -0.12 * s, -0.48 * s); c.closePath(); c.fill();
        const w = Math.sin(t * 9) * 0.08 * s;
        c.beginPath(); c.moveTo(-0.1 * s, -0.56 * s); c.quadraticCurveTo(-0.35 * s, -0.7 * s + w, -0.6 * s, -0.62 * s - w); c.lineTo(-0.58 * s, -0.54 * s - w); c.quadraticCurveTo(-0.35 * s, -0.58 * s + w, -0.1 * s, -0.5 * s); c.fill();
        c.beginPath(); c.moveTo(-0.1 * s, -0.53 * s); c.quadraticCurveTo(-0.3 * s, -0.4 * s - w, -0.52 * s, -0.4 * s + w); c.lineTo(-0.5 * s, -0.33 * s + w); c.quadraticCurveTo(-0.3 * s, -0.35 * s - w, -0.1 * s, -0.48 * s); c.fill();
        break;
      }
      case 'antenna': {
        c.strokeStyle = '#7d8a98'; c.lineWidth = 0.04 * s;
        c.beginPath(); c.moveTo(0.25 * s, -0.66 * s); c.lineTo(0.3 * s, -1.0 * s); c.stroke();
        ell(c, 0.3 * s, -1.04 * s, 0.07 * s, 0.07 * s); c.fillStyle = Math.sin(t * 6) > 0 ? '#ff4757' : '#ffb3ba'; c.fill(); break;
      }
      case 'helmet': {
        ell(c, 0.4 * s, -0.08 * s, 0.85 * s, 0.78 * s);
        const g = c.createRadialGradient(0.2 * s, -0.4 * s, 0.1 * s, 0.4 * s, -0.08 * s, 0.85 * s);
        g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(0.8, 'rgba(180,220,255,0.12)'); g.addColorStop(1, 'rgba(180,220,255,0.35)');
        c.fillStyle = g; c.fill(); c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 0.04 * s; c.stroke();
        c.beginPath(); c.arc(0.4 * s, -0.08 * s, 0.7 * s, -2.4, -1.7); c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 0.06 * s; c.stroke();
        c.fillStyle = '#ff6b6b'; ell(c, -0.2 * s, 0.1 * s, 0.1 * s, 0.1 * s); c.fill();
        break;
      }
      case 'spikes': {
        c.fillStyle = '#ff9f43';
        for (let i = 0; i < 5; i++) {
          const x = (0.35 - i * 0.28) * s, y = (-0.66 + i * 0.09 + (i > 2 ? 0.08 : 0)) * s;
          c.beginPath(); c.moveTo(x - 0.1 * s, y + 0.06 * s); c.lineTo(x, y - 0.2 * s); c.lineTo(x + 0.1 * s, y + 0.06 * s); c.closePath(); c.fill(); c.stroke();
        }
        break;
      }
      case 'mane': {
        const cols = ['#ff8fc2', '#b28dff', '#6ec6ff', '#7be495', '#ffe066'];
        cols.forEach((col, i) => {
          c.strokeStyle = col; c.lineWidth = 0.09 * s;
          c.beginPath(); c.moveTo((0.3 - i * 0.06) * s, -0.66 * s);
          c.quadraticCurveTo((-0.1 - i * 0.12) * s, (-0.85 + Math.sin(t * 5 + i) * 0.06) * s, (-0.5 - i * 0.08) * s, (-0.55 + i * 0.07) * s); c.stroke();
        });
        break;
      }
      case 'horn': {
        c.save(); c.translate(0.62 * s, -0.62 * s); c.rotate(0.45);
        const g = c.createLinearGradient(0, 0, 0, -0.5 * s); g.addColorStop(0, '#ffd34d'); g.addColorStop(1, '#fff3b0');
        c.beginPath(); c.moveTo(-0.1 * s, 0); c.lineTo(0, -0.52 * s); c.lineTo(0.1 * s, 0); c.closePath(); c.fillStyle = g; c.fill(); c.stroke();
        c.strokeStyle = '#e0a800'; c.lineWidth = 0.025 * s;
        for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(-0.1 * s * (1 - i / 4), -i * 0.12 * s); c.lineTo(0.1 * s * (1 - i / 4), -i * 0.12 * s + 0.04 * s); c.stroke(); }
        c.restore(); break;
      }
      case 'shades': {
        c.fillStyle = '#1b1b34';
        c.beginPath(); c.moveTo(0.34 * s, -0.33 * s); c.lineTo(0.84 * s, -0.33 * s); c.quadraticCurveTo(0.84 * s, -0.05 * s, 0.6 * s, -0.06 * s); c.quadraticCurveTo(0.36 * s, -0.06 * s, 0.34 * s, -0.33 * s); c.fill();
        c.strokeStyle = '#1b1b34'; c.lineWidth = 0.045 * s; c.beginPath(); c.moveTo(0.34 * s, -0.3 * s); c.lineTo(0.0, -0.36 * s); c.stroke();
        c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 0.03 * s; c.beginPath(); c.moveTo(0.45 * s, -0.27 * s); c.lineTo(0.55 * s, -0.17 * s); c.stroke();
        break;
      }
      case 'crown': {
        c.save(); c.translate(0.3 * s, -0.66 * s); c.rotate(0.1);
        const g = c.createLinearGradient(0, -0.4 * s, 0, 0.05 * s); g.addColorStop(0, '#fff2a8'); g.addColorStop(1, '#e0a800');
        c.beginPath(); c.moveTo(-0.3 * s, 0.05 * s); c.lineTo(-0.34 * s, -0.32 * s); c.lineTo(-0.16 * s, -0.14 * s); c.lineTo(0, -0.4 * s); c.lineTo(0.16 * s, -0.14 * s); c.lineTo(0.34 * s, -0.32 * s); c.lineTo(0.3 * s, 0.05 * s); c.closePath();
        c.fillStyle = g; c.fill(); c.strokeStyle = '#a06c00'; c.stroke();
        [['#ff4f7b', -0.17], ['#4d96ff', 0], ['#3ccf6e', 0.17]].forEach(([col, x]) => { ell(c, x * s, -0.04 * s, 0.045 * s, 0.045 * s); c.fillStyle = col; c.fill(); });
        c.restore(); break;
      }
      case 'stripe': {
        c.save(); bodyPath(c, s); c.clip();
        c.fillStyle = 'rgba(255,255,255,0.75)';
        c.beginPath(); c.moveTo(-0.6 * s, -0.7 * s); c.lineTo(-0.45 * s, -0.7 * s); c.lineTo(-0.65 * s, 0.6 * s); c.lineTo(-0.8 * s, 0.6 * s); c.fill();
        c.beginPath(); c.moveTo(-0.3 * s, -0.7 * s); c.lineTo(-0.15 * s, -0.7 * s); c.lineTo(-0.35 * s, 0.6 * s); c.lineTo(-0.5 * s, 0.6 * s); c.fill();
        c.restore(); break;
      }
    }
  }

  // ---------- friends ----------
  function fish(c, x, y, s, col, face, t, opts = {}) {
    c.save(); c.translate(x, y); c.scale(face < 0 ? -1 : 1, 1); c.rotate(opts.tilt || 0);
    const wag = Math.sin(t * 10) * 0.35;
    c.save(); c.translate(-0.7 * s, 0); c.rotate(wag);
    c.beginPath(); c.moveTo(0.1 * s, 0); c.lineTo(-0.5 * s, -0.45 * s); c.quadraticCurveTo(-0.35 * s, 0, -0.5 * s, 0.45 * s); c.closePath();
    c.fillStyle = dark(col, 0.12); c.fill(); c.restore();
    ell(c, 0, 0, 0.85 * s, 0.6 * s); c.fillStyle = col; c.fill();
    c.save(); ell(c, 0, 0, 0.85 * s, 0.6 * s); c.clip();
    c.fillStyle = 'rgba(255,255,255,0.75)'; c.fillRect(-0.25 * s, -s, 0.16 * s, 2 * s);
    const g = c.createLinearGradient(0, -0.6 * s, 0, 0.6 * s); g.addColorStop(0, 'rgba(255,255,255,0.3)'); g.addColorStop(1, 'rgba(0,0,40,0.2)');
    c.fillStyle = g; c.fillRect(-s, -s, 2 * s, 2 * s); c.restore();
    c.beginPath(); c.moveTo(-0.2 * s, -0.55 * s); c.quadraticCurveTo(0, -0.95 * s, 0.3 * s, -0.55 * s); c.fillStyle = dark(col, 0.12); c.fill();
    ell(c, 0.42 * s, -0.12 * s, 0.2 * s, 0.2 * s); c.fillStyle = '#fff'; c.fill();
    ell(c, 0.46 * s, -0.1 * s, 0.12 * s, 0.13 * s); c.fillStyle = '#1b1b34'; c.fill();
    ell(c, 0.49 * s, -0.15 * s, 0.045 * s, 0.045 * s); c.fillStyle = '#fff'; c.fill();
    c.strokeStyle = '#3a1d2a'; c.lineWidth = 0.06 * s; c.lineCap = 'round';
    c.beginPath();
    if (opts.sad) c.arc(0.66 * s, 0.32 * s, 0.1 * s, 1.1 * Math.PI, 1.9 * Math.PI); else c.arc(0.64 * s, 0.12 * s, 0.1 * s, 0.1 * Math.PI, 0.9 * Math.PI);
    c.stroke();
    c.restore();
  }

  function turtle(c, x, y, s, t) {
    c.save(); c.translate(x, y + Math.sin(t * 1.5) * 4);
    const fl = Math.sin(t * 3) * 0.4;
    c.fillStyle = '#6fbf73'; c.strokeStyle = '#2f6b3a'; c.lineWidth = 0.04 * s;
    for (const [px, py, r] of [[0.55, 0.35, fl], [-0.5, 0.35, -fl]]) { c.save(); c.translate(px * s, py * s); c.rotate(r + (px > 0 ? 0.6 : -0.6)); ell(c, 0, 0.18 * s, 0.14 * s, 0.32 * s); c.fill(); c.stroke(); c.restore(); }
    ell(c, 0.95 * s, -0.05 * s, 0.3 * s, 0.26 * s); c.fill(); c.stroke();
    ell(c, 1.02 * s, -0.12 * s, 0.08 * s, 0.09 * s); c.fillStyle = '#fff'; c.fill(); ell(c, 1.04 * s, -0.11 * s, 0.05 * s, 0.06 * s); c.fillStyle = '#1b1b34'; c.fill();
    c.strokeStyle = '#2f6b3a'; c.beginPath(); c.arc(1.05 * s, 0.02 * s, 0.08 * s, 0.2, 2.6); c.stroke();
    c.beginPath(); c.moveTo(-0.8 * s, 0.2 * s); c.quadraticCurveTo(-0.8 * s, -0.75 * s, 0, -0.72 * s); c.quadraticCurveTo(0.8 * s, -0.75 * s, 0.8 * s, 0.2 * s); c.closePath();
    const g = c.createRadialGradient(-0.1 * s, -0.4 * s, 0.1 * s, 0, 0, 0.9 * s); g.addColorStop(0, '#c9a46a'); g.addColorStop(1, '#7a5530');
    c.fillStyle = g; c.fill(); c.strokeStyle = '#4a3218'; c.stroke();
    c.strokeStyle = 'rgba(60,40,15,0.6)';
    for (const [hx, hy] of [[0, -0.35], [-0.42, -0.15], [0.42, -0.15]]) { c.beginPath(); for (let i = 0; i <= 6; i++) { const a = i / 6 * TAU; c.lineTo(hx * s + Math.cos(a) * 0.2 * s, hy * s + Math.sin(a) * 0.17 * s); } c.stroke(); }
    c.fillStyle = '#e8d6a8'; c.fillRect(-0.8 * s, 0.14 * s, 1.6 * s, 0.1 * s);
    c.restore();
  }

  function octopus(c, x, y, s, t, col = '#b26bff') {
    c.save(); c.translate(x, y + Math.sin(t * 2) * 5);
    c.lineCap = 'round';
    for (let i = 0; i < 8; i++) {
      const bx = (-0.55 + i * 0.157) * s;
      c.strokeStyle = dark(col, 0.08); c.lineWidth = 0.17 * s;
      c.beginPath(); c.moveTo(bx, 0.2 * s);
      for (let k = 1; k <= 6; k++) c.lineTo(bx + Math.sin(t * 3 + i + k * 0.7) * 0.12 * s * k / 3 + (i - 3.5) * 0.05 * s * k, 0.2 * s + k * 0.14 * s);
      c.stroke();
    }
    ell(c, 0, -0.25 * s, 0.68 * s, 0.62 * s);
    const g = c.createRadialGradient(-0.2 * s, -0.5 * s, 0.05 * s, 0, -0.25 * s, 0.7 * s); g.addColorStop(0, light(col, 0.4)); g.addColorStop(1, col);
    c.fillStyle = g; c.fill();
    for (const ex of [-0.22, 0.22]) {
      ell(c, ex * s, -0.22 * s, 0.17 * s, 0.19 * s); c.fillStyle = '#fff'; c.fill();
      ell(c, ex * s + 0.03 * s, -0.2 * s, 0.1 * s, 0.12 * s); c.fillStyle = '#1b1b34'; c.fill();
      ell(c, ex * s + 0.06 * s, -0.25 * s, 0.04 * s, 0.04 * s); c.fillStyle = '#fff'; c.fill();
    }
    ell(c, -0.42 * s, -0.02 * s, 0.09 * s, 0.05 * s); c.fillStyle = 'rgba(255,90,130,0.45)'; c.fill();
    ell(c, 0.42 * s, -0.02 * s, 0.09 * s, 0.05 * s); c.fill();
    c.strokeStyle = '#3a1d2a'; c.lineWidth = 0.05 * s; c.beginPath(); c.arc(0, -0.02 * s, 0.12 * s, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
    // little sailor hat
    c.fillStyle = '#fff'; c.beginPath(); c.ellipse(0.1 * s, -0.82 * s, 0.32 * s, 0.12 * s, 0.15, Math.PI, 0); c.fill();
    c.fillStyle = '#2f6fe0'; c.fillRect(-0.2 * s, -0.84 * s, 0.6 * s, 0.06 * s);
    c.restore();
  }

  function crab(c, x, y, s, t) {
    c.save(); c.translate(x, y);
    const snap = Math.abs(Math.sin(t * 4)) * 0.3;
    c.strokeStyle = '#b8322a'; c.lineWidth = 0.08 * s; c.lineCap = 'round';
    for (let i = 0; i < 3; i++) for (const d of [-1, 1]) { c.beginPath(); c.moveTo(d * 0.4 * s, 0.1 * s); c.lineTo(d * (0.75 + i * 0.1) * s, (0.25 + Math.sin(t * 8 + i) * 0.05) * s); c.lineTo(d * (0.85 + i * 0.1) * s, 0.5 * s); c.stroke(); }
    for (const d of [-1, 1]) {
      c.beginPath(); c.moveTo(d * 0.5 * s, -0.1 * s); c.lineTo(d * 0.8 * s, -0.45 * s); c.stroke();
      c.save(); c.translate(d * 0.85 * s, -0.6 * s);
      ell(c, 0, 0, 0.25 * s, 0.2 * s); c.fillStyle = '#ff5a4a'; c.fill();
      c.fillStyle = '#ff5a4a'; c.beginPath(); c.moveTo(0, -0.05 * s); c.lineTo(d * 0.1 * s, -0.4 * s - snap * s * 0.3); c.lineTo(d * 0.28 * s, -0.1 * s); c.fill();
      c.restore();
    }
    ell(c, 0, 0, 0.62 * s, 0.4 * s);
    const g = c.createRadialGradient(-0.1 * s, -0.2 * s, 0.05 * s, 0, 0, 0.65 * s); g.addColorStop(0, '#ff8a6e'); g.addColorStop(1, '#e0392e');
    c.fillStyle = g; c.fill();
    c.strokeStyle = '#b8322a'; c.lineWidth = 0.05 * s;
    for (const d of [-1, 1]) { c.beginPath(); c.moveTo(d * 0.18 * s, -0.3 * s); c.lineTo(d * 0.22 * s, -0.62 * s); c.stroke(); ell(c, d * 0.22 * s, -0.7 * s, 0.12 * s, 0.12 * s); c.fillStyle = '#fff'; c.fill(); ell(c, d * 0.24 * s, -0.7 * s, 0.06 * s, 0.07 * s); c.fillStyle = '#1b1b34'; c.fill(); }
    c.strokeStyle = '#5a1010'; c.beginPath(); c.arc(0, -0.05 * s, 0.14 * s, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
    c.restore();
  }

  function puffer(c, x, y, s, t, hat = true) {
    c.save(); c.translate(x, y + Math.sin(t * 2.2) * 4);
    c.strokeStyle = '#c99a1e'; c.lineWidth = 0.05 * s; c.lineCap = 'round';
    for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; c.beginPath(); c.moveTo(Math.cos(a) * 0.7 * s, Math.sin(a) * 0.7 * s); c.lineTo(Math.cos(a) * 0.88 * s, Math.sin(a) * 0.88 * s); c.stroke(); }
    ell(c, 0, 0, 0.75 * s, 0.72 * s);
    const g = c.createRadialGradient(-0.25 * s, -0.3 * s, 0.05 * s, 0, 0, 0.8 * s); g.addColorStop(0, '#fff1a8'); g.addColorStop(1, '#f0b62a');
    c.fillStyle = g; c.fill();
    c.fillStyle = 'rgba(160,110,20,0.35)';
    for (const [sx, sy] of [[-0.4, -0.3], [-0.2, -0.5], [-0.5, 0.05], [0.0, -0.35]]) { ell(c, sx * s, sy * s, 0.06 * s, 0.06 * s); c.fill(); }
    ell(c, 0.1 * s, 0.35 * s, 0.5 * s, 0.3 * s); c.fillStyle = 'rgba(255,255,255,0.5)'; c.fill();
    for (const ex of [0.05, 0.42]) { ell(c, ex * s, -0.15 * s, 0.15 * s, 0.17 * s); c.fillStyle = '#fff'; c.fill(); ell(c, ex * s + 0.04 * s, -0.13 * s, 0.09 * s, 0.1 * s); c.fillStyle = '#1b1b34'; c.fill(); }
    c.strokeStyle = '#3a1d2a'; c.lineWidth = 0.05 * s; c.beginPath(); c.arc(0.25 * s, 0.15 * s, 0.1 * s, 0.2 * Math.PI, 0.8 * Math.PI); c.stroke();
    if (hat) { // top hat (the mayor)
      c.fillStyle = '#2b2b35'; c.fillRect(-0.15 * s, -1.2 * s, 0.6 * s, 0.5 * s); c.fillRect(-0.32 * s, -0.74 * s, 0.94 * s, 0.1 * s);
      c.fillStyle = '#ff4f7b'; c.fillRect(-0.15 * s, -0.84 * s, 0.6 * s, 0.09 * s);
    }
    c.restore();
  }

  function seahorse(c, x, y, s, t) {
    c.save(); c.translate(x, y + Math.sin(t * 1.8) * 6); c.rotate(Math.sin(t * 1.2) * 0.06);
    const col = '#ff9f43';
    c.lineCap = 'round'; c.strokeStyle = col; c.lineWidth = 0.3 * s;
    c.beginPath(); c.moveTo(0, -0.3 * s); c.bezierCurveTo(-0.35 * s, 0.1 * s, 0.25 * s, 0.6 * s, -0.05 * s, 0.95 * s); c.stroke();
    c.lineWidth = 0.14 * s; c.beginPath(); c.arc(0.1 * s, 0.98 * s, 0.16 * s, Math.PI, Math.PI * 2.6); c.stroke();
    ell(c, -0.02 * s, 0.15 * s, 0.32 * s, 0.48 * s, 0.1); c.fillStyle = col; c.fill();
    ell(c, 0.08 * s, 0.2 * s, 0.16 * s, 0.35 * s, 0.1); c.fillStyle = '#ffd6a5'; c.fill();
    ell(c, 0.05 * s, -0.48 * s, 0.3 * s, 0.26 * s); c.fillStyle = col; c.fill();
    c.fillStyle = col; c.beginPath(); c.moveTo(0.2 * s, -0.56 * s); c.lineTo(0.62 * s, -0.42 * s); c.lineTo(0.6 * s, -0.3 * s); c.lineTo(0.2 * s, -0.38 * s); c.fill();
    for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo((-0.2 + i * 0.03) * s, (-0.62 + i * 0.25) * s); c.lineTo((-0.42 + i * 0.03) * s, (-0.6 + i * 0.25) * s); c.lineTo((-0.2 + i * 0.03) * s, (-0.48 + i * 0.25) * s); c.fill(); }
    ell(c, 0.1 * s, -0.52 * s, 0.1 * s, 0.11 * s); c.fillStyle = '#fff'; c.fill(); ell(c, 0.12 * s, -0.51 * s, 0.06 * s, 0.07 * s); c.fillStyle = '#1b1b34'; c.fill();
    ell(c, 0.15 * s, -0.4 * s, 0.07 * s, 0.04 * s); c.fillStyle = 'rgba(255,90,130,0.5)'; c.fill();
    c.restore();
  }

  function jelly(c, x, y, s, t, col = '#ff8fd8') {
    c.save(); c.translate(x, y);
    const pulse = 1 + Math.sin(t * 3) * 0.08;
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = 'rgba(255,140,220,0.18)'; ell(c, 0, 0, 1.5 * s, 1.5 * s); c.fill();
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = 'rgba(255,180,230,0.7)'; c.lineWidth = 0.06 * s; c.lineCap = 'round';
    for (let i = 0; i < 5; i++) { const bx = (-0.45 + i * 0.22) * s; c.beginPath(); c.moveTo(bx, 0.1 * s); for (let k = 1; k <= 6; k++) c.lineTo(bx + Math.sin(t * 4 + i + k) * 0.08 * s, 0.1 * s + k * 0.2 * s); c.stroke(); }
    c.beginPath(); c.ellipse(0, 0.1 * s, 0.7 * s * pulse, 0.62 * s / pulse, 0, Math.PI, 0);
    c.quadraticCurveTo(0.35 * s, 0.25 * s, 0, 0.15 * s); c.quadraticCurveTo(-0.35 * s, 0.25 * s, -0.7 * s * pulse, 0.1 * s); c.closePath();
    const g = c.createRadialGradient(-0.2 * s, -0.25 * s, 0.05 * s, 0, 0, 0.8 * s); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.4, 'rgba(255,160,225,0.85)'); g.addColorStop(1, 'rgba(220,90,200,0.75)');
    c.fillStyle = g; c.fill();
    for (const ex of [-0.2, 0.2]) { ell(c, ex * s, -0.1 * s, 0.07 * s, 0.09 * s); c.fillStyle = '#3a1d4a'; c.fill(); }
    c.strokeStyle = '#3a1d4a'; c.lineWidth = 0.04 * s; c.beginPath(); c.arc(0, -0.0 * s, 0.08 * s, 0.2 * Math.PI, 0.8 * Math.PI); c.stroke();
    c.restore();
  }

  function urchin(c, x, y, s, t) {
    c.save(); c.translate(x, y);
    c.strokeStyle = '#3b1f5c'; c.lineWidth = 0.07 * s; c.lineCap = 'round';
    for (let i = 0; i < 22; i++) { const a = Math.PI + i / 21 * Math.PI, L = (i % 2 ? 1.15 : 0.95) + Math.sin(t * 2 + i) * 0.04; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * L * s, Math.sin(a) * L * s); c.stroke(); }
    c.beginPath(); c.ellipse(0, 0, 0.6 * s, 0.5 * s, 0, Math.PI, 0); c.closePath();
    const g = c.createRadialGradient(-0.15 * s, -0.3 * s, 0.05 * s, 0, -0.1 * s, 0.65 * s); g.addColorStop(0, '#8a5cc7'); g.addColorStop(1, '#3b1f5c');
    c.fillStyle = g; c.fill();
    for (const ex of [-0.18, 0.18]) { ell(c, ex * s, -0.22 * s, 0.09 * s, 0.1 * s); c.fillStyle = '#fff'; c.fill(); ell(c, ex * s, -0.2 * s, 0.05 * s, 0.06 * s); c.fillStyle = '#1b1b34'; c.fill(); }
    c.restore();
  }

  function coin(c, x, y, r, t, gem) {
    c.save(); c.translate(x, y);
    if (gem) {
      c.rotate(Math.sin(t * 2) * 0.2);
      c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.85, -r * 0.3); c.lineTo(0, r); c.lineTo(-r * 0.85, -r * 0.3); c.closePath();
      const g = c.createLinearGradient(-r, -r, r, r); g.addColorStop(0, '#b6f0ff'); g.addColorStop(0.5, '#3fb8ff'); g.addColorStop(1, '#1a5fd0');
      c.fillStyle = g; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = r * 0.12; c.stroke();
      c.beginPath(); c.moveTo(-r * 0.85, -r * 0.3); c.lineTo(r * 0.85, -r * 0.3); c.stroke();
    } else {
      const w = Math.abs(Math.cos(t * 3)) * 0.8 + 0.2;
      c.scale(w, 1);
      ell(c, 0, 0, r, r);
      const g = c.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r); g.addColorStop(0, '#fff6b0'); g.addColorStop(0.6, '#ffc82e'); g.addColorStop(1, '#e09a00');
      c.fillStyle = g; c.fill(); c.strokeStyle = '#b77800'; c.lineWidth = r * 0.14; c.stroke();
      ell(c, 0, 0, r * 0.62, r * 0.62); c.strokeStyle = 'rgba(183,120,0,0.6)'; c.lineWidth = r * 0.1; c.stroke();
      // tiny shark fin emblem
      c.fillStyle = '#c98400'; c.beginPath(); c.moveTo(-r * 0.3, r * 0.25); c.quadraticCurveTo(0, -r * 0.5, r * 0.3, -r * 0.4); c.quadraticCurveTo(r * 0.05, 0, r * 0.3, r * 0.25); c.closePath(); c.fill();
    }
    c.restore();
  }

  function bubble(c, x, y, r, a = 1) {
    c.save(); c.globalAlpha *= a;
    ell(c, x, y, r, r);
    const g = c.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.05, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(0.6, 'rgba(180,235,255,0.12)'); g.addColorStop(0.92, 'rgba(200,245,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0.7)');
    c.fillStyle = g; c.fill();
    ell(c, x - r * 0.38, y - r * 0.4, r * 0.2, r * 0.12, -0.6); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
    c.restore();
  }

  function cloud(c, x, y, r, t) { // a grumpy cloud the boss puffs out
    c.save(); c.translate(x, y); c.rotate(Math.sin(t * 3) * 0.1);
    c.fillStyle = '#5b4a7a';
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + t; ell(c, Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.45, r * 0.55, r * 0.5); c.fill(); }
    ell(c, 0, 0, r * 0.8, r * 0.7); c.fill();
    c.fillStyle = '#fff';
    for (const ex of [-0.28, 0.28]) { ell(c, ex * r, -0.05 * r, 0.16 * r, 0.12 * r); c.fill(); }
    c.fillStyle = '#1b1b34'; for (const ex of [-0.28, 0.28]) { ell(c, ex * r, -0.02 * r, 0.08 * r, 0.08 * r); c.fill(); }
    c.strokeStyle = '#2a1d3a'; c.lineWidth = r * 0.08; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-0.45 * r, -0.3 * r); c.lineTo(-0.12 * r, -0.18 * r); c.moveTo(0.45 * r, -0.3 * r); c.lineTo(0.12 * r, -0.18 * r); c.stroke();
    c.beginPath(); c.arc(0, 0.35 * r, 0.16 * r, 1.1 * Math.PI, 1.9 * Math.PI); c.stroke();
    c.restore();
  }

  function pearl(c, x, y, r, t) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    const g0 = c.createRadialGradient(x, y, 0, x, y, r * 4); g0.addColorStop(0, 'rgba(255,240,170,0.7)'); g0.addColorStop(1, 'rgba(255,200,80,0)');
    c.fillStyle = g0; c.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + t * 0.6; c.strokeStyle = 'rgba(255,240,180,0.35)'; c.lineWidth = r * 0.2; c.beginPath(); c.moveTo(x + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 1.3); c.lineTo(x + Math.cos(a) * r * (2.6 + Math.sin(t * 3 + i) * 0.5), y + Math.sin(a) * r * (2.6 + Math.sin(t * 3 + i) * 0.5)); c.stroke(); }
    c.globalCompositeOperation = 'source-over';
    ell(c, x, y, r, r);
    const g = c.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.05, x, y, r);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#fff3d6'); g.addColorStop(1, '#f2c66d');
    c.fillStyle = g; c.fill();
    c.restore();
  }

  function heartIcon(c, x, y, r, full, col = '#ff4f7b') {
    heartPath(c, x, y, r);
    if (full) {
      const g = c.createLinearGradient(x, y - r, x, y + r); g.addColorStop(0, light(col, 0.3)); g.addColorStop(1, col);
      c.fillStyle = g; c.fill();
      ell(c, x - r * 0.4, y - r * 0.35, r * 0.2, r * 0.14, -0.6); c.fillStyle = 'rgba(255,255,255,0.7)'; c.fill();
    } else { c.fillStyle = 'rgba(0,0,0,0.25)'; c.fill(); }
    heartPath(c, x, y, r); c.strokeStyle = '#fff'; c.lineWidth = r * 0.16; c.stroke();
  }

  function note(c, x, y, r, col = '#fff') {
    c.save(); c.fillStyle = col; c.strokeStyle = col; c.lineWidth = r * 0.22;
    ell(c, x, y, r * 0.5, r * 0.38, -0.4); c.fill();
    c.beginPath(); c.moveTo(x + r * 0.42, y - r * 0.1); c.lineTo(x + r * 0.42, y - r * 1.3); c.quadraticCurveTo(x + r * 0.9, y - r * 1.0, x + r * 0.95, y - r * 0.6); c.stroke();
    c.restore();
  }


  function dolphin(c, x, y, s, t, face = 1) {
    c.save(); c.translate(x, y + Math.sin(t * 2) * 6); c.scale(face < 0 ? -1 : 1, 1); c.rotate(Math.sin(t * 1.5) * 0.08);
    const col = '#7fa8d8', dk = '#4f78a8';
    c.save(); c.translate(-1.15 * s, -0.05 * s); c.rotate(Math.sin(t * 6) * 0.3);
    c.beginPath(); c.moveTo(0.1 * s, 0); c.quadraticCurveTo(-0.2 * s, -0.1 * s, -0.4 * s, -0.4 * s); c.quadraticCurveTo(-0.25 * s, 0, -0.4 * s, 0.4 * s); c.quadraticCurveTo(-0.2 * s, 0.1 * s, 0.1 * s, 0); c.fillStyle = dk; c.fill(); c.restore();
    c.beginPath(); c.moveTo(-0.1 * s, -0.4 * s); c.quadraticCurveTo(-0.2 * s, -0.85 * s, -0.5 * s, -0.8 * s); c.quadraticCurveTo(-0.4 * s, -0.55 * s, -0.5 * s, -0.3 * s); c.fillStyle = dk; c.fill();
    c.beginPath(); c.moveTo(1.4 * s, 0.12 * s); c.quadraticCurveTo(1.3 * s, 0.0, 0.95 * s, -0.05 * s);
    c.bezierCurveTo(0.8 * s, -0.55 * s, -0.4 * s, -0.55 * s, -1.15 * s, -0.05 * s);
    c.bezierCurveTo(-0.4 * s, 0.4 * s, 0.6 * s, 0.45 * s, 1.0 * s, 0.22 * s); c.quadraticCurveTo(1.25 * s, 0.22 * s, 1.4 * s, 0.12 * s); c.closePath();
    const g = c.createLinearGradient(0, -0.5 * s, 0, 0.4 * s); g.addColorStop(0, col); g.addColorStop(0.6, '#a9c8ec'); g.addColorStop(1, '#eef4fb');
    c.fillStyle = g; c.fill(); c.strokeStyle = dk; c.lineWidth = 0.04 * s; c.stroke();
    c.save(); c.translate(0.2 * s, 0.25 * s); c.rotate(0.5 + Math.sin(t * 5) * 0.25); ell(c, -0.12 * s, 0.12 * s, 0.25 * s, 0.09 * s, 0.4); c.fillStyle = dk; c.fill(); c.restore();
    ell(c, 0.72 * s, -0.12 * s, 0.11 * s, 0.12 * s); c.fillStyle = '#fff'; c.fill(); ell(c, 0.75 * s, -0.11 * s, 0.07 * s, 0.08 * s); c.fillStyle = '#1b1b34'; c.fill();
    ell(c, 0.77 * s, -0.14 * s, 0.025 * s, 0.025 * s); c.fillStyle = '#fff'; c.fill();
    c.strokeStyle = '#3a1d2a'; c.lineWidth = 0.035 * s; c.beginPath(); c.moveTo(1.0 * s, 0.13 * s); c.quadraticCurveTo(1.15 * s, 0.2 * s, 1.32 * s, 0.13 * s); c.stroke();
    ell(c, 0.78 * s, 0.05 * s, 0.07 * s, 0.04 * s); c.fillStyle = 'rgba(255,90,130,0.45)'; c.fill();
    c.restore();
  }

  function whale(c, x, y, s, t, face = 1) {
    c.save(); c.translate(x, y + Math.sin(t * 1.2) * 8); c.scale(face < 0 ? -1 : 1, 1);
    c.save(); c.translate(-1.1 * s, -0.1 * s); c.rotate(Math.sin(t * 2) * 0.2);
    c.beginPath(); c.moveTo(0.1 * s, 0); c.quadraticCurveTo(-0.3 * s, -0.05 * s, -0.55 * s, -0.45 * s); c.quadraticCurveTo(-0.4 * s, -0.05 * s, -0.25 * s, 0); c.quadraticCurveTo(-0.4 * s, 0.05 * s, -0.55 * s, 0.4 * s); c.quadraticCurveTo(-0.3 * s, 0.05 * s, 0.1 * s, 0); c.fillStyle = '#3d6fb8'; c.fill(); c.restore();
    c.beginPath(); c.moveTo(1.05 * s, 0.1 * s); c.bezierCurveTo(1.05 * s, -0.75 * s, -0.3 * s, -0.7 * s, -1.15 * s, -0.1 * s); c.bezierCurveTo(-0.3 * s, 0.45 * s, 0.9 * s, 0.6 * s, 1.05 * s, 0.1 * s); c.closePath();
    const g = c.createLinearGradient(0, -0.6 * s, 0, 0.5 * s); g.addColorStop(0, '#5a8fd8'); g.addColorStop(1, '#3d6fb8'); c.fillStyle = g; c.fill();
    c.save(); c.clip(); ell(c, 0.25 * s, 0.42 * s, 0.95 * s, 0.25 * s); c.fillStyle = '#dbe8f8'; c.fill();
    c.strokeStyle = 'rgba(120,150,190,0.6)'; c.lineWidth = 0.025 * s; for (let k = 0; k < 4; k++) { c.beginPath(); c.moveTo(-0.3 * s, (0.26 + k * 0.06) * s); c.lineTo(0.9 * s, (0.2 + k * 0.06) * s); c.stroke(); }
    c.restore();
    c.save(); c.translate(0.1 * s, 0.25 * s); c.rotate(0.6 + Math.sin(t * 2.5) * 0.2); ell(c, -0.15 * s, 0.1 * s, 0.32 * s, 0.1 * s, 0.4); c.fillStyle = '#3d6fb8'; c.fill(); c.restore();
    ell(c, 0.62 * s, 0.0, 0.07 * s, 0.07 * s); c.fillStyle = '#1b1b34'; c.fill(); ell(c, 0.64 * s, -0.02 * s, 0.025 * s, 0.025 * s); c.fillStyle = '#fff'; c.fill();
    c.strokeStyle = '#1f3f70'; c.lineWidth = 0.035 * s; c.beginPath(); c.moveTo(0.72 * s, 0.17 * s); c.quadraticCurveTo(0.88 * s, 0.25 * s, 1.0 * s, 0.14 * s); c.stroke();
    ell(c, 0.7 * s, 0.1 * s, 0.07 * s, 0.035 * s); c.fillStyle = 'rgba(255,90,130,0.4)'; c.fill();
    c.restore();
  }

  function penguin(c, x, y, s, t, face = 1) {
    c.save(); c.translate(x, y + Math.sin(t * 2.4) * 5); c.scale(face < 0 ? -1 : 1, 1); c.rotate(Math.sin(t * 2) * 0.12);
    ell(c, 0, 0, 0.55 * s, 0.85 * s); c.fillStyle = '#26283a'; c.fill();
    ell(c, 0.12 * s, 0.1 * s, 0.38 * s, 0.68 * s); c.fillStyle = '#f4f6fb'; c.fill();
    c.save(); c.translate(-0.35 * s, 0); c.rotate(-0.3 + Math.sin(t * 8) * 0.5); ell(c, 0, 0.3 * s, 0.12 * s, 0.38 * s); c.fillStyle = '#26283a'; c.fill(); c.restore();
    ell(c, 0.15 * s, -0.5 * s, 0.09 * s, 0.1 * s); c.fillStyle = '#fff'; c.fill(); ell(c, 0.17 * s, -0.49 * s, 0.055 * s, 0.065 * s); c.fillStyle = '#1b1b34'; c.fill();
    c.beginPath(); c.moveTo(0.3 * s, -0.42 * s); c.lineTo(0.55 * s, -0.36 * s); c.lineTo(0.3 * s, -0.3 * s); c.fillStyle = '#ff9f2e'; c.fill();
    for (const fx of [-0.15, 0.15]) { ell(c, fx * s, 0.85 * s, 0.14 * s, 0.07 * s); c.fillStyle = '#ff9f2e'; c.fill(); }
    ell(c, 0.25 * s, -0.25 * s, 0.07 * s, 0.04 * s); c.fillStyle = 'rgba(255,90,130,0.45)'; c.fill();
    c.fillStyle = '#ff4f7b'; c.fillRect(-0.4 * s, -0.22 * s, 0.75 * s, 0.1 * s); // scarf
    c.restore();
  }

  function conch(c, x, y, r, t) {
    c.save();
    c.globalCompositeOperation = 'lighter';
    const g0 = c.createRadialGradient(x, y, 0, x, y, r * 4); g0.addColorStop(0, 'rgba(255,220,150,0.7)'); g0.addColorStop(1, 'rgba(255,180,80,0)');
    c.fillStyle = g0; c.fillRect(x - r * 4, y - r * 4, r * 8, r * 8);
    c.globalCompositeOperation = 'source-over';
    c.translate(x, y); c.rotate(-0.3 + Math.sin(t * 2) * 0.1);
    const g = c.createLinearGradient(-r, -r, r, r); g.addColorStop(0, '#fff2c4'); g.addColorStop(0.5, '#ffc56a'); g.addColorStop(1, '#e88a3a');
    c.beginPath(); c.moveTo(-r * 1.3, 0); c.quadraticCurveTo(-r * 0.4, -r * 1.1, r * 0.8, -r * 0.6); c.quadraticCurveTo(r * 1.4, -r * 0.2, r * 1.0, r * 0.5); c.quadraticCurveTo(0, r * 1.0, -r * 1.3, 0); c.fillStyle = g; c.fill();
    c.strokeStyle = '#c2702a'; c.lineWidth = r * 0.08;
    for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(r * 0.5, -r * 0.05, r * (0.15 + k * 0.17), 0.5 + k, 4 + k); c.stroke(); }
    ell(c, -r * 0.55, r * 0.15, r * 0.35, r * 0.18, 0.4); c.fillStyle = '#ff9fb2'; c.fill();
    for (let k = 0; k < 2; k++) note(c, Math.cos(t * 2 + k * 3) * r * 2.2, -r * 1.4 + Math.sin(t * 3 + k) * r * 0.3, r * 0.4, '#fff3b0');
    c.restore();
  }

  return { SKINS, FAMILY, dolphin, whale, penguin, conch, shark, fish, turtle, octopus, crab, puffer, seahorse, jelly, urchin, coin, bubble, cloud, pearl, heartIcon, heartPath, note, star, ell, light, dark, mix };
})();
