// SNOWBALL FIGHT (3D, cute animals): snow day! RED team vs BLUE team behind little snow forts. Everyone throws
// snowballs in arcs and side-steps to dodge; 3 hits and you're FROZEN in an ice block. Now and then someone rolls a
// MEGA SNOWBALL (2 hits). Last team with anyone unfrozen wins. ~35 s.
import * as THREE from "three";
import * as K from "./kit.js";
import { cast, ground, trees, popups, walkTo, face } from "./cute.js";

const SC = 1.2, ZT = 3.3, G = 12, TEAM = [{ name: "RED TEAM", color: "#ff4d5e" }, { name: "BLUE TEAM", color: "#4db5ff" }];
let S, pl = [], balls = [], fx, snow, pop, endT = null, win = null, nextMega = 9, ballGeo;

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 50, sky: ["#9fc8ef", "#dcecfb", "#f6fbff"], fog: [0xe8f2fc, 22, 70], shadow: 10 });
  ground(S, "#f2f7fc", [200, 215, 235], 200, 18);
  trees(S, 14, 11, 18, { pine: true, snow: true });
  for (const z of [-ZT + 1.3, ZT - 1.3]) for (let k = -2; k <= 2; k++) {       // snow forts
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 12), K.mat(0xffffff, 0.9)); b.scale.set(1.2, 0.4, 0.7);
    b.position.set(k * 1.25, 0.25, z); b.castShadow = b.receiveShadow = true; S.scene.add(b);
  }
  for (const [x, z] of [[-6.5, -5], [6.5, -6]]) {                               // snowmen
    const s = new THREE.Group(); [[0.7, 0.7], [0.5, 1.75], [0.36, 2.5]].forEach(([r, y]) => { const b = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), K.mat(0xffffff)); b.position.y = y; b.castShadow = true; s.add(b); });
    const n = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.4, 10), K.mat(0xff8a1e)); n.rotation.x = Math.PI / 2; n.position.set(0, 2.5, 0.45); s.add(n);
    for (const e of [-0.12, 0.12]) { const ey = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), K.mat(0x222222)); ey.position.set(e, 2.62, 0.32); s.add(ey); }
    s.position.set(x, 0, z); s.rotation.y = x > 0 ? -0.6 : 0.6; S.scene.add(s);
  }
  ballGeo = new THREE.SphereGeometry(1, 14, 10);
  fx = K.particles(S, 600, 0.35, 0xffffff, false);
  snow = K.particles(S, 500, 0.18, 0xffffff, false);
  pop = popups(S);
  await K.font();
  const cols = [TEAM[0].color, TEAM[0].color, TEAM[0].color, TEAM[1].color, TEAM[1].color, TEAM[1].color];
  pl = cast(S, 6, SC, cols);
  pl.forEach((a, i) => { a.team = i < 3 ? 0 : 1; a.hp = 4; a.cd = 0.6 + S.rng() * 1.5; a.dizzy = 0; a.throwT = 0; a.tx = (i % 3 - 1) * 2.2;
    a.obj.position.set(a.tx, 0, a.team ? ZT : -ZT); a.obj.rotation.y = a.team ? Math.PI : 0; });
  S.events.push({ t: 0, s: "start", g: 0 });
}

function enemies(a) { return pl.filter((b) => b.team !== a.team && !b.out); }
function throwAt(a, b, mega) {
  const p0 = a.obj.position.clone().add(new THREE.Vector3(0, 1.5 * SC, 0));
  const tgt = b.obj.position.clone().add(new THREE.Vector3((S.rng() - 0.5) * 1.6, 0.9 * SC, (S.rng() - 0.5) * 0.6));
  const T = mega ? 1.3 : 0.85 + S.rng() * 0.3, v = tgt.clone().sub(p0).divideScalar(T); v.y += 0.5 * G * T;
  const m = new THREE.Mesh(ballGeo, K.mat(mega ? 0xd8f4ff : 0xffffff, 0.6)); m.scale.setScalar(mega ? 0.5 : 0.17); m.castShadow = true; m.position.copy(p0); S.scene.add(m);
  balls.push({ m, v, from: a, mega, r: mega ? 0.5 : 0.17 });
  S.ev("whoosh", mega ? 0.8 : 0.35);
}
function freeze(a) {
  a.out = true; a.pose = "idle"; a.update(0);
  const ice = new THREE.Mesh(new THREE.BoxGeometry(1.3 * SC, 2.1 * SC, 1.3 * SC), new THREE.MeshStandardMaterial({ color: 0x9fe6ff, transparent: true, opacity: 0.55, roughness: 0.1, metalness: 0.1 }));
  ice.position.copy(a.obj.position).add(new THREE.Vector3(0, 1.0 * SC, 0)); S.scene.add(ice); a.ice = ice; a.iceT = S.t;
  S.ev("ice", 1); S.ev("glassbreak", 0.4); pop.add(`${a.name.toUpperCase()} IS FROZEN!`, "#9fe6ff");
  fx.emit(ice.position, 40, 6, 5, 0.9, 1.0);
}

export function frame(i) {
  S.t = i * K.DT; const t = S.t, dt = K.DT, GO = 2.6, on = t >= GO && endT === null;
  K.countdownSounds(S, GO);
  if (Math.abs(t - 0.3) < dt / 2) pop.add("SNOW DAY!", "#ffffff", 1.8);
  if (Math.abs(t - GO) < dt / 2) pop.add("SNOWBALL FIGHT!", "#ffe45a");
  // ---------------- players
  for (const a of pl) {
    if (a.out) { if (a.ice) a.ice.scale.setScalar(Math.min(1, (t - a.iceT) * 6)); continue; }
    const z = a.team ? ZT : -ZT, foes = enemies(a);
    if (on && foes.length) {
      if (a.dizzy > 0) { a.dizzy -= dt; a.pose = "dizzy"; }
      else if (a.throwT > 0) { a.throwT -= dt; a.pose = "jump";
        if (a.throwT <= 0) { const b = a.target && !a.target.out ? a.target : foes[Math.floor(S.rng() * foes.length)]; throwAt(a, b, a.mega); a.mega = false; a.cd = 1.5 + S.rng() * 1.4; } }
      else {
        a.cd -= dt;
        if (Math.abs(a.obj.position.x - a.tx) < 0.05 && S.rng() < 0.03) a.tx = THREE.MathUtils.clamp(a.tx + (S.rng() - 0.5) * 3, -3.2, 3.2);   // side-step
        const L = walkTo(a, a.tx, z, 3.2, dt); a.pose = L > 0.05 ? "run" : "idle";
        if (a.cd <= 0) { a.target = foes[Math.floor(S.rng() * foes.length)]; a.throwT = 0.25;
          if (t - GO > nextMega) { a.mega = true; nextMega = t - GO + 8 + S.rng() * 4; pop.add(`${a.name.toUpperCase()}: MEGA SNOWBALL!`, a.color); S.ev("power", 0.8); } }
      }
      const tgt = a.target && !a.target.out ? a.target : foes[0];
      if (a.pose !== "run") face(a, Math.atan2(tgt.obj.position.x - a.obj.position.x, tgt.obj.position.z - a.obj.position.z), 0.3);
      else face(a, a.team ? Math.PI : 0, 0.1);
    } else if (endT !== null && win === a.team) a.pose = "cheer";
    else if (endT === null) a.pose = "idle";
    a.update(dt);
  }
  // ---------------- snowballs
  for (let k = balls.length - 1; k >= 0; k--) {
    const b = balls[k]; b.v.y -= G * dt; b.m.position.addScaledVector(b.v, dt);
    let hit = null;
    for (const a of pl) if (!a.out && a.team !== b.from.team) { const c = a.obj.position.clone().add(new THREE.Vector3(0, 0.9 * SC, 0)); if (c.distanceTo(b.m.position) < 0.55 * SC + b.r) hit = a; }
    if (hit || b.m.position.y < 0.05) {
      fx.emit(b.m.position, b.mega ? 50 : 18, b.mega ? 6 : 3.5, 3, 0.6, b.r);
      S.scene.remove(b.m); balls.splice(k, 1);
      if (hit && endT === null) { hit.hp -= b.mega ? 2 : 1; hit.land(1); hit.dizzy = 0.6; hit.throwT = 0; S.ev("punch", b.mega ? 1 : 0.7); S.ev("bump", 0.5);
        if (hit.hp <= 0) freeze(hit); else if (b.mega) pop.add("SPLAT!", "#ffffff"); }
      else S.ev("bump", 0.15);
    }
  }
  // ---------------- end
  if (endT === null && t > GO) {
    const alive = [0, 1].map((tm) => pl.filter((a) => a.team === tm && !a.out).length);
    if (alive[0] === 0 || alive[1] === 0 || t > 55) {
      const hp = [0, 1].map((tm) => pl.filter((a) => a.team === tm && !a.out).reduce((s, a) => s + a.hp, 0));
      win = alive[0] === 0 ? 1 : alive[1] === 0 ? 0 : hp[0] >= hp[1] ? 0 : 1; endT = t; S.ev("win", 1);
    }
  }
  if (i % 2 === 0) snow.emit(new THREE.Vector3((S.rng() - 0.5) * 20, 9, (S.rng() - 0.5) * 14), 3, 0.6, 0, 6, 10);
  fx.step(dt, -9); snow.step(dt, -0.6);
  // ---------------- camera: side view of the whole fight, close-up of the winners at the end
  let pos, look;
  if (endT !== null && t - endT > 0.8) { const z = win ? ZT : -ZT; pos = new THREE.Vector3(2.5, 3.6, win ? ZT - 5.2 : -ZT + 5.2); look = new THREE.Vector3(0, 1.1, z); }
  else if (t < GO) { pos = new THREE.Vector3(9, 7, 9); look = new THREE.Vector3(0, 0.8, 0); }
  else { const sw = Math.sin(t * 0.25) * 2.5; pos = new THREE.Vector3(sw, 11.5, 12.5); look = new THREE.Vector3(sw * 0.2, 0.4, -0.6); }
  K.camera(S, pos, look, 0.05, i === 0);
  const done = endT !== null && t - endT > 5.2;
  if (window.SIM) return { jpg: "", done };
  if (balls.some((b) => b.mega) && i % 2 === 0) { const b = balls.find((q) => q.mega); K.moment(S, 9, "MEGA SNOWBALL!", b.m.position.clone()); }
  else if (i % 6 === 0 && on) K.moment(S, 6 - Math.min(...[0, 1].map((tm) => pl.filter((a) => a.team === tm && !a.out).length)), "WHO WINS?", new THREE.Vector3(0, 1, 0));
  return { jpg: K.render(S, hud), done };
}

function hud() {
  K.title(S, "SNOWBALL FIGHT");
  [0, 1].forEach((tm) => {                                          // team boards with heart pips
    const x0 = tm ? K.W - 370 : 24, y0 = 180, h = S.hctx;
    K.pill(S, x0, y0, 346, 3 * 50 + 70, "rgba(15,10,40,0.6)");
    K.txt(S, TEAM[tm].name, x0 + 173, y0 + 32, 36, TEAM[tm].color);
    pl.filter((a) => a.team === tm).forEach((a, k) => { const y = y0 + 80 + k * 50;
      K.txt(S, a.name, x0 + 18, y, 28, a.out ? "#8a8a99" : "#ffffff", "left", "#1d1530", 5);
      for (let q = 0; q < 4; q++) { h.fillStyle = q < a.hp ? "#ff4d6d" : "rgba(255,255,255,0.25)"; h.beginPath(); h.arc(x0 + 210 + q * 32, y, 11, 0, Math.PI * 2); h.fill(); }
      if (a.out) K.txt(S, "FROZEN", x0 + 282, y, 22, "#9fe6ff", "center", "#1d1530", 4); });
  });
  if (endT === null) K.nameTags(S, pl, 2.2 * SC, 32);
  K.hook(S, "RED or BLUE? Pick a team!", 2.2);
  K.countdown(S, 2.6);
  pop.draw();
  if (endT !== null && S.t - endT > 0.8) K.winnerCard(S, TEAM[win].name, TEAM[win].color, endT + 0.8, "Which team were you? Comment!");
}

export function info() { return K.info(S, { winner: win === null ? null : TEAM[win].name, game: "Snowball Fight" }); }
