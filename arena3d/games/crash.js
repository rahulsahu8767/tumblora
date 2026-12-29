// CRASH LAB (3D): real-life style crash experiments with many vehicles (cars, trucks, ambulance, fire truck, go-kart,
// race cars, bullet train, locomotive). Modes: speeds (one vehicle, 50 -> 800 km/h), vehicles (which one survives),
// launch (instant 1000 km/h), crush (a cargo container drops on it). Bodies really crumple (vertex deformation from
// the impact), wheels and parts fly off with rigid-body physics, glass, sparks, smoke, slow-motion impact, the
// cartoon driver is thrown out, and a survival meter judges each crash (no gore). Sound events go to Python.
import * as THREE from "three";
import * as CANNON from "cannon-es";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";

const W = 1080, H = 1920, DT = 1 / 30;
const NAMES = { sedan: "Sedan", "sedan-sports": "Sports Car", suv: "SUV", "suv-luxury": "Luxury SUV", taxi: "Taxi",
  police: "Police Car", ambulance: "Ambulance", firetruck: "Fire Truck", "garbage-truck": "Garbage Truck",
  delivery: "Delivery Truck", van: "Van", truck: "Truck", race: "Race Car", "race-future": "Hyper Car",
  "hatchback-sports": "Hatchback", "kart-oobi": "Go-Kart", tractor: "Tractor", "train-electric-bullet-a": "Bullet Train",
  "train-locomotive-a": "Locomotive", "train-electric-subway-a": "Subway Train", "train-diesel-a": "Diesel Train" };
const LEN = { "kart-oobi": 2.0, truck: 7.5, "garbage-truck": 7.5, firetruck: 8.0, delivery: 6.5, tractor: 4.0, van: 5.0,
  "train-electric-bullet-a": 22, "train-locomotive-a": 16, "train-electric-subway-a": 18, "train-diesel-a": 17 };
const STRENGTH = { "kart-oobi": 0.55, race: 0.8, "race-future": 0.85, "sedan-sports": 0.85, truck: 1.6, "garbage-truck": 1.7,
  firetruck: 1.7, delivery: 1.4, tractor: 1.5, "train-electric-bullet-a": 2.6, "train-locomotive-a": 3.0,
  "train-electric-subway-a": 2.4, "train-diesel-a": 2.8 };
const DRIVERS = ["male-b", "female-a", "male-e", "female-d", "worker", "male-a", "female-c", "soldier"];

let renderer, scene, camera, world, rng, hud, hctx, glc, loader, mode;
let rounds = [], R = 0, cur = null, events = [], vt = 0, best = { s: -1 }, done = false, ending = null;
let debris = [], sparks = null, smoke = [], glassMat, smokeTex;
const cache = {};
const ev = (s, g = 0.7) => events.push({ t: vt, s, g });
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let x = Math.imul(a ^ a >>> 15, 1 | a);
  x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
const pick = (a) => a[Math.floor(rng() * a.length)];

async function glb(path) { if (!cache[path]) cache[path] = await loader.loadAsync(path); return cache[path]; }

// ------------------------------------------------------------------ vehicles: bake into a +x-forward root
async function vehicle(key) {
  const train = key.startsWith("train");
  const g = await glb(`/assets/${train ? "trains" : "cars"}/${key}.glb`);
  const model = g.scene.clone(true);
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  // which way is the front? (front wheels vs back wheels, else the long axis)
  const fw = [], bw = [];
  model.traverse((o) => { const n = (o.name || "").toLowerCase();
    if (n.includes("wheel") && n.includes("front")) fw.push(new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()));
    if (n.includes("wheel") && n.includes("back")) bw.push(new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3())); });
  let dir = size.z >= size.x ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(1, 0, 0);
  if (fw.length && bw.length) {
    const a = fw.reduce((s, v) => s.add(v), new THREE.Vector3()).divideScalar(fw.length);
    const b = bw.reduce((s, v) => s.add(v), new THREE.Vector3()).divideScalar(bw.length);
    dir = a.sub(b); dir.y = 0; dir.normalize();
  }
  const ang = Math.atan2(-dir.z, dir.x);                  // rotate dir onto +x
  const len = LEN[key] || 4.6;
  const s = len / Math.max(size.x, size.z);
  const M = new THREE.Matrix4().makeScale(s, s, s)
    .multiply(new THREE.Matrix4().makeRotationY(ang))
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));
  const root = new THREE.Group(), body = [], wheels = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(M, o.matrixWorld));
    const isWheel = /wheel/i.test(o.name) || /wheel/i.test(o.parent?.name || "");
    const mesh = new THREE.Mesh(geo, o.material);
    mesh.castShadow = true; mesh.receiveShadow = true;
    if (isWheel) {
      geo.computeBoundingBox(); const c = geo.boundingBox.getCenter(new THREE.Vector3());
      geo.translate(-c.x, -c.y, -c.z); mesh.position.copy(c); wheels.push(mesh);
    } else {
      mesh.userData.orig = geo.attributes.position.array.slice(); body.push(mesh);
    }
    root.add(mesh);
  });
  const bb = new THREE.Box3().setFromObject(root), bs = bb.getSize(new THREE.Vector3());
  return { key, name: NAMES[key] || key, root, body, wheels, front: bb.max.x, back: bb.min.x, height: bs.y, width: bs.z,
    len: bs.x, scale: s, strength: STRENGTH[key] || 1 };
}

// crumple: front (wall) or top (crush). depth in metres, smooth and a bit random like real sheet metal
function roof(v, k) {  // second pass after the front crumple: squash the top and twist, for very hard hits
  for (const m of v.body) {
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), x = p.getX(i), z = p.getZ(i);
      const t = Math.max(0, (x - v.back) / v.len);
      p.setY(i, y * (1 - k * 0.55 * t));
      p.setZ(i, z + Math.sin(t * 3.1) * k * 0.35 * (y / v.height));
    }
    p.needsUpdate = true; m.geometry.computeVertexNormals();
  }
}

function deform(v, depth, kind) {
  for (const m of v.body) {
    const p = m.geometry.attributes.position, o = m.userData.orig;
    for (let i = 0; i < p.count; i++) {
      let x = o[i * 3], y = o[i * 3 + 1], z = o[i * 3 + 2];
      const n = Math.sin(i * 12.9898 + x * 3.1) * 0.5 + Math.sin(i * 78.233 + z * 2.3) * 0.5;
      if (kind === "front") {
        const lim = v.front - depth;
        if (x > lim) { const k = (x - lim) / (depth + 1e-6); x = lim - k * depth * 0.08; y += n * depth * 0.10 * k; z += n * depth * 0.07 * k; }
        else if (x > lim - depth * 0.6) { const k = 1 - (lim - x) / (depth * 0.6); y += n * depth * 0.05 * k; }
      } else if (kind === "side") {                         // hit on the left side (local -z), deepest in the middle
        const xc = (v.front + v.back) / 2, f = Math.max(0, 1 - Math.pow((x - xc) / (v.len * 0.55), 2));
        const d = depth * f, lim = -v.width / 2 + d;
        if (z < lim) { const k = (lim - z) / (d + 1e-6); z = lim + k * d * 0.06; y += n * d * 0.12 * k; x += n * d * 0.05 * k; }
        y -= d * 0.12 * (y / v.height);
      } else {
        const lim = v.height - depth;
        if (y > lim) { const k = (y - lim) / (depth + 1e-6); y = Math.max(0.05, lim - k * depth * 0.05); x += n * depth * 0.06 * k; z += Math.sign(z) * depth * 0.10 * k; }
      }
      p.setXYZ(i, x, y, z);
    }
    p.needsUpdate = true; m.geometry.computeVertexNormals();
  }
}

// ------------------------------------------------------------------ world
function sky() {
  const c = document.createElement("canvas"); c.width = 4; c.height = 256;
  const x = c.getContext("2d"), g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#4f8fe0"); g.addColorStop(0.65, "#b9d8ff"); g.addColorStop(1, "#f2e6d8");
  x.fillStyle = g; x.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function canvasTex(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
let wallMesh, wallBody, wallFace = 0;
function buildWorld() {
  scene.background = sky();
  scene.fog = new THREE.Fog(0xd8e6f5, 60, 220);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a80, 1.15));
  const sun = new THREE.DirectionalLight(0xfff1dd, 2.6);
  sun.position.set(-20, 30, 22); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 120 });
  scene.add(sun);
  const groundTex = canvasTex(512, 512, (x, w, h) => { x.fillStyle = "#9a9d9f"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) { x.fillStyle = `rgba(${rng() < 0.5 ? 255 : 0},${rng() < 0.5 ? 255 : 0},${rng() < 0.5 ? 255 : 0},0.04)`; x.fillRect(rng() * w, rng() * h, 3, 3); }
    x.strokeStyle = "rgba(255,255,255,0.18)"; x.lineWidth = 3; for (let i = 0; i <= w; i += 128) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(w, i); x.stroke(); } });
  groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping; groundTex.repeat.set(40, 40);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const lane = new THREE.Mesh(new THREE.PlaneGeometry(260, 7), new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.9 }));
  lane.rotation.x = -Math.PI / 2; lane.position.set(-120, 0.01, 0); lane.receiveShadow = true; if (mode !== "train") scene.add(lane);
  for (const z of [-3.6, 3.6]) {
    const st = new THREE.Mesh(new THREE.PlaneGeometry(260, 0.35), new THREE.MeshStandardMaterial({ color: 0xffd23c }));
    st.rotation.x = -Math.PI / 2; st.position.set(-120, 0.02, z); if (mode !== "train") scene.add(st);
  }
  // the crash wall: concrete with yellow/black stripes and a "CRASH TEST" sign
  const wallTex = canvasTex(1024, 512, (x, w, h) => { x.fillStyle = "#c9c6bf"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 4000; i++) { x.fillStyle = `rgba(0,0,0,${0.02 + rng() * 0.04})`; x.fillRect(rng() * w, rng() * h, 2, 2); }
    for (let i = -8; i < 40; i++) { x.fillStyle = i % 2 ? "#ffcc00" : "#1b1b1b"; x.beginPath(); x.moveTo(i * 40, h - 70); x.lineTo(i * 40 + 40, h - 70); x.lineTo(i * 40 + 70, h); x.lineTo(i * 40 + 30, h); x.fill(); }
    x.fillStyle = "#d22"; x.font = "bold 120px Arial"; x.textAlign = "center"; x.fillText("CRASH TEST", w / 2, 200); });
  wallMesh = new THREE.Mesh(new THREE.BoxGeometry(2, 6, 16), [mat(0xb8b5ae), mat(0xb8b5ae), mat(0xb8b5ae), mat(0xb8b5ae),
    mat(0xb8b5ae), new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9 })]);
  wallMesh.material[1] = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9 });
  wallMesh.position.set(1, 3, 0); wallMesh.castShadow = true; wallMesh.receiveShadow = true; scene.add(wallMesh);
  wallFace = 0;
  world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.8 * 1.4, 0) });
  world.defaultContactMaterial.friction = 0.5; world.defaultContactMaterial.restitution = 0.25;
  world.addBody(new CANNON.Body({ mass: 0, shape: new CANNON.Plane(), quaternion: new CANNON.Quaternion().setFromEuler(-Math.PI / 2, 0, 0) }));
  wallBody = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(1, 3, 8)), position: new CANNON.Vec3(1, 3, 0) });
  world.addBody(wallBody);
  if (mode === "train" || mode === "crush") { wallMesh.visible = false; world.removeBody(wallBody); }
  if (mode === "train") buildTrack();
  // light poles and barrels for a sense of speed
  for (let i = 0; i < 18; i++) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 7, 10), mat(0x777777));
    pole.position.set(-10 - i * 14, 3.5, 6.5); pole.castShadow = true; scene.add(pole);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.25, 0.4), mat(0x333333)); lamp.position.set(-10 - i * 14, 7, 6.0); scene.add(lamp);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.7, 12), mat(0xff6a00)); cone.position.set(-6 - i * 14, 0.35, -4.4); cone.castShadow = true; scene.add(cone);
  }
  glassMat = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.75, roughness: 0.1, metalness: 0.2 });
  smokeTex = canvasTex(64, 64, (x, w) => { const g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, "rgba(230,230,230,0.9)"); g.addColorStop(1, "rgba(230,230,230,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
  const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(600 * 3), 3));
  sparks = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xffc040, size: 0.18, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  sparks.userData.items = []; scene.add(sparks);
}
function mat(c) { return new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }); }

// ------------------------------------------------------------------ effects
function addDebris(obj, pos, vel, r = 0.25) {
  obj.position.copy(pos); obj.traverse((o) => { if (o.isMesh) o.castShadow = true; }); scene.add(obj);
  const b = new CANNON.Body({ mass: 1, shape: new CANNON.Sphere(r), position: new CANNON.Vec3(pos.x, pos.y, pos.z), linearDamping: 0.05, angularDamping: 0.1 });
  b.velocity.set(vel.x, vel.y, vel.z); b.angularVelocity.set((rng() - 0.5) * 18, (rng() - 0.5) * 18, (rng() - 0.5) * 18);
  world.addBody(b); debris.push({ obj, b });
}
async function burst(v, pos, power, sgn = -1) {
  const parts = ["debris-bumper", "debris-door", "debris-door-window", "debris-tire", "debris-plate-a", "debris-plate-b",
    "debris-plate-small-a", "debris-spoiler-a", "debris-bolt", "debris-nut", "debris-drivetrain"];
  const n = Math.min(26, Math.round(power * 6));
  for (let i = 0; i < n; i++) {
    const part = pick(parts), g = await glb(`/assets/cars/${part}.glb`);
    const o = g.scene.clone(true);
    if (!g.userData.unit) { const sz = new THREE.Box3().setFromObject(g.scene).getSize(new THREE.Vector3()); g.userData.unit = 1 / Math.max(sz.x, sz.y, sz.z, 1e-3); }
    const size = { "debris-bolt": 0.12, "debris-nut": 0.1, "debris-tire": 0.65, "debris-drivetrain": 0.9 }[part] || 0.3 + rng() * 0.5;
    o.scale.setScalar(g.userData.unit * size * (0.85 + rng() * 0.3));
    const sp = 3 + power * 9;
    addDebris(o, pos.clone().add(new THREE.Vector3(sgn * rng() * 0.6, rng() * v.height, (rng() - 0.5) * v.width)),
      new THREE.Vector3(sgn * sp * (0.2 + rng()), sp * (0.4 + rng() * 0.9), (rng() - 0.5) * sp * 1.4), 0.18);
  }
  const ng = Math.min(60, Math.round(4 + power * 14));
  for (let i = 0; i < ng; i++) {
    const shard = new THREE.Mesh(new THREE.BoxGeometry(0.12 + rng() * 0.12, 0.02, 0.1 + rng() * 0.1), glassMat);
    const sp = 2 + power * 7;
    addDebris(shard, pos.clone().add(new THREE.Vector3(sgn * rng() * 1.2, v.height * (0.5 + rng() * 0.4), (rng() - 0.5) * v.width)),
      new THREE.Vector3(sgn * sp * rng(), sp * (0.3 + rng()), (rng() - 0.5) * sp * 1.8), 0.05);
  }
  for (let i = 0; i < Math.min(300, 40 + power * 80); i++)
    sparks.userData.items.push({ p: pos.clone().add(new THREE.Vector3(0, rng() * v.height * 0.6, (rng() - 0.5) * v.width)),
      v: new THREE.Vector3(sgn * (rng() * 8 + 2), rng() * 9, (rng() - 0.5) * 14), life: 0.5 + rng() * 0.6 });
  for (let i = 0; i < Math.min(8, 2 + power * 1.5); i++) {  // light dust, the crumple must stay visible
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0.6 }));
    sp.position.copy(pos).add(new THREE.Vector3(sgn * rng() * 2, rng() * 1.5, (rng() - 0.5) * 3)); sp.scale.setScalar(1.5);
    scene.add(sp); smoke.push({ sp, age: 0, grow: 1.2 + rng() * 1.8, vy: 0.6 + rng() * 0.8 });
  }
}
function stepFx(dt) {
  world.step(1 / 120, dt, 8);
  for (const d of debris) { d.obj.position.copy(d.b.position); d.obj.quaternion.copy(d.b.quaternion); }
  const items = sparks.userData.items, arr = sparks.geometry.attributes.position.array;
  let k = 0;
  for (const s of items) { s.life -= dt; s.v.y -= 15 * dt; s.p.addScaledVector(s.v, dt); }
  sparks.userData.items = items.filter((s) => s.life > 0 && s.p.y > 0);
  for (const s of sparks.userData.items.slice(0, 600)) { arr[k++] = s.p.x; arr[k++] = s.p.y; arr[k++] = s.p.z; }
  for (; k < arr.length; k++) arr[k] = -999;
  sparks.geometry.attributes.position.needsUpdate = true;
  for (const s of smoke) { s.age += dt; s.sp.position.y += s.vy * dt; s.sp.scale.setScalar(1.5 + s.age * s.grow); s.sp.material.opacity = Math.max(0, 0.6 - s.age * 0.3); }
}
function clearRound() {
  for (const d of debris) { scene.remove(d.obj); world.removeBody(d.b); }
  for (const s of smoke) scene.remove(s.sp);
  debris = []; smoke = []; sparks.userData.items = [];
  if (cur) { scene.remove(cur.v.root); if (cur.driver) { scene.remove(cur.driver.obj); if (cur.driver.b) world.removeBody(cur.driver.b); } if (cur.box) scene.remove(cur.box);
    if (cur.pivot) scene.remove(cur.pivot); if (cur.train) scene.remove(cur.train.root); if (cur.body) world.removeBody(cur.body); }
}

// ------------------------------------------------------------------ the driver (cartoon, no gore)
async function driver(v) {
  const key = pick(DRIVERS);
  const g = await glb(`/assets/chars/character-${key}.glb`);
  const obj = SkeletonUtils.clone(g.scene); obj.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  const sc = Math.min(1.0, Math.max(0.55, v.height * 0.42)); obj.scale.setScalar(sc);
  const mixer = new THREE.AnimationMixer(obj), acts = {};
  for (const n of ["sit", "drive", "fall", "die", "idle", "emote-yes", "emote-no"]) { const c = THREE.AnimationClip.findByName(g.animations, n); if (c) acts[n] = mixer.clipAction(c); }
  const d = { obj, mixer, acts, cur: null, b: null, sc };
  playA(d, acts.drive ? "drive" : "sit");
  obj.rotation.y = Math.PI / 2;
  return d;
}
function playA(d, n) { if (d.cur === n || !d.acts[n]) return; const a = d.acts[n]; a.reset().play(); if (d.cur && d.acts[d.cur]) d.acts[d.cur].crossFadeTo(a, 0.12, false); if (n === "die") { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; } d.cur = n; }

// ------------------------------------------------------------------ rounds
function survival(speedKmh, strength) {
  const eff = speedKmh / Math.max(0.4, strength);
  return Math.max(0, Math.min(100, Math.round(100 * Math.exp(-Math.pow(Math.max(0, eff - 25) / 165, 2)))));
}

export async function setup({ seed, mode: m }) {
  rng = mulberry(seed);
  mode = m || pick(["speeds", "vehicles", "launch", "crush", "train"]);
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  glc = renderer.domElement;
  hud = document.createElement("canvas"); hud.width = W; hud.height = H; hctx = hud.getContext("2d");
  scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(50, W / H, 0.1, 500);
  loader = new GLTFLoader();
  buildWorld();
  const font = new FontFace("Lucky", "url(/assets/LuckiestGuy-Regular.ttf)"); document.fonts.add(await font.load());
  const cars = ["sedan", "sedan-sports", "suv", "taxi", "police", "hatchback-sports", "suv-luxury", "van"];
  if (mode === "speeds") { const k = pick(cars); rounds = [50, 100, 200, 400, 800].map((s) => ({ key: k, speed: s })); }
  else if (mode === "vehicles") { const sp = pick([120, 150, 180]); rounds = ["kart-oobi", pick(["race", "sedan-sports"]), pick(["suv", "ambulance", "police"]), pick(["truck", "firetruck", "garbage-truck"]), pick(["train-electric-bullet-a", "train-locomotive-a"])].map((k) => ({ key: k, speed: sp })); }
  else if (mode === "launch") { rounds = [pick(["sedan", "taxi"]), pick(["race-future", "race"]), pick(["ambulance", "van"]), pick(["firetruck", "truck"]), pick(["train-electric-bullet-a", "train-electric-subway-a", "train-diesel-a"])].map((k) => ({ key: k, speed: 1000 })); }
  else if (mode === "train") { const tk = pick(["train-locomotive-a", "train-diesel-a", "train-electric-bullet-a", "train-electric-subway-a"]);
    const cs = [pick(["kart-oobi", "hatchback-sports"]), pick(["sedan", "taxi"]), pick(["suv", "suv-luxury", "police"]), pick(["van", "ambulance"]), pick(["delivery", "garbage-truck", "truck"])];
    rounds = [40, 80, 130, 200, 300].map((s, i) => ({ key: cs[i], speed: s, train: tk })); await vehicle(tk); }
  else { rounds = [pick(["kart-oobi", "hatchback-sports"]), pick(["sedan", "taxi"]), pick(["suv", "van"]), pick(["delivery", "ambulance"]), pick(["truck", "garbage-truck"])].map((k) => ({ key: k, speed: 0, drop: 14 })); }
  for (const r of rounds) r.v = await vehicle(r.key);   // preload all
  for (const p of ["debris-bumper", "debris-door", "debris-door-window", "debris-tire", "debris-plate-a", "debris-plate-b",
    "debris-plate-small-a", "debris-spoiler-a", "debris-bolt", "debris-nut", "debris-drivetrain"]) await glb(`/assets/cars/${p}.glb`);
  for (const k of DRIVERS) await glb(`/assets/chars/character-${k}.glb`);
  events.push({ t: 0, s: "start", g: 0 });
}

const INTRO = 1.6;
async function startRound(i) {
  clearRound();
  const r = rounds[i];
  const v = await vehicle(r.key);                          // fresh, undeformed copy
  scene.add(v.root);
  const d = await driver(v);
  d.obj.position.set(v.back + v.len * (v.len > 10 ? 0.92 : 0.45), v.height * 0.18, 0);
  v.root.add(d.obj);
  const approach = r.drop ? 0 : 1.35;                       // seconds of video before impact
  const ms = r.speed / 3.6;
  cur = { r, v, driver: d, t: 0, phase: r.drop ? "drop" : "approach", ms, startX: wallFace - v.front - ms * approach * 0.55,
          approach, impactT: null, depth: 0, maxDepth: 0, result: null, box: null };
  if (r.drop) {
    v.root.position.set(-6, 0, 0);
    const label = canvasTex(512, 128, (x, w, h) => { x.fillStyle = "#b8322a"; x.fillRect(0, 0, w, h);
      for (let i = -2; i < 20; i++) { x.fillStyle = i % 2 ? "#ffcc00" : "#1b1b1b"; x.beginPath(); x.moveTo(i * 32, h); x.lineTo(i * 32 + 32, h); x.lineTo(i * 32 + 48, h - 22); x.lineTo(i * 32 + 16, h - 22); x.fill(); }
      x.fillStyle = "#ffffff"; x.font = "bold 72px Arial"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("10 TON", w / 2, h * 0.42); });
    const box = new THREE.Mesh(new THREE.BoxGeometry(Math.max(5, v.len * 1.05), 1.2, 2.4), [mat(0xb8322a), mat(0xb8322a), mat(0x9e2a23), mat(0x9e2a23),
      new THREE.MeshStandardMaterial({ map: label, roughness: 0.6 }), mat(0xb8322a)]);
    box.castShadow = true; box.position.set(-6 + (v.front + v.back) / 2, r.drop, 0); scene.add(box); cur.box = box;
  } else if (r.train) {
    const tr = await vehicle(r.train); scene.add(tr.root); cur.train = tr;
    const pivot = new THREE.Group(); pivot.position.set(0, v.height / 2, 0); pivot.rotation.y = Math.PI / 2;
    scene.remove(v.root); pivot.add(v.root); v.root.position.set(-(v.front + v.back) / 2, -v.height / 2, 0); scene.add(pivot); cur.pivot = pivot;
    cur.startX = -v.width / 2 - tr.front - Math.max(12, ms * approach * 0.55); tr.root.position.set(cur.startX, 0, 0);
  } else v.root.position.set(cur.startX, 0, 0);
  ev("tick", 0.6);
}

// TRAIN VS CAR: the car waits across the rails at a level crossing, the train hits its side and throws it
function trainFrame(c, dt) {
  const v = c.v, r = c.r, tr = c.train, contact = -v.width / 2;
  c.t += dt;
  for (const w of tr.wheels) w.rotation.z -= c.phase === "approach" ? 0.6 : 0.25;
  if (c.phase === "approach") {
    const x = c.startX + c.ms * 0.55 * c.t;
    tr.root.position.x = Math.min(x, contact - tr.front);
    if (x >= contact - tr.front) {
      c.phase = "impact"; c.impactT = c.t; c.vs = c.ms * 0.55;
      c.power = Math.min(4, r.speed / 120) * 1.3 / v.strength;
      c.maxDepth = Math.min(v.width * 0.7, (0.25 + Math.pow(r.speed / 100, 1.2) * 0.45) / v.strength);
      c.tDepth = Math.min(1.2, r.speed / 260) / tr.strength;
      c.result = survival(r.speed * 1.5, v.strength);
      ev("crash", Math.min(1, 0.5 + r.speed / 400)); ev("glassbreak", 0.6); if (r.speed > 80) ev("debris", 0.7);
      burst(v, new THREE.Vector3(contact, 0, 0), c.power, 1);
      const b = new CANNON.Body({ mass: 2, shape: new CANNON.Box(new CANNON.Vec3(v.len / 2, v.height / 2, v.width / 2)),
        position: new CANNON.Vec3(0, v.height / 2, 0), linearDamping: 0.45, angularDamping: 0.25 });
      b.quaternion.copy(c.pivot.quaternion);
      b.velocity.set(c.vs * 1.15 + 2, 1.5 + Math.min(9, c.vs * 0.22), (rng() - 0.5) * 3);
      b.angularVelocity.set((rng() - 0.5) * 2, (rng() - 0.5) * 3, (rng() < 0.5 ? -1 : 1) * Math.min(12, 1 + c.vs * 0.3));
      world.addBody(b); c.body = b;
      if (r.speed > 120) detachWheels(c, 1);
    }
  } else {
    c.vs *= Math.pow(0.3, dt);                                  // emergency brake
    tr.root.position.x += c.vs * dt;
    const k = Math.min(1, (c.t - c.impactT) / 0.2), ease = 1 - Math.pow(1 - k, 3);
    if (c.phase === "impact") { deform(v, c.maxDepth * ease, "side"); deform(tr, c.tDepth * ease, "front"); }
    const tf = tr.root.position.x + tr.front + v.width * 0.5;
    if (c.body.position.x < tf) { c.body.position.x = tf; if (c.body.velocity.x < c.vs) c.body.velocity.x = c.vs; }
    c.pivot.position.copy(c.body.position); c.pivot.quaternion.copy(c.body.quaternion);
    if (c.phase === "impact" && c.t - c.impactT > 0.45) c.phase = "after";
  }
  c.driver?.mixer.update(dt);
  return dt;
}

function buildTrack() {  // gravel bed, sleepers, rails, the road that crosses them, crossing signs with red lights
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(320, 4.2), mat(0x8a7f72));
  bed.rotation.x = -Math.PI / 2; bed.position.set(-100, 0.012, 0); bed.receiveShadow = true; scene.add(bed);
  const sl = new THREE.InstancedMesh(new THREE.BoxGeometry(0.25, 0.14, 2.6), mat(0x5a4030), 260), m4 = new THREE.Matrix4();
  for (let i = 0; i < 260; i++) { m4.makeTranslation(-250 + i * 1.2, 0.07, 0); sl.setMatrixAt(i, m4); }
  sl.receiveShadow = true; scene.add(sl);
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.7, roughness: 0.35 });
  for (const z of [-0.72, 0.72]) { const r = new THREE.Mesh(new THREE.BoxGeometry(320, 0.16, 0.1), steel); r.position.set(-100, 0.22, z); r.castShadow = true; scene.add(r); }
  const road = new THREE.Mesh(new THREE.PlaneGeometry(7, 200), mat(0x3a3d42));
  road.rotation.x = -Math.PI / 2; road.position.set(0, 0.015, 0); road.receiveShadow = true; scene.add(road);
  for (const x of [-3.6, 3.6]) { const st = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 200), new THREE.MeshStandardMaterial({ color: 0xffd23c }));
    st.rotation.x = -Math.PI / 2; st.position.set(x, 0.02, 0); scene.add(st); }
  const red = new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff0000, emissiveIntensity: 1.6 });
  for (const [x, z] of [[-4.6, 3.8], [4.6, -3.8], [-4.6, -3.8]]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.6, 8), mat(0xdddddd)); p.position.set(x, 1.8, z); p.castShadow = true; scene.add(p);
    for (const a of [0.6, -0.6]) { const b = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.28, 0.05), mat(0xffffff)); b.position.set(x, 3.25, z); b.rotation.z = a; scene.add(b);
      const e = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.06), mat(0xd22222)); e.position.set(x, 3.25, z); e.rotation.z = a; scene.add(e); }
    for (const dx of [-0.32, 0.32]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8), red); l.position.set(x + dx, 2.55, z); scene.add(l); }
  }
}

function roundFrame(dtVideo) {
  const c = cur, v = c.v, r = c.r;
  if (r.train) return trainFrame(c, dtVideo);
  c.t += dtVideo;
  let simDt = dtVideo;
  if (c.phase === "approach") {
    const x = c.startX + c.ms * 0.55 * c.t;                 // the lane is foreshortened: visual speed only
    v.root.position.x = Math.min(x, wallFace - v.front);
    for (const w of v.wheels) w.rotation.z -= 0.6;
    if (x >= wallFace - v.front) { c.phase = "impact"; c.impactT = c.t; c.power = Math.min(4, r.speed / 200) / v.strength * 1.6;
      c.maxDepth = Math.min(v.len * (v.len > 10 ? 0.35 : 0.82), (0.25 + Math.pow(r.speed / 100, 1.25) * 0.55) / v.strength);
      const surv = survival(r.speed, v.strength);
      c.result = surv; ev("crash", Math.min(1, 0.45 + r.speed / 600)); ev("glassbreak", 0.6);
      if (r.speed > 150) ev("debris", 0.7);
      burst(v, new THREE.Vector3(wallFace - 0.2, 0, 0), c.power);
      if (r.speed >= 90 && c.driver) eject(c, surv);
      if (r.speed > 150) detachWheels(c);
    }
  } else if (c.phase === "drop") {
    const fallT = c.t;
    const y = r.drop - 0.5 * 9.8 * 1.4 * fallT * fallT;
    const top = v.height - c.depth;
    if (y - 0.6 > top) c.box.position.y = y;
    else if (!c.impactT) { c.impactT = c.t; c.phase = "impact"; c.maxDepth = Math.min(v.height * 0.8, 1.6 / v.strength);
      c.result = Math.max(0, Math.min(100, Math.round(100 - (c.maxDepth / v.height) * 120)));
      ev("crash", 0.95); ev("glassbreak", 0.6); ev("debris", 0.6);
      burst(v, new THREE.Vector3(v.root.position.x + v.front, v.height * 0.6, 0), 1.2); }
  }
  if (c.phase === "impact") {
    const k = Math.min(1, (c.t - c.impactT) / 0.2);
    const ease = 1 - Math.pow(1 - k, 3);
    const depth = c.maxDepth * ease;
    if (r.drop) { deform(v, depth, "top"); c.box.position.y = v.height - depth + 0.6; }
    else { deform(v, depth, "front");
      if (r.speed >= 300) { const extra = Math.min(0.55, (r.speed - 250) / 1400) * ease; roof(v, extra); }
      v.root.position.x = wallFace - v.front + depth * 0.92;
      const pitch = Math.min(0.5, r.speed / 1600) * Math.sin(Math.min(1, (c.t - c.impactT) / 0.45) * Math.PI);
      v.root.rotation.z = pitch; }                          // the back lifts on a hard hit, then drops
    if (c.t - c.impactT > 0.45) c.phase = "after";
  }
  if (c.driver?.b) { const b = c.driver.b; c.driver.obj.position.copy(b.position); c.driver.obj.position.y -= 0.35 * c.driver.sc;
    if (b.position.y < 0.6 && b.velocity.length() < 2 && !c.driver.landed) { c.driver.landed = true; ev("punch", 0.6);
      playA(c.driver, c.result >= 40 ? "idle" : "die"); }
    if (!c.driver.landed) c.driver.obj.rotation.x += 0.25; else c.driver.obj.rotation.x *= 0.8; }
  c.driver?.mixer.update(dtVideo);
  return simDt;
}

function eject(c, surv) {
  const d = c.driver; const wp = new THREE.Vector3(); d.obj.getWorldPosition(wp);
  c.v.root.remove(d.obj); scene.add(d.obj); d.obj.position.copy(wp); d.obj.rotation.set(0, Math.PI / 2, 0);
  const sp = Math.min(22, 4 + c.r.speed / 40);
  const b = new CANNON.Body({ mass: 1, shape: new CANNON.Sphere(0.4 * d.sc), position: new CANNON.Vec3(wp.x, wp.y + 0.5, wp.z), linearDamping: 0.15 });
  b.velocity.set(sp * 0.55, 5 + sp * 0.35, (rng() - 0.5) * 3);
  world.addBody(b); d.b = b; playA(d, "fall");
}
function detachWheels(c, sgn = -1) {
  for (const w of c.v.wheels.slice(0, 2)) {
    const wp = new THREE.Vector3(); w.getWorldPosition(wp); c.v.root.remove(w);
    addDebris(w, wp, new THREE.Vector3(sgn * (3 + rng() * 6), 5 + rng() * 6, (rng() - 0.5) * 10), 0.3);
  }
}

// camera: fast side tracking on approach, close slow-motion at impact, wide after
function cameraFor(c) {
  const v = c.v, x = v.root.position.x;
  if (c.r.train) {
    if (c.phase === "approach") { camera.position.set(10, 2.8, 1.2); camera.lookAt(-12, 1.4, 0); }
    else if (c.phase === "impact") { const p = c.pivot.position; camera.position.set(p.x * 0.5 - 1.0, 3.0, 12.5 + p.x * 0.3); camera.lookAt(p.x * 0.6 + 0.8, 1.3, p.z * 0.5); }
    else { const p = c.pivot.position; camera.position.set(p.x - 4, 3.6, p.z + 14); camera.lookAt(p.x + 1.5, 1.0, p.z); }
    return;
  }
  const mid = x + (v.front + v.back) / 2;
  if (c.r.drop) { camera.position.set(mid + 3.0, 2.4 + v.height * 0.6, 9 + v.len * 0.45); camera.lookAt(mid, v.height * 0.7, 0); return; }
  const m = Math.min(1, Math.max(0, (v.len - 4.6) / 8));   // 0 = car ... 1 = train: bigger vehicles get wider shots
  if (c.phase === "approach") { camera.position.set(mid + v.len * 0.5 + 2.5 + 4 * m, 2.2 + 3 * m, 8.5 + 10 * m); camera.lookAt(mid + Math.min(4, v.len * 0.25) * m, 1.0 + 0.8 * m, 0); }
  else if (c.phase === "impact") { const k = (c.t - c.impactT); camera.position.set(wallFace - 3.8 - 6 * m - k, 1.9 + 2.5 * m, 6.5 + 8 * m + k * 1.5); camera.lookAt(wallFace - 1.6 - 1.5 * m, 1.0 + 0.5 * m, 0); }
  else { camera.position.set(wallFace - 7 - 8 * m, 4.0 + 3 * m, 11 + 10 * m); camera.lookAt(wallFace - 3 - 2 * m, 0.8, 0); }
}

// ------------------------------------------------------------------ main loop
let roundStartVideo = 0, starting = false;
export async function frame(i) {
  const vtPrev = vt; vt = i * DT;
  if (vt < INTRO) { if (!cur) { await startRound(0); roundStartVideo = vt; } }
  let slow = 1;
  if (cur) {
    if (cur.phase === "impact") slow = 0.25;                // slow motion during the impact
    const simDt = roundFrame(DT * slow);
    stepFx(DT * slow);
    const roundLen = (cur.r.drop ? 1.6 : cur.approach) + 1.0 / 0.25 * 0 + 2.4;
    if (cur.phase === "after" && cur.t - cur.impactT > 0.45 + 1.8) {
      cur.r.surv = cur.result;
      R++;
      if (R < rounds.length) { await startRound(R); roundStartVideo = vt; }
      else if (!ending) { ending = vt; ev("win", 0.8); }
    }
    cameraFor(cur);
  }
  if (!window.SIM) { renderer.render(scene, camera); drawHud(); }
  // thumbnail: the most violent impact, mid-crunch
  // (train rounds: the moment just before the hit, train filling the frame behind the car on the rails)
  if (cur && !window.SIM && (cur.phase === "impact" || (cur.r.train && cur.phase === "approach"))) {
    const size = cur.v.len >= 3.5 && cur.v.len <= 8 ? 1.25 : 1;
    const gap = cur.r.train ? -cur.v.width / 2 - (cur.train.root.position.x + cur.train.front) : 0;
    const s = cur.r.train ? (cur.phase === "approach" && gap > 6 && gap < 20 ? cur.r.speed * size * (1 - Math.abs(gap - 12) / 20) : -1)
      : (cur.r.speed || 600) * size * Math.max(0, 1 - Math.abs((cur.t - cur.impactT) - 0.05) * 6);
    if (s > best.s) best = { s, jpg: glc.toDataURL("image/jpeg", 0.92), label: cur.r.drop ? "CRUSHED?!" : `${cur.r.speed} KM/H!`, focus: [W * 0.45, H * 0.52], zoom: cur.r.train ? 1.0 : 1.35 };
  }
  done = ending !== null && vt - ending > 3.2;
  return { jpg: window.SIM ? "" : hud.toDataURL("image/jpeg", 0.9), done };
}

function txt(s, x, y, size, fill = "#fff", align = "center", stroke = "#14101f", sw = null) {
  hctx.font = `${size}px Lucky`; hctx.textAlign = align; hctx.textBaseline = "middle"; hctx.lineJoin = "round";
  hctx.lineWidth = sw ?? size * 0.16; hctx.strokeStyle = stroke; hctx.strokeText(s, x, y); hctx.fillStyle = fill; hctx.fillText(s, x, y);
}
function panel(x, y, w, h, c) { hctx.fillStyle = c; hctx.beginPath(); hctx.roundRect(x, y, w, h, 28); hctx.fill(); }
const TITLE = { speeds: "SPEED CRASH TEST", vehicles: "WHICH VEHICLE SURVIVES?", launch: "1000 KM/H CRASH TEST", crush: "CRUSH TEST", train: "TRAIN VS CAR TEST" };
function verdict(p) { return p >= 60 ? ["SURVIVED", "#6dff8a"] : p >= 25 ? ["BADLY HURT", "#ffcf3c"] : ["NO CHANCE", "#ff5a5a"]; }

function drawHud() {
  hctx.drawImage(glc, 0, 0);
  panel(W / 2 - 330, 60, 660, 92, "rgba(20,14,40,0.82)");
  txt(TITLE[mode], W / 2, 108, 50, "#ffd23c");
  if (vt < INTRO) txt("WILL THE DRIVER SURVIVE?", W / 2, H * 0.27, 84, "#ffffff");
  if (cur) {
    const r = cur.r;
    panel(W / 2 - 300, 180, 600, 150, "rgba(20,14,40,0.7)");
    txt(r.drop ? `${r.drop} M DROP` : `${r.speed} KM/H`, W / 2, 238, r.speed >= 800 ? 86 : 78, r.speed >= 400 || r.drop ? "#ff5a5a" : "#ffffff");
    txt(`${Math.min(R, rounds.length - 1) + 1}/${rounds.length}  ·  ${r.train ? "TRAIN VS " : ""}${cur.v.name.toUpperCase()}`, W / 2, 298, 40, "#bfe0ff");
    if (cur.phase === "after" && cur.result !== null) {
      const [word, col] = verdict(cur.result), k = Math.min(1, (cur.t - cur.impactT - 0.45) / 0.3);
      panel(W / 2 - 380, H - 520, 760, 250, "rgba(20,14,40,0.85)");
      txt(`SURVIVAL CHANCE: ${cur.result}%`, W / 2, H - 455, 56, "#ffffff");
      hctx.fillStyle = "rgba(255,255,255,0.18)"; hctx.fillRect(W / 2 - 320, H - 410, 640, 34);
      hctx.fillStyle = col; hctx.fillRect(W / 2 - 320, H - 410, 640 * cur.result / 100 * k, 34);
      txt(word, W / 2, H - 325, 80 * (0.6 + 0.4 * k), col);
    }
  }
  if (ending !== null) {
    panel(60, H * 0.36, W - 120, 120 + rounds.length * 86, "rgba(20,14,40,0.9)");
    txt("RESULTS", W / 2, H * 0.36 + 62, 64, "#ffd23c");
    rounds.forEach((r, k) => { const [word, col] = verdict(r.surv ?? 0);
      txt(`${r.drop ? r.v.name : r.speed + " KM/H"}${mode === "vehicles" || mode === "launch" || mode === "train" ? " · " + r.v.name : ""}`, 110, H * 0.36 + 150 + k * 86, 40, "#fff", "left", "#14101f", 6);
      txt(`${r.surv ?? 0}% ${word}`, W - 110, H * 0.36 + 150 + k * 86, 40, col, "right", "#14101f", 6); });
    if (vt - ending > 1.2) txt("Which one shocked you? Comment!", W / 2, H * 0.86, 56, "#ffffff");
  }
}

export function info() {
  return { events, seconds: vt, best: best.jpg || null, label: best.label, focus: best.focus, zoom: best.zoom, mode, game: "Crash Lab",
    rounds: rounds.map((r) => ({ v: r.v.name, speed: r.speed, surv: r.surv })) };
}
