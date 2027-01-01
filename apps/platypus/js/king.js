// The Court of the Platypus King, and the Underwater Sacrifice.
// Bite the wrong animal -> fade -> the King rises on his hind legs: "What did you eat?" -> you answer ->
// banished -> lowered into the dark trench -> a bull shark (yes, they really swim up Australian rivers).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Terrain, bedMaterial, rockMaterial, barkMaterial, fbm } from './world.js';
import { Platypus } from './platypus.js';
import { sweep, tube, fin } from './sweep.js';
import { patch, U } from './shaders.js';

const COURT_X = 300, TRENCH_X = -300;
const $ = id => document.getElementById(id);
const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const REACT = {
  cod: ['A MURRAY COD?!', 'The cod are the elders of this river! Older than my grandmother\'s grandmother!'],
  rainbow: ['A RAINBOWFISH?!', 'The rainbowfish are the jewels of my creek. They are under ROYAL protection!'],
  blackfish: ['A RIVER BLACKFISH?!', 'Blackfish mind their own business under the snags. As should YOU.'],
  eel: ['AN EEL?!', 'Eels swim to the Coral Sea to breed and back again. And you BIT one.'],
  turtle: ['A TURTLE?!', 'Old long-necks have lived in this pool since before you hatched!'],
  rakali: ['A RAKALI?!', 'The water-rats are our neighbours. NEIGHBOURS.'],
  frog: ['A FROG?!', 'Platypuses do not eat frogs. Platypuses NEVER eat frogs.'],
  platypus: ['A PLATYPUS?!', 'One of OUR OWN?! There are not so many of us left!'],
};

function bullShark() {
  const keys = [
    { z: -1.2, w: 0.012, h: 0.035 }, { z: -1.05, w: 0.035, h: 0.055 }, { z: -0.8, w: 0.085, h: 0.11 }, { z: -0.4, w: 0.18, h: 0.21 },
    { z: 0.05, w: 0.27, h: 0.29, belly: 0.9 }, { z: 0.45, w: 0.28, h: 0.26, y: -0.01, belly: 0.88 }, { z: 0.8, w: 0.22, h: 0.18, y: -0.02 },
    { z: 1.04, w: 0.15, h: 0.1, y: -0.03 }, { z: 1.17, w: 0.075, h: 0.05, y: -0.035 }, { z: 1.21, w: 0.012, h: 0.01, y: -0.04 },
  ];
  const parts = [sweep({ keys, seg: 80, rad: 36 })];
  const vfin = (outline, th, z, y, x = 0, rz = 0) => { const g = fin(outline, th); g.rotateY(-Math.PI / 2); g.rotateZ(rz); g.translate(x, y, z); return g; };
  parts.push(vfin([[0.22, 0], [0.08, 0.2], [-0.06, 0.36], [-0.14, 0.4], [-0.17, 0.3], [-0.2, 0.12], [-0.3, 0.02], [-0.3, -0.05], [0.24, -0.05]], 0.02, 0.06, 0.26));
  parts.push(vfin([[0.06, 0], [-0.02, 0.07], [-0.06, 0.08], [-0.08, 0.02], [-0.1, -0.02], [0.08, -0.02]], 0.01, -0.72, 0.075));
  parts.push(vfin([[0.06, 0], [-0.02, -0.07], [-0.06, -0.08], [-0.08, -0.02], [-0.1, 0.02], [0.08, 0.02]], 0.01, -0.68, -0.08));
  parts.push(vfin([[0.08, 0.02], [-0.06, 0.18], [-0.3, 0.5], [-0.4, 0.54], [-0.32, 0.3], [-0.26, 0.08], [-0.28, -0.06], [-0.2, -0.27], [-0.12, -0.3], [-0.05, -0.12], [0.08, -0.03]], 0.014, -1.12, 0.0));
  for (const s of [-1, 1]) {
    const g = fin([[0, 0.12], [0.02, -0.12], [0.36, -0.34], [0.44, -0.33], [0.36, -0.12], [0.1, 0.1]], 0.018);
    g.rotateX(Math.PI / 2); if (s < 0) g.scale(-1, 1, 1);
    g.rotateZ(s * -0.35); g.translate(s * 0.2, -0.13, 0.42);
    parts.push(g);
    const pv = fin([[0, 0.05], [0, -0.05], [0.1, -0.1], [0.12, -0.08], [0.06, 0.02]], 0.01); pv.rotateX(Math.PI / 2); if (s < 0) pv.scale(-1, 1, 1); pv.rotateZ(s * -0.5); pv.translate(s * 0.08, -0.14, -0.55);
    parts.push(pv);
  }
  const clean = parts.map(g => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g; });
  const geo = mergeGeometries(clean); geo.computeBoundingSphere();
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.5, side: THREE.DoubleSide });
  const u = { uSw: { value: 0 }, uAmp: { value: 0.1 } };
  patch(mat, {
    key: 'shark',
    vertexPars: 'uniform float uSw, uAmp;',
    vertex: `{ float k = clamp((1.0 - position.z) / 2.3, 0., 1.); transformed.x += sin(position.z * 2.6 - uSw) * uAmp * k * k; }`,
    color: /* glsl */`
      float top = smoothstep(-.28, .05, vONrm.y + (vOPos.y - .0) * 1.5);
      vec3 c = mix(pow(vec3(.86,.85,.82), vec3(2.2)), pow(vec3(.38,.41,.43), vec3(2.2)), top);
      c *= .9 + .18 * vnoise(vOPos * 30.);
      // five gill slits
      float gz = vOPos.z - .6; float gill = step(abs(vONrm.x), 1.) * smoothstep(.55, .75, abs(vONrm.x)) * step(-.1, gz) * step(gz, .2) * smoothstep(.006, .0, abs(fract(gz * 25.) - .5) / 25.) * step(abs(vOPos.y), .11);
      c *= 1. - gill * .7;
      // darker fin tips
      c *= 1. - smoothstep(.3, .5, vOPos.y) * .35;
      diffuseColor.rgb = c;`,
  });
  const ob = mat.onBeforeCompile; mat.onBeforeCompile = (sh) => { ob(sh); Object.assign(sh.uniforms, u); };
  const g = new THREE.Group();
  const body = new THREE.Mesh(geo, mat); body.castShadow = true; g.add(body);
  // eyes, mouth, teeth
  const eyeM = new THREE.MeshPhysicalMaterial({ color: 0x07090a, roughness: 0.05, clearcoat: 1 });
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.018, 14, 10), eyeM); e.position.set(s * 0.125, 0.025, 0.98); g.add(e); }
  const maw = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x140707 }));
  maw.scale.set(1.15, 0.55, 0.9); maw.position.set(0, -0.08, 0.98); maw.visible = false; g.add(maw);
  const toothM = new THREE.MeshStandardMaterial({ color: 0xe8e4d6, roughness: 0.3 });
  const tooth = new THREE.ConeGeometry(0.008, 0.028, 5);
  const upperT = new THREE.Group(); upperT.position.set(0, -0.085, 0.98); g.add(upperT);
  const jaw = new THREE.Group(); jaw.position.set(0, -0.1, 0.86); g.add(jaw);
  const jawMesh = new THREE.Mesh(new THREE.SphereGeometry(0.15, 22, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat); jawMesh.scale.set(1.05, 0.35, 1.1); jawMesh.position.z = 0.1; jaw.add(jawMesh);
  for (let i = 0; i < 15; i++) {
    const a = (i / 14 - 0.5) * 2.3;
    const t1 = new THREE.Mesh(tooth, toothM); t1.position.set(Math.sin(a) * 0.12, 0, Math.cos(a) * 0.1); t1.rotation.x = Math.PI; upperT.add(t1);
    const t2 = new THREE.Mesh(tooth, toothM); t2.position.set(Math.sin(a) * 0.115, 0.012, 0.1 + Math.cos(a) * 0.09); jaw.add(t2);
  }
  g.userData = { u, jaw, maw, upperT };
  return g;
}

function courtH(x, z) {
  const r = Math.hypot(x, z * 1.2);
  const n = (fbm(x * 0.3 + 40, z * 0.3) - 0.5) * 0.35;
  const bowl = -4.4 + 0.9 * Math.pow(r / 10, 2) + n;
  const wall = -4.4 + 0.9 + (r - 10) * 2.2 + n;
  const throne = 0.5 * Math.exp(-((x) ** 2 + (z + 4.2) ** 2) / 3); // raised platform
  return Math.min(-1.4 + n, r < 10 ? bowl + throne : Math.max(bowl, wall));
}
function trenchH(x, z) {
  const n = (fbm(x * 0.4 - 30, z * 0.4) - 0.5) * 0.6;
  const w = Math.abs(z + Math.sin(x * 0.15) * 0.8);
  const floor = -9.5 + n;
  const wall = -9.5 + Math.max(0, w - 3.2) * 2.6 + n * 2.5;
  const altar = 0.9 * Math.exp(-(x * x + (z - 0.3) ** 2) / 1.2);
  return Math.min(-2.2 + n, Math.max(floor, wall) + altar);
}

export class Ceremony {
  constructor(o) {
    Object.assign(this, o); // scene, camera, audio, setCreekVisible(bool), onEnd(target)
    this.active = false; this.built = false;
  }
  build() {
    if (this.built) return; this.built = true;
    const S = this.scene;
    // ---- court ----
    this.court = new THREE.Group(); S.add(this.court); this.court.visible = false;
    this.courtT = new Terrain(courtH, -16, 16, -16, 16, 0.25, COURT_X);
    const cb = new THREE.Mesh(this.courtT.geo, bedMaterial('courtBed')); cb.receiveShadow = true; this.court.add(cb);
    const rockM = rockMaterial(), barkM = barkMaterial();
    const rg = new THREE.IcosahedronGeometry(1, 4); { const p = rg.attributes.position; for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i); const d = 1 + (Math.sin(v.x * 4) * Math.sin(v.y * 3.3) * Math.sin(v.z * 4.6)) * 0.12; v.multiplyScalar(d); v.y *= 0.6; p.setXYZ(i, v.x, v.y, v.z); } rg.computeVertexNormals(); }
    // the throne stone, an aisle of river stones, and a great sunken red gum behind
    const throne = new THREE.Mesh(rg, rockM); throne.scale.set(0.75, 0.42, 0.6); throne.position.set(COURT_X, this.courtT.height(COURT_X, -4.2) + 0.12, -4.2); throne.castShadow = throne.receiveShadow = true; this.court.add(throne);
    this.throneTop = throne.position.y + 0.42 * 0.6 * 0.95;
    for (let i = 0; i < 14; i++) {
      const side = i % 2 ? 1 : -1, k = Math.floor(i / 2);
      const x = COURT_X + side * (0.55 + Math.random() * 0.08), z = -3.3 + k * 0.55;
      const st = new THREE.Mesh(rg, rockM); const s = 0.13 + Math.random() * 0.06; st.scale.set(s, s, s); st.position.set(x, this.courtT.height(x, z) + s * 0.3, z); st.castShadow = true; this.court.add(st);
    }
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 12, 32, 20), barkM); trunk.rotation.z = Math.PI / 2; trunk.rotation.y = 0.15; trunk.position.set(COURT_X, this.courtT.height(COURT_X, -6.5) + 0.45, -6.5); trunk.castShadow = trunk.receiveShadow = true; this.court.add(trunk);
    const log2 = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 9, 28, 14), barkM); log2.rotation.set(0.1, 0.4, Math.PI / 2 - 0.25); log2.position.set(COURT_X - 2.5, this.courtT.height(COURT_X - 2.5, -7.5) + 0.9, -7.5); log2.castShadow = true; this.court.add(log2);
    // the King and his court
    this.king = new Platypus({ king: true, scale: 1.45, shells: 6, male: true });
    this.king.group.position.set(COURT_X, this.throneTop + 0.045, -4.2);
    this.court.add(this.king.group);
    this.courtiers = [];
    for (let i = 0; i < 10; i++) {
      const p = new Platypus({ shells: 3, scale: 0.9 + Math.random() * 0.2, male: Math.random() < 0.5 });
      const side = i % 2 ? 1 : -1, k = Math.floor(i / 2);
      const x = COURT_X + side * (0.9 + (k % 2) * 0.45 + Math.random() * 0.15), z = -4.3 + k * 0.6;
      p.group.position.set(x, this.courtT.height(x, z) + 0.06, z);
      p.group.lookAt(COURT_X, p.group.position.y, z - 0.6);
      p.seed = Math.random() * 10;
      this.court.add(p.group); this.courtiers.push(p);
    }
    // ---- trench ----
    this.trench = new THREE.Group(); S.add(this.trench); this.trench.visible = false;
    this.trenchT = new Terrain(trenchH, -24, 24, -14, 14, 0.3, TRENCH_X);
    const tb = new THREE.Mesh(this.trenchT.geo, bedMaterial('trenchBed')); tb.receiveShadow = true; this.trench.add(tb);
    for (let i = 0; i < 40; i++) {
      const x = TRENCH_X + (Math.random() - 0.5) * 40, z = (Math.random() - 0.5) * 6;
      if (Math.abs(x - TRENCH_X) < 3.5) continue;   // keep the altar clear for the camera
      const s = 0.3 + Math.random() * 0.8; const st = new THREE.Mesh(rg, rockM); st.scale.set(s, s * 0.8, s); st.position.set(x, this.trenchT.height(x, z) + s * 0.1, z); this.trench.add(st);
    }
    this.altarY = this.trenchT.height(TRENCH_X, 0.3);
    const shaftG = new THREE.CylinderGeometry(0.5, 1.4, 9, 24, 1, true); shaftG.translate(0, -4.5, 0);
    const shaftM = new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'uniform float uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float rim = pow(abs(dot(vN, vV)), 1.5); float fall = vUv.y * vUv.y; float flick = .8 + .2 * sin(uTime * 1.3 + vUv.x * 30.); float a = rim * fall * flick * .1; gl_FragColor = vec4(vec3(.75, .9, .85) * a, a); }' });
    const shaft = new THREE.Mesh(shaftG, shaftM); shaft.position.set(TRENCH_X, this.altarY + 8.4, 0.3); this.trench.add(shaft);
    this.shark = bullShark(); this.trench.add(this.shark);
    this.guards = [0, 1].map(() => { const p = new Platypus({ shells: 3, male: true }); this.trench.add(p.group); return p; });
  }

  start(target, player) {
    this.build(); this.reset();
    this.target = target; this.player = player; this.active = true; this.t = 0; this.phase = 'fadeOut'; this.answered = false;
    this.kingLines = [];
    $('fade').style.opacity = 1;
    this.audio.setMood('court');
    $('kingTxt').textContent = ''; $('kingSay').classList.remove('on'); $('youSay').classList.remove('on');
  }
  setPhase(p) { this.phase = p; this.t = 0; }
  say(text, cps = 22) { $('kingSay').classList.add('on'); this.typing = { el: $('kingTxt'), text, i: 0, acc: 0, cps, voice: 'king' }; $('kingTxt').textContent = ''; }
  caption(t) { const c = $('caption'); c.textContent = t || ''; c.style.opacity = t ? 1 : 0; }
  answer() {
    if (this.phase !== 'ask' || this.answered) return;
    this.answered = true; this.audio.click();
    const b = $('answer'); b.disabled = true;
    this.setPhase('answered');
  }
  key(e) {
    if (!this.active) return false;
    if (this.phase === 'ask' && (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyE')) { this.answer(); return true; }
    if (this.phase === 'shark' && (e.code === 'Enter') && this.t > 2) { this.t = Math.max(this.t, 15.5); this.caption(''); return true; }
    return true; // swallow game keys during the ceremony
  }
  enterCourt() {
    this.setCreekVisible(false); this.court.visible = true; this.trench.visible = false;
    const pm = this.player.model;
    this.saved = { parent: pm.group.parent };
    this.court.add(pm.group);
    pm.group.position.set(COURT_X, this.courtT.height(COURT_X, -2.95) + 0.06, -2.95);
    pm.group.rotation.set(0, Math.PI, 0); pm.group.quaternion.setFromEuler(new THREE.Euler(0, Math.PI, 0));
    this.sunTarget = new THREE.Vector3(COURT_X, -3, -2);
    $('court').classList.add('on'); $('fade').style.opacity = 0;
    this.audio.horn(); this.audio.murmur(4);
    this.caption('The Court of the Platypus King');
  }
  enterTrench() {
    this.court.visible = false; this.trench.visible = true;
    const pm = this.player.model; this.trench.add(pm.group);
    pm.group.position.set(TRENCH_X, -1.5, 0.3); pm.group.rotation.set(0, 0, 0); pm.group.quaternion.identity();
    this.sunTarget = new THREE.Vector3(TRENCH_X, -8, 0);
    U.uDark.value = 0.55;
    this.audio.setMood('trench'); this.audio.sharkTheme(true);
    this.shark.position.set(TRENCH_X + 7, this.altarY + 0.7, 0); this.shark.visible = true;
    this.shark.userData.maw.visible = false; this.shark.userData.jaw.rotation.x = 0; this.shark.userData.upperT.position.y = -0.085;
    $('court').classList.remove('on'); $('kingSay').classList.remove('on'); $('youSay').classList.remove('on');
    this.caption('The Underwater Sacrifice');
    $('fade').style.opacity = 0;
  }
  finish() {
    this.active = false; this.audio.sharkTheme(false);
    U.uDark.value = 0;
    this.caption('');
    this.court.visible = false; this.trench.visible = false;
    if (this.saved?.parent) this.saved.parent.add(this.player.model.group);
    this.setCreekVisible(true);
    this.onEnd(this.target);
  }

  update(dt, cam) {
    if (!this.active) return false;
    this.t += dt; const t = this.t;
    // typewriter
    if (this.typing) {
      const T = this.typing; T.acc += dt * T.cps;
      while (T.acc >= 1 && T.i < T.text.length) { T.acc -= 1; const ch = T.text[T.i++]; T.el.textContent += ch; if (T.voice === 'king') this.audio.kingVoice(ch); else this.audio.playerVoice(ch); }
      if (T.i >= T.text.length) this.typing = null;
    }
    const K = this.king, pm = this.player.model;
    switch (this.phase) {
      case 'fadeOut': if (t > 0.9) { this.enterCourt(); this.setPhase('court'); } break;
      case 'court': {
        if (t > 3.0 && !this.stood) { this.stood = true; this.audio.drum(0.8); }
        if (t > 4.2 && !this.asked) { this.asked = true; this.caption(''); this.say('What did you eat?', 14); }
        if (t > 6.6) {
          this.setPhase('ask');
          const b = $('answer'); b.disabled = false; b.textContent = `I ate ${this.target.article} ${this.target.name}.`;
          b.onclick = () => this.answer();
          $('youSay').classList.add('on'); setTimeout(() => b.focus(), 50);
        }
        break;
      }
      case 'ask': if (t > 8) this.answer(); break;
      case 'answered': {
        if (t < 0.05) { $('kingSay').classList.remove('on'); }
        if (t > 0.9 && !this.r1) { this.r1 = true; $('youSay').classList.remove('on'); const r = REACT[this.target.id] || ['WHAT?!', 'That is not food!']; this.say(r[0] + ' ' + r[1], 26); this.audio.murmur(3); }
        if (t > 5.8 && !this.r2) { this.r2 = true; this.say('For this, you are BANISHED… to the UNDERWATER SACRIFICE!', 24); }
        if (t > 8.2 && !this.r3) { this.r3 = true; this.audio.gavel(); this.audio.murmur(2); }
        if (t > 10.4) { $('fade').style.opacity = 1; }
        if (t > 11.4) { this.setPhase('shark'); this.enterTrench(); }
        break;
      }
      case 'shark': this.sharkScene(dt, cam); break;
    }
    if (this.phase === 'court' || this.phase === 'ask' || this.phase === 'answered') {
      // the King rises on his hind legs, the court shuffles
      const rise = this.phase === 'court' ? sstep(2.6, 4, t) : 1;
      const speak = this.typing && this.typing.voice === 'king' ? 1 : 0;
      K.animate(dt, { stroke: 0.08, rear: rise, speak, eyes: 1, look: Math.sin(this.t * 0.6) * 0.15 });
      for (const c of this.courtiers) c.animate(dt, { stroke: 0.1, rear: this.phase === 'answered' && this.t > 0.9 ? 0.35 : 0, look: Math.sin(this.t + c.seed) * 0.3, eyes: 1 });
      pm.animate(dt, { stroke: 0.15, eyes: 1, speak: this.phase === 'answered' && this.t < 0.9 ? 1 : 0, headDown: 0.12 });
      // camera: a few simple, readable shots
      const kp = K.group.position, pp = pm.group.position;
      const head = new THREE.Vector3(kp.x, kp.y + 0.12 + 0.36 * (this.phase === 'court' ? sstep(2.6, 4, t) : 1), kp.z + 0.05);
      let from, at;
      if (this.phase === 'court' && t < 2.6) {            // establishing: behind you, the King on his stone ahead
        const k = ease(Math.min(1, t / 2.6));
        from = new THREE.Vector3(COURT_X + 0.35 - k * 0.15, pp.y + 0.3 - k * 0.08, pp.z + 1.3 - k * 0.45); at = new THREE.Vector3(kp.x, kp.y + 0.15, kp.z);
      } else if (this.phase === 'court') {                // he rises: low, looking up at him
        const k = ease(sstep(2.6, 4.6, t));
        from = new THREE.Vector3(COURT_X + 0.42 - k * 0.12, kp.y + 0.05, kp.z + 1.0 - k * 0.15); at = head.clone().add(new THREE.Vector3(-0.15, 0, 0));
      } else if (this.phase === 'ask' || (this.phase === 'answered' && t < 0.9)) {   // over the King's shoulder: you
        from = new THREE.Vector3(kp.x + 0.3, kp.y + 0.5, kp.z - 0.35); at = new THREE.Vector3(pp.x, pp.y + 0.03, pp.z);
      } else {                                            // the verdict: close on the King
        const k = Math.min(1, (t - 0.9) / 9);
        from = new THREE.Vector3(COURT_X - 0.45 + k * 0.1, kp.y + 0.2, kp.z + 0.85 - k * 0.12); at = head.clone().add(new THREE.Vector3(-0.22, 0.02, 0));
      }
      cam.position.copy(from); cam.lookAt(at);
    }
    return true;
  }

  sharkScene(dt, cam) {
    const t = this.t, pm = this.player.model, S = this.shark, u = S.userData;
    const altar = new THREE.Vector3(TRENCH_X, this.altarY + 0.07, 0.3);
    // guards lower you onto the altar stone, then swim away
    const k = ease(Math.min(1, t / 4.5));
    pm.group.position.lerpVectors(new THREE.Vector3(TRENCH_X, this.altarY + 2.6, 0.3), altar, k);
    pm.animate(dt, { stroke: 0.6 * (1 - k) + 0.1, eyes: 1, brake: true });
    this.guards.forEach((g, i) => {
      const side = i ? 1 : -1;
      g.group.position.set(pm.group.position.x + side * 0.16, pm.group.position.y + 0.05 + (t > 4.5 ? (t - 4.5) * 1.2 : 0), pm.group.position.z + 0.05);
      g.group.rotation.set(t > 4.5 ? -1.2 : 0, 0, 0);
      g.animate(dt, { stroke: 0.7, eyes: 0 });
      g.group.visible = t < 8;
    });
    if (t > 3.5 && t < 3.6) this.caption('');
    const pp = pm.group.position;
    let urgency = 0;
    if (t < 15.5) {
      // the shark circles, closer every lap
      const r = THREE.MathUtils.lerp(7, 2.4, sstep(3, 15, t));
      const a = -t * 0.62 + 2.4;
      const prev = S.position.clone();
      S.position.set(TRENCH_X + Math.cos(a) * r, this.altarY + 0.7 + Math.sin(t * 0.5) * 0.25, 0.3 + Math.sin(a) * r * 0.6);
      const d = S.position.clone().sub(prev); if (d.lengthSq() > 1e-8) S.rotation.set(0, Math.atan2(d.x, d.z), 0.22);
      u.u.uSw.value += dt * 4.5; urgency = sstep(4, 15.5, t) * 0.7;
      if (t < 4.5) {          // looking up from the altar as you are brought down
        cam.position.set(TRENCH_X + 1.3, this.altarY + 0.35, 1.5); cam.lookAt(pp.x, pp.y, pp.z);
      } else {                // on the altar: the camera stays opposite the shark so you always see it, past you
        const away = pp.clone().sub(S.position).setY(0).normalize();
        const side = new THREE.Vector3(-away.z, 0, away.x);
        cam.position.copy(pp).addScaledVector(away, 0.75).addScaledVector(side, 0.25).add(new THREE.Vector3(0, 0.22, 0));
        const look = pp.clone().lerp(S.position, 0.55); look.y = pp.y + 0.25;
        cam.lookAt(look);
      }
      this.lastAway = pp.clone().sub(S.position).setY(0).normalize();
    } else {
      // the charge, seen over your shoulder
      if (!this.chargeFrom) { this.chargeFrom = pp.clone().addScaledVector(this.lastAway, -7).setY(pp.y + 0.5); this.chargeT = 0; this.audio.drum(1.4); }
      this.chargeT += dt;
      const ct = this.chargeT, k2 = Math.min(1, ct / 1.8);
      const toP = pp.clone().sub(this.chargeFrom).setY(0).normalize();
      const end = pp.clone().addScaledVector(toP, -0.95).add(new THREE.Vector3(0, 0.1, 0));   // the jaws, not the middle, reach you
      S.position.lerpVectors(this.chargeFrom, end, ease(k2));
      S.rotation.set(-0.06, Math.atan2(end.x - this.chargeFrom.x, end.z - this.chargeFrom.z), Math.sin(ct * 3) * 0.08);
      u.u.uSw.value += dt * 9;
      const open = sstep(0.7, 1.4, ct);
      u.jaw.rotation.x = open * 0.7; u.maw.visible = open > 0.05; u.upperT.position.y = -0.085 + open * 0.02;
      const side = new THREE.Vector3(-toP.z, 0, toP.x);
      cam.position.copy(pp).addScaledVector(side, 0.8).addScaledVector(toP, -0.25).add(new THREE.Vector3(0, 0.3, 0));
      const mouth = S.position.clone().addScaledVector(toP, 0.95);
      cam.lookAt(pp.clone().lerp(mouth, 0.6).add(new THREE.Vector3(0, 0.05, 0)));
      urgency = 1;
      if (ct > 1.55 && !this.chomped) { this.chomped = true; $('fade').style.transition = 'opacity .12s'; $('fade').style.opacity = 1; this.audio.chomp(); this.audio.sharkTheme(false); }
      if (ct > 3.2) { $('fade').style.transition = ''; this.finish(); }
    }
    // never inside the ground
    const gy = this.trenchT.height(cam.position.x, cam.position.z) + 0.15;
    if (cam.position.y < gy) cam.position.y = gy;
    this.audio.sharkTick(dt, urgency);
  }
  reset() { if (this.king) { this.king.rear = 0; this.courtiers.forEach(c => c.rear = 0); } this.stood = this.asked = this.r1 = this.r2 = this.r3 = this.chomped = false; this.chargeFrom = null; this.typing = null; }
}
export { COURT_X, TRENCH_X };
