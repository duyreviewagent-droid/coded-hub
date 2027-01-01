// Dragon-Egg — 256 kinds of dragon (16 bases × 16 strains), the six rarities, how luck bends the odds, and the egg models.
import * as THREE from 'three';

export const RARITY = [
  { name: 'Common', col: '#d8dccb', w: 600, hatch: 45, xp: 12, gold: 1, frag: 0.75 },
  { name: 'Uncommon', col: '#6fdc6f', w: 260, hatch: 80, xp: 26, gold: 3, frag: 0.85 },
  { name: 'Rare', col: '#4aa8ff', w: 95, hatch: 130, xp: 60, gold: 8, frag: 0.95 },
  { name: 'Epic', col: '#b866ff', w: 34, hatch: 200, xp: 140, gold: 20, frag: 1.05 },
  { name: 'Legendary', col: '#ffb52e', w: 9, hatch: 300, xp: 340, gold: 55, frag: 1.2 },
  { name: 'Mythic', col: '#ff4ff0', w: 1.6, hatch: 420, xp: 800, gold: 160, frag: 1.35 },
  // the one you will never see: rolled on its own, luck can't touch it (see IMPOSSIBLE_P)
  { name: 'Impossible', col: '#ffffff', w: 0, hatch: 600, xp: 50000, gold: 5000, frag: 1.5 },
];
// 1 in 100,000,000,000,000,000 — one billion-billionth... well, 1e-17. Math.random can't go that small in one
// roll (its finest step is ~1e-16), so it takes two rolls in a row: under 1e-8, then under 1e-9.
export const IMPOSSIBLE_P = 1e-17;
export const IMPOSSIBLE = 256;

// body, belly, wing, horn, eye, egg A, egg B, egg pattern, effect
const BASES = [
  { name: 'Moss Whelp', r: 0, body: 0x5f7a3a, belly: 0xc8c79a, wing: 0x7f9a52, horn: 0xd8cfb0, eye: 0xffd23a, egg: [0x7d9450, 0x3e5224], pat: 0, fx: null, tail: 'leaf' },
  { name: 'Pebble Drake', r: 0, body: 0x7b766e, belly: 0xb9b2a2, wing: 0x8d877c, horn: 0x4a463f, eye: 0xff9a3a, egg: [0xa29c90, 0x55514a], pat: 0, fx: null, tail: 'club' },
  { name: 'Fern Wyrmling', r: 0, body: 0x3f6b4f, belly: 0x9fc79a, wing: 0x5fa06a, horn: 0x2f4a2a, eye: 0xe8ff5a, egg: [0x6aa070, 0x2a5236], pat: 1, fx: null, tail: 'leaf' },
  { name: 'Ember Drake', r: 1, body: 0x8a2a14, belly: 0xe8a050, wing: 0xc2481e, horn: 0x2a1a14, eye: 0xffdf40, egg: [0xa83a1c, 0xffb040], pat: 2, fx: 'fire', tail: 'spade' },
  { name: 'Frost Whelp', r: 1, body: 0x9cc8e8, belly: 0xeef6ff, wing: 0xc8e4ff, horn: 0xe0f0ff, eye: 0x2a7aff, egg: [0xcfe8ff, 0x6aa4dc], pat: 3, fx: 'frost', tail: 'crystal' },
  { name: 'Brook Serpent', r: 1, body: 0x2a6a8a, belly: 0x9ad0d0, wing: 0x3a8aa0, horn: 0xdfe8e0, eye: 0x9affd0, egg: [0x3a8aa8, 0xa8e0e0], pat: 1, fx: 'water', tail: 'fin' },
  { name: 'Storm Drake', r: 2, body: 0x3a4258, belly: 0x9aa4c0, wing: 0x5a6a9a, horn: 0xe8e8ff, eye: 0x8ae0ff, egg: [0x4a5470, 0xbfe4ff], pat: 2, fx: 'spark', tail: 'spade' },
  { name: 'Amber Wyrm', r: 2, body: 0xb8742a, belly: 0xf2d090, wing: 0xe09a3a, horn: 0x5a3a1a, eye: 0x3a1a08, egg: [0xd89a40, 0x7a4a18], pat: 0, fx: null, tail: 'club' },
  { name: 'Coral Drake', r: 2, body: 0xe0705a, belly: 0xffd0b8, wing: 0xff9a8a, horn: 0xfff0e0, eye: 0x2ad0c0, egg: [0xff8a78, 0xffe0d0], pat: 4, fx: 'water', tail: 'fin' },
  { name: 'Shadow Wyrm', r: 3, body: 0x1c1a24, belly: 0x4a4258, wing: 0x2e2840, horn: 0x8a7aa8, eye: 0xc03aff, egg: [0x24202e, 0x8a4aff], pat: 5, fx: 'shadow', tail: 'spade' },
  { name: 'Crystal Drake', r: 3, body: 0x8ad8e8, belly: 0xe8ffff, wing: 0xbff0ff, horn: 0xffffff, eye: 0xff5ad0, egg: [0xb8f0ff, 0xffffff], pat: 3, fx: 'sparkle', tail: 'crystal', metal: true },
  { name: 'Sunfire Drake', r: 3, body: 0xe8a020, belly: 0xfff0a0, wing: 0xff7a20, horn: 0xfff6d0, eye: 0xff3010, egg: [0xffc040, 0xff5a10], pat: 2, fx: 'fire', tail: 'flame' },
  { name: 'Aurora Dragon', r: 4, body: 0x2a8a7a, belly: 0xc8f0e0, wing: 0x5affc0, horn: 0xe0fff0, eye: 0xff70ff, egg: [0x3ac0a0, 0xb070ff], pat: 2, fx: 'aurora', tail: 'fin' },
  { name: 'Obsidian Dragon', r: 4, body: 0x141416, belly: 0x3a2018, wing: 0x2a0e08, horn: 0xff5a1a, eye: 0xff6a10, egg: [0x161616, 0xff4a10], pat: 6, fx: 'ember', tail: 'spade', lava: true },
  { name: 'Void Dragon', r: 5, body: 0x0a0614, belly: 0x2a1a4a, wing: 0x3a0a6a, horn: 0xc0a0ff, eye: 0xffffff, egg: [0x0a0418, 0xa050ff], pat: 5, fx: 'void', tail: 'crystal' },
  { name: 'Celestial Dragon', r: 5, body: 0xf0eada, belly: 0xffffff, wing: 0xffe8a0, horn: 0xffd040, eye: 0x40c0ff, egg: [0xfff8e8, 0xffd040], pat: 5, fx: 'celestial', tail: 'flame' },
];


// 16 strains of every base dragon = 256 kinds of egg. Strain 0 is the original; the others re-colour it,
// can swap its egg pattern and element, and sit higher up the rarity ladder.
// [name, tint, tint amount, rarity bump, pattern, element, extra]
const STRAINS = [
  ['', 0, 0, 0],
  ['Golden', 0xffcf4a, 0.55, 2, null, 'sparkle', { metal: true }],
  ['Ashen', 0x5a5650, 0.6, 0, 0, null],
  ['Rose', 0xff7aa8, 0.45, 0, 4, null],
  ['Twilight', 0x6a4aa8, 0.5, 1, 2, null],
  ['Verdant', 0x4aa04a, 0.45, 0, 1, null],
  ['Glacier', 0xbfe8ff, 0.55, 1, 3, 'frost'],
  ['Blazing', 0xe0401a, 0.5, 1, 2, 'fire'],
  ['Tidal', 0x1a8aa0, 0.5, 1, 1, 'water'],
  ['Thunder', 0x2a3460, 0.5, 2, 2, 'spark'],
  ['Bone', 0xe8e0c8, 0.6, 0, 0, null],
  ['Midnight', 0x0c0a14, 0.7, 2, 5, 'shadow'],
  ['Prism', null, 0, 2, 3, 'aurora', { metal: true, hue: 0.5 }],
  ['Solar', 0xffe070, 0.5, 3, 2, 'ember'],
  ['Phantom', 0xd8d0f0, 0.6, 3, 5, 'void'],
  ['Starborn', 0x101848, 0.6, 4, 5, 'celestial'],
];
// how many kinds each rarity holds (the 16 originals keep their own rarity)
const QUOTA = [60, 54, 50, 40, 30, 22];
function strainCol(c, st) {
  const k = new THREE.Color(c);
  if (st[6] && st[6].hue) { const h = {}; k.getHSL(h); k.setHSL((h.h + st[6].hue) % 1, Math.min(1, h.s * 1.2 + 0.15), h.l); }
  if (st[1] !== null && st[2]) k.lerp(new THREE.Color(st[1]), st[2]);
  return k.getHex();
}
export const SPECIES = [];
for (let v = 0; v < 16; v++) for (let b = 0; b < 16; b++) {
  const B = BASES[b], st = STRAINS[v];
  if (!v) { SPECIES.push({ ...B, base: b, strain: 0 }); continue; }
  SPECIES.push({ ...B, ...(st[6] || {}), hue: undefined, name: `${st[0]} ${B.name}`, base: b, strain: v,
    body: strainCol(B.body, st), belly: strainCol(B.belly, st), wing: strainCol(B.wing, st), horn: strainCol(B.horn, st),
    egg: [strainCol(B.egg[0], st), strainCol(B.egg[1], st)], pat: st[4] ?? B.pat, fx: st[5] || B.fx,
    score: B.r + st[3] * 1.6 + ((b * 7 + v * 13) % 16) / 40 });
}
{ // hand out rarities to the 240 new kinds by score, filling what the originals left of each quota
  const left = QUOTA.map((q, r) => q - BASES.filter(B => B.r === r).length);
  const order = SPECIES.filter(s => s.strain).sort((a, b) => a.score - b.score);
  let r = 0; for (const s of order) { while (left[r] <= 0) r++; s.r = r; left[r]--; delete s.score; }
}
// #257: the Impossible Dragon — pearl-white, colours shifting through its scales, a prism tail
SPECIES.push({ name: 'Impossible Dragon', r: 6, base: 16, strain: 0, impossible: true, body: 0xf4f0ff, belly: 0xffffff, wing: 0xe8d8ff, horn: 0xffffff, eye: 0xffffff,
  egg: [0xfaf6ff, 0x9a6aff], pat: 5, fx: 'aurora', tail: 'crystal', metal: true });

// How likely each rarity is. Luck pushes weight from common towards the rare end; deeper zones push harder.
export function rarityWeights(luck, zone = 1) {
  const z = 1 + Math.max(0, zone - 1) * 0.55;
  return RARITY.slice(0, 6).map((r, i) => r.w * Math.pow(luck, i * 0.9) * Math.pow(z, i * 0.75));
}
export function rarityOdds(luck, zone) { const w = rarityWeights(luck, zone), s = w.reduce((a, b) => a + b, 0); return w.map(x => x / s); }
export function rollEgg(luck, zone, rnd = Math.random) {
  if (rnd() < 1e-8 && rnd() < 1e-9) return { sp: IMPOSSIBLE, r: 6, shiny: false, hp: 100 };   // = IMPOSSIBLE_P
  const w = rarityWeights(luck, zone), s = w.reduce((a, b) => a + b, 0);
  let x = rnd() * s, r = 0; for (; r < w.length - 1; r++) { if ((x -= w[r]) < 0) break; }
  const pool = SPECIES.map((sp, i) => i).filter(i => SPECIES[i].r === r);
  const sp = pool[Math.floor(rnd() * pool.length)];
  const shiny = rnd() < Math.min(0.05, 0.004 * luck);
  return { sp, r, shiny, hp: 100 };
}

// ---------- eggs ----------
// A real egg profile (blunt bottom, narrower top), patterned in the shader so each species looks different.
const eggPts = []; for (let i = 0; i <= 24; i++) { const t = i / 24, a = t * Math.PI; const r = Math.sin(a) * (1 + 0.14 * Math.cos(a)); eggPts.push(new THREE.Vector2(Math.max(r, 1e-4) * 0.15, -Math.cos(a) * 0.21 + 0.21)); }
const eggGeo = new THREE.LatheGeometry(eggPts, 28);
export const EGG_H = 0.42;

export function makeEggMaterial(spec, shiny) {
  const uni = { cA: { value: new THREE.Color(spec.egg[0]) }, cB: { value: new THREE.Color(spec.egg[1]) }, pat: { value: spec.pat }, crack: { value: 0 }, glow: { value: new THREE.Color(RARITY[spec.r].col) }, glowK: { value: [0, 0.05, 0.12, 0.25, 0.45, 0.7, 1.2][spec.r] }, time: { value: 0 }, shiny: { value: shiny ? 1 : 0 }, wob: { value: 0 } };
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: spec.metal ? 0.18 : 0.42, metalness: spec.metal ? 0.25 : 0, clearcoat: 0.6, clearcoatRoughness: 0.35 });
  if (shiny) { m.metalness = 0.55; m.roughness = 0.2; m.iridescence = 1; }
  m.userData.uni = uni;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec3 cA, cB, glow; uniform float pat, crack, glowK, time, shiny; varying vec3 vOP;
      float hh(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
      float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x), mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x), f.y),
                   mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x), mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x), f.y), f.z); }
      float fbm(vec3 p){ return vn(p)*0.5 + vn(p*2.1)*0.3 + vn(p*4.3)*0.2; }`)
      .replace('#include <map_fragment>', `
        vec3 p = vOP * 10.0; float m = 0.0;
        if (pat < 0.5) m = smoothstep(0.62, 0.7, vn(p * 2.2)) + smoothstep(0.7, 0.75, vn(p * 5.0 + 3.0));            // speckles
        else if (pat < 1.5) m = smoothstep(0.35, 0.65, sin(vOP.y * 70.0 + fbm(p) * 6.0) * 0.5 + 0.5);                  // stripes
        else if (pat < 2.5) m = smoothstep(0.45, 0.6, sin(atan(vOP.z, vOP.x) * 3.0 + vOP.y * 30.0 + fbm(p * 0.8) * 5.0) * 0.5 + 0.5);   // swirl
        else if (pat < 3.5) { float f = abs(fract(vn(p * 1.8) * 4.0) - 0.5); m = smoothstep(0.1, 0.0, f) * 0.8 + vOP.y * 1.2; }   // facets / frost
        else if (pat < 4.5) { vec2 c = vec2(atan(vOP.z, vOP.x) * 4.0, vOP.y * 40.0); vec2 g = fract(c) - 0.5; m = smoothstep(0.3, 0.45, length(g)); } // scales
        else if (pat < 5.5) m = smoothstep(0.93, 0.97, vn(p * 6.0)) + smoothstep(0.5, 0.9, fbm(p * 0.6)) * 0.35;   // starry
        else { float f = abs(fbm(p * 1.4) - 0.5); m = smoothstep(0.05, 0.0, f); }                                     // lava veins
        m = clamp(m, 0.0, 1.0);
        vec3 col = mix(cA, cB, m);
        // cracks: dark jagged lines that spread as the egg gets hurt
        float cr = abs(fract(fbm(p * 1.2 + 7.0) * 5.0) - 0.5);
        float cracked = step(1.0 - crack, vn(p * 0.7 + 11.0)) * smoothstep(0.06, 0.0, cr);
        col = mix(col, vec3(0.05, 0.035, 0.02), cracked * 0.9);
        diffuseColor.rgb *= col;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float pulse = 0.65 + 0.35 * sin(time * 2.2 + vOP.y * 8.0);
        totalEmissiveRadiance += glow * glowK * pulse * (pat > 5.5 ? (1.0 - m) * 0.0 + m * 1.6 : 0.35);
        totalEmissiveRadiance += vec3(1.0, 0.85, 0.4) * cracked * crack * 0.6;
        totalEmissiveRadiance += vec3(1.0, 0.9, 0.5) * shiny * 0.12 * (0.5 + 0.5 * sin(time * 3.0 + vOP.y * 30.0));`);
  };
  return m;
}
const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
export function makeEgg(egg) {
  const spec = SPECIES[egg.sp];
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(eggGeo, makeEggMaterial(spec, egg.shiny)); mesh.castShadow = true; mesh.receiveShadow = true;
  g.add(mesh);
  // a halo in the rarity colour — rarer eggs shine further through the trees
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(RARITY[spec.r].col), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: [0.12, 0.18, 0.24, 0.3, 0.36, 0.42, 0.6][spec.r] }));
  halo.scale.setScalar(0.7 + spec.r * 0.14); halo.position.y = 0.2; g.add(halo);
  g.userData = { mesh, halo, egg };
  return g;
}
export function eggTick(g, time, crackK) {
  const u = g.userData.mesh.material.userData.uni; u.time.value = time; u.crack.value = crackK;
  g.userData.halo.material.opacity = (0.08 + g.userData.egg.r * 0.055) * (0.75 + 0.25 * Math.sin(time * 2.2));
}
// wild nest: a ring of twigs and a little moss for the egg to sit in
const twigMat = new THREE.MeshStandardMaterial({ color: 0x5a4028, roughness: 1 });
export function makeWildNest() {
  const g = new THREE.Group();
  const geos = [];
  for (let k = 0; k < 26; k++) {
    const a = k / 26 * Math.PI * 2 + Math.random() * 0.2, c = new THREE.CylinderGeometry(0.012, 0.016, 0.45 + Math.random() * 0.2, 4);
    c.rotateZ(Math.PI / 2); c.rotateY(-a + Math.PI / 2 + (Math.random() - 0.5) * 0.6); c.rotateX((Math.random() - 0.5) * 0.3);
    c.translate(Math.cos(a) * 0.22, 0.04 + Math.random() * 0.06, Math.sin(a) * 0.22);
    geos.push(c);
  }
  for (const c of geos) { const m = new THREE.Mesh(c, twigMat); m.castShadow = true; g.add(m); }
  const moss = new THREE.Mesh(new THREE.CircleGeometry(0.22, 14).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4d5e2a, roughness: 1 }));
  moss.position.y = 0.02; g.add(moss);
  return g;
}
