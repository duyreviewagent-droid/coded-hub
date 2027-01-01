// Plain everyday words, grouped loosely. Lessons only use words whose letters are already unlocked.
const WORDS = (`
a as ask asks all ad add adds dad dads sad lad lass fall falls hall halls flask flasks alas salad salads
fad fads jail jails skid lid lids kid kids did dial dials said slid fish dish sail sails ash
the and for you are not but had his her she was one our out day get has him how man new now old see
two way who boy did its let put say too use time year work back over only just also into good some
could them other than then look more these think come first well down most even after want find
give tell call keep hand high take place still never under again house world small large
start right great might show every near add food land tree water light thing story long
farm rain snow wind hill road town lake river stone wood fire smoke cloud storm field grass
bread milk cheese apple lemon grape onion pepper honey sugar salt butter soup rice bean corn
chair table lamp door floor wall roof window clock shelf bed pillow blanket mirror bottle cup
plate spoon fork knife pan pot oven sink towel soap brush comb paper pencil marker eraser
book page letter number word line note card stamp ticket map list chart plan idea dream
dog cat horse cow sheep goat pig duck goose hen owl crow frog toad fox wolf bear deer mouse
rabbit turtle snake lizard whale shark seal crab clam snail worm moth bee ant wasp spider
red blue green yellow orange purple brown black white gray pink gold silver bright dark pale
happy calm brave quiet loud quick slow soft hard warm cold fresh clean dusty heavy light sharp
run walk jump climb swim fly sing read write draw paint build carry lift push pull throw catch
open close begin finish learn teach help watch listen speak laugh smile wave shout whisper
cook bake boil fry stir pour mix cut slice chop wash dry fold sweep mop dust polish fix
monster claw fang horn tail wing scale shadow cave tunnel tower castle bridge gate torch lantern
swamp marsh forest valley canyon cliff desert island ocean harbor beach shore glacier volcano
knight guard hunter traveler sailor miner baker farmer singer runner keeper captain scout
morning evening night noon dawn dusk today tomorrow yesterday week month season summer winter
spring autumn always often sometimes rarely never maybe surely almost quite very really
`).trim().split(/\s+/).filter((w, i, a) => a.indexOf(w) === i);

// Sentence pieces for later lessons (combined at random, so every lesson is different but fair).
const SUBJECTS = ["the old farmer", "a small fox", "my brother", "the night guard", "a tired sailor", "our teacher",
  "the gray wolf", "a brave scout", "the baker", "her little sister", "the river", "a cold wind", "the tall tower",
  "every monster", "the hungry bear", "a quiet owl", "the captain", "his best friend", "the swamp troll", "a lost traveler"];
const VERBS = ["walked past", "looked at", "waited near", "jumped over", "painted", "carried", "found", "followed",
  "listened to", "climbed", "cleaned", "visited", "watched", "fixed", "chased", "built", "dropped", "opened", "guarded", "remembered"];
const OBJECTS = ["the wooden bridge", "a heavy box", "the broken gate", "an orange lantern", "the dusty shelf",
  "a muddy road", "the stone wall", "a basket of apples", "the green door", "a long ladder", "the frozen lake",
  "a pile of leaves", "the old map", "a bright torch", "the garden fence", "a silver key", "the narrow tunnel",
  "a loaf of bread", "the empty cave", "a paper boat"];
const ENDINGS = ["before dawn", "after lunch", "in the rain", "for an hour", "last winter", "every morning",
  "near the harbor", "without a sound", "at midnight", "on the hill", "by the river", "once again", "with great care", "too quickly"];

// More everyday words for the later units.
WORDS.push(...`
able about above across after along among around below beside between beyond during inside outside since toward until upon within
answer arrive bring change choose collect cover cross decide depend enjoy explain follow gather happen hope imagine invite join
kick knock learn leave match measure move notice offer order pack pass plant play practice prepare press promise raise reach
reply rest return ride roll save search send serve share shine shop sit sleep smell sort spend spill stand stay step stop
study suggest swing talk taste test thank touch trade travel trust try turn visit wait wake wander warn waste wonder worry
basket bucket button candle carpet chain chalk coin collar corner cotton desk drawer engine fabric feather fence flag
garden glove hammer helmet jacket kettle ladder magnet marble needle nest orbit pebble pocket puzzle rope saddle scarf
shovel sock sponge stamp string tent thread tile trunk tunnel umbrella vase wagon wheel whistle yarn zipper
early late gentle steady narrow wide simple tricky honest clever curious eager proud silly busy careful patient nervous
`.trim().split(/\s+/).filter(w => !WORDS.includes(w)));

const PEOPLE = ["Mia", "Owen", "Ravi", "Lena", "Theo", "Kai", "Nora", "Sami", "Iris", "Jonah", "Priya", "Leo", "Ada", "Marco", "Yuki", "Elsie"];
const PLACES = ["Pine Street", "the old mill", "Lake Ember", "the night market", "Fox Hill", "the library", "Stone Bridge", "the harbor", "Maple Park", "the bakery"];
const OPENERS = ["{P} woke up before the sun came up.", "It was a cold and quiet morning in {Q}.", "{P} had a plan for the whole day.", "Nobody in {Q} expected the storm.",
  "The lanterns were already lit when {P} got home.", "{P} found a strange map in the attic.", "The bus was late again, so {P} decided to walk."];
const MIDDLES = ["They packed a small bag with bread, water and a torn map.", "The road to {Q} was longer than they remembered.", "Every few steps, they stopped to listen.",
  "A dog followed them for a while and then ran off.", "They wrote a list of everything they needed.", "The wind pushed the clouds across the hills.",
  "They counted the steps from the gate to the door.", "Someone had left a note on the bench.", "They were tired, but they kept going.", "The shop was closed, so they waited outside."];
const CLOSERS = ["In the end, it was a very good day.", "They promised to come back next week.", "By nightfall, everyone was safe and warm.", "Nobody ever found out who left the note.",
  "They laughed about it for years.", "It was the best walk they had all year.", "Later that night, they slept like a log."];
