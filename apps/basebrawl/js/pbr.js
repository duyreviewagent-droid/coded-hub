// pbr.js — photo-scanned CC0 materials (Poly Haven, web/assets/tex/<name>/{diff,nor,arm}.jpg).
//   pbr(name, opts)       MeshStandardMaterial with colour, normal and roughness/AO maps; opts.tile = metres per repeat
//                         (world.js projects box UVs in world space so every wall has the same real scale)
//   opts.grey + opts.color  use the texture's detail only (greyscale, mean ~0.8) tinted by colour — paint, stained wood
//   texReady()            resolves when every texture asked for so far has loaded
import * as THREE from 'three';

const loader = new THREE.TextureLoader();
const texCache = new Map(), pending = new Set();
let anisotropy = 8;
export function setAnisotropy(a) { anisotropy = a; }

function track(p) { pending.add(p); p.finally(() => pending.delete(p)); return p; }
export function texReady() { return Promise.all([...pending]); }

export function ptex(name, kind, { grey = false } = {}) {
  const key = name + '/' + kind + (grey ? '/g' : '');
  if (texCache.has(key)) return texCache.get(key);
  const url = `assets/tex/${name}/${kind}.jpg`;
  let t;
  if (grey) {
    t = new THREE.Texture();
    track(new Promise(res => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
        const x = c.getContext('2d'); x.drawImage(img, 0, 0);
        const d = x.getImageData(0, 0, c.width, c.height), a = d.data;
        let sum = 0; for (let i = 0; i < a.length; i += 4) sum += a[i] * .3 + a[i + 1] * .59 + a[i + 2] * .11;
        const mean = sum / (a.length / 4), k = 205 / Math.max(1, mean);
        for (let i = 0; i < a.length; i += 4) { const l = Math.min(255, (a[i] * .3 + a[i + 1] * .59 + a[i + 2] * .11) * k); a[i] = a[i + 1] = a[i + 2] = l; }
        x.putImageData(d, 0, 0); t.image = c; t.needsUpdate = true; res();
      };
      img.onerror = () => res();
      img.src = url;
    }));
  } else {
    let done; track(new Promise(res => { done = res; }));
    t = loader.load(url, done, undefined, done);
  }
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  if (kind === 'diff') t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  return t;
}

const matCache = new Map();
export function pbr(name, o = {}) {
  const key = name + JSON.stringify(o);
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({
    map: ptex(name, 'diff', { grey: !!o.grey }),
    normalMap: ptex(name, 'nor'),
    roughnessMap: ptex(name, 'arm'),
    aoMap: o.ao === false ? null : ptex(name, 'arm'),
    aoMapIntensity: o.aoI ?? .9,
    color: o.color ?? 0xffffff,
    roughness: o.rough ?? 1,
    metalness: o.metal ?? 0,
    side: o.side ?? THREE.FrontSide,
  });
  if (o.metal) m.metalnessMap = ptex(name, 'arm');
  m.normalScale.set(o.ns ?? 1, o.ns ?? 1);
  m.userData.tile = o.tile ?? 2;
  m.name = 'pbr:' + name;
  matCache.set(key, m);
  return m;
}
