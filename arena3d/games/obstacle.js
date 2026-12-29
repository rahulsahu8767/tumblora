// OBSTACLE RUN (3D): 8 full-body animated characters race down a sky track past sweepers, swinging hammers,
// sliding walls and gaps. Real rigid-body physics (cannon-es): obstacles knock runners flying, falling off the
// course respawns you at the last checkpoint. Live ranking, countdown, winner dance. Sound events go to Python.
import * as THREE from "three";
import * as CANNON from "cannon-es";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";

const DT = 1 / 30, SUB = 4, W = 1080, H = 1920;
const MODELS = ["female-a", "male-b", "robot", "knight", "female-d", "alien", "male-e", "zombie", "female-f", "soldier",
  "male-a", "worker", "female-c", "raider", "male-g", "female-e"];
const NAMES = { "female-a": "Mia", "male-b": "Leo", robot: "Bolt", knight: "Sir Max", "female-d": "Zara", alien: "Zip",
  "male-e": "Kai", zombie: "Zed", "female-f": "Ruby", soldier: "Ace", "male-a": "Sam", worker: "Benny", "female-c": "Luna",
  raider: "Rex", "male-g": "Jay", "female-e": "Ivy" };
const COLORS = ["#ff5a6e", "#4db5ff", "#ffd23c", "#7be07b", "#c58bff", "#ff9a3c", "#5ef0e0", "#ff7bd0"];

let renderer, scene, camera, world, rng, hud, hctx, glc;
let runners = [], obstacles = [], events = [], t = 0, finishZ, goT = 3.6, winner = null, winT = 0, done = false;
let camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), best = { s: -1, jpg: null, label: "" };
const level = 1 + Math.floor(Math.random() * 0);

function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let x = Math.imul(a ^ a >>> 15, 1 | a);
  x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
const ev = (s, g = 0.6) => events.push({ t, s, g });

function mat(c, rough = 0.6) { return new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0.05 }); }

function addBox(x, y, z, w, h, d, color, opts = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  mesh.castShadow = !!opts.cast; mesh.receiveShadow = true;
  mesh.position.set(x, y, z); scene.add(mesh);
  const body = new CANNON.Body({ mass: 0, type: opts.kinematic ? CANNON.Body.KINEMATIC : CANNON.Body.STATIC,
    shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)), position: new CANNON.Vec3(x, y, z) });
  body.isObstacle = !!opts.obstacle;
  world.addBody(body);
  return { mesh, body };
}

function buildCourse() {
  let z = 0;
  const floor = (len, color) => { addBox(0, -0.5, z - len / 2, 9, 1, len, color); z -= len; };
  floor(10, 0x8fd3ff);                                       // start pad
  const sections = ["sweeper", "hammers", "walls", "gap", "sweeper", "hammers", "walls", "gap"];
  for (let i = sections.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [sections[i], sections[j]] = [sections[j], sections[i]]; }
  const pal = [0xffc857, 0x7be0ad, 0xff8fab, 0xb8a1ff, 0x8fd3ff];
  sections.slice(0, 4).forEach((kind, k) => {
    const col = pal[k % pal.length];
    if (kind === "gap") {
      floor(4, col); z -= 2.6; const cp = z; floor(8, col); runners.forEach(() => 0);
      checkpoints.push(cp + 1);
      return;
    }
    const start = z;
    floor(16, col);
    checkpoints.push(start - 1);
    const mid = start - 8;
    if (kind === "sweeper") {
      const pivot = addBox(0, 0.6, mid, 0.6, 1.2, 0.6, 0x555566, { cast: true });
      const arm = addBox(0, 0.75, mid, 9.5, 0.45, 0.45, 0xff4d6d, { kinematic: true, obstacle: true, cast: true });
      obstacles.push({ kind, arm, mid, speed: (rng() < 0.5 ? -1 : 1) * (1.4 + rng() * 0.8), a: rng() * 6 });
    } else if (kind === "hammers") {
      [-2.6, 0, 2.6].forEach((x, i) => {
        const h = addBox(x, 1.2, mid - 3 + i * 3, 1.6, 1.4, 1.4, 0x6c5ce7, { kinematic: true, obstacle: true, cast: true });
        obstacles.push({ kind, arm: h, x, y: 1.2, z: mid - 3 + i * 3, a: rng() * 6, speed: 2.2 + rng() });
      });
    } else if (kind === "walls") {
      [-4, 0, 4].forEach((zoff, i) => {
        const w = addBox(0, 0.9, mid + zoff, 4.2, 1.8, 0.6, 0xff9f1c, { kinematic: true, obstacle: true, cast: true });
        obstacles.push({ kind, arm: w, z: mid + zoff, a: i * 2 + rng() * 3, speed: 1.6 + rng() * 0.8 });
      });
    }
  });
  floor(24, 0xfff3b0);
  finishZ = z + 18;
  // finish arch
  addBox(-4.8, 2.2, finishZ, 0.6, 4.4, 0.6, 0xffffff, { cast: true });
  addBox(4.8, 2.2, finishZ, 0.6, 4.4, 0.6, 0xffffff, { cast: true });
  const banner = new THREE.Mesh(new THREE.BoxGeometry(10.2, 1, 0.3), new THREE.MeshStandardMaterial({ map: checker() }));
  banner.position.set(0, 4.6, finishZ); scene.add(banner);
  const line = new THREE.Mesh(new THREE.PlaneGeometry(9, 1), new THREE.MeshStandardMaterial({ map: checker() }));
  line.rotation.x = -Math.PI / 2; line.position.set(0, 0.01, finishZ); scene.add(line);
}
const checkpoints = [2];

function checker() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 32;
  const x = c.getContext("2d");
  for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { x.fillStyle = (i + j) % 2 ? "#111" : "#fff"; x.fillRect(i * 16, j * 16, 16, 16); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function sky() {
  const c = document.createElement("canvas"); c.width = 4; c.height = 256;
  const x = c.getContext("2d"); const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#5aa9ff"); g.addColorStop(0.6, "#bfe3ff"); g.addColorStop(1, "#fff4e0");
  x.fillStyle = g; x.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

function clouds() {
  for (let i = 0; i < 26; i++) {
    const g = new THREE.Group();
    for (let k = 0; k < 4; k++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(1.4 + rng() * 1.6, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }));
      s.position.set(k * 1.6, rng() * 0.8, rng()); g.add(s);
    }
    g.position.set((rng() < 0.5 ? -1 : 1) * (12 + rng() * 18), -6 + rng() * 14, -rng() * 170);
    scene.add(g);
  }
}

export async function setup({ seed }) {
  rng = mulberry(seed);
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  glc = renderer.domElement;
  hud = document.createElement("canvas"); hud.width = W; hud.height = H; hctx = hud.getContext("2d");
  scene = new THREE.Scene();
  scene.background = sky();
  scene.fog = new THREE.Fog(0xcfe8ff, 35, 90);
  camera = new THREE.PerspectiveCamera(52, W / H, 0.1, 300);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9ab0d0, 1.25));
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.4);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005;
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 60 });
  scene.add(sun, sun.target);
  scene.userData.sun = sun;
  world = new CANNON.World({ gravity: new CANNON.Vec3(0, -22, 0) });
  world.defaultContactMaterial.friction = 0.05;
  world.defaultContactMaterial.restitution = 0.1;
  buildCourse();
  clouds();
  const font = new FontFace("Lucky", "url(/assets/LuckiestGuy-Regular.ttf)");
  document.fonts.add(await font.load());
  const loader = new GLTFLoader();
  const picks = [...MODELS].sort(() => rng() - 0.5).slice(0, 8);
  const cache = {};
  for (let i = 0; i < 8; i++) {
    const key = picks[i];
    const g = cache[key] || (cache[key] = await loader.loadAsync(`/assets/chars/character-${key}.glb`));
    const obj = SkeletonUtils.clone(g.scene);
    obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
    obj.scale.setScalar(1.15);
    scene.add(obj);
    const mixer = new THREE.AnimationMixer(obj);
    const acts = {};
    for (const n of ["idle", "sprint", "jump", "fall", "emote-yes", "walk"]) {
      const clip = THREE.AnimationClip.findByName(g.animations, n);
      if (clip) acts[n] = mixer.clipAction(clip);
    }
    const lane = -3.2 + i * (6.4 / 7);
    const body = new CANNON.Body({ mass: 1, shape: new CANNON.Sphere(0.42), position: new CANNON.Vec3(lane, 0.45, -1),
      fixedRotation: true, linearDamping: 0.05 });
    body.addEventListener("collide", (e) => { if (e.body.isObstacle) hitBy(r, e.body); });
    world.addBody(body);
    const r = { name: NAMES[key], color: COLORS[i], obj, mixer, acts, body, cur: null, lane, speed: 7.2 + rng() * 1.2,
      stun: 0, air: false, fin: null, cp: 2, wob: rng() * 6 };
    play(r, "idle");
    runners.push(r);
  }
  events.push({ t: 0, s: "start", g: 0 });
}

function play(r, name, fade = 0.15) {
  if (r.cur === name || !r.acts[name]) return;
  const next = r.acts[name];
  next.reset().play();
  if (r.cur && r.acts[r.cur]) r.acts[r.cur].crossFadeTo(next, fade, false);
  r.cur = name;
}

function hitBy(r, ob) {
  if (r.stun > 0 || r.fin !== null || t < goT || t < (r.immune || 0)) return;
  r.immune = t + 1.5;
  const dx = r.body.position.x - ob.position.x;
  r.body.velocity.set(Math.sign(dx || 1) * (3 + rng() * 2.5), 5 + rng() * 2, 1.5 + rng() * 1.5);
  r.stun = 0.6;
  play(r, "fall", 0.08);
  ev("punch", 0.7);
}

function stepObstacles(dtt) {
  for (const o of obstacles) {
    o.a += o.speed * dtt;
    const b = o.arm.body;
    if (o.kind === "sweeper") {
      const q = new CANNON.Quaternion(); q.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), o.a);
      b.quaternion.copy(q); b.angularVelocity.set(0, o.speed, 0);
    } else if (o.kind === "hammers") {
      const x = o.x + Math.sin(o.a) * 2.4;
      b.velocity.set((x - b.position.x) / dtt, 0, 0); b.position.x = x;
    } else if (o.kind === "walls") {
      const x = Math.sin(o.a) * 3.0;
      b.velocity.set((x - b.position.x) / dtt, 0, 0); b.position.x = x;
    }
    o.arm.mesh.position.copy(b.position); o.arm.mesh.quaternion.copy(b.quaternion);
  }
}

function control(r) {
  const p = r.body.position, v = r.body.velocity;
  r.air = p.y > 0.55 || Math.abs(v.y) > 1.5;
  if (r.fin !== null) {  // finished: stop just past the line and celebrate there
    v.x = 0; v.z = p.z < finishZ - 3 ? 0 : -2; return;
  }
  if (t < goT) { v.set(0, v.y, 0); return; }
  if (r.stun > 0) { r.stun -= DT; return; }
  // steer to a personal lane, but look ahead: slide toward the open side of walls / hammers in front
  let want = r.lane + Math.sin(t * 0.9 + r.wob) * 1.2;
  for (const o of obstacles) {
    if (o.kind === "sweeper") continue;
    const bz = o.arm.body.position.z, bx = o.arm.body.position.x;
    const ahead = p.z - bz;
    if (ahead > 0 && ahead < 4.5) {
      const half = o.kind === "walls" ? 2.4 : 1.2;
      if (Math.abs(p.x - bx) < half + 0.6) want = bx > 0 ? bx - half - 1.0 : bx + half + 1.0;
    }
  }
  want = Math.max(-4, Math.min(4, want));
  // sweeper coming at you: try to jump it (not always in time - that's the fun)
  for (const o of obstacles) {
    if (o.kind !== "sweeper" || r.air) continue;
    const dz = p.z - o.mid;
    if (Math.abs(dz) > 4.6) continue;
    const ax = Math.cos(o.a), az = -Math.sin(o.a);                 // arm direction
    const dist = Math.abs(p.x * az - dz * ax);                     // distance from the arm's line
    const along = p.x * ax + dz * az;
    if (dist < 1.1 && Math.abs(along) < 4.8 && !r.triedJump) { r.triedJump = t; if (rng() < 0.7) { v.y = 7.5; ev("jump", 0.3); } }
  }
  if (r.triedJump && t - r.triedJump > 0.8) r.triedJump = 0;
  // stuck (not moving forward for 2.5 s): hop
  r.stuck = (r.stuck || 0) + (v.z > -1 ? DT : -r.stuck);
  if (r.stuck > 2.5 && !r.air) { v.y = 7; r.stuck = 0; }
  const tx = (want - p.x) * 2.2;
  const boost = 1 + 0.05 * Math.sin(t * 0.7 + r.wob);
  v.x += (tx - v.x) * 0.25;
  v.z += (-r.speed * boost - v.z) * 0.18;
  // jump gaps: look 1.4 m ahead for missing floor
  if (!r.air) {
    const ray = new CANNON.Ray(new CANNON.Vec3(p.x, 0.5, p.z - 1.4), new CANNON.Vec3(p.x, -3, p.z - 1.4));
    const res = new CANNON.RaycastResult();
    ray.intersectWorld(world, { result: res, skipBackfaces: true, collisionFilterMask: -1 });
    if (!res.hasHit && rng() < 0.92) { v.y = 8.5; ev("jump", 0.35); }
  }
}

export function frame(i) {
  t = i * DT;
  const SIM = window.SIM;
  if (Math.abs(t - (goT - 1.5)) < DT / 2) ev("vo_3.ogg", 1); if (Math.abs(t - (goT - 1.0)) < DT / 2) ev("vo_2.ogg", 1);
  if (Math.abs(t - (goT - 0.5)) < DT / 2) ev("vo_1.ogg", 1); if (Math.abs(t - goT) < DT / 2) ev("vo_go.ogg", 1);
  for (let s = 0; s < SUB; s++) { stepObstacles(DT / SUB); runners.forEach(control); world.step(DT / SUB); }
  for (const r of runners) {
    const p = r.body.position;
    if (p.y < -6 && r.fin === null) {       // fell off: respawn at the last checkpoint behind you
      const cp = checkpoints.filter((c) => c > p.z).sort((a, b) => a - b)[0] ?? 2;
      r.body.position.set(r.lane, 1.5, cp); r.body.velocity.set(0, 0, -2); r.stun = 0.4; ev("down", 0.4);
    }
    if (r.fin === null && p.z < finishZ && Math.abs(p.x) < 4.6 && p.y > -0.6) {  // only counts on the track
      r.fin = t; const place = runners.filter((x) => x.fin !== null).length;
      if (place === 1) { winner = r; winT = t; ev("win", 0.9); } else ev("chip", 0.5);
    }
    r.obj.position.set(p.x, p.y - 0.42, p.z);
    const v = r.body.velocity;
    if (Math.hypot(v.x, v.z) > 0.6 && r.fin === null) r.obj.rotation.y = Math.atan2(-v.x, -v.z) + Math.PI;
    if (r.fin !== null) { r.obj.rotation.y += (0 - r.obj.rotation.y) * 0.1; play(r, "emote-yes"); }
    else if (r.stun > 0 || p.y < -0.5) play(r, "fall", 0.08);
    else if (r.air) play(r, "jump", 0.1);
    else if (t >= goT) play(r, "sprint");
    r.mixer.update(DT);
  }
  // camera: behind the leading pack, slightly to the side, smooth
  const order = ranking();
  const lead = order.slice(0, 3);
  const cz = lead.reduce((a, r) => a + r.body.position.z, 0) / lead.length;
  const cx = lead.reduce((a, r) => a + r.body.position.x, 0) / lead.length;
  const tgtPos = winner && t - winT > 0.5 ? new THREE.Vector3(winner.body.position.x + 1.6, 2.8, winner.body.position.z + 4.5)
    : new THREE.Vector3(cx * 0.4 + 2.0, 4.6, Math.max(cz, finishZ - 6) + 7.0);
  const tgtLook = winner && t - winT > 0.5 ? new THREE.Vector3(winner.body.position.x, 1.2, winner.body.position.z)
    : new THREE.Vector3(cx * 0.5, 0.9, Math.max(cz, finishZ - 6) - 4);
  if (i === 0) { camPos.copy(tgtPos); camLook.copy(tgtLook); }
  camPos.lerp(tgtPos, 0.08); camLook.lerp(tgtLook, 0.1);
  camera.position.copy(camPos); camera.lookAt(camLook);
  const sun = scene.userData.sun; sun.position.set(camLook.x + 8, 16, camLook.z + 6); sun.target.position.copy(camLook);
  if (SIM) { done = winner !== null && t - winT > 4.2; return { jpg: "", done }; }
  renderer.render(scene, camera);
  drawHud(order);
  // best moment (photo finish) for the thumbnail
  if (!winner && t > goT + 2) {
    const a = order[0].body.position.z, b = order[1].body.position.z;
    const prog = Math.min(1, a / finishZ);
    const s = prog * prog * prog / (Math.abs(a - b) + 0.6);
    if (s > best.s && i % 3 === 0) {
      const lp = new THREE.Vector3(order[0].body.position.x, order[0].body.position.y + 0.8, order[0].body.position.z).project(camera);
      best = { s, jpg: glc.toDataURL("image/jpeg", 0.92), label: "PHOTO FINISH?", focus: [(lp.x + 1) / 2 * W, (1 - lp.y) / 2 * H] };
    }
  }
  done = winner !== null && t - winT > 4.2;
  return { jpg: hud.toDataURL("image/jpeg", 0.9), done };
}

function ranking() {
  return [...runners].sort((a, b) => (a.fin ?? 1e9) - (b.fin ?? 1e9) || a.body.position.z - b.body.position.z);
}

function txt(s, x, y, size, fill = "#fff", align = "center", stroke = "#1d1530", sw = null) {
  hctx.font = `${size}px Lucky`; hctx.textAlign = align; hctx.textBaseline = "middle";
  hctx.lineJoin = "round"; hctx.lineWidth = sw ?? size * 0.16; hctx.strokeStyle = stroke; hctx.strokeText(s, x, y);
  hctx.fillStyle = fill; hctx.fillText(s, x, y);
}

function pillbox(x, y, w, h, c) { hctx.fillStyle = c; hctx.beginPath(); hctx.roundRect(x, y, w, h, h / 2); hctx.fill(); }

function drawHud(order) {
  hctx.drawImage(glc, 0, 0);
  pillbox(W / 2 - 150, 70, 300, 76, "rgba(40,30,90,0.85)");
  txt("OBSTACLE RUN", W / 2, 110, 40);
  // live ranking
  pillbox(24, 180, 330, 5 * 64 + 30, "rgba(15,10,40,0.6)");
  order.slice(0, 5).forEach((r, k) => {
    hctx.fillStyle = r.color; hctx.beginPath(); hctx.arc(92, 225 + k * 64, 14, 0, 7); hctx.fill();
    txt(`${k + 1}`, 52, 226 + k * 64, 40, k === 0 ? "#ffd23c" : "#fff", "center", "#1d1530", 6);
    txt(r.name, 120, 226 + k * 64, 36, r.fin !== null ? "#9dffb0" : "#fff", "left", "#1d1530", 6);
  });
  // names over heads
  for (const r of runners) {
    const p = new THREE.Vector3(r.body.position.x, r.body.position.y + 1.6, r.body.position.z).project(camera);
    if (p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1) {
      const sx = (p.x + 1) / 2 * W, sy = (1 - p.y) / 2 * H;
      txt(r.name, sx, sy, 30, r.color, "center", "#1d1530", 6);
    }
  }
  if (t < 2.0) {
    const k = Math.min(1, t / 0.3);
    txt("PICK YOUR RUNNER!", W / 2, H * 0.3, 92 * (0.6 + 0.4 * k), "#ffe45a");
  }
  if (t >= goT - 1.5 && t < goT + 0.6) {
    const n = t < goT ? Math.ceil((goT - t) / 0.5) : 0;
    txt(n ? String(n) : "GO!", W / 2, H * 0.45, 230, n ? "#ffe45a" : "#7bff8f");
  }
  if (winner) {
    const k = Math.min(1, (t - winT) / 0.4);
    txt("WINNER!", W / 2, H * 0.22, 150 * (0.5 + 0.5 * k), "#ffd23c");
    txt(winner.name.toUpperCase(), W / 2, H * 0.31, 110 * (0.5 + 0.5 * k), winner.color);
    if (t - winT > 2.2) txt("Did you pick right? Comment!", W / 2, H * 0.86, 58, "#fff");
  }
}

export function info() {
  return { wpos: winner ? [winner.body.position.x, winner.body.position.y, winner.body.position.z, finishZ] : null, events, winner: winner ? winner.name : null, seconds: t, best: best.jpg, label: best.label, focus: best.focus, game: "Obstacle Run" };
}
