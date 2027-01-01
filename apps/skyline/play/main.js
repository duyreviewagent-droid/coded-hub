// Skyline Blueprint for the browser: game loop, controls, blueprint editor, menus and online rooms.
import * as THREE from "three";
import { Sim, Part, KIND, KINDS, POWERS, PW, G, VEND_PRICE, REACH, MODE_LIST, roomMods, V, add, sub, mul, dist, hdist, clamp, approach } from "./sim.js";
import { World, Rig, nameSprite, PLAYER_TINTS, dispose } from "./world.js";
import { Audio } from "./audio.js";
import { Net, Voice, roomSummary } from "./net.js";
import { Street, Facades } from "./street.js";
import { Extras, Minimap } from "./extras.js";

const $ = (id) => document.getElementById(id);
const IS_TOUCH = matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 1;
if (IS_TOUCH) document.body.classList.add("touch");
const money = (v) => (v < 0 ? "-$" : "$") + Math.abs(Math.round(v)).toLocaleString("en-US");
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// ---------------------------------------------------------------- saved settings (this browser only)
const store = {
  get(k, d) { try { const v = localStorage.getItem("sb." + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("sb." + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem("sb." + k); } catch {} },
};
const prefs = {
  volume: store.get("volume", 0.85), music: store.get("music", 0.3), sens: store.get("sens", 1),
  name: store.get("name", ""), shadows: store.get("shadows", !IS_TOUCH || window.devicePixelRatio < 3),
};
const savePrefs = () => { for (const k of Object.keys(prefs)) store.set(k, prefs[k]); };

// ---------------------------------------------------------------- renderer
const canvas = $("c");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, IS_TOUCH ? 1.75 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = prefs.shadows; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const camera = new THREE.PerspectiveCamera(62, 1, 0.45, 2600); // near plane cuts away lamp posts right in front of the lens
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h;
  camera.fov = w / h < 1 ? 78 : 62; // portrait: see a bit more
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize); resize();

const audio = new Audio();
audio.setVolumes(prefs.volume, prefs.music);
let sim = new Sim();
const world = new World(renderer, sim);
const scene = world.scene;
const street = new Street(world, sim);
const facades = new Facades(world, sim);
const extras = new Extras(world, sim, store);
const minimap = new Minimap(sim, document.getElementById("minimap"));
street.onScatter = () => { audio.play("flap", 0.5); achBump("pigeons", "pigeons_50", 50); };
const rig = new Rig(0xe67e22); scene.add(rig.root);
const preview = new THREE.Group(); scene.add(preview);
const marker = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd25a, depthTest: false, transparent: true }));
marker.renderOrder = 20; marker.visible = false; scene.add(marker);

// ---------------------------------------------------------------- game state
const game = {
  mode: "title",      // title | play | blueprint | building | dead | complete
  menu: null,         // name of the open menu, or null
  camYaw: 0, camPitch: 0.28, camDist: 5.2, camTarget: V(), camPos: V(), shake: 0,
  bpFocus: V(), bpYaw: 0, bpPitch: 0.62, bpDist: 24, tool: KIND.beam, erase: false,
  dragA: null, dragB: null, hover: null, bpMsg: "", bpMsgT: 0,
  buildQueue: [], buildT: 0, buildDur: 0.75,
  deadT: 0, titleT: 0, hintT: 0, popupT: 0, assembleT: -1,
  online: false, onlineRound: false, achTallest: -1, acc: 0,
};
let keys = new Set(), jumpEdge = false, grabEdge = false, walkToggle = false;
const stick = { x: 0, y: 0, id: null, ox: 0, oy: 0 };

// ---------------------------------------------------------------- hud helpers
const textCache = new Map();
function setText(el, s) { if (textCache.get(el) !== s) { textCache.set(el, s); el.textContent = s; } }
function setHTML(el, s) { if (textCache.get(el) !== s) { textCache.set(el, s); el.innerHTML = s; } }
function showHint(s, t = 5) { setText($("hint"), s); $("hint").style.opacity = 1; game.hintT = t; }
function bigPopup(s, color = "#fff") { const p = $("popup"); p.textContent = s; p.style.color = color; p.classList.remove("show"); void p.offsetWidth; p.classList.add("show"); p.style.opacity = 1; game.popupT = 2.2; }
function padWords(s) { return IS_TOUCH ? s.replace(/\bwith F\b/g, "with USE").replace(/\bwith TAB\b/g, "with PLAN").replace(/\bwith ENTER\b/g, "with BUILD").replace(/\b[EF]:/g, "USE:").replace(/\bSPACE\b/g, "JUMP") : s; }
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------------------------------------------------------------- achievements (saved in this browser)
const ACH = [
  ["first_buy", "Shopping Spree", "Buy your first part off the street"], ["first_build", "It's Real!", "Make your first blueprint real"],
  ["coins_100", "Pocket Change", "Grab 100 coins"], ["coins_500", "Coin Magnet", "Grab 500 coins"], ["bounce", "Boing!", "Bounce on a trampoline"],
  ["crates_10", "Crate Crusher", "Smash 10 cash crates"], ["soda", "Thirsty", "Buy a POWER SODA"], ["power", "Powered Up", "Grab a power-up"],
  ["dj_25", "Frequent Flipper", "Double jump 25 times"], ["checkpoint", "Spin & Save", "Reach a washing-machine checkpoint"],
  ["piece", "Part of the Door", "Find a door piece"], ["pieces3", "Collector", "Find all three door pieces"], ["escape", "Escape Artist", "Escape the city"],
  ["courier", "Courier", "Deliver 5 packages"], ["gold_12", "Golden Flock", "Find all 12 golden pigeons"], ["taxi", "Hail Yeah", "Ride a taxi"], ["online", "Not Alone", "Join an online room"], ["chat", "Hello?", "Send a chat message"], ["win", "Champion", "Win an online round"],
  ["street_10", "Jaywalker", "Touch the street 10 times", 1], ["pigeons_50", "Pigeon Panic", "Scare 50 pigeons", 1],
  ["top", "Top of the World", "Stand on the tallest roof in the city", 1], ["speedrun", "Speedrunner", "Escape in under 8 minutes", 1],
  ["untouchable", "Untouchable", "Escape without a single fall", 1], ["night_owl", "Night Owl", "Play between midnight and 5 a.m.", 1],
  ["soda_5", "Sugar Rush", "Buy 5 POWER SODAs", 1], ["mic", "Can You Hear Me?", "Turn on your mic in a room", 1],
  ["broke", "Flat Broke", "Get down to less than $5", 1], ["spin_10", "Spin Doctor", "Come out of the washing machine 10 times", 1],
].map(([id, title, desc, secret]) => ({ id, title, desc, secret: !!secret }));
const ROOM_ACH = ["online", "chat", "win", "mic"];
let achGot = new Set(store.get("ach", []));
function achieve(id) {
  if (game.online && !game.onlineRound && !ROOM_ACH.includes(id)) return; // the free lobby doesn't count
  if (achGot.has(id)) return;
  const a = ACH.find((x) => x.id === id); if (!a) return;
  achGot.add(id); store.set("ach", [...achGot]);
  const t = document.createElement("div");
  t.className = "toast" + (a.secret ? " secret" : "");
  t.innerHTML = `<div class="cup">★</div><div><small>${a.secret ? "SECRET ACHIEVEMENT" : "ACHIEVEMENT UNLOCKED"}</small><b>${esc(a.title)}</b><span>${esc(a.desc)}</span></div>`;
  const show = () => { if (game.loading || $("toasts").children.length >= 2) { setTimeout(show, 400); return; } $("toasts").appendChild(t); setTimeout(() => t.remove(), 4200); };
  show();
  audio.play("power", 0.6);
  try { if ("Notification" in window && Notification.permission === "granted" && document.hidden) new Notification(a.secret ? "Secret achievement unlocked!" : "Achievement unlocked!", { body: `${a.title} — ${a.desc}`, icon: "icon-180.png" }); } catch {}
}
function achBump(key, id, goal, n = 1) {
  if (achGot.has(id) || (game.online && !game.onlineRound)) return;
  const v = store.get("achc." + key, 0) + n; store.set("achc." + key, v);
  if (v >= goal) achieve(id);
}

// ---------------------------------------------------------------- input: keyboard
const typing = () => document.activeElement && (document.activeElement.tagName === "INPUT");
window.addEventListener("keydown", (e) => {
  audio.unlock();
  if (typing()) {
    if (e.code === "Escape") { document.activeElement.blur(); closeChat(); }
    return;
  }
  if (e.code === "Tab") e.preventDefault();
  if (e.repeat) { if (["Space", "Tab"].includes(e.code)) e.preventDefault(); return; }
  keys.add(e.code);
  if (e.code === "Space") { jumpEdge = true; e.preventDefault(); }
  if (game.menu) { menuKey(e); return; }
  switch (e.code) {
    case "Escape": escapePressed(); break;
    case "Tab": if (game.mode === "play") enterBlueprint(); else if (game.mode === "blueprint") exitBlueprint(false); break;
    case "Enter": case "NumpadEnter": if (game.mode === "blueprint") exitBlueprint(true); else if (game.online && game.mode === "play") openChat(); break;
    case "KeyE": if (game.mode === "play") useAction(false); break;
    case "KeyF": if (game.mode === "play") useAction(true); break;
    case "KeyT": if (game.online && (game.mode === "play" || game.mode === "blueprint")) { e.preventDefault(); openChat(); } break;
    case "KeyV": if (game.online) toggleMic(); break;
    case "KeyO": if (game.online) showRoomMenu(); break;
    case "KeyZ": case "Backspace": if (game.mode === "blueprint") undoPlan(); break;
    case "KeyX": if (game.mode === "blueprint") setTool("erase"); break;
    case "KeyC": if (game.mode === "blueprint") clearPlan(); break;
    case "Digit1": case "Digit2": case "Digit3": case "Digit4": case "Digit5": if (game.mode === "blueprint") setTool(+e.code.slice(5) - 1); break;
  }
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => { keys.clear(); stick.x = stick.y = 0; });

// ---------------------------------------------------------------- input: pointer (mouse + touch)
const pointers = new Map(); // id -> {x, y, role}
let pinch = null;
function canvasPoint(e) { return { x: e.clientX, y: e.clientY }; }
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("pointerdown", (e) => {
  audio.unlock();
  if (e.pointerType === "touch" && !document.body.classList.contains("touch")) { document.body.classList.add("touch"); if (!$("hud").classList.contains("hidden")) $("touch").classList.remove("hidden"); }
  canvas.setPointerCapture?.(e.pointerId);
  const p = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, role: "look", button: e.button, type: e.pointerType };
  const leftZone = e.clientX < window.innerWidth * 0.42 && e.clientY > window.innerHeight * 0.3;
  if (e.pointerType === "touch" && leftZone && stick.id === null && (game.mode === "play" || game.mode === "blueprint")) {
    p.role = "stick"; stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY;
    const b = $("stickBase"); b.style.left = e.clientX - 75 + "px"; b.style.top = e.clientY - 75 + "px"; b.style.bottom = "auto"; b.style.opacity = 0.9;
  } else if (game.mode === "blueprint") {
    const drawing = [...pointers.values()].find((q) => q.role === "draw");
    if (e.pointerType === "touch" && drawing) { // second finger: turn the draw into rotate/zoom
      drawing.role = "orbit"; game.dragA = game.dragB = null; p.role = "orbit";
      pinch = null;
    } else if (e.button === 2 || e.button === 1) p.role = "orbit";
    else { p.role = "draw"; bpPointerDown(e.clientX, e.clientY); }
  }
  pointers.set(e.pointerId, p);
});
canvas.addEventListener("pointermove", (e) => {
  if (game.mode === "blueprint" && e.pointerType === "mouse" && !pointers.size) { game.mouse = canvasPoint(e); }
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (p.role === "stick") {
    let vx = e.clientX - stick.ox, vy = e.clientY - stick.oy;
    const l = Math.hypot(vx, vy), max = 60;
    if (l > max) { vx = vx / l * max; vy = vy / l * max; }
    stick.x = vx / max; stick.y = -vy / max;
    $("stickKnob").style.transform = `translate(${vx}px, ${vy}px)`;
  } else if (p.role === "look" && (game.mode === "play" || game.mode === "dead" || game.mode === "building")) {
    const k = (p.type === "touch" ? 0.0058 : 0.0042) * prefs.sens;
    game.camYaw -= dx * k; game.camPitch = clamp(game.camPitch + dy * k, -0.5, 1.25);
  } else if (p.role === "draw") {
    game.mouse = { x: e.clientX, y: e.clientY };
    bpPointerMove(e.clientX, e.clientY);
  } else if (p.role === "orbit") {
    const orbiters = [...pointers.values()].filter((q) => q.role === "orbit");
    if (orbiters.length >= 2) {
      const [a, b] = orbiters, d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) game.bpDist = clamp(game.bpDist * pinch / Math.max(d, 1), 8, 70);
      pinch = d;
      game.bpYaw -= dx * 0.004 / 2; game.bpPitch = clamp(game.bpPitch + dy * 0.004 / 2, 0.1, 1.45);
    } else { game.bpYaw -= dx * 0.005; game.bpPitch = clamp(game.bpPitch + dy * 0.005, 0.1, 1.45); }
  }
});
function pointerEnd(e) {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  pointers.delete(e.pointerId);
  if (p.role === "stick") { stick.id = null; stick.x = stick.y = 0; $("stickKnob").style.transform = ""; const b = $("stickBase"); b.style.opacity = 0.5; b.style.left = ""; b.style.top = ""; b.style.bottom = ""; }
  if (p.role === "draw") bpPointerUp(e.clientX, e.clientY);
  if (p.role === "orbit") pinch = null;
}
canvas.addEventListener("pointerup", pointerEnd);
canvas.addEventListener("pointercancel", pointerEnd);
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  if (game.mode === "blueprint") game.bpDist = clamp(game.bpDist * (1 + e.deltaY * 0.001), 8, 70);
  else game.camDist = clamp(game.camDist * (1 + e.deltaY * 0.001), 2.5, 10);
}, { passive: false });
// iOS: stop pinch-zoom/double-tap zoom of the page itself
document.addEventListener("gesturestart", (e) => e.preventDefault());
document.addEventListener("dblclick", (e) => e.preventDefault());

// touch buttons
function touchButton(id, down, up) {
  const el = $(id);
  el.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); audio.unlock(); el.classList.add("down"); down?.(); });
  const end = (e) => { el.classList.remove("down"); up?.(); };
  el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end); el.addEventListener("pointerleave", end);
}
touchButton("bJump", () => { keys.add("Space"); jumpEdge = true; }, () => keys.delete("Space"));
touchButton("bUse", () => { if (game.mode === "play") useAction(false); });
touchButton("bBP", () => { if (game.mode === "play") enterBlueprint(); else if (game.mode === "blueprint") exitBlueprint(false); });
touchButton("bMenu", () => escapePressed());
touchButton("bChat", () => openChat());
touchButton("bMic", () => toggleMic());
touchButton("bWalk", () => { walkToggle = !walkToggle; $("bWalk").classList.toggle("lit", walkToggle); });
touchButton("bBuild", () => exitBlueprint(true));
touchButton("bUndo", () => undoPlan());
touchButton("bClose", () => exitBlueprint(false));

// ---------------------------------------------------------------- the sim input
function currentInput() {
  const f = clamp((keys.has("KeyW") ? 1 : 0) - (keys.has("KeyS") ? 1 : 0) + stick.y, -1, 1);
  const s = clamp((keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0) + stick.x, -1, 1);
  const lx = Math.sin(game.camYaw), lz = Math.cos(game.camYaw);
  let mx = lx * f - lz * s, mz = lz * f + lx * s;
  const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
  return { mx, mz, fwd: f, jumpHeld: keys.has("Space"), jumpPressed: jumpEdge, grabPressed: grabEdge, walk: keys.has("ShiftLeft") || keys.has("ShiftRight") || walkToggle };
}
const NO_INPUT = { mx: 0, mz: 0, fwd: 0, jumpHeld: false, jumpPressed: false, grabPressed: false, walk: false };

// ---------------------------------------------------------------- loading a run
let remote = new Map(); // id -> remote player
function loadSim(save = null) {
  for (const id of [...world.partNodes.keys()]) world.removePart(id);
  world.setGhosts([]);
  sim = new Sim();
  world.sim = sim; street.sim = sim; extras.sim = sim;
  sim.t = (Date.now() / 1000) % 3600; // cars and lifts follow the wall clock, so online players see the same traffic
  if (save) { try { sim.restore(save); } catch (err) { console.warn("bad save", err); sim = new Sim(); world.sim = sim; } }
  for (const p of sim.parts) if (p.active && (!p.fixed || p.kind === KIND.zip)) world.addPart(p);
  world.refreshDoor();
  world.setNight(false); world.setFog(false);
  game.camYaw = sim.yaw; game.camPitch = 0.28;
  game.camTarget = add(sim.pos, V(0, 1.55, 0));
  game.camPos = sub(game.camTarget, mul(lookVec(game.camYaw, game.camPitch), game.camDist));
  game.acc = 0; game.achTallest = -1; game.assembleT = -1; game.buildQueue = [];
  rig.root.visible = true;
}
function lookVec(yaw, pitch) { return V(Math.cos(pitch) * Math.sin(yaw), -Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)); }

const TIPS = ["Jump while climbing a ladder to lunge up it.", "Cars hurt! Cross the street when it's clear.", "Taxi stands drive you towards your next goal for $40.",
  "Hot-dog carts sell a speed boost.", "Land a big drop while running and you'll roll instead of stumbling.", "Touch a washing machine to save your progress.",
  "Delivery jobs pay well: grab the package, race it up to the roof.", "Twelve golden pigeons are hidden on tall roofs.", "Zip lines wait on the edges of tall roofs. Press E near the pole."];
/// Black screen with a tip and a bar while the city is built, so nothing pops in once you're playing.
function withLoading(work) {
  const el = $("loading");
  if (!el) { work(); return; }
  closeMenu();
  game.loading = true;
  el.style.transition = "none"; el.classList.remove("gone"); el.style.opacity = 1;
  void el.offsetWidth; // apply instantly, then let it fade out normally later
  setTimeout(() => { el.style.transition = ""; el.style.opacity = ""; }, 50);
  setText($("loadText"), "Loading the city…");
  setText($("loadTip"), "TIP: " + padWords(TIPS[Math.floor(Math.random() * TIPS.length)]));
  const bar = $("loadBar").firstElementChild; bar.style.transition = "none"; bar.style.width = "5%";
  requestAnimationFrame(() => { bar.style.transition = "width 0.5s ease-out"; bar.style.width = "70%"; });
  setTimeout(() => {
    work();
    facades.buildNear(sim.pos);
    bar.style.width = "100%";
    setTimeout(() => { el.classList.add("gone"); game.loading = false; }, 250);
  }, 120);
}
function startEscape(save) {
  if (!game.loading) { withLoading(() => startEscape(save)); return; }
  closeMenu();
  loadSim(save);
  game.mode = "play";
  showHUD(true);
  fadeIn();
  if (new Date().getHours() < 5) achieve("night_owl");
  if (!save) {
    bigPopup("ESCAPE", "#ffd25a");
    showHint(padWords("You start on the sidewalk. Walk into the fire escape to climb — press SPACE while climbing to lunge up. Watch out for cars! Find the 3 door pieces (follow the coloured beams)."), 10);
    setTimeout(() => { if (game.mode === "play") showHint(padWords("Supplies are piled on the sidewalks: buy with F. Plan bridges with TAB, build with ENTER. Stairwell doors and window-washer lifts go between the street and the roofs."), 9); }, 11000);
  } else showHint("Welcome back. You're at your last checkpoint.");
}
function showHUD(on) {
  $("hud").classList.toggle("hidden", !on);
  $("touch").classList.toggle("hidden", !on || !document.body.classList.contains("touch"));
}
function fadeIn() { const f = $("fade"); f.style.transition = "none"; f.style.opacity = 1; requestAnimationFrame(() => { f.style.transition = "opacity 0.6s"; f.style.opacity = 0; }); }

// ---------------------------------------------------------------- actions
function useAction(preferBuy) {
  if (sim.canAssemble) { beginAssemble(); return; }
  const st = sim.stairsNear();
  if (st && !preferBuy) {
    // fade to black, walk through the door, fade back in
    if (game.stairBusy) return;
    game.stairBusy = true;
    audio.play("door", 0.6);
    const f = $("fade"); f.style.transition = "opacity 0.3s"; f.style.opacity = 1;
    setTimeout(() => { if (game.mode === "play") { sim.takeStairs(st[0], st[1]); handleEvents(); } game.stairBusy = false; }, 320);
    return;
  }
  const gi = sim.gadgetNear();
  if (gi !== null && !preferBuy) { useGadget(gi); return; }
  const tx = sim.mode === "ground" ? extras.nearTaxi(sim.pos) : null;
  if (tx && !preferBuy) { takeTaxi(tx); return; }
  const cart = sim.mode === "ground" ? extras.nearCart(sim.pos) : null;
  if (cart && !preferBuy) { buyHotDog(); return; }
  const si = sim.shopNear();
  if (si !== null && (preferBuy || !sim.zipNear(1.0) && !sim.ladderNear())) { buyNearest(); return; }
  if (gi !== null) { useGadget(gi); return; }
  grabEdge = true;
}
const TAXI_FARE = 40, HOTDOG = 20;
function taxiGoal() {
  if (job.phase) return { p: job.phase === "pick" ? job.pick : job.drop, label: job.phase === "pick" ? "the package" : "the delivery" };
  const ct = compassTarget();
  return ct ? { p: ct.p, label: ct.label.toLowerCase() } : null;
}
function takeTaxi(from) {
  const goal = taxiGoal(); if (!goal) return;
  const to = extras.taxiTo(goal.p, from);
  if (!to) return;
  const fare = sim.mods.infinite ? 0 : TAXI_FARE;
  if (sim.budget < fare) { audio.play("error", 0.6); showHint(`A taxi costs ${money(fare)}. Find some coins first.`); return; }
  if (game.stairBusy) return;
  game.stairBusy = true;
  sim.shopSpent += fare;
  audio.play("door", 0.5);
  const f = $("fade"); f.style.transition = "opacity 0.35s"; f.style.opacity = 1;
  setTimeout(() => {
    sim.respawn(V(to.p.x - to.n.x * 1.0, 0.18, to.p.z - to.n.z * 1.0)); sim.yaw = Math.atan2(to.n.x, to.n.z);
    game.camYaw = sim.yaw + Math.PI; game.camPitch = 0.25;
    game.camTarget = add(sim.pos, V(0, 1.55, 0)); game.camPos = sub(game.camTarget, mul(lookVec(game.camYaw, game.camPitch), game.camDist));
    fadeIn(); game.stairBusy = false;
    audio.play("register", 0.5);
    bigPopup(`TAXI · -${money(fare)}`, "#f5c518");
    showHint(`Dropped off near ${goal.label}. Mind the traffic getting out!`);
    achieve("taxi");
  }, 380);
}
function buyHotDog() {
  const price = sim.mods.infinite ? 0 : HOTDOG;
  if (sim.budget < price) { audio.play("error", 0.6); showHint(`A hot dog is ${money(price)}.`); return; }
  sim.shopSpent += price;
  sim.powerT[PW.speed] = Math.max(sim.powerT[PW.speed], 15);
  audio.play("vend", 0.6); audio.play("power", 0.5);
  bigPopup("HOT DOG! SPEED BOOST", "#ff9a5a");
  showHint("Mmm. You're running fast for 15 seconds.");
}
extras.onGold = (n, total) => {
  sim.bonus += 100;
  audio.play("piece", 0.9); audio.play("coin", 0.8);
  bigPopup(`GOLDEN PIGEON ${n}/${total}  +$100`, "#ffcc33");
  world.fx.burst(add(sim.pos, V(0, 1, 0)), 0xffcc33, 40, 3);
  if (n >= total) achieve("gold_12");
};
function useGadget(i) {
  const g = sim.level.gadgets[i];
  if (!sim.useGadget(i)) {
    audio.play("error", 0.6);
    if (g.kind === G.vending) showHint(`POWER SODA costs ${money(VEND_PRICE)}. Go find some coins.`);
  }
  handleEvents();
}
function buyNearest() {
  const i = sim.shopNear(); if (i === null) return;
  const it = sim.level.shop[i], pr = sim.price(it.kind);
  if (!sim.buy(it.kind)) { audio.play("error", 0.6); showHint(`Not enough coins — a ${KINDS[it.kind].title.toLowerCase()} costs ${money(pr)}. Go find some.`); return; }
  audio.play("register", 0.8); audio.play("rivet", 0.3);
  achieve("first_buy");
  bigPopup(`+1 ${KINDS[it.kind].title}  ·  -${money(pr)}`, "#ffbf66");
  world.fx.burst(add(sim.pos, V(0, 1, 0)), 0xffc060, 16, 2);
}
function beginAssemble() {
  game.assembleT = 0;
  audio.play("rivet", 0.8); audio.play("weld", 0.7);
}
function stepAssemble(dt) {
  const prev = game.assembleT;
  game.assembleT += dt;
  const d = sim.level.doorSlot;
  world.fx.burst(V(d.x + Math.sin(game.assembleT * 3) * 0.8, d.y + 0.4 + 1.2 * (1 + Math.sin(game.assembleT * 1.7)), d.z - 0.2), 0xffc070, 4, 3, -12, 0.5);
  if (prev < 1 && game.assembleT >= 1) { audio.play("clang", 0.7); audio.play("rivet", 0.7); }
  if (game.assembleT >= 2.2) {
    game.assembleT = -1; sim.doorBuilt = true; world.refreshDoor();
    audio.play("clang", 0.9); audio.play("door", 0.6);
    showHint("The door is real. Walk through it.");
    saveEscape();
  }
}
function saveEscape() { if (!game.online) store.set("save", sim.snapshot()); }

// ---------------------------------------------------------------- events from the sim
function handleEvents() {
  for (const e of sim.events) {
    switch (e.t) {
      case "step": audio.play(e.metal ? "stepm" : "step", (e.walk ? 0.5 : 0.8) * (e.metal ? 0.8 : 1)); break;
      case "jump": world.fx.burst(add(sim.pos, V(0, 0.05, 0)), 0xb8a890, 8, 1.2, -4); audio.play("jump", 0.45); if (Math.random() < 0.5) audio.play("hup", 0.3); break;
      case "land":
        if (e.hard || e.speed > 7) world.fx.burst(add(sim.pos, V(0, 0.05, 0)), 0xb8a890, e.hard ? 30 : 14, e.hard ? 2.4 : 1.4, -4);
        if (e.hard) { audio.play("landHard", 0.9); audio.play("oof", 0.55); game.shake = 0.5; }
        else { audio.play("land", clamp(e.speed / 12, 0.15, 0.7)); if (e.metal) audio.play("stepm", 0.6); }
        break;
      case "mantle": audio.play("mantle", 0.45); audio.play("hup", 0.35); break;
      case "ladderGrab": audio.play("rung", 0.55); break;
      case "ladderStep": audio.play("rung", 0.3); break;
      case "zipGrab": audio.play("zipGrab", 0.6); break;
      case "zipRelease": audio.play("zipGrab", 0.35); break;
      case "creak": audio.play("creak", 1); showHint("It's giving way — move!"); break;
      case "snap": audio.play("snap", 1); game.shake = 0.6; break;
      case "partFall": audio.play("creak", 0.5); break;
      case "crash": audio.play("crash", clamp(30 / Math.max(dist(e.p, game.camPos), 1), 0.2, 0.7)); break;
      case "coin": {
        audio.play("coin", 0.8);
        const c = sim.level.coins[e.i].p;
        world.fx.burst(c, 0xffd060, 12, 2.2, -6, 0.5);
        floatText(`+${money(e.v)}`);
        achBump("coins", "coins_100", 100); achBump("coins2", "coins_500", 500);
        break;
      }
      case "piece": {
        audio.play("piece", 0.9);
        const got = sim.piecesGot.filter(Boolean).length;
        bigPopup(`${sim.level.pieces[e.i].name}  ·  ${got}/3`, "#74e0ff");
        showHint(got === 3 ? "All three pieces! Get to the podium of the tall tower in the middle — follow the gold beam." : `Door piece found. ${3 - got} to go.`);
        world.refreshDoor();
        achieve("piece"); if (got === 3) achieve("pieces3");
        saveEscape();
        break;
      }
      case "checkpoint": audio.play("ding", 0.8); saveEscape(); bigPopup("CHECKPOINT SAVED", "#6dff9a"); achieve("checkpoint"); break;
      case "popOut": audio.play("pop", 0.9); audio.play("land", 0.5); break;
      case "power": {
        const k = POWERS[sim.level.powers[e.i].kind];
        audio.play("power", 0.8);
        world.fx.burst(add(sim.pos, V(0, 1, 0)), new THREE.Color(...k.color).getHex(), 30, 3, -2, 0.8);
        bigPopup(k.title, "#" + new THREE.Color(...k.color).getHexString());
        showHint(`${k.blurb} for ${k.dur} seconds.`);
        achieve("power");
        break;
      }
      case "bounce": audio.play("bounce", 0.9); achieve("bounce"); break;
      case "crate": audio.play("smash", 0.9); audio.play("coin", 0.6); floatText(`+${money(e.v)}`); world.fx.burst(add(sim.level.gadgets[e.i].p, V(0, 0.5, 0)), 0xc08040, 24, 3); achBump("crates", "crates_10", 10); break;
      case "vend": {
        const k = POWERS[e.k];
        audio.play("vend", 0.8); audio.play("power", 0.6);
        bigPopup(k.title, "#" + new THREE.Color(...k.color).getHexString());
        showHint(`POWER SODA: ${k.blurb.toLowerCase()} for ${k.dur} seconds.`);
        achieve("soda"); achBump("sodas", "soda_5", 5);
        break;
      }
      case "doubleJump": audio.play("jump", 0.5); audio.play("mantle", 0.3); world.fx.burst(add(sim.pos, V(0, 0.2, 0)), 0xc0e6ff, 20, 2); achBump("dj", "dj_25", 25); break;
      case "salvage": sendErase(e.id); if (e.refund > 0) floatText(`+${money(e.refund)}`); audio.play("creak", 0.6); break;
      case "roll": audio.play("mantle", 0.5); audio.play("land", 0.4); world.fx.burst(add(sim.pos, V(0, 0.05, 0)), 0xb8a890, 16, 1.6, -4); break;
      case "death": onDeath(e.reason); break;
      case "stairs": {
        audio.play("door", 0.7); audio.play("step", 0.5);
        game.camYaw = sim.yaw; game.camPitch = 0.25;
        game.camTarget = add(sim.pos, V(0, 1.55, 0)); game.camPos = sub(game.camTarget, mul(lookVec(game.camYaw, game.camPitch), game.camDist));
        fadeIn();
        showHint(e.down ? "Down on the street. Stay on the sidewalk — the road is off-limits." : "Back up on the roof.");
        break;
      }
      case "goal": onGoal(); break;
    }
  }
  sim.events.length = 0;
  for (const p of sim.parts) if (p.falling || p.sag !== 0 || p.gone) world.syncPart(p);
}
function floatText(s) {
  const el = document.createElement("div");
  el.textContent = s;
  Object.assign(el.style, { position: "fixed", left: "50%", top: "44%", transform: "translateX(-50%)", color: "#ffd25a", fontSize: "26px", pointerEvents: "none", transition: "all 0.9s ease-out", textShadow: "0 2px 4px #000", zIndex: 15 });
  document.body.appendChild(el);
  requestAnimationFrame(() => { el.style.top = "36%"; el.style.opacity = 0; });
  setTimeout(() => el.remove(), 1000);
}

function onDeath(reason) {
  game.mode = "dead"; game.deadT = 0;
  const f = $("fade");
  if (reason === "car") { audio.play("crash", 1); audio.play("oof", 0.9); game.shake = 1; f.style.transition = "opacity 0.5s 0.5s"; f.style.opacity = 1; }
  else if (reason === "street") { audio.play("death", 1); f.style.transition = "none"; f.style.opacity = 1; game.shake = 0; }
  else { audio.play("landHard", 1); audio.play("oof", 0.8); audio.play("death", 0.5); game.shake = 0.8; f.style.transition = "opacity 1s 0.9s"; f.style.opacity = 1; }
  $("deathTitle").textContent = reason === "car" ? "HIT BY A CAR" : reason === "street" ? "YOU FELL OFF THE CITY" : "THAT FALL WAS TOO FAR";
  $("deathSub").textContent = game.online ? (game.onlineRound ? "Back to the lobby…" : "Respawning in the lobby…") : reason === "car" ? "Back to the sidewalk… look both ways!" : sim.washerTouched ? "Off to the washing machine…" : "Back to the start…";
  const d = $("death"); d.style.transition = `opacity 0.4s ${reason === "street" ? 0.2 : 1.0}s`; d.style.opacity = 1;
  if (reason === "car") achBump("street", "street_10", 10);
  if (game.online) { net.send({ t: "died" }); }
}
function washRespawn() {
  $("death").style.transition = "opacity 0.4s"; $("death").style.opacity = 0;
  if (game.online) { enterLobby(); return; }
  if (sim.deathReason === "car") {
    const p = sim.lastWalk || sim.spawn;
    sim.respawn(p);
    const fee = Math.round(Math.max(sim.budget, 0) * 0.01); sim.stolen += fee;
    game.mode = "play";
    const f = $("fade"); f.style.transition = "opacity 0.5s"; f.style.opacity = 0;
    showHint(fee > 0 ? `Ouch. Look both ways! (Hospital bill: ${money(fee)})` : "Ouch. Look both ways!");
    return;
  }
  const steal = sim.washRespawn();
  if (steal < 0) {
    game.camYaw = sim.yaw; game.camPitch = 0.28;
    game.camTarget = add(sim.pos, V(0, 1.55, 0)); game.camPos = sub(game.camTarget, mul(lookVec(game.camYaw, game.camPitch), game.camDist));
    game.mode = "play";
    const f = $("fade"); f.style.transition = "opacity 0.6s"; f.style.opacity = 0;
    showHint("Back at the start. Touch a washing machine on a roof to save your progress.");
    return;
  }
  achBump("spins", "spin_10", 10);
  const w = sim.level.washers[sim.washerIndex];
  game.camYaw = Math.atan2(-w.n.x, -w.n.z); game.camPitch = 0.2;
  game.camTarget = add(w.p, V(0, 1.3, 0)); game.camPos = sub(game.camTarget, mul(lookVec(game.camYaw, game.camPitch), game.camDist));
  game.mode = "play";
  const f = $("fade"); f.style.transition = "opacity 0.5s"; f.style.opacity = 0;
  audio.play("wash", 0.9);
  showHint(steal > 0 ? `The washing machine kept ${money(steal)} of your coins (1%).` : "Spin cycle…");
  if (steal > 0) bigPopup(`-${money(steal)}`, "#ff8070");
}
function onGoal() {
  audio.play("door", 0.8);
  setTimeout(() => {
    audio.play("victory", 0.8);
    if (game.online) {
      net.send({ t: "won", time: sim.elapsed });
      bigPopup("YOU ESCAPED!", "#ffd25a");
      setTimeout(() => { if (game.online) enterLobby(); }, 3000);
    } else escapeComplete();
  }, 1700);
}
function escapeComplete() {
  game.mode = "complete";
  achieve("escape"); if (sim.elapsed < 480) achieve("speedrun"); if (sim.deaths === 0) achieve("untouchable");
  const best = store.get("best", 0), first = !best || sim.elapsed < best;
  if (first) store.set("best", sim.elapsed);
  store.del("save");
  const got = sim.coinsTaken.filter(Boolean).length;
  openMenu("complete", "<h2>YOU ESCAPED ★★★</h2>", [
    `Time ${fmtTime(sim.elapsed)}${first ? " (best!)" : ""} · Falls ${sim.deaths} · Coins ${got} / ${sim.level.coins.length}`,
    `Bought ${sim.purchases} part${sim.purchases === 1 ? "" : "s"} off the street · Washer took ${money(sim.stolen)}`,
    "You built your own way out.",
  ], [["Play Again", () => startEscape(null), "primary"], ["Main Menu", () => showTitle()]]);
}

// ---------------------------------------------------------------- blueprint mode
function enterBlueprint() {
  if (game.mode !== "play") return;
  if (!(sim.mode === "ground" || sim.mode === "stagger")) { showHint("Get your feet under you before you start drafting."); audio.play("error", 0.5); return; }
  game.mode = "blueprint";
  sim.vel = V();
  game.bpFocus = add(add(sim.pos, V(0, 1, 0)), mul(lookVec(game.camYaw, 0), 6));
  game.bpYaw = game.camYaw; game.bpPitch = 0.62; game.bpDist = 24;
  game.dragA = game.dragB = null;
  world.setBlueprint(true); rig.root.visible = true;
  for (const r of remote.values()) r.rig.root.visible = false;
  $("bpHud").classList.remove("hidden");
  $("hud").classList.add("hidden");
  $("bpButtons").classList.remove("hidden");
  for (const id of ["bJump", "bUse", "bWalk"]) $(id).classList.add("hidden");
  $("bBP").classList.add("hidden");
  drawToolCards();
  audio.play("paperOpen", 0.7);
  showHint(padWords(IS_TOUCH ? "Drag on the plan to draw a part. Left stick moves the view, two fingers turn and zoom. Tap BUILD to make it real." : "Drag to draw · WASD move · arrows or right-drag turn · wheel zoom · 1–5 tools · X erase · ENTER build · TAB close"), 7);
}
function exitBlueprint(build) {
  if (game.mode !== "blueprint") return;
  game.mode = "play";
  game.dragA = game.dragB = null;
  world.setBlueprint(false);
  for (const r of remote.values()) r.rig.root.visible = true;
  $("bpHud").classList.add("hidden"); $("hud").classList.remove("hidden");
  $("bpButtons").classList.add("hidden");
  for (const id of ["bJump", "bUse", "bWalk"]) $(id).classList.remove("hidden");
  $("bBP").classList.remove("hidden");
  clearPreview(); marker.visible = false;
  refreshGhosts();
  audio.play("paperClose", 0.55);
  if (build) { if (sim.hasPlanned) beginBuild(); else showHint("Nothing on the blueprint to build."); }
}
function setTool(t) {
  if (t === "erase") { game.erase = !game.erase; }
  else { game.tool = t; game.erase = false; }
  game.dragA = game.dragB = null;
  drawToolCards(); audio.play("click", 0.6);
}
function drawToolCards() {
  const el = $("bpTools");
  const cards = KINDS.map((K, i) => {
    const n = sim.available(i);
    return `<div class="tool ${!game.erase && game.tool === i ? "on" : ""} ${n < 1 ? "none" : ""}" data-t="${i}"><b>${IS_TOUCH ? i + 1 + " " : i + 1 + " · "}${K.title}</b><span class="n">${sim.mods.infinite ? "free" : n + " left"}</span>${IS_TOUCH ? "" : "<br>" + K.price}</div>`;
  });
  cards.push(`<div class="tool ${game.erase ? "on" : ""}" data-t="erase"><b>${IS_TOUCH ? "ERASE" : "X · ERASE"}</b><span>refund 90%</span></div>`);
  el.innerHTML = cards.join("");
  for (const c of el.children) c.onpointerdown = (e) => { e.stopPropagation(); setTool(c.dataset.t === "erase" ? "erase" : +c.dataset.t); };
}
function refreshGhosts() { world.setGhosts(sim.parts.filter((p) => !p.built && !p.gone)); }
function undoPlan() {
  const planned = sim.parts.filter((p) => !p.built && !p.gone);
  if (!planned.length) return;
  sim.remove(planned[planned.length - 1]); refreshGhosts(); drawToolCards(); audio.play("paperClose", 0.4);
}
function clearPlan() { for (const p of sim.parts.filter((q) => !q.built && !q.gone)) sim.remove(p); refreshGhosts(); drawToolCards(); }
function bpSay(s) { game.bpMsg = s; game.bpMsgT = 2.5; }

const raycaster = new THREE.Raycaster();
function ray(x, y) {
  raycaster.setFromCamera(new THREE.Vector2(x / window.innerWidth * 2 - 1, -(y / window.innerHeight) * 2 + 1), camera);
  const o = raycaster.ray.origin, d = raycaster.ray.direction;
  return [V(o.x, o.y, o.z), V(d.x, d.y, d.z)];
}
function rayBoxes(o, d, boxes) {
  let best = null;
  for (const b of boxes) {
    const mn = [b.minX, b.bottom, b.minZ], mx = [b.maxX, b.top, b.maxZ], oo = [o.x, o.y, o.z], dd = [d.x, d.y, d.z];
    let tmin = -1e9, tmax = 1e9, nrm = null, ok = true;
    for (let a = 0; a < 3; a++) {
      if (Math.abs(dd[a]) < 1e-7) { if (oo[a] < mn[a] || oo[a] > mx[a]) { ok = false; break; } continue; }
      let t1 = (mn[a] - oo[a]) / dd[a], t2 = (mx[a] - oo[a]) / dd[a], s = -1;
      if (t1 > t2) { [t1, t2] = [t2, t1]; s = 1; }
      if (t1 > tmin) { tmin = t1; nrm = [0, 0, 0]; nrm[a] = s; }
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) { ok = false; break; }
    }
    if (ok && tmin > 0 && (!best || tmin < best[0])) best = [tmin, b, V(...nrm)];
  }
  return best;
}
function snapRoof(p, b) {
  const q = V(Math.round(p.x * 4) / 4, b.top, Math.round(p.z * 4) / 4);
  if (Math.abs(p.x - b.minX) < 0.5) q.x = b.minX; else if (Math.abs(p.x - b.maxX) < 0.5) q.x = b.maxX;
  if (Math.abs(p.z - b.minZ) < 0.5) q.z = b.minZ; else if (Math.abs(p.z - b.maxZ) < 0.5) q.z = b.maxZ;
  q.x = clamp(q.x, b.minX, b.maxX); q.z = clamp(q.z, b.minZ, b.maxZ);
  return q;
}
function snapWall(p, b, n) {
  const q = V(Math.round(p.x * 4) / 4, Math.round(p.y * 4) / 4, Math.round(p.z * 4) / 4);
  if (b.top - p.y < 0.5) q.y = b.top;
  if (n.x !== 0) { q.x = n.x > 0 ? b.maxX : b.minX; if (Math.abs(p.z - b.minZ) < 0.5) q.z = b.minZ; else if (Math.abs(p.z - b.maxZ) < 0.5) q.z = b.maxZ; }
  if (n.z !== 0) { q.z = n.z > 0 ? b.maxZ : b.minZ; if (Math.abs(p.x - b.minX) < 0.5) q.x = b.minX; else if (Math.abs(p.x - b.maxX) < 0.5) q.x = b.maxX; }
  return q;
}
function pick(x, y) {
  const [o, d] = ray(x, y);
  let best = null;
  const hit = rayBoxes(o, d, sim.boxes.concat(sim.walks));
  if (hit) {
    const [t, b, n] = hit, p = add(o, mul(d, t));
    best = [t, { p: n.y > 0.5 ? snapRoof(p, b) : snapWall(p, b, n), n, part: null }];
  }
  for (const part of sim.parts) {
    if (part.gone || part.falling || part.kind === KIND.zip) continue;
    let h = null;
    if (part.kind === KIND.platform) {
      if (Math.abs(d.y) > 1e-4) { const s = (part.a.y - o.y) / d.y, q = add(o, mul(d, s)); if (s > 0 && part.surfaceY(q.x, q.z, 0.1) !== null) h = [s, q]; }
    } else {
      const u = d, v = sub(part.b, part.a), w0 = sub(o, part.a);
      const a = u.x * u.x + u.y * u.y + u.z * u.z, b = u.x * v.x + u.y * v.y + u.z * v.z, c = v.x * v.x + v.y * v.y + v.z * v.z;
      const dd = u.x * w0.x + u.y * w0.y + u.z * w0.z, e = v.x * w0.x + v.y * w0.y + v.z * w0.z, den = a * c - b * b;
      if (den > 1e-6) {
        const s = (b * e - c * dd) / den, t = clamp((a * e - b * dd) / den, 0, 1);
        const pr = add(o, mul(u, s)), ps = add(part.a, mul(v, t));
        if (s > 0 && dist(pr, ps) < part.K.width / 2 + 0.25) { let q = ps; for (const ep of part.endpoints) if (dist(ep, q) < 0.7) q = ep; h = [s, q]; }
      }
    }
    if (h && (!best || h[0] < best[0] - 0.2)) best = [h[0], { p: h[1], n: V(0, 1, 0), part }];
  }
  return best ? best[1] : null;
}
function pickEnd(x, y, a) {
  const p = pick(x, y); if (p) return p;
  const [o, d] = ray(x, y);
  if (Math.abs(d.y) <= 1e-4) return null;
  const s = (a.p.y - o.y) / d.y; if (s <= 0) return null;
  const q = add(o, mul(d, s));
  return { p: V(Math.round(q.x * 4) / 4, a.p.y, Math.round(q.z * 4) / 4), n: V(0, 1, 0), part: null };
}
function ladderNormal(a, b) {
  if (Math.abs(b.n.y) < 0.5 && !b.part) return b.n;
  if (Math.abs(a.n.y) < 0.5 && !a.part) return a.n;
  const foot = a.p.y <= b.p.y ? a.p : b.p;
  let best = null;
  for (const bx of sim.boxes) {
    if (bx.top <= foot.y + 1) continue;
    const q = V(clamp(foot.x, bx.minX, bx.maxX), foot.y, clamp(foot.z, bx.minZ, bx.maxZ));
    const dd = hdist(foot, q);
    if (!best || dd < best[0]) {
      let n = V(foot.x - q.x, 0, foot.z - q.z);
      if (Math.hypot(n.x, n.z) < 1e-3) n = V(-1, 0, 0);
      n = Math.abs(n.x) > Math.abs(n.z) ? V(n.x > 0 ? 1 : -1, 0, 0) : V(0, 0, n.z > 0 ? 1 : -1);
      best = [dd, n];
    }
  }
  return best ? best[1] : V(-1, 0, 0);
}
function makeCandidate(a, b) {
  if (game.tool === KIND.ladder) return sim.candidate(KIND.ladder, a.p, V(a.p.x, b.p.y, a.p.z), ladderNormal(a, b));
  if (game.tool === KIND.platform) return sim.candidate(KIND.platform, a.p, a.p, a.n);
  return sim.candidate(game.tool, a.p, b.p);
}
function bpPointerDown(x, y) {
  const p = pick(x, y);
  if (game.erase) {
    if (p?.part) eraseInPlan(p.part);
    else bpSay("Tap a part to erase it");
    return;
  }
  if (!p) return;
  if (game.tool === KIND.platform) {
    const [c, err] = makeCandidate(p, p);
    if (err) { bpSay(err); audio.play("error", 0.5); return; }
    sim.addPlanned(c); refreshGhosts(); drawToolCards(); audio.play("click", 0.7);
    return;
  }
  game.dragA = p; game.dragB = p;
}
function bpPointerMove(x, y) { if (game.dragA) game.dragB = pickEnd(x, y, game.dragA) || game.dragB; }
function bpPointerUp(x, y) {
  const a = game.dragA; if (!a) return;
  const b = pickEnd(x, y, a) || game.dragB;
  game.dragA = game.dragB = null; clearPreview();
  if (!b || dist(a.p, b.p) < 0.3) return;
  const [c, err] = makeCandidate(a, b);
  if (err) { bpSay(err); audio.play("error", 0.5); return; }
  sim.addPlanned(c); refreshGhosts(); drawToolCards();
  audio.play("click", 0.7);
}
function eraseInPlan(part) {
  if (part.fixed) { bpSay("That fire escape belongs to the building"); audio.play("error", 0.5); return; }
  if (!part.built) { sim.remove(part); refreshGhosts(); }
  else { sim.salvage(part); world.syncPart(part); handleEvents(); }
  drawToolCards(); audio.play("creak", 0.4);
}
let previewKey = "";
function clearPreview() { while (preview.children.length) dispose(preview.children.pop()); previewKey = ""; }
function stepBlueprint(dt) {
  let vx = 0, vy = 0;
  if (keys.has("KeyW")) vy += 1; if (keys.has("KeyS")) vy -= 1; if (keys.has("KeyD")) vx += 1; if (keys.has("KeyA")) vx -= 1;
  vx += stick.x; vy += stick.y;
  if (keys.has("ArrowLeft") || keys.has("KeyQ")) game.bpYaw += dt * 1.6;
  if (keys.has("ArrowRight")) game.bpYaw -= dt * 1.6;
  if (keys.has("ArrowUp")) game.bpPitch = clamp(game.bpPitch + dt, 0.1, 1.45);
  if (keys.has("ArrowDown")) game.bpPitch = clamp(game.bpPitch - dt, 0.1, 1.45);
  const fx = Math.sin(game.bpYaw), fz = Math.cos(game.bpYaw), rx = -fz, rz = fx;
  const k = game.bpDist * 0.9 * dt;
  game.bpFocus.x += (fx * vy + rx * vx) * k; game.bpFocus.z += (fz * vy + rz * vx) * k;
  const me = sim.pos;
  game.bpFocus.x = clamp(game.bpFocus.x, me.x - REACH - 6, me.x + REACH + 6);
  game.bpFocus.z = clamp(game.bpFocus.z, me.z - REACH - 6, me.z + REACH + 6);
  game.bpFocus.y = clamp(game.bpFocus.y, 5, 80);
  // hover marker (mouse) and drag preview
  const m = game.mouse;
  game.hover = m && !IS_TOUCH ? (game.dragA ? game.dragB : pick(m.x, m.y)) : (game.dragA ? game.dragB : null);
  marker.visible = !!game.hover;
  if (game.hover) marker.position.set(game.hover.p.x, game.hover.p.y, game.hover.p.z);
  let status = "";
  if (game.dragA && game.dragB) {
    const [c, err] = makeCandidate(game.dragA, game.dragB);
    const key = JSON.stringify([c.a, c.b, c.n, c.poleA, c.poleB, !!err, c.kind]);
    if (key !== previewKey) { clearPreview(); previewKey = key; if (c.length > 0.05 || c.kind === KIND.platform) preview.add(world.partMesh(c, 1, err ? 0xff5a4a : 0xffd25a)); }
    const lenTxt = c.kind === KIND.platform ? "PLATFORM" : `${c.length.toFixed(2)} m`;
    status = err ? `<span class="bad">${esc(lenTxt)} · ${esc(err)}</span>` : `<span class="ok">${esc(lenTxt)} · ${esc(KINDS[c.kind].title)} · release to place</span>`;
  } else if (previewKey) clearPreview();
  game.bpMsgT -= dt;
  if (game.bpMsgT > 0) status = `<span class="bad">${esc(game.bpMsg)}</span>`;
  if (!status) {
    const planned = sim.parts.filter((p) => !p.built && !p.gone).length;
    status = game.erase ? "ERASE: tap a part. Built parts fall off — you get 90% back." : planned ? `${planned} part${planned > 1 ? "s" : ""} planned · ${IS_TOUCH ? "tap BUILD" : "ENTER"} to make ${planned > 1 ? "them" : "it"} real` : `${IS_TOUCH ? "Drag" : "Drag"} from roof to roof to draw a ${KINDS[game.tool].title.toLowerCase()} · ${KINDS[game.tool].blurb}`;
  }
  setHTML($("bpStatus"), status);
  setText($("bpSub"), `· ${money(sim.budget)} · reach ${REACH} m`);
  setHTML($("bpKeys"), "Drag: draw · WASD: move · ←→/right-drag: turn<br>Wheel: zoom · 1–5 tools · X erase · Z undo · C clear<br><b>ENTER: make it real</b> · TAB/ESC: close");
}

// ---------------------------------------------------------------- make it real
function beginBuild() {
  const list = sim.buildPlanned();
  if (!list.length) return;
  sendBuilt(list);
  achieve("first_build");
  world.setGhosts([]);
  game.buildQueue = list; game.buildT = 0; game.buildDur = Math.min(0.75, 3.5 / list.length);
  game.mode = "building";
  startPartBuild(list[0]);
}
function startPartBuild(p) {
  world.addPart(p, 0.01);
  if (p.kind === KIND.beam || p.kind === KIND.walkway) { audio.play("rivet", 0.8); audio.play("weld", 0.5); }
  else if (p.kind === KIND.zip) audio.play("twang", 0.9);
  else { audio.play("rivet", 0.55); audio.play("rung", 0.6); }
}
function growTip(p, e) {
  if (p.kind === KIND.ladder) return V(p.a.x, p.bottom + (p.top - p.bottom) * e, p.a.z);
  if (p.kind === KIND.zip) return p.ropePoint(e);
  if (p.kind === KIND.platform) return add(p.a, mul(p.n, 2 * e));
  return add(p.a, mul(sub(p.b, p.a), e));
}
function stepBuilding(dt) {
  const p = game.buildQueue[0];
  if (!p) { game.mode = "play"; return; }
  game.buildT += dt;
  const k = Math.min(game.buildT / game.buildDur, 1), e = k * k * (3 - 2 * k);
  world.addPart(p, Math.max(e, 0.01));
  world.fx.burst(growTip(p, e), 0xffc060, 6, 4, -14, 0.45);
  if (k >= 1) {
    audio.play(p.kind === KIND.zip ? "zipGrab" : "clang", p.kind === KIND.ladder || p.kind === KIND.platform ? 0.4 : 0.7);
    game.buildQueue.shift(); game.buildT = 0;
    if (game.buildQueue.length) startPartBuild(game.buildQueue[0]);
    else {
      sim.settle();
      const fell = sim.events.filter((x) => x.t === "partFall").length;
      const weak = sim.parts.filter((q) => q.active && q.status === "weak").length;
      game.mode = "play"; game.acc = 0;
      handleEvents();
      if (fell > 0) showHint("Nothing was holding it up. It's gone — and so is the money.");
      else if (weak > 0) showHint("That overhang is too long to carry you. It'll creak, then fail.");
      saveEscape();
    }
  }
}

// ---------------------------------------------------------------- camera
function updateCamera(dt) {
  let target, yaw, pitch, d;
  if (game.mode === "blueprint") { target = game.bpFocus; yaw = game.bpYaw; pitch = game.bpPitch; d = game.bpDist; }
  else if (game.mode === "building") {
    const p = game.buildQueue[0];
    target = p ? (p.kind === KIND.zip ? p.ropePoint(0.5) : p.center) : sim.pos;
    yaw = game.camYaw; pitch = 0.45; d = 11;
  } else if (game.mode === "title") {
    const tw = sim.boxes[sim.level.towerIdx];
    target = V((tw.minX + tw.maxX) / 2, 70, (tw.minZ + tw.maxZ) / 2);
    yaw = game.titleT * 0.03 + 2.6; pitch = 0.1; d = 150;
  } else {
    target = add(sim.pos, V(0, sim.mode === "stagger" || sim.mode === "dead" ? 0.9 : 1.55, 0));
    if (sim.mode === "dead" && sim.deathReason === "street") target = game.camTarget;
    yaw = game.camYaw; pitch = game.camPitch; d = game.camDist;
    if (sim.mode === "zip") d = 6.5;
  }
  const k = Math.min(1, dt * (game.mode === "play" ? 14 : 5));
  game.camTarget = add(game.camTarget, mul(sub(target, game.camTarget), k));
  const look = lookVec(yaw, pitch);
  if (game.mode === "play" || game.mode === "dead" || game.mode === "complete") {
    if (sim.mode !== "wash") { const hit = rayBoxes(game.camTarget, mul(look, -1), sim.solids); if (hit && hit[0] < d + 0.3) d = Math.max(0.6, hit[0] - 0.3); }
  }
  const want = sub(game.camTarget, mul(look, d));
  if (game.mode === "play" || game.mode === "dead") want.y = Math.max(want.y, 0.5);
  game.camPos = add(game.camPos, mul(sub(want, game.camPos), Math.min(1, dt * (game.mode === "play" ? 22 : 6))));
  game.shake = Math.max(0, game.shake - dt * 1.6);
  const sh = game.shake > 0 ? V((Math.random() * 2 - 1) * game.shake * 0.08, (Math.random() * 2 - 1) * game.shake * 0.08, (Math.random() * 2 - 1) * game.shake * 0.08) : V();
  camera.position.set(game.camPos.x + sh.x, game.camPos.y + sh.y, game.camPos.z + sh.z);
  camera.lookAt(game.camTarget.x + sh.x, game.camTarget.y + sh.y, game.camTarget.z + sh.z);
}

// ---------------------------------------------------------------- HUD
function compassTarget() {
  const s = sim, L = s.level;
  if (game.online && !game.onlineRound) return null;
  if (!s.allPieces) {
    let best = null;
    L.pieces.forEach((p, i) => { if (!s.piecesGot[i]) { const d = hdist(p.p, s.pos); if (!best || d < best[0]) best = [d, p.p, p.name]; } });
    return best ? { p: best[1], label: best[2] } : null;
  }
  if (!s.doorBuilt) return { p: L.doorSlot, label: "THE DOOR" };
  return { p: L.doorSlot, label: "EXIT" };
}
/** Small screens get short labels and a one-line checklist so nothing collides. */
function compactHUD() { return window.innerWidth < 640 || window.innerHeight < 520 || (IS_TOUCH && window.innerWidth < 900); }
function updateHUD(dt) {
  setText($("money"), money(sim.budget));
  const short = ["BEAM", "WALK", "LADDER", "ZIP", "LEDGE"];
  const inv = KINDS.map((K, i) => { const n = sim.mods.infinite ? "∞" : sim.available(i); return `<span class="chip ${n === 0 ? "zero" : ""}">${compactHUD() ? short[i] : K.title.replace("WALL ", "")} ${n}</span>`; }).join("");
  setHTML($("inv"), inv);
  setHTML($("powers"), POWERS.map((k, i) => (sim.powerT[i] > 0 ? `<div class="pw" style="color:#${new THREE.Color(...k.color).getHexString()}">${k.title} ${Math.ceil(sim.powerT[i])}s</div>` : "")).join(""));
  const narrow = compactHUD();
  document.body.classList.toggle("online", !!game.online);
  setHTML($("pieces"), narrow ? `<span class="piece got">DOOR PIECES ${sim.piecesGot.filter(Boolean).length}/3</span>` : sim.level.pieces.map((p, i) => `<span class="piece ${sim.piecesGot[i] ? "got" : ""}">${sim.piecesGot[i] ? "✓ " : ""}${p.name}</span>`).join(""));
  const ct = compassTarget();
  if (ct) {
    const dx = ct.p.x - sim.pos.x, dz = ct.p.z - sim.pos.z;
    const ang = Math.atan2(dx, dz) - game.camYaw;
    $("arrow").style.transform = `rotate(${-ang}rad)`;
    setText($("compassText"), `${ct.label} · ${Math.round(Math.hypot(dx, dz))} m`);
    $("compass").style.display = "";
  } else $("compass").style.display = "none";
  // what USE / E / F would do here
  let pr = "";
  if (game.mode === "play" && !game.menu) {
    const gi = sim.gadgetNear(), si = sim.shopNear();
    const key = (k) => (IS_TOUCH ? "USE" : k);
    const stn = sim.stairsNear();
    if (sim.canAssemble) pr = `${key("E")}: build the door`;
    else if (stn) pr = stn[1] ? `${key("E")}: take the stairs down to the street` : `${key("E")}: take the stairs up to the roof`;
    else if (gi !== null) { const g = sim.level.gadgets[gi]; pr = g.kind === G.crate ? `${key("E")}: smash the crate` : `${key("E")}: buy a POWER SODA · ${money(VEND_PRICE)}`; }
    else if (sim.mode === "ground" && extras.nearTaxi(sim.pos)) { const g = taxiGoal(); pr = g ? `${key("E")}: take a taxi to ${g.label} · ${money(sim.mods.infinite ? 0 : TAXI_FARE)}` : ""; }
    else if (sim.mode === "ground" && extras.nearCart(sim.pos)) pr = `${key("E")}: buy a hot dog (speed boost) · ${money(sim.mods.infinite ? 0 : HOTDOG)}`;
    else if (si !== null) { const k = sim.level.shop[si].kind; pr = `${key("F")}: buy a ${KINDS[k].title} · ${money(sim.price(k))}`; }
    else if (sim.mode === "ground" && sim.zipNear(1.0)) pr = `${key("E")}: ride the zip line`;
    else if (sim.mode === "ground") { const L = sim.ladderNear(); if (L && L.bottom < sim.pos.y - 0.3) pr = `${key("E")}: climb down`; else if (L && L.top > sim.pos.y + 0.3) pr = "Walk into the ladder to climb"; }
    else if (sim.mode === "climb") pr = IS_TOUCH ? "Up: climb · up + JUMP: lunge · down: slide · JUMP: let go" : "W climb · W + SPACE lunge · S slide · SPACE jump off";
    else if (sim.mode === "zip") pr = IS_TOUCH ? "JUMP: let go" : "SPACE let go";
  }
  setText($("prompt"), pr);
  $("bUse").classList.toggle("lit", !!pr);
  setText($("timer"), fmtTime(sim.elapsed));
  if (game.hintT > 0) { game.hintT -= dt; if (game.hintT <= 0) $("hint").style.opacity = 0; }
  if (game.popupT > 0) { game.popupT -= dt; if (game.popupT <= 0) $("popup").style.opacity = 0; }
}

// ---------------------------------------------------------------- menus (HTML panels)
let menuButtons = [], menuSel = 0;
function openMenu(name, head, lines, items, extra = "") {
  game.menu = name;
  const panel = $("panel");
  panel.innerHTML = head + (lines?.length ? `<div class="lines">${lines.map((l) => `<p>${esc(l)}</p>`).join("")}</div>` : "") + extra + `<div class="btns ${items.length > 6 ? "two" : ""}" id="menuBtns"></div>`;
  const box = $("menuBtns");
  menuButtons = items.map(([label, fn, cls, sub], i) => {
    const b = document.createElement("button");
    b.className = "btn " + (cls || "");
    b.innerHTML = esc(label) + (sub ? `<small>${esc(sub)}</small>` : "");
    b.onclick = () => { audio.unlock(); audio.play("click", 0.6); fn(); };
    b.onmouseenter = () => { menuSel = i; markSel(); };
    box.appendChild(b);
    return b;
  });
  menuSel = 0; markSel();
  $("menu").classList.remove("hidden");
}
function markSel() { menuButtons.forEach((b, i) => b.classList.toggle("sel", i === menuSel && !IS_TOUCH)); }
function closeMenu() { game.menu = null; $("menu").classList.add("hidden"); }
function menuKey(e) {
  if (e.code === "ArrowDown" || e.code === "KeyS") { menuSel = (menuSel + 1) % menuButtons.length; markSel(); }
  else if (e.code === "ArrowUp" || e.code === "KeyW") { menuSel = (menuSel - 1 + menuButtons.length) % menuButtons.length; markSel(); }
  else if (e.code === "Enter" || e.code === "Space") { e.preventDefault(); menuButtons[menuSel]?.click(); }
  else if (e.code === "Escape") menuBack();
}
let menuBackFn = null;
function menuBack() { const f = menuBackFn; if (f) { audio.play("click", 0.5); f(); } }
function setBack(fn) { menuBackFn = fn; }

function escapePressed() {
  if (game.menu) { menuBack(); return; }
  if (game.mode === "blueprint") { exitBlueprint(false); return; }
  if (game.online) { showRoomMenu(); return; }
  if (game.mode === "play" || game.mode === "dead" || game.mode === "building") showPause();
}

function showTitle() {
  if (game.online) leaveOnline();
  game.mode = "title";
  showHUD(false); $("bpHud").classList.add("hidden");
  world.setBlueprint(false);
  loadSim(null);
  rig.root.visible = false;
  const save = store.get("save", null), best = store.get("best", 0);
  const items = [];
  if (save) items.push(["Continue", () => startEscape(save), "primary", `Checkpoint ${save.checkpoint + 1} · ${save.pieces.filter(Boolean).length}/3 pieces · ${fmtTime(save.elapsed)}`]);
  items.push([save ? "New Game" : "Play", () => { if (save) confirmNew(); else startEscape(null); }, save ? "" : "primary", "Escape the city across the rooftops"]);
  items.push(["Online", () => showOnlineMenu(), "", "Rooms with friends on Mac, iPad and web"]);
  items.push(["How to Play", () => showHelp(() => showTitle())]);
  items.push([`Achievements ${achGot.size}/${ACH.length}`, () => showAchievements()]);
  items.push(["Settings", () => showSettings(() => showTitle())]);
  openMenu("title", `<h1>SKYLINE <span>BLUEPRINT</span></h1><p>Cross the city on the rooftops. The street is off-limits. Draw what you need on the blueprint, then make it real.${best ? ` Best escape: ${fmtTime(best)}.` : ""}</p>`, [], items);
  setBack(null);
}
function confirmNew() {
  openMenu("confirm", "<h2>Start over?</h2><p>Your saved run (checkpoint, pieces and coins) will be replaced.</p>", [], [["Start a new run", () => { store.del("save"); startEscape(null); }, "danger"], ["Back", () => showTitle()]]);
  setBack(() => showTitle());
}
function showPause() {
  openMenu("pause", "<h2>PAUSED</h2>", [], [
    ["Resume", () => closeMenu(), "primary"], ["How to Play", () => showHelp(() => showPause())], ["Settings", () => showSettings(() => showPause())],
    ["Exit to Main Menu", () => { saveEscape(); showTitle(); }, "danger", "Progress is saved at the last checkpoint"],
  ]);
  setBack(() => closeMenu());
}
function showHelp(back) {
  const keysHTML = IS_TOUCH
    ? `<div class="keys"><div><b>Left side</b> — move (stick)</div><div><b>Right side</b> — drag to look</div><div><b>JUMP</b> — jump (again in the air to flip)</div><div><b>USE</b> — buy, smash, grab, build the door</div><div><b>PLAN</b> — open the blueprint</div><div><b>WALK</b> — careful walking on beams</div></div>`
    : `<div class="keys"><div><b>WASD</b> — move</div><div><b>Mouse drag / arrows</b> — look</div><div><b>Space</b> — jump, again to flip</div><div><b>Shift</b> — walk carefully</div><div><b>E</b> — use / grab / smash</div><div><b>F</b> — buy from a street pile</div><div><b>TAB</b> — blueprint</div><div><b>ENTER</b> — make it real</div><div><b>ESC</b> — menu</div><div><b>T / V / O</b> — chat / mic / room (online)</div></div>`;
  openMenu("help", "<h2>How to Play</h2>", [
    "You start on a roof with nothing. Touching the street ends the run, and so does a fall of more than about 7 m.",
    "Coins on the roofs add to your money. Buy steel beams, walkways, ladders, zip lines and wall platforms from the street piles — every purchase costs 20% more.",
    "Open the blueprint to draw parts between roofs, then make them real. Parts need to rest on buildings: a long overhang will creak and fall.",
    "Find the three door pieces on the tallest roofs in the far corners, build the door on the central tower's podium, and walk through it.",
    "Washing machines are checkpoints. Fall, and you come out of the last one — minus 1% of your coins.",
  ], [["Back", back, "primary"]], keysHTML);
  setBack(back);
}
function showSettings(back) {
  const extra = `
    <label>Volume</label><input class="slider" type="range" min="0" max="1" step="0.05" value="${prefs.volume}" id="sVol">
    <label>Music</label><input class="slider" type="range" min="0" max="1" step="0.05" value="${prefs.music}" id="sMus">
    <label>Look speed</label><input class="slider" type="range" min="0.3" max="2.5" step="0.05" value="${prefs.sens}" id="sSens">`;
  const items = [
    [`Shadows: ${prefs.shadows ? "ON" : "off"}`, () => { prefs.shadows = !prefs.shadows; savePrefs(); renderer.shadowMap.enabled = prefs.shadows; scene.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => (m.needsUpdate = true)); }); showSettings(back); }, "", "Turn off if the game feels slow"],
  ];
  if ("Notification" in window) items.push([`System notifications: ${Notification.permission === "granted" ? "ON" : Notification.permission === "denied" ? "blocked" : "off"}`, async () => { try { await Notification.requestPermission(); } catch {} showSettings(back); }, "", "Achievement banners while the game is in the background"]);
  items.push(["Back", back, "primary"]);
  openMenu("settings", "<h2>Settings</h2>", [], items, extra);
  $("sVol").oninput = (e) => { prefs.volume = +e.target.value; audio.setVolumes(prefs.volume, prefs.music); savePrefs(); };
  $("sMus").oninput = (e) => { prefs.music = +e.target.value; audio.setVolumes(prefs.volume, prefs.music); savePrefs(); };
  $("sSens").oninput = (e) => { prefs.sens = +e.target.value; savePrefs(); };
  setBack(back);
}
function showAchievements() {
  const list = ACH.map((a) => { const have = achGot.has(a.id), hidden = a.secret && !have; return `<div class="${have ? "got" : ""}">${have ? "★" : "☆"} ${esc(hidden ? "??? (secret)" : a.title)}<small>${esc(hidden ? "Keep exploring to find this one." : a.desc)}</small></div>`; }).join("");
  openMenu("ach", `<h2>Achievements ${achGot.size}/${ACH.length}</h2><p>Saved in this browser.</p>`, [], [["Back", () => showTitle(), "primary"]], `<div class="ach">${list}</div>`);
  setBack(() => showTitle());
}

// ---------------------------------------------------------------- online
const net = new Net();
const voice = new Voice(() => audio.ctx);
voice.send = (buf) => net.sendBinary(buf);
let partMap = new Map(), myPending = [], chatLines = [], micOn = false, sendT = 0;
net.onVoice = (buf) => { const id = voice.play(buf); const r = remote.get(id); if (r) r.lastVoice = performance.now(); };
net.onClose = () => { if (game.online) { game.online = false; cleanupOnline(); showTitle(); showHint("Lost the connection to the server."); } };
net.onMessage = (o) => onNet(o);

function askName(then) {
  openMenu("name", "<h2>Your name</h2><p>Other players see this above your head.</p>", [], [["Continue", () => {
    const v = $("nameField").value.replace(/[^\p{L}\p{N} _.-]/gu, "").trim().slice(0, 18);
    if (!v) { $("nameField").focus(); return; }
    prefs.name = v; savePrefs(); then();
  }, "primary"], ["Back", () => showTitle()]], `<input class="field" id="nameField" maxlength="18" placeholder="Runner" value="${esc(prefs.name)}" autocomplete="nickname">`);
  setBack(() => showTitle());
  setTimeout(() => $("nameField")?.focus(), 50);
  $("nameField").addEventListener("keydown", (e) => { if (e.key === "Enter") menuButtons[0].click(); e.stopPropagation(); });
}
function showOnlineMenu(note) {
  if (!prefs.name) { askName(() => showOnlineMenu(note)); return; }
  const roomsHTML = `<div class="rooms" id="roomList"><p>Looking for public rooms…</p></div>`;
  openMenu("online", `<h2>Online</h2><p>${note ? `<b style="color:#ff8070">${esc(note)}</b><br>` : ""}Playing as <b>${esc(prefs.name)}</b>. Mac, iPad and web players share the same rooms.</p>`, [], [
    ["Create Public Room", () => withNet(() => net.send({ t: "create", public: true })), "primary", "Anyone can find and join it"],
    ["Create Private Room", () => withNet(() => net.send({ t: "create", public: false })), "", "Only people with the code can join"],
    ["Join", () => { const c = $("codeField").value.toUpperCase().replace(/[^A-Z0-9]/g, ""); if (c.length !== 5) { $("codeField").focus(); return; } withNet(() => net.send({ t: "join", code: c })); }, "", "Type the 5-letter room code above"],
    ["Change Name", () => askName(() => showOnlineMenu())],
    ["Back", () => showTitle()],
  ], `<div class="row" style="margin-bottom:10px"><input class="field" id="codeField" maxlength="5" placeholder="ROOM CODE" autocapitalize="characters" autocomplete="off" style="text-transform:uppercase;letter-spacing:4px"></div>${roomsHTML}`);
  $("codeField").addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") menuButtons[2].click(); });
  setBack(() => showTitle());
  withNet(() => net.send({ t: "list" }));
}
function withNet(f) { if (net.connected) f(); else net.connect(prefs.name || "Runner", f); }
function drawRoomList() {
  const el = $("roomList"); if (!el) return;
  if (!net.publicRooms.length) { el.innerHTML = "<p>No public rooms right now. Make one!</p>"; return; }
  el.innerHTML = "";
  for (const r of net.publicRooms) {
    const b = document.createElement("button"); b.className = "btn";
    b.innerHTML = `${esc(r.name)} <small>${esc(r.code)} · ${r.players}/${r.max} players · ${r.phase === "lobby" ? "in lobby" : "playing"} · ${esc(roomSummary(r.settings))}</small>`;
    b.onclick = () => net.send({ t: "join", code: r.code });
    el.appendChild(b);
  }
}
setInterval(() => { if (game.menu === "online" && net.connected) net.send({ t: "list" }); }, 4000);

function onNet(o) {
  switch (o.t) {
    case "rooms": net.publicRooms = o.rooms || []; drawRoomList(); break;
    case "error": if (game.online) addChat("· " + o.msg, "#ff9a8a"); else showOnlineMenu(o.msg); break;
    case "joined": {
      net.code = o.code; net.myId = o.you ?? net.myId; net.owner = o.owner; net.isPublic = o.public; net.roomName = o.name;
      net.settings = o.settings || {}; net.phase = o.phase || "lobby";
      for (const r of remote.values()) removeRemote(r);
      remote.clear(); chatLines = [];
      for (const pd of o.players || []) { if (pd.id === net.myId) myColorIdx = pd.color || 0; addRemote(pd); }
      game.online = true;
      achieve("online");
      history.replaceState(null, "", `?join=${net.code}`);
      enterLobby();
      for (const pd of o.parts || []) applyBuild(pd);
      addChat(`· Joined room ${net.code}. ${IS_TOUCH ? "CHAT to talk, MIC for voice." : "T to chat, V for your mic, O for the room menu."}`, "#9fe6ff");
      break;
    }
    case "joinedRoom": { const r = addRemote(o.player); if (r) { addChat(`· ${r.name} joined${r.platform === "ipad" ? " (iPad)" : r.platform === "web" ? " (web)" : ""}`, "#9fe6ff"); audio.play("ding", 0.4); } break; }
    case "left": {
      const r = remote.get(o.id); if (r) { removeRemote(r); remote.delete(o.id); addChat(`· ${r.name} left`, "#c0c0cc"); }
      if (o.owner !== undefined && o.owner !== net.owner) { net.owner = o.owner; if (net.amOwner) addChat(`· You're the room owner now. ${IS_TOUCH ? "Tap MENU" : "Press O"} for modes.`, "#ffd86b"); }
      updateRoomInfo();
      break;
    }
    case "settings":
      net.settings = o.settings; net.isPublic = o.public ?? net.isPublic;
      if (game.menu === "room") showRoomMenu(); else addChat(`· Modes: ${roomSummary(net.settings)} · ${net.isPublic ? "public" : "private"}`, "#ffd86b");
      updateRoomInfo();
      break;
    case "start": net.settings = o.settings; net.phase = "playing"; startOnlineRound(); break;
    case "lobby": net.phase = "lobby"; enterLobby(); addChat("· Back to the lobby.", "#9fe6ff"); break;
    case "state": {
      const r = remote.get(o.id); if (!r || !o.p) return;
      r.target = V(o.p[0], o.p[1], o.p[2]); r.targetYaw = o.yaw || 0;
      if (Number.isInteger(o.m) && MODE_LIST[o.m]) r.mode = MODE_LIST[o.m];
      if (o.v?.length >= 3) { r.vel = V(o.v[0], o.v[1], o.v[2]); if (o.v.length >= 4) r.flipT = o.v[3]; }
      if (!r.seen) { r.seen = true; r.pos = { ...r.target }; r.yaw = r.targetYaw; }
      break;
    }
    case "build": applyBuild(o.part); break;
    case "erase": {
      const lid = partMap.get(o.id); partMap.delete(o.id);
      const part = lid !== undefined ? sim.part(lid) : null;
      if (part && part.active) { sim.startFall(part); sim.settle(); handleEvents(); }
      break;
    }
    case "died": { const r = remote.get(o.id); if (r) addChat(`· ${r.name} fell${net.phase === "playing" ? " — back to the lobby" : ""}`, "#ff9a8a"); break; }
    case "won": {
      const who = o.id === net.myId ? "You" : remote.get(o.id)?.name || "Someone";
      addChat(`★ ${who} escaped in ${fmtTime(o.time || 0)}!`, "#ffd25a");
      if (o.id === net.myId) achieve("win"); else bigPopup(`${who.toUpperCase()} ESCAPED!`, "#ffd25a");
      break;
    }
    case "mute": { const r = remote.get(o.id); if (r) { r.muted = o.muted; updateRoomInfo(); } break; }
    case "chat": {
      const r = remote.get(o.id), me = o.id === net.myId;
      const col = "#" + new THREE.Color(PLAYER_TINTS[(me ? myColor() : r?.color ?? 7) % 8]).lerp(new THREE.Color(0xffffff), 0.45).getHexString();
      addChat(`${me ? prefs.name : r?.name || "?"}: ${o.text}`, col);
      audio.play("click", 0.5);
      break;
    }
  }
}
let myColorIdx = 0;
function myColor() { return myColorIdx; }
function addRemote(pd) {
  if (!pd || pd.id === net.myId) return null;
  const r = { id: pd.id, name: pd.name || "Runner", platform: pd.platform || "mac", muted: pd.muted ?? true, color: pd.color || 0,
    pos: V(), target: V(), vel: V(), yaw: 0, targetYaw: 0, mode: "ground", runPhase: 0, climbPhase: 0, flipT: 0, seen: false, lastVoice: 0 };
  r.rig = new Rig(PLAYER_TINTS[r.color % 8]);
  r.tag = nameSprite(r.name + (r.platform === "ipad" ? " ▭" : ""), PLAYER_TINTS[r.color % 8]);
  r.tag.position.y = 2.25; r.rig.root.add(r.tag);
  r.rig.root.visible = false;
  scene.add(r.rig.root);
  remote.set(r.id, r);
  updateRoomInfo();
  return r;
}
function removeRemote(r) { scene.remove(r.rig.root); dispose(r.rig.root); }
function updateRemotes(dt) {
  const now = performance.now();
  for (const r of remote.values()) {
    if (!r.seen) continue;
    const pred = add(r.target, mul(r.vel, 0.05));
    const k = Math.min(1, 12 * dt);
    if (dist(r.pos, pred) > 8) r.pos = { ...pred }; else r.pos = add(r.pos, mul(sub(pred, r.pos), k));
    let dy = r.targetYaw - r.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
    r.yaw += dy * k;
    r.runPhase += Math.hypot(r.vel.x, r.vel.z) * dt * (2 * Math.PI / 1.7);
    r.climbPhase += Math.abs(r.vel.y) * dt;
    if (r.flipT > 0) r.flipT = Math.max(0, r.flipT - dt);
    r.rig.pose(r, dt);
    r.rig.root.visible = r.mode !== "wash" && game.mode !== "blueprint";
    const talking = !r.muted && now - r.lastVoice < 350;
    r.tag.material.opacity = talking ? 1 : 0.85;
    r.tag.scale.set(talking ? 2.7 : 2.4, talking ? 0.5 : 0.45, 1);
  }
  declutterTags();
}
/// Name tags draw on top of everything, so when players bunch up, stack the tags instead of
/// letting the names print over each other. Nearest player keeps the lowest slot.
const _tv = new THREE.Vector3();
function declutterTags() {
  const tags = [];
  for (const r of remote.values()) {
    if (!r.tag) continue;
    r.tag.position.y = 2.25; r.tag.visible = !!r.seen && r.rig.root.visible;
    if (!r.tag.visible) continue;
    r.tag.getWorldPosition(_tv);
    tags.push({ r, d: _tv.distanceTo(camera.position) });
  }
  tags.sort((a, b) => a.d - b.d);
  const placed = [], W = window.innerWidth, H = window.innerHeight;
  const unitPx = H / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  for (const t of tags) {
    const sx = t.r.tag.scale.x, sy = t.r.tag.scale.y;
    let ok = false;
    for (let k = 0; k < 4 && !ok; k++) {
      t.r.tag.position.y = 2.25 + k * sy * 1.15;
      t.r.tag.getWorldPosition(_tv); _tv.project(camera);
      if (_tv.z > 1) { ok = true; break; } // behind the camera — nothing to collide with
      const px = (_tv.x + 1) / 2 * W, py = (1 - _tv.y) / 2 * H, k2 = unitPx / Math.max(0.5, t.d);
      const rect = { l: px - sx * k2 * 0.42, r: px + sx * k2 * 0.42, t: py - sy * k2 * 0.42, b: py + sy * k2 * 0.42 };
      if (!placed.some((q) => rect.l < q.r && rect.r > q.l && rect.t < q.b && rect.b > q.t)) { placed.push(rect); ok = true; }
    }
    if (!ok) { t.r.tag.position.y = 2.25; t.r.tag.visible = false; }
  }
}
/// Everyone starts on the same roof — spread out a little so runners don't stand inside each other.
function spreadStart() {
  const k = myColorIdx % 8;
  const dx = [0, 1.2, -1.2, 2.4, -2.4, 1.2, -1.2, 0][k], dz = [0, 0, 0, 0, 0, -1.4, -1.4, -1.4][k];
  const p = V(sim.pos.x + dx, sim.pos.y, sim.pos.z + dz);
  if (sim.findGround(p.x, p.z, p.y, 0.05, 0.05) && !sim.blocked(p)) { sim.pos = p; game.camTarget = add(p, V(0, 1.55, 0)); }
}
function enterLobby() {
  if (!game.loading) { withLoading(() => enterLobby()); return; }
  closeMenu();
  game.onlineRound = false;
  loadSim(null);
  sim.mods.infinite = true;
  spreadStart();
  partMap.clear(); myPending = [];
  game.mode = "play";
  showHUD(true);
  $("bChat").classList.remove("hidden"); $("bMic").classList.remove("hidden");
  fadeIn();
  $("death").style.opacity = 0;
  for (const r of remote.values()) { r.rig.root.visible = r.seen; }
  bigPopup(`LOBBY · ROOM ${net.code}`, "#80e8ff");
  showHint(net.amOwner ? `You own this room. ${IS_TOUCH ? "Tap MENU" : "Press O"} to set the modes and start a round. Build anything here — it's free.` : "Lobby: build anything for free. Waiting for the owner to start a round.", 7);
  updateRoomInfo(); drawChat();
}
function startOnlineRound() {
  if (!game.loading) { withLoading(() => startOnlineRound()); return; }
  closeMenu();
  game.onlineRound = true;
  loadSim(null);
  const [m, bonus] = roomMods(net.settings);
  sim.mods = m; sim.bonus = bonus;
  spreadStart();
  world.setNight(!!net.settings.night); world.setFog(!!net.settings.fog);
  partMap.clear(); myPending = [];
  game.mode = "play";
  showHUD(true); fadeIn();
  $("death").style.opacity = 0;
  bigPopup(`ROUND START · ${roomSummary(net.settings)}`, "#ffd86b");
  showHint("First one through the escape door wins. Fall and you're back in the lobby.", 6);
  audio.play("piece", 0.7);
  updateRoomInfo();
}
function applyBuild(pd) {
  if (!pd) return;
  if (pd.by === net.myId) { if (myPending.length) partMap.set(pd.id, myPending.shift()); return; }
  if (!Array.isArray(pd.a) || !Array.isArray(pd.b) || !Array.isArray(pd.n) || !KINDS[pd.k]) return;
  const p = new Part(sim.nextId++, pd.k, V(...pd.a), V(...pd.b));
  p.n = V(...pd.n); p.poleA = !!pd.pa; p.poleB = !!pd.pb; p.built = true;
  if (!sim.mods.infinite) sim.owned[pd.k]++;
  sim.parts.push(p); world.addPart(p);
  sim.settle(); handleEvents();
  partMap.set(pd.id, p.id);
}
function sendBuilt(list) {
  if (!game.online) return;
  for (const p of list) { myPending.push(p.id); net.send({ t: "build", part: { k: p.kind, a: [p.a.x, p.a.y, p.a.z], b: [p.b.x, p.b.y, p.b.z], n: [p.n.x, p.n.y, p.n.z], pa: p.poleA, pb: p.poleB } }); }
}
function sendErase(localId) {
  if (!game.online) return;
  for (const [sid, lid] of partMap) if (lid === localId) { partMap.delete(sid); net.send({ t: "erase", id: sid }); break; }
}
function updateNet(dt) {
  if (!game.online) return;
  sendT -= dt;
  if (sendT <= 0) {
    sendT = 1 / 15;
    net.send({ t: "state", p: [sim.pos.x, sim.pos.y, sim.pos.z], yaw: sim.yaw, m: Math.max(0, MODE_LIST.indexOf(sim.mode)), v: [sim.vel.x, sim.vel.y, sim.vel.z, sim.flipT] });
  }
  updateRemotes(dt);
}
function updateRoomInfo() {
  const el = $("roomInfo");
  if (!game.online) { el.classList.add("hidden"); return; }
  el.classList.remove("hidden");
  const names = [`${esc(prefs.name)} (you)${net.amOwner ? " · OWNER" : ""}${micOn ? " · mic on" : ""}`];
  for (const r of remote.values()) names.push(`${esc(r.name)}${r.platform === "ipad" ? " (iPad)" : r.platform === "web" ? " (web)" : ""}${r.id === net.owner ? " · OWNER" : ""}${r.muted ? "" : " · mic on"}`);
  setHTML(el, `ROOM <b>${esc(net.code)}</b> · ${net.isPublic ? "public" : "private"}<br>${net.phase === "playing" && game.onlineRound ? "ROUND · " + esc(roomSummary(net.settings)) : "LOBBY"}<br>${names.join("<br>")}`);
}
function addChat(s, color) { chatLines.push({ s, color, t: performance.now() }); if (chatLines.length > 30) chatLines.shift(); drawChat(); }
function drawChat() {
  const el = $("chat"); el.innerHTML = "";
  if (!game.online) return;
  for (const l of chatLines.slice(compactHUD() ? -5 : -8)) { const d = document.createElement("div"); d.textContent = l.s; d.style.color = l.color; d.dataset.t = l.t; el.appendChild(d); }
}
setInterval(() => { const now = performance.now(); for (const d of $("chat").children) d.style.opacity = now - +d.dataset.t > 20000 ? 0.0 : 1; }, 1000);
function openChat() {
  if (!game.online) return;
  $("chatBox").classList.remove("hidden");
  const inp = $("chatInput"); inp.value = ""; inp.focus();
}
function closeChat() { $("chatBox").classList.add("hidden"); $("chatInput").blur(); }
$("chatInput").addEventListener("keydown", (e) => {
  e.stopPropagation();
  if (e.key === "Enter") {
    const t = e.target.value.trim().slice(0, 160);
    if (t) { net.send({ t: "chat", text: t }); achieve("chat"); }
    closeChat();
  } else if (e.key === "Escape") closeChat();
});
$("chatInput").addEventListener("blur", () => setTimeout(closeChat, 100));
async function toggleMic() {
  if (!game.online) return;
  audio.unlock();
  if (micOn) {
    micOn = false; voice.stop(); net.send({ t: "mute", muted: true });
    addChat("· Mic off.", "#c0c0cc");
  } else {
    const ok = await voice.start();
    if (!ok) { addChat("· Couldn't use the microphone. Allow it in your browser's settings for this site.", "#ff9a8a"); return; }
    micOn = true; net.send({ t: "mute", muted: false });
    addChat("· Mic on — everyone in the room can hear you.", "#9fe6ff");
    achieve("mic");
  }
  setText($("bMic"), micOn ? "MIC ON" : "MIC OFF"); $("bMic").classList.toggle("lit", micOn);
  updateRoomInfo();
}
function showRoomMenu() {
  const s = net.settings, on = (b) => (b ? "ON" : "off");
  const tog = (k) => () => net.send({ t: "settings", [k]: !s[k] });
  const items = [["Resume", () => closeMenu(), "primary"]];
  if (net.amOwner) {
    items.push(net.phase === "playing" ? ["Back to Lobby (everyone)", () => net.send({ t: "lobby" }), "", "Ends the round"] : ["Start Round", () => net.send({ t: "start" }), "primary", "Everyone races to escape"]);
    const diffs = ["easy", "medium", "hard", "master"];
    items.push([`Difficulty: ${String(s.difficulty || "medium").toUpperCase()}`, () => net.send({ t: "settings", difficulty: diffs[(diffs.indexOf(s.difficulty) + 1) % 4] })]);
    items.push([`Speed: ${on(s.speed)}`, tog("speed")], [`Low gravity: ${on(s.lowGravity)}`, tog("lowGravity")], [`Night: ${on(s.night)}`, tog("night")],
      [`Fog: ${on(s.fog)}`, tog("fog")], [`One-hit falls: ${on(s.oneHit)}`, tog("oneHit")], [`Coin rush: ${on(s.coinRush)}`, tog("coinRush")],
      [`Room: ${net.isPublic ? "PUBLIC" : "PRIVATE"}`, () => net.send({ t: "settings", public: !net.isPublic })]);
  }
  items.push([micOn ? "Mic: ON (tap to mute)" : "Mic: off", () => { toggleMic().then(() => game.menu === "room" && showRoomMenu()); }]);
  items.push(["Chat", () => { closeMenu(); openChat(); }]);
  items.push(["Copy Room Link", () => copyLink()]);
  items.push(["Settings", () => showSettings(() => showRoomMenu())]);
  items.push(["Leave Room", () => { leaveOnline(); showTitle(); }, "danger"]);
  openMenu("room", `<h2>Room ${esc(net.code)}</h2><p>${net.amOwner ? "You own this room." : "The owner sets the modes."} ${esc(roomSummary(s))} · ${net.isPublic ? "public" : "private"}</p>`, [], items);
  setBack(() => closeMenu());
}
async function copyLink() {
  const url = `${location.origin}/r/${net.code}`;
  try { await navigator.clipboard.writeText(url); addChat(`· Copied ${url}`, "#9fe6ff"); }
  catch { addChat(`· Room link: ${url}`, "#9fe6ff"); }
  if (navigator.share && IS_TOUCH) { try { await navigator.share({ title: "Skyline Blueprint room", url }); } catch {} }
}
function cleanupOnline() {
  for (const r of remote.values()) removeRemote(r);
  remote.clear(); chatLines = []; drawChat();
  if (micOn) { micOn = false; voice.stop(); }
  setText($("bMic"), "MIC OFF"); $("bMic").classList.remove("lit");
  $("bChat").classList.add("hidden"); $("bMic").classList.add("hidden");
  game.onlineRound = false;
  updateRoomInfo();
  history.replaceState(null, "", location.pathname);
}
function leaveOnline() {
  if (!game.online) return;
  net.send({ t: "leave" });
  net.disconnect();
  game.online = false;
  cleanupOnline();
}

// ---------------------------------------------------------------- delivery jobs: grab a package on the street, race it to a rooftop
const job = { phase: null, pick: null, drop: null, t: 0, limit: 0, reward: 0, cool: 6, streak: 0 };
const jobRoot = new THREE.Group(); world.real.add(jobRoot);
const pkg = new THREE.Group();
{
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.45, 0.45), new THREE.MeshStandardMaterial({ color: 0xb98a52, roughness: 0.9 }));
  const tape = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.47, 0.1), new THREE.MeshStandardMaterial({ color: 0xe8d9a0, roughness: 0.6 }));
  pkg.add(box, tape);
}
const beamMat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, fog: false });
const pickBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 60, 16, 1, true), beamMat(0x74e0ff)); pickBeam.position.y = 30;
const pickNode = new THREE.Group(); pickNode.add(pkg, pickBeam); jobRoot.add(pickNode);
const dropBeam = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 120, 20, 1, true), beamMat(0x6dff9a)); dropBeam.position.y = 60;
const dropRing = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.08, 8, 40), new THREE.MeshBasicMaterial({ color: 0x6dff9a })); dropRing.rotation.x = Math.PI / 2; dropRing.position.y = 0.08;
const dropNode = new THREE.Group(); dropNode.add(dropBeam, dropRing); jobRoot.add(dropNode);
const carried = pkg.clone(); carried.scale.setScalar(0.7); carried.visible = false; rig.chest.add(carried); carried.position.set(0, 0.35, 0.28);
pickNode.visible = dropNode.visible = false;

function newJob() {
  const L = sim.level;
  let pick = null;
  for (let k = 0; k < 40 && !pick; k++) {
    const bl = L.blocks[Math.floor(Math.random() * L.blocks.length)], side = Math.floor(Math.random() * 4), u = 0.1 + Math.random() * 0.8;
    const p = [V(bl.x + bl.w * u, 0.18, bl.z - 2.2), V(bl.x + bl.w + 2.2, 0.18, bl.z + bl.d * u), V(bl.x + bl.w * u, 0.18, bl.z + bl.d + 2.2), V(bl.x - 2.2, 0.18, bl.z + bl.d * u)][side];
    const d = hdist(p, sim.pos);
    if (d < 12 || d > 80 || sim.blocked(p)) continue;
    pick = p;
  }
  if (!pick) return false;
  let drop = null;
  for (let k = 0; k < 60 && !drop; k++) {
    const i = Math.floor(Math.random() * sim.boxes.length), b = sim.boxes[i];
    if (i === L.towerIdx || b.top > 75 || b.w < 6 || b.d < 6) continue;
    const p = V(b.minX + 2 + Math.random() * (b.w - 4), b.top, b.minZ + 2 + Math.random() * (b.d - 4));
    const d = hdist(p, pick);
    if (d < 35 || d > 160 || sim.blocked(p)) continue;
    const g = sim.findGround(p.x, p.z, p.y + 0.05, 0.1, 0.1);
    if (!g || Math.abs(g.y - b.top) > 0.01) continue;
    drop = p;
  }
  if (!drop) return false;
  const d = hdist(pick, drop);
  Object.assign(job, { phase: "pick", pick, drop, reward: Math.round((60 + d * 1.1 + drop.y * 2.5) / 5) * 5, limit: Math.round(40 + d / 3.5 + drop.y / 2.5), t: 0 });
  pickNode.position.set(pick.x, pick.y, pick.z);
  dropNode.position.set(drop.x, drop.y, drop.z);
  pickNode.visible = true; dropNode.visible = false;
  showHint(`New delivery job! Grab the package on the street (blue beam) — ${money(job.reward)} if you get it to the roof in time.`, 6);
  audio.play("ding", 0.6);
  return true;
}
function endJob(cool) { job.phase = null; job.cool = cool; pickNode.visible = dropNode.visible = false; carried.visible = false; $("job").classList.add("hidden"); }
function stepJob(dt) {
  const el = $("job");
  if (game.online || game.mode === "title" || game.mode === "complete") { if (job.phase) endJob(4); return; }
  if (game.mode === "blueprint") return;
  if (!job.phase) { job.cool -= dt; if (job.cool <= 0) { if (!newJob()) job.cool = 3; } return; }
  const t = performance.now() / 1000;
  pkg.rotation.y = t * 1.5; pkg.position.y = 0.6 + Math.sin(t * 3) * 0.1;
  dropRing.scale.setScalar(1 + Math.sin(t * 4) * 0.08);
  const target = job.phase === "pick" ? job.pick : job.drop;
  const dx = target.x - sim.pos.x, dz = target.z - sim.pos.z;
  $("jobArrow").style.transform = `rotate(${-(Math.atan2(dx, dz) - game.camYaw)}rad)`;
  el.classList.remove("hidden");
  if (job.phase === "pick") {
    el.className = "pick";
    setText($("jobText"), `PACKAGE ${Math.round(Math.hypot(dx, dz))} m · pays ${money(job.reward)}`);
    if (hdist(sim.pos, job.pick) < 1.6 && Math.abs(sim.pos.y - job.pick.y) < 1.2 && game.mode === "play") {
      job.phase = "drop"; job.t = job.limit;
      pickNode.visible = false; dropNode.visible = true; carried.visible = true;
      audio.play("piece", 0.6); bigPopup("PACKAGE PICKED UP", "#74e0ff");
      showHint(`Deliver it to the green beam on the roof — ${job.limit} seconds!`, 5);
    }
  } else {
    if (game.mode === "play" || game.mode === "building") job.t -= dt;
    const left = Math.max(0, job.t);
    el.className = left < 10 ? "hurry" : "";
    setText($("jobText"), `DELIVER ${Math.round(Math.hypot(dx, dz))} m ▲${Math.max(0, Math.round(job.drop.y - sim.pos.y))} · ${fmtTime(left)} · ${money(job.reward)}`);
    if (hdist(sim.pos, job.drop) < 1.8 && Math.abs(sim.pos.y - job.drop.y) < 0.8 && sim.mode === "ground") {
      job.streak++;
      const bonus = job.streak >= 3 ? Math.round(job.reward * 0.25) : 0;
      sim.bonus += job.reward + bonus;
      audio.play("register", 0.9); audio.play("victory", 0.4);
      bigPopup(`DELIVERED! +${money(job.reward + bonus)}`, "#6dff9a");
      if (bonus) showHint(`${job.streak} in a row — streak bonus ${money(bonus)}!`);
      world.fx.burst(add(sim.pos, V(0, 1, 0)), 0x6dff9a, 40, 4, -6, 0.9);
      achBump("deliveries", "courier", 5);
      endJob(4);
    } else if (job.t <= 0) {
      job.streak = 0;
      audio.play("error", 0.6); bigPopup("TOO LATE — PACKAGE LOST", "#ff8070");
      endJob(6);
    }
  }
}

// ---------------------------------------------------------------- minimap + first-minutes checklist
let mapT = 0;
function drawMinimap() {
  mapT -= 1; if (mapT > 0) return; mapT = 2; // every other frame is plenty
  const marks = [];
  sim.level.pieces.forEach((p, i) => { if (!sim.piecesGot[i]) marks.push({ p: p.p, color: ["#66e0ff", "#ffb347", "#c58bff"][i], size: 6, pin: true }); });
  if (sim.allPieces) marks.push({ p: sim.level.doorSlot, color: "#ffd25a", size: 7, pin: true });
  if (sim.washerTouched) { const w = sim.level.washers[sim.washerIndex]; marks.push({ p: w.p, color: "#6dff9a", size: 4 }); }
  for (const t of extras.taxis) marks.push({ p: t.p, color: "#f5c518", size: 2.5 });
  if (job.phase) marks.push({ p: job.phase === "pick" ? job.pick : job.drop, color: job.phase === "pick" ? "#74e0ff" : "#6dff9a", size: 6, pin: true });
  for (const r of remote.values()) if (r.seen) marks.push({ p: r.pos, color: "#" + new THREE.Color(PLAYER_TINTS[r.color % 8]).getHexString(), size: 4 });
  minimap.draw(sim, game.camYaw, marks);
}
const TUT = [
  ["Climb the fire escape (walk into it)", () => sim.pos.y > 10 || store.get("tut.0", false)],
  ["Grab 10 coins", () => sim.coinsTaken.filter(Boolean).length >= 10],
  ["Buy a part from a street pile", () => sim.purchases > 0],
  ["Plan & build a part (TAB, then ENTER)", () => sim.parts.some((p) => p.built && !p.fixed)],
  ["Touch a washing machine to save", () => sim.washerTouched],
  ["Deliver a package", () => store.get("achc.deliveries", 0) > 0],
];
let tutT = 0;
function stepTutorial(dt) {
  const el = $("tutorial");
  if (game.online || store.get("tutDone", false) || game.mode === "blueprint") { el.classList.add("hidden"); return; }
  tutT -= dt; if (tutT > 0) return; tutT = 0.5;
  const done = TUT.map(([, f]) => f());
  if (done[0]) store.set("tut.0", true);
  if (done.every(Boolean)) { store.set("tutDone", true); bigPopup("YOU KNOW THE CITY NOW", "#ffd25a"); audio.play("victory", 0.5); el.classList.add("hidden"); return; }
  el.classList.remove("hidden");
  const label = (t) => esc(padWords(t.replace("(TAB, then ENTER)", IS_TOUCH ? "(PLAN, then BUILD)" : "(TAB, then ENTER)")));
  if (compactHUD()) { const i = done.indexOf(false); setHTML(el, `<b>NEXT (${i + 1}/${TUT.length})</b>${label(TUT[i][0])}`); return; }
  setHTML(el, `<b>GETTING STARTED</b>` + TUT.map(([t], i) => `<div class="${done[i] ? "done" : ""}">${done[i] ? "✓" : "○"} ${esc(padWords(t.replace("(TAB, then ENTER)", IS_TOUCH ? "(PLAN, then BUILD)" : "(TAB, then ENTER)")))}</div>`).join(""));
}

// ---------------------------------------------------------------- main loop
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  tick(dt);
  renderer.render(scene, camera);
}
function tick(dt) {
  document.body.classList.toggle("bp", game.mode === "blueprint");
  const paused = !!game.menu && !game.online && game.mode !== "title";
  if (game.mode === "title") game.titleT += dt;
  if (!paused && game.mode !== "title" && game.mode !== "complete") {
    if (game.mode === "play" && !game.menu) {
      if (keys.has("ArrowLeft")) game.camYaw += dt * 2.2;
      if (keys.has("ArrowRight")) game.camYaw -= dt * 2.2;
      if (keys.has("ArrowUp")) game.camPitch = clamp(game.camPitch - dt * 1.2, -0.5, 1.25);
      if (keys.has("ArrowDown")) game.camPitch = clamp(game.camPitch + dt * 1.2, -0.5, 1.25);
    }
    game.acc += dt;
    const h = 1 / 120;
    let first = true;
    while (game.acc >= h) {
      let inp = game.mode === "play" && !game.menu ? currentInput() : NO_INPUT;
      if (!first) inp = { ...inp, jumpPressed: false, grabPressed: false };
      first = false;
      sim.step(h, inp);
      game.acc -= h;
    }
    jumpEdge = false; grabEdge = false;
    handleEvents();
    achTick();
    if (game.mode === "dead") { game.deadT += dt; if (game.deadT > (game.online || sim.deathReason === "car" ? 1.8 : 2.8)) washRespawn(); }
    if (game.assembleT >= 0) stepAssemble(dt);
    if (game.mode === "blueprint") stepBlueprint(dt);
    if (game.mode === "building") stepBuilding(dt);
    stepJob(dt);
    updateNet(dt);
  } else { jumpEdge = false; grabEdge = false; if (game.online) updateNet(dt); }
  updateCamera(dt);
  rig.pose(sim, game.mode === "blueprint" || paused ? 0 : dt);
  rig.root.visible = game.mode !== "title" && sim.mode !== "wash" && !(sim.mode === "exit" && sim.exitT > 1.2);
  world.update(dt, performance.now() / 1000, game.mode === "blueprint" ? game.bpFocus : game.mode === "title" ? game.camTarget : sim.pos);
  street.update(dt, performance.now() / 1000, sim.pos);
  if (game.mode !== "title") {
    extras.update(dt, performance.now() / 1000, sim.pos);
    drawMinimap();
    stepTutorial(dt);
  }
  facades.update(dt, game.mode === "title" ? game.camTarget : game.mode === "blueprint" ? game.bpFocus : sim.pos);
  if (game.mode !== "title") updateHUD(dt);
}
function achTick() {
  if (game.mode !== "play") return;
  if (sim.mode === "ground") {
    if (game.achTallest < 0) game.achTallest = Math.max(...sim.boxes.map((b) => b.top));
    if (sim.pos.y > game.achTallest - 0.6) achieve("top");
  }
  if (!(game.online && !game.onlineRound) && sim.budget < 5) achieve("broke");
}

// ---------------------------------------------------------------- start
window.addEventListener("pointerdown", () => audio.unlock(), { capture: true });
document.addEventListener("visibilitychange", () => { if (document.hidden && game.mode === "play" && !game.online && !game.menu) showPause(); });
requestAnimationFrame((t) => { last = t; requestAnimationFrame(frame); });
setTimeout(() => { $("loadBar").firstElementChild.style.width = "100%"; setTimeout(() => $("loading").classList.add("gone"), 250); }, 200);
const joinCode = new URLSearchParams(location.search).get("join");
showTitle();
if (joinCode && /^[A-Za-z0-9]{5}$/.test(joinCode)) {
  const go = () => withNet(() => net.send({ t: "join", code: joinCode.toUpperCase() }));
  if (prefs.name) go(); else askName(go);
}
window.__sb = { game, job, extras, get sim() { return sim; }, world, net, startEscape, enterBlueprint, exitBlueprint, beginBuild, camera };
