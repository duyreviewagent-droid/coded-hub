// The painted world behind the typing: a misty realm at night and the monster coming down the path.
var Scene = (() => {
  const cv = document.getElementById("scene"), g = cv.getContext("2d");
  let grainCv = null, W = 0, H = 0, dpr = 1, bg = null, bgKey = "", parts = [], fx = [], shake = 0, flash = 0, redFlash = 0;
  const PALETTES = [
    { sky: ["#0b1220", "#1d2b3a", "#4a5a5c"], fog: "160,180,175", hill: "#0e1714", ground: "#1b231c", moon: "#e9efe6", p: "spore" },
    { sky: ["#0d0f14", "#262a24", "#56553e"], fog: "150,150,120", hill: "#141510", ground: "#23221a", moon: "#f3eccc", p: "fly" },
    { sky: ["#120808", "#3a1610", "#7a3a1c"], fog: "190,120,90", hill: "#1a0c09", ground: "#2a1a14", moon: "#ffcf9a", p: "ember" },
    { sky: ["#0a1020", "#22344e", "#7d93a8"], fog: "200,215,230", hill: "#111a26", ground: "#c6d0da", moon: "#f2f6ff", p: "snow" },
    { sky: ["#0e0b0a", "#2c201a", "#5d4330"], fog: "170,140,110", hill: "#16100c", ground: "#2b2018", moon: "#f0d6b0", p: "dust" },
    { sky: ["#070b14", "#14233a", "#2f4a63"], fog: "120,160,190", hill: "#0a111b", ground: "#18222c", moon: "#d8e8ff", p: "rain" },
  ];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + "px"; cv.style.height = H + "px";
    bgKey = "";
  }
  let stage = 0;                                   // y of the top of the typing panel (monster stays above it)
  const horizon = () => Math.min(H * 0.47, (stage || H * 0.6) * 0.6);

  function rnd(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // Background is painted once per realm and screen size (per pixel, at half resolution), then reused every frame.
  function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function paintBg(realmIdx) {
    const P = PALETTES[realmIdx % PALETTES.length], r = rnd(realmIdx * 101 + 7);
    const c = document.createElement("canvas"); c.width = W * dpr; c.height = H * dpr; const x = c.getContext("2d"); x.scale(dpr, dpr);
    const hz = horizon(), S = 0.5, w = Math.ceil(W * S), h = Math.ceil(H * S), fog = P.fog.split(",").map(Number);
    const sky = P.sky.map(rgb), hill = rgb(P.hill), grd = rgb(P.ground), off = realmIdx * 37.1;
    const mx = W * (0.15 + r() * 0.2), my = hz * 0.28, mr = Math.min(W, H) * 0.045;
    const layer = () => { const cv = Tex.canvas(w, h); return { cv, ctx: cv.getContext("2d"), img: null }; };
    const mix = (a, b, t) => a + (b - a) * t;
    // sky with moonlit clouds
    const L0 = layer(); L0.img = L0.ctx.createImageData(w, h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const X = i / S, Y = j / S, t = Math.min(1, Y / hz), k = (j * w + i) * 4;
      let col = t < 0.6 ? [0, 1, 2].map(q => mix(sky[0][q], sky[1][q], t / 0.6)) : [0, 1, 2].map(q => mix(sky[1][q], sky[2][q], (t - 0.6) / 0.4));
      const wx = X / 260 + off, wy = Y / 120, warp = Tex.fbm(wx * 0.7, wy * 0.7, 3);
      const cl = Math.max(0, Tex.fbm(wx + warp * 1.5, wy * 1.6 + warp, 5) - 0.42) * 2.2 * (1 - t * 0.5);
      const md = Math.hypot(X - mx, Y - my), glow = Math.exp(-md / (mr * 4.5));
      col = col.map((v, q) => v * (1 - cl * 0.55) + cl * (fog[q] * (0.18 + glow * 0.9)) + glow * fog[q] * 0.28);
      L0.img.data.set([col[0], col[1], col[2], 255], k);
    }
    L0.ctx.putImageData(L0.img, 0, 0);
    x.drawImage(L0.cv, 0, 0, W, H);
    for (let i = 0; i < 320; i++) { const sx = r() * W, sy = r() * hz * 0.75; if (Tex.fbm(sx / 260 + off, sy / 120, 3) > 0.55) continue; x.fillStyle = `rgba(255,255,255,${r() * r() * 0.85})`; const s = r() < 0.08 ? 1.7 : 0.9; x.fillRect(sx, sy, s, s); }
    // the moon: limb darkening and maria from noise
    const mg = x.createRadialGradient(mx - mr * 0.3, my - mr * 0.3, mr * 0.1, mx, my, mr); const mc = rgb(P.moon);
    mg.addColorStop(0, `rgb(${mc})`); mg.addColorStop(1, `rgb(${mc.map(v => v * 0.72 | 0)})`);
    x.fillStyle = mg; x.beginPath(); x.arc(mx, my, mr, 0, 7); x.fill();
    x.save(); x.beginPath(); x.arc(mx, my, mr, 0, 7); x.clip();
    for (let i = 0; i < 90; i++) { const a = r() * 7, d = Math.sqrt(r()) * mr, px = mx + Math.cos(a) * d, py = my + Math.sin(a) * d; if (Tex.fbm(px / 9, py / 9, 3) < 0.5) continue; x.fillStyle = "rgba(60,60,70,0.10)"; x.beginPath(); x.arc(px, py, mr * (0.08 + r() * 0.18), 0, 7); x.fill(); }
    x.restore();
    const halo = x.createRadialGradient(mx, my, mr, mx, my, mr * 3); halo.addColorStop(0, `rgba(${P.fog},0.25)`); halo.addColorStop(1, `rgba(${P.fog},0)`); x.fillStyle = halo; x.fillRect(mx - mr * 3, my - mr * 3, mr * 6, mr * 6);
    // ridgelines, far to near: lit rock, atmospheric haze, blurred with distance
    const canBlur = (() => { x.filter = "blur(1px)"; const ok = x.filter === "blur(1px)"; x.filter = "none"; return ok; })();
    for (let Lr = 0; Lr < 4; Lr++) {
      const base = hz - (3 - Lr) * H * 0.035, amp = H * (0.09 - Lr * 0.012), f1 = 1.5 + r() * 2, f2 = 5 + r() * 6, ph = r() * 9;
      const top = new Float32Array(w + 2);
      for (let i = 0; i < w + 2; i++) { const u = i / S / W; top[i] = base - amp * (0.55 + 0.3 * Math.sin(u * f1 * 6.28 + ph) + 0.15 * Math.sin(u * f2 * 6.28 + ph * 2)) - amp * 0.35 * (Tex.ridged(u * 9 + Lr * 3, Lr, 4) - 0.5); }
      const Lx = layer(); Lx.img = Lx.ctx.createImageData(w, h); const haze = 0.62 - Lr * 0.16, dark = 0.5 + Lr * 0.18;
      for (let i = 0; i < w; i++) {
        const slope = (top[i + 1] - top[i]) * S;
        for (let j = Math.max(0, Math.floor(top[i] * S)); j < h; j++) {
          const X = i / S, Y = j / S, depth = (Y - top[i]) / amp, k = (j * w + i) * 4;
          const rock = Tex.ridged(X / 40 + Lr * 10, Y / 25, 4), lit = Math.max(0.15, 0.6 - slope * 0.8 + (rock - 0.5) * 0.9) * Math.max(0.35, 1 - depth * 0.5);
          const col = hill.map((v, q) => mix(v * (0.6 + lit * 1.4) * dark, fog[q] * 0.42, haze * (0.6 + 0.4 * Math.max(0, 1 - depth))));
          Lx.img.data.set([col[0], col[1], col[2], 255], k);
        }
      }
      Lx.ctx.putImageData(Lx.img, 0, 0);
      if (canBlur) x.filter = `blur(${(3 - Lr) * 0.9}px)`;
      x.drawImage(Lx.cv, 0, 0, W, H);
      trees(x, r, base, P, Lr);
      x.filter = "none";
      const gr = x.createLinearGradient(0, base - amp, 0, base + 30); gr.addColorStop(0, `rgba(${P.fog},0)`); gr.addColorStop(1, `rgba(${P.fog},${0.24 - Lr * 0.04})`);
      x.fillStyle = gr; x.fillRect(0, base - amp * 1.4, W, amp * 1.4 + 40);
    }
    // ground in perspective: grass, dirt path with wheel ruts, puddles that catch the moon
    const G = layer(); G.img = G.ctx.createImageData(w, h); const snow = P.p === "snow", wet = P.p === "rain";
    for (let j = Math.floor(hz * S); j < h; j++) {
      const Y = j / S, dy = Math.max(0.5, Y - hz), z = 120 / dy, dist = Math.min(1, z / 40);
      for (let i = 0; i < w; i++) {
        const X = i / S, wx = (X - W / 2) / dy * 1.6, k = (j * w + i) * 4;
        const path = Math.abs(wx + Math.sin(z * 0.15) * 0.15) < 0.55 + 0.1 * Tex.noise(z * 0.3, 1);
        const n1 = Tex.fbm(wx * 3, z * 0.8, 5), blade = Tex.noise(wx * 40, z * 3);
        let col;
        if (path) { const rut = Math.abs(Math.abs(wx) - 0.28) < 0.06 ? 0.75 : 1; col = grd.map(v => v * (0.85 + n1 * 0.9) * rut * 1.3); if (wet && Tex.fbm(wx * 2 + 5, z * 0.4, 3) > 0.62) col = fog.map((v, q) => mix(v * 0.35, col[q], 0.4) + Math.max(0, 1 - Math.abs(X - mx) / 120) * 60); }
        else col = grd.map((v, q) => v * (0.55 + n1 * 0.9 + blade * 0.35) * (snow ? 1 : [0.9, 1.05, 0.85][q]));
        col = col.map((v, q) => mix(v, fog[q] * 0.5, Math.pow(dist, 0.7) * 0.75));
        G.img.data.set([col[0], col[1], col[2], 255], k);
      }
    }
    G.ctx.putImageData(G.img, 0, 0); x.drawImage(G.cv, 0, 0, W, H);
    for (let i = 0; i < 30; i++) { // stones by the path with moonlit tops and contact shadows
      const t = Math.pow(r(), 1.3), yy = hz + 4 + t * (H - hz), side = r() < 0.5 ? -1 : 1, xx = W / 2 + side * (W * 0.03 + t * W * 0.3) + (r() - 0.5) * 40 * t, s = 2 + t * 26;
      x.fillStyle = "rgba(0,0,0,0.35)"; x.beginPath(); x.ellipse(xx + s * 0.3, yy, s * 1.2, s * 0.25, 0, 0, 7); x.fill();
      const sg = x.createRadialGradient(xx - s * 0.4, yy - s * 0.5, 0, xx, yy - s * 0.2, s * 1.1); sg.addColorStop(0, shade(P.hill, 2.4)); sg.addColorStop(1, shade(P.hill, 0.6));
      x.fillStyle = sg; x.beginPath(); x.ellipse(xx, yy, s, s * 0.6, 0, Math.PI, 0); x.fill();
    }
    let gr = x.createLinearGradient(0, hz - 10, 0, hz + H * 0.12); gr.addColorStop(0, `rgba(${P.fog},0.28)`); gr.addColorStop(1, `rgba(${P.fog},0)`); x.fillStyle = gr; x.fillRect(0, hz - 10, W, H * 0.12 + 10);
    gr = x.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.3, W / 2, H * 0.5, Math.max(W, H) * 0.75);
    gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,0.72)"); x.fillStyle = gr; x.fillRect(0, 0, W, H);
    bg = { c, P }; parts = [];
  }
  function trees(x, r, base, P, L) {
    const n = 18 + L * 10;
    for (let i = 0; i < n; i++) {
      const tx = r() * W; if (Math.abs(tx - W / 2) < W * 0.06 * L) continue;
      const h = H * (0.03 + L * 0.03) * (0.6 + r() * 0.8), w = h * (0.25 + r() * 0.15), y0 = base + 4 + r() * 10;
      x.fillStyle = shade(P.hill, 0.4 - L * 0.08);
      if (P.p === "snow" || P.p === "rain" || r() < 0.55) { // pines
        x.beginPath(); x.moveTo(tx, y0 - h);
        for (let k = 0; k < 5; k++) { const yy = y0 - h + (k + 1) * h / 5.5, ww = w * (k + 1) / 5; x.lineTo(tx + ww, yy); x.lineTo(tx + ww * 0.4, yy - h * 0.04); }
        for (let k = 4; k >= 0; k--) { const yy = y0 - h + (k + 1) * h / 5.5, ww = w * (k + 1) / 5; x.lineTo(tx - ww * 0.4, yy - h * 0.04); x.lineTo(tx - ww, yy); }
        x.closePath(); x.fill(); x.fillRect(tx - w * 0.06, y0 - h * 0.1, w * 0.12, h * 0.12);
      } else { // dead branchy trees
        x.strokeStyle = x.fillStyle; x.lineCap = "round";
        const br = (bx, by, len, ang, wd, d) => { if (d > 4 || len < 2) return; const ex = bx + Math.cos(ang) * len, ey = by + Math.sin(ang) * len; x.lineWidth = wd; x.beginPath(); x.moveTo(bx, by); x.lineTo(ex, ey); x.stroke(); br(ex, ey, len * 0.7, ang - 0.4 - r() * 0.3, wd * 0.65, d + 1); br(ex, ey, len * 0.7, ang + 0.4 + r() * 0.3, wd * 0.65, d + 1); };
        br(tx, y0, h * 0.4, -Math.PI / 2 + (r() - 0.5) * 0.2, w * 0.18, 0);
      }
    }
  }
  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(v * k + (k > 1 ? (k - 1) * 30 : 0)))));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }

  // ---------- monsters ----------
  const HUES = [[96, 120, 70], [120, 70, 60], [70, 90, 120], [130, 110, 80], [90, 60, 110], [60, 100, 100], [140, 130, 120], [80, 50, 40]];
  function makeMonster(seed, boss) {
    const r = rnd(seed * 31 + 5);
    const m = { seed, boss, r, w: 1 + r() * 0.35 + (boss ? 0.3 : 0), h: 1 + r() * 0.4 + (boss ? 0.25 : 0), lumps: [], fur: [], horns: [], eyes: [],
      col: HUES[Math.floor(r() * HUES.length)], eye: ["255,200,60", "255,80,40", "120,255,160", "160,200,255", "255,90,200"][Math.floor(r() * 5)],
      hornCol: r() < 0.5 ? "#d8cbb0" : "#2a2420", furry: r() < 0.6, arms: r() < 0.85, tusks: r() < 0.4, mouthW: 0.45 + r() * 0.25 };
    const nl = 9 + Math.floor(r() * 5); for (let i = 0; i < nl; i++) m.lumps.push(0.88 + r() * 0.24);
    for (let i = 0; i < 360; i++) { const a = r() * 6.28, d = Math.sqrt(r()); m.fur.push([Math.cos(a) * d * 0.95, Math.sin(a) * d * 0.95, (r() - 0.5) * 0.6, r()]); }
    const nh = boss ? 4 + Math.floor(r() * 3) : Math.floor(r() * 3) * 2; for (let i = 0; i < nh; i++) { const side = i % 2 ? 1 : -1; m.horns.push([side, 0.2 + Math.floor(i / 2) * 0.22 + r() * 0.1, 0.35 + r() * 0.4 + (boss ? 0.2 : 0)]); }
    const ne = boss ? 3 + Math.floor(r() * 3) : [1, 2, 2, 2, 3][Math.floor(r() * 5)];
    for (let i = 0; i < ne; i++) m.eyes.push([ne === 1 ? 0 : (i / (ne - 1) - 0.5) * 0.7, -0.38 - (i % 2) * 0.08 * (ne > 2), ne === 1 ? 0.17 : 0.1 + r() * 0.04]);
    m.blink = 0; m.mouth = 0.15; m.hitT = 0; m.alive = 1; m.lunge = 0;
    return m;
  }

  function drawMonster(m, cx, foot, s, t) {
    if (m.alive <= 0) return;
    const breathe = Math.sin(t * 2.1) * 0.025, sway = Math.sin(t * 1.3) * 0.04, bw = s * m.w, bh = s * m.h * (1 + breathe);
    const cy = foot - bh * 0.95;
    g.save(); g.globalAlpha = Math.max(0, m.alive);
    // ground shadow
    let gr = g.createRadialGradient(cx, foot, 0, cx, foot, bw * 1.1); gr.addColorStop(0, "rgba(0,0,0,0.55)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.beginPath(); g.ellipse(cx, foot, bw * 1.1, bw * 0.22, 0, 0, 7); g.fill();
    const [cr, cg, cb] = m.col, hit = m.hitT > 0 ? m.hitT : 0;
    // far away the monster sinks into the fog colour; up close it is fully lit
    const fk = m.fogK || 0, fc = m.fogCol || [0, 0, 0];
    const body = (k) => { const c = [cr, cg, cb].map((v, i) => Math.min(255, (v * k + hit * 200) * (1 - fk) + fc[i] * 0.55 * fk) | 0); return `rgb(${c[0]},${c[1]},${c[2]})`; };
    // legs
    for (const sd of [-1, 1]) {
      const lx = cx + sd * bw * 0.42, step = Math.sin(t * 3 + sd) * s * 0.03 * (m.walking ? 1 : 0.2);
      gr = g.createLinearGradient(lx - bw * 0.2, 0, lx + bw * 0.2, 0); gr.addColorStop(0, body(0.35)); gr.addColorStop(0.4, body(0.7)); gr.addColorStop(1, body(0.3));
      if (!m.skin) m.skin = Tex.skinPattern(m, g);
      g.fillStyle = m.skin; g.beginPath(); g.moveTo(lx - bw * 0.22, cy + bh * 0.3); g.quadraticCurveTo(lx - bw * 0.28, foot - bh * 0.2, lx - bw * 0.2, foot + step);
      g.lineTo(lx + bw * 0.22, foot + step); g.quadraticCurveTo(lx + bw * 0.26, foot - bh * 0.2, lx + bw * 0.2, cy + bh * 0.3); g.fill();
      gr = g.createLinearGradient(lx - bw * 0.25, 0, lx + bw * 0.25, 0); gr.addColorStop(0, "rgba(0,0,0,0.85)"); gr.addColorStop(0.35, `rgba(0,0,0,${0.35 + fk * 0.4})`); gr.addColorStop(1, "rgba(0,0,0,0.9)");
      g.fillStyle = gr; g.fill();
      g.fillStyle = m.hornCol; for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(lx + k * bw * 0.12 - bw * 0.04, foot + step); g.lineTo(lx + k * bw * 0.14, foot + step + s * 0.05); g.lineTo(lx + k * bw * 0.12 + bw * 0.04, foot + step); g.fill(); }
    }
    // arms behind/beside the body
    if (m.arms) for (const sd of [-1, 1]) {
      const sh = [cx + sd * bw * 0.8, cy - bh * 0.1], swing = Math.sin(t * 1.7 + sd * 2) * 0.25 + m.lunge * 0.9;
      const el = [sh[0] + sd * bw * 0.35, sh[1] + bh * 0.45 - m.lunge * bh * 0.3], hd = [el[0] + sd * bw * 0.05 - sd * swing * bw * 0.4, el[1] + bh * 0.45 - swing * bh * 0.5];
      if (!m.skin) m.skin = Tex.skinPattern(m, g);
      g.lineCap = "round"; g.lineWidth = bw * 0.26; g.beginPath(); g.moveTo(...sh); g.quadraticCurveTo(el[0], el[1], hd[0], hd[1]);
      g.strokeStyle = m.skin; g.stroke(); g.strokeStyle = `rgba(0,0,0,${0.5 + fk * 0.35})`; g.stroke();
      g.strokeStyle = `rgba(255,255,255,0.06)`; g.lineWidth = bw * 0.08; g.beginPath(); g.moveTo(sh[0] - sd * bw * 0.03, sh[1] - bw * 0.03); g.quadraticCurveTo(el[0] - sd * bw * 0.04, el[1] - bw * 0.04, hd[0], hd[1] - bw * 0.04); g.stroke();
      g.fillStyle = m.hornCol; for (let k = 0; k < 3; k++) { const a = Math.PI / 2 + (k - 1) * 0.45 + sd * 0.2; const bx = hd[0] + Math.cos(a) * bw * 0.08, by = hd[1] + Math.sin(a) * bw * 0.08;
        g.beginPath(); g.moveTo(bx - bw * 0.03, by); g.quadraticCurveTo(bx + Math.cos(a) * bw * 0.2, by + Math.sin(a) * bw * 0.16, bx + Math.cos(a + sd * 0.6) * bw * 0.22, by + Math.sin(a + sd * 0.6) * bw * 0.2); g.lineTo(bx + bw * 0.03, by); g.fill(); }
    }
    // body: the baked, per-pixel lit hide (see Tex.bakeHide), breathing and swaying
    if (!m.hide) m.hide = Tex.bakeHide(m);
    const R = m.hide.R;
    g.save(); g.translate(cx, cy); g.transform(1, 0, sway * 0.6, 1, 0, 0);
    g.drawImage(m.hide.img, -bw * R, -bh * R, bw * R * 2, bh * R * 2);
    if (hit > 0) { g.globalAlpha = hit * 0.55; g.drawImage(m.hide.sil, -bw * R, -bh * R, bw * R * 2, bh * R * 2); g.globalAlpha = 1; }
    if (fk > 0.01) {
      if (m.fogKey !== fc.join()) { const f = Tex.canvas(m.hide.sil.width, m.hide.sil.height), fx2 = f.getContext("2d"); fx2.drawImage(m.hide.sil, 0, 0); fx2.globalCompositeOperation = "source-in"; fx2.fillStyle = `rgb(${fc.map(v => v * 0.55 | 0)})`; fx2.fillRect(0, 0, f.width, f.height); m.fogSil = f; m.fogKey = fc.join(); }
      g.globalAlpha = Math.min(0.85, fk); g.drawImage(m.fogSil, -bw * R, -bh * R, bw * R * 2, bh * R * 2); g.globalAlpha = 1;
    }
    g.restore();
    // horns
    for (const [sd, pos, len] of m.horns) {
      const hx = cx + sd * bw * (0.25 + pos * 0.6), hy = cy - bh * (0.88 - pos * 0.35), L = len * s;
      gr = g.createLinearGradient(hx, hy, hx + sd * L * 0.6, hy - L); gr.addColorStop(0, shade(m.hornCol, 0.6)); gr.addColorStop(1, shade(m.hornCol, 1.2));
      g.fillStyle = gr; g.beginPath(); g.moveTo(hx - s * 0.06, hy + s * 0.04); g.quadraticCurveTo(hx + sd * L * 0.1, hy - L * 0.7, hx + sd * L * 0.55, hy - L);
      g.quadraticCurveTo(hx + sd * L * 0.15, hy - L * 0.45, hx + s * 0.07, hy + s * 0.03); g.fill();
      g.strokeStyle = "rgba(0,0,0,0.25)"; g.lineWidth = 1; for (let k = 1; k < 4; k++) { const u = k / 4; g.beginPath(); g.moveTo(hx - s * 0.05 * (1 - u) + sd * L * 0.12 * u, hy - L * 0.55 * u); g.lineTo(hx + s * 0.06 * (1 - u) + sd * L * 0.2 * u, hy - L * 0.5 * u); g.stroke(); }
    }
    // eyes: sockets, glowing irises, slit pupils, blinking
    const bl = m.blink > 0 ? 0.1 : 1;
    for (const [ex, ey, er] of m.eyes) {
      const px = cx + ex * bw, py = cy + ey * bh, R = er * s;
      g.fillStyle = "rgba(0,0,0,0.55)"; g.beginPath(); g.ellipse(px, py, R * 1.35, R * 1.2, 0, 0, 7); g.fill();
      gr = g.createRadialGradient(px, py, 0, px, py, R * 3.5); gr.addColorStop(0, `rgba(${m.eye},0.45)`); gr.addColorStop(1, `rgba(${m.eye},0)`); g.fillStyle = gr; g.beginPath(); g.arc(px, py, R * 3.5, 0, 7); g.fill();
      gr = g.createRadialGradient(px - R * 0.2, py - R * 0.2, 0, px, py, R); gr.addColorStop(0, "#fff8e0"); gr.addColorStop(0.35, `rgb(${m.eye})`); gr.addColorStop(1, "rgba(40,10,0,1)");
      g.fillStyle = gr; g.beginPath(); g.ellipse(px, py, R, R * bl, 0, 0, 7); g.fill();
      if (bl > 0.5) { g.fillStyle = "#0a0503"; g.beginPath(); g.ellipse(px + Math.sin(t * 0.7) * R * 0.15, py, R * 0.18, R * 0.75, 0, 0, 7); g.fill(); g.fillStyle = "rgba(255,255,255,0.8)"; g.beginPath(); g.arc(px - R * 0.35, py - R * 0.35, R * 0.15, 0, 7); g.fill(); }
      g.strokeStyle = body(0.3); g.lineWidth = R * 0.35; g.beginPath(); g.moveTo(px - R * 1.3, py - R * 1.1 - (m.mouth > 0.4 ? R * 0.3 : 0)); g.lineTo(px + R * 1.2, py - R * 0.8); g.stroke();
    }
    // mouth: dark throat, gums, tongue, shaded teeth and strings of saliva when it opens wide
    const mw = bw * m.mouthW, mh = bh * (0.06 + m.mouth * 0.32), my = cy + bh * 0.05;
    g.fillStyle = "rgba(0,0,0,0.5)"; g.beginPath(); g.ellipse(cx, my + mh * 0.15, mw * 1.08, mh * 1.2 + s * 0.02, 0, 0, 7); g.fill();
    gr = g.createRadialGradient(cx, my + mh * 0.2, 0, cx, my, mw); gr.addColorStop(0, "#3a0606"); gr.addColorStop(0.6, "#1a0303"); gr.addColorStop(1, "#070101");
    g.fillStyle = gr; g.beginPath(); g.ellipse(cx, my, mw, mh, 0, 0, 7); g.fill();
    g.save(); g.beginPath(); g.ellipse(cx, my, mw, mh, 0, 0, 7); g.clip();
    gr = g.createRadialGradient(cx, my + mh * 1.1, 0, cx, my + mh, mw * 0.7); gr.addColorStop(0, "#a8424a"); gr.addColorStop(1, "#4a1016");
    g.fillStyle = gr; g.beginPath(); g.ellipse(cx, my + mh * 0.95, mw * 0.6, mh * 0.55, 0, 0, 7); g.fill();         // tongue
    g.fillStyle = "rgba(255,200,200,0.12)"; g.beginPath(); g.ellipse(cx - mw * 0.1, my + mh * 0.6, mw * 0.2, mh * 0.08, 0, 0, 7); g.fill();
    g.fillStyle = "#5e1a1f"; g.beginPath(); g.ellipse(cx, my - mh, mw, mh * 0.28, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(cx, my + mh, mw, mh * 0.22, 0, 0, 7); g.fill(); // gums
    g.restore();
    const nt = 7 + (m.boss ? 4 : 0);
    const tooth = (tx, base, tip, half) => { const tg = g.createLinearGradient(tx - half, 0, tx + half, 0); tg.addColorStop(0, "#8a7d62"); tg.addColorStop(0.45, "#efe6cc"); tg.addColorStop(1, "#9c8e70");
      g.fillStyle = tg; g.beginPath(); g.moveTo(tx - half, base); g.quadraticCurveTo(tx - half * 0.3, (base + tip) / 2, tx, tip); g.quadraticCurveTo(tx + half * 0.3, (base + tip) / 2, tx + half, base); g.fill(); };
    for (let i = 0; i < nt; i++) { const u = (i + 0.5) / nt, tx = cx - mw + u * mw * 2, edge = Math.sqrt(1 - Math.pow(u * 2 - 1, 2)), tl = (s * 0.05 * edge + mh * 0.25) * (0.75 + ((m.seed * 7 + i * 13) % 5) / 10), half = mw / nt * 0.95;
      tooth(tx, my - mh * edge, my - mh * edge + tl, half); tooth(tx, my + mh * edge, my + mh * edge - tl * 0.8, half); }
    if (m.mouth > 0.35) { g.strokeStyle = "rgba(220,230,235,0.35)"; g.lineWidth = Math.max(1, s * 0.006);
      for (let i = 0; i < 3; i++) { const sxp = cx + (i - 1) * mw * 0.5 + Math.sin(t + i) * mw * 0.05; g.beginPath(); g.moveTo(sxp, my - mh * 0.8); g.quadraticCurveTo(sxp + mw * 0.05, my, sxp, my + mh * 0.8); g.stroke(); } }
    if (m.tusks) for (const sd of [-1, 1]) { const tg = g.createLinearGradient(cx + sd * mw * 0.6, my, cx + sd * mw, my - s * 0.3); tg.addColorStop(0, "#9a8b6a"); tg.addColorStop(1, "#f4ecd6"); g.fillStyle = tg;
      g.beginPath(); g.moveTo(cx + sd * mw * 0.75, my + mh * 0.3); g.quadraticCurveTo(cx + sd * mw * 1.0, my - s * 0.2, cx + sd * mw * 0.7, my - s * 0.32); g.lineTo(cx + sd * mw * 0.6, my + mh * 0.2); g.fill(); }
    // wet sheen on the lips
    g.strokeStyle = "rgba(255,255,255,0.12)"; g.lineWidth = Math.max(1, s * 0.01); g.beginPath(); g.ellipse(cx, my, mw * 1.02, mh * 1.05 + 1, 0, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
    g.restore();
  }

  // ---------- effects ----------
  function burst(x, y, n, col, spd = 1) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = (40 + Math.random() * 220) * spd; fx.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, life: 0.5 + Math.random() * 0.7, max: 1.2, col, r: 1 + Math.random() * 3 }); } }
  function ambient(dt, P) {
    const want = { snow: 220, rain: 260, ember: 90, spore: 70, fly: 40, dust: 80 }[P.p] || 60;
    while (parts.length < want) parts.push({ x: Math.random() * W, y: Math.random() * H, z: 0.3 + Math.random(), ph: Math.random() * 9 });
    for (const p of parts) {
      if (P.p === "rain") { p.y += 900 * p.z * dt; p.x -= 120 * p.z * dt; }
      else if (P.p === "snow") { p.y += 40 * p.z * dt; p.x += Math.sin(p.ph += dt) * 20 * dt; }
      else if (P.p === "ember") { p.y -= 30 * p.z * dt; p.x += Math.sin(p.ph += dt * 2) * 25 * dt; }
      else { p.x += Math.sin(p.ph += dt * 0.7) * 15 * dt; p.y += Math.cos(p.ph * 0.8) * 10 * dt; }
      if (p.y > H) p.y -= H; if (p.y < 0) p.y += H; if (p.x < 0) p.x += W; if (p.x > W) p.x -= W;
    }
  }
  function drawAmbient(P, t) {
    for (const p of parts) {
      if (P.p === "rain") { g.strokeStyle = `rgba(180,200,230,${0.15 * p.z})`; g.lineWidth = p.z; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - 3 * p.z, p.y + 16 * p.z); g.stroke(); }
      else if (P.p === "snow") { g.fillStyle = `rgba(255,255,255,${0.5 * p.z})`; g.beginPath(); g.arc(p.x, p.y, 1.3 * p.z, 0, 7); g.fill(); }
      else if (P.p === "ember") { g.fillStyle = `rgba(255,${120 + 60 * Math.sin(p.ph * 3)},40,${0.7 * p.z})`; g.fillRect(p.x, p.y, 1.8 * p.z, 1.8 * p.z); }
      else if (P.p === "fly") { const on = Math.sin(t * 2 + p.ph * 5) > 0.3; if (on) { g.fillStyle = "rgba(220,255,120,0.8)"; g.beginPath(); g.arc(p.x, p.y, 1.6, 0, 7); g.fill(); g.fillStyle = "rgba(220,255,120,0.12)"; g.beginPath(); g.arc(p.x, p.y, 7, 0, 7); g.fill(); } }
      else { g.fillStyle = `rgba(${P.fog},${0.25 * p.z})`; g.beginPath(); g.arc(p.x, p.y, 1.2 * p.z, 0, 7); g.fill(); }
    }
  }
  function fog(P, t) {
    const hz = horizon();
    for (let i = 0; i < 3; i++) {
      const y = hz + H * (0.02 + i * 0.07), off = (t * (8 + i * 6)) % W;
      for (let k = -1; k < 2; k++) { const gx = k * W + off + i * 200; const gr = g.createRadialGradient(gx + W / 2, y, 0, gx + W / 2, y, W * 0.5); gr.addColorStop(0, `rgba(${P.fog},${0.07 - i * 0.015})`); gr.addColorStop(1, `rgba(${P.fog},0)`); g.fillStyle = gr; g.fillRect(gx, y - H * 0.15, W, H * 0.3); }
    }
  }

  // ---------- frame ----------
  // view: { realm, monster, dist (1 far .. 0 at you), t, dt, danger }
  function draw(view) {
    if (!W) resize();
    if (g.reset) g.reset(); else { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; }   // a fresh state every frame
    if (view.stage && Math.abs(view.stage - stage) > 4) stage = view.stage;
    const key = `${view.realm}|${W}|${H}|${Math.round(stage / 8)}`;
    if (key !== bgKey || !bg) { paintBg(view.realm); bgKey = key; }
    const P = bg.P, t = view.t, dt = Math.min(0.05, view.dt);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    shake = Math.max(0, shake - dt * 30);
    const sx = (Math.random() - 0.5) * shake, sy = (Math.random() - 0.5) * shake;
    g.save(); g.translate(sx, sy);
    g.drawImage(bg.c, 0, 0, W, H);
    ambient(dt, P);
    const m = view.monster;
    if (m) {
      m.blink = m.blink > 0 ? m.blink - dt : (Math.random() < dt * 0.3 ? 0.14 : 0);
      m.hitT = Math.max(0, m.hitT - dt * 4); m.lunge = Math.max(0, m.lunge - dt * 2);
      const d = Math.max(0, Math.min(1, view.dist)), near = 1 - d, hz = horizon();
      const room = (stage || H * 0.6) - hz;                 // ground visible between horizon and the panel
      const foot = hz + H * 0.015 + Math.pow(near, 1.6) * (room + H * 0.06);
      const s = Math.min(W * 0.3, (foot - H * 0.04) / 2.3) * (0.18 + Math.pow(near, 2.2) * 0.82) * (m.boss ? 1.12 : 1);
      const cx = W / 2 + Math.sin(t * 0.6 + m.seed) * W * 0.02 * d;
      m.mouth = Math.max(0, Math.min(1, m.mouth || 0));
      m.fogK = Math.max(0, d - 0.25) * 0.75; m.fogCol = P.fog.split(",").map(Number);
      g.save(); try { drawMonster(m, cx, foot, s, t); } catch (e) { console.error(e); } g.restore();
      m._screen = { x: cx, y: foot - s * m.h, s };
    }
    fog(P, t);
    drawAmbient(P, t);
    for (let i = fx.length - 1; i >= 0; i--) { const p = fx[i]; p.life -= dt; if (p.life <= 0) { fx.splice(i, 1); continue; } p.vy += 260 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      g.fillStyle = `rgba(${p.col},${Math.min(1, p.life / 0.4)})`; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 7); g.fill(); }
    g.restore();
    // danger tint at the edges, white hit flash, red damage flash
    const dg = view.danger || 0;
    if (dg > 0.05) { const gr = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.7); gr.addColorStop(0, "rgba(120,0,0,0)"); gr.addColorStop(1, `rgba(120,0,0,${dg * 0.5 * (0.8 + 0.2 * Math.sin(t * 8))})`); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
    const torch = 0.16 + 0.05 * Math.sin(t * 9.3) + 0.04 * Math.sin(t * 23.7 + 1) + 0.03 * Math.sin(t * 4.1);
    let tg = g.createRadialGradient(W / 2, H * 1.05, 0, W / 2, H * 1.05, H * 0.75); tg.addColorStop(0, `rgba(255,150,70,${torch})`); tg.addColorStop(1, "rgba(255,150,70,0)");
    g.globalCompositeOperation = "lighter"; g.fillStyle = tg; g.fillRect(0, H * 0.3, W, H * 0.7); g.globalCompositeOperation = "source-over";
    if (!grainCv) grainCv = Tex.grain();
    g.globalAlpha = 0.06; g.globalCompositeOperation = "overlay";
    const ox = Math.random() * 256, oy = Math.random() * 256;
    for (let yy = -oy; yy < H; yy += 256) for (let xx = -ox; xx < W; xx += 256) g.drawImage(grainCv, xx, yy);
    g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
    if (flash > 0) { g.fillStyle = `rgba(255,250,235,${flash})`; g.fillRect(0, 0, W, H); flash = Math.max(0, flash - dt * 3); }
    if (redFlash > 0) { g.fillStyle = `rgba(170,0,0,${redFlash})`; g.fillRect(0, 0, W, H); redFlash = Math.max(0, redFlash - dt * 1.5); }
  }

  addEventListener("resize", resize);
  return {
    draw, makeMonster, resize,
    hit(m, big) { if (!m) return; m.hitT = 1; shake += big ? 14 : 2.5; const p = m._screen; if (p) burst(p.x + (Math.random() - 0.5) * p.s, p.y + (Math.random() - 0.3) * p.s, big ? 40 : 5, "255,230,170", big ? 1.6 : 0.6); },
    lunge(m) { if (!m) return; m.lunge = 1; m.mouth = 0.9; shake += 6; redFlash = Math.max(redFlash, 0.12); },
    kill(m) { if (!m) return; const p = m._screen; flash = 0.5; shake += 18; if (p) { burst(p.x, p.y, 90, "255,200,120", 2); burst(p.x, p.y, 60, "60,50,45", 1.2); } },
    eaten() { redFlash = 0.85; shake += 30; },
  };
})();
