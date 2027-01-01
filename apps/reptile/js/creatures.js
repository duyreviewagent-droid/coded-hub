// Reptile-Seek creatures: fully procedural bodies (swept spine with sculpted head features + seamless swept limb tubes
// driven by 2-bone IK) with species skin shaders (creatures_skin.js) and gait animation.
// All body geometry is built in "unit" space (1 = the species' total length) inside a root group scaled to real metres.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { skinMaterial, skinCfg, eyeMaterial } from './creatures_skin.js';
import { footGeometry, LimbTube, ellipsoid } from './creatures_geo.js';

const V3 = THREE.Vector3, _v = new V3(), _v2 = new V3(), _v3 = new V3(), _v4 = new V3(), _v5 = new V3(), _m = new THREE.Matrix4(), UPY = new V3(0, 1, 0), ZAX = new V3(0, 0, 1);
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _e = new THREE.Euler();
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const sstep = (a, b, x) => smooth(clamp((x - a) / (b - a), 0, 1));
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const newF = () => ({ P: new V3(), T: new V3(), X: new V3(), Y: new V3() });

// ---------------------------------------------------------------- species
// prof: [s, halfWidth, halfHeight, yOffset]  (s: 0 = snout tip .. 1 = tail tip; all in body-length units)
// exs: [s, exSide, exTop, exBottom] superellipse-ish section exponents (<1 = boxier)
// feat: [s0, sWidth, theta0 (rad above the side), thetaWidth, amplitude] mirrored sculpt bumps (brow ridges, jowls, tympanum, shoulders)
export const SPECIES = {
  lizard: {
    id: 'lizard', name: 'Lizard', sub: 'Green anole · Anolis carolinensis', size: 0.19, sizeText: '19 cm',
    blurb: 'Quick and alert. Bobs its head and flashes a pink dewlap. Climbs anything.',
    stats: { speed: 4, jump: 3, stealth: 3, reach: 2 }, special: 'R · Dewlap display', attack: 'bite',
    prof: [[0, .0007, .0006, -.0012], [.004, .0038, .0026, -.0008], [.01, .0068, .0042, -.0002], [.025, .0112, .0072, .0006], [.042, .0152, .0102, .0016], [.06, .0186, .0118, .0016], [.074, .0196, .0124, .0008], [.088, .0156, .0118, .0004], [.105, .0192, .0158, 0], [.13, .0252, .0208, 0], [.2, .0296, .0246, .0005], [.26, .0272, .0226, 0], [.29, .021, .018, 0], [.32, .0126, .0116, 0], [.45, .0084, .0081, 0], [.7, .0046, .0045, 0], [.92, .0018, .0018, 0], [1, .0005, .0005, 0]],
    exs: [[0, .85, .8, .7], [.09, .95, .95, .8], [.3, 1, 1, .85], [.4, 1, 1, 1]],
    feat: [[.046, .011, 1.2, .22, .0014], [.024, .012, 1.0, .22, .0008], [.042, .006, .45, .35, -.0012], [.07, .01, -.15, .55, .0012], [.13, .018, -.25, .8, .0012], [.285, .014, -.3, .8, .0013]],
    belly: .85, sMid: .2, sNeck: .095, sJaw: .072, mouth: .18, standH: .03,
    eye: { s: .042, th: .5, r: .0064, emb: .3, kind: 'lizard' },
    front: { s: .128, l1: .034, l2: .03, r1: .0058, r2: .0036, fx: .066, fz: .022, foot: 'lizardF', fl: .028, pole: [1, .55, -1] },
    hind: { s: .285, l1: .046, l2: .044, r1: .0086, r2: .0046, fx: .078, fz: -.012, foot: 'lizardH', fl: .046, pole: [1, .6, 1] },
    footH: .004, walk: 1.6, run: 6, turn: 5, stride: .2, duty: .62, undul: .55, lift: .03, accel: 16,
    jumpV: 1.45, jumpF: 1.2, crest: 0, grav: 9.8, swim: 1.2,
    col: { A: [.3, .56, .17], B: [.19, .38, .12], C: [.84, .86, .76], D: [.95, .4, .52] }, food: 'bugs', eatRange: .35,
  },
  frog: {
    id: 'frog', name: 'Frog', sub: 'Red-eyed tree frog · Agalychnis callidryas', size: 0.065, sizeText: '6.5 cm',
    blurb: 'Tiny, sticky and springy. Hops everywhere and snaps bugs with its tongue. Great swimmer.',
    stats: { speed: 3, jump: 5, stealth: 4, reach: 3 }, special: 'R · Croak', attack: 'tongue',
    prof: [[0, .004, .003, -.013], [.012, .062, .03, -.011], [.035, .11, .052, -.006], [.08, .158, .075, .002], [.14, .186, .094, .008], [.22, .192, .11, .012], [.32, .182, .122, .014], [.45, .162, .124, .014], [.58, .148, .114, .014], [.7, .132, .102, .016], [.82, .108, .082, .012], [.93, .058, .056, .004], [1, .012, .012, 0]],
    exs: [[0, .8, .9, .55], [.25, .85, .95, .6], [1, .9, .95, .75]],
    feat: [[.215, .016, .42, .16, -.006], [.28, .035, -.35, .8, .01], [.12, .02, 1.25, .25, .004]],
    belly: .78, sMid: .5, sNeck: .22, sJaw: .2, mouth: .1, standH: .17, sitPitch: .42,
    eye: { s: .13, th: 1.02, r: .066, emb: .4, kind: 'frog' },
    front: { s: .27, l1: .18, l2: .17, r1: .032, r2: .022, fx: .16, fz: .1, foot: 'frogF', fl: .17, pole: [.6, .2, -1] },
    hind: { s: .86, l1: .42, l2: .43, r1: .052, r2: .03, fx: .12, fz: .05, foot: 'frogH', fl: .5, pole: [.6, .35, 1], thigh: 1.2 },
    footH: .02, walk: 3, run: 6, turn: 4, stride: .5, duty: .5, undul: 0, lift: .1, accel: 10,
    jumpV: 1.7, jumpF: 1.7, hopV: 0.95, hopF: 1.0, crest: 0, grav: 9.8, swim: 3,
    col: { A: [.38, .63, .2], B: [.16, .28, .66], C: [.95, .93, .82], D: [.98, .5, .12] }, food: 'bugs', eatRange: 1.4,
  },
  chameleon: {
    id: 'chameleon', name: 'Chameleon', sub: 'Veiled chameleon · Chamaeleo calyptratus', size: 0.45, sizeText: '45 cm',
    blurb: 'Slow, swaying, patient. Eyes swivel on their own. Changes colour and fires a tongue longer than its body.',
    stats: { speed: 1, jump: 1, stealth: 5, reach: 5 }, special: 'C · Change colour', attack: 'tongue',
    prof: [[0, .0008, .001, 0], [.006, .006, .008, .001], [.018, .012, .016, .002], [.045, .021, .028, .007], [.07, .025, .044, .02], [.095, .024, .058, .036], [.118, .02, .064, .048], [.135, .02, .04, .018], [.155, .025, .058, .008], [.22, .029, .074, .01], [.3, .03, .072, .008], [.37, .025, .058, .005], [.42, .017, .03, .002], [.5, .012, .017, 0], [.7, .008, .01, 0], [.9, .005, .006, 0], [1, .002, .002, 0]],
    exs: [[0, .95, .9, .9], [.14, 1.1, 1.05, 1.5], [.42, 1.05, 1, 1.2], [.55, 1, 1, 1]],
    feat: [[.056, .012, .9, .3, .003], [.17, .025, -.1, .8, .004], [.38, .02, -.2, .8, .004]],
    belly: .9, sMid: .27, sNeck: .128, sJaw: .085, mouth: .2, standH: .13, crest: .006,
    eye: { s: .055, th: .52, r: .019, emb: .15, kind: 'cham' },
    front: { s: .17, l1: .085, l2: .08, r1: .0085, r2: .0058, fx: .068, fz: .03, foot: 'chamF', fl: .04, pole: [.5, .3, -1] },
    hind: { s: .38, l1: .085, l2: .08, r1: .0095, r2: .006, fx: .068, fz: -.02, foot: 'chamH', fl: .04, pole: [.5, .3, 1] },
    footH: .007, walk: .35, run: .8, turn: 1.6, stride: .14, duty: .75, undul: .05, lift: .06, accel: 3,
    jumpV: 1.4, jumpF: .4, grav: 9.8, swim: .5,
    col: { A: [.34, .58, .2], B: [.64, .64, .3], C: [.6, .72, .44], D: [.88, .86, .62] }, food: 'bugs', eatRange: 1.5,
  },
  komodo: {
    id: 'komodo', name: 'Komodo Dragon', sub: 'Komodo dragon · Varanus komodoensis', size: 2.6, sizeText: '2.6 m',
    blurb: 'The biggest lizard on Earth. Heavy, powerful, flicks a forked yellow tongue to smell food from far away.',
    stats: { speed: 3, jump: 1, stealth: 1, reach: 2 }, special: 'R · Hiss', attack: 'bite',
    prof: [[0, .0012, .001, -.003], [.007, .011, .0062, -.002], [.02, .019, .0098, -.001], [.045, .027, .0145, .001], [.07, .033, .019, .002], [.09, .038, .0235, 0], [.106, .039, .027, -.004], [.13, .038, .03, -.007], [.165, .048, .037, -.004], [.205, .06, .044, -.002], [.28, .069, .047, -.004], [.36, .065, .045, -.002], [.41, .054, .04, 0], [.47, .043, .035, .001], [.6, .031, .027, .001], [.75, .019, .018, .001], [.9, .009, .009, 0], [1, .002, .002, 0]],
    exs: [[0, .85, .78, .7], [.1, .9, .9, .75], [.2, .88, .95, .62], [.45, .95, 1, .8], [.6, 1, 1, 1]],
    feat: [[.1, .02, -.5, .55, .006], [.058, .014, 1.15, .22, .0026], [.02, .008, .9, .3, .0014], [.19, .03, -.15, .7, .006], [.41, .03, -.2, .7, .006], [.035, .025, 1.45, .15, -.0012]],
    belly: .82, sMid: .29, sNeck: .122, sJaw: .096, mouth: .22, standH: .072,
    eye: { s: .063, th: .52, r: .0052, emb: .4, kind: 'komodo' },
    front: { s: .19, l1: .07, l2: .062, r1: .024, r2: .0165, fx: .118, fz: .03, foot: 'komodoF', fl: .06, pole: [1, .8, -.6] },
    hind: { s: .41, l1: .078, l2: .07, r1: .029, r2: .018, fx: .125, fz: -.02, foot: 'komodoH', fl: .07, pole: [1, .8, .6] },
    footH: .012, walk: .55, run: 1.9, turn: 1.8, stride: .2, duty: .66, undul: .34, lift: .028, accel: 4,
    jumpV: 2.3, jumpF: .5, crest: 0, grav: 9.8, swim: .5,
    col: { A: [.4, .36, .3], B: [.27, .24, .19], C: [.5, .46, .38], D: [.6, .5, .32] }, food: 'eggs', eatRange: .3,
  },
};
export const SPECIES_LIST = ['lizard', 'frog', 'chameleon', 'komodo'];
export const SPECIES_ID = { lizard: 0, frog: 1, chameleon: 2, komodo: 3 };

function profAt(prof, s, out = [0, 0, 0]) {
  let i = 0; while (i < prof.length - 2 && prof[i + 1][0] < s) i++;
  const p0 = prof[Math.max(0, i - 1)], p1 = prof[i], p2 = prof[i + 1], p3 = prof[Math.min(prof.length - 1, i + 2)];
  const t = clamp((s - p1[0]) / (p2[0] - p1[0] || 1), 0, 1), t2 = t * t, t3 = t2 * t;
  for (let k = 1; k < 4; k++) {
    const m1 = (p2[k] - p0[k]) / ((p2[0] - p0[0]) || 1) * (p2[0] - p1[0]), m2 = (p3[k] - p1[k]) / ((p3[0] - p1[0]) || 1) * (p2[0] - p1[0]);
    const v = (2 * t3 - 3 * t2 + 1) * p1[k] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[k] + (t3 - t2) * m2;
    const lo = Math.min(p1[k], p2[k]), hi = Math.max(p1[k], p2[k]), pad = (hi - lo) * .15 + (k === 3 ? .01 : 0);
    out[k - 1] = clamp(v, lo - pad, hi + pad);
  }
  out[0] = Math.max(out[0], .0004); out[1] = Math.max(out[1], .0004);
  return out;
}
function exAt(exs, s) {
  let i = 0; while (i < exs.length - 2 && exs[i + 1][0] < s) i++;
  const a = exs[i], b = exs[Math.min(exs.length - 1, i + 1)], t = smooth(clamp((s - a[0]) / ((b[0] - a[0]) || 1), 0, 1));
  return [lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)];
}
const wrapA = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// anole dewlap texture: pink-orange fan with rows of pale scales
let dewTex = null;
function dewlapTexture() {
  if (dewTex) return dewTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 0, 4, 64, 0, 128); gr.addColorStop(0, '#d8455a'); gr.addColorStop(.7, '#f06a6e'); gr.addColorStop(1, '#f8a070');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  for (let r = 10; r < 128; r += 7) for (let a = 0; a < Math.PI; a += 5 / r) { g.fillStyle = 'rgba(255,240,225,.55)'; g.beginPath(); g.arc(64 + Math.cos(a) * r, Math.sin(a) * r, 1.3, 0, 7); g.fill(); }
  dewTex = new THREE.CanvasTexture(c); dewTex.colorSpace = THREE.SRGBColorSpace; return dewTex;
}

// ---------------------------------------------------------------- creature
const G = 160; // spine integration grid
export class Creature {
  constructor(id, opts = {}) {
    this.sp = SPECIES[id]; this.id = id;
    this.root = new THREE.Group(); this.root.name = 'creature-' + id;
    this.S = this.sp.size;
    this.root.scale.setScalar(this.S);
    this.world = opts.world || null;
    this.pos = new V3(); this.yaw = 0; this.pitch = 0; this.roll = 0;
    this.vel = new V3(); this.vy = 0; this.air = false; this.swim = false; this.speed = 0; this.yawRate = 0; this.speedNow = 0;
    this.phase = 0; this.t = Math.random() * 10; this.idleT = 0; this.rest = 0; this.curl = 1; this.crouch = 0; this.liftS = this.sp.standH;
    this.act = { jaw: 0, tongue: null, dewlap: 0, throat: 0, pushup: 0, hiss: 0, flick: 0, lunge: 0, land: 0, colorMode: 0 };
    this.headYaw = 0; this.headPitch = 0; this.lookAt = null; // world point to look at
    this.blink = 0; this.blinkT = 2 + Math.random() * 3; this.blinkDur = .18;
    this.events = []; // ['step', leg] etc for audio
    this.tile = skinCfg(id).tile;
    this.mat = skinMaterial(this.sp, SPECIES_ID[id]);
    this.colorNow = { A: new THREE.Color(...this.sp.col.A), B: new THREE.Color(...this.sp.col.B), C: new THREE.Color(...this.sp.col.C), D: new THREE.Color(...this.sp.col.D) };
    this._f = newF(); this._fE = newF(); this._fL = newF(); this._fT = newF(); this._pa = [0, 0, 0];
    this.buildBody();
    this.buildLegs();
    this.buildExtras();
    this.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.reset(0, 0, 0);
  }

  // ---------- body sweep: static sculpted section offsets, posed along the spine every frame
  buildBody() {
    const sp = this.sp, id = sp.id;
    const NS = 112; this.NS = NS;
    this.K1 = 20; this.K2 = 16; const K = this.K1 + this.K2 + 2; this.K = K;
    this.ringS = new Float32Array(NS);
    for (let i = 0; i < NS; i++) { const t = i / (NS - 1); this.ringS[i] = Math.pow(t, 1.4); }
    this.sec = []; for (let i = 0; i < NS; i++) this.sec.push(profAt(sp.prof, this.ringS[i], [0, 0, 0]));
    const alpha = sp.mouth;
    this.ang = [];
    for (let k = 0; k <= this.K1; k++) this.ang.push(-alpha + (Math.PI + 2 * alpha) * k / this.K1);
    for (let k = 0; k <= this.K2; k++) this.ang.push(Math.PI + alpha + (Math.PI - 2 * alpha) * k / this.K2);
    const nV = NS * K;
    // static section offsets (relative to the ring centre, before the y offset)
    this.bx = new Float32Array(nV); this.by = new Float32Array(nV);
    const pat = new Float32Array(nV * 4), uv = new Float32Array(nV * 2);
    let maxPer = 0; const per = this.sec.map(([w, h]) => { const p = Math.PI * (3 * (w + h) - Math.sqrt((3 * w + h) * (w + 3 * h))); maxPer = Math.max(maxPer, p); return p; });
    const nAround = Math.max(1, Math.round(maxPer / this.tile));
    let u = 0;
    for (let i = 0; i < NS; i++) {
      const s = this.ringS[i], [w, h] = this.sec[i], [ex, eyT, eyB] = exAt(sp.exs, s);
      if (i > 0) u += (s - this.ringS[i - 1]) * maxPer / Math.max(per[i], maxPer * .25) / this.tile;
      let circ = 0, px0 = null, py0 = null;
      for (let k = 0; k < K; k++) {
        const j = i * K + k, th = this.ang[k], c = Math.cos(th), sn = Math.sin(th);
        let px = Math.sign(c) * Math.pow(Math.abs(c), ex) * w;
        let py = Math.sign(sn) * Math.pow(Math.abs(sn), sn > 0 ? eyT : eyB) * h * (sn < 0 ? sp.belly : 1);
        // sculpt bumps (mirrored left/right)
        let push = 0;
        for (const [s0, sw, t0, tw, a] of sp.feat) {
          const fs = Math.exp(-(((s - s0) / sw) ** 2)); if (fs < .01) continue;
          const d1 = wrapA(th - t0), d2 = wrapA(th - (Math.PI - t0));
          push += a * fs * (Math.exp(-((d1 / tw) ** 2)) + Math.exp(-((d2 / tw) ** 2)));
        }
        if (id === 'chameleon') {
          if (sn > 0 && s > .055 && s < .14) px *= 1 - .7 * sstep(.25, .95, sn) * sstep(.055, .08, s) * (1 - sstep(.125, .14, s)); // thin casque plate
          if (sn > 0) py += sp.crest * Math.pow(sn, 60) * (s > .14 && s < .72 ? (.45 + .55 * Math.abs(Math.sin(s * 240))) * (1 - sstep(.5, .72, s)) : s < .13 && s > .07 ? 1.4 : 0); // dorsal crest
          if (sn < 0 && s > .015 && s < .11) py -= .006 * Math.pow(-sn, 40) * Math.abs(Math.sin(s * 300)) * sstep(.015, .03, s) * (1 - sstep(.08, .11, s)); // gular crest
          if (sn < 0 && s > .15 && s < .42) py -= .003 * Math.pow(-sn, 30) * (.5 + .5 * Math.abs(Math.sin(s * 400)));  // ventral crest
        }
        if (id === 'komodo') { // loose neck skin: transverse folds and a sagging throat
          const neck = sstep(.09, .115, s) * (1 - sstep(.16, .2, s));
          push += neck * (.0024 * Math.max(0, Math.sin(s * 2 * Math.PI * 70 + Math.sin(th * 3) * 1.5)) * (1 - sn) * .5 - .0006);
          if (sn < 0) py -= neck * .005 * Math.pow(-sn, 2);
          push += .0012 * sstep(.4, .6, -sn) * Math.sin(th * 26) * sstep(.07, .11, s) * (1 - sstep(.14, .17, s)); // gular folds
        }
        if (id === 'frog' && sn > 0) py += .012 * sstep(.6, .9, sn) * Math.exp(-(((s - .7) / .08) ** 2)); // sacral hump
        px += c * push; py += sn * push;
        this.bx[j] = px; this.by[j] = py;
        if (k > 0 && k !== this.K1 + 1) circ += Math.hypot(px - px0, py - py0);
        if (k === this.K1 + 1) circ += Math.hypot(px - px0, py - py0) * 0; // the two arcs meet at the mouth seam
        px0 = px; py0 = py;
        const thn = th / (2 * Math.PI), thu = (th + alpha) / (2 * Math.PI); // unwrapped: continuous all the way round
        pat[j * 4] = s; pat[j * 4 + 1] = thn; pat[j * 4 + 2] = 0; pat[j * 4 + 3] = circ;
        uv[j * 2] = u; uv[j * 2 + 1] = thu * nAround;
      }
    }
    // centre circ on the top so patterns are left/right symmetric
    for (let i = 0; i < NS; i++) { const top = pat[(i * K + Math.round(this.K1 / 2)) * 4 + 3], P = pat[(i * K + K - 1) * 4 + 3]; for (let k = 0; k < K; k++) { const j = (i * K + k) * 4 + 3, d = Math.abs(pat[j] - top); pat[j] = Math.min(d, P - d); } }
    // ring neighbours for normals: the ring is a closed loop of K-2 unique points (two duplicated seam vertices)
    this.kPrev = new Int16Array(K); this.kNext = new Int16Array(K); const K1 = this.K1;
    for (let k = 0; k < K; k++) {
      this.kPrev[k] = k === 0 ? K - 2 : k === K1 + 1 ? K1 - 1 : k - 1;
      this.kNext[k] = k === K - 1 ? 1 : k === K1 ? K1 + 2 : k + 1;
    }
    const idx = [];
    for (let i = 0; i < NS - 1; i++) for (let k = 0; k < K - 1; k++) {
      if (k === this.K1) continue; // gap between the upper and lower arcs (the mouth)
      const a = i * K + k, b = a + 1, c = a + K, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nV * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nV * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('pat', new THREE.BufferAttribute(pat, 4));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.bodyGeo = g;
    this.body = new THREE.Mesh(g, this.mat); this.body.frustumCulled = false;
    this.root.add(this.body);
    // spine arrays
    this.gP = Array.from({ length: G + 1 }, () => new V3()); this.gT = Array.from({ length: G + 1 }, () => new V3());
    this.kYaw = new Float32Array(G + 1); this.kPitch = new Float32Array(G + 1);
    this.yawA = new Float32Array(G + 1); this.pitchA = new Float32Array(G + 1);
    this.belowG = new Float32Array(G + 1); // spine-to-belly distance for ground clearance
    for (let g2 = 0; g2 <= G; g2++) { const [w, h, y] = profAt(sp.prof, g2 / G); this.belowG[g2] = h * sp.belly - y; }
  }

  frameAt(s, out) {
    const f = clamp(s, 0, 1) * G, i = Math.min(G - 1, Math.floor(f)), t = f - i;
    out.P.lerpVectors(this.gP[i], this.gP[i + 1], t);
    out.T.lerpVectors(this.gT[i], this.gT[i + 1], t).normalize();
    out.X.crossVectors(UPY, out.T).normalize(); out.Y.crossVectors(out.T, out.X).normalize();
    return out;
  }
  // a point on the body surface: section angle th (0 = left side, PI/2 top)
  surf(s, th, out, push = 0) {
    const f = this.frameAt(s, this._f);
    const [w, h, y] = profAt(this.sp.prof, s, this._pa);
    out.copy(f.P).addScaledVector(f.X, Math.cos(th) * (w + push)).addScaledVector(f.Y, Math.sin(th) * (h + push) + y);
    return out;
  }

  integrateSpine() {
    const sp = this.sp, gm = Math.round(sp.sMid * G), ds = 1 / G;
    const P = this.gP, T = this.gT;
    for (let pass = 0; pass < 2; pass++) {
      this.yawA[gm] = 0; this.pitchA[gm] = 0; P[gm].set(0, 0, 0);
      for (let g = gm; g >= 0; g--) {
        if (g < gm) { this.yawA[g] = this.yawA[g + 1] + this.kYaw[g] * ds; this.pitchA[g] = this.pitchA[g + 1] + this.kPitch[g] * ds; }
        const y = this.yawA[g], p = this.pitchA[g];
        T[g].set(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p));
        if (g < gm) P[g].copy(P[g + 1]).addScaledVector(T[g], ds);
      }
      for (let g = gm + 1; g <= G; g++) {
        this.yawA[g] = this.yawA[g - 1] - this.kYaw[g] * ds; this.pitchA[g] = this.pitchA[g - 1] - this.kPitch[g] * ds;
        const y = this.yawA[g], p = this.pitchA[g];
        T[g].set(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p));
        P[g].copy(P[g - 1]).addScaledVector(T[g], -ds);
      }
      if (pass === 0) { // stabilise the head: cancel the trunk's sway at the neck, then add the look angles
        const gn = Math.round(sp.sNeck * G), w = 4;
        const curYaw = this.yawA[gn + w], curPitch = this.pitchA[gn + w];
        const wantYaw = this.headYaw - curYaw * .85, wantPitch = this.headPitch - curPitch * .7;
        for (let g = gn - w; g <= gn + w; g++) { this.kYaw[g] += wantYaw / (2 * w + 1) / ds; this.kPitch[g] += wantPitch / (2 * w + 1) / ds; }
      }
    }
  }

  // keep belly and tail above the ground (tails drag, sitting frogs rest their rump)
  groundClamp() {
    const m = this.root.matrixWorld.elements, S = this.S, m5 = m[5] || 1, gs = 16;
    let gPrev = null;
    for (let g = 0; g <= G; g += gs) { // sample the ground sparsely
      const p = this.gP[g]; const wx = m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12], wz = m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14];
      this._gs = this._gs || new Float32Array(G + 1); this._gs[g] = this.world ? this.ground(wx, wz) : this.pos.y;
    }
    const gsA = this._gs; let lifted = false;
    for (let g = 0; g <= G; g++) {
      const g0 = Math.floor(g / gs) * gs, g1 = Math.min(G, g0 + gs), t = g1 > g0 ? (g - g0) / (g1 - g0) : 0;
      const gy = lerp(gsA[g0], gsA[g1], t);
      const p = this.gP[g], wy = m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13];
      const need = gy + this.belowG[g] * S * .9 + (this.swim ? -99 : 0);
      if (wy < need) { p.y += (need - wy) / m5; lifted = true; }
    }
    return lifted;
  }

  updateBody() {
    const sp = this.sp, NS = this.NS, K = this.K, pos = this.bodyGeo.attributes.position.array, frog = sp.id === 'frog';
    const f = this._fT;
    const jaw = this.act.jaw, throat = this.act.throat;
    const breathe = Math.sin(this.t * (frog ? 2.6 : 1.6)) * (frog ? .02 : .018) + (this.act.hiss > 0 ? .05 * Math.sin(clamp(this.act.hiss / 1.4, 0, 1) * Math.PI) : 0);
    const thS = frog ? .15 : sp.sJaw + .012, thW = frog ? .05 : .022;
    for (let i = 0; i < NS; i++) {
      const s = this.ringS[i]; this.frameAt(s, f);
      const y = this.sec[i][2];
      const trunk = sstep(sp.front.s - .02, sp.front.s + .03, s) * (1 - sstep(sp.hind.s - .05, sp.hind.s, s));
      const bw = 1 + breathe * trunk, bh = 1 + breathe * trunk * .5;
      const drop = s < sp.sJaw ? jaw * (sp.sJaw - s) * 1.6 : 0;
      const thr = throat * Math.exp(-(((s - thS) / thW) ** 2));
      for (let k = 0; k < K; k++) {
        const j = i * K + k, sn = Math.sin(this.ang[k]);
        const px = this.bx[j] * bw; let py = this.by[j] * bh + y;
        const lower = k > this.K1;
        if (lower && thr > 0) py -= thr * Math.pow(Math.max(0, -sn), 1.5) * (frog ? 1.2 : .6);
        let x = f.P.x + f.X.x * px + f.Y.x * py, yy = f.P.y + f.X.y * px + f.Y.y * py, z = f.P.z + f.X.z * px + f.Y.z * py;
        if (lower && drop > 0) { yy -= f.Y.y * drop; x -= f.Y.x * drop; z -= f.Y.z * drop; }
        const j3 = j * 3; pos[j3] = x; pos[j3 + 1] = yy; pos[j3 + 2] = z;
      }
    }
    this.bodyGeo.attributes.position.needsUpdate = true;
    // analytic grid normals (much cheaper than computeVertexNormals); the mouth seams are welded unless the jaw is open
    const n = this.bodyGeo.attributes.normal.array, KP = this.kPrev, KN = this.kNext, K1 = this.K1;
    for (let i = 0; i < NS; i++) {
      const ip = i > 0 ? i - 1 : 0, inx = i < NS - 1 ? i + 1 : NS - 1, open = jaw > .002 && this.ringS[i] < sp.sJaw;
      for (let k = 0; k < K; k++) {
        let kp = KP[k], kn = KN[k];
        if (open) { if (k === 0 || k === K1 + 1) kp = k; if (k === K1 || k === K - 1) kn = k; }
        const a = (i * K + kp) * 3, b = (i * K + kn) * 3, c = (ip * K + k) * 3, d = (inx * K + k) * 3;
        const ax = pos[b] - pos[a], ay = pos[b + 1] - pos[a + 1], az = pos[b + 2] - pos[a + 2];
        const sx = pos[d] - pos[c], sy = pos[d + 1] - pos[c + 1], sz = pos[d + 2] - pos[c + 2];
        let nx = sy * az - sz * ay, ny = sz * ax - sx * az, nz = sx * ay - sy * ax; const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        const j = (i * K + k) * 3; n[j] = nx * l; n[j + 1] = ny * l; n[j + 2] = nz * l;
      }
    }
    this.bodyGeo.attributes.normal.needsUpdate = true;
  }

  // ---------- legs: seamless limb tubes + feet
  buildLegs() {
    const sp = this.sp;
    this.legs = [];
    const defs = [['front', 1], ['front', -1], ['hind', 1], ['hind', -1]]; // FL FR HL HR  (+1 = left)
    const offs = sp.id === 'chameleon' ? [0, .5, .75, .25] : [0, .5, .5, 0];
    const tl = this.tile * .8;
    const footG = {};
    defs.forEach(([kind, side], i) => {
      const L = sp[kind];
      const tube = new LimbTube(L, this.mat, tl, 1, { thigh: L.thigh || 1, flat: sp.id === 'chameleon' ? .95 : .86 });
      let fg = footG[kind] || (footG[kind] = footGeometry(L.foot, L.fl, tl));
      if (side < 0) { // mirror for the right side
        fg = fg.clone(); fg.scale(-1, 1, 1);
        for (const a of Object.values(fg.attributes)) { const arr = a.array, is = a.itemSize; for (let t = 0; t < a.count; t += 3) for (let c = 0; c < is; c++) { const tmp = arr[t * is + c]; arr[t * is + c] = arr[(t + 2) * is + c]; arr[(t + 2) * is + c] = tmp; } }
      }
      const foot = new THREE.Mesh(fg, this.mat);
      for (const m of [tube.mesh, foot]) { m.frustumCulled = false; this.root.add(m); }
      this.legs.push({ kind, side, L, tube, foot, off: offs[i], planted: new V3(), lift: new V3(), target: new V3(), cur: new V3(), want: new V3(), trail: new V3(), att: new V3(), state: 'stance', footYaw: 0, footPitch: 0, ext: 0, swingT: 0, align: 0 });
    });
  }

  buildExtras() {
    const sp = this.sp;
    this.eyeMat = eyeMaterial(sp.eye.kind, sp);
    this.eyes = [1, -1].map(side => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), this.eyeMat); m.scale.setScalar(sp.eye.r); this.root.add(m); m.frustumCulled = false; return { m, side, yaw: 0, pitch: 0, tYaw: 0, tPitch: 0, t: 0 }; });
    if (sp.id === 'chameleon') this.eyes.forEach(e => e.m.scale.set(sp.eye.r, sp.eye.r, sp.eye.r * 1.2));
    // tongue
    const tMat = new THREE.MeshPhysicalMaterial({ color: sp.id === 'komodo' ? 0xd9b055 : 0xd66a7a, roughness: .3, clearcoat: 1, clearcoatRoughness: .1 });
    const tg = new THREE.CylinderGeometry(1, 1, 1, 10, 1); tg.translate(0, .5, 0);
    this.tongue = new THREE.Mesh(tg, tMat); this.tongue.visible = false; this.root.add(this.tongue); this.tongue.frustumCulled = false;
    const tipG = sp.id === 'komodo' ? (() => { const c1 = new THREE.ConeGeometry(.5, 3.4, 6); c1.translate(0, 1.7, 0); c1.rotateZ(.32); c1.translate(.28, 0, 0); const c2 = c1.clone(); c2.scale(-1, 1, 1); return mergeGeometries([c1, c2]); })() : new THREE.SphereGeometry(1, 14, 10);
    this.tongueTip = new THREE.Mesh(tipG, tMat); this.tongueTip.visible = false; this.root.add(this.tongueTip); this.tongueTip.frustumCulled = false;
    // anole dewlap: a translucent-looking fan of skin
    if (sp.id === 'lizard') {
      const dg = new THREE.CircleGeometry(1, 32, -Math.PI / 2, Math.PI);
      const dm = new THREE.MeshPhysicalMaterial({ map: dewlapTexture(), roughness: .45, side: THREE.DoubleSide, sheen: 1, sheenColor: new THREE.Color(1, .55, .45), sheenRoughness: .5, emissive: 0xff4060, emissiveIntensity: .12 });
      this.dewlap = new THREE.Mesh(dg, dm); this.dewlap.visible = false; this.root.add(this.dewlap); this.dewlap.frustumCulled = false;
    }
    // frog vocal sac (inflates under the chin when croaking)
    if (sp.id === 'frog') {
      const sg = ellipsoid(1, 1, .8, 1, 1, this.tile, 18, 12);
      const sm = new THREE.MeshPhysicalMaterial({ color: 0xf4ecd0, roughness: .25, clearcoat: .8, clearcoatRoughness: .1, sheen: 1, sheenColor: new THREE.Color(1, .9, .7), transparent: true, opacity: .92 });
      this.sac = new THREE.Mesh(sg, sm); this.sac.visible = false; this.root.add(this.sac); this.sac.frustumCulled = false;
    }
  }

  reset(x, z, yaw) {
    this.pos.set(x, 0, z); this.yaw = yaw; this.vel.set(0, 0, 0); this.vy = 0; this.air = false; this.speed = 0; this.crouch = 0; this.pendingHop = 0;
    const gy = this.ground(x, z); this.pos.y = gy;
    this.root.position.set(x, gy + this.sp.standH * this.S, z);
    this.root.rotation.set(0, yaw, 0, 'YXZ'); this.root.updateMatrixWorld();
    this.kYaw.fill(0); this.kPitch.fill(0); this.integrateSpine();
    for (const l of this.legs) { this.restWorld(l, l.planted); l.cur.copy(l.planted); l.want.copy(l.planted); l.state = 'stance'; l.init = false; }
  }
  ground(x, z) { return this.world ? this.world.height(x, z) : 0; }

  // rest foot position in world (yaw-only frame), dropped to the ground
  restWorld(l, out, lead = 0) {
    const sp = this.sp, L = l.L, S = this.S;
    const zAttach = sp.sMid - L.s;
    const lx = l.side * L.fx, lz = zAttach + L.fz + lead;
    return this.yawPoint(lx, lz, out);
  }
  yawPoint(lx, lz, out) { // body-length offsets in the yaw-only frame -> world point on the ground
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), S = this.S;
    out.set(this.pos.x + (lx * c + lz * s) * S, 0, this.pos.z + (-lx * s + lz * c) * S);
    out.y = this.ground(out.x, out.z) + this.sp.footH * S;
    return out;
  }

  // ---------- controls & physics.  inp: {mx, mz (world move dir, length<=1), sprint, jump, eat, slow}
  update(dt, inp) {
    dt = Math.min(dt, 1 / 20);
    const sp = this.sp, S = this.S;
    this.t += dt; this.events.length = 0;
    const mlen = Math.min(1, Math.hypot(inp.mx || 0, inp.mz || 0));
    const frog = sp.id === 'frog';
    let wantSpeed = 0;
    if (mlen > .05) {
      const ty = Math.atan2(inp.mx, inp.mz), d = angDiff(this.yaw, ty);
      const tr = sp.turn * (this.air ? .3 : 1) * (inp.sprint ? 1.3 : 1);
      const step = clamp(d, -tr * dt, tr * dt); this.yaw += step; this.yawRate = step / dt;
      wantSpeed = (inp.sprint ? sp.run : sp.walk) * S * mlen * Math.max(0, Math.cos(d)) ** 2;
      if (inp.slow) wantSpeed *= .4;
    } else this.yawRate = 0;
    if (this.swim) wantSpeed = Math.min(wantSpeed, sp.swim * S * (inp.sprint ? 1.4 : 1));
    if (sp.id === 'chameleon' && !this.air) wantSpeed *= .5 + .5 * Math.sin(this.phase * Math.PI * 4 - .6) ** 2; // hesitant, rocking gait
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    if (!this.air) {
      if (frog && !this.swim) {
        // hop locomotion with a short crouch before each push-off
        this.hopCd = (this.hopCd || 0) - dt;
        if (this.pendingHop > 0) { this.pendingHop -= dt; if (this.pendingHop <= 0) this.startJump(this.hopPow, true); }
        else if (mlen > .05 && this.hopCd <= 0 && Math.abs(this.yawRate) < sp.turn * .9) { this.pendingHop = .06; this.hopPow = inp.sprint ? 1.25 : .75; }
        this.vel.multiplyScalar(Math.max(0, 1 - dt * 20));
      } else {
        const acc = sp.accel || 7;
        const k = 1 - Math.exp(-dt * (wantSpeed > this.speed ? acc : acc * 1.3));
        this.speed = lerp(this.speed, wantSpeed, k);
        this.vel.set(fx * this.speed, 0, fz * this.speed);
      }
      if (inp.jump && !this.jumpHeld && !this.air) { this.pendingHop = 0; this.startJump(1, false); }
    }
    this.jumpHeld = !!inp.jump;
    // integrate
    const nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt;
    const p2 = this._p2 || (this._p2 = { x: 0, z: 0 }); p2.x = nx; p2.z = nz;
    if (this.world) this.world.collide(p2, sp.size * .12 + .01, this);
    this.pos.x = p2.x; this.pos.z = p2.z;
    const gy = this.ground(this.pos.x, this.pos.z);
    const wl = this.world ? this.world.waterLevel : -99;
    if (this.air) {
      this.vy -= sp.grav * dt; this.pos.y += this.vy * dt;
      if (this.pos.y <= gy && this.vy < 0) { this.pos.y = gy; this.land(); }
      if (this.world && this.world.inWater(this.pos.x, this.pos.z) && this.pos.y < wl - sp.standH * S * .5 && this.vy < 0 && gy < wl - sp.standH * S) { this.pos.y = wl - sp.standH * S * .6; this.land(true); }
    } else {
      const floatY = wl - sp.standH * S * .6;
      this.swim = !!this.world && this.world.inWater(this.pos.x, this.pos.z) && gy < floatY - sp.standH * S * .3;
      const tgt = this.swim ? floatY + Math.sin(this.t * 2) * S * .004 : gy;
      this.pos.y = this.pos.y > tgt ? Math.max(tgt, this.pos.y - dt * 3 * Math.max(S, .3)) : lerp(this.pos.y, tgt, 1 - Math.exp(-dt * 25));
      if (this.pos.y - gy > sp.standH * S * 2.5 && !this.swim) { this.air = true; this.vy = 0; this.airT = 0; }
    }
    this.speedNow = Math.hypot(this.vel.x, this.vel.z);
    this.animate(dt, inp);
  }

  startJump(power, hop) {
    const sp = this.sp, S = this.S;
    if (this.air) return;
    this.air = true; this.jumpPower = power; this.hopping = hop;
    const scale = Math.sqrt(Math.max(.2, S / .2));
    const v = hop ? sp.hopV : sp.jumpV;
    this.vy = v * power * (sp.id === 'komodo' ? .9 : 1) * (sp.id === 'frog' ? 1 : Math.min(1.3, .9 + scale * .05));
    const f = (hop ? sp.hopF : sp.jumpF) * power;
    const fwd = Math.max(this.speedNow || 0, f * (hop ? 1 : .6));
    if (this.swim) { this.vy *= .6; }
    this.vel.set(Math.sin(this.yaw) * fwd, 0, Math.cos(this.yaw) * fwd);
    this.airT = 0; this.events.push(['jump', hop ? 'hop' : 'jump']);
    for (const l of this.legs) { l.planted.copy(l.cur); l.released = false; }
  }
  land(water = false) {
    this.air = false; this.vy = 0; this.act.land = 1; this.hopCd = .14;
    if (this.sp.id !== 'frog') this.vel.multiplyScalar(.5); else this.vel.multiplyScalar(.25);
    // feet stay where they touch down (no popping); the gait re-steps them to rest
    for (const l of this.legs) { l.planted.copy(l.cur); l.planted.y = this.ground(l.planted.x, l.planted.z) + this.sp.footH * this.S; l.state = 'stance'; }
    this.events.push(['land', water ? 'water' : 'ground', this.airT || 0]);
  }

  // ---------- actions
  attack(target) { // target: world Vector3 or null
    const sp = this.sp;
    if (this.act.tongue || this.act.lunge > 0) return false;
    if (sp.attack === 'tongue') {
      const mouth = this.mouthWorld(new V3());
      const tgt = target ? target.clone() : mouth.clone().add(new V3(Math.sin(this.yaw), -.15, Math.cos(this.yaw)).multiplyScalar(sp.eatRange * this.S * .8));
      this.act.tongue = { tgt, t: 0, dur: sp.id === 'chameleon' ? .5 : .28, hit: !!target };
      this.events.push(['tongue']);
    } else {
      this.act.lunge = .001; this.act.lungeTgt = target ? target.clone() : null; this.events.push(['bite']);
    }
    return true;
  }
  special() {
    const sp = this.sp;
    if (sp.id === 'lizard') { this.act.display = 2.4; this.events.push(['display']); }
    else if (sp.id === 'frog') { this.act.croak = 1.2; this.events.push(['croak']); }
    else if (sp.id === 'komodo') { this.act.hiss = 1.4; this.events.push(['hiss']); }
    else if (sp.id === 'chameleon') { this.cycleColor(); }
  }
  cycleColor(mode) {
    const modes = [
      { A: [.34, .58, .2], B: [.64, .64, .3], C: [.6, .72, .44], D: [.88, .86, .62] }, // calm green
      { A: [.38, .3, .18], B: [.24, .18, .11], C: [.52, .44, .3], D: [.62, .52, .34] }, // bark brown camo
      { A: [.14, .52, .5], B: [.92, .72, .14], C: [.36, .66, .56], D: [.95, .52, .14] }, // display turquoise + gold
      { A: [.12, .13, .1], B: [.42, .38, .16], C: [.22, .24, .16], D: [.32, .32, .3] }, // stressed dark
      { A: [.46, .64, .34], B: [.6, .64, .3], C: [.72, .78, .56], D: [.86, .86, .66] }, // pale sleepy
    ];
    this.act.colorMode = mode != null ? mode : (this.act.colorMode + 1) % modes.length;
    this.colorTarget = modes[this.act.colorMode]; this.events.push(['color', this.act.colorMode]);
  }
  mouthWorld(out) { this.surf(.004, -.2, out); return this.root.localToWorld(out); }
  headWorld(out) { this.surf(this.sp.eye.s, 1.2, out); return this.root.localToWorld(out); }

  // ---------- procedural animation
  animate(dt, inp) {
    const sp = this.sp, S = this.S, frog = sp.id === 'frog', kom = sp.id === 'komodo', cham = sp.id === 'chameleon';
    const speed = this.speedNow, sn = speed / S; // body lengths per second
    const runF = clamp((sn - sp.walk) / (sp.run - sp.walk + 1e-6), 0, 1);
    const moveF = clamp(sn / (sp.walk * .6), 0, 1);
    if (this.air) this.airT = (this.airT || 0) + dt;
    // gait phase
    const stride = sp.stride * (1 + runF * .7);
    let dphase = (sn * dt + Math.abs(this.yawRate) * dt * .12) / stride;
    let maxErr = 0;
    if (!this.air && !frog) {
      for (const l of this.legs) { this.restWorld(l, _v); maxErr = Math.max(maxErr, _v.distanceTo(l.planted) / S); }
      if (sn < .05 * sp.walk) {
        const ph = ((this.phase % 1) + 1) % 1, settled = cham ? false : (ph < sp.duty - .5 || (ph >= .5 && ph < sp.duty));
        if (maxErr > stride * .22 || !settled && maxErr > stride * .06) dphase = Math.max(dphase, dt * (cham ? .6 : 2.2));
      }
    }
    if (this.swim) dphase = Math.max(dphase, dt * .8) * 1.2;
    this.phase += dphase;
    const duty = lerp(sp.duty, Math.max(.35, sp.duty - .25), runF);
    this.idleT = sn < .05 && !this.air ? this.idleT + dt : 0;

    // Komodo settles its belly onto the ground when it stands still for a while
    if (kom) { const want = this.idleT > 3 && !this.swim ? 1 : 0; this.rest = lerp(this.rest, want, 1 - Math.exp(-dt * (want ? .7 : 5))); }
    // chameleon tail: coiled at rest, half uncoiled while walking, slowly curling/uncurling while idle
    if (cham) { const want = sn > .03 ? .42 : .82 + .18 * Math.sin(this.t * .23); this.curl = lerp(this.curl, want, 1 - Math.exp(-dt * 1.2)); }

    // root pose
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), hl = (sp.hind.s - sp.front.s) * S * .5;
    const gF = this.ground(this.pos.x + s * hl, this.pos.z + c * hl), gB = this.ground(this.pos.x - s * hl, this.pos.z - c * hl);
    const wS = sp.front.fx * S, gL = this.ground(this.pos.x + c * wS, this.pos.z - s * wS), gR = this.ground(this.pos.x - c * wS, this.pos.z + s * wS);
    let tPitch = this.swim ? 0 : clamp(Math.atan2(gF - gB, 2 * hl), -.9, .9), tRoll = this.swim ? 0 : clamp(Math.atan2(gR - gL, 2 * wS) * .6, -.5, .5);
    const bob = (!this.air && !frog) ? -Math.cos(this.phase * Math.PI * 4) * (kom ? .005 : .006) * (runF + .3) * Math.min(1, sn) : 0;
    let lift = sp.standH * (1 + runF * (sp.id === 'lizard' ? .35 : kom ? .2 : .1)) + bob;
    if (kom) { lift -= this.rest * sp.standH * .55; tRoll += Math.sin(this.phase * Math.PI * 2) * .07 * moveF * (1 - runF * .5); } // heavy side-to-side sway
    if (sp.id === 'lizard') tPitch += .07 * (1 - moveF) - .06 * runF; // alert: chest and head held up when still
    const A = this.act;
    if (frog) {
      if (this.pendingHop > 0) this.crouch = lerp(this.crouch, 1, 1 - Math.exp(-dt * 40)); else this.crouch = lerp(this.crouch, 0, 1 - Math.exp(-dt * 12));
      if (this.air) { tPitch = clamp(Math.atan2(this.vy, Math.hypot(this.vel.x, this.vel.z) + .01) * .75, -.6, .7); lift = sp.standH * .55; }
      else { tPitch += sp.sitPitch * (1 - (A.croak > 0 ? .2 : 0)) - this.crouch * .12 - (A.land || 0) * .25; lift = sp.standH * (1 - this.crouch * .22) - (A.land || 0) * sp.standH * .3; }
      this.liftS = lerp(this.liftS, lift, 1 - Math.exp(-dt * (this.air ? 12 : 30))); lift = this.liftS;
    } else if (this.air) tPitch = clamp(this.vy / (sp.jumpV * 2), -.4, .4);
    if (A.pushup) tPitch += A.pushup * .25;
    this.pitch = lerp(this.pitch, -tPitch, 1 - Math.exp(-dt * (frog ? 14 : 10))); this.roll = lerp(this.roll, tRoll, 1 - Math.exp(-dt * 8));
    if (this.swim) lift = sp.standH * .6;
    const land = A.land; if (land > 0) { A.land = Math.max(0, land - dt * (frog ? 3.5 : 4)); if (!frog) lift -= smooth(land) * sp.standH * .25; }
    // chameleon rocking (mimics a leaf in the breeze), back and forth along the heading
    let rock = 0; if (cham) rock = Math.sin(this.t * 2.6) * .007 * (sn > .03 ? 1 : sstep(.2, .6, Math.sin(this.t * .4)));
    this.root.position.set(this.pos.x + s * rock * S, this.pos.y + lift * S, this.pos.z + c * rock * S);
    this.root.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
    this.root.updateMatrixWorld();

    // spine curvature
    this.kYaw.fill(0); this.kPitch.fill(0);
    const und = sp.undul * Math.min(1, sn / (sp.walk * .7)) * (this.air ? .2 : 1) * (this.swim ? 2.2 : 1);
    const tailLift = sp.id === 'lizard' ? .6 + runF * .6 : 0;
    for (let g = 0; g <= G; g++) {
      const sg = g / G;
      const trunk = Math.sin(Math.PI * clamp((sg - sp.front.s) / (sp.hind.s - sp.front.s), 0, 1));
      let ky = und * 6 * trunk * Math.sin(this.phase * Math.PI * 2);
      if (sg > sp.hind.s) { const tt = (sg - sp.hind.s) / (1 - sp.hind.s); ky += und * 7 * Math.sin(this.phase * Math.PI * 2 - tt * 4.5) * Math.sin(tt * Math.PI) * (1 - tt * .3); }
      if (sg > sp.hind.s) { const tt = (sg - sp.hind.s); ky += (Math.sin(this.t * .7 + sg * 3) * .6 + this.yawRate * .6) * tt * (kom ? 1.5 : 1); }
      ky += this.yawRate * .9 * (sg > sp.front.s && sg < sp.hind.s ? 1 : 0);
      this.kYaw[g] = ky;
      let kp = 0;
      if (sg > sp.hind.s) {
        const tt = (sg - sp.hind.s) / (1 - sp.hind.s);
        if (cham) kp = -this.curl * (Math.pow(tt, 2.2) * 75 + 2) * (.92 + .08 * Math.sin(this.t * .5));
        else kp = -(.6 + (this.air ? 2 : 0)) * Math.sin(tt * Math.PI) + (this.air ? 0 : 1.5 * tt * tt) * (kom ? 1.2 : 1) + tailLift * Math.sin(Math.min(1, tt * 3) * Math.PI) * 1.2;
      }
      if (frog && !this.air) kp -= 1.3 * Math.exp(-(((sg - .68) / .08) ** 2)) * (1 - this.crouch * .5); // hunched sitting posture (sacral bend)
      this.kPitch[g] = kp;
    }
    // where the head looks
    let hy = 0, hp = 0;
    if (this.lookAt) {
      _v.copy(this.lookAt); this.root.worldToLocal(_v); _v2.set(0, 0, sp.sMid - sp.sNeck);
      _v.sub(_v2); hy = clamp(Math.atan2(_v.x, _v.z), -.9, .9); hp = clamp(Math.atan2(_v.y, Math.hypot(_v.x, _v.z)), -.6, .6);
    } else { hy = Math.sin(this.t * .5) * .15 + this.yawRate * .15; hp = Math.sin(this.t * .37) * .05; }
    if (kom && sn > .05) hy += Math.sin(this.phase * Math.PI * 2 + .6) * .2 * moveF; // heavy side-to-side head swing
    if (kom) hp -= this.rest * .12 + moveF * .06;
    if (sp.id === 'lizard') hp += .1 * (1 - moveF);
    if (frog) { hy *= .15; hp = hp * .2 - (this.air ? 0 : .1); }
    // actions
    if (A.lunge > 0) { // bite: strike forward, jaw opens then snaps shut
      A.lunge += dt / .32; const t = A.lunge;
      A.jaw = Math.sin(clamp(t, 0, 1) * Math.PI) * (kom ? .75 : .6) * (t < .55 ? 1 : 1 - (t - .55) * 2.2);
      hp += -Math.sin(clamp(t, 0, 1) * Math.PI) * .35; this.lungeOff = Math.sin(clamp(t, 0, 1) * Math.PI) * .06;
      if (t > .5 && !A.bitten) { A.bitten = true; this.events.push(['chomp']); }
      if (t >= 1) { A.lunge = 0; A.bitten = false; this.lungeOff = 0; }
    } else A.jaw = lerp(A.jaw, A.hiss > 0 ? .35 : A.croak > 0 ? .02 : A.tongue ? .2 : 0, 1 - Math.exp(-dt * 12));
    this.lift2 = 0;
    if (A.hiss > 0) { A.hiss -= dt; this.lift2 = Math.sin(clamp(A.hiss / 1.4, 0, 1) * Math.PI) * .03; hp += .2; }
    if (A.croak > 0) { A.croak -= dt; const k = 1.2 - A.croak; A.sac = clamp(Math.sin(k * 6.5) * 1.3, 0, 1) * clamp(A.croak * 4, 0, 1); A.throat = .02; }
    else { A.sac = lerp(A.sac || 0, 0, 1 - Math.exp(-dt * 10)); A.throat = frog ? (Math.sin(this.t * 14) * .5 + .5) * .014 : kom ? (Math.sin(this.t * 5) * .5 + .5) * .004 : 0; }
    if (A.display > 0) { A.display -= dt; const k = 2.4 - A.display; A.pushup = Math.max(0, Math.sin(k * 7)) * (A.display > .2 ? 1 : A.display * 5); A.dewlap = clamp(Math.sin(k * 5.5) * 1.4, 0, 1) * clamp(A.display * 3, 0, 1); }
    else { A.pushup = 0; A.dewlap = lerp(A.dewlap, 0, 1 - Math.exp(-dt * 12)); }
    // idle head-bob (anole) / tongue flick (komodo) / croak (frog)
    if (sp.id === 'lizard' && this.idleT > 5 && Math.random() < dt * .25 && !(A.display > 0)) { A.display = 2.4; this.events.push(['display']); }
    if (kom && !A.tongue && Math.random() < dt * (sn > .05 ? .5 : .25)) { A.flick = .55; this.events.push(['flick']); }
    if (A.flick > 0) A.flick -= dt;
    if (frog && this.idleT > 6 && Math.random() < dt * .08 && !(A.croak > 0)) { A.croak = 1.2; this.events.push(['croak']); }
    this.headYaw = lerp(this.headYaw, hy, 1 - Math.exp(-dt * (kom ? 4 : 6))); this.headPitch = lerp(this.headPitch, hp, 1 - Math.exp(-dt * 8));
    this.integrateSpine();
    if (this.lungeOff) { const gn = sp.sNeck * G; for (let g = 0; g <= Math.round(gn); g++) this.gP[g].addScaledVector(this.gT[g], this.lungeOff * (1 - g / gn)); }
    if (this.lift2) for (let g = 0; g <= G; g++) this.gP[g].y += this.lift2 * Math.max(0, 1 - Math.abs(g / G - sp.sMid) * 3);
    if (!this.swim) this.groundClamp();
    this.updateBody();

    // legs
    const vpred = this.vel;
    const cycle = stride / Math.max(.05, sn);
    const bodyF = this._fL;
    for (const l of this.legs) {
      const L = l.L;
      const att = this.surf(L.s, l.side > 0 ? -.45 : Math.PI + .45, l.att, -.15 * profAt(sp.prof, L.s, this._pa)[0]);
      let ankleLocal;
      if (frog) ankleLocal = this.frogLeg(l, att, dt);
      else {
        if (this.air) {
          // reach down/forward while airborne (smoothly, from wherever the foot was)
          const ext = this.vy > 0 ? .9 : .75;
          _v.set(l.side * L.fx * .9, -sp.standH * ext - .01, (sp.sMid - L.s) + L.fz + (l.kind === 'front' ? .03 : -.04));
          this.root.localToWorld(_v);
          l.cur.lerp(_v, 1 - Math.exp(-dt * 12));
          l.footPitch = lerp(l.footPitch, .4, 1 - Math.exp(-dt * 8)); l.footYaw = 0;
        } else if (this.swim) {
          const ph = this.phase * Math.PI * 2 + l.off * Math.PI * 2;
          _v.set(l.side * L.fx * (.9 + .1 * Math.sin(ph)), -sp.standH * .5 + Math.cos(ph) * .01, (sp.sMid - L.s) + L.fz + Math.sin(ph) * stride * .5);
          this.root.localToWorld(_v); l.cur.lerp(_v, 1 - Math.exp(-dt * 15));
          l.footPitch = .6 * Math.sin(ph); l.footYaw = 0;
        } else {
          const cph = (((this.phase + l.off) % 1) + 1) % 1;
          if (cph < duty) {
            if (l.state === 'swing') { l.planted.copy(l.target); l.planted.y = this.ground(l.planted.x, l.planted.z) + sp.footH * S; l.state = 'stance'; this.events.push(['step', l.kind]); }
            l.cur.copy(l.planted);
            // heel peels up just before the foot lifts
            const pre = sstep(duty - .14, duty, cph) * (sn > .02 ? 1 : 0);
            l.footPitch = lerp(l.footPitch, pre * .55, 1 - Math.exp(-dt * 25));
            l.cur.y += Math.sin(Math.max(0, l.footPitch)) * L.fl * .55 * S; // heel lifts first, toes stay put
          } else {
            if (l.state === 'stance') { l.lift.copy(l.planted); l.state = 'swing'; }
            const t = (cph - duty) / (1 - duty);
            const remain = (1 - t) * (1 - duty) * cycle + duty * cycle * .5;
            this.restWorld(l, l.target);
            if (sn > .02) { l.target.x += vpred.x * remain; l.target.z += vpred.z * remain; l.target.y = this.ground(l.target.x, l.target.z) + sp.footH * S; }
            const ts = smooth(t);
            l.cur.lerpVectors(l.lift, l.target, ts);
            // swing arc: lift high and swing out sideways a little (sprawling gait)
            const arc = Math.sin(t * Math.PI);
            l.cur.y += arc * sp.lift * S * (1 + runF) * (cham ? 1.6 : 1);
            l.cur.x += Math.cos(this.yaw) * l.side * arc * sp.lift * S * .35; l.cur.z -= Math.sin(this.yaw) * l.side * arc * sp.lift * S * .35;
            l.footPitch = cham ? Math.sin(t * Math.PI) * .9 : .55 * (1 - sstep(0, .45, t)) - Math.sin(t * Math.PI) * .12;
            l.cur.y += Math.sin(Math.max(0, l.footPitch)) * L.fl * .55 * S * (1 - t);
          }
          l.footYaw = 0;
        }
        ankleLocal = this.root.worldToLocal(_v3.copy(l.cur));
      }
      this.solveLeg(l, att, ankleLocal, null);
    }
    // eyes
    const ef = this.frameAt(sp.eye.s, this._fE);
    this.blinkT -= dt; if (this.blinkT < 0) { this.blinkT = 2.5 + Math.random() * 4; this.blinkAnim = 0; this.blinkDur = frog ? .35 : .18; }
    let bl = 0;
    if (this.blinkAnim != null) { this.blinkAnim += dt / this.blinkDur; bl = Math.sin(clamp(this.blinkAnim, 0, 1) * Math.PI); if (this.blinkAnim >= 1) this.blinkAnim = null; }
    this.eyeMat.userData.u.uBlink.value = bl * (frog ? .85 : .5);
    const [ew, eh, ey] = profAt(sp.prof, sp.eye.s, this._pa);
    for (const e of this.eyes) {
      const th = e.side > 0 ? sp.eye.th : Math.PI - sp.eye.th;
      const out = _v4.copy(ef.X).multiplyScalar(Math.cos(th)).addScaledVector(ef.Y, Math.sin(th)).normalize();
      const emb = sp.eye.emb - (frog ? bl * .55 : 0); // frogs pull their eyes down into the head to blink (and to swallow)
      e.m.position.copy(ef.P).addScaledVector(ef.X, Math.cos(th) * ew).addScaledVector(ef.Y, Math.sin(th) * eh + ey).addScaledVector(out, sp.eye.r * emb);
      e.t -= dt;
      if (e.t < 0) { e.t = cham ? .5 + Math.random() * 1.6 : 1 + Math.random() * 2.5; e.tYaw = (Math.random() - .5) * (cham ? 2.4 : .5); e.tPitch = (Math.random() - .5) * (cham ? 1.4 : .3); }
      let gy = e.tYaw, gp = e.tPitch;
      if (this.focus) { _v.copy(this.focus); this.root.worldToLocal(_v); _v.sub(e.m.position); gy = Math.atan2(_v.x, _v.z) - Math.atan2(out.x, out.z) * (cham ? 1 : 0); gp = Math.atan2(_v.y, Math.hypot(_v.x, _v.z)); if (!cham) { gy = clamp(gy * .3, -.3, .3); gp = clamp(gp, -.3, .3); } }
      // chameleon eyes move in quick saccades
      e.yaw = lerp(e.yaw, gy, 1 - Math.exp(-dt * (cham ? 14 : 14))); e.pitch = lerp(e.pitch, gp, 1 - Math.exp(-dt * 12));
      const base = _v2.copy(ef.T).multiplyScalar(cham ? .3 : .35).addScaledVector(out, 1);
      const dir = base.normalize().applyAxisAngle(ef.Y, cham ? e.yaw : e.yaw * .5).normalize();
      dir.applyAxisAngle(_v3.crossVectors(dir, ef.Y).normalize(), -e.pitch * .5);
      _m.lookAt(_v3.copy(e.m.position).add(dir), e.m.position, ef.Y);
      e.m.quaternion.setFromRotationMatrix(_m);
    }
    this.updateTongue(dt);
    // dewlap
    if (this.dewlap) {
      const d = A.dewlap;
      this.dewlap.visible = d > .02;
      if (d > .02) {
        const p = this.surf(sp.sJaw + .004, -Math.PI / 2, _v);
        const f2 = this.frameAt(sp.sJaw + .004, this._fT);
        this.dewlap.position.copy(p);
        _m.makeBasis(_v2.copy(f2.T).negate(), f2.Y, f2.X);
        this.dewlap.quaternion.setFromRotationMatrix(_m);
        this.dewlap.scale.set(.034 * d + .002, .03 * d + .002, 1);
      }
    }
    // frog vocal sac
    if (this.sac) {
      const v = A.sac || 0; this.sac.visible = v > .02;
      if (v > .02) {
        const p = this.surf(.09, -Math.PI / 2, _v, -.01); const f2 = this.frameAt(.09, this._fT);
        this.sac.position.copy(p).addScaledVector(f2.Y, -.04 * v);
        _m.makeBasis(f2.X, f2.Y, f2.T); this.sac.quaternion.setFromRotationMatrix(_m);
        this.sac.scale.set(.13 * v + .01, .085 * v + .01, .11 * v + .01);
      }
    }
    // chameleon colour fade
    if (this.colorTarget) {
      const u = this.mat.userData.u, k = 1 - Math.exp(-dt * .9);
      for (const key of ['A', 'B', 'C', 'D']) { _c.setRGB(...this.colorTarget[key]); this.colorNow[key].lerp(_c, k); u['u' + key].value.copy(this.colorNow[key]); }
      this.eyeMat.userData.u.uLidC.value.copy(this.colorNow.A);
    }
  }

  // red-eyed tree frog legs: crouched sit, explosive push-off with the feet staying planted until the legs are straight,
  // legs trail fully extended, then fold back under the body before landing.  Returns the ankle in root-local space.
  frogLeg(l, att, dt) {
    const sp = this.sp, L = l.L, S = this.S, hind = l.kind === 'hind', side = l.side, reach = (L.l1 + L.l2) * .97;
    const want = l.want;
    let rate = 30;
    if (this.swim) {
      const ph = this.t * 6, e = hind ? Math.max(0, Math.sin(ph)) : .3 + .2 * Math.sin(ph);
      const zA = sp.sMid - L.s;
      if (hind) _v.set(side * lerp(L.fx * 1.2, L.fx * .5, e), -.1, lerp(zA + .12, zA - reach * .95, e)); else _v.set(side * L.fx, -.12, zA + L.fz + e * .1);
      this.root.localToWorld(want.copy(_v)); rate = 20; l.ext = hind ? e : 0;
      l.footYaw = hind ? side * lerp(.4, 2.8, e) : -side * .3; l.footPitch = 0;
    } else if (!this.air) {
      const cr = this.crouch, ld = this.act.land || 0;
      if (hind) this.yawPoint(side * (.125 + cr * .01), -.36 - cr * .02, want);
      else this.yawPoint(side * (.155 + ld * .02), .25 + ld * .05, want);
      l.footYaw = hind ? side * .5 : -side * .28; l.footPitch = 0; l.ext = 0;
      rate = this.act.land > .6 ? 18 : 40;
    } else {
      const t = this.airT || 0;
      if (hind) {
        const hipW = this.root.localToWorld(_v.copy(att));
        if (!l.released) {
          want.copy(l.planted);
          if (hipW.distanceTo(l.planted) > reach * S * .98 || t > .1) { // legs straight: release and keep that direction (in body space)
            l.released = true; l.trail.copy(this.root.worldToLocal(_v2.copy(l.planted))).sub(att).normalize();
          }
        }
        if (l.released) {
          // fully extended, then fold back into the sitting position ready for landing
          const fold = sstep(.1, .24, t) * (this.vy < 0 ? 1 : .6);
          _v2.copy(att).addScaledVector(l.trail, reach * (1 - fold * .7));
          _v3.set(side * .1, -sp.standH * 1.05, sp.sMid - L.s + .06);
          _v2.lerp(_v3, fold);
          this.root.localToWorld(want.copy(_v2));
        }
        l.ext = l.released ? 1 - sstep(.1, .24, t) : clamp(this.root.localToWorld(_v.copy(att)).distanceTo(l.planted) / (reach * S), 0, 1);
        l.footYaw = side * .5; l.footPitch = 0; rate = 1e3;
      } else {
        // arms swept back along the flanks, then thrown forward to catch the landing
        const fwd = this.vy < 0 ? sstep(0, -.5, this.vy) : 0, zA = sp.sMid - L.s;
        _v2.set(side * lerp(.17, .16, fwd), lerp(-.1, -.2, fwd), zA + lerp(-.1, .3, fwd));
        this.root.localToWorld(want.copy(_v2)); rate = 18; l.ext = 0;
        l.footYaw = -side * .2; l.footPitch = lerp(-.6, .3, fwd);
      }
    }
    if (!l.init) { l.cur.copy(want); l.init = true; }
    l.cur.lerp(want, 1 - Math.exp(-dt * rate));
    if (!this.air && !this.swim) l.planted.copy(l.cur);
    return this.root.worldToLocal(_v5.copy(l.cur));
  }

  solveLeg(l, A, C) {
    const sp = this.sp, L = l.L, l1 = L.l1, l2 = L.l2;
    const d0 = _v.subVectors(C, A), dist = d0.length(), dir = _v2.copy(d0).divideScalar(dist || 1);
    const d = clamp(dist, Math.abs(l1 - l2) * 1.05 + 1e-4, (l1 + l2) * .995);
    const pole = _v3.set(L.pole[0] * l.side, L.pole[1], L.pole[2]);
    if (sp.id === 'frog' && l.kind === 'hind') pole.set(l.side * lerp(.75, .3, l.ext), lerp(-.25, 1, l.ext), lerp(1, -.2, l.ext));
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const a = (l1 * l1 + d * d - l2 * l2) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const B = _v4.copy(A).addScaledVector(dir, a).addScaledVector(pole, h);
    const Cc = _v5.copy(A).addScaledVector(dir, d);
    // foot orientation: flat on the ground in the yaw-only frame (independent of body pitch/roll), or continuing the shin when extended
    const splay = sp.id === 'frog' ? 0 : (l.kind === 'front' ? .45 : .75) * (sp.id === 'chameleon' ? .3 : 1);
    _e.set(l.footPitch, l.side * splay + l.footYaw, 0, 'YXZ');
    _q.setFromEuler(_e);                                                  // foot in yaw frame
    // local = inverse(root rotation) * yawRotation * foot
    _q3.setFromAxisAngle(UPY, this.yaw); _q2.copy(this.root.quaternion).invert().multiply(_q3).multiply(_q);
    if (l.ext > .01) { // frog: toes trail along the extended shin
      const sh = _v.subVectors(Cc, B).normalize();
      _q3.setFromUnitVectors(ZAX, sh); _q2.slerp(_q3, sstep(.2, .8, l.ext));
    }
    l.foot.position.copy(Cc); l.foot.quaternion.copy(_q2);
    // tube: root buried in the body -> shoulder -> elbow -> wrist -> into the palm
    const f = this.frameAt(L.s, this._fL);
    const P0 = this._p0 || (this._p0 = new V3()); P0.copy(f.P).addScaledVector(f.Y, profAt(sp.prof, L.s, this._pa)[2]).lerp(A, .45);
    const D = this._pd || (this._pd = new V3()); D.set(0, -.25, 1).applyQuaternion(_q2).multiplyScalar(L.fl * .28).add(Cc);
    l.tube.update(P0, A, B, Cc, D, f.Y);
  }

  updateTongue(dt) {
    const sp = this.sp, T = this.act.tongue;
    let len = 0, tgtLocal = null;
    const mouthL = this.surf(.006, -.1, this._tm || (this._tm = new V3()));
    if (T) {
      T.t += dt / T.dur;
      const out = T.t < .45 ? smooth(T.t / .45) : 1 - smooth((T.t - .45) / .55);
      tgtLocal = this.root.worldToLocal(_v.copy(T.tgt));
      if (T.t >= .45 && !T.reached) { T.reached = true; this.events.push(['tongueHit', T.hit]); }
      len = out;
      if (T.t >= 1) { this.act.tongue = null; this.events.push(['tongueBack', T.hit]); if (T.hit && sp.id === 'frog') { this.blinkAnim = 0; this.blinkDur = .5; } } // frogs swallow with their eyes
    } else if (this.act.flick > 0) {
      const f = this.act.flick / .55; len = Math.max(0, Math.sin(f * Math.PI * 2)) * .12;
      const ff = this.frameAt(.01, this._fT); tgtLocal = _v.copy(mouthL).addScaledVector(ff.T, 1).addScaledVector(ff.Y, -.2 + Math.sin(this.t * 45) * .12);
    }
    const vis = len > .002;
    this.tongue.visible = this.tongueTip.visible = vis;
    if (!vis) return;
    const dir = _v2.subVectors(tgtLocal, mouthL); const full = T ? dir.length() : 1; dir.normalize();
    const L = T ? full * len : len;
    const r = sp.id === 'komodo' ? .004 : sp.id === 'chameleon' ? .0085 : sp.id === 'frog' ? .018 : .004;
    this.tongue.position.copy(mouthL); this.tongue.quaternion.setFromUnitVectors(UPY, dir); this.tongue.scale.set(r, L, r * (sp.id === 'komodo' ? .5 : 1));
    this.tongueTip.position.copy(mouthL).addScaledVector(dir, L); this.tongueTip.quaternion.copy(this.tongue.quaternion);
    const tr = sp.id === 'komodo' ? .006 : sp.id === 'chameleon' ? .02 : sp.id === 'frog' ? .032 : .006;
    this.tongueTip.scale.set(tr, tr, sp.id === 'komodo' ? tr * .5 : tr);
    this.tongueTipWorld = this.root.localToWorld(this.tongueTip.position.clone());
  }

  dispose() { this.root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); } }); this.root.removeFromParent(); }
}
const _c = new THREE.Color();
