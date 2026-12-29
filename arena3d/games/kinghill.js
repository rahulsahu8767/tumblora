// DINO KING OF THE HILL (3D): 6 animated dinosaurs (Quaternius, CC0) climb a volcano. Whoever stands on the summit
// wears the crown and its crown timer runs; the others charge and shove the king down the slope (heavier dinos push
// harder). Lava rises around the volcano and swallows anyone too low. First to 12 s as king wins. ~50 s.
import * as THREE from "three";
import * as CANNON from "cannon-es";
import * as K from "./kit.js";

const GO = 2.8, TOP = 6, RT = 4.2, RB = 22, NEED = 14;
const DINOS = [
  { key: "trex", name: "T-REX", h: 2.6, r: 0.85, m: 4, sp: 4.0, color: "#ff5a3c" },
  { key: "raptor", name: "RAPTOR", h: 1.5, r: 0.5, m: 1, sp: 5.0, color: "#ffd23c" },
  { key: "triceratops", name: "TRICERATOPS", h: 1.8, r: 0.75, m: 3.5, sp: 4.1, color: "#4db5ff" },
  { key: "stegosaurus", name: "STEGOSAURUS", h: 2.0, r: 0.8, m: 3, sp: 4.0, color: "#7be07b" },
  { key: "apatosaurus", name: "LONG NECK", h: 3.2, r: 0.9, m: 4.5, sp: 3.7, color: "#c58bff" },
  { key: "parasaurolophus", name: "PARASAUR", h: 2.2, r: 0.7, m: 2, sp: 4.6, color: "#ff7bd0" },
];
let kingSince = 0, announced = null, lastCall = 0;
let S, dinos = [], lava, lavaY = -0.6, crown, king = null, fx, smoke, popups = [], winner = null, winT = 0, done = false, camMode = 0, camUntil = 0, stompT = 0;

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 55, sky: ["#2a0a0a", "#8a2a1a", "#ff8a3a"], fog: [0x6a2a1a, 40, 150], shadow: 18 });
  S.world.defaultContactMaterial.friction = 0;
  const rockTex = K.canvasTex(256, 256, (x, w, h) => { x.fillStyle = "#4a3428"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 3000; i++) { x.fillStyle = `rgba(${20 + S.rng() * 60},${10 + S.rng() * 30},${5 + S.rng() * 20},0.6)`; x.fillRect(S.rng() * w, S.rng() * h, 3, 3); } });
  rockTex.wrapS = rockTex.wrapT = THREE.RepeatWrapping; rockTex.repeat.set(6, 2);
  const hill = new THREE.Mesh(new THREE.CylinderGeometry(RT, RB, TOP, 48, 1), new THREE.MeshStandardMaterial({ map: rockTex, roughness: 1 }));
  hill.position.y = TOP / 2;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(RB + 14, 48), K.mat(0x3a2a22, 1)); floor.rotation.x = -Math.PI / 2; floor.position.y = 0.0; floor.receiveShadow = true; S.scene.add(floor); hill.receiveShadow = true; S.scene.add(hill);
  const cap = new THREE.Mesh(new THREE.CircleGeometry(RT, 40), K.mat(0x6a5040, 1)); cap.rotation.x = -Math.PI / 2; cap.position.y = TOP + 0.01; cap.receiveShadow = true; S.scene.add(cap);
  const flag = new THREE.Mesh(new THREE.RingGeometry(RT - 0.35, RT - 0.15, 48), new THREE.MeshBasicMaterial({ color: 0xffd23c })); flag.rotation.x = -Math.PI / 2; flag.position.y = TOP + 0.03; S.scene.add(flag);
  const body = new CANNON.Body({ mass: 0, shape: new CANNON.Cylinder(RT, RB, TOP, 32), position: new CANNON.Vec3(0, TOP / 2, 0) }); S.world.addBody(body);
  S.world.addBody(new CANNON.Body({ mass: 0, shape: new CANNON.Plane(), quaternion: new CANNON.Quaternion().setFromEuler(-Math.PI / 2, 0, 0), position: new CANNON.Vec3(0, 0, 0) }));
  const lavaTex = K.canvasTex(256, 256, (x, w, h) => { x.fillStyle = "#ff5a10"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(${200 + S.rng() * 55},${S.rng() * 120},0,0.7)`; x.beginPath(); x.arc(S.rng() * w, S.rng() * h, 6 + S.rng() * 22, 0, 7); x.fill(); }
    for (let i = 0; i < 40; i++) { x.fillStyle = "rgba(60,20,10,0.6)"; x.beginPath(); x.arc(S.rng() * w, S.rng() * h, 4 + S.rng() * 12, 0, 7); x.fill(); } });
  lavaTex.wrapS = lavaTex.wrapT = THREE.RepeatWrapping; lavaTex.repeat.set(12, 12);
  lava = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshBasicMaterial({ map: lavaTex })); lava.rotation.x = -Math.PI / 2; lava.position.y = lavaY; S.scene.add(lava);
  for (let i = 0; i < 18; i++) { const a = S.rng() * 6.28, d = 35 + S.rng() * 50, h = 8 + S.rng() * 25;   // far volcanoes and rocks
    const v = new THREE.Mesh(new THREE.ConeGeometry(6 + S.rng() * 10, h, 12), K.mat(0x2a1a14, 1)); v.position.set(Math.cos(a) * d, h / 2 - 2, Math.sin(a) * d); S.scene.add(v); }
  crown = new THREE.Group();
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0xffd23c, metalness: 0.8, roughness: 0.25, side: THREE.DoubleSide })); crown.add(band);
  for (let k = 0; k < 6; k++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 6), band.material); const a = k / 6 * 6.28; sp.position.set(Math.cos(a) * 0.4, 0.27, Math.sin(a) * 0.4); crown.add(sp); }
  crown.visible = false; S.scene.add(crown);
  fx = K.particles(S, 600, 0.35, 0xff7a20, true); smoke = K.particles(S, 300, 1.4, 0x555555, false);
  await K.font();
  for (let i = 0; i < DINOS.length; i++) {
    const d = DINOS[i], a = await K.actor(S, `/assets/dinos/${d.key}.glb`, { height: d.h, name: d.name, color: d.color });
    const ang = i / DINOS.length * Math.PI * 2, rr = RB + 2;
    a.b = new CANNON.Body({ mass: d.m, shape: new CANNON.Sphere(d.r), position: new CANNON.Vec3(Math.cos(ang) * rr, d.r, Math.sin(ang) * rr), fixedRotation: true, linearDamping: 0.05 });
    a.b.addEventListener("collide", (e) => { const o = dinos.find((x) => x.b === e.body); if (o && a.i < o.i) clash(a, o); });
    S.world.addBody(a.b); a.obj.rotation.y = Math.atan2(-Math.cos(ang), -Math.sin(ang)); a.tint(0.4, 0.15);
    Object.assign(a, { i, d, crownT: 0, stun: 0, out: false, nextCharge: GO + 3 + S.rng() * 3, charge: 0, wob: S.rng() * 6 });
    dinos.push(a);
  }
  S.events.push({ t: 0, s: "start", g: 0 });
}

function popup(txt, color) { popups.push({ txt, color, t: S.t }); }

function clash(a, b) {
  if (S.t < GO || a.out || b.out || winner || S.t - (a.hitT || 0) < 0.3 || S.t - (b.hitT || 0) < 0.3) return;
  const dx = b.b.position.x - a.b.position.x, dz = b.b.position.z - a.b.position.z, d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d;
  const pa = (Math.hypot(a.b.velocity.x, a.b.velocity.z) + (a.charge > 0 ? 6 : 0)) * a.d.m, pb = (Math.hypot(b.b.velocity.x, b.b.velocity.z) + (b.charge > 0 ? 6 : 0)) * b.d.m;
  const [win, lose, sgn] = pa >= pb ? [a, b, 1] : [b, a, -1];
  const k = Math.min(12, 4 + (Math.max(pa, pb) / lose.d.m) * 0.5);
  lose.b.velocity.set(sgn * nx * k, 3.5, sgn * nz * k); lose.stun = 1.0; a.hitT = b.hitT = S.t; win.charge = 0;
  K.oneShot(win, "attack"); S.ev("punch", 0.8); S.ev("roar", 0.35);
}

function control(a, dt) {
  const p = a.b.position, v = a.b.velocity, r = Math.hypot(p.x, p.z);
  if (a.out || winner) { v.x *= 0.9; v.z *= 0.9; return; }
  if (S.t < GO) { v.x = v.z = 0; return; }
  if (a.stun > 0) { a.stun -= dt; return; }
  const onTop = p.y > TOP - 0.3 && r < RT;
  let tx = 0, tz = 0;
  if (onTop && king && king !== a) { tx = king.b.position.x; tz = king.b.position.z; }        // go for the king
  else if (onTop && king === a) { tx = Math.sin(S.t * 0.7 + a.wob) * 1.2; tz = Math.cos(S.t * 0.7 + a.wob) * 1.2; }   // the king holds the middle
  const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz) || 1;
  if (onTop && king && king !== a && d < 4.5 && S.t > a.nextCharge) { a.charge = 0.5; a.nextCharge = S.t + 2 + S.rng() * 2.5; v.x = dx / d * a.d.sp * 2.1; v.z = dz / d * a.d.sp * 2.1; S.ev("roar", 0.4); return; }
  if (a.charge > 0) { a.charge -= dt; return; }
  const sp = a.d.sp * (onTop ? 0.8 : 1);
  v.x += (dx / d * sp - v.x) * 0.15; v.z += (dz / d * sp - v.z) * 0.15;
}

export function frame(i) {
  S.t = i * K.DT; const t = S.t;
  K.countdownSounds(S, GO);
  if (Math.abs(t - 1.0) < K.DT / 2) S.ev("roar", 1);
  const prevLava = lavaY;
  lavaY = t < GO + 10 ? -0.6 : Math.min(TOP - 1.2, -0.6 + (t - GO - 10) * 0.2);
  if (prevLava < 0 && lavaY >= 0) { popup("THE LAVA IS RISING!", "#ff8a3c"); S.ev("fire", 0.9); }
  lava.position.y = lavaY; lava.material.map.offset.x = t * 0.01; lava.material.map.offset.y = t * 0.006;
  for (let s = 0; s < 4; s++) { for (const a of dinos) control(a, K.DT / 4); S.world.step(K.DT / 4); }
  // who is king? (the summit, and if two are there the one nearest the middle)
  const top = dinos.filter((a) => !a.out && a.b.position.y > TOP - 0.3 && Math.hypot(a.b.position.x, a.b.position.z) < RT - 0.2);
  const newKing = top.sort((m, n) => Math.hypot(m.b.position.x, m.b.position.z) - Math.hypot(n.b.position.x, n.b.position.z))[0] || null;
  if (newKing !== king) { king = newKing; kingSince = t; }
  if (king && king !== announced && t - kingSince > 0.7 && t - lastCall > 1.5 && t > GO) { announced = king; lastCall = t; S.ev("bell", 0.6); popup(`${king.name} IS KING!`, king.color); }
  if (king && !winner && t > GO) { king.crownT += K.DT; if (king.crownT >= NEED) { winner = king; winT = t; S.ev("win", 1); S.ev("roar", 1); } }
  for (const a of dinos) {
    const p = a.b.position;
    if (!a.out && p.y - a.d.r * 0.5 < lavaY && t > GO) {                                    // into the lava
      a.out = true; S.ev("fire", 1); S.ev("down", 0.7); popup(`${a.name} FELL IN THE LAVA!`, "#ff5a10");
      fx.emit(new THREE.Vector3(p.x, lavaY + 0.3, p.z), 60, 6, 6, 0.9, 1); smoke.emit(new THREE.Vector3(p.x, lavaY + 0.5, p.z), 12, 2, 3, 1.4, 1);
    }
    if (a.out) { a.obj.position.y = Math.max(lavaY - a.d.h, a.obj.position.y - 0.04); a.mixer.update(K.DT); continue; }
    a.obj.position.set(p.x, p.y - a.d.r, p.z);
    if (a === winner && t - winT > 0.4) { a.obj.rotation.y += (0 - a.obj.rotation.y) * 0.08; if (a.lock <= 0) K.oneShot(a, "attack"); a.mixer.update(K.DT); continue; }
    if (a.stun > 0) { if (a.lock <= 0) K.oneShot(a, "jump"); a.mixer.update(K.DT); continue; }
    K.drive(a, a.b, K.DT, { runAt: 1.8, scale: 2.2 / a.d.h + 0.4 });
  }
  if (!winner && t > GO + 44) {                                                            // time is up: most crown time
    const alive = dinos.filter((a) => !a.out); winner = (alive.length ? alive : dinos).sort((m, n) => n.crownT - m.crownT)[0]; winT = t; S.ev("win", 1);
  }
  if (!winner) { const alive = dinos.filter((a) => !a.out); if (alive.length === 1 && t > GO) { winner = alive[0]; winT = t; S.ev("win", 1); } }
  const wearer = winner || king;
  crown.visible = !!wearer;
  if (wearer) { crown.position.set(wearer.b.position.x, wearer.b.position.y - wearer.d.r + wearer.d.h + 0.25 + Math.sin(t * 4) * 0.05, wearer.b.position.z); crown.rotation.y += 0.05; }
  if (t > GO && t - stompT > 0.5 && !winner) { stompT = t; S.ev("stomp", 0.2); }
  if (i % 4 === 0) fx.emit(new THREE.Vector3((S.rng() - 0.5) * 60, lavaY + 0.2, (S.rng() - 0.5) * 60), 6, 2, 5, 0.7, 2);   // lava bubbles
  fx.step(K.DT, -6); smoke.step(K.DT, 1);
  // camera
  if (t > camUntil) { camMode = (camMode + 1) % 3; camUntil = t + 4.5 + S.rng() * 1.5; S.camCut = true; }
  let pos, look;
  const kp = wearer ? wearer.b.position : { x: 0, y: TOP, z: 0 };
  if (winner && t - winT > 0.5) { pos = new THREE.Vector3(kp.x + 2.5, kp.y + winner.d.h * 0.7 + 0.6, kp.z + winner.d.h * 1.9 + 1.5); look = new THREE.Vector3(kp.x, kp.y + winner.d.h * 0.4, kp.z); }
  else if (t < GO + 3 || camMode === 0) { pos = new THREE.Vector3(0, 19, 34); look = new THREE.Vector3(0, 1.5, 0); }
  else if (camMode === 1) { pos = new THREE.Vector3(9, TOP + 6, 11); look = new THREE.Vector3(0, TOP, 0); }
  else { pos = new THREE.Vector3(kp.x - 6, TOP + 3.5, kp.z + 8); look = new THREE.Vector3(kp.x, TOP + 1, kp.z); }
  K.camera(S, pos, look, S.camCut ? 1 : 0.1, i === 0 || S.camCut); S.camCut = false;
  if (window.SIM) { done = winner !== null && t - winT > 4.6; return { jpg: "", done }; }
  const jpg = K.render(S, hud);
  if (!winner && king && camMode === 1 && i % 3 === 0) { const close = dinos.filter((a) => !a.out && a !== king && a.b.position.distanceTo(king.b.position) < 3.5).length;
    K.moment(S, close + king.crownT / NEED * 2, "WHO IS KING?", new THREE.Vector3(king.b.position.x, king.b.position.y + 1, king.b.position.z)); }
  done = winner !== null && t - winT > 4.6;
  return { jpg, done };
}

function hud() {
  K.title(S, "KING OF THE HILL");
  K.pill(S, 24, 180, 440, 6 * 58 + 28, "rgba(20,6,6,0.65)");
  [...dinos].sort((m, n) => n.crownT - m.crownT).forEach((a, k) => {
    const y = 222 + k * 58;
    K.txt(S, (a === king ? "👑 " : "") + a.name, 44, y, 30, a.out ? "#77707a" : a.color, "left", "#140808", 5);
    if (a.out) K.txt(S, "LAVA", 450, y, 26, "#ff5a10", "right", "#140808", 5);
    else { K.hpBar(S, 380, y - 6, 120, a.crownT / NEED, "#ffd23c"); K.txt(S, `${a.crownT.toFixed(0)}s`, 455, y, 24, "#ffd23c", "right", "#140808", 4); }
  });
  for (const a of dinos) if (!a.out) { const p = K.screen(S, a.obj.position.clone().add(new THREE.Vector3(0, a.d.h + 0.7, 0))); if (p.on) K.txt(S, a.name, p.x, p.y, 28, a.color, "center", "#140808", 6); }
  K.txt(S, `FIRST TO ${NEED}s AS KING WINS`, K.W / 2, 172, 32, "#ffd23c", "center", "#140808", 5);
  K.hook(S, "PICK YOUR DINO!", 2.4);
  K.countdown(S, GO);
  popups = popups.filter((p) => S.t - p.t < 1.5);
  popups.slice(-2).forEach((p, k) => K.txt(S, p.txt, K.W / 2, K.H * 0.36 + k * 86, 64, p.color));
  if (winner) K.winnerCard(S, winner.name, winner.color, winT, "Which dino did you pick? Comment!");
}

export function info() { return K.info(S, { winner: winner ? winner.name : null, game: "King of the Hill" }); }
