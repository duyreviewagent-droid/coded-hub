// CPU artists for "Play vs CPUs" — they join the in-page server (local-server.js) like any other player:
// pick words, draw them (a hand-coloured sketch of the word's emoji, or a rough attempt when there isn't one),
// add to each other's drawings, guess and vote. Nothing here touches the network.
(function () {
  const W = 900, H = 600;
  const NAMES = ['Inky', 'Sketchy', 'Crayola', 'Doodles', 'Pixel', 'Scribbles', 'Smudge', 'Brushy', 'Pastel', 'Squiggle'];
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

  // ---------- word -> emoji (whole phrase first, then the words in it, last word first) ----------
  const E = {
    dog: '🐶', puppy: '🐶', cat: '🐱', kitten: '🐱', elephant: '🐘', lion: '🦁', tiger: '🐯', bear: '🐻', rabbit: '🐰', bunny: '🐰',
    fox: '🦊', wolf: '🐺', horse: '🐴', cow: '🐮', pig: '🐷', sheep: '🐑', goat: '🐐', chicken: '🐔', hen: '🐔', rooster: '🐓',
    chick: '🐤', duck: '🦆', duckling: '🐤', owl: '🦉', eagle: '🦅', penguin: '🐧', frog: '🐸', toad: '🐸', snake: '🐍', turtle: '🐢',
    shark: '🦈', whale: '🐳', dolphin: '🐬', octopus: '🐙', crab: '🦀', lobster: '🦞', butterfly: '🦋', bee: '🐝', spider: '🕷️',
    ant: '🐜', snail: '🐌', kangaroo: '🦘', koala: '🐨', panda: '🐼', zebra: '🦓', giraffe: '🦒', monkey: '🐒', gorilla: '🦍',
    hedgehog: '🦔', squirrel: '🐿️', chipmunk: '🐿️', bat: '🦇', camel: '🐫', hippo: '🦛', peacock: '🦚', flamingo: '🦩', seahorse: '🐴',
    jellyfish: '🪼', scorpion: '🦂', lizard: '🦎', gecko: '🦎', iguana: '🦎', chameleon: '🦎', raccoon: '🦝', otter: '🦦', beaver: '🦫',
    moose: '🫎', deer: '🦌', reindeer: '🦌', bull: '🐂', ox: '🐂', donkey: '🫏', mule: '🫏', llama: '🦙', alpaca: '🦙', buffalo: '🐃',
    bison: '🦬', leopard: '🐆', panther: '🐆', jaguar: '🐆', cougar: '🐆', lynx: '🐱', skunk: '🦨', sloth: '🦥', badger: '🦡',
    boar: '🐗', warthog: '🐗', mouse: '🐭', mole: '🐭', parrot: '🦜', macaw: '🦜', cockatoo: '🦜', swan: '🦢', goose: '🪿', turkey: '🦃',
    dove: '🕊️', pigeon: '🕊️', bird: '🐦', sparrow: '🐦', robin: '🐦', crow: '🐦‍⬛', raven: '🐦‍⬛', canary: '🐤', fish: '🐟', goldfish: '🐠',
    clownfish: '🐠', angelfish: '🐠', pufferfish: '🐡', salmon: '🐟', trout: '🐟', tuna: '🐟', starfish: '⭐', coral: '🪸', walrus: '🦭',
    seal: '🦭', orca: '🐋', ladybug: '🐞', beetle: '🪲', cricket: '🦗', grasshopper: '🦗', mosquito: '🦟', caterpillar: '🐛',
    worm: '🪱', cockroach: '🪳', fly: '🪰', dinosaur: '🦕', 't-rex': '🦖', brontosaurus: '🦕', diplodocus: '🦕', dragon: '🐉',
    unicorn: '🦄', apple: '🍎', banana: '🍌', orange: '🍊', watermelon: '🍉', strawberry: '🍓', grapes: '🍇', grape: '🍇',
    pineapple: '🍍', mango: '🥭', kiwi: '🥝', peach: '🍑', pear: '🍐', cherry: '🍒', lemon: '🍋', lime: '🍋‍🟩', coconut: '🥥',
    blueberry: '🫐', melon: '🍈', cantaloupe: '🍈', honeydew: '🍈', carrot: '🥕', broccoli: '🥦', potato: '🥔', tomato: '🍅',
    onion: '🧅', garlic: '🧄', corn: '🌽', pumpkin: '🎃', cucumber: '🥒', lettuce: '🥬', cabbage: '🥬', kale: '🥬', pepper: '🌶️',
    eggplant: '🍆', mushroom: '🍄', pea: '🫛', bean: '🫘', pizza: '🍕', burger: '🍔', 'hot dog': '🌭', taco: '🌮', sushi: '🍣',
    burrito: '🌯', spaghetti: '🍝', pasta: '🍝', soup: '🍲', stew: '🍲', salad: '🥗', steak: '🥩', bacon: '🥓', curry: '🍛',
    ramen: '🍜', pho: '🍜', dumpling: '🥟', 'fried rice': '🍚', rice: '🍚', omelette: '🍳', egg: '🥚', 'fried egg': '🍳', pancake: '🥞',
    waffle: '🧇', cheese: '🧀', 'grilled cheese': '🥪', sandwich: '🥪', cake: '🍰', 'birthday cake': '🎂', cupcake: '🧁', cookie: '🍪',
    donut: '🍩', 'ice cream': '🍨', 'ice cream cone': '🍦', pie: '🥧', candy: '🍬', chocolate: '🍫', lollipop: '🍭', popsicle: '🍧',
    croissant: '🥐', bagel: '🥯', pretzel: '🥨', bread: '🍞', baguette: '🥖', coffee: '☕', tea: '🍵', 'bubble tea': '🧋', juice: '🧃',
    soda: '🥤', milk: '🥛', champagne: '🍾', wine: '🍷', 'wine glass': '🍷', cocktail: '🍸', popcorn: '🍿', 'cotton candy': '🍭',
    'candy cane': '🍬', honey: '🍯', fork: '🍴', spoon: '🥄', knife: '🔪', plate: '🍽️', cup: '🥤', mug: '☕', kettle: '🫖',
    'tea pot': '🫖', chopsticks: '🥢', chair: '🪑', bed: '🛏️', lamp: '🪔', mirror: '🪞', sofa: '🛋️', couch: '🛋️', pillow: '🛏️',
    toothbrush: '🪥', soap: '🧼', toilet: '🚽', bathtub: '🛁', shower: '🚿', razor: '🪒', comb: '🪮', 'rubber duck': '🦆',
    plunger: '🪠', 'toilet paper': '🧻', shirt: '👕', 'tie dye shirt': '👕', pants: '👖', jeans: '👖', dress: '👗', skirt: '👗',
    shoe: '👟', sneakers: '👟', sock: '🧦', glove: '🧤', mitten: '🧤', scarf: '🧣', jacket: '🧥', coat: '🧥', tie: '👔', boot: '👢',
    boots: '👢', sandal: '👡', 'flip flops': '🩴', 'flip flop': '🩴', 'high heels': '👠', hat: '👒', 'top hat': '🎩', crown: '👑',
    ring: '💍', 'wedding ring': '💍', necklace: '📿', watch: '⌚', sunglasses: '🕶️', glasses: '👓', wallet: '👛', backpack: '🎒',
    purse: '👛', handbag: '👜', umbrella: '☂️', clock: '🕰️', 'alarm clock': '⏰', candle: '🕯️', key: '🔑', lock: '🔒', padlock: '🔒',
    camera: '📷', phone: '📱', laptop: '💻', television: '📺', radio: '📻', balloon: '🎈', kite: '🪁', suitcase: '🧳', book: '📕',
    pencil: '✏️', scissors: '✂️', envelope: '✉️', newspaper: '📰', calendar: '📅', battery: '🔋', magnet: '🧲', trophy: '🏆',
    medal: '🏅', flag: '🚩', anchor: '⚓', dice: '🎲', 'chess piece': '♟️', 'yo-yo': '🪀', diamond: '💎', coin: '🪙', ticket: '🎟️',
    shield: '🛡️', sword: '🗡️', 'bow and arrow': '🏹', 'traffic light': '🚦', 'stop sign': '🛑', mailbox: '📫', 'trash can': '🗑️',
    telescope: '🔭', microscope: '🔬', 'magnifying glass': '🔍', map: '🗺️', chain: '⛓️', ladder: '🪜', broom: '🧹', bucket: '🪣',
    hammer: '🔨', screwdriver: '🪛', wrench: '🔧', nail: '📌', saw: '🪚', paintbrush: '🖌️', axe: '🪓', toolbox: '🧰', keyboard: '⌨️',
    'computer mouse': '🖱️', printer: '🖨️', joystick: '🕹️', 'game controller': '🎮', 'video game controller': '🎮', headphones: '🎧',
    speaker: '🔊', microphone: '🎤', flashlight: '🔦', 'light bulb': '💡', calculator: '🧮', car: '🚗', truck: '🚚', bus: '🚌',
    bicycle: '🚲', bike: '🚲', motorcycle: '🏍️', skateboard: '🛹', scooter: '🛴', tractor: '🚜', wheelchair: '🦽', taxi: '🚕',
    ambulance: '🚑', 'fire truck': '🚒', 'police car': '🚓', 'race car': '🏎️', van: '🚐', 'roller skates': '🛼', 'ice skates': '⛸️',
    airplane: '✈️', helicopter: '🚁', ship: '🚢', 'cruise ship': '🛳️', submarine: '🛟', rocket: '🚀', 'hot air balloon': '🎈',
    canoe: '🛶', kayak: '🛶', sailboat: '⛵', yacht: '🛥️', train: '🚆', 'subway train': '🚇', 'cable car': '🚡', ufo: '🛸',
    'soccer ball': '⚽', basketball: '🏀', baseball: '⚾', 'tennis racket': '🎾', 'golf club': '🏌️', football: '🏈', volleyball: '🏐',
    'boxing gloves': '🥊', 'hockey stick': '🏒', 'ping pong paddle': '🏓', 'rugby ball': '🏉', frisbee: '🥏', 'fishing rod': '🎣',
    skis: '🎿', snowboard: '🏂', surfboard: '🏄', swimming: '🏊', surfing: '🏄', skiing: '⛷️', dancing: '💃', singing: '🎤',
    sleeping: '😴', running: '🏃', climbing: '🧗', cycling: '🚴', rowing: '🚣', juggling: '🤹', yoga: '🧘', boxing: '🥊',
    fencing: '🤺', camping: '🏕️', trumpet: '🎺', violin: '🎻', saxophone: '🎷', flute: '🪈', accordion: '🪗', guitar: '🎸',
    'bass guitar': '🎸', banjo: '🪕', piano: '🎹', drum: '🥁', 'bongo drums': '🪘', maracas: '🪇', mountain: '⛰️', volcano: '🌋',
    island: '🏝️', beach: '🏖️', desert: '🏜️', ocean: '🌊', wave: '🌊', waterfall: '💧', sun: '☀️', moon: '🌙', 'full moon': '🌕',
    'crescent moon': '🌙', star: '⭐', 'shooting star': '🌠', cloud: '☁️', rainbow: '🌈', lightning: '⚡', tornado: '🌪️', rain: '🌧️',
    snow: '❄️', snowflake: '❄️', snowman: '⛄', fog: '🌫️', hurricane: '🌀', cyclone: '🌀', thunderstorm: '⛈️', storm: '⛈️',
    sunrise: '🌅', sunset: '🌇', wind: '🌬️', tree: '🌳', 'palm tree': '🌴', 'pine tree': '🌲', 'christmas tree': '🎄', leaf: '🍁',
    cactus: '🌵', bamboo: '🎍', seed: '🌱', sprout: '🌱', grass: '🌿', rose: '🌹', tulip: '🌷', daisy: '🌼', sunflower: '🌻',
    lily: '🪷', lotus: '🪷', hibiscus: '🌺', flower: '🌸', house: '🏠', castle: '🏰', bridge: '🌉', church: '⛪', school: '🏫',
    hospital: '🏥', lighthouse: '🗼', tent: '⛺', barn: '🛖', igloo: '🛖', pyramid: '🔺', skyscraper: '🏙️', hotel: '🏨', bank: '🏦',
    factory: '🏭', stadium: '🏟️', 'post office': '🏤', 'ferris wheel': '🎡', 'roller coaster': '🎢', carousel: '🎠', planet: '🪐',
    saturn: '🪐', comet: '☄️', meteor: '☄️', satellite: '🛰️', galaxy: '🌌', 'milky way': '🌌', alien: '👽', ghost: '👻', vampire: '🧛',
    zombie: '🧟', witch: '🧙‍♀️', wizard: '🧙', mermaid: '🧜‍♀️', pirate: '🏴‍☠️', ninja: '🥷', knight: '🛡️', princess: '👸', king: '🤴',
    queen: '👸', angel: '👼', devil: '😈', monster: '👹', superhero: '🦸', skeleton: '💀', skull: '💀', fairy: '🧚', genie: '🧞',
    troll: '🧌', clown: '🤡', cowboy: '🤠', mummy: '🧟', robot: '🤖', 'toy robot': '🤖', doctor: '🧑‍⚕️', chef: '🧑‍🍳',
    'police officer': '👮', firefighter: '🧑‍🚒', teacher: '🧑‍🏫', farmer: '🧑‍🌾', artist: '🧑‍🎨', astronaut: '🧑‍🚀', pilot: '🧑‍✈️',
    judge: '🧑‍⚖️', mechanic: '🧑‍🔧', scientist: '🧑‍🔬', detective: '🕵️', baby: '👶', hand: '✋', foot: '🦶', eye: '👁️', ear: '👂',
    nose: '👃', mouth: '👄', heart: '❤️', brain: '🧠', tooth: '🦷', tongue: '👅', lung: '🫁', bone: '🦴', muscle: '💪', face: '🙂',
    'happy face': '😀', 'sad face': '😢', 'angry face': '😠', 'surprised face': '😮', 'scared face': '😱', 'sleepy face': '😪',
    'laughing face': '😂', 'crying face': '😭', 'confused face': '😕', wink: '😉', smile: '😊', kiss: '😘', sneeze: '🤧',
    'question mark': '❓', circle: '⚪', square: '🟥', triangle: '🔺', 'heart shape': '❤️', 'star shape': '⭐', 'diamond shape': '🔷',
    arrow: '➡️', cross: '❌', spiral: '🌀', pen: '🖊️', crayon: '🖍️', ruler: '📏', notebook: '📓', globe: '🌍', 'paper clip': '📎',
    doll: '🪆', puzzle: '🧩', 'playing cards': '🃏', present: '🎁', gift: '🎁', 'party hat': '🥳', confetti: '🎊', fireworks: '🎆',
    'graduation cap': '🎓', 'santa claus': '🎅', 'jack-o-lantern': '🎃', 'easter egg': '🥚', 'pinata': '🪅', campfire: '🔥', fire: '🔥',
    lantern: '🏮', compass: '🧭', 'first aid kit': '🩹', 'band-aid': '🩹', bandage: '🩹', stethoscope: '🩺', thermometer: '🌡️',
    syringe: '💉', pill: '💊', 'x-ray': '🩻', 'hard hat': '⛑️', 'construction hat': '⛑️', brick: '🧱', 'traffic cone': '🚧',
    'test tube': '🧪', beaker: '⚗️', dna: '🧬', atom: '⚛️', 'paint palette': '🎨', palette: '🎨', earthquake: '🫨', wildfire: '🔥',
    money: '💰', 'magic wand': '🪄', explosion: '💥', love: '💕', dream: '💭', secret: '🤫', luck: '🍀', clover: '🍀', 'crystal ball': '🔮',
    potion: '🧪', 'magic lamp': '🪔', 'genie lamp': '🪔', 'disco ball': '🪩', 'ballet shoes': '🩰', hug: '🫂', handshake: '🤝',
    'high five': '🙏', 'thumbs up': '👍', 'thumbs down': '👎', 'clapping hands': '👏', 'pointing finger': '👉', 'peace sign': '✌️',
    'fist bump': '👊', 'wave hello': '👋', 'waving goodbye': '👋', hourglass: '⏳', button: '🔘', 'safety pin': '🧷', 'thread spool': '🧵',
    yarn: '🧶', 'yarn ball': '🧶', 'record player': '🎶', 'vinyl record': '💿', 'cassette tape': '📼', boombox: '📻', 'eiffel tower': '🗼',
    'statue of liberty': '🗽', 'mount fuji': '🗻', 'tokyo tower': '🗼', axolotl: '🦎', capybara: '🦫', 'red panda': '🐼', 'pirate ship': '🏴‍☠️',
    'pirate flag': '🏴‍☠️', 'treasure chest': '🪙', 'beach ball': '🏐', 'beach umbrella': '⛱️', icicle: '🧊', ice: '🧊', snowball: '❄️',
    'spider web': '🕸️', cobweb: '🕸️', 'black cat': '🐈‍⬛', 'circus tent': '🎪', 'haunted house': '🏚️', gravestone: '🪦', scarecrow: '🌾',
    wheat: '🌾', horseshoe: '🧲', 'watering can': '🚿', 'solar panel': '🔆', 'recycling bin': '♻️', 'flying car': '🚗', jetpack: '🚀',
    'bird nest': '🪺', beehive: '🍯', nest: '🪺', 'fish bowl': '🐠', 'lunch box': '🍱', 'teddy bear': '🧸', 'building blocks': '🧱',
    'party': '🎉', vacation: '🏖️', adventure: '🗺️', treasure: '💰', shadow: '👤', echo: '🗣️', 'bubble': '🫧', bubbles: '🫧',
  };
  function emojiFor(word) {
    const w = String(word || '').toLowerCase().replace(/[^a-z0-9' -]/g, '').trim();
    if (E[w]) return E[w];
    const toks = w.split(/\s+/);
    for (let i = toks.length - 1; i >= 0; i--) {
      const t = toks[i];
      if (E[t]) return E[t];
      if (t.endsWith('s') && E[t.slice(0, -1)]) return E[t.slice(0, -1)];
    }
    return null;
  }

  // ---------- drawings ----------
  function emojiPixels(emoji, size) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `${Math.round(size * 0.8)}px ${EMOJI_FONT}`;
    x.fillText(emoji, size / 2, size / 2 + size * 0.04);
    return x.getImageData(0, 0, size, size).data;
  }
  // a hand-coloured sketch: crayon hatching in the emoji's colours, then a wobbly marker outline
  function sketchEmoji(ctx, emoji, cx, cy, scale, rot) {
    const S = 200, d = emojiPixels(emoji, S);
    const at = (x, y) => (x < 0 || y < 0 || x >= S || y >= S) ? null : d[(y * S + x) * 4 + 3] > 110 ? (y * S + x) * 4 : null;
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const P = (x, y) => [cx + ((x - S / 2) * cos - (y - S / 2) * sin) * scale, cy + ((x - S / 2) * sin + (y - S / 2) * cos) * scale];
    const col = i => { const q = v => Math.min(255, Math.round(v / 40) * 40 + 10); return `rgb(${q(d[i])},${q(d[i + 1])},${q(d[i + 2])})`; };
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // hatching
    ctx.lineWidth = 5.5 * scale / 2.1; ctx.globalAlpha = 0.85;
    const step = 4 + Math.random() * 2;
    for (let k = -S; k < S; k += step) {
      let prev = null;
      for (let t = 0; t < S; t += 2) {
        const x = t, y = Math.round(t + k + rand(-0.6, 0.6));
        const i = at(x, y);
        if (i !== null && prev && prev.i !== null) {
          ctx.strokeStyle = col(i); ctx.beginPath(); const a = P(prev.x, prev.y), b = P(x, y); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        }
        prev = { x, y, i };
      }
    }
    // outline + inner lines (edges of shape and strong colour changes)
    ctx.globalAlpha = 0.9; ctx.fillStyle = '#1d1d1d';
    const lum = i => d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
    for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) {
      const i = at(x, y); if (i === null) continue;
      const r = at(x + 1, y), b = at(x, y + 1), l = at(x - 1, y), u = at(x, y - 1);
      const edge = r === null || b === null || l === null || u === null || (r !== null && Math.abs(lum(i) - lum(r)) > 70) || (b !== null && Math.abs(lum(i) - lum(b)) > 70);
      if (!edge || Math.random() < 0.15) continue;
      const p = P(x + rand(-0.7, 0.7), y + rand(-0.7, 0.7));
      ctx.beginPath(); ctx.arc(p[0], p[1], 1.6 * scale / 2.1 + 0.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  // no emoji for this word: a rough, honest attempt (shapes and scribbles)
  function roughAttempt(ctx) {
    const cols = ['#111111', '#e63946', '#f4a300', '#2a9d8f', '#3a86ff', '#7b2cbf'];
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const n = 3 + Math.floor(Math.random() * 4);
    for (let s = 0; s < n; s++) {
      ctx.strokeStyle = pick(cols); ctx.lineWidth = rand(4, 9);
      const x = rand(220, 680), y = rand(170, 430), r = rand(40, 140);
      ctx.beginPath();
      const kind = Math.floor(Math.random() * 3);
      if (kind === 0) { for (let a = 0; a <= Math.PI * 2.05; a += 0.15) { const rr = r * rand(0.93, 1.07); ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.8); } }
      else if (kind === 1) { ctx.moveTo(x - r, y + r * 0.6); ctx.lineTo(x, y - r * 0.8); ctx.lineTo(x + r, y + r * 0.6); ctx.closePath(); }
      else { ctx.moveTo(x - r, y); for (let t = 0; t < 8; t++) ctx.quadraticCurveTo(x - r + t * r / 4 + r / 8, y + (t % 2 ? -1 : 1) * r * 0.4, x - r + (t + 1) * r / 4, y); }
      ctx.stroke();
    }
    ctx.restore();
  }
  function drawWord(word) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    const e = emojiFor(word);
    if (e) sketchEmoji(ctx, e, W / 2 + rand(-60, 60), H / 2 + rand(-30, 30), rand(2.0, 2.6), rand(-0.18, 0.18));
    else roughAttempt(ctx);
    return c.toDataURL('image/png');
  }
  // copy-it / solo offline: the emoji itself stands in for the reference photo
  function referenceFor(word) {
    const e = emojiFor(word); if (!e) return null;
    const c = document.createElement('canvas'); c.width = 500; c.height = 500;
    const x = c.getContext('2d');
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, 500, 500);
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `400px ${EMOJI_FONT}`; x.fillText(e, 250, 270);
    return c.toDataURL('image/png');
  }
  function loadImg(src) { return new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }); }
  async function addOnto(image, word) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    const img = await loadImg(image); if (img) ctx.drawImage(img, 0, 0, W, H);
    // add a little something: grass, a sun, sparkles or a hat
    ctx.save(); ctx.lineCap = 'round'; ctx.lineWidth = 6;
    const k = Math.floor(Math.random() * 4);
    if (k === 0) { ctx.strokeStyle = '#2a9d8f'; ctx.beginPath(); for (let x = 30; x < W - 30; x += 18) { ctx.moveTo(x, H - 40); ctx.lineTo(x + rand(-6, 6), H - 40 - rand(15, 35)); } ctx.stroke(); }
    else if (k === 1) { ctx.strokeStyle = '#f4a300'; ctx.beginPath(); ctx.arc(W - 90, 90, 40, 0, Math.PI * 2); for (let a = 0; a < 6.28; a += 0.8) { ctx.moveTo(W - 90 + Math.cos(a) * 52, 90 + Math.sin(a) * 52); ctx.lineTo(W - 90 + Math.cos(a) * 72, 90 + Math.sin(a) * 72); } ctx.stroke(); }
    else if (k === 2) { ctx.strokeStyle = '#7b2cbf'; for (let s = 0; s < 6; s++) { const x = rand(60, W - 60), y = rand(50, H - 50); ctx.beginPath(); ctx.moveTo(x - 12, y); ctx.lineTo(x + 12, y); ctx.moveTo(x, y - 12); ctx.lineTo(x, y + 12); ctx.stroke(); } }
    else { ctx.fillStyle = '#111'; ctx.fillRect(W / 2 - 60, 70, 120, 18); ctx.fillRect(W / 2 - 38, 10, 76, 64); }
    ctx.restore();
    return c.toDataURL('image/png');
  }
  async function inkOf(image) {
    const img = await loadImg(image); if (!img) return 0;
    const c = document.createElement('canvas'); c.width = 60; c.height = 40;
    const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, 60, 40); x.drawImage(img, 0, 0, 60, 40);
    const d = x.getImageData(0, 0, 60, 40).data; let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 700) n++;
    return n / 2400;
  }

  // ---------- who drew what (so CPUs can "recognise" drawings like a person would, or not) ----------
  const drawnWord = new Map();   // image data URL -> { word, by: 'cpu-emoji' | 'cpu-rough' | 'human' }
  const assignedWord = new WeakMap();
  window.DPLocal && (DPLocal.onServerSend = (sock, s) => {
    if (s.indexOf('"additive"') < 0) return;
    try { const m = JSON.parse(s); if (m.type === 'phaseChange' && m.phase === 'additive' && m.assignment) assignedWord.set(sock, m.assignment.word); } catch (_) {}
  });
  window.DPLocal && (DPLocal.onClientSend = (sock, s) => {
    if (sock._cpu) return;
    if (s.indexOf('submitDrawing') < 0 && s.indexOf('submitAdditive') < 0) return;
    try {
      const m = JSON.parse(s);
      if (m.type === 'submitDrawing') drawnWord.set(m.image, { word: m.word, by: 'human' });
      if (m.type === 'submitAdditive' && assignedWord.has(sock)) drawnWord.set(m.image, { word: assignedWord.get(sock), by: 'human' });
    } catch (_) {}
  });

  // ---------- one CPU player ----------
  let made = 0;
  function addCpu(code, usedNames) {
    const name = (NAMES.find(n => !usedNames.has(n + ' (CPU)')) || ('Bot ' + (++made))) + ' (CPU)';
    usedNames.add(name);
    const ws = new DPLocal.Socket(); ws._cpu = true;
    const me = { id: 0, timers: [] };
    const later = (ms, f) => me.timers.push(setTimeout(f, ms));
    const stop = () => { me.timers.forEach(clearTimeout); me.timers = []; };
    const send = m => ws.readyState === 1 && ws.send(JSON.stringify(m));
    ws.addEventListener('open', () => send({ type: 'join', name, code, deviceId: '' }));
    ws.addEventListener('close', stop);
    ws.addEventListener('message', async e => {
      const m = JSON.parse(e.data);
      if (m.type === 'joined') { me.id = m.you.id; return; }
      if (m.type !== 'phaseChange') return;
      stop();
      if (m.phase === 'drawing') {
        const st = m.settings, all = st.mode === 'perfectionist' ? HARD_WORDS : WORDS;
        // like people, CPUs mostly pick cards they know how to draw
        const easy = all.filter(w => emojiFor(w)), list = easy.length > 20 && Math.random() < 0.8 ? easy : all;
        const used = new Set();
        const perWord = () => Math.min(st.drawSeconds * 0.9, rand(14, 38)) * 1000;
        let t = 0;
        for (let k = 0; k < st.wordsPerPlayer; k++) {
          t += perWord();
          later(t, () => {
            let w; do { w = pick(list); } while (used.has(w) && used.size < list.length);
            used.add(w);
            const image = drawWord(w);
            drawnWord.set(image, { word: w, by: emojiFor(w) ? 'cpu-emoji' : 'cpu-rough' });
            const tracing = st.mode === 'copyit' || st.mode === 'solo';
            send({ type: 'submitDrawing', word: w, image, matchPercent: tracing ? Math.round(rand(35, 88)) : null });
          });
        }
      } else if (m.phase === 'additive' && m.assignment) {
        later(rand(8, Math.max(9, Math.min(30, (m.drawSeconds || 60) * 0.8))) * 1000, async () => {
          const image = await addOnto(m.assignment.image, m.assignment.word);
          const was = drawnWord.get(m.assignment.image);
          drawnWord.set(image, { word: m.assignment.word, by: was ? was.by : 'human' });
          send({ type: 'submitAdditive', image });
        });
      } else if (m.phase === 'guessing') {
        const secs = Math.max(6, (m.guessEndAt - Date.now()) / 1000);
        later(rand(Math.min(8, secs * 0.4), Math.min(40, secs * 0.8)) * 1000, async () => {
          const guesses = {};
          for (const artist of m.gallery) {
            if (artist.id === me.id) continue;
            for (const item of artist.portfolio) {
              const known = drawnWord.get(item.image);
              let p = 0.15;
              if (known && known.by === 'cpu-emoji') p = 0.7;
              else if (known && known.by === 'human') { const ink = await inkOf(item.image); p = ink < 0.004 ? 0.02 : ink < 0.02 ? 0.35 : 0.6; }
              guesses[item.drawingId] = known && Math.random() < p ? known.word : pick(WORDS);
            }
          }
          send({ type: 'submitGuesses', guesses });
        });
      } else if (m.phase === 'voting') {
        later(rand(4, 14) * 1000, () => {
          const others = m.gallery.filter(a => a.id !== me.id && a.portfolio.length);
          if (others.length) send({ type: 'vote', targetId: pick(others).id });
        });
      }
    });
    return ws;
  }

  window.DPCpu = {
    emojiFor, drawWord, referenceFor,
    add(code, n, existingNames) { const used = new Set(existingNames || []); for (let i = 0; i < n; i++) addCpu(code, used); },
  };
})();
