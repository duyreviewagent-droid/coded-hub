// Season 3, game 4: Hide and Seek (숨바꼭질). Find the key that fits the exit and escape the maze while
// red-team seekers try to tag you (a tag, nothing else).
import * as THREE from '../../three/three.module.js';
import { concreteMaterial, youTag } from '../world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const pad = n => String(n).padStart(3, '0');
const GW = 11, GH = 11, CS = 4, WH = 3.2;
const SHAPES = ['circle', 'triangle', 'square'], SYM = { circle: '○', triangle: '△', square: '□' };

function makeMaze() {
  // walls[y][x] = {n,e,s,w}; recursive backtracker + some loops
  const W = Array.from({ length: GH }, () => Array.from({ length: GW }, () => ({ n: 1, e: 1, s: 1, w: 1 })));
  const seen = Array.from({ length: GH }, () => Array(GW).fill(false));
  const stack = [[0, 0]]; seen[0][0] = true;
  const D = [[0, -1, 'n', 's'], [1, 0, 'e', 'w'], [0, 1, 's', 'n'], [-1, 0, 'w', 'e']];
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const opts = D.filter(([dx, dy]) => { const nx = x + dx, ny = y + dy; return nx >= 0 && ny >= 0 && nx < GW && ny < GH && !seen[ny][nx]; });
    if (!opts.length) { stack.pop(); continue; }
    const [dx, dy, a, b] = opts[Math.floor(Math.random() * opts.length)];
    W[y][x][a] = 0; W[y + dy][x + dx][b] = 0; seen[y + dy][x + dx] = true; stack.push([x + dx, y + dy]);
  }
  for (let i = 0; i < GW * GH * 0.14; i++) { const x = 1 + Math.floor(Math.random() * (GW - 2)), y = 1 + Math.floor(Math.random() * (GH - 2)); const [dx, dy, a, b] = D[Math.floor(Math.random() * 4)]; W[y][x][a] = 0; W[y + dy][x + dx][b] = 0; }
  return W;
}

export async function play(E) {
  const me = E.state.num;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 200);
  E.setScene(scene, cam);
  E.setExposure(1.0); E.setBloom(0.3, 0.85);
  scene.background = new THREE.Color('#20242e'); scene.fog = new THREE.Fog('#20242e', 10, 34);
  const maze = makeMaze();
  const cx = x => (x - (GW - 1) / 2) * CS, cz = y => (y - (GH - 1) / 2) * CS;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(GW * CS + 4, GH * CS + 4), concreteMaterial(14, 140)); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  // walls as instances
  const segs = [];
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const c = maze[y][x];
    if (c.n) segs.push([cx(x), cz(y) - CS / 2, 0]);
    if (c.w) segs.push([cx(x) - CS / 2, cz(y), 1]);
    if (y === GH - 1 && c.s) segs.push([cx(x), cz(y) + CS / 2, 0]);
    if (x === GW - 1 && c.e) segs.push([cx(x) + CS / 2, cz(y), 1]);
  }
  const wallMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(CS + 0.25, WH, 0.25), new THREE.MeshStandardMaterial({ roughness: 0.75 }), segs.length);
  const pastel = ['#f7b3c8', '#a9d8f2', '#ffe39a', '#b4e6c0', '#d9bdf2', '#f6c8a0'];
  const M = new THREE.Matrix4(), Qt = new THREE.Quaternion(), col = new THREE.Color();
  segs.forEach(([x, z, r], i) => { wallMesh.setMatrixAt(i, M.compose(V(x, WH / 2, z), Qt.setFromAxisAngle(V(0, 1, 0), r ? Math.PI / 2 : 0), V(1, 1, 1))); wallMesh.setColorAt(i, col.set(pastel[(Math.round(x * 3 + z * 7) % 6 + 6) % 6])); });
  wallMesh.castShadow = true; wallMesh.receiveShadow = true; scene.add(wallMesh);
  const blocked = (x0, y0, x1, y1) => { if (x1 < 0 || y1 < 0 || x1 >= GW || y1 >= GH) return true; const c = maze[y0][x0]; return x1 > x0 ? c.e : x1 < x0 ? c.w : y1 > y0 ? c.s : c.n; };
  // lights: soft overhead with shadows, a few coloured practicals
  const sun = new THREE.DirectionalLight('#fff6ea', 1.8); sun.position.set(8, 40, 12); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera; sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26; sc.far = 90; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; scene.add(sun);
  scene.add(new THREE.HemisphereLight('#e8eaff', '#40384a', 0.8));
  // exit + keys
  const exitShape = SHAPES[Math.floor(Math.random() * 3)];
  let myKey = SHAPES.filter(s => s !== exitShape)[Math.floor(Math.random() * 2)];
  const exitCell = [GW - 1, GH - 1];
  const exitDoor = new THREE.Group(); exitDoor.position.set(cx(GW - 1), 0, cz(GH - 1) + CS / 2 - 0.2); scene.add(exitDoor);
  const ed = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.6, 0.15), new THREE.MeshStandardMaterial({ color: '#2a2a30', metalness: 0.6, roughness: 0.4 })); ed.position.y = 1.3; exitDoor.add(ed);
  const symTex = (txt, bg) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, 128, 128); g.fillStyle = '#fff'; g.font = 'bold 90px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 64, 70); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const es = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), new THREE.MeshStandardMaterial({ map: symTex(SYM[exitShape], '#e4467f'), emissive: '#fff', emissiveMap: symTex(SYM[exitShape], '#e4467f'), emissiveIntensity: 0.6 })); es.position.set(0, 2.0, -0.09); es.rotation.y = Math.PI; exitDoor.add(es);
  const exitLight = new THREE.PointLight('#ff5fa0', 25, 10, 1.6); exitLight.position.set(cx(GW - 1), 2.5, cz(GH - 1)); scene.add(exitLight);
  const keys = [];
  const dead = []; for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) { const c = maze[y][x]; if (c.n + c.e + c.s + c.w >= 3 && x + y > 4 && !(x === GW - 1 && y === GH - 1)) dead.push([x, y]); }
  dead.sort(() => Math.random() - 0.5);
  const keyShapes = [exitShape, exitShape, ...SHAPES, ...SHAPES].slice(0, Math.max(3, Math.round(E.byD(6, 3))));
  keyShapes.forEach((s, i) => {
    const cell = dead[i % dead.length]; if (!cell) return;
    const g = new THREE.Group(); g.position.set(cx(cell[0]), 1.0, cz(cell[1]));
    const k = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.035, 8, 20), new THREE.MeshStandardMaterial({ color: '#f2c24a', metalness: 1, roughness: 0.25, emissive: '#806010', emissiveIntensity: 0.4 })); g.add(k);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.3, 0.03), k.material); shaft.position.y = -0.25; g.add(shaft);
    const lab = new THREE.Sprite(new THREE.SpriteMaterial({ map: symTex(SYM[s], '#3a6ae8'), depthWrite: false })); lab.scale.set(0.35, 0.35, 1); lab.position.y = 0.45; g.add(lab);
    const l = new THREE.PointLight('#ffd070', 6, 4, 1.8); g.add(l);
    scene.add(g); keys.push({ g, s, cell, taken: false });
  });
  // the player
  const P = E.person(me); scene.add(P.object);
  const pl = { x: cx(0), z: cz(0), yaw: maze[0][0].s ? Math.PI / 2 : 0, stam: 1 };
  const tag = youTag(); tag.scale.multiplyScalar(0.6); scene.add(tag);
  const st = E.stats();
  // seekers in red
  const NS = Math.round(E.byD(3, 7));
  const seekers = [];
  for (let i = 0; i < NS; i++) {
    const n = E.state.alive[i % Math.max(1, E.state.alive.length)] || 900 + i;
    const p = E.person(1000 + i * 7, { suit: '#b8363a', plain: true }); scene.add(p.object);
    const cell = [3 + Math.floor(Math.random() * (GW - 3)), 3 + Math.floor(Math.random() * (GH - 3))];
    seekers.push({ p, x: cx(cell[0]), z: cz(cell[1]), cell, next: null, chase: 0, lx: 0, lz: 0, yaw: 0, alert: 0 });
  }
  const cellOf = (x, z) => [Math.max(0, Math.min(GW - 1, Math.round(x / CS + (GW - 1) / 2))), Math.max(0, Math.min(GH - 1, Math.round(z / CS + (GH - 1) / 2)))];
  // line of sight along the grid (straight corridors only, like real sightlines in a maze)
  const sees = (a, b) => {
    if (a[0] !== b[0] && a[1] !== b[1]) return false;
    const dx = Math.sign(b[0] - a[0]), dy = Math.sign(b[1] - a[1]); let x = a[0], y = a[1];
    while (x !== b[0] || y !== b[1]) { if (blocked(x, y, x + dx, y + dy)) return false; x += dx; y += dy; }
    return true;
  };
  // minimap
  const mm = document.createElement('canvas'); mm.width = mm.height = 176; mm.style.cssText = 'position:fixed;right:18px;top:96px;border-radius:10px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.2)';
  document.getElementById('hud').appendChild(mm);
  const seen = Array.from({ length: GH }, () => Array(GW).fill(false));
  const drawMap = () => {
    const g = mm.getContext('2d'), s = 16, o = 0; g.clearRect(0, 0, 176, 176);
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
      if (!seen[y][x]) continue;
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(o + x * s, o + y * s, s, s);
      g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); const c = maze[y][x];
      if (c.n) { g.moveTo(x * s, y * s); g.lineTo(x * s + s, y * s); } if (c.s) { g.moveTo(x * s, y * s + s); g.lineTo(x * s + s, y * s + s); }
      if (c.w) { g.moveTo(x * s, y * s); g.lineTo(x * s, y * s + s); } if (c.e) { g.moveTo(x * s + s, y * s); g.lineTo(x * s + s, y * s + s); } g.stroke();
    }
    keys.forEach(k => { if (!k.taken && seen[k.cell[1]][k.cell[0]]) { g.fillStyle = '#ffd65a'; g.fillText(SYM[k.s], k.cell[0] * s + 4, k.cell[1] * s + 12); } });
    g.fillStyle = '#e4467f'; g.fillRect(exitCell[0] * s + 3, exitCell[1] * s + 3, s - 6, s - 6);
    const pc = cellOf(pl.x, pl.z); g.fillStyle = '#5df0ff'; g.beginPath(); g.arc(pc[0] * s + 8, pc[1] * s + 8, 4, 0, 7); g.fill();
    seekers.forEach(sk => { if (seen[sk.cell[1]][sk.cell[0]] && sees(pc, sk.cell)) { g.fillStyle = '#ff3a3a'; g.beginPath(); g.arc(sk.cell[0] * s + 8, sk.cell[1] * s + 8, 4, 0, 7); g.fill(); } });
  };
  let timeLeft = Math.round(E.byD(330, 160)), ended = false, t = 0, mapT = 0, sayN = 0;
  const others = E.state.alive.slice(NS);
  const fates = others.map(n => ({ n, out: Math.random() < E.byD(0.45, 0.55), at: 10 + Math.random() * timeLeft * 0.9 }));
  E.hud.show(true); E.hud.stats();
  const keyHint = () => E.hud.hint(`Your key: <b>${SYM[myKey]}</b> · exit door: <b>${SYM[exitShape]}</b> (bottom-right) · <b>W/S</b> move · <b>A/D</b> turn · <b>Shift</b> run`);
  keyHint();
  E.AU.music('bridge'); E.AU.say('begin');
  E.hud.center('YOU ARE ON THE BLUE TEAM', `Find a ${SYM[exitShape]} key and get to the exit`, 3.5);
  const camP = V(pl.x, 3, pl.z + 4);
  const ray = new THREE.Raycaster();
  E.debug = () => ({ x: pl.x.toFixed(1), z: pl.z.toFixed(1), key: myKey, exit: exitShape, time: Math.round(timeLeft) });
  return new Promise(async resolve => {
    const end = (ok, msg) => { if (ended) return; ended = true; mm.remove(); E.eliminate(fates.filter(f => f.out && !f.done).map(f => f.n)); if (ok) { E.AU.say('you_pass'); E.AU.sfx.win(); E.hud.center('<span style="color:#5df0a0">ESCAPED</span>', msg, 3); } else { E.AU.sfx.buzzer(); E.hud.center('<span style="color:#ff4a4a">ELIMINATED</span>', msg, 3); setTimeout(() => E.AU.say('p' + pad(me)), 800); } setTimeout(() => resolve(ok), 3800); };
    E.update = (dt, rdt) => {
      t += dt;
      if (!ended) { timeLeft -= dt; if (timeLeft <= 0) end(false, 'Time ran out before you escaped'); }
      E.hud.timer(timeLeft);
      // --- player ---
      const k = E.keys;
      let mv = 0, turn = 0;
      if (!ended) {
        mv = (k.has('w') || k.has('ArrowUp') ? 1 : 0) - (k.has('s') || k.has('ArrowDown') ? 0.6 : 0);
        turn = (k.has('a') || k.has('ArrowLeft') ? 1 : 0) - (k.has('d') || k.has('ArrowRight') ? 1 : 0);
        if (E.mouse.down) turn -= E.mouse.dx * 0.3;
      }
      const run = k.has('Shift') && pl.stam > 0.05 && mv > 0;
      pl.stam = Math.max(0, Math.min(1, pl.stam + (run ? -0.22 : 0.12) * dt));
      pl.yaw += turn * 2.6 * dt;
      const spd = mv * (run ? 4.3 : 2.2) * st.speed;
      // move with wall sliding (collide against the cell walls)
      const tryMove = (nx, nz) => {
        const [x0, y0] = cellOf(pl.x, pl.z), r = 0.35, lx = pl.x - cx(x0), lz = pl.z - cz(y0);
        let ax = nx - cx(x0), az = nz - cz(y0);
        const c = maze[y0][x0], h = CS / 2 - r;
        if (c.e && ax > h) ax = h; if (c.w && ax < -h) ax = -h; if (c.s && az > h) az = h; if (c.n && az < -h) az = -h;
        // corners of open cells
        if (Math.abs(ax) > h && Math.abs(az) > h) { ax = Math.sign(ax) * h; }
        pl.x = cx(x0) + ax; pl.z = cz(y0) + az;
      };
      tryMove(pl.x + Math.sin(pl.yaw) * spd * dt, pl.z + Math.cos(pl.yaw) * spd * dt);
      P.position.set(pl.x, 0, pl.z); P.object.rotation.y = pl.yaw; P.speed = Math.abs(spd);
      P.setPose(Math.abs(spd) > 0.1 ? (run ? 'run' : 'walk') : 'idle'); P.update(dt);
      if (Math.abs(spd) > 0.1 && Math.random() < dt * (run ? 4 : 2.2)) E.AU.sfx.step(false, 0.05);
      const pc = cellOf(pl.x, pl.z);
      seen[pc[1]][pc[0]] = true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!blocked(pc[0], pc[1], pc[0] + dx, pc[1] + dy)) seen[pc[1] + dy][pc[0] + dx] = true;
      // keys
      for (const kk of keys) {
        if (kk.taken) continue;
        kk.g.rotation.y += dt * 2; kk.g.position.y = 1 + Math.sin(t * 3) * 0.08;
        if (Math.hypot(kk.g.position.x - pl.x, kk.g.position.z - pl.z) < 0.8) { kk.taken = true; kk.g.visible = false; myKey = kk.s; E.AU.sfx.coins(); E.hud.center(`KEY ${SYM[kk.s]}`, kk.s === exitShape ? 'This one opens the exit!' : 'Wrong shape for the exit', 2); keyHint(); }
      }
      // exit
      if (!ended && pc[0] === exitCell[0] && pc[1] === exitCell[1] && Math.abs(pl.z - (cz(GH - 1) + CS / 2)) < 1.2) {
        if (myKey === exitShape) { ed.position.x = 1.6; end(true, 'You found the way out'); }
        else if (Math.random() < dt * 2) E.hud.center('LOCKED', `You need a ${SYM[exitShape]} key`, 1.2);
      }
      // --- seekers ---
      for (const s of seekers) {
        s.cell = cellOf(s.x, s.z);
        const spot = sees(s.cell, pc) && Math.hypot(s.x - pl.x, s.z - pl.z) < E.byD(12, 22);
        if (spot && !ended) { if (s.chase <= 0) { E.AU.sfx.scan(); s.alert = 1; } s.chase = E.byD(3, 6); s.lx = pl.x; s.lz = pl.z; }
        s.chase -= dt; s.alert = Math.max(0, s.alert - dt);
        let tx, tz, sp;
        if (s.chase > 0) { tx = s.lx; tz = s.lz; sp = 3.5 * E.byD(0.82, 1.08); if (spot) { tx = pl.x; tz = pl.z; } }
        else {
          if (!s.next || Math.hypot(cx(s.next[0]) - s.x, cz(s.next[1]) - s.z) < 0.2) {
            const opts = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => !blocked(s.cell[0], s.cell[1], s.cell[0] + dx, s.cell[1] + dy));
            const pick = opts[Math.floor(Math.random() * opts.length)] || [0, 0];
            s.next = [s.cell[0] + pick[0], s.cell[1] + pick[1]];
          }
          tx = cx(s.next[0]); tz = cz(s.next[1]); sp = 1.7;
        }
        // stay on corridor centrelines when changing cells so they don't clip walls
        const dx = tx - s.x, dz = tz - s.z, dl = Math.hypot(dx, dz);
        if (dl > 0.05) {
          let mx = dx / dl * Math.min(dl, sp * dt), mz = dz / dl * Math.min(dl, sp * dt);
          const [c0x, c0y] = s.cell; const ox = s.x - cx(c0x), oz = s.z - cz(c0y);
          const c = maze[c0y][c0x], h = CS / 2 - 0.35;
          if ((c.e && ox + mx > h) || (c.w && ox + mx < -h)) { mx = 0; mz += Math.sign(-oz || 1) * 0; }
          if ((c.s && oz + mz > h) || (c.n && oz + mz < -h)) mz = 0;
          if (mx === 0 && mz === 0 && s.chase > 0) { const cxv = cx(c0x) - s.x, czv = cz(c0y) - s.z; mx = Math.sign(cxv) * Math.min(Math.abs(cxv), sp * dt); mz = Math.sign(czv) * Math.min(Math.abs(czv), sp * dt); }
          s.x += mx; s.z += mz; s.yaw = Math.atan2(mx, mz) || s.yaw;
        }
        s.p.position.set(s.x, 0, s.z); s.p.object.rotation.y = s.yaw; s.p.speed = sp; s.p.setPose(sp > 3 ? 'run' : 'walk'); s.p.update(dt);
        if (!ended && Math.hypot(s.x - pl.x, s.z - pl.z) < 0.75) { E.flash('#ff3030', 0.4); E.AU.sfx.zap(); P.setPose('sad'); end(false, 'A seeker tagged you'); }
      }
      // other hiders get tagged in the distance
      for (const f of fates) if (!f.done && t > f.at && !ended) { f.done = true; if (f.out) { E.eliminate([f.n]); if (sayN++ < 5) E.AU.say('p' + pad(f.n)); } }
      // HUD
      E.hud.meter(pl.stam, run ? 'RUNNING' : pl.stam < 0.3 ? 'OUT OF BREATH' : 'STAMINA');
      mapT -= rdt; if (mapT < 0) { mapT = 0.15; drawMap(); }
      tag.position.set(pl.x, P.dims.h + 0.3, pl.z);
      // camera: behind and above, pulled in when a wall is in the way
      const back = V(pl.x - Math.sin(pl.yaw) * 3.2, 3.0, pl.z - Math.cos(pl.yaw) * 3.2);
      const head = V(pl.x, 1.6, pl.z), dir = back.clone().sub(head); const dist = dir.length(); dir.normalize();
      ray.set(head, dir); ray.far = dist; const hit = ray.intersectObject(wallMesh)[0];
      const want = hit ? head.clone().addScaledVector(dir, Math.max(0.3, hit.distance - 0.3)).setY(Math.max(3.0, 1.6 + (dist - hit.distance) * 0.8)) : back;
      camP.lerp(want, 1 - Math.exp(-rdt * 8)); cam.position.copy(camP);
      cam.lookAt(pl.x + Math.sin(pl.yaw) * 2, 1.3, pl.z + Math.cos(pl.yaw) * 2);
    };
    await E.fade(0, 700);
  });
}
