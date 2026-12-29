// ZOMBIE ESCAPE (3D): 8 people run down a ruined city street to a rescue helicopter while a zombie horde chases
// them and more zombies wait between wrecked cars. A bitten runner turns into a zombie and joins the hunt. People can
// punch a zombie away. Who reaches the chopper first? Animated CC0 models (Quaternius, Kenney cars). ~50 s.
import * as THREE from "three";
import * as CANNON from "cannon-es";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as K from "./kit.js";

const GO = 2.8, HALF = 6, PAD = -185, HUMANS = ["woman1", "woman2", "adventurer", "swat", "business", "man", "suit", "ninja1", "soldier", "astronaut", "character"];
const NAMES = ["Mia", "Leo", "Zara", "Kai", "Ruby", "Ace", "Luna", "Rex", "Sam", "Ivy", "Jay", "Nora"];
const ZMODELS = ["monsters/zombie1", "monsters/zombie2", "monsters/skeleton"];
let S, people = [], zombies = [], cars = [], heli, rotor, popups = [], winner = null, winT = 0, endT = null, done = false;
let camMode = 0, camUntil = 0, focus = null, growlT = 0, blood, dust;

function box(x, y, z, w, h, d, color, phys = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), K.mat(color, 0.9)); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; S.scene.add(m);
  if (phys) S.world.addBody(new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)), position: new CANNON.Vec3(x, y, z) }));
  return m;
}

async function zombie(x, z, active, name = "", from = null) {
  const a = await K.actor(S, `/assets/${from || ZMODELS[Math.floor(S.rng() * ZMODELS.length)]}.glb`, { height: 1.75 + S.rng() * 0.15, name, color: "#7bff6a" });
  a.b = new CANNON.Body({ mass: 1, shape: new CANNON.Sphere(0.35), position: new CANNON.Vec3(x, 0.35, z), fixedRotation: true });
  S.world.addBody(a.b);
  Object.assign(a, { active, speed: active ? 3.1 + S.rng() * 0.7 + (S.rng() < 0.2 ? 0.45 : 0) : 2.6 + S.rng() * 0.8, stun: 0, z: true });
  a.obj.rotation.y = active ? Math.PI : S.rng() * 6;
  zombies.push(a);
  return a;
}

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 55, sky: ["#2a1a4a", "#8a3a6a", "#ff9a5a"], fog: [0x6a3a5a, 25, 110], shadow: 20 });
  S.world.defaultContactMaterial.friction = 0;
  S.scene.children.find((o) => o.isHemisphereLight).intensity = 0.8;
  S.world.addBody(new CANNON.Body({ mass: 0, shape: new CANNON.Plane(), quaternion: new CANNON.Quaternion().setFromEuler(-Math.PI / 2, 0, 0) }));
  const road = K.canvasTex(256, 512, (x, w, h) => { x.fillStyle = "#3a3a40"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { x.fillStyle = `rgba(255,255,255,${S.rng() * 0.05})`; x.fillRect(S.rng() * w, S.rng() * h, 2, 2); }
    x.fillStyle = "#e8d070"; for (let y = 0; y < h; y += 64) x.fillRect(w / 2 - 4, y, 8, 36); });
  road.wrapS = road.wrapT = THREE.RepeatWrapping; road.repeat.set(1, 18);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, 220), new THREE.MeshStandardMaterial({ map: road, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2; ground.position.z = -85; ground.receiveShadow = true; S.scene.add(ground);
  for (const sd of [-1, 1]) { const walk = new THREE.Mesh(new THREE.BoxGeometry(3, 0.2, 220), K.mat(0x8a8580, 1)); walk.position.set(sd * (HALF + 1.5), 0.1, -70); walk.receiveShadow = true; S.scene.add(walk); }
  // buildings with lit windows
  const win = K.canvasTex(128, 256, (x, w, h) => { x.fillStyle = "#2a2630"; x.fillRect(0, 0, w, h);
    for (let r = 0; r < 16; r++) for (let c = 0; c < 6; c++) { x.fillStyle = S.rng() < 0.3 ? "#ffd27a" : "#141218"; x.fillRect(6 + c * 20, 6 + r * 16, 12, 10); } });
  for (const sd of [-1, 1]) for (let z = 20; z > -200; z -= 9 + S.rng() * 4) {
    const h = 8 + S.rng() * 22, m = new THREE.Mesh(new THREE.BoxGeometry(8, h, 8), new THREE.MeshStandardMaterial({ map: win, emissive: 0xffffff, emissiveMap: win, emissiveIntensity: 0.45, roughness: 0.9 }));
    m.position.set(sd * (HALF + 7.5), h / 2, z); S.scene.add(m);
  }
  for (let z = 0; z > -195; z -= 18) for (const sd of [-1, 1]) {  // street lamps
    box(sd * (HALF + 0.6), 2.5, z, 0.15, 5, 0.15, 0x333333, false);
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe0a0 })); l.position.set(sd * (HALF + 0.2), 5, z); S.scene.add(l);
  }
  // wrecked cars (Kenney CC0) as obstacles
  const loader = new GLTFLoader(), kinds = ["sedan", "taxi", "police", "suv", "van", "hatchback-sports", "truck", "ambulance"];
  for (let z = -14; z > PAD + 14; z -= 9 + S.rng() * 6) {
    const g = await loader.loadAsync(`/assets/cars/${kinds[Math.floor(S.rng() * kinds.length)]}.glb`), car = g.scene.clone(true);
    car.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const b0 = new THREE.Box3().setFromObject(car), sz = b0.getSize(new THREE.Vector3()), s = 4.6 / Math.max(sz.x, sz.z);
    car.scale.setScalar(s); car.rotation.y = (S.rng() < 0.5 ? 0 : Math.PI / 2) + (S.rng() - 0.5) * 0.5;
    const x = (S.rng() - 0.5) * (HALF * 2 - 3); car.position.set(x, 0, z); S.scene.add(car); car.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(car), c = bb.getCenter(new THREE.Vector3()), e = bb.getSize(new THREE.Vector3());
    car.position.y -= bb.min.y;
    S.world.addBody(new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(e.x / 2, 1, e.z / 2)), position: new CANNON.Vec3(c.x, 1, c.z) }));
    cars.push({ x: c.x, z: c.z, hw: e.x / 2 + 0.5, hl: e.z / 2 + 0.5, burning: S.rng() < 0.3 });
  }
  for (let k = 0; k < 4; k++) { const z = -30 - k * 30 - S.rng() * 10, x = (S.rng() - 0.5) * 6;   // barricades
    box(x, 0.5, z, 2.4, 1, 0.4, 0xd8a020); cars.push({ x, z, hw: 1.7, hl: 0.7 }); }
  // helipad + helicopter
  const pad = new THREE.Mesh(new THREE.CircleGeometry(5, 40), new THREE.MeshStandardMaterial({ map: K.canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = "#2f3a40"; x.fillRect(0, 0, w, h); x.strokeStyle = "#ffd23c"; x.lineWidth = 12; x.beginPath(); x.arc(w / 2, h / 2, w * 0.42, 0, 7); x.stroke();
    x.fillStyle = "#fff"; x.font = "bold 150px Arial"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("H", w / 2, h / 2); }) }));
  pad.rotation.x = -Math.PI / 2; pad.position.set(0, 0.03, PAD - 4); S.scene.add(pad);
  heli = new THREE.Group();
  const hb = new THREE.Mesh(new THREE.SphereGeometry(1.6, 20, 14), K.mat(0x2f6a3a, 0.5)); hb.scale.set(1, 0.9, 1.6); hb.position.y = 1.7; heli.add(hb);
  const glass = new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 12), new THREE.MeshStandardMaterial({ color: 0x9fd8ff, roughness: 0.1, metalness: 0.4 })); glass.position.set(0, 2.0, 1.4); glass.scale.set(1, 0.7, 0.8); heli.add(glass);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 5), K.mat(0x2f6a3a)); tail.position.set(0, 2.1, -3.6); heli.add(tail);
  for (const sd of [-1, 1]) { const sk = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 3.4), K.mat(0x222222)); sk.position.set(sd * 1.1, 0.25, 0); heli.add(sk); }
  rotor = new THREE.Mesh(new THREE.BoxGeometry(9, 0.08, 0.35), K.mat(0x222222)); rotor.position.y = 3.35; heli.add(rotor);
  heli.position.set(0, 0, PAD - 7); heli.rotation.y = Math.PI; heli.traverse((o) => { if (o.isMesh) o.castShadow = true; }); S.scene.add(heli);
  blood = K.particles(S, 300, 0.25, 0x6aff4a, true); dust = K.particles(S, 400, 1.2, 0xff7a2a, true);
  await K.font();
  const picks = [...HUMANS].sort(() => S.rng() - 0.5).slice(0, 8), names = [...NAMES].sort(() => S.rng() - 0.5);
  for (let i = 0; i < 8; i++) {
    const a = await K.actor(S, `/assets/people/${picks[i]}.glb`, { height: 1.8, name: names[i], color: K.COLORS[i] });
    const lane = -HALF + 1.2 + (i % 4) * ((HALF * 2 - 2.4) / 3);
    a.b = new CANNON.Body({ mass: 1, shape: new CANNON.Sphere(0.35), position: new CANNON.Vec3(lane, 0.35, -1 - (i >> 2) * 2), fixedRotation: true });
    S.world.addBody(a.b); a.obj.rotation.y = Math.PI;
    Object.assign(a, { lane, speed: 4.5 + S.rng() * 0.6, stun: 0, state: "run", punchT: 0, side: S.rng() < 0.5 ? -1 : 1 });
    people.push(a);
  }
  for (let i = 0; i < 6; i++) await zombie(-4 + i * 1.6, 9 + S.rng() * 4, true);                       // the horde behind
  for (let z = -22; z > PAD + 14; z -= 9 + S.rng() * 6) await zombie((S.rng() - 0.5) * (HALF * 2 - 2), z, false);   // lurkers ahead
  S.events.push({ t: 0, s: "start", g: 0 });
}

function popup(txt, color) { popups.push({ txt, color, t: S.t }); }

function runner(a, dt) {
  const p = a.b.position, v = a.b.velocity;
  if (a.state !== "run") { v.x *= 0.85; v.z *= 0.85; return; }
  if (S.t < GO) { v.x = v.z = 0; return; }
  if (a.stun > 0) { a.stun -= dt; return; }
  const last = people.filter((o) => o.state === "run").length <= 2;   // adrenaline for the last two
  let want = a.lane;
  for (const c of cars) {                                          // steer round wrecks ahead
    const ahead = p.z - c.z;
    if (ahead > -c.hl && ahead < c.hl + 4 && Math.abs(p.x - c.x) < c.hw) { want = c.x + (c.x > 0 ? -1 : 1) * (c.hw + 0.4); if (Math.abs(c.x) < 1) want = c.x + a.side * (c.hw + 0.4); }
  }
  let ax = 0;
  for (const z of zombies) {                                       // keep away from zombies in front
    if (z.stun > 0 || !z.active) { if (!z.active && Math.hypot(z.b.position.x - p.x, z.b.position.z - p.z) > 9) continue; }
    const dx = p.x - z.b.position.x, dz = p.z - z.b.position.z, d = Math.hypot(dx, dz);
    if (d < 4.5 && dz > -4 && dz < 1.5) ax += Math.sign(dx || a.side) * (4.5 - d) * 1.1;
    if (d < 1.25 && S.t > a.punchT && z.stun <= 0) {               // fight back
      a.punchT = S.t + (last ? 0.7 : 1.6);
      if (S.rng() < (last ? 0.92 : 0.75)) { K.oneShot(a, a.has("kick") && S.rng() < 0.4 ? "kick" : "attack"); z.stun = 1.5; z.b.velocity.set(-dx / (d || 1) * 5, 2, -dz / (d || 1) * 5); S.ev("punch", 0.8);
        K.oneShot(z, z.has("hit") ? "hit" : "idle"); }
    }
  }
  want = Math.max(-HALF + 0.6, Math.min(HALF - 0.6, want));
  v.x += ((want - p.x) * 1.8 + ax - v.x) * 0.2;
  v.z += (-a.speed * (last ? 1.12 : 1) - v.z) * 0.15;
}

function walker(z, dt) {
  const p = z.b.position, v = z.b.velocity;
  if (z.stun > 0) { z.stun -= dt; v.x *= 0.95; v.z *= 0.95; return; }
  const live = people.filter((a) => a.state === "run");
  let tgt = null, best = 1e9;
  for (const a of live) { const d = Math.hypot(a.b.position.x - p.x, a.b.position.z - p.z); if (d < best) { best = d; tgt = a; } }
  if (!z.active) { if (tgt && best < 6.5 && S.t > GO) { z.active = true; S.ev("growl", 0.5); } else { v.x *= 0.8; v.z *= 0.8; return; } }
  if (!tgt || S.t < GO + (z.wait || 0)) { v.x *= 0.9; v.z *= 0.9; return; }
  const dx = tgt.b.position.x - p.x, dz = tgt.b.position.z - p.z, d = Math.hypot(dx, dz) || 1;
  v.x += (dx / d * z.speed - v.x) * 0.12; v.z += (dz / d * z.speed - v.z) * 0.12;
  if (d < 0.85 && tgt.state === "run") bite(tgt, z);
}

function bite(a, z) {
  a.state = "bitten"; a.bitT = S.t; K.oneShot(a, "death"); a.lock = 9; K.oneShot(z, "attack");
  blood.emit(new THREE.Vector3(a.b.position.x, 1.2, a.b.position.z), 30, 4, 4, 0.8, 0.5);
  S.ev("growl", 1); S.ev("down", 0.7); popup(`${a.name.toUpperCase()} GOT BITTEN!`, "#7bff6a");
  focus = { a, until: S.t + 1.8 };
}

export function frame(i) {
  S.t = i * K.DT; const t = S.t;
  K.countdownSounds(S, GO);
  for (let s = 0; s < 4; s++) { for (const a of people) runner(a, K.DT / 4); for (const z of zombies) walker(z, K.DT / 4); S.world.step(K.DT / 4); }
  for (const a of people) {                                        // bitten -> turns after a moment; safe on the pad
    if (a.state === "bitten" && t - a.bitT > 1.3) {
      a.state = "zombie"; a.obj.visible = false; S.world.removeBody(a.b);
      zombie(a.b.position.x, a.b.position.z, true, a.name, "monsters/zombie2").then((z) => { z.wait = 0; z.color = "#7bff6a"; z.name = a.name; });
      S.ev("growl", 0.9);
    }
    if (a.state === "run" && a.b.position.z < PAD) {
      a.state = "safe"; a.safeT = t; a.b.velocity.set(0, 0, 0); popup(`${a.name.toUpperCase()} IS SAFE!`, "#ffd23c"); S.ev("coin", 0.8);
      if (!winner) { winner = a; winT = t; S.ev("win", 0.9); }
    }
  }
  const running = people.filter((a) => a.state === "run" || a.state === "bitten");
  if (endT === null && t > GO + 3 && (running.length === 0 || t > 56)) { endT = t; S.ev("heli", 0.9); }
  if (endT !== null && t - endT > 1.6 && Math.floor((t - endT) / 1.8) !== Math.floor((t - endT - K.DT) / 1.8)) S.ev("heli", 0.7);
  for (const a of people) {
    if (!a.obj.visible) continue;
    const p = a.b.position; a.obj.position.set(p.x, p.y - 0.35, p.z);
    if (a.state === "safe") {                                       // walk to the chopper and climb in
      const hx = heli.position.x, hz = heli.position.z + 1.5, dx = hx - p.x, dz = hz - p.z, d = Math.hypot(dx, dz);
      if (endT === null && d > 0.8) { a.b.velocity.set(dx / d * 2.5, 0, dz / d * 2.5); } else { a.b.velocity.set(0, 0, 0); if (endT !== null) a.obj.visible = false; }
      if (a.cur !== "win" && a.lock <= 0 && d <= 0.8) K.oneShot(a, "win");
    }
    if (a.state === "bitten") { a.mixer.update(K.DT); continue; }
    K.drive(a, a.b, K.DT, { runAt: 2.2 });
  }
  for (const z of zombies) { const p = z.b.position; z.obj.position.set(p.x, p.y - 0.35, p.z); if (!z.active) { z.mixer.update(K.DT); continue; } K.drive(z, z.b, K.DT, { runAt: 1.8, walkAt: 0.3 }); }
  if (t > GO && t - growlT > 1.1 && zombies.some((z) => z.active)) { growlT = t + S.rng() * 0.6; S.ev("growl", 0.28); }
  rotor.rotation.y += endT !== null ? 0.9 : 0.25;
  if (endT !== null && t - endT > 2.2) { const k = t - endT - 2.2; heli.position.y = k * k * 1.2; heli.rotation.x = -0.12; }
  for (const c of cars) if (c.burning && i % 2 === 0) dust.emit(new THREE.Vector3(c.x, 1.4, c.z), 2, 0.6, 2.4, 0.9, 1.2);
  blood.step(K.DT, -9); dust.step(K.DT, 1.5);
  // camera
  const live = people.filter((a) => a.state === "run"), lead = live.length ? live.reduce((m, a) => (a.b.position.z < m.b.position.z ? a : m)) : (winner || people[0]);
  const back = live.length ? live.reduce((m, a) => (a.b.position.z > m.b.position.z ? a : m)) : lead;
  const midZ = (lead.b.position.z + back.b.position.z) / 2, cx = live.length ? live.reduce((s, a) => s + a.b.position.x, 0) / live.length : 0;
  if (t > camUntil) { camMode = (camMode + 1) % 3; camUntil = t + 4.5 + S.rng() * 1.5; S.camCut = true; }
  let pos, look;
  if (endT !== null) { pos = new THREE.Vector3(9, 5 + heli.position.y * 0.4, heli.position.z + 14); look = new THREE.Vector3(0, 2 + heli.position.y, heli.position.z); }
  else if (focus && t < focus.until) { const p = focus.a.b.position; pos = new THREE.Vector3(p.x + 3.2, 2.4, p.z - 4.2); look = new THREE.Vector3(p.x, 1.1, p.z); }
  else if (t < GO) { pos = new THREE.Vector3(3, 3.2, -9); look = new THREE.Vector3(0, 1.3, 4); }
  else if (camMode === 0) { pos = new THREE.Vector3(cx * 0.5 + 1.5, 3.4, lead.b.position.z - 9); look = new THREE.Vector3(cx * 0.4, 1.3, midZ + 3); }
  else if (camMode === 1) { pos = new THREE.Vector3(cx * 0.5, 6.5, back.b.position.z + 10); look = new THREE.Vector3(cx * 0.4, 1, midZ - 6); }
  else { pos = new THREE.Vector3(HALF + 3, 3, midZ - 2); look = new THREE.Vector3(0, 1.2, midZ - 4); }
  if (focus && t >= focus.until) { focus = null; S.camCut = true; }
  K.camera(S, pos, look, S.camCut ? 1 : 0.1, i === 0 || S.camCut); S.camCut = false;
  if (window.SIM) { done = endT !== null && t - endT > 4.8; return { jpg: "", done }; }
  const jpg = K.render(S, hud);
  if (t > GO + 2 && endT === null && i % 3 === 0) {                 // thumbnail: someone with zombies all around
    for (const a of live) { const near = zombies.filter((z) => z.active && Math.hypot(z.b.position.x - a.b.position.x, z.b.position.z - a.b.position.z) < 4).length;
      if (near >= 2) K.moment(S, near + (camMode === 0 ? 1 : 0), "CAN THEY ESCAPE?", a.b.position.clone().vadd ? new THREE.Vector3(a.b.position.x, 1.2, a.b.position.z) : a.obj.position); }
  }
  done = endT !== null && t - endT > 4.8;
  return { jpg, done };
}

function hud() {
  K.title(S, "ZOMBIE ESCAPE");
  K.pill(S, 24, 180, 360, 8 * 56 + 28, "rgba(15,10,30,0.65)");
  people.forEach((a, k) => {
    const y = 220 + k * 56, st = a.state === "zombie" || a.state === "bitten" ? "🧟" : a.state === "safe" ? "SAFE" : "";
    S.hctx.fillStyle = a.color; S.hctx.beginPath(); S.hctx.arc(56, y, 12, 0, 7); S.hctx.fill();
    K.txt(S, a.name, 82, y + 2, 32, st === "🧟" ? "#7bff6a" : st ? "#ffd23c" : "#fff", "left", "#1d1530", 6);
    if (st) K.txt(S, st === "🧟" ? "ZOMBIE" : "SAFE", 360, y + 2, 26, st === "🧟" ? "#7bff6a" : "#ffd23c", "right", "#1d1530", 5);
  });
  const saved = people.filter((a) => a.state === "safe").length, zc = zombies.filter((z) => z.active).length;
  K.pill(S, K.W - 300, 180, 270, 120, "rgba(15,10,30,0.65)");
  K.txt(S, `SAFE ${saved}`, K.W - 165, 218, 40, "#ffd23c"); K.txt(S, `ZOMBIES ${zc}`, K.W - 165, 268, 34, "#7bff6a");
  for (const a of people) if (a.obj.visible && a.state !== "zombie") { const p = K.screen(S, a.obj.position.clone().add(new THREE.Vector3(0, 2.2, 0))); if (p.on) K.txt(S, a.name, p.x, p.y, 30, a.color, "center", "#1d1530", 6); }
  K.hook(S, "WHO ESCAPES THE ZOMBIES?", 2.6);
  K.countdown(S, GO);
  popups = popups.filter((p) => S.t - p.t < 1.6);
  popups.slice(-2).forEach((p, k) => K.txt(S, p.txt, K.W / 2, K.H * 0.34 + k * 90, 66, p.color));
  if (endT !== null && S.t - endT > 0.8) {
    const saved2 = people.filter((a) => a.state === "safe").sort((a, b) => a.safeT - b.safeT);
    if (winner) K.winnerCard(S, winner.name, winner.color, endT + 0.8, "Who did you pick? Comment!");
    else K.txt(S, "NOBODY ESCAPED!", K.W / 2, K.H * 0.25, 100, "#7bff6a");
    K.txt(S, `ESCAPED: ${saved2.map((a) => a.name).join(", ") || "-"}`, K.W / 2, K.H * 0.38, 48, "#fff");
  }
}

export function info() { return K.info(S, { winner: winner ? winner.name : null, game: "Zombie Escape" }); }
