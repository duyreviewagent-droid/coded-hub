// SPELLDOWN word list, shared by the server and the in-page solo mode.
// One entry per line: "word[/alternate spelling]|definition|sentence". Letters only.
// Tiers go from easy (1) to spelling-bee champion (6).
import { EXTRA } from './words-extra.js';
const RAW = [
// ---------------------------------------------------------------- tier 1: short, everyday
`rent|Money paid to live in a place.|The rent is due on the first of the month.
son|A male child; someone's boy.|Their son just started college.
you|The person being spoken to.|I'll call you when I get home.
cash|Money in coins or notes.|The bar only takes cash.
boss|The person in charge at work.|My boss wants the report by Friday.
city|A large town.|The city never sleeps.
taxi|A car you pay to ride in.|We grabbed a taxi after the concert.
gym|A place to work out.|He goes to the gym before work.
text|A message sent by phone.|She sent me a text at midnight.
date|A romantic outing, or a day on the calendar.|They went on a first date last night.
job|Work you are paid for.|She just landed a new job.
bank|A place that keeps your money.|The bank closes at five.
bill|A statement of money owed.|The electric bill was huge this month.
club|A place to dance, or a group of members.|The club was packed on Saturday.
band|A group of musicians.|The band played until two in the morning.
beach|Sandy land beside the sea.|We spent the weekend at the beach.
drive|To operate a car.|It's a four-hour drive to the coast.
night|The time when it is dark.|We talked all night.
party|A social gathering.|The party ended at sunrise.
phone|A device for calling people.|My phone died at the worst moment.
shop|A store.|The shop on the corner sells vinyl.
train|A line of carriages on rails.|The last train leaves at midnight.
plane|An aircraft.|The plane landed in the rain.
hotel|A place to stay when travelling.|The hotel had a rooftop pool.
money|What you use to buy things.|Money doesn't grow on trees.
movie|A film.|That movie was way too long.
music|Sounds arranged into songs.|The music was too loud to talk.
snack|A small bit of food between meals.|Grab a snack before the meeting.
lunch|The midday meal.|Let's get lunch downtown.
steak|A thick slice of beef.|He ordered his steak rare.
game|An activity with rules, played to win.|The game went into overtime.
team|A group working together.|Our team won the final.
goal|A target, or a score in sports.|He scored the winning goal.
race|A contest of speed.|She won the race by a second.
score|The points in a game.|What's the score?
coach|A person who trains a team.|The coach called a timeout.
crowd|A large group of people.|The crowd went wild.
stage|The raised floor where performers stand.|She walked onto the stage.
light|Brightness, or not heavy.|Turn off the light.
sound|Something you hear.|I heard a strange sound downstairs.
voice|The sound of someone speaking.|She has a great voice.
laptop|A portable computer.|My laptop crashed during the call.
email|A message sent online.|I'll send you an email.
code|Instructions for a computer, or a secret system.|He writes code for a living.
video|Recorded moving pictures.|The video went viral overnight.
photo|A picture taken with a camera.|Can you take a photo of us?
jeans|Trousers made of denim.|He wore black jeans.
shirt|Clothing for the upper body.|Iron your shirt before the interview.
shoes|Coverings for your feet.|These shoes are killing me.
watch|A small clock worn on the wrist.|He checked his watch again.
glass|A hard clear material, or a cup made of it.|She raised her glass.
chair|A seat for one person.|Pull up a chair.
table|Furniture with a flat top.|Book a table for two.
couch|A long soft seat.|He fell asleep on the couch.
floor|The surface you walk on indoors.|Her apartment is on the tenth floor.
door|The panel you open to enter a room.|Lock the door behind you.
roof|The top covering of a building.|We watched the sunset from the roof.
street|A road in a town.|The street was empty at dawn.
river|A large natural stream of water.|The river runs through the city.
storm|Bad weather with wind and rain.|The storm knocked out the power.
cloud|A grey or white mass in the sky.|Not a cloud in the sky.
smile|A happy expression.|She has a great smile.
dream|Images in your mind while you sleep, or a goal.|It's always been my dream.
sleep|To rest with your eyes closed.|I need more sleep.
tired|Needing rest.|I'm too tired to go out.
angry|Very annoyed.|He got angry at the referee.
happy|Feeling good.|I'm happy for you.
lucky|Having good fortune.|You're lucky you caught the train.
brave|Not afraid.|That was a brave thing to do.
quick|Fast.|Let's make this quick.
sharp|Having a fine edge or point.|Careful, the knife is sharp.
heavy|Weighing a lot.|The box was too heavy to lift.
empty|Containing nothing.|The fridge is empty again.
fresh|New or recently made.|I need some fresh air.
dark|With little or no light.|It gets dark early in winter.
loud|Making a lot of noise.|The neighbors are so loud.
cold|Not warm.|The coffee went cold.
hard|Solid, or difficult.|The exam was hard.
free|Costing nothing, or not held back.|The concert is free.
last|Coming after all others.|That was the last bus.
fast|Quick.|He types really fast.
slow|Not fast.|The internet is so slow tonight.
late|After the expected time.|Sorry I'm late.
early|Before the usual time.|I have an early flight.
start|To begin.|The show starts at eight.
wait|To stay until something happens.|Wait for me outside.
talk|To speak.|We need to talk.
walk|To move on foot.|Let's walk home.
call|To phone someone.|Call me later.
send|To make something go somewhere.|Send me the link.
sell|To give something for money.|They want to sell the house.
spend|To pay out money or use time.|Don't spend it all at once.
save|To keep, or to rescue.|Save your work often.
lose|To fail to keep or to win.|Don't lose your ticket.
open|Not closed.|The store is open late.
clean|Free of dirt.|The kitchen is finally clean.
cook|To prepare food with heat.|He loves to cook on weekends.
bake|To cook in an oven.|She likes to bake bread.
drink|To swallow liquid.|Drink more water.
head|The top part of the body.|Watch your head.
heart|The organ that pumps blood.|My heart was racing.
brain|The organ you think with.|Use your brain.
blood|The red liquid in your body.|He can't stand the sight of blood.
bone|A hard part of the skeleton.|He broke a bone in his wrist.
skin|The outer layer of the body.|Wear sunscreen to protect your skin.
teeth|The hard white things in your mouth.|He gritted his teeth.
world|The earth and everyone on it.|She wants to travel the world.
earth|Our planet.|The earth goes around the sun.
space|The universe beyond earth, or an empty area.|There's no space in the trunk.
fire|Flames and heat.|The fire spread quickly.
smoke|The cloud from something burning.|Smoke filled the room.
power|Strength or energy.|The power went out.
metal|A hard shiny material like iron.|The gate is made of metal.
paper|Thin material for writing on.|Sign the paper.
truck|A large vehicle for carrying goods.|The truck blocked the road.
wheel|A round part that turns.|He took the wheel.
night|The time when it is dark.|The city looks amazing at night.`,
// ---------------------------------------------------------------- tier 2: longer, still regular
`apple|A round fruit that grows on trees.|He packed an apple for lunch.
garden|A place where flowers or vegetables grow.|Grandma grows tomatoes in her garden.
pencil|A tool for writing with a graphite tip.|Sharpen your pencil before the test.
rabbit|A small animal with long ears that hops.|The rabbit hid in the bushes.
window|A glass opening in a wall.|Rain streaked down the window.
basket|A container woven from strips of material.|She carried a basket of berries.
butter|A yellow spread made from cream.|Put some butter on the corn.
candle|A stick of wax with a wick that burns.|Blow out the candle and make a wish.
dragon|A mythical fire-breathing creature.|The knight fought the dragon.
forest|A large area covered with trees.|We got lost in the forest.
guitar|A stringed instrument you strum.|He played the guitar by the campfire.
hammer|A tool for hitting nails.|Hand me the hammer, please.
jacket|A short coat.|Zip up your jacket, it's cold.
kitten|A baby cat.|The kitten chased a ball of yarn.
ladder|Steps used for climbing up high.|Dad climbed the ladder to fix the roof.
monkey|A clever animal that climbs trees.|The monkey swung from branch to branch.
orange|A round citrus fruit, or its colour.|She peeled an orange for breakfast.
planet|A large body that orbits a star.|Mars is the red planet.
rocket|A vehicle that flies into space.|The rocket blasted off at dawn.
silver|A shiny grey precious metal.|He won a silver medal.
turtle|A reptile with a hard shell.|The turtle crawled slowly to the sea.
winter|The coldest season of the year.|We go sledding every winter.
yellow|The colour of a lemon.|She wore a bright yellow raincoat.
zipper|A fastener with interlocking teeth.|The zipper on my bag is stuck.
bridge|A structure that crosses over water or a road.|We walked across the old stone bridge.
circle|A round shape with no corners.|Draw a circle around the right answer.
dinner|The main meal of the evening.|Dinner is ready at six.
family|Parents, children and relatives.|My whole family came to the wedding.
flower|The colourful part of a plant.|A bee landed on the flower.
finger|One of the five parts at the end of your hand.|She pointed her finger at the map.
market|A place where people buy and sell things.|We bought fresh bread at the market.
mirror|Glass that shows your reflection.|He checked his hair in the mirror.
number|A word or symbol for an amount.|Pick a number between one and ten.
pocket|A small pouch sewn into clothing.|He kept a coin in his pocket.
puzzle|A game or problem that needs solving.|We finished the thousand-piece puzzle.
school|A place where children learn.|The school bus arrives at eight.
spider|A creature with eight legs that spins webs.|A spider crawled up the wall.
summer|The warmest season of the year.|We swim in the lake every summer.
ticket|A paper that lets you in somewhere.|Don't lose your movie ticket.
travel|To go from one place to another.|They love to travel by train.
velvet|A soft, thick fabric.|The curtains were made of red velvet.
wizard|A man who does magic.|The wizard waved his wand.
animal|A living creature that is not a plant.|The elephant is a huge animal.
bottle|A container for liquids with a narrow neck.|She filled her water bottle.
cookie|A small sweet baked treat.|Can I have another cookie?
doctor|A person who treats sick people.|The doctor listened to my heart.
engine|A machine that makes things move.|The car engine roared to life.
giant|A huge person in stories.|The giant lived at the top of the beanstalk.
happen|To take place or occur.|What will happen next?
letter|A written message, or a symbol of the alphabet.|I wrote a letter to my pen pal.
pepper|A spice that can make you sneeze.|Add a pinch of pepper to the soup.
button|A small disk used to fasten clothes.|A button fell off my shirt.`,
// ---------------------------------------------------------------- tier 3: commonly misspelled everyday words
`because|For the reason that.|We stayed inside because it was raining.
friend|A person you like and trust.|My best friend lives next door.
believe|To think something is true.|I believe you can win.
island|Land surrounded by water.|They were stranded on an island.
answer|A reply to a question.|She knew the answer right away.
beautiful|Very pretty or pleasing.|What a beautiful sunset.
business|A company, or the work of buying and selling.|Her business sells handmade soap.
calendar|A chart showing the days of the year.|Mark the date on the calendar.
ceiling|The top surface of a room.|A fly buzzed across the ceiling.
chocolate|A sweet treat made from cocoa beans.|He ate a whole bar of chocolate.
library|A place full of books to borrow.|Return your books to the library.
different|Not the same.|Each snowflake is different.
favorite/favourite|Liked more than all others.|Pizza is my favorite food.
receive|To get something that is given.|Did you receive my letter?
science|The study of the natural world.|We did an experiment in science class.
tomorrow|The day after today.|We leave for the trip tomorrow.
weird|Very strange or unusual.|That was a weird dream.
height|How tall something is.|They measured his height on the wall.
niece|The daughter of your brother or sister.|My niece just turned five.
piece|A part of something.|Can I have a piece of pie?
laugh|To make sounds when something is funny.|His jokes always make me laugh.
enough|As much as is needed.|Did you get enough to eat?
often|Many times; frequently.|We often walk to school.
minute|Sixty seconds.|Wait a minute, I'm coming.
guess|To give an answer without being sure.|Guess how many jellybeans are in the jar.
cough|To push air out of your throat noisily.|The dust made him cough.
straight|Not bent or curved.|Draw a straight line.
although|Even though.|Although it was late, we kept playing.
thought|An idea in your mind.|That's a nice thought.
through|From one side to the other.|The train went through the tunnel.
surprise|Something unexpected.|They threw her a surprise party.
special|Better or different from the usual.|Today is a special day.
sentence|A group of words that makes a complete thought.|Write a sentence using the word.
quiet|Making little or no noise.|Please be quiet during the movie.
whole|All of something.|He ate the whole pizza.
stomach|The organ where food is digested.|My stomach is growling.
muscle|Body tissue that makes you move.|He pulled a muscle in his leg.
vegetable|A plant eaten as food.|Carrots are my favourite vegetable.
probably|Very likely.|It will probably snow tonight.
balloon|A rubber bag filled with air or gas.|The balloon floated into the sky.
knife|A tool with a sharp blade for cutting.|Use a knife to cut the bread.
climb|To go up using your hands and feet.|Let's climb to the top of the hill.
ghost|The spirit of a dead person in stories.|They told a ghost story by the fire.
doubt|To feel unsure about something.|I doubt it will rain today.
sword|A long metal weapon with a blade.|The knight raised his sword.
written|Put down in words.|The note was written in pencil.
awkward|Clumsy or uncomfortable.|There was an awkward silence.
lightning|A flash of electricity in the sky.|Lightning lit up the whole sky.
until|Up to the time of.|Wait until the light turns green.
truly|Really; sincerely.|I am truly sorry.
among|In the middle of.|The cabin was hidden among the trees.
library|A place full of books to borrow.|The library is closed on Sundays.
February|The second month of the year.|My birthday is in February.
Wednesday|The day after Tuesday.|We have art class on Wednesday.`,
// ---------------------------------------------------------------- tier 4: tricky
`necessary|Needed; required.|Is it necessary to bring a coat?
separate|To pull apart; not joined.|Separate the eggs from the flour.
rhythm|A regular repeated pattern of sound.|Clap along to the rhythm.
conscience|Your inner sense of right and wrong.|His conscience told him to return the wallet.
conscious|Awake and aware.|The patient was conscious after surgery.
accommodate|To provide room for.|The hotel can accommodate two hundred guests.
embarrass|To make someone feel awkward or ashamed.|Please don't embarrass me in front of my friends.
occasion|A special event or time.|A wedding is a happy occasion.
occurred|Happened.|The accident occurred at noon.
definitely|Without any doubt.|I will definitely be there.
restaurant|A place where you buy and eat meals.|We ate at a fancy restaurant.
knowledge|What you know and understand.|She has a great knowledge of history.
schedule|A plan of times for events.|Check the bus schedule.
eighth|Number eight in order.|He finished eighth in the race.
argument|A disagreement with angry words.|They had an argument over the remote.
grammar|The rules of how words go together.|Check your grammar before you hand it in.
government|The group of people who run a country.|The government passed a new law.
environment|The natural world around us.|We should protect the environment.
privilege|A special right or advantage.|It is a privilege to meet you.
recommend|To suggest as good.|I recommend the pancakes.
cemetery|A place where the dead are buried.|The old cemetery was covered in fog.
desperate|Having lost almost all hope.|The lost hikers were desperate for water.
disappear|To go out of sight.|The magician made the rabbit disappear.
disappoint|To fail to meet someone's hopes.|I don't want to disappoint my coach.
exaggerate|To make something seem bigger than it is.|Don't exaggerate, it was only a small spider.
harass|To bother or annoy again and again.|The crows harass the owl every morning.
independent|Free; not controlled by others.|She is very independent for her age.
jewelry/jewellery|Rings, necklaces and bracelets.|She keeps her jewelry in a velvet box.
license/licence|An official paper that gives permission.|He just got his driver's license.
maintenance|The work of keeping something in good shape.|The pool is closed for maintenance.
millennium|A period of one thousand years.|The new millennium began in the year two thousand one.
mischievous|Playfully causing trouble.|The mischievous puppy stole my sock.
noticeable|Easy to see or notice.|There was a noticeable change in the weather.
pronunciation|The way a word is said.|Her French pronunciation is excellent.
rhyme|Words that end with the same sound.|Cat and hat rhyme.
sincerely|Honestly and truly.|Yours sincerely, the principal.
successful|Achieving what you wanted.|The bake sale was very successful.
tongue|The muscle in your mouth you taste with.|Stick out your tongue.
twelfth|Number twelve in order.|Today is the twelfth of May.
unnecessary|Not needed.|All that noise was unnecessary.
vacuum|A space with nothing in it, or a cleaning machine.|Please vacuum the living room.
villain|The bad guy in a story.|The villain laughed an evil laugh.
acquire|To get or gain.|She hopes to acquire a rare stamp.
address|Where someone lives.|Write your address on the envelope.
beginning|The start of something.|Let's go back to the beginning.
colleague|A person you work with.|She had lunch with a colleague.
committee|A group chosen to make decisions.|The committee voted on the plan.
foreign|From another country.|He speaks three foreign languages.
forty|The number four times ten.|The bus holds forty kids.
guarantee|A promise that something will happen.|The toaster comes with a one-year guarantee.
humorous|Funny.|He told a humorous story.
immediately|Right now; at once.|Come here immediately.
interrupt|To stop someone in the middle of something.|Please don't interrupt me.
neighbor/neighbour|A person who lives next to you.|Our neighbor has three cats.
receipt|A paper that proves you paid.|Keep the receipt in case it breaks.
sergeant|An army officer rank.|The sergeant shouted orders.
threshold|The entrance or starting point.|He paused at the threshold of the door.
cinnamon|A sweet brown spice.|She sprinkled cinnamon on the toast.`,
// ---------------------------------------------------------------- tier 5: hard
`bureaucracy|A system with lots of rules and paperwork.|The bureaucracy took months to approve the permit.
silhouette|A dark outline against a light background.|We saw the silhouette of a cat in the window.
entrepreneur|A person who starts a business.|The young entrepreneur opened a lemonade empire.
fluorescent|Very bright and glowing.|He wore a fluorescent orange vest.
questionnaire|A list of questions to answer.|Please fill out the questionnaire.
hierarchy|A ranking from top to bottom.|The king was at the top of the hierarchy.
liaison|A person who connects two groups.|She acted as the liaison between the teams.
lieutenant|A military officer rank.|The lieutenant led the patrol.
supersede|To take the place of.|The new rules supersede the old ones.
conscientious|Careful and hardworking.|She is a conscientious student.
connoisseur|An expert judge of something.|He is a connoisseur of fine cheese.
camouflage|Colouring that helps something blend in.|The lizard's camouflage hid it on the branch.
consensus|General agreement.|The group reached a consensus.
dilemma|A hard choice between two options.|Pizza or tacos, what a dilemma.
handkerchief|A small cloth for wiping your nose.|He waved a white handkerchief.
indispensable|Absolutely necessary.|A map is indispensable on this hike.
irresistible|Too tempting to resist.|The smell of fresh cookies was irresistible.
labyrinth|A complicated maze.|They got lost in the labyrinth.
maneuver/manoeuvre|A skilful movement.|The pilot made a daring maneuver.
mayonnaise|A creamy sauce made with eggs and oil.|Hold the mayonnaise on my sandwich.
medieval|From the Middle Ages.|We visited a medieval castle.
minuscule|Extremely small.|The ant carried a minuscule crumb.
miscellaneous|Of many different kinds.|The drawer was full of miscellaneous junk.
misspell|To spell wrongly.|Try not to misspell your own name.
occasionally|Now and then.|We occasionally eat out.
pharaoh|A king of ancient Egypt.|The pharaoh was buried in a pyramid.
playwright|A person who writes plays.|Shakespeare was a famous playwright.
rendezvous|A planned meeting.|They planned a rendezvous at midnight.
reminisce|To talk about happy memories.|Grandpa loves to reminisce about his youth.
renaissance|A rebirth or revival.|The town is enjoying a renaissance.
souvenir|Something kept to remember a trip.|I bought a souvenir at the museum.
stationery|Writing paper and envelopes.|She wrote on fancy stationery.
subtle|Delicate and hard to notice.|There was a subtle hint of lemon.
surveillance|Close watching of someone.|The bank is under surveillance.
symmetry|Matching parts on both sides.|A butterfly's wings have symmetry.
temperamental|Moody and unpredictable.|Our old car is temperamental in the cold.
xylophone|An instrument with wooden bars you strike.|She played a tune on the xylophone.
yacht|A large fancy boat.|They sailed the yacht around the bay.
zucchini|A long green summer squash.|We grilled zucchini for dinner.
bouquet|A bunch of flowers.|He gave her a bouquet of roses.
broccoli|A green vegetable like a little tree.|Eat your broccoli.
chauffeur|A person paid to drive a car.|The chauffeur opened the door.
colonel|A high-ranking army officer.|The colonel inspected the troops.
kaleidoscope|A tube of mirrors that makes colourful patterns.|The kaleidoscope made beautiful shapes.
hemorrhage|Heavy bleeding.|The doctors stopped the hemorrhage.
idiosyncrasy|An odd personal habit.|Humming while he eats is his idiosyncrasy.
psychology|The study of the mind.|She studied psychology in college.
rhinoceros|A large animal with a horn on its nose.|The rhinoceros charged across the plain.
parallel|Side by side and never meeting.|The two roads run parallel.
catastrophe|A terrible disaster.|The flood was a catastrophe.
precede|To come before.|Lightning will precede the thunder.
guillotine|A machine with a falling blade.|The guillotine is in the museum now.
silhouette|A dark outline against a light background.|The mountain's silhouette appeared at dawn.`,
// ---------------------------------------------------------------- tier 6: spelling-bee champion
`pneumonia|A serious infection of the lungs.|He was in hospital with pneumonia.
mnemonic|A trick to help you remember.|The mnemonic helped her remember the planets.
chrysanthemum|A flower with many thin petals.|She planted a yellow chrysanthemum.
onomatopoeia|A word that sounds like what it means.|Buzz is an example of onomatopoeia.
bourgeois|Concerned with wealth and middle-class respectability.|He mocked their bourgeois taste in furniture.
cappuccino|Coffee topped with frothy milk.|She ordered a cappuccino.
dachshund|A small dog with a long body and short legs.|The dachshund waddled down the hall.
eczema|A skin condition that causes itchy patches.|The cream soothed her eczema.
fuchsia|A bright purplish-pink colour.|She painted her room fuchsia.
isthmus|A narrow strip of land joining two larger areas.|Panama sits on an isthmus.
ophthalmologist|A doctor who treats eyes.|The ophthalmologist checked my vision.
paraphernalia|All the equipment for an activity.|His fishing paraphernalia filled the garage.
pharmaceutical|Relating to medicines.|She works for a pharmaceutical company.
psoriasis|A skin disease with red scaly patches.|Psoriasis can flare up in winter.
sesquipedalian|Using very long words.|The professor had a sesquipedalian style.
succinct|Brief and clear.|Give me a succinct answer.
syzygy|When three space bodies line up in a row.|An eclipse happens during a syzygy.
vicissitude|A change of fortune.|He survived every vicissitude of life.
zeitgeist|The spirit of a time.|The song captured the zeitgeist.
abscess|A painful swollen pocket of infection.|The dentist drained the abscess.
acquiesce|To agree without protest.|She chose to acquiesce to their demands.
archipelago|A group of islands.|They sailed through the archipelago.
asphyxiate|To choke from lack of air.|Smoke can asphyxiate you quickly.
charlatan|A person who pretends to have skills they don't.|The fortune teller was a charlatan.
chihuahua|A very small dog breed.|The chihuahua barked at the mailman.
dilettante|A person who dabbles in something without real commitment.|He was a dilettante who tried every hobby.
effervescent|Bubbly and lively.|Her effervescent laugh filled the room.
incandescent|Glowing with heat; extremely bright.|The incandescent bulb burned out.
lackadaisical|Lazy and careless.|His lackadaisical attitude annoyed the coach.
liquefy|To turn into a liquid.|The heat will liquefy the chocolate.
magnanimous|Generous and forgiving.|The winner was magnanimous in victory.
nonchalant|Calm and unbothered.|He gave a nonchalant shrug.
obsequious|Too eager to please.|The obsequious waiter kept bowing.
pterodactyl|A flying reptile from the age of dinosaurs.|A pterodactyl soared over the volcano.
quixotic|Idealistic in an unrealistic way.|His quixotic plan was to hug every tree.
sauerkraut|Pickled shredded cabbage.|He piled sauerkraut on his hot dog.
staphylococcus|A kind of bacteria that grows in clusters.|The lab tested for staphylococcus.
unequivocally|Leaving no doubt at all.|She unequivocally denied it.
vacillate|To keep changing your mind.|He tends to vacillate between choices.
xenophobia|Fear or dislike of foreigners.|The speech warned against xenophobia.
logorrhea|Excessive talkativeness.|His logorrhea made the meeting last hours.
bourgeoisie|The middle class.|The bourgeoisie gathered at the opera.
daiquiri|A frozen fruit drink.|The menu had a strawberry daiquiri mocktail.
chiaroscuro|Strong contrast of light and dark in art.|The painting used dramatic chiaroscuro.
feuilleton|A part of a newspaper for light fiction and reviews.|He wrote a weekly feuilleton.
gnocchi|Small Italian dumplings.|We had potato gnocchi for dinner.
bougainvillea|A climbing plant with bright papery flowers.|Bougainvillea covered the garden wall.
rhododendron|A shrub with large clusters of flowers.|The rhododendron bloomed in May.
cacophony|A harsh mix of loud sounds.|The band warmed up in a cacophony.
euphemism|A mild word used in place of a harsh one.|Passed away is a euphemism for died.`,
];

export const WORDS = EXTRA.map((extra, i) => RAW[i] ? RAW[i] + '\n' + extra : extra).map((block, i) => {
  const seen = new Set();
  return block.split('\n').filter(l => l.trim()).map(line => {
    const [w, def, sent] = line.split('|');
    const [word, ...alts] = w.split('/');
    return { word, alts, def, sent, tier: i + 1 };
  }).filter(e => { const k = e.word.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
});

export const TIER_NAMES = ['', 'Warm-Up', 'Everyday', 'Tricky', 'Hard', 'Expert', 'Champion', 'Monster Words'];
export const MAX_TIER = 7;
export const RANDOM = 0;   // "tier 0" = Random mode: every word from every level
export const SPEED = -1;   // Speed mode: endless short, easy words
// short words (3–6 letters) from the easy levels, plus the shortest everyday tricky ones
export const SHORT_WORDS = WORDS.flatMap((t, i) => t.filter(e => i < 2 ? e.word.length <= 6 : i === 2 && e.word.length <= 5 && /^[a-z]+$/.test(e.word)));

// long words get extra seconds on the clock (a 45-letter monster gets about 40 more)
export function timeFor(base, word) { return base ? Math.round(base + Math.max(0, word.length - 10) * 1.2) : 0; }

// correct if it matches the word or an accepted alternate, ignoring case and stray spaces
export function isCorrect(entry, typed) {
  const t = String(typed || '').trim().toLowerCase();
  return [entry.word, ...entry.alts].some(w => w.toLowerCase() === t);
}

// pick a word from a tier (or from everything in Random mode), avoiding words already used this game
export function pickWord(tier, used, rnd = Math.random) {
  if (tier === SPEED) {
    let pool = SHORT_WORDS.filter(e => !used.has(e.word));
    if (!pool.length) { for (const e of SHORT_WORDS) used.delete(e.word); pool = SHORT_WORDS; }   // endless: reshuffle
    const e = pool[Math.floor(rnd() * pool.length)];
    used.add(e.word);
    return e;
  }
  if (tier === RANDOM) {
    let pool = WORDS.flat().filter(e => !used.has(e.word));
    if (!pool.length) { used.clear(); pool = WORDS.flat(); }
    const e = pool[Math.floor(rnd() * pool.length)];
    used.add(e.word);
    return e;
  }
  const t = Math.max(1, Math.min(MAX_TIER, tier | 0));
  let pool = WORDS[t - 1].filter(e => !used.has(e.word));
  if (!pool.length) { for (const e of WORDS[t - 1]) used.delete(e.word); pool = WORDS[t - 1]; }
  const e = pool[Math.floor(rnd() * pool.length)];
  used.add(e.word);
  return e;
}

// standard typing speed: 5 characters = 1 word. The clock starts at the first letter and stops at Enter, so the
// time covers exactly `letters` keystroke intervals. No cap: fast typists burst well past 300 on short words.
export function wpmFor(letters, ms) {
  if (!(ms > 0) || letters < 1) return 0;
  return Math.round((letters / 5) / (ms / 60000));
}

// how a CPU speller gets a word wrong: the classic mistakes real people make
export function misspell(word, rnd = Math.random) {
  const w = word.toLowerCase();
  const tries = [
    () => w.replace(/ie/, 'ei'), () => w.replace(/ei/, 'ie'),
    () => w.replace(/(.)\1/, '$1'),                                  // drop a double letter
    () => { const i = 1 + Math.floor(rnd() * (w.length - 2)); return /[bcdfglmnprst]/.test(w[i]) ? w.slice(0, i) + w[i] + w.slice(i) : ''; }, // double a letter
    () => w.replace(/ph/, 'f'), () => w.replace(/c/, 'k'), () => w.replace(/y/, 'i'), () => w.replace(/ou/, 'o'),
    () => w.replace(/ance$/, 'ence'), () => w.replace(/ence$/, 'ance'), () => w.replace(/able$/, 'ible'),
    () => { const i = 1 + Math.floor(rnd() * (w.length - 2)); return w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2); }, // swap two letters
    () => { const i = 1 + Math.floor(rnd() * (w.length - 1)); return w.slice(0, i) + w.slice(i + 1); },                  // drop a letter
    () => w.replace(/[aeiou](?=[^aeiou]*$)/, v => 'aeiou'[('aeiou'.indexOf(v) + 1 + Math.floor(rnd() * 4)) % 5]),         // wrong vowel
  ];
  for (let n = 0; n < 30; n++) { const s = tries[Math.floor(rnd() * tries.length)](); if (s && s !== w && s.length > 1) return s; }
  return w.slice(0, -1);
}
