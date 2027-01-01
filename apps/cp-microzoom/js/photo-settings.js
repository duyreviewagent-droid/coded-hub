'use strict';
// How each real photo is shown (see photos.js), plus fixes that line the world up with the real pictures.
const PS = (id, o) => { if (W.nodes[id]) Object.assign(W.nodes[id], o); };

// ---- space photos on black: added as light. photoK = how much bigger than the object the picture frame is ----
for (const [id, k] of Object.entries({ jades: 2, virgoCluster: 1.1, m87: 1.3, milkyWay: 1.12, andromeda: 1.25, triangulum: 1.3, lmc: 1.3, smc: 1.3, pillars: 1.15, crab: 1.25, orion: 1.2, pleiades: 1.3, betelgeuse: 3.2, m87bh: 4.6, sgrA: 4.6 })) PS(id, { photoKind: 'space', photoK: k });
PS('sunspot', { photoKind: 'disc', photoK: 1.15 });
PS('grs', { photoKind: 'disc', photoK: 1.5 });
PS('olympus', { photoKind: 'disc', photoK: 1.2 });
PS('apollo11', { photoKind: 'disc', photoK: 1.15 });
PS('pluto', { photoKind: 'light', photoK: 1.03 });
PS('europa', { photoKind: 'light', photoK: 1.03 });

// ---- real aerial imagery (USGS), each picture exactly as wide as the place ----
for (const id of ['plains', 'county', 'city', 'park']) PS(id, { photoKind: 'lens', photoPx: 2048 });
PS('park', { photoK: 3 }); // the park photo also shows the streets around it (1.2 km), so zooming in stays sharp

// the park's things go where they really are in the photo
PS('lawn', { x: 0.27, y: -0.67 });                 // the big open lawn at the top
PS('tree', { x: 0.6, y: -0.68, size: 20 });         // a real tree crown

// there's no pond in this park — the pond-water microbes come from the Kansas River just east of it
{
  const pond = W.nodes.pond;
  Object.assign(pond, {
    parentId: 'city', x: 0.367, y: 0.006, size: 150,
    name: 'Kansas River', kind: 'River', bg: '#8a7a58', photoKind: 'lens', photoPx: 512, lens: true, maxR: 8,
    where: 'Flowing past Manhattan, Kansas. (Real aerial imagery, USGS.)', aka: ['river', 'water', 'kansas river', 'kaw', 'pond'],
    facts: ['The Kansas River (locals call it "the Kaw") flows 238 km east to join the Missouri River at Kansas City.', 'It\'s brown because it carries lots of fine soil washed off the prairie.', 'One drop of river water can hold thousands of tiny living things.', 'The trees along the bank are mostly cottonwoods, which love wet ground.'],
  });
  const drop = W.nodes.drop; drop.x = 0.25; drop.y = 0.35;
  Object.assign(drop, { name: 'Drop of river water', where: 'Scooped from the Kansas River.' });
}

// ---- globes with real texture maps: extra layers ----
PS('earth', { globeUnder: (c, r) => { c.globalCompositeOperation = 'lighter'; glow(c, 0, 0, r * 1.1, [80, 150, 255], 0.35); c.globalCompositeOperation = 'source-over'; } });
PS('sun', {
  globeUnder: (c, r, t) => {
    c.globalCompositeOperation = 'lighter';
    glow(c, 0, 0, r * 2.2, [255, 150, 50], 0.25); glow(c, 0, 0, r * 1.35, [255, 200, 110], 0.5);
    c.globalCompositeOperation = 'source-over';
  },
});
PS('saturn', {
  globeUnder: (c, r) => saturnRings(c, r, false),
  globeOver: (c, r) => saturnRings(c, r, true),
});
function saturnRings(c, r, front) {
  const s = ringSprite(W.nodes.saturn); if (!s) return;
  c.save(); c.scale(1, 0.36);
  c.beginPath(); front ? c.rect(-r * 2.4, 0, r * 4.8, r * 2.4 / 0.36) : c.rect(-r * 2.4, -r * 2.4 / 0.36, r * 4.8, r * 2.4 / 0.36); c.clip();
  blit(c, s, r * 2.27);
  c.restore();
}

// ---- the picnic: real photo textures and cut-out photos ----
PS('person', { photoKind: 'cut', photoK: 0.97, photoShadow: true, hitK: 0.5 });
PS('dog', { photoKind: 'cut', photoK: 0.95, photoShadow: true, photoRot: -0.3 });
PS('flower', { photoKind: 'cut', photoK: 1.05 });
PS('bee', { photoKind: 'cut', photoK: 1.1 });
PS('ant', { photoKind: 'cut', photoK: 1.05, photoRot: 0.8 });
PS('leaf', { photoKind: 'cut', photoK: 1.05, photoRot: -0.5 });
PS('tree', { photoKind: 'cut', photoK: 1.05, photoShadow: true });
// her right hand (image left). The close-up hand photo fades in as you zoom towards it
PS('hand', { x: -0.646, y: -0.239, size: 0.17, photoKind: 'cut', photoK: 1.5, photoOff: [0.6, 0.66], photoRot: 0.5, photoShadow: true, fadeIn: [0.05, 0.2] });
// the ring lies on the blanket next to the hand (the real photo is a ring seen from the side, not on a finger)
PS('ring', { parentId: 'lawn', x: -0.17, y: 0.02, photoKind: 'cut', photoK: 1.05, photoShadow: true, where: 'Lying on the picnic blanket — someone took it off.' });
{
  const lawn = W.nodes.lawn;
  lawn.noPhoto = true; lawn.maxR = 60;
  const drawn = lawn.draw;
  lawn.draw = (c, r, t, n) => {
    const grass = PHOTO.imgs.grass, blanket = PHOTO.imgs.blanket;
    if (!grass || !blanket) return drawn(c, r, t, n);
    const S = r / 6; // pixels per metre
    // match the grass to the colour of this spot in the park's aerial photo, so the lawn melts in
    if (!lawn._tint && PHOTO.imgs.park) {
      const im = PHOTO.imgs.park, cv = document.createElement('canvas'); cv.width = cv.height = 1;
      const g = cv.getContext('2d'), px = im.width * (0.5 + lawn.x / 3 / 2), py = im.height * (0.5 + lawn.y / 3 / 2), w = im.width * 0.004;
      g.drawImage(im, px - w, py - w, 2 * w, 2 * w, 0, 0, 1, 1);
      const d = g.getImageData(0, 0, 1, 1).data; lawn._tint = [d[0], d[1], d[2]];
      const cg = document.createElement('canvas'); cg.width = cg.height = 1; const gg = cg.getContext('2d'); gg.drawImage(grass, 0, 0, 1, 1);
      const m = gg.getImageData(0, 0, 1, 1).data; lawn._gain = [d[0] / m[0], d[1] / m[1], d[2] / m[2]];
    }
    c.save(); if (r < md() * 1.5) { c.beginPath(); c.arc(0, 0, r, 0, TAU); c.clip(); }
    // grass: one texture tile ≈ 1.6 m of lawn
    lawn._gp = lawn._gp || c.createPattern(grass, 'repeat');
    const k = 1.6 * S / grass.width;
    lawn._gp.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]));
    c.fillStyle = lawn._gp; c.fillRect(-r, -r, 2 * r, 2 * r);
    if (lawn._tint) { c.globalAlpha = 0.45; c.fillStyle = rgba(lawn._tint); c.fillRect(-r, -r, 2 * r, 2 * r); c.globalAlpha = 1; } // blend towards the aerial photo's colour
    // blanket (2 × 2.4 m) with a soft shadow
    c.save();
    const bw = 1.0 * S, bh = 1.2 * S;
    c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(-bw + S * 0.03, -bh + S * 0.04, bw * 2, bh * 2);
    lawn._bp = lawn._bp || c.createPattern(blanket, 'repeat');
    const kb = 0.9 * S / blanket.width;
    lawn._bp.setTransform(new DOMMatrix([kb, 0, 0, kb, 0, 0]));
    c.fillStyle = lawn._bp; c.fillRect(-bw, -bh, bw * 2, bh * 2);
    const sh = c.createLinearGradient(-bw, -bh, bw, bh); sh.addColorStop(0, 'rgba(255,255,255,0.08)'); sh.addColorStop(0.5, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.12)');
    c.fillStyle = sh; c.fillRect(-bw, -bh, bw * 2, bh * 2);
    c.restore();
    c.restore();
    if (r < md() * 2) rim(c, r, lawn._tint || [96, 124, 66], 0.62);
  };
}

// line things up with the real texture maps
PS('grs', { x: -0.264, y: 0.4 });        // where the Great Red Spot is in the Jupiter map
PS('olympus', { x: -0.532, y: -0.167 }); // Olympus Mons (18°N, 134°W) on the Mars map
// close-up photos of things that the planet's own map already shows: only fade in once you zoom towards them
for (const id of ['grs', 'olympus', 'sunspot', 'apollo11']) PS(id, { fadeIn: [0.12, 0.32] });

// ---- microscope pictures ----
for (const id of ['skin', 'tissue', 'leafSurface']) PS(id, { photoKind: 'lens', photoPx: 1024 });
for (const id of ['hair', 'dustMite', 'cell', 'mitochondrion', 'nucleus', 'dna', 'rbc', 'bacterium', 'phage', 'drop', 'diatom', 'plantCell', 'chloroplast', 'pollen']) PS(id, { photoKind: 'disc' });

// put things on the matching spots in the photos
PS('nucleus', { x: 0.05, y: 0.52, size: 8e-6 });      // the cyan nucleus in the cell photo
PS('mitochondrion', { x: -0.22, y: -0.14 });          // among the yellow mitochondria
PS('ribosome', { x: 0.12, y: -0.25 });
PS('water', { x: 0.3, y: 0.2 });
PS('chromosome', { x: 0.4, y: -0.02, fadeIn: [0.1, 0.3] }); // over the dark chromatin in the nucleus photo
PS('dna', { size: 4.2e-9, photoK: 1 });               // the photo shows about one turn of the helix (2 nm wide)
PS('carbon', { x: 0.13, y: -0.45 });                  // a black (carbon) ball in the model

// microscope close-ups only appear once you zoom towards them (the parent's own photo shows the area first)
for (const n of W.list) {
  const parentHasPhoto = n.parentId && typeof PHOTO_FILES !== 'undefined' && PHOTO_FILES[n.parentId];
  if (parentHasPhoto && PHOTO_FILES[n.id] && n.photoKind === 'disc' && !n.fadeIn) n.fadeIn = [0.1, 0.3];
}
PS('chromosome', { maxR: 3 });
