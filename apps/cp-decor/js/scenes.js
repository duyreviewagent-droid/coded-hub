// Demo clips (port of DemoVideo in Media.swift). The Mac app draws these frame by frame into .mov files;
// here they are drawn live, so a "demo:N" clip is a 6-second, 30 fps, 1280×720 video made of code.

export const SCENES = ['Sunset Beach', 'City Night', 'Meadow'];
export const SCENE_W = 1280, SCENE_H = 720, SCENE_FPS = 30, SCENE_DUR = 6;

export function hash01(x) {
  const v = Math.sin(x * 12.9898) * 43758.5453;
  return v - Math.floor(v);
}
const rgba = (r, g, b, a = 1) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;

function grad(c, cols, x0, y0, x1, y1, W, H) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  cols.forEach((col, i) => g.addColorStop(i / (cols.length - 1), col));
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
}
function radial(c, x, y, r, stops) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  for (const [o, col] of stops) g.addColorStop(o, col);
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}
const ellipse = (c, x, y, w, h) => { c.beginPath(); c.ellipse(x + w / 2, y + h / 2, Math.abs(w / 2), Math.abs(h / 2), 0, 0, Math.PI * 2); c.fill(); };

// city skyline is the same every frame except for flickering windows: build its layout once
let cityLayout = null;
function city() {
  if (cityLayout) return cityLayout;
  const W = SCENE_W, H = SCENE_H;
  let sd = 42n;
  const r = () => { sd = (sd * 6364136223846793005n + 1n) & 0xFFFFFFFFFFFFFFFFn; return Number((sd >> 33n) % 10000n) / 10000; };
  const out = [];
  let x = -20;
  while (x < W) {
    const bw = 60 + r() * 90, bh = H * (0.25 + r() * 0.5);
    const b = { x, bw, bh, col: rgba(0.05 + r() * 0.05, 0.05, 0.1 + r() * 0.06), wins: [] };
    let wy = H * 0.12 + 14;
    while (wy < H * 0.12 + bh - 14) {
      let wx = x + 8;
      while (wx < x + bw - 12) {
        const on = r() > 0.45;
        const fl = r() > 0.97;
        if (on) {
          const g = 0.78 + r() * 0.2, bl = 0.4 + r() * 0.4;
          b.wins.push({ wx, wy, fl, col: rgba(1, g, bl, 0.85) });
        } else { r(); r(); }
        wx += 14;
      }
      wy += 18;
    }
    out.push(b);
    x += bw + 6;
  }
  cityLayout = out;
  return out;
}

/** Draw scene `scene` at time t into a 2D context sized SCENE_W × SCENE_H (or scaled by `k`). */
export function drawScene(scene, c, t, k = 1) {
  const W = SCENE_W, H = SCENE_H;
  c.save();
  // Core Graphics draws with y going up — match it so the numbers stay the same as the original
  c.setTransform(k, 0, 0, -k, 0, H * k);
  const ct = t;
  if (scene === 0) {
    grad(c, [rgba(0.98, 0.72, 0.38), rgba(0.85, 0.38, 0.42), rgba(0.28, 0.2, 0.45)], 0, H * 0.4, 0, H, W, H);
    const sunY = H * 0.62 - ct * 14;
    radial(c, W * 0.62, sunY, 260, [[0.25, rgba(1, 0.95, 0.75, 1)], [1, rgba(1, 0.6, 0.3, 0)]]);
    c.fillStyle = rgba(1, 0.93, 0.7);
    ellipse(c, W * 0.62 - 60, sunY - 60, 120, 120);
    c.save();
    c.beginPath(); c.rect(0, 0, W, H * 0.4); c.clip();
    grad(c, [rgba(0.12, 0.2, 0.38), rgba(0.42, 0.32, 0.48)], 0, 0, 0, H * 0.4, W, H);
    c.restore();
    for (let kk = 0; kk < 60; kk++) {
      const y = H * 0.4 * kk / 60;
      const wob = Math.sin(kk * 1.7 + t * 2.2) * 30;
      const w = (1 - kk / 60) * 10 + 40 * kk / 60;
      c.fillStyle = rgba(1, 0.85, 0.6, 0.55 * kk / 60);
      c.fillRect(W * 0.62 - w + wob, y, w * 2, 2);
    }
    c.strokeStyle = rgba(0.08, 0.08, 0.08, 0.9); c.lineWidth = 3; c.lineJoin = 'miter';
    for (let b = 0; b < 4; b++) {
      const bx = W * 0.1 + b * 70 + ct * 55, by = H * 0.78 + (b % 2) * 30 + Math.sin(t * 3 + b) * 6;
      const flap = Math.sin(t * 9 + b) * 8;
      c.beginPath(); c.moveTo(bx - 16, by + flap); c.lineTo(bx, by); c.lineTo(bx + 16, by + flap); c.stroke();
    }
    c.fillStyle = rgba(0.05, 0.04, 0.08);
    c.beginPath(); c.moveTo(0, 0); c.lineTo(0, H * 0.16);
    c.bezierCurveTo(W * 0.12, H * 0.14, W * 0.25, H * 0.05, W * 0.35, H * 0.05);
    c.lineTo(W * 0.35, 0); c.fill();
    c.strokeStyle = rgba(0.05, 0.04, 0.08); c.lineWidth = 12; c.lineCap = 'butt';
    c.beginPath(); c.moveTo(W * 0.12, H * 0.12); c.quadraticCurveTo(W * 0.1, H * 0.45, W * 0.2, H * 0.68); c.stroke();
    c.lineWidth = 9;
    for (let kk = 0; kk < 7; kk++) {
      const a = kk / 7 * Math.PI * 1.6 - Math.PI * 0.3 + Math.sin(t * 1.5 + kk) * 0.05;
      c.beginPath();
      c.moveTo(W * 0.2, H * 0.68);
      c.quadraticCurveTo(W * 0.2 + Math.cos(a) * 80, H * 0.68 + Math.sin(a) * 60 + 30, W * 0.2 + Math.cos(a) * 150, H * 0.68 + Math.sin(a) * 60 - 60);
      c.stroke();
    }
  } else if (scene === 1) {
    grad(c, [rgba(0.02, 0.03, 0.1), rgba(0.12, 0.08, 0.25), rgba(0.35, 0.15, 0.3)], 0, H, 0, H * 0.15, W, H);
    for (const b of city()) {
      c.fillStyle = b.col;
      c.fillRect(b.x, H * 0.12, b.bw, b.bh);
      let last = '';
      for (const w of b.wins) {
        if (w.fl && Math.sin(t * 6 + w.wx) > 0) continue;
        if (w.col !== last) { c.fillStyle = w.col; last = w.col; }
        c.fillRect(w.wx, w.wy, 7, 10);
      }
    }
    c.fillStyle = rgba(0.04, 0.04, 0.04); c.fillRect(0, 0, W, H * 0.12);
    for (let kk = 0; kk < 10; kk++) {
      const px = (kk * 170 + ct * (kk % 2 === 0 ? 260 : -210)) % (W + 200);
      const cx = px < 0 ? px + W + 200 : px;
      const col = kk % 2 === 0 ? [1, 0.95, 0.8] : [1, 0.15, 0.1];
      radial(c, cx - 100, H * 0.06, 26, [[0, rgba(...col, 1)], [1, rgba(...col, 0)]]);
    }
    for (let kk = 0; kk < 18; kk++) {
      const bx = (kk * 97 + ct * 12 * (kk % 3 + 1)) % W, by = H * (0.15 + hash01(kk) * 0.8);
      c.fillStyle = [rgba(1, 0.5, 0.2, 0.18), rgba(0.4, 0.6, 1, 0.16), rgba(1, 0.3, 0.7, 0.15)][kk % 3];
      const rr = 30 + hash01(kk * 3) * 40;
      ellipse(c, bx - rr, by - rr, rr * 2, rr * 2);
    }
  } else {
    grad(c, [rgba(0.45, 0.68, 0.95), rgba(0.82, 0.9, 0.98)], 0, H, 0, H * 0.4, W, H);
    c.fillStyle = rgba(1, 1, 1, 0.9);
    for (let kk = 0; kk < 5; kk++) {
      const cx = (kk * 330 + ct * 22) % (W + 300) - 150, cy = H * (0.72 + 0.05 * (kk % 3));
      for (let b = 0; b < 5; b++) ellipse(c, cx + b * 34 - 70, cy - Math.abs(b - 2) * 8, 80, 50);
    }
    [rgba(0.42, 0.62, 0.3), rgba(0.3, 0.52, 0.22), rgba(0.22, 0.42, 0.16)].forEach((col, kk) => {
      c.fillStyle = col;
      c.beginPath(); c.moveTo(0, 0);
      for (let i = 0; i <= 40; i++) {
        const x = W * i / 40;
        const y = H * (0.42 - kk * 0.11) + Math.sin(i * 0.35 + kk * 2) * 36;
        c.lineTo(x, y);
      }
      c.lineTo(W, 0); c.fill();
    });
    const fcols = [rgba(1, 0.85, 0.2), rgba(1, 0.4, 0.5), '#fff', rgba(0.7, 0.5, 1)];
    for (let kk = 0; kk < 90; kk++) {
      const fx = hash01(kk * 1.3) * W, fy = hash01(kk * 2.1) * H * 0.2;
      const sway = Math.sin(t * 2 + kk) * 3;
      c.fillStyle = fcols[kk % 4];
      ellipse(c, fx + sway, fy, 9, 9);
    }
    const bx = W * 0.3 + ct * 90, by = H * 0.4 + Math.sin(t * 2.5) * 50;
    const fl = Math.abs(Math.sin(t * 14)) * 14 + 4;
    c.fillStyle = rgba(1, 0.55, 0.1);
    ellipse(c, bx - 18, by - fl / 2, 18, fl);
    ellipse(c, bx, by - fl / 2, 18, fl);
  }
  c.restore();
}

/** Quantize a source time to the frame the encoded demo video would show. */
export const sceneFrameTime = t => Math.min(SCENE_DUR - 1 / SCENE_FPS, Math.max(0, Math.floor(t * SCENE_FPS + 1e-6) / SCENE_FPS));
