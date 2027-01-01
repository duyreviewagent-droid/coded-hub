// The two places: the Giant Bedroom (where you hide) and the Waiting Hall (the lobby you walk around in).
// Colliders: boxes {t:'b', x,z centre, w (x size), d (z size), y bottom, h height} and upright cylinders {t:'c', x,z,r,y,h}.
// soft: true = blocks sight (curtains, blankets, tent walls, laundry) but you can walk through it.
const B = (x, z, w, d, h, m, y = 0, o = {}) => ({ t: 'b', x, z, w, d, h, y, m, ...o });
const C = (x, z, r, h, m, y = 0, o = {}) => ({ t: 'c', x, z, r, h, y, m, ...o });
const SOFT = { soft: true };
const walls = (W, D, H) => [B(0, -D / 2 - 0.5, W + 2, 1, H, 'wall'), B(0, D / 2 + 0.5, W + 2, 1, H, 'wall'), B(-W / 2 - 0.5, 0, 1, D + 2, H, 'wall'), B(W / 2 + 0.5, 0, 1, D + 2, H, 'wall')];
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function giantBedroom() {
  const W = 64, D = 48, H = 16, c = walls(W, D, H);
  // ---- BED (north-west). Crawl under it (crouch), or climb the book stairs onto the quilt and hide behind the pillows.
  for (const [x, z] of [[-29.5, -22.5], [-18.5, -22.5], [-29.5, -9.5], [-18.5, -9.5]]) c.push(C(x, z, 0.45, 1.5, 'bedleg'));
  c.push(B(-24, -16, 12, 14, 1.5, 'bed', 1.5));
  c.push(B(-24, -23.5, 12.6, 0.8, 7, 'headboard'));
  c.push(B(-24, -8.9, 12.2, 0.12, 1.25, 'skirt', 0.25, SOFT));        // quilt hanging over the foot end
  c.push(B(-24, -20.6, 9.5, 2.6, 1.3, 'pillow', 3.0, SOFT));          // pillows on top
  c.push(B(-16.8, -11.5, 2.4, 2.4, 2.2, 'books'), B(-14.4, -11.5, 2.4, 2.4, 1.1, 'books'));
  c.push(B(-14.6, -21, 4, 4, 4, 'nightstand'), C(-14.6, -21, 0.35, 3.2, 'lamp', 4));
  // ---- WINDOW with long curtains (stand behind them) and a radiator underneath
  c.push(B(-7.5, -22.3, 4.6, 0.35, 15.6, 'curtain', 0.2, SOFT), B(7.5, -22.3, 4.6, 0.35, 15.6, 'curtain', 0.2, SOFT));
  c.push(B(0, -23.35, 9, 0.9, 2.6, 'radiator'));
  // ---- DOLLHOUSE (open at the back)
  c.push(B(-6.8, -14, 0.4, 6, 9, 'doll'), B(2.8, -14, 0.4, 6, 9, 'doll'));
  c.push(B(-5.1, -11.2, 3.8, 0.4, 9, 'dollfront'), B(1.1, -11.2, 3.8, 0.4, 9, 'dollfront'), B(-2, -11.2, 2.4, 0.4, 5.6, 'dollfront', 3.4));
  c.push(B(-2, -14, 9.2, 5.2, 0.4, 'dollfloor', 4.2), B(-2, -14, 10, 6, 0.4, 'dollroof', 9));
  c.push(B(-5.4, -15.6, 2.2, 1.0, 1.0, 'dollsofa'));
  // ---- TOY TENT (walls block sight, walk right in)
  c.push(C(10, -12, 3.2, 5.2, 'tent', 0, SOFT));
  // ---- WARDROBE (north-east): one door shut, one swung open, clothes and a long coat inside
  c.push(B(26, -23.7, 10, 0.6, 14, 'wardrobe'), B(21.3, -21, 0.6, 6, 14, 'wardrobe'), B(30.7, -21, 0.6, 6, 14, 'wardrobe'));
  c.push(B(26, -21, 10, 6, 0.8, 'wardrobe', 13.2), B(26, -21, 8.8, 5.4, 0.4, 'wplinth'));
  c.push(B(23.8, -17.8, 4.4, 0.4, 12.6, 'wdoor', 0.5), B(30.8, -15.6, 0.4, 4.4, 12.6, 'wdoorOpen', 0.5));
  c.push(B(27.4, -21, 5.6, 3, 5.5, 'clothes', 6.5, SOFT), B(29.2, -21.6, 1.6, 2.2, 10.5, 'coat', 0.9, SOFT));
  c.push(B(23.2, -22.2, 2.4, 2.4, 1.1, 'shoebox', 0.4));
  // ---- DESK + CHAIR (east wall)
  for (const [x, z] of [[24.5, -7.5], [31.5, -7.5], [24.5, 3.5], [31.5, 3.5]]) c.push(C(x, z, 0.3, 5, 'deskleg'));
  c.push(B(28, -2, 8, 12, 0.5, 'desk', 5));
  for (const [x, z] of [[20.1, -3.4], [22.9, -3.4], [20.1, -0.6], [22.9, -0.6]]) c.push(C(x, z, 0.22, 2.6, 'chairleg'));
  c.push(B(21.5, -2, 3.6, 3.6, 0.4, 'chair', 2.6), B(19.9, -2, 0.4, 3.6, 4.2, 'chairback', 3.0));
  c.push(C(29.5, 6.8, 1.3, 2.4, 'bin'));
  // ---- BOOKSHELF (west wall). Book stairs lead up to the first shelf; hide behind the book lying flat.
  c.push(B(-30, -1.8, 4, 0.4, 14, 'shelf'), B(-30, 11.8, 4, 0.4, 14, 'shelf'), B(-30, 5, 4, 14, 0.4, 'shelf', 13.6));
  c.push(B(-30, 5, 4, 13.2, 0.45, 'board'));
  for (const y of [4.0, 8.0, 12.0]) c.push(B(-30, 5, 4, 13.2, 0.4, 'board', y));
  { // rows of books against the back of each shelf
    const r = rng(42);
    for (const [base, room] of [[0.45, 3.5], [4.4, 3.6], [8.4, 3.6], [12.4, 1.2]]) {
      let z = -1.6;
      while (z < 11.3) {
        const n = 2 + Math.floor(r() * 5), w = n * (0.45 + r() * 0.2);
        if (z + w > 11.6) break;
        const hgt = Math.min(room - 0.2, room * (0.6 + r() * 0.35));
        c.push(B(-31.3, z + w / 2, 1.4, w, hgt, 'bookrow', base, { seed: Math.floor(r() * 1e6) }));
        z += w + (r() < 0.35 ? 1.2 + r() * 1.5 : 0.05);
      }
    }
  }
  c.push(B(-28.5, 3, 1.2, 3.4, 1.3, 'bookflat', 0.45));
  c.push(B(-26.8, 9.5, 2.4, 2.4, 3.3, 'books'), B(-24.4, 9.5, 2.4, 2.4, 2.2, 'books'), B(-22.0, 9.5, 2.4, 2.4, 1.1, 'books'));
  // ---- TEDDY, BALL, BLOCK TOWER
  c.push(C(-14, -2, 2.3, 4.4, 'teddy'));
  c.push(C(5, -4, 1.7, 3.4, 'ball'));
  c.push(B(8, 0, 2.4, 2.4, 4.8, 'ablock2'), B(10.6, 0.6, 2.4, 2.4, 2.4, 'ablock'), B(9.2, 2.9, 2.4, 2.4, 2.4, 'ablock'));
  // ---- TOY TRAIN on the rug
  c.push(B(-1, 9.6, 3, 1.6, 1.8, 'traincar'), B(2.6, 9.6, 3, 1.6, 1.8, 'traincar'), B(6.4, 9.6, 3.4, 1.8, 2.6, 'engine'));
  // ---- TOY BOX (jump in off the block; there's a block inside to climb back out)
  c.push(B(-10, 10.7, 7, 0.4, 2.2, 'toybox'), B(-10, 15.3, 7, 0.4, 2.2, 'toybox'), B(-13.3, 13, 0.4, 5, 2.2, 'toybox'), B(-6.7, 13, 0.4, 5, 2.2, 'toybox'));
  c.push(B(-5.3, 13, 2.4, 2.4, 1.1, 'ablockS'), B(-12.1, 11.9, 1.6, 1.6, 1.1, 'ablockS'));
  // ---- BEAN BAG
  c.push(C(12, 10, 3.2, 3.2, 'beanbag'));
  // ---- CARDBOARD BOX FORT (open towards the middle of the room)
  c.push(B(1, 20.8, 6, 0.4, 3.6, 'cardboard'), B(-1.8, 18.5, 0.4, 5, 3.6, 'cardboard'), B(3.8, 18.5, 0.4, 5, 3.6, 'cardboard'), B(1, 18.5, 6, 5, 0.4, 'cardboardTop', 3.2));
  c.push(B(1, 16.1, 5.2, 0.1, 1.4, 'flap', 1.8, SOFT));
  // ---- DRESSER (south-west) with its drawers pulled out like stairs
  c.push(B(-20, 21.5, 10, 5, 4.4, 'dresser'));
  c.push(B(-20, 17.2, 8, 3.6, 1.1, 'drawer'), B(-20, 17.8, 8, 2.4, 1.1, 'drawer', 1.1), B(-20, 18.4, 8, 1.2, 1.1, 'drawer', 2.2));
  c.push(C(-23, 21.8, 1.1, 1.7, 'piggy', 4.4));
  // ---- LAUNDRY BASKET on its side + a pile of clothes spilling out (crouch in the pile!)
  c.push(B(29.8, 16, 0.4, 5, 4, 'basket'), B(27.5, 13.7, 5, 0.4, 4, 'basket'), B(27.5, 18.3, 5, 0.4, 4, 'basket'), B(27.5, 16, 5, 5, 0.4, 'basketTop', 3.6));
  c.push(C(23.4, 16, 2.6, 1.35, 'laundry', 0, SOFT));
  // ---- PLANT in the corner, lego bricks on the floor
  c.push(C(28.5, 20.5, 1.8, 3, 'plant'));
  c.push(B(15, 4, 2, 1, 0.45, 'lego', 0, { col: '#e8352c' }), B(-18, 6, 1, 2, 0.45, 'lego', 0, { col: '#2f6bff' }), B(18.5, 19.5, 2, 1, 0.45, 'lego', 0, { col: '#ffcc00' }), B(-6, -6, 1, 2, 0.45, 'lego', 0, { col: '#34c759' }));

  return {
    id: 0, name: 'The Giant Bedroom', W, D, roof: H, colliders: c,
    // hiders start in the middle of the rug; seekers count facing the wall by the door
    spawns: [[0, 3], [3, 4.5], [-3, 4.5], [0, 0], [4, 1.5], [-4, 1.5], [2, -1.2], [-2, -1.2]],
    seekSpots: [[14, 22.8], [11, 22.8], [17, 22.8]],
    // hiding places the computer hiders know about: [x, z, crouch, quality 0..1]
    hides: [
      [-26, -18, 1, 0.55], [-21.5, -14, 1, 0.45], [-27.5, -12.5, 1, 0.5], [-22, -21.5, 1, 0.6],
      [-17.3, -21, 0, 0.7], [-8, -23.4, 0, 0.8], [7.5, -23.4, 0, 0.8],
      [24.4, -19.5, 0, 0.85, 0.4], [29.2, -23.0, 0, 0.9, 0.4], [26.8, -19.3, 1, 0.6, 0.4],
      [28, -5, 1, 0.35], [30.5, 1.5, 1, 0.45], [21.5, -2, 1, 0.25],
      [14.8, 14.6, 1, 0.55], [10, -12, 1, 0.8], [11, -10.8, 1, 0.75],
      [1, 19.6, 1, 0.8], [2.8, 19.9, 1, 0.75], [23, 16, 1, 0.85], [28.6, 15, 1, 0.7], [28.6, 17.2, 1, 0.7],
      [-5.6, -12.2, 1, 0.65], [1.8, -12.3, 1, 0.65], [-17, -0.5, 1, 0.5], [31.0, 23.0, 1, 0.6],
      [-2, 11, 1, 0.3], [-14.3, 16.7, 1, 0.45], [-14.2, 20.2, 1, 0.5], [-29.85, 3, 1, 0.75, 0.45],
      [-24, -22.4, 1, 0.9, 3.0], [-29.3, 6, 1, 0.6, 4.4], [-17.5, 22.5, 1, 0.5, 4.4],
    ],
    ground: 'wood', blurb: 'Under the bed, the wardrobe, the tent, the toy box…', window: { x0: -5.2, x1: 5.2, y0: 4.2, y1: 13 },
  };
}

function waitingHall() {
  const W = 34, D = 24, H = 10, c = walls(W, D, H);
  c.push(B(-11, -9.6, 8, 2.4, 2.2, 'counter'));                                   // the shop counter
  c.push(C(7, -5, 2.1, 0.55, 'tramp', 0, { bounce: 13 }), C(12, 3, 2.1, 0.55, 'tramp', 0, { bounce: 13 }), C(3.5, 6.5, 1.6, 0.55, 'tramp', 0, { bounce: 11 }));
  c.push(B(-12, 7.5, 2.4, 2.4, 1.1, 'ablock'), B(-14.4, 7.5, 2.4, 2.4, 2.2, 'ablock'), B(-14.4, 9.9, 2.4, 2.4, 3.3, 'ablock'));
  c.push(C(0, -1.5, 1.9, 1.0, 'fountain'));
  c.push(C(-3, 8, 2.2, 4, 'tent', 0, SOFT));
  c.push(B(14.5, -9, 3, 3, 1.6, 'giftbox'), C(-15, -2, 1.2, 2.2, 'plantS'));
  return {
    id: 1, name: 'Waiting Hall', W, D, roof: H, colliders: c,
    spawns: [[-4, 2], [4, 2], [-2, 4.5], [2, 4.5], [-5, -3], [5, -2], [-1, -5], [1.5, -5.5]],
    seekSpots: [[0, 4]], hides: [],
    shop: { x: -11, z: -6.6, r: 2.0 },
    ground: 'hall',
  };
}

function giantKitchen() {
  const W = 60, D = 44, H = 16, c = walls(W, D, H);
  // ---- COUNTER along the back wall, with a cupboard left open underneath (top 6.0)
  c.push(B(-12.5, -19.5, 33, 5, 0.6, 'worktop', 5.4));
  c.push(B(-21.5, -19.6, 15, 4.8, 5.4, 'cabinet'), B(-2, -19.6, 12, 4.8, 5.4, 'cabinet'));
  c.push(B(-14.3, -14.5, 0.3, 5, 5, 'cupdoor', 0.2));
  c.push(C(-13.1, -21.1, 0.8, 1.6, 'pan'), C(-9.0, -18.4, 0.9, 2.2, 'potS'));
  c.push(C(-24, -18.9, 1.4, 3, 'jar', 6), B(-18, -20.5, 4, 2.5, 2.5, 'breadbox', 6), C(-2, -20, 1.2, 4, 'mixer', 6));
  // step stool + cookbooks up to the worktop
  for (let i = 0; i < 5; i++) c.push(B(-27, -15.8 + i * 2.4, 2.4, 2.4, 5.5 - i * 1.1, i < 2 ? 'stool' : 'books'));
  // ---- OVEN, FRIDGE, and the gap behind the fridge
  c.push(B(9, -19.5, 6, 5, 6, 'oven'), B(21, -18.5, 8, 7, 15, 'fridge'));
  c.push(C(27, -12, 1.5, 2.4, 'bucket'));
  c.push(B(9, -16.9, 2.2, 0.15, 3, 'towel', 2.4, SOFT));
  // ---- KITCHEN TABLE with a long tablecloth (crawl underneath) and chairs
  for (const [x, z] of [[-7.4, -3.4], [7.4, -3.4], [-7.4, 5.4], [7.4, 5.4]]) c.push(C(x, z, 0.35, 5, 'tableleg'));
  c.push(B(0, 1, 16, 10, 0.5, 'ktable', 5));
  c.push(B(0, -4.1, 16.2, 0.12, 3.6, 'cloth', 1.4, SOFT), B(0, 6.1, 16.2, 0.12, 3.6, 'cloth', 1.4, SOFT));
  for (const [x, z, ry] of [[-11, 1, 0], [11, 1, 2], [-4, -7.6, 1], [4, -7.6, 1]]) {
    const along = ry === 1, bx = ry === 0 ? -1.6 : ry === 2 ? 1.6 : 0, bz = along ? -1.6 : 0;
    for (const [dx, dz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) c.push(C(x + dx, z + dz, 0.22, 2.6, 'chairleg'));
    c.push(B(x, z, 3.6, 3.6, 0.4, 'chair', 2.6), B(x + bx, z + bz, along ? 3.6 : 0.4, along ? 0.4 : 3.6, 4.2, 'chairback', 3.0));
  }
  // ---- PANTRY on the west wall, door wide open
  c.push(B(-28, 3.8, 4, 0.4, 14, 'pantry'), B(-28, 14.2, 4, 0.4, 14, 'pantry'), B(-28, 9, 4, 10.8, 0.6, 'pantry', 13.4));
  c.push(B(-28.5, 9, 3, 10, 0.3, 'pshelf', 4), B(-28.5, 9, 3, 10, 0.3, 'pshelf', 8));
  c.push(B(-23.8, 14.45, 4.4, 0.3, 13, 'pdoor', 0.3), C(-28.6, 6.3, 1.1, 2.4, 'sack'));
  // ---- TRASH CAN, CEREAL BOXES, BIG POT
  c.push(C(22, 8, 1.8, 4.5, 'trashcan'));
  c.push(B(14, -6, 4, 1.6, 6, 'cereal'), B(17.5, -4.5, 1.6, 4, 5, 'cereal2'));
  c.push(C(-20, 8, 2, 3, 'bigpot'));
  // ---- PAPER GROCERY BAG tipped over, apples rolling out
  c.push(B(-12, 20.6, 6, 0.3, 4, 'bag'), B(-14.85, 18.3, 0.3, 4.6, 4, 'bag'), B(-9.15, 18.3, 0.3, 4.6, 4, 'bag'), B(-12, 18.3, 6, 4.6, 0.3, 'bagTop', 3.7));
  c.push(C(-10, 14, 0.9, 1.8, 'apple'), C(-13.6, 14.6, 0.85, 1.7, 'apple'), C(-7.8, 16.4, 0.8, 1.6, 'orange'));
  // ---- DOG BED (soft, crawl in) and bowl
  c.push(C(16, 15, 2.4, 1.3, 'dogbed', 0, SOFT), C(20, 12.5, 1.0, 0.6, 'bowl'));
  return {
    id: 2, name: 'The Giant Kitchen', W, D, roof: H, colliders: c,
    spawns: [[0, 11], [3, 11.5], [-3, 11.5], [0, 13.5], [5, 13], [-5, 13], [2, 15], [-2, 15]],
    seekSpots: [[14, 20.8], [11, 20.8], [17, 20.8]],
    hides: [
      [-11, -20.5, 0, 0.85], [-12.5, -18.2, 1, 0.8], [5, -20.5, 0, 0.5], [28.5, -21, 0, 0.6], [27.5, -18, 0, 0.5],
      [0, 1, 1, 0.75], [-5, 2, 1, 0.65], [5, 0, 1, 0.65], [-11, 1, 1, 0.25], [11, 1, 1, 0.25],
      [-28, 11.5, 0, 0.8], [-27.6, 8.6, 1, 0.7], [-12, 19.4, 1, 0.8], [-10.4, 19.8, 0, 0.7],
      [22, 10.4, 1, 0.45], [14, -7.6, 1, 0.45], [29.0, -13.7, 1, 0.5], [-29.1, -9, 0, 0.55], [16, 15, 1, 0.7],
      [-20, 10.6, 1, 0.45], [-24, -21.3, 1, 0.8, 6], [-5, -21.3, 1, 0.6, 6], [-27, -19, 1, 0.5, 6],
    ],
    ground: 'kitchen', blurb: 'Under the tablecloth, the pantry, the grocery bag…', window: { x0: -18, x1: -6, y0: 8, y1: 13.5 },
  };
}

function giantBackyard() {
  const W = 72, D = 52, c = walls(W, D, 9);
  // ---- TREEHOUSE (north-west): log steps up to a porch, a hut round the trunk
  c.push(C(-24, -14, 1.8, 26, 'trunk'));
  for (const [x, z] of [[-29.1, -18.6], [-18.9, -18.6], [-29.1, -9.4], [-18.9, -9.4], [-14.9, -15], [-14.9, -12.2]]) c.push(C(x, z, 0.35, 6, 'deckpost'));
  c.push(B(-24, -14, 11, 10, 0.6, 'deck', 6), B(-16.5, -13.6, 4, 3.4, 0.6, 'deck', 6));
  c.push(B(-24, -18.8, 11, 0.4, 4.6, 'hut', 6.6), B(-24, -9.2, 11, 0.4, 4.6, 'hut', 6.6), B(-29.3, -14, 0.4, 10, 4.6, 'hut', 6.6));
  c.push(B(-18.7, -16.7, 0.4, 3.8, 4.6, 'hut', 6.6), B(-18.7, -10.9, 0.4, 3.0, 4.6, 'hut', 6.6), B(-18.7, -13.6, 0.4, 2.4, 1.6, 'hut', 9.6));
  c.push(B(-24, -14, 11.6, 10.6, 0.5, 'hutroof', 11.2));
  for (let i = 0; i < 5; i++) c.push(B(-13.3 + i * 2.4, -13.6, 2.4, 2.4, 5.5 - i * 1.1, 'logstep'));
  // ---- SHED (north-east), door on the west side
  c.push(B(26, -24.8, 12, 0.4, 9, 'shed'), B(26, -15.2, 12, 0.4, 9, 'shed'), B(31.8, -20, 0.4, 10, 9, 'shed'));
  c.push(B(20.2, -23, 0.4, 3.2, 9, 'shed'), B(20.2, -17, 0.4, 3.2, 9, 'shed'), B(20.2, -20, 0.4, 2.8, 4.5, 'shed', 4.5));
  c.push(B(26, -20, 12.4, 10.4, 0.5, 'shedroof', 9));
  c.push(B(24.5, -22.4, 4, 2.6, 2.4, 'mower'), B(30.6, -18, 1.6, 4, 5, 'shedshelf'));
  // ---- SWINGS + SLIDE (walk up the ladder, slide down — or walk up the slide)
  c.push(C(8, -10, 0.3, 9, 'swingpost'), C(8, -2, 0.3, 9, 'swingpost'));
  c.push(B(14, -8, 2.6, 2.6, 4.4, 'slidetop'));
  for (let i = 0; i < 3; i++) c.push(B(14, -10.5 - i * 2.4, 2.6, 2.4, 3.3 - i * 1.1, 'ladder'));
  for (let i = 1; i <= 9; i++) c.push(B(14, -6.7 + (i - 0.5) * 0.9, 2.2, 0.9, 4.4 - 0.44 * i, 'slidestep'));
  // ---- SANDBOX with a sandcastle
  c.push(B(-3, 4.25, 10, 0.5, 0.9, 'sandwall'), B(-3, 11.75, 10, 0.5, 0.9, 'sandwall'), B(-7.75, 8, 0.5, 7, 0.9, 'sandwall'), B(1.75, 8, 0.5, 7, 0.9, 'sandwall'));
  c.push(C(-3.5, 8, 1.4, 2.4, 'castle'), C(0, 6, 0.8, 1.3, 'pail'));
  // ---- PADDLING POOL (wade in)
  c.push(B(15, 6.4, 10, 0.8, 1.2, 'poolwall'), B(15, 13.6, 10, 0.8, 1.2, 'poolwall'), B(10.4, 10, 0.8, 6.4, 1.2, 'poolwall'), B(19.6, 10, 0.8, 6.4, 1.2, 'poolwall'));
  // ---- DOGHOUSE
  c.push(B(-32.8, 8, 0.4, 6, 5, 'dogh'), B(-30, 5.2, 6, 0.4, 5, 'dogh'), B(-30, 10.8, 6, 0.4, 5, 'dogh'));
  c.push(B(-27.2, 6, 0.4, 2, 5, 'dogh'), B(-27.2, 10, 0.4, 2, 5, 'dogh'), B(-27.2, 8, 0.4, 2, 2, 'dogh', 3), B(-30, 8, 6.6, 6.6, 0.4, 'doghroof', 5));
  c.push(C(-24.6, 5.4, 1, 0.5, 'bowl'));
  // ---- BUSHES, TALL GRASS, LEAF PILE (all soft: step inside and vanish)
  for (const [x, z, r, h] of [[-14, 20, 3, 3.2], [-26, 20, 3.2, 3.4], [31, 4, 3, 3.2], [8, -21, 3.4, 3.6], [-8, -22, 2.8, 3]]) c.push(C(x, z, r, h, 'bush', 0, SOFT));
  c.push(B(28, 15, 8, 6, 2.2, 'tallgrass', 0, SOFT), C(-16, -2, 2.6, 1.4, 'leaves', 0, SOFT));
  // ---- PICNIC TABLE, GRILL, WHEELBARROW, GNOME, TRAMPOLINE, FLOWERS
  for (const [x, z] of [[-7.6, -9.6], [-0.4, -9.6], [-7.6, -6.4], [-0.4, -6.4]]) c.push(C(x, z, 0.25, 3.2, 'ptleg'));
  c.push(B(-4, -8, 8, 4, 0.4, 'ptable', 3.2), B(-4, -10.9, 8, 1.2, 0.3, 'bench', 1.9), B(-4, -5.1, 8, 1.2, 0.3, 'bench', 1.9));
  c.push(C(20, 20, 1.6, 4, 'grill'), B(-20, 14, 3, 5, 2.2, 'barrow'), C(-10, -16, 0.9, 3.2, 'gnome'));
  c.push(C(0, -16, 2.4, 0.55, 'tramp', 0, { bounce: 13 }));
  c.push(B(-2, -24.6, 20, 1.8, 0.45, 'flowerbed'));
  for (const x of [-10, -5, 0, 5, 9]) c.push(C(x, -24.6, 0.25, 7 + (x % 3), 'flower', 0.45));
  return {
    id: 3, name: 'The Giant Backyard', W, D, roof: 0, colliders: c, outdoor: true,
    spawns: [[2, 1], [5, 1], [-1, 1], [2, -2], [5, -3.5], [-1, -2], [3.5, 3], [0, 3]],
    seekSpots: [[0, 24.8], [-3, 24.8], [3, 24.8]],
    hides: [
      [-27.5, -17, 1, 0.9, 6.6], [-26, -11, 1, 0.85, 6.6], [-24, -11.4, 0, 0.35],
      [27, -17, 0, 0.75], [30.5, -23.5, 1, 0.85], [22.5, -19.5, 1, 0.6],
      [-30.5, 8, 1, 0.85], [-14, 20, 1, 0.8], [-26, 20, 1, 0.8], [31, 4, 1, 0.8], [8, -21, 1, 0.8], [-8, -22, 1, 0.75],
      [28, 15, 1, 0.8], [26, 13.5, 1, 0.75], [-16, -2, 1, 0.8], [-4, -8, 1, 0.3], [21.8, 21.6, 1, 0.45],
      [-20, 17.2, 1, 0.45], [-10, -17.9, 1, 0.4], [-3.5, 10, 1, 0.3, 0], [14, -8, 1, 0.3, 4.4],
    ],
    ground: 'grass', blurb: 'The treehouse, the shed, bushes, tall grass…',
  };
}


// ---------------------------------------------------------------- pieces that are shared by a room map and the Giant House
// Each returns colliders + hiding places in local coordinates, moved by (ox, oz).
const shift = (list, ox, oz) => list.map(c => ({ ...c, x: c.x + ox, z: c.z + oz }));
const shiftHides = (list, ox, oz) => list.map(h => [h[0] + ox, h[1] + oz, ...h.slice(2)]);

function bathroomParts() {
  const c = [];
  // ---- BATHTUB (south-west): bath-stool stairs up, bubbles inside, a soap stack to climb back out, a half-drawn shower curtain
  c.push(B(-16, 21.5, 22, 1, 5, 'tub'), B(-16, 10.5, 22, 1, 5, 'tub'), B(-26.5, 16, 1, 12, 5, 'tub'), B(-5.5, 16, 1, 12, 5, 'tub'));
  c.push(B(-16, 16, 20, 10, 0.8, 'tubfloor'));
  for (let i = 0; i < 4; i++) c.push(B(-8.8, 8.8 - i * 2.4, 2.4, 2.4, 4.4 - i * 1.1, 'bathstep'));
  for (let i = 0; i < 3; i++) c.push(B(-7.2, 19.8 - i * 2.4, 2.4, 2.4, 1.1 + i * 1.1, 'soapstack', 0.8));
  c.push(B(-17, 16, 17, 9.6, 2.6, 'bubbles', 0.8, SOFT));
  c.push(B(-21, 10.2, 11, 0.2, 10.5, 'showercurtain', 4.5, SOFT));
  // ---- TOILET, toilet-paper pyramid, plunger, brush
  c.push(B(4, 21, 5.6, 2, 8.5, 'tank'), C(4, 17.2, 2.4, 3.8, 'toilet'));
  c.push(C(9.4, 20.6, 1.0, 2, 'tp'), C(11.6, 20.6, 1.0, 2, 'tp'), C(10.5, 20.6, 1.0, 2, 'tp', 2));
  c.push(C(-1.5, 20.4, 0.9, 6, 'plunger'), C(13.6, 21, 0.8, 4.5, 'brush'));
  // ---- VANITY (south-east) with the cupboard under the sink left open
  c.push(B(16, 18.6, 4, 6.8, 7, 'vanity'), B(25, 18.6, 4, 6.8, 7, 'vanity'), B(20.5, 18.5, 13, 7, 1, 'vanitytop', 7));
  c.push(B(17.9, 12.6, 0.3, 4.8, 5.8, 'vdoor', 0.5), C(21.8, 20.6, 0.8, 3, 'bottle'));
  // ---- BIG TOWELS on a rail (stand behind them), a tipped-over hamper with clothes spilling out
  c.push(B(26, 2, 0.8, 7, 11.5, 'towelbig', 1.0, SOFT), B(26, -8, 0.8, 6, 11, 'towelbig', 1.4, SOFT));
  c.push(B(27.6, -17, 0.8, 8, 5, 'hamper'), B(24, -20.6, 8, 0.8, 5, 'hamper'), B(24, -13.4, 8, 0.8, 5, 'hamper'), B(24, -17, 8, 8, 0.6, 'hamperTop', 4.4));
  c.push(C(17.8, -17, 2.4, 1.35, 'laundry', 0, SOFT));
  // ---- TOWEL CUBBIES (west wall), a giant rubber duck, the scale, shampoo bottles, a bin
  c.push(B(-26, -11.8, 4, 0.4, 12, 'cubby'), B(-26, 1.8, 4, 0.4, 12, 'cubby'), B(-26, -5, 4, 14, 0.4, 'cubby', 11.6), B(-26, -5, 4, 13.2, 0.45, 'cubboard'));
  for (const y of [4, 8]) c.push(B(-26, -5, 4, 13.2, 0.4, 'cubboard', y));
  for (const [z, y, h] of [[-9, 0.45, 2.6], [-1.5, 0.45, 2.2], [-8, 4.4, 2.4], [-2, 4.4, 2.8], [-5, 8.4, 2.2]]) c.push(B(-27.2, z, 1.6, 3.4, h, 'towelstack', y));
  c.push(C(-8, -6, 2.6, 5, 'duckbig'), B(4, -2, 5, 4, 0.4, 'scale'));
  c.push(C(-2, 12.4, 1.3, 5, 'shampoo'), C(-0.4, 14.9, 1.1, 4, 'shampoo2'), C(12, -19, 1.4, 2.6, 'bin'));
  const hides = [
    [-17, 16, 1, 0.95, 0.8], [-22, 18, 1, 0.9, 0.8], [-12, 13.5, 1, 0.9, 0.8],
    [20.5, 19.2, 0, 0.85], [27.3, 2, 0, 0.85], [27.3, -8, 0, 0.8], [24.5, -17, 1, 0.85], [17.8, -17, 1, 0.8],
    [-8, -9.4, 1, 0.4], [-2.6, 16.8, 1, 0.45], [-25.4, 0, 1, 0.45, 0.45], [-3.2, 20.6, 1, 0.5], [15.6, 12.5, 1, 0.4],
  ];
  return { c, hides };
}
function giantBathroom() {
  const W = 56, D = 44, H = 16, P = bathroomParts();
  return {
    id: 4, name: 'The Giant Bathroom', W, D, roof: H, colliders: [...walls(W, D, H), ...P.c],
    spawns: [[-2, 4], [2, 4], [0, 6.5], [-4, 6], [4, 7], [8, 4], [-6, 3], [1, 1.5]],
    seekSpots: [[14, -20.8], [11, -20.8], [17, -20.8]], seekYaw: 0, door: { wall: 'n', x: 14 },
    hides: P.hides, ground: 'bath', blurb: 'A bubble bath, the shower curtain, the towels…',
  };
}

function livingParts() {
  const c = [];
  // TV on a stand (crawl underneath), curtains either side of the window
  for (const [x, z] of [[-17.4, -28.4], [1.4, -28.4], [-17.4, -25.6], [1.4, -25.6]]) c.push(C(x, z, 0.3, 2.2, 'tvleg'));
  c.push(B(-8, -27, 20, 4, 0.8, 'tvstand', 2.2), B(-8, -28.2, 17, 0.8, 8.5, 'tv', 3.0));
  c.push(B(11.6, -28.3, 4, 0.35, 15, 'curtain', 0.5, SOFT), B(28.4, -28.3, 4, 0.35, 15, 'curtain', 0.5, SOFT));
  // the couch: on legs, so you can squeeze underneath it; and a gap behind it
  for (const [x, z] of [[-19.4, -9.4], [3.4, -9.4], [-19.4, -1.2], [3.4, -1.2]]) c.push(C(x, z, 0.35, 1.4, 'couchleg'));
  c.push(B(-8, -6, 24, 8, 1.8, 'couchseat', 1.4), B(-8, -1.2, 24, 1.6, 5, 'couchback', 3.2), B(-20.6, -5.6, 1.6, 9.2, 3.4, 'couch', 3.2), B(4.6, -5.6, 1.6, 9.2, 3.4, 'couch', 3.2));
  for (const [x, z] of [[-13.6, -18.2], [-2.4, -18.2], [-13.6, -13.8], [-2.4, -13.8]]) c.push(C(x, z, 0.3, 2.6, 'tableleg'));
  c.push(B(-8, -16, 12, 5, 0.5, 'coffeetable', 2.6));
  // armchair (just enough room to crouch under it)
  for (const [x, z] of [[11, -15], [17, -15], [11, -9], [17, -9]]) c.push(C(x, z, 0.3, 1.25, 'couchleg'));
  c.push(B(14, -12, 7, 7, 1.6, 'armseat', 1.25), B(14, -8.2, 7, 1.4, 5, 'couchback', 2.85));
  // fireplace (hide inside it), upright piano (under the keys), a bench
  c.push(B(-33, -7, 6, 2, 12, 'fireplace'), B(-33, 7, 6, 2, 12, 'fireplace'), B(-33, 0, 6, 16, 4, 'mantel', 8));
  c.push(B(34, -10, 4, 12, 9, 'piano'), B(31.2, -10, 1.6, 12, 0.8, 'keys', 4.2), B(27.5, -10, 3, 8, 0.6, 'pbench', 2.4));
  // pillow fort (south-west), cat tree with a bed on top (south-east), plants
  c.push(B(-24, 18.6, 12, 1.2, 4, 'pillowwall', 0, SOFT), B(-29.4, 24, 1.2, 10, 4, 'pillowwall', 0, SOFT), B(-18.6, 25, 1.2, 8, 4, 'pillowwall', 0, SOFT), B(-24, 24, 12, 11, 0.6, 'blanketroof', 4, SOFT));
  for (let i = 0; i < 3; i++) c.push(B(24 + i * 2.4, 27.5, 2.4, 2.4, 1.1 + i * 1.1, 'catstep'));
  c.push(B(31.4, 27.5, 2.8, 2.8, 4.4, 'catstep'), C(31.4, 27.5, 1.3, 1.3, 'catbed', 4.4, SOFT));
  c.push(C(33, 16, 1.8, 3, 'plant'), C(-31, -25, 1.2, 12, 'floorlamp'));
  const hides = [
    [-8, -6, 1, 0.6], [-15, -5, 1, 0.55], [-8, 1.4, 1, 0.5], [-8, -27, 1, 0.5], [11.6, -29.3, 0, 0.8], [28.4, -29.3, 0, 0.8],
    [-34.4, 0, 0, 0.75], [14, -12, 1, 0.55], [31.4, -10, 1, 0.5], [-24, 24, 1, 0.85], [31.4, 27.5, 1, 0.9, 4.4], [34.6, 19, 1, 0.5],
  ];
  return { c, hides };
}
function garageParts() {
  const c = [];
  // the car: crawl underneath
  c.push(B(8, 4, 22, 10, 4.4, 'carbody', 1.6), B(9, 4, 12, 9, 3.2, 'carcabin', 6));
  for (const [x, z] of [[1, -1.6], [15, -1.6], [1, 9.6], [15, 9.6]]) c.push(B(x, z, 3.2, 1.4, 3.2, 'wheel'));
  // workbench, tool shelves, a box fort, tyres, recycling bins, a tent, sleeping bags, the mower
  for (const [x, z] of [[-31.6, -23], [-16.4, -23], [-31.6, -19], [-16.4, -19]]) c.push(C(x, z, 0.3, 4.4, 'benchleg'));
  c.push(B(-24, -21, 16, 5, 0.6, 'workbench', 4.4));
  c.push(B(-34, -9.8, 4, 0.4, 12, 'toolshelf'), B(-34, 5.8, 4, 0.4, 12, 'toolshelf'), B(-34, -2, 4, 15.2, 0.4, 'toolshelf', 11.6));
  for (const y of [0, 4, 8]) c.push(B(-34, -2, 4, 15.2, y ? 0.4 : 0.45, 'toolboard', y));
  for (const [z, y] of [[-7, 0.45], [2, 0.45], [-4, 4.4], [3, 4.4], [-1, 8.4]]) c.push(B(-35, z, 2, 3, 2.4, 'paintcans', y));
  c.push(B(-26, 20.8, 6, 0.4, 3.6, 'cardboard'), B(-28.8, 18.5, 0.4, 5, 3.6, 'cardboard'), B(-23.2, 18.5, 0.4, 5, 3.6, 'cardboard'), B(-26, 18.5, 6, 5, 0.4, 'cardboardTop', 3.2));
  c.push(C(-14, 18, 2, 3, 'tires'));
  for (const z of [4, 8, 12]) c.push(C(31, z, 1.7, 5, 'recycle'));
  c.push(C(20, -14, 3.2, 5.2, 'tent', 0, SOFT), C(22, 17, 2.4, 1.3, 'sleepbags', 0, SOFT), B(28, -19, 4, 2.6, 2.4, 'mower'));
  const hides = [
    [8, 4, 1, 0.75], [2.5, 6.5, 1, 0.7], [14, 1.5, 1, 0.7], [-24, -21, 1, 0.55], [-26, 19.6, 1, 0.8], [-14, 20.9, 1, 0.45],
    [34.4, 8, 0, 0.65], [20, -14, 1, 0.8], [22, 17, 1, 0.8], [-33.2, 1.5, 1, 0.45, 0.45], [31.5, -19, 1, 0.5],
  ];
  return { c, hides };
}
function gameRoomParts() {
  const c = [];
  // ball pit (hop in and crouch), ping-pong table, arcade machines, a trampoline and a loft with block steps
  c.push(B(-22, 4.4, 16, 0.8, 1.1, 'pitwall'), B(-22, 19.6, 16, 0.8, 1.1, 'pitwall'), B(-29.6, 12, 0.8, 14.4, 1.1, 'pitwall'), B(-14.4, 12, 0.8, 14.4, 1.1, 'pitwall'));
  c.push(B(-22, 12, 14.4, 14.4, 1.5, 'ballpit', 0, SOFT));
  for (const [x, z] of [[0.6, -3.4], [13.4, -3.4], [0.6, 3.4], [13.4, 3.4]]) c.push(C(x, z, 0.3, 3.2, 'ppleg'));
  c.push(B(7, 0, 14, 8, 0.3, 'pingpong', 3.2));
  for (const x of [16, 21, 26]) c.push(B(x, -19.8, 4, 4, 9, 'arcade'));
  c.push(C(6, 14, 2.6, 0.55, 'tramp', 0, { bounce: 13 }));
  for (const [x, z] of [[20.4, 11.4], [29.6, 11.4], [20.4, 20.6], [29.6, 20.6]]) c.push(C(x, z, 0.35, 3.8, 'loftpost'));
  c.push(B(25, 16, 10, 10, 0.6, 'loft', 3.8), C(26.5, 18, 1.8, 1.8, 'beanbagS', 4.4, SOFT));
  for (let i = 0; i < 3; i++) c.push(B(14.2 + i * 2.4, 12.2, 2.4, 2.4, 1.1 + i * 1.1, 'ablock'));
  // a toy castle with a doorway (hide in the courtyard)
  c.push(B(-25, -19.6, 14, 0.8, 7, 'castlewall'), B(-31.6, -14, 0.8, 12, 7, 'castlewall'), B(-18.4, -14, 0.8, 12, 7, 'castlewall'));
  c.push(B(-29.5, -8.4, 5, 0.8, 7, 'castlewall'), B(-20.5, -8.4, 5, 0.8, 7, 'castlewall'), B(-25, -8.4, 4, 0.8, 3.5, 'castlewall', 3.5));
  c.push(C(-6, 18, 2.8, 2.8, 'beanbag'), C(-8, -12, 2.6, 2.6, 'beanbag'));
  const hides = [
    [-22, 12, 1, 0.8], [-17.5, 17, 1, 0.75], [-26, 7, 1, 0.75], [7, 0, 1, 0.3], [31, -20, 0, 0.5], [26, 17.5, 1, 0.75, 4.4],
    [-29, -17, 1, 0.8], [-21, -11, 1, 0.7], [-6, 21.4, 1, 0.45], [-8, -15.5, 1, 0.45], [25, 16, 1, 0.3],
  ];
  return { c, hides };
}

function giantHouse() {
  const W = 200, D = 150, H = 16, c = walls(W, D, H), hides = [];
  const add = (parts, ox, oz) => { c.push(...shift(parts.c, ox, oz)); hides.push(...shiftHides(parts.hides, ox, oz)); };
  // reuse whole rooms (without their outer walls)
  const bed = giantBedroom(), kit = giantKitchen();
  add({ c: bed.colliders.filter(q => q.m !== 'wall'), hides: bed.hides }, -68, -51);
  add({ c: kit.colliders.filter(q => q.m !== 'wall'), hides: kit.hides }, -4, -53);
  add(livingParts(), 64, -45);
  add(bathroomParts(), -72, 53);
  add(garageParts(), -6, 51);
  add(gameRoomParts(), 66, 53);
  // interior walls (2 thick, floor to ceiling) with doorways; a lintel over each doorway
  const hw = (x0, x1, z, paper, gaps = []) => { let a = x0; for (const [g0, g1] of [...gaps, [x1, x1]]) { if (g0 > a) c.push(B((a + g0) / 2, z, g0 - a, 2, H, 'iwall', 0, { paper })); if (g1 > g0) c.push(B((g0 + g1) / 2, z, g1 - g0, 2, H - 10, 'iwall', 10, { paper })); a = g1; } };
  const vw = (z0, z1, x, paper, gaps = []) => { let a = z0; for (const [g0, g1] of [...gaps, [z1, z1]]) { if (g0 > a) c.push(B(x, (a + g0) / 2, 2, g0 - a, H, 'iwall', 0, { paper })); if (g1 > g0) c.push(B(x, (g0 + g1) / 2, 2, g1 - g0, H - 10, 'iwall', 10, { paper })); a = g1; } };
  hw(-100, -34, -26, 'wallpaper', [[-59, -49]]);
  hw(-34, 26, -30, 'kitchenpaper', [[5, 15]]);
  hw(28, 100, -14, 'hallpaper', [[50, 62]]);
  vw(-75, -25, -35, 'wallpaper');
  vw(-75, -13, 27, 'kitchenpaper', [[-50, -42]]);
  hw(-100, -42, 30, 'bath', [[-63, -53]]);
  hw(-42, 32, 26, 'garage', [[-20, -8]]);
  hw(32, 100, 30, 'hallpaper', [[60, 72]]);
  vw(27, 75, -43, 'garage');
  vw(27, 75, 31, 'garage', [[48, 58]]);
  // the hallway: a coat rack full of coats, a grandfather clock, an aquarium, a side table, a staircase up to a landing
  c.push(C(-84, -16, 0.4, 12, 'coatpole'), C(-84, -16, 2.4, 10.5, 'coats', 0.6, SOFT));
  c.push(B(-38, 23.8, 3, 2, 12, 'grandclock'));
  c.push(B(-19, -27.5, 12, 3, 3, 'aquastand'), B(-19, -27.5, 11, 2.6, 4.5, 'aquarium', 3));
  c.push(B(40, -11.4, 6, 2.6, 3.5, 'sidetable'));
  for (let i = 0; i < 5; i++) c.push(B(40 + i * 2.4, 22, 2.4, 4, 1.1 * (i + 1), 'stairstep'));
  for (const [x, z] of [[51.6, 19.4], [62.4, 19.4], [51.6, 24.6], [62.4, 24.6]]) c.push(C(x, z, 0.35, 4.9, 'loftpost'));
  c.push(B(57, 22, 12, 6, 0.6, 'landing', 4.9), C(61.5, 23.5, 1.4, 2.6, 'plantS', 5.5));
  c.push(C(78, 18, 2.3, 4.4, 'teddy'), C(-60, 18, 1.8, 3, 'plant'), C(90, -8, 1.8, 3, 'plant'));
  hides.push([-85.3, -16, 0, 0.8], [-38, 22.2, 0, 0.35], [-19, -25.4, 1, 0.4], [57, 22, 0, 0.35], [58.4, 21.6, 1, 0.7, 5.5], [78, 20.8, 1, 0.45], [-61.8, 19.8, 1, 0.45]);
  return {
    id: 5, name: 'The Giant House', W, D, roof: H, colliders: c, big: true,
    spawns: [[0, 0], [3, 2], [-3, 2], [0, 4], [4, -1], [-4, -1], [2, -3], [-2, -3]],
    seekSpots: [[-97.5, -3], [-97.5, 0], [-97.5, 3]], seekYaw: Math.PI / 2, door: { wall: 'w', z: 0 },
    hides, ground: 'wood', blurb: '10× bigger: six rooms, a hallway, 100+ spots',
    windows: [{ x0: -73.2, x1: -62.8, y0: 4.2, y1: 13 }, { x0: -22, x1: -10, y0: 8, y1: 13.5 }, { x0: 78, x1: 90, y0: 5, y1: 13 }],
    hideBonus: 15, seekMul: 1.6,
    // computer seekers sweep these (room centres, the hallway) between hiding-place checks
    patrol: [[-68, -50], [-4, -52], [64, -45], [-72, 53], [-6, 51], [66, 53], [-80, 0], [-45, 5], [-10, 0], [25, 5], [55, 5], [88, 0]],
    floors: [{ x0: -34, x1: 26, z0: -75, z1: -31, kind: 'kitchen' }, { x0: -100, x1: -44, z0: 31, z1: 75, kind: 'bath' }, { x0: -42, x1: 30, z0: 27, z1: 75, kind: 'garage' }, { x0: 32, x1: 100, z0: 31, z1: 75, kind: 'hall' }],
  };
}

export const MAPS = [giantBedroom(), waitingHall(), giantKitchen(), giantBackyard(), giantBathroom(), giantHouse()];
export const ROOM = 0, LOBBY = 1, KITCHEN = 2, YARD = 3, BATH = 4, HOUSE = 5;
export const GAME_MAPS = [ROOM, KITCHEN, YARD, BATH, HOUSE];
