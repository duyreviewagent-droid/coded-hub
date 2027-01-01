// The 206 bones: names, regions, values, fragility and X-ray outlines (front view, y up; the body's left is +x).
import { Reg, REGION_COUNT } from './data.js';

// ---- 2D geometry helpers: every outline becomes a list of polygons
function area(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; }
function ccw(p) { return area(p) < 0 ? p.slice().reverse() : p; }
function ellipsePts(cx, cy, rx, ry, n = 28) {
  const out = [];
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); }
  return out;
}
const ellipseRect = (x, y, w, h) => ellipsePts(x + w / 2, y + h / 2, w / 2, h / 2);
function rrectPts(x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2 - 0.01, h / 2 - 0.01));
  const out = [];
  const corners = [[x + w - r, y + r, -Math.PI / 2], [x + w - r, y + h - r, 0], [x + r, y + h - r, Math.PI / 2], [x + r, y + r, Math.PI]];
  for (const [cx, cy, a0] of corners) for (let k = 0; k <= 5; k++) { const a = a0 + k / 5 * Math.PI / 2; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return out;
}
const rectPts = (x0, y0, x1, y1) => { const a = Math.min(x0, x1), b = Math.max(x0, x1), c = Math.min(y0, y1), d = Math.max(y0, y1); return [[a, c], [b, c], [b, d], [a, d]]; };
function quad(out, p0, c, p1, n = 14) { for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; out.push([u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]]); } }
function cubic(out, p0, c1, c2, p1, n = 16) {
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p1[0], u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p1[1]]);
  }
}
/// Outline of a polyline stroked with width w and round caps.
function strokeOutline(pts, w) {
  const h = w / 2, L = [], Rr = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    L.push([pts[i][0] - dy * h, pts[i][1] + dx * h]); Rr.push([pts[i][0] + dy * h, pts[i][1] - dx * h]);
  }
  const out = L.slice();
  const cap = (p, q, dir) => { // semicircle around p from L side to R side
    const ang = Math.atan2(dir[1], dir[0]);
    for (let k = 1; k < 8; k++) { const a = ang + Math.PI / 2 - k / 8 * Math.PI; out.push([p[0] + Math.cos(a) * h, p[1] + Math.sin(a) * h]); }
  };
  const e = pts[pts.length - 1], e0 = pts[pts.length - 2];
  cap(e, null, [e[0] - e0[0], e[1] - e0[1]]);
  for (let i = Rr.length - 1; i >= 0; i--) out.push(Rr[i]);
  const s = pts[0], s1 = pts[1];
  cap(s, null, [s[0] - s1[0], s[1] - s1[1]]);
  return out;
}
/// Sutherland-Hodgman: subject polygon clipped by a convex polygon.
function clip(subject, clipPoly) {
  const c = ccw(clipPoly);
  let out = subject;
  for (let i = 0; i < c.length; i++) {
    const A = c[i], B = c[(i + 1) % c.length];
    const inside = (p) => (B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0]) >= 0;
    const inter = (p, q) => {
      const x1 = p[0], y1 = p[1], x2 = q[0], y2 = q[1], x3 = A[0], y3 = A[1], x4 = B[0], y4 = B[1];
      const den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
      const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den;
      return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)];
    };
    const inp = out; out = [];
    if (!inp.length) break;
    for (let j = 0; j < inp.length; j++) {
      const P = inp[j], Q = inp[(j + 1) % inp.length];
      const pi = inside(P), qi = inside(Q);
      if (pi) { out.push(P); if (!qi) out.push(inter(P, Q)); } else if (qi) out.push(inter(P, Q));
    }
  }
  return out;
}

function longBone(a, b, w) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L = Math.max(1, Math.hypot(dx, dy)), ang = Math.atan2(dy, dx), c = Math.cos(ang), s = Math.sin(ang);
  const T = (p) => [a[0] + p[0] * c - p[1] * s, a[1] + p[0] * s + p[1] * c];
  const polys = [rrectPts(0, -w / 2, L, w, w / 2 - 0.05).map(T)];
  if (w > 4) for (const e of [0, L]) for (const sg of [-1, 1]) polys.push(ellipsePts(e, sg * w * 0.32, w * 0.55, w * 0.5, 20).map(T));
  return polys;
}
const ellipse = (x, y, w, h) => [ellipsePts(x, y, w / 2, h / 2, 20)];
const rrect = (x, y, w, h, r = 1.5) => [rrectPts(x, y, w, h, r)];
const poly = (pts) => [pts.map((p) => [p[0], p[1]])];

function bbox(polys) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const p of polys) for (const q of p) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

function build() {
  const out = [];
  function add(name, region, kind, value, frag, polys, o = {}) {
    const bb = bbox(polys);
    out.push({ name, region, kind, order: o.order || 0, side: o.side || 0, value, fragility: frag,
      polys: o.evenodd ? polys : polys.map(ccw), evenodd: !!o.evenodd, center: [(bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2], z: o.z || 0,
      lw: bb.w < 8 ? 0.6 : 1.1 });
  }
  const LR = [[1, 'Left', 1], [-1, 'Right', -1]];
  const E = ellipseRect(-32, 148, 64, 80);
  const Ecut = (r) => [clip(E, r)];

  // Skull: 8 cranial, 13 facial, 6 ossicles = 27
  add('Frontal Bone', Reg.skull, 'cranial', 3, 0.85, Ecut(rectPts(-19, 178, 19, 216)), { order: 0 });
  add('Occipital Bone', Reg.skull, 'cranial', 3, 0.85, Ecut(rectPts(-33, 216, 33, 230)), { order: 1 });
  for (const [s, n, sd] of LR) {
    add(`${n} Parietal Bone`, Reg.skull, 'cranial', 3, 0.85, Ecut(rectPts(s * 19, 178, s * 33, 216)), { order: 2, side: sd });
    add(`${n} Temporal Bone`, Reg.skull, 'cranial', 3, 0.9, Ecut(rectPts(s * 17, 148, s * 33, 178)), { order: 3, side: sd });
  }
  add('Sphenoid Bone', Reg.skull, 'cranial', 3, 0.9, [...ellipse(20, 177, 8, 5), ...ellipse(-20, 177, 8, 5)], { order: 4, z: 2 });
  add('Ethmoid Bone', Reg.skull, 'cranial', 3, 1, rrect(-3, 163, 6, 9), { order: 5, z: 2 });
  const faceClip = clip(E, rectPts(-18, 136, 18, 178));
  for (const [s, n, sd] of LR) {
    add(`${n} Nasal Bone`, Reg.skull, 'facial', 1.5, 1.4, rrect(s > 0 ? 0.6 : -4.6, 157, 4, 9, 1.5), { side: sd, z: 3 });
    add(`${n} Lacrimal Bone`, Reg.skull, 'facial', 1.5, 1.5, ellipse(s * 4.8, 168, 3, 4.5), { side: sd, z: 3 });
    add(`${n} Zygomatic Bone`, Reg.skull, 'facial', 1.5, 1.2, ellipse(s * 22, 157, 13, 8), { side: sd, z: 3 });
    add(`${n} Maxilla`, Reg.skull, 'facial', 1.5, 1.1, [clip(faceClip, rrectPts(s > 0 ? 1 : -17, 138, 16, 13, 4))], { side: sd, z: 2 });
    add(`${n} Palatine Bone`, Reg.skull, 'facial', 1.5, 1.3, rrect(s > 0 ? 1.5 : -7.5, 136, 6, 3, 1), { side: sd, z: 3 });
    add(`${n} Inferior Nasal Concha`, Reg.skull, 'facial', 1.5, 1.5, ellipse(s * 2.6, 152, 2.6, 6), { side: sd, z: 3 });
  }
  add('Vomer', Reg.skull, 'facial', 1.5, 1.4, rrect(-0.9, 146, 1.8, 11, 0.8), { z: 3 });
  for (const [s, n, sd] of LR) {
    add(`${n} Malleus`, Reg.skull, 'ossicle', 3, 2, ellipse(s * 36, 172, 3.6, 3.6), { order: 0, side: sd, z: 4 });
    add(`${n} Incus`, Reg.skull, 'ossicle', 3, 2, ellipse(s * 38.6, 168.5, 3.2, 3.2), { order: 1, side: sd, z: 4 });
    add(`${n} Stapes`, Reg.skull, 'ossicle', 3, 2, ellipse(s * 41, 165, 2.8, 2.8), { order: 2, side: sd, z: 4 });
  }
  // Jaw: mandible + hyoid
  const jaw = [[-27, 152]];
  quad(jaw, [-27, 152], [-25, 116], [0, 118]); quad(jaw, [0, 118], [25, 116], [27, 152]);
  jaw.push([19, 152]); quad(jaw, [19, 152], [17, 126], [0, 127]); quad(jaw, [0, 127], [-17, 126], [-19, 152]);
  add('Mandible', Reg.jaw, 'mandible', 3, 1, [jaw], { z: 2 });
  const hy = [[-10, 114]]; quad(hy, [-10, 114], [0, 106], [10, 114]);
  add('Hyoid Bone', Reg.jaw, 'hyoid', 2, 1.3, [strokeOutline(hy, 3)], { z: 3 });

  // Spine: 7 cervical, 12 thoracic, 5 lumbar, sacrum, coccyx
  for (let k = 0; k < 7; k++) add(`C${k + 1} Vertebra`, Reg.neck, 'cervical', 1.5, 0.95, rrect(-8, 126 - k * 3.8 - 3.2, 16, 3.2, 1), { order: k });
  for (let k = 0; k < 12; k++) add(`T${k + 1} Vertebra`, Reg.spine, 'thoracic', 1.5, 0.9, rrect(-9, 99 - k * 6.4 - 5.2, 18, 5.2, 1.5), { order: k, z: 1 });
  for (let k = 0; k < 5; k++) add(`L${k + 1} Vertebra`, Reg.spine, 'lumbar', 1.5, 0.85, rrect(-10.5, 22 - k * 7 - 6, 21, 6, 2), { order: 12 + k, z: 1 });
  const sacrum = [[-11, -13], [11, -13], [0, -40]];
  add('Sacrum', Reg.pelvis, 'sacrum', 3, 0.8, [sacrum], { z: 1 });
  add('Coccyx', Reg.pelvis, 'coccyx', 2, 1.2, poly([[-3.5, -41], [3.5, -41], [0, -50]]), { z: 1 });

  // Ribcage: 24 ribs + sternum
  for (const [s, n, sd] of LR) {
    for (let k = 0; k < 12; k++) {
      const y = 90 - k * 5.6;
      let w = 34 + Math.min(k, 5) * 4 - Math.max(0, k - 7) * 3;
      if (k >= 10) w *= 0.72;
      const arc = [[s * 5, y]];
      quad(arc, [s * 5, y], [s * w * 1.08, y + 5], [s * w * 0.95, y - 12]);
      add(`${n} Rib ${k + 1}`, Reg.ribs, 'rib', 1.2, 1.25, [strokeOutline(arc, 3.2)], { order: k, side: sd });
    }
  }
  add('Sternum', Reg.ribs, 'sternum', 2, 1, rrect(-4.5, 34, 9, 58, 4), { z: 2 });

  // Shoulder girdle
  for (const [s, n, sd] of LR) {
    const r = s > 0 ? Reg.lClav : Reg.rClav;
    add(`${n} Clavicle`, r, 'clavicle', 2.5, 1.3, longBone([s * 10, 98], [s * 60, 104], 7), { side: sd, z: 2 });
    add(`${n} Scapula`, r, 'scapula', 2.5, 0.9, poly([[s * 40, 98], [s * 63, 97], [s * 47, 52]]), { side: sd, z: -1 });
  }

  // Pelvis: two hip bones
  const pel = [[0, -14]];
  cubic(pel, [0, -14], [20, -2], [50, 8], [58, -12]);
  cubic(pel, [58, -12], [64, -34], [44, -52], [28, -58]);
  cubic(pel, [28, -58], [18, -62], [8, -56], [0, -52]);
  cubic(pel, [0, -52], [-8, -56], [-18, -62], [-28, -58]);
  cubic(pel, [-28, -58], [-44, -52], [-64, -34], [-58, -12]);
  cubic(pel, [-58, -12], [-50, 8], [-20, -2], [0, -14]);
  pel.pop();
  for (const [s, n, sd] of LR) {
    const half = rectPts(0, -70, s * 70, 20);
    add(`${n} Hip Bone`, Reg.pelvis, 'hip', 4, 0.8, [clip(pel, half), clip(sacrum, half)], { side: sd, evenodd: true });
  }

  // Arms
  const carpals1 = ['Scaphoid', 'Lunate', 'Triquetrum', 'Pisiform'], carpals2 = ['Trapezium', 'Trapezoid', 'Capitate', 'Hamate'];
  const fingers = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'];
  for (const [s, n, sd] of LR) {
    const hum = s > 0 ? Reg.lHum : Reg.rHum, fore = s > 0 ? Reg.lFore : Reg.rFore, hand = s > 0 ? Reg.lHand : Reg.rHand;
    add(`${n} Humerus`, hum, 'humerus', 4, 0.8, longBone([s * 66, 96], [s * 80, 12], 10), { side: sd });
    add(`${n} Radius`, fore, 'radius', 4, 1.05, longBone([s * 86, 6], [s * 97, -70], 6), { side: sd });
    add(`${n} Ulna`, fore, 'ulna', 4, 1.05, longBone([s * 77, 8], [s * 86, -72], 5.5), { side: sd });
    carpals1.forEach((nm, k) => add(`${n} ${nm}`, hand, 'carpal', 0.8, 1.4, ellipse(s * (99.5 - k * 5), -79, 5, 5), { order: k, side: sd, z: 1 }));
    carpals2.forEach((nm, k) => add(`${n} ${nm}`, hand, 'carpal', 0.8, 1.4, ellipse(s * (101 - k * 5), -86, 5, 5), { order: 4 + k, side: sd, z: 1 }));
    for (let i = 1; i <= 5; i++) {
      const fx = 92 + (3 - i) * 4.5;
      if (i === 1) {
        add(`${n} ${fingers[0]} Metacarpal`, hand, 'metacarpal', 0.8, 1.3, longBone([s * 103, -90], [s * 109, -101], 3.2), { order: 1, side: sd });
        add(`${n} ${fingers[0]} Proximal Phalanx`, hand, 'phalanx', 0.6, 1.5, longBone([s * 109.6, -102.5], [s * 113.5, -110], 2.8), { order: 1, side: sd });
        add(`${n} ${fingers[0]} Distal Phalanx`, hand, 'phalanx', 0.6, 1.5, longBone([s * 114, -111.5], [s * 116.3, -116.5], 2.6), { order: 1, side: sd });
      } else {
        const tip = i === 3 ? 1.5 : (i === 5 ? -2 : 0);
        const spread = (3 - i) * 0.9;
        add(`${n} ${fingers[i - 1]} Metacarpal`, hand, 'metacarpal', 0.8, 1.3, longBone([s * fx, -91], [s * (fx + spread), -105], 2.8), { order: i, side: sd });
        add(`${n} ${fingers[i - 1]} Proximal Phalanx`, hand, 'phalanx', 0.6, 1.5, longBone([s * (fx + spread), -106.5], [s * (fx + spread * 1.7), -115 - tip], 2.6), { order: i, side: sd });
        add(`${n} ${fingers[i - 1]} Middle Phalanx`, hand, 'phalanx', 0.6, 1.5, longBone([s * (fx + spread * 1.75), -116.5 - tip], [s * (fx + spread * 2.1), -122 - tip * 1.5], 2.4), { order: i, side: sd });
        add(`${n} ${fingers[i - 1]} Distal Phalanx`, hand, 'phalanx', 0.6, 1.5, longBone([s * (fx + spread * 2.15), -123.5 - tip * 1.5], [s * (fx + spread * 2.35), -127.5 - tip * 1.7], 2.2), { order: i, side: sd });
      }
    }
  }

  // Legs
  const toes = ['Big Toe', '2nd Toe', '3rd Toe', '4th Toe', 'Little Toe'];
  for (const [s, n, sd] of LR) {
    const fem = s > 0 ? Reg.lFem : Reg.rFem, shin = s > 0 ? Reg.lShin : Reg.rShin, foot = s > 0 ? Reg.lFoot : Reg.rFoot;
    add(`${n} Femur`, fem, 'femur', 4, 0.7, longBone([s * 34, -46], [s * 38, -166], 13), { side: sd });
    add(`${n} Patella`, fem, 'patella', 2, 1.1, ellipse(s * 38, -169, 10, 12), { side: sd, z: 1 });
    add(`${n} Tibia`, shin, 'tibia', 4, 0.9, longBone([s * 36, -178], [s * 38, -284], 10), { side: sd });
    add(`${n} Fibula`, shin, 'fibula', 4, 1.1, longBone([s * 50, -181], [s * 50, -280], 4.5), { side: sd });
    const tarsals = [['Talus', 42, -291, 11, 7, 1], ['Calcaneus', 47, -286, 10, 6, -1], ['Navicular', 37, -298, 8, 5, 1], ['Cuboid', 50, -299, 8, 6, 1],
      ['Medial Cuneiform', 31, -305, 5, 6, 1], ['Intermediate Cuneiform', 36.5, -305, 5, 6, 1], ['Lateral Cuneiform', 42, -305, 5, 6, 1]];
    tarsals.forEach((t, k) => add(`${n} ${t[0]}`, foot, 'tarsal', 0.8, 1.2, ellipse(s * t[1], t[2], t[3], t[4]), { order: k, side: sd, z: t[5] }));
    for (let i = 1; i <= 5; i++) {
      const xb = 30 + (i - 1) * 6.5;
      const lean = (i - 3) * 1.2;
      add(`${n} ${toes[i - 1]} Metatarsal`, foot, 'metatarsal', 0.8, 1.25, longBone([s * xb, -309], [s * (xb + lean), -322], i === 1 ? 4.5 : 3), { order: i, side: sd });
      add(`${n} ${toes[i - 1]} Proximal Phalanx`, foot, 'phalanx', 0.6, 1.45, longBone([s * (xb + lean), -323.5], [s * (xb + lean * 1.3), -329], i === 1 ? 4 : 2.6), { order: i, side: sd });
      if (i > 1) {
        add(`${n} ${toes[i - 1]} Middle Phalanx`, foot, 'phalanx', 0.6, 1.5, longBone([s * (xb + lean * 1.35), -330.5], [s * (xb + lean * 1.5), -333], 2.3), { order: i, side: sd });
        add(`${n} ${toes[i - 1]} Distal Phalanx`, foot, 'phalanx', 0.6, 1.5, longBone([s * (xb + lean * 1.55), -334.5], [s * (xb + lean * 1.65), -337], 2.1), { order: i, side: sd });
      } else {
        add(`${n} ${toes[0]} Distal Phalanx`, foot, 'phalanx', 0.6, 1.45, longBone([s * (xb + lean * 1.35), -330.5], [s * (xb + lean * 1.45), -335.5], 3.6), { order: i, side: sd });
      }
    }
  }
  return out;
}

export const bones = build();
export const byRegion = (() => { const r = Array.from({ length: REGION_COUNT }, () => []); bones.forEach((b, i) => r[b.region].push(i)); return r; })();
export const regionCenter = byRegion.map((ids) => {
  let x = 0, y = 0; for (const i of ids) { x += bones[i].center[0]; y += bones[i].center[1]; }
  const n = Math.max(1, ids.length); return [x / n, y / n];
});
export const decorations = (() => {
  const d = [];
  for (const s of [-1, 1]) { d.push(ellipseRect(s * 12 - 8.5, 162, 17, 15)); d.push(ellipseRect(s * 22 - 7, -52, 14, 18)); }
  d.push([[0, 163], [-6, 147], [6, 147]]);
  return d;
})();

export function polysToPath2D(polys) {
  const p = new Path2D();
  for (const q of polys) {
    if (q.length < 2) continue;
    p.moveTo(q[0][0], q[0][1]);
    for (let i = 1; i < q.length; i++) p.lineTo(q[i][0], q[i][1]);
    p.closePath();
  }
  return p;
}
