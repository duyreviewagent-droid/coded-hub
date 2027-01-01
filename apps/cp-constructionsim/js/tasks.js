// The jobs, each a hard-timing minigame drawn on the overlay canvas:
// bolt-up (impact wrench), torque check, stick weld (through the helmet), drift pins (sledge), clip-angle repair,
// and the crane landing (that one plays out in 3D; this draws its gauge).
const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';
const TAU = Math.PI * 2;

function panel(g, x, y, w, h, title, tool) {
  g.save();
  g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 30;
  const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, 'rgba(30,32,36,.94)'); gr.addColorStop(1, 'rgba(16,17,20,.94)');
  g.fillStyle = gr; rr(g, x, y, w, h, 16); g.fill(); g.shadowBlur = 0;
  g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 1; rr(g, x + 0.5, y + 0.5, w - 1, h - 1, 16); g.stroke();
  // hazard stripe header
  g.save(); rr(g, x, y, w, 6, 3); g.clip(); for (let k = -10; k < w / 14 + 10; k++) { g.fillStyle = k % 2 ? '#151515' : '#f2c414'; g.beginPath(); g.moveTo(x + k * 14, y); g.lineTo(x + k * 14 + 14, y); g.lineTo(x + k * 14 + 8, y + 6); g.lineTo(x + k * 14 - 6, y + 6); g.fill(); } g.restore();
  g.fillStyle = '#f2c414'; g.font = `800 13px ${FONT}`; g.textAlign = 'left'; g.fillText(title.toUpperCase(), x + 18, y + 30);
  g.fillStyle = '#8f8d87'; g.font = `600 11px ${FONT}`; g.textAlign = 'right'; g.fillText(tool, x + w - 18, y + 30);
  g.restore();
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function hint(g, x, y, text) { g.fillStyle = '#cfcac0'; g.font = `600 13px ${FONT}`; g.textAlign = 'center'; g.fillText(text, x, y); }
function flashMsg(g, x, y, m) { if (!m || m.t <= 0) return; g.globalAlpha = Math.min(1, m.t * 2); g.fillStyle = m.good ? '#6fe08a' : '#ff5a4a'; g.font = `900 22px ${FONT}`; g.textAlign = 'center'; g.fillText(m.text, x, y); g.globalAlpha = 1; }
function hexBolt(g, x, y, r, done, glow) {
  g.save(); g.translate(x, y);
  if (glow) { g.shadowColor = '#ffb02a'; g.shadowBlur = 18; }
  g.fillStyle = '#26282b'; g.beginPath(); g.arc(0, 0, r * 1.15, 0, TAU); g.fill(); g.shadowBlur = 0;
  if (done) {
    g.fillStyle = '#9a9ea3'; g.beginPath(); g.arc(0, 0, r * 1.05, 0, TAU); g.fill();       // washer
    const gr = g.createLinearGradient(-r, -r, r, r); gr.addColorStop(0, '#c9cdd1'); gr.addColorStop(1, '#5a5e63');
    g.fillStyle = gr; g.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + 0.3; g.lineTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85); } g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,0,0,.3)'; g.font = `700 ${r * 0.5}px ${FONT}`; g.textAlign = 'center'; g.fillText('A325', 0, r * 0.18);
  } else { g.strokeStyle = glow ? '#ffb02a' : '#4a4d51'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, r * 0.75, 0, TAU); g.stroke(); }
  g.restore();
}

class Base {
  constructor(p, audio) { this.p = p; this.A = audio; this.ev = []; this.msg = null; this.t = 0; this.lock = 0; this.fumbles = 0; }
  say(text, good, t = 1.1) { this.msg = { text, good, t }; }
  tick(dt) { this.t += dt; if (this.msg) this.msg.t -= dt; if (this.lock > 0) this.lock -= dt; }
  penalty(sec, text) { this.ev.push({ type: 'penalty', sec }); this.say(text + `  −${sec}s`, false); }
  take() { const e = this.ev; this.ev = []; return e; }
}

// ---------------------------------------------------------------- impact wrench: SPACE in the green
export class BoltGame extends Base {
  constructor(p, A) { super(p, A); this.i = 0; this.a = Math.random() * 360; this.dir = 1; this.spin = 0; this.newZone(); this.title = 'Bolt up connection'; this.tool = 'Impact wrench · A325 bolts'; }
  newZone() { this.zc = (this.a + 140 + Math.random() * 160) % 360; this.w = this.p.arc * (1 - this.i * 0.03); if (this.i > 0 && Math.random() < 0.5) this.dir *= -1; }
  update(dt, I) {
    this.tick(dt);
    if (this.spin > 0) { this.spin -= dt; if (this.spin <= 0) { this.i++; if (this.i >= this.p.n) this.ev.push({ type: 'done' }); else this.newZone(); } return; }
    const sp = this.p.speed * 360 * (1 + this.i * 0.05);
    this.a = (this.a + this.dir * sp * dt + 360) % 360;
    if ((I.space || I.click) && this.lock <= 0) {
      const d = Math.abs(((this.a - this.zc + 540) % 360) - 180);
      if (d <= this.w / 2) { this.A.wrench(0.5, 1); this.spin = 0.48; this.say(d < this.w * 0.18 ? 'PERFECT' : 'TIGHT', true, 0.7); }
      else { this.A.wrenchFail(); this.lock = 0.9; this.penalty(this.p.pen, 'CROSS-THREADED'); }
    }
  }
  draw(g, W, H) {
    const w = 640, h = 330, x = (W - w) / 2, y = H - h - 70; panel(g, x, y, w, h, this.title, this.tool);
    // the plate
    const px = x + 40, py = y + 54, pw = 250, ph = 230;
    const gr = g.createLinearGradient(px, py, px + pw, py + ph); gr.addColorStop(0, '#7d3826'); gr.addColorStop(1, '#5e2a1c'); g.fillStyle = gr; rr(g, px, py, pw, ph, 6); g.fill();
    g.fillStyle = 'rgba(0,0,0,.15)'; for (let k = 0; k < 60; k++) g.fillRect(px + (k * 37) % pw, py + (k * 53) % ph, 3, 2);
    g.fillStyle = '#6d7175'; rr(g, px + pw / 2 - 45, py + 10, 90, ph - 20, 4); g.fill();   // clip angle
    const n = this.p.n, rows = Math.ceil(n / 2);
    for (let k = 0; k < n; k++) { const c = k % 2, r = Math.floor(k / 2); const bx = px + pw / 2 + (c ? 22 : -22), by = py + 34 + r * ((ph - 68) / Math.max(1, rows - 1 || 1)); hexBolt(g, bx, by, 15, k < this.i || (k === this.i && this.spin > 0 && this.spin < 0.2), k === this.i); }
    // the gauge
    const cx = x + w - 170, cy = y + 170, R = 100;
    g.fillStyle = '#0d0e10'; g.beginPath(); g.arc(cx, cy, R + 10, 0, TAU); g.fill();
    g.strokeStyle = '#2c2f33'; g.lineWidth = 14; g.beginPath(); g.arc(cx, cy, R - 6, 0, TAU); g.stroke();
    const z0 = (this.zc - this.w / 2 - 90) * Math.PI / 180, z1 = (this.zc + this.w / 2 - 90) * Math.PI / 180;
    g.strokeStyle = '#3fbf5f'; g.beginPath(); g.arc(cx, cy, R - 6, z0, z1); g.stroke();
    g.strokeStyle = '#8af0a2'; g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, R - 6, (this.zc - this.w * 0.09 - 90) * Math.PI / 180, (this.zc + this.w * 0.09 - 90) * Math.PI / 180); g.stroke();
    for (let k = 0; k < 36; k++) { const a = k / 36 * TAU; g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(cx + Math.cos(a) * (R - 18), cy + Math.sin(a) * (R - 18)); g.lineTo(cx + Math.cos(a) * (R - 24), cy + Math.sin(a) * (R - 24)); g.stroke(); }
    const na = (this.a - 90) * Math.PI / 180;
    g.strokeStyle = this.lock > 0 ? '#ff5a4a' : '#f2c414'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(na) * (R - 4), cy + Math.sin(na) * (R - 4)); g.stroke();
    g.fillStyle = '#f2c414'; g.beginPath(); g.arc(cx, cy, 7, 0, TAU); g.fill();
    g.fillStyle = '#fff'; g.font = `800 20px ${FONT}`; g.textAlign = 'center'; g.fillText(`${Math.min(this.i + 1, n)} / ${n}`, cx, cy + 46);
    hint(g, x + w / 2, y + h - 16, this.lock > 0 ? 'Backing it out…' : 'SPACE when the needle is in the green');
    flashMsg(g, cx, y + 64, this.msg);
  }
}

// ---------------------------------------------------------------- torque wrench: hold SPACE, release in the band
export class TorqueGame extends Base {
  constructor(p, A) { super(p, A); this.i = 0; this.T = 0; this.held = false; this.nextClick = 0; this.wait = 0; this.title = 'Torque check'; this.tool = 'Dial torque wrench'; this.max = Math.round(p.target * 1.6 / 50) * 50; }
  update(dt, I) {
    this.tick(dt);
    if (this.wait > 0) { this.wait -= dt; if (this.wait <= 0) { this.T = 0; this.nextClick = 0; if (this.i >= this.p.n) this.ev.push({ type: 'done' }); } return; }
    const lo = this.p.target * (1 - this.p.band / 2), hi = this.p.target * (1 + this.p.band / 2);
    if (I.spaceHeld && this.lock <= 0) {
      this.held = true;
      const jitter = 1 + Math.sin(this.t * 23) * 0.25 + Math.sin(this.t * 37) * 0.15;
      this.T += this.p.rate * (60 + this.T * 0.75) * dt * jitter;
      if (this.T > this.nextClick) { this.A.ratchet(Math.floor(this.T / 20)); this.nextClick += 22; }
      if (this.T > this.p.target * 1.32) { this.A.snap(); this.held = false; this.lock = 1.2; this.wait = 1.2; this.penalty(this.p.pen + 2, 'BOLT SNAPPED'); }
    } else if (this.held) {
      this.held = false;
      if (this.T >= lo && this.T <= hi) { this.A.torqueClick(); this.i++; this.wait = 0.55; this.say(Math.abs(this.T - this.p.target) < this.p.target * this.p.band * 0.15 ? 'SPOT ON' : 'IN SPEC', true, 0.7); }
      else if (this.T < lo) { this.A.bad(); this.wait = 0.7; this.penalty(1, 'UNDER-TORQUED'); }
      else { this.A.bad(); this.wait = 0.9; this.penalty(this.p.pen, 'OVER-TORQUED'); }
    }
  }
  draw(g, W, H) {
    const w = 560, h = 330, x = (W - w) / 2, y = H - h - 70; panel(g, x, y, w, h, this.title, this.tool);
    const cx = x + w / 2, cy = y + 222, R = 128, a0 = Math.PI * 0.85, a1 = Math.PI * 2.15;
    const ang = v => a0 + (a1 - a0) * Math.min(1, v / this.max);
    g.fillStyle = '#e9e5da'; g.beginPath(); g.arc(cx, cy, R + 8, Math.PI * 0.8, Math.PI * 2.2); g.lineTo(cx, cy); g.fill();
    const lo = this.p.target * (1 - this.p.band / 2), hi = this.p.target * (1 + this.p.band / 2);
    g.strokeStyle = '#3fbf5f'; g.lineWidth = 18; g.beginPath(); g.arc(cx, cy, R - 12, ang(lo), ang(hi)); g.stroke();
    g.strokeStyle = '#d83a2a'; g.beginPath(); g.arc(cx, cy, R - 12, ang(this.p.target * 1.32), a1); g.stroke();
    g.fillStyle = '#222'; g.font = `700 11px ${FONT}`; g.textAlign = 'center';
    for (let v = 0; v <= this.max; v += 50) { const a = ang(v); g.strokeStyle = '#222'; g.lineWidth = v % 100 ? 1 : 2; g.beginPath(); g.moveTo(cx + Math.cos(a) * (R - 2), cy + Math.sin(a) * (R - 2)); g.lineTo(cx + Math.cos(a) * (R - (v % 100 ? 10 : 18)), cy + Math.sin(a) * (R - (v % 100 ? 10 : 18))); g.stroke(); if (v % 100 === 0) g.fillText(v, cx + Math.cos(a) * (R - 32), cy + Math.sin(a) * (R - 32) + 4); }
    g.font = `800 10px ${FONT}`; g.fillText('N·m', cx, cy - 40);
    const na = ang(this.T);
    g.strokeStyle = '#c4161c'; g.lineWidth = 3.5; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx - Math.cos(na) * 16, cy - Math.sin(na) * 16); g.lineTo(cx + Math.cos(na) * (R - 6), cy + Math.sin(na) * (R - 6)); g.stroke();
    g.fillStyle = '#333'; g.beginPath(); g.arc(cx, cy, 9, 0, TAU); g.fill();
    g.fillStyle = '#fff'; g.font = `800 15px ${FONT}`; g.fillText(`Spec ${this.p.target} N·m ±${Math.round(this.p.band * 50)}%`, cx, y + 58);
    g.fillStyle = '#9c9a94'; g.font = `700 13px ${FONT}`; g.fillText(`Bolt ${Math.min(this.i + 1, this.p.n)} of ${this.p.n}`, cx, y + 78);
    hint(g, cx, y + h - 16, 'HOLD SPACE to pull · let go inside the green');
    flashMsg(g, cx, cy + 50, this.msg);
  }
}

// ---------------------------------------------------------------- stick weld: hold the mouse, keep the arc on the puddle
export class WeldGame extends Base {
  constructor(p, A) {
    super(p, A); this.title = 'Weld moment connection'; this.tool = 'Stick welder · E7018';
    this.u = 0; this.on = false; this.q = 0; this.qt = 0; this.cx = 0; this.cy = 0; this.trail = []; this.started = false; this.broke = 0; this.restarts = 0;
    // the joint: a wobbly line across the screen (normalised coords)
    const k = Math.random() * 10; this.path = u => ({ x: -0.32 + 0.64 * u, y: 0.06 * Math.sin(u * 7 + k) + 0.04 * Math.sin(u * 17 + k * 2) });
    const s = this.path(0); this.cx = s.x; this.cy = s.y + 0.05;
  }
  update(dt, I) {
    this.tick(dt);
    if (this.wait > 0) { this.wait -= dt; if (this.wait <= 0) this.reset(); return; }
    this.cx += I.mdx * 0.0011; this.cy += I.mdy * 0.0011;
    this.cx = Math.max(-0.48, Math.min(0.48, this.cx)); this.cy = Math.max(-0.35, Math.min(0.35, this.cy));
    const held = I.mouseHeld || I.spaceHeld;
    const P = this.path(this.u), S = this.scale || 700;
    const d = Math.hypot((this.cx - P.x) * S, (this.cy - P.y) * S);
    const r = this.p.radius;
    if (!held) this.needRelease = false;
    if (held && !this.on && !this.needRelease) { this.on = true; this.A.weldOn(); if (this.started) { this.q -= 0.03 * Math.max(1, this.qt); this.say('RESTRIKE', false, 0.6); } this.started = true; }
    if (!held && this.on) { this.on = false; this.A.weldOff(); }
    if (this.on) {
      if (d > r * 1.7) { this.broke += dt; if (this.broke > 0.25) { this.on = false; this.needRelease = true; this.A.weldOff(); this.say('ARC BROKE', false); this.q -= 0.03 * Math.max(1, this.qt); } }
      else {
        this.broke = 0;
        const acc = d < r * 0.5 ? 1 : Math.max(0, 1 - (d - r * 0.5) / (r * 0.7));
        this.q += acc * dt; this.qt += dt;
        this.u += this.p.speed * dt * (0.9 + Math.sin(this.t * 1.7) * 0.25);
        this.A.weldSet(acc);
        if (Math.random() < dt * 30) this.trail.push({ x: this.cx, y: this.cy, a: acc });
        if (this.u >= 1) {
          this.on = false; this.A.weldOff();
          const Q = this.q / Math.max(0.01, this.qt);
          this.quality = Q;
          if (Q >= this.p.need) { this.A.ok(); this.ev.push({ type: 'done', quality: Q }); }
          else { this.A.grind(1.2); this.wait = 1.4; this.penalty(this.p.pen, `POROSITY ${Math.round(Q * 100)}% — GRIND IT OUT`); }
        }
      }
    }
  }
  reset() { this.u = 0; this.q = 0; this.qt = 0; this.trail = []; this.started = false; const s = this.path(0); this.cx = s.x; this.cy = s.y + 0.05; }
  draw(g, W, H) {
    const S = this.scale = Math.min(W, H * 1.4);
    const ox = W / 2, oy = H / 2;
    // welding helmet: the world is nearly black through a shade-10 lens, except the arc
    g.fillStyle = 'rgba(4,10,4,.93)'; g.fillRect(0, 0, W, H);
    const P = this.path(this.u), px = ox + P.x * S, py = oy + P.y * S;
    // the plates, barely visible
    g.strokeStyle = 'rgba(80,120,70,.35)'; g.lineWidth = 2; g.beginPath();
    for (let k = 0; k <= 60; k++) { const q = this.path(k / 60); g.lineTo(ox + q.x * S, oy + q.y * S); } g.stroke();
    if (this.on) { const gl = g.createRadialGradient(px, py, 0, px, py, 260); gl.addColorStop(0, 'rgba(140,255,150,.25)'); gl.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gl; g.fillRect(0, 0, W, H); }
    // the bead you've laid
    for (const t of this.trail) { g.fillStyle = t.a > 0.7 ? 'rgba(180,255,170,.55)' : t.a > 0.35 ? 'rgba(220,230,120,.55)' : 'rgba(255,120,80,.6)'; g.beginPath(); g.ellipse(ox + t.x * S, oy + t.y * S, 6 + (1 - t.a) * 6, 4 + (1 - t.a) * 5, 0.4, 0, TAU); g.fill(); }
    // the puddle target and the joint ahead
    g.strokeStyle = 'rgba(160,255,160,.5)'; g.setLineDash([6, 6]); g.lineWidth = 1.5; g.beginPath(); g.arc(px, py, this.p.radius, 0, TAU); g.stroke(); g.setLineDash([]);
    g.fillStyle = 'rgba(200,255,200,.8)'; g.beginPath(); g.arc(px, py, 3, 0, TAU); g.fill();
    // your rod tip
    const cx = ox + this.cx * S, cy = oy + this.cy * S;
    if (this.on) { const a = g.createRadialGradient(cx, cy, 0, cx, cy, 46); a.addColorStop(0, 'rgba(255,255,255,1)'); a.addColorStop(0.15, 'rgba(210,255,210,.95)'); a.addColorStop(1, 'rgba(60,200,80,0)'); g.fillStyle = a; g.beginPath(); g.arc(cx, cy, 46, 0, TAU); g.fill();
      for (let k = 0; k < 6; k++) { const an = Math.random() * TAU, l = 10 + Math.random() * 50; g.strokeStyle = 'rgba(230,255,200,.8)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(an) * l, cy + Math.sin(an) * l + l * 0.3); g.stroke(); } }
    else { g.strokeStyle = 'rgba(200,220,200,.7)'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, 6, 0, TAU); g.stroke(); }
    // helmet lens frame + readouts
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, H - 120, W, 120);
    g.fillStyle = '#9fd49a'; g.font = `800 14px ${FONT}`; g.textAlign = 'center'; g.fillText('WELD MOMENT CONNECTION  ·  E7018  ·  125 A', W / 2, H - 92);
    const Q = this.qt > 0 ? this.q / this.qt : 1;
    g.fillStyle = Q >= this.p.need ? '#9fd49a' : '#ff8a6a'; g.font = `900 18px ${FONT}`; g.fillText(`BEAD QUALITY ${Math.round(Q * 100)}%   ·   NEED ${Math.round(this.p.need * 100)}%`, W / 2, H - 66);
    g.fillStyle = '#25331f'; g.fillRect(W * 0.3, H - 52, W * 0.4, 8); g.fillStyle = '#9fd49a'; g.fillRect(W * 0.3, H - 52, W * 0.4 * Math.min(1, this.u), 8);
    hint(g, W / 2, H - 22, this.wait > 0 ? 'Grinding out the bad weld…' : 'HOLD the mouse button (or SPACE) to strike the arc · move the mouse to keep it on the ring');
    flashMsg(g, W / 2, oy - 120, this.msg);
  }
}

// ---------------------------------------------------------------- drift pins: swing at the top of the power meter
export class DriftGame extends Base {
  constructor(p, A) { super(p, A); this.title = 'Drive drift pins'; this.tool = 'Sledge · spud wrench'; this.i = 0; this.ph = Math.random(); this.swing = 0; }
  level() { return (1 - Math.cos(this.ph * TAU)) / 2; }
  update(dt, I) {
    this.tick(dt);
    if (this.swing > 0) { this.swing -= dt; if (this.swing <= 0 && this.i >= this.p.n) this.ev.push({ type: 'done' }); return; }
    this.ph += dt * this.p.freq * (1 + this.i * 0.08);
    if ((I.space || I.click) && this.lock <= 0) {
      const L = this.level();
      this.swing = 0.28;
      if (L >= 1 - this.p.window) { this.i++; this.A.hammer(1, true); this.say(L > 1 - this.p.window * 0.3 ? 'SQUARE HIT' : 'GOOD', true, 0.6); }
      else { this.A.hammer(0.6, false); this.lock = 0.5; this.penalty(this.p.pen, L < 0.5 ? 'NO POWER' : 'GLANCED OFF'); }
    }
  }
  draw(g, W, H) {
    const w = 600, h = 330, x = (W - w) / 2, y = H - h - 70; panel(g, x, y, w, h, this.title, this.tool);
    // two plates with holes coming into line
    const cx = x + 220, cy = y + 180, off = (1 - this.i / this.p.n) * 26;
    g.fillStyle = '#7d3826'; rr(g, cx - 140, cy - 80, 200, 160, 6); g.fill();
    g.fillStyle = '#6d7175'; rr(g, cx - 60 + off * 0.5, cy - 90, 200, 180, 6); g.fill();
    g.fillStyle = '#0a0a0a'; for (const dy of [-45, 0, 45]) { g.beginPath(); g.arc(cx + off * 0.5, cy + dy, 13, 0, TAU); g.fill(); }
    g.fillStyle = 'rgba(125,56,38,.9)'; for (const dy of [-45, 0, 45]) { g.beginPath(); g.arc(cx + off * 0.5, cy + dy, 13, -Math.PI / 2, Math.PI / 2); g.fill(); g.fillStyle = '#0a0a0a'; g.beginPath(); g.arc(cx - off * 0.5, cy + dy, 13, -Math.PI / 2, Math.PI / 2); g.fill(); g.fillStyle = 'rgba(125,56,38,.9)'; }
    // the pin, going in
    const depth = this.i / this.p.n;
    g.fillStyle = '#b8bcc0'; g.beginPath(); g.moveTo(cx - 10 + off * 0.2, cy - 8); g.lineTo(cx + 10, cy - 8); g.lineTo(cx + 6, cy + 8); g.lineTo(cx - 6, cy + 8); g.fill();
    g.fillStyle = '#d8dadc'; g.beginPath(); g.arc(cx, cy, 10 - depth * 3, 0, TAU); g.fill();
    // hammer
    const sw = this.swing > 0 ? Math.sin((1 - this.swing / 0.28) * Math.PI) : 0;
    g.save(); g.translate(cx + 60, cy - 70); g.rotate(-0.8 + sw * 0.9);
    g.fillStyle = '#7a5a36'; g.fillRect(-4, -10, 8, 110); g.fillStyle = '#3a3c40'; g.fillRect(-26, -28, 52, 26); g.restore();
    // power meter
    const mx = x + w - 120, my = y + 60, mh = 230, L = this.level();
    g.fillStyle = '#0d0e10'; rr(g, mx, my, 44, mh, 8); g.fill();
    g.fillStyle = '#3fbf5f'; g.fillRect(mx + 4, my + 4, 36, (mh - 8) * this.p.window);
    const lg = g.createLinearGradient(0, my + mh, 0, my); lg.addColorStop(0, '#f2c414'); lg.addColorStop(1, '#ff7a2a');
    g.fillStyle = lg; g.globalAlpha = 0.75; g.fillRect(mx + 8, my + 4 + (mh - 8) * (1 - L), 28, (mh - 8) * L); g.globalAlpha = 1;
    g.fillStyle = '#fff'; g.fillRect(mx - 4, my + 4 + (mh - 8) * (1 - L) - 2, 52, 4);
    g.fillStyle = '#fff'; g.font = `800 18px ${FONT}`; g.textAlign = 'center'; g.fillText(`${this.i}/${this.p.n}`, mx + 22, my + mh + 26);
    hint(g, x + w / 2 - 50, y + h - 16, 'SPACE to swing — only hits in the green drive the pin');
    flashMsg(g, cx, y + 62, this.msg);
  }
}

// ---------------------------------------------------------------- repair: follow the steps, fast, right key
const REPAIR_STEPS = ['Back off the nut', 'Knock out the bolt', 'Pull the cracked angle', 'Clean the seat', 'Hang the new angle', 'Spud the holes in line', 'Fit-up bolt', 'Second bolt', 'Snug tight', 'Mark it for the inspector', 'Check the plumb'];
const REPAIR_KEYS = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyA', 'KeyS', 'KeyD', 'KeyF'];
export class RepairGame extends Base {
  constructor(p, A) {
    super(p, A); this.title = 'Replace cracked clip angle'; this.tool = 'Spud wrench · hand tools';
    this.steps = [];
    for (let k = 0; k < p.n; k++) this.steps.push({ name: REPAIR_STEPS[k % REPAIR_STEPS.length], key: REPAIR_KEYS[Math.floor(Math.random() * REPAIR_KEYS.length)] });
    for (let k = 1; k < this.steps.length; k++) if (this.steps[k].key === this.steps[k - 1].key) this.steps[k].key = REPAIR_KEYS[(REPAIR_KEYS.indexOf(this.steps[k].key) + 3) % 8];
    this.i = 0; this.left = p.per + 0.8; this.streak = 0;
  }
  update(dt, I) {
    this.tick(dt);
    if (this.i >= this.steps.length) return;
    if (this.lock > 0) return;
    this.left -= dt;
    const want = this.steps[this.i].key;
    if (I.key) {
      if (I.key === want) {
        this.i++; this.streak = 0;
        [() => this.A.ratchet(1), () => this.A.hammer(0.5, true), () => this.A.clang(0.25), () => this.A.ratchet(2)][this.i % 4]();
        this.left = this.p.per;
        if (this.i >= this.steps.length) { this.A.ok(); this.ev.push({ type: 'done' }); }
      } else if (REPAIR_KEYS.includes(I.key)) this.fumble('WRONG MOVE');
    }
    if (this.left <= 0) this.fumble('TOO SLOW');
  }
  fumble(why) {
    this.streak++; this.lock = 0.6; this.left = this.p.per + 0.6;
    if (this.streak >= 2) { this.streak = 0; this.ev.push({ type: 'strike', msg: 'Dropped your spud wrench off the building' }); this.say('DROPPED THE WRENCH!', false, 1.4); this.A.ring({ f: 900, vol: 0.12, dur: 0.6 }); }
    else { this.A.bad(); this.penalty(this.p.pen, why); }
  }
  draw(g, W, H) {
    const w = 620, h = 330, x = (W - w) / 2, y = H - h - 70; panel(g, x, y, w, h, this.title, this.tool);
    const st = this.steps[this.i];
    // the steps list
    g.textAlign = 'left';
    for (let k = 0; k < this.steps.length; k++) {
      const s = this.steps[k], yy = y + 62 + k * 26; if (yy > y + h - 40) break;
      g.fillStyle = k < this.i ? '#6fe08a' : k === this.i ? '#fff' : '#6d6b66'; g.font = `${k === this.i ? 800 : 600} 14px ${FONT}`;
      g.fillText((k < this.i ? '✓ ' : k === this.i ? '▶ ' : '   ') + s.name, x + 28, yy);
    }
    if (st) {
      const kx = x + w - 150, ky = y + 150;
      g.fillStyle = this.lock > 0 ? '#5a1d18' : '#26282c'; rr(g, kx - 60, ky - 60, 120, 120, 18); g.fill();
      g.strokeStyle = '#f2c414'; g.lineWidth = 3; rr(g, kx - 60, ky - 60, 120, 120, 18); g.stroke();
      g.fillStyle = '#fff'; g.font = `900 64px ${FONT}`; g.textAlign = 'center'; g.fillText(st.key.replace('Key', ''), kx, ky + 22);
      const f = Math.max(0, this.left / this.p.per);
      g.fillStyle = '#0d0e10'; g.fillRect(kx - 70, ky + 78, 140, 10); g.fillStyle = f > 0.35 ? '#f2c414' : '#ff5a4a'; g.fillRect(kx - 70, ky + 78, 140 * Math.min(1, f), 10);
      g.fillStyle = '#9c9a94'; g.font = `700 12px ${FONT}`; g.fillText(this.streak ? 'ONE MORE FUMBLE AND IT DROPS' : 'Steady hands', kx, ky + 110);
    }
    hint(g, x + w / 2, y + h - 16, 'Press the key shown before the bar runs out');
    flashMsg(g, x + w - 150, y + 66, this.msg);
  }
}

// ---------------------------------------------------------------- crane landing gauge (the beam itself swings in 3D)
export function drawCraneGauge(g, W, H, s) {
  const w = 560, h = 132, x = (W - w) / 2, y = H - h - 40;
  panel(g, x, y, w, h, s.top ? 'Topping out' : 'Land beam from crane', 'Tag line · hand signals');
  const bx = x + 40, bw = w - 80, by = y + 66, mid = bx + bw / 2, scale = bw / 2 / (s.amp * 1.3);
  g.fillStyle = '#0d0e10'; rr(g, bx, by - 14, bw, 28, 8); g.fill();
  g.fillStyle = '#3fbf5f'; g.fillRect(mid - s.tol * scale, by - 12, s.tol * 2 * scale, 24);
  g.fillStyle = '#d83a2a'; g.fillRect(bx + 2, by - 12, 10, 24); g.fillRect(bx + bw - 12, by - 12, 10, 24);
  const px = mid + Math.max(-s.amp * 1.3, Math.min(s.amp * 1.3, s.off)) * scale;
  g.fillStyle = s.ready ? '#f2c414' : '#77736c'; rr(g, px - 34, by - 7, 68, 14, 3); g.fill();   // the beam end
  g.fillStyle = '#fff'; g.fillRect(mid - 1, by - 18, 2, 36);
  hint(g, x + w / 2, y + h - 14, s.ready ? 'SPACE — "set it down!" when the beam lines up' : 'Operator is bringing it in…');
  if (s.msg && s.msg.t > 0) flashMsg(g, x + w / 2, y - 14, s.msg);
}
export const GAMES = { bolt: BoltGame, torque: TorqueGame, weld: WeldGame, drift: DriftGame, repair: RepairGame };
