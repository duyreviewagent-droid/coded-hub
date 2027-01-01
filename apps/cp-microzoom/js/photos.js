'use strict';
// Real pictures. Every object can have a photo (web/img/<id>.jpg|png, listed in photos-manifest.js) that replaces
// its drawing. How the photo is shown depends on its kind:
//   lens   – a photo of a whole area (aerial view, skin, tissue): fills the circle, edge fades out softly
//   cut    – a cut-out PNG with transparent background (dog, hand, spacecraft, organisms)
//   space  – a photo on black space (galaxy, nebula): added as light, soft round edge
//   disc   – a micrograph: shown as a round microscope view with a soft edge
// Planets use real texture maps (img/tex) wrapped onto a lit globe.

const PHOTO = { imgs: {}, ready: 0, total: 0 };

function loadImage(src) {
  return new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
}
// prepared (masked) version of a photo, cached
function photoSprite(n, kind) {
  if (n._ph) return n._ph;
  const im = PHOTO.imgs[n.id]; if (!im) return null;
  const big = kind === 'lens' ? (n.photoPx || 2048) : 1024;
  const px = Math.min(big, Math.max(im.width, im.height));
  const cv = document.createElement('canvas'); cv.width = cv.height = px;
  const g = cv.getContext('2d');
  // cover-fit the photo into the square
  const k = Math.max(px / im.width, px / im.height);
  g.drawImage(im, (px - im.width * k) / 2, (px - im.height * k) / 2, im.width * k, im.height * k);
  const R = px / 2;
  if (kind === 'lens' || kind === 'disc' || kind === 'space') {
    g.save(); g.globalCompositeOperation = 'destination-in';
    const inner = kind === 'lens' ? 0.72 : kind === 'space' ? 0.55 : 0.86;
    const gr = g.createRadialGradient(R, R, R * inner, R, R, R * 0.995);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, px, px); g.restore();
  }
  if (kind === 'disc') { g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = px * 0.006; g.beginPath(); g.arc(R, R, R * 0.93, 0, TAU); g.stroke(); }
  n._ph = cv;
  return cv;
}
function drawPhoto(c, r, n) {
  const kind = n.photoKind || (PHOTO.imgs[n.id].src.endsWith('.png') ? 'cut' : 'disc');
  const s = photoSprite(n, kind);
  const k = n.photoK || 1;
  c.save();
  if (n.photoRot) c.rotate(n.photoRot);
  if (kind === 'space' || kind === 'light') c.globalCompositeOperation = 'lighter';
  // photoOff: where the object's centre sits in the picture (fractions of the picture, 0.5 = middle)
  if (n.photoOff) c.translate((0.5 - n.photoOff[0]) * 2 * r * k, (0.5 - n.photoOff[1]) * 2 * r * k);
  if (n.photoShadow) { c.save(); c.globalAlpha *= 0.35; c.filter = 'blur(' + Math.max(1, r * 0.03) + 'px) brightness(0)'; c.translate(r * 0.05, r * 0.06); blit(c, s, r * k); c.restore(); }
  blit(c, s, r * k);
  c.restore();
}

// ---------- planets from real texture maps ----------
const TEX = {};
function texSampler(name, w) {
  // read a texture map once (downsized to width w), give back a lon/lat → rgb lookup
  const key = name + w;
  if (TEX[key]) return TEX[key];
  const im = PHOTO.tex[name]; if (!im) return null;
  const h = w / 2, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); g.drawImage(im, 0, 0, w, h);
  return (TEX[key] = sampler(g.getImageData(0, 0, w, h)));
}
function freeTextures() { for (const k in TEX) delete TEX[k]; }
const GLOBE = {
  // node id → texture map + view settings
  earth: { tex: 'earth_daymap', clouds: 'earth_clouds', lon0: -85, lat0: 25, air: [110, 170, 255, 0.85], amb: 0.03 },
  moon: { tex: 'moon', amb: 0.04 },
  mars: { tex: 'mars', lon0: -100, lat0: 10, air: [240, 160, 120, 0.35] },
  mercury: { tex: 'mercury' },
  venus: { tex: 'venus_atmosphere', limb: 0.2 },
  jupiter: { tex: 'jupiter', lon0: -30, lat0: 3, limb: 0.35 },
  saturn: { tex: 'saturn', lat0: 20, limb: 0.3 },
  uranus: { tex: 'uranus', lat0: -10, limb: 0.25 },
  neptune: { tex: 'neptune', limb: 0.3 },
  sun: { tex: 'sun', flat: true, limb: 0.55, amb: 1 },
};
function texGlobe(n, px) {
  const G = GLOBE[n.id];
  const s = texSampler(G.tex, px >= 2048 ? 4096 : 2048); if (!s) return null;
  const cl = G.clouds ? texSampler(G.clouds, px >= 2048 ? 4096 : 2048) : null;
  return globeSprite(n, 't' + px, px, (lon, lat) => {
    let col = s(lon, lat);
    if (cl) {
      let a = cl(lon, lat)[0] / 255;
      // keep the sky clear over the Kansas town you zoom into
      const dh = Math.hypot(lon - HOME.lon, (lat - HOME.lat) * 1.3); if (dh < 9) a *= clamp((dh - 3) / 6, 0, 1);
      col = mix(col, [250, 252, 255], a * 0.95);
    }
    if (G.flat) col = col.map(v => Math.min(255, v * 1.15));
    return col;
  }, { lon0: G.lon0 || 0, lat0: G.lat0 || 0, air: G.air, amb: G.amb ?? 0.1, limb: G.limb, flat: G.flat, gamma: 0.85 });
}
// Saturn's rings from the real ring brightness/transparency strip
function ringSprite(n) {
  return sprite(n, 'rings', 2048, (g, R) => {
    const im = PHOTO.tex.saturn_ring_alpha; if (!im) return;
    const w = 1024, tc = document.createElement('canvas'); tc.width = w; tc.height = 1;
    const tg = tc.getContext('2d'); tg.drawImage(im, 0, 0, w, 1); const strip = tg.getImageData(0, 0, w, 1).data;
    const img = g.createImageData(2 * R, 2 * R), d = img.data, inner = 1.24 / 2.27;
    for (let j = 0; j < 2 * R; j++) for (let i = 0; i < 2 * R; i++) {
      const x = (i - R) / R, y = (j - R) / R, rr = Math.sqrt(x * x + y * y);
      if (rr < inner || rr > 1) continue;
      const u = Math.min(w - 1, ((rr - inner) / (1 - inner) * w) | 0), o = u * 4, idx = (j * 2 * R + i) * 4;
      d[idx] = strip[o]; d[idx + 1] = strip[o + 1]; d[idx + 2] = strip[o + 2]; d[idx + 3] = strip[o + 3];
    }
    g.putImageData(img, 0, 0);
  });
}

// ---------- load everything listed in the manifest ----------
async function loadPhotos(onProgress) {
  const list = Object.entries(typeof PHOTO_FILES !== 'undefined' ? PHOTO_FILES : {});
  const tex = typeof TEX_FILES !== 'undefined' ? TEX_FILES : [];
  PHOTO.total = list.length + tex.length; PHOTO.tex = {};
  await Promise.all([
    ...list.map(async ([id, src]) => { const im = await loadImage(src); if (im && W.nodes[id]) PHOTO.imgs[id] = im; else if (im) PHOTO.imgs[id] = im; PHOTO.ready++; onProgress && onProgress(); }),
    ...tex.map(async name => { const im = await loadImage('img/tex/' + name + (name.endsWith('alpha') ? '.png' : '.jpg')); if (im) PHOTO.tex[name] = im; PHOTO.ready++; onProgress && onProgress(); }),
  ]);
  // swap drawings for photos where we have them
  for (const n of W.list) {
    if (PHOTO.imgs[n.id] && !n.noPhoto) {
      const art = n.draw; n.drawArt = art;
      n.draw = (c, r, t, nn, T) => { if (n.photoUnder) art(c, r, t, nn, T); drawPhoto(c, r, n); if (n.over) n.over(c, r, t, nn, T); };
      n.hasPhoto = true;
    } else if (GLOBE[n.id] && PHOTO.tex[GLOBE[n.id].tex]) {
      const art = n.draw; n.drawArt = art;
      n.draw = (c, r, t, nn, T) => {
        const s = texGlobe(n, r > 380 ? 2048 : 1024);
        if (!s) return art(c, r, t, nn, T);
        if (n.globeUnder) n.globeUnder(c, r, t);
        blit(c, s, r);
        if (n.globeOver) n.globeOver(c, r, t);
      };
      n.hasPhoto = true;
    }
  }
}
