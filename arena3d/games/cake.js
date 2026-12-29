// CAKE TOWER BAKE-OFF (3D, cute animals): candy land! 4 animals each build a cake. A cake layer slides left and right
// above the tower; drop it at the right moment. The part that hangs over gets sliced off and SPLATS on the ground,
// PERFECT drops keep the full size. Miss completely = CAKE FAIL (out). First to 10 layers puts the cherry on top and
// wins. Twist: WINDY! (layers slide faster). ~30 s.
import * as THREE from "three";
import * as K from "./kit.js";
import { cast, ground, popups, panel, face } from "./cute.js";

const N = 4, SPX = 2.15, GOALL = 10, LH = 0.27, W0 = 1.15, STAND = 1.0, SC = 1.05;
const FLAV = [0xff9ec4, 0xfff1c8, 0x8a4b2a, 0xa8f0c8, 0xc9b3ff, 0xffd27a];
let S, pl = [], fx, conf, pop, endT = null, winner = null, scraps = [], wind = 0, camY = 2.2;

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 52, sky: ["#ff9ad5", "#ffd3ec", "#fff2fa"], fog: [0xffe6f4, 25, 70], shadow: 9 });
  ground(S, "#ffd6e6", [255, 160, 200], 200, 22);
  // lollipop trees, gumdrops, a big candy arch
  const lc = [0xff5a7a, 0x5ab4ff, 0xffd23c, 0x7be07b, 0xc58bff];
  for (let k = 0; k < 12; k++) { const a = Math.PI + k / 11 * Math.PI, R = 8 + S.rng() * 5, x = Math.cos(a) * R * 1.3, z = Math.sin(a) * R - 2;
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3, 8), K.mat(0xffffff)); st.position.set(x, 1.5, z); S.scene.add(st);
    const pop_ = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.25, 24), K.mat(lc[k % 5], 0.3)); pop_.rotation.x = Math.PI / 2; pop_.position.set(x, 3.4, z); pop_.castShadow = true; S.scene.add(pop_);
    const sw = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.08, 8, 24), K.mat(0xffffff)); sw.position.set(x, 3.4, z + 0.13); S.scene.add(sw); }
  for (let k = 0; k < 10; k++) { const g = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), K.mat(lc[(k + 2) % 5], 0.35)); g.position.set((S.rng() - 0.5) * 16, 0, -4 - S.rng() * 6); g.castShadow = true; S.scene.add(g); }
  fx = K.particles(S, 500, 0.3, 0xfff6a0, true);
  conf = K.particles(S, 600, 0.3, 0xffd23c, false);
  pop = popups(S);
  await K.font();
  pl = cast(S, N, SC);
  pl.forEach((a, k) => {
    const x = (k - (N - 1) / 2) * SPX;
    const stand = new THREE.Group(), leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.35, STAND, 16), K.mat(0xffffff, 0.3)); leg.position.y = STAND / 2; stand.add(leg);
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.06, 32), K.mat(0xffffff, 0.3)); plate.position.y = STAND; stand.add(plate);
    stand.position.set(x, 0, 0); stand.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); S.scene.add(stand);
    Object.assign(a, { x, layers: [], w: W0, cx: x, slider: null, phase: S.rng() * 6, wait: 0.6 + S.rng() * 0.6, err: 0, failed: false, skill: 0.85 + S.rng() * 0.3, done: false });
    a.obj.position.set(x - 0.2, 0, 1.15); a.obj.rotation.y = 0;
    newSlider(a);
  });
  S.events.push({ t: 0, s: "start", g: 0 });
}

function layerMesh(w, color) {
  const g = new THREE.Group(), cake = new THREE.Mesh(new THREE.BoxGeometry(1, LH * 0.8, 1), K.mat(color, 0.7)); cake.position.y = LH * 0.4; g.add(cake);
  const cream = new THREE.Mesh(new THREE.BoxGeometry(1.02, LH * 0.22, 1.02), K.mat(0xfffaf2, 0.5)); cream.position.y = LH * 0.89; g.add(cream);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); g.scale.set(w, 1, 0.95); S.scene.add(g); return g;
}
function topY(a) { return STAND + 0.03 + a.layers.length * LH; }
function newSlider(a) {
  if (a.layers.length >= GOALL) { a.slider = null; return; }
  const m = layerMesh(a.w, FLAV[Math.floor(a.layers.length + (a.x + 5) * 3) % FLAV.length]);
  a.slider = { m, w: a.w, amp: 0.95 + a.layers.length * 0.03, sp: 2.6 + a.layers.length * 0.22 };
  a.wait = 0.8 + S.rng() * 0.7;
  // where it will be dropped: error around the tower centre, worse as the tower grows (and in the wind)
  const g = (S.rng() + S.rng() + S.rng() - 1.5) * 0.9;
  a.err = g * (0.07 + a.layers.length * 0.018) * (wind > 0 ? 1.8 : 1) / a.skill;
}

export function frame(i) {
  S.t = i * K.DT; const t = S.t, dt = K.DT, GO = 2.6, on = t >= GO && endT === null;
  K.countdownSounds(S, GO);
  if (Math.abs(t - 0.3) < dt / 2) pop.add("CANDY LAND BAKE-OFF!", "#ffffff", 1.9);
  if (Math.abs(t - GO) < dt / 2) pop.add("BUILD THE TALLEST CAKE!", "#ffe45a");
  if (on && Math.abs(t - GO - 11) < dt / 2) { wind = 3.5; pop.add("WINDY!! LAYERS GO FAST!", "#9fe6ff", 2); S.ev("whoosh", 1); }
  wind = Math.max(0, wind - dt);
  for (const a of pl) {
    const sl = a.slider;
    if (sl) {
      a.phase += dt * sl.sp * (wind > 0 ? 1.6 : 1) * (on ? 1 : 0.4);
      const x = a.cx + Math.sin(a.phase) * sl.amp;
      sl.m.position.set(x, topY(a) + 0.45, 0);
      if (on && !a.failed) {
        a.wait -= dt;
        const prev = a.cx + Math.sin(a.phase - dt * sl.sp * (wind > 0 ? 1.6 : 1)) * sl.amp, tgt = a.cx + a.err;
        if (a.wait <= 0 && (prev - tgt) * (x - tgt) <= 0) drop(a, tgt, t);
      }
    }
    if (a.failed) a.pose = t - a.failT < 1.5 ? "dizzy" : "sad";
    else if (a.done) a.pose = a === winner ? "cheer" : "idle";
    else a.pose = a.cheer > t ? "cheer" : "idle";
    if (!a.failed && a.slider) face(a, Math.atan2((a.slider.m.position.x - a.obj.position.x) * 0.4, 1), 0.1);
    a.update(dt);
  }
  for (let k = scraps.length - 1; k >= 0; k--) { const s = scraps[k]; s.vy -= 14 * dt; s.m.position.x += s.vx * dt; s.m.position.y += s.vy * dt; s.m.rotation.z += s.spin * dt;
    if (s.m.position.y < 0.05) { if (!s.splat) { s.splat = true; fx.emit(s.m.position, 14, 2.5, 2, 0.5, 0.3); S.ev("drop", 0.35); } s.m.position.y = 0.05; s.vx *= 0.8; s.vy = 0; s.spin = 0; s.m.scale.y = Math.max(0.3, s.m.scale.y * 0.9); } }
  const live = pl.filter((a) => !a.failed);
  if (endT === null && t > GO + 1 && (live.length === 0 || t > 56)) { winner = pl.reduce((m, a) => a.layers.length > m.layers.length ? a : m, pl[0]); endT = t; S.ev("win", 1); }
  if (endT === null && live.length === 1 && pl.length > 1 && t > GO + 1) { winner = live[0]; endT = t; S.ev("win", 1); pop.add(`${winner.name.toUpperCase()} IS THE LAST BAKER!`, winner.color, 2); }
  if (endT !== null && i % 10 === 0) conf.emit(new THREE.Vector3(winner.cx, topY(winner) + 2, 0), 30, 6, 3, 2.5, 2);
  fx.step(dt, -6); conf.step(dt, -3);
  // camera rises with the tallest cake
  const top = Math.max(...pl.map((a) => topY(a)));
  camY += (Math.max(2.2, top - 0.3) - camY) * 0.04;
  let pos, look;
  if (endT !== null && t - endT > 0.6) { const w = winner; pos = new THREE.Vector3(w.cx + 1.2, topY(w) + 0.8, 5.6); look = new THREE.Vector3(w.cx, topY(w) - 0.6, 0); }
  else { pos = new THREE.Vector3(Math.sin(t * 0.25) * 1.2, camY + 2.2, 12.5); look = new THREE.Vector3(0, camY - 0.2, 0); }
  K.camera(S, pos, look, 0.05, i === 0);
  const done = endT !== null && t - endT > 5;
  if (window.SIM) return { jpg: "", done };
  if (on && i % 4 === 0) { const h = pl.map((a) => a.layers.length).sort((m, n) => n - m); K.moment(S, h[0] + (h[0] - (h[1] ?? 0) <= 1 && h[0] > 6 ? 5 : 0), "SO CLOSE!", new THREE.Vector3(0, camY, 0)); }
  return { jpg: K.render(S, hud), done };
}

function drop(a, x, t) {
  const sl = a.slider, off = x - a.cx, ov = sl.w - Math.abs(off);
  if (ov <= 0.02) {                                            // total miss: the layer falls, cake fail
    scraps.push({ m: sl.m, vx: Math.sign(off || 1) * 1.5, vy: 0, spin: Math.sign(off || 1) * 3 });
    a.slider = null; a.failed = true; a.failT = t; a.out = true; a.land(1.2);
    pop.add(`${a.name.toUpperCase()}: CAKE FAIL!`, a.color); S.ev("down", 1); S.ev("glassbreak", 0.25); return;
  }
  const perfect = Math.abs(off) < 0.035;
  let nx = a.cx, nw = sl.w;
  if (!perfect) {
    nw = ov; nx = a.cx + off / 2;
    const cw = Math.abs(off), cx = off > 0 ? a.cx + sl.w / 2 + off - cw / 2 : a.cx - sl.w / 2 + off + cw / 2;   // the overhang piece
    const piece = layerMesh(cw, FLAV[Math.floor(a.layers.length + (a.x + 5) * 3) % FLAV.length]); piece.position.set(cx, topY(a), 0);
    scraps.push({ m: piece, vx: Math.sign(off) * (1 + S.rng()), vy: 1, spin: Math.sign(off) * (2 + S.rng() * 3) });
    S.ev("chip", 0.6);
  } else { S.ev("bell", 0.6); S.ev("ok", 0.5); fx.emit(new THREE.Vector3(a.cx, topY(a) + 0.3, 0), 30, 3, 3, 0.7, 1.0); pop.add(`${a.name.toUpperCase()}: PERFECT!`, a.color, 1.0); a.cheer = t + 0.8; }
  sl.m.scale.x = nw; sl.m.position.set(nx, topY(a), 0);
  a.layers.push(sl.m); a.w = nw; a.cx = nx; a.slider = null; S.ev("bump", 0.5);
  if (a.layers.length >= GOALL && endT === null) {
    const ch = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), K.mat(0xe0102a, 0.2)); ch.position.set(a.cx, topY(a) + 0.15, 0); ch.castShadow = true; S.scene.add(ch);
    a.done = true; winner = a; endT = t; S.ev("win", 1); pop.add(`${a.name.toUpperCase()} PUTS THE CHERRY ON TOP!`, a.color, 2.4);
    conf.emit(new THREE.Vector3(a.cx, topY(a) + 1, 0), 120, 7, 5, 2.5, 1.5);
  } else newSlider(a);
}

function hud() {
  K.title(S, "CAKE TOWER BAKE-OFF");
  panel(S, pl, (a) => `${a.layers.length}/${GOALL}`);
  if (endT === null) for (const a of pl) { const p = K.screen(S, new THREE.Vector3(a.x, 0.1, 1.6)); if (p.on) K.txt(S, a.name, p.x, p.y, 34, a.color, "center", "#1d1530", 6); }
  K.hook(S, "Which cake gets the cherry?", 2.2);
  K.countdown(S, 2.6);
  pop.draw(K.H * 0.74);
  if (endT !== null && S.t - endT > 0.6) K.winnerCard(S, winner.name, winner.color, endT + 0.6, "Best baker? Comment!");
}

export function info() { return K.info(S, { winner: winner ? winner.name : null, game: "Cake Tower Bake-Off" }); }
