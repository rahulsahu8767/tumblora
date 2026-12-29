// SUMO PUSH (3D): 8 characters on a round ring above the sea. They charge and shove each other (rigid-body bumps,
// the faster push wins), the ring shrinks, whoever drops into the water is out. Last one standing wins.
import * as THREE from "three";
import * as K from "./kit.js";

const R0 = 6.2, GO = 3.6, SH0 = GO + 9, SH1 = GO + 20, SH2 = GO + 26;
let S, chars = [], radius = R0, ring, winner = null, winT = 0, done = false, splashes = [], places = [];

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 58, sky: ["#3d7fd6", "#9fd0ff", "#ffe9c7"], fog: [0xbfdcff, 45, 160], shadow: 12 });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), new THREE.MeshStandardMaterial({ color: 0x2f8fd8, roughness: 0.2, metalness: 0.25 }));
  sea.rotation.x = -Math.PI / 2; sea.position.y = -7; sea.receiveShadow = true; S.scene.add(sea);
  const top = K.canvasTex(512, 512, (x, w, h) => { x.fillStyle = "#e9cf94"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 3000; i++) { x.fillStyle = `rgba(120,90,40,${0.03 + S.rng() * 0.05})`; x.fillRect(S.rng() * w, S.rng() * h, 3, 3); }
    x.strokeStyle = "#ffffff"; x.lineWidth = 14; x.beginPath(); x.arc(w / 2, h / 2, w * 0.46, 0, 7); x.stroke();
    x.lineWidth = 9; x.beginPath(); x.moveTo(w * 0.42, h / 2); x.lineTo(w * 0.47, h / 2); x.moveTo(w * 0.53, h / 2); x.lineTo(w * 0.58, h / 2); x.stroke(); });
  ring = new THREE.Mesh(new THREE.CylinderGeometry(R0, R0 * 0.95, 1.2, 72),
    [K.mat(0xb88d52), new THREE.MeshStandardMaterial({ map: top, roughness: 0.95 }), K.mat(0xb88d52)]);
  ring.position.y = -0.6; ring.receiveShadow = true; ring.castShadow = true; S.scene.add(ring);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.4, 7, 24), K.mat(0x8a8f99, 0.9)); pillar.position.y = -4.6; S.scene.add(pillar);
  for (let i = 0; i < 16; i++) { const a = S.rng() * 6.28, d = 16 + S.rng() * 40;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.8 + S.rng() * 2.2), K.mat(0x7d8590, 0.95));
    rock.position.set(Math.cos(a) * d, -7.2, Math.sin(a) * d); S.scene.add(rock); }
  await K.font();
  chars = await K.characters(S, 8, 1.6);
  chars.forEach((c, i) => {
    const a = i / 8 * Math.PI * 2;
    c.b = K.body(S, Math.cos(a) * (R0 - 2.3), 0.45, Math.sin(a) * (R0 - 2.3));
    c.b.addEventListener("collide", (e) => { const o = chars.find((x) => x.b === e.body); if (o && c.i < o.i) clash(c, o); });
    c.obj.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
    Object.assign(c, { speed: 2.6 + S.rng() * 0.9, power: 0.85 + S.rng() * 0.35, nextDash: GO + 1.8 + S.rng() * 3.5, dash: 0, stun: 0, target: null, retarget: 0 });
  });
  S.events.push({ t: 0, s: "start", g: 0 });
}

function clash(a, b) {
  if (S.t < GO || a.out || b.out || winner) return;
  if (S.t - (a.hitT || 0) < 0.2 || S.t - (b.hitT || 0) < 0.2) return;
  const dx = b.b.position.x - a.b.position.x, dz = b.b.position.z - a.b.position.z, d = Math.hypot(dx, dz) || 1;
  const nx = dx / d, nz = dz / d;
  const va = a.b.velocity.x * nx + a.b.velocity.z * nz, vb = -(b.b.velocity.x * nx + b.b.velocity.z * nz);
  const [win, lose, sgn] = va * a.power >= vb * b.power ? [a, b, 1] : [b, a, -1];
  const rel = Math.max(1, Math.abs(va) + Math.abs(vb));
  const k = Math.min(6, 2.0 + rel * 0.45) * win.power;
  lose.b.velocity.set(sgn * nx * k, 2.2 + rel * 0.25, sgn * nz * k);
  lose.stun = 0.6; lose.hitT = win.hitT = S.t; win.b.velocity.x *= 0.3; win.b.velocity.z *= 0.3; win.dash = 0;
  S.ev(rel > 6 ? "punch" : "bump", Math.min(1, 0.35 + rel / 12));
}

function control(c, dt) {
  const p = c.b.position, v = c.b.velocity, r = Math.hypot(p.x, p.z);
  if (r > radius || p.y > 0.6 || p.y < 0.2) return;            // in the air or falling off
  if (r > radius - 1.0) { v.x *= 0.95; v.z *= 0.95; }          // feet dig in at the edge
  if (S.t < GO || winner) { v.x *= 0.8; v.z *= 0.8; return; }
  if (c.stun > 0) { c.stun -= dt; v.x *= 0.975; v.z *= 0.975; return; }
  if (c.dash > 0) { c.dash -= dt; return; }
  const alive = chars.filter((o) => o !== c && !o.out);
  if (!alive.length) return;
  if (S.t > c.retarget || !c.target || c.target.out) {
    alive.sort((m, n) => c.b.position.distanceTo(m.b.position) - c.b.position.distanceTo(n.b.position));
    c.target = S.rng() < 0.65 ? alive[0] : alive[Math.floor(S.rng() * alive.length)];
    c.retarget = S.t + 1.2 + S.rng() * 1.5;
  }
  const tp = c.target.b.position;
  let dx = tp.x - p.x, dz = tp.z - p.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
  if (S.t > c.nextDash && d < 4.5 && d > 1.1 && r < radius - 1.6) {                    // charge!
    const k = 6.0 * c.power; v.x = dx * k; v.z = dz * k; c.dash = 0.32; c.nextDash = S.t + 2.2 + S.rng() * 2.4; S.ev("power", 0.18); return;
  }
  let wx = dx * c.speed, wz = dz * c.speed;
  const edge = r - (radius - 1.3);
  if (edge > 0) { wx -= p.x / r * edge * 4; wz -= p.z / r * edge * 4; }   // too close to the edge: step back in
  v.x += (wx - v.x) * 0.15; v.z += (wz - v.z) * 0.15;
}

function ground(c) {  // the ring holds you up while you are over it (no collider, because it shrinks)
  const p = c.b.position, v = c.b.velocity;
  if ((Math.hypot(p.x, p.z) < radius || c === winner) && p.y < 0.45 && p.y > 0.0) { p.y = 0.45; if (v.y < 0) v.y = 0; }
}

function splash(x, z) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.12, 8, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }));
  m.rotation.x = Math.PI / 2; m.position.set(x, -6.95, z); S.scene.add(m); splashes.push({ m, age: 0 });
}

export function frame(i) {
  S.t = i * K.DT; const t = S.t;
  K.countdownSounds(S, GO);
  const before = radius;
  if (!winner) radius = t < SH0 ? R0 : t < SH1 ? R0 - (R0 - 2.6) * (t - SH0) / (SH1 - SH0) : Math.max(0.9, 2.6 - 1.7 * (t - SH1) / (SH2 - SH1));
  if (before === R0 && radius < R0) S.ev("power", 0.6);
  ring.scale.set(radius / R0, 1, radius / R0);
  for (let s = 0; s < 4; s++) {
    for (const c of chars) if (!c.out) control(c, K.DT / 4);
    S.world.step(K.DT / 4);
    for (const c of chars) if (!c.out) ground(c);
  }
  // falls, the winner, the forced end
  for (const c of chars) {
    if (!c.out && c.b.position.y < -6.4) { c.out = true; c.outT = t; places.unshift(c); splash(c.b.position.x, c.b.position.z); S.ev("down", 0.6); }
  }
  let alive = chars.filter((c) => !c.out);
  if (!winner && alive.length === 0) {           // the last two fell together: the one that fell last stays in
    const back = places[0]; back.out = false; places.shift(); back.b.position.set(0, 1.2, 0); back.b.velocity.set(0, 0, 0); alive = [back];
  }
  if (!winner && t > SH2 + 7 && alive.length > 1) alive.sort((a, b) => Math.hypot(a.b.position.x, a.b.position.z) - Math.hypot(b.b.position.x, b.b.position.z));
  if (!winner && (alive.length === 1 || t > SH2 + 7)) { winner = alive[0]; winT = t; S.ev("win", 0.9); }
  for (const c of chars) {
    const p = c.b.position;
    if (c.out && p.y < -7.6) { c.obj.visible = false; continue; }
    const sp = K.follow(c, c.b);
    if (c === winner && t - winT > 0.3) { c.play("emote-yes"); c.obj.rotation.y += (0 - c.obj.rotation.y) * 0.1; }
    else if (c.out || p.y < 0.2 || p.y > 0.75 || c.stun > 0) c.play("fall", 0.08);
    else if (t < GO) c.play("idle");
    else c.play(sp > 2.6 ? "sprint" : sp > 0.6 ? "walk" : "idle");
  }
  for (const s of splashes) { s.age += K.DT; s.m.scale.setScalar(1 + s.age * 5); s.m.material.opacity = Math.max(0, 1 - s.age / 0.9); }
  // camera: the whole ring, closer as it shrinks; then the winner
  const cx = alive.reduce((a, c) => a + c.b.position.x, 0) / Math.max(1, alive.length) * 0.35;
  const cz = alive.reduce((a, c) => a + c.b.position.z, 0) / Math.max(1, alive.length) * 0.35;
  const dist = 6.5 + radius * 2.1;
  let pos = new THREE.Vector3(cx, dist * 0.72, cz + dist * 0.69), look = new THREE.Vector3(cx, -0.4, cz);
  if (winner && t - winT > 0.6) { const w = winner.b.position; pos = new THREE.Vector3(w.x, 2.8, w.z + 6.2); look = new THREE.Vector3(w.x, 1.1, w.z); }
  K.camera(S, pos, look, 0.07, i === 0);
  if (window.SIM) { done = winner !== null && t - winT > 4.2; return { jpg: "", done }; }
  const jpg = K.render(S, () => hud(alive));
  if (!winner && t > GO + 1.5 && i % 3 === 0) {  // thumbnail: the final two face to face, or people flying off the edge
    const flying = chars.filter((c) => !c.out && Math.hypot(c.b.position.x, c.b.position.z) > radius - 0.2 && c.b.position.y > 0.3).length;
    let s = flying * 1.5 + (8 - alive.length) * 0.3, label = "WHO FALLS?";
    if (alive.length === 2) { const d = alive[0].b.position.distanceTo(alive[1].b.position); s += 6 + 2 / (d + 0.5); label = "FINAL 2!"; }
    const mid = new THREE.Vector3(cx / 0.35, 1.0, cz / 0.35);
    K.moment(S, s, label, mid);
  }
  done = winner !== null && t - winT > 4.2;
  return { jpg, done };
}

function hud(alive) {
  K.title(S, "SUMO PUSH");
  K.pill(S, 24, 180, 330, 8 * 58 + 30, "rgba(15,10,40,0.6)");
  chars.forEach((c, k) => {
    const y = 222 + k * 58, out = c.out;
    S.hctx.fillStyle = out ? "#666" : c.color; S.hctx.beginPath(); S.hctx.arc(60, y, 14, 0, 7); S.hctx.fill();
    K.txt(S, c.name, 90, y + 2, 34, out ? "#8a8a9a" : "#fff", "left", "#1d1530", 6);
    if (out) { S.hctx.strokeStyle = "#ff4d5e"; S.hctx.lineWidth = 5; S.hctx.beginPath(); S.hctx.moveTo(84, y + 2); S.hctx.lineTo(320, y + 2); S.hctx.stroke(); }
  });
  K.pill(S, K.W - 250, 180, 220, 80, "rgba(15,10,40,0.6)");
  K.txt(S, `${alive.length} LEFT`, K.W - 140, 222, 46, alive.length <= 2 ? "#ffd23c" : "#fff");
  K.nameTags(S, chars, 2.5, 32);
  K.hook(S, "PICK YOUR FIGHTER!");
  K.countdown(S, GO);
  if (S.t > SH0 && S.t < SH0 + 1.6) K.txt(S, "THE RING SHRINKS!", K.W / 2, K.H * 0.36, 80, "#ff8a3c");
  if (winner) K.winnerCard(S, winner.name, winner.color, winT);
}

export function info() { return K.info(S, { winner: winner ? winner.name : null, game: "Sumo Push" }); }
