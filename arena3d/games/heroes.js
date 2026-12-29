// HERO CLASH (3D): 8 ORIGINAL superheroes (own names, colours, capes and powers; animated CC0 people by Quaternius)
// battle on a skyscraper roof at night: punches and kicks up close, a special power every few seconds (fire, ice,
// lightning, wind, energy, shadow dash, ground slam, super strength). HP bars, knock-outs, falls off the roof.
// Last hero standing wins. ~50 s. Sound events go to Python.
import * as THREE from "three";
import * as CANNON from "cannon-es";
import * as K from "./kit.js";

const GO = 2.8, R = 7.5;   // roof half-size
const MODELS = ["woman1", "woman2", "adventurer", "swat", "business", "man", "suit", "ninja1", "soldier", "astronaut", "character"];
const HEROES = [
  { name: "BLAZE", color: "#ff6a2a", power: "fire" }, { name: "FROST", color: "#6ad8ff", power: "ice" },
  { name: "VOLT", color: "#ffe14a", power: "zap" }, { name: "TITAN", color: "#ff3d5a", power: "strength" },
  { name: "GALE", color: "#9dffb0", power: "wind" }, { name: "NOVA", color: "#c58bff", power: "energy" },
  { name: "SHADE", color: "#8a8aa8", power: "shadow" }, { name: "QUAKE", color: "#d8a060", power: "slam" },
];
let S, heroes = [], shots = [], fxs = {}, popups = [], winner = null, winT = 0, done = false, camMode = 0, camUntil = 0, focus = null, sudden = false;

function cape(a, color) {   // a cape on the hero's back that sways with speed
  const g = new THREE.PlaneGeometry(0.62, 0.95, 1, 4); g.translate(0, -0.47, 0);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.6 }));
  m.position.set(0, a.height * 0.78, -0.16); m.castShadow = true; a.obj.add(m); a.cape = m;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.62, 28), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; a.obj.add(ring); a.ring = ring;
}

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 55, sky: ["#05061a", "#1a1a4a", "#4a2a6a"], fog: [0x1a1a3a, 30, 140], shadow: 12 });
  S.world.defaultContactMaterial.friction = 0;
  S.scene.children.find((o) => o.isHemisphereLight).intensity = 0.9;
  // roof (physics floor only over the roof), parapet, AC units, a water tank
  const roofTex = K.canvasTex(256, 256, (x, w, h) => { x.fillStyle = "#4a4a55"; x.fillRect(0, 0, w, h); x.strokeStyle = "rgba(255,255,255,0.08)"; x.lineWidth = 2;
    for (let i = 0; i <= w; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(w, i); x.stroke(); } });
  roofTex.wrapS = roofTex.wrapT = THREE.RepeatWrapping; roofTex.repeat.set(4, 4);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(R * 2, 40, R * 2), [K.mat(0x3a3a48), K.mat(0x3a3a48), new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.9 }), K.mat(0x3a3a48), K.mat(0x3a3a48), K.mat(0x3a3a48)]);
  roof.position.y = -20; roof.receiveShadow = true; S.scene.add(roof);
  S.world.addBody(new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(R, 20, R)), position: new CANNON.Vec3(0, -20, 0) }));
  for (const [x, z, w, d] of [[0, -R, R * 2, 0.3], [0, R, R * 2, 0.3], [-R, 0, 0.3, R * 2], [R, 0, 0.3, R * 2]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.45, d), K.mat(0x5a5a68)); m.position.set(x, 0.22, z); S.scene.add(m);
    S.world.addBody(new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(w / 2, 0.22, d / 2)), position: new CANNON.Vec3(x, 0.22, z) }));
  }
  for (const [x, z] of [[-4.5, -4.5], [4.8, 3.8]]) {
    const ac = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 1.2), K.mat(0x9aa0a8)); ac.position.set(x, 0.55, z); ac.castShadow = true; S.scene.add(ac);
    S.world.addBody(new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(0.8, 0.55, 0.6)), position: new CANNON.Vec3(x, 0.55, z) }));
  }
  // night city: towers with lit windows, a big moon
  const win = K.canvasTex(128, 256, (x, w, h) => { x.fillStyle = "#14121e"; x.fillRect(0, 0, w, h);
    for (let r = 0; r < 18; r++) for (let c = 0; c < 6; c++) { x.fillStyle = S.rng() < 0.35 ? ["#ffd27a", "#9fd8ff", "#ff9adf"][r % 3] : "#0c0a14"; x.fillRect(6 + c * 20, 6 + r * 14, 12, 8); } });
  for (let i = 0; i < 70; i++) {
    const a = S.rng() * 6.28, d = 18 + S.rng() * 60, h = 20 + S.rng() * 50;
    const m = new THREE.Mesh(new THREE.BoxGeometry(6 + S.rng() * 6, h, 6 + S.rng() * 6), new THREE.MeshStandardMaterial({ map: win, emissive: 0xffffff, emissiveMap: win, emissiveIntensity: 0.55 }));
    m.position.set(Math.cos(a) * d, h / 2 - 40, Math.sin(a) * d); S.scene.add(m);
  }
  const moon = new THREE.Mesh(new THREE.SphereGeometry(6, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff3d0 })); moon.position.set(-30, 40, -90); S.scene.add(moon);
  for (const [k, c] of [["fire", 0xff6a1a], ["ice", 0x8ae8ff], ["zap", 0xfff06a], ["energy", 0xd08aff], ["dust", 0xc8a070], ["wind", 0xc8ffd8], ["shadow", 0x6a6a9a], ["hit", 0xffffff]]) fxs[k] = K.particles(S, 500, k === "dust" ? 0.5 : 0.3, c, k !== "dust");
  await K.font();
  const picks = [...MODELS].sort(() => S.rng() - 0.5);
  for (let i = 0; i < 8; i++) {
    const h = HEROES[i], titan = h.power === "strength";
    const a = await K.actor(S, `/assets/people/${picks[i]}.glb`, { height: titan ? 2.05 : 1.8, name: h.name, color: h.color });
    cape(a, h.color); a.cape.visible = false; a.tint(0.3, 0.14);
    const ang = i / 8 * Math.PI * 2;
    a.b = new CANNON.Body({ mass: titan ? 1.6 : 1, shape: new CANNON.Sphere(0.38), position: new CANNON.Vec3(Math.cos(ang) * 5, 0.38, Math.sin(ang) * 5), fixedRotation: true, linearDamping: 0.1 });
    S.world.addBody(a.b); a.obj.rotation.y = Math.atan2(-Math.cos(ang), -Math.sin(ang));
    Object.assign(a, { ...h, hp: 100, stun: 0, freeze: 0, burn: 0, nextPower: GO + 1.5 + S.rng() * 3, nextHit: 0, target: null, retarget: 0, ko: false, out: false });
    heroes.push(a);
  }
  S.events.push({ t: 0, s: "start", g: 0 });
}

const alive = () => heroes.filter((a) => !a.out);
function popup(txt, color) { popups.push({ txt, color, t: S.t }); }

function damage(a, dmg, from, kx = 0, kz = 0, up = 2) {
  if (a.out || winner) return;
  a.hp -= dmg * 0.42 * (sudden ? 1.8 : 1); a.b.velocity.set(kx, up, kz); a.stun = Math.max(a.stun, 0.35);
  K.oneShot(a, a.has("hit") ? "hit" : "idle");
  fxs.hit.emit(new THREE.Vector3(a.b.position.x, 1.2, a.b.position.z), 12, 4, 3, 0.4, 0.4);
  if (a.hp <= 0 && !a.ko) {
    a.ko = true; a.out = true; a.hp = 0; a.lock = 9; K.oneShot(a, "death"); S.ev("down", 0.9); S.ev("punch", 1);
    popup(`${a.name} K.O.!`, "#ff5a6e"); focus = { a, until: S.t + 1.5 };
  }
}

function usePower(a, tgt) {
  const p = a.b.position, q = tgt.b.position, dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d;
  K.oneShot(a, "attack");
  if (a.power === "slam") {                                        // ground slam: everyone near is thrown away
    S.ev("stomp", 1); S.ev("debris", 0.7); fxs.dust.emit(new THREE.Vector3(p.x, 0.3, p.z), 60, 9, 4, 0.8, 1);
    for (const o of alive()) if (o !== a) { const ex = o.b.position.x - p.x, ez = o.b.position.z - p.z, e = Math.hypot(ex, ez);
      if (e < 3.2) damage(o, 11, a, ex / (e || 1) * 8, ez / (e || 1) * 8, 5); }
    return;
  }
  if (a.power === "shadow") {                                      // vanish and reappear behind the target, then kick
    fxs.shadow.emit(new THREE.Vector3(p.x, 1, p.z), 40, 3, 3, 0.6, 0.8);
    a.b.position.set(q.x - nx * 0.9 * -1 + nx * 0, 0.38, q.z + nz * 0.9); fxs.shadow.emit(new THREE.Vector3(a.b.position.x, 1, a.b.position.z), 40, 3, 3, 0.6, 0.8);
    S.ev("whoosh", 0.8); K.oneShot(a, a.has("kick") ? "kick" : "attack"); damage(tgt, 18, a, -nx * 7, -nz * 7, 3); S.ev("punch", 0.9);
    return;
  }
  if (a.power === "strength") {                                    // charge punch
    a.b.velocity.set(nx * 14, 1, nz * 14); a.charge = 0.35; S.ev("whoosh", 0.7); return;
  }
  const col = { fire: 0xff6a1a, ice: 0x8ae8ff, zap: 0xfff06a, wind: 0xc8ffd8, energy: 0xd08aff }[a.power];
  const m = new THREE.Mesh(new THREE.SphereGeometry(a.power === "energy" ? 0.38 : 0.28, 14, 10), new THREE.MeshBasicMaterial({ color: col }));
  m.position.set(p.x + nx * 0.6, 1.2, p.z + nz * 0.6); S.scene.add(m);
  shots.push({ a, m, vx: nx * 15, vz: nz * 15, life: 1.3, kind: a.power });
  S.ev({ fire: "fire", ice: "ice", zap: "zap", wind: "whoosh", energy: "zap" }[a.power], 0.7);
}

function control(a, dt) {
  const p = a.b.position, v = a.b.velocity;
  if (a.out || winner) { v.x *= 0.9; v.z *= 0.9; return; }
  if (S.t < GO) { v.x = v.z = 0; return; }
  if (p.y < 0.2) return;                                          // falling off the roof
  if (a.freeze > 0) { a.freeze -= dt; v.x = v.z = 0; return; }
  if (a.stun > 0) { a.stun -= dt; return; }
  if (a.charge > 0) {                                              // TITAN's charge hits whoever it meets
    a.charge -= dt;
    for (const o of alive()) if (o !== a && Math.hypot(o.b.position.x - p.x, o.b.position.z - p.z) < 1.0) { damage(o, 20, a, v.x * 0.8, v.z * 0.8, 4); S.ev("punch", 1); a.charge = 0; v.x *= 0.2; v.z *= 0.2; }
    return;
  }
  const others = alive().filter((o) => o !== a);
  if (!others.length) return;
  if (S.t > a.retarget || !a.target || a.target.out) {
    others.sort((m, n) => Math.hypot(m.b.position.x - p.x, m.b.position.z - p.z) - Math.hypot(n.b.position.x - p.x, n.b.position.z - p.z));
    a.target = S.rng() < 0.6 ? others[0] : others[Math.floor(S.rng() * others.length)]; a.retarget = S.t + 2 + S.rng() * 2;
  }
  const q = a.target.b.position, dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1;
  if (S.t > a.nextPower && d < 9) { usePower(a, a.target); a.nextPower = S.t + 3.8 + S.rng() * 3.2; return; }
  if (d < 1.15 && S.t > a.nextHit) {                               // melee
    a.nextHit = S.t + 1.3 + S.rng() * 0.9; const kick = a.has("kick") && S.rng() < 0.4;
    K.oneShot(a, kick ? "kick" : "attack"); damage(a.target, kick ? 9 : 7, a, dx / d * (kick ? 5 : 3.5), dz / d * (kick ? 5 : 3.5), 1.5); S.ev("punch", 0.7);
    return;
  }
  let wx = dx / d * 3.4, wz = dz / d * 3.4;
  const edge = Math.max(Math.abs(p.x), Math.abs(p.z)) - (R - 1.6);
  if (edge > 0) { wx -= Math.sign(p.x) * (Math.abs(p.x) > R - 1.6 ? edge * 4 : 0); wz -= Math.sign(p.z) * (Math.abs(p.z) > R - 1.6 ? edge * 4 : 0); }
  if (d < 1.0) { wx = wz = 0; }
  v.x += (wx - v.x) * 0.15; v.z += (wz - v.z) * 0.15;
}

export function frame(i) {
  S.t = i * K.DT; const t = S.t;
  K.countdownSounds(S, GO);
  if (!sudden && t > GO + 38) { sudden = true; popup("SUDDEN DEATH!", "#ff5a6e"); S.ev("pep", 0.8); }
  for (let s = 0; s < 4; s++) { for (const a of heroes) control(a, K.DT / 4); S.world.step(K.DT / 4); }
  for (const sh of shots) {                                        // power shots fly, trail and hit
    sh.life -= K.DT; sh.m.position.x += sh.vx * K.DT; sh.m.position.z += sh.vz * K.DT;
    fxs[sh.kind].emit(sh.m.position, 3, 0.8, 0.8, 0.35, 0.2);
    for (const o of alive()) {
      if (o === sh.a || sh.life <= 0) continue;
      if (Math.hypot(o.b.position.x - sh.m.position.x, o.b.position.z - sh.m.position.z) < 0.7) {
        const nx = Math.sign(sh.vx) * Math.abs(sh.vx) / 15, nz = sh.vz / 15;
        fxs[sh.kind].emit(sh.m.position, 50, 7, 5, 0.7, 0.5); sh.life = 0;
        if (sh.kind === "ice") { damage(o, 12, sh.a, nx * 2, nz * 2, 0.5); o.freeze = 1.3; S.ev("ice", 0.9); }
        else if (sh.kind === "fire") { damage(o, 13, sh.a, nx * 4, nz * 4, 2); o.burn = 2.5; S.ev("fire", 0.8); }
        else if (sh.kind === "zap") { damage(o, 15, sh.a, nx * 3, nz * 3, 2.5); o.stun = 0.8; S.ev("zap", 1); }
        else if (sh.kind === "wind") { damage(o, 8, sh.a, nx * 11, nz * 11, 4); S.ev("whoosh", 1); }
        else { damage(o, 22, sh.a, nx * 6, nz * 6, 3); S.ev("crash", 0.6); }
      }
    }
    if (sh.life <= 0) S.scene.remove(sh.m);
  }
  shots = shots.filter((s) => s.life > 0);
  for (const a of heroes) {
    const p = a.b.position;
    if (a.burn > 0 && !a.out) { a.burn -= K.DT; if (i % 6 === 0) { a.hp -= 0.6; fxs.fire.emit(new THREE.Vector3(p.x, 1, p.z), 5, 1, 2, 0.5, 0.5); if (a.hp <= 0) damage(a, 1, null); } }
    if (!a.out && p.y < -1.5) { a.out = true; a.hp = 0; S.ev("down", 0.9); popup(`${a.name} FELL OFF!`, "#ff8a3c"); }
    a.obj.position.set(p.x, p.y - 0.38, p.z);
    a.model.traverse((o) => { if (o.isMesh && o.material && o.material.emissive) o.material.emissive.setHex(a.freeze > 0 ? 0x2266aa : 0x000000); });
    if (a.cape) a.cape.rotation.x = -0.25 - Math.min(1.1, Math.hypot(a.b.velocity.x, a.b.velocity.z) * 0.12) + Math.sin(t * 6 + a.hp) * 0.06;
    if (a.ko) { a.mixer.update(K.DT); a.ring.visible = false; continue; }
    if (a === winner && t - winT > 0.5) { if (a.cur !== "win" && a.lock <= 0) K.oneShot(a, a.has("win") ? "win" : "attack"); a.mixer.update(K.DT); continue; }
    if (a.freeze > 0) continue;
    K.drive(a, a.b, K.DT, { runAt: 1.6 });
  }
  for (const f of Object.values(fxs)) f.step(K.DT, -4);
  const left = alive();
  if (!winner && left.length <= 1 && t > GO) { winner = left[0] || heroes.find((a) => a.hp === Math.max(...heroes.map((h) => h.hp))); winT = t; S.ev("win", 0.9); }
  // camera
  const ax = left.reduce((s, a) => s + a.b.position.x, 0) / Math.max(1, left.length), az = left.reduce((s, a) => s + a.b.position.z, 0) / Math.max(1, left.length);
  if (t > camUntil) { camMode = (camMode + 1) % 3; camUntil = t + 4 + S.rng() * 2; S.camCut = true; }
  let pos, look;
  if (winner && t - winT > 0.6) { const w = winner.b.position; pos = new THREE.Vector3(w.x + 1.8, 2.2, w.z + 4.2); look = new THREE.Vector3(w.x, 1.2, w.z); }
  else if (focus && t < focus.until) { const p = focus.a.b.position; pos = new THREE.Vector3(p.x + 3, 2.6, p.z + 4); look = new THREE.Vector3(p.x, 0.8, p.z); }
  else if (t < GO || camMode === 0) { pos = new THREE.Vector3(ax * 0.3, 16, az * 0.3 + 15); look = new THREE.Vector3(ax * 0.3, 0, az * 0.3); }
  else if (camMode === 1) { pos = new THREE.Vector3(ax * 0.5 + 8, 6, az * 0.5 + 9); look = new THREE.Vector3(ax * 0.5, 0.8, az * 0.5); }
  else { const f = left.find((a) => a.target && !a.target.out) || left[0]; const p = f ? f.b.position : new CANNON.Vec3(); pos = new THREE.Vector3(p.x - 4, 3, p.z + 6); look = new THREE.Vector3(p.x, 1, p.z); }
  if (focus && t >= focus.until) { focus = null; S.camCut = true; }
  K.camera(S, pos, look, S.camCut ? 1 : 0.1, i === 0 || S.camCut); S.camCut = false;
  if (window.SIM) { done = winner !== null && t - winT > 4.6; return { jpg: "", done }; }
  const jpg = K.render(S, () => hud(left));
  if (!winner && t > GO + 3 && shots.length && camMode === 1 && !focus && i % 3 === 0) K.moment(S, shots.length + (8 - left.length) * 0.5 + (camMode === 1 ? 1 : 0), "WHO WINS?", new THREE.Vector3(ax, 1.2, az));
  done = winner !== null && t - winT > 4.6;
  return { jpg, done };
}

function hud(left) {
  K.title(S, "HERO CLASH");
  K.pill(S, 24, 180, 380, 8 * 56 + 28, "rgba(10,8,30,0.65)");
  heroes.forEach((a, k) => {
    const y = 220 + k * 56;
    K.txt(S, a.name, 44, y, 30, a.out ? "#77778a" : a.color, "left", "#0d0b20", 5);
    if (a.out) K.txt(S, "OUT", 380, y, 26, "#ff5a6e", "right", "#0d0b20", 5); else K.hpBar(S, 300, y - 6, 120, a.hp / 100, a.color);
  });
  for (const a of left) { const p = K.screen(S, a.obj.position.clone().add(new THREE.Vector3(0, a.height + 0.45, 0)));
    if (p.on) { K.txt(S, a.name, p.x, p.y - 20, 28, a.color, "center", "#0d0b20", 6); K.hpBar(S, p.x, p.y, 90, a.hp / 100, a.color); } }
  K.hook(S, "PICK YOUR HERO!", 2.4);
  K.countdown(S, GO);
  popups = popups.filter((p) => S.t - p.t < 1.6);
  popups.slice(-2).forEach((p, k) => K.txt(S, p.txt, K.W / 2, K.H * 0.36 + k * 90, 74, p.color));
  if (winner) K.winnerCard(S, winner.name, winner.color, winT, "Which power is the best? Comment!");
}

export function info() { return K.info(S, { winner: winner ? winner.name : null, game: "Hero Clash" }); }
