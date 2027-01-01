// Hoppy as a real-looking plush toy: soft velvet fabric (sheen + a fibre normal map), glossy safety-eyes that
// follow the pointer, floppy ears, blinking, breathing, and squash-and-stretch jumps. One WebGL canvas that can
// be moved between the title, the corner and the bedtime screen with mount().
import * as THREE from '../three/three.module.js';
import { RoomEnvironment } from '../three/addons/environments/RoomEnvironment.js';

let renderer, scene, camera, rig = {}, canvas, host = null, mood = 'idle', moodT = 0, ok = false;
const look = new THREE.Vector2(0, 0), lookTarget = new THREE.Vector2(0, 0);
let blinkT = 2, blink = 0, sleepy = 0, t0 = performance.now();

/** A fuzzy fibre normal map drawn on a canvas (thousands of short hairs), so the fabric catches the light like plush. */
function fibreNormal() {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 26000; i++) {
    const x = Math.random() * N, y = Math.random() * N, a = Math.random() * Math.PI * 2, l = 2 + Math.random() * 5, v = 100 + Math.random() * 110;
    g.strokeStyle = `rgba(${v},${v},${v},0.5)`; g.lineWidth = 0.8 + Math.random();
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  const h = g.getImageData(0, 0, N, N).data, out = g.createImageData(N, N), o = out.data;
  const H = (x, y) => h[(((y + N) % N) * N + ((x + N) % N)) * 4] / 255;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * 2.2, dy = (H(x, y + 1) - H(x, y - 1)) * 2.2;
    const l = Math.hypot(dx, dy, 1), i = (y * N + x) * 4;
    o[i] = (-dx / l * 0.5 + 0.5) * 255; o[i + 1] = (-dy / l * 0.5 + 0.5) * 255; o[i + 2] = (1 / l * 0.5 + 0.5) * 255; o[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); t.colorSpace = THREE.NoColorSpace;
  return t;
}

function plush(color, sheen) {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.92, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color(sheen), normalMap: rig.fibre, normalScale: new THREE.Vector2(0.55, 0.55) });
}

function build() {
  rig.fibre = fibreNormal();
  const fur = plush('#ff8c12', '#ffc66b'), belly = plush('#fff3dc', '#ffffff'), pink = plush('#ff6f98', '#ffc2d4');
  const root = new THREE.Group(); scene.add(root); rig.root = root;
  const body = new THREE.Group(); root.add(body); rig.body = body;
  // round body / head
  const blob = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), fur); blob.scale.set(1, 0.96, 0.9); blob.castShadow = true; body.add(blob);
  const tummy = new THREE.Mesh(new THREE.SphereGeometry(0.62, 48, 32), belly); tummy.scale.set(1, 0.9, 0.45); tummy.position.set(0, -0.32, 0.66); body.add(tummy);
  // ears on pivots so they can flop
  rig.ears = [-1, 1].map(s => {
    const piv = new THREE.Group(); piv.position.set(0.36 * s, 0.78, 0.05); piv.rotation.z = -0.24 * s; body.add(piv);
    const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.78, 12, 24), fur); ear.scale.set(1, 1, 0.5); ear.position.y = 0.52; ear.castShadow = true; piv.add(ear);
    const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.6, 8, 16), pink); inner.scale.set(1, 1, 0.3); inner.position.set(0, 0.52, 0.07); piv.add(inner);
    return piv;
  });
  // arms + feet
  rig.arms = [-1, 1].map(s => {
    const piv = new THREE.Group(); piv.position.set(0.88 * s, -0.12, 0.12); body.add(piv);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.24, 8, 16), fur); arm.rotation.z = 1.25 * s; arm.position.x = 0.12 * s; arm.castShadow = true; piv.add(arm);
    return piv;
  });
  [-1, 1].forEach(s => { const f = new THREE.Mesh(new THREE.SphereGeometry(0.26, 32, 24), fur); f.scale.set(1, 0.55, 1.25); f.position.set(0.4 * s, -0.88, 0.32); f.castShadow = true; root.add(f); const pad = new THREE.Mesh(new THREE.CircleGeometry(0.1, 24), pink); pad.scale.y = 0.6; pad.position.set(0.4 * s, -0.93, 0.645); pad.rotation.x = -0.35; root.add(pad); });
  // glossy safety eyes
  const white = new THREE.MeshPhysicalMaterial({ color: '#fbfbf8', roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 });
  const black = new THREE.MeshPhysicalMaterial({ color: '#1d1530', roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.02 });
  const shine = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  rig.eyes = []; rig.lids = [];
  [-1, 1].forEach(s => {
    const eye = new THREE.Group(); eye.position.set(0.34 * s, 0.14, 0.72); eye.rotation.y = 0.32 * s; body.add(eye);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.25, 40, 32), white); ball.scale.z = 0.7; eye.add(ball);
    const look = new THREE.Group(); eye.add(look);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.135, 32, 24), black); pupil.scale.z = 0.55; pupil.position.z = 0.135; look.add(pupil);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), shine); glint.position.set(0.05, 0.06, 0.205); look.add(glint);
    rig.eyes.push(look);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.265, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), fur); lid.scale.z = 0.74; eye.add(lid); rig.lids.push(lid);
  });
  // nose, cheeks, mouth
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.075, 24, 16), new THREE.MeshPhysicalMaterial({ color: '#e8590c', roughness: 0.5, clearcoat: 0.6 })); nose.scale.set(1.25, 0.85, 0.8); nose.position.set(0, -0.06, 0.93); body.add(nose);
  [-1, 1].forEach(s => { const ch = new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 16), new THREE.MeshStandardMaterial({ color: '#ff7aa0', roughness: 1, transparent: true, opacity: 0.55 })); ch.scale.set(1.2, 0.7, 0.3); ch.position.set(0.56 * s, -0.12, 0.66); ch.rotation.y = 0.6 * s; body.add(ch); });
  const smile = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.16, -0.15, 0.93), new THREE.Vector3(-0.08, -0.22, 0.948), new THREE.Vector3(0, -0.2, 0.952), new THREE.Vector3(0.08, -0.22, 0.948), new THREE.Vector3(0.16, -0.15, 0.93)]);
  rig.smile = new THREE.Mesh(new THREE.TubeGeometry(smile, 24, 0.022, 8), new THREE.MeshStandardMaterial({ color: '#3b2a5a', roughness: 0.6 })); body.add(rig.smile);
  const mo = new THREE.Shape(); mo.moveTo(-0.17, 0); mo.quadraticCurveTo(0, -0.34, 0.17, 0); mo.lineTo(-0.17, 0);
  rig.open = new THREE.Mesh(new THREE.ShapeGeometry(mo, 16), new THREE.MeshStandardMaterial({ color: '#8f1d43', roughness: 0.7 }));
  rig.open.position.set(0, -0.13, 0.955); rig.open.visible = false; body.add(rig.open);
  const tongue = new THREE.Mesh(new THREE.CircleGeometry(0.07, 20), new THREE.MeshStandardMaterial({ color: '#ff6b8b' })); tongue.position.set(0, -0.21, 0.004); tongue.scale.y = 0.6; rig.open.add(tongue);
  // soft contact shadow on an invisible floor
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.ShadowMaterial({ opacity: 0.22 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -1.02; floor.receiveShadow = true; scene.add(floor);
}

export function init() {
  try {
    canvas = document.createElement('canvas'); canvas.className = 'hoppy3d';
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.55;
    camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50); camera.position.set(0, 0.6, 7.0); camera.lookAt(0, 0.45, 0);
    const key = new THREE.DirectionalLight('#fff4e0', 2.2); key.position.set(2.5, 5, 4); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 8; key.shadow.camera.left = key.shadow.camera.bottom = -2.5; key.shadow.camera.right = key.shadow.camera.top = 2.5;
    scene.add(key);
    const rim = new THREE.DirectionalLight('#cfe6ff', 1.2); rim.position.set(-4, 2, -3); scene.add(rim);
    scene.add(new THREE.HemisphereLight('#dff3ff', '#8fd18a', 0.6));
    build(); ok = true;
    addEventListener('pointermove', e => {
      if (!host) return; const r = canvas.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / innerWidth, dy = (e.clientY - (r.top + r.height * 0.45)) / innerHeight;
      lookTarget.set(Math.max(-1, Math.min(1, dx * 2.2)), Math.max(-1, Math.min(1, dy * 2.2)));
    });
    requestAnimationFrame(frame);
    return true;
  } catch (e) { console.warn('3D Hoppy unavailable', e); return false; }
}

/** Moves the one Hoppy canvas into `el` (title, corner, bedtime). */
export function mount(el) { if (!ok || !el) return false; host = el; el.appendChild(canvas); resize(); return true; }
function resize() {
  if (!host) return; const w = host.clientWidth || 200, h = host.clientHeight || w * 1.15;
  renderer.setSize(w, h, false); canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', () => ok && resize());

/** 'cheer' | 'think' | 'wave' | 'sleep' | null */
export function setMood(m) { mood = m || 'idle'; moodT = 0; }

function frame(now) {
  requestAnimationFrame(frame);
  if (!host || !host.isConnected || document.hidden) return;
  const dt = Math.min(0.05, (now - t0) / 1000); t0 = now; moodT += dt;
  const t = now / 1000, R = rig;
  // eyes follow, blink now and then
  look.lerp(lookTarget, 0.12);
  for (const e of R.eyes) { e.rotation.y = look.x * 0.45; e.rotation.x = look.y * 0.4; }
  blinkT -= dt; if (blinkT < 0) { blink = 1; blinkT = 2 + Math.random() * 3.5; }
  blink = Math.max(0, blink - dt * 7);
  sleepy += ((mood === 'sleep' ? 1 : 0) - sleepy) * 0.06;
  const lidClose = Math.max(Math.sin(Math.min(1, blink) * Math.PI), sleepy);
  for (const l of R.lids) l.rotation.x = -Math.PI / 2 + lidClose * Math.PI * 0.98 - 0.02;
  // breathing + gentle bob
  let y = 0, sx = 1, sy = 1 + Math.sin(t * 2.6) * 0.018, rz = 0, armUp = 0, earFlop = Math.sin(t * 1.9) * 0.06;
  if (mood === 'cheer') {
    const p = (moodT % 0.62) / 0.62, jump = Math.sin(p * Math.PI);
    y = jump * 0.9; sy = 1 + (p < 0.12 ? -0.16 * Math.sin(p / 0.12 * Math.PI) : jump * 0.07); sx = 2 - sy; rz = Math.sin(moodT * 9) * 0.06; armUp = 1; earFlop = -jump * 0.5;
    if (moodT > 1.9) setMood(null);
  } else if (mood === 'think') { rz = Math.sin(Math.min(1, moodT * 2) * Math.PI) * 0.18; if (moodT > 1) setMood(null); }
  else if (mood === 'wave') { armUp = 0.5 + Math.sin(moodT * 12) * 0.3; if (moodT > 1.6) setMood(null); }
  else if (mood === 'sleep') { sy = 1 + Math.sin(t * 1.2) * 0.03; rz = 0.12; earFlop = 0.35; }
  R.root.position.y = y; R.body.scale.set(sx, sy, 2 - sy * 0.5 - 0.5); R.root.rotation.z = rz;
  R.root.rotation.y = look.x * 0.18;
  R.ears[0].rotation.z = 0.24 + earFlop; R.ears[1].rotation.z = -0.24 - earFlop * 0.8;
  R.ears[0].rotation.x = R.ears[1].rotation.x = Math.sin(t * 1.3) * 0.05 - (mood === 'sleep' ? 0.5 : 0);
  R.arms[0].rotation.z = -armUp * 1.9 + Math.sin(t * 2.6) * 0.04; R.arms[1].rotation.z = (mood === 'wave' ? armUp * 2.2 : armUp * 1.9) - Math.sin(t * 2.6) * 0.04;
  R.open.visible = mood === 'cheer'; R.smile.visible = !R.open.visible;
  renderer.render(scene, camera);
}
