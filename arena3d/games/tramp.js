// TRAMPOLINE TO THE STARS (3D, cute animals): 4 animals on 4 trampolines. Every bounce goes higher (PERFECT BOUNCE
// = much higher, WOBBLE = lower), big jumps get a somersault. A bird flies through the sky: BONK, you fall. Land off
// the edge and you're out. First to touch the golden star 30 m up wins. Portrait camera rides up with the leader.
import * as THREE from "three";
import * as K from "./kit.js";
import { cast, ground, trees, balloons, popups } from "./cute.js";

const N = 4, SP = 2.1, SC = 1.3, GOAL = 30, G = 20, MAT = 0.75;
let S, pl = [], fx, conf, pop, endT = null, winner = null, star, birds = [], clouds = [], camY = 2;

function trampoline(x) {
  const g = new THREE.Group();
  const mat = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.04, 32), K.mat(0x222233, 0.9)); mat.position.y = MAT; g.add(mat);
  const pad = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.12, 12, 36), K.mat(0x3fa9ff, 0.5)); pad.rotation.x = Math.PI / 2; pad.position.y = MAT + 0.02; g.add(pad);
  for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2 + 0.78; const l = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, MAT, 8), K.mat(0x888899)); l.position.set(Math.cos(a) * 0.85, MAT / 2, Math.sin(a) * 0.85); g.add(l); }
  g.position.x = x; g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return { g, mat };
}
function starShape(r1, r2) { const s = new THREE.Shape(); for (let k = 0; k < 10; k++) { const r = k % 2 ? r2 : r1, a = k / 10 * Math.PI * 2 + Math.PI / 2; k ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); return s; }

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 55, sky: ["#2f7fe0", "#7cc4ff", "#d8f0ff"], fog: [0xd8f0ff, 40, 120], shadow: 8 });
  ground(S);
  trees(S, 9, 6, 11, { cz: -14 });
  balloons(S, 3, 4, 3.2, 0, -9);
  pl = cast(S, N, SC);
  pl.forEach((a, k) => { const x = (k - (N - 1) / 2) * SP, t = trampoline(x); S.scene.add(t.g);
    Object.assign(a, { tr: t, x, y: MAT + 1.2 + S.rng() * 0.6, vy: 0, h: 1.0, best: 0, flip: 0, flipDur: 0, state: "air", outT: 0 });
    a.obj.position.set(x, a.y, 0); });
  // sky stuff: clouds, the goal star, birds
  const cm = K.mat(0xffffff, 1);
  for (let k = 0; k < 22; k++) { const c = new THREE.Group(), y = 8 + k * 1.3 + S.rng() * 2, x = (S.rng() - 0.5) * 22, z = -6 - S.rng() * 10;
    for (let q = 0; q < 4; q++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.9 + S.rng() * 0.6, 14, 10), cm); b.position.set(q * 0.9 - 1.3, S.rng() * 0.4, 0); b.scale.y = 0.7; c.add(b); }
    c.position.set(x, y, z); S.scene.add(c); clouds.push(c); }
  star = new THREE.Mesh(new THREE.ExtrudeGeometry(starShape(1.2, 0.55), { depth: 0.3, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08 }),
    new THREE.MeshStandardMaterial({ color: 0xffd23c, emissive: 0xffb000, emissiveIntensity: 0.6, metalness: 0.4, roughness: 0.3 }));
  star.position.set(0, GOAL + 1.3, -0.15); S.scene.add(star);
  const ribbon = new THREE.Mesh(new THREE.BoxGeometry(N * SP + 1, 0.08, 0.08), new THREE.MeshBasicMaterial({ color: 0xffd23c })); ribbon.position.set(0, GOAL, 0); S.scene.add(ribbon);
  for (let k = 0; k < 3; k++) { const b = new THREE.Group(), body = new THREE.Mesh(new THREE.SphereGeometry(0.35, 14, 10), K.mat(0xff7043)); body.scale.set(1.3, 1, 1); b.add(body);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.25, 8), K.mat(0xffd23c)); beak.rotation.z = -Math.PI / 2; beak.position.x = 0.5; b.add(beak);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.8), K.mat(0xff9a70)); wing.position.y = 0.15; b.add(wing); b.wing = wing;
    for (const z of [-0.12, 0.12]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), K.mat(0x111111)); e.position.set(0.3, 0.12, z); b.add(e); }
    S.scene.add(b); birds.push({ m: b, y: 9 + k * 7 + S.rng() * 3, x: -12 - k * 9, sp: 3 + S.rng() * 1.5, dir: 1 }); }
  fx = K.particles(S, 400, 0.3, 0xffffff, true);
  conf = K.particles(S, 600, 0.3, 0xffd23c, false);
  pop = popups(S);
  await K.font();
  S.events.push({ t: 0, s: "start", g: 0 });
}

export function frame(i) {
  S.t = i * K.DT; const t = S.t, dt = K.DT, GO = 2.6, on = t >= GO;
  K.countdownSounds(S, GO);
  if (Math.abs(t - 0.3) < dt / 2) pop.add("TOUCH THE STAR!", "#ffe45a", 2);
  for (const a of pl) {
    if (a.state === "out") { a.outT += dt; a.pose = a.outT < 1.5 ? "dizzy" : "sad"; a.update(dt); continue; }
    if (a.state === "fall") {                          // fell off the edge: tumble onto the grass
      a.vy -= G * dt; a.y += a.vy * dt; a.obj.position.x += a.side * 2.2 * dt; a.obj.rotation.z += a.side * dt * 6;
      if (a.y <= 0) { a.y = 0; a.state = "out"; a.out = true; a.obj.rotation.z = 0; a.land(1.2); S.ev("bump", 0.9); S.ev("down", 0.8); fx.emit(a.obj.position, 20, 3, 2, 0.6, 0.6); }
      a.obj.position.y = a.y; a.pose = "dizzy"; a.update(dt); continue;
    }
    if (!on) { a.y = MAT + 1.2 + Math.abs(Math.sin(t * 2.2 + a.x)) * 0.6; a.obj.position.y = a.y; a.pose = "idle"; a.update(dt); continue; }
    a.vy -= G * dt; a.y += a.vy * dt;
    // bird bonk
    for (const b of birds) if (endT === null && Math.abs(b.m.position.y - (a.y + 0.8 * SC)) < 0.7 && Math.abs(b.m.position.x - a.x) < 0.7 && a.vy > -2 && !a.bonked) {
      a.bonked = 1; a.vy = -4; a.h = Math.max(1.5, a.h * 0.45); a.flipDur = 0; pop.add(`BONK! ${a.name.toUpperCase()} HIT A BIRD!`, a.color); S.ev("punch", 0.9); S.ev("pep", 0.6); fx.emit(b.m.position, 25, 4, 3, 0.6, 0.4); b.y += 6;
    }
    if (a.y <= MAT && a.vy < 0) {                     // landing on the mat -> next bounce
      a.y = MAT; a.land(1.3); a.bonked = 0; a.obj.rotation.x = 0; a.tr.mat.scale.y = 1;
      if (a.h > 7 && S.rng() < 0.07 && endT === null && pl.filter((b) => b.state !== "out" && b.state !== "fall").length > 2) {   // off the edge!
        a.state = "fall"; a.side = a.x < 0 ? -1 : 1; a.vy = 6; pop.add(`${a.name.toUpperCase()} BOUNCED OFF!`, a.color); S.ev("whoosh", 0.8); a.update(dt); continue;
      }
      let m = 1.18 + S.rng() * 0.2;
      const r = S.rng();
      if (r < 0.14 && a.h > 2) { m = 1.75; pop.add(`${a.name.toUpperCase()}: PERFECT BOUNCE!`, a.color); S.ev("power", 0.7); fx.emit(new THREE.Vector3(a.x, MAT, 0), 30, 4, 4, 0.6, 0.8); }
      else if (r < 0.26 && a.h > 4) { m = 0.62; pop.add("WOBBLE...", "#ffffff", 1.1); }
      a.h = Math.min(GOAL + 6, a.h * m + 0.3);
      a.vy = Math.sqrt(2 * G * a.h);
      a.flipDur = a.h > 5 && S.rng() < 0.6 ? 2 * a.vy / G : 0; a.flip = 0; a.flipDir = S.rng() < 0.5 ? 1 : -1;
      S.ev("pluck", 0.5); S.ev("bump", 0.35);
    }
    if (a.flipDur > 0) { a.flip += dt; a.obj.rotation.x = a.flipDir * Math.PI * 2 * Math.min(1, a.flip / (a.flipDur * 0.9)); }
    a.tr.mat.scale.y = 1; a.obj.position.set(a.x, a.y, 0); a.best = Math.max(a.best, a.y - MAT);
    a.pose = a === winner ? "cheer" : a.vy > 0 ? "jump" : "idle";
    if (endT === null && a.y - MAT >= GOAL) { winner = a; endT = t; S.ev("win", 1); S.ev("bell", 0.8); pop.add(`${a.name.toUpperCase()} TOUCHED THE STAR!`, a.color, 2.4);
      conf.emit(star.position, 120, 9, 6, 2.5, 2); }
    a.update(dt);
  }
  if (endT === null && on && t > 56) { winner = pl.reduce((m, a) => a.best > m.best ? a : m, pl[0]); endT = t; S.ev("win", 1); }
  for (const b of birds) { b.m.position.set(b.x += b.sp * dt * b.dir, b.y + Math.sin(t * 3 + b.y) * 0.3, 0.2); b.m.wing.rotation.x = Math.sin(t * 18) * 0.6;
    if (b.x > 14) { b.x = -14; b.y = 7 + S.rng() * 20; } }
  star.rotation.y = t * 1.5; star.scale.setScalar(1 + Math.sin(t * 5) * 0.06);
  if (endT !== null && i % 10 === 0) conf.emit(star.position, 25, 7, 3, 2.5, 2);
  fx.step(dt, -8); conf.step(dt, -3);
  // camera follows the highest jumper (portrait = the whole climb fits)
  const flying = pl.filter((a) => a.state !== "out" && a.state !== "fall");
  const top = endT !== null ? winner.y : Math.max(...(flying.length ? flying : pl).map((a) => a.y));
  const want = Math.max(3.2, top - 2.5);
  camY += (want - camY) * (want > camY ? 0.06 : 0.03);
  K.camera(S, new THREE.Vector3(Math.sin(t * 0.2) * 1.5, camY + 1.2, 13), new THREE.Vector3(0, camY, 0), 0.2, i === 0);
  const done = endT !== null && t - endT > 5;
  if (window.SIM) return { jpg: "", done };
  if (on && endT === null && i % 4 === 0) { const hs = flying.map((a) => a.y).sort((m, n) => n - m); K.moment(S, hs[0] + (hs.length > 1 && hs[0] - hs[1] < 2 ? 6 : 0), "SO HIGH!", new THREE.Vector3(0, camY, 0)); }
  return { jpg: K.render(S, hud), done };
}

function hud() {
  K.title(S, "TRAMPOLINE TO THE STARS");
  // altitude meter on the right: every animal's dot, the star on top
  const h = S.hctx, x = K.W - 70, y0 = 1500, y1 = 300;
  h.fillStyle = "rgba(15,10,40,0.55)"; h.beginPath(); h.roundRect(x - 26, y1 - 40, 52, y0 - y1 + 80, 26); h.fill();
  K.txt(S, "STAR", x, y1 - 12, 26, "#ffd23c");
  for (let m = 0; m <= GOAL; m += 10) K.txt(S, `${m}m`, x - 40, y0 - (y0 - y1) * m / GOAL, 24, "#ffffff", "right", "#1d1530", 4);
  pl.forEach((a) => { const hh = Math.max(0, Math.min(GOAL, a.y - MAT)), yy = y0 - (y0 - y1) * hh / GOAL;
    h.fillStyle = a.out ? "#777" : a.color; h.beginPath(); h.arc(x, yy, 15, 0, Math.PI * 2); h.fill(); h.lineWidth = 3; h.strokeStyle = "#1d1530"; h.stroke(); });
  K.pill(S, 24, 180, 330, N * 50 + 26, "rgba(15,10,40,0.6)");
  pl.forEach((a, k) => { const y = 218 + k * 50; K.txt(S, a.name, 44, y, 30, a.out ? "#8a8a99" : a.color, "left", "#1d1530", 5);
    K.txt(S, a.out ? "OUT" : `${Math.round(a.best)}m`, 340, y, 28, a.out ? "#ff5a6e" : "#ffe45a", "right", "#1d1530", 5); });
  if (endT === null) for (const a of pl) if (!a.out) { const p = K.screen(S, a.obj.position.clone().add(new THREE.Vector3(0, 2.2 * SC, 0)));
    if (p.on) K.txt(S, `${a.name} ${Math.round(Math.max(0, a.y - MAT))}m`, p.x, p.y, 30, a.color, "center", "#1d1530", 6); }
  K.hook(S, "Who reaches the star?", 2.2);
  K.countdown(S, 2.6);
  pop.draw(K.H * 0.8);
  if (endT !== null && S.t - endT > 0.8) K.winnerCard(S, winner.name, winner.color, endT + 0.8, "Which one did you pick? Comment!");
}

export function info() { return K.info(S, { winner: winner ? winner.name : null, game: "Trampoline to the Stars" }); }
