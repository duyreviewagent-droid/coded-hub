// The examiner's sheet and the end-of-drive licence card (License.swift).
import { drawCanvas, text } from './textures.js';
import { KindInfo } from './vehicle.js';

export class DriveStats {
  constructor() {
    Object.assign(this, { miles: 0, seconds: 0, topMph: 0, crashes: 0, laneChanges: 0, signaled: 0, speedingTime: 0, honks: 0, nearMisses: 0,
      destroyed: 0, tickets: 0, fines: 0, points: 0, evaded: 0, shoulderTime: 0, totaled: false, suspended: false });
  }
  clone() { return Object.assign(new DriveStats(), this); }
}

const fmt = n => Math.round(n).toLocaleString('en-US');

export const Ranking = {
  titles: [[0, 'Learner Permit'], [60, 'Student Driver'], [160, 'Weekend Cruiser'], [320, 'Daily Commuter'], [600, 'Highway Regular'], [1000, 'Road Warrior'], [1700, 'Long-Haul Pro'], [2800, 'King of the Interstate']],
  careerTitles: [[0, 'Rookie'], [400, 'Licensed Driver'], [1200, 'Experienced'], [3000, 'Veteran'], [6000, 'Road Legend'], [12000, 'Hall of Fame']],
  title(score, table = Ranking.titles) { let t = table[0][1]; for (const [k, n] of table) if (score >= k) t = n; return t; },
  next(score, table) { return table.find(([k]) => k > score) || null; },
  grade(s) {
    let safety = 100;
    const notes = [];
    const minutes = Math.max(1, s.seconds / 60);
    if (s.crashes > 0) { safety -= s.crashes * 12; notes.push(`${s.crashes} collision${s.crashes === 1 ? '' : 's'}`); }
    if (s.destroyed > 0) { safety -= s.destroyed * 10; notes.push(`${s.destroyed} vehicle${s.destroyed === 1 ? '' : 's'} destroyed`); }
    const speedFrac = s.speedingTime / (minutes * 60);
    if (speedFrac > 0.02) { safety -= Math.min(30, speedFrac * 60); notes.push(`speeding ${Math.floor(speedFrac * 100)}% of the time`); }
    const unsignaled = Math.max(0, s.laneChanges - s.signaled);
    if (unsignaled > 0) { safety -= unsignaled * 3; notes.push(`${unsignaled} lane change${unsignaled === 1 ? '' : 's'} without signalling`); }
    if (s.honks > 0) { safety -= s.honks * 2; notes.push(`honked at ${s.honks}×`); }
    if (s.nearMisses > 0) { safety -= s.nearMisses; notes.push(`${s.nearMisses} near miss${s.nearMisses === 1 ? '' : 'es'}`); }
    if (s.shoulderTime > 5) { safety -= Math.min(10, s.shoulderTime * 0.3); notes.push('driving on the shoulder'); }
    if (s.tickets > 0) { safety -= s.tickets * 8; notes.push(`${s.tickets} ticket${s.tickets === 1 ? '' : 's'} ($${s.fines})`); }
    if (s.evaded > 0) { safety -= s.evaded * 15; notes.push('fled from police'); }
    if (s.totaled) safety -= 10;
    if (s.laneChanges >= 3 && unsignaled === 0) notes.push('signalled every lane change');
    if (s.crashes === 0 && s.miles > 1) notes.push('no collisions');
    const safe = Math.round(Math.max(0, Math.min(100, safety)));
    const grade = safe >= 97 ? 'A+' : safe >= 90 ? 'A' : safe >= 80 ? 'B' : safe >= 70 ? 'C' : safe >= 55 ? 'D' : 'F';
    const score = Math.round(s.miles * 25 * safe / 100 + safe * 1.5);
    const stars = Math.max(1, Math.min(5, Math.trunc((safe - 30) / 14) + (s.miles > 5 ? 1 : 0)));
    return { safety: safe, grade, score, title: Ranking.title(score), stars: s.suspended ? 0 : stars, notes };
  },
};

const C = (r, g, b, a = 1) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;

export function drawLicense(s, r, kind, number, career, metric, ended) {
  return drawCanvas(1000, 630, (ctx, W, H) => {
    // CG-style y-up helpers
    const Y = y => H - y;
    const rect = (x, y, w, h) => [x, H - y - h, w, h];
    ctx.save();
    ctx.beginPath(); ctx.roundRect(6, 6, W - 12, H - 12, 34); ctx.clip();
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, C(0.86, 0.92, 0.97)); bg.addColorStop(1, C(0.96, 0.93, 0.84));
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = C(0.4, 0.55, 0.75, 0.13); ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let k = 0; k < 26; k++) {
      ctx.moveTo(0, Y(k * 26));
      for (let x = 0; x <= W; x += 8) ctx.lineTo(x, Y(k * 26 + 10 * Math.sin(x / 40 + k)));
    }
    ctx.stroke();
    const navy = C(0.06, 0.16, 0.36), white = '#fff', gold = C(0.95, 0.78, 0.3);
    ctx.fillStyle = navy; ctx.fillRect(...rect(0, H - 110, W, 110));
    text(ctx, H, 'CAR SIMULATER', 40, H - 62, 44, white, false);
    text(ctx, H, 'DRIVER LICENSE', 42, H - 96, 24, gold, false);
    text(ctx, H, 'INTERSTATE DIVISION', W - 40 - 250, H - 62, 20, white, false, false);
    text(ctx, H, `CLASS ${KindInfo.licenseClass(kind)}`, W - 40 - 250, H - 94, 28, gold, false);
    // photo
    const ph = { x: 40, y: 150, w: 240, h: 300 }, midX = ph.x + ph.w / 2;
    ctx.fillStyle = C(0.7, 0.78, 0.86); ctx.fillRect(...rect(ph.x, ph.y, ph.w, ph.h));
    const ell = (x, y, w, h) => { ctx.beginPath(); ctx.ellipse(x + w / 2, H - (y + h / 2), w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fill(); };
    ctx.fillStyle = C(0.22, 0.27, 0.34);
    ell(midX - 105, ph.y - 40, 210, 170);
    if (KindInfo.isBike(kind)) {
      ell(midX - 72, ph.y + 110, 144, 150);
      ctx.fillStyle = C(0.1, 0.12, 0.16); ctx.fillRect(...rect(midX - 58, ph.y + 165, 116, 40));
    } else {
      ell(midX - 58, ph.y + 115, 116, 140);
      if (KindInfo.isTruck(kind)) { ctx.fillRect(...rect(midX - 70, ph.y + 228, 140, 34)); ctx.fillRect(...rect(midX - 70, ph.y + 228, 170, 10)); }
    }
    ctx.strokeStyle = navy; ctx.lineWidth = 3; ctx.strokeRect(...rect(ph.x, ph.y, ph.w, ph.h));
    // fields
    const ink = C(0.08, 0.1, 0.16), label = C(0.75, 0.1, 0.1);
    const d = new Date(), pad = n => String(n).padStart(2, '0');
    const df = t => `${pad(t.getMonth() + 1)}/${pad(t.getDate())}/${t.getFullYear()}`;
    const exp = new Date(d.getTime() + 86400000 * 365 * 8);
    const fields = [['DL', number], ['ISS', df(d)], ['EXP', df(exp)], ['VEHICLE', KindInfo.name(kind).toUpperCase()], ['RANK', r.title.toUpperCase()], ['CAREER', career.toUpperCase()]];
    let y = H - 160;
    for (const [k, v] of fields) {
      text(ctx, H, k, 310, y, 18, label, false);
      text(ctx, H, v, 420, y, k === 'RANK' ? 30 : 26, ink, false);
      y -= k === 'RANK' ? 50 : 44;
    }
    // seal
    const sx = W - 130, sy = 300;
    ctx.fillStyle = C(0.06, 0.16, 0.36, 0.95);
    ctx.beginPath(); ctx.arc(sx, Y(sy), 95, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = gold; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(sx, Y(sy), 84, 0, Math.PI * 2); ctx.stroke();
    text(ctx, H, r.grade, sx, sy - 30, 96, white);
    text(ctx, H, `SAFETY ${r.safety}`, sx, sy - 70, 18, gold);
    for (let i = 0; i < 5; i++) {
      const cx = sx - 88 + i * 44, cy = sy + 130;
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = k / 10 * 2 * Math.PI + Math.PI / 2, rr = k % 2 === 0 ? 19 : 8;
        const px = cx + Math.cos(a) * rr, py = Y(cy + Math.sin(a) * rr);
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = i < r.stars ? gold : 'rgba(153,153,153,0.5)';
      ctx.fill();
    }
    // bottom strip
    ctx.fillStyle = C(0.06, 0.16, 0.36, 0.9); ctx.fillRect(...rect(0, 0, W, 110));
    const dist = metric ? `${(s.miles * 1.609).toFixed(1)} km` : `${s.miles.toFixed(1)} mi`;
    const top = metric ? `${Math.round(s.topMph * 1.609)} km/h` : `${Math.round(s.topMph)} mph`;
    const st = [['DISTANCE', dist], ['TIME', `${Math.floor(s.seconds / 60)}:${pad(Math.floor(s.seconds) % 60)}`], ['TOP SPEED', top], ['CRASHES', `${s.crashes}`], ['TICKETS', `${s.tickets}`], ['SCORE', `${r.score}`]];
    st.forEach(([k, v], i) => {
      const x = 70 + i * (W - 140) / 5;
      text(ctx, H, k, x, 70, 16, gold);
      text(ctx, H, v, x, 28, 28, white);
    });
    ctx.restore();
    const stamp = s.suspended ? 'SUSPENDED' : r.grade === 'F' ? 'FAILED' : s.totaled ? ended : null;
    if (stamp) {
      ctx.save();
      ctx.translate(W * 0.47, H - H * 0.42);
      ctx.rotate(-0.28);
      const red = C(0.85, 0.05, 0.05, 0.75);
      ctx.strokeStyle = red; ctx.lineWidth = 10; ctx.strokeRect(-250, -55, 500, 110);
      ctx.font = 'bold 76px Helvetica, "Helvetica Neue", Arial, sans-serif'; ctx.fillStyle = red; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(stamp, 0, 30);
      ctx.restore();
    }
    ctx.beginPath(); ctx.roundRect(6, 6, W - 12, H - 12, 34);
    ctx.strokeStyle = 'rgba(77,77,77,0.6)'; ctx.lineWidth = 3; ctx.stroke();
  });
}
export { fmt };
