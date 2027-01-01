'use strict';
// The places Baby Shark visits (two adventures, 16 places), how each one is built, and how its scenery is drawn.
const WORLD = (() => {
  const H = 720;
  function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  const NAMES = {
    narrator: 'Story', baby: 'Baby Shark', mommy: 'Mommy Shark', daddy: 'Daddy Shark', grandma: 'Grandma Shark', grandpa: 'Grandpa Shark',
    turtle: 'Turtle Tim', crab: 'Crab Carl', octopus: 'Octopus Olive', puffer: 'Mayor Pip', seahorse: 'Seahorse Sue', boss: 'Captain Grumpfin', fish: 'Little Fish',
    captain: 'Captain Fin', dolly: 'Dolly Dolphin', wally: 'Wally Whale', penny: 'Penny Penguin', sulk: 'Sir Sulkalot',
  };
  const PITCH = { narrator: 64, baby: 79, mommy: 72, daddy: 57, grandma: 69, grandpa: 55, turtle: 52, crab: 74, octopus: 70, puffer: 62, seahorse: 76, boss: 45, fish: 81, captain: 50, dolly: 84, wally: 40, penny: 80, sulk: 58 };

  const THEMES = {
    reef: { top: '#6fdcf7', bot: '#1a6aa8', sand: '#f3d79c', sand2: '#d9b874', far: '#3f9ccc', mid: '#2f86b8', rays: 0.13 },
    kelp: { top: '#7ee6cc', bot: '#11685a', sand: '#dccb8e', sand2: '#b9a868', far: '#2f9a86', mid: '#1f7c6a', rays: 0.12 },
    ship: { top: '#4fb6dc', bot: '#14396f', sand: '#d8c08c', sand2: '#b39a68', far: '#2c79a8', mid: '#235f8c', rays: 0.1 },
    city: { top: '#74d2ff', bot: '#1c58a6', sand: '#f0dcac', sand2: '#d4bc84', far: '#4597d0', mid: '#3279b8', rays: 0.13 },
    cave: { top: '#2b3f80', bot: '#0b1030', sand: '#3d3866', sand2: '#2a2650', far: '#1f2a5c', mid: '#18204a', rays: 0, ceiling: true, dark: true },
    lair: { top: '#43518f', bot: '#151a3c', sand: '#574a6e', sand2: '#3d3352', far: '#2d3566', mid: '#242a52', rays: 0.05 },
    lagoon: { top: '#9af5ec', bot: '#1f9bb5', sand: '#fbeccb', sand2: '#e6d2a4', far: '#5fcfd6', mid: '#3fb3c4', rays: 0.17 },
    meadow: { top: '#a6eebb', bot: '#1d7866', sand: '#ddd59c', sand2: '#bdb478', far: '#5fbf8f', mid: '#3a9f78', rays: 0.13 },
    ruins: { top: '#72c6ea', bot: '#1a4788', sand: '#e6d6aa', sand2: '#c4b080', far: '#4a8cc0', mid: '#3a72a8', rays: 0.12 },
    jelly: { top: '#e3a8f2', bot: '#4a2a8a', sand: '#efd0ea', sand2: '#cfa6d6', far: '#a876d6', mid: '#8a5cc4', rays: 0.11 },
    ice: { top: '#dcf6ff', bot: '#2f74b0', sand: '#f2faff', sand2: '#cbe4f4', far: '#a6d2ee', mid: '#86b8de', rays: 0.13, ceiling: true, ceilCol: '#eaf8ff', slip: true },
    icecave: { top: '#a8dcf4', bot: '#1d4a86', sand: '#e6f4fc', sand2: '#b8d6ea', far: '#7fb0da', mid: '#5f94c6', rays: 0.06, ceiling: true, ceilCol: '#d6f0fc', slip: true },
    volcano: { top: '#7a6aa0', bot: '#3a1622', sand: '#4d3a42', sand2: '#2b1d24', far: '#6e4766', mid: '#5a3450', rays: 0.05, glow: '#ff6a3a' },
    deep: { top: '#16265e', bot: '#02040e', sand: '#21284a', sand2: '#10142c', far: '#14204a', mid: '#0e1636', rays: 0, dark: true },
    ocean: { top: '#62c2f6', bot: '#0b3780', sand: '#d0bd92', sand2: '#ab9a70', far: '#3c86c8', mid: '#2e6aac', rays: 0.15 },
    castle: { top: '#6050a0', bot: '#1a1240', sand: '#5c4c7c', sand2: '#3a2e58', far: '#3b2f72', mid: '#2f255e', rays: 0.05 },
    party: { top: '#8ae4ff', bot: '#2a74c4', sand: '#f6e0ae', sand2: '#d9c088', far: '#4fa6dc', mid: '#3a8ac8', rays: 0.16 },
  };

  const SPECS = [
    {
      name: 'Home Reef', theme: 'reef', song: 'reef', len: 4600, seed: 11,
      intro: [['narrator', 'Under the big blue sea is Coral City, the happiest town in the ocean.'],
              ['narrator', 'But the Grumpy Shark Gang took the Sunshine Pearl, and now the whole city feels gloomy!'],
              ['baby', 'Doo doo! I will get it back and cheer everybody up!']],
      friends: [
        { x: 380, who: 'mommy', lines: ['Good morning, Baby Shark! Swim with the ARROW KEYS (or W A S D).', 'Grab the shiny coins! You can buy fun new looks in the Skin Shop.'] },
        { x: 1250, who: 'daddy', lines: ['Uh oh, Grumpy Sharks ahead! We never bite. We blow BUBBLES!', 'Press SPACE to blow a bubble. A bubble helps a grumpy shark feel happy again!'] },
        { x: 2400, who: 'grandma', lines: ['When your music meter is full, press E to SING!', 'Grumpy sharks just have to dance when they hear you sing. Doo doo!'], unlock: 'sing' },
        { x: 3500, who: 'grandpa', lines: ['Some little fish got stuck in nets. Swim into a net to free them!', 'Turtle Tim lives in Kelp Forest. He saw where the gang went. Good luck, little one!'] },
      ],
      enemies: [['grump', 1750], ['grump', 2050], ['grump', 2900], ['grump', 3150], ['grump', 3900], ['grump', 4150]],
      urchins: [3050, 4000], jellies: [], nets: [2750, 3800, 4300], hearts: [3300],
    },
    {
      name: 'Kelp Forest', theme: 'kelp', song: 'kelp', len: 6200, seed: 22,
      intro: [['narrator', 'Baby Shark swims into the tall, swishy Kelp Forest.']],
      friends: [
        { x: 380, who: 'turtle', lines: ['Hellooo... Baby... Shark... The gang swam through here, nice and slow. Hee hee.', 'Watch out for spiky sea urchins on the sand. Ouchie!'] },
        { x: 3200, who: 'crab', lines: ['Snip snap! Careful of the SPEEDY sharks with the stripes!', 'When one wiggles and shows a "!", swim up or down out of the way. ZOOM!'] },
        { x: 5800, who: 'turtle', lines: ['You made it! I heard the gang hid near the old sunken ship.', 'Octopus Olive lives there. Say hi from me!'] },
      ],
      enemies: [['grump', 1300], ['grump', 1700], ['grump', 2300], ['speedy', 3800], ['grump', 4200], ['speedy', 4700], ['grump', 5100], ['grump', 5400]],
      urchins: [900, 1500, 2600, 3500, 4400, 5000], jellies: [], nets: [1900, 2800, 4000, 5300], hearts: [3000, 5000],
    },
    {
      name: 'Sunken Ship', theme: 'ship', song: 'ship', len: 6600, seed: 33,
      intro: [['narrator', 'An old pirate ship rests on the sea floor. It is full of treasure!']],
      friends: [
        { x: 380, who: 'octopus', lines: ['Ahoy, Baby Shark! The Pirate Grumps are guarding the old ship.', 'Big HAMMERHEAD grumps need TWO bubbles. Grab all the gold you can!'] },
        { x: 6200, who: 'octopus', lines: ['Hooray, the ship is safe! I can hug everyone with eight arms!', 'The gang went to Coral City. Mayor Pip needs your help!'] },
      ],
      enemies: [['pirate', 1100], ['pirate', 1500], ['hammer', 2100], ['pirate', 2600], ['speedy', 3100], ['hammer', 3600], ['pirate', 4000], ['speedy', 4500], ['pirate', 4900], ['hammer', 5400], ['pirate', 5700]],
      urchins: [1300, 2400, 3300, 4700, 5600], jellies: [], nets: [1800, 2900, 4200, 5200], hearts: [2500, 4600], treasure: true,
    },
    {
      name: 'Coral City', theme: 'city', song: 'city', len: 7200, seed: 44,
      intro: [['narrator', 'Coral City! Without the Sunshine Pearl the lights are going out.']],
      friends: [
        { x: 380, who: 'puffer', lines: ['Oh dear, oh dear! I am Mayor Pip. I puff up when I am worried!', 'The gang trapped lots of townsfish in nets. Please free them all!'] },
        { x: 3600, who: 'crab', lines: ['Snip snap! I followed you here! Keep going, you are doing great!'] },
        { x: 6800, who: 'puffer', lines: ['Thank you, thank you! The townsfish are free!', 'Captain Grumpfin has the pearl in the Glow Caves... and then his Lair. Seahorse Sue will light the way!'] },
      ],
      enemies: [['grump', 1000], ['speedy', 1500], ['grump', 1900], ['hammer', 2400], ['grump', 2800], ['speedy', 3200], ['grump', 4000], ['hammer', 4400], ['speedy', 4800], ['grump', 5200], ['grump', 5500], ['hammer', 6000], ['speedy', 6300]],
      urchins: [1200, 2600, 4200, 5800], jellies: [], nets: [900, 1700, 2500, 3300, 4100, 4900, 5700, 6500], hearts: [3000, 5300],
    },
    {
      name: 'Glow Caves', theme: 'cave', song: 'cave', len: 6400, seed: 55,
      intro: [['narrator', 'The Glow Caves are dark and twinkly. Stay brave, Baby Shark!']],
      friends: [
        { x: 380, who: 'seahorse', lines: ['Hi! I am Seahorse Sue. It is dark in here, so follow the glowing crystals.', 'The jellyfish are VERY ticklish. Swim around them, okay?'] },
        { x: 6000, who: 'seahorse', lines: ['There it is: Grumpfin\'s Lair! I believe in you, Baby Shark!'] },
      ],
      enemies: [['grump', 1200], ['speedy', 1800], ['grump', 2500], ['hammer', 3000], ['speedy', 3600], ['grump', 4200], ['hammer', 4700], ['speedy', 5200], ['grump', 5500]],
      urchins: [1500, 3300, 5000], jellies: [[900, 300], [1450, 450], [2100, 260], [2800, 420], [3400, 300], [3900, 480], [4500, 280], [5000, 380], [5700, 300]],
      nets: [1600, 3100, 4400, 5600], hearts: [2600, 4800],
    },
    {
      name: 'Grumpy Lair', theme: 'lair', song: 'boss', len: 3200, seed: 66,
      boss: { who: 'boss', name: 'Captain Grumpfin', hp: 14, prize: 'pearl', speed: 1, ending: 1,
        intro: [['boss', 'GRRR! Who is bubbling my Grumpy Gang?!'], ['baby', 'Me! Please give back the Sunshine Pearl!'], ['boss', 'Never! It is MY shiny pearl! GRRRR!']],
        sorry: [['boss', 'Sniff... sniff... I was only grumpy because nobody ever asked me to play.'], ['baby', 'Do you want to be friends? We can play every day!'], ['boss', 'Friends? ...Me? YES! Here is the Sunshine Pearl. I am sorry I took it!']],
        got: [['baby', 'I got the Sunshine Pearl! Doo doo doo!'], ['boss', "Let's take it home to Coral City. Together!"]],
        hint: 'Bubble Captain Grumpfin! Dodge his grumpy clouds!', grab: 'Grab the Sunshine Pearl!' },
      intro: [['narrator', 'Captain Grumpfin\'s Lair. The Sunshine Pearl is somewhere inside...']],
      friends: [
        { x: 380, who: 'mommy', lines: ['Baby Shark! The whole family came to cheer for you!'] },
        { x: 560, who: 'daddy', lines: ['Remember: bubbles and songs, never bites. You can do it!'] },
      ],
      enemies: [['grump', 1000], ['pirate', 1300]],
      urchins: [1150], jellies: [], nets: [], hearts: [1450],
    },

    // ---------- Adventure 2: the Golden Conch ----------
    {
      name: 'Sunny Lagoon', theme: 'lagoon', song: 'lagoon', len: 5600, seed: 101,
      intro: [['narrator', 'Adventure 2! Coral City planned the biggest party ever... but all the music suddenly stopped!']],
      friends: [
        { x: 380, who: 'dolly', lines: ["Eee-eee! I'm Dolly Dolphin! Someone took the Golden Conch!", 'It is the magic shell that makes ALL the ocean music. Can you find it?'] },
        { x: 2900, who: 'captain', lines: ["Ahoy, Baby Shark! It's me, Captain Fin. I'm not grumpy anymore!", 'I saw Sir Sulkalot and his Sulky Squad swim away with the conch.'] },
        { x: 5250, who: 'dolly', lines: ['Turtle Tim lives in Seagrass Meadow. He sees everyone who swims by!'] },
      ],
      auto: { grump: 7, speedy: 2, urchins: 3, nets: 4, hearts: 1 },
    },
    {
      name: 'Seagrass Meadow', theme: 'meadow', song: 'meadow', len: 6000, seed: 102,
      intro: [['narrator', 'Soft green seagrass sways all around.']],
      friends: [
        { x: 380, who: 'turtle', lines: ['Munch munch... oh, hi Baby Shark! The Sulky Squad swam through my seagrass.', "They were SO sulky. They didn't even say hello!"] },
        { x: 3300, who: 'crab', lines: ['Snip snap! Lots of speedy sharks today. Watch for the "!" and swim away!'] },
        { x: 5650, who: 'turtle', lines: ['They went to the Old Ruins. Octopus Olive is exploring there!'] },
      ],
      auto: { grump: 6, speedy: 4, hammer: 1, urchins: 5, nets: 4, hearts: 2 },
    },
    {
      name: 'Old Ruins', theme: 'ruins', song: 'ruins', len: 6400, seed: 103,
      intro: [['narrator', 'Long ago, a sea king built a city here. Now only the old pillars are left.']],
      friends: [
        { x: 380, who: 'octopus', lines: ['Welcome to the Old Ruins, explorer!', 'Sir Sulkalot thinks HE is the king of the sea. He wants all the music for himself!'] },
        { x: 3500, who: 'octopus', lines: ['Look at these old pillars! I found a map. It points to the Jelly Garden!'] },
      ],
      auto: { grump: 5, pirate: 3, hammer: 2, speedy: 2, urchins: 4, nets: 5, hearts: 2 },
    },
    {
      name: 'Jelly Garden', theme: 'jelly', song: 'jelly', len: 6000, seed: 104,
      intro: [['narrator', 'The Jelly Garden is pink and wobbly and very, very ticklish.']],
      friends: [
        { x: 380, who: 'seahorse', lines: ['Hi again, Baby Shark! So many jellies here. Weave around them!', 'Sir Sulkalot went north, to the cold Frosty Sea.'] },
      ],
      auto: { grump: 5, speedy: 2, hammer: 1, jellies: 12, urchins: 2, nets: 4, hearts: 2 },
    },
    {
      name: 'Frosty Sea', theme: 'ice', song: 'ice', len: 6200, seed: 105,
      intro: [['narrator', 'Brrr! Big icebergs float on top of the Frosty Sea.']],
      friends: [
        { x: 380, who: 'penny', lines: ["Hi! I'm Penny Penguin! The water here is super slippery.", 'You will slide a little when you swim. Wheee!'] },
        { x: 5800, who: 'penny', lines: ['The Sulky Squad went into the Iceberg Tunnels. Stay warm!'] },
      ],
      auto: { grump: 6, speedy: 3, hammer: 1, urchins: 3, nets: 4, hearts: 2 },
    },
    {
      name: 'Iceberg Tunnels', theme: 'icecave', song: 'ice', len: 6200, seed: 106,
      intro: [['narrator', 'Icy tunnels twist and turn. Look out for the icicles!']],
      friends: [
        { x: 380, who: 'wally', lines: ['Hellooo, little shark. I am Wally the Whale. I am too big for these tunnels...', 'But you can fit! I will sing a whale song to cheer you on. Hmmmmm!'] },
      ],
      auto: { grump: 6, speedy: 3, hammer: 2, jellies: 3, urchins: 3, nets: 4, hearts: 2 },
    },
    {
      name: 'Volcano Vents', theme: 'volcano', song: 'volcano', len: 6400, seed: 107,
      intro: [['narrator', 'Warm bubbles rise from the sleepy volcano.']],
      friends: [
        { x: 380, who: 'crab', lines: ["Snip snap! It's warm here! The bubble vents push you UP. Whoosh!", 'Ride them over the spiky urchins!'] },
        { x: 6000, who: 'captain', lines: ['Next is the Deep Dark Sea. That is where I grew up!'] },
      ],
      auto: { grump: 6, speedy: 3, hammer: 2, urchins: 9, nets: 4, hearts: 2 },
    },
    {
      name: 'Deep Dark Sea', theme: 'deep', song: 'deep', len: 6400, seed: 108,
      intro: [['narrator', 'Down, down, down. Only glowing things light the way.']],
      friends: [
        { x: 380, who: 'captain', lines: ['Stay close to the glowing plants, Baby Shark.', 'Sulky Castle is past the Whale Highway. You are SO brave!'] },
      ],
      auto: { grump: 5, speedy: 3, hammer: 2, jellies: 5, urchins: 3, nets: 4, hearts: 2 },
    },
    {
      name: 'Whale Highway', theme: 'ocean', song: 'highway', len: 7000, seed: 109,
      intro: [['narrator', 'The big open ocean, where whales travel far and wide.']],
      friends: [
        { x: 380, who: 'wally', lines: ['This is the Whale Highway! I can see Sulky Castle from here.', 'The whole family is waiting for you there!'] },
        { x: 3600, who: 'dolly', lines: ['Eee-eee! Race you to the end! Ready, set, SWIM!'] },
      ],
      auto: { grump: 8, speedy: 4, hammer: 2, pirate: 2, urchins: 4, nets: 5, hearts: 2 },
    },
    {
      name: 'Sulky Castle', theme: 'castle', song: 'boss2', len: 3400, seed: 110,
      intro: [['narrator', 'Sulky Castle. Somewhere inside is the Golden Conch...']],
      friends: [
        { x: 380, who: 'mommy', lines: ["We're all here, Baby Shark! Doo doo!"] },
        { x: 560, who: 'captain', lines: ["Sir Sulkalot is my cousin. He's not mean, just VERY sulky. You can do it!"] },
      ],
      enemies: [['grump', 1000], ['speedy', 1250], ['hammer', 1500]],
      urchins: [1150], jellies: [], nets: [], hearts: [1600],
      boss: { who: 'sulk', name: 'Sir Sulkalot', hp: 20, prize: 'conch', speed: 1.15, ending: 2,
        intro: [['sulk', 'Hmph! Who dares swim into MY castle?'], ['baby', 'Please give back the Golden Conch! Everyone wants to sing!'], ['sulk', "No! If I can't be the best singer, NOBODY can sing! HMPH!"]],
        sorry: [['sulk', 'Sniff... I never sang because I thought my voice was too squeaky...'], ['baby', "Every voice is a good voice! Let's sing together!"], ['sulk', 'Together? ...Okay! Here is the Golden Conch. Doo... doo... doo!']],
        got: [['baby', 'The Golden Conch! Now the whole ocean can sing again!'], ['sulk', "Let's have the biggest party ever!"]],
        hint: 'Bubble Sir Sulkalot! Dodge his sulky clouds!', grab: 'Grab the Golden Conch!' },
    },
  ];  const RUSH = { name: 'Coin Rush', theme: 'reef', song: 'rush', len: 1e9, seed: 77, rush: true, intro: [], friends: [], enemies: [], urchins: [], jellies: [], nets: [], hearts: [] };

  function floorFn(seed, theme) {
    const r = rng(seed * 7), p = [r() * 6, r() * 6, r() * 6];
    const base = theme === 'cave' ? 630 : 642;
    return x => base + 26 * Math.sin(x * 0.0021 + p[0]) + 13 * Math.sin(x * 0.0057 + p[1]) + 5 * Math.sin(x * 0.013 + p[2]);
  }
  function ceilFn(seed, theme) {
    const r = rng(seed * 13), p = [r() * 6, r() * 6];
    if (theme === 'ice') return x => Math.max(34, 70 + 40 * Math.sin(x * 0.004 + p[0]) + 20 * Math.sin(x * 0.011 + p[1]));
    if (theme !== 'cave' && theme !== 'icecave') return () => 34;
    return x => 92 + 34 * Math.sin(x * 0.0031 + p[0]) + 16 * Math.sin(x * 0.009 + p[1]);
  }

  function coralShape(r, s) { // precomputed branches
    const segs = [];
    function br(x, y, a, len, w, d) {
      const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
      segs.push([x, y, x2, y2, w]);
      if (d <= 0) return;
      const n = 2;
      for (let i = 0; i < n; i++) br(x2, y2, a + (i ? 1 : -1) * (0.3 + r() * 0.4), len * (0.65 + r() * 0.15), w * 0.72, d - 1);
    }
    br(0, 0, -Math.PI / 2 + (r() - 0.5) * 0.3, s * 0.45, s * 0.14, 3);
    return segs;
  }

  function build(index, opts = {}) {
    const spec = index === 'rush' ? RUSH : SPECS[index];
    const th = THEMES[spec.theme];
    const r = rng(spec.seed);
    const L = {
      index, spec, th, len: spec.len, floor: floorFn(spec.seed, spec.theme), ceil: ceilFn(spec.seed, spec.theme),
      coins: [], enemies: [], urchins: [], jellies: [], nets: [], hearts: [], friends: [], checkpoints: [], deco: [], fore: [], far: [], mid: [], lights: [],
      totalCoins: 0, genX: 0, rng: r,
    };
    const friendNear = x => spec.friends.some(f => Math.abs(f.x - x) < 130);
    if (spec.auto) autoFill(spec, L.floor, r);
    for (const f of spec.friends) L.friends.push({ ...f, y: f.who === 'crab' ? L.floor(f.x) - 30 : 360, met: false, t: r() * 10 });
    for (const [type, x, y] of spec.enemies) L.enemies.push(makeEnemy(type, x, y || 170 + r() * (L.floor(x) - 300)));
    for (const x of spec.urchins) L.urchins.push({ x, y: L.floor(x) + 6, s: 30 });
    for (const [x, y] of spec.jellies) L.jellies.push({ x, y0: y, y, ph: r() * 6, s: 34 });
    for (const x of spec.nets) L.nets.push({ x, y: 200 + r() * (L.floor(x) - 330), freed: false, col: ['#ff9f43', '#4d96ff', '#ff6b9d', '#3ccf6e', '#b06bff', '#ffd93d'][Math.floor(r() * 6)], t: r() * 10 });
    for (const x of spec.hearts) L.hearts.push({ x, y: 220 + r() * 200, taken: false });
    if (!spec.rush) {
      for (let x = 1600; x < spec.len - 600; x += 1600) L.checkpoints.push({ x, y: L.floor(x), on: false });
      genCoins(L, 520, spec.len - 380, friendNear);
      genDeco(L, -400, spec.len + 1600);
    } else {
      L.genX = 0; extendRush(L, 2400);
    }
    if (spec.boss) L.arena = spec.len - 1700;
    L.vents = L.deco.filter(d => d.type === 'vent');
    L.totalCoins = L.coins.reduce((a, c) => a + c.v, 0);
    return L;
  }

  // Spreads enemies, urchins, jellies, nets and hearts evenly through a place (once per spec)
  function autoFill(spec, floor, r) {
    if (spec.enemies) return;
    const a = spec.auto, start = 900, end = spec.len - 350;
    const spots = (n, off) => Array.from({ length: n }, (_, i) => Math.round(start + (end - start) * (i + off + (r() - 0.5) * 0.4) / n));
    const types = [];
    for (const k of ['grump', 'speedy', 'hammer', 'pirate']) for (let i = 0; i < (a[k] || 0); i++) types.push(k);
    for (let i = types.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [types[i], types[j]] = [types[j], types[i]]; }
    const ex = spots(types.length, 0.5);
    spec.enemies = types.map((t, i) => [t, ex[i]]);
    spec.urchins = spots(a.urchins || 0, 0.3);
    spec.jellies = spots(a.jellies || 0, 0.7).map(x => [x, 200 + r() * 260]);
    spec.nets = spots(a.nets || 0, 0.15);
    spec.hearts = spots(a.hearts || 0, 0.6);
    const near = x => spec.friends.some(f => Math.abs(f.x - x) < 260);
    spec.enemies = spec.enemies.filter(([, x]) => !near(x));
  }

  function makeEnemy(type, x, y) {
    const big = type === 'hammer';
    return { type, x, y, hx: x, hy: y, vx: 0, vy: 0, face: -1, hp: big ? 2 : 1, s: big ? 50 : type === 'speedy' ? 36 : 40, state: 'patrol', st: 0, t: Math.random() * 10, flash: 0, cool: 1 + Math.random() * 2, said: false };
  }

  function genCoins(L, x0, x1, skip) {
    const r = L.rng; let n = 0;
    for (let x = x0; x < x1; x += 165 + r() * 90) {
      if (skip(x)) continue;
      if (L.nets.some(nt => Math.abs(nt.x - x) < 90)) continue;
      const fl = L.floor(x), top = L.ceil(x) + 90, y = top + 60 + r() * (fl - top - 190);
      const kind = r(); n++;
      if (n % 9 === 0) { // ring with gem
        for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; L.coins.push(coinAt(x + Math.cos(a) * 55, y + Math.sin(a) * 55, 1)); }
        L.coins.push(coinAt(x, y, 5)); x += 60;
      } else if (kind < 0.33) for (let i = 0; i < 5; i++) L.coins.push(coinAt(x + i * 38, y - Math.sin(i / 4 * Math.PI) * 70, 1));
      else if (kind < 0.66) for (let i = 0; i < 5; i++) L.coins.push(coinAt(x + i * 38, y, 1));
      else for (let i = 0; i < 6; i++) L.coins.push(coinAt(x + i * 36, y + Math.sin(i * 1.2) * 40, 1));
      if (L.spec.treasure && n % 3 === 0) { // treasure chest with a little pile above it
        const cx = x + 100, cy = L.floor(cx);
        L.deco.push({ type: 'chest', x: cx, y: cy, s: 46 });
        for (let i = 0; i < 6; i++) L.coins.push(coinAt(cx - 40 + (i % 3) * 40, cy - 60 - Math.floor(i / 3) * 40, 1));
      }
    }
  }
  function coinAt(x, y, v) { return { x, y, v, taken: false, vx: 0, vy: 0, mag: false, t: Math.random() * 6 }; }

  function genDeco(L, x0, x1) {
    const r = L.rng, th = L.spec.theme;
    for (let x = x0; x < x1; x += 70 + r() * 110) {
      const y = L.floor(x) + 8, k = r();
      if (th === 'lagoon' || th === 'jelly') {
        const pal = th === 'jelly' ? ['#ff8fd8', '#c56cf0', '#ffb3e6', '#9f7bff'] : ['#ff8fa8', '#ffb86b', '#ffe066', '#ff7bb0'];
        if (k < 0.28) { const sz = 50 + r() * 60; L.deco.push({ type: 'coral', x, y, s: sz, col: pal[Math.floor(r() * 4)], segs: coralShape(r, sz) }); }
        else if (k < 0.5) L.deco.push({ type: 'anemone', x, y, s: 26 + r() * 24, col: pal[Math.floor(r() * 4)], ph: r() * 6 });
        else if (k < 0.72) L.deco.push({ type: 'weed', x, y, s: 60 + r() * 70, col: th === 'jelly' ? '#b06bd0' : '#5fcf6a', ph: r() * 6 });
        else if (k < 0.86) L.deco.push({ type: 'star', x, y: y - 4, s: 14 + r() * 6, col: ['#ff8a4c', '#ff5e78', '#ffd34d'][Math.floor(r() * 3)], rot: r() * 6 });
        else L.deco.push({ type: 'shell', x, y: y - 4, s: 14 + r() * 8, col: '#fff0e0' });
      } else if (th === 'meadow' || th === 'ocean') {
        if (k < (th === 'meadow' ? 0.55 : 0.25)) L.deco.push({ type: 'weed', x, y, s: (th === 'meadow' ? 90 : 50) + r() * 90, col: ['#5fbf5f', '#7fd46a', '#4aa85a'][Math.floor(r() * 3)], ph: r() * 6 });
        else if (k < 0.7) L.deco.push({ type: 'rock', x, y, s: 25 + r() * 45, col: th === 'ocean' ? '#6a86a8' : '#7a9a80' });
        else if (k < 0.82) L.deco.push({ type: 'anemone', x, y, s: 24 + r() * 20, col: '#ffb35c', ph: r() * 6 });
        else L.deco.push({ type: 'shell', x, y: y - 4, s: 14 + r() * 8, col: '#ffe1c4' });
      } else if (th === 'ruins' || th === 'castle') {
        if (k < 0.3) L.deco.push({ type: 'column', x, y, s: 140 + r() * 200, broken: r() < 0.5, rot: (r() - 0.5) * (r() < 0.3 ? 0.5 : 0.05), col: th === 'castle' ? '#7a6aa8' : '#e8ddc4' }), x += 40;
        else if (k < 0.45) L.deco.push({ type: 'rock', x, y, s: 30 + r() * 50, col: th === 'castle' ? '#5a4a72' : '#8a9aa8' });
        else if (k < 0.65) { const sz = 50 + r() * 50; L.deco.push({ type: 'coral', x, y, s: sz, col: th === 'castle' ? '#b07be0' : ['#ff6f91', '#ffc75f'][Math.floor(r() * 2)], segs: coralShape(r, sz) }); }
        else if (k < 0.85) L.deco.push({ type: 'weed', x, y, s: 60 + r() * 60, col: th === 'castle' ? '#7a5aa0' : '#3fae5a', ph: r() * 6 });
        else if (th === 'castle') { L.deco.push({ type: 'crystal', x, y, s: 30 + r() * 30, col: '#c88cff' }); }
        else L.deco.push({ type: 'star', x, y: y - 4, s: 14 + r() * 6, col: '#ff8a4c', rot: r() * 6 });
      } else if (th === 'ice' || th === 'icecave') {
        if (k < 0.35) L.deco.push({ type: 'icerock', x, y, s: 30 + r() * 60 });
        else if (k < 0.55) { L.deco.push({ type: 'crystal', x, y, s: 30 + r() * 40, col: '#bfefff' }); if (th === 'icecave') L.lights.push(L.deco[L.deco.length - 1]); }
        else if (k < 0.7) L.deco.push({ type: 'weed', x, y, s: 40 + r() * 50, col: '#7fb8a8', ph: r() * 6 });
        else L.deco.push({ type: 'star', x, y: y - 4, s: 12 + r() * 6, col: '#ff8a4c', rot: r() * 6 });
        if (r() < (th === 'icecave' ? 0.6 : 0.35)) L.deco.push({ type: 'stal', x: x + 30, y: L.ceil(x + 30) - 10, s: 40 + r() * 70, col: '#d8f2ff' });
      } else if (th === 'volcano') {
        if (k < 0.4) L.deco.push({ type: 'rock', x, y, s: 40 + r() * 70, col: '#4a3640' });
        else if (k < 0.55) L.deco.push({ type: 'vent', x, y, s: 44, ph: r() * 6, push: true }), x += 60;
        else if (k < 0.75) L.deco.push({ type: 'crystal', x, y, s: 26 + r() * 30, col: '#ff7a3a' });
        else L.deco.push({ type: 'weed', x, y, s: 40 + r() * 50, col: '#6a7a4a', ph: r() * 6 });
      } else if (th === 'deep') {
        if (k < 0.3) { L.deco.push({ type: 'tube', x, y, s: 40 + r() * 50 }); L.lights.push(L.deco[L.deco.length - 1]); }
        else if (k < 0.5) { L.deco.push({ type: 'crystal', x, y, s: 30 + r() * 40, col: ['#6ef3ff', '#7dffb0'][Math.floor(r() * 2)] }); L.lights.push(L.deco[L.deco.length - 1]); }
        else if (k < 0.65) L.deco.push({ type: 'shroom', x, y, s: 20 + r() * 20, col: '#7dffb0' });
        else L.deco.push({ type: 'rock', x, y, s: 30 + r() * 60, col: '#2a3058' });
      } else if (th === 'reef' || th === 'party' || th === 'lair' && k < 0.2) {
        if (k < 0.3) L.deco.push({ type: 'coral', x, y, s: 60 + r() * 70, col: ['#ff6f91', '#ff9671', '#ffc75f', '#c56cf0', '#ff5e78'][Math.floor(r() * 5)], segs: coralShape(r, 60 + r() * 70) });
        else if (k < 0.5) L.deco.push({ type: 'anemone', x, y, s: 30 + r() * 25, col: ['#ff8fc2', '#ffb35c', '#9f7bff'][Math.floor(r() * 3)], ph: r() * 6 });
        else if (k < 0.7) L.deco.push({ type: 'weed', x, y, s: 70 + r() * 90, col: '#3fae5a', ph: r() * 6 });
        else if (k < 0.82) L.deco.push({ type: 'rock', x, y, s: 30 + r() * 50, col: '#6f8fa8' });
        else if (k < 0.92) L.deco.push({ type: 'star', x, y: y - 4, s: 14 + r() * 6, col: ['#ff8a4c', '#ff5e78', '#ffd34d'][Math.floor(r() * 3)], rot: r() * 6 });
        else L.deco.push({ type: 'shell', x, y: y - 4, s: 14 + r() * 8, col: '#ffe1c4' });
      } else if (th === 'kelp' || th === 'meadow') {
        if (k < 0.45) L.deco.push({ type: 'kelp', x, y, s: 380 + r() * 220, ph: r() * 6, col: ['#3d9b4a', '#4fae4f', '#2f8a46'][Math.floor(r() * 3)] });
        else if (k < 0.65) L.deco.push({ type: 'weed', x, y, s: 60 + r() * 80, col: '#5bbf5f', ph: r() * 6 });
        else if (k < 0.85) L.deco.push({ type: 'rock', x, y, s: 30 + r() * 50, col: '#6f8f86' });
        else L.deco.push({ type: 'star', x, y: y - 4, s: 14 + r() * 6, col: '#ff8a4c', rot: r() * 6 });
      } else if (th === 'ship') {
        if (k < 0.2) L.deco.push({ type: 'weed', x, y, s: 60 + r() * 80, col: '#3f9a5a', ph: r() * 6 });
        else if (k < 0.35) L.deco.push({ type: 'barrel', x, y, s: 34 + r() * 10, rot: (r() - 0.5) * 1.2 });
        else if (k < 0.45) L.deco.push({ type: 'anchor', x, y, s: 50, rot: (r() - 0.5) * 0.8 });
        else if (k < 0.65) L.deco.push({ type: 'rock', x, y, s: 30 + r() * 50, col: '#7a8a9c' });
        else if (k < 0.85) L.deco.push({ type: 'coral', x, y, s: 50 + r() * 50, col: ['#ff9671', '#c56cf0'][Math.floor(r() * 2)], segs: coralShape(r, 50 + r() * 50) });
        else L.deco.push({ type: 'shell', x, y: y - 4, s: 14 + r() * 8, col: '#ffe1c4' });
      } else if (th === 'city') {
        if (k < 0.32) L.deco.push({ type: 'house', x, y, s: 110 + r() * 120, w: 80 + r() * 60, col: ['#ff9fb2', '#ffc98a', '#9fd8ff', '#c6a8ff', '#a8f0c8'][Math.floor(r() * 5)], lit: r() < 0.5, roof: Math.floor(r() * 3) }), x += 80;
        else if (k < 0.45) L.deco.push({ type: 'lamp', x, y, s: 140 });
        else if (k < 0.65) L.deco.push({ type: 'coral', x, y, s: 50 + r() * 50, col: ['#ff6f91', '#ffc75f'][Math.floor(r() * 2)], segs: coralShape(r, 50 + r() * 50) });
        else if (k < 0.8) L.deco.push({ type: 'anemone', x, y, s: 26 + r() * 20, col: '#ff8fc2', ph: r() * 6 });
        else L.deco.push({ type: 'weed', x, y, s: 50 + r() * 60, col: '#3fae5a', ph: r() * 6 });
      } else if (th === 'cave') {
        if (k < 0.3) { L.deco.push({ type: 'crystal', x, y, s: 40 + r() * 50, col: ['#6ef3ff', '#ff7bf0', '#9b8cff', '#7dffb0'][Math.floor(r() * 4)] }); L.lights.push(L.deco[L.deco.length - 1]); }
        else if (k < 0.5) L.deco.push({ type: 'shroom', x, y, s: 20 + r() * 20, col: '#7dffb0' });
        else L.deco.push({ type: 'rock', x, y, s: 30 + r() * 60, col: '#46406e' });
        if (r() < 0.5) L.deco.push({ type: 'stal', x: x + 30, y: L.ceil(x + 30) - 10, s: 50 + r() * 80, col: '#3a3462' });
      } else if (th === 'lair') {
        if (k < 0.4) L.deco.push({ type: 'rock', x, y, s: 40 + r() * 70, col: '#5a4a72' });
        else if (k < 0.55) L.deco.push({ type: 'vent', x, y, s: 40, ph: r() * 6 });
        else if (k < 0.8) L.deco.push({ type: 'weed', x, y, s: 50 + r() * 60, col: '#5a7a4a', ph: r() * 6 });
        else L.deco.push({ type: 'crystal', x, y, s: 30 + r() * 30, col: '#ff7bf0' });
      }
    }
    // signs at the start of each place
    L.deco.push({ type: 'sign', x: 120, y: L.floor(120) + 6, s: 1, text: L.spec.name });
    if (th === 'ship') L.deco.push({ type: 'wreck', x: L.len * 0.48, y: L.floor(L.len * 0.48) + 30, s: 1 });
    const back = d => ['kelp', 'wreck', 'house', 'column'].includes(d.type) ? -1 : 0;
    L.deco.sort((a, b) => back(a) - back(b));
    // foreground blades
    for (let x = x0; x < x1; x += 300 + r() * 500) L.fore.push({ x, s: 70 + r() * 70, ph: r() * 6, col: ['cave', 'lair', 'deep', 'volcano', 'castle'].includes(th) ? '#141836' : th === 'ice' || th === 'icecave' ? '#5a8ab8' : th === 'jelly' ? '#4a2a70' : th === 'kelp' ? '#0f4a3c' : '#174a6a' });
    // far and middle silhouettes
    for (let x = x0 * 0.5; x < x1 * 0.5; x += 120 + r() * 160) L.mid.push({ x, s: 0.6 + r() * 0.8, k: r() });
    for (let x = x0 * 0.25; x < x1 * 0.25; x += 140 + r() * 200) L.far.push({ x, s: 0.6 + r() * 0.8, k: r() });
  }

  // Coin Rush: keep adding coins and scenery ahead of the player
  function extendRush(L, upto) {
    const r = L.rng;
    const start = L.genX;
    if (start === 0) { L.genX = 600; }
    while (L.genX < upto) {
      const x = L.genX, fl = L.floor(x), y = 160 + r() * (fl - 300), k = r();
      if (k < 0.12) for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; L.coins.push(coinAt(x + Math.cos(a) * 55, y + Math.sin(a) * 55, 1)); }
      else if (k < 0.2) L.coins.push(coinAt(x, y, 5));
      else for (let i = 0; i < 6; i++) L.coins.push(coinAt(x + i * 36, y + Math.sin(i * 0.9 + x) * 50, 1));
      if (r() < 0.12) L.enemies.push(makeEnemy(r() < 0.3 ? 'speedy' : 'grump', x + 150, 180 + r() * 300));
      if (r() < 0.08) L.urchins.push({ x: x + 80, y: L.floor(x + 80) + 6, s: 30 });
      L.genX += 240 + r() * 120;
    }
    genDeco(L, start === 0 ? -400 : start + 1600, upto + 1600);
    L.deco = L.deco.filter(d => d.type !== 'sign' || d.x < 200);
  }

  // ---------- drawing the scenery ----------
  function drawDeco(c, d, t, L) {
    const s = d.s;
    switch (d.type) {
      case 'coral': {
        c.lineCap = 'round';
        for (const [x1, y1, x2, y2, w] of d.segs) { c.strokeStyle = d.col; c.lineWidth = w; c.beginPath(); c.moveTo(d.x + x1, d.y + y1); c.lineTo(d.x + x2, d.y + y2); c.stroke(); }
        c.fillStyle = ART.light(d.col, 0.45);
        for (const [, , x2, y2, w] of d.segs) if (w < s * 0.06) { ART.ell(c, d.x + x2, d.y + y2, w * 0.6, w * 0.6); c.fill(); }
        break;
      }
      case 'anemone': {
        c.lineCap = 'round';
        for (let i = 0; i < 9; i++) {
          const a = -Math.PI / 2 + (i - 4) * 0.22, sw = Math.sin(t * 2 + d.ph + i * 0.4) * 0.25;
          c.strokeStyle = d.col; c.lineWidth = s * 0.16;
          const ex = d.x + Math.cos(a + sw) * s * 1.2, ey = d.y - s * 0.2 + Math.sin(a + sw) * s * 1.2;
          c.beginPath(); c.moveTo(d.x + (i - 4) * s * 0.06, d.y - s * 0.2); c.quadraticCurveTo(d.x + Math.cos(a) * s * 0.6, d.y - s * 0.2 + Math.sin(a) * s * 0.6, ex, ey); c.stroke();
          ART.ell(c, ex, ey, s * 0.1, s * 0.1); c.fillStyle = ART.light(d.col, 0.5); c.fill();
        }
        ART.ell(c, d.x, d.y - s * 0.1, s * 0.5, s * 0.25); c.fillStyle = ART.dark(d.col, 0.2); c.fill();
        break;
      }
      case 'weed': case 'kelp': {
        const segs = d.type === 'kelp' ? 14 : 7, h = s;
        let px = d.x, py = d.y;
        c.strokeStyle = d.col; c.lineCap = 'round';
        for (let i = 1; i <= segs; i++) {
          const f = i / segs, sw = Math.sin(t * 1.3 + d.ph + f * 2.5) * 18 * f * (d.type === 'kelp' ? 2 : 1);
          const nx = d.x + sw, ny = d.y - h * f;
          c.lineWidth = (d.type === 'kelp' ? 12 : 9) * (1 - f * 0.6);
          c.beginPath(); c.moveTo(px, py); c.lineTo(nx, ny); c.stroke();
          if (d.type === 'kelp' && i % 2 === 0) {
            const side = i % 4 === 0 ? 1 : -1;
            c.fillStyle = ART.light(d.col, 0.1);
            c.beginPath(); c.moveTo(nx, ny); c.quadraticCurveTo(nx + side * 40, ny - 30 + Math.sin(t * 2 + i) * 6, nx + side * 60, ny - 6); c.quadraticCurveTo(nx + side * 30, ny + 6, nx, ny); c.fill();
          }
          px = nx; py = ny;
        }
        if (d.type === 'kelp') { ART.ell(c, px, py, 9, 9); c.fillStyle = '#c8b04a'; c.fill(); }
        break;
      }
      case 'rock': {
        const g = c.createLinearGradient(0, d.y - s, 0, d.y);
        g.addColorStop(0, ART.light(d.col, 0.15)); g.addColorStop(1, ART.dark(d.col, 0.3));
        c.fillStyle = g;
        c.beginPath(); c.ellipse(d.x, d.y, s * 1.2, s * 0.9, 0, Math.PI, 0); c.fill();
        c.beginPath(); c.ellipse(d.x + s * 0.8, d.y, s * 0.7, s * 0.55, 0, Math.PI, 0); c.fill();
        c.fillStyle = 'rgba(120,200,120,0.35)'; c.beginPath(); c.ellipse(d.x - s * 0.2, d.y - s * 0.8, s * 0.6, s * 0.15, 0, Math.PI, 0); c.fill();
        break;
      }
      case 'star': {
        c.save(); c.translate(d.x, d.y); c.rotate(d.rot);
        ART.star(c, 0, 0, s, 5, 0.45); c.fillStyle = d.col; c.fill();
        c.fillStyle = 'rgba(255,255,255,0.5)'; for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 0.4; ART.ell(c, Math.cos(a) * s * 0.5, Math.sin(a) * s * 0.5, 1.6, 1.6); c.fill(); }
        c.restore(); break;
      }
      case 'shell': {
        c.save(); c.translate(d.x, d.y);
        c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, s, Math.PI, 0); c.closePath(); c.fillStyle = d.col; c.fill();
        c.strokeStyle = '#d9a782'; c.lineWidth = 1.5;
        for (let i = 1; i < 6; i++) { const a = Math.PI + i * Math.PI / 6; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * s, Math.sin(a) * s); c.stroke(); }
        c.restore(); break;
      }
      case 'chest': {
        c.save(); c.translate(d.x, d.y);
        c.fillStyle = '#8a5a2b'; c.fillRect(-s * 0.8, -s * 0.7, s * 1.6, s * 0.75);
        c.fillStyle = '#ffd34d'; c.fillRect(-s * 0.8, -s * 0.45, s * 1.6, s * 0.08); c.fillRect(-s * 0.1, -s * 0.5, s * 0.2, s * 0.22);
        c.save(); c.translate(-s * 0.8, -s * 0.7); c.rotate(-0.6);
        c.fillStyle = '#9c6a35'; c.beginPath(); c.moveTo(0, 0); c.lineTo(s * 1.6, 0); c.quadraticCurveTo(s * 0.8, -s * 0.6, 0, 0); c.fill(); c.restore();
        ART.ell(c, 0, -s * 0.7, s * 0.7, s * 0.18); c.fillStyle = '#ffd34d'; c.fill();
        c.globalCompositeOperation = 'lighter'; ART.ell(c, 0, -s * 0.8, s * 1.0, s * 0.5); c.fillStyle = 'rgba(255,220,100,0.12)'; c.fill(); c.globalCompositeOperation = 'source-over';
        c.restore(); break;
      }
      case 'barrel': {
        c.save(); c.translate(d.x, d.y - s * 0.5); c.rotate(d.rot);
        c.fillStyle = '#8a5a2b'; ART.ell(c, 0, 0, s * 0.55, s * 0.7); c.fill();
        c.strokeStyle = '#5a5a66'; c.lineWidth = 4; c.beginPath(); c.moveTo(-s * 0.55, -s * 0.3); c.lineTo(s * 0.55, -s * 0.3); c.moveTo(-s * 0.55, s * 0.3); c.lineTo(s * 0.55, s * 0.3); c.stroke();
        c.restore(); break;
      }
      case 'anchor': {
        c.save(); c.translate(d.x, d.y - 10); c.rotate(d.rot); c.strokeStyle = '#5c6670'; c.lineWidth = 7; c.lineCap = 'round';
        c.beginPath(); c.moveTo(0, -s); c.lineTo(0, 0); c.moveTo(-s * 0.35, -s * 0.75); c.lineTo(s * 0.35, -s * 0.75); c.moveTo(-s * 0.5, -s * 0.2); c.quadraticCurveTo(0, s * 0.3, s * 0.5, -s * 0.2); c.stroke();
        c.beginPath(); c.arc(0, -s - 8, 8, 0, Math.PI * 2); c.stroke(); c.restore(); break;
      }
      case 'wreck': {
        c.save(); c.translate(d.x, d.y); c.rotate(-0.08);
        const g = c.createLinearGradient(0, -260, 0, 0); g.addColorStop(0, '#6b4a2c'); g.addColorStop(1, '#3d2a1a');
        c.fillStyle = g;
        c.beginPath(); c.moveTo(-520, -200); c.lineTo(420, -200); c.quadraticCurveTo(560, -190, 600, -280); c.lineTo(620, -150); c.quadraticCurveTo(540, 0, 300, 10); c.lineTo(-460, 10); c.quadraticCurveTo(-540, -80, -520, -200); c.fill();
        c.strokeStyle = 'rgba(30,20,10,0.5)'; c.lineWidth = 3;
        for (let y = -170; y < 0; y += 34) { c.beginPath(); c.moveTo(-500, y); c.lineTo(560, y); c.stroke(); }
        c.fillStyle = '#1d2a3a'; for (let x = -380; x < 400; x += 110) { ART.ell(c, x, -120, 16, 16); c.fill(); }
        c.strokeStyle = '#ffd34d'; c.lineWidth = 3; for (let x = -380; x < 400; x += 110) { ART.ell(c, x, -120, 16, 16); c.stroke(); }
        c.fillStyle = '#4a3220'; c.save(); c.translate(-60, -200); c.rotate(0.35); c.fillRect(-9, -330, 18, 330); c.fillRect(-120, -260, 240, 12); c.restore();
        c.fillStyle = 'rgba(240,230,210,0.55)'; c.save(); c.translate(-60, -200); c.rotate(0.35);
        c.beginPath(); c.moveTo(-110, -248); c.quadraticCurveTo(-20, -200 + Math.sin(t) * 6, -100, -120); c.lineTo(-110, -248); c.fill(); c.restore();
        c.restore(); break;
      }
      case 'house': {
        const w = d.w, h = s;
        const g = c.createLinearGradient(d.x - w / 2, 0, d.x + w / 2, 0); g.addColorStop(0, ART.light(d.col, 0.15)); g.addColorStop(1, ART.dark(d.col, 0.15));
        c.fillStyle = g;
        c.beginPath(); c.roundRect(d.x - w / 2, d.y - h, w, h + 10, [w * 0.35, w * 0.35, 6, 6]); c.fill();
        if (d.roof === 0) { c.fillStyle = '#ffe1c4'; c.beginPath(); c.arc(d.x, d.y - h + 4, w * 0.42, Math.PI, 0); c.fill(); c.strokeStyle = '#e0b48c'; c.lineWidth = 2; for (let i = 1; i < 6; i++) { const a = Math.PI + i * Math.PI / 6; c.beginPath(); c.moveTo(d.x, d.y - h + 4); c.lineTo(d.x + Math.cos(a) * w * 0.42, d.y - h + 4 + Math.sin(a) * w * 0.42); c.stroke(); } }
        else if (d.roof === 1) { c.fillStyle = '#ff7b9c'; c.beginPath(); c.moveTo(d.x - w * 0.3, d.y - h + 20); c.quadraticCurveTo(d.x, d.y - h - 60, d.x + w * 0.3, d.y - h + 20); c.fill(); }
        const lit = d.lit || L.lightsOn;
        for (let yy = d.y - h + 40; yy < d.y - 50; yy += 42) for (const xx of [-w * 0.22, w * 0.22]) {
          ART.ell(c, d.x + xx, yy, 11, 13); c.fillStyle = lit ? '#fff2a8' : '#2c3e60'; c.fill();
          c.strokeStyle = ART.dark(d.col, 0.3); c.lineWidth = 3; c.stroke();
        }
        c.fillStyle = ART.dark(d.col, 0.35); c.beginPath(); c.roundRect(d.x - 14, d.y - 44, 28, 46, [14, 14, 0, 0]); c.fill();
        if (lit) { c.globalCompositeOperation = 'lighter'; ART.ell(c, d.x, d.y - h * 0.5, w, h * 0.7); c.fillStyle = 'rgba(255,230,140,0.07)'; c.fill(); c.globalCompositeOperation = 'source-over'; }
        break;
      }
      case 'lamp': {
        c.strokeStyle = '#3a4a6a'; c.lineWidth = 6; c.beginPath(); c.moveTo(d.x, d.y); c.lineTo(d.x, d.y - s); c.quadraticCurveTo(d.x, d.y - s - 30, d.x + 30, d.y - s - 20); c.stroke();
        const on = L.lightsOn || Math.sin(t * 7 + d.x) > -0.2;
        ART.ell(c, d.x + 30, d.y - s - 8, 12, 12); c.fillStyle = on ? '#fff2a8' : '#556'; c.fill();
        if (on) { c.globalCompositeOperation = 'lighter'; const g = c.createRadialGradient(d.x + 30, d.y - s - 8, 2, d.x + 30, d.y - s - 8, 90); g.addColorStop(0, 'rgba(255,230,140,0.45)'); g.addColorStop(1, 'rgba(255,230,140,0)'); c.fillStyle = g; c.fillRect(d.x - 60, d.y - s - 100, 180, 180); c.globalCompositeOperation = 'source-over'; }
        break;
      }
      case 'crystal': {
        c.save(); c.translate(d.x, d.y);
        for (let i = -2; i <= 2; i++) {
          const hh = s * (1 - Math.abs(i) * 0.25), ww = s * 0.18;
          c.save(); c.rotate(i * 0.25);
          const g = c.createLinearGradient(-ww, 0, ww, 0); g.addColorStop(0, ART.light(d.col, 0.5)); g.addColorStop(1, ART.dark(d.col, 0.2));
          c.fillStyle = g; c.beginPath(); c.moveTo(-ww, 0); c.lineTo(-ww, -hh * 0.8); c.lineTo(0, -hh); c.lineTo(ww, -hh * 0.8); c.lineTo(ww, 0); c.fill();
          c.restore();
        }
        c.globalCompositeOperation = 'lighter';
        const g = c.createRadialGradient(0, -s * 0.5, 2, 0, -s * 0.5, s * 2.2); g.addColorStop(0, ART.mix(d.col, '#000000', 0.4).replace('rgb', 'rgba').replace(')', ',0.6)')); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g; c.fillRect(-s * 2.2, -s * 2.7, s * 4.4, s * 4.4);
        c.globalCompositeOperation = 'source-over';
        c.restore(); break;
      }
      case 'shroom': {
        c.fillStyle = '#d8d0f0'; c.fillRect(d.x - 3, d.y - s, 6, s);
        c.beginPath(); c.ellipse(d.x, d.y - s, s * 0.7, s * 0.45, 0, Math.PI, 0); c.fillStyle = d.col; c.fill();
        c.globalCompositeOperation = 'lighter'; ART.ell(c, d.x, d.y - s, s * 1.6, s * 1.2); c.fillStyle = 'rgba(120,255,180,0.12)'; c.fill(); c.globalCompositeOperation = 'source-over';
        break;
      }
      case 'column': {
        c.save(); c.translate(d.x, d.y + 6); c.rotate(d.rot);
        const w = 46, h = s;
        const g = c.createLinearGradient(-w / 2, 0, w / 2, 0); g.addColorStop(0, ART.light(d.col, 0.2)); g.addColorStop(0.5, d.col); g.addColorStop(1, ART.dark(d.col, 0.3));
        c.fillStyle = g; c.fillRect(-w / 2 - 10, -16, w + 20, 16);
        if (d.broken) { c.beginPath(); c.moveTo(-w / 2, -16); c.lineTo(-w / 2, -h); c.lineTo(-w / 6, -h + 22); c.lineTo(w / 8, -h + 6); c.lineTo(w / 2, -h + 30); c.lineTo(w / 2, -16); c.fill(); }
        else { c.fillRect(-w / 2, -h, w, h - 16); c.fillRect(-w / 2 - 12, -h - 18, w + 24, 18); c.beginPath(); c.arc(-w / 2 - 4, -h - 9, 10, 0, 7); c.arc(w / 2 + 4, -h - 9, 10, 0, 7); c.fill(); }
        c.strokeStyle = 'rgba(0,0,0,0.12)'; c.lineWidth = 3;
        for (const fx of [-w / 4, 0, w / 4]) { c.beginPath(); c.moveTo(fx, -20); c.lineTo(fx, -h + (d.broken ? 34 : 4)); c.stroke(); }
        c.fillStyle = 'rgba(90,170,90,0.45)'; c.beginPath(); c.ellipse(-w / 4, -h * 0.4, 10, 26, 0.3, 0, 7); c.fill();
        c.restore(); break;
      }
      case 'icerock': {
        const g = c.createLinearGradient(0, d.y - s, 0, d.y); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#a8d4ee');
        c.fillStyle = g; c.beginPath(); c.moveTo(d.x - s * 1.1, d.y + 4); c.lineTo(d.x - s * 0.7, d.y - s * 0.7); c.lineTo(d.x - s * 0.1, d.y - s); c.lineTo(d.x + s * 0.6, d.y - s * 0.6); c.lineTo(d.x + s * 1.1, d.y + 4); c.fill();
        c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 3; c.beginPath(); c.moveTo(d.x - s * 0.6, d.y - s * 0.6); c.lineTo(d.x - s * 0.1, d.y - s * 0.9); c.stroke();
        break;
      }
      case 'tube': {
        for (let k = 0; k < 4; k++) {
          const tx = d.x + (k - 1.5) * 14, th = s * (0.6 + (k % 3) * 0.25), sw = Math.sin(t * 1.5 + k) * 4;
          c.fillStyle = '#e8e0d0'; c.fillRect(tx - 4, d.y - th, 8, th);
          ART.ell(c, tx + sw, d.y - th - 6, 10, 10); c.fillStyle = '#ff4f6a'; c.fill();
        }
        c.globalCompositeOperation = 'lighter'; ART.ell(c, d.x, d.y - s, s * 1.4, s * 1.1); c.fillStyle = 'rgba(255,80,120,0.12)'; c.fill(); c.globalCompositeOperation = 'source-over';
        break;
      }
      case 'stal': {
        const g = c.createLinearGradient(0, d.y, 0, d.y + s); g.addColorStop(0, d.col); g.addColorStop(1, ART.light(d.col, 0.15));
        c.fillStyle = g; c.beginPath(); c.moveTo(d.x - s * 0.3, d.y); c.lineTo(d.x, d.y + s); c.lineTo(d.x + s * 0.3, d.y); c.fill();
        break;
      }
      case 'vent': {
        c.fillStyle = '#3d3352'; c.beginPath(); c.moveTo(d.x - s, d.y); c.lineTo(d.x - s * 0.35, d.y - s * 1.4); c.lineTo(d.x + s * 0.35, d.y - s * 1.4); c.lineTo(d.x + s, d.y); c.fill();
        c.globalCompositeOperation = 'lighter'; ART.ell(c, d.x, d.y - s * 1.4, s * 0.4, s * 0.15); c.fillStyle = 'rgba(255,120,80,0.6)'; c.fill(); c.globalCompositeOperation = 'source-over';
        const n = d.push ? 14 : 5, hgt = d.push ? 520 : 300;
        for (let i = 0; i < n; i++) { const k = (t * (d.push ? 0.9 : 0.5) + i / n + d.ph) % 1; ART.bubble(c, d.x + Math.sin(k * 9 + i) * (d.push ? 22 : 10), d.y - s * 1.5 - k * hgt, 4 + k * 8, 1 - k); }
        break;
      }
      case 'sign': {
        c.fillStyle = '#8a5a2b'; c.fillRect(d.x - 5, d.y - 110, 10, 110);
        c.font = 'bold 26px "Arial Rounded MT Bold", ui-rounded, system-ui'; const w = c.measureText(d.text).width + 40;
        c.beginPath(); c.roundRect(d.x - w / 2, d.y - 160, w, 54, 12); c.fillStyle = '#b07a42'; c.fill(); c.strokeStyle = '#6b4520'; c.lineWidth = 4; c.stroke();
        c.fillStyle = '#fff6dc'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(d.text, d.x, d.y - 132);
        break;
      }
    }
  }

  function drawBack(c, L, camX, W, t) {
    const th = L.th;
    let g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, th.top); g.addColorStop(1, th.bot);
    c.fillStyle = g; c.fillRect(camX - 2, -40, W + 4, H + 80);
    // surface shimmer
    if (!th.ceiling) {
      c.save(); c.globalCompositeOperation = 'lighter';
      g = c.createLinearGradient(0, 0, 0, 60); g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(camX, 0, W, 60);
      c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 3;
      c.beginPath(); for (let x = Math.floor(camX / 20) * 20; x < camX + W + 20; x += 20) c.lineTo(x, 22 + Math.sin(x * 0.03 + t * 2) * 4 + Math.sin(x * 0.011 - t) * 3); c.stroke();
      c.restore();
    }
    // god rays
    if (th.rays) {
      c.save(); c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 7; i++) {
        const bx = camX + ((i * 260 - camX * 0.25) % (W + 400) + W + 400) % (W + 400) - 200, sw = Math.sin(t * 0.4 + i) * 30;
        g = c.createLinearGradient(0, 0, 0, H * 0.9); g.addColorStop(0, `rgba(255,255,230,${th.rays * (0.6 + 0.4 * Math.sin(t * 0.7 + i * 2))})`); g.addColorStop(1, 'rgba(255,255,230,0)');
        c.fillStyle = g; c.beginPath(); c.moveTo(bx, 0); c.lineTo(bx + 70, 0); c.lineTo(bx + 230 + sw, H); c.lineTo(bx + 80 + sw, H); c.fill();
      }
      c.restore();
    }
    // far silhouettes
    layer(c, L, L.far, camX, W, t, 0.25, th.far, 0.55);
    layer(c, L, L.mid, camX, W, t, 0.5, th.mid, 0.75);
    // ceiling (caves)
    if (th.ceiling) {
      c.fillStyle = th.ceilCol || '#211d40';
      c.beginPath(); c.moveTo(camX - 10, -40);
      for (let x = Math.floor(camX / 16) * 16 - 16; x < camX + W + 32; x += 16) c.lineTo(x, L.ceil(x));
      c.lineTo(camX + W + 32, -40); c.fill();
    }
    // sea floor
    g = c.createLinearGradient(0, 560, 0, H);
    g.addColorStop(0, th.sand); g.addColorStop(1, th.sand2);
    c.fillStyle = g;
    c.beginPath(); c.moveTo(camX - 10, H + 40);
    for (let x = Math.floor(camX / 16) * 16 - 16; x < camX + W + 32; x += 16) c.lineTo(x, L.floor(x));
    c.lineTo(camX + W + 32, H + 40); c.fill();
    // sand ripples + caustics
    c.save(); c.globalCompositeOperation = 'lighter';
    c.strokeStyle = th.ceiling ? 'rgba(120,140,255,0.06)' : 'rgba(255,255,255,0.13)'; c.lineWidth = 3;
    for (let row = 0; row < 4; row++) {
      c.beginPath();
      for (let x = Math.floor(camX / 24) * 24 - 24; x < camX + W + 24; x += 24) {
        const y = L.floor(x) + 16 + row * 22 + Math.sin(x * 0.02 + row * 2 + t * (th.ceiling ? 0 : 1.2)) * 5;
        c.lineTo(x, y);
      }
      c.stroke();
    }
    c.restore();
  }

  function layer(c, L, arr, camX, W, t, p, col, a) {
    const off = camX * (1 - p), th = L.spec.theme;
    c.save(); c.globalAlpha = a; c.fillStyle = col; c.strokeStyle = col;
    // rolling hills
    c.beginPath(); c.moveTo(camX - 10, 720);
    for (let x = Math.floor(camX / 24) * 24 - 24; x < camX + W + 48; x += 24) {
      const wx = (x - off);
      c.lineTo(x, (p < 0.3 ? 540 : 600) - 40 * Math.sin(wx * 0.004 + p * 9) - 25 * Math.sin(wx * 0.011 + p * 3));
    }
    c.lineTo(camX + W + 48, 720); c.fill();
    for (const o of arr) {
      const x = o.x + off; if (x < camX - 300 || x > camX + W + 300) continue;
      const base = (p < 0.3 ? 560 : 610), sc = o.s * (p < 0.3 ? 0.7 : 1);
      if (th === 'city' || th === 'party' || th === 'castle') { // towers
        const w = 60 * sc, h = (180 + o.k * 200) * sc;
        c.beginPath(); c.roundRect(x - w / 2, base - h, w, h + 40, [w / 2, w / 2, 0, 0]); c.fill();
        if (p > 0.3) { c.save(); c.globalAlpha = a * 0.6; c.fillStyle = L.lightsOn ? '#fff2a8' : '#9cc8f0'; for (let yy = base - h + 30; yy < base - 20; yy += 34) { ART.ell(c, x, yy, 6, 8); c.fill(); } c.restore(); }
      } else if (th === 'kelp' || th === 'meadow') {
        c.lineWidth = 10 * sc; c.beginPath(); c.moveTo(x, base + 40);
        for (let i = 1; i <= 8; i++) c.lineTo(x + Math.sin(t * 0.8 + o.k * 6 + i * 0.5) * 12 * i / 8, base + 40 - i * 60 * sc);
        c.stroke();
      } else if (['cave', 'lair', 'volcano', 'deep', 'ice', 'icecave'].includes(th)) {
        c.beginPath(); c.moveTo(x - 60 * sc, base + 40); c.lineTo(x - 20 * sc, base - 150 * sc * (0.5 + o.k)); c.lineTo(x + 25 * sc, base - 120 * sc * (0.5 + o.k)); c.lineTo(x + 70 * sc, base + 40); c.fill();
      } else if (th === 'ruins') {
        c.fillRect(x - 18 * sc, base - 260 * sc * (0.5 + o.k), 36 * sc, 300 * sc); c.fillRect(x - 28 * sc, base - 270 * sc * (0.5 + o.k), 56 * sc, 16 * sc);
      } else { // coral bunches
        for (let i = 0; i < 3; i++) { ART.ell(c, x + (i - 1) * 40 * sc, base - (40 + o.k * 60 + i * 20) * sc, 30 * sc, (50 + o.k * 40) * sc); c.fill(); }
      }
    }
    c.restore();
  }

  function drawFront(c, L, camX, W, t) {
    c.save();
    for (const f of L.fore) {
      const x = f.x * 1.25 - camX * 0.25; if (x < camX - 200 || x > camX + W + 200) continue;
      c.fillStyle = f.col; c.globalAlpha = 0.55;
      for (let k = -1; k <= 1; k++) {
        const h = f.s * (k ? 0.75 : 1), sw = Math.sin(t * 1.1 + f.ph + k) * 18, bx = x + k * 26;
        c.beginPath(); c.moveTo(bx - 14, H + 10);
        c.quadraticCurveTo(bx - 20 + sw * 0.5, H - h * 0.6, bx + sw + k * 20, H - h);
        c.quadraticCurveTo(bx + 10 + sw * 0.5, H - h * 0.5, bx + 14, H + 10); c.fill();
      }
    }
    c.restore();
  }

  return { H, SPECS, RUSH, NAMES, PITCH, THEMES, build, drawDeco, drawBack, drawFront, extendRush, makeEnemy, rng };
})();
