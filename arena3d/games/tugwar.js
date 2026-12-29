// ANIMAL TUG OF WAR (3D): a 4-animal knockout (2 semi-finals + the final). Two animals (Quaternius, CC0) pull a
// real rope (a chain of physics links) over a mud pit. Each pulls with its own strength, stamina and sudden bursts,
// so upsets happen. Whoever is dragged into the mud loses. ~48 s. Sound events go to Python.
import * as THREE from "three";
import * as CANNON from "cannon-es";
import * as K from "./kit.js";

const ANIMALS = [
  { key: "horse", name: "HORSE", h: 2.0, str: 0.97, color: "#c8874a" }, { key: "zebra", name: "ZEBRA", h: 1.8, str: 0.95, color: "#f0f0f0" },
  { key: "stag", name: "STAG", h: 2.0, str: 0.94, color: "#b8743a" }, { key: "donkey", name: "DONKEY", h: 1.6, str: 0.96, color: "#9a8a7a" },
  { key: "wolf", name: "WOLF", h: 1.3, str: 0.9, color: "#9aa0b0" }, { key: "husky", name: "HUSKY", h: 1.2, str: 0.89, color: "#d8e0f0" },
  { key: "fox", name: "FOX", h: 1.0, str: 0.84, color: "#ff8a3a" },
];
const GAP = 3.0, LOSE = 2.8, LINKS = 14;
let S, pool = [], match = null, matches = [], bracket = [], champ = null, champT = 0, done = false, fx, mud, links = [], popups = [], camShake = 0;

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 50, sky: ["#5aa9ff", "#bfe3ff", "#fff4e0"], fog: [0xcfe8ff, 40, 140], shadow: 12 });
  S.world.defaultContactMaterial.friction = 0.2;
  const grass = K.canvasTex(256, 256, (x, w, h) => { x.fillStyle = "#6aa03a"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) { x.fillStyle = `rgba(${40 + S.rng() * 60},${100 + S.rng() * 60},${20 + S.rng() * 30},0.5)`; x.fillRect(S.rng() * w, S.rng() * h, 2, 4); } });
  grass.wrapS = grass.wrapT = THREE.RepeatWrapping; grass.repeat.set(30, 30);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshStandardMaterial({ map: grass, roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; S.scene.add(ground);
  mud = new THREE.Mesh(new THREE.CircleGeometry(2.2, 32), new THREE.MeshStandardMaterial({ color: 0x5a3a1a, roughness: 0.3, metalness: 0.1 })); mud.rotation.x = -Math.PI / 2; mud.position.y = 0.02; mud.scale.set(1, 1.6, 1); S.scene.add(mud);
  for (const sd of [-1, 1]) { const flag = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.2, 0.1), K.mat(0xffffff)); flag.position.set(sd * LOSE, 1.1, -2.6); S.scene.add(flag);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), new THREE.MeshBasicMaterial({ color: sd < 0 ? 0xff4d5e : 0x3fa2ff, side: THREE.DoubleSide })); cloth.position.set(sd * LOSE + 0.4, 1.95, -2.6); S.scene.add(cloth); }
  for (let i = 0; i < 40; i++) { const a = S.rng() * 6.28, d = 14 + S.rng() * 35;                                   // trees and fences around
    const t = new THREE.Group(), h = 3 + S.rng() * 4; const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, h, 8), K.mat(0x6b4423)); tr.position.y = h / 2; t.add(tr);
    const lf = new THREE.Mesh(new THREE.SphereGeometry(1.6 + S.rng(), 10, 8), K.mat([0x3f8f3a, 0x2f7d32, 0x5a9a2a][i % 3])); lf.position.y = h + 0.8; t.add(lf); t.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); S.scene.add(t); }
  // the rope: a chain of small bodies joined by distance constraints, pinned to the two pullers each step
  for (let k = 0; k < LINKS; k++) links.push({ position: new THREE.Vector3(-GAP + k * (2 * GAP / (LINKS - 1)), 0.8, 0) });
  const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(links.map((b) => new THREE.Vector3(b.position.x, b.position.y, b.position.z))), 40, 0.06, 6), K.mat(0xd8c090));
  rope.castShadow = true; S.scene.add(rope); S.rope = rope;
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff3d3d })); S.scene.add(knot); S.knot = knot;
  fx = K.particles(S, 400, 0.35, 0x6a4a2a, false);
  await K.font();
  const four = [...ANIMALS].sort(() => S.rng() - 0.5).slice(0, 4);
  for (const d of four) { const a = await K.actor(S, `/assets/animals/${d.key}.glb`, { height: d.h, name: d.name, color: d.color }); a.d = d; a.obj.visible = false; pool.push(a); }
  bracket = [[pool[0], pool[1]], [pool[2], pool[3]]];
  matches = [{ a: pool[0], b: pool[1], label: "SEMI-FINAL 1" }, { a: pool[2], b: pool[3], label: "SEMI-FINAL 2" }];
  S.events.push({ t: 0, s: "start", g: 0 });
}

function popup(txt, color) { popups.push({ txt, color, t: S.t }); }

function startMatch(m, t) {
  for (const a of pool) a.obj.visible = false;
  match = { ...m, t0: t, go: t + 3.0, x: 0, v: 0, winner: null, endT: 0, burstA: 0, burstB: 0, stA: 1, stB: 1, nextA: t + 3, nextB: t + 3 };
  for (const [a, sd] of [[m.a, -1], [m.b, 1]]) { a.obj.visible = true; a.obj.position.set(sd * (GAP + 0.3), 0, 0); a.obj.rotation.y = sd < 0 ? -Math.PI / 2 : Math.PI / 2; a.out = false; a.model.rotation.x = 0; a.play("idle"); }
  S.ev("bell", 0.8); popup(`${m.label}: ${m.a.name} vs ${m.b.name}`, "#ffe45a");
}

function step(t, dt) {
  const m = match; if (!m) return;
  if (t >= m.go && !m.winner) {
    if (Math.abs(t - m.go) < dt) { S.ev("vo_go.ogg", 1); popup("PULL!", "#7bff8f"); }
    for (const sd of ["A", "B"]) {                                    // stamina slowly drops; bursts come at random
      const st = "st" + sd, nx = "next" + sd, bu = "burst" + sd;
      m[st] = Math.max(0.45, m[st] - dt * (0.012 + S.rng() * 0.01));
      if (t > m[nx]) { m[bu] = 0.9; m[nx] = t + 2 + S.rng() * 3; S.ev("stomp", 0.6); fx.emit(new THREE.Vector3(sd === "A" ? m.x - GAP : m.x + GAP, 0.2, 0), 14, 3, 2, 0.6, 0.6); }
      m[bu] = Math.max(0, m[bu] - dt);
    }
    const fa = m.a.d.str * m.stA * (1 + (m.burstA > 0 ? 0.55 : 0)) * (0.92 + 0.16 * Math.sin(t * 2.3 + 1)) * m.formA;
    const fb = m.b.d.str * m.stB * (1 + (m.burstB > 0 ? 0.55 : 0)) * (0.92 + 0.16 * Math.sin(t * 2.7 + 4)) * m.formB;
    const ramp = 1 + Math.max(0, t - m.go - 5) * 0.6; m.v += ((fb - fa) * 2.4 * ramp + Math.sign(m.x) * Math.max(0, t - m.go - 9) * 0.25) * dt; m.v *= 0.985; m.x += m.v * dt;        // rope moves toward the stronger pull (+x = B wins ground)
    // long matches tip over (ramp); being dragged tires you out
    if (m.x > 0.3) m.stA -= dt * 0.02 * m.x; if (m.x < -0.3) m.stB -= dt * 0.02 * -m.x;   // being dragged tires you out
    if (m.x < -(LOSE - 1.5) || m.x > LOSE - 1.5) {
      m.winner = m.x > 0 ? m.b : m.a; const loser = m.winner === m.a ? m.b : m.a; m.loser = loser; m.endT = t;
      S.ev("drop", 1); S.ev("debris", 0.5); fx.emit(new THREE.Vector3(0, 0.3, 0), 50, 5, 4, 0.9, 1.2); camShake = 0.5;
      popup(`${m.winner.name} WINS!`, m.winner.d.color); S.ev("win", m.label === "FINAL" ? 1 : 0.6);
    }
  }
  if (m.winner && m.loser) {                                         // the loser slides into the mud
    const sd = m.loser === m.a ? -1 : 1; m.loser.obj.position.x += (0 - m.loser.obj.position.x) * 0.06; m.loser.model.rotation.x = Math.min(0.9, m.loser.model.rotation.x + 0.04);
    m.loser.obj.position.y = Math.max(-0.35, m.loser.obj.position.y - 0.01);
  } else {
    m.a.obj.position.x = m.x - GAP - 0.3; m.b.obj.position.x = m.x + GAP + 0.3;
  }
  for (const [a, f] of [[m.a, m.burstA], [m.b, m.burstB]]) {
    if (m.winner === a && t - m.endT > 0.5) { if (a.lock <= 0) K.oneShot(a, a.has("win") ? "win" : "attack"); }
    else if (m.loser === a) a.play("idle");
    else if (t >= m.go && !m.winner) { a.play("walk"); if (a.acts.walk) a.acts.walk.timeScale = 0.6 + f * 1.2 + 0.4 * Math.abs(m.v); }
    a.mixer.update(dt);
  }
  // pin the rope ends to the animals and redraw it
  const ea = m.a.obj.position.x + 0.6 + m.a.d.h * 0.15, eb = m.b.obj.position.x - 0.6 - m.b.d.h * 0.15, ya = m.a.d.h * 0.55, yb = m.b.d.h * 0.55;
  const sag = m.winner ? 0.5 : 0.12;
  links.forEach((l, k) => { const f = k / (LINKS - 1); l.position.set(ea + (eb - ea) * f, ya + (yb - ya) * f - Math.sin(f * Math.PI) * sag + Math.sin(S.t * 30 + k) * 0.01, 0); });
}

export function frame(i) {
  S.t = i * K.DT; const t = S.t;
  if (!match && t > 1.6) { startMatch(matches.shift(), t); match.formA = 0.82 + S.rng() * 0.36; match.formB = 0.82 + S.rng() * 0.36; }
  if (match && !match.over && match.winner && t - match.endT > 3.0) {
    const w = match.winner;
    if (match.label === "SEMI-FINAL 1") { matches[0].prev = w; bracket.w1 = w; }
    if (match.label === "SEMI-FINAL 2") { bracket.w2 = w; matches.push({ a: bracket.w1, b: w, label: "FINAL" }); }
    if (match.label === "FINAL") { champ = w; champT = t; match = { ...match, over: true }; }
    else { startMatch(matches.shift(), t); match.formA = 0.82 + S.rng() * 0.36; match.formB = 0.82 + S.rng() * 0.36; }
  }
  if (match && !match.over) for (let s = 0; s < 4; s++) { step(t, K.DT / 4); S.world.step(K.DT / 4); }
  else if (match) { const w = champ; if (w.lock <= 0) K.oneShot(w, w.has("win") ? "win" : "attack"); w.mixer.update(K.DT); }
  S.rope.geometry.dispose(); S.rope.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(links.map((b) => new THREE.Vector3(b.position.x, b.position.y, b.position.z))), 40, 0.06, 6);
  const mid = links[Math.floor(LINKS / 2)].position; S.knot.position.set(mid.x, mid.y, mid.z);
  fx.step(K.DT, -9);
  camShake = Math.max(0, camShake - K.DT);
  // camera: 3/4 view of the pull, close-ups on the strain, the champion at the end
  const mx = match ? match.x : 0, sh = Math.sin(t * 60) * camShake * 0.15;
  let pos = new THREE.Vector3(mx * 0.5 + 1.5 + sh, 4.2, 14.5), look = new THREE.Vector3(mx * 0.5, 0.9, 0);
  if (champ && t - champT > 0.4) { const w = champ.obj.position; pos = new THREE.Vector3(w.x + 1.5, champ.d.h * 0.9 + 0.6, 4.2); look = new THREE.Vector3(w.x, champ.d.h * 0.6, 0); }
  else if (match && t > match.go + 3 && !match.winner && Math.floor((t - match.go) / 3) % 3 === 2) { const st = (Math.floor(t / 1) % 2 ? match.a : match.b).obj.position; pos = new THREE.Vector3(st.x * 0.7 + (st.x < mx ? 2.5 : -2.5), 2.0, 6.5); look = new THREE.Vector3(st.x * 0.8, 0.9, 0); }
  K.camera(S, pos, look, 0.08, i === 0);
  if (window.SIM) { done = champ !== null && t - champT > 4.4; return { jpg: "", done }; }
  const jpg = K.render(S, hud);
  if (match && match.label === "FINAL" && !match.winner && t > match.go + 1 && i % 3 === 0) K.moment(S, 10 - Math.abs(match.x) * 2 + (match.burstA > 0 || match.burstB > 0 ? 2 : 0), "WHO WINS?", new THREE.Vector3(mx, 1, 0));
  done = champ !== null && t - champT > 4.4;
  return { jpg, done };
}

function hud() {
  K.title(S, "ANIMAL TUG OF WAR");
  // bracket
  const b1 = bracket[0], b2 = bracket[1], y0 = 190;
  K.pill(S, 24, y0, 420, 250, "rgba(15,10,40,0.62)");
  const nm = (a, x, y, win) => K.txt(S, a ? a.name : "?", x, y, 30, win === false ? "#77778a" : a ? a.d.color : "#fff", "left", "#1d1530", 5);
  nm(b1[0], 44, y0 + 36, bracket.w1 ? bracket.w1 === b1[0] : undefined); nm(b1[1], 44, y0 + 80, bracket.w1 ? bracket.w1 === b1[1] : undefined);
  nm(b2[0], 44, y0 + 150, bracket.w2 ? bracket.w2 === b2[0] : undefined); nm(b2[1], 44, y0 + 194, bracket.w2 ? bracket.w2 === b2[1] : undefined);
  K.txt(S, "FINAL", 300, y0 + 60, 30, "#ffd23c", "left", "#1d1530", 5); nm(bracket.w1, 300, y0 + 100, champ ? champ === bracket.w1 : undefined); nm(bracket.w2, 300, y0 + 150, champ ? champ === bracket.w2 : undefined);
  if (match && !match.over) {
    K.txt(S, match.label, K.W / 2, 172, 40, "#ffd23c");
    const bx = K.W / 2, by = K.H * 0.8, w = 700, f = Math.max(-1, Math.min(1, match.x / (LOSE - 1.5)));   // tug meter
    K.pill(S, bx - w / 2 - 10, by - 30, w + 20, 60, "rgba(15,10,40,0.7)");
    S.hctx.fillStyle = match.a.d.color; S.hctx.fillRect(bx - w / 2, by - 14, w / 2, 28); S.hctx.fillStyle = match.b.d.color; S.hctx.fillRect(bx, by - 14, w / 2, 28);
    S.hctx.fillStyle = "#ff3d3d"; S.hctx.fillRect(bx + f * w / 2 - 6, by - 24, 12, 48);
    K.txt(S, match.a.name, bx - w / 2, by - 54, 40, match.a.d.color, "left"); K.txt(S, match.b.name, bx + w / 2, by - 54, 40, match.b.d.color, "right");
    if (match.burstA > 0) K.txt(S, "POWER PULL!", bx - w / 4, by + 60, 38, "#ffe45a"); if (match.burstB > 0) K.txt(S, "POWER PULL!", bx + w / 4, by + 60, 38, "#ffe45a");
    if (S.t < match.go && S.t > match.go - 1.5) K.txt(S, String(Math.ceil(match.go - S.t)), K.W / 2, K.H * 0.45, 200, "#ffe45a");
  }
  K.hook(S, "PICK THE STRONGEST!", 1.6);
  popups = popups.filter((p) => S.t - p.t < 1.6);
  popups.slice(-1).forEach((p) => K.txt(S, p.txt, K.W / 2, K.H * 0.3, p.txt.length > 20 ? 52 : 80, p.color));
  if (champ) K.winnerCard(S, champ.name, champ.d.color, champT, "Which animal did you pick? Comment!");
}

export function info() { return K.info(S, { winner: champ ? champ.name : null, game: "Animal Tug of War" }); }
