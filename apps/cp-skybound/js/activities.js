// Logbook (persisted in localStorage), mission board and aerobatics detector (port of Activities.swift).
import { RNG, capitalized, fmtInt } from './util.js';

const KEY = 'skybound.logbook';

export class Logbook {
  static savingDisabled = false;
  constructor() {
    Object.assign(this, {
      flightSeconds: 0, distanceNM: 0, landings: 0, landingsAt: {}, crashes: 0, bestLandingFPM: null,
      maxSpeedKts: 0, maxAltFt: 0, cash: 0, missionsDone: 0, landmarks: [], rolls: 0, loops: 0, lowPasses: 0,
      longestInverted: 0, spaceFlights: 0, destroyed: 0, nukes: 0, maxAltKm: 0,
    });
  }
  static load() {
    const l = new Logbook();
    if (Logbook.savingDisabled) return l;
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (d && typeof d === 'object') for (const k of Object.keys(l)) if (d[k] !== undefined) l[k] = d[k];
    } catch (e) { /* corrupt → fresh logbook */ }
    return l;
  }
  save() {
    if (Logbook.savingDisabled) return;
    try { localStorage.setItem(KEY, JSON.stringify(this)); } catch (e) { /* storage full / private mode */ }
  }
  get rank() {
    const m = this.missionsDone;
    if (m < 3) return 'Student Pilot';
    if (m < 8) return 'Private Pilot';
    if (m < 15) return 'Commercial Pilot';
    if (m < 30) return 'Island Captain';
    return 'Legend of the Isles';
  }
  lines(total) {
    const h = Math.floor(this.flightSeconds / 3600), m = Math.floor((this.flightSeconds % 3600) / 60);
    const l = [
      `Rank                ${this.rank}`,
      `Cash                $${fmtInt(this.cash)}`,
      `Missions flown      ${this.missionsDone}`,
      `Flight time         ${h}h ${m}m`,
      `Distance            ${this.distanceNM.toFixed(1)} nm`,
      `Landings            ${this.landings}   (crashes ${this.crashes})`,
      'Softest landing     ' + (this.bestLandingFPM === null ? '—' : `${this.bestLandingFPM.toFixed(0)} ft/min`),
      `Top speed           ${this.maxSpeedKts.toFixed(0)} kt`,
      `Highest altitude    ${this.maxAltFt.toFixed(0)} ft`,
      `Aerobatics          ${this.rolls} rolls · ${this.loops} loops · ${this.lowPasses} low passes`,
      `Longest inverted    ${this.longestInverted.toFixed(1)} s`,
      `Things destroyed    ${this.destroyed}   (nukes dropped ${this.nukes})`,
      `Trips to space      ${this.spaceFlights}` + (this.maxAltKm >= 100 ? `   (peak ${this.maxAltKm.toFixed(0)} km)` : ''),
      '',
      `LANDMARKS  ${this.landmarks.length} / ${total.length}`,
    ];
    for (const n of total) { const has = this.landmarks.includes(n); l.push((has ? '  ✓ ' : '  · ') + (has ? n : '???')); }
    const keys = Object.keys(this.landingsAt).sort();
    if (keys.length) { l.push(''); l.push('AIRPORTS VISITED  ' + keys.map((k) => `${k} ×${this.landingsAt[k]}`).join('  ')); }
    return l;
  }
}

/** kind: {type:'cargo', from, to, kg, what} | {type:'passengers', from, to, pax} | {type:'precision', at} | {type:'tour', sites} | {type:'medevac', to, from:[x,z]} */
export class MissionBoard {
  constructor() { this.offers = []; this.active = null; this.rng = new RNG(Math.floor(Date.now() / 1000)); }

  generate(airports, landmarks, near) {
    const rng = this.rng;
    this.offers = [];
    const n = airports.length;
    const here = near ?? rng.int(n);
    const other = (a) => (a + 1 + rng.int(n - 1)) % n;
    const dist = (a, b) => Math.hypot(airports[a].cx - airports[b].cx, airports[a].cz - airports[b].cz);
    const goods = ['machine parts', 'fresh fish', 'mail sacks', 'medical supplies', 'a wedding cake', 'coffee beans', 'solar panels', 'a crate of pineapples'];
    const mk = (kind, pay, title) => ({ kind, pay, title, loaded: false, visited: new Set(), comfort: 100, started: 0, timeLimit: null });
    const to1 = other(here);
    const kg = 80 + rng.int(9) * 25;
    this.offers.push(mk({ type: 'cargo', from: here, to: to1, kg, what: goods[rng.int(goods.length)] }, Math.floor(Math.floor((dist(here, to1) / 1000) * 220 + kg * 2) / 10) * 10, 'CARGO'));
    const from2 = rng.chance(0.5) ? here : other(here);
    const to2 = other(from2);
    const pax = 1 + rng.int(3);
    this.offers.push(mk({ type: 'passengers', from: from2, to: to2, pax }, Math.floor(Math.floor((dist(from2, to2) / 1000) * 180 * pax) / 10) * 10 + 200, 'PASSENGERS'));
    this.offers.push(mk({ type: 'precision', at: other(here) }, 0, 'PRECISION LANDING'));
    const sites = [];
    while (sites.length < Math.min(3, landmarks.length)) { const s = rng.int(landmarks.length); if (!sites.includes(s)) sites.push(s); }
    this.offers.push(mk({ type: 'tour', sites }, 1200 + rng.int(6) * 100, 'SCENIC TOUR'));
    if (rng.chance(0.6)) {
      const a = rng.range(0, 6.28), r = rng.range(900, 2600);
      const m = mk({ type: 'medevac', to: rng.int(n), from: [Math.sin(a) * r, -Math.cos(a) * r] }, 2600, 'MEDEVAC');
      m.timeLimit = 420;
      this.offers.push(m);
    }
  }

  describe(m, airports, landmarks) {
    const k = m.kind;
    switch (k.type) {
      case 'cargo': return `${k.kg} kg of ${k.what}: ${airports[k.from].code} → ${airports[k.to].code}  ·  $${fmtInt(m.pay)}`;
      case 'passengers': return `${k.pax} passenger${k.pax > 1 ? 's' : ''}: ${airports[k.from].code} → ${airports[k.to].code}  ·  $${fmtInt(m.pay)} (keep it smooth)`;
      case 'precision': return `Grease a landing at ${capitalized(airports[k.at].name)} — scored on sink rate, centreline and touchdown point`;
      case 'tour': return 'Show tourists ' + k.sites.map((s) => landmarks[s].name).join(', ') + `, then land  ·  $${fmtInt(m.pay)}`;
      case 'medevac': return `Fly over the accident site, then rush to ${airports[k.to].code} in 7 minutes  ·  $${fmtInt(m.pay)}`;
    }
    return '';
  }
}

export class Aerobatics {
  constructor() { this.rollAcc = 0; this.pitchAcc = 0; this.rollQuiet = 0; this.pitchQuiet = 0; this.inverted = 0; this.lastLowPass = -100; this.invertedAnnounced = false; }
  /** Returns tricks: {type:'roll'|'loop'|'lowPass'} or {type:'inverted', secs} */
  update(dt, fm, nearRunway, time) {
    const out = [];
    if (fm.onGround || fm.crashed || !(fm.airspeed > 25)) {
      this.rollAcc = 0; this.pitchAcc = 0; this.inverted = 0; this.invertedAnnounced = false;
      return out;
    }
    this.rollAcc += fm.omega[2] * dt;
    this.pitchAcc += fm.omega[0] * dt;
    this.rollQuiet = Math.abs(fm.omega[2]) < 0.25 ? this.rollQuiet + dt : 0;
    this.pitchQuiet = Math.abs(fm.omega[0]) < 0.12 ? this.pitchQuiet + dt : 0;
    if (this.rollQuiet > 1.5) this.rollAcc = 0;
    if (this.pitchQuiet > 2) this.pitchAcc = 0;
    if (Math.abs(this.rollAcc) >= 2 * Math.PI) { out.push({ type: 'roll' }); this.rollAcc = 0; }
    if (Math.abs(this.pitchAcc) >= 2 * Math.PI) { out.push({ type: 'loop' }); this.pitchAcc = 0; }
    if (Math.abs(fm.euler.roll) > 2.6) {
      this.inverted += dt;
      if (this.inverted > 5 && !this.invertedAnnounced) { this.invertedAnnounced = true; out.push({ type: 'inverted', secs: this.inverted }); }
    } else {
      if (this.inverted > 5) out.push({ type: 'inverted', secs: this.inverted });
      this.inverted = 0; this.invertedAnnounced = false;
    }
    if (nearRunway && fm.agl * 3.281 < 60 && fm.airspeed * 1.944 > 120 && time - this.lastLowPass > 20) {
      this.lastLowPass = time;
      out.push({ type: 'lowPass' });
    }
    return out;
  }
}
