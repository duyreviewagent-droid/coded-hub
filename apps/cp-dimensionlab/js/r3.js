// A small painter's-algorithm 3D renderer on the 2D canvas (polygons, lines, spheres, dots).
'use strict';
const R3 = {
  cam: null, list: [], f: 600, cx: 0, cy: 0,
  light: (() => { const l = [0.4, 0.85, 0.35], m = Math.hypot(...l); return l.map(v => v / m); })(),
  begin(cam) {
    this.cam = cam; this.list.length = 0;
    this.f = cam.fpx || (cam.f || 0.9) * H; this.cx = cam.cx == null ? W / 2 : cam.cx; this.cy = cam.cy == null ? H / 2 : cam.cy;
    this.cyaw = Math.cos(cam.yaw); this.syaw = Math.sin(cam.yaw);
    this.cp = Math.cos(cam.pitch); this.sp = Math.sin(cam.pitch);
  },
  // world → camera space (x right, y up, z forward)
  toCam(p) {
    const dx = p[0] - this.cam.x, dy = p[1] - this.cam.y, dz = p[2] - this.cam.z;
    const x = dx * this.cyaw - dz * this.syaw, z1 = dx * this.syaw + dz * this.cyaw;
    return [x, dy * this.cp - z1 * this.sp, dy * this.sp + z1 * this.cp];
  },
  proj(c) { return [this.cx + c[0] / c[2] * this.f, this.cy - c[1] / c[2] * this.f]; },
  screen(p) { const c = this.toCam(p); return c[2] > 0.05 ? [...this.proj(c), c[2]] : null; },
  clip(cs) {                                        // clip a camera-space polygon against the near plane
    const N = 0.05, out = [];
    for (let i = 0; i < cs.length; i++) {
      const a = cs[i], b = cs[(i + 1) % cs.length], ain = a[2] > N, bin = b[2] > N;
      if (ain) out.push(a);
      if (ain !== bin) { const t = (N - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, N]); }
    }
    return out;
  },
  // opts: {stroke, lw, alpha, shade (default true), cull, glow, bias}
  poly(pts, color, opts = {}) {
    let shadeK = 1;
    const a = pts[0], b = pts[1], c = pts[2];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const nl = Math.hypot(...n) || 1;
    if (opts.cull) { const d = (this.cam.x - a[0]) * n[0] + (this.cam.y - a[1]) * n[1] + (this.cam.z - a[2]) * n[2]; if (d <= 0) return; }
    if (opts.shade !== false) { const d = Math.abs(n[0] * this.light[0] + n[1] * this.light[1] + n[2] * this.light[2]) / nl; shadeK = 0.45 + 0.55 * d; }
    let cs = pts.map(p => this.toCam(p));
    if (cs.every(q => q[2] < 0.05)) return;
    if (cs.some(q => q[2] < 0.05)) cs = this.clip(cs);
    if (cs.length < 3) return;
    let z = 0; for (const q of cs) z += q[2]; z /= cs.length;
    this.list.push({ t: 0, z: z + (opts.bias || 0), s: cs.map(q => this.proj(q)), col: [color[0] * shadeK, color[1] * shadeK, color[2] * shadeK], o: opts });
  },
  line(p, q, color, lw = 2, alpha = 1, bias = 0) {
    let a = this.toCam(p), b = this.toCam(q); const N = 0.05;
    if (a[2] < N && b[2] < N) return;
    if (a[2] < N || b[2] < N) { const t = (N - a[2]) / (b[2] - a[2]); const m = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, N]; if (a[2] < N) a = m; else b = m; }
    this.list.push({ t: 1, z: (a[2] + b[2]) / 2 + bias, s: [this.proj(a), this.proj(b)], col: color, lw, a: alpha, zz: Math.min(a[2], b[2]) });
  },
  sphere(p, r, color, alpha = 1, glow = 0) {
    const c = this.toCam(p); if (c[2] < 0.1) return;
    const s = this.proj(c);
    this.list.push({ t: 2, z: c[2], s, r: r / c[2] * this.f, col: color, a: alpha, glow });
  },
  dot(p, r, color, alpha = 1) {
    const c = this.toCam(p); if (c[2] < 0.1) return;
    this.list.push({ t: 3, z: c[2] - 0.01, s: this.proj(c), r, col: color, a: alpha });
  },
  flush() {
    this.list.sort((a, b) => b.z - a.z);
    for (const e of this.list) {
      if (e.t === 0) {
        const o = e.o;
        X.beginPath(); X.moveTo(e.s[0][0], e.s[0][1]);
        for (let i = 1; i < e.s.length; i++) X.lineTo(e.s[i][0], e.s[i][1]);
        X.closePath();
        if (o.fill !== false) { X.fillStyle = rgba(e.col, o.alpha == null ? 1 : o.alpha); X.fill(); }
        if (o.stroke) { X.strokeStyle = o.stroke; X.lineWidth = o.lw || 1; X.stroke(); }
      } else if (e.t === 1) {
        X.strokeStyle = rgba(e.col, e.a); X.lineWidth = Math.max(0.6, e.lw * clamp(6 / e.zz, 0.4, 2.2)); X.lineCap = 'round';
        X.beginPath(); X.moveTo(e.s[0][0], e.s[0][1]); X.lineTo(e.s[1][0], e.s[1][1]); X.stroke();
      } else if (e.t === 2) {
        const [x, y] = e.s, r = Math.max(0.5, e.r), c = e.col;
        if (e.glow) { const g2 = X.createRadialGradient(x, y, r * 0.8, x, y, r * 1.8); g2.addColorStop(0, rgba(c, 0.35 * e.a)); g2.addColorStop(1, rgba(c, 0)); X.fillStyle = g2; X.beginPath(); X.arc(x, y, r * 1.8, 0, TAU); X.fill(); }
        const g = X.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r);
        g.addColorStop(0, rgba([Math.min(255, c[0] + 120), Math.min(255, c[1] + 120), Math.min(255, c[2] + 120)], e.a));
        g.addColorStop(0.55, rgba(c, e.a)); g.addColorStop(1, rgba([c[0] * 0.3, c[1] * 0.3, c[2] * 0.3], e.a));
        X.fillStyle = g; X.beginPath(); X.arc(x, y, r, 0, TAU); X.fill();
      } else {
        X.fillStyle = rgba(e.col, e.a); X.beginPath(); X.arc(e.s[0], e.s[1], e.r, 0, TAU); X.fill();
      }
    }
    X.lineCap = 'butt';
  },
  box(x0, y0, z0, x1, y1, z1, color, opts = {}) {   // axis-aligned box as 6 quads
    const P = (x, y, z) => [x, y, z];
    const f = [
      [P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0)], [P(x1, y0, z1), P(x0, y0, z1), P(x0, y1, z1), P(x1, y1, z1)],
      [P(x0, y0, z1), P(x0, y0, z0), P(x0, y1, z0), P(x0, y1, z1)], [P(x1, y0, z0), P(x1, y0, z1), P(x1, y1, z1), P(x1, y1, z0)],
      [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], [P(x0, y0, z1), P(x1, y0, z1), P(x1, y0, z0), P(x0, y0, z0)],
    ];
    for (const q of f) this.poly(q, color, opts);
  },
};
