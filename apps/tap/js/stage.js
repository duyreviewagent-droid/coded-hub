// The concert: arena stage, LED wall, truss and moving-head lights, haze, a packed crowd,
// the note runway (a catwalk out into the crowd), pyro, sparks and confetti.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const STRIKE_Z = 3.4, FAR_Z = -17.5, TRACK_Y = 1.43, TRACK_W = 2.5;
export const NOTE_COLORS = { 4: new THREE.Color('#ff9124'), 8: new THREE.Color('#1fb4ff'), 16: new THREE.Color('#3dff78'), final: new THREE.Color('#ffd23d') };
const rnd = (a, b) => a + Math.random() * (b - a);

function spriteTex(kind = 'soft') {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  if (kind === 'soft') { gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); }
  else { gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.1, 'rgba(255,255,255,.9)'); gr.addColorStop(0.35, 'rgba(255,255,255,.15)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); }
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function smokeTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  for (let i = 0; i < 60; i++) {
    const x = rnd(40, 216), y = rnd(40, 216), r = rnd(20, 70), gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  }
  const t = new THREE.CanvasTexture(c); return t;
}

class Particles {
  constructor(n, tex, scene) {
    this.n = n; this.i = 0;
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.col = new Float32Array(n * 3);
    this.size = new Float32Array(n); this.alpha = new Float32Array(n); this.life = new Float32Array(n); this.max = new Float32Array(n); this.kind = new Uint8Array(n);
    this.base = new Float32Array(n * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('psize', new THREE.BufferAttribute(this.size, 1)); g.setAttribute('palpha', new THREE.BufferAttribute(this.alpha, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: tex }, uScale: { value: 500 } },
      vertexShader: `attribute vec3 pcolor; attribute float psize; attribute float palpha; uniform float uScale; varying vec3 vC; varying float vA;
        void main(){ vC=pcolor; vA=palpha; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=psize*uScale/max(0.1,-mv.z); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D uTex; varying vec3 vC; varying float vA; void main(){ float a=texture2D(uTex,gl_PointCoord).a*vA; gl_FragColor=vec4(vC*a,a); }`,
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; scene.add(this.pts); this.g = g;
  }
  spawn(x, y, z, vx, vy, vz, c, size, life, kind = 0) {
    const i = this.i; this.i = (i + 1) % this.n;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.base.set([c.r, c.g, c.b], i * 3); this.col.set([c.r, c.g, c.b], i * 3);
    this.size[i] = size; this.life[i] = life; this.max[i] = life; this.kind[i] = kind; this.alpha[i] = 1;
  }
  update(dt) {
    const P = this.pos, V = this.vel;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt; const k = this.kind[i], f = Math.max(0, this.life[i] / this.max[i]);
      if (k === 0) { V[i * 3 + 1] -= 9 * dt; const d = Math.pow(0.1, dt); V[i * 3] *= d; V[i * 3 + 2] *= d; this.alpha[i] = f * f; }
      else if (k === 1) { // flame: rises, cools from white-yellow to red, then smoke
        V[i * 3 + 1] += 3 * dt; V[i * 3] *= 0.97; V[i * 3 + 2] *= 0.97;
        const b = this.base; this.col[i * 3] = b[i * 3] * (0.6 + f * 0.6); this.col[i * 3 + 1] = b[i * 3 + 1] * f * f * 1.2; this.col[i * 3 + 2] = b[i * 3 + 2] * f * f * f;
        this.alpha[i] = Math.min(1, f * 2.2) * 0.9; this.size[i] += dt * 1.6;
      } else { this.alpha[i] = f; this.size[i] *= 1 - dt * 0.5; }
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
    }
    for (const a of ['position', 'pcolor', 'psize', 'palpha']) this.g.attributes[a].needsUpdate = true;
  }
}

export class Stage {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.outputColorSpace = THREE.SRGBColorSpace;
    const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color(0x020309); s.fog = new THREE.FogExp2(0x04050b, 0.022);
    this.cam = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 200);
    this.camBase = new THREE.Vector3(0, 4.9, 9.8); this.camLook = new THREE.Vector3(0, 1.0, -5.5);
    this.c1 = new THREE.Color('#ff2bd6'); this.c2 = new THREE.Color('#2be4ff');
    this.t = 0; this.shake = 0; this.flash = 0; this.press = 0; this.hype = 0.6; this.energy = 0.4; this.beat = 0; this.title = 'TAP SHOWDOWN'; this.sub = '';
    this.sparkTex = spriteTex('spark'); this.softTex = spriteTex('soft');
    s.add(new THREE.HemisphereLight(0x3a4a80, 0x080808, 0.35));
    const rim = this.rim = new THREE.DirectionalLight(0xbfd0ff, 1.6); rim.position.set(0, 9, -20); s.add(rim);
    const fill = new THREE.DirectionalLight(0x8090c0, 0.25); fill.position.set(0, 6, 12); s.add(fill);
    this.buildVenue(); this.buildLED(); this.buildRig(); this.buildCrowd(); this.buildTrack(); this.buildHaze();
    this.sparks = new Particles(700, this.sparkTex, s);
    this.fire = new Particles(900, this.softTex, s);
    this.buildConfetti();
    this.padLight = new THREE.PointLight(0xffffff, 0, 5, 2); this.padLight.position.set(0, TRACK_Y + 0.8, STRIKE_Z); s.add(this.padLight);
    this.pyroLight = new THREE.PointLight(0xff7a20, 0, 40, 1.6); this.pyroLight.position.set(0, 4, -6); s.add(this.pyroLight);
    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(s, this.cam));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.5, 0.4, 0.88);
    this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
    this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false); this.composer.setSize(w, h);
    this.cam.aspect = w / h;
    this.cam.fov = w / h < 1.4 ? 62 : 52;   // keep the runway on screen in tall windows
    this.cam.updateProjectionMatrix();
    const sc = h * this.renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)));
    this.sparks.mat.uniforms.uScale.value = sc; this.fire.mat.uniforms.uScale.value = sc;
  }
  setColors(a, b) { this.c1.set(a); this.c2.set(b); }

  // ------------------------------------------------------------ venue
  buildVenue() {
    const s = this.scene;
    const metal = new THREE.MeshStandardMaterial({ color: 0x9aa0aa, metalness: 0.9, roughness: 0.35 });
    const black = new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.85 });
    const deck = new THREE.MeshStandardMaterial({ color: 0x0d0e11, roughness: 0.55, metalness: 0.3 });
    // arena floor
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; s.add(floor);
    // stage deck, skirt and front LED strip
    const st = new THREE.Mesh(new THREE.BoxGeometry(34, 1.4, 16), deck); st.position.set(0, 0.7, -14); s.add(st);
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(34.1, 1.3, 0.1), black); skirt.position.set(0, 0.65, -5.98); s.add(skirt);
    this.lip = new THREE.Mesh(new THREE.BoxGeometry(34, 0.06, 0.06), new THREE.MeshBasicMaterial({ color: 0xffffff })); this.lip.position.set(0, 1.4, -5.97); s.add(this.lip);
    // catwalk (the runway notes travel along)
    const cw = new THREE.Mesh(new THREE.BoxGeometry(TRACK_W + 0.5, 1.4, 11), deck); cw.position.set(0, 0.7, -0.6); s.add(cw);
    const cwEnd = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 1.4, 40), new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.9 })); cwEnd.position.set(0, 0.7, 4.4); s.add(cwEnd);
    // barricade along the catwalk
    for (const x of [-1, 1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.1, 10), metal); b.position.set(x * (TRACK_W / 2 + 1.1), 0.55, -0.6); s.add(b); }
    // drum riser + kit silhouette
    const riser = new THREE.Mesh(new THREE.BoxGeometry(6, 0.6, 4), deck); riser.position.set(0, 1.7, -15.5); s.add(riser);
    const shell = new THREE.MeshStandardMaterial({ color: 0x3a0d10, metalness: 0.4, roughness: 0.3 });
    const kick = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.5, 32), shell); kick.rotation.x = Math.PI / 2; kick.position.set(0, 2.55, -15); s.add(kick);
    const head = new THREE.Mesh(new THREE.CircleGeometry(0.5, 32), new THREE.MeshStandardMaterial({ color: 0xddd8cc, roughness: 0.6, emissive: 0x222222 })); head.position.set(0, 2.55, -14.74); s.add(head);
    for (const [x, y, r] of [[-0.55, 3.1, 0.22], [0.55, 3.1, 0.24], [1.1, 2.4, 0.3], [-1.1, 2.6, 0.26]]) { const tom = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.3, 24), shell); tom.position.set(x, y, -15.1); tom.rotation.x = 0.5; s.add(tom); }
    const brass = new THREE.MeshStandardMaterial({ color: 0xc89a3c, metalness: 1, roughness: 0.25 });
    for (const [x, y, r] of [[-1.6, 3.6, 0.5], [1.7, 3.8, 0.55], [-1.9, 2.9, 0.33]]) {
      const cy = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.015, 32), brass); cy.position.set(x, y, -15.2); cy.rotation.x = 0.3; s.add(cy);
      const sd = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, y - 2, 6), metal); sd.position.set(x, (y + 2) / 2, -15.2); s.add(sd);
    }
    // amp stacks and mic stand
    const grille = this.grilleTex();
    const ampM = [black, black, black, black, new THREE.MeshStandardMaterial({ map: grille, roughness: 0.9 }), black];
    for (const x of [-6.5, -5.2, 5.2, 6.5]) for (const y of [2.05, 3.35]) { const a = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.25, 0.8), ampM); a.position.set(x, y, -12.5); s.add(a); }
    const mic = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.6, 6), metal); mic.position.set(0, 2.2, -7.3); s.add(mic);
    const mh = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), metal); mh.position.set(0, 3.02, -7.25); s.add(mh);
    // PA: hanging line arrays + ground subs
    for (const x of [-15.5, 15.5]) {
      for (let i = 0; i < 8; i++) { const box = new THREE.Mesh(new THREE.BoxGeometry(2, 0.5, 1.2), ampM); box.position.set(x, 12.5 - i * 0.52, -6.5 + i * 0.04); box.rotation.x = -i * 0.035; s.add(box); }
      for (let i = 0; i < 3; i++) { const sub = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.1, 1.4), ampM); sub.position.set(x, 1.4 + 0.55 + i * 1.12, -8); s.add(sub); }
    }
    // side walls of the arena so the room has edges in the dark
    for (const x of [-30, 30]) { const w = new THREE.Mesh(new THREE.BoxGeometry(1, 20, 80), black); w.position.set(x, 10, -5); s.add(w); }
    // exit signs: tiny green glows far left/right
    for (const x of [-24, 24]) { const e = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.4), new THREE.MeshBasicMaterial({ color: 0x20ff60 })); e.position.set(x, 5, -2); e.rotation.y = x > 0 ? -1.2 : 1.2; s.add(e); }
  }
  grilleTex() {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#121214'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#060607';
    for (let y = 2; y < 128; y += 4) for (let x = (y / 4 % 2) * 2; x < 128; x += 4) g.fillRect(x, y, 2, 2);
    g.strokeStyle = '#2a2a2e'; g.lineWidth = 4; g.strokeRect(2, 2, 124, 124);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  buildLED() {
    const c = this.ledCanvas = document.createElement('canvas'); c.width = 1024; c.height = 400; this.led = c.getContext('2d');
    this.ledTex = new THREE.CanvasTexture(c); this.ledTex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(25, 9.8), new THREE.MeshBasicMaterial({ map: this.ledTex, toneMapped: false, color: new THREE.Color(1.15, 1.15, 1.15) }));
    m.position.set(0, 7.6, -21.3); this.scene.add(m);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(25.6, 10.4, 0.3), new THREE.MeshStandardMaterial({ color: 0x050505 })); frame.position.set(0, 7.6, -21.5); this.scene.add(frame);
    const gc = document.createElement('canvas'); gc.width = gc.height = 4; const gg = gc.getContext('2d');
    gg.fillStyle = 'rgba(0,0,0,0.55)'; gg.fillRect(0, 0, 4, 4); gg.clearRect(0, 0, 3, 3);
    this.ledGrid = this.led.createPattern(gc, 'repeat');
    this.spec = new Uint8Array(256);
  }
  drawLED(analyser) {
    const g = this.led, W = 1024, H = 400, b = this.beat, pulse = Math.pow(1 - (b % 1), 3);
    const c1 = '#' + this.c1.getHexString(), c2 = '#' + this.c2.getHexString();
    const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#05030c'); bg.addColorStop(1, '#020208');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // perspective grid floor + sun, scrolling with the beat
    g.save(); g.globalAlpha = 0.5 + this.energy * 0.4;
    const hz = H * 0.58;
    const sun = g.createLinearGradient(0, hz - 170, 0, hz); sun.addColorStop(0, c1); sun.addColorStop(1, c2);
    g.fillStyle = sun; g.beginPath(); g.arc(W / 2, hz, 150 + pulse * 10, Math.PI, 0); g.fill();
    g.fillStyle = '#020208'; for (let i = 0; i < 7; i++) g.fillRect(W / 2 - 170, hz - 12 - i * 18, 340, 3 + i * 0.6);
    g.strokeStyle = c2; g.lineWidth = 2; g.globalAlpha = 0.6;
    for (let i = -12; i <= 12; i++) { g.beginPath(); g.moveTo(W / 2 + i * 22, hz); g.lineTo(W / 2 + i * 160, H); g.stroke(); }
    for (let i = 0; i < 8; i++) { const y = hz + Math.pow(((i + (b % 1)) / 8), 2) * (H - hz); g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    g.restore();
    // spectrum from the actual music
    if (analyser) {
      analyser.getByteFrequencyData(this.spec);
      const n = 48; g.save(); g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < n; i++) {
        const v = this.spec[Math.floor(Math.pow(i / n, 1.6) * 180) + 2] / 255, h = v * v * 170;
        const x = i * (W / n);
        const gr = g.createLinearGradient(0, H - h, 0, H); gr.addColorStop(0, c1); gr.addColorStop(1, c2);
        g.fillStyle = gr; g.globalAlpha = 0.75; g.fillRect(x + 3, H - h, W / n - 6, h);
      }
      g.restore();
    }
    // title
    g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `${this.title.length > 14 ? 96 : 120}px "Bebas Neue", Impact, sans-serif`;
    g.shadowColor = c1; g.shadowBlur = 30 + pulse * 30; g.fillStyle = '#fff'; g.fillText(this.title, W / 2, 120);
    if (this.sub) { g.font = '44px "Bebas Neue", Impact, sans-serif'; g.shadowColor = c2; g.fillStyle = c2; g.fillText(this.sub, W / 2, 205); }
    g.restore();
    if (this.flash > 0) { g.fillStyle = `rgba(255,255,255,${this.flash * 0.5})`; g.fillRect(0, 0, W, H); }
    g.fillStyle = this.ledGrid; g.fillRect(0, 0, W, H);
    this.ledTex.needsUpdate = true;
  }
  buildRig() {
    const s = this.scene, metal = new THREE.MeshStandardMaterial({ color: 0x8d939c, metalness: 0.9, roughness: 0.4 });
    // box truss: four chords + cross bracing
    const truss = (len, y, z) => {
      const grp = new THREE.Group();
      for (const [dy, dz] of [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 6), metal); c.rotation.z = Math.PI / 2; c.position.set(0, dy, dz); grp.add(c); }
      const br = new THREE.CylinderGeometry(0.015, 0.015, 0.71, 4);
      for (let x = -len / 2; x < len / 2; x += 0.5) for (const [dz, rx] of [[0, 0], [0.5, 0]]) { const m = new THREE.Mesh(br, metal); m.position.set(x + 0.25, 0.25, dz); m.rotation.z = (Math.round(x * 2) % 2 ? 1 : -1) * Math.PI / 4; grp.add(m); }
      grp.position.set(0, y, z); s.add(grp); return grp;
    };
    truss(32, 12.2, -8); truss(32, 13, -17);
    for (const x of [-16, 16]) for (const z of [-8, -17]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 13, 0.5), metal); p.position.set(x, 6.5, z + 0.25); s.add(p); }
    // moving heads with volumetric beams
    const beamGeo = new THREE.ConeGeometry(1.7, 24, 40, 1, true); beamGeo.translate(0, -12, 0);
    this.beamMat = (col) => new THREE.ShaderMaterial({
      uniforms: { uColor: { value: col }, uI: { value: 1 } },
      vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying float vY;
        void main(){ vUv=uv; vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); vV=normalize(-mv.xyz); vY=position.y; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uColor; uniform float uI; varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying float vY;
        void main(){ float along=clamp(1.0+vY/24.0,0.,1.); float edge=pow(abs(dot(vN,vV)),2.2); float a=uI*pow(along,1.4)*edge*0.6; gl_FragColor=vec4(uColor*a,a); }`,
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, side: THREE.DoubleSide,
    });
    const headGeo = new THREE.CylinderGeometry(0.22, 0.28, 0.5, 16), yoke = new THREE.BoxGeometry(0.6, 0.12, 0.3), dark = new THREE.MeshStandardMaterial({ color: 0x111114, metalness: 0.6, roughness: 0.4 });
    this.movers = [];
    const spots = 4;
    for (let i = 0; i < 12; i++) {
      const front = i < 6, x = ((i % 6) - 2.5) * 5, z = front ? -7.7 : -16.7, y = front ? 11.9 : 12.7;
      const base = new THREE.Group(); base.position.set(x, y, z); s.add(base);
      base.add(new THREE.Mesh(yoke, dark));
      const pan = new THREE.Group(); base.add(pan); const tilt = new THREE.Group(); pan.add(tilt);
      const h = new THREE.Mesh(headGeo, dark); h.position.y = -0.3; tilt.add(h);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })); lens.rotation.x = Math.PI / 2; lens.position.y = -0.56; tilt.add(lens);
      const col = new THREE.Color(1, 1, 1);
      const beam = new THREE.Mesh(beamGeo, this.beamMat(col)); beam.position.y = -0.56; tilt.add(beam);
      let light = null;
      if (i % 3 === 0 && this.movers.filter(m => m.light).length < spots) {
        light = new THREE.SpotLight(0xffffff, 0, 45, 0.13, 0.6, 1.2); light.position.set(0, -0.6, 0); tilt.add(light);
        const tg = new THREE.Object3D(); tg.position.set(0, -10, 0); tilt.add(tg); light.target = tg;
      }
      this.movers.push({ pan, tilt, beam, lens, col, light, front, i, phase: i * 0.7 });
    }
    // warm wash on the stage from front truss pars
    this.wash = [];
    for (const x of [-8, 0, 8]) { const l = new THREE.SpotLight(0xffd0a0, 18, 40, 0.5, 0.8, 1.4); l.position.set(x, 12, -7); l.target.position.set(x * 0.6, 1.4, -11); this.scene.add(l, l.target); this.wash.push(l); }
  }
  buildCrowd() {
    const body = new THREE.CapsuleGeometry(0.21, 0.72, 3, 8); body.translate(0, 1.0, 0); body.scale(1, 1, 0.7);
    const head = new THREE.SphereGeometry(0.115, 10, 8); head.translate(0, 1.62, 0);
    const shoulders = new THREE.CapsuleGeometry(0.1, 0.36, 2, 6); shoulders.rotateZ(Math.PI / 2); shoulders.translate(0, 1.38, 0);
    const person = mergeGeometries([body, head, shoulders]);
    const armL = new THREE.CapsuleGeometry(0.05, 0.55, 2, 6), armR = armL.clone();
    armL.translate(0, 0.32, 0); armL.rotateZ(0.32); armL.translate(-0.24, 1.42, 0);
    armR.translate(0, 0.32, 0); armR.rotateZ(-0.32); armR.translate(0.24, 1.42, 0);
    const arms = mergeGeometries([armL, armR]);
    const mat = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.75, metalness: 0.05 });
    this.people = [];
    for (let z = -4.6; z < 8.6; z += 0.52) for (let x = -17; x < 17; x += 0.5) {
      const ax = Math.abs(x);
      if (ax < TRACK_W / 2 + 1.35 && z < 2.3) continue;           // catwalk + barricade gap
      if (Math.hypot(x, z - 4.4) < 2.9) continue;                    // round end of the catwalk
      if (z > 6.4 && ax < 3.2) continue;                             // keep the camera's view clear
      if (Math.random() < 0.12) continue;
      this.people.push({ x: x + rnd(-0.16, 0.16), z: z + rnd(-0.15, 0.15), s: rnd(0.88, 1.1), ph: Math.random() * 6.28, up: Math.random(), ry: rnd(-0.5, 0.5) + Math.PI, jump: rnd(0.6, 1.3) });
    }
    const n = this.people.length;
    this.crowd = new THREE.InstancedMesh(person, mat, n); this.arms = new THREE.InstancedMesh(arms, mat, n);
    this.crowd.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.arms.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.crowd, this.arms);
    // phone screens held up in the crowd
    const phoneGeo = new THREE.PlaneGeometry(0.07, 0.13);
    this.phones = new THREE.InstancedMesh(phoneGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 0.85, 1), toneMapped: false }), 30);
    this.phoneOwners = []; for (let i = 0; i < 30; i++) this.phoneOwners.push(Math.floor(Math.random() * n));
    this.scene.add(this.phones);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3();
  }
  updateCrowd() {
    const m = this._m, q = this._q, e = this._e, v = this._v, sc = this._s, ph = this.beat * Math.PI * 2;
    const hype = this.hype, en = this.energy, amp = 0.05 + 0.22 * en * (0.3 + hype);
    const armsT = hype * en;
    let pi = 0;
    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i];
      const bounce = Math.max(0, Math.sin(ph + p.ph * 0.25)) * amp * p.jump;
      e.set(0, p.ry + Math.sin(this.t * 0.7 + p.ph) * 0.15, Math.sin(ph * 0.5 + p.ph) * 0.04 * en);
      q.setFromEuler(e); v.set(p.x, bounce, p.z); sc.set(p.s, p.s, p.s);
      m.compose(v, q, sc); this.crowd.setMatrixAt(i, m);
      const up = p.up < armsT * 0.85 ? 1 : 0;
      if (up) { sc.set(p.s, p.s * (0.9 + Math.sin(ph + p.ph) * 0.12), p.s); e.z += Math.sin(this.t * 3 + p.ph) * 0.15; q.setFromEuler(e); }
      else sc.set(0.0001, 0.0001, 0.0001);
      m.compose(v, q, sc); this.arms.setMatrixAt(i, m);
    }
    const showPhones = this.energy < 0.5 ? 1 : 0.35;
    for (let k = 0; k < this.phoneOwners.length; k++) {
      const p = this.people[this.phoneOwners[k]]; if (!p) continue;
      const on = k / this.phoneOwners.length < showPhones;
      const bounce = Math.max(0, Math.sin(ph + p.ph * 0.25)) * amp * p.jump;
      v.set(p.x + 0.25, 2.05 + bounce, p.z - 0.05); e.set(0, 0, Math.sin(this.t + k) * 0.2); q.setFromEuler(e);
      sc.setScalar(on ? 1 : 0.0001); m.compose(v, q, sc); this.phones.setMatrixAt(k, m);
    }
    this.crowd.instanceMatrix.needsUpdate = true; this.arms.instanceMatrix.needsUpdate = true; this.phones.instanceMatrix.needsUpdate = true;
  }
  buildTrack() {
    const len = 4.6 - FAR_Z, geo = new THREE.PlaneGeometry(TRACK_W, len, 1, 1); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, (4.6 + FAR_Z) / 2);
    this.trackU = { uNow: { value: 0 }, uLead: { value: 1.7 }, uBeat: { value: 0.5 }, uC1: { value: this.c1 }, uC2: { value: this.c2 }, uPress: { value: 0 }, uHype: { value: 0.5 }, uOn: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.trackU, uStrike: { value: STRIKE_Z }, uFar: { value: FAR_Z }, uW: { value: TRACK_W } },
      vertexShader: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform float uNow,uLead,uBeat,uStrike,uFar,uW,uPress,uHype,uOn; uniform vec3 uC1,uC2; varying vec3 vW;
        void main(){
          float D=uStrike-uFar; float z=vW.z; float ax=abs(vW.x)/(uW*0.5);
          float tz=uNow+(uStrike-z)/D*uLead; float bt=tz/uBeat;
          float f=fract(bt); float dz=min(f,1.-f)*uBeat/uLead*D;
          float bar=step(0.5, 1.0-abs(mod(floor(bt+0.5),4.0)));
          float line=(1.-smoothstep(0.0,0.035+bar*0.03,dz))*(0.35+bar*0.65)*uOn*step(z,uStrike);
          float edge=smoothstep(0.86,0.97,ax)*(1.-smoothstep(0.97,1.0,ax));
          float fade=smoothstep(uFar,uFar+5.,z);
          vec3 base=vec3(0.006,0.007,0.016)+vec3(0.02,0.022,0.05)*(1.-ax);
          vec3 col=base + mix(uC2,uC1,clamp((z-uFar)/D,0.,1.))*edge*(0.8+uHype*1.4) + vec3(0.45,0.5,0.65)*line;
          col+= uC1*0.10*(1.-ax)*uPress;
          float past=z>uStrike?0.45:1.;
          gl_FragColor=vec4(col*fade*past, 0.97*fade);
        }`,
      transparent: true, depthWrite: false,
    });
    const tr = new THREE.Mesh(geo, mat); tr.position.y = TRACK_Y; tr.renderOrder = 1; this.scene.add(tr);
    // strike pad
    this.pad = new THREE.Group(); this.pad.position.set(0, TRACK_Y + 0.02, STRIKE_Z); this.scene.add(this.pad);
    this.padRingMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.4, 1.6), toneMapped: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.045, 12, 64), this.padRingMat); ring.rotation.x = -Math.PI / 2; this.pad.add(ring);
    this.padGlowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.6, 48), this.padGlowMat); glow.rotation.x = -Math.PI / 2; glow.position.y = 0.01; this.pad.add(glow);
    const line = new THREE.Mesh(new THREE.BoxGeometry(TRACK_W, 0.02, 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 1.2, 1.3), toneMapped: false })); line.position.y = 0; this.pad.add(line);
    this.padRing = ring;
    // shockwave ring on hits
    this.waveMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.wave = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 64), this.waveMat); this.wave.rotation.x = -Math.PI / 2; this.wave.position.set(0, TRACK_Y + 0.05, STRIKE_Z); this.scene.add(this.wave); this.waveT = 1;
    // note pool
    this.noteGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.14, 40);
    this.capGeo = new THREE.TorusGeometry(0.33, 0.045, 10, 40); this.capGeo.rotateX(Math.PI / 2);
    this.tailGeo = new THREE.BoxGeometry(0.3, 0.05, 1); this.tailGeo.translate(0, 0, -0.5);
    this.noteMats = {}; this.tailMats = {}; this.capMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 1.25, 1.25), toneMapped: false });
    for (const k of Object.keys(NOTE_COLORS)) {
      const c = NOTE_COLORS[k];
      this.noteMats[k] = new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(0.85), toneMapped: false });
      this.tailMats[k] = new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(1.3), transparent: true, opacity: 0.85, toneMapped: false, depthWrite: false });
    }
    this.pool = [];
  }
  noteObj(i) {
    if (!this.pool[i]) {
      const g = new THREE.Group(), gem = new THREE.Mesh(this.noteGeo, this.noteMats[4]), cap = new THREE.Mesh(this.capGeo, this.capMat), tail = new THREE.Mesh(this.tailGeo, this.tailMats[4]);
      cap.position.y = 0.08; g.add(gem, cap); tail.position.y = TRACK_Y + 0.03; this.scene.add(g, tail); this.pool[i] = { g, gem, cap, tail };
    }
    return this.pool[i];
  }
  // list: [{z, zEnd, key, held, alpha}]
  drawNotes(list) {
    let i = 0;
    for (const n of list) {
      const o = this.noteObj(i++);
      o.g.visible = !n.held || n.headVisible; o.g.position.set(0, TRACK_Y + 0.08, n.z);
      const fade = THREE.MathUtils.clamp((n.z - FAR_Z) / 4, 0, 1); o.g.scale.setScalar(0.35 + 0.65 * fade);
      o.gem.material = this.noteMats[n.key];
      if (n.zEnd != null) {
        o.tail.visible = true; o.tail.material = this.tailMats[n.key];
        o.tail.position.z = n.z; o.tail.scale.set(n.held ? 1.5 : 1, 1, Math.max(0.01, n.z - Math.max(n.zEnd, FAR_Z)));
      } else o.tail.visible = false;
    }
    for (; i < this.pool.length; i++) { this.pool[i].g.visible = false; this.pool[i].tail.visible = false; }
  }
  buildHaze() {
    const tex = smokeTex(); this.haze = [];
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(14, 8), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, color: 0x6070a0 }));
      m.position.set(rnd(-14, 14), rnd(3, 10), rnd(-19, -7)); m.userData.v = rnd(-0.3, 0.3); this.scene.add(m); this.haze.push(m);
    }
  }
  buildConfetti() {
    const n = 600, geo = new THREE.PlaneGeometry(0.09, 0.13);
    this.conf = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.4, metalness: 0.5, emissive: 0x222222 }), n);
    this.confP = []; const cols = ['#ff3b6b', '#ffd23d', '#3dff78', '#1fb4ff', '#ffffff', '#c13dff'];
    for (let i = 0; i < n; i++) { this.conf.setColorAt(i, new THREE.Color(cols[i % cols.length])); this.confP.push({ x: 0, y: -10, z: 0, vy: 0, r: Math.random() * 6, sp: rnd(2, 6), ph: Math.random() * 6 }); }
    this.conf.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.scene.add(this.conf); this.confOn = false;
  }
  confetti() {
    this.confOn = true;
    for (const p of this.confP) { p.x = rnd(-16, 16); p.y = rnd(12, 22); p.z = rnd(-6, 8); p.vy = rnd(1.2, 2.2); }
  }
  updateConfetti(dt) {
    if (!this.confOn) { this.conf.visible = false; return; }
    this.conf.visible = true; const m = this._m, q = this._q, e = this._e, v = this._v, s = this._s.set(1, 1, 1);
    let alive = 0;
    this.confP.forEach((p, i) => {
      p.y -= p.vy * dt; p.x += Math.sin(this.t * 1.5 + p.ph) * dt * 0.6; p.r += p.sp * dt; if (p.y > 0) alive++;
      e.set(p.r, p.r * 0.7, p.ph); q.setFromEuler(e); v.set(p.x, Math.max(p.y, 0.02), p.z); m.compose(v, q, s); this.conf.setMatrixAt(i, m);
    });
    this.conf.instanceMatrix.needsUpdate = true; if (!alive) this.confOn = false;
  }

  // ------------------------------------------------------------ effects
  hitFX(judge, color) {
    const c = color || new THREE.Color(1, 1, 1), n = judge === 'perfect' ? 34 : judge === 'great' ? 22 : 12;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = rnd(2, judge === 'perfect' ? 7 : 4.5);
      const cc = Math.random() < 0.4 ? new THREE.Color(1, 1, 1) : c;
      this.sparks.spawn(Math.cos(a) * 0.4, TRACK_Y + 0.1, STRIKE_Z + Math.sin(a) * 0.4, Math.cos(a) * sp, rnd(2, 6), Math.sin(a) * sp * 0.6, cc, rnd(0.05, 0.12), rnd(0.25, 0.6), 0);
    }
    this.padLight.color.copy(c); this.padLight.intensity = judge === 'perfect' ? 4 : 3; this.waveT = 0; this.waveMat.color.copy(c);
    this.padGlowMat.color.copy(c);
  }
  holdFX(color) { if (Math.random() < 0.5) for (let i = 0; i < 1; i++) this.sparks.spawn(rnd(-0.2, 0.2), TRACK_Y + 0.1, STRIKE_Z, rnd(-1.5, 1.5), rnd(1.5, 4), rnd(-0.5, 1), Math.random() < 0.5 ? color : new THREE.Color(1, 1, 1), rnd(0.04, 0.08), rnd(0.2, 0.4), 0); this.padLight.color.copy(color); this.padLight.intensity = Math.max(this.padLight.intensity, 2); }
  missFX() { this.shake = 0.25; this.padLight.color.set(0xff2020); this.padLight.intensity = 4; }
  pyro(big = false) {
    this.pyroT = 1.3; this.pyroBig = big;
  }
  updatePyro(dt) {
    if (!(this.pyroT > 0)) { this.pyroLight.intensity *= Math.pow(0.02, dt); return; }
    this.pyroT -= dt;
    const xs = this.pyroBig ? [-13, -9, -4.5, 4.5, 9, 13] : [-9, 9];
    for (const x of xs) for (let i = 0; i < 6; i++) this.fire.spawn(x + rnd(-0.25, 0.25), 1.5, -6.6 + rnd(-0.2, 0.2), rnd(-0.6, 0.6), rnd(9, 14), rnd(-0.4, 0.4), new THREE.Color(1.6, 1.25, 0.7), rnd(0.5, 0.9), rnd(0.45, 0.8), 1);
    this.pyroLight.intensity = 60 + Math.random() * 30;
  }

  // ------------------------------------------------------------ frame
  update(dt, st) {
    this.t += dt;
    this.beat = st.beat; this.energy += ((st.energy ?? 0.4) - this.energy) * Math.min(1, dt * 2); this.hype = st.hype ?? this.hype;
    const pulse = Math.pow(1 - ((this.beat % 1) + 1) % 1, 2), barPulse = Math.pow(1 - (((this.beat / 4) % 1) + 1) % 1, 3);
    this.flash = Math.max(0, this.flash - dt * 3);
    // track uniforms
    const U = this.trackU; U.uNow.value = st.now ?? 0; U.uLead.value = st.lead ?? 1.7; U.uBeat.value = st.beatLen ?? 0.5; U.uHype.value = this.hype; U.uOn.value = st.track ? 1 : 0;
    this.press += ((st.pressed ? 1 : 0) - this.press) * Math.min(1, dt * 25); U.uPress.value = this.press;
    this.padGlowMat.opacity = this.press * 0.35 + Math.max(0, this.padLight.intensity / 30);
    this.padRing.scale.setScalar(1 + this.press * 0.08);
    this.padLight.intensity *= Math.pow(0.004, dt);
    this.waveT = Math.min(1, this.waveT + dt * 3); this.wave.scale.setScalar(1 + this.waveT * 1.6); this.waveMat.opacity = (1 - this.waveT) * 0.9;
    // lights
    const en = this.energy, col = [this.c1, this.c2];
    for (const mv of this.movers) {
      const k = mv.i, swing = 0.25 + en * 0.45, sp = 0.25 + en * 0.6;
      const style = Math.floor(this.beat / 16) % 3;
      let pan, tilt;
      if (style === 0) { pan = Math.sin(this.t * sp + mv.phase) * swing; tilt = (mv.front ? 0.45 : 0.25) + Math.sin(this.t * sp * 1.3 + mv.phase) * 0.25; }
      else if (style === 1) { pan = Math.sin(this.t * sp * 1.5) * swing * (k % 2 ? 1 : -1); tilt = 0.35 + Math.cos(this.t * sp) * 0.3; }
      else { pan = (k % 6 - 2.5) * 0.12 * Math.sin(this.t * 0.6); tilt = 0.3 + Math.sin(this.t * 2 * sp + k) * 0.2 * en; }
      mv.pan.rotation.y = pan * 2; mv.tilt.rotation.x = -tilt; mv.tilt.rotation.z = Math.sin(this.t * sp * 0.9 + mv.phase) * swing * 0.6;
      const c = col[Math.abs(k + Math.floor(this.beat / 8)) % 2];
      mv.col.copy(c).lerp(new THREE.Color(1, 1, 1), 0.15 + pulse * 0.25 * en);
      const on = en < 0.5 ? (k % 2 === 0 ? 0.7 : 0.15) : 1;
      const I = on * (0.35 + en * 0.55 + pulse * 0.45 * en) * (0.5 + this.hype * 0.6) + this.flash;
      mv.beam.material.uniforms.uI.value = I; mv.lens.material.color.copy(mv.col).multiplyScalar(1 + I * 2);
      if (mv.light) { mv.light.color.copy(mv.col); mv.light.intensity = I * 70; }
    }
    for (const w of this.wash) w.intensity = 5 + en * 6 + barPulse * 4 * en;
    this.rim.color.copy(this.c2).lerp(new THREE.Color(1, 1, 1), 0.5); this.rim.intensity = 1 + en * 1.6 + pulse * en;
    this.lip.material.color.copy(this.c1).multiplyScalar(1.5 + pulse * 2);
    for (const h of this.haze) { h.position.x += h.userData.v * dt; if (h.position.x > 16) h.position.x = -16; if (h.position.x < -16) h.position.x = 16; h.lookAt(this.cam.position); h.material.color.copy(this.c2).lerp(this.c1, 0.5).multiplyScalar(0.25 + en * 0.25); }
    this.updateCrowd(); this.updateConfetti(dt); this.updatePyro(dt);
    this.sparks.update(dt); this.fire.update(dt);
    if (!(this.ledSkip = !this.ledSkip) || dt > 0.03) this.drawLED(st.analyser);
    // camera: slow drift, a nod on each downbeat, shake on misses
    this.shake *= Math.pow(0.02, dt);
    const cp = this.camBase, sway = st.menu ? 1.6 : 0.25;
    this.cam.position.set(cp.x + Math.sin(this.t * 0.21) * sway + (Math.random() - 0.5) * this.shake, cp.y + Math.sin(this.t * 0.17) * 0.12 * sway - barPulse * 0.04 * en + (Math.random() - 0.5) * this.shake, cp.z + (st.menu ? Math.sin(this.t * 0.13) * 1.2 : 0));
    this.cam.lookAt(this.camLook);
    this.bloom.strength = 0.42 + en * 0.18 + this.flash * 0.4;
    this.composer.render();
  }
}
