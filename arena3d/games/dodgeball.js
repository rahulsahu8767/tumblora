// DODGEBALL SHOWDOWN (3D): RED vs BLUE, 4 players each (animated CC0 people). Grab a ball from the middle, throw it
// (real ball physics, arcs and bounces), hit someone before the ball touches the floor = they're out; if they CATCH
// it, the thrower is out. Players dodge incoming balls. Last team standing wins; the top scorer is the MVP. ~45 s.
import * as THREE from "three";
import * as CANNON from "cannon-es";
import * as K from "./kit.js";

const GO = 2.8, HX = 5, HZ = 8, MODELS = ["woman1", "woman2", "adventurer", "swat", "business", "man", "suit", "ninja1", "soldier", "astronaut", "character"];
const NAMES = ["Mia", "Leo", "Zara", "Kai", "Ruby", "Ace", "Luna", "Rex", "Sam", "Ivy", "Jay", "Nora"];
const TEAM = [{ name: "RED", c: "#ff4d5e", side: 1 }, { name: "BLUE", c: "#3fa2ff", side: -1 }];
let S, players = [], balls = [], popups = [], winTeam = null, winT = 0, mvp = null, done = false, camMode = 0, camUntil = 0, focus = null, fx;

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 52, sky: ["#2a3a6a", "#5a7ab0", "#c8d8f0"], fog: [0x8aa0c8, 40, 120], shadow: 14 });
  S.world.defaultContactMaterial.friction = 0; S.world.defaultContactMaterial.restitution = 0.55;
  const court = K.canvasTex(512, 820, (x, w, h) => { x.fillStyle = "#c88a4a"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 32) { x.fillStyle = i / 32 % 2 ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.04)"; x.fillRect(i, 0, 32, h); }
    x.strokeStyle = "#fff"; x.lineWidth = 8; x.strokeRect(8, 8, w - 16, h - 16); x.beginPath(); x.moveTo(0, h / 2); x.lineTo(w, h / 2); x.stroke();
    x.beginPath(); x.arc(w / 2, h / 2, 70, 0, 7); x.stroke();
    x.fillStyle = "rgba(255,77,94,0.18)"; x.fillRect(8, 8, w - 16, h / 2 - 8); x.fillStyle = "rgba(63,162,255,0.18)"; x.fillRect(8, h / 2, w - 16, h / 2 - 8); });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2 + 0.4, HZ * 2 + 0.4), new THREE.MeshStandardMaterial({ map: court, roughness: 0.5 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; S.scene.add(floor);
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), K.mat(0x3a3f50, 1)); outer.rotation.x = -Math.PI / 2; outer.position.y = -0.01; outer.receiveShadow = true; S.scene.add(outer);
  S.world.addBody(new CANNON.Body({ mass: 0, shape: new CANNON.Plane(), quaternion: new CANNON.Quaternion().setFromEuler(-Math.PI / 2, 0, 0) }));
  for (const [x, z, w, d] of [[-HX - 3, 0, 0.4, 30], [HX + 3, 0, 0.4, 30], [0, -HZ - 3, 20, 0.4], [0, HZ + 3, 20, 0.4]]) {   // gym walls keep the balls in
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 4, d), K.mat(0x5a6078)); m.position.set(x, 2, z); m.receiveShadow = true; if (z < 0 || Math.abs(x) > 0) S.scene.add(m);
    S.world.addBody(new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(w / 2, 2, d / 2)), position: new CANNON.Vec3(x, 2, z) }));
  }
  for (const sd of [-1, 1]) { const bench = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.45, 9), K.mat(0x8a5a2a)); bench.position.set(sd * (HX + 1.8), 0.22, 0); S.scene.add(bench); }
  fx = K.particles(S, 300, 0.3, 0xffffff, true);
  for (let k = 0; k < 6; k++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 12), new THREE.MeshStandardMaterial({ color: [0xff5a2a, 0xffd23c, 0x7be07b][k % 3], roughness: 0.4 })); m.castShadow = true; S.scene.add(m);
    const b = new CANNON.Body({ mass: 0.4, shape: new CANNON.Sphere(0.22), position: new CANNON.Vec3(-HX + 1 + k * (2 * HX - 2) / 5, 0.22, 0), linearDamping: 0.25 });
    b.addEventListener("collide", (e) => ballHit(ball, e.body)); S.world.addBody(b);
    const ball = { m, b, holder: null, live: false, thrower: null, k }; balls.push(ball);
  }
  await K.font();
  const picks = [...MODELS].sort(() => S.rng() - 0.5).slice(0, 10), names = [...NAMES].sort(() => S.rng() - 0.5);
  for (let i = 0; i < 10; i++) {
    const tm = i % 2, team = TEAM[tm];
    const a = await K.actor(S, `/assets/people/${picks[i]}.glb`, { height: 1.75, name: names[i], color: team.c });
    const slot = i >> 1, x = -4 + slot * 2, z = team.side * (HZ - 1.2);
    a.b = new CANNON.Body({ mass: 1, shape: new CANNON.Sphere(0.34), position: new CANNON.Vec3(x, 0.34, z), fixedRotation: true }); a.b.isPlayer = a;
    a.b.addShape(new CANNON.Sphere(0.3), new CANNON.Vec3(0, 0.62, 0)); a.b.addShape(new CANNON.Sphere(0.24), new CANNON.Vec3(0, 1.12, 0));   // torso + head get hit too
    S.world.addBody(a.b); a.obj.rotation.y = team.side > 0 ? Math.PI : 0;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.55, 24), new THREE.MeshBasicMaterial({ color: team.c, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; a.obj.add(ring);
    Object.assign(a, { tm, team, lives: 2, stun: 0, ball: null, hits: 0, out: false, aim: 0, nextThrow: 0, dodge: 0, catchSkill: 0.18 + S.rng() * 0.22, arm: 13 + S.rng() * 4, speed: 3.4 + S.rng() * 0.6, home: x });
    players.push(a);
  }
  S.events.push({ t: 0, s: "start", g: 0 });
}

function popup(txt, color) { popups.push({ txt, color, t: S.t }); }
const alive = (tm) => players.filter((a) => !a.out && (tm === undefined || a.tm === tm));

function out(a, why) {
  if (a.out) return;
  if (--a.lives > 0) { a.stun = 0.6; K.oneShot(a, a.has("hit") ? "hit" : "idle"); S.ev("bump", 0.7); popup(`${a.name.toUpperCase()} ${why.replace("IS OUT (CAUGHT)!", "WAS CAUGHT!")} 1 LIFE LEFT`, a.team.c); return; }
  a.out = true; a.outT = S.t; K.oneShot(a, "death"); a.lock = 1.2; S.ev("down", 0.7);
  if (a.ball) { a.ball.holder = null; a.ball = null; }
  popup(`${a.name.toUpperCase()} ${why}`, a.team.c); focus = { a, until: S.t + 1.3 };
}

function ballHit(ball, other) {
  if (!ball.live) return;
  const p = other.isPlayer;
  if (p === ball.thrower && S.t - ball.throwT < 0.3) return;   // just left the thrower's hand
  if (p && !p.out && p.tm !== ball.thrower.tm) {
    const facing = Math.cos(p.obj.rotation.y - Math.atan2(-ball.b.velocity.x, -ball.b.velocity.z)) > 0.3;
    if (facing && !p.ball && S.rng() < p.catchSkill) {          // caught! the thrower is out
      ball.live = false; ball.holder = p; p.ball = ball; p.nextThrow = S.t + 0.8; S.ev("coin", 0.8); popup(`${p.name.toUpperCase()} CAUGHT IT!`, "#ffd23c");
      p.hits++; out(ball.thrower, "IS OUT (CAUGHT)!");
      const back = players.find((o) => o.tm === p.tm && o.out && S.t - o.outT > 1.5);   // a catch brings a teammate back in
      if (back) { back.out = false; back.lives = 1; back.lock = 0; back.b.position.set(back.home, 0.34, back.team.side * (HZ - 1.5)); popup(`${back.name.toUpperCase()} IS BACK IN!`, back.team.c); S.ev("pep", 0.7); }
    } else { ball.live = false; ball.thrower.hits++; out(p, "IS HIT!"); S.ev("punch", 0.9); fx.emit(new THREE.Vector3(p.b.position.x, 1, p.b.position.z), 25, 4, 3, 0.4, 0.4); }
  } else if (!p || p.tm === ball.thrower.tm) { ball.live = false; S.ev("bump", 0.35); }
}

function throwBall(a, tgt) {
  const ball = a.ball, p = a.b.position, q = tgt.b.position;
  const lead = 0.35, tx = q.x + tgt.b.velocity.x * lead, tz = q.z + tgt.b.velocity.z * lead, dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz) || 1;
  const sp = a.arm, tf = d / sp;
  ball.b.position.set(p.x + dx / d * 0.6, 1.4, p.z + dz / d * 0.6);
  ball.b.velocity.set(dx / d * sp + (S.rng() - 0.5) * 2.6, Math.max(1.0, (0.95 - 1.4) / tf + 0.5 * 22 * tf), dz / d * sp);
  ball.holder = null; ball.live = true; ball.thrower = a; ball.throwT = S.t; ball.b.collisionResponse = true; a.ball = null; a.nextThrow = S.t + 2.0 + S.rng() * 1.6;
  K.oneShot(a, "attack"); S.ev("whoosh", 0.6);
  if (!tgt.out && S.rng() < 0.58) tgt.dodge = 0.22 + S.rng() * 0.15;                // the target tries to dodge
}

function control(a, dt) {
  const p = a.b.position, v = a.b.velocity, side = a.team.side;
  if (a.out) { const bx = (a.tm ? -1 : 1) * (HX + 1.8), bz = (alive().indexOf(a) % 4) * 0; v.x += ((bx - p.x) * 1.2 - v.x) * 0.1; v.z += ((side * 3 - p.z) * 0.6 - v.z) * 0.1; return; }
  if (S.t < GO || winTeam !== null) { v.x *= 0.8; v.z *= 0.8; return; }
  if (a.stun > 0) { a.stun -= dt; v.x *= 0.9; v.z *= 0.9; return; }
  if (a.dodge > 0) { a.dodge -= dt; if (!a.dodgeDir) a.dodgeDir = S.rng() < 0.5 ? -1 : 1; v.x = a.dodgeDir * 6; return; }
  a.dodgeDir = 0;
  let tx = a.home, tz = side * (HZ - 2.5);
  if (!a.ball) {                                                  // go for the nearest free ball on our half (or the middle)
    let best = null, bd = 1e9;
    for (const b of balls) { if (b.holder || b.live) continue; const bp = b.b.position; if (bp.z * side < -0.2) continue; const d = Math.hypot(bp.x - p.x, bp.z - p.z); if (d < bd) { bd = d; best = b; } }
    if (best && players.filter((o) => o.tm === a.tm && !o.out && o.goal === best && o !== a).length === 0) { a.goal = best; tx = best.b.position.x; tz = best.b.position.z; if (bd < 0.7 && Math.abs(best.b.velocity.y) < 2) { best.holder = a; a.ball = best; a.nextThrow = S.t + 0.5 + S.rng() * 0.7; S.ev("tick", 0.4); } }
    else a.goal = null;
  } else {                                                       // holding a ball: step up and throw
    tz = side * 2.2; tx = p.x;
    const foes = alive(1 - a.tm);
    if (foes.length && S.t > a.nextThrow) { foes.sort((m, n) => Math.hypot(m.b.position.x - p.x, m.b.position.z - p.z) - Math.hypot(n.b.position.x - p.x, n.b.position.z - p.z)); throwBall(a, foes[S.rng() < 0.7 ? 0 : foes.length - 1]); }
  }
  tz = side > 0 ? Math.max(0.6, Math.min(HZ - 0.5, tz)) : Math.min(-0.6, Math.max(-HZ + 0.5, tz));
  tx = Math.max(-HX + 0.5, Math.min(HX - 0.5, tx));
  const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz) || 1, sp = Math.min(a.speed, d * 3);
  v.x += (dx / d * sp - v.x) * 0.2; v.z += (dz / d * sp - v.z) * 0.2;
}

export function frame(i) {
  S.t = i * K.DT; const t = S.t;
  K.countdownSounds(S, GO);
  for (let s = 0; s < 4; s++) {
    for (const a of players) control(a, K.DT / 4);
    for (const b of balls) { b.b.collisionResponse = !b.holder; if (b.holder) { const h = b.holder.b.position, r = b.holder.obj.rotation.y; b.b.position.set(h.x + Math.sin(r) * 0.6, 1.1, h.z + Math.cos(r) * 0.6); b.b.velocity.set(0, 0, 0); } }
    S.world.step(K.DT / 4);
  }
  for (const b of balls) { b.m.position.copy(b.b.position); b.m.quaternion.copy(b.b.quaternion); if (b.live && b.b.position.y < 0.3) b.live = false; }
  for (const a of players) {
    const p = a.b.position; a.obj.position.set(p.x, p.y - 0.34, p.z);
    if (a.out && t - a.outT > 1.2) { a.obj.rotation.y = a.tm ? Math.PI / 2 : -Math.PI / 2; }
    if (winTeam !== null && a.tm === winTeam && !a.out) { if (a.lock <= 0) K.oneShot(a, a.has("win") ? "win" : "attack"); a.mixer.update(K.DT); continue; }
    if (a.out && t - a.outT < 1.2) { a.mixer.update(K.DT); continue; }
    if (!a.out && a.lock <= 0 && Math.hypot(a.b.velocity.x, a.b.velocity.z) < 0.5) { const foe = alive(1 - a.tm)[0]; if (foe) a.obj.rotation.y = Math.atan2(foe.b.position.x - p.x, foe.b.position.z - p.z); }
    K.drive(a, a.b, K.DT, { runAt: 2 });
  }
  fx.step(K.DT, -6);
  if (winTeam === null && t > GO) for (const tm of [0, 1]) if (alive(tm).length === 0) { winTeam = 1 - tm; winT = t; S.ev("win", 1); mvp = players.filter((a) => a.tm === winTeam).sort((m, n) => n.hits - m.hits)[0]; }
  if (winTeam === null && t > GO + 46) { popup("TIME UP!", "#ffe45a"); S.ev("bell", 0.9); const r = alive(0).length, b = alive(1).length; winTeam = r === b ? (players.filter((a) => a.tm === 0).reduce((s, a) => s + a.hits, 0) >= players.filter((a) => a.tm === 1).reduce((s, a) => s + a.hits, 0) ? 0 : 1) : r > b ? 0 : 1; winT = t; S.ev("win", 1); mvp = players.filter((a) => a.tm === winTeam).sort((m, n) => n.hits - m.hits)[0]; }
  // camera: behind a baseline looking down the court, a low side angle, close-ups on knock-outs
  if (t > camUntil) { camMode = (camMode + 1) % 3; camUntil = t + 4.5 + S.rng() * 1.5; S.camCut = true; }
  let pos, look;
  if (winTeam !== null && t - winT > 0.6 && mvp) { const w = mvp.b.position; pos = new THREE.Vector3(w.x + 1.5, 2.1, w.z - TEAM[winTeam].side * 4); look = new THREE.Vector3(w.x, 1.1, w.z); }
  else if (focus && t < focus.until) { const q = focus.a.b.position; pos = new THREE.Vector3(q.x + 2.5, 2.2, q.z - focus.a.team.side * 3.5); look = new THREE.Vector3(q.x, 0.9, q.z); }
  else if (t < GO || camMode === 0) { pos = new THREE.Vector3(0, 12.5, 15); look = new THREE.Vector3(0, 0, 0.5); }
  else if (camMode === 1) { pos = new THREE.Vector3(6.8, 4.6, 2.5); look = new THREE.Vector3(-0.5, 0.8, -0.5); }
  else { pos = new THREE.Vector3(-2, 5.5, -10.4); look = new THREE.Vector3(0, 0.6, 1.5); }
  if (focus && t >= focus.until) { focus = null; S.camCut = true; }
  K.camera(S, pos, look, S.camCut ? 1 : 0.1, i === 0 || S.camCut); S.camCut = false;
  if (window.SIM) { done = winTeam !== null && t - winT > 4.4; return { jpg: "", done }; }
  const jpg = K.render(S, hud);
  if (winTeam === null && camMode === 0 && i % 3 === 0) { const live = balls.filter((b) => b.live).length; if (live) K.moment(S, live * 2 + (10 - alive().length) * 0.5, "RED OR BLUE?", new THREE.Vector3(0, 1, 0)); }
  done = winTeam !== null && t - winT > 4.4;
  return { jpg, done };
}

function hud() {
  K.title(S, "DODGEBALL SHOWDOWN");
  for (const tm of [0, 1]) {
    const x0 = tm === 0 ? 24 : K.W - 284, team = TEAM[tm];
    K.pill(S, x0, 180, 260, 5 * 52 + 80, "rgba(15,10,40,0.62)");
    K.txt(S, `${team.name} ${alive(tm).length}`, x0 + 130, 216, 42, team.c);
    players.filter((a) => a.tm === tm).forEach((a, k) => K.txt(S, a.name + (a.out ? "" : a.lives > 1 ? " ♥♥" : " ♥"), x0 + 24, 262 + k * 50, 30, a.out ? "#77778a" : "#fff", "left", "#1d1530", 5));
  }
  for (const a of players) if (!a.out) { const p = K.screen(S, a.obj.position.clone().add(new THREE.Vector3(0, 2.1, 0))); if (p.on) K.txt(S, a.name, p.x, p.y, 28, a.team.c, "center", "#1d1530", 6); }
  K.hook(S, "PICK A TEAM: RED OR BLUE?", 2.6);
  K.countdown(S, GO);
  popups = popups.filter((p) => S.t - p.t < 1.4);
  popups.slice(-2).forEach((p, k) => K.txt(S, p.txt, K.W / 2, K.H * 0.36 + k * 84, 60, p.color));
  if (winTeam !== null) {
    const k = Math.min(1, (S.t - winT) / 0.4), tm = TEAM[winTeam];
    K.txt(S, `${tm.name} WINS!`, K.W / 2, K.H * 0.22, 140 * (0.5 + 0.5 * k), tm.c);
    if (mvp) K.txt(S, `MVP: ${mvp.name.toUpperCase()} (${mvp.hits} OUTS)`, K.W / 2, K.H * 0.3, 66 * (0.5 + 0.5 * k), "#ffd23c");
    if (S.t - winT > 2.2) K.txt(S, "Which team did you pick? Comment!", K.W / 2, K.H * 0.86, 54, "#fff");
  }
}

export function info() { return K.info(S, { winner: winTeam !== null ? TEAM[winTeam].name : null, game: "Dodgeball Showdown" }); }
