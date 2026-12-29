// PLINKO DROP 3D: 8 named balls drop one after another through a glowing peg board into multiplier slots (x10 on
// the edges, x0.5 in the middle). Real bouncing physics in the board plane (cannon-es), peg clicks, landing coins.
// Highest multiplier wins; a tie goes to the ball that landed first. Sound events go to Python.
import * as THREE from "three";
import * as CANNON from "cannon-es";
import * as K from "./kit.js";

const GO = 3.6, HALF = 4.6, ROWS = 12, MULT = [10, 5, 2, 1, 0.5, 1, 2, 5, 10], SW = (HALF * 2) / MULT.length, BR = 0.3;
let S, balls = [], landed = [], winner = null, winT = 0, done = false, lastTick = 0;

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 52, sky: ["#120c2e", "#2a1b5e", "#5a2d82"], fog: null, gravity: -12, shadow: 12 });
  S.world.defaultContactMaterial.restitution = 0.5; S.world.defaultContactMaterial.friction = 0.02;
  // back panel with the slot labels, side walls, glass front
  const back = K.canvasTex(512, 1024, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#2b1d6b"); g.addColorStop(1, "#14103a");
    x.fillStyle = g; x.fillRect(0, 0, w, h); x.strokeStyle = "rgba(255,255,255,0.05)"; x.lineWidth = 2;
    for (let i = 0; i < w; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); }
    for (let i = 0; i < h; i += 32) { x.beginPath(); x.moveTo(0, i); x.lineTo(w, i); x.stroke(); } });
  const panel = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2 + 0.8, 17.5, 0.3), new THREE.MeshStandardMaterial({ map: back, roughness: 0.8 }));
  panel.position.set(0, 8.4, -0.55); panel.receiveShadow = true; S.scene.add(panel);
  const labels = K.canvasTex(1024, 128, (x, w, h) => { MULT.forEach((m, k) => {
    x.fillStyle = m >= 10 ? "#ff3d6e" : m >= 5 ? "#ff8a3c" : m >= 2 ? "#ffd23c" : m >= 1 ? "#4fd36b" : "#4db5ff";
    x.fillRect(k * w / 9 + 4, 8, w / 9 - 8, h - 16); x.fillStyle = "#fff"; x.font = "bold 50px Arial"; x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText(m === 0.5 ? "x½" : `x${m}`, (k + 0.5) * w / 9, h / 2); }); });
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, 1.4), new THREE.MeshBasicMaterial({ map: labels }));
  strip.position.set(0, 0.85, -0.38); S.scene.add(strip);
  const neon = new THREE.MeshStandardMaterial({ color: 0x8a5cff, emissive: 0x6a3cff, emissiveIntensity: 0.7 });
  for (const x of [-HALF - 0.15, HALF + 0.15]) K.staticBox(S, x, 8.2, 0, 0.3, 16.6, 1.2, 0, { material: neon });
  K.staticBox(S, 0, -0.25, 0, HALF * 2 + 0.6, 0.5, 1.2, 0x2a2350);
  for (let k = 1; k < MULT.length; k++) K.staticBox(S, -HALF + k * SW, 0.95, 0, 0.1, 1.9, 1.0, 0xffffff, { cast: true });
  const glass = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2 + 0.4, 16.6, 0.05), new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.08, roughness: 0.05 }));
  glass.position.set(0, 8.2, 0.5); S.scene.add(glass);
  // pegs: physics spheres, drawn as glowing pins
  const pegs = [];
  for (let r = 0; r < ROWS; r++) {
    const y = 13.4 - r * 0.95, xs = r % 2 ? [-3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5] : [-3, -2, -1, 0, 1, 2, 3];
    if (r % 2 === 0) for (const sd of [-1, 1]) K.staticBox(S, sd * 4.32, y, 0, 0.8, 0.12, 1.0, 0, { rotZ: sd * Math.PI / 4, material: neon });
    for (const x of xs) { pegs.push([x, y]); const b = new CANNON.Body({ mass: 0, shape: new CANNON.Sphere(0.13), position: new CANNON.Vec3(x, y, 0) }); b.isPeg = true; S.world.addBody(b); }
  }
  const pins = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.1, 0.9, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x9fd8ff, emissiveIntensity: 0.5, roughness: 0.3 }), pegs.length);
  const m4 = new THREE.Matrix4(), rot = new THREE.Matrix4().makeRotationX(Math.PI / 2);
  pegs.forEach(([x, y], k) => pins.setMatrixAt(k, m4.makeTranslation(x, y, 0).multiply(rot)));
  pins.castShadow = true; S.scene.add(pins);
  await K.font();
  const names = Object.values(K.NAMES).sort(() => S.rng() - 0.5).slice(0, 8);
  const xs = [-2.5, -1.8, -1.1, -0.35, 0.35, 1.1, 1.8, 2.5].sort(() => S.rng() - 0.5);
  names.forEach((name, i) => {
    const tex = K.canvasTex(128, 64, (x, w, h) => { x.fillStyle = K.COLORS[i]; x.fillRect(0, 0, w, h); x.fillStyle = "rgba(255,255,255,0.85)"; x.fillRect(0, h * 0.42, w, h * 0.16); });
    const m = new THREE.Mesh(new THREE.SphereGeometry(BR, 28, 20), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.18, metalness: 0.25 }));
    m.castShadow = true; m.position.set(xs[i], 15.0, 0); S.scene.add(m);
    balls.push({ i, name, color: K.COLORS[i], m, x0: xs[i] + (S.rng() - 0.5) * 0.2, rel: GO + 0.2 + i * 0.7, b: null, slot: -1, landT: 0 });
  });
  S.events.push({ t: 0, s: "start", g: 0 });
}

function release(ball) {
  ball.b = new CANNON.Body({ mass: 1, shape: new CANNON.Sphere(BR), position: new CANNON.Vec3(ball.x0, 14.8, 0), linearDamping: 0.01 });
  ball.b.velocity.set((S.rng() - 0.5) * 0.6, 0, 0);
  ball.b.addEventListener("collide", (e) => { if (e.body.isPeg && S.t - lastTick > 0.05) { lastTick = S.t; S.ev("tick", 0.12 + S.rng() * 0.08); } });
  S.world.addBody(ball.b); S.ev("pluck", 0.3);
}

export function frame(i) {
  S.t = i * K.DT; const t = S.t;
  K.countdownSounds(S, GO);
  for (const b of balls) if (!b.b && t >= b.rel) release(b);
  for (let s = 0; s < 4; s++) {
    S.world.step(K.DT / 4);
    for (const b of balls) if (b.b) { b.b.position.z = 0; b.b.velocity.z = 0; }   // stay in the board plane
  }
  for (const b of balls) {
    if (!b.b) continue;
    const p = b.b.position, v = b.b.velocity;
    if (b.slot < 0 && p.y < 1.3 && v.length() < 0.8) {
      b.slot = Math.max(0, Math.min(MULT.length - 1, Math.floor((p.x + HALF) / SW))); b.landT = t; landed.push(b);
      S.ev(MULT[b.slot] >= 10 ? "power" : "coin", MULT[b.slot] >= 5 ? 0.8 : 0.5);
    }
    b.still = b.slot < 0 && v.length() < 0.35 ? (b.still || 0) + K.DT : 0;
    if (b.still > 0.6) {   // resting on a peg or on top of a divider
      b.still = 0;
      if (p.y < 2.6) { b.slot = Math.max(0, Math.min(MULT.length - 1, Math.floor((p.x + HALF) / SW))); b.landT = t; landed.push(b); S.ev(MULT[b.slot] >= 10 ? "power" : "coin", 0.6); }
      else { v.x += (S.rng() < 0.5 ? -1 : 1) * 1.6; v.y += 1; }
    }
    b.m.position.set(p.x, p.y, p.z); b.m.quaternion.set(b.b.quaternion.x, b.b.quaternion.y, b.b.quaternion.z, b.b.quaternion.w);
  }
  if (!winner && landed.length === balls.length) {
    winner = [...landed].sort((a, b) => MULT[b.slot] - MULT[a.slot] || a.landT - b.landT)[0]; winT = t + 0.3; S.ev("win", 0.9);
  }
  // camera: the whole board, then down to the slots for the result
  const allIn = landed.length === balls.length;
  const pos = allIn ? new THREE.Vector3(winner.b.position.x * 0.5, 3.4, 10.5) : new THREE.Vector3(0, 8.6, 17.6);
  const look = allIn ? new THREE.Vector3(winner.b.position.x * 0.5, 1.6, 0) : new THREE.Vector3(0, 8.1, 0);
  K.camera(S, pos, look, 0.06, i === 0);
  if (window.SIM) { done = winner !== null && t - winT > 4.2; return { jpg: "", done }; }
  const jpg = K.render(S, hud);
  const active = balls.filter((b) => b.b && b.slot < 0 && b.b.position.y > 2 && b.b.position.y < 13.5);
  if (!winner && active.length >= 3 && i % 3 === 0) {  // thumbnail: the board full of balls in mid-air
    const xs = active.map((b) => b.b.position.x), spread = Math.max(...xs) - Math.min(...xs);
    const c = active.reduce((a, b) => a.add(new THREE.Vector3(b.b.position.x, b.b.position.y, 0)), new THREE.Vector3()).divideScalar(active.length);
    K.moment(S, active.length * (1 + spread / 6), "WHO HITS x10?", c);
  }
  done = winner !== null && t - winT > 4.2;
  return { jpg, done };
}

function hud() {
  K.title(S, "PLINKO DROP");
  for (const b of balls) {
    const p = K.screen(S, new THREE.Vector3(b.m.position.x, b.m.position.y + 0.62, 0));
    if (p.on && b.b && (b.slot < 0 || !winner)) K.txt(S, b.name, p.x, p.y, 28, b.color, "center", "#1d1530", 6);
  }
  if (landed.length && !(winner && S.t >= winT)) {
    const list = [...landed].sort((a, b) => MULT[b.slot] - MULT[a.slot] || a.landT - b.landT).slice(0, 5);
    K.pill(S, 24, 180, 300, list.length * 58 + 26, "rgba(15,10,40,0.62)");
    list.forEach((b, k) => { const m = MULT[b.slot];
      K.txt(S, b.name, 48, 222 + k * 58, 34, b.color, "left", "#1d1530", 6);
      K.txt(S, m === 0.5 ? "x½" : `x${m}`, 300, 222 + k * 58, 34, m >= 10 ? "#ff3d6e" : "#fff", "right", "#1d1530", 6); });
  }
  K.hook(S, "PICK A BALL!");
  K.countdown(S, GO);
  if (winner && S.t >= winT) {
    K.winnerCard(S, winner.name, winner.color, winT);
    const m = MULT[winner.slot];
    if (S.t - winT > 0.6) K.txt(S, m >= 10 ? "x10 JACKPOT!" : `x${m === 0.5 ? "½" : m}`, K.W / 2, K.H * 0.39, 90, m >= 10 ? "#ff3d6e" : "#ffe45a");
  }
}

export function info() { return K.info(S, { winner: winner ? winner.name : null, game: "Plinko Drop" }); }
