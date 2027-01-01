// One Life — the rules of a life: stages, real mortality, needs, school and careers, names, birthdays.
export const STAGES = [
  { id: 'baby', name: 'Baby', from: 0, to: 1, mood: 'baby' },
  { id: 'toddler', name: 'Toddler', from: 1, to: 5, mood: 'toddler' },
  { id: 'kid', name: 'Kid', from: 5, to: 9, mood: 'kid', sub: '5–8 years' },
  { id: 'tween', name: 'Big Kid', from: 9, to: 13, mood: 'kid', sub: '9–12 years' },
  { id: 'teen', name: 'Teenager', from: 13, to: 18, mood: 'teen' },
  { id: 'young', name: 'Young Adult', from: 18, to: 31, mood: 'young' },
  { id: 'adult', name: 'Adult', from: 31, to: 60, mood: 'adult' },
  { id: 'senior', name: 'Senior', from: 60, to: 108, mood: 'senior' },
];
export const stageAt = age => STAGES.find(s => age >= s.from && age < s.to) || STAGES[STAGES.length - 1];

// annual probability of dying at a given age (approximate modern life table, both sexes)
const QX = [[0, 0.0056], [1, 0.0004], [4, 0.00018], [10, 0.0001], [15, 0.0004], [20, 0.0010], [25, 0.0013], [35, 0.0020], [45, 0.0035], [55, 0.0080], [65, 0.016], [75, 0.038], [85, 0.10], [95, 0.27], [100, 0.38], [105, 0.5], [107, 1]];
export function qx(age) {
  if (age >= 107) return 1;
  for (let i = 1; i < QX.length; i++) if (age <= QX[i][0]) {
    const [a0, q0] = QX[i - 1], [a1, q1] = QX[i], t = (age - a0) / (a1 - a0);
    return Math.exp(Math.log(q0) + (Math.log(q1) - Math.log(q0)) * t);
  }
  return 1;
}
export function causeOfDeath(age, health) {
  const r = Math.random();
  if (age < 1) return pick(['Sudden infant death syndrome', 'A congenital heart defect', 'A severe infection']);
  if (age < 15) return pick(['A sudden illness', 'Leukemia', 'A severe asthma attack', 'Meningitis']);
  if (age < 35) return pick(['An undiagnosed heart condition', 'A sudden aneurysm', 'A severe infection', 'An accident at home']);
  if (age < 60) return health < 40 ? 'Complications of poor health' : pick(['A heart attack', 'Cancer', 'A stroke', 'An aneurysm']);
  if (age < 85) return pick(['A heart attack', 'Cancer', 'A stroke', 'Pneumonia', 'Heart failure']);
  return r < 0.5 ? 'Old age — died peacefully in their sleep' : pick(['Heart failure', 'Pneumonia', 'A stroke', 'Old age']);
}
const pick = a => a[(Math.random() * a.length) | 0];

// how a body moves at each age (m/s), how high it can jump (m), how far it can step up (m)
const SPEED = [[0, 0.35, 0.5], [0.5, 0.42, 0.6], [1, 0.5, 0.85], [1.5, 0.55, 1.0], [2, 0.6, 1.1], [3, 0.8, 1.8], [5, 1.0, 2.8], [8, 1.15, 4.0], [12, 1.25, 4.8], [16, 1.35, 5.8], [25, 1.4, 6.2], [40, 1.35, 5.2], [55, 1.3, 4.2], [65, 1.2, 3.0], [75, 1.0, 2.0], [85, 0.8, 1.25], [95, 0.6, 0.85], [107, 0.45, 0.55]];
const JUMP = [[0, 0], [1.5, 0], [2.2, 0.04], [3, 0.1], [5, 0.22], [8, 0.3], [12, 0.38], [16, 0.48], [25, 0.5], [40, 0.42], [55, 0.32], [65, 0.22], [75, 0.12], [85, 0.06], [95, 0.03], [107, 0.02]];
const tab = (t, a, k = 1) => { if (a <= t[0][0]) return t[0][k]; for (let i = 1; i < t.length; i++) if (a <= t[i][0]) { const p = t[i - 1], q = t[i], u = (a - p[0]) / (q[0] - p[0]); return p[k] + (q[k] - p[k]) * u; } return t[t.length - 1][k]; };
export const walkSpeed = age => tab(SPEED, age, 1);
export const runSpeed = age => tab(SPEED, age, 2);
export const jumpHeight = age => tab(JUMP, age, 1);

export const BOY = ['Liam', 'Noah', 'Oliver', 'James', 'Elijah', 'Lucas', 'Henry', 'Theo', 'Leo', 'Ethan', 'Mason', 'Caleb', 'Owen', 'Daniel', 'Samuel', 'Ezra', 'Miles', 'Jack', 'Leon', 'Adrian', 'Mateo', 'Hugo', 'Isaac', 'Felix'];
export const GIRL = ['Olivia', 'Emma', 'Ava', 'Sophia', 'Mia', 'Isabella', 'Amelia', 'Charlotte', 'Luna', 'Harper', 'Ella', 'Grace', 'Chloe', 'Nora', 'Lily', 'Zoe', 'Hazel', 'Ruby', 'Iris', 'Maya', 'Clara', 'Elena', 'Stella', 'Alice'];
export const LAST = ['Carter', 'Bennett', 'Hayes', 'Morgan', 'Reed', 'Brooks', 'Coleman', 'Foster', 'Sullivan', 'Ward', 'Parker', 'Hughes', 'Price', 'Ellis', 'Walsh', 'Kim', 'Nguyen', 'Rivera', 'Patel', 'Lopez', 'Novak', 'Lindqvist', 'Okafor', 'Duarte'];
export const randomName = girl => pick(girl ? GIRL : BOY);

export const JOBS = [
  { title: 'Intern', pay: 60 }, { title: 'Assistant', pay: 95 }, { title: 'Associate', pay: 140 }, { title: 'Senior Associate', pay: 190 },
  { title: 'Manager', pay: 260 }, { title: 'Senior Manager', pay: 330 }, { title: 'Director', pay: 430 }, { title: 'Vice President', pay: 560 },
];
export const ordinal = n => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
export function ageText(age) {
  if (age < 2) { const m = Math.floor(age * 12); return m < 1 ? 'Newborn' : m === 1 ? '1 month' : m + ' months'; }
  return Math.floor(age) + ' years';
}
// first-time milestones by age (message, voice)
export const MILESTONES = [
  { age: 0.25, text: 'You smiled for the first time.' },
  { age: 0.5, text: 'You can sit up on your own now.' },
  { age: 0.65, text: 'You started crawling.' },
  { age: 0.95, text: 'First steps! You pulled yourself up and walked.' },
  { age: 1.1, text: 'Your first word: “Mama!”' },
  { age: 2.0, text: 'You can run now — and say two-word sentences.' },
  { age: 3.0, text: 'You can jump with both feet!' },
  { age: 5.0, text: 'First day of kindergarten. School is across the street, to the west. Go between 7 AM and 3 PM.' },
  { age: 6.5, text: 'You lost your first baby tooth.' },
  { age: 8.0, text: 'You learned to ride a bike.' },
  { age: 13.0, text: 'You’re a teenager now. Your voice is starting to change.' },
  { age: 16.0, text: 'You passed your driving test!' },
  { age: 18.0, text: 'You graduated from high school! You can work at Harbor & Co. (east, across the street) or keep studying at school.' },
  { age: 21.0, text: 'You’re 21. A whole life is ahead.' },
  { age: 30.0, text: 'Thirty. You noticed your first gray hair.' },
  { age: 40.0, text: 'Forty. You need reading glasses now.' },
  { age: 50.0, text: 'Fifty years old. Half a century.' },
  { age: 65.0, text: 'You retired! Your pension pays you every day now.' },
  { age: 80.0, text: 'Eighty. Every day is a gift.' },
  { age: 100.0, text: 'You turned 100! A centenarian. A letter of congratulations arrived.' },
];
