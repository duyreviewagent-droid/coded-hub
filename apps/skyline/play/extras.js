// Fun stuff on top of the rules: taxi stands, hot-dog carts, golden pigeons to hunt, and the minimap.
// These live in the game layer (not the sim), so they don't affect online play.
import * as THREE from "three";
import { RNG, V, hdist } from "./sim.js";

/// Spots on a block's kerb (2.4 m out) that are clear of fire escapes, lifts, stair doors, piles, lamps and trees.
export function kerbSpots(sim) {
  const L = sim.level;
  const busy = sim.parts.filter((p) => p.fixed && p.kind === 2).map((p) => V(p.a.x, 0, p.a.z))
    .concat(sim.lifts.map((l) => V(l.x, 0, l.z)), sim.stairs.map((s) => s.street), L.shop.map((s) => s.p));
  const ok = (p) => !busy.some((b) => hdist(b, p) < 4);
  return L.blocks.map((bl) => {
    const out = [];
    for (const t of [11, 25, 39, 53]) {
      if (t > bl.w - 4) continue;
      for (const [z, n] of [[bl.z - 2.4, -1], [bl.z + bl.d + 2.4, 1]]) { const p = V(bl.x + t, 0.18, z); if (ok(p)) out.push({ p, n: V(0, 0, n) }); }
    }
    return out;
  });
}

export class Extras {
  constructor(world, sim, store) {
    this.world = world; this.sim = sim; this.store = store;
    this.root = new THREE.Group(); world.real.add(this.root);
    const spots = kerbSpots(sim);
    this.taxis = []; this.carts = [];
    spots.forEach((list, k) => {
      if (list[0]) this.taxis.push({ ...list[0], block: k });
      if (list.length > 1) this.carts.push({ ...list[list.length - 1], block: k });
    });
    this.buildTaxis(); this.buildCarts(); this.buildPigeons();
  }
  buildTaxis() {
    const yellow = new THREE.MeshStandardMaterial({ color: 0xf5c518, roughness: 0.5 });
    const pole = new THREE.MeshStandardMaterial({ color: 0x2c2f33, metalness: 0.6, roughness: 0.4 });
    const c = document.createElement("canvas"); c.width = 256; c.height = 128; const g = c.getContext("2d");
    g.fillStyle = "#f5c518"; g.fillRect(0, 0, 256, 128); g.fillStyle = "#111"; g.fillRect(0, 0, 256, 14); g.fillRect(0, 114, 256, 14);
    for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? "#111" : "#f5c518"; g.fillRect(i * 16, 0, 16, 14); g.fillRect(i * 16 + 8, 114, 16, 14); }
    g.fillStyle = "#111"; g.font = "bold 64px Arial"; g.textAlign = "center"; g.fillText("TAXI", 128, 88);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const signMat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25 });
    for (const t of this.taxis) {
      const gq = new THREE.Group();
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.8, 8), pole); p.position.y = 1.4; gq.add(p);
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.45, 0.06), [yellow, yellow, yellow, yellow, signMat, signMat]); s.position.y = 2.6; gq.add(s);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.4), yellow); bench.position.set(0.9, 0.45, 0); gq.add(bench);
      for (const lx of [0.3, 1.5]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.45, 0.35), pole); leg.position.set(lx, 0.22, 0); gq.add(leg); }
      gq.position.set(t.p.x, 0.18, t.p.z); gq.rotation.y = t.n.z < 0 ? Math.PI : 0;
      this.root.add(gq);
    }
  }
  buildCarts() {
    const red = new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.5, metalness: 0.2 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xc8cbd0, roughness: 0.3, metalness: 0.8 });
    const tyre = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
    const stripe = [new THREE.MeshStandardMaterial({ color: 0xf2f2f2 }), new THREE.MeshStandardMaterial({ color: 0xd9342b })];
    for (const c of this.carts) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.9, 0.9), steel); body.position.y = 0.75; body.castShadow = true; g.add(body);
      const front = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.4, 0.92), red); front.position.y = 0.5; g.add(front);
      for (const x of [-0.7, 0.7]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.1, 14), tyre); w.rotation.x = Math.PI / 2; w.position.set(x, 0.25, 0.48); g.add(w); }
      const polePos = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 6), steel); polePos.position.set(0, 1.9, 0); g.add(polePos);
      for (let i = 0; i < 8; i++) {
        const seg = new THREE.Mesh(new THREE.ConeGeometry(1.2, 0.5, 8, 1, true, (i / 8) * Math.PI * 2, Math.PI / 4), stripe[i % 2]);
        seg.material.side = THREE.DoubleSide; seg.position.y = 2.5; g.add(seg);
      }
      const dog = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.25, 4, 8), new THREE.MeshStandardMaterial({ color: 0xa0522d })); dog.rotation.z = Math.PI / 2; dog.position.set(0.2, 1.24, 0); g.add(dog);
      const bun = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.24, 4, 8), new THREE.MeshStandardMaterial({ color: 0xe0b070 })); bun.rotation.z = Math.PI / 2; bun.position.set(0.2, 1.2, 0); g.add(bun);
      g.position.set(c.p.x, 0.18, c.p.z); g.rotation.y = c.n.z < 0 ? 0 : Math.PI;
      this.root.add(g);
    }
  }
  buildPigeons() {
    // twelve golden pigeons hidden in hard-to-reach places: tall roofs, roof corners, tops of the tallest buildings
    const s = this.sim, r = new RNG(2468);
    const cands = s.boxes.map((b, i) => ({ b, i })).filter(({ b, i }) => i !== s.level.towerIdx && b.top > 40 && b.w > 5 && b.d > 5);
    this.gold = [];
    const got = new Set(this.store.get("goldGot", []));
    for (let k = 0; k < 40 && this.gold.length < 12; k++) {
      const { b } = cands[r.i(cands.length)];
      const corner = r.i(4);
      const p = V(corner % 2 ? b.maxX - 0.8 : b.minX + 0.8, b.top, corner < 2 ? b.minZ + 0.8 : b.maxZ - 0.8);
      if (s.propBoxes.some((q) => q.contains(V(p.x, p.y + 0.3, p.z), -0.5)) || this.gold.some((g) => hdist(g.p, p) < 40)) continue;
      this.gold.push({ p, id: this.gold.length, got: got.has(this.gold.length) });
    }
    const mat = new THREE.MeshStandardMaterial({ color: 0xffcc33, metalness: 1, roughness: 0.2, emissive: 0x664400, emissiveIntensity: 0.6 });
    for (const g of this.gold) {
      const n = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), mat); body.scale.set(1, 0.85, 1.4); body.position.y = 0.45; n.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), mat); head.position.set(0, 0.66, 0.24); n.add(head);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.1, 6), mat); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.64, 0.38); n.add(beak);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 6), mat); tail.rotation.x = -Math.PI / 2; tail.position.set(0, 0.45, -0.38); n.add(tail);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.25, 12), new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.4 })); base.position.y = 0.12; n.add(base);
      const glow = new THREE.PointLight(0xffcc55, 2, 6); glow.position.y = 0.8; n.add(glow);
      n.position.set(g.p.x, g.p.y, g.p.z); n.visible = !g.got;
      g.node = n; this.root.add(n);
    }
  }
  nearTaxi(pos) { return this.taxis.find((t) => hdist(t.p, pos) < 1.8 && Math.abs(pos.y - 0.18) < 0.5) || null; }
  nearCart(pos) { return this.carts.find((c) => hdist(c.p, pos) < 1.9 && Math.abs(pos.y - 0.18) < 0.5) || null; }
  /// The taxi stand nearest a target, away from where you are now.
  taxiTo(target, from) {
    let best = null;
    for (const t of this.taxis) { if (t === from) continue; const d = hdist(t.p, target); if (!best || d < best[0]) best = [d, t]; }
    return best ? best[1] : null;
  }
  update(dt, t, pos) {
    for (const g of this.gold) if (g.node.visible) g.node.rotation.y = t * 1.2;
    // collect golden pigeons
    for (const g of this.gold) {
      if (g.got || hdist(g.p, pos) > 1.2 || Math.abs(pos.y - g.p.y) > 1.2) continue;
      g.got = true; g.node.visible = false;
      this.store.set("goldGot", this.gold.filter((x) => x.got).map((x) => x.id));
      this.onGold?.(this.gold.filter((x) => x.got).length, this.gold.length);
    }
  }
}

/// A round minimap: blocks, buildings by height, you, and your goals.
export class Minimap {
  constructor(sim, canvas) {
    this.sim = sim; this.c = canvas; this.g = canvas.getContext("2d");
    const L = sim.level, S = 2; // px per metre in the baked image
    this.S = S; this.ox = -40; this.oz = -40;
    const W = Math.ceil((L.mapMax.x + 80) * S), H = Math.ceil((L.mapMax.z + 80) * S);
    const img = document.createElement("canvas"); img.width = W; img.height = H;
    const g = img.getContext("2d");
    g.fillStyle = "#23262b"; g.fillRect(0, 0, W, H);
    const X = (x) => (x - this.ox) * S, Z = (z) => (z - this.oz) * S;
    g.fillStyle = "#6d6a64";
    for (const bl of L.blocks) g.fillRect(X(bl.x - 3), Z(bl.z - 3), (bl.w + 6) * S, (bl.d + 6) * S);
    for (const b of sim.boxes) {
      const k = Math.min(1, b.top / 90);
      g.fillStyle = `rgb(${150 + 90 * k},${140 + 80 * k},${125 + 70 * k})`;
      g.fillRect(X(b.minX) + 1, Z(b.minZ) + 1, b.w * S - 2, b.d * S - 2);
    }
    g.fillStyle = "#d8b850";
    for (let i = 0; i <= 5; i++) { g.fillRect(X(i * 70 - 7) - 1, 0, 2, H); g.fillRect(0, Z(i * 62 - 7) - 1, W, 2); }
    this.img = img;
  }
  draw(sim, yaw, marks) {
    const g = this.g, R = this.c.width / 2, S = this.S, zoom = 0.9;
    g.clearRect(0, 0, this.c.width, this.c.height);
    g.save();
    g.beginPath(); g.arc(R, R, R - 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = "#1b1d21"; g.fillRect(0, 0, 2 * R, 2 * R);
    g.translate(R, R); g.rotate(Math.PI + yaw); g.scale(zoom, zoom);   // map turns with the camera: up is where you look
    g.drawImage(this.img, -(sim.pos.x - this.ox) * S, -(sim.pos.z - this.oz) * S);
    for (const m of marks) {
      const x = (m.p.x - sim.pos.x) * S, z = (m.p.z - sim.pos.z) * S;
      const d = Math.hypot(x, z), max = (R - 8) / zoom;
      if (d > max && !m.pin) continue;
      const k = d > max ? max / d : 1;
      g.fillStyle = m.color; g.beginPath(); g.arc(x * k, z * k, (m.size || 5) / zoom, 0, Math.PI * 2); g.fill();
      if (k < 1) { g.strokeStyle = "#000"; g.lineWidth = 1.5 / zoom; g.stroke(); }
    }
    g.restore();
    // you, always pointing up
    g.fillStyle = "#fff"; g.strokeStyle = "#000"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(R, R - 9); g.lineTo(R + 6, R + 6); g.lineTo(R, R + 2); g.lineTo(R - 6, R + 6); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = "rgba(255,255,255,0.6)"; g.lineWidth = 2; g.beginPath(); g.arc(R, R, R - 2, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "#fff"; g.font = "bold 12px sans-serif"; g.textAlign = "center";
    const th = Math.PI + yaw, nx = Math.sin(th), ny = -Math.cos(th);
    g.fillText("N", R + nx * (R - 10), R + ny * (R - 10) + 4);
  }
}
