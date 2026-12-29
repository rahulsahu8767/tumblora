// DINO RAMPAGE (3D): 6 animated dinosaurs (Quaternius, CC0) race through a prehistoric jungle: a river, fallen logs
// to jump, a meteor shower, a narrow canyon and the final sprint to an erupting volcano. Real bodies (cannon-es):
// the big ones shove the small ones, meteors knock dinos flying. ~55 s. Sound events go to Python.
import * as THREE from "three";
import * as CANNON from "cannon-es";
import * as K from "./kit.js";

const GO = 2.8, HALF = 7.5, FINISH = -215;
const RIVER = [-34, -50], LOGS = [-66, -75, -84], METEOR = [-96, -138], CANYON = [-150, -176];
const DINOS = [
  { key: "trex", name: "T-REX", h: 3.0, sp: 5.0, r: 0.9, m: 4, jump: 0.72, color: "#ff5a3c" },
  { key: "raptor", name: "RAPTOR", h: 1.6, sp: 5.06, r: 0.5, m: 1, jump: 0.95, color: "#ffd23c" },
  { key: "triceratops", name: "TRICERATOPS", h: 2.0, sp: 4.98, r: 0.8, m: 3, jump: 0.62, color: "#4db5ff" },
  { key: "stegosaurus", name: "STEGOSAURUS", h: 2.3, sp: 4.96, r: 0.85, m: 3, jump: 0.6, color: "#7be07b" },
  { key: "apatosaurus", name: "LONG NECK", h: 3.8, sp: 4.95, r: 1.0, m: 5, jump: 0.66, color: "#c58bff" },
  { key: "parasaurolophus", name: "PARASAUR", h: 2.5, sp: 5.02, r: 0.75, m: 2, jump: 0.84, color: "#ff7bd0" },
];
let S, dinos = [], meteors = [], fx, smoke, water, winner = null, winT = 0, done = false, nextMeteor = 0, banner = null;
let camMode = 0, camUntil = 0, stompT = 0;
const shown = new Set();

function wallBox(x, y, z, w, h, d, yaw, color) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), K.mat(color, 0.95)); mesh.position.set(x, y, z); mesh.rotation.y = yaw;
  mesh.castShadow = mesh.receiveShadow = true; S.scene.add(mesh);
  const b = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)), position: new CANNON.Vec3(x, y, z) });
  b.quaternion.setFromEuler(0, yaw, 0); S.world.addBody(b);
}

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 55, sky: ["#ff9a5a", "#ffcf8a", "#fff1d6"], fog: [0xf3d9b0, 40, 160], shadow: 22 });
  S.world.defaultContactMaterial.friction = 0;
  S.world.addBody(new CANNON.Body({ mass: 0, shape: new CANNON.Plane(), quaternion: new CANNON.Quaternion().setFromEuler(-Math.PI / 2, 0, 0) }));
  const grass = K.canvasTex(256, 256, (x, w, h) => { x.fillStyle = "#6b9a3a"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) { x.fillStyle = `rgba(${40 + S.rng() * 60},${90 + S.rng() * 70},${20 + S.rng() * 30},0.5)`; x.fillRect(S.rng() * w, S.rng() * h, 2, 4); } });
  grass.wrapS = grass.wrapT = THREE.RepeatWrapping; grass.repeat.set(60, 60);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ map: grass, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.z = -150; ground.receiveShadow = true; S.scene.add(ground);
  const dirt = K.canvasTex(256, 256, (x, w, h) => { x.fillStyle = "#b08a5a"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 3000; i++) { x.fillStyle = `rgba(90,60,30,${S.rng() * 0.25})`; x.fillRect(S.rng() * w, S.rng() * h, 3, 3); } });
  dirt.wrapS = dirt.wrapT = THREE.RepeatWrapping; dirt.repeat.set(3, 60);
  const track = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 + 1, 300), new THREE.MeshStandardMaterial({ map: dirt, roughness: 1 }));
  track.rotation.x = -Math.PI / 2; track.position.set(0, 0.01, -120); track.receiveShadow = true; S.scene.add(track);
  // river
  water = new THREE.Mesh(new THREE.PlaneGeometry(80, RIVER[0] - RIVER[1]), new THREE.MeshStandardMaterial({ color: 0x3a9bd8, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.88 }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, 0.05, (RIVER[0] + RIVER[1]) / 2); S.scene.add(water);
  // logs to jump
  for (const z of LOGS) { const log = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.38, HALF * 2 + 2, 14), K.mat(0x6b4423, 0.9));
    log.rotation.z = Math.PI / 2; log.position.set(0, 0.35, z); log.castShadow = true; S.scene.add(log); }
  // canyon walls with a funnel in front
  const cw = 3.6, cz = (CANYON[0] + CANYON[1]) / 2, cl = CANYON[0] - CANYON[1];
  for (const sd of [-1, 1]) {
    wallBox(sd * (cw + 2), 4, cz, 4, 8, cl, 0, 0xa0603a);
    wallBox(sd * (cw + 3.4), 3, CANYON[0] + 3.2, 4, 6, 7, sd * 0.55, 0xa0603a);
  }
  // jungle: trees, rocks and ferns along the track
  for (let i = 0; i < 140; i++) {
    const z = 10 - S.rng() * 300, sd = S.rng() < 0.5 ? -1 : 1, x = sd * (HALF + 2.5 + S.rng() * 30);
    if (z < CANYON[0] + 6 && z > CANYON[1] - 2 && Math.abs(x) < 12) continue;
    const t = new THREE.Group(), h = 4 + S.rng() * 7;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, h, 8), K.mat(0x6b4423)); trunk.position.y = h / 2; t.add(trunk);
    const leaf = new THREE.Mesh(S.rng() < 0.5 ? new THREE.ConeGeometry(2 + S.rng() * 1.5, 4, 8) : new THREE.SphereGeometry(2 + S.rng(), 10, 8), K.mat([0x2f7d32, 0x3f8f3a, 0x568f2a][i % 3], 0.9));
    leaf.position.y = h + 1; t.add(leaf); t.position.set(x, 0, z); t.traverse((o) => { o.castShadow = true; }); S.scene.add(t);
  }
  const volcano = new THREE.Mesh(new THREE.ConeGeometry(45, 38, 32, 1, true), K.mat(0x5a3a2a, 1)); volcano.position.set(0, 18, FINISH - 85); S.scene.add(volcano);
  const lava = new THREE.Mesh(new THREE.CircleGeometry(7, 24), new THREE.MeshBasicMaterial({ color: 0xff5a1a })); lava.rotation.x = -Math.PI / 2; lava.position.set(0, 36.5, FINISH - 85); S.scene.add(lava);
  // finish arch
  const check = K.canvasTex(256, 32, (x) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { x.fillStyle = (i + j) % 2 ? "#111" : "#fff"; x.fillRect(i * 16, j * 16, 16, 16); } });
  const line = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, 1.2), new THREE.MeshStandardMaterial({ map: check })); line.rotation.x = -Math.PI / 2; line.position.set(0, 0.03, FINISH); S.scene.add(line);
  for (const sd of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 9, 8), K.mat(0x8a8a8a, 1)); p.position.set(sd * (HALF + 1), 4.5, FINISH); p.castShadow = true; S.scene.add(p); }
  const top = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2 + 4, 1.4, 1.2), new THREE.MeshStandardMaterial({ map: check })); top.position.set(0, 9, FINISH); S.scene.add(top);
  fx = K.particles(S, 900, 0.45, 0xff8a2a, true);
  smoke = K.particles(S, 500, 1.6, 0x777777, false);
  await K.font();
  for (let i = 0; i < DINOS.length; i++) {
    const d = DINOS[i], a = await K.actor(S, `/assets/dinos/${d.key}.glb`, { height: d.h, name: d.name, color: d.color });
    const lane = -HALF + 1.4 + i * ((HALF * 2 - 2.8) / (DINOS.length - 1));
    a.b = new CANNON.Body({ mass: d.m, shape: new CANNON.Sphere(d.r), position: new CANNON.Vec3(lane, d.r, 2), fixedRotation: true, linearDamping: 0.02 });
    S.world.addBody(a.b); a.obj.rotation.y = Math.PI; a.tint(0.4, 0.15);
    Object.assign(a, { d, lane, form: 0.96 + S.rng() * 0.08, stun: 0, tilt: 0, fin: null, logs: {}, surge: 0, nextSurge: GO + 3 + S.rng() * 5, wob: S.rng() * 6 });
    dinos.push(a);
  }
  S.events.push({ t: 0, s: "start", g: 0 });
}

const prog = (a) => (a.fin !== null ? 1e4 - a.fin : -a.b.position.z);

function control(a, dt, leadProg) {
  const p = a.b.position, v = a.b.velocity, z = p.z, air = p.y > a.d.r + 0.15;
  if (a.fin !== null) { v.x *= 0.9; v.z *= 0.92; return; }
  if (S.t < GO) { v.x = v.z = 0; return; }
  if (a.stun > 0) { a.stun -= dt; v.x *= 0.96; v.z *= 0.96; return; }
  if (air) return;
  let sp = a.d.sp * a.form * (1 + 0.06 * Math.min(1, Math.max(0, leadProg - prog(a)) / 12)) * (1 + 0.04 * Math.sin(S.t * 0.6 + a.wob));
  if (S.t > a.nextSurge) { a.surge = 1.3; a.nextSurge = S.t + 4 + S.rng() * 5; }
  if (a.surge > 0) { a.surge -= dt; sp *= 1.14; }
  if (z < RIVER[0] && z > RIVER[1]) sp *= 0.6;
  for (const lz of LOGS) {                                   // jump the logs (or trip over them)
    const ahead = z - lz;
    if (ahead > 0 && ahead < 2.2 + a.d.r && a.logs[lz] === undefined) {
      a.logs[lz] = S.rng() < a.d.jump;
      if (a.logs[lz]) { v.y = 8; K.oneShot(a, "jump"); S.ev("whoosh", 0.25); }
    }
    if (a.logs[lz] === false && Math.abs(z - lz) < 0.4) { a.logs[lz] = "hit"; a.stun = 0.9; a.tilt = 1; v.z *= 0.15; S.ev("bump", 0.6); S.ev("roar", 0.35); }
  }
  const narrow = z < CANYON[0] + 4 && z > CANYON[1];
  const want = (narrow ? a.lane * 0.35 : a.lane) + Math.sin(S.t * 0.8 + a.wob) * (narrow ? 0.4 : 0.9);
  v.x += ((want - p.x) * 1.6 - v.x) * 0.2;
  v.z += (-sp - v.z) * 0.15;
}

function meteorStep(t, leadZ) {
  if (!winner && leadZ < METEOR[0] + 6 && leadZ > METEOR[1] - 6 && t > nextMeteor) {
    const tgt = dinos[Math.floor(S.rng() * dinos.length)], tp = tgt.b.position;
    const x = Math.max(-HALF + 1, Math.min(HALF - 1, tp.x + (S.rng() - 0.5) * 5)), z = tp.z - 3 - S.rng() * 5;
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.8, 2.3, 32), new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.06, z); S.scene.add(ring);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.9), new THREE.MeshStandardMaterial({ color: 0x4a2a1a, emissive: 0xff4a00, emissiveIntensity: 0.9 }));
    rock.position.set(x + 8, 30, z - 10); S.scene.add(rock);
    meteors.push({ x, z, ring, rock, t0: t, hit: false }); nextMeteor = t + 0.5 + S.rng() * 0.35; S.ev("whoosh", 0.45);
  }
  for (const m of meteors) {
    const k = Math.min(1, (t - m.t0) / 0.9);
    m.rock.position.set(m.x + 8 * (1 - k), 30 * (1 - k) + 0.5, m.z - 10 * (1 - k)); m.rock.rotation.x += 0.2; m.rock.rotation.y += 0.13;
    m.ring.material.opacity = 0.5 + 0.4 * Math.sin(t * 30);
    if (!m.hit) fx.emit(m.rock.position, 3, 1, 1, 0.4, 0.6);
    if (k >= 1 && !m.hit) {
      m.hit = true; S.scene.remove(m.ring); m.rock.material.emissiveIntensity = 0.2;
      fx.emit(new THREE.Vector3(m.x, 0.5, m.z), 70, 14, 12, 0.9, 1); smoke.emit(new THREE.Vector3(m.x, 1, m.z), 16, 4, 3, 1.6, 1.5);
      const crater = new THREE.Mesh(new THREE.CircleGeometry(2, 24), new THREE.MeshBasicMaterial({ color: 0x2a1a10, transparent: true, opacity: 0.8 }));
      crater.rotation.x = -Math.PI / 2; crater.position.set(m.x, 0.04, m.z); S.scene.add(crater);
      S.ev("crash", 0.9); S.ev("stomp", 0.8); S.ev("debris", 0.6);
      let n = 0;
      for (const a of dinos) {
        const p = a.b.position, dx = p.x - m.x, dz = p.z - m.z, d = Math.hypot(dx, dz);
        if (d < 3.0 && a.fin === null) {
          const k2 = (3.2 - d) * 3.2 / Math.sqrt(a.d.m); a.b.velocity.set(dx / (d || 1) * k2, 6.5 / Math.sqrt(a.d.m) + 2, dz / (d || 1) * k2 + 2);
          a.stun = 1.1; a.tilt = 1; n++;
        }
      }
      if (n) S.ev("roar", 0.8);
      m.score = n;
      if (n) K.moment(S, 30 + n * 10, "METEOR STRIKE!", new THREE.Vector3(m.x, 1.5, m.z));
    }
    if (m.hit && t - m.t0 > 4) { S.scene.remove(m.rock); m.dead = true; }
  }
  meteors = meteors.filter((m) => !m.dead);
}

export function frame(i) {
  S.t = i * K.DT; const t = S.t;
  K.countdownSounds(S, GO);
  if (Math.abs(t - 1.0) < K.DT / 2) S.ev("roar", 0.9);
  const order = [...dinos].sort((a, b) => prog(b) - prog(a));
  const lead = order.find((a) => a.fin === null) || order[0], leadProg = prog(lead), leadZ = lead.b.position.z;
  for (let s = 0; s < 4; s++) { for (const a of dinos) control(a, K.DT / 4, leadProg); S.world.step(K.DT / 4); }
  meteorStep(t, leadZ);
  for (const a of dinos) {
    const p = a.b.position;
    if (a.fin === null && p.z < FINISH) {
      a.fin = t; const place = dinos.filter((x) => x.fin !== null).length;
      if (place === 1) { winner = a; winT = t; S.ev("win", 0.9); S.ev("roar", 1); smoke.emit(new THREE.Vector3(0, 38, FINISH - 85), 60, 10, 14, 4, 6); }
      else S.ev("chip", 0.5);
    }
    if (p.z < RIVER[0] && p.z > RIVER[1] && t > GO && i % 3 === 0) fx.emit(new THREE.Vector3(p.x, 0.3, p.z), 4, 2, 3, 0.5, a.d.r);  // splashes
    a.obj.position.set(p.x, p.y - a.d.r, p.z);
    a.tilt = Math.max(0, a.tilt - K.DT * 1.5); a.model.rotation.x = Math.sin(a.tilt * Math.PI) * 0.5;
    if (a === winner && t - winT > 0.8) { a.b.velocity.set(0, 0, 0); a.obj.rotation.y += (0 - a.obj.rotation.y) * 0.08; if (a.cur !== "attack" || a.lock <= 0) K.oneShot(a, "attack"); a.mixer.update(K.DT); continue; }
    K.drive(a, a.b, K.DT, { runAt: 2.0, scale: 2.6 / a.d.h + 0.4 });
  }
  if (t > GO && t - stompT > 0.42 && !winner) { stompT = t; S.ev("stomp", 0.22); }
  fx.step(K.DT, -14); smoke.step(K.DT, 0.6);
  water.material.color.setHSL(0.56, 0.6, 0.52 + 0.03 * Math.sin(t * 3));
  // zone banners
  const zones = [[RIVER[0] + 2, "RIVER CROSSING!"], [LOGS[0] + 6, "JUMP THE LOGS!"], [METEOR[0] + 4, "METEOR SHOWER!"], [CANYON[0] + 6, "NARROW CANYON!"], [CANYON[1], "FINAL SPRINT!"]];
  for (const [zz, txt] of zones) if (leadZ < zz && !shown.has(txt)) { shown.add(txt); banner = { txt, t }; S.ev("pep", 0.5); }
  // cinematic camera: cuts between angles every few seconds; wide in the meteor shower; the winner at the end
  const pack = order.filter((a) => a.fin === null).slice(0, 4), packZ = pack.length ? pack.reduce((s, a) => s + a.b.position.z, 0) / pack.length : leadZ;
  const cx = order.slice(0, 3).reduce((s, a) => s + a.b.position.x, 0) / 3;
  if (t > camUntil) { camMode = t < GO ? 1 : (camMode + 1) % 4; camUntil = t + (t < GO ? GO : 4.5 + S.rng() * 1.5); S.camCut = true; }
  let pos, look;
  const inMeteor = leadZ < METEOR[0] + 6 && leadZ > METEOR[1] - 8;
  if (winner && t - winT > 0.5) { const w = winner.b.position, hh = winner.d.h; pos = new THREE.Vector3(w.x + hh * 0.9, hh * 0.9 + 0.8, w.z - hh * 2.2); look = new THREE.Vector3(w.x, hh * 0.6, w.z); }
  else if (t < GO) { pos = new THREE.Vector3(2, 4.5, -11); look = new THREE.Vector3(0, 1.4, 2); }
  else if (inMeteor) { pos = new THREE.Vector3(cx * 0.4, 13, packZ + 15); look = new THREE.Vector3(cx * 0.3, 0.5, packZ - 7); }
  else if (camMode === 0) { pos = new THREE.Vector3(cx * 0.5, 6, packZ + 13); look = new THREE.Vector3(cx * 0.3, 1.5, packZ - 9); }
  else if (camMode === 1) { pos = new THREE.Vector3(cx * 0.3 + 3, 3.4, leadZ - 15); look = new THREE.Vector3(cx * 0.3, 1.6, packZ + 2); }
  else if (camMode === 2) { pos = new THREE.Vector3(HALF + 9, 3.5, packZ + 1); look = new THREE.Vector3(0, 1.6, packZ - 3); }
  else { const lp = lead.b.position; pos = new THREE.Vector3(lp.x + 3.5, lead.d.h * 0.7 + 0.6, lp.z - 6); look = new THREE.Vector3(lp.x, lead.d.h * 0.6, lp.z + 1); }
  K.camera(S, pos, look, S.camCut ? 1 : 0.1, i === 0 || S.camCut); S.camCut = false;
  if (window.SIM) { done = winner !== null && t - winT > 4.6; return { jpg: "", done }; }
  const jpg = K.render(S, () => hud(order));
  if (!winner && leadZ < CANYON[1] && i % 3 === 0) {  // thumbnail fallback: a close finish
    const a = prog(order[0]), b = prog(order[1]);
    K.moment(S, (a / -FINISH) ** 3 * 10 / (Math.abs(a - b) + 0.5), "PHOTO FINISH?", new THREE.Vector3(order[0].b.position.x, order[0].b.position.y + 1.5, order[0].b.position.z));
  }
  done = winner !== null && t - winT > 4.6;
  return { jpg, done };
}

function hud(order) {
  K.title(S, "DINO RAMPAGE");
  K.pill(S, 24, 180, 380, 6 * 58 + 28, "rgba(15,10,40,0.6)");
  order.forEach((a, k) => {
    const y = 222 + k * 58;
    S.hctx.fillStyle = a.color; S.hctx.beginPath(); S.hctx.arc(92, y, 13, 0, 7); S.hctx.fill();
    K.txt(S, `${k + 1}`, 52, y + 2, 38, k === 0 ? "#ffd23c" : "#fff", "center", "#1d1530", 6);
    K.txt(S, a.name, 118, y + 2, 32, a.fin !== null ? "#9dffb0" : "#fff", "left", "#1d1530", 6);
  });
  // race map: a vertical bar with a dot per dino
  const top = 200, bot = 560, x = K.W - 70;
  K.pill(S, x - 26, top - 30, 52, bot - top + 60, "rgba(15,10,40,0.6)");
  for (const a of dinos) { const f = Math.min(1, Math.max(0, -a.b.position.z / -FINISH)); S.hctx.fillStyle = a.color; S.hctx.beginPath(); S.hctx.arc(x, bot - f * (bot - top), 11, 0, 7); S.hctx.fill(); }
  K.txt(S, "END", x, top - 8, 24, "#ffd23c");
  for (const a of dinos) { const p = K.screen(S, a.obj.position.clone().add(new THREE.Vector3(0, a.d.h + 0.5, 0))); if (p.on) K.txt(S, a.name, p.x, p.y, 30, a.color, "center", "#1d1530", 6); }
  K.hook(S, "PICK YOUR DINO!", 2.4);
  K.countdown(S, GO);
  if (banner && S.t - banner.t < 1.6 && !winner) { const k = Math.min(1, (S.t - banner.t) / 0.25); K.txt(S, banner.txt, K.W / 2, K.H * 0.36, 86 * (0.6 + 0.4 * k), "#ffb03c"); }
  if (winner) K.winnerCard(S, winner.name, winner.color, winT, "Which dino did you pick? Comment!");
}

export function info() { return K.info(S, { winner: winner ? winner.name : null, game: "Dino Rampage" }); }
