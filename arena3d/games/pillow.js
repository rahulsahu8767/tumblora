// MIDNIGHT PILLOW FIGHT (3D, cute animals): a sleepover! 6 animals on a giant bed swing pillows at each other.
// POW = feathers + knockback; fall off the bed and you're out. Twists: SUPER PILLOW (double knockback), JUMP ATTACK,
// and after a while "PILLOWS GET FLUFFIER" (everything hits harder). Last one on the bed wins. ~35 s.
import * as THREE from "three";
import * as K from "./kit.js";
import { cast, popups, panel, face } from "./cute.js";

const N = 6, BH = 2.9, TOP = 0.95, SC = 1.1;
let S, pl = [], fx, feathers, pop, endT = null, winner = null, power = 1, lampLight;

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 50, sky: ["#141b44", "#26306b", "#3b3f86"], fog: null, shadow: 8 });
  S.sun.intensity = 1.3; S.sun.color.set(0xb8c4ff);
  lampLight = new THREE.PointLight(0xffc27a, 30, 18, 1.6); lampLight.position.set(-4.6, 3, -3.4); S.scene.add(lampLight);
  // room: wooden floor, two walls, a window with the moon, a lamp, a rug
  const wood = K.canvasTex(256, 256, (x, w, h) => { for (let r = 0; r < 8; r++) { x.fillStyle = r % 2 ? "#b07a4a" : "#a06c3e"; x.fillRect(0, r * 32, w, 32); x.fillStyle = "rgba(0,0,0,0.15)"; x.fillRect(0, r * 32, w, 2); } });
  wood.wrapS = wood.wrapT = THREE.RepeatWrapping; wood.repeat.set(4, 4);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ map: wood, roughness: 0.8 })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; S.scene.add(fl);
  const paper = K.canvasTex(256, 256, (x, w, h) => { x.fillStyle = "#8fb5e8"; x.fillRect(0, 0, w, h); x.fillStyle = "rgba(255,255,255,0.35)";
    for (let i = 0; i < 40; i++) { x.beginPath(); x.arc((i * 53) % w, (i * 97) % h, 6, 0, Math.PI * 2); x.fill(); } });
  paper.wrapS = paper.wrapT = THREE.RepeatWrapping; paper.repeat.set(3, 2);
  const wm = new THREE.MeshStandardMaterial({ map: paper, roughness: 1 });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(20, 8), wm); back.position.set(0, 4, -6); back.receiveShadow = true; S.scene.add(back);
  const left = new THREE.Mesh(new THREE.PlaneGeometry(20, 8), wm); left.rotation.y = Math.PI / 2; left.position.set(-6, 4, 0); left.receiveShadow = true; S.scene.add(left);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2), new THREE.MeshBasicMaterial({ map: K.canvasTex(260, 200, (x, w, h) => {
    x.fillStyle = "#0e1640"; x.fillRect(0, 0, w, h); x.fillStyle = "#fff6c8"; x.beginPath(); x.arc(180, 60, 32, 0, Math.PI * 2); x.fill();
    x.fillStyle = "#0e1640"; x.beginPath(); x.arc(166, 52, 28, 0, Math.PI * 2); x.fill(); x.fillStyle = "#ffffff"; for (let i = 0; i < 30; i++) x.fillRect((i * 71) % w, (i * 37) % h, 2, 2);
    x.strokeStyle = "#e8d9b8"; x.lineWidth = 10; x.strokeRect(0, 0, w, h); x.beginPath(); x.moveTo(w / 2, 0); x.lineTo(w / 2, h); x.moveTo(0, h / 2); x.lineTo(w, h / 2); x.stroke(); }) }));
  win.position.set(2.8, 4.4, -5.98); S.scene.add(win);
  const lamp = new THREE.Group(), lb = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.25, 1.6, 12), K.mat(0xffffff)); lb.position.y = 0.8; lamp.add(lb);
  const sh = new THREE.Mesh(new THREE.ConeGeometry(0.6, 0.7, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0xffd08a, emissive: 0xffa040, emissiveIntensity: 0.8, side: THREE.DoubleSide })); sh.position.y = 1.9; lamp.add(sh);
  lamp.position.set(-4.6, 0, -3.8); S.scene.add(lamp);
  // the giant bed: frame, mattress with a quilt, headboard, spare pillows
  const quilt = K.canvasTex(256, 256, (x, w, h) => { const c = ["#ffb3c7", "#ffe08a", "#a8dcff", "#c9b3ff"]; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.fillStyle = c[(i + j * 3) % 4]; x.fillRect(i * 32, j * 32, 32, 32); }
    x.strokeStyle = "rgba(255,255,255,0.7)"; x.setLineDash([4, 4]); for (let i = 0; i <= 8; i++) { x.beginPath(); x.moveTo(i * 32, 0); x.lineTo(i * 32, h); x.moveTo(0, i * 32); x.lineTo(w, i * 32); x.stroke(); } });
  const mattress = new THREE.Mesh(new THREE.BoxGeometry(BH * 2 + 0.4, 0.5, BH * 2 + 0.4), [K.mat(0xf3f0ff), K.mat(0xf3f0ff), new THREE.MeshStandardMaterial({ map: quilt, roughness: 1 }), K.mat(0xf3f0ff), K.mat(0xf3f0ff), K.mat(0xf3f0ff)]);
  mattress.position.y = TOP - 0.25; mattress.castShadow = mattress.receiveShadow = true; S.scene.add(mattress);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(BH * 2 + 0.7, 0.45, BH * 2 + 0.7), K.mat(0x8a5a30)); frame.position.y = 0.25; frame.castShadow = true; S.scene.add(frame);
  const head = new THREE.Mesh(new THREE.BoxGeometry(BH * 2 + 0.7, 2.2, 0.25), K.mat(0x8a5a30)); head.position.set(0, 1.1, -BH - 0.45); head.castShadow = true; S.scene.add(head);
  for (const x of [-1.6, 1.6]) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 12), K.mat(0xffffff)); p.scale.set(1.6, 0.45, 0.8); p.position.set(x, TOP + 0.2, -BH + 0.3); S.scene.add(p); }
  fx = K.particles(S, 300, 0.25, 0xffffff, true);
  feathers = K.particles(S, 800, 0.22, 0xffffff, false);
  pop = popups(S);
  await K.font();
  pl = cast(S, N, SC);
  const pc = [0xffffff, 0xffd6e6, 0xd6ecff, 0xfff3b0, 0xe0d6ff, 0xd6ffe0];
  pl.forEach((a, k) => { const ang = k / N * Math.PI * 2;
    Object.assign(a, { px: Math.cos(ang) * 1.9, pz: Math.sin(ang) * 1.9, vx: 0, vz: 0, y: TOP, vy: 0, cd: 0.5 + S.rng() * 1.2, swing: 0, dizzy: 0, target: null, super: false, state: "bed", hits: 0 });
    const pw = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 12), K.mat(pc[k], 0.9)); pw.scale.set(1.3, 0.5, 0.9); pw.position.set(0.25, -0.2, 0.15); pw.castShadow = true; a.arms[1].add(pw); a.pillow = pw;
    a.obj.position.set(a.px, TOP, a.pz); });
  S.events.push({ t: 0, s: "start", g: 0 });
}

function alive() { return pl.filter((a) => a.state === "bed"); }
function hit(a, b) {
  const dx = b.px - a.px, dz = b.pz - a.pz, L = Math.hypot(dx, dz) || 1, k = (2.2 + S.rng() * 1.6) * power * (a.super ? 2 : 1) * (1 + b.hits * 0.15);
  b.vx += dx / L * k; b.vz += dz / L * k; b.vy = 2.5 + (a.super ? 2 : 0); b.dizzy = 0.45; b.hits++; b.land(1);
  feathers.emit(new THREE.Vector3(b.px, b.y + 1.1 * SC, b.pz), a.super ? 70 : 28, a.super ? 6 : 3.5, 3.5, 2.2, 0.5);
  S.ev("punch", a.super ? 1 : 0.7); S.ev("bump", 0.6);
  if (a.super) pop.add("SUPER PILLOW!!", a.color); else if (S.rng() < 0.35) pop.add(["POW!", "BOP!", "WHAM!", "FLUMP!"][Math.floor(S.rng() * 4)], "#ffffff", 0.8);
  a.super = false;
}

export function frame(i) {
  S.t = i * K.DT; const t = S.t, dt = K.DT, GO = 2.6, on = t >= GO && endT === null;
  K.countdownSounds(S, GO);
  if (Math.abs(t - 0.3) < dt / 2) pop.add("SLEEPOVER TIME...", "#ffffff", 1.9);
  if (Math.abs(t - GO) < dt / 2) pop.add("PILLOW FIGHT!!!", "#ffe45a");
  if (on && Math.abs(t - GO - 14) < dt / 2) { power = 1.6; pop.add("PILLOWS GET FLUFFIER!", "#ff9ad5", 2); S.ev("power", 0.9); }
  if (on && Math.abs(t - GO - 24) < dt / 2) { power = 2.4; pop.add("SUDDEN DEATH!", "#ff5a6e", 2); S.ev("power", 1); }
  for (const a of pl) {
    if (a.state === "fall") {
      a.vy -= 18 * dt; a.y += a.vy * dt; a.px += a.vx * dt; a.pz += a.vz * dt; a.obj.rotation.z += dt * 5;
      if (a.y <= 0) { a.y = 0; a.state = "floor"; a.out = true; a.obj.rotation.z = 0; a.land(1.3); S.ev("stomp", 0.6); S.ev("down", 0.8); a.floorT = t; }
      a.obj.position.set(a.px, a.y, a.pz); a.pose = "dizzy"; a.update(dt); continue;
    }
    if (a.state === "floor") { a.pose = t - a.floorT < 1.4 ? "dizzy" : "sad"; a.update(dt); continue; }
    const foes = alive().filter((b) => b !== a);
    if (on && foes.length) {
      if (!a.target || a.target.state !== "bed" || S.rng() < 0.004) a.target = foes.sort((m, n) => Math.hypot(m.px - a.px, m.pz - a.pz) - Math.hypot(n.px - a.px, n.pz - a.pz))[S.rng() < 0.7 ? 0 : Math.floor(S.rng() * foes.length)];
      const b = a.target, dx = b.px - a.px, dz = b.pz - a.pz, L = Math.hypot(dx, dz);
      if (a.dizzy > 0) { a.dizzy -= dt; a.pose = "dizzy"; }
      else if (a.swing > 0) { a.swing -= dt; a.pose = "push"; a.arms[1].rotation.x = -2.6 + (0.3 - a.swing) * 9;
        if (a.swing <= 0) { a.arms[1].rotation.x = 0; if (L < 1.45 && b.state === "bed") hit(a, b); else S.ev("whoosh", 0.3); a.cd = 0.7 + S.rng() * 0.9; } }
      else {
        a.cd -= dt;
        // stay away from the edge a little, walk toward the target
        const sp = 2.3, ex = -a.px * 0.5, ez = -a.pz * 0.5;
        if (L > 1.05) { a.vx += (dx / L * sp + ex - a.vx) * 0.2; a.vz += (dz / L * sp + ez - a.vz) * 0.2; a.pose = "walk"; }
        else { a.pose = "idle"; if (a.cd <= 0) { a.swing = 0.3; if (S.rng() < 0.12) { a.super = true; a.swing = 0.45; S.ev("power", 0.5); } } }
        if (a.cd < -0.5 && L > 2 && L < 3.2 && S.rng() < 0.02 && a.y <= TOP + 0.01) { a.vy = 6.5; a.vx = dx / L * 3.4; a.vz = dz / L * 3.4; pop.add(`${a.name.toUpperCase()}: JUMP ATTACK!`, a.color, 1.2); S.ev("whoosh", 0.6); a.cd = 0; a.swing = 0.55; }
      }
      face(a, Math.atan2(dx, dz), 0.25);
    } else a.pose = a === winner ? "cheer" : "idle";
    // physics on the bouncy mattress
    a.vy -= 18 * dt; a.y += a.vy * dt;
    if (a.y <= TOP) { if (a.vy < -3) { a.land(0.8); S.ev("bump", 0.25); } a.y = TOP; a.vy = a === winner && endT !== null ? 5 : 0; }
    a.px += a.vx * dt; a.pz += a.vz * dt;
    const fr = a.y > TOP + 0.01 ? 0.995 : 0.9; a.vx *= fr; a.vz *= fr;
    // bump into each other
    for (const b of alive()) if (b !== a) { const dx = b.px - a.px, dz = b.pz - a.pz, d = Math.hypot(dx, dz); if (d > 0 && d < 0.8) { const o = (0.8 - d) / 2; a.px -= dx / d * o; a.pz -= dz / d * o; b.px += dx / d * o; b.pz += dz / d * o; } }
    if (Math.abs(a.px) > BH || Math.abs(a.pz) > BH) {
      if (a.pz < -BH) { a.pz = -BH; a.vz = Math.abs(a.vz) * 0.5; }            // the headboard catches you
      else if (endT === null) { a.state = "fall"; a.vy = 3; pop.add(`${a.name.toUpperCase()} FELL OFF THE BED!`, a.color); S.ev("whoosh", 0.8); }
    }
    a.obj.position.set(a.px, a.y, a.pz);
    a.update(dt);
  }
  if (endT === null && t > GO + 1) { const al = alive(); if (al.length <= 1 || t > 56) { winner = al.length ? al.reduce((m, a) => (Math.hypot(a.px, a.pz) < Math.hypot(m.px, m.pz) ? a : m), al[0]) : pl[0]; endT = t; S.ev("win", 1); } }
  if (endT !== null && i % 6 === 0) feathers.emit(new THREE.Vector3((S.rng() - 0.5) * 6, 6, (S.rng() - 0.5) * 6), 12, 1, 0, 4, 2);
  fx.step(dt, -6); feathers.step(dt, -1.2);
  lampLight.intensity = 30 + Math.sin(t * 3) * 1.5;
  // camera
  let pos, look;
  if (endT !== null && t - endT > 0.6) { const w = winner.obj.position; pos = new THREE.Vector3(w.x + 3.2, w.y + 2.6, w.z + 5.2); look = new THREE.Vector3(w.x, w.y + 1, w.z); }
  else { const o = 0.5 + Math.sin(t * 0.18) * 0.5; pos = new THREE.Vector3(Math.sin(o) * 11, 9.5, Math.cos(o) * 11 + 1); look = new THREE.Vector3(0, TOP, 0.3); }
  K.camera(S, pos, look, 0.05, i === 0);
  const done = endT !== null && t - endT > 5;
  if (window.SIM) return { jpg: "", done };
  if (on && i % 3 === 0) { const f = pl.find((a) => a.state === "fall"); if (f) K.moment(S, 8 - alive().length, "FELL OFF!", f.obj.position.clone()); }
  return { jpg: K.render(S, hud), done };
}

function hud() {
  K.title(S, "PILLOW FIGHT");
  panel(S, pl);
  if (endT === null) K.nameTags(S, pl.filter((a) => a.state === "bed"), 2.3 * SC, 32);
  K.hook(S, "Who stays on the bed?", 2.2);
  K.countdown(S, 2.6);
  pop.draw(K.H * 0.72);
  if (endT !== null && S.t - endT > 0.6) K.winnerCard(S, winner.name, winner.color, endT + 0.6, "Was it your animal? Comment!");
}

export function info() { return K.info(S, { winner: winner ? winner.name : null, game: "Pillow Fight" }); }
