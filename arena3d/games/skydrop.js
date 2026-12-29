// SKY DROP (3D): a plane flies over the sea and 8 skydivers (animated CC0 people) jump one after another. Free fall,
// then each opens a parachute and steers for a floating target island while wind gusts and bird flocks push them
// around. Land closest to the bullseye to win; miss the island and you splash into the sea. ~48 s.
import * as THREE from "three";
import * as K from "./kit.js";

const GO = 2.5, ALT = 120, RINGS = [[1.5, 100, "#ff3d3d"], [4, 50, "#ffffff"], [7, 25, "#3fa2ff"], [10, 10, "#ffd23c"]], ISLAND = 13;
const MODELS = ["woman1", "woman2", "adventurer", "swat", "business", "man", "suit", "ninja1", "soldier", "astronaut", "character"];
const NAMES = ["Mia", "Leo", "Zara", "Kai", "Ruby", "Ace", "Luna", "Rex", "Sam", "Ivy", "Jay", "Nora"];
let S, divers = [], plane, prop, birds = [], wind = { x: 0, z: 0, until: 0 }, popups = [], winner = null, winT = 0, endT = null, done = false, fx, splash;

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 55, sky: ["#2a7ad8", "#8ac4f8", "#e8f4ff"], fog: [0xcfe4f8, 80, 320], gravity: -9.8, shadow: 14 });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), new THREE.MeshStandardMaterial({ color: 0x1f7ac0, roughness: 0.15, metalness: 0.3 })); sea.rotation.x = -Math.PI / 2; sea.position.y = -1; S.scene.add(sea);
  const sand = new THREE.Mesh(new THREE.CylinderGeometry(ISLAND, ISLAND + 3, 2, 48), K.mat(0xf0d8a0, 1)); sand.position.y = -1; sand.receiveShadow = true; S.scene.add(sand);
  const tgt = K.canvasTex(512, 512, (x, w, h) => { x.fillStyle = "#f0d8a0"; x.fillRect(0, 0, w, h);
    [...RINGS].reverse().forEach(([r, , c]) => { x.fillStyle = c; x.beginPath(); x.arc(w / 2, h / 2, r / ISLAND * w / 2, 0, 7); x.fill(); x.strokeStyle = "#222"; x.lineWidth = 3; x.stroke(); });
    x.fillStyle = "#222"; x.font = "bold 22px Arial"; x.textAlign = "center"; [...RINGS].forEach(([r, pts], k) => x.fillText(String(pts), w / 2, h / 2 - (k ? (r + RINGS[k - 1][0]) / 2 : 0) / ISLAND * w / 2 + 8)); });
  const top = new THREE.Mesh(new THREE.CircleGeometry(ISLAND, 64), new THREE.MeshStandardMaterial({ map: tgt, roughness: 0.9 })); top.rotation.x = -Math.PI / 2; top.position.y = 0.01; top.receiveShadow = true; S.scene.add(top);
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + 0.3, p = new THREE.Group(); const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 5, 8), K.mat(0x8a6a3a)); tr.position.y = 2.5; p.add(tr);   // palms
    for (let k = 0; k < 5; k++) { const lf = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 0.5), K.mat(0x3f9a3a)); lf.position.set(Math.cos(k * 1.26) * 1.1, 5, Math.sin(k * 1.26) * 1.1); lf.rotation.y = -k * 1.26; lf.rotation.z = -0.4; p.add(lf); }
    p.position.set(Math.cos(a) * (ISLAND + 1.2), -0.2, Math.sin(a) * (ISLAND + 1.2)); S.scene.add(p); }
  for (let i = 0; i < 26; i++) { const c = new THREE.Group(); for (let k = 0; k < 4; k++) { const s = new THREE.Mesh(new THREE.SphereGeometry(3 + S.rng() * 4, 12, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.9 })); s.position.set(k * 4, S.rng() * 2, S.rng() * 3); c.add(s); }
    c.position.set((S.rng() - 0.5) * 220, 20 + S.rng() * 90, (S.rng() - 0.5) * 220); S.scene.add(c); }
  plane = new THREE.Group();                                                // a small plane from primitives
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.9, 9, 14), K.mat(0xe8e8f0, 0.4)); body.rotation.z = Math.PI / 2; plane.add(body);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.2, 14), K.mat(0xd04040)); plane.add(wing);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.4, 0.2), K.mat(0xd04040)); tail.position.set(-4.2, 1.2, 0); plane.add(tail);
  prop = new THREE.Mesh(new THREE.BoxGeometry(0.15, 3.2, 0.3), K.mat(0x333333)); prop.position.x = 4.7; plane.add(prop);
  plane.position.set(-70, ALT, -6); S.scene.add(plane);
  fx = K.particles(S, 300, 0.4, 0xffffff, false); splash = K.particles(S, 400, 0.5, 0xd8f0ff, false);
  for (let f = 0; f < 3; f++) { const flock = { x: (f % 2 ? 1 : -1) * 60, y: 75 - f * 18, z: (S.rng() - 0.5) * 20, vx: (f % 2 ? -1 : 1) * 9, ms: [] };   // birds
    for (let k = 0; k < 7; k++) { const b = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.2, 4), K.mat(0x333344)); b.rotation.z = -Math.PI / 2 * Math.sign(flock.vx); S.scene.add(b); flock.ms.push({ m: b, ox: (k % 3) * 1.4, oy: Math.floor(k / 3) * 0.8, oz: (k % 2) * 1.2 }); }
    birds.push(flock); }
  await K.font();
  const picks = [...MODELS].sort(() => S.rng() - 0.5).slice(0, 8), names = [...NAMES].sort(() => S.rng() - 0.5);
  for (let i = 0; i < 8; i++) {
    const a = await K.actor(S, `/assets/people/${picks[i]}.glb`, { height: 1.7, name: names[i], color: K.COLORS[i] }); a.obj.visible = false;
    const chute = new THREE.Group();
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(2.4, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2.6), new THREE.MeshStandardMaterial({ color: K.COLORS[i], side: THREE.DoubleSide, roughness: 0.7 }));
    canopy.scale.y = 0.55; canopy.position.y = 4.2; chute.add(canopy);
    for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 3.6, 4), K.mat(0x222222)); l.position.set(x * 0.5, 2.8, z * 0.5); l.rotation.set(z * 0.12, 0, -x * 0.12); chute.add(l); }
    chute.visible = false; a.obj.add(chute);
    Object.assign(a, { chute, state: "plane", jumpT: GO + 2.6 + i * 0.45, pos: new THREE.Vector3(), vel: new THREE.Vector3(), openAt: 64 + S.rng() * 16, skill: 0.6 + S.rng() * 0.35, score: null, dist: 99, stun: 0, aimX: (S.rng() - 0.5) * 3, aimZ: (S.rng() - 0.5) * 3 });
    divers.push(a);
  }
  S.events.push({ t: 0, s: "start", g: 0 });
}

function popup(txt, color) { popups.push({ txt, color, t: S.t }); }

export function frame(i) {
  S.t = i * K.DT; const t = S.t, dt = K.DT;
  plane.position.x = -70 + t * 18; prop.rotation.x += 0.9;
  if (i % 50 === 0 && t < 14) S.ev("heli", 0.35);
  if (t > GO + 8 && t > wind.until + 4 && !endT && S.rng() < 0.02) { const a = S.rng() * 6.28, f = 3 + S.rng() * 2.5; wind = { x: Math.cos(a) * f, z: Math.sin(a) * f, until: t + 2.6 }; popup("WIND GUST!", "#bfe8ff"); S.ev("whoosh", 0.8); }
  const gust = t < wind.until ? 1 : 0;
  for (const f of birds) { f.x += f.vx * dt; f.ms.forEach((b, k) => { b.m.position.set(f.x + b.ox, f.y + b.oy + Math.sin(t * 8 + k) * 0.3, f.z + b.oz); }); }
  for (const a of divers) {
    if (a.state === "plane" && t >= a.jumpT) { a.state = "free"; a.obj.visible = true; a.pos.set(plane.position.x - 1, ALT - 1.5, plane.position.z); a.vel.set(14, 0, (S.rng() - 0.5) * 2); a.play("jump"); S.ev("whoosh", 0.5); }
    if (a.state === "free" || a.state === "chute") {
      const tx = a.aimX, tz = a.aimZ, dx = tx - a.pos.x, dz = tz - a.pos.z, d = Math.hypot(dx, dz) || 1;
      if (a.state === "free") {
        a.vel.y = Math.max(-30, a.vel.y - 9.8 * dt); a.vel.x += (dx / d * 9 * a.skill - a.vel.x) * 0.02; a.vel.z += (dz / d * 9 * a.skill - a.vel.z) * 0.02;
        if (a.pos.y < a.openAt) { a.state = "chute"; a.chute.visible = true; a.vel.y = -6; S.ev("pep", 0.6); fx.emit(a.pos.clone().add(new THREE.Vector3(0, 4, 0)), 12, 3, 2, 0.6, 1); }
      } else {
        a.vel.y += (-2.3 - a.vel.y) * 0.05;
        const steer = a.stun > 0 ? 0 : 2.6 * a.skill * Math.min(1, d / 3);
        a.vel.x += (dx / d * steer + wind.x * gust - a.vel.x) * 0.04; a.vel.z += (dz / d * steer + wind.z * gust - a.vel.z) * 0.04;
        a.stun = Math.max(0, a.stun - dt);
      }
      for (const f of birds) for (const b of f.ms) if (a.state === "chute" && a.stun <= 0 && b.m.position.distanceTo(a.pos.clone().add(new THREE.Vector3(0, 3, 0))) < 2.4) {
        a.stun = 1.6; a.vel.x += f.vx * 0.4; S.ev("bump", 0.7); popup(`BIRDS HIT ${a.name.toUpperCase()}!`, "#ffd23c"); fx.emit(a.pos.clone().add(new THREE.Vector3(0, 3, 0)), 15, 3, 2, 0.6, 1); }
      a.pos.addScaledVector(a.vel, dt);
      const r = Math.hypot(a.pos.x, a.pos.z);
      if (a.pos.y <= 0 && r < ISLAND) {                                         // landed on the island
        a.pos.y = 0; a.state = "landed"; a.dist = r; a.chute.visible = false; a.score = (RINGS.find(([rr]) => r <= rr) || [0, 0])[1]; a.landT = t;
        S.ev(a.score >= 100 ? "win" : "coin", a.score >= 50 ? 0.9 : 0.6); S.ev("bump", 0.6); popup(`${a.name.toUpperCase()}: ${a.score ? a.score + " POINTS" : "EDGE!"}`, a.score >= 100 ? "#ff3d3d" : "#fff");
        fx.emit(a.pos.clone(), 20, 3, 2, 0.5, 0.6); K.oneShot(a, a.score >= 50 ? "win" : "idle");
      } else if (a.pos.y <= -0.8) { a.state = "sea"; a.score = 0; a.dist = 99; a.chute.visible = false; splash.emit(a.pos.clone(), 50, 5, 6, 0.9, 1); S.ev("drop", 1); popup(`${a.name.toUpperCase()} SPLASHED IN THE SEA!`, "#6ac8ff"); }
    }
    a.obj.position.copy(a.pos);
    if (a.state === "free") { a.model.rotation.x = -1.2; a.obj.rotation.y = Math.atan2(a.vel.x, a.vel.z); }
    else if (a.state === "chute") { a.model.rotation.x = 0; a.obj.rotation.y = Math.atan2(a.vel.x, a.vel.z); a.chute.rotation.z = Math.sin(t * 2 + a.jumpT) * 0.08 + (a.stun > 0 ? Math.sin(t * 12) * 0.3 : 0); a.play("idle"); }
    else if (a.state === "sea") { a.obj.position.y = Math.max(-2.5, a.obj.position.y - 0.05); }
    else a.model.rotation.x = 0;
    a.lock -= dt; a.mixer.update(dt);
  }
  fx.step(dt, -3); splash.step(dt, -9);
  if (endT === null && divers.every((a) => a.state === "landed" || a.state === "sea")) {
    endT = t; const landed = divers.filter((a) => a.state === "landed").sort((m, n) => m.dist - n.dist); winner = landed[0] || null; winT = t; S.ev("win", 1);
  }
  // camera: the plane and the jumps, then follows the group down, the target from above at the end
  const air = divers.filter((a) => a.state === "free" || a.state === "chute");
  let pos, look;
  if (endT !== null && winner) { const w = winner.pos; pos = new THREE.Vector3(w.x + 3, 3, w.z + 6); look = new THREE.Vector3(w.x, 1, w.z); }
  else if (t < GO + 3.5) { pos = new THREE.Vector3(plane.position.x - 14, ALT + 4, 18); look = new THREE.Vector3(plane.position.x + 4, ALT - 2, 0); }
  else if (air.length) {
    const c = air.reduce((s, a) => s.add(a.pos), new THREE.Vector3()).divideScalar(air.length), low = Math.min(...air.map((a) => a.pos.y));
    if (low > 25) { pos = new THREE.Vector3(c.x + 10, c.y + 10, c.z + 22); look = new THREE.Vector3(c.x * 0.6, c.y - 6, c.z * 0.6); }
    else { pos = new THREE.Vector3(6, Math.max(8, low + 6), 26); look = new THREE.Vector3(0, Math.max(1, low * 0.5), 0); }
  } else { pos = new THREE.Vector3(0, 32, 18); look = new THREE.Vector3(0, 0, 0); }
  K.camera(S, pos, look, 0.06, i === 0);
  if (window.SIM) { done = endT !== null && t - endT > 4.6; return { jpg: "", done }; }
  const jpg = K.render(S, () => hud(air));
  if (air.filter((a) => a.state === "chute").length >= 5 && i % 3 === 0) K.moment(S, air.length + 1, "WHO HITS THE BULLSEYE?", air[0].pos.clone().add(new THREE.Vector3(0, 3, 0)));
  done = endT !== null && t - endT > 4.6;
  return { jpg, done };
}

function hud(air) {
  K.title(S, "SKY DROP");
  const list = [...divers].sort((m, n) => (n.score ?? -1) - (m.score ?? -1) || m.dist - n.dist);
  K.pill(S, 24, 180, 400, 8 * 52 + 28, "rgba(10,20,50,0.6)");
  list.forEach((a, k) => { const y = 218 + k * 52;
    K.txt(S, a.name, 44, y, 30, a.color, "left", "#0d0b20", 5);
    K.txt(S, a.state === "landed" ? `${a.score} PTS` : a.state === "sea" ? "SPLASH" : a.state === "plane" ? "IN PLANE" : `${Math.max(0, a.pos.y).toFixed(0)} m`, 410, y, 28, a.state === "landed" ? "#ffd23c" : "#fff", "right", "#0d0b20", 5); });
  for (const a of air) { const p = K.screen(S, a.pos.clone().add(new THREE.Vector3(0, a.state === "chute" ? 5.2 : 2, 0))); if (p.on) K.txt(S, a.name, p.x, p.y, 28, a.color, "center", "#0d0b20", 6); }
  K.hook(S, "WHO LANDS ON THE BULLSEYE?", 2.6);
  popups = popups.filter((p) => S.t - p.t < 1.5);
  popups.slice(-2).forEach((p, k) => K.txt(S, p.txt, K.W / 2, K.H * 0.34 + k * 84, 58, p.color));
  if (endT !== null) { if (winner) K.winnerCard(S, winner.name, winner.color, winT, "Who did you pick? Comment!"); else K.txt(S, "EVERYONE MISSED!", K.W / 2, K.H * 0.25, 90, "#6ac8ff"); }
}

export function info() { return K.info(S, { winner: winner ? winner.name : null, game: "Sky Drop" }); }
