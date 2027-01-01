// avatar.js — the blocky player figure (classic block-person build: cylinder head, box torso, box arms and legs),
// held-item models (gear.js), walk/jump/aim/swing animation, name tag + health bar, and falling apart when knocked out.
// The figure faces +z. Feet are at root.position. Blocky on purpose, but with bevelled edges and real fabric/skin materials.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { faceTex, labelTex } from './tex.js';
import { itemModel, itemIcon, itemIconURL, gearKey } from './gear.js';
export { itemModel, itemIcon, itemIconURL, gearKey };

export const STUD = .345;
const S = STUD;
const rbox = (w, h, d, r = .03, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, r);
function roundedCyl(R, h, b, seg = 32) {   // cylinder with rounded rims (lathe)
  const p = [new THREE.Vector2(0, -h / 2)];
  for (let i = 0; i <= 6; i++) { const a = -PI2 / 4 + i / 6 * PI2 / 4; p.push(new THREE.Vector2(R - b + Math.cos(a) * b, -h / 2 + b + Math.sin(a) * b)); }
  for (let i = 0; i <= 6; i++) { const a = i / 6 * PI2 / 4; p.push(new THREE.Vector2(R - b + Math.cos(a) * b, h / 2 - b + Math.sin(a) * b)); }
  p.push(new THREE.Vector2(0, h / 2));
  return new THREE.LatheGeometry(p, seg);
}
const PI2 = Math.PI * 2;
// box-projected UVs in metres, so fabric tiles at its real size on every face
function boxUV(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ax >= ay && ax >= az) uv.setXY(i, p.getZ(i), p.getY(i)); else if (ay >= az) uv.setXY(i, p.getX(i), p.getZ(i)); else uv.setXY(i, p.getX(i), p.getY(i));
  }
  uv.needsUpdate = true; return geo;
}
const GEO = {
  torso: rbox(2 * S, 2 * S, 1 * S, .035), limb: rbox(1 * S * .98, 2 * S, 1 * S * .98, .032),
  sleeve: rbox(1.03 * S, .8 * S, 1.03 * S, .03), shoe: rbox(1.0 * S, .3 * S, 1.12 * S, .035), belt: rbox(2.02 * S, .17 * S, 1.02 * S, .02, 2),
  buckle: rbox(.28 * S, .14 * S, .04, .008, 2),
  head: roundedCyl(.62 * S, 1.15 * S, .09 * S), face: new THREE.CylinderGeometry(.625 * S, .625 * S, 1.0 * S, 16, 1, true, -1.05, 2.1),
};
GEO.limb.translate(0, -S, 0);   // pivot at the top (shoulder / hip)
for (const k of ['torso', 'limb', 'sleeve', 'belt']) boxUV(GEO[k]);
GEO.shoe.translate(0, -2 * S + .15 * S - .005, .06 * S);

// fabric textures (Poly Haven CC0, grey detail maps tinted by the material colour)
const FAB = {};
function fabric(id, rep) {
  if (FAB[id]) return FAB[id];
  const L = new THREE.TextureLoader(), base = new URL('../assets/tex/fabric/', import.meta.url).href;
  const t = (f, srgb) => { const x = L.load(base + id + f); x.wrapS = x.wrapT = id === 'denim_fabric' ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping; x.repeat.set(rep, rep); x.anisotropy = 4; if (srgb) x.colorSpace = THREE.SRGBColorSpace; return x; };
  return (FAB[id] = { map: t('_diff.jpg', true), normalMap: t('_nor.jpg'), roughnessMap: t('_rough.jpg') });
}
const lighten = (c, k) => new THREE.Color(c).lerp(new THREE.Color(0xffffff), k);
const SKINS = [0xf5cd9a, 0xe0ac7a, 0xc68a5a, 0x9a6440, 0x6a4028, 0xf8d25a];
const PANTS = [0x2a3a5a, 0x3a3a3a, 0x1f4a2a, 0x5a4030, 0x223050, 0x6a6a70];
export function randomLook(rand, team) {
  return { skin: SKINS[(rand() * SKINS.length) | 0], shirt: team, pants: PANTS[(rand() * PANTS.length) | 0], face: (rand() * 5) | 0, hat: (rand() * 7) | 0, hatColor: [0x222222, 0xd83a3a, 0x3a6ad8, 0xf0f0f0, 0x2a8a4a, 0x8a5a2a][(rand() * 6) | 0] };
}

const matCache = new Map();
function mat(c, o = {}) { const k = c + JSON.stringify(o); if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .62, metalness: 0 }, o))); return matCache.get(k); }
export function iconModelFor(it) { return it.type === 'throw' ? 'grenade' : it.type; }

// ---------------- avatar ----------------
export class Avatar {
  constructor(look, name = '', color = 0xffffff) {
    this.look = look;
    const root = this.root = new THREE.Group();
    const body = this.body = new THREE.Group(); root.add(body);
    // per-avatar materials (invisibility fades them individually)
    const J = fabric('cotton_jersey', 3.8), D = fabric('denim_fabric', 6);
    const skin = new THREE.MeshPhysicalMaterial({ color: look.skin, roughness: .52, metalness: 0, sheen: .35, sheenRoughness: .6, sheenColor: lighten(look.skin, .25), clearcoat: .05, clearcoatRoughness: .6 });
    const shirt = new THREE.MeshPhysicalMaterial({ color: look.shirt, ...J, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(.8, .8), sheen: .7, sheenRoughness: .75, sheenColor: lighten(look.shirt, .45) });
    const pants = new THREE.MeshPhysicalMaterial({ color: lighten(look.pants, .12), ...D, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(.9, .9), sheen: .4, sheenRoughness: .8, sheenColor: lighten(look.pants, .5) });
    const shoeC = [0x1c1c1e, 0xe6e4df, 0x4a3020, 0x2a2e38][((look.pants >> 3) + (look.skin >> 5)) & 3];
    const shoe = new THREE.MeshStandardMaterial({ color: shoeC, roughness: .55, metalness: 0 });
    const belt = new THREE.MeshStandardMaterial({ color: 0x2a1c12, roughness: .5, metalness: 0 });
    const buckle = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: .28, metalness: 1 });
    const face = new THREE.MeshStandardMaterial({ map: faceTex(look.face), transparent: true, roughness: .55, depthWrite: false });
    this.mats = { skin, shirt, pants, shoe, belt, buckle, face };
    for (const m of Object.values(this.mats)) m.envMapIntensity = 1;
    const legH = 2 * S, torsoH = 2 * S;
    const mk = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o; };
    this.legL = mk(GEO.limb, pants, -.5 * S, legH, 0); this.legR = mk(GEO.limb, pants, .5 * S, legH, 0);
    for (const l of [this.legL, this.legR]) l.add(mk(GEO.shoe, shoe, 0, 0, 0));
    this.torso = mk(GEO.torso, shirt, 0, legH + torsoH / 2, 0);
    this.torso.add(mk(GEO.belt, belt, 0, -S + .085 * S, 0)); this.torso.add(mk(GEO.buckle, buckle, 0, -S + .085 * S, .51 * S + .012));
    this.armL = mk(GEO.limb, skin, 1.5 * S, legH + torsoH, 0);
    this.armR = mk(GEO.limb, skin, -1.5 * S, legH + torsoH, 0);
    // short sleeves in the shirt colour
    for (const a of [this.armL, this.armR]) a.add(mk(GEO.sleeve, shirt, 0, -.4 * S + .005, 0));
    this.head = new THREE.Group(); this.head.position.set(0, legH + torsoH + .02, 0);
    const hm = mk(GEO.head, skin, 0, .575 * S, 0); this.head.add(hm);
    const fm = new THREE.Mesh(GEO.face, face); fm.position.y = .575 * S; this.head.add(fm);
    this._hat(look);
    body.add(this.legL, this.legR, this.torso, this.armL, this.armR, this.head);
    this.parts = [this.legL, this.legR, this.torso, this.armL, this.armR, this.head];
    // hand socket at the end of the right arm
    this.hand = new THREE.Group(); this.hand.position.set(0, -2 * S + .05, .02); this.armR.add(this.hand);
    this.handL = new THREE.Group(); this.handL.position.set(0, -2 * S + .05, .02); this.armL.add(this.handL);
    // name tag + health bar
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex(name, '#' + new THREE.Color(color).getHexString()), depthTest: true, transparent: true }));
    this.tag.scale.set(2.2, .55, 1); this.tag.position.y = 2.55; root.add(this.tag);
    const barBg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x000000, opacity: .55, transparent: true }));
    barBg.scale.set(1.2, .1, 1); barBg.position.y = 2.25; root.add(barBg); this.barBg = barBg;
    const bar = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x4ade55 }));
    bar.center.set(0, .5); bar.scale.set(1.16, .07, 1); bar.position.set(-.58, 2.25, 0); root.add(bar); this.bar = bar;
    const sbar = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x5ab8ff }));
    sbar.center.set(0, .5); sbar.scale.set(0, .05, 1); sbar.position.set(-.58, 2.33, 0); root.add(sbar); this.sbar = sbar;
    this.phase = 0; this.swingT = 0; this.throwT = 0; this.recoil = 0; this.itemKey = null; this.landT = 0;
  }
  _hat(look) {
    const J = fabric('cotton_jersey', 3.8);
    const cloth = new THREE.MeshPhysicalMaterial({ color: look.hatColor, ...J, roughness: 1, sheen: .6, sheenRoughness: .7, sheenColor: lighten(look.hatColor, .4) });
    const felt = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: .9 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xf2c25a, metalness: 1, roughness: .2 });
    const shell = new THREE.MeshPhysicalMaterial({ color: 0xf0f0f0, roughness: .25, clearcoat: 1, clearcoatRoughness: .15 });
    const hair = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: .75 });
    Object.assign(this.mats, { hcloth: cloth, hfelt: felt, hgold: gold, hshell: shell, hair });
    const y = 1.15 * S;
    const add = (geo, x, yy, z, m = cloth) => { const o = new THREE.Mesh(geo, m); o.position.set(x, yy, z); o.castShadow = true; this.head.add(o); return o; };
    switch (look.hat) {
      case 1: add(roundedCyl(.66 * S, .38 * S, .1 * S), 0, y + .05, 0); add(rbox(.9 * S, .05, .55 * S, .02, 2), 0, y - .02, .55 * S); break;          // cap
      case 2: add(roundedCyl(.45 * S, 1 * S, .04 * S), 0, y + .5 * S, 0, felt); add(roundedCyl(.8 * S, .06, .02), 0, y + .02, 0, felt); add(new THREE.CylinderGeometry(.455 * S, .455 * S, .14 * S, 28, 1, true), 0, y + .14 * S, 0, new THREE.MeshStandardMaterial({ color: 0x6a1a1a, roughness: .6 })); break; // top hat
      case 3: add(new THREE.SphereGeometry(.68 * S, 24, 12, 0, PI2, 0, Math.PI / 2), 0, y - .2 * S, 0); add(roundedCyl(.69 * S, .25 * S, .08 * S), 0, y - .2 * S, 0); add(new THREE.SphereGeometry(.15 * S, 12, 8), 0, y + .55 * S, 0, new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 1 })); break;  // beanie
      case 4: add(rbox(1.3 * S, .5 * S, 1.3 * S, .06), 0, y + .05, -.05, hair); add(rbox(1.3 * S, .8 * S, .3 * S, .05), 0, y - .25 * S, -.55 * S, hair); break; // block hair
      case 5: add(new THREE.CylinderGeometry(.55 * S, .5 * S, .35 * S, 8, 1, true), 0, y + .05, 0, gold); for (let i = 0; i < 8; i++) add(new THREE.ConeGeometry(.08 * S, .3 * S, 4), Math.cos(i / 8 * 6.28) * .52 * S, y + .3 * S - .05, Math.sin(i / 8 * 6.28) * .52 * S, gold); break; // crown
      case 6: add(roundedCyl(.7 * S, .3 * S, .06 * S), 0, y - .3 * S, 0, shell); add(new THREE.SphereGeometry(.68 * S, 24, 10, 0, PI2, 0, Math.PI / 2), 0, y - .2 * S, 0, shell); break; // helmet
      default: break;
    }
    for (const m of [cloth, felt, gold, shell, hair]) m.envMapIntensity = 1;
  }
  setItem(it) {
    const key = it ? it.id : null; if (key === this.itemKey) return; this.itemKey = key;
    if (this.held) this.hand.remove(this.held);
    this.held = it ? itemModel(it) : null; this.item = it;
    if (this.held) { this.hand.add(this.held); this.held.visible = !(this._inv > .5); }
  }
  setHealth(hp, max, shield) {
    const f = Math.max(0, hp / max); this.bar.scale.x = 1.16 * f;
    this.bar.material.color.setHex(f > .5 ? 0x4ade55 : f > .25 ? 0xf2c12e : 0xe23b3b);
    this.sbar.scale.x = 1.16 * Math.min(1, shield / 100);
  }
  showTag(v) { this.tag.visible = this.bar.visible = this.barBg.visible = this.sbar.visible = v; }
  swing() { this.swingT = 1; }
  throwAnim() { this.throwT = 1; }
  kick(k = 1) { this.recoil = Math.min(1, this.recoil + k); }
  // speed m/s, onGround, pitch (rad, + looks up), dt
  animate(dt, speed, onGround, pitch, vy = 0) {
    const run = Math.min(1, speed / 7);
    this.phase += dt * (4 + speed * 1.3);
    const sw = Math.sin(this.phase) * .9 * run;
    let lL = sw, lR = -sw, aL = -sw * .8, aR = sw * .8;
    if (!onGround) { lL = .5; lR = -.35; aL = -2.6; aR = -2.6; }
    this.landT = Math.max(0, this.landT - dt * 4);
    const it = this.item, t = it ? it.type : null;
    // right arm: aim forward when holding a weapon (classic tool pose)
    if (it) {
      const aimX = -Math.PI / 2 - pitch;
      aR = aimX + this.recoil * .35;
      if (t === 'melee' || it.model === 'bat') {
        if (this.swingT > 0) { const k = 1 - this.swingT; aR = -2.8 + k * 3.4; }
        else aR = -1.25 - pitch * .5;
      }
      if (this.throwT > 0) { const k = 1 - this.throwT; aR = -3 + k * 2.6; }
      if (['rifle', 'sniper', 'shotgun', 'launcher', 'minigun', 'flamer', 'laser', 'smg'].includes(it.model) && this.throwT <= 0) aL = aimX + .05 + this.recoil * .3;
    }
    this.swingT = Math.max(0, this.swingT - dt * 4.5); this.throwT = Math.max(0, this.throwT - dt * 4); this.recoil = Math.max(0, this.recoil - dt * 6);
    const k = Math.min(1, dt * 14);
    this.legL.rotation.x += (lL - this.legL.rotation.x) * k; this.legR.rotation.x += (lR - this.legR.rotation.x) * k;
    this.armL.rotation.x += (aL - this.armL.rotation.x) * k; this.armR.rotation.x += (aR - this.armR.rotation.x) * Math.min(1, dt * 22);
    this.armL.rotation.z = it && this.armL.rotation.x < -1 ? .35 : -.05; this.armR.rotation.z = .05;
    this.head.rotation.x = -pitch * .4;
    this.body.position.y = onGround ? Math.abs(Math.sin(this.phase)) * .05 * run - this.landT * .12 : 0;
  }
  // knocked out: hand back loose parts (world space) with velocities for fx to simulate
  breakApart(scene, impulse) {
    const out = [];
    this.root.updateMatrixWorld(true);
    for (const p of this.parts) {
      const wp = new THREE.Vector3(), wq = new THREE.Quaternion(), ws = new THREE.Vector3();
      p.matrixWorld.decompose(wp, wq, ws);
      const clone = p.clone(true);
      clone.position.copy(wp); clone.quaternion.copy(wq);
      scene.add(clone);
      const v = new THREE.Vector3((Math.random() - .5) * 4, 3 + Math.random() * 3, (Math.random() - .5) * 4).add(impulse);
      out.push({ obj: clone, v, w: new THREE.Vector3((Math.random() - .5) * 10, (Math.random() - .5) * 10, (Math.random() - .5) * 10), t: 0 });
    }
    return out;
  }
  setInvisible(a) { // 0 visible … 1 nearly invisible
    this._inv = a;
    for (const [k, m] of Object.entries(this.mats)) { m.transparent = a > 0 || k === 'face'; m.opacity = 1 - a * .92; m.depthWrite = !(a > 0) && k !== 'face'; }
    if (this.held) this.held.visible = a <= .5;
    this.showTag(a < .5);
  }
}
