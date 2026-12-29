// BRIDGE OF DOOM (3D): 8 people sprint across a long wooden rope bridge over a deep canyon while a T-Rex chases
// them. Planks crack and fall (real falling planks), the bridge sways, people jump the gaps or fall. Behind them the
// T-Rex roars and stomps; caught = out. Reach the far cliff to survive; first one across wins. ~50 s.
import * as THREE from "three";
import * as CANNON from "cannon-es";
import * as K from "./kit.js";

const GO = 2.8, PL = 0.9, N = 140, W = 2.6, START = 0, END = -N * PL;   // planks along -z
const HUMANS = ["woman1", "woman2", "adventurer", "swat", "business", "man", "suit", "ninja1", "soldier", "astronaut", "character"];
const NAMES = ["Mia", "Leo", "Zara", "Kai", "Ruby", "Ace", "Luna", "Rex", "Sam", "Ivy", "Jay", "Nora"];
let S, people = [], planks = [], rex, fx, dust, popups = [], winner = null, winT = 0, endT = null, done = false, camMode = 0, camUntil = 0, roarT = 0, crackT = 0, focus = null;

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 56, sky: ["#4a8ad8", "#a8d0f0", "#ffe9c7"], fog: [0xc8dcef, 40, 170], shadow: 16 });
  S.world.defaultContactMaterial.friction = 0;
  // canyon: two cliffs, a river far below
  for (const [z0, len] of [[12, 30], [END - 14, 30]]) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(60, 60, len), K.mat(0xb07a4a, 1)); c.position.set(0, -30, z0 + (z0 > 0 ? 0 : 0)); c.receiveShadow = true; S.scene.add(c);
    S.world.addBody(new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(30, 30, len / 2)), position: new CANNON.Vec3(0, -30, z0) }));
    const top = new THREE.Mesh(new THREE.BoxGeometry(60, 0.4, len), K.mat(0x6b9a3a, 1)); top.position.set(0, 0.2 - 0.2, z0); S.scene.add(top);
  }
  for (let i = 0; i < 44; i++) { const sd = i % 2 ? -1 : 1, h = 30 + S.rng() * 40;                  // canyon walls left/right
    const r = new THREE.Mesh(new THREE.BoxGeometry(14, h, 14), K.mat([0xa86a3a, 0xc07a48, 0x9a5a30][i % 3], 1)); r.position.set(sd * (22 + S.rng() * 10), -h / 2 + 8 * S.rng(), 10 - i * 4.5); S.scene.add(r); }
  const river = new THREE.Mesh(new THREE.PlaneGeometry(80, 200), new THREE.MeshStandardMaterial({ color: 0x3a9bd8, roughness: 0.2, metalness: 0.3 }));
  river.rotation.x = -Math.PI / 2; river.position.set(0, -55, END / 2); S.scene.add(river);
  // the bridge: planks (static bodies until they break), ropes and posts
  const wood = [0x8a5a2a, 0x9a6a3a, 0x7a4a22];
  for (let k = 0; k < N; k++) {
    const z = START - 1 - k * PL, m = new THREE.Mesh(new THREE.BoxGeometry(W, 0.14, PL * 0.86), K.mat(wood[k % 3], 0.9));
    m.position.set(0, -0.07, z); m.castShadow = m.receiveShadow = true; S.scene.add(m);
    const b = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(W / 2, 0.07, PL * 0.45)), position: new CANNON.Vec3(0, -0.07, z) });
    S.world.addBody(b); planks.push({ k, z, m, b, state: 0, timer: 0, vy: 0 });
  }
  for (const sd of [-1, 1]) {
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, N * PL + 2, 6), K.mat(0xd8c090)); rope.rotation.x = Math.PI / 2; rope.position.set(sd * (W / 2 + 0.1), 0.9, START - N * PL / 2 - 1); S.scene.add(rope);
    for (const z of [START - 0.5, END - 1.5]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 2.4, 8), K.mat(0x6b4423)); post.position.set(sd * (W / 2 + 0.1), 0.2, z); S.scene.add(post); }
  }
  // ropes as invisible side walls so nobody walks off the side
  for (const sd of [-1, 1]) S.world.addBody(new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(0.1, 1, N * PL / 2 + 1)), position: new CANNON.Vec3(sd * (W / 2 + 0.15), 0.8, START - N * PL / 2 - 1) }));
  fx = K.particles(S, 300, 0.2, 0xd8b080, false); dust = K.particles(S, 300, 0.9, 0xb09070, false);
  await K.font();
  const picks = [...HUMANS].sort(() => S.rng() - 0.5).slice(0, 8), names = [...NAMES].sort(() => S.rng() - 0.5);
  for (let i = 0; i < 8; i++) {
    const a = await K.actor(S, `/assets/people/${picks[i]}.glb`, { height: 1.75, name: names[i], color: K.COLORS[i] });
    a.b = new CANNON.Body({ mass: 1, shape: new CANNON.Sphere(0.32), position: new CANNON.Vec3(-0.9 + (i % 4) * 0.6, 0.32, 6 + (i >> 2) * 1.2), fixedRotation: true });
    S.world.addBody(a.b); a.obj.rotation.y = Math.PI;
    Object.assign(a, { speed: 3.05 + S.rng() * 0.5, state: "run", jumpT: 0, agility: 0.88 + S.rng() * 0.1, wob: S.rng() * 6 });
    people.push(a);
  }
  rex = await K.actor(S, "/assets/dinos/trex.glb", { height: 3.4, name: "T-REX", color: "#ff3d3d" });
  rex.pos = new THREE.Vector3(0, 0, 14); rex.obj.position.copy(rex.pos); rex.obj.rotation.y = Math.PI; rex.speed = 0;
  S.events.push({ t: 0, s: "start", g: 0 });
}

const plankAt = (z) => planks[Math.floor((START - 1 - z) / PL + 0.5)];
function crack(pk, timer) {   // never two holes side by side, so every gap can be jumped
  if (!pk || pk.state !== 0 || [planks[pk.k - 1], planks[pk.k + 1]].some((n) => n && n.state > 0)) return;
  pk.state = 1; pk.timer = timer;
}
function popup(txt, color) { popups.push({ txt, color, t: S.t }); }

function control(a, dt) {
  const p = a.b.position, v = a.b.velocity;
  if (a.state !== "run") { if (a.state === "safe") { v.x *= 0.8; v.z = Math.max(v.z, -1.5); } return; }
  if (S.t < GO) { v.x = v.z = 0; return; }
  const onBridge = p.z < START - 0.5 && p.z > END - 1, air = p.y > 0.45;
  if (!air && onBridge) {                                         // a hole ahead: jump it (most of the time)
    for (const look of [0.55, 1.0]) { const pk = plankAt(p.z - look);
      if (pk && pk.state >= 1 && S.t - a.jumpT > 0.6) { a.jumpT = S.t; if (S.rng() < a.agility) { v.y = 6.6; v.z = -(a.speed + 1.6); K.oneShot(a, "jump"); S.ev("whoosh", 0.3); } break; } }
  }
  if (air) return;
  const want = Math.sin(S.t * 1.3 + a.wob) * 0.6;
  v.x += ((want - p.x) * 2 - v.x) * 0.2;
  v.z += (-a.speed * (1 + 0.04 * Math.sin(S.t + a.wob)) - v.z) * 0.15;
}

export function frame(i) {
  S.t = i * K.DT; const t = S.t;
  K.countdownSounds(S, GO);
  if (Math.abs(t - 1.2) < K.DT / 2) { S.ev("roar", 1); }
  for (let s = 0; s < 4; s++) { for (const a of people) control(a, K.DT / 4); S.world.step(K.DT / 4); }
  // planks: stepping on them cracks them; a cracked plank drops a moment later; the bridge also breaks by itself
  for (const a of people) if (a.state === "run" && a.b.position.y < 0.45) { if (S.rng() < 0.0015) crack(plankAt(a.b.position.z), 0.7); }
  if (t > GO + 3 && t > crackT && !endT) {
    const live = people.filter((a) => a.state === "run");
    if (live.length) { const a = live[Math.floor(S.rng() * live.length)], pk = plankAt(a.b.position.z - 3 - S.rng() * 5); crack(pk, 0.8); }
    crackT = t + 1.9;
  }
  for (const pk of planks) {
    if (pk.state === 1) { pk.timer -= K.DT; pk.m.position.x = Math.sin(t * 60) * 0.04; pk.m.material.emissive?.setHex(0x331100);
      if (pk.timer <= 0) { pk.state = 2; S.world.removeBody(pk.b);
        for (const a of people) if (a.state === "run" && Math.abs(a.b.position.z - pk.z) < 0.55 && a.b.position.y < 0.45 && S.rng() < a.agility) { a.b.velocity.y = 5.5; a.b.velocity.z -= 1.5; a.jumpT = t; K.oneShot(a, "jump"); } fx.emit(new THREE.Vector3(0, -0.1, pk.z), 14, 2, 1, 0.8, 1); if (t - roarT > 0.05) S.ev("debris", 0.25); } }
    else if (pk.state === 2) { pk.vy -= 20 * K.DT; pk.m.position.y += pk.vy * K.DT; pk.m.rotation.x += 0.07; pk.m.rotation.z += 0.04; if (pk.m.position.y < -55) { pk.state = 3; pk.m.visible = false; } }
  }
  // the T-Rex: walks onto the bridge behind the last runner, faster when far behind; planks shatter under it
  const live = people.filter((a) => a.state === "run");
  const last = live.length ? live.reduce((m, a) => (a.b.position.z > m.b.position.z ? a : m)) : null;
  if (t > GO + 1 && !endT) {
    const gap = last ? rex.pos.z - last.b.position.z : 0;
    rex.speed = last ? Math.min(5.0, 3.25 + Math.max(0, gap - 2.5) * 0.35) : 2;
    if (t > (rex.nextCharge || GO + 12)) { rex.charge = 1.1; rex.nextCharge = t + 8 + S.rng() * 4; S.ev("roar", 1); popup("T-REX CHARGES!", "#ff5a5a"); }
    if (rex.charge > 0) { rex.charge -= K.DT; rex.speed = 4.7; }
    rex.pos.z -= rex.speed * K.DT;
    if (rex.pos.z < START - 1) { const pk = plankAt(rex.pos.z + 1.5); if (pk && pk.state === 0) { pk.state = 1; pk.timer = 0.15; } }
    if (t - roarT > 2.6 + S.rng() * 2) { roarT = t; S.ev("roar", 0.7); }
    if (i % 12 === 0) S.ev("stomp", 0.45);
    for (const a of live) if (rex.pos.z - a.b.position.z < 1.6 && Math.abs(a.b.position.x) < 2) {      // caught!
      a.state = "caught"; rex.charge = 0; rex.pos.z += 1.2; K.oneShot(rex, "attack"); a.obj.visible = false; S.world.removeBody(a.b); S.ev("roar", 1); S.ev("punch", 0.8);
      dust.emit(new THREE.Vector3(a.b.position.x, 1, a.b.position.z), 25, 3, 3, 0.8, 0.6); popup(`T-REX GOT ${a.name.toUpperCase()}!`, "#ff5a5a"); focus = { p: new THREE.Vector3(a.b.position.x, 1, a.b.position.z), until: t + 1.4 };
    }
  }
  rex.obj.position.copy(rex.pos); rex.obj.position.y = rex.pos.z < START - 1 && rex.pos.z > END ? -0.05 : 0;
  if (rex.lock <= 0) rex.play(rex.speed > 0.5 ? "run" : "idle"); rex.lock -= K.DT; if (rex.acts.run) rex.acts.run.timeScale = 0.6 + rex.speed * 0.12; rex.mixer.update(K.DT);
  for (const a of people) {
    if (!a.obj.visible) continue;
    const p = a.b.position;
    if (a.state === "run" && p.y < -4) { a.state = "fell"; S.ev("down", 0.8); popup(`${a.name.toUpperCase()} FELL!`, "#ff8a3c"); focus = { p: new THREE.Vector3(p.x, -2, p.z), until: t + 1.2 }; }
    if (a.state === "fell" && p.y < -50) { a.obj.visible = false; continue; }
    if (a.state === "run" && p.z < END - 2) { a.state = "safe"; a.safeT = t; S.ev("coin", 0.8); popup(`${a.name.toUpperCase()} MADE IT!`, "#ffd23c"); if (!winner) { winner = a; winT = t; S.ev("win", 0.9); } }
    a.obj.position.set(p.x, p.y - 0.32, p.z);
    if (a.state === "fell") { a.play("jump"); a.mixer.update(K.DT); a.obj.rotation.x += 0.08; continue; }
    if (a.state === "safe" && a.lock <= 0 && Math.hypot(a.b.velocity.x, a.b.velocity.z) < 0.5) K.oneShot(a, "win");
    K.drive(a, a.b, K.DT, { runAt: 2 });
  }
  fx.step(K.DT, -9); dust.step(K.DT, -2);
  if (endT === null && t > GO + 3 && (live.length === 0 || t > 57)) endT = t;
  // camera
  const lead = live.length ? live.reduce((m, a) => (a.b.position.z < m.b.position.z ? a : m)) : (winner || people[0]);
  const midZ = last ? (lead.b.position.z + last.b.position.z) / 2 : lead.b.position.z;
  if (t > camUntil) { camMode = (camMode + 1) % 3; camUntil = t + 4.5 + S.rng() * 1.5; S.camCut = true; }
  let pos, look;
  if (endT !== null && winner) { const w = winner.b.position; pos = new THREE.Vector3(w.x + 2, 2.2, w.z - 4.5); look = new THREE.Vector3(w.x, 1.1, w.z); }
  else if (focus && t < focus.until) { pos = new THREE.Vector3(focus.p.x + 4, focus.p.y + 2.5, focus.p.z - 3); look = focus.p; }
  else if (t < GO) { pos = new THREE.Vector3(3, 3.5, -4); look = new THREE.Vector3(0, 1.5, 10); }
  else if (camMode === 0) { pos = new THREE.Vector3(1.5, 3, lead.b.position.z - 7); look = new THREE.Vector3(0, 1.2, midZ + 4); }        // looking back: runners + T-Rex
  else if (camMode === 1) { pos = new THREE.Vector3(9, 4, midZ + 3); look = new THREE.Vector3(0, 0, midZ - 2); }                         // side: the drop below
  else { pos = new THREE.Vector3(-1.5, 6, rex.pos.z + 7); look = new THREE.Vector3(0, 1, midZ - 4); }                                    // behind the T-Rex
  if (focus && t >= focus.until) { focus = null; S.camCut = true; }
  K.camera(S, pos, look, S.camCut ? 1 : 0.1, i === 0 || S.camCut); S.camCut = false;
  if (window.SIM) { done = endT !== null && t - endT > 4.8; return { jpg: "", done }; }
  const jpg = K.render(S, hud);
  if (last && camMode === 0 && endT === null && i % 3 === 0) K.moment(S, 8 / (rex.pos.z - last.b.position.z + 1) + live.length * 0.2, "RUN!!", new THREE.Vector3(0, 1.5, (rex.pos.z + last.b.position.z) / 2));
  done = endT !== null && t - endT > 4.8;
  return { jpg, done };
}

function hud() {
  K.title(S, "BRIDGE OF DOOM");
  K.pill(S, 24, 180, 360, 8 * 56 + 28, "rgba(15,10,30,0.62)");
  people.forEach((a, k) => {
    const y = 220 + k * 56, st = { safe: "SAFE", caught: "EATEN", fell: "FELL" }[a.state] || "";
    S.hctx.fillStyle = a.color; S.hctx.beginPath(); S.hctx.arc(56, y, 12, 0, 7); S.hctx.fill();
    K.txt(S, a.name, 82, y + 2, 32, st === "SAFE" ? "#ffd23c" : st ? "#8a8a9a" : "#fff", "left", "#1d1530", 6);
    if (st) K.txt(S, st, 360, y + 2, 26, st === "SAFE" ? "#ffd23c" : "#ff5a5a", "right", "#1d1530", 5);
  });
  for (const a of people) if (a.obj.visible && a.state !== "fell") { const p = K.screen(S, a.obj.position.clone().add(new THREE.Vector3(0, 2.1, 0))); if (p.on) K.txt(S, a.name, p.x, p.y, 30, a.color, "center", "#1d1530", 6); }
  const rp = K.screen(S, rex.obj.position.clone().add(new THREE.Vector3(0, 3.8, 0))); if (rp.on && !endT) K.txt(S, "T-REX", rp.x, rp.y, 38, "#ff3d3d", "center", "#1d1530", 7);
  K.hook(S, "WHO MAKES IT ACROSS?", 2.6);
  K.countdown(S, GO);
  popups = popups.filter((p) => S.t - p.t < 1.6);
  popups.slice(-2).forEach((p, k) => K.txt(S, p.txt, K.W / 2, K.H * 0.34 + k * 90, 64, p.color));
  if (endT !== null) {
    if (winner) K.winnerCard(S, winner.name, winner.color, endT, "Who did you pick? Comment!");
    else K.txt(S, "NOBODY MADE IT!", K.W / 2, K.H * 0.25, 96, "#ff5a5a");
    const s = people.filter((a) => a.state === "safe").map((a) => a.name);
    K.txt(S, `SURVIVORS: ${s.join(", ") || "-"}`, K.W / 2, K.H * 0.38, 48, "#fff");
  }
}

export function info() { return K.info(S, { winner: winner ? winner.name : null, game: "Bridge of Doom" }); }
