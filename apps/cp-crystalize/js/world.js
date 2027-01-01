// Crystalize — sky, sun, environment reflections, fog, weather and water for a stage.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { waterNormal, radial, rng } from './tex.js';

const DomeShader = {
  uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, glow: { value: new THREE.Color() }, stars: { value: 0 }, moonDir: { value: new THREE.Vector3(0.3, 0.5, -0.8).normalize() } },
  vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`,
  fragmentShader: `uniform vec3 top, horizon, glow, moonDir; uniform float stars; varying vec3 vDir;
    float h(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
    void main(){
      vec3 d = normalize(vDir); float y = d.y;
      vec3 col = mix(horizon, top, pow(clamp(y,0.0,1.0), 0.55));
      col += glow * pow(1.0 - clamp(abs(y),0.0,1.0), 6.0) * 0.9;
      if (y < 0.0) col = mix(horizon, horizon*0.6, clamp(-y*3.0,0.0,1.0));
      if (stars > 0.0 && y > 0.05) {
        vec3 c = floor(d * 380.0); float s = h(c); float tw = step(0.9965, s);
        col += vec3(0.9,0.95,1.0) * tw * stars * smoothstep(0.05, 0.3, y) * (0.4 + 0.6*h(c+3.1));
        float m = dot(d, moonDir); col += vec3(0.85,0.88,0.95) * smoothstep(0.9993, 0.9996, m) * stars * 1.6;
        col += vec3(0.3,0.35,0.5) * pow(max(m,0.0), 300.0) * stars * 0.6;
      }
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export function buildWorld(scene, renderer, st, city, Q8) {
  const objs = [];
  const add = o => { scene.add(o); objs.push(o); return o; };
  const sunDir = new THREE.Vector3();
  let sky;
  if (st.sky.type === 'sky') {
    sky = new Sky(); sky.scale.setScalar(4500);
    // HDR targets are half-float: clamp the sun disc so bloom never sees Inf (which blacks out the frame)
    sky.material = sky.material.clone();
    sky.material.fragmentShader = sky.material.fragmentShader.replace('gl_FragColor = vec4( retColor, 1.0 );', 'gl_FragColor = vec4( min( retColor, vec3( 24.0 ) ), 1.0 );');
    const u = sky.material.uniforms;
    u.turbidity.value = st.sky.turbidity; u.rayleigh.value = st.sky.rayleigh; u.mieCoefficient.value = st.sky.mie; u.mieDirectionalG.value = st.sky.mieG;
    const phi = THREE.MathUtils.degToRad(90 - st.sky.elev), theta = THREE.MathUtils.degToRad(st.sky.az);
    sunDir.setFromSphericalCoords(1, phi, theta);
    u.sunPosition.value.copy(sunDir);
  } else {
    const m = new THREE.ShaderMaterial({ ...DomeShader, uniforms: THREE.UniformsUtils.clone(DomeShader.uniforms), side: THREE.BackSide, depthWrite: false, fog: false });
    m.uniforms.top.value.set(st.sky.top); m.uniforms.horizon.value.set(st.sky.horizon); m.uniforms.glow.value.set(st.sky.glow); m.uniforms.stars.value = st.night ? 1 : 0;
    sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), m);
    sunDir.set(-0.35, st.night ? 0.75 : 0.85, -0.4).normalize();   // moonlight / diffuse overcast key
  }
  sky.frustumCulled = false; sky.renderOrder = -10;
  add(sky);

  // environment map from the sky (plus a ground tint), so glass and paint reflect this stage's light
  const pm = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const skyClone = sky.clone(); skyClone.material = sky.material; envScene.add(skyClone);
  const groundCol = new THREE.Color(st.snow ? 0x9aa0a8 : st.night ? 0x0c0d12 : 0x4a4740);
  const gEnv = new THREE.Mesh(new THREE.CircleGeometry(3000, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: groundCol }));
  gEnv.position.y = -30; envScene.add(gEnv);
  if (st.night) { // city glow + windows as bright blobs in the reflection
    const rr = rng(5);
    for (let i = 0; i < 70; i++) {
      const a = rr() * Math.PI * 2, d = 600, w = 30 + rr() * 80, h2 = 20 + rr() * 200;
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h2), new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(rr() < 0.7 ? 0.09 : 0.6, 0.6, 0.12 + rr() * 0.25), side: THREE.DoubleSide }));
      p.position.set(Math.cos(a) * d, h2 / 2 - 20, Math.sin(a) * d); p.lookAt(0, h2 / 2 - 20, 0); envScene.add(p);
    }
  }
  const envRT = pm.fromScene(envScene, 0.02, 1, 5000);
  scene.environment = envRT.texture;
  scene.environmentIntensity = st.night ? 0.8 : 1.0;
  pm.dispose();

  scene.fog = new THREE.FogExp2(st.fog[0], st.fog[1]);

  // lights
  const hemi = add(new THREE.HemisphereLight(st.hemi[0], st.hemi[1], st.hemi[2]));
  const sun = new THREE.DirectionalLight(st.sun[0], st.sun[1]);
  sun.castShadow = Q8.shadows > 0;
  const SH = Q8.shadowSpan;
  if (sun.castShadow) {
    sun.shadow.mapSize.set(Q8.shadows, Q8.shadows);
    Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 1, far: 900 });
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
    sun.shadow.radius = st.sky.type === 'overcast' ? 6 : 2;
    if (st.sky.type === 'overcast') sun.shadow.intensity = 0.45;
    if (st.night) sun.shadow.intensity = 0.5;
  }
  add(sun); add(sun.target);

  // night: a pool of real point lights hops to the lamps nearest the player
  const pool = [];
  if (st.night || st.dusk) {
    const n = Q8.lampLights;
    for (let i = 0; i < n; i++) { const l = new THREE.PointLight(0xffc887, st.night ? 140 : 40, 28, 2); l.castShadow = false; add(l); pool.push(l); }
  }
  let poolT = 0;

  // weather -------------------------------------------------------------------------------------------
  let rain = null, snow = null, dust = null, lightning = 0, nextBolt = 6 + Math.random() * 10;
  const BOX = 70;
  if (st.weather === 'rain') {
    const n = Q8.particles * 5000, pos = new Float32Array(n * 6), spd = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (Math.random() - 0.5) * BOX, y = Math.random() * 40, z = (Math.random() - 0.5) * BOX; pos.set([x, y, z, x + 0.05, y + 0.75, z + 0.03], i * 6); spd[i] = 22 + Math.random() * 8; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x9fb0c8, transparent: true, opacity: 0.35, depthWrite: false, fog: true }));
    rain.frustumCulled = false; rain.userData.spd = spd; add(rain);
  }
  if (st.weather === 'snow' || st.weather === 'dust') {
    const n = Q8.particles * (st.weather === 'snow' ? 6000 : 2500), pos = new Float32Array(n * 3), ph = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos.set([(Math.random() - 0.5) * BOX, Math.random() * 40, (Math.random() - 0.5) * BOX], i * 3); ph[i] = Math.random() * 6.28; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const isSnow = st.weather === 'snow';
    const m = new THREE.PointsMaterial({ map: radial(isSnow ? 'rgba(255,255,255,1)' : 'rgba(240,200,150,0.8)', 'rgba(255,255,255,0)', 32), size: isSnow ? 0.16 : 0.08, transparent: true, depthWrite: false, opacity: isSnow ? 0.9 : 0.5, sizeAttenuation: true, color: isSnow ? 0xffffff : 0xe8c49a });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.userData.ph = ph; add(pts);
    if (isSnow) snow = pts; else dust = pts;
  }

  // harbor water ----------------------------------------------------------------------------------------
  let water = null;
  if (city.water.on) {
    const wn = waterNormal(3); wn.repeat.set(60, 30);
    const wm = new THREE.MeshStandardMaterial({ color: 0x0f2a33, roughness: 0.06, metalness: 0.15, normalMap: wn, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.3 });
    water = new THREE.Mesh(new THREE.PlaneGeometry(4000, 1200).rotateX(-Math.PI / 2), wm);
    water.position.set(0, -0.6, city.water.z + 600); water.receiveShadow = true; add(water);
    // dark under-quay so you don't see past the plane edge
    const deep = new THREE.Mesh(new THREE.PlaneGeometry(4000, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x050a0c }));
    deep.position.set(0, -3, city.water.z + 10); add(deep);
  }
  // fountains: water discs + spray
  const fountainFx = [];
  for (const f of city.fountains) {
    const wm = new THREE.MeshStandardMaterial({ color: st.snow ? 0xcfe3ee : 0x1e4650, roughness: st.snow ? 0.3 : 0.04, metalness: 0.1 });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(4.6, 40).rotateX(-Math.PI / 2), wm); disc.position.set(f.x, f.y, f.z); add(disc);
    if (st.snow) continue; // frozen
    const n = 500, pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), life = new Float32Array(n);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ map: radial('rgba(230,245,255,0.9)', 'rgba(255,255,255,0)', 32), size: 0.22, transparent: true, depthWrite: false, opacity: 0.55, color: 0xe8f4ff }));
    pts.frustumCulled = false; add(pts);
    fountainFx.push({ f, pts, pos, vel, life });
  }

  const shadowSnap = new THREE.Vector3(), lsR = new THREE.Vector3(), lsU = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function update(dt, t, cam, focus) {
    sky.position.copy(cam.position);
    // keep the sun shadow box on the player, snapped to texels to stop shimmering
    // snap in the light's own frame (not world x/z), so the shadow texels never crawl as you move
    const span = SH * 2 / Math.max(1, Q8.shadows);
    lsR.crossVectors(UP, sunDir).normalize(); lsU.crossVectors(sunDir, lsR).normalize();
    const pu = focus.x * lsU.x + focus.y * lsU.y + focus.z * lsU.z, pd = focus.x * sunDir.x + focus.y * sunDir.y + focus.z * sunDir.z;
    const sr = Math.round((focus.x * lsR.x + focus.y * lsR.y + focus.z * lsR.z) / span) * span, su = Math.round(pu / span) * span;
    shadowSnap.copy(lsR).multiplyScalar(sr).addScaledVector(lsU, su).addScaledVector(sunDir, pd);
    sun.target.position.copy(shadowSnap);
    sun.position.copy(shadowSnap).addScaledVector(sunDir, 400);
    // lightning in the storm
    if (st.weather === 'rain') {
      nextBolt -= dt;
      if (nextBolt < 0) { lightning = 1; nextBolt = 9 + Math.random() * 16; update.onBolt && update.onBolt(); }
      lightning = Math.max(0, lightning - dt * (lightning > 0.6 ? 6 : 2.2));
      const flick = lightning > 0 ? lightning * (0.6 + 0.4 * Math.sin(t * 90)) : 0;
      hemi.intensity = st.hemi[2] + flick * 3.5;
      sky.material.uniforms.top && sky.material.uniforms.top.value.set(st.sky.top).lerp(new THREE.Color(0x6a75a0), flick * 0.6);
    }
    if (rain) {
      const p = rain.geometry.attributes.position.array, spd = rain.userData.spd;
      for (let i = 0; i < spd.length; i++) {
        const o = i * 6; let y = p[o + 1] - spd[i] * dt;
        let x = p[o], z = p[o + 2];
        const rx = x - cam.position.x, rz = z - cam.position.z;
        if (y < 0 || Math.abs(rx) > BOX / 2 || Math.abs(rz) > BOX / 2) { y = 25 + Math.random() * 15; x = cam.position.x + (Math.random() - 0.5) * BOX; z = cam.position.z + (Math.random() - 0.5) * BOX; }
        p[o] = x; p[o + 1] = y; p[o + 2] = z; p[o + 3] = x + 0.06; p[o + 4] = y + 0.8; p[o + 5] = z + 0.03;
      }
      rain.geometry.attributes.position.needsUpdate = true;
    }
    for (const pts of [snow, dust]) if (pts) {
      const p = pts.geometry.attributes.position.array, ph = pts.userData.ph, fall = pts === snow ? 1.3 : 0.15, wind = pts === snow ? 0.6 : 4.5;
      for (let i = 0; i < ph.length; i++) {
        const o = i * 3;
        p[o] += (Math.sin(t * 0.7 + ph[i]) * 0.4 + wind) * dt; p[o + 1] -= fall * dt * (0.7 + 0.3 * Math.sin(ph[i])); p[o + 2] += Math.cos(t * 0.5 + ph[i] * 1.3) * 0.4 * dt;
        const rx = p[o] - cam.position.x, rz = p[o + 2] - cam.position.z;
        if (p[o + 1] < 0 || rx > BOX / 2 || rx < -BOX / 2 || Math.abs(rz) > BOX / 2) { p[o] = cam.position.x + (rx > BOX / 2 ? -BOX / 2 : (Math.random() - 0.5) * BOX); p[o + 1] = pts === snow ? 30 + Math.random() * 10 : Math.random() * 25; p[o + 2] = cam.position.z + (Math.random() - 0.5) * BOX; }
      }
      pts.geometry.attributes.position.needsUpdate = true;
    }
    if (water) { water.material.normalMap.offset.set(t * 0.004, t * 0.007); }
    for (const F of fountainFx) {
      const { pos, vel, life, f } = F;
      for (let i = 0; i < life.length; i++) {
        life[i] -= dt;
        if (life[i] <= 0) { const a = Math.random() * 6.28, s = 0.6 + Math.random() * 1.2; pos[i * 3] = f.x; pos[i * 3 + 1] = f.y + 1.95; pos[i * 3 + 2] = f.z; vel[i * 3] = Math.cos(a) * s; vel[i * 3 + 1] = 4.2 + Math.random() * 1.2; vel[i * 3 + 2] = Math.sin(a) * s; life[i] = 0.9 + Math.random() * 0.4; }
        vel[i * 3 + 1] -= 9.8 * dt;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        if (pos[i * 3 + 1] < f.y) life[i] = 0;
      }
      F.pts.geometry.attributes.position.needsUpdate = true;
    }
    // lamp light pool
    poolT -= dt;
    if (pool.length && poolT <= 0) {
      poolT = 0.4;
      const lamps = city.lamps.map(l => [(l.hx - focus.x) ** 2 + (l.hz - focus.z) ** 2, l]).sort((a, b) => a[0] - b[0]);
      pool.forEach((pl, i) => { const l = lamps[i] && lamps[i][1]; if (l) pl.position.set(l.hx, l.y - 0.4, l.hz); });
    }
  }
  function dispose() {
    for (const o of objs) { scene.remove(o); o.traverse?.(x => { x.geometry?.dispose?.(); }); }
    envRT.dispose();
  }
  return { update, dispose, sun, hemi, sunDir, sky, bolt: () => lightning };
}
