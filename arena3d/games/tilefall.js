// TILE FALL (3D): 8 characters on two floors of colourful tiles high in the sky. Every tile you step on shakes and
// drops a moment later; fall through both floors and you're out. Players jump over holes and bump each other.
// Last one standing wins. Rigid-body characters (cannon-es), sound events to Python.
import * as THREE from "three";
import * as CANNON from "cannon-es";
import * as K from "./kit.js";

const COLS = 8, ROWS = 13, TS = 1.15, LAYERS = [0, -7], GO = 3.6, OUT_Y = -15;
let S, chars = [], tiles = [], winner = null, winT = 0, done = false, places = [], nextCrumble = GO + 12, lastPluck = 0;
const PALS = [[0xff8fab, 0xffc857, 0x7be0ad, 0x8fd3ff], [0xb8a1ff, 0x5ef0e0, 0x9be36d, 0xffb86b]];

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 56, sky: ["#6fb8ff", "#cfe9ff", "#ffe8f0"], fog: [0xdcecff, 30, 110], shadow: 12 });
  S.world.defaultContactMaterial.friction = 0;   // players steer themselves; floor friction only slows them
  LAYERS.forEach((ly, L) => {
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const x = -COLS * TS / 2 + TS * (c + 0.5), z = -ROWS * TS / 2 + TS * (r + 0.5);
      const col = PALS[L][(r + c) % 4];
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(TS * 0.94, 0.35, TS * 0.94), K.mat(col, 0.5));
      mesh.position.set(x, ly - 0.175, z); mesh.castShadow = true; mesh.receiveShadow = true; S.scene.add(mesh);
      const body = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(TS * 0.47, 0.175, TS * 0.47)), position: new CANNON.Vec3(x, ly - 0.175, z) });
      S.world.addBody(body);
      tiles.push({ L, r, c, x, z, y: ly - 0.175, mesh, body, col: new THREE.Color(col), state: 0, timer: 0, vy: 0 });
    }
  });
  const goo = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x9a4dff, emissive: 0x5a1fc0, emissiveIntensity: 0.6, roughness: 0.4 }));
  goo.rotation.x = -Math.PI / 2; goo.position.y = -24; S.scene.add(goo);
  for (let i = 0; i < 24; i++) {  // floating islands for depth
    const g = new THREE.Mesh(new THREE.DodecahedronGeometry(0.8 + S.rng() * 1.8), K.mat(0xffffff, 1));
    const a = S.rng() * 6.28, d = 14 + S.rng() * 26; g.position.set(Math.cos(a) * d, -14 + S.rng() * 18, Math.sin(a) * d); S.scene.add(g);
  }
  await K.font();
  chars = await K.characters(S, 8, 1.15);
  chars.forEach((c, i) => {
    const x = -2.9 + (i % 4) * 1.95, z = i < 4 ? -2.4 : 2.4;
    c.b = K.body(S, x, 0.5, z);
    Object.assign(c, { speed: 2.3 + S.rng() * 0.6, tx: x, tz: z, retarget: 0, jumpT: 0 });
  });
  S.events.push({ t: 0, s: "start", g: 0 });
}

const tileAt = (L, x, z) => { const c = Math.floor((x + COLS * TS / 2) / TS), r = Math.floor((z + ROWS * TS / 2) / TS);
  return c >= 0 && c < COLS && r >= 0 && r < ROWS ? tiles[L * COLS * ROWS + r * COLS + c] : null; };
const layerOf = (y) => LAYERS.findIndex((ly) => y > ly + 0.2 && y < ly + 0.75);
function shake(tl) { if (tl && tl.state === 0) { tl.state = 1; tl.timer = 0.8; } }

function control(c, dt) {
  const p = c.b.position, v = c.b.velocity, L = layerOf(p.y);
  if (L < 0 || Math.abs(v.y) > 1.2) return;                       // in the air
  if (S.t < GO || winner) { v.x *= 0.8; v.z *= 0.8; return; }
  if (S.t > c.retarget || Math.hypot(c.tx - p.x, c.tz - p.z) < 0.4) {
    let best = -1e9;
    for (let k = 0; k < 16; k++) {
      const x = p.x + (S.rng() - 0.5) * 7.5, z = p.z + (S.rng() - 0.5) * 7.5, tl = tileAt(L, x, z);
      if (!tl || tl.state !== 0) continue;
      let nb = 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = tileAt(L, tl.x + a * TS, tl.z + b * TS); if (n && n.state === 0) nb++; }
      const s = nb * 0.3 + S.rng() * 0.6 - Math.hypot(x - p.x, z - p.z) * 0.1;
      if (s > best) { best = s; c.tx = tl.x; c.tz = tl.z; }
    }
    c.retarget = S.t + 0.8 + S.rng() * 0.6;
  }
  let dx = c.tx - p.x, dz = c.tz - p.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
  const sp = Math.min(c.speed, d * 2.5);                          // slow down when arriving (no sliding off)
  v.x += (dx * sp - v.x) * 0.25; v.z += (dz * sp - v.z) * 0.25;
  const ahead = tileAt(L, p.x + dx * 0.9, p.z + dz * 0.9);           // a hole in front: jump it (mostly)
  if ((!ahead || ahead.state >= 2) && S.t - c.jumpT > 0.7 && d > 0.6) {
    c.jumpT = S.t; if (S.rng() < 0.82) { v.y = 7.6; v.x = dx * 4.2; v.z = dz * 4.2; if (S.t - lastPluck > 0.12) { lastPluck = S.t; S.ev("pluck", 0.25); } }
  }
}

export function frame(i) {
  S.t = i * K.DT; const t = S.t;
  K.countdownSounds(S, GO);
  for (let s = 0; s < 4; s++) { for (const c of chars) if (!c.out) control(c, K.DT / 4); S.world.step(K.DT / 4); }
  // tiles: stepped on -> shake -> drop
  for (const c of chars) {
    if (c.out || t < GO || winner) continue;
    const p = c.b.position, L = layerOf(p.y);
    if (L >= 0) shake(tileAt(L, p.x, p.z));
  }
  if (t > nextCrumble && !winner) {                               // the floor also crumbles by itself, faster and faster
    const occupied = chars.filter((c) => !c.out).map((c) => layerOf(c.b.position.y)).filter((L) => L >= 0);
    const L = occupied.length ? Math.min(...occupied) : 1, solid = tiles.filter((tl) => tl.L === L && tl.state === 0);
    const who = chars.filter((c) => !c.out && layerOf(c.b.position.y) === L), w = who[Math.floor(S.rng() * who.length)];
    const near = w ? solid.filter((tl) => Math.hypot(tl.x - w.b.position.x, tl.z - w.b.position.z) < 2.6) : [];
    const pool = near.length ? near : solid;
    if (pool.length) shake(pool[Math.floor(S.rng() * pool.length)]);
    nextCrumble = t + (t > GO + 22 ? 0.12 : t > GO + 17 ? 0.25 : 0.45);
  }
  for (const tl of tiles) {
    if (tl.state === 1) {
      tl.timer -= K.DT; const k = 1 - Math.max(0, tl.timer) / 0.8;
      tl.mesh.position.x = tl.x + Math.sin(t * 70 + tl.r) * 0.05 * k; tl.mesh.material.color.copy(tl.col).lerp(new THREE.Color(0xffffff), k * 0.6);
      if (tl.timer <= 0) { tl.state = 2; S.world.removeBody(tl.body); if (t - lastPluck > 0.08) { lastPluck = t; S.ev("drop", 0.18); } }
    } else if (tl.state === 2) {
      tl.vy -= 22 * K.DT; tl.mesh.position.y += tl.vy * K.DT; tl.mesh.rotation.x += 0.05; tl.mesh.rotation.z += 0.03;
      if (tl.mesh.position.y < tl.y - 14) { tl.state = 3; tl.mesh.visible = false; }
    }
  }
  for (const c of chars) {
    if (!c.out && c.b.position.y < OUT_Y) { c.out = true; places.unshift(c); S.ev("down", 0.6); }
  }
  let alive = chars.filter((c) => !c.out);
  if (!winner && alive.length === 0) { const back = places.shift(); back.out = false; alive = [back]; }
  if (!winner && (alive.length === 1 || t > GO + 32)) {
    winner = alive.sort((a, b) => b.b.position.y - a.b.position.y)[0]; winT = t; S.ev("win", 0.9);
    const wl = layerOf(winner.b.position.y), wt = wl >= 0 ? tileAt(wl, winner.b.position.x, winner.b.position.z) : null;
    if (wt && wt.state === 1) { wt.state = 0; wt.mesh.position.x = wt.x; wt.mesh.material.color.copy(wt.col); }   // the winner's tile holds
    if (!wt || wt.state >= 2) {                     // mid-jump over a hole: land on the nearest solid tile
      const p = winner.b.position, safe = tiles.filter((x) => x.state === 0).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z, a.y - p.y) - Math.hypot(b.x - p.x, b.z - p.z, b.y - p.y))[0];
      if (safe) { winner.b.position.set(safe.x, safe.y + 0.65, safe.z); winner.b.velocity.set(0, 0, 0); }
    }
    if (winner.b.position.y < LAYERS[1] - 1) { const tl = tiles.find((x) => x.state === 0) ; if (tl) winner.b.position.set(tl.x, tl.y + 1, tl.z); }
  }
  for (const c of chars) {
    if (c.out && c.b.position.y < OUT_Y - 6) { c.obj.visible = false; continue; }
    const sp = K.follow(c, c.b), air = layerOf(c.b.position.y) < 0;
    if (c === winner && t - winT > 0.2 && !air) { c.play("emote-yes"); c.b.velocity.x = c.b.velocity.z = 0; }
    else if (air && c.b.velocity.y < -3) c.play("fall", 0.08);
    else if (air) c.play("jump", 0.1);
    else c.play(t < GO ? "idle" : sp > 2.2 ? "sprint" : sp > 0.5 ? "walk" : "idle");
  }
  // camera: over the players' floor (it drops with them), the winner at the end
  const n = Math.max(1, alive.length);
  const mx = alive.reduce((a, c) => a + c.b.position.x, 0) / n, mz = alive.reduce((a, c) => a + c.b.position.z, 0) / n;
  const my = Math.max(LAYERS[1], alive.reduce((a, c) => a + Math.max(LAYERS[1] - 2, c.b.position.y), 0) / n);
  let pos = new THREE.Vector3(mx * 0.5, my + 6.5, mz + 12), look = new THREE.Vector3(mx * 0.5, my - 0.4, mz - 1);
  if (winner && t - winT > 0.6) { const w = winner.b.position; pos = new THREE.Vector3(w.x, w.y + 2.4, w.z + 5.8); look = new THREE.Vector3(w.x, w.y + 0.6, w.z); }
  K.camera(S, pos, look, 0.07, i === 0);
  if (window.SIM) { done = winner !== null && t - winT > 4.2; return { jpg: "", done }; }
  const jpg = K.render(S, () => hud(alive));
  if (!winner && t > GO + 2 && i % 3 === 0) {  // thumbnail: few players left on a floor full of holes
    const gone = tiles.filter((tl) => tl.state >= 2).length / tiles.length;
    const s = (8 - alive.length) * 0.4 + gone * 3 + (alive.length <= 3 ? 3 : 0);
    K.moment(S, s, alive.length === 2 ? "FINAL 2!" : "WHO SURVIVES?", new THREE.Vector3(mx, my + 0.8, mz));
  }
  done = winner !== null && t - winT > 4.2;
  return { jpg, done };
}

function hud(alive) {
  K.title(S, "TILE FALL");
  K.pill(S, 24, 180, 330, 8 * 58 + 30, "rgba(15,10,40,0.6)");
  chars.forEach((c, k) => {
    const y = 222 + k * 58, out = c.out;
    S.hctx.fillStyle = out ? "#666" : c.color; S.hctx.beginPath(); S.hctx.arc(60, y, 14, 0, 7); S.hctx.fill();
    K.txt(S, c.name, 90, y + 2, 34, out ? "#8a8a9a" : "#fff", "left", "#1d1530", 6);
    if (out) { S.hctx.strokeStyle = "#ff4d5e"; S.hctx.lineWidth = 5; S.hctx.beginPath(); S.hctx.moveTo(84, y + 2); S.hctx.lineTo(320, y + 2); S.hctx.stroke(); }
  });
  K.pill(S, K.W - 250, 180, 220, 80, "rgba(15,10,40,0.6)");
  K.txt(S, `${alive.length} LEFT`, K.W - 140, 222, 46, alive.length <= 2 ? "#ffd23c" : "#fff");
  K.nameTags(S, chars, 1.8, 30);
  K.hook(S, "PICK YOUR PLAYER!");
  K.countdown(S, GO);
  if (winner) K.winnerCard(S, winner.name, winner.color, winT);
}

export function info() { return K.info(S, { winner: winner ? winner.name : null, game: "Tile Fall" }); }
