// Everything Hoppy teaches. Pictures are real photographs (Wikipedia/Commons, see img/CREDITS.txt): a cut-out
// version (subject only, no background) in img/cut/, and a square photo card in img/card/.
const NO_CUT = new Set(['nest', 'grapes', 'rainbow', 'tree', 'house', 'juice']);
/** <img> for a thing. kind 'cut' = subject only (falls back to the card when the photo couldn't be cut out). */
export function pic(id, kind = 'cut', cls = '') {
  const cut = kind === 'cut' && !NO_CUT.has(id);
  return `<img class="ph ${cut ? 'cut' : 'card'} ${cls}" src="img/${cut ? 'cut' : 'card'}/${id}.${cut ? 'webp' : 'jpg'}" alt="${id}" draggable="false">`;
}

const W = (id, name, voice) => ({ id, name, voice: voice || 'w-' + id });
export const LETTERS = [
  ['A', W('apple', 'Apple'), W('ant', 'Ant')], ['B', W('bear', 'Bear'), W('ball', 'Ball')], ['C', W('cat', 'Cat'), W('car', 'Car')],
  ['D', W('dog', 'Dog'), W('duck', 'Duck')], ['E', W('elephant', 'Elephant'), W('egg', 'Egg')], ['F', W('fish', 'Fish'), W('frog', 'Frog')],
  ['G', W('grapes', 'Grapes'), W('goat', 'Goat')], ['H', W('house', 'House'), W('horse', 'Horse')], ['I', W('icecream', 'Ice cream'), W('iguana', 'Iguana')],
  ['J', W('jellyfish', 'Jellyfish'), W('juice', 'Juice')], ['K', W('koala', 'Koala'), W('kangaroo', 'Kangaroo')], ['L', W('lion', 'Lion'), W('lemon', 'Lemon')],
  ['M', W('moon', 'Moon'), W('monkey', 'Monkey')], ['N', W('nest', 'Nest'), W('newt', 'Newt')], ['O', W('owl', 'Owl'), W('orange', 'Orange')],
  ['P', W('pig', 'Pig'), W('penguin', 'Penguin')], ['Q', W('quokka', 'Quokka'), W('quail', 'Quail')], ['R', W('rabbit', 'Rabbit'), W('rainbow', 'Rainbow')],
  ['S', W('strawberry', 'Strawberry'), W('snail', 'Snail')], ['T', W('tree', 'Tree'), W('turtle', 'Turtle')], ['U', W('umbrella', 'Umbrella'), W('ukulele', 'Ukulele')],
  ['V', W('violin', 'Violin'), W('van', 'Van')], ['W', W('whale', 'Whale'), W('watermelon', 'Watermelon')], ['X', W('fox', 'Fox'), W('box', 'Box')],
  ['Y', W('yoyo', 'Yo-yo'), W('yak', 'Yak')], ['Z', W('zebra', 'Zebra'), W('zipper', 'Zipper')],
].map(([l, ...words]) => ({ l, words }));

export const NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
// only photos that show exactly ONE thing, so counting is never confusing
export const COUNT_THINGS = ['strawberry', 'apple', 'cookie', 'ladybug', 'fish', 'flower', 'butterfly', 'teddy', 'lemon', 'ball', 'car', 'frog', 'snail', 'turtle', 'rabbit', 'owl', 'yoyo', 'koala', 'bus', 'watermelon'];

export const COLORS = [
  { id: 'red', name: 'Red', hex: '#e8322e', dark: '#9e1b18' },
  { id: 'blue', name: 'Blue', hex: '#2f7de1', dark: '#1a4f99' },
  { id: 'yellow', name: 'Yellow', hex: '#ffd21f', dark: '#c79a00' },
  { id: 'green', name: 'Green', hex: '#36b44a', dark: '#1f7a2f' },
  { id: 'orange', name: 'Orange', hex: '#ff8a1c', dark: '#c25a00' },
  { id: 'purple', name: 'Purple', hex: '#8e4fd8', dark: '#5a2a99' },
  { id: 'pink', name: 'Pink', hex: '#ff79b0', dark: '#c73e78' },
  { id: 'brown', name: 'Brown', hex: '#9a5f33', dark: '#5f3819' },
  { id: 'black', name: 'Black', hex: '#2c2c36', dark: '#0e0e14' },
  { id: 'white', name: 'White', hex: '#f8f8f6', dark: '#b2b8bf' },
];
/** Real things that are famously one colour, shown with the colour game. */
export const COLOR_THINGS = { red: ['strawberry', 'cherry', 'ladybug', 'firetruck'], blue: ['ball'], yellow: ['banana', 'lemon'], green: ['frog', 'iguana', 'watermelon'],
  orange: ['orange', 'carrot', 'fish'], purple: ['grapes'], pink: ['cupcake', 'pig'], brown: ['bear', 'cookie', 'teddy'], black: ['crow', 'umbrella'], white: ['sheep', 'egg', 'seagull'] };

function poly(n, r = 46, rot = -90, cx = 50, cy = 50) {
  return 'M' + Array.from({ length: n }, (_, i) => { const a = (rot + i * 360 / n) * Math.PI / 180; return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`; }).join('L') + 'Z';
}
function starPath(r1 = 48, r2 = 21) {
  return 'M' + Array.from({ length: 10 }, (_, i) => { const a = (-90 + i * 36) * Math.PI / 180, r = i % 2 ? r2 : r1; return `${(50 + r * Math.cos(a)).toFixed(1)},${(53 + r * Math.sin(a)).toFixed(1)}`; }).join('L') + 'Z';
}
export const SHAPES = [
  { id: 'circle', name: 'Circle', d: 'M50,4A46,46 0 1,1 49.9,4Z', color: '#e8322e' },
  { id: 'square', name: 'Square', d: 'M8,8H92V92H8Z', color: '#2f7de1' },
  { id: 'triangle', name: 'Triangle', d: 'M50,6L95,90H5Z', color: '#36b44a' },
  { id: 'star', name: 'Star', d: starPath(), color: '#ffd21f' },
  { id: 'heart', name: 'Heart', d: 'M50,90C20,68 4,50 4,32C4,16 16,6 29,6C39,6 46,12 50,20C54,12 61,6 71,6C84,6 96,16 96,32C96,50 80,68 50,90Z', color: '#ff79b0' },
  { id: 'rectangle', name: 'Rectangle', d: 'M2,24H98V76H2Z', color: '#ff8a1c' },
  { id: 'oval', name: 'Oval', d: 'M50,18A48,32 0 1,1 49.9,18Z', color: '#8e4fd8' },
  { id: 'diamond', name: 'Diamond', d: 'M50,2L90,50L50,98L10,50Z', color: '#17b5a2' },
  { id: 'hexagon', name: 'Hexagon', d: poly(6, 47, 0), color: '#9a5f33' },
];

// Real animals with their real recorded sounds (sounds/real/<id>.m4a)
export const ANIMALS = [
  { id: 'cow', name: 'Cow', says: 'Moo' }, { id: 'pig', name: 'Pig', says: 'Oink' }, { id: 'dog', name: 'Dog', says: 'Woof' },
  { id: 'cat', name: 'Cat', says: 'Meow' }, { id: 'duck', name: 'Duck', says: 'Quack' }, { id: 'sheep', name: 'Sheep', says: 'Baa' },
  { id: 'chicken', name: 'Chicken', says: 'Cock-a-doodle-doo' }, { id: 'horse', name: 'Horse', says: 'Neigh' }, { id: 'donkey', name: 'Donkey', says: 'Hee-haw' },
  { id: 'goat', name: 'Goat', says: 'Maa' }, { id: 'frog', name: 'Frog', says: 'Ribbit' }, { id: 'owl', name: 'Owl', says: 'Hoo hoo' },
  { id: 'lion', name: 'Lion', says: 'Roar' }, { id: 'monkey', name: 'Monkey', says: 'Ooh ooh aah' },
  { id: 'bee', name: 'Bee', says: 'Buzz' }, { id: 'turkey', name: 'Turkey', says: 'Gobble' },
  { id: 'goose', name: 'Goose', says: 'Honk' }, { id: 'crow', name: 'Crow', says: 'Caw' }, { id: 'seagull', name: 'Seagull', says: 'Squawk' },
  { id: 'bird', name: 'Bird', says: 'Tweet' },
];
export const FARM = ['cow', 'pig', 'dog', 'cat', 'duck', 'sheep', 'chicken', 'horse', 'donkey', 'goat'];

export const VEHICLES = [
  { id: 'car', name: 'Car', says: 'Beep beep' }, { id: 'firetruck', name: 'Fire truck', says: 'Nee-naw', voice: 'w-firetruck' },
  { id: 'police', name: 'Police car', says: 'Wee-woo', voice: 'w-policecar' }, { id: 'ambulance', name: 'Ambulance', says: 'Nee-naw' },
  { id: 'train', name: 'Train', says: 'Choo choo' }, { id: 'airplane', name: 'Airplane', says: 'Zoom' }, { id: 'helicopter', name: 'Helicopter', says: 'Chop chop' },
  { id: 'boat', name: 'Boat', says: 'Toot toot' }, { id: 'motorcycle', name: 'Motorcycle', says: 'Vroom' }, { id: 'bus', name: 'Bus', says: 'Beep' },
  { id: 'tractor', name: 'Tractor', says: 'Putt putt' }, { id: 'bicycle', name: 'Bicycle', says: 'Ring ring' },
];

export const FRUITS = ['apple', 'banana', 'strawberry', 'orange', 'pear', 'cherry', 'lemon', 'watermelon'];
export const SORT_ANIMALS = ['cow', 'pig', 'dog', 'cat', 'sheep', 'horse', 'lion', 'elephant', 'monkey', 'zebra', 'rabbit', 'koala', 'penguin'];
export const SORT_VEHICLES = ['car', 'bus', 'train', 'tractor', 'airplane', 'boat', 'bicycle', 'firetruck', 'helicopter'];

export const MATCH_PICS = ['dog', 'cat', 'frog', 'monkey', 'lion', 'pig', 'penguin', 'rabbit', 'apple', 'banana', 'strawberry', 'car', 'teddy', 'ball', 'butterfly', 'balloon', 'zebra', 'koala', 'owl', 'turtle', 'fox', 'cupcake', 'train', 'icecream'];
export const PUZZLE_PICS = ['lion', 'cat', 'dog', 'zebra', 'koala', 'penguin', 'firetruck', 'train', 'butterfly', 'ladybug', 'strawberry', 'owl', 'fox', 'rabbit', 'bus', 'elephant', 'turtle', 'icecream', 'rainbow', 'tree', 'house', 'teddy', 'ball', 'flower'];

export const STICKERS = ['🦄', '🐶', '🐱', '🦊', '🐼', '🐨', '🐯', '🦁', '🐸', '🐵', '🐧', '🐢', '🐙', '🦋', '🐞', '🌈', '⭐', '🌟', '🍦', '🍩', '🍭', '🧁', '🚀', '🚂', '🚒', '🎈', '🎁', '🏰', '🌻', '🐳', '🦖', '🐬', '🦕', '🍉', '🚁', '🎠', '🦒', '🦓', '🐘', '🦜', '🐠', '🍓', '🚜', '⛵', '🎸', '🥁', '🪁', '🧸'];

// Songs (all old public-domain tunes). Notes are scale steps 0..7 = C D E F G A B C; the xylophone game uses these.
export const TUNES = [
  { name: 'Twinkle Twinkle', pic: 'flower', notes: [0, 0, 4, 4, 5, 5, 4, 3, 3, 2, 2, 1, 1, 0] },
  { name: 'Mary Had a Little Lamb', pic: 'sheep', notes: [2, 1, 0, 1, 2, 2, 2, 1, 1, 1, 2, 4, 4] },
  { name: 'Row Your Boat', pic: 'boat', notes: [0, 0, 0, 1, 2, 2, 1, 2, 3, 4] },
  { name: 'Hot Cross Buns', pic: 'cupcake', notes: [2, 1, 0, 2, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 1, 0] },
  { name: 'Old MacDonald', pic: 'cow', notes: [0, 0, 0, 4, 5, 5, 4, 2, 2, 1, 1, 0] },
  { name: 'Baa Baa Black Sheep', pic: 'sheep', notes: [0, 0, 4, 4, 5, 5, 5, 5, 4, 3, 3, 2, 2, 1, 1, 0] },
  { name: 'London Bridge', pic: 'bus', notes: [4, 5, 4, 3, 2, 3, 4, 1, 2, 3, 2, 3, 4] },
  { name: 'Frère Jacques', pic: 'teddy', notes: [0, 1, 2, 0, 0, 1, 2, 0, 2, 3, 4, 2, 3, 4] },
  { name: 'Happy Birthday', pic: 'cupcake', notes: [0, 0, 1, 0, 3, 2, 0, 0, 1, 0, 4, 3] },
];

// The ABC song (same tune as Twinkle). Each entry: [letter, midi note, beats]
export const ABC_SONG = [
  ['A', 60, 1], ['B', 60, 1], ['C', 67, 1], ['D', 67, 1], ['E', 69, 1], ['F', 69, 1], ['G', 67, 2],
  ['H', 65, 1], ['I', 65, 1], ['J', 64, 1], ['K', 64, 1], ['L', 62, 0.5], ['M', 62, 0.5], ['N', 62, 0.5], ['O', 62, 0.5], ['P', 60, 2],
  ['Q', 67, 1], ['R', 67, 1], ['S', 65, 2], ['T', 64, 1], ['U', 64, 1], ['V', 62, 2],
  ['W', 67, 1.5], ['X', 67, 0.5], ['Y', 65, 1], ['', 65, 1], ['Z', 64, 2],
  ['*', 60, 1], ['*', 60, 1], ['*', 67, 1], ['*', 67, 1], ['*', 69, 1], ['*', 69, 1], ['*', 67, 2],
  ['*', 65, 1], ['*', 65, 1], ['*', 64, 1], ['*', 64, 1], ['*', 62, 1], ['*', 62, 1], ['*', 60, 2],
];
