// T-REX HIDE & SEEK (3D): in a park, 7 people (animated CC0) hide behind bushes, crates, trees and cars while a T-Rex
// (Quaternius, CC0) counts to 10. Then it hunts: checks hiding spots one by one and sniffs around. Found = run for
// the home base before the T-Rex catches you! Hiders may also sneak home when it looks away. The hider found last
// (or never) wins. ~50 s. Sound events go to Python.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as K from "./kit.js";

const COUNT = 9, HOME = new THREE.Vector3(0, 0, 9), MODELS = ["woman1", "woman2", "adventurer", "swat", "business", "man", "suit", "ninja1", "soldier", "astronaut", "character"];
const NAMES = ["Mia", "Leo", "Zara", "Kai", "Ruby", "Ace", "Luna", "Rex", "Sam", "Ivy", "Jay", "Nora"];
let S, hiders = [], spots = [], rex, popups = [], winner = null, winT = 0, endT = null, done = false, fx, camMode = 0, camUntil = 0, focus = null, order = 0;

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 55, sky: ["#4aa3ff", "#bfe3ff", "#fff4e0"], fog: [0xd7ecff, 50, 140], shadow: 24 });
  const grass = K.canvasTex(256, 256, (x, w, h) => { x.fillStyle = "#62a03a"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) { x.fillStyle = `rgba(${40 + S.rng() * 60},${100 + S.rng() * 70},${20 + S.rng() * 30},0.5)`; x.fillRect(S.rng() * w, S.rng() * h, 2, 4); } });
  grass.wrapS = grass.wrapT = THREE.RepeatWrapping; grass.repeat.set(30, 30);
  const g = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshStandardMaterial({ map: grass, roughness: 1 })); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; S.scene.add(g);
  const path = new THREE.Mesh(new THREE.RingGeometry(9, 11, 48), K.mat(0xd8c8a0, 1)); path.rotation.x = -Math.PI / 2; path.position.y = 0.01; S.scene.add(path);
  const base = new THREE.Mesh(new THREE.CircleGeometry(2.2, 32), new THREE.MeshBasicMaterial({ color: 0x4fd36b, transparent: true, opacity: 0.85 })); base.rotation.x = -Math.PI / 2; base.position.set(HOME.x, 0.03, HOME.z); S.scene.add(base);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 0.1), new THREE.MeshBasicMaterial({ map: K.canvasTex(256, 96, (x, w, h) => { x.fillStyle = "#2f8a3a"; x.fillRect(0, 0, w, h); x.fillStyle = "#fff"; x.font = "bold 60px Arial"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("HOME", w / 2, h / 2); }) }));
  sign.position.set(HOME.x, 2.2, HOME.z + 2.4); S.scene.add(sign);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2, 6), K.mat(0x777777)); pole.position.set(HOME.x, 1, HOME.z + 2.4); S.scene.add(pole);
  // hiding spots in a ring around the middle: bushes, crates, big trees, cars
  const loader = new GLTFLoader(), carKinds = ["sedan", "van", "suv", "taxi"];
  for (let k = 0; k < 12; k++) {
    const a = k / 12 * Math.PI * 2 + (S.rng() - 0.5) * 0.3, r = 15 + S.rng() * 9, x = Math.cos(a) * r, z = Math.sin(a) * r - 4, kind = ["bush", "crate", "tree", "car"][k % 4];
    let obj;
    if (kind === "bush") { obj = new THREE.Group(); for (let q = 0; q < 4; q++) { const s = new THREE.Mesh(new THREE.SphereGeometry(1 + S.rng() * 0.5, 12, 10), K.mat([0x2f7d32, 0x3f8f3a][q % 2])); s.position.set((q - 1.5) * 0.8, 0.9, S.rng() * 0.4); obj.add(s); } }
    else if (kind === "crate") { obj = new THREE.Group(); for (let q = 0; q < 3; q++) { const c = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, 1.3), K.mat(0xb07a3a)); c.position.set((q % 2) * 1.35 - 0.6, 0.65 + (q === 2 ? 1.3 : 0), 0); obj.add(c); } }
    else if (kind === "tree") { obj = new THREE.Group(); const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 6, 12), K.mat(0x6b4423)); tr.position.y = 3; obj.add(tr); const lf = new THREE.Mesh(new THREE.SphereGeometry(3, 14, 10), K.mat(0x3f8f3a)); lf.position.y = 7; obj.add(lf); }
    else { const gl = await loader.loadAsync(`/assets/cars/${carKinds[k % 4]}.glb`); obj = gl.scene.clone(true); const bb = new THREE.Box3().setFromObject(obj), sz = bb.getSize(new THREE.Vector3()); obj.scale.setScalar(4.4 / Math.max(sz.x, sz.z)); }
    obj.position.set(x, 0, z); obj.rotation.y = -a + Math.PI / 2; obj.traverse((o) => { if (o.isMesh) o.castShadow = true; }); S.scene.add(obj);
    const away = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));                               // hide on the far side
    spots.push({ k, kind, pos: new THREE.Vector3(x, 0, z), hide: new THREE.Vector3(x, 0, z).addScaledVector(away, kind === "tree" ? 1.6 : 1.9), taken: null, checked: false });
  }
  fx = K.particles(S, 300, 0.4, 0xffffff, true);
  await K.font();
  rex = await K.actor(S, "/assets/dinos/trex.glb", { height: 3.6, name: "T-REX", color: "#ff3d3d" }); rex.tint(0.15, 0.06);
  rex.pos = new THREE.Vector3(0, 0, 2); rex.obj.position.copy(rex.pos); rex.obj.rotation.y = 0; rex.target = null; rex.sniff = 0; rex.chase = null;
  const picks = [...MODELS].sort(() => S.rng() - 0.5).slice(0, 7), names = [...NAMES].sort(() => S.rng() - 0.5), free = [...spots].sort(() => S.rng() - 0.5);
  for (let i = 0; i < 7; i++) {
    const a = await K.actor(S, `/assets/people/${picks[i]}.glb`, { height: 1.75, name: names[i], color: K.COLORS[i] });
    a.pos = new THREE.Vector3(-3 + i, 0, 5); a.spot = free[i]; free[i].taken = a; a.state = "hiding"; a.speed = 4.0 + S.rng() * 0.8; a.nerve = 0.002 + S.rng() * 0.006;
    a.obj.position.copy(a.pos); hiders.push(a);
  }
  S.events.push({ t: 0, s: "start", g: 0 });
}

function popup(txt, color) { popups.push({ txt, color, t: S.t }); }
function moveTo(p, tgt, sp, dt) { const d = tgt.clone().sub(p); d.y = 0; const L = d.length(); if (L < 0.05) return 0; p.addScaledVector(d.normalize(), Math.min(L, sp * dt)); return L; }

export function frame(i) {
  S.t = i * K.DT; const t = S.t, dt = K.DT, searching = t > COUNT + 1;
  if (t < COUNT + 1 && Math.floor(t) !== Math.floor(t - dt) && t > 1) S.ev("tick", 0.8);
  if (Math.abs(t - (COUNT + 1)) < dt / 2) { S.ev("roar", 1); popup("READY OR NOT, HERE I COME!", "#ff5a5a"); }
  // hiders
  for (const a of hiders) {
    let sp = 0;
    if (a.state === "hiding") { const L = moveTo(a.pos, a.spot.hide, a.speed, dt); sp = L > 0.05 ? a.speed : 0; if (L <= 0.05 && t > 1) { a.state = "hidden"; a.obj.rotation.y = Math.atan2(a.spot.pos.x - a.pos.x, a.spot.pos.z - a.pos.z) + Math.PI; } }
    else if (a.state === "hidden" && searching) {
      const far = a.pos.distanceTo(rex.pos) > 13 && !rex.chase;
      if (far && t > COUNT + 14 && S.rng() < a.nerve) { a.state = "run"; popup(`${a.name.toUpperCase()} MAKES A RUN FOR IT!`, a.color); S.ev("whoosh", 0.6); }
    }
    if (a.state === "run") { const L = moveTo(a.pos, HOME, a.speed * 1.1, dt); sp = a.speed;
      if (L < 1.6) { a.state = "safe"; a.safeT = t; S.ev("coin", 0.9); popup(`${a.name.toUpperCase()} IS HOME SAFE!`, "#4fd36b"); fx.emit(a.pos.clone().add(new THREE.Vector3(0, 1, 0)), 25, 3, 3, 0.6, 0.5); if (rex.chase === a) rex.chase = null; } }
    a.obj.position.copy(a.pos);
    if (sp > 0) { const tgt = a.state === "run" ? HOME : a.spot.hide; a.obj.rotation.y = Math.atan2(tgt.x - a.pos.x, tgt.z - a.pos.z); }
    if (a.state === "caught") { a.mixer.update(dt); continue; }
    if (a.state === "safe" && a.lock <= 0) K.oneShot(a, a.has("win") ? "win" : "idle");
    else if (a.lock <= 0) a.play(sp > 0 ? "run" : a.state === "hidden" ? (a.has("crawl") ? "crawl" : "idle") : "idle");
    a.lock -= dt; a.mixer.update(dt);
  }
  // the T-Rex: counts with its back turned, then checks spots, sniffs, spots people nearby and chases them
  let rsp = 0;
  if (!searching) { rex.obj.rotation.y = Math.PI; rex.play("idle"); }
  else if (!endT) {
    if (rex.chase) {
      const a = rex.chase; rsp = 4.7; moveTo(rex.pos, a.pos, rsp, dt);
      if (rex.pos.distanceTo(a.pos) < 1.4) { a.state = "caught"; a.caughtT = t; a.order = order++; rex.chase = null; K.oneShot(rex, "attack"); K.oneShot(a, "death"); a.lock = 9; S.ev("roar", 1); S.ev("punch", 0.9); popup(`T-REX CAUGHT ${a.name.toUpperCase()}!`, "#ff5a5a"); focus = { p: a.pos.clone(), until: t + 1.4 }; }
    } else {
      const runner = hiders.find((a) => a.state === "run" && a.pos.distanceTo(rex.pos) < 11);
      if (runner) { rex.chase = runner; S.ev("roar", 0.8); }
      else if (rex.sniff > 0) { rex.sniff -= dt; if (rex.lock <= 0) rex.play("idle"); }
      else {
        if (!rex.target || rex.target.checked) { const left = spots.filter((s) => !s.checked); left.sort((m, n) => m.pos.distanceTo(rex.pos) - n.pos.distanceTo(rex.pos)); rex.target = left[S.rng() < 0.7 ? 0 : Math.min(left.length - 1, 1)] || null; }
        if (rex.target) { rsp = 2.7; const L = moveTo(rex.pos, rex.target.hide, rsp, dt);
          if (L < 2.2) { rex.target.checked = true; rex.sniff = 1.1; S.ev("growl", 0.5); K.oneShot(rex, "attack");
            const a = rex.target.taken; if (a && a.state === "hidden") { a.state = "run"; a.found = t; popup(`I SEE YOU, ${a.name.toUpperCase()}!`, "#ff5a5a"); S.ev("roar", 1); rex.chase = a; focus = { p: a.pos.clone(), until: t + 1.2 }; } } }
      }
    }
    if (rsp > 0) { const d = (rex.chase ? rex.chase.pos : rex.target ? rex.target.hide : rex.pos).clone().sub(rex.pos); rex.obj.rotation.y = Math.atan2(d.x, d.z); }
    if (rex.lock <= 0 && rsp > 0) rex.play(rsp > 4 ? "run" : "walk");
    if (rsp > 0 && i % 10 === 0) S.ev("stomp", 0.4);
  }
  rex.obj.position.copy(rex.pos); rex.lock -= dt; rex.mixer.update(dt);
  fx.step(dt, -6);
  const active = hiders.filter((a) => a.state === "hidden" || a.state === "run");
  if (endT === null && searching && (active.length === 0 || spots.every((s) => s.checked) && !rex.chase || t > 52)) {
    endT = t; S.ev("win", 1);
    const still = hiders.filter((a) => a.state === "hidden"), safe = hiders.filter((a) => a.state === "safe").sort((m, n) => (n.found || 99) - (m.found || 99));
    winner = still[0] || safe.sort((m, n) => (m.found ? 1 : 0) - (n.found ? 1 : 0) || m.safeT - n.safeT)[0] || hiders.filter((a) => a.state === "caught").sort((m, n) => n.order - m.order)[0];
    winT = t; popup(still.length ? `${still.map((a) => a.name.toUpperCase()).join(", ")} NEVER FOUND!` : "GAME OVER!", "#ffd23c");
  }
  // camera
  if (t > camUntil) { camMode = (camMode + 1) % 3; camUntil = t + 4.5 + S.rng() * 1.5; S.camCut = true; }
  let pos, look;
  if (endT !== null && winner && t - endT > 1) { const w = winner.pos; pos = new THREE.Vector3(w.x + 2, 2.2, w.z + 4.2); look = new THREE.Vector3(w.x, 1, w.z); }
  else if (focus && t < focus.until) { pos = new THREE.Vector3(focus.p.x + 4, 3, focus.p.z + 5); look = new THREE.Vector3(focus.p.x, 1, focus.p.z); }
  else if (!searching || camMode === 0) { pos = new THREE.Vector3(0, 30, 26); look = new THREE.Vector3(0, 0, -3); }
  else if (camMode === 1 || rex.chase) { const f = rex.chase ? rex.chase.pos : rex.pos; pos = new THREE.Vector3(rex.pos.x * 0.5 + f.x * 0.5 + 7, 7, rex.pos.z * 0.5 + f.z * 0.5 + 11); look = new THREE.Vector3((rex.pos.x + f.x) / 2, 1.5, (rex.pos.z + f.z) / 2); }
  else { const dir = new THREE.Vector3(Math.sin(rex.obj.rotation.y), 0, Math.cos(rex.obj.rotation.y)); pos = rex.pos.clone().addScaledVector(dir, -7).add(new THREE.Vector3(0, 6, 0)); look = rex.pos.clone().addScaledVector(dir, 8); }
  if (focus && t >= focus.until) { focus = null; S.camCut = true; }
  K.camera(S, pos, look, S.camCut ? 1 : 0.08, i === 0 || S.camCut); S.camCut = false;
  if (window.SIM) { done = endT !== null && t - endT > 5; return { jpg: "", done }; }
  const jpg = K.render(S, hud);
  if (rex.chase && i % 3 === 0) K.moment(S, 10 - rex.pos.distanceTo(rex.chase.pos), "RUN!!", rex.chase.pos.clone().add(new THREE.Vector3(0, 1.5, 0)));
  done = endT !== null && t - endT > 5;
  return { jpg, done };
}

function hud() {
  K.title(S, "T-REX HIDE & SEEK");
  K.pill(S, 24, 180, 380, 7 * 54 + 28, "rgba(15,10,40,0.6)");
  hiders.forEach((a, k) => { const y = 220 + k * 54, st = { hidden: "HIDDEN", run: "RUNNING", safe: "SAFE", caught: "CAUGHT", hiding: "..." }[a.state];
    K.txt(S, a.name, 44, y, 30, a.color, "left", "#1d1530", 5);
    K.txt(S, st, 390, y, 26, { SAFE: "#4fd36b", CAUGHT: "#ff5a5a", RUNNING: "#ffd23c" }[st] || "#fff", "right", "#1d1530", 5); });
  for (const a of hiders) if (a.state !== "caught") { const p = K.screen(S, a.pos.clone().add(new THREE.Vector3(0, 2.1, 0))); if (p.on) K.txt(S, a.name, p.x, p.y, 28, a.color, "center", "#1d1530", 6); }
  if (S.t < COUNT + 1 && S.t > 1) K.txt(S, `T-REX COUNTS... ${Math.max(1, Math.ceil(COUNT + 1 - S.t))}`, K.W / 2, K.H * 0.8, 70, "#ffe45a");
  K.hook(S, "WHO HIDES BEST?", 2.4);
  popups = popups.filter((p) => S.t - p.t < 1.6);
  popups.slice(-2).forEach((p, k) => K.txt(S, p.txt, K.W / 2, K.H * 0.34 + k * 84, p.txt.length > 22 ? 50 : 62, p.color));
  if (endT !== null && winner && S.t - endT > 1) K.winnerCard(S, winner.name, winner.color, endT + 1, "Where would YOU hide? Comment!");
}

export function info() { return K.info(S, { winner: winner ? winner.name : null, game: "T-Rex Hide & Seek" }); }
