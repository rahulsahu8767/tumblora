// MUSICAL CHAIRS (3D, cute animals): 6 kawaii animals walk around a ring of chairs at a garden party while the music
// plays. Music stops -> everybody scrambles for a seat; whoever is left standing is OUT and a chair is taken away.
// Last animal sitting wins. The music only plays while they walk (music_gate -> Python mixer). ~40 s.
import * as THREE from "three";
import * as K from "./kit.js";
import { cute, ALL_KINDS, walkTo, face } from "./cute.js";

const N = 6, RC = 2.1, RW = 3.25, SC = 1.25;
let S, pl = [], chairs = [], fx, conf, notes, phase = "intro", phT = 0, round = 0, gate = [], popups = [], winner = null, endT = null, loser = null, speaker;

function chairMesh(col) {
  const g = new THREE.Group(), wood = K.mat(0xc98a4b, 0.8), cush = K.mat(col, 0.7);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 0.9), wood); seat.position.y = 0.62; g.add(seat);
  const c = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.1, 0.8), cush); c.position.y = 0.72; g.add(c);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.12), wood); back.position.set(0, 1.12, -0.42); g.add(back);
  const heart = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), cush); heart.scale.set(1, 1, 0.5); heart.position.set(0, 1.2, -0.35); g.add(heart);
  for (const [x, z] of [[-0.4, -0.38], [0.4, -0.38], [-0.4, 0.38], [0.4, 0.38]]) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.62, 8), wood); l.position.set(x, 0.31, z); g.add(l);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.scale.setScalar(SC); return g;
}

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 50, sky: ["#7cc8ff", "#cdeeff", "#fff3e6"], fog: [0xe6f4ff, 30, 80], shadow: 12 });
  const grass = K.canvasTex(256, 256, (x, w, h) => { x.fillStyle = "#86d26a"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 2200; i++) { x.fillStyle = `rgba(${70 + S.rng() * 50},${160 + S.rng() * 60},${50 + S.rng() * 30},0.55)`; x.fillRect(S.rng() * w, S.rng() * h, 2, 5); } });
  grass.wrapS = grass.wrapT = THREE.RepeatWrapping; grass.repeat.set(20, 20);
  const g = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ map: grass, roughness: 1 })); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; S.scene.add(g);
  const rug = new THREE.Mesh(new THREE.CircleGeometry(4.6, 64), new THREE.MeshStandardMaterial({ roughness: 1, map: K.canvasTex(512, 512, (x, w, h) => {
    for (let r = 8; r > 0; r--) { x.fillStyle = r % 2 ? "#ffd6e6" : "#fff1a8"; x.beginPath(); x.arc(w / 2, h / 2, r / 8 * w / 2, 0, Math.PI * 2); x.fill(); } }) }));
  rug.rotation.x = -Math.PI / 2; rug.position.y = 0.01; rug.receiveShadow = true; S.scene.add(rug);
  // party decor: balloon bunches, a speaker, bunting poles, little trees
  const bal = [0xff5a7a, 0x5ab4ff, 0xffd23c, 0x7be07b, 0xc58bff, 0xff9a3c];
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * Math.PI * 2 + 0.4, R = 7 + S.rng() * 1.5, bx = Math.cos(a) * R, bz = Math.sin(a) * R;
    for (let q = 0; q < 3; q++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 16), K.mat(bal[(k + q) % 6], 0.3)); b.scale.y = 1.2;
      b.position.set(bx + (q - 1) * 0.5, 3.2 + (q % 2) * 0.5, bz); b.castShadow = true; S.scene.add(b);
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 3, 4), K.mat(0xffffff)); st.position.set(bx + (q - 1) * 0.25, 1.5, bz); S.scene.add(st); }
  }
  for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, R = 12 + S.rng() * 4;
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 2, 8), K.mat(0x8a5a30)); tr.position.set(Math.cos(a) * R, 1, Math.sin(a) * R); S.scene.add(tr);
    const lf = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 12), K.mat(0x4fb84a)); lf.position.set(Math.cos(a) * R, 2.8, Math.sin(a) * R); lf.castShadow = true; S.scene.add(lf); }
  speaker = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1.5, 0.8), K.mat(0x3a3550)); box.position.y = 0.75; speaker.add(box);
  for (const y of [0.45, 1.1]) { const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 20), K.mat(0x777799)); cone.rotation.x = Math.PI / 2; cone.position.set(0, y, 0.41); speaker.add(cone); }
  speaker.position.set(0, 0, -5.6); speaker.traverse((o) => { if (o.isMesh) o.castShadow = true; }); S.scene.add(speaker);
  // chairs: N-1, in a ring, seats facing outwards
  for (let k = 0; k < N - 1; k++) { const m = chairMesh(bal[k % 6]); S.scene.add(m); chairs.push({ m, ang: 0, want: 0, taken: null, gone: false }); }
  layChairs(true);
  fx = K.particles(S, 400, 0.35, 0xffffff, true);
  conf = K.particles(S, 500, 0.3, 0xffd23c, false);
  notes = K.particles(S, 80, 0.5, 0x9b7bff, true);
  await K.font();
  const kinds = [...ALL_KINDS].sort(() => S.rng() - 0.5).slice(0, N);
  for (let i = 0; i < N; i++) {
    const a = cute(S, kinds[i], { color: K.COLORS[i], scale: SC });
    a.ang = i / N * Math.PI * 2; a.obj.position.set(Math.cos(a.ang) * RW, 0, Math.sin(a.ang) * RW);
    a.react = 0; a.speed = 0; a.chair = null; a.state = "walk"; a.bonk = 0;
    pl.push(a);
  }
  S.events.push({ t: 0, s: "start", g: 0 });
}

function layChairs(snap = false) {
  const left = chairs.filter((c) => !c.gone), off = S.rng() * Math.PI * 2;
  left.forEach((c, k) => { c.want = off + k / left.length * Math.PI * 2; if (snap) c.ang = c.want; });
}
function seatPos(c) { return new THREE.Vector3(Math.cos(c.ang) * (RC + 0.15), 0, Math.sin(c.ang) * (RC + 0.15)); }
function popup(txt, color) { popups.push({ txt, color, t: S.t }); }
function alive() { return pl.filter((a) => !a.out); }

export function frame(i) {
  S.t = i * K.DT; const t = S.t, dt = K.DT; phT += dt;
  const GO = 2.6;
  K.countdownSounds(S, GO);
  // ---------------- phases
  if (phase === "intro" && t >= GO) { phase = "music"; phT = 0; round = 1; startMusic(); }
  if (phase === "music") {
    const dur = S.musicDur;
    if (phT > dur) { phase = "scramble"; phT = 0; gate[gate.length - 1][1] = t; S.ev("error", 0.9); S.ev("whoosh", 0.6); popup("MUSIC STOPPED!", "#ff5a6e");
      for (const a of alive()) { a.react = 0.08 + S.rng() * 0.45; a.speed = 4.6 + S.rng() * 1.2; a.state = "rush"; a.chair = null; } }
  }
  if (phase === "scramble") {
    const free = chairs.filter((c) => !c.gone && !c.taken);
    if (free.length === 0) {
      loser = alive().find((a) => a.state !== "seated");
      if (loser) { phase = "reveal"; phT = 0; loser.state = "loser"; loser.pose = "sad"; S.ev("down", 0.9); popup(`${loser.name.toUpperCase()} IS OUT!`, loser.color); }
    }
  }
  if (phase === "reveal" && phT > 1.7) {
    loser.out = true; loser.pose = "out"; phase = "reset"; phT = 0;
    const c = chairs.find((c) => !c.gone && c.m.visible && pickRemove(c));
    if (c) { c.gone = true; fx.emit(c.m.position.clone().add(new THREE.Vector3(0, 1, 0)), 40, 5, 5, 0.7, 0.8); S.ev("pep", 0.8); }
    for (const a of alive()) { a.state = "walk"; a.chair = null; a.ang = Math.atan2(a.obj.position.z, a.obj.position.x); }
    for (const c of chairs) c.taken = null;
    layChairs();
    if (alive().length === 1) { winner = alive()[0]; endT = t; phase = "end"; S.ev("win", 1); winner.pose = "cheer"; }
  }
  if (phase === "reset" && phT > 1.3) { phase = "music"; phT = 0; round++; startMusic(); }
  // ---------------- chairs glide to their new spots, removed chair shrinks away
  for (const c of chairs) {
    let d = c.want - c.ang; d = Math.atan2(Math.sin(d), Math.cos(d)); c.ang += d * 0.08;
    const p = seatPos(c); c.m.position.set(Math.cos(c.ang) * RC, 0, Math.sin(c.ang) * RC); c.m.rotation.y = Math.atan2(p.x, p.z);
    if (c.gone) { c.m.scale.multiplyScalar(0.85); if (c.m.scale.x < 0.02) c.m.visible = false; }
  }
  // ---------------- players
  for (const a of pl) {
    if (a.out) {                                   // knocked-out players: fall over, then sit sadly at the side
      if (a.lean >= Math.PI / 2 - 0.01 && !a.benched) { a.benchT = (a.benchT || 0) + dt; if (a.benchT > 0.6) a.benched = true; }
      if (a.benched) { a.pose = "walk"; const k = pl.filter((b) => b.out).indexOf(a), bx = -3.2 + k * 1.6, bz = 5.6;
        if (walkTo(a, bx, bz, 3, dt) <= 0.05) { a.pose = "sad"; face(a, Math.PI * 0.999 * 0, 0.2); } }
      a.update(dt); continue;
    }
    if (phase === "music" || phase === "intro" || phase === "reset" && a.state === "walk") {
      if (phase === "music") a.ang += dt * 1.9 / RW;
      const tx = Math.cos(a.ang) * RW, tz = Math.sin(a.ang) * RW;
      const L = walkTo(a, tx, tz, phase === "music" ? 3.2 : 2.5, dt);
      a.pose = phase === "intro" ? "idle" : L > 0.05 || phase === "music" ? "walk" : "idle";
      if (phase === "intro") face(a, Math.atan2(-Math.sin(a.ang), Math.cos(a.ang)), 0.2);
    } else if (phase === "scramble" && a.state === "rush") {
      a.react -= dt;
      if (a.react > 0) { a.pose = "idle"; a.body.position.y += 0.15; }
      else if (a.bonk > 0) { a.bonk -= dt; a.pose = "dizzy"; }
      else {
        if (!a.chair || a.chair.taken) {
          const free = chairs.filter((c) => !c.gone && !c.taken);
          free.sort((m, n) => seatPos(m).distanceTo(a.obj.position) - seatPos(n).distanceTo(a.obj.position));
          if (a.chair && a.chair.taken) { a.bonk = 0.5; S.ev("punch", 0.5); popup(`${a.chair.taken.name.toUpperCase()} GOT IT FIRST!`, a.chair.taken.color); }
          a.chair = free[0] || null;
        }
        if (a.chair && a.bonk <= 0) {
          const p = seatPos(a.chair); a.pose = "run";
          if (walkTo(a, p.x, p.z, a.speed, dt) <= 0.05) {
            a.chair.taken = a; a.state = "seated"; a.pose = "sit"; a.land(1); S.ev("chip", 0.7);
            fx.emit(a.obj.position.clone().add(new THREE.Vector3(0, 1.2, 0)), 10, 2, 2, 0.4, 0.4);
          }
        }
      }
    }
    if (a.state === "seated" && a.chair) {             // sit on the cushion, facing out
      const c = a.chair, p = seatPos(c); a.obj.position.set(Math.cos(c.ang) * RC, 0.5 * SC, Math.sin(c.ang) * RC);
      face(a, Math.atan2(p.x, p.z), 0.4);
    } else if (a.obj.position.y > 0 && a.state !== "seated") a.obj.position.y = Math.max(0, a.obj.position.y - dt * 4);
    if (phase === "end" && a === winner) { a.pose = "cheer"; if (i % 20 === 0) conf.emit(a.obj.position.clone().add(new THREE.Vector3(0, 3, 0)), 40, 7, 4, 2.2, 2); }
    a.update(dt);
  }
  // music notes from the speaker while the music plays
  if (phase === "music" && i % 4 === 0) notes.emit(new THREE.Vector3(0, 1.8, -5.2), 1, 1.2, 2.5, 1.6, 0.6);
  speaker.scale.setScalar(phase === "music" ? 1 + Math.abs(Math.sin(t * 12)) * 0.05 : 1);
  fx.step(dt, -6); conf.step(dt, -3); notes.step(dt, 0.6);
  // ---------------- camera
  let pos, look;
  if (phase === "end" && t - endT > 0.8) { const w = winner.obj.position; const o = new THREE.Vector3(w.x, 0, w.z).normalize();
    pos = new THREE.Vector3(w.x + o.x * 6.2, 3.4, w.z + o.z * 6.2 + 0.5); look = new THREE.Vector3(w.x, 1.1, w.z); }
  else if (phase === "reveal" && loser) { const w = loser.obj.position, o = new THREE.Vector3(w.x, 0, w.z).normalize();
    pos = new THREE.Vector3(w.x + o.x * 6, 5.5, w.z + o.z * 6); look = new THREE.Vector3(w.x * 0.7, 0.8, w.z * 0.7); }
  else if (phase === "scramble") { pos = new THREE.Vector3(0, 9.5, 9); look = new THREE.Vector3(0, 0.6, 0); }
  else { const o = t * 0.15; pos = new THREE.Vector3(Math.sin(o) * 11.5, 10.5, Math.cos(o) * 11.5); look = new THREE.Vector3(0, 0.6, 0); }
  K.camera(S, pos, look, phase === "scramble" ? 0.12 : 0.06, i === 0);
  const done = endT !== null && t - endT > 5.2;
  if (window.SIM) return { jpg: "", done };
  if (phase === "scramble" && alive().length === 2 && i % 2 === 0) K.moment(S, 10, "FINAL SEAT!", new THREE.Vector3(0, 1, 0));
  else if (phase === "reveal" && i % 3 === 0) K.moment(S, 4 + round, "WHO IS OUT?", loser.obj.position.clone());
  const jpg = K.render(S, hud);
  return { jpg, done };
}
function pickRemove(c) { return !c.taken || true; }
function startMusic() { S.musicDur = round === 1 ? 3.8 : 2.0 + S.rng() * 1.8; gate.push([S.t, S.t + 99]); popup(round === 1 ? "MUSIC ON! WALK!" : `ROUND ${round}`, "#7bff8f"); }

function hud() {
  K.title(S, "MUSICAL CHAIRS");
  const left = alive().length;
  K.pill(S, 24, 180, 330, N * 50 + 26, "rgba(15,10,40,0.6)");
  pl.forEach((a, k) => { const y = 218 + k * 50; K.txt(S, a.name, 44, y, 30, a.out ? "#8a8a99" : a.color, "left", "#1d1530", 5);
    if (a.out) { const h = S.hctx; h.strokeStyle = "#ff4d5e"; h.lineWidth = 5; h.beginPath(); h.moveTo(40, y + 2); h.lineTo(330, y + 2); h.stroke(); } });
  if (phase !== "intro" && phase !== "end") {
    const s = phase === "music" ? "MUSIC ON - WALK!" : phase === "scramble" ? "SIT DOWN NOW!" : `${chairs.filter((c) => !c.gone).length} CHAIRS LEFT`;
    K.pill(S, K.W / 2 - 250, 1560, 500, 90, phase === "music" ? "rgba(60,170,90,0.85)" : "rgba(220,60,90,0.85)");
    K.txt(S, s, K.W / 2, 1606, 52);
    K.txt(S, `${left} PLAYERS`, K.W - 40, 220, 40, "#ffe45a", "right");
  }
  if (phase !== "end") K.nameTags(S, alive(), 2.3 * SC, 36);
  K.hook(S, "PICK YOUR ANIMAL!", 2.0);
  K.countdown(S, 2.6);
  popups = popups.filter((p) => S.t - p.t < 1.5);
  popups.slice(-2).forEach((p, k) => K.txt(S, p.txt, K.W / 2, K.H * 0.33 + k * 86, p.txt.length > 20 ? 56 : 72, p.color));
  if (endT !== null && S.t - endT > 0.8) K.winnerCard(S, winner.name, winner.color, endT + 0.8, "Did your animal win? Comment!");
}

export function info() { return K.info(S, { winner: winner ? winner.name : null, game: "Musical Chairs", music_gate: gate.map(([a, b]) => [a, Math.min(b, S.t)]) }); }
