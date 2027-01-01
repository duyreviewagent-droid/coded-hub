'use strict';
// SPACE: observable universe → superclusters → galaxies → stars → the Solar System.
// Sizes are diameters in metres. Positions are in parent radii (x right, y down).
const LY = 9.4607e15, AU = 1.496e11;

N('universe', null, 0, 0, { maxR: 2.5,
  name: 'Observable Universe', kind: 'Everything we can see', size: 8.8e26, bg: '#000', zone: 'space', ext: 1.05, fit: 0.44,
  where: 'All of it. You are somewhere in the very middle (everyone is!).',
  aka: ['cosmos', 'space', 'big bang', 'cmb', 'cosmic web'],
  facts: [
    'About 93 billion light-years across. Light from the edge has been travelling for 13.8 billion years to reach us.',
    'It holds roughly 2 trillion galaxies — more than the number of grains of sand on all of Earth\'s beaches is a common comparison (and it\'s close!).',
    'Galaxies are strung along a giant "cosmic web" of glowing filaments, with enormous empty voids in between.',
    'The glowing edge is the Cosmic Microwave Background: light released 380,000 years after the Big Bang, when the universe first became see-through.',
    'Only about 5% of the universe is normal matter. About 27% is invisible "dark matter" and 68% is mysterious "dark energy".',
    'Space is still stretching, and the stretching is speeding up.'
  ],
  draw(c, r, t, n) {
    const s = sprite(n, 'web', 1600, (g, R) => {
      const Rn = rng(11), pts = [];
      for (let i = 0; i < 190; i++) { const a = Rn() * TAU, d = Math.sqrt(Rn()) * R * 0.9; pts.push([Math.cos(a) * d, Math.sin(a) * d, Rn()]); }
      g.globalCompositeOperation = 'lighter';
      const done = new Set();
      for (let i = 0; i < pts.length; i++) {
        const near = pts.map((q, j) => [Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), j]).sort((a, b) => a[0] - b[0]).slice(1, 4);
        for (const [dist, j] of near) {
          const key = Math.min(i, j) + ':' + Math.max(i, j); if (done.has(key)) continue; done.add(key);
          const p = pts[i], q = pts[j], steps = dist / 1.3, nx = -(q[1] - p[1]) / dist, ny = (q[0] - p[0]) / dist, bend = (Rn() - 0.5) * dist * 0.3;
          for (let k = 0; k < steps; k++) {
            const u = k / steps, w = Math.sin(u * Math.PI) * bend;
            const x = lerp(p[0], q[0], u) + nx * w + (Rn() - 0.5) * 6, y = lerp(p[1], q[1], u) + ny * w + (Rn() - 0.5) * 6;
            const col = Rn() < 0.5 ? [150, 110, 255] : [255, 160, 110];
            g.fillStyle = rgba(col, 0.12 + Rn() * 0.2); g.fillRect(x, y, 1.6, 1.6);
          }
        }
      }
      for (let k = 0; k < 3; k++) { g.strokeStyle = `rgba(255,140,80,${0.05 + k * 0.03})`; g.lineWidth = 30 - k * 9; g.beginPath(); g.arc(0, 0, R * 0.96, 0, TAU); g.stroke(); }
      for (const p of pts) glow(g, p[0], p[1], 6 + p[2] * 22, p[2] > 0.5 ? [255, 200, 160] : [190, 160, 255], 0.35);
      for (let i = 0; i < 9000; i++) { const a = Rn() * TAU, d = Math.sqrt(Rn()) * R * 0.92; g.fillStyle = `rgba(200,190,255,${Rn() * 0.18})`; g.fillRect(Math.cos(a) * d, Math.sin(a) * d, 1, 1); }
      // the cosmic microwave background, a speckled glowing shell
      for (let i = 0; i < 60000; i++) {
        const a = Rn() * TAU, d = R * (0.925 + Rn() * 0.07), v = noise(Math.cos(a) * 40 + 50, Math.sin(a) * 40 + 50);
        const col = v > 0.6 ? [255, 90, 40] : v > 0.45 ? [255, 200, 60] : v > 0.3 ? [60, 160, 255] : [20, 60, 200];
        g.fillStyle = rgba(col, 0.1); g.fillRect(Math.cos(a) * d, Math.sin(a) * d, 3, 3);
      }
    });
    blit(c, s, r);
  }
});

N('herculesWall', 'universe', 0.15, 0.15, {
  name: 'Hercules–Corona Borealis Great Wall', kind: 'Biggest known structure', size: 9.5e25, marker: true, nolabelSmall: true,
  where: 'About 10 billion light-years away.', aka: ['great wall', 'largest structure'],
  facts: ['A huge wall of galaxy clusters about 10 billion light-years long — possibly the largest structure in the universe.', 'It was found in 2013 by mapping where gamma-ray bursts happen.', 'It is so big that some scientists argued it shouldn\'t be able to exist.'],
  draw(c, r) { c.globalCompositeOperation = 'lighter'; c.save(); c.rotate(-0.6); c.scale(1, 0.25); glow(c, 0, 0, r, [200, 150, 255], 0.35); c.restore(); }
});
N('sloanWall', 'universe', -0.02, 0.013, {
  name: 'Sloan Great Wall', kind: 'Galaxy wall', size: 1.3e25, marker: true,
  where: 'About 1 billion light-years away.',
  facts: ['A sheet of galaxies about 1.4 billion light-years long.', 'Found in 2003 by the Sloan Digital Sky Survey, which mapped millions of galaxies.'],
  draw(c, r) { c.globalCompositeOperation = 'lighter'; c.save(); c.rotate(0.3); c.scale(1, 0.3); glow(c, 0, 0, r, [160, 180, 255], 0.4); c.restore(); }
});
N('shapley', 'universe', 0.013, -0.009, {
  name: 'Shapley Supercluster', kind: 'Supercluster', size: 4e24, marker: true,
  where: 'About 650 million light-years away.',
  facts: ['The biggest crowd of galaxies near us — over 8,000 galaxies.', 'Its gravity tugs on our whole region of space, along with the Great Attractor.'],
  draw(c, r) { c.globalCompositeOperation = 'lighter'; glow(c, 0, 0, r, [255, 190, 150], 0.45); }
});
N('jades', 'universe', -0.48, -0.5, { picK: 0.15,
  name: 'JADES-GS-z14-0', kind: 'One of the most distant galaxies', size: 1.6e19, marker: true,
  where: 'Its light left it 13.5 billion years ago.', aka: ['most distant galaxy', 'jwst galaxy'],
  facts: ['Seen by the James Webb Space Telescope as it was just 290 million years after the Big Bang.', 'It\'s only about 1,600 light-years wide but surprisingly bright.', 'Because space has stretched, it is now about 34 billion light-years away from us.'],
  draw(c, r) { c.globalCompositeOperation = 'lighter'; glow(c, 0, 0, r * 2, [255, 120, 80], 0.8); }
});

N('laniakea', 'universe', 0, 0, { maxR: 2.5,
  name: 'Laniakea Supercluster', kind: 'Our home supercluster', size: 4.9e24, marker: true, ext: 1.1, fit: 0.42,
  where: 'We live inside it, near its outer edge.', aka: ['supercluster', 'immense heaven'],
  facts: ['About 520 million light-years wide, holding around 100,000 galaxies.', 'Named in 2014 from Hawaiian words meaning "immense heaven".', 'Every galaxy in it is slowly flowing towards one place, the Great Attractor.'],
  draw(c, r, t, n) {
    const s = sprite(n, 'lan', 1200, (g, R) => {
      const Rn = rng(5), ga = [-0.2 * R, 0.1 * R];
      g.globalCompositeOperation = 'lighter';
      const outline = wobblyCircle(R * 0.86, 40, 0.18, Rn);
      g.strokeStyle = 'rgba(255,170,90,0.5)'; g.lineWidth = 3; g.setLineDash([10, 8]); blob(g, outline); g.stroke(); g.setLineDash([]);
      for (let s2 = 0; s2 < 340; s2++) {
        const a = Rn() * TAU, d = Math.sqrt(Rn()) * R * 0.85; let x = Math.cos(a) * d, y = Math.sin(a) * d;
        for (let k = 0; k < 70; k++) {
          const dx = ga[0] - x, dy = ga[1] - y, dl = Math.hypot(dx, dy) + 1;
          if (dl < 8) break;
          x += dx / dl * 6 + dy / dl * 2.4; y += dy / dl * 6 - dx / dl * 2.4;
          const near = 1 - dl / R;
          g.fillStyle = `rgba(${200 + near * 55 | 0},${210 + near * 40 | 0},255,${0.08 + near * 0.25})`; g.fillRect(x, y, 2, 2);
        }
      }
      glow(g, ga[0], ga[1], R * 0.12, [255, 230, 200], 0.6);
    });
    blit(c, s, r);
  }
});
N('greatAttractor', 'laniakea', -0.2, 0.1, {
  name: 'Great Attractor', kind: 'Gravity hotspot', size: 3e23, marker: true,
  where: 'About 220 million light-years away, hidden behind the Milky Way.',
  facts: ['Something with the mass of tens of thousands of galaxies pulls our part of space towards it.', 'It\'s hard to see because the dust of our own galaxy blocks the view.', 'The Milky Way is moving towards it at about 600 km every second.'],
  draw(c, r) { c.globalCompositeOperation = 'lighter'; glow(c, 0, 0, r, [255, 220, 180], 0.6); }
});

N('virgoSC', 'laniakea', 0.18, 0.05, { maxR: 2.5,
  name: 'Virgo Supercluster', kind: 'Local supercluster', size: 1.0e24, marker: true, fit: 0.42,
  where: 'One arm of Laniakea.', aka: ['local supercluster'],
  facts: ['About 110 million light-years across with at least 100 groups and clusters of galaxies.', 'Our Local Group sits on its outskirts.', 'The Virgo Cluster at its heart has over a thousand galaxies.'],
  draw(c, r, t, n) {
    const s = sprite(n, 'vsc', 1024, (g, R) => {
      const Rn = rng(8); g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 2600; i++) {
        const cl = Rn() < 0.35; const a = Rn() * TAU, d = cl ? Math.pow(Rn(), 2) * R * 0.25 : Math.sqrt(Rn()) * R * 0.92;
        const x = Math.cos(a) * d, y = Math.sin(a) * d * (cl ? 1 : 0.42) + Math.sin(x / R * 5) * R * 0.08;
        g.fillStyle = `rgba(220,215,255,${0.1 + Rn() * 0.4})`; g.fillRect(x, y, 1.8, 1.8);
      }
      glow(g, 0, 0, R * 0.25, [230, 210, 255], 0.25);
    });
    blit(c, s, r);
  }
});

N('virgoCluster', 'virgoSC', 0, 0, { maxR: 2.5,
  name: 'Virgo Cluster', kind: 'Galaxy cluster', size: 1.4e23, marker: true,
  where: 'About 54 million light-years away, in the constellation Virgo.',
  facts: ['A swarm of 1,300 to 2,000 galaxies held together by gravity.', 'Mostly made of round "elliptical" galaxies full of old stars.', 'The giant galaxy M87 sits in the middle.'],
  draw(c, r, t, n) {
    const s = sprite(n, 'vc', 1024, (g, R) => {
      const Rn = rng(9); g.globalCompositeOperation = 'lighter';
      glow(g, 0, 0, R * 0.9, [140, 120, 220], 0.12);
      for (let i = 0; i < 160; i++) {
        const a = Rn() * TAU, d = Math.pow(Rn(), 0.8) * R * 0.85, x = Math.cos(a) * d, y = Math.sin(a) * d, s2 = 3 + Rn() * 12;
        g.save(); g.translate(x, y); g.rotate(Rn() * 3); g.scale(1, 0.5 + Rn() * 0.5); glow(g, 0, 0, s2, [255, 225, 190], 0.7); g.restore();
      }
    });
    blit(c, s, r);
  }
});
N('m87', 'virgoCluster', 0.03, 0.02, { maxR: 4,
  name: 'Galaxy M87', kind: 'Giant elliptical galaxy', size: 1.2e21, marker: true, ext: 1.4,
  where: 'The centre of the Virgo Cluster, 54 million light-years away.', aka: ['messier 87', 'virgo a'],
  facts: ['One of the biggest galaxies nearby, with several trillion stars.', 'It shoots a jet of glowing gas 5,000 light-years long, moving at almost the speed of light.', 'It has about 15,000 globular star clusters (the Milky Way has about 150).'],
  draw: ellipticalDraw([255, 215, 170], { jet: true, flat: 0.85 })
});
N('m87bh', 'm87', 0, 0, { picK: 0.12,
  name: 'M87* black hole', kind: 'Supermassive black hole', size: 3.8e13, marker: true, ext: 4, bg: null,
  where: 'The very centre of M87.', aka: ['first black hole photo', 'event horizon telescope', 'black hole'],
  facts: ['The first black hole ever photographed — by the Event Horizon Telescope in 2019.', '6.5 billion times the mass of our Sun.', 'Its event horizon (the point of no return) is wider than our Solar System out to Pluto.', 'The dark middle is its "shadow". The ring is light bent around the black hole by gravity.'],
  draw(c, r, t) { blackHole(c, r, t, 1); }
});

N('localGroup', 'virgoSC', 0.55, 0.45, {
  name: 'Local Group', kind: 'Our galaxy group', size: 9.5e22, marker: true, fit: 0.4,
  where: 'Our neighbourhood of galaxies.',
  facts: ['About 10 million light-years across with more than 80 galaxies — most of them tiny dwarfs.', 'The two giants are the Milky Way and Andromeda.', 'In about 4.5 billion years the Milky Way and Andromeda will crash and merge into one big galaxy, nicknamed "Milkomeda".'],
  draw(c, r, t, n) {
    const R = rng(21);
    if (r < md() * 2) { c.strokeStyle = 'rgba(150,190,255,0.22)'; c.lineWidth = 1.5; c.setLineDash([8, 10]); c.beginPath(); c.arc(0, 0, r * 0.98, 0, TAU); c.stroke(); c.setLineDash([]); }
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 70; i++) { const a = R() * TAU, d = Math.sqrt(R()) * r * 0.9; glow(c, Math.cos(a) * d, Math.sin(a) * d, r * (0.004 + R() * 0.01), [200, 200, 255], 0.35); }
  }
});
N('milkyWay', 'localGroup', -0.2, 0.1, { maxR: 3,
  name: 'Milky Way', kind: 'Our galaxy (barred spiral)', size: 1.0e21, marker: true, ext: 1.15, fit: 0.42,
  where: 'Home! The Sun is about halfway out, in a small arm called the Orion Arm.', aka: ['galaxy', 'our galaxy'],
  facts: ['About 100,000 light-years across with 100–400 billion stars.', 'We see it as a pale band across the night sky — we\'re looking at it edge-on from inside.', 'The Sun takes about 230 million years to go around the centre once (a "galactic year").', 'A huge black hole called Sagittarius A* sits in the middle.', 'Nobody has ever photographed it from outside — this picture is how scientists think it looks.'],
  draw(c, r, t, n) { drawGalaxy(c, r, n, { seed: 31, arms: 4, wind: 2.6, bar: true, stars: 16000, spread: 0.7, rot: 0.2, tilt: 1 }); }
});
N('andromeda', 'localGroup', 0.25, -0.12, { maxR: 3,
  name: 'Andromeda Galaxy', kind: 'Spiral galaxy', size: 2.1e21, marker: true, ext: 1.1,
  where: '2.5 million light-years away.', aka: ['m31'],
  facts: ['The biggest galaxy in the Local Group, with about a trillion stars.', 'It\'s the most distant thing you can see with just your eyes, as a faint smudge in autumn skies.', 'It is coming towards us at about 110 km per second.', 'The light you see from it left before modern humans existed.'],
  draw(c, r, t, n) { drawGalaxy(c, r, n, { seed: 41, arms: 2, wind: 4.2, stars: 14000, spread: 1.1, rot: -0.6, tilt: 0.32, coreCol: [255, 225, 180] }); }
});
N('triangulum', 'localGroup', 0.33, -0.02, { maxR: 3,
  name: 'Triangulum Galaxy', kind: 'Spiral galaxy', size: 5.8e20, marker: true,
  where: '2.7 million light-years away.', aka: ['m33'],
  facts: ['The third-largest galaxy in the Local Group, with about 40 billion stars.', 'It has a giant star-making cloud called NGC 604, 1,500 light-years wide.'],
  draw(c, r, t, n) { drawGalaxy(c, r, n, { seed: 51, arms: 3, wind: 2.2, stars: 7000, spread: 1.4, rot: 1, tilt: 0.75, young: 0.6, core: 0.18 }); }
});
N('lmc', 'localGroup', -0.18, 0.125, { maxR: 3,
  name: 'Large Magellanic Cloud', kind: 'Dwarf galaxy', size: 3e20, marker: true,
  where: '160,000 light-years away, circling the Milky Way.', aka: ['magellanic'],
  facts: ['A small galaxy orbiting ours. You can see it from the Southern Hemisphere.', 'It contains the Tarantula Nebula, the most active star nursery near us.', 'Named after the explorer Ferdinand Magellan, whose crew wrote about it in 1519.'],
  draw(c, r, t, n) { drawGalaxy(c, r, n, { seed: 61, irregular: true, stars: 6000, young: 0.7, core: 0.15, bar: true }); }
});
N('smc', 'localGroup', -0.21, 0.139, { maxR: 3,
  name: 'Small Magellanic Cloud', kind: 'Dwarf galaxy', size: 1.8e20, marker: true,
  where: '200,000 light-years away.',
  facts: ['A little irregular galaxy with a few hundred million stars.', 'The Large and Small Magellanic Clouds are slowly being pulled apart by the Milky Way\'s gravity.'],
  draw(c, r, t, n) { drawGalaxy(c, r, n, { seed: 71, irregular: true, stars: 4000, young: 0.5, core: 0.12 }); }
});

N('sgrA', 'milkyWay', 0, 0, { picK: 0.12,
  name: 'Sagittarius A*', kind: 'Supermassive black hole', size: 2.4e10, marker: true, ext: 4,
  where: 'The exact centre of the Milky Way, 26,000 light-years from us.', aka: ['black hole', 'sgr a'],
  facts: ['A black hole 4 million times the mass of the Sun.', 'Photographed by the Event Horizon Telescope in 2022.', 'Stars near it whip around at thousands of km per second — that\'s how we know it\'s there.', 'Its event horizon would fit inside the orbit of Mercury.'],
  draw(c, r, t) { blackHole(c, r, t, 0.8); }
});
N('pillars', 'milkyWay', 0.31, 0.184, { maxR: 4,
  name: 'Pillars of Creation', kind: 'Star nursery in the Eagle Nebula', size: 4e16, marker: true,
  where: 'About 6,500 light-years away in the Eagle Nebula.', aka: ['eagle nebula', 'm16'],
  facts: ['Giant columns of cold gas and dust where new stars are being born.', 'The tallest pillar is about 4 light-years tall.', 'Made famous by a Hubble photo in 1995, and photographed again by James Webb in 2022.'],
  draw(c, r, t, n) {
    const s = sprite(n, 'pil', 1024, (g, R) => {
      const Rn = rng(77);
      const bgr = g.createRadialGradient(0, 0, 0, 0, 0, R);
      bgr.addColorStop(0, 'rgba(60,140,140,0.9)'); bgr.addColorStop(0.6, 'rgba(110,90,60,0.6)'); bgr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = bgr; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill();
      const cols = [[-0.42, 0.9, 0.16, -0.25], [0.02, 0.75, 0.12, -0.05], [0.4, 0.55, 0.1, 0.15]];
      for (const [x, h, w, tilt] of cols) {
        g.save(); g.translate(x * R, R * 0.92); g.rotate(tilt * 0.4);
        const pts = []; const steps = 18;
        for (let i = 0; i <= steps; i++) { const u = i / steps; pts.push([(w * R) * (1 - u * 0.45) + Math.sin(u * 9) * R * 0.02, -u * h * R * 1.3]); }
        for (let i = steps; i >= 0; i--) { const u = i / steps; pts.push([-(w * R) * (1 - u * 0.4) + Math.cos(u * 7) * R * 0.02, -u * h * R * 1.3]); }
        g.fillStyle = 'rgba(70,35,20,0.95)'; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.fill();
        g.strokeStyle = 'rgba(255,200,140,0.7)'; g.lineWidth = 3; g.stroke();
        g.restore();
      }
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(255,255,255,${Rn()})`; const a = Rn() * TAU, d = Math.sqrt(Rn()) * R; g.fillRect(Math.cos(a) * d, Math.sin(a) * d, 1.5, 1.5); }
    });
    blit(c, s, r);
  }
});
N('crab', 'milkyWay', 0.53, 0.312, { maxR: 4,
  name: 'Crab Nebula', kind: 'Supernova remnant', size: 1.04e17, marker: true,
  where: '6,500 light-years away in Taurus.', aka: ['m1', 'supernova'],
  facts: ['The leftovers of a star that exploded. People in China and the Middle East saw the explosion in the year 1054 — it was visible in daylight for 23 days!', 'At its centre is a pulsar: a city-sized neutron star spinning 30 times a second.', 'It\'s still expanding at 1,500 km per second.'],
  draw(c, r, t, n) {
    const s = nebulaSprite(n, 768, { seed: 4, puffs: 160, cols: [[120, 160, 255], [180, 200, 255]], sx: 1.25, sy: 0.85, stars: 30 });
    c.globalCompositeOperation = 'lighter'; blit(c, s, r);
    const f = sprite(n, 'fil', 768, (g, R) => {
      const Rn = rng(13); g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 220; i++) {
        let a = Rn() * TAU, d = R * 0.2, x = Math.cos(a) * d, y = Math.sin(a) * d * 0.75;
        g.strokeStyle = `rgba(255,${120 + Rn() * 80 | 0},60,${0.2 + Rn() * 0.4})`; g.lineWidth = 1 + Rn() * 2; g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 10; k++) { a += (Rn() - 0.5) * 0.8; d += R * 0.07; x = Math.cos(a) * d * 1.2; y = Math.sin(a) * d * 0.8; g.lineTo(x, y); if (d > R * 0.9) break; }
        g.stroke();
      }
    });
    blit(c, f, r);
    glow(c, 0, 0, r * 0.05, [220, 230, 255], 0.9 + 0.1 * Math.sin(t * 188));
  }
});

N('neighborhood', 'milkyWay', 0.42, 0.25, { maxR: 3,
  name: 'Orion Arm (our neighbourhood)', kind: 'Region of the Milky Way', size: 2.8e19, marker: true, bg: '#020309', fit: 0.42,
  where: 'A 3,000 light-year chunk of the Milky Way around the Sun.', aka: ['orion arm', 'local arm', 'orion spur'],
  facts: ['The Sun lives in a minor spiral arm called the Orion Arm (or Orion Spur).', 'Almost every star you can see at night with your eyes is inside this area.', 'Long dark lanes of dust here block the light from more distant stars.'],
  draw(c, r, t, n) {
    const s = sprite(n, 'nb', 1600, (g, R) => {
      const Rn = rng(91);
      g.fillStyle = '#020309'; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill();
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 40; i++) { const a = Rn() * TAU, d = Math.sqrt(Rn()) * R * 0.8; glow(g, Math.cos(a) * d, Math.sin(a) * d, R * (0.1 + Rn() * 0.25), Rn() < 0.5 ? [60, 40, 90] : [40, 50, 90], 0.12); }
      for (let i = 0; i < 9000; i++) {
        const a = Rn() * TAU, d = Math.sqrt(Rn()) * R * 0.98, b = Rn();
        const col = b < 0.15 ? [170, 200, 255] : b < 0.7 ? [255, 245, 230] : [255, 200, 150];
        g.fillStyle = rgba(col, 0.2 + Rn() * 0.7); const z = Rn() < 0.02 ? 2.4 : 1.2; g.fillRect(Math.cos(a) * d, Math.sin(a) * d, z, z);
      }
      g.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 600; i++) { const u = Rn(); const x = lerp(-R, R, u), y = Math.sin(u * 5) * R * 0.25 + (Rn() - 0.5) * R * 0.15 + R * 0.35; g.fillStyle = 'rgba(5,3,6,0.18)'; g.beginPath(); g.arc(x, y, R * (0.02 + Rn() * 0.05), 0, TAU); g.fill(); }
    });
    blit(c, s, r);
  }
});
N('orion', 'neighborhood', 0.55, 0.7, { maxR: 4,
  name: 'Orion Nebula', kind: 'Star nursery', size: 2.3e17, marker: true,
  where: '1,344 light-years away, in the "sword" of the constellation Orion.', aka: ['m42'],
  facts: ['The closest big star-forming region to Earth — you can see it with your eyes as a fuzzy "star" in Orion\'s sword.', 'About 24 light-years across, with around 2,000 young stars.', 'The four bright stars in the middle, called the Trapezium, light up the whole cloud.', 'Astronomers have spotted baby solar systems forming here.'],
  draw(c, r, t, n) {
    c.globalCompositeOperation = 'lighter';
    blit(c, nebulaSprite(n, 1024, { seed: 42, puffs: 340, cols: [[255, 90, 130], [255, 120, 90], [80, 200, 210], [200, 120, 255]], dust: 30, stars: 140 }), r);
    for (const [x, y] of [[-0.04, -0.02], [0.03, -0.03], [0.0, 0.03], [0.05, 0.02]]) glow(c, x * r, y * r, r * 0.05, [220, 235, 255], 0.9);
  }
});
N('pleiades', 'neighborhood', -0.25, 0.15, { maxR: 4,
  name: 'Pleiades (Seven Sisters)', kind: 'Star cluster', size: 1.6e17, marker: true,
  where: '444 light-years away in Taurus.', aka: ['seven sisters', 'm45', 'subaru'],
  facts: ['A cluster of over 1,000 young blue stars, only about 100 million years old.', 'Most people can see 6 or 7 of its stars with their eyes.', 'The blue haze is dust reflecting the starlight.', 'In Japan it is called Subaru — the car company\'s logo shows these stars.'],
  draw(c, r, t, n) {
    c.globalCompositeOperation = 'lighter';
    blit(c, nebulaSprite(n, 768, { seed: 7, puffs: 120, cols: [[90, 140, 255], [130, 170, 255]], stars: 60, conc: 1 }), r);
    const S = [[-0.3, -0.2], [0.1, -0.35], [0.35, -0.05], [-0.05, 0.05], [0.2, 0.3], [-0.35, 0.25], [-0.15, -0.45]];
    for (const [x, y] of S) { glow(c, x * r, y * r, r * 0.12, [190, 215, 255], 0.9); c.strokeStyle = 'rgba(190,215,255,0.4)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x * r - r * 0.18, y * r); c.lineTo(x * r + r * 0.18, y * r); c.moveTo(x * r, y * r - r * 0.18); c.lineTo(x * r, y * r + r * 0.18); c.stroke(); }
  }
});
N('betelgeuse', 'neighborhood', 0.32, 0.2, {
  name: 'Betelgeuse', kind: 'Red supergiant star', size: 1.06e12, marker: true, ext: 4,
  where: 'About 550 light-years away — Orion\'s left shoulder.',
  facts: ['So huge that if it replaced the Sun, it would swallow Mercury, Venus, Earth, Mars and maybe Jupiter.', 'It\'s near the end of its life and will explode as a supernova sometime in the next 100,000 years.', 'When it does, it could be as bright as the half Moon for weeks.', 'In 2019–2020 it dimmed strangely — a cloud of dust it puffed out blocked some of its light.'],
  draw: starDraw(STARCOL.red, { halo: 3 })
});
N('polaris', 'neighborhood', 0.05, -0.29, {
  name: 'Polaris (North Star)', kind: 'Yellow supergiant star', size: 5.2e10, marker: true, ext: 4,
  where: 'About 430 light-years away, almost exactly above Earth\'s North Pole.', aka: ['north star', 'pole star'],
  facts: ['It barely moves in the sky, so sailors used it to find north for centuries.', 'It\'s actually three stars together.', 'It\'s about 2,500 times brighter than the Sun.', 'In 12,000 years, Earth\'s wobble will make Vega the North Star instead.'],
  draw: starDraw(STARCOL.yellow)
});

N('solarNeighbors', 'neighborhood', 0, 0, {
  name: 'Nearest stars', kind: 'Stars within 30 light-years', size: 5.7e17, marker: true, fit: 0.42,
  where: 'The 60-light-year bubble around the Sun.', aka: ['nearby stars', 'stellar neighbourhood'],
  facts: ['There are about 130 star systems within 30 light-years of us.', 'Most of them are small, dim red dwarfs you can\'t see without a telescope.', 'Even the closest star is so far away that its light takes over 4 years to reach us.'],
  draw(c, r) {
    c.strokeStyle = 'rgba(140,200,255,0.18)'; c.lineWidth = 1;
    for (const k of [0.17, 0.33, 0.67, 1]) { c.beginPath(); c.arc(0, 0, r * k, 0, TAU); c.stroke(); }
    if (r > 120) { c.fillStyle = 'rgba(140,200,255,0.5)'; c.font = '11px -apple-system, sans-serif'; c.textAlign = 'left'; [['5 ly', 0.17], ['10 ly', 0.33], ['20 ly', 0.67], ['30 ly', 1]].forEach(([s, k]) => c.fillText(s, r * k * 0.707 + 4, -r * k * 0.707)); }
  }
});
N('alphaCen', 'solarNeighbors', 0.1, 0.106, {
  name: 'Alpha Centauri', kind: 'Nearest star system', size: 1.7e9, marker: true, ext: 4,
  where: '4.37 light-years away — our closest neighbour.', aka: ['proxima centauri', 'closest star', 'rigil kentaurus'],
  facts: ['Three stars: Alpha Centauri A and B (sun-like) and a tiny red dwarf, Proxima Centauri.', 'Proxima, at 4.24 light-years, is the closest star to the Sun.', 'Proxima has at least one planet, Proxima b, in its "habitable zone".', 'Our fastest spacecraft would still need thousands of years to get there.'],
  draw: starDraw(STARCOL.yellow)
});
N('sirius', 'solarNeighbors', -0.2, 0.2, {
  name: 'Sirius', kind: 'Brightest star in the night sky', size: 2.38e9, marker: true, ext: 4,
  where: '8.6 light-years away in Canis Major (the Great Dog).', aka: ['dog star'],
  facts: ['The brightest star in our night sky.', 'It has a tiny partner, Sirius B — a white dwarf about the size of Earth but as heavy as the Sun.', 'Ancient Egyptians used its rising to predict the yearly flooding of the Nile.', 'The phrase "dog days of summer" comes from Sirius, the Dog Star.'],
  draw: starDraw(STARCOL.white)
});
N('barnard', 'solarNeighbors', 0.15, -0.13, {
  name: "Barnard's Star", kind: 'Red dwarf star', size: 2.7e8, marker: true, ext: 4,
  where: '6 light-years away.',
  facts: ['A small, cool red dwarf — too dim to see without a telescope.', 'It moves across our sky faster than any other star.', 'It\'s about 10 billion years old, twice the age of the Sun.'],
  draw: starDraw(STARCOL.red)
});
N('vega', 'solarNeighbors', -0.5, -0.65, {
  name: 'Vega', kind: 'Bright blue-white star', size: 3.3e9, marker: true, ext: 4,
  where: '25 light-years away in Lyra.',
  facts: ['One of the brightest stars in the summer sky.', 'It spins so fast (once every 12.5 hours) that it bulges at its middle.', 'In the movie "Contact", the alien signal comes from Vega.'],
  draw: starDraw(STARCOL.blue)
});

N('oort', 'solarNeighbors', 0, 0, { maxR: 3,
  name: 'Oort Cloud', kind: 'Shell of icy comets', size: 3e16, marker: true, fit: 0.42,
  where: 'The very outer edge of the Solar System, out to ~1.5 light-years.', aka: ['comets'],
  facts: ['A giant ball of maybe trillions of icy chunks surrounding the Solar System.', 'Nobody has actually seen it — we know it\'s there because of the long-period comets that fall in from it.', 'Its outer edge is about a quarter of the way to the nearest star.', 'Light from the Sun takes over a year to reach its outer edge.'],
  draw(c, r, t, n) {
    const s = sprite(n, 'oo', 1024, (g, R) => {
      const Rn = rng(17);
      glow(g, 0, 0, R * 0.98, [80, 120, 200], 0.12);
      for (let i = 0; i < 14000; i++) {
        const u = Rn() * 2 - 1, a = Rn() * TAU, d = R * (0.35 + Math.pow(Rn(), 0.6) * 0.62), s2 = Math.sqrt(1 - u * u);
        g.fillStyle = `rgba(190,215,255,${0.1 + Rn() * 0.35})`; g.fillRect(Math.cos(a) * s2 * d, u * d, 1.3, 1.3);
      }
      g.save(); g.scale(1, 0.3);
      for (let i = 0; i < 4000; i++) { const a = Rn() * TAU, d = R * (0.05 + Rn() * 0.3); g.fillStyle = `rgba(200,220,255,${Rn() * 0.4})`; g.fillRect(Math.cos(a) * d, Math.sin(a) * d, 1.3, 1.3); }
      g.restore();
    });
    blit(c, s, r);
  }
});

N('solarSystem', 'oort', 0, 0, {
  name: 'Solar System', kind: 'Our star system', size: 3.6e13, marker: true, ext: 1.7, fit: 0.42,
  where: 'The Sun, 8 planets, dwarf planets, moons, asteroids and comets.', aka: ['heliosphere', 'planets', 'kuiper belt'],
  facts: ['The faint bubble is the heliosphere: the area where the Sun\'s wind of particles pushes back against interstellar space.', 'The Sun holds 99.86% of all the mass in the Solar System.', 'The ring of dots past Neptune is the Kuiper Belt, home of Pluto and other icy worlds.', 'It formed 4.6 billion years ago from a spinning cloud of gas and dust.'],
  draw(c, r, t) {
    const g = c.createRadialGradient(-r * 0.1, 0, r * 0.2, 0, 0, r);
    g.addColorStop(0, 'rgba(40,80,160,0)'); g.addColorStop(0.85, 'rgba(60,110,200,0.08)'); g.addColorStop(1, 'rgba(120,170,255,0.25)');
    c.fillStyle = g; c.beginPath(); c.ellipse(r * 0.08, 0, r * 1.05, r * 0.95, 0, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.13)'; c.lineWidth = 1;
    for (const k of [0.0433, 0.0795, 0.16, 0.25]) { c.beginPath(); c.arc(0, 0, r * k, 0, TAU); c.stroke(); }
    c.strokeStyle = 'rgba(255,220,180,0.12)'; c.beginPath(); c.ellipse(-r * 0.03, 0, r * 0.33, r * 0.31, 0.3, 0, TAU); c.stroke();
    const R = rng(23);
    c.fillStyle = 'rgba(200,210,230,0.5)';
    for (let i = 0; i < 900; i++) { const a = R() * TAU, d = r * (0.25 + R() * 0.17); c.fillRect(Math.cos(a) * d, Math.sin(a) * d, 1.2, 1.2); }
    c.fillStyle = 'rgba(220,200,170,0.5)';
    for (let i = 0; i < 400; i++) { const a = R() * TAU, d = r * (0.0147 + R() * 0.009); c.fillRect(Math.cos(a) * d, Math.sin(a) * d, 1, 1); }
    c.globalCompositeOperation = 'lighter'; glow(c, 0, 0, Math.max(6, Math.min(r * 0.01, 60)), [255, 230, 170], 0.9);
  }
});
N('voyager1', 'solarSystem', -0.95, -0.75, {
  name: 'Voyager 1', kind: 'Space probe (farthest human-made object)', size: 3.7, marker: true, ext: 3,
  where: 'About 165 AU from the Sun and getting farther every second.',
  facts: ['Launched in 1977, it flew past Jupiter and Saturn and is now in interstellar space.', 'It\'s the farthest human-made object: radio messages take over 22 hours to reach it.', 'It carries a Golden Record with sounds and music from Earth, in case aliens find it.', 'It travels about 17 km every second.'],
  draw(c, r) { drawProbe(c, r); }
});
N('jupiter', 'solarSystem', 0.0332, 0.0278, { picK: 0.4,
  name: 'Jupiter', kind: 'Gas giant planet', size: 1.43e8, marker: true, ext: 11, labelK: 1.05,
  where: 'The 5th planet, 5.2 AU from the Sun.',
  facts: ['The biggest planet — more than 1,300 Earths could fit inside.', 'A day on Jupiter is under 10 hours long, the shortest of any planet.', 'It has at least 95 moons.', 'The Great Red Spot is a storm bigger than Earth that has raged for at least 190 years.', 'It\'s mostly hydrogen and helium — there\'s no solid ground to stand on.'],
  draw(c, r, t, n) {
    const px = r > 300 ? 1024 : 512;
    blit(c, globeSprite(n, 'g' + px, px, (lon, lat) => {
      const w = lat + 6 * (fbm(lon / 25, lat / 6, 4) - 0.5) + 2 * Math.sin(lon / 12 + lat / 3);
      const b = Math.sin(w / 4.2) * 0.5 + 0.5, b2 = Math.sin(w / 1.7) * 0.5 + 0.5;
      let col = mix([200, 160, 120], [240, 225, 200], b); col = mix(col, [170, 120, 90], b2 * 0.3 * (Math.abs(lat) < 30 ? 1 : 0.4));
      const gx = (lon + 30) / 14, gy = (lat + 22) / 6, gd = gx * gx + gy * gy;
      if (gd < 1) col = mix(col, [200, 90, 60], (1 - gd) * 0.9);
      return col;
    }, { lon0: -30, lat0: 3, limb: 0.35 }), r);
  }
});
N('grs', 'jupiter', 0.25, 0.37, {
  name: 'Great Red Spot', kind: 'Giant storm', size: 1.6e7, ext: 1.6, hitK: 0.9,
  where: 'Jupiter\'s southern half.', aka: ['storm', 'hurricane'],
  facts: ['A storm about 16,000 km wide — bigger than Earth.', 'Winds at its edge blow at over 400 km per hour.', 'People have watched it since at least 1830, maybe 1665.', 'It\'s slowly shrinking: 150 years ago it was big enough for three Earths.'],
  draw(c, r, t) {
    c.save(); clipCircle(c, r * 1.6);
    for (let i = -8; i <= 8; i++) { c.fillStyle = i % 2 ? 'rgba(225,200,165,0.9)' : 'rgba(200,160,120,0.9)'; c.fillRect(-r * 1.6, i * r * 0.2 - r * 0.1, r * 3.2, r * 0.2); }
    c.restore();
    c.save(); c.scale(1, 0.62);
    for (let i = 10; i > 0; i--) { const k = i / 10; c.fillStyle = rgba(mix([235, 210, 180], [190, 70, 45], 1 - k * 0.8), 0.6); c.beginPath(); c.ellipse(0, 0, r * k * 1.2, r * k, (1 - k) * 2 + t * 0.05 * (1 - k), 0, TAU); c.fill(); }
    c.strokeStyle = 'rgba(255,230,210,0.35)'; c.lineWidth = Math.max(1, r * 0.012);
    for (let i = 0; i < 12; i++) { c.beginPath(); c.ellipse(0, 0, r * (0.25 + i * 0.08), r * (0.2 + i * 0.065), t * (0.2 - i * 0.012), i * 0.7, i * 0.7 + 3.2); c.stroke(); }
    c.restore();
  }
});
N('europa', 'jupiter', 7, -6, {
  name: 'Europa', kind: 'Icy moon of Jupiter', size: 3.12e6, marker: true,
  where: 'Orbits Jupiter every 3.5 days.',
  facts: ['Covered in a shell of ice, with a salty ocean underneath holding more water than all Earth\'s oceans.', 'One of the best places to look for alien life in the Solar System.', 'NASA\'s Europa Clipper spacecraft launched in 2024 and arrives in 2030.', 'The brown lines are cracks in the ice.'],
  draw(c, r, t, n) {
    blit(c, globeSprite(n, 'g', 384, (lon, lat) => {
      let col = mix([235, 225, 205], [200, 175, 140], fbm(lon / 30, lat / 30, 4));
      const cr = Math.abs(fbm(lon / 22 + 3, lat / 22, 4) - 0.5), cr2 = Math.abs(fbm(lon / 9, lat / 9 + 7, 3) - 0.5);
      if (cr < 0.012) col = mix(col, [140, 85, 60], 0.9); else if (cr2 < 0.008) col = mix(col, [170, 110, 80], 0.7);
      return col;
    }), r);
  }
});
N('saturn', 'solarSystem', -0.0747, 0.0272, { picK: 0.2,
  name: 'Saturn', kind: 'Gas giant with rings', size: 1.2e8, marker: true, ext: 2.5, labelK: 1.3,
  where: 'The 6th planet, 9.5 AU from the Sun.', aka: ['rings'],
  facts: ['Its rings are 280,000 km wide but mostly only about 10 metres thick.', 'The rings are made of billions of chunks of ice, from dust-sized to house-sized.', 'Saturn is so light for its size it would float in a (gigantic) bathtub.', 'It has 274 known moons — the most of any planet. Titan has lakes of liquid methane.'],
  draw(c, r, t, n) {
    const tilt = 0.36;
    const ringsHalf = (front) => {
      c.save(); c.scale(1, tilt);
      c.beginPath(); front ? c.rect(-r * 2.4, 0, r * 4.8, r * 2.4) : c.rect(-r * 2.4, -r * 2.4, r * 4.8, r * 2.4); c.clip();
      const bands = [[1.24, 1.53, [170, 150, 120], 0.35], [1.53, 1.95, [230, 210, 175], 0.85], [1.95, 2.03, [0, 0, 0], 0], [2.03, 2.27, [210, 195, 165], 0.7]];
      for (const [a, b, col, al] of bands) {
        if (!al) continue;
        for (let k = a; k < b; k += 0.02) { c.strokeStyle = rgba(mix(col, [255, 255, 255], noise(k * 40, 1) * 0.3), al * (0.7 + 0.3 * noise(k * 60, 3))); c.lineWidth = r * 0.022; c.beginPath(); c.arc(0, 0, r * k, 0, TAU); c.stroke(); }
      }
      c.restore();
    };
    ringsHalf(false);
    blit(c, globeSprite(n, 'g', r > 300 ? 1024 : 512, (lon, lat) => {
      const w = lat + 2 * (fbm(lon / 40, lat / 5, 3) - 0.5);
      return mix([215, 185, 135], [240, 220, 175], Math.sin(w / 3) * 0.5 + 0.5);
    }, { lat0: 20, limb: 0.3 }), r);
    ringsHalf(true);
  }
});
N('uranus', 'solarSystem', -0.0547, -0.15, {
  name: 'Uranus', kind: 'Ice giant planet', size: 5.1e7, marker: true, ext: 2,
  where: 'The 7th planet, 19 AU from the Sun.',
  facts: ['It spins on its side, probably because something huge crashed into it long ago.', 'Each pole gets 42 years of sunlight followed by 42 years of darkness.', 'It\'s the coldest planet: down to −224 °C.', 'It was the first planet discovered with a telescope, by William Herschel in 1781.'],
  draw(c, r, t, n) {
    c.strokeStyle = 'rgba(200,230,255,0.35)'; c.lineWidth = Math.max(1, r * 0.02);
    c.beginPath(); c.ellipse(0, 0, r * 0.35, r * 1.8, 0.1, Math.PI * 0.5, Math.PI * 1.5); c.stroke();
    blit(c, globeSprite(n, 'g', 384, (lon, lat) => mix([150, 215, 225], [185, 235, 240], Math.sin(lat / 9) * 0.5 + 0.5), { lat0: -10, limb: 0.25 }), r);
    c.beginPath(); c.ellipse(0, 0, r * 0.35, r * 1.8, 0.1, -Math.PI * 0.5, Math.PI * 0.5); c.stroke();
  }
});
N('neptune', 'solarSystem', 0.1915, -0.1607, {
  name: 'Neptune', kind: 'Ice giant planet', size: 4.95e7, marker: true,
  where: 'The 8th and farthest planet, 30 AU from the Sun.',
  facts: ['Its winds are the fastest in the Solar System — up to 2,100 km per hour.', 'It takes 165 Earth years to go around the Sun once.', 'It was found in 1846 by maths before anyone saw it: its gravity was tugging on Uranus.', 'Its moon Triton orbits backwards and shoots out geysers of nitrogen.'],
  draw(c, r, t, n) {
    blit(c, globeSprite(n, 'g', 384, (lon, lat) => {
      let col = mix([40, 80, 200], [70, 120, 230], fbm(lon / 30, lat / 8, 3));
      const sx = (lon - 20) / 12, sy = (lat + 20) / 6; if (sx * sx + sy * sy < 1) col = [25, 40, 120];
      if (Math.abs(lat + 12 + 3 * Math.sin(lon / 10)) < 1.2 && fbm(lon / 5, lat, 2) > 0.5) col = [230, 240, 255];
      return col;
    }, { limb: 0.3 }), r);
  }
});
N('pluto', 'solarSystem', -0.0573, 0.325, {
  name: 'Pluto', kind: 'Dwarf planet', size: 2.38e6, marker: true,
  where: 'In the Kuiper Belt, about 40 AU from the Sun.',
  facts: ['It was called the 9th planet from 1930 until 2006, when it was renamed a dwarf planet.', 'It has a giant heart-shaped plain of frozen nitrogen called Tombaugh Regio.', 'NASA\'s New Horizons flew past it in 2015 and sent back the first close-up photos.', 'It\'s smaller than our Moon.'],
  draw(c, r, t, n) {
    blit(c, globeSprite(n, 'g', 384, (lon, lat) => {
      let col = mix([180, 140, 110], [220, 190, 160], fbm(lon / 25, lat / 25, 4));
      const hx = (lon - 10) / 30, hy = (lat - 5) / 30, heart = Math.pow(hx * hx + hy * hy - 0.5, 3) - hx * hx * hy * hy * hy * -1;
      if (hx * hx + hy * hy < 1.1 && heart < 0) col = [245, 235, 225];
      if (lat < -10 && lon < -10 && lon > -80 && fbm(lon / 10, lat / 10) > 0.4) col = [90, 50, 40];
      return col;
    }), r);
  }
});

N('inner', 'solarSystem', 0, 0, {
  name: 'Inner Solar System', kind: 'The rocky planets', size: 6e11, marker: true, nolabel: false, fit: 0.42,
  where: 'The Sun and its four closest planets: Mercury, Venus, Earth and Mars.', aka: ['rocky planets', 'terrestrial planets'],
  facts: ['The four inner planets are made of rock and metal.', 'Light from the Sun takes 8 minutes 20 seconds to reach Earth.', 'Between Mars and Jupiter lies the asteroid belt.'],
  draw(c, r) {
    c.strokeStyle = 'rgba(255,255,255,0.14)'; c.lineWidth = 1;
    for (const k of [0.193, 0.36, 0.499, 0.76]) { c.beginPath(); c.arc(0, 0, r * k, 0, TAU); c.stroke(); }
  }
});
N('sun', 'inner', 0, 0, {
  name: 'The Sun', kind: 'Our star (yellow dwarf)', size: 1.39e9, marker: true, ext: 1.6, fit: 0.34, labelK: 1.15,
  where: 'The centre of the Solar System.', aka: ['sun', 'star'],
  facts: ['About 1.3 million Earths could fit inside it.', 'Its surface is about 5,500 °C, and its core is about 15 million °C.', 'Every second it turns 4 million tonnes of matter into energy by fusing hydrogen into helium.', 'The light hitting your face left the Sun about 8 minutes ago.', 'It\'s about halfway through its 10-billion-year life.', 'Never look straight at it!'],
  draw(c, r, t, n) {
    c.globalCompositeOperation = 'lighter';
    glow(c, 0, 0, r * 1.7, [255, 170, 60], 0.35); glow(c, 0, 0, r * 1.25, [255, 200, 100], 0.4);
    c.globalCompositeOperation = 'source-over';
    // prominences
    const R = rng(3);
    for (let i = 0; i < 6; i++) {
      const a = R() * TAU, h = r * (0.08 + R() * 0.12);
      c.strokeStyle = `rgba(255,${90 + R() * 60 | 0},40,0.6)`; c.lineWidth = r * 0.025;
      c.beginPath(); c.arc(Math.cos(a) * (r + h * 0.2), Math.sin(a) * (r + h * 0.2), h, a + Math.PI * 1.1, a + Math.PI * 1.9 + 0.1 * Math.sin(t + i)); c.stroke();
    }
    const px = r > 300 ? 1024 : 512;
    const s = sprite(n, 'surf' + px, px, (g, Rr) => {
      const img = g.createImageData(px, px), d = img.data;
      for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
        const x = (i - Rr) / Rr, y = (j - Rr) / Rr, rr = x * x + y * y; if (rr > 1) continue;
        const z = Math.sqrt(1 - rr), u = x / (0.6 + z * 0.4), v = y / (0.6 + z * 0.4);
        const gran = noise(u * 70 + 3, v * 70) * 0.5 + noise(u * 140, v * 140 + 9) * 0.3;
        const limb = 0.45 + 0.55 * Math.pow(z, 0.5);
        const k = (0.85 + gran * 0.3) * limb, idx = (j * px + i) * 4;
        d[idx] = 255 * Math.min(1, k * 1.1); d[idx + 1] = 200 * k * limb; d[idx + 2] = 90 * k * limb * limb;
        d[idx + 3] = rr > 0.995 ? 255 * (1 - rr) / 0.005 : 255;
      }
      g.putImageData(img, 0, 0);
    });
    blit(c, s, r);
  }
});
N('sunspot', 'sun', 0.3, -0.25, {
  name: 'Sunspot', kind: 'Cooler patch on the Sun', size: 3e7, ext: 1.4,
  where: 'On the Sun\'s surface.',
  facts: ['A dark patch where the Sun\'s magnetic field stops hot gas from rising.', 'It looks dark, but it\'s still about 3,500 °C — it only seems dark next to the even hotter surface around it.', 'Big sunspots can be several times wider than Earth.', 'The number of sunspots rises and falls in an 11-year cycle.'],
  draw(c, r, t) {
    const R = rng(8);
    for (let i = 0; i < 160; i++) {
      const a = i / 160 * TAU + (R() - 0.5) * 0.05, l = r * (0.55 + R() * 0.45);
      c.strokeStyle = `rgba(${150 + R() * 60 | 0},${70 + R() * 40 | 0},20,0.6)`; c.lineWidth = Math.max(1, r * 0.02);
      c.beginPath(); c.moveTo(Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4); c.lineTo(Math.cos(a) * l, Math.sin(a) * l); c.stroke();
    }
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r * 0.45);
    g.addColorStop(0, 'rgb(40,10,0)'); g.addColorStop(0.8, 'rgb(90,30,5)'); g.addColorStop(1, 'rgba(140,60,10,0)');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, r * 0.45, 0, TAU); c.fill();
  }
});
N('mercury', 'inner', -0.181, -0.066, {
  name: 'Mercury', kind: 'Rocky planet', size: 4.88e6, marker: true,
  where: 'The closest planet to the Sun.',
  facts: ['The smallest planet — only a bit bigger than our Moon.', 'Days are 430 °C hot and nights −180 °C cold, because it has almost no air.', 'A year on Mercury lasts just 88 Earth days.', 'There is ice hiding in shadowy craters at its poles.'],
  draw(c, r, t, n) { const cr = craters(5, 260, 0.12); blit(c, globeSprite(n, 'g', 384, (lon, lat) => { const b = 150 + fbm(lon / 20, lat / 20, 4) * 50; return [b * 1, b * 0.96, b * 0.9].map(v => v * craterK(cr, lon * Math.PI / 180, lat * Math.PI / 180)); }), r); }
});
N('venus', 'inner', -0.123, 0.338, {
  name: 'Venus', kind: 'Rocky planet', size: 1.21e7, marker: true,
  where: 'The 2nd planet from the Sun.',
  facts: ['The hottest planet, about 465 °C — hot enough to melt lead.', 'Thick clouds of sulfuric acid trap the heat.', 'It spins backwards, and so slowly that a day is longer than its year.', 'It\'s the brightest planet in our sky, often called the "morning star".'],
  draw(c, r, t, n) { blit(c, globeSprite(n, 'g', 384, (lon, lat) => { const w = fbm(lon / 30 + lat / 50, lat / 12 + Math.sin(lon / 20), 4); return mix([210, 170, 110], [250, 225, 170], w); }, { limb: 0.2 }), r); }
});
N('mars', 'inner', 0.582, -0.489, {
  name: 'Mars', kind: 'Rocky planet (the Red Planet)', size: 6.78e6, marker: true,
  where: 'The 4th planet, 1.5 AU from the Sun.', aka: ['red planet'],
  facts: ['It\'s red because its dust is full of iron oxide — rust!', 'It has Olympus Mons, the tallest volcano in the Solar System, and Valles Marineris, a canyon as long as the USA.', 'A day on Mars is 24 hours 37 minutes, almost like Earth.', 'Robots have been exploring it since 1976, and some are driving around right now.'],
  draw(c, r, t, n) {
    blit(c, globeSprite(n, 'g', r > 300 ? 1024 : 512, (lon, lat) => {
      let col = mix([200, 110, 60], [225, 150, 95], fbm(lon / 25, lat / 25, 5));
      if (fbm(lon / 40 + 5, lat / 30, 4) > 0.58) col = mix(col, [110, 60, 40], 0.6);
      if (Math.abs(lat + 8 + Math.sin(lon / 8) * 1.2) < 1.6 && lon > -110 && lon < -40) col = [120, 55, 35];
      const ox = (lon + 134) / 9, oy = (lat - 18) / 9, od = ox * ox + oy * oy; if (od < 1) col = mix(col, od < 0.08 ? [140, 70, 40] : [230, 170, 120], 0.7);
      if (lat > 74) col = mix(col, [245, 245, 250], clamp((lat - 74) / 4, 0, 1));
      return col;
    }, { lon0: -100, lat0: 10, air: [240, 160, 120, 0.4], limb: 0.15 }), r);
  }
});
N('olympus', 'mars', -0.53, -0.31, {
  name: 'Olympus Mons', kind: 'Volcano', size: 6e5, ext: 1.3,
  where: 'On Mars, in the Tharsis region.', aka: ['volcano', 'tallest mountain'],
  facts: ['The tallest volcano in the Solar System: about 22 km high, nearly 2.5 times taller than Mount Everest.', 'It\'s as wide as the country of France.', 'Its slopes are so gentle that if you stood on it, you might not even notice you were on a mountain.'],
  draw(c, r) {
    for (let i = 8; i > 0; i--) { const k = i / 8; c.fillStyle = rgba(mix([150, 80, 45], [225, 160, 110], 1 - k), 1); c.beginPath(); c.ellipse(-r * 0.05 * (1 - k), -r * 0.05 * (1 - k), r * k, r * k * 0.95, 0, 0, TAU); c.fill(); }
    c.fillStyle = 'rgb(120,60,35)'; c.beginPath(); c.ellipse(0, 0, r * 0.13, r * 0.11, 0.4, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(90,40,20,0.6)'; c.lineWidth = Math.max(1, r * 0.01); c.beginPath(); c.arc(0, 0, r * 0.95, 0, TAU); c.stroke();
  }
});
N('perseverance', 'mars', 0.35, 0.18, {
  name: 'Perseverance rover', kind: 'Robot explorer', size: 3, marker: true, ext: 1.5,
  where: 'Jezero Crater on Mars.', aka: ['rover', 'curiosity', 'ingenuity'],
  facts: ['A car-sized robot that landed on Mars in February 2021.', 'It looks for signs of ancient microscopic life and collects rock samples.', 'It brought a little helicopter, Ingenuity — the first aircraft to fly on another planet (72 flights!).', 'It runs on heat from a lump of plutonium.'],
  draw(c, r) { drawRover(c, r); }
});

N('earthMoon', 'inner', 0.432, 0.25, {
  name: 'Earth & Moon', kind: 'Our planet and its moon', size: 7.7e8, marker: true, fit: 0.42,
  where: '1 AU (150 million km) from the Sun.',
  facts: ['The Moon is about 384,400 km away. All the other planets could fit in the gap between Earth and the Moon!', 'The Moon is slowly drifting away, about 3.8 cm every year.', 'The same side of the Moon always faces Earth.'],
  draw(c, r) { c.strokeStyle = 'rgba(255,255,255,0.15)'; c.lineWidth = 1; c.beginPath(); c.arc(0, 0, r * 0.99, 0, TAU); c.stroke(); }
});
N('jwst', 'inner', 0.4363, 0.2526, {
  name: 'James Webb Space Telescope', kind: 'Space telescope', size: 21, marker: true, ext: 1.3,
  where: '1.5 million km from Earth, at a spot called L2.', aka: ['webb', 'telescope', 'hubble'],
  facts: ['The biggest space telescope ever, launched on Christmas Day 2021.', 'Its gold mirror is 6.5 m wide, made of 18 hexagons.', 'It sees infrared light, so it can look through dust and see the very first galaxies.', 'Its tennis-court-sized sunshield keeps it at about −230 °C.'],
  draw(c, r) { drawJWST(c, r); }
});
N('moon', 'earthMoon', 0.7, -0.7, {
  name: 'The Moon', kind: 'Earth\'s natural satellite', size: 3.47e6, marker: true, fit: 0.38,
  where: '384,400 km from Earth.', aka: ['luna'],
  facts: ['About a quarter as wide as Earth.', 'The dark patches are "seas" (maria) of old frozen lava. There\'s no water in them.', 'Twelve astronauts walked on it between 1969 and 1972. Their footprints are still there — there\'s no wind to blow them away.', 'It probably formed when a Mars-sized planet smashed into the young Earth.', 'Its gravity causes the ocean tides.'],
  draw(c, r, t, n) {
    const cr = craters(9, 320, 0.09);
    const maria = [[25, 8, 18], [-5, 25, 14], [-35, 10, 26], [35, 15, 9], [55, 15, 8], [-15, -20, 14], [10, -15, 10], [30, -10, 10], [15, 28, 10]];
    blit(c, globeSprite(n, 'g' + (r > 300 ? 1024 : 512), r > 300 ? 1024 : 512, (lon, lat) => {
      let b = 175 + (fbm(lon / 15, lat / 15, 5) - 0.5) * 50;
      for (const [mx, my, mr] of maria) { const dx = (lon - mx) / mr, dy = (lat - my) / mr, d = dx * dx + dy * dy + (fbm(lon / 6, lat / 6, 3) - 0.5); if (d < 1) b = lerp(b, 95, clamp((1 - d) * 3, 0, 1)); }
      b *= craterK(cr, lon * Math.PI / 180, lat * Math.PI / 180);
      return [b, b, b * 0.97];
    }, { amb: 0.05 }), r);
  }
});
N('apollo11', 'moon', 0.398, -0.012, {
  name: 'Apollo 11 landing site', kind: 'First Moon landing', size: 9.4, marker: true, ext: 1.4, fit: 0.4,
  where: 'Sea of Tranquility, on the Moon.', aka: ['eagle', 'armstrong', 'tranquility base', 'moon landing'],
  facts: ['On 20 July 1969, Neil Armstrong and Buzz Aldrin landed here in the lunar module "Eagle".', '"That\'s one small step for a man, one giant leap for mankind."', 'The bottom half of Eagle is still sitting here, along with the flag and their footprints.', 'They left a mirror that scientists still bounce lasers off to measure the Moon\'s distance.'],
  draw(c, r) { drawLander(c, r); }
});
