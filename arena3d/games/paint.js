// PAINT WAR 3D: 4 colour teams (2 characters each) run around an arena and paint every tile they step on. Paint
// bombs splash a whole circle in your colour; bumping a rival knocks them away. When time runs out, the colour
// with the most floor wins. Live % bars. Sound events go to Python.
import * as THREE from "three";
import * as K from "./kit.js";

const COLS = 12, ROWS = 20, TS = 0.85, AW = COLS * TS, AL = ROWS * TS, GO = 3.6, END = GO + 22;
const TEAMS = [{ name: "RED", c: "#ff4d5e" }, { name: "BLUE", c: "#3fa2ff" }, { name: "YELLOW", c: "#ffd23c" }, { name: "GREEN", c: "#4fd36b" }];
let S, chars = [], tiles, owner = new Int8Array(COLS * ROWS).fill(-1), counts = [0, 0, 0, 0], bombs = [], splats = [];
let lead = -1, leadT = 0, nextBomb = GO + 2.5, winner = null, winT = 0, done = false, ended = false;
const tmpC = new THREE.Color();

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 52, sky: ["#3b2a7a", "#8a5cc9", "#ffb3d9"], fog: [0x8a5cc9, 40, 120], shadow: 13 });
  S.world.defaultContactMaterial.friction = 0;   // the runners steer themselves; floor friction only slows them
  const base = new THREE.Mesh(new THREE.BoxGeometry(AW + 3, 1.2, AL + 3), K.mat(0x2b2350, 0.8));
  base.position.y = -0.6; base.receiveShadow = true; S.scene.add(base);
  K.staticBox(S, 0, -0.4, 0, AW + 2, 1, AL + 2, 0, { invisible: true });                    // floor: top at y = 0.1
  for (const [x, z, w, d] of [[-(AW / 2 + 0.25), 0, 0.5, AL + 1], [AW / 2 + 0.25, 0, 0.5, AL + 1], [0, -(AL / 2 + 0.25), AW + 1, 0.5], [0, AL / 2 + 0.25, AW + 1, 0.5]])
    K.staticBox(S, x, 0.45, z, w, 0.9, d, 0xffffff, { cast: true });
  tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(TS * 0.94, 0.1, TS * 0.94), new THREE.MeshStandardMaterial({ roughness: 0.45 }), COLS * ROWS);
  const m4 = new THREE.Matrix4();
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const k = r * COLS + c; m4.makeTranslation(-AW / 2 + TS * (c + 0.5), 0.05, -AL / 2 + TS * (r + 0.5));
    tiles.setMatrixAt(k, m4); tiles.setColorAt(k, tmpC.set((r + c) % 2 ? 0xf1eff7 : 0xe2deef));
  }
  tiles.receiveShadow = true; S.scene.add(tiles);
  for (let i = 0; i < 40; i++) {  // a city of blocks around the arena
    const h = 2 + S.rng() * 10, a = S.rng() * 6.28, d = 16 + S.rng() * 30;
    const b = new THREE.Mesh(new THREE.BoxGeometry(2 + S.rng() * 3, h, 2 + S.rng() * 3), K.mat([0x5b4a9e, 0x6d5bb8, 0x463a85][i % 3], 0.9));
    b.position.set(Math.cos(a) * d, h / 2 - 3, Math.sin(a) * d); S.scene.add(b);
  }
  await K.font();
  chars = await K.characters(S, 8, 1.2);
  const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  chars.forEach((c, i) => {
    c.team = i % 4; c.color = TEAMS[c.team].c;
    const [sx, sz] = corners[c.team];
    c.b = K.body(S, sx * (AW / 2 - 1.2) + (i >= 4 ? -sx * 0.9 : 0), 0.55, sz * (AL / 2 - 1.4));
    c.b.addEventListener("collide", (e) => { const o = chars.find((x) => x.b === e.body); if (o && c.i < o.i && o.team !== c.team) bump(c, o); });
    const disc = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.6, 28), new THREE.MeshBasicMaterial({ color: c.color, side: THREE.DoubleSide }));
    disc.rotation.x = -Math.PI / 2; S.scene.add(disc); c.disc = disc;
    Object.assign(c, { speed: 3.9 + S.rng() * 0.9, stun: 0, tx: 0, tz: 0, retarget: 0 });
  });
  S.events.push({ t: 0, s: "start", g: 0 });
}

function bump(a, b) {
  if (S.t < GO || ended || S.t - (a.hitT || 0) < 0.3 || S.t - (b.hitT || 0) < 0.3) return;
  const dx = b.b.position.x - a.b.position.x, dz = b.b.position.z - a.b.position.z, d = Math.hypot(dx, dz) || 1;
  const fa = Math.hypot(a.b.velocity.x, a.b.velocity.z), fb = Math.hypot(b.b.velocity.x, b.b.velocity.z);
  const [lose, sgn] = fa >= fb ? [b, 1] : [a, -1];
  lose.b.velocity.set(sgn * dx / d * 6, 3, sgn * dz / d * 6); lose.stun = 0.45; a.hitT = b.hitT = S.t;
  S.ev("bump", 0.55);
}

const cell = (x, z) => { const c = Math.floor((x + AW / 2) / TS), r = Math.floor((z + AL / 2) / TS);
  return c >= 0 && c < COLS && r >= 0 && r < ROWS ? r * COLS + c : -1; };
function paint(k, team) {
  if (k < 0 || owner[k] === team) return false;
  if (owner[k] >= 0) counts[owner[k]]--;
  owner[k] = team; counts[team]++;
  tiles.setColorAt(k, tmpC.set(TEAMS[team].c).offsetHSL(0, 0, (S.rng() - 0.5) * 0.06));
  return true;
}
function paintCircle(x, z, rad, team) {
  let n = 0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const tx = -AW / 2 + TS * (c + 0.5), tz = -AL / 2 + TS * (r + 0.5);
    if ((tx - x) ** 2 + (tz - z) ** 2 < rad * rad && paint(r * COLS + c, team)) n++;
  }
  return n;
}

function control(c, dt) {
  const p = c.b.position, v = c.b.velocity;
  if (S.t < GO || ended) { v.x *= 0.7; v.z *= 0.7; return; }
  if (c.stun > 0) { c.stun -= dt; v.x *= 0.985; v.z *= 0.985; return; }
  if (S.t > c.retarget || Math.hypot(c.tx - p.x, c.tz - p.z) < 0.5) {
    let best = -1e9;
    const near = bombs.find((b) => Math.hypot(b.x - p.x, b.z - p.z) < 6);
    if (near) { c.tx = near.x; c.tz = near.z; best = 1; }
    else for (let k = 0; k < 14; k++) {
      const x = p.x + (S.rng() - 0.5) * 9, z = p.z + (S.rng() - 0.5) * 9, cl = cell(x, z);
      if (cl < 0) continue;
      const o = owner[cl], s = (o === c.team ? 0.1 : o === -1 ? 1.0 : 1.35) - Math.hypot(x - p.x, z - p.z) * 0.06 + S.rng() * 0.3;
      if (s > best) { best = s; c.tx = x; c.tz = z; }
    }
    c.retarget = S.t + 1.0 + S.rng() * 1.0;
  }
  let dx = c.tx - p.x, dz = c.tz - p.z; const d = Math.hypot(dx, dz) || 1;
  v.x += (dx / d * c.speed - v.x) * 0.2; v.z += (dz / d * c.speed - v.z) * 0.2;
}

export function frame(i) {
  S.t = i * K.DT; const t = S.t;
  K.countdownSounds(S, GO);
  if (!ended && t > nextBomb && bombs.length < 2) {   // a glowing paint bomb drops in
    const x = (S.rng() - 0.5) * (AW - 2), z = (S.rng() - 0.5) * (AL - 2);
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xff66cc, emissiveIntensity: 0.8, roughness: 0.3 }));
    m.castShadow = true; S.scene.add(m); bombs.push({ x, z, m, born: t }); nextBomb = t + 3.2 + S.rng() * 1.8; S.ev("drop", 0.4);
  }
  for (let s = 0; s < 3; s++) { for (const c of chars) control(c, K.DT / 3); S.world.step(K.DT / 3); }
  let changed = false;
  for (const c of chars) {
    const p = c.b.position;
    if (t >= GO && !ended && p.y < 0.75) {
      for (const [ox, oz] of [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]]) changed = paint(cell(p.x + ox, p.z + oz), c.team) || changed;
      const hit = bombs.find((b) => Math.hypot(b.x - p.x, b.z - p.z) < 0.85);
      if (hit) {
        bombs.splice(bombs.indexOf(hit), 1); S.scene.remove(hit.m); paintCircle(hit.x, hit.z, 2.4, c.team); changed = true; S.ev("power", 0.7);
        const sp = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: c.color, transparent: true, side: THREE.DoubleSide }));
        sp.rotation.x = -Math.PI / 2; sp.position.set(hit.x, 0.13, hit.z); S.scene.add(sp); splats.push({ m: sp, age: 0 });
      }
    }
    const sp = K.follow(c, c.b);
    c.disc.position.set(p.x, 0.12, p.z);
    if (winner !== null && t > winT) c.play(c.team === winner ? "emote-yes" : "emote-no");
    else if (c.stun > 0 || p.y > 0.8) c.play("fall", 0.08);
    else c.play(t < GO || ended ? "idle" : sp > 2.4 ? "sprint" : sp > 0.5 ? "walk" : "idle");
  }
  if (changed) tiles.instanceColor.needsUpdate = true;
  const top = counts.indexOf(Math.max(...counts));
  if (!ended && t > GO + 2 && top !== lead && t - leadT > 1.2) { lead = top; leadT = t; S.ev("pep", 0.45); }
  if (!ended && END - t <= 5 && END - t > 0 && Math.floor(END - t) !== Math.floor(END - t + K.DT)) S.ev("tick", 0.6);
  for (const b of bombs) { const a = t - b.born; b.m.position.set(b.x, 0.55 + Math.max(0, 4 - a * 12) + Math.sin(a * 5) * 0.08, b.z);
    b.m.material.emissive.setHSL((a * 0.5) % 1, 0.9, 0.5); }
  for (const s of splats) { s.age += K.DT; s.m.scale.setScalar(0.4 + Math.min(1, s.age / 0.25) * 2.0); s.m.material.opacity = Math.max(0, 0.9 - s.age * 1.2); }
  if (!ended && t >= END) { ended = true; S.ev("bell", 0.9); for (const b of bombs) S.scene.remove(b.m); bombs = []; }
  if (ended && winner === null && t >= END + 1.3) { winner = counts.indexOf(Math.max(...counts)); winT = t; S.ev("win", 0.9); }
  const sway = Math.sin(t * 0.35) * 0.6;
  const close = winner !== null ? Math.min(1, (t - winT) / 1.5) : 0;
  K.camera(S, new THREE.Vector3(sway, 19 - close * 4, 8.8 - close * 1.5), new THREE.Vector3(sway * 0.5, 0, 0.3), 0.08, i === 0);
  if (window.SIM) { done = winner !== null && t - winT > 4.2; return { jpg: "", done }; }
  const jpg = K.render(S, hud);
  if (t > GO + 4 && !ended && i % 3 === 0) {  // thumbnail: the closest race between the top two colours, late in the game
    const sorted = [...counts].sort((a, b) => b - a), total = COLS * ROWS;
    const s = ((t - GO) / (END - GO)) ** 2 / ((sorted[0] - sorted[1]) / total + 0.03);
    K.moment(S, s, "SO CLOSE!", new THREE.Vector3(0, 0.5, 0));
  }
  done = winner !== null && t - winT > 4.2;
  return { jpg, done };
}

function hud() {
  K.title(S, "PAINT WAR 3D");
  const total = COLS * ROWS, order = [0, 1, 2, 3].sort((a, b) => counts[b] - counts[a]);
  K.pill(S, 24, 180, 470, 4 * 62 + 24, "rgba(15,10,40,0.62)");
  order.forEach((tm, k) => {
    const y = 222 + k * 62, pct = Math.round(counts[tm] / total * 100);
    S.hctx.fillStyle = "rgba(255,255,255,0.15)"; S.hctx.fillRect(200, y - 16, 200, 32);
    S.hctx.fillStyle = TEAMS[tm].c; S.hctx.fillRect(200, y - 16, 200 * Math.min(1, pct / 50), 32);
    K.txt(S, TEAMS[tm].name, 44, y + 2, 34, TEAMS[tm].c, "left", "#1d1530", 6);
    K.txt(S, `${pct}%`, 470, y + 2, 34, "#fff", "right", "#1d1530", 6);
  });
  const left = Math.max(0, Math.ceil(END - Math.max(S.t, GO)));
  K.pill(S, K.W - 230, 180, 200, 84, "rgba(15,10,40,0.62)");
  K.txt(S, `0:${String(left).padStart(2, "0")}`, K.W - 130, 224, 52, left <= 5 ? "#ff5a6e" : "#fff");
  K.nameTags(S, chars, 1.9, 28);
  K.hook(S, "PICK A COLOR!");
  K.countdown(S, GO);
  if (S.ended || (S.t >= END && winner === null)) K.txt(S, "TIME!", K.W / 2, K.H * 0.45, 200, "#ffe45a");
  if (winner !== null) {
    const k = Math.min(1, (S.t - winT) / 0.4), pct = Math.round(counts[winner] / total * 100);
    K.txt(S, `${TEAMS[winner].name} WINS!`, K.W / 2, K.H * 0.24, 130 * (0.5 + 0.5 * k), TEAMS[winner].c);
    K.txt(S, `${pct}% OF THE FLOOR`, K.W / 2, K.H * 0.32, 70 * (0.5 + 0.5 * k), "#fff");
    if (S.t - winT > 2.2) K.txt(S, "Which color did you pick? Comment!", K.W / 2, K.H * 0.86, 54, "#fff");
  }
}

export function info() { return K.info(S, { winner: winner !== null ? TEAMS[winner].name : null, game: "Paint War 3D" }); }
