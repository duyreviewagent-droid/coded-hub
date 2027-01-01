// What-simulator — the locals. They go about their day until they notice you. Then they stare, phone
// somebody about you, run, or (after a slap) fly, lie on the floor for a bit, get up and complain.
import * as THREE from 'three';
import { Person, npcBody } from './person.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const wrapPi = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const pick = a => a[Math.floor(Math.random() * a.length)];

export const LINES = {
  stare: ['...what.', 'Sir?', 'WHAT.', 'Is he okay?', 'Why is his neck like that', 'Nope.', 'Kevin. Kevin, look.', "I'm not looking. I'm not looking.", 'What is happening', 'Is that legal?', 'Are you... alright?', 'Mate.', 'Excuse me??', 'Oh no.', 'What am I looking at', 'His HEAD.', 'Not today.', 'Is this a prank?', "That's not normal.", 'Huh?', 'Put your face back.'],
  phone: ["Yes, hello? There's a man.", "Mum? No, I'm fine. I think.", "Police? It's about a neck.", "You won't believe this.", "I'm filming this.", 'Hello? Animal control?', "Can you come get me?", "There's a guy. With a... yeah."],
  hurt: ['OW!', 'WHAT?!', 'Rude!', 'My dignity!', 'I have a family!', 'Unbelievable.', 'Why would you DO that', "I'm fine. I'm FINE.", "That's it, I'm leaving.", 'Ow?? Ow!!', 'Did that just happen', 'I felt that in my soul.', 'My back!', 'Not cool.'],
  fly: ['AAAAAA', 'WHAAAAT', 'NOOOOO', 'AAAAAAH', 'WHYYYY'],
  honk: ['AH!', 'Jeez!', 'My ears!', 'WHY', 'Was that you?!', 'GOOSE?!'],
  dance: ['...nice moves?', 'Is he dancing?', 'Somebody stop him', 'Honestly? Not bad.', 'Why is he dancing', 'This is my life now.'],
  bump: ['Watch it!', 'Hey!', 'Oi!', 'Excuse YOU.'],
};
const ROLE_LINES = {
  dave: ['GET OFF MY LAWN', 'My burgers!', "I'm calling the HOA!"],
  cashier: ["I'm calling the manager.", 'Unexpected item in bagging area.', 'I get paid minimum wage for this.'],
  manager: ['I AM the manager!', "You're banned. Probably.", 'Clean-up on... me.'],
  boss: ["You're fired! ...Who are you?", 'This is going in your review.', 'My synergy!'],
  lifeguard: ['No running! No... whatever that was!', 'I only trained for drowning!', 'Whistle! WHISTLE!'],
  astronaut: ['Houston, we have a problem.', 'How is he BREATHING?!', 'That was one small slap for man.'],
};

const tmpQ = new THREE.Quaternion(), tq = new THREE.Quaternion(), YQ = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), C = new THREE.Vector3();
// put a person's pivot at feet `pos`, facing `yaw`, tumbled by `tumble` round their middle
export function placePivot(P, pos, yaw, tumble, mid = 0.95) {
  YQ.setFromAxisAngle(UP, yaw);
  tq.copy(tumble).multiply(YQ);
  P.pivot.quaternion.copy(tq);
  C.set(0, mid, 0).applyQuaternion(tq);
  P.pivot.position.set(pos.x, pos.y + mid - C.y, pos.z);
  P.pivot.position.x -= C.x; P.pivot.position.z -= C.z;
}

export class NPC {
  constructor(base, scene, spec, W) {
    this.spec = spec; this.W = W; this.name = spec.name; this.tag = spec.tag || spec.helmet && 'astronaut' || '';
    this.P = new Person(base, scene, { body: spec.body || npcBody(), outfit: spec.outfit, hat: spec.hat, name: spec.name });
    if (spec.helmet) {   // a fishbowl helmet that sits on the head bone (so it scales with a big head)
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.19, 32, 20), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.02, transmission: 0.95, thickness: 0.01, transparent: true, opacity: 0.35, clearcoat: 1 }));
      h.position.set(0, 0.1, 0.02); this.P.B.Head.add(h);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 8, 24), new THREE.MeshStandardMaterial({ color: 0xcfcfcf, metalness: 0.8, roughness: 0.3 })); ring.rotation.x = Math.PI / 2; ring.position.set(0, -0.05, 0.01); this.P.B.Head.add(ring);
    }
    const y = spec.y ?? W.ground(spec.x, 50, spec.z, 0.2, 60).y;
    this.pos = new THREE.Vector3(spec.x, y, spec.z); this.home = this.pos.clone();
    this.vel = new THREE.Vector3(); this.yaw = spec.yaw ?? Math.random() * 6; this.homeYaw = this.yaw;
    this.grounded = true; this.tumble = new THREE.Quaternion(); this.spin = new THREE.Vector3();
    this.role = spec.role; this.state = 'idle'; this.t = Math.random() * 3; this.target = null;
    this.notice = 0; this.cool = Math.random() * 3; this.say = null; this.sayT = 0; this.flyFromY = 0; this.swimming = false;
    this.downT = 0; this.angry = 0;
    if (this.role === 'sunbathe') { this.P.play('down', true); this.P.actT = 99; this.state = 'sunbathe'; this.yaw = Math.random() * 6; }
    else if (spec.idle && this.role === 'stand') this.P.play(spec.idle);
    if (this.role === 'swim') this.state = 'swim';
    placePivot(this.P, this.pos, this.yaw, this.tumble);
  }
  talk(text, t = 2.6) { this.say = text; this.sayT = t; }
  line(kind) { const r = ROLE_LINES[this.tag]; return (r && Math.random() < 0.45 && kind !== 'fly' && kind !== 'stare') ? pick(r) : pick(LINES[kind]); }
  // thwacked: off they go
  hit(vx, vy, vz, spinK = 1) {
    this.vel.set(vx, vy, vz); this.grounded = false; this.state = 'fly'; this.t = 0; this.flyFromY = this.pos.y;
    this.spin.set((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 2).normalize().multiplyScalar(6 + Math.random() * 6 * spinK);
    this.P.stop(); this.P.shout(1.2); this.P.fall(); this.P.J.t = 0.5;
    this.talk(this.line('fly'), 1.4);
    if (this.role === 'sunbathe') this.role = 'wander';
    this.angry = 1;
  }
  get down() { return this.state === 'fly' || this.state === 'down' || this.state === 'getup'; }
  get staring() { return this.state === 'stare' || this.state === 'phone'; }
  update(dt, X) {
    const P = this.P, W = this.W, g = W.g, me = X.player;
    this.t += dt; this.cool -= dt; this.sayT -= dt; if (this.sayT <= 0) this.say = null;
    const toMe = new THREE.Vector3().subVectors(me.pos, this.pos); toMe.y = 0;
    const dMe = toMe.length(), yawToMe = Math.atan2(toMe.x, toMe.z);
    let want = null, speed = 0, look = 0, face = null;
    const water = W.waterAt(this.pos.x, this.pos.z), depth = water - W.terrain(this.pos.x, this.pos.z);
    const canSwim = depth > 1.25;
    // ---- notice the weird man ----
    const calm = ['idle', 'walk', 'stand', 'swim'].includes(this.state) && this.role !== 'sunbathe';
    if (calm && this.cool <= 0 && dMe < 5 + X.weird * 2.5 + (me.dancing ? 4 : 0)) {
      this.notice += dt * (0.25 + X.weird * 0.6) * (dMe < 3 ? 2 : 1);
      if (this.notice > 1) {
        this.notice = 0; this.cool = 6 + Math.random() * 6;
        if (this.spec.phone && Math.random() < 0.5) { this.state = 'phone'; this.t = 0; P.play('phone'); this.talk(this.line('phone'), 3.5); }
        else { this.state = 'stare'; this.t = 0; this.talk(me.dancing ? this.line('dance') : this.line('stare')); X.emit && X.emit('stare', this); }
      }
    } else this.notice = Math.max(0, this.notice - dt * 0.2);
    // ---- what to do ----
    switch (this.state) {
      case 'idle':
        if (this.role === 'wander' && this.t > 1.5 + Math.random() * 3) { this.pickTarget(); this.state = 'walk'; this.t = 0; }
        if (this.role === 'stand') {
          const dh = Math.hypot(this.home.x - this.pos.x, this.home.z - this.pos.z);
          if (dh > 0.4) { this.target = this.home.clone(); this.state = 'walk'; this.t = 0; }
          else { face = this.homeYaw; if (this.spec.idle && !P.act) P.play(this.spec.idle); }
        }
        break;
      case 'walk': {
        if (!this.target) { this.state = 'idle'; break; }
        const d = new THREE.Vector3().subVectors(this.target, this.pos); d.y = 0;
        if (d.length() < 0.5 || this.t > 25) { this.state = 'idle'; this.t = 0; this.target = null; break; }
        want = Math.atan2(d.x, d.z); speed = this.angry > 0.5 ? P.vr * 0.8 : P.vw * 0.9;
        break;
      }
      case 'stare': {
        face = yawToMe; look = 0;
        // keep staring for as long as you keep being this weird nearby
        const still = X.weird > 1.6 && dMe < 9 + X.weird;
        if ((this.t > 3.5 && !still) || this.t > 12) { this.state = 'idle'; this.t = 0; if (this.role === 'stand' && this.spec.idle) P.play(this.spec.idle); }
        if (still && this.sayT < -3 && Math.random() < 0.01) this.talk(me.dancing ? this.line('dance') : this.line('stare'));
        break;
      }
      case 'phone':
        face = yawToMe;
        if (this.t > 5) { P.stop('phone'); this.state = 'idle'; this.t = 0; }
        break;
      case 'flee': {
        const away = Math.atan2(-toMe.x, -toMe.z);
        want = away + Math.sin(this.t * 1.7) * 0.4; speed = P.vr;
        if (this.t > 3 || dMe > 14) { this.state = 'idle'; this.t = 0; }
        break;
      }
      case 'fly': break;
      case 'down':
        if (this.t > this.downT) { this.state = 'getup'; this.t = 0; P.play('getup'); }
        break;
      case 'getup':
        if (P.getupDone || this.t > 3.5) {
          P.stop('getup'); this.t = 0;
          this.talk(this.line('hurt'), 2.6);
          this.state = Math.random() < 0.5 ? 'flee' : 'stare'; this.cool = 4;
          if (this.role === 'stand') this.cool = 2;
        }
        break;
      case 'swim': {
        // the swimmer does lengths; anyone else who landed in the sea swims back to the beach
        if (this.role === 'swim') { const a = this.t * 0.18; this.target = new THREE.Vector3(this.home.x + Math.sin(a) * 6, 0, this.home.z + Math.cos(a) * 3); }
        else this.target = new THREE.Vector3(this.pos.x * 0.9, 0, -1);
        const d = new THREE.Vector3().subVectors(this.target, this.pos); d.y = 0;
        want = Math.atan2(d.x, d.z); speed = 1.1;
        if (!canSwim && this.role !== 'swim') { this.state = 'idle'; this.t = 0; }
        break;
      }
      case 'sunbathe': break;
    }
    // honked at
    if (X.honk && dMe < 7 && calm) { this.state = 'stare'; this.t = 0; this.talk(this.line('honk'), 1.8); P.play('shake'); this.cool = 3; }
    // ---- move ----
    if (this.state === 'fly') {
      this.vel.y -= g * dt;
      this.pos.addScaledVector(this.vel, dt);
      const w = this.spin.length();
      if (w > 0.01) { tmpQ.setFromAxisAngle(C.copy(this.spin).divideScalar(w), w * dt); this.tumble.premultiply(tmpQ); }
      this.spin.multiplyScalar(1 - 0.3 * dt);
      const n = W.push(this.pos, 0.3, 1.2, 0.2); if (n) { const vn = this.vel.x * n.x + this.vel.z * n.z; if (vn < 0) { this.vel.x -= 1.5 * vn * n.x; this.vel.z -= 1.5 * vn * n.z; X.emit && X.emit('npcWall', this, -vn); } }
      const gr = W.ground(this.pos.x, this.pos.y, this.pos.z, 0.25, 0.6);
      if (this.pos.y <= water - 0.8 && depth > 1.2) {   // splash down in the sea
        this.pos.y = water - 1.2; this.vel.set(0, 0, 0); this.state = 'swim'; this.t = 0; this.tumble.identity(); X.emit && X.emit('npcSplash', this); this.talk(this.line('hurt'));
      } else if (this.pos.y <= gr.y) {
        const impact = -this.vel.y;
        this.pos.y = gr.y;
        if (gr.box && gr.box.bounce && impact > 2) { this.vel.y = gr.box.bounce * 0.8; X.emit && X.emit('npcBoing', this); }
        else if (impact > 7 && this.t < 3) { this.vel.y = impact * 0.25; this.vel.x *= 0.6; this.vel.z *= 0.6; X.emit && X.emit('npcLand', this, impact); }
        else {
          this.vel.set(0, 0, 0); this.state = 'down'; this.t = 0; this.downT = 1.8 + Math.random() * 1.8;
          // stand the body back upright (keeping the way it was heading) and fall the rest of the way
          const f = new THREE.Vector3(0, 0, 1).applyQuaternion(this.tumble); this.yaw = Math.atan2(f.x, f.z) + Math.PI;
          this.tumble.identity(); P.play('down', 'late');
          X.emit && X.emit('npcLand', this, impact);
        }
      }
      this.grounded = false;
    } else {
      if (this.state === 'down' || this.state === 'getup' || this.state === 'sunbathe') { speed = 0; want = null; }
      // turn
      const goal = want ?? face;
      if (goal !== null && goal !== undefined) this.yaw = wrapPi(this.yaw + clamp(wrapPi(goal - this.yaw) * 6, -5, 5) * dt);
      const vx = want !== null ? Math.sin(this.yaw) * speed : 0, vz = want !== null ? Math.cos(this.yaw) * speed : 0;
      const acc = this.state === 'down' ? 6 : 10;
      this.vel.x = damp(this.vel.x, vx, acc, dt); this.vel.z = damp(this.vel.z, vz, acc, dt);
      this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
      const n = W.push(this.pos, 0.3, this.P.height, 0.4);
      if (n && this.state === 'walk') { this.target = null; this.state = 'idle'; this.t = 0; }
      if (this.state === 'swim' || canSwim) {
        this.swimming = true; if (this.state !== 'swim' && !this.down) { this.state = 'swim'; P.stop(); }
        this.pos.y = damp(this.pos.y, water - 1.2, 6, dt); this.vel.y = 0;
      } else {
        this.swimming = false;
        const gr = W.ground(this.pos.x, this.pos.y, this.pos.z, 0.2, 0.45);
        if (gr.y >= this.pos.y - 0.4) { this.pos.y = gr.y; this.vel.y = 0; this.grounded = true; }
        else { this.vel.y -= g * dt; this.pos.y = Math.max(gr.y, this.pos.y + this.vel.y * dt); this.grounded = this.pos.y <= gr.y + 0.001; }
      }
    }
    this.angry = Math.max(0, this.angry - dt * 0.05);
    // ---- animate ----
    placePivot(P, this.pos, this.yaw, this.tumble);
    const hs = Math.hypot(this.vel.x, this.vel.z);
    const lookAt = (this.staring || dMe < 4) && !this.down ? clamp(wrapPi(yawToMe - this.yaw), -1.2, 1.2) : look;
    P.update(dt, { hs, grounded: this.state !== 'fly', swim: this.swimming && !this.down, vy: this.vel.y, heightAbove: 2, g, flail: this.state === 'fly', look: lookAt });
    if (this.state === 'fly') P.shout(0.2);
    return P.stepCrossed().length && this.grounded && hs > 0.5 && !this.swimming;
  }
  pickTarget() {
    const a = this.spec.area || { x0: this.home.x - 5, x1: this.home.x + 5, z0: this.home.z - 5, z1: this.home.z + 5 };
    for (let k = 0; k < 10; k++) {
      const x = a.x0 + Math.random() * (a.x1 - a.x0), z = a.z0 + Math.random() * (a.z1 - a.z0);
      const gr = this.W.ground(x, this.pos.y + 0.4, z, 0.35, 0.45);
      if (Math.abs(gr.y - this.W.terrain(x, z)) < 0.05 && this.W.waterAt(x, z) - this.W.terrain(x, z) < 0.5) { this.target = new THREE.Vector3(x, 0, z); return; }
    }
    this.target = this.home.clone();
  }
}
