// Achievements: saved between sessions in local storage (unless ?nosave=1).
export const ACH = [
  { id: 'first_bite', ic: '🦐', name: 'First Bite', desc: 'Eat your first creek bug.' },
  { id: 'yabby5', ic: '🦞', name: 'Yabby Hunter', desc: 'Eat 5 yabbies in one life.' },
  { id: 'larva20', ic: '🐛', name: 'Larva Lover', desc: 'Eat 20 insect larvae and nymphs in one life.' },
  { id: 'worm5', ic: '🪱', name: 'Worm Slurper', desc: 'Eat 5 earthworms in one life.' },
  { id: 'shrimp10', ic: '🍤', name: 'Shrimp Cocktail', desc: 'Eat 10 freshwater shrimp in one life.' },
  { id: 'gourmet', ic: '🍽️', name: 'Gourmet', desc: 'Eat all six kinds of platypus food in one life.' },
  { id: 'eat50', ic: '🏆', name: 'Bottomless Bill', desc: 'Eat 50 things in one life.' },
  { id: 'full', ic: '😋', name: 'Full Belly', desc: 'Fill the hunger bar back to 12 after it dropped below 9.' },
  { id: 'comeback', ic: '💪', name: 'Close Call', desc: 'Get from below 2 hunger back up to 8.' },
  { id: 'survive5', ic: '⏱️', name: 'Survivor', desc: 'Survive 5 minutes.' },
  { id: 'survive15', ic: '🌙', name: 'Creek Legend', desc: 'Survive 15 minutes.' },
  { id: 'untouched', ic: '🛡️', name: 'Untouchable', desc: 'Survive 5 minutes without losing any health.' },
  { id: 'sense10', ic: '⚡', name: 'Sixth Sense', desc: 'Use your electric sense 10 times.' },
  { id: 'deep', ic: '🕳️', name: 'Deep Diver', desc: 'Touch the bottom of the deepest hole (over 4 m).' },
  { id: 'gravel', ic: '🪨', name: 'Gravel Gourmet', desc: 'Scoop up gravel — real platypuses use it to grind food.' },
  { id: 'social', ic: '👋', name: 'Social Swimmer', desc: 'Swim close to 6 different wild platypuses.' },
  { id: 'surface20', ic: '🫧', name: 'Coming Up for Air', desc: 'Surface 20 times in one life.' },
  { id: 'banished', ic: '👑', name: 'Banished!', desc: 'Face the judgement of the Platypus King.' },
  { id: 'disgrace', ic: '🦈', name: 'Royal Disgrace', desc: 'Be banished for 5 different animals (over all lives).' },
  { id: 'drowned', ic: '💧', name: 'Should Have Eaten', desc: 'Run your hunger bar all the way down.' },
];

const KEY = 'platypusinwater.v1';
export class Achievements {
  constructor(nosave, onUnlock) {
    this.nosave = nosave; this.onUnlock = onUnlock;
    this.data = { got: {}, wrong: {}, best: 0, lives: 0 };
    if (!nosave) { try { Object.assign(this.data, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { } }
  }
  save() { if (!this.nosave) try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { } }
  has(id) { return !!this.data.got[id]; }
  unlock(id) {
    if (this.has(id)) return false;
    const a = ACH.find(x => x.id === id); if (!a) return false;
    this.data.got[id] = Date.now(); this.save(); this.onUnlock && this.onUnlock(a);
    return true;
  }
  count() { return Object.keys(this.data.got).filter(k => ACH.some(a => a.id === k)).length; }
}
