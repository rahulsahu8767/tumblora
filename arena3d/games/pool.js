// POOL FLOAT RACE (3D, cute animals): summer pool party! 4 animals in rubber rings paddle down their lanes. Twists:
// TURBO PADDLE (whoosh!), BEACH BALL bonks, a giant sleepy rubber DUCK floats in the way, and one ring goes POP (that
// animal has to doggy-paddle the rest). First to touch the far wall wins. ~28 s.
import * as THREE from "three";
import * as K from "./kit.js";
import { cast, popups, panel, face } from "./cute.js";

const N = 4, LANE = 1.7, LEN = 24, WY = 0.0, SC = 1.0;
let S, pl = [], fx, conf, pop, endT = null, winner = null, places = [], water, wtex, balls = [], duck, events = [];

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 52, sky: ["#2f9bff", "#93d4ff", "#e8f7ff"], fog: [0xe0f4ff, 35, 90], shadow: 14 });
  const W2 = N * LANE / 2;
  // deck tiles
  const tiles = K.canvasTex(128, 128, (x, w, h) => { x.fillStyle = "#f4e6cf"; x.fillRect(0, 0, w, h); x.strokeStyle = "#d8c3a2"; x.lineWidth = 3; for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * 32, 0); x.lineTo(i * 32, h); x.moveTo(0, i * 32); x.lineTo(w, i * 32); x.stroke(); } });
  tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping; tiles.repeat.set(30, 30);
  const deck = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.9 })); deck.rotation.x = -Math.PI / 2; deck.position.y = 0.3; deck.receiveShadow = true; S.scene.add(deck);
  // pool basin: floor tiles under water, water surface with moving caustics
  const ft = K.canvasTex(128, 128, (x, w, h) => { x.fillStyle = "#7fd8ff"; x.fillRect(0, 0, w, h); x.strokeStyle = "#5ac2f0"; x.lineWidth = 2; for (let i = 0; i <= 8; i++) { x.beginPath(); x.moveTo(i * 16, 0); x.lineTo(i * 16, h); x.moveTo(0, i * 16); x.lineTo(w, i * 16); x.stroke(); } });
  ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(4, 12);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W2 * 2, LEN + 2), new THREE.MeshStandardMaterial({ map: ft })); floor.rotation.x = -Math.PI / 2; floor.position.set(0, -1.2, -LEN / 2 + 1); S.scene.add(floor);
  for (const x of [-W2, W2]) { const wall = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.5, LEN + 2), K.mat(0x9fe2ff)); wall.position.set(x, -0.45, -LEN / 2 + 1); S.scene.add(wall); }
  // deck has a hole: cover the pool area by drawing the deck as 4 strips instead of the full plane
  deck.visible = false;
  for (const [x, z, w, d] of [[-W2 - 30, -LEN / 2, 60, 200], [W2 + 30, -LEN / 2, 60, 200], [0, 2 + 30, W2 * 2, 60], [0, -LEN - 30, W2 * 2, 60]]) {
    const t2 = tiles.clone(); t2.needsUpdate = true; t2.repeat.set(w / 4, d / 4);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: t2, roughness: 0.9 })); p.rotation.x = -Math.PI / 2; p.position.set(x, 0.3, z); p.receiveShadow = true; S.scene.add(p); }
  wtex = K.canvasTex(256, 256, (x, w, h) => { x.fillStyle = "#29b6f6"; x.fillRect(0, 0, w, h); x.strokeStyle = "rgba(255,255,255,0.45)"; x.lineWidth = 3;
    for (let i = 0; i < 26; i++) { x.beginPath(); const cx = S.rng() * w, cy = S.rng() * h; x.ellipse(cx, cy, 14 + S.rng() * 22, 8 + S.rng() * 12, S.rng() * 3, 0, Math.PI * 1.4); x.stroke(); } });
  wtex.wrapS = wtex.wrapT = THREE.RepeatWrapping; wtex.repeat.set(2, 8);
  water = new THREE.Mesh(new THREE.PlaneGeometry(W2 * 2, LEN + 2), new THREE.MeshStandardMaterial({ map: wtex, transparent: true, opacity: 0.82, roughness: 0.15, metalness: 0.1 }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, WY, -LEN / 2 + 1); S.scene.add(water);
  // lane ropes (red/white floats) and the finish wall with a checkered banner
  for (let k = 1; k < N; k++) for (let z = 1; z > -LEN; z -= 0.5) { const f = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.4, 10), K.mat(Math.round(z * 2) % 4 === 0 ? 0xff4d5e : 0xffffff)); f.rotation.x = Math.PI / 2; f.position.set(-W2 + k * LANE, WY + 0.04, z); S.scene.add(f); }
  const ban = new THREE.Mesh(new THREE.PlaneGeometry(W2 * 2 + 1, 1.2), new THREE.MeshBasicMaterial({ map: K.canvasTex(512, 64, (x, w, h) => { for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? "#111" : "#fff"; x.fillRect(i * 16, j * 16, 16, 16); } }) }));
  ban.position.set(0, 2.6, -LEN - 0.3); S.scene.add(ban);
  for (const x of [-W2 - 0.4, W2 + 0.4]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.2, 8), K.mat(0xffffff)); p.position.set(x, 1.6, -LEN - 0.3); S.scene.add(p); }
  // umbrellas and palm-ish trees on the deck
  const uc = [0xff5a7a, 0xffd23c, 0x5ab4ff, 0x7be07b];
  for (let k = 0; k < 6; k++) { const side = k % 2 ? 1 : -1, z = -3 - Math.floor(k / 2) * 8, x = side * (W2 + 2.4);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 8), K.mat(0xffffff)); pole.position.set(x, 1.5, z); S.scene.add(pole);
    const top = new THREE.Mesh(new THREE.ConeGeometry(1.4, 0.6, 12), K.mat(uc[k % 4])); top.position.set(x, 2.8, z); top.castShadow = true; S.scene.add(top);
    const chair = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.15, 1.8), K.mat(0xffffff)); chair.position.set(x + side * 1.2, 0.55, z); chair.rotation.x = 0.15; chair.castShadow = true; S.scene.add(chair); }
  // the giant sleepy rubber duck (floats in one lane for a while)
  duck = new THREE.Group(); const db = new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 14), K.mat(0xffd93b, 0.4)); db.scale.set(1, 0.75, 1.25); duck.add(db);
  const dh = new THREE.Mesh(new THREE.SphereGeometry(0.45, 18, 14), K.mat(0xffd93b, 0.4)); dh.position.set(0, 0.75, 0.6); duck.add(dh);
  const bk = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), K.mat(0xff8a1e)); bk.scale.set(1.3, 0.5, 1); bk.position.set(0, 0.68, 1.02); duck.add(bk);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.02, 6, 12, Math.PI), K.mat(0x222222)); e.position.set(s * 0.18, 0.86, 0.98); duck.add(e); }
  duck.traverse((o) => { if (o.isMesh) o.castShadow = true; }); duck.lane = Math.floor(S.rng() * N); duck.z = -9 - S.rng() * 6; duck.position.set(-W2 + (duck.lane + 0.5) * LANE, 0.1, duck.z); duck.rotation.y = Math.PI; S.scene.add(duck);
  fx = K.particles(S, 700, 0.25, 0xffffff, false);
  conf = K.particles(S, 500, 0.3, 0xffd23c, false);
  pop = popups(S);
  await K.font();
  pl = cast(S, N, SC);
  pl.forEach((a, k) => { const x = -W2 + (k + 0.5) * LANE;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.2, 14, 32), new THREE.MeshToonMaterial({ map: K.canvasTex(128, 16, (c, w, h) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? "#ffffff" : a.color; c.fillRect(i * 16, 0, 16, h); } }) }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.5; ring.castShadow = true; a.obj.add(ring); a.ring = ring;
    Object.assign(a, { x, z: 0.2, v: 0, base: 1.2 + S.rng() * 0.15, turbo: 0, stun: 0, popped: false, done: false });
    a.obj.position.set(x, WY - 0.45, a.z); a.obj.rotation.y = Math.PI; });
  // story timeline (times after GO); who gets what is decided when it happens
  for (const [tt, kd] of [[4, "TURBO"], [7, "BALL"], [10, "POP"], [12.5, "TURBO"], [15, "BALL"], [17, "TURBO"]]) events.push({ t: tt + S.rng() * 1.2, kd, done: false });
  S.events.push({ t: 0, s: "start", g: 0 });
}

function racing() { return pl.filter((a) => !a.done); }
export function frame(i) {
  S.t = i * K.DT; const t = S.t, dt = K.DT, GO = 2.6, on = t >= GO;
  K.countdownSounds(S, GO);
  if (Math.abs(t - 0.3) < dt / 2) pop.add("POOL PARTY RACE!", "#ffffff", 1.9);
  for (const e of events) if (!e.done && on && t - GO > e.t && endT === null) {
    e.done = true; const r = racing().sort((m, n) => m.z - n.z); if (!r.length) continue;
    if (e.kd === "TURBO") { const a = r[Math.min(r.length - 1, 1 + Math.floor(S.rng() * (r.length - 1)))]; a.turbo = 2.2; pop.add(`${a.name.toUpperCase()}: TURBO PADDLE!`, a.color); S.ev("power", 0.8); }
    if (e.kd === "BALL") { const a = r[Math.floor(S.rng() * Math.min(2, r.length))]; const m = new THREE.Mesh(new THREE.SphereGeometry(0.45, 20, 14), new THREE.MeshToonMaterial({ map: K.canvasTex(128, 64, (c, w, h) => { const cs = ["#ff4d5e", "#ffffff", "#4db5ff", "#ffd23c", "#ffffff", "#7be07b"]; cs.forEach((cc, j) => { c.fillStyle = cc; c.fillRect(j * w / 6, 0, w / 6, h); }); }) }));
      m.position.set(a.x, 7, a.z - 1.6); m.castShadow = true; S.scene.add(m); balls.push({ m, a, vy: 0, hit: false }); pop.add("BEACH BALL INCOMING!", "#ffe45a"); S.ev("whoosh", 0.7); }
    if (e.kd === "POP") { const a = r[0]; a.popped = true; pop.add(`OH NO! ${a.name.toUpperCase()}'S RING POPPED!`, a.color, 2); S.ev("glassbreak", 0.3); S.ev("down", 0.9); fx.emit(a.obj.position.clone().add(new THREE.Vector3(0, 0.5, 0)), 30, 4, 3, 0.6, 0.6); }
  }
  for (const b of balls) { if (b.hit) { b.m.position.z += dt * 2; b.m.position.x += dt * 2.5; b.m.rotation.x += dt * 4; continue; }
    b.vy -= 18 * dt; b.m.position.y += b.vy * dt; b.m.position.z = b.a.z - 0.4; b.m.rotation.z += dt * 6;
    if (b.m.position.y < 1.5) { b.hit = true; b.a.stun = 1.1; b.a.land(1.3); b.m.position.y = 0.3; b.vy = 0; pop.add(`BONK! ${b.a.name.toUpperCase()}`, b.a.color, 1.1); S.ev("punch", 0.9); S.ev("bump", 0.6); fx.emit(b.m.position, 25, 3, 3, 0.6, 0.5); } }
  for (const a of pl) {
    if (on && !a.done) {
      let want = a.base * (a.popped ? 0.72 : 1) * (a.turbo > 0 ? 1.9 : 1) * (1 + Math.sin(t * 1.3 + a.x * 3) * 0.08);
      if (Math.abs(duck.position.x - a.x) < 0.5 && Math.abs(duck.position.z - a.z) < 1.4) { want *= 0.35; if (!a.duckSaid) { a.duckSaid = 1; pop.add(`${a.name.toUpperCase()} IS STUCK BEHIND THE DUCK!`, a.color, 1.5); S.ev("pep", 0.6); } }
      if (a.stun > 0) { a.stun -= dt; want = 0; a.pose = "dizzy"; } else a.pose = a.popped ? "run" : "push";
      a.turbo = Math.max(0, a.turbo - dt); a.v += (want - a.v) * 0.08; a.z -= a.v * dt;
      if (i % 3 === 0 && a.v > 0.5) fx.emit(new THREE.Vector3(a.x + (S.rng() - 0.5) * 0.7, WY + 0.1, a.z + 0.5), a.turbo > 0 ? 6 : 2, 1.5, 1.8, 0.5, 0.3);
      if (i % 12 === 0 && a.v > 0.5) S.ev("drop", a.turbo > 0 ? 0.35 : 0.15);
      if (a.z <= -LEN + 0.6) { a.done = true; places.push(a); a.z = -LEN + 0.6; S.ev(places.length === 1 ? "win" : "ok", 1);
        if (places.length === 1) { winner = a; endT = t; pop.add(`${a.name.toUpperCase()} WINS THE RACE!`, a.color, 2.2); conf.emit(new THREE.Vector3(a.x, 3, a.z), 120, 7, 5, 2.5, 1.5); } }
    } else if (a.done) a.pose = a === winner ? "cheer" : "idle";
    else a.pose = "idle";
    const sink = a.popped ? -0.35 : 0, bob = Math.sin(t * 2.5 + a.x) * 0.05;
    a.obj.position.set(a.x, WY - 0.45 + sink + bob, a.z); a.ring.visible = !a.popped; a.ring.rotation.z = t * 0.5;
    a.update(dt);
  }
  duck.position.z = duck.z + Math.sin(t * 0.4) * 0.6; duck.position.y = 0.1 + Math.sin(t * 2) * 0.05; duck.rotation.z = Math.sin(t * 1.5) * 0.06;
  wtex.offset.y = t * 0.06; wtex.offset.x = Math.sin(t * 0.3) * 0.05;
  if (endT !== null && i % 12 === 0) conf.emit(new THREE.Vector3(winner.x, 3.5, winner.z), 30, 6, 3, 2.5, 2);
  fx.step(dt, -8); conf.step(dt, -3);
  // camera: behind and above the pack, looking down the pool; the winner at the wall at the end
  let pos, look;
  const zs = racing().length ? racing().map((a) => a.z) : pl.map((a) => a.z), mid = (Math.min(...zs) + Math.max(...zs)) / 2;
  if (endT !== null && t - endT > 0.6) { pos = new THREE.Vector3(winner.x + 1.5, 2.8, winner.z + 4.2); look = new THREE.Vector3(winner.x, 0.6, winner.z - 0.5); }
  else if (!on) { pos = new THREE.Vector3(0, 4.5, 6.5); look = new THREE.Vector3(0, 0, -1.5); }
  else { pos = new THREE.Vector3(Math.sin(t * 0.3) * 1.2, 6.5, mid + 8.5); look = new THREE.Vector3(0, 0, mid - 3.5); }
  K.camera(S, pos, look, 0.06, i === 0);
  const done = endT !== null && t - endT > 5;
  if (window.SIM) return { jpg: "", done };
  if (on && endT === null && i % 4 === 0) { const s = [...zs].sort((m, n) => m - n); K.moment(S, -s[0] + (s.length > 1 && s[1] - s[0] < 0.6 ? 10 : 0), "PHOTO FINISH?", new THREE.Vector3(0, 0.5, s[0])); }
  return { jpg: K.render(S, hud), done };
}

function hud() {
  K.title(S, "POOL FLOAT RACE");
  panel(S, pl, (a) => a.done ? ["1ST", "2ND", "3RD", "4TH"][places.indexOf(a)] : `${Math.max(0, Math.round(LEN + a.z))}m`);
  if (endT === null) K.nameTags(S, pl, 1.9, 34);
  K.hook(S, "Pick a swimmer!", 2.2);
  K.countdown(S, 2.6);
  pop.draw(K.H * 0.74);
  if (endT !== null && S.t - endT > 0.6) K.winnerCard(S, winner.name, winner.color, endT + 0.6, "Did your swimmer win? Comment!");
}

export function info() { return K.info(S, { winner: winner ? winner.name : null, game: "Pool Float Race" }); }
