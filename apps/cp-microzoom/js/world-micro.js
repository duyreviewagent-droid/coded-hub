'use strict';
// MICRO: skin → cells → DNA → atoms → nuclei → protons → quarks → the Planck length.
// Plus pond-water microbes, a leaf's cells, pollen, bacteria and viruses.

N('skin', 'hand', 0.05, -0.4, {
  name: 'Skin', kind: 'Body surface (6 mm patch)', size: 6e-3, bg: '#cf9a76', zone: 'micro', fit: 0.42,
  where: 'The back of the hand.', aka: ['skin', 'pores', 'wrinkles'],
  facts: ['Skin is your biggest organ: about 2 square metres and 4 kg on an adult.', 'You shed around 30,000 to 40,000 dead skin cells every minute. Much of the dust in your house is old skin!', 'The criss-cross lines help your skin stretch when you bend.', 'Your outer skin replaces itself about every 4 weeks.'],
  draw(c, r, t, n) {
    const s = sprite(n, 'sk', 1600, (g, R) => {
      const Rn = rng(19);
      g.fillStyle = '#d29f7c'; g.fillRect(-R, -R, 2 * R, 2 * R);
      for (let i = 0; i < 30000; i++) { const x = (Rn() - 0.5) * 2 * R, y = (Rn() - 0.5) * 2 * R; g.fillStyle = rgba(mix([200, 145, 115], [235, 185, 155], Rn()), 0.35); g.fillRect(x, y, 3, 3); }
      // crease network
      const pts = []; for (let i = 0; i < 160; i++) pts.push([(Rn() - 0.5) * 2.2 * R, (Rn() - 0.5) * 2.2 * R]);
      g.strokeStyle = 'rgba(140,85,60,0.55)'; g.lineCap = 'round';
      for (const p of pts) {
        const nb = pts.map(q => [Math.hypot(q[0] - p[0], q[1] - p[1]), q]).sort((a, b) => a[0] - b[0]).slice(1, 4);
        for (const [, q] of nb) { g.lineWidth = 2 + Rn() * 3; g.beginPath(); g.moveTo(...p); g.quadraticCurveTo((p[0] + q[0]) / 2 + (Rn() - 0.5) * 30, (p[1] + q[1]) / 2 + (Rn() - 0.5) * 30, ...q); g.stroke(); }
      }
      g.strokeStyle = 'rgba(255,225,200,0.25)'; g.lineWidth = 1.5;
      for (const p of pts) { g.beginPath(); g.arc(p[0], p[1], 12, 0, 2); g.stroke(); }
      for (let i = 0; i < 90; i++) { const x = (Rn() - 0.5) * 2 * R, y = (Rn() - 0.5) * 2 * R; disc(g, x, y, 3 + Rn() * 3, 'rgba(120,70,50,0.5)'); }
      for (let i = 0; i < 40; i++) { const x = (Rn() - 0.5) * 2 * R, y = (Rn() - 0.5) * 2 * R; g.fillStyle = 'rgba(250,235,220,0.55)'; g.save(); g.translate(x, y); g.rotate(Rn() * 6); g.fillRect(-14, -8, 28, 16); g.restore(); }
    });
    blit(c, s, r);
    // a few fine hairs
    const R = rng(4);
    c.lineCap = 'round';
    if (r < md() * 2.5) for (let i = 0; i < 4; i++) {
      const x = (R() - 0.5) * 1.1 * r, y = (R() - 0.5) * 1.1 * r - r * 0.2, a = 1.2 + R() * 0.6, l = r * (0.3 + R() * 0.3);
      c.strokeStyle = 'rgba(70,40,25,0.75)'; c.lineWidth = Math.max(1, r * 0.006);
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + r * 0.05, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
      disc(c, x, y, r * 0.008, 'rgba(90,50,35,0.8)');
    }
  }
});
N('hair', 'skin', 0.45, -0.35, {
  name: 'Human hair', kind: 'Hair shaft', size: 3e-4, ext: 1.1, fit: 0.42,
  where: 'Growing out of the skin.', aka: ['hair', 'cuticle', 'keratin'],
  facts: ['A hair is about 70 micrometres thick — roughly the width of a sheet of paper.', 'It\'s made of a tough protein called keratin, the same stuff as fingernails and rhino horns.', 'Its surface is covered in overlapping scales, like roof tiles.', 'A single hair can hold up about 100 grams — a whole head of hair could hold up two elephants!'],
  draw(c, r) {
    c.save(); c.rotate(-0.7);
    const w = r * 0.24;
    const g = c.createLinearGradient(0, -w, 0, w); g.addColorStop(0, '#3a2414'); g.addColorStop(0.35, '#8a5a36'); g.addColorStop(0.6, '#6a4224'); g.addColorStop(1, '#24140a');
    c.fillStyle = g; c.fillRect(-r * 1.2, -w, r * 2.4, w * 2);
    c.strokeStyle = 'rgba(30,15,5,0.6)'; c.lineWidth = Math.max(1, r * 0.006);
    for (let x = -r * 1.2; x < r * 1.2; x += r * 0.07) { c.beginPath(); c.moveTo(x, -w); c.bezierCurveTo(x + r * 0.05, -w * 0.3, x + r * 0.02, w * 0.3, x + r * 0.06, w); c.stroke(); }
    c.restore();
  }
});
N('dustMite', 'skin', -0.42, 0.38, {
  name: 'Dust mite', kind: 'Tiny arachnid', size: 3.5e-4, ext: 1.3, fit: 0.42,
  where: 'Wandering the skin, looking for dead skin flakes to eat.', aka: ['mite', 'dust mite', 'arachnid'],
  facts: ['Dust mites are relatives of spiders, with 8 legs.', 'They\'re too small to see — about a third of a millimetre.', 'A single bed can be home to over a million dust mites.', 'They eat the skin flakes people shed. They don\'t bite.'],
  draw(c, r, t) {
    c.save(); c.rotate(0.4);
    c.strokeStyle = '#c9b190'; c.lineCap = 'round'; c.lineWidth = r * 0.06;
    for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) { const y0 = -r * 0.3 + i * r * 0.22, ph = Math.sin(t * 3 + i) * 0.1; c.beginPath(); c.moveTo(sx * r * 0.3, y0); c.lineTo(sx * r * 0.6, y0 + (i < 2 ? -1 : 1) * r * (0.15 + ph)); c.lineTo(sx * r * 0.8, y0 + (i < 2 ? -1 : 1) * r * (0.35 + ph)); c.stroke(); }
    c.save(); c.scale(0.85, 1); ball(c, 0, r * 0.05, r * 0.5, [225, 210, 185], [250, 245, 230], [160, 135, 100]); c.restore();
    ball(c, 0, -r * 0.48, r * 0.15, [200, 170, 130], [240, 220, 190], [140, 110, 70]);
    c.strokeStyle = 'rgba(150,120,90,0.4)'; c.lineWidth = r * 0.015; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(-r * 0.3, r * (-0.2 + i * 0.1)); c.quadraticCurveTo(0, r * (-0.15 + i * 0.1), r * 0.3, r * (-0.2 + i * 0.1)); c.stroke(); }
    c.restore();
  }
});
N('tissue', 'skin', 0, 0, {
  name: 'Skin cells', kind: 'Living tissue under the surface', size: 4e-4, bg: '#e8b0a0', fit: 0.42,
  where: 'Just under the skin\'s surface.', aka: ['tissue', 'cells', 'epidermis', 'capillary', 'blood'],
  facts: ['Skin is built from layers of cells packed together like bricks.', 'New cells are made at the bottom and slowly pushed up to the surface, where they die and flake off.', 'Tiny blood vessels called capillaries bring food and oxygen. Some are so narrow that blood cells have to squeeze through in single file.', 'Look for bacteria and a virus hiding here!'],
  draw(c, r, t, n) {
    const s = sprite(n, 'ti', 1400, (g, R) => {
      const Rn = rng(42);
      g.fillStyle = '#e7b5a5'; g.fillRect(-R, -R, 2 * R, 2 * R);
      const pts = []; for (let i = 0; i < 260; i++) pts.push([(Rn() - 0.5) * 2.1 * R, (Rn() - 0.5) * 2.1 * R]);
      // crude voronoi: each cell drawn as a wobbly blob sized to its nearest neighbour
      for (const p of pts) {
        let nd = 1e9; for (const q of pts) if (q !== p) nd = Math.min(nd, Math.hypot(q[0] - p[0], q[1] - p[1]));
        const rr = nd * 0.56, sh = wobblyCircle(rr, 14, 0.12, Rn);
        g.save(); g.translate(...p);
        const gr = g.createRadialGradient(-rr * 0.2, -rr * 0.2, 0, 0, 0, rr); gr.addColorStop(0, 'rgb(250,210,200)'); gr.addColorStop(1, 'rgb(225,150,140)');
        g.fillStyle = gr; blob(g, sh); g.fill(); g.strokeStyle = 'rgba(170,90,95,0.7)'; g.lineWidth = 2; g.stroke();
        disc(g, (Rn() - 0.5) * rr * 0.3, (Rn() - 0.5) * rr * 0.3, rr * 0.32, 'rgba(140,70,140,0.6)');
        g.restore();
      }
      // capillary
      g.strokeStyle = 'rgba(200,80,80,0.55)'; g.lineWidth = R * 0.07; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-R, R * 0.45); g.bezierCurveTo(-R * 0.3, R * 0.2, R * 0.2, R * 0.75, R, R * 0.5); g.stroke();
      g.strokeStyle = 'rgba(255,200,190,0.5)'; g.lineWidth = R * 0.05; g.stroke();
    });
    blit(c, s, r);
    // blood cells drifting along the capillary
    for (let i = 0; i < 8; i++) {
      const u = ((t * 0.04 + i / 8) % 1), x = lerp(-1, 1, u), y = 0.45 + (u < 0.5 ? -0.12 * Math.sin(u * TAU) : 0.2 * Math.sin((u - 0.5) * TAU));
      c.save(); c.translate(x * r, y * r); c.scale(1, 0.7); disc(c, 0, 0, r * 0.018, 'rgb(200,30,30)'); disc(c, 0, 0, r * 0.008, 'rgb(160,15,20)'); c.restore();
    }
  }
});
N('cell', 'tissue', -0.05, -0.05, {
  name: 'Human cell', kind: 'Cell (cut open)', size: 3e-5, ext: 1.1, fit: 0.42,
  where: 'One skin cell among trillions.', aka: ['cell', 'cytoplasm', 'organelles', 'membrane'],
  facts: ['Cells are the building blocks of all living things.', 'This one is cut open so you can see inside: the big purple ball is the nucleus, the control centre.', 'The bean-shaped things are mitochondria, the cell\'s power plants.', 'The cell is wrapped in a thin, oily skin called the membrane — about 8 nanometres thick.', 'About 3.8 million of your cells are replaced every second.'],
  draw(c, r, t, n) {
    const s = sprite(n, 'ce', 1400, (g, R) => {
      const Rn = rng(77);
      const sh = wobblyCircle(R * 0.95, 30, 0.06, Rn);
      const gr = g.createRadialGradient(-R * 0.2, -R * 0.2, R * 0.1, 0, 0, R);
      gr.addColorStop(0, 'rgb(255,225,215)'); gr.addColorStop(0.85, 'rgb(245,185,175)'); gr.addColorStop(1, 'rgb(200,120,120)');
      g.fillStyle = gr; blob(g, sh); g.fill();
      g.strokeStyle = 'rgb(190,90,110)'; g.lineWidth = R * 0.025; blob(g, sh); g.stroke();
      g.strokeStyle = 'rgba(255,230,230,0.8)'; g.lineWidth = R * 0.008; blob(g, sh.map(p => [p[0] * 0.985, p[1] * 0.985])); g.stroke();
      // endoplasmic reticulum around the nucleus
      g.strokeStyle = 'rgba(120,150,210,0.75)'; g.lineWidth = R * 0.014;
      for (let k = 0; k < 7; k++) { g.beginPath(); for (let a = -2.4; a < 2.4; a += 0.05) { const rr = R * (0.36 + k * 0.035) + Math.sin(a * 9 + k) * R * 0.012; const x = -0.1 * R + Math.cos(a + 0.6) * rr, y = 0.05 * R + Math.sin(a + 0.6) * rr; a === -2.4 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); }
      for (let i = 0; i < 300; i++) { const a = Rn() * TAU, d = R * (0.35 + Rn() * 0.25); disc(g, -0.1 * R + Math.cos(a) * d, 0.05 * R + Math.sin(a) * d, R * 0.006, 'rgb(70,60,150)'); }
      // golgi
      g.strokeStyle = 'rgba(230,170,60,0.9)'; g.lineWidth = R * 0.02; g.lineCap = 'round';
      for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(R * 0.5, -R * 0.35, R * (0.12 + k * 0.035), 2.2, 3.8); g.stroke(); }
      // mitochondria (the real one is a child node)
      for (let i = 0; i < 9; i++) { const a = Rn() * TAU, d = R * (0.62 + Rn() * 0.22); g.save(); g.translate(Math.cos(a) * d, Math.sin(a) * d); g.rotate(Rn() * 3); mitoShape(g, R * 0.07); g.restore(); }
      // vesicles, lysosomes, ribosome dots
      for (let i = 0; i < 26; i++) { const a = Rn() * TAU, d = R * (0.5 + Rn() * 0.4); ball(g, Math.cos(a) * d, Math.sin(a) * d, R * (0.015 + Rn() * 0.025), [150, 210, 140], [220, 255, 210], [80, 140, 80]); }
      for (let i = 0; i < 900; i++) { const a = Rn() * TAU, d = Math.sqrt(Rn()) * R * 0.9; disc(g, Math.cos(a) * d, Math.sin(a) * d, R * 0.004, 'rgba(90,60,120,0.6)'); }
      // cytoskeleton
      g.strokeStyle = 'rgba(160,110,150,0.25)'; g.lineWidth = R * 0.004;
      for (let i = 0; i < 40; i++) { const a = Rn() * TAU; g.beginPath(); g.moveTo(-0.1 * R + Math.cos(a) * R * 0.3, 0.05 * R + Math.sin(a) * R * 0.3); g.lineTo(Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9); g.stroke(); }
    });
    blit(c, s, r);
  }
});
function mitoShape(g, s) {
  g.fillStyle = 'rgb(225,110,80)'; g.beginPath(); g.ellipse(0, 0, s * 1.6, s * 0.75, 0, 0, TAU); g.fill();
  g.strokeStyle = 'rgb(150,50,40)'; g.lineWidth = s * 0.12; g.stroke();
  g.strokeStyle = 'rgb(250,200,150)'; g.lineWidth = s * 0.1;
  g.beginPath(); g.moveTo(-s * 1.3, 0); for (let i = 0; i < 8; i++) { const x = -s * 1.3 + i * s * 0.36; g.lineTo(x, (i % 2 ? 1 : -1) * s * 0.5); } g.stroke();
}
N('mitochondrion', 'cell', 0.62, 0.45, {
  name: 'Mitochondrion', kind: 'Organelle (power plant)', size: 2e-6, ext: 1.7, fit: 0.38,
  where: 'Floating in the cell.', aka: ['mitochondria', 'powerhouse', 'atp', 'energy'],
  facts: ['The "powerhouse of the cell": it burns sugar with oxygen to make ATP, the molecule cells use as fuel.', 'Mitochondria were once free-living bacteria that moved into another cell about 2 billion years ago and never left.', 'They have their own little loop of DNA — and you got all of yours from your mother.', 'A busy heart-muscle cell can have thousands of them.'],
  draw(c, r) { c.save(); c.rotate(0.5); mitoShape(c, r * 0.6); c.restore(); }
});
N('ribosome', 'cell', 0.3, -0.62, {
  name: 'Ribosome', kind: 'Protein-making machine', size: 2.5e-8, marker: true, ext: 1.6, fit: 0.38,
  where: 'In the cell — there are millions of them.', aka: ['ribosome', 'protein', 'mrna', 'rna'],
  facts: ['A tiny machine that reads instructions copied from DNA (called messenger RNA) and builds proteins.', 'It joins about 2 to 20 building blocks (amino acids) every second.', 'A single cell can have up to 10 million ribosomes.', 'Many antibiotics work by jamming bacteria\'s ribosomes but not ours.'],
  draw(c, r, t) {
    const R = rng(7);
    c.strokeStyle = 'rgb(240,200,60)'; c.lineWidth = r * 0.08; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-r * 1.5, r * 0.1); for (let x = -1.5; x < 1.5; x += 0.1) c.lineTo(x * r, r * 0.1 + Math.sin(x * 4 + t) * r * 0.05); c.stroke();
    const lump = (cx, cy, rr, col, hi, lo) => { for (let i = 0; i < 9; i++) { const a = R() * TAU, d = R() * rr * 0.5; ball(c, cx + Math.cos(a) * d, cy + Math.sin(a) * d, rr * (0.5 + R() * 0.3), col, hi, lo); } };
    lump(0, -r * 0.35, r * 0.6, [90, 130, 210], [180, 210, 255], [40, 60, 140]);
    lump(0, r * 0.45, r * 0.45, [200, 110, 200], [250, 190, 250], [120, 50, 120]);
    c.strokeStyle = 'rgb(120,220,120)'; c.lineWidth = r * 0.06; c.beginPath(); c.moveTo(r * 0.1, -r * 0.8); for (let i = 0; i < 6; i++) c.lineTo(r * (0.1 + Math.sin(i + t) * 0.15), -r * (0.8 + i * 0.12)); c.stroke();
  }
});
N('water', 'cell', -0.6, 0.55, {
  name: 'Water molecule', kind: 'Molecule (H₂O)', size: 2.8e-10, marker: true, ext: 1.3, fit: 0.38,
  where: 'Everywhere in the cell — cells are about 70% water.', aka: ['h2o', 'molecule', 'water'],
  facts: ['Two hydrogen atoms stuck to one oxygen atom, in a "V" shape (104.5° apart).', 'One drop of water has about 1,670,000,000,000,000,000,000 (1.67 sextillion) molecules.', 'The oxygen side is slightly negative and the hydrogen side slightly positive, so water molecules stick to each other. That\'s why water forms drops.', 'Some of the water in your body may once have been drunk by a dinosaur.'],
  draw(c, r, t) {
    c.globalCompositeOperation = 'lighter'; glow(c, 0, 0, r * 1.2, [120, 170, 255], 0.25); c.globalCompositeOperation = 'source-over';
    const a = 104.5 / 2 * Math.PI / 180, d = r * 0.5;
    for (const s of [-1, 1]) ball(c, Math.sin(a) * d * s, Math.cos(a) * d - r * 0.15, r * 0.32, [235, 235, 245], [255, 255, 255], [150, 150, 170]);
    ball(c, 0, -r * 0.15, r * 0.48, [220, 40, 40], [255, 140, 130], [120, 10, 10]);
  }
});
N('oxygenAtom', 'water', 0, -0.15, {
  name: 'Oxygen atom', kind: 'Atom (element 8)', size: 1.3e-10, marker: true, ext: 1.4, fit: 0.38,
  where: 'The middle of the water molecule.', aka: ['oxygen', 'o', 'element'],
  facts: ['8 protons, 8 neutrons and 8 electrons.', 'Oxygen is the most common element in your body — about 65% of your weight.', 'It\'s also the most common element in Earth\'s crust, locked up in rocks.', 'Oxygen was made inside big stars before they exploded.'],
  draw(c, r, t) { atomCloud(c, r, t, { shells: [0.25, 1], col: [255, 120, 110], p: true }); }
});
N('hydrogenAtom', 'water', 0.38, 0.17, {
  name: 'Hydrogen atom', kind: 'Atom (element 1)', size: 1.06e-10, marker: true, ext: 1.4, fit: 0.38,
  where: 'One end of the water molecule.', aka: ['hydrogen', 'h', 'element'],
  facts: ['The simplest atom: just one proton and one electron.', 'The most common element in the universe — about 74% of all normal matter.', 'Most of the hydrogen in your body was made in the Big Bang, 13.8 billion years ago.', 'The Sun shines by squashing hydrogen into helium.'],
  draw(c, r, t) { atomCloud(c, r, t, { shells: [1], col: [180, 210, 255] }); }
});

N('nucleus', 'cell', -0.1, 0.05, {
  name: 'Cell nucleus', kind: 'Organelle (control centre)', size: 9e-6, ext: 1.1, fit: 0.42,
  where: 'The middle of the cell.', aka: ['nucleus', 'chromatin', 'nucleolus'],
  facts: ['The nucleus holds the cell\'s DNA — the full instructions for building and running you.', 'The DNA inside one nucleus would be about 2 metres long if you stretched it out.', 'The darker blob is the nucleolus, where ribosomes are made.', 'Little holes called nuclear pores let messages in and out.'],
  draw(c, r, t, n) {
    const s = sprite(n, 'nu', 1200, (g, R) => {
      const Rn = rng(9);
      const gr = g.createRadialGradient(-R * 0.25, -R * 0.25, R * 0.1, 0, 0, R);
      gr.addColorStop(0, 'rgb(200,170,235)'); gr.addColorStop(0.8, 'rgb(140,100,190)'); gr.addColorStop(1, 'rgb(90,60,140)');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, R * 0.95, 0, TAU); g.fill();
      g.strokeStyle = 'rgb(80,50,130)'; g.lineWidth = R * 0.03; g.stroke();
      for (let i = 0; i < 60; i++) { const a = i / 60 * TAU; disc(g, Math.cos(a) * R * 0.95, Math.sin(a) * R * 0.95, R * 0.018, 'rgb(230,210,255)'); }
      g.strokeStyle = 'rgba(70,30,120,0.45)'; g.lineWidth = R * 0.01; g.lineCap = 'round';
      for (let k = 0; k < 46; k++) { let x = (Rn() - 0.5) * R * 1.3, y = (Rn() - 0.5) * R * 1.3, a = Rn() * TAU; g.beginPath(); g.moveTo(x, y); for (let i = 0; i < 30; i++) { a += (Rn() - 0.5) * 1.2; x += Math.cos(a) * R * 0.03; y += Math.sin(a) * R * 0.03; if (x * x + y * y > R * R * 0.8) break; g.lineTo(x, y); } g.stroke(); }
      ball(g, R * 0.25, R * 0.2, R * 0.2, [90, 50, 140], [150, 110, 200], [50, 20, 90]);
    });
    blit(c, s, r);
  }
});
N('chromosome', 'nucleus', -0.35, -0.25, {
  name: 'Chromosome', kind: 'Packed-up DNA', size: 1.4e-6, ext: 1.2, fit: 0.42,
  where: 'In the nucleus (shown here bundled up, the way it looks when a cell divides).', aka: ['chromosome', 'genes', 'chromatin', 'x chromosome'],
  facts: ['People have 46 chromosomes: 23 from mum and 23 from dad.', 'Each chromosome is one super-long DNA molecule wound around protein spools, then coiled and coiled again.', 'The X shape is two copies joined in the middle, ready for the cell to split.', 'Chromosome 1 is the biggest, with about 2,000 genes.'],
  draw(c, r, t) {
    const R = rng(3);
    // two sister chromatids joined at the centromere, each a tightly coiled fibre
    for (const rot of [0.42, -0.42]) {
      c.save(); c.rotate(rot);
      for (const sx of [-1, 1]) {
        const x0 = sx * r * 0.1;
        c.lineCap = 'round';
        const g = c.createLinearGradient(x0 - r * 0.12, 0, x0 + r * 0.12, 0);
        g.addColorStop(0, '#5a1a6a'); g.addColorStop(0.4, '#c26ad6'); g.addColorStop(1, '#4a1258');
        c.strokeStyle = g; c.lineWidth = r * 0.2;
        c.beginPath(); c.moveTo(x0, -r * 0.82); c.quadraticCurveTo(x0 * 0.2, 0, x0, r * 0.82); c.stroke();
        c.strokeStyle = 'rgba(240,190,250,0.35)'; c.lineWidth = Math.max(1, r * 0.008);
        for (let i = 0; i < 46; i++) { const u = i / 46, y = lerp(-0.8, 0.8, u) * r, xc = lerp(x0, x0 * 0.2, 1 - Math.abs(u - 0.5) * 2); c.beginPath(); c.ellipse(xc, y, r * 0.085, r * 0.025, (R() - 0.5) * 0.6, 0, TAU); c.stroke(); }
        c.fillStyle = 'rgba(40,0,50,0.25)'; for (const y of [-0.62, -0.4, -0.18, 0.25, 0.5, 0.7]) c.fillRect(x0 - r * 0.1, y * r, r * 0.2, r * 0.035);
      }
      c.restore();
    }
    ball(c, 0, 0, r * 0.07, [150, 60, 170], [220, 150, 235], [70, 20, 90]);
  }
});
N('dna', 'chromosome', 0.27, -0.55, { picK: 0.45,
  name: 'DNA double helix', kind: 'Molecule of life', size: 2.4e-8, ext: 1.1, fit: 0.42,
  ext: 3.2, where: 'Unwound from the chromosome.', aka: ['dna', 'double helix', 'genes', 'genome', 'base pairs'],
  facts: ['DNA is a twisted ladder only 2 nanometres wide. The "rungs" are pairs of letters: A pairs with T, and C pairs with G.', 'Your DNA has about 3 billion letter pairs. Typed out, it would fill a pile of books as tall as a 15-storey building.', 'You share about 60% of your genes with a banana and about 98.8% with a chimpanzee.', 'Its shape was worked out in 1953 using an X-ray photo taken by Rosalind Franklin.'],
  draw(c, r, t) {
    // the watery dark between molecules
    const g = c.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 3.2);
    g.addColorStop(0, 'rgba(6,8,22,0.92)'); g.addColorStop(0.6, 'rgba(10,10,30,0.7)'); g.addColorStop(1, 'rgba(20,10,40,0)');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, r * 3.2, 0, TAU); c.fill();
    drawDNA(c, r, t);
  }
});
function drawDNA(c, r, t) {
  c.save(); c.rotate(-0.6);
  const W2 = r * 0.09, L = r * 1.1, turn = r * 0.15, spin = t * 0.6;
  const colA = { A: [80, 200, 90], T: [240, 80, 80], C: [80, 140, 240], G: [250, 200, 60] };
  const seq = 'ATGCGTACCTGAGTCAATGCCGTAGCTTAGGCATCGATCGGATC';
  const pts = [];
  for (let i = 0, y = -L; y < L; y += turn / 10.5, i++) {
    const ph = y / turn * TAU + spin, x1 = Math.sin(ph) * W2, x2 = Math.sin(ph + Math.PI * 0.75) * W2, z1 = Math.cos(ph), z2 = Math.cos(ph + Math.PI * 0.75);
    pts.push({ y, x1, x2, z1, z2, b: seq[i % seq.length] });
  }
  const pair = { A: 'T', T: 'A', C: 'G', G: 'C' };
  // back strands, rungs, front strands
  const strand = (key, zk, front, col) => {
    c.strokeStyle = rgba(col); c.lineWidth = r * 0.018; c.lineCap = 'round';
    for (let i = 1; i < pts.length; i++) { const p = pts[i - 1], q = pts[i]; if ((p[zk] > 0) !== front) continue; c.globalAlpha = front ? 1 : 0.55; c.beginPath(); c.moveTo(p[key], p.y); c.lineTo(q[key], q.y); c.stroke(); }
    c.globalAlpha = 1;
  };
  strand('x1', 'z1', false, [90, 150, 255]); strand('x2', 'z2', false, [255, 150, 80]);
  for (const p of pts) {
    const m = (p.x1 + p.x2) / 2;
    c.lineWidth = r * 0.012;
    c.strokeStyle = rgba(colA[p.b]); c.beginPath(); c.moveTo(p.x1, p.y); c.lineTo(m, p.y); c.stroke();
    c.strokeStyle = rgba(colA[pair[p.b]]); c.beginPath(); c.moveTo(m, p.y); c.lineTo(p.x2, p.y); c.stroke();
  }
  strand('x1', 'z1', true, [120, 180, 255]); strand('x2', 'z2', true, [255, 175, 100]);
  if (r > 260) for (const p of pts) {
    if (p.z1 > 0) { disc(c, p.x1, p.y, r * 0.014, 'rgb(130,180,250)'); disc(c, p.x1 - r * 0.004, p.y - r * 0.004, r * 0.005, 'rgba(255,255,255,0.7)'); }
    if (p.z2 > 0) { disc(c, p.x2, p.y, r * 0.014, 'rgb(250,175,110)'); disc(c, p.x2 - r * 0.004, p.y - r * 0.004, r * 0.005, 'rgba(255,255,255,0.7)'); }
  }
  c.restore();
}
N('carbon', 'dna', 0.12, -0.33, {
  name: 'Carbon atom', kind: 'Atom (element 6)', size: 3.4e-10, ext: 1.3, fit: 0.42, marker: true,
  where: 'Part of DNA\'s backbone.', aka: ['carbon', 'atom', 'c', 'element', 'electron cloud'],
  facts: ['6 protons, 6 neutrons and 6 electrons.', 'Carbon is the backbone of all life on Earth — it can link up in chains, rings and webs.', 'Atoms are almost entirely empty space. If this atom were a football stadium, its nucleus would be a pea in the middle.', 'The glow is the electron cloud: electrons don\'t orbit like planets, they\'re smeared out as a cloud of "maybe here".', 'Diamonds and pencil "lead" (graphite) are both pure carbon — just arranged differently.'],
  draw(c, r, t) { atomCloud(c, r, t, { shells: [0.18, 0.6, 1], col: [130, 200, 255], p: true }); }
});
N('electron', 'carbon', 0.42, -0.25, { picK: 0.012,
  name: 'Electron', kind: 'Fundamental particle', size: 1e-18, marker: true, ext: 3e3, fit: 0.38, maxZoom: 3,
  where: 'Somewhere in the cloud — you can never know exactly where.', aka: ['electron', 'particle', 'lepton', 'electricity'],
  facts: ['As far as anyone can tell, an electron has no size at all — it acts like a point.', 'It\'s about 1,836 times lighter than a proton.', 'Electricity is electrons being pushed along wires.', 'Quantum physics says it doesn\'t have one exact spot until you measure it.', '(This dot is just a symbol — we drew it at the smallest size experiments have ruled out.)'],
  draw(c, r, t) { c.globalCompositeOperation = 'lighter'; glow(c, 0, 0, Math.max(r * 40, 3), [120, 200, 255], 0.5); glow(c, 0, 0, Math.max(r * 6, 2), [220, 240, 255], 0.9); }
});
function atomCloud(c, r, t, o) {
  c.globalCompositeOperation = 'lighter';
  for (const s of o.shells) {
    glow(c, 0, 0, r * s, o.col, 0.35 / Math.sqrt(s));
    c.strokeStyle = rgba(o.col, 0.1); c.lineWidth = Math.max(1, r * 0.004); c.beginPath(); c.arc(0, 0, r * s * 0.7, 0, TAU); c.stroke();
  }
  if (o.p) {
    for (let k = 0; k < 3; k++) {
      c.save(); c.rotate(k * Math.PI / 3 + t * 0.05);
      for (const s of [-1, 1]) { c.save(); c.translate(s * r * 0.42, 0); c.scale(1, 0.55); glow(c, 0, 0, r * 0.4, mix(o.col, [255, 255, 255], 0.3), 0.22); c.restore(); }
      c.restore();
    }
  }
  // drifting, twinkling "sightings" of electrons
  const R = rng(1);
  for (let i = 0; i < 60; i++) {
    const a = R() * TAU + t * (0.2 + R() * 0.4), d = r * Math.pow(R(), 0.8) * o.shells[o.shells.length - 1] * 0.9, tw = 0.5 + 0.5 * Math.sin(t * (2 + R() * 3) + i);
    c.fillStyle = rgba(mix(o.col, [255, 255, 255], 0.6), 0.6 * tw); c.fillRect(Math.cos(a) * d, Math.sin(a) * d, 1.5, 1.5);
  }
  c.globalCompositeOperation = 'source-over';
  disc(c, 0, 0, Math.max(1.2, r * 1e-4), 'rgba(255,230,200,0.95)');
}
N('cNucleus', 'carbon', 0, 0, {
  name: 'Carbon nucleus', kind: 'Atomic nucleus', size: 5.5e-15, maxR: 2.2, marker: true, ext: 1.4, fit: 0.42, zone: 'quantum',
  where: 'The tiny heart of the carbon atom.', aka: ['nucleus', 'atomic nucleus', 'nuclear', 'protons and neutrons'],
  facts: ['6 protons (red) and 6 neutrons (blue), squeezed together.', 'It\'s about 60,000 times smaller than the whole atom, but holds 99.97% of its mass.', 'Protons push each other away, but the "strong force" glues them together even harder.', 'A teaspoon of pure nuclear matter would weigh about 5 billion tonnes.'],
  draw(c, r, t) {
    c.globalCompositeOperation = 'lighter'; glow(c, 0, 0, r * 1.3, [255, 200, 120], 0.25); c.globalCompositeOperation = 'source-over';
    const balls = nucleusBalls(12, 6);
    balls.sort((a, b) => a[2] - b[2]);
    for (const [x, y, z, p] of balls) { const jx = Math.sin(t * 7 + x * 30) * 0.02, jy = Math.cos(t * 6 + y * 30) * 0.02; const rr = r * 0.3 * (1 + z * 0.15); ball(c, (x + jx) * r * 0.6, (y + jy) * r * 0.6, rr, p ? [220, 50, 50] : [60, 110, 220], p ? [255, 160, 150] : [160, 200, 255], p ? [110, 10, 10] : [20, 40, 120]); }
  }
});
function nucleusBalls(n, protons) {
  const out = [], R = rng(n * 7 + protons);
  for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, phi = Math.acos(1 - 2 * u), th = i * 2.39996; const k = Math.cbrt(R()) * 0.9; out.push([Math.sin(phi) * Math.cos(th) * k, Math.sin(phi) * Math.sin(th) * k, Math.cos(phi) * k, i < protons]); }
  return out;
}
N('proton', 'cNucleus', 0.25, -0.18, {
  name: 'Proton', kind: 'Particle in the nucleus', size: 1.68e-15, maxR: 5, marker: true, ext: 1.4, fit: 0.42,
  where: 'Inside the carbon nucleus.', aka: ['proton', 'hadron', 'baryon'],
  facts: ['Made of three quarks — two "up" and one "down" — held together by gluons.', 'Most of a proton\'s mass doesn\'t come from the quarks at all, but from the energy of the gluons zooming around inside.', 'Protons are incredibly stable: they may last longer than 10³⁴ years.', 'The number of protons decides which element an atom is. 6 = carbon, 79 = gold.'],
  draw(c, r, t) { hadron(c, r, t, ['u', 'u', 'd']); }
});
N('neutron', 'cNucleus', -0.28, 0.12, {
  name: 'Neutron', kind: 'Particle in the nucleus', size: 1.7e-15, maxR: 5, marker: true, ext: 1.4, fit: 0.42,
  where: 'Inside the carbon nucleus.', aka: ['neutron', 'hadron', 'baryon'],
  facts: ['One "up" quark and two "down" quarks.', 'It has no electric charge, which is how it got its name.', 'On its own, outside a nucleus, a neutron falls apart in about 15 minutes.', 'Neutron stars are giant balls of almost nothing but neutrons, packed so tight a sugar-cube of it weighs as much as a mountain.'],
  draw(c, r, t) { hadron(c, r, t, ['u', 'd', 'd']); }
});
function hadron(c, r, t, q) {
  const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, 'rgba(255,240,220,0.25)'); g.addColorStop(0.8, 'rgba(255,160,120,0.15)'); g.addColorStop(1, 'rgba(255,120,80,0)');
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
  const cols = [[255, 60, 60], [60, 255, 90], [70, 120, 255]];
  const pos = q.map((_, i) => { const a = i / 3 * TAU + Math.sin(t * 1.7 + i) * 0.06; const d = r * (0.42 + 0.02 * Math.sin(t * 2.3 + i * 2)); return [Math.cos(a) * d, Math.sin(a) * d]; });
  // gluon springs
  c.lineWidth = Math.max(1, r * 0.012);
  for (let i = 0; i < 3; i++) {
    const [ax, ay] = pos[i], [bx, by] = pos[(i + 1) % 3], L = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / L, ny = (bx - ax) / L;
    c.strokeStyle = 'rgba(255,240,180,0.7)'; c.beginPath();
    for (let k = 0; k <= 40; k++) { const u = k / 40, w = Math.sin(u * 40 + t * 15) * r * 0.03; const x = lerp(ax, bx, u) + nx * w, y = lerp(ay, by, u) + ny * w; k ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.stroke();
  }
  // sea of short-lived quark pairs
  const R = rng(3);
  for (let i = 0; i < 18; i++) { const a = R() * TAU + t * 0.3, d = R() * r * 0.85; c.fillStyle = `rgba(255,255,255,${(0.25 + 0.25 * Math.sin(t * 3 + i * 1.7)).toFixed(3)})`; c.beginPath(); c.arc(Math.cos(a) * d, Math.sin(a) * d, r * 0.012, 0, TAU); c.fill(); }
  c.globalCompositeOperation = 'lighter';
  pos.forEach(([x, y], i) => { glow(c, x, y, r * 0.22, cols[i], 0.7); glow(c, x, y, r * 0.05, [255, 255, 255], 0.9); });
  c.globalCompositeOperation = 'source-over';
  if (r > 60) { c.fillStyle = '#fff'; c.font = `700 ${Math.min(26, r * 0.08)}px -apple-system, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; pos.forEach(([x, y], i) => c.fillText(q[i], x, y - r * 0.09)); }
}
function quarkDraw(c, r, t, col) {
  // a point-like particle wrapped in a flickering cloud of its own colour field
  c.globalCompositeOperation = 'lighter';
  const s = Math.max(r, 2);
  glow(c, 0, 0, s * 40, col, 0.07);
  glow(c, 0, 0, s * 9, col, 0.25 + 0.05 * Math.sin(t * 5));
  const R = rng(7);
  for (let i = 0; i < 24; i++) { const a = R() * TAU + t * (0.3 + R() * 0.5), d = s * (1.5 + R() * 9), tw = 0.5 + 0.5 * Math.sin(t * 2.5 + i * 2.1); glow(c, Math.cos(a) * d, Math.sin(a) * d, s * (0.6 + R()), mix(col, [255, 255, 255], 0.3), 0.25 * tw); }
  glow(c, 0, 0, s * 1.6, [255, 255, 255], 0.9);
  c.globalCompositeOperation = 'source-over';
}
N('upQuark', 'proton', 0.42, 0, { picK: 0.05,
  name: 'Up quark', kind: 'Fundamental particle', size: 1e-18, marker: true, ext: 300, fit: 0.42, zone: 'quantum',
  where: 'Inside the proton. Quarks are never found alone.', aka: ['quark', 'up quark', 'fundamental', 'gluon', 'strong force'],
  facts: ['Quarks are some of the smallest things we know of. Experiments show they\'re smaller than 10⁻¹⁸ m — maybe they have no size at all.', 'They come in 6 "flavours": up, down, charm, strange, top and bottom.', 'Quarks have a kind of charge called "colour" (red, green, blue) — nothing to do with real colours.', 'If you try to pull a quark out, the energy you use makes new quarks instead!', 'Below this, physics runs out of experiments… but you can keep zooming to the Planck length.'],
  draw(c, r, t) { quarkDraw(c, r, t, [255, 60, 60]); }});
N('downQuark', 'proton', -0.21, -0.364, { picK: 0.05,
  name: 'Down quark', kind: 'Fundamental particle', size: 1e-18, marker: true, ext: 300, fit: 0.42,
  where: 'Inside the proton.', aka: ['quark', 'down quark'],
  facts: ['Slightly heavier than an up quark, with −1/3 of an electron\'s charge… (up quarks have +2/3).', 'Two ups and a down add up to +1: the proton\'s charge.', 'The name "quark" comes from a line in James Joyce\'s book Finnegans Wake: "Three quarks for Muster Mark!"'],
  draw(c, r, t) { quarkDraw(c, r, t, [70, 120, 255]); }
});
N('planck', 'upQuark', 0, 0, {
  name: 'Planck length', kind: 'The smallest length that makes sense', size: 1.6e-35, marker: true, ext: 1.2, fit: 0.42, bg: '#05010a', maxZoom: 2.5,
  where: 'The bottom of everything (as far as we know).', aka: ['planck', 'quantum foam', 'smallest', 'string theory', 'bottom'],
  facts: ['About 1.6 × 10⁻³⁵ m. A proton is about 100 billion billion (10²⁰) times bigger.', 'At this size, scientists think space itself may stop being smooth and become a bubbling "quantum foam".', 'Nobody knows what really happens here — we\'d need a theory that joins gravity and quantum physics.', 'String theory imagines tiny vibrating strings around this size.', 'You made it! You\'ve zoomed through about 62 powers of ten, from the whole universe to here.'],
  draw(c, r, t, n) {
    c.save(); clipCircle(c, r);
    c.fillStyle = '#05010a'; c.fillRect(-r, -r, 2 * r, 2 * r);
    c.globalCompositeOperation = 'lighter';
    const R = rng(5);
    for (let i = 0; i < 70; i++) {
      const a = R() * TAU, d = Math.sqrt(R()) * r, sp = 0.5 + R() * 2, ph = R() * TAU;
      const life = (Math.sin(t * sp + ph) + 1) / 2, s = r * (0.04 + R() * 0.16) * life;
      const col = [[140, 60, 255], [60, 200, 255], [255, 80, 200], [255, 220, 120]][i % 4];
      ring(c, Math.cos(a + t * 0.05) * d, Math.sin(a + t * 0.05) * d, s, rgba(col, 0.5 * life), Math.max(1, r * 0.006));
      glow(c, Math.cos(a + t * 0.05) * d, Math.sin(a + t * 0.05) * d, s * 0.8, col, 0.12 * life);
    }
    // vibrating strings
    c.lineWidth = Math.max(1, r * 0.004);
    for (let i = 0; i < 12; i++) {
      const cx = (R() - 0.5) * r * 1.4, cy = (R() - 0.5) * r * 1.4, rr = r * (0.05 + R() * 0.08), m = 3 + (i % 5);
      c.strokeStyle = `rgba(255,255,255,${0.35 + 0.3 * Math.sin(t * 3 + i)})`; c.beginPath();
      for (let k = 0; k <= 60; k++) { const a = k / 60 * TAU, w = rr * (1 + 0.25 * Math.sin(a * m + t * 6 + i)); k ? c.lineTo(cx + Math.cos(a) * w, cy + Math.sin(a) * w) : c.moveTo(cx + Math.cos(a) * w, cy + Math.sin(a) * w); }
      c.stroke();
    }
    c.restore();
  }
});

// ---------- blood, bacteria, viruses ----------
N('rbc', 'tissue', 0.3, 0.52, {
  name: 'Red blood cell', kind: 'Blood cell', size: 7.5e-6, ext: 1.1, fit: 0.4,
  where: 'Squeezing through a capillary.', aka: ['blood', 'red blood cell', 'erythrocyte', 'haemoglobin'],
  facts: ['Shaped like a doughnut without the hole, so it can bend and squeeze through tiny tubes.', 'You have about 25 trillion of them — the most common cell in your body.', 'Each one carries oxygen using about 270 million haemoglobin molecules, which is also what makes blood red.', 'They have no nucleus, and each lasts about 120 days.'],
  draw(c, r) {
    const g = c.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
    g.addColorStop(0, 'rgb(150,10,20)'); g.addColorStop(0.35, 'rgb(175,20,30)'); g.addColorStop(0.75, 'rgb(225,60,60)'); g.addColorStop(0.95, 'rgb(170,20,25)'); g.addColorStop(1, 'rgba(120,10,15,0)');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(255,170,160,0.4)'; c.lineWidth = r * 0.04; c.beginPath(); c.arc(-r * 0.05, -r * 0.05, r * 0.72, 3.4, 5); c.stroke();
  }
});
N('hemoglobin', 'rbc', 0.3, -0.3, {
  name: 'Haemoglobin', kind: 'Protein', size: 6.5e-9, marker: true, ext: 1.2, fit: 0.42,
  where: 'Packed inside the red blood cell.', aka: ['hemoglobin', 'protein', 'iron', 'oxygen carrier'],
  facts: ['A protein made of 4 folded chains, each holding an iron atom in a ring called "heme".', 'Each one can carry 4 oxygen molecules.', 'Iron + oxygen is why blood is red (and why rust is red too!).', 'Proteins are long chains of building blocks called amino acids that fold into exact 3D shapes.'],
  draw(c, r, t) {
    const R = rng(12), cols = [[220, 80, 90], [230, 120, 80], [200, 90, 160], [240, 100, 120]];
    for (let q = 0; q < 4; q++) {
      const cx = (q % 2 ? 1 : -1) * r * 0.3, cy = (q < 2 ? -1 : 1) * r * 0.3;
      c.strokeStyle = rgba(cols[q]); c.lineWidth = r * 0.08; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); let x = cx, y = cy; c.moveTo(x, y);
      for (let i = 0; i < 26; i++) { x = cx + (R() - 0.5) * r * 0.5; y = cy + (R() - 0.5) * r * 0.5; c.lineTo(x, y); }
      c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.3)'; c.lineWidth = r * 0.02; c.stroke();
      ball(c, cx * 0.9, cy * 0.9, r * 0.08, [255, 120, 30], [255, 220, 150], [150, 50, 0]);
    }
  }
});
N('bacterium', 'tissue', -0.55, -0.4, {
  name: 'Bacterium (E. coli)', kind: 'Single-celled life', size: 2.2e-6, ext: 1.4, fit: 0.4,
  where: 'Wandering around the skin\'s surface.', aka: ['bacteria', 'germ', 'e coli', 'microbe'],
  facts: ['Bacteria are living things made of just one cell, with no nucleus.', 'This kind, E. coli, mostly lives harmlessly in your gut and even helps make vitamin K.', 'In perfect conditions, one bacterium can split into two every 20 minutes.', 'It swims by spinning its corkscrew tails (flagella) like propellers, up to 100,000 times a minute.', 'Bacteria were the first life on Earth, over 3.5 billion years ago.'],
  draw(c, r, t) {
    c.save(); c.rotate(0.4);
    c.strokeStyle = 'rgba(200,220,170,0.7)'; c.lineWidth = Math.max(1, r * 0.015);
    for (let k = 0; k < 6; k++) { c.beginPath(); const y0 = (k - 2.5) * r * 0.08; c.moveTo(-r * 0.45, y0); for (let x = 0; x < 1; x += 0.02) c.lineTo(-r * 0.45 - x * r * 0.9, y0 + Math.sin(x * 18 - t * 12 + k) * r * 0.05 + (k - 2.5) * x * r * 0.1); c.stroke(); }
    const g = c.createLinearGradient(0, -r * 0.2, 0, r * 0.2); g.addColorStop(0, '#b7d68c'); g.addColorStop(0.4, '#88b860'); g.addColorStop(1, '#4f7a34');
    c.fillStyle = g; c.beginPath(); c.roundRect(-r * 0.5, -r * 0.2, r, r * 0.4, r * 0.2); c.fill();
    c.strokeStyle = '#3b5a28'; c.lineWidth = r * 0.02; c.stroke();
    c.strokeStyle = 'rgba(60,90,40,0.5)'; c.lineWidth = r * 0.012; c.beginPath(); for (let x = -0.35; x < 0.35; x += 0.02) c.lineTo(x * r, Math.sin(x * 25) * r * 0.06); c.stroke();
    c.fillStyle = 'rgba(220,240,200,0.5)'; for (let i = 0; i < 40; i++) c.fillRect(-r * 0.45 + (i * 37 % 90) / 100 * r, -r * 0.18 + (i * 53 % 36) / 100 * r, r * 0.01, r * 0.01);
    c.restore();
  }
});
N('phage', 'bacterium', 0.12, -0.12, {
  name: 'Bacteriophage', kind: 'Virus that attacks bacteria', size: 2e-7, ext: 1.2, fit: 0.42,
  where: 'Landing on the E. coli bacterium.', aka: ['phage', 'virus', 't4'],
  facts: ['A virus that only infects bacteria. It looks like a tiny moon lander!', 'It lands on its legs, stabs the bacterium with its tail and squirts its DNA in like a syringe.', 'Phages are the most common living-ish things on Earth: about 10³¹ of them.', 'Doctors are starting to use phages to fight bacteria that antibiotics can\'t kill.'],
  draw(c, r, t) {
    const k = r;
    c.strokeStyle = '#cfd8e8'; c.lineWidth = Math.max(1, k * 0.03);
    for (const s of [-1, 1]) for (const m of [0.6, 1]) { c.beginPath(); c.moveTo(0, k * 0.55); c.lineTo(s * k * 0.35 * m, k * 0.75); c.lineTo(s * k * 0.45 * m, k * 0.98); c.stroke(); }
    c.fillStyle = '#9fb0c8'; c.fillRect(-k * 0.07, -k * 0.1, k * 0.14, k * 0.66);
    c.strokeStyle = 'rgba(60,70,90,0.6)'; c.lineWidth = k * 0.012; for (let y = -0.08; y < 0.55; y += 0.05) { c.beginPath(); c.moveTo(-k * 0.07, y * k); c.lineTo(k * 0.07, y * k); c.stroke(); }
    c.fillStyle = '#b8c4d8'; c.fillRect(-k * 0.16, k * 0.52, k * 0.32, k * 0.06);
    c.save(); c.translate(0, -k * 0.45);
    c.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + Math.PI / 6; c.lineTo(Math.cos(a) * k * 0.35, Math.sin(a) * k * 0.42); } c.closePath();
    const g = c.createLinearGradient(-k * 0.35, 0, k * 0.35, 0); g.addColorStop(0, '#e6ecf6'); g.addColorStop(1, '#7d8ca8');
    c.fillStyle = g; c.fill(); c.strokeStyle = '#4c5874'; c.lineWidth = k * 0.02; c.stroke();
    c.beginPath(); c.moveTo(-k * 0.3, -k * 0.21); c.lineTo(0, 0); c.lineTo(k * 0.3, -k * 0.21); c.moveTo(0, 0); c.lineTo(0, k * 0.42); c.stroke();
    c.restore();
  }
});
N('virus', 'tissue', 0.55, -0.35, {
  name: 'Virus (coronavirus)', kind: 'Virus', size: 1.2e-7, marker: true, ext: 1.4, fit: 0.38,
  where: 'Floating near the skin cells.', aka: ['virus', 'coronavirus', 'covid', 'flu', 'germ'],
  facts: ['Viruses are tiny packets of genes in a protein shell. They can\'t do anything on their own — they hijack cells to copy themselves.', 'This kind is about 100 nanometres wide: 1,000 of them in a row would barely span a hair\'s width.', 'The spikes are like keys that unlock the doors of your cells.', 'Washing hands with soap breaks apart the fatty coat of viruses like this one.'],
  draw(c, r, t) {
    const R = rng(5);
    for (let i = 0; i < 26; i++) { const a = i / 26 * TAU + R() * 0.1; c.strokeStyle = '#c63c3c'; c.lineWidth = r * 0.05; c.beginPath(); c.moveTo(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6); c.lineTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85); c.stroke(); ball(c, Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88, r * 0.09, [220, 60, 60], [255, 150, 140], [120, 20, 20]); }
    ball(c, 0, 0, r * 0.66, [180, 190, 200], [240, 245, 250], [90, 100, 115]);
    for (let i = 0; i < 18; i++) { const a = R() * TAU, d = R() * r * 0.5; ball(c, Math.cos(a) * d, Math.sin(a) * d, r * 0.04, [240, 180, 60], [255, 230, 150], [150, 100, 20]); }
  }
});

// ---------- gold ----------
N('goldAtom', 'ring', 0.8, 0, {
  name: 'Gold atom', kind: 'Atom (element 79)', size: 2.9e-10, marker: true, ext: 1.3, fit: 0.42,
  where: 'One of about 10²² atoms in the ring.', aka: ['gold', 'au', 'element', 'atom'],
  facts: ['79 protons, 118 neutrons and 79 electrons.', 'Gold\'s electrons move so fast (over half the speed of light near the nucleus) that Einstein\'s relativity changes how they absorb light — that\'s why gold is yellow instead of silver!', 'Gold atoms can be flattened into a sheet just a few hundred atoms thick: gold leaf.', 'The symbol Au comes from "aurum", Latin for gold.'],
  draw(c, r, t) { atomCloud(c, r, t, { shells: [0.06, 0.15, 0.3, 0.5, 0.75, 1], col: [255, 205, 90], p: true }); }
});
N('goldNucleus', 'goldAtom', 0, 0, {
  name: 'Gold nucleus', kind: 'Atomic nucleus', size: 1.4e-14, marker: true, ext: 1.3, fit: 0.42,
  where: 'The heart of the gold atom.', aka: ['gold nucleus'],
  facts: ['197 particles packed together: 79 protons and 118 neutrons.', 'Big nuclei need extra neutrons to keep the protons from pushing the nucleus apart.', 'Gold nuclei are made when neutron stars collide — the 2017 crash seen by gravitational-wave detectors made several Earths\' worth of gold.'],
  draw(c, r, t) {
    c.globalCompositeOperation = 'lighter'; glow(c, 0, 0, r * 1.2, [255, 200, 120], 0.25); c.globalCompositeOperation = 'source-over';
    const balls = nucleusBalls(120, 50).sort((a, b) => a[2] - b[2]);
    for (const [x, y, z, p] of balls) ball(c, x * r * 0.85, y * r * 0.85, r * 0.11 * (1 + z * 0.15), p ? [220, 50, 50] : [60, 110, 220], p ? [255, 160, 150] : [160, 200, 255], p ? [110, 10, 10] : [20, 40, 120]);
  }
});

// ---------- pond water ----------
N('drop', 'pond', 0.1, 0.05, {
  name: 'Drop of pond water', kind: 'Water drop (5 mm)', size: 5e-3, ext: 1.1, fit: 0.42, zone: 'micro', bg: '#a8d6d8',
  where: 'Scooped from the duck pond.', aka: ['drop', 'droplet', 'pond water', 'microscope'],
  facts: ['Under a microscope, a drop of pond water is a busy little zoo.', 'Antonie van Leeuwenhoek first saw these "animalcules" with a homemade microscope in 1674.', 'Tiny algae in water like this make about half of all the oxygen on Earth.'],
  draw(c, r, t, n) {
    const g = c.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.05, 0, 0, r);
    g.addColorStop(0, 'rgb(225,248,245)'); g.addColorStop(0.7, 'rgb(170,215,215)'); g.addColorStop(1, 'rgb(110,170,175)');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
    const R = rng(8);
    c.strokeStyle = 'rgba(60,120,80,0.35)'; c.lineWidth = Math.max(1, r * 0.004);
    for (let i = 0; i < 60; i++) { const a = R() * TAU, d = Math.sqrt(R()) * r * 0.9, x = Math.cos(a) * d + Math.sin(t * 0.3 + i) * r * 0.01, y = Math.sin(a) * d; c.beginPath(); c.arc(x, y, r * (0.004 + R() * 0.01), 0, TAU); c.stroke(); }
    for (let i = 0; i < 30; i++) { const a = R() * TAU, d = Math.sqrt(R()) * r * 0.9; c.fillStyle = 'rgba(60,140,70,0.45)'; c.fillRect(Math.cos(a) * d, Math.sin(a) * d, r * 0.03, r * 0.004); }
    c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = r * 0.03; c.beginPath(); c.arc(0, 0, r * 0.85, 3.6, 4.4); c.stroke();
    c.strokeStyle = 'rgba(80,140,150,0.8)'; c.lineWidth = r * 0.01; c.beginPath(); c.arc(0, 0, r * 0.995, 0, TAU); c.stroke();
  }
});
N('tardigrade', 'drop', 0.3, -0.25, {
  name: 'Tardigrade (water bear)', kind: 'Micro-animal', size: 5e-4, ext: 1.2, fit: 0.42,
  where: 'Paddling through the drop of pond water.', aka: ['water bear', 'moss piglet', 'tardigrade'],
  facts: ['The toughest animal known. Tardigrades can survive boiling, freezing to near absolute zero, and even the vacuum of outer space.', 'When things get bad, they curl up into a dried-out ball called a "tun" and can stay like that for decades.', 'They have 8 stubby legs with tiny claws.', 'A tardigrade crash-landed on the Moon in 2019 aboard an Israeli spacecraft.'],
  draw(c, r, t) {
    c.save(); c.rotate(-0.3 + Math.sin(t * 0.5) * 0.08);
    const body = [235, 210, 190], hi = [255, 245, 235], lo = [170, 140, 120];
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
      const x = -r * 0.55 + i * r * 0.36, ph = Math.sin(t * 3 + i * 1.3 + (s > 0 ? 1 : 0)) * r * 0.04;
      c.save(); c.translate(x + ph, s * r * 0.28); c.scale(1, 1.2); ball(c, 0, s * r * 0.08, r * 0.11, body, hi, lo); c.restore();
      c.strokeStyle = '#6a5040'; c.lineWidth = Math.max(1, r * 0.012); for (const k of [-1, 0, 1]) { c.beginPath(); c.moveTo(x + ph + k * r * 0.03, s * r * 0.48); c.lineTo(x + ph + k * r * 0.05, s * r * 0.54); c.stroke(); }
    }
    for (let i = 0; i < 5; i++) { const x = -r * 0.6 + i * r * 0.3; ball(c, x, 0, r * 0.3, body, hi, lo); }
    ball(c, r * 0.75, 0, r * 0.22, body, hi, lo);
    disc(c, r * 0.86, -r * 0.08, r * 0.025, '#222'); disc(c, r * 0.86, r * 0.08, r * 0.025, '#222');
    c.fillStyle = 'rgba(200,120,110,0.8)'; c.beginPath(); c.arc(r * 0.95, 0, r * 0.04, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(150,120,100,0.35)'; c.lineWidth = r * 0.01; for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(-r * 0.75 + i * r * 0.3, 0, r * 0.3, -1.2, 1.2); c.stroke(); }
    c.restore();
  }
});
N('paramecium', 'drop', -0.35, 0.1, {
  name: 'Paramecium', kind: 'Single-celled swimmer', size: 2.5e-4, ext: 1.15, fit: 0.42,
  where: 'Zooming around the drop.', aka: ['paramecium', 'protist', 'cilia'],
  facts: ['One single cell shaped like a slipper, covered in thousands of tiny hairs called cilia that beat like oars.', 'It can swim about 10 times its own length every second.', 'It eats bacteria by sweeping them into a groove that works like a mouth.', 'It has two nuclei: a big one for everyday jobs and a small one for reproduction.'],
  draw(c, r, t) {
    c.save(); c.rotate(0.8 + t * 0.1);
    c.strokeStyle = 'rgba(120,170,120,0.5)'; c.lineWidth = Math.max(1, r * 0.008);
    for (let i = 0; i < 90; i++) { const a = i / 90 * TAU, x = Math.cos(a) * r * 0.95, y = Math.sin(a) * r * 0.38, w = Math.sin(t * 14 + i * 0.6) * 0.3; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a + w) * r * 0.06, y + Math.sin(a + w) * r * 0.06 * 2.5); c.stroke(); }
    const g = c.createRadialGradient(-r * 0.2, -r * 0.1, r * 0.05, 0, 0, r);
    g.addColorStop(0, 'rgba(230,250,220,0.9)'); g.addColorStop(1, 'rgba(140,190,140,0.85)');
    c.fillStyle = g; c.beginPath(); c.ellipse(0, 0, r * 0.95, r * 0.38, 0, 0, TAU); c.fill(); c.strokeStyle = 'rgba(70,120,70,0.8)'; c.lineWidth = r * 0.012; c.stroke();
    c.strokeStyle = 'rgba(80,130,80,0.6)'; c.beginPath(); c.moveTo(-r * 0.1, -r * 0.35); c.quadraticCurveTo(r * 0.05, -r * 0.05, -r * 0.05, r * 0.05); c.stroke();
    ball(c, r * 0.05, 0.05 * r, r * 0.17, [190, 160, 210], [240, 220, 250], [120, 90, 150]);
    for (const x of [-0.6, 0.6]) ring(c, x * r, 0, r * 0.08, 'rgba(110,170,220,0.8)', r * 0.015);
    for (let i = 0; i < 10; i++) disc(c, (i / 10 - 0.5) * r * 1.4, Math.sin(i * 2) * r * 0.2, r * 0.03, 'rgba(180,140,80,0.7)');
    c.restore();
  }
});
N('amoeba', 'drop', -0.05, 0.45, {
  name: 'Amoeba', kind: 'Shape-shifting cell', size: 5e-4, ext: 1.2, fit: 0.42,
  where: 'Creeping along the bottom of the drop.', aka: ['amoeba', 'protist', 'pseudopod'],
  facts: ['An amoeba has no fixed shape. It moves by pushing out blobby "false feet" called pseudopods.', 'It eats by wrapping itself around food and swallowing it whole.', 'Some amoebas have 200 times more DNA than humans.'],
  draw(c, r, t) {
    const R = rng(4), pts = [];
    for (let i = 0; i < 18; i++) { const a = i / 18 * TAU, k = 0.6 + 0.3 * Math.sin(a * 3 + t * 0.6) + 0.15 * Math.sin(a * 5 - t * 0.9 + 1); pts.push([Math.cos(a) * r * k, Math.sin(a) * r * k]); }
    const g = c.createRadialGradient(-r * 0.1, -r * 0.1, r * 0.05, 0, 0, r);
    g.addColorStop(0, 'rgba(235,225,250,0.85)'); g.addColorStop(1, 'rgba(170,150,200,0.7)');
    c.fillStyle = g; blob(c, pts); c.fill(); c.strokeStyle = 'rgba(110,90,150,0.8)'; c.lineWidth = r * 0.012; c.stroke();
    for (let i = 0; i < 40; i++) { const a = R() * TAU, d = R() * r * 0.45; disc(c, Math.cos(a) * d, Math.sin(a) * d, r * 0.012, 'rgba(120,100,150,0.6)'); }
    ball(c, r * 0.05, -r * 0.05, r * 0.12, [160, 120, 200], [220, 200, 250], [100, 70, 140]);
    for (let i = 0; i < 3; i++) ring(c, -r * 0.2 + i * r * 0.15, r * 0.2, r * 0.05, 'rgba(120,180,120,0.8)', r * 0.012);
  }
});
N('diatom', 'drop', 0.45, 0.3, {
  name: 'Diatom', kind: 'Glass-shelled algae', size: 6e-5, ext: 1.1, fit: 0.42,
  where: 'Drifting in the drop.', aka: ['diatom', 'algae', 'plankton', 'phytoplankton'],
  facts: ['A tiny alga that lives inside a shell made of glass (silica), covered in beautiful patterns.', 'Diatoms make about 20% of the oxygen you breathe.', 'When they die, their glass shells pile up into a powder used in toothpaste and filters.'],
  draw(c, r, t) {
    c.save(); c.rotate(t * 0.05);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, 'rgba(230,255,240,0.95)'); g.addColorStop(0.8, 'rgba(160,220,190,0.9)'); g.addColorStop(1, 'rgba(90,160,130,0.9)');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, r * 0.95, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(60,120,90,0.5)'; c.lineWidth = Math.max(0.6, r * 0.006);
    for (let i = 0; i < 48; i++) { const a = i / 48 * TAU; c.beginPath(); c.moveTo(Math.cos(a) * r * 0.12, Math.sin(a) * r * 0.12); c.lineTo(Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92); c.stroke(); }
    for (let k = 1; k < 9; k++) for (let i = 0; i < 48; i++) { const a = (i + 0.5) / 48 * TAU, d = r * (0.1 + k * 0.1); disc(c, Math.cos(a) * d, Math.sin(a) * d, r * 0.012, 'rgba(50,110,80,0.5)'); }
    disc(c, 0, 0, r * 0.1, 'rgba(160,140,60,0.6)');
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; c.fillStyle = 'rgba(160,130,50,0.5)'; c.beginPath(); c.ellipse(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45, r * 0.15, r * 0.07, a, 0, TAU); c.fill(); }
    c.restore();
  }
});

// ---------- leaf ----------
N('leafSurface', 'leaf', -0.1, 0.1, {
  name: 'Leaf surface', kind: 'Plant tissue', size: 4e-4, bg: '#6aa84f', zone: 'micro', fit: 0.42,
  where: 'The underside of the oak leaf.', aka: ['stomata', 'leaf cells', 'epidermis'],
  facts: ['The leaf\'s skin is made of jigsaw-puzzle-shaped cells locked together.', 'The little mouths are stomata ("mouths" in Greek). They open to let carbon dioxide in and oxygen and water vapour out.', 'A single leaf can have over a million stomata.', 'They close at night and on very dry days to save water.'],
  draw(c, r, t, n) {
    const s = sprite(n, 'ls', 1400, (g, R) => {
      const Rn = rng(14);
      g.fillStyle = '#88c070'; g.fillRect(-R, -R, 2 * R, 2 * R);
      g.strokeStyle = 'rgba(50,100,40,0.8)'; g.lineWidth = 3;
      for (let y = -R; y < R; y += 70) for (let x = -R + ((y / 70) % 2) * 50; x < R; x += 100) {
        const pts = []; for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, k = 1 + 0.25 * Math.sin(a * 4 + Rn() * 2); pts.push([x + Math.cos(a) * 52 * k, y + Math.sin(a) * 37 * k]); }
        g.fillStyle = rgba(mix([130, 190, 100], [160, 210, 120], Rn())); blob(g, pts); g.fill(); g.stroke();
      }
      for (let i = 0; i < 34; i++) {
        const x = (Rn() - 0.5) * 1.8 * R, y = (Rn() - 0.5) * 1.8 * R;
        g.save(); g.translate(x, y); g.rotate(Rn() * 3);
        for (const s2 of [-1, 1]) { g.fillStyle = 'rgb(90,160,70)'; g.beginPath(); g.ellipse(s2 * 9, 0, 11, 26, 0, 0, TAU); g.fill(); g.strokeStyle = 'rgb(40,90,30)'; g.lineWidth = 2; g.stroke(); for (let k = 0; k < 4; k++) disc(g, s2 * 9, -14 + k * 9, 3, 'rgb(40,130,40)'); }
        g.fillStyle = 'rgb(30,60,25)'; g.beginPath(); g.ellipse(0, 0, 3, 16, 0, 0, TAU); g.fill();
        g.restore();
      }
    });
    blit(c, s, r);
  }
});
N('plantCell', 'leafSurface', 0.05, -0.05, {
  name: 'Plant cell', kind: 'Cell', size: 6e-5, ext: 1.1, fit: 0.42,
  where: 'Inside the leaf.', aka: ['plant cell', 'cell wall', 'vacuole'],
  facts: ['Plant cells have a stiff wall made of cellulose — that\'s what wood and paper are made of.', 'The big clear sac in the middle is the vacuole, a water tank that keeps the cell firm.', 'The green beans are chloroplasts, which capture sunlight.', 'When plants wilt, it\'s because their vacuoles are running low on water.'],
  draw(c, r, t) {
    c.save(); c.rotate(0.15);
    const w = r * 0.9, h = r * 0.6;
    c.fillStyle = '#5c8a3a'; c.beginPath(); c.roundRect(-w, -h, 2 * w, 2 * h, r * 0.08); c.fill();
    c.fillStyle = '#c8e6a8'; c.beginPath(); c.roundRect(-w * 0.94, -h * 0.9, 2 * w * 0.94, 2 * h * 0.9, r * 0.06); c.fill();
    c.fillStyle = 'rgba(200,230,250,0.75)'; c.beginPath(); c.roundRect(-w * 0.6, -h * 0.55, w * 1.25, h * 1.1, r * 0.15); c.fill();
    c.strokeStyle = 'rgba(100,150,190,0.7)'; c.lineWidth = r * 0.01; c.stroke();
    ball(c, -w * 0.75, h * 0.45, r * 0.12, [150, 110, 190], [210, 190, 240], [90, 60, 130]);
    const R = rng(3);
    for (let i = 0; i < 22; i++) {
      const u = i / 22, perim = u * 4, side = perim | 0, f = perim - side;
      const x = side === 0 ? lerp(-w, w, f) : side === 1 ? w : side === 2 ? lerp(w, -w, f) : -w;
      const y = side === 0 ? -h : side === 1 ? lerp(-h, h, f) : side === 2 ? h : lerp(h, -h, f);
      const px = x * 0.8 + Math.sin(t * 0.4 + i) * r * 0.02, py = y * 0.75;
      c.save(); c.translate(px, py); c.rotate(R() * 3); c.fillStyle = '#2f8a2a'; c.beginPath(); c.ellipse(0, 0, r * 0.09, r * 0.05, 0, 0, TAU); c.fill(); c.strokeStyle = '#1b5a18'; c.lineWidth = r * 0.008; c.stroke(); c.restore();
    }
    c.restore();
  }
});
N('chloroplast', 'plantCell', 0.65, -0.45, {
  name: 'Chloroplast', kind: 'Organelle (solar panel)', size: 5e-6, ext: 1.1, fit: 0.42,
  where: 'Lining the inside of the plant cell.', aka: ['chloroplast', 'chlorophyll', 'photosynthesis', 'thylakoid'],
  facts: ['The place where photosynthesis happens: sunlight + water + carbon dioxide → sugar + oxygen.', 'The green colour comes from chlorophyll, which soaks up red and blue light and bounces back green.', 'The stacks of green coins are called grana, made of thylakoids.', 'Like mitochondria, chloroplasts were once free-living bacteria that moved into another cell.'],
  draw(c, r, t) {
    c.save(); c.rotate(0.3);
    c.fillStyle = '#9ccc65'; c.beginPath(); c.ellipse(0, 0, r, r * 0.55, 0, 0, TAU); c.fill();
    c.strokeStyle = '#3e7a20'; c.lineWidth = r * 0.03; c.stroke();
    c.strokeStyle = 'rgba(60,120,30,0.5)'; c.lineWidth = r * 0.012; c.beginPath(); c.moveTo(-r * 0.8, 0); c.lineTo(r * 0.8, 0); c.stroke();
    for (let i = 0; i < 7; i++) {
      const x = -r * 0.66 + i * r * 0.22, y = Math.sin(i * 1.7) * r * 0.15;
      for (let k = 0; k < 6; k++) { c.fillStyle = k % 2 ? '#2e7d32' : '#43a047'; c.beginPath(); c.roundRect(x - r * 0.07, y - r * 0.15 + k * r * 0.05, r * 0.14, r * 0.04, r * 0.02); c.fill(); }
    }
    c.restore();
  }
});
N('pollen', 'flower', -0.05, 0.05, {
  name: 'Pollen grain', kind: 'Plant sperm cell carrier', size: 3e-5, marker: true, ext: 1.3, fit: 0.42,
  where: 'On the daisy\'s yellow middle.', aka: ['pollen', 'hay fever', 'allergy'],
  facts: ['Pollen carries a plant\'s male cells to other flowers so they can make seeds.', 'Daisy pollen is spiky so it hooks onto passing insects.', 'Pollen is so tough that grains from millions of years ago are found in rocks — scientists use them to learn about ancient climates.', 'Hay fever is your body over-reacting to pollen floating in the air.'],
  draw(c, r, t) {
    const R = rng(2);
    for (let i = 0; i < 40; i++) { const a = i * 2.39996, s = Math.cos(i * 0.9); const x = Math.cos(a) * r * 0.62, y = Math.sin(a) * r * 0.62; c.fillStyle = 'rgb(220,170,40)'; c.beginPath(); c.moveTo(x * 1.42, y * 1.42); c.lineTo(x - y * 0.12, y + x * 0.12); c.lineTo(x + y * 0.12, y - x * 0.12); c.fill(); }
    ball(c, 0, 0, r * 0.66, [235, 190, 50], [255, 240, 150], [160, 110, 10]);
    for (let i = 0; i < 25; i++) { const a = R() * TAU, d = R() * r * 0.5; ball(c, Math.cos(a) * d, Math.sin(a) * d, r * 0.05, [240, 200, 60], [255, 245, 170], [170, 120, 20]); }
    for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; disc(c, Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4, r * 0.08, 'rgba(150,100,20,0.5)'); }
  }
});

// "lens" scenes melt in as you zoom towards them instead of popping in as a disc
for (const id of ['plains', 'county', 'city', 'park', 'lawn', 'skin', 'tissue', 'leafSurface', 'neighborhood']) { W.nodes[id].lens = true; W.nodes[id].maxR = W.nodes[id].maxR || 8; }

// put the proton and neutron exactly on top of a front-facing ball in the nucleus picture
{
  const balls = nucleusBalls(12, 6);
  const front = p => balls.filter(b => b[3] === p).sort((a, b) => b[2] - a[2])[0];
  const [px, py] = front(true), [nx, ny] = front(false);
  Object.assign(W.nodes.proton, { x: px * 0.6, y: py * 0.6 });
  Object.assign(W.nodes.neutron, { x: nx * 0.6, y: ny * 0.6 });
}
