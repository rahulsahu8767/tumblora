// Shared pieces for the newer 3D games (sumo, paint, plinko, marble, tilefall): stage + lights + physics world,
// animated Kenney characters (CC0), HUD text, 3-2-1-GO, name tags, winner card and the thumbnail moment.
// The older games (obstacle, crash) keep their own code on purpose.
import * as THREE from "three";
import * as CANNON from "cannon-es";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";

export const W = 1080, H = 1920, DT = 1 / 30;
export const MODELS = ["female-a", "male-b", "robot", "knight", "female-d", "alien", "male-e", "zombie", "female-f", "soldier",
  "male-a", "worker", "female-c", "raider", "male-g", "female-e"];
export const NAMES = { "female-a": "Mia", "male-b": "Leo", robot: "Bolt", knight: "Sir Max", "female-d": "Zara", alien: "Zip",
  "male-e": "Kai", zombie: "Zed", "female-f": "Ruby", soldier: "Ace", "male-a": "Sam", worker: "Benny", "female-c": "Luna",
  raider: "Rex", "male-g": "Jay", "female-e": "Ivy" };
export const COLORS = ["#ff5a6e", "#4db5ff", "#ffd23c", "#7be07b", "#c58bff", "#ff9a3c", "#5ef0e0", "#ff7bd0"];

export function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let x = Math.imul(a ^ a >>> 15, 1 | a);
  x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }

export function canvasTex(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export function gradient(stops) {
  return canvasTex(4, 256, (x) => { const g = x.createLinearGradient(0, 0, 0, 256);
    stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c)); x.fillStyle = g; x.fillRect(0, 0, 4, 256); });
}
export function mat(c, rough = 0.6, metal = 0.05) { return new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal }); }

export function stage({ seed, fov = 52, sky = ["#5aa9ff", "#bfe3ff", "#fff4e0"], fog = [0xcfe8ff, 40, 120], gravity = -22, shadow = 16 }) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(0.6); renderer.setSize(W, H); renderer.shadowMap.enabled = true;   // 3D at 810x1440 (GitHub minutes), HUD stays 1080p renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const hud = document.createElement("canvas"); hud.width = W; hud.height = H;
  const scene = new THREE.Scene(); scene.background = gradient(sky);
  if (fog) scene.fog = new THREE.Fog(fog[0], fog[1], fog[2]);
  const camera = new THREE.PerspectiveCamera(fov, W / H, 0.1, 500);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9ab0d0, 1.25));
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.4);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0005;
  Object.assign(sun.shadow.camera, { left: -shadow, right: shadow, top: shadow, bottom: -shadow, near: 1, far: 90 });
  sun.position.set(8, 22, 12); scene.add(sun, sun.target);
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, gravity, 0) });
  world.defaultContactMaterial.friction = 0.05; world.defaultContactMaterial.restitution = 0.1;
  const S = { rng: mulberry(seed), renderer, scene, camera, world, hud, hctx: hud.getContext("2d"), glc: renderer.domElement,
    sun, events: [], t: 0, best: { s: -1, jpg: null, label: "", focus: null }, camPos: new THREE.Vector3(), camLook: new THREE.Vector3() };
  S.ev = (s, g = 0.6) => S.events.push({ t: S.t, s, g });
  return S;
}

export async function font() {
  const f = new FontFace("Lucky", "url(/assets/LuckiestGuy-Regular.ttf)"); document.fonts.add(await f.load());
}

const loader = new GLTFLoader(), cache = {};
export async function characters(S, n, scale = 1.15) {
  const picks = [...MODELS].sort(() => S.rng() - 0.5).slice(0, n), out = [];
  for (let i = 0; i < n; i++) {
    const key = picks[i];
    const g = cache[key] || (cache[key] = await loader.loadAsync(`/assets/chars/character-${key}.glb`));
    const obj = SkeletonUtils.clone(g.scene);
    obj.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    obj.scale.setScalar(scale); S.scene.add(obj);
    const mixer = new THREE.AnimationMixer(obj), acts = {};
    for (const nm of ["idle", "walk", "sprint", "jump", "fall", "die", "emote-yes", "emote-no", "attack-melee-right", "crouch"]) {
      const c = THREE.AnimationClip.findByName(g.animations, nm); if (c) acts[nm] = mixer.clipAction(c);
    }
    const c = { i, key, name: NAMES[key], color: COLORS[i % COLORS.length], obj, mixer, acts, cur: null, out: false };
    c.play = (nm, fade = 0.15) => { if (c.cur === nm || !acts[nm]) return; const a = acts[nm]; a.reset().play();
      if (nm === "die") { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; }
      if (c.cur && acts[c.cur]) acts[c.cur].crossFadeTo(a, fade, false); c.cur = nm; };
    c.play("idle"); out.push(c);
  }
  return out;
}

// a character body: a sphere that never tips over; the model follows it
export function body(S, x, y, z, r = 0.42, mass = 1) {
  const b = new CANNON.Body({ mass, shape: new CANNON.Sphere(r), position: new CANNON.Vec3(x, y, z), fixedRotation: true, linearDamping: 0.05 });
  S.world.addBody(b); return b;
}
// put the model on its body, facing where it moves; animation by speed
export function follow(c, b, r = 0.42, dt = DT) {
  c.obj.position.set(b.position.x, b.position.y - r, b.position.z);
  const v = b.velocity, sp = Math.hypot(v.x, v.z);
  if (sp > 0.5) { const want = Math.atan2(v.x, v.z); let d = want - c.obj.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d)); c.obj.rotation.y += d * 0.3; }
  c.mixer.update(dt);
  return sp;
}

export function staticBox(S, x, y, z, w, h, d, color, opts = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), opts.material || mat(color));
  mesh.castShadow = !!opts.cast; mesh.receiveShadow = true; mesh.position.set(x, y, z);
  if (opts.rotZ) mesh.rotation.z = opts.rotZ;
  if (!opts.invisible) S.scene.add(mesh);
  const b = new CANNON.Body({ mass: 0, type: opts.kinematic ? CANNON.Body.KINEMATIC : CANNON.Body.STATIC,
    shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)), position: new CANNON.Vec3(x, y, z) });
  if (opts.rotZ) b.quaternion.setFromEuler(0, 0, opts.rotZ);
  if (opts.material2) b.material = opts.material2;
  S.world.addBody(b);
  return { mesh, body: b };
}

// ------------------------------------------------------------------ HUD
export function txt(S, s, x, y, size, fill = "#fff", align = "center", stroke = "#1d1530", sw = null) {
  const h = S.hctx; h.font = `${size}px Lucky`; h.textAlign = align; h.textBaseline = "middle"; h.lineJoin = "round";
  h.lineWidth = sw ?? size * 0.16; h.strokeStyle = stroke; h.strokeText(s, x, y); h.fillStyle = fill; h.fillText(s, x, y);
}
export function pill(S, x, y, w, h, c) { const g = S.hctx; g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, Math.min(h / 2, 40)); g.fill(); }
export function title(S, s) { const w = Math.max(300, s.length * 26 + 80); pill(S, W / 2 - w / 2, 70, w, 76, "rgba(40,30,90,0.85)"); txt(S, s, W / 2, 110, 40); }
export function hook(S, s, until = 2.0) { if (S.t < until) { const k = Math.min(1, S.t / 0.3); txt(S, s, W / 2, H * 0.3, 92 * (0.6 + 0.4 * k), "#ffe45a"); } }
export function countdownSounds(S, goT) {
  for (const [k, f] of [[1.5, "vo_3.ogg"], [1.0, "vo_2.ogg"], [0.5, "vo_1.ogg"], [0, "vo_go.ogg"]])
    if (Math.abs(S.t - (goT - k)) < DT / 2) S.ev(f, 1);
}
export function countdown(S, goT) {
  if (S.t >= goT - 1.5 && S.t < goT + 0.6) { const n = S.t < goT ? Math.ceil((goT - S.t) / 0.5) : 0;
    txt(S, n ? String(n) : "GO!", W / 2, H * 0.45, 230, n ? "#ffe45a" : "#7bff8f"); }
}
export function winnerCard(S, name, color, winT, cta = "Did you pick right? Comment!") {
  const k = Math.min(1, (S.t - winT) / 0.4);
  txt(S, "WINNER!", W / 2, H * 0.22, 150 * (0.5 + 0.5 * k), "#ffd23c");
  txt(S, name.toUpperCase(), W / 2, H * 0.31, 110 * (0.5 + 0.5 * k), color);
  if (S.t - winT > 2.2) txt(S, cta, W / 2, H * 0.86, 58, "#fff");
}
export function screen(S, v3) {
  const p = v3.clone().project(S.camera);
  return { x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H, on: p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1 };
}
export function nameTags(S, list, lift = 1.7, size = 30) {
  for (const c of list) {
    if (c.out) continue;
    const p = screen(S, new THREE.Vector3(c.obj.position.x, c.obj.position.y + lift, c.obj.position.z));
    if (p.on) txt(S, c.name, p.x, p.y, size, c.color, "center", "#1d1530", 6);
  }
}
// keep the best moment for the thumbnail (score s), focused on a world point
export function moment(S, s, label, at) {
  if (window.SIM || s <= S.best.s) return;
  const p = screen(S, at);
  S.best = { s, jpg: S.glc.toDataURL("image/jpeg", 0.92), label, focus: [p.x, p.y] };
}
export function camera(S, pos, look, k = 0.08, first = false) {
  if (first) { S.camPos.copy(pos); S.camLook.copy(look); }
  S.camPos.lerp(pos, k); S.camLook.lerp(look, k * 1.2);
  S.camera.position.copy(S.camPos); S.camera.lookAt(S.camLook);
  S.sun.position.set(S.camLook.x + 8, S.camLook.y + 20, S.camLook.z + 10); S.sun.target.position.copy(S.camLook);
}
export function render(S, drawHud) {
  S.renderer.render(S.scene, S.camera);
  S.hctx.drawImage(S.glc, 0, 0, W, H);
  drawHud();
  return S.hud.toDataURL("image/jpeg", 0.82);
}
export function info(S, extra) {
  return { events: S.events, seconds: S.t, best: S.best.jpg, label: S.best.label, focus: S.best.focus, ...extra };
}

// ------------------------------------------------------------------ any animated model (Quaternius / Kenney, CC0)
// scaled to a height, feet on the ground, animations found by name: idle run walk jump attack kick death hit win roll
const ANIMS = { idle: [/^idle$/i, /^idle_neutral$/i, /^idle_2$/i, /idle/i], run: [/^run$/i, /^running$/i, /^gallop$/i, /^run/i],
  walk: [/^walk$/i, /^walking$/i, /walk/i], jump: [/^jump$/i, /^gallop_jump$/i, /^jump_start$/i, /jump/i],
  attack: [/^attack$/i, /^punch_right$/i, /^punch$/i, /^attack_headbutt$/i, /^headbutt$/i, /^bite_front$/i, /^swordslash$/i, /attack|punch/i],
  kick: [/^kick_right$/i, /^attack_kick$/i, /kick/i], death: [/^death$/i, /death/i], hit: [/^hitrecieve$/i, /^hitreact$/i, /^recievehit$/i, /hit/i],
  win: [/^yes$/i, /^dance$/i, /^clapping$/i, /^wave$/i], roll: [/^roll$/i, /roll/i], crawl: [/^crawl$/i] };
export async function actor(S, path, { height = 1.8, name = "", color = "#ffffff", yaw = 0 } = {}) {
  const g = cache[path] || (cache[path] = await loader.loadAsync(path));
  const model = SkeletonUtils.clone(g.scene);
  model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model), s = height / Math.max(0.01, box.max.y - box.min.y);
  model.scale.multiplyScalar(s); model.position.y = -box.min.y * s; model.rotation.y = yaw;
  const obj = new THREE.Group(); obj.add(model); S.scene.add(obj);
  const mixer = new THREE.AnimationMixer(model), acts = {};
  const clips = g.animations.map((c) => [c.name.replace(/^.*\|/, "").replace(/^[A-Za-z]+_(?=(Attack|Death|Idle|Jump|Run|Walk|Punch|Clapping|SwordSlash|Sitting|RunningJump)$)/, ""), c]);
  for (const [k, res] of Object.entries(ANIMS)) for (const re of res) { const f = clips.find(([n]) => re.test(n)); if (f) { acts[k] = mixer.clipAction(f[1]); break; } }
  const a = { name, color, obj, model, mixer, acts, cur: null, out: false, height, lock: 0 };
  // tint: own material copies, a little of the player colour mixed in (dark models read better and are easy to tell apart)
  a.tint = (k = 0.35, glow = 0.12) => model.traverse((o) => { if (o.isMesh && o.material) { o.material = o.material.clone();
    if (o.material.color) o.material.color.lerp(new THREE.Color(color), k); if (o.material.emissive) { o.material.emissive.set(color); o.material.emissiveIntensity = glow; } } });
  // play an animation; once=true plays it a single time and holds it for its length (attack, hit, jump)
  a.play = (nm, fade = 0.15, once = false) => {
    if (!acts[nm] || (a.cur === nm && !once)) return 0;
    const act = acts[nm]; act.reset(); act.setLoop(once || nm === "death" ? THREE.LoopOnce : THREE.LoopRepeat);
    act.clampWhenFinished = nm === "death"; act.play();
    if (a.cur && acts[a.cur] && a.cur !== nm) acts[a.cur].crossFadeTo(act, fade, false);
    a.cur = nm; return act.getClip().duration;
  };
  a.has = (nm) => !!acts[nm];
  a.play("idle");
  return a;
}
// face the way you move and pick the animation by speed (skips while a one-shot animation is playing)
export function drive(a, b, dt = DT, { runAt = 2.2, walkAt = 0.4, scale = 1 } = {}) {
  const v = b.velocity, sp = Math.hypot(v.x, v.z);
  if (sp > 0.4) { const want = Math.atan2(v.x, v.z); let d = want - a.obj.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); a.obj.rotation.y += d * 0.25; }
  a.lock -= dt;
  if (a.lock <= 0 && !a.out) a.play(sp > runAt ? "run" : sp > walkAt ? (a.has("walk") ? "walk" : "run") : "idle");
  if (a.acts.run) a.acts.run.timeScale = Math.max(0.6, Math.min(1.8, sp / runAt * 0.8 * scale));
  a.mixer.update(dt);
  return sp;
}
export function oneShot(a, nm, fade = 0.1) { const d = a.play(nm, fade, true); if (d) a.lock = d * 0.9; return d; }

// ------------------------------------------------------------------ particles (sparks, dust, fire, magic)
export function particles(S, max = 600, size = 0.25, color = 0xffc040, additive = true) {
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(max * 3).fill(-999), 3));
  const dot = canvasTex(64, 64, (x) => { const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.45, "rgba(255,255,255,0.8)"); gr.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); });
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ color, size, map: dot, alphaTest: 0.01, transparent: true, depthWrite: false, opacity: 0.95,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
  pts.frustumCulled = false; S.scene.add(pts);
  const items = [];
  return {
    pts,
    emit(p, n, speed = 5, up = 4, life = 0.8, spread = 0.3) {
      for (let i = 0; i < n && items.length < max; i++) items.push({ x: p.x + (S.rng() - 0.5) * spread, y: p.y + (S.rng() - 0.5) * spread, z: p.z + (S.rng() - 0.5) * spread,
        vx: (S.rng() - 0.5) * speed, vy: S.rng() * up, vz: (S.rng() - 0.5) * speed, life: life * (0.6 + S.rng() * 0.6) });
    },
    step(dt, grav = -9) {
      const arr = g.attributes.position.array; let k = 0;
      for (let i = items.length - 1; i >= 0; i--) { const q = items[i]; q.life -= dt; if (q.life <= 0) { items.splice(i, 1); continue; }
        q.vy += grav * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; }
      for (const q of items) { arr[k++] = q.x; arr[k++] = q.y; arr[k++] = q.z; }
      for (; k < arr.length; k++) arr[k] = -999;
      g.attributes.position.needsUpdate = true;
    },
  };
}
export function hpBar(S, x, y, w, frac, color) {
  const h = S.hctx; h.fillStyle = "rgba(0,0,0,0.55)"; h.fillRect(x - w / 2 - 3, y - 3, w + 6, 16);
  h.fillStyle = frac > 0.5 ? color : frac > 0.25 ? "#ffcf3c" : "#ff4d5e"; h.fillRect(x - w / 2, y, w * Math.max(0, frac), 10);
}
