// PENALTY SHOOTOUT vs a DINO KEEPER (3D): 6 players (animated CC0 people) take 2 penalties each against a T-Rex
// goalkeeper (Quaternius, CC0). Real ball physics (posts and crossbar bounce, net catches), the keeper guesses a side
// and dives. Most goals wins (tie: the harder shooter). ~48 s. Sound events go to Python.
import * as THREE from "three";
import * as CANNON from "cannon-es";
import * as K from "./kit.js";

const GO = 3.2, GZ = -11, GW = 3.66, GH = 2.44, MODELS = ["woman1", "woman2", "adventurer", "swat", "business", "man", "suit", "ninja1", "soldier", "astronaut", "character"];
const NAMES = ["Mia", "Leo", "Zara", "Kai", "Ruby", "Ace", "Luna", "Rex", "Sam", "Ivy", "Jay", "Nora"];
let S, players = [], keeper, ball, shots = [], cur = null, popups = [], winner = null, winT = 0, done = false, netShake = 0, net, fx;

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 50, sky: ["#0a1430", "#24406a", "#5a7ab0"], fog: [0x24406a, 60, 180], gravity: -9.8, shadow: 16 });
  S.world.defaultContactMaterial.friction = 0.3; S.world.defaultContactMaterial.restitution = 0.5;
  const pitch = K.canvasTex(512, 512, (x, w, h) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? "#3f9a3a" : "#48a843"; x.fillRect(0, i * h / 8, w, h / 8); } });
  pitch.wrapS = pitch.wrapT = THREE.RepeatWrapping; pitch.repeat.set(4, 6);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ map: pitch, roughness: 0.9 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; S.scene.add(ground);
  S.world.addBody(new CANNON.Body({ mass: 0, shape: new CANNON.Plane(), quaternion: new CANNON.Quaternion().setFromEuler(-Math.PI / 2, 0, 0) }));
  const line = (x, z, w, d) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: 0xffffff })); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.01, z); S.scene.add(m); };
  line(0, GZ, 40, 0.12); line(-8.5, GZ + 8.25, 0.12, 16.5); line(8.5, GZ + 8.25, 0.12, 16.5); line(0, GZ + 16.5, 17, 0.12); line(0, 0, 0.3, 0.3);
  // goal: posts and bar (physics), net (a soft back wall)
  const white = K.mat(0xffffff, 0.3);
  for (const [x, y, w, h] of [[-GW, GH / 2, 0.14, GH], [GW, GH / 2, 0.14, GH], [0, GH, GW * 2 + 0.14, 0.14]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.14), white); m.position.set(x, y, GZ); m.castShadow = true; S.scene.add(m);
    const b = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, 0.07)), position: new CANNON.Vec3(x, y, GZ) }); b.isPost = true; S.world.addBody(b);
  }
  const netTex = K.canvasTex(256, 128, (x, w, h) => { x.strokeStyle = "rgba(255,255,255,0.7)"; x.lineWidth = 2; for (let i = 0; i < w; i += 12) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); } for (let i = 0; i < h; i += 12) { x.beginPath(); x.moveTo(0, i); x.lineTo(w, i); x.stroke(); } });
  net = new THREE.Mesh(new THREE.BoxGeometry(GW * 2, GH, 2), new THREE.MeshBasicMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, depthWrite: false })); net.position.set(0, GH / 2, GZ - 1); S.scene.add(net);
  const back = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(GW, GH, 0.1)), position: new CANNON.Vec3(0, GH / 2, GZ - 2) }); back.isNet = true; S.world.addBody(back);
  // stadium: stands full of people (dots), floodlights
  const crowd = K.canvasTex(512, 128, (x, w, h) => { x.fillStyle = "#1a1a2a"; x.fillRect(0, 0, w, h); for (let i = 0; i < 1500; i++) { x.fillStyle = ["#ff4d5e", "#3fa2ff", "#ffd23c", "#ffffff", "#7be07b"][i % 5]; x.fillRect(S.rng() * w, S.rng() * h, 3, 3); } });
  crowd.wrapS = THREE.RepeatWrapping; crowd.repeat.set(4, 1);
  for (const [x, z, ry, len] of [[0, GZ - 14, 0, 70], [-26, -4, Math.PI / 2, 60], [26, -4, -Math.PI / 2, 60]]) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(len, 12, 1), new THREE.MeshStandardMaterial({ map: crowd, emissive: 0xffffff, emissiveMap: crowd, emissiveIntensity: 0.35 })); st.position.set(x, 6, z); st.rotation.y = ry; st.rotation.x = -0.35; S.scene.add(st);
  }
  for (const [x, z] of [[-24, GZ - 10], [24, GZ - 10], [-24, 10], [24, 10]]) { const l = new THREE.Mesh(new THREE.SphereGeometry(1.2, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff8d8 })); l.position.set(x, 22, z); S.scene.add(l); }
  fx = K.particles(S, 300, 0.35, 0xffffff, true);
  // ball
  const ballTex = K.canvasTex(128, 64, (x, w, h) => { x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); x.fillStyle = "#111"; for (let i = 0; i < 10; i++) { x.beginPath(); x.arc((i * 37) % w, (i * 23) % h, 7, 0, 7); x.fill(); } });
  ball = { m: new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 14), new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.4 })) };
  ball.m.castShadow = true; S.scene.add(ball.m);
  ball.b = new CANNON.Body({ mass: 0.45, shape: new CANNON.Sphere(0.22), position: new CANNON.Vec3(0, 0.22, 0), linearDamping: 0.1, angularDamping: 0.3 });
  ball.b.addEventListener("collide", (e) => { if (!cur || cur.result) return; if (e.body.isPost) { S.ev("chip", 1); fx.emit(new THREE.Vector3(ball.b.position.x, ball.b.position.y, ball.b.position.z), 20, 3, 3, 0.4, 0.2); cur.post = true; } });
  S.world.addBody(ball.b);
  await K.font();
  keeper = await K.actor(S, "/assets/dinos/trex.glb", { height: 2.5, name: "T-REX", color: "#ff3d3d" }); keeper.tint(0.2, 0.08);
  keeper.obj.position.set(0, 0, GZ - 0.6); keeper.x = 0; keeper.y = 0; keeper.dive = 0;
  const picks = [...MODELS].sort(() => S.rng() - 0.5).slice(0, 6), names = [...NAMES].sort(() => S.rng() - 0.5);
  for (let i = 0; i < 6; i++) {
    const a = await K.actor(S, `/assets/people/${picks[i]}.glb`, { height: 1.8, name: names[i], color: K.COLORS[i] });
    a.obj.position.set((i % 2 ? 1 : -1) * (6.5 + (i >> 1) * 1.2), 0, 1.5); a.obj.rotation.y = (i % 2 ? -1 : 1) * Math.PI / 2; a.home = a.obj.position.clone(); a.goals = 0; a.res = []; a.power = 0; a.skill = 0.55 + S.rng() * 0.35;
    players.push(a);
  }
  for (let r = 0; r < 2; r++) for (const a of players) shots.push(a);
  S.events.push({ t: 0, s: "start", g: 0 });
}

function popup(txt, color) { popups.push({ txt, color, t: S.t }); }

function nextShot(t) {
  const a = shots.shift(); if (!a) return null;
  ball.b.position.set(0, 0.22, 0); ball.b.velocity.set(0, 0, 0); ball.b.angularVelocity.set(0, 0, 0);
  keeper.x = 0; keeper.y = 0; keeper.dive = 0; keeper.play("idle");
  for (const p of players) if (p !== a) { p.obj.position.copy(p.home); p.obj.rotation.y = p.home.x > 0 ? -Math.PI / 2 : Math.PI / 2; }
  a.obj.position.set(-0.6, 0, 3.2); a.obj.rotation.y = Math.PI + 0.2; a.play("idle");
  // where will it go? good shooters aim for the corners
  const side = S.rng() < 0.5 ? -1 : 1, corner = S.rng() < a.skill;
  const tx = corner ? side * (2.6 + S.rng() * 1.3) : side * S.rng() * 2.2, ty = corner ? (S.rng() < 0.5 ? 0.35 + S.rng() * 0.5 : 1.4 + S.rng() * 1.2) : 0.3 + S.rng() * 1.6;
  const guess = S.rng() < 0.55 ? Math.sign(tx) : -Math.sign(tx);
  return { a, t0: t, kickT: t + 1.15, tx, ty, guess, speed: 21 + S.rng() * 7, result: null, resT: 0, post: false };
}

export function frame(i) {
  S.t = i * K.DT; const t = S.t;
  if (!cur && t > GO) { cur = nextShot(t); if (cur) { S.ev("tick", 0.6); } }
  if (cur) {
    const a = cur.a, k = (t - cur.t0) / 1.15;
    if (t < cur.kickT) { a.obj.position.set(-0.6 + k * 0.45, 0, 3.2 - k * 3.0); a.play("run"); if (a.acts.run) a.acts.run.timeScale = 0.9; }
    else if (!cur.kicked) {
      cur.kicked = true; K.oneShot(a, a.has("kick") ? "kick" : "attack"); S.ev("punch", 0.9);
      const dz = GZ - 0.22, d = Math.hypot(cur.tx, dz), tf = d / cur.speed;
      ball.b.velocity.set(cur.tx / tf, (cur.ty - 0.22) / tf + 0.5 * 9.8 * tf, dz / tf); ball.b.angularVelocity.set(-20, (S.rng() - 0.5) * 10, 0);
      a.power = Math.max(a.power, cur.speed);
    }
    if (cur.kicked && !keeper.dive && t > cur.kickT + 0.12) { keeper.dive = cur.guess || (S.rng() < 0.5 ? -1 : 1); K.oneShot(keeper, "jump"); S.ev("whoosh", 0.5); }
    if (keeper.dive) { keeper.x += (keeper.dive * 2.6 - keeper.x) * 0.14; keeper.y = Math.min(0.9, keeper.y + 0.05); }
    for (let s = 0; s < 4; s++) S.world.step(K.DT / 4);
    const bp = ball.b.position;
    if (cur.kicked && !cur.result && bp.z < GZ + 0.7 && bp.z > GZ - 0.2) {               // reaching the keeper / the line
      if (Math.abs(bp.x - keeper.x) < 1.7 && bp.y < 2.6 && keeper.dive) { cur.result = "SAVED"; ball.b.velocity.set(keeper.dive * 4 + (S.rng() - 0.5) * 6, 4, 6); S.ev("bump", 1); S.ev("roar", 0.8); }
    }
    if (cur.kicked && !cur.result && bp.z < GZ - 0.25) {
      if (Math.abs(bp.x) < GW - 0.1 && bp.y < GH) { cur.result = "GOAL"; a.goals++; S.ev("win", 0.7); S.ev("plate", 0.6); netShake = 0.6; fx.emit(new THREE.Vector3(bp.x, bp.y, GZ - 1), 40, 6, 4, 0.8, 0.5); }
      else cur.result = cur.post ? "POST!" : "MISS";
    }
    if (cur.kicked && !cur.result && (t > cur.kickT + 2 || (bp.z > 1 && t > cur.kickT + 0.6))) cur.result = cur.post ? "POST!" : "MISS";
    if (cur.result && !cur.resT) { cur.resT = t; a.res.push(cur.result === "GOAL"); popup(cur.result === "GOAL" ? "GOAL!" : cur.result === "SAVED" ? "SAVED BY T-REX!" : cur.result, cur.result === "GOAL" ? "#7bff8f" : "#ff5a5a");
      if (cur.result === "GOAL") K.oneShot(a, a.has("win") ? "win" : "attack"); else { K.oneShot(keeper, "attack"); if (cur.result !== "SAVED") S.ev("chip", 0.5); } }
    if (cur.resT && t - cur.resT > 1.4) { cur = null; if (!shots.length && !winner) { winner = [...players].sort((m, n) => n.goals - m.goals || n.power - m.power)[0]; winT = t; S.ev("win", 1); } }
  } else for (let s = 0; s < 4; s++) S.world.step(K.DT / 4);
  ball.m.position.copy(ball.b.position); ball.m.quaternion.copy(ball.b.quaternion);
  keeper.obj.position.set(keeper.x, keeper.y * (keeper.dive ? 1 : 0), GZ - 0.6); keeper.obj.rotation.z = -keeper.dive * Math.min(0.9, Math.abs(keeper.x) * 0.4);
  if (!keeper.dive && keeper.lock <= 0) { keeper.play("idle"); keeper.x = Math.sin(t * 2) * 0.4; }
  keeper.lock -= K.DT; keeper.mixer.update(K.DT);
  for (const p of players) { if (winner === p && t - winT > 0.4 && p.lock <= 0) { p.obj.position.set(0, 0, 2); p.obj.rotation.y = 0; K.oneShot(p, p.has("win") ? "win" : "attack"); } p.lock -= K.DT; p.mixer.update(K.DT); }
  netShake = Math.max(0, netShake - K.DT); net.scale.z = 1 + Math.sin(t * 40) * netShake * 0.15;
  fx.step(K.DT, -6);
  // camera: TV view behind the shooter; after the shot, a reverse angle from beside the goal
  let pos, look;
  if (winner && t - winT > 0.5) { pos = new THREE.Vector3(1.6, 2, 6.3); look = new THREE.Vector3(0, 1.1, 2); }
  else if (cur && cur.kicked && t > cur.kickT + 0.35) { pos = new THREE.Vector3(4.5, 2.2, GZ + 5.5); look = new THREE.Vector3(ball.b.position.x * 0.4, 1.2, GZ); }
  else { pos = new THREE.Vector3(0.6, 2.4, 8.5); look = new THREE.Vector3(0, 1.2, GZ + 2); }
  K.camera(S, pos, look, 0.2, i === 0);
  if (window.SIM) { done = winner !== null && t - winT > 4.4; return { jpg: "", done }; }
  const jpg = K.render(S, hud);
  if (cur && cur.kicked && !cur.result && t < cur.kickT + 0.3 && i % 2 === 0) K.moment(S, 5 + (shots.length < 4 ? 2 : 0), "GOAL OR SAVE?", new THREE.Vector3(0, 1.2, GZ));
  done = winner !== null && t - winT > 4.4;
  return { jpg, done };
}

function hud() {
  K.title(S, "PENALTY vs T-REX KEEPER");
  K.pill(S, 24, 180, 420, 6 * 54 + 28, "rgba(10,14,40,0.65)");
  [...players].sort((m, n) => n.goals - m.goals).forEach((a, k) => {
    const y = 220 + k * 54;
    K.txt(S, a.name, 44, y, 32, a === (cur && cur.a) ? "#ffe45a" : "#fff", "left", "#0d0b20", 5);
    a.res.forEach((g, j) => { S.hctx.fillStyle = g ? "#4fd36b" : "#ff4d5e"; S.hctx.beginPath(); S.hctx.arc(250 + j * 40, y, 14, 0, 7); S.hctx.fill(); });
    K.txt(S, String(a.goals), 420, y, 34, "#ffd23c", "right", "#0d0b20", 5);
  });
  if (cur && !cur.kicked) K.txt(S, `${cur.a.name.toUpperCase()} TO SHOOT`, K.W / 2, K.H * 0.8, 58, "#fff");
  K.hook(S, "CAN THEY BEAT THE T-REX?", 2.6);
  popups = popups.filter((p) => S.t - p.t < 1.3);
  popups.slice(-1).forEach((p) => K.txt(S, p.txt, K.W / 2, K.H * 0.32, p.txt.length > 8 ? 80 : 130, p.color));
  if (winner) K.winnerCard(S, winner.name, winner.color, winT, "Who did you pick? Comment!");
}

export function info() { return K.info(S, { winner: winner ? winner.name : null, game: "Penalty vs T-Rex" }); }
