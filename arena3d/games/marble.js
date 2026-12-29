// MARBLE RACE 3D: 8 named marbles race down a zig-zag tower of tilted ramps (real rolling physics, cannon-es) past
// dome bumpers, spinning bars and narrow gates, drop from ramp to ramp and roll over the finish line. Live ranking,
// photo-finish thumbnail. Sound events go to Python.
import * as THREE from "three";
import * as CANNON from "cannon-es";
import * as K from "./kit.js";

const N = 4, LEN = 16, WID = 2.8, TILT = 0.17, GAP = 1.3, DROP = 1.8, MR = 0.3, GO = 3.6, TN = Math.tan(TILT);
let S, marbles = [], spinners = [], gate, ramps = [], deckY, finishX, lastDir, Y0, winner = null, winT = 0, done = false, lastClick = 0;

const surf = (r, x) => r.yh - (x - r.xh) * r.dir * TN;   // ramp top surface height at x

function rampBox(r, x0, x1, yOff, h, depth, zc, color, opts = {}) {  // a box lying on ramp r between x0 and x1
  const xc = (x0 + x1) / 2, len = Math.abs(x1 - x0) / Math.cos(TILT);
  return K.staticBox(S, xc, surf(r, xc) + yOff, zc, len, h, depth, color, { rotZ: -r.dir * TILT, cast: opts.cast, material: opts.material });
}

export async function setup({ seed }) {
  S = K.stage({ seed, fov: 52, sky: ["#4aa3ff", "#bfe3ff", "#fff1d6"], fog: [0xd7ecff, 50, 140], gravity: -16, shadow: 14 });
  S.world.defaultContactMaterial.friction = 0.3; S.world.defaultContactMaterial.restitution = 0.3;
  const pal = [0xffc857, 0x7be0ad, 0xff8fab, 0xb8a1ff];
  let yh = 0;
  for (let k = 0; k < N; k++) {
    const dir = k % 2 === 0 ? 1 : -1, r = { k, dir, xh: -dir * LEN / 2, xl: dir * LEN / 2, yh };
    r.yl = surf(r, r.xl); ramps.push(r);
    const last = k === N - 1;
    rampBox(r, r.xh - dir * 0.3, last ? r.xl : r.xl - dir * GAP, -0.15, 0.3, WID, 0, pal[k % 4]);           // floor (gap at the end)
    for (const z of [-(WID / 2 + 0.06), WID / 2 + 0.06]) rampBox(r, r.xh - dir * 0.3, r.xl, 0.21, 0.42, 0.12, z, 0xffffff, { cast: true });
    if (!last) K.staticBox(S, r.xl + dir * 0.15, r.yl - 0.45, 0, 0.3, DROP + 1.3, WID + 0.4, 0xffffff, { cast: true });   // end wall
    yh = r.yl - DROP;
  }
  // obstacles: one kind per ramp (not on the first ramp), shuffled
  const kinds = ["domes", "spinner", "gate"].sort(() => S.rng() - 0.5);
  const domeMat = new THREE.MeshStandardMaterial({ color: 0xff5a6e, emissive: 0xff2040, emissiveIntensity: 0.25, roughness: 0.3 });
  ramps.slice(1).forEach((r, j) => {
    const kind = kinds[j % kinds.length], mid = r.xh + r.dir * LEN * (0.42 + S.rng() * 0.12);
    if (kind === "domes") for (let n = 0; n < 6; n++) {
      const x = r.xh + r.dir * (3 + S.rng() * (LEN - 7)), z = (S.rng() - 0.5) * (WID - 1.6);
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 12), domeMat); m.position.set(x, surf(r, x) + 0.04, z); m.castShadow = true; S.scene.add(m);
      const b = new CANNON.Body({ mass: 0, shape: new CANNON.Sphere(0.34), position: new CANNON.Vec3(x, surf(r, x) + 0.04, z) }); b.isObstacle = true; S.world.addBody(b);
    } else if (kind === "spinner") {
      const o = K.staticBox(S, mid, surf(r, mid) + 0.42, 0, 2.3, 0.35, 0.3, 0x6c5ce7, { kinematic: true, cast: true });
      o.body.isObstacle = true; spinners.push({ o, a: S.rng() * 6, w: (S.rng() < 0.5 ? -1 : 1) * (2.2 + S.rng()) });
    } else {
      const zc = (S.rng() - 0.5) * 0.8;
      for (const [z0, z1] of [[-WID / 2, zc - 0.75], [zc + 0.75, WID / 2]])
        if (z1 - z0 > 0.1) { const o = rampBox(r, mid - 0.15, mid + 0.15, 0.3, 0.6, z1 - z0, (z0 + z1) / 2, 0xff9f1c, { cast: true }); o.body.isObstacle = true; }
    }
  });
  // finish deck under the last ramp's end
  const L = ramps[N - 1]; lastDir = L.dir; deckY = L.yl - 0.9; finishX = L.xl + L.dir * 2.4;
  const deckC = L.xl + L.dir * 4.2;
  K.staticBox(S, deckC, deckY - 0.15, 0, 9.4, 0.3, WID + 1.2, 0xfff3b0);
  K.staticBox(S, L.xl + L.dir * 8.9, deckY + 0.5, 0, 0.3, 1.0, WID + 1.2, 0xffffff, { cast: true });
  for (const z of [-(WID / 2 + 0.66), WID / 2 + 0.66]) K.staticBox(S, deckC, deckY + 0.25, z, 9.4, 0.5, 0.12, 0xffffff);
  const check = K.canvasTex(256, 32, (x) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { x.fillStyle = (i + j) % 2 ? "#111" : "#fff"; x.fillRect(i * 16, j * 16, 16, 16); } });
  const line = new THREE.Mesh(new THREE.PlaneGeometry(0.8, WID + 1.2), new THREE.MeshStandardMaterial({ map: check }));
  line.rotation.x = -Math.PI / 2; line.position.set(finishX, deckY + 0.01, 0); S.scene.add(line);
  for (const z of [-(WID / 2 + 0.8), WID / 2 + 0.8]) K.staticBox(S, finishX, deckY + 1.6, z, 0.25, 3.2, 0.25, 0xffffff, { cast: true });
  const banner = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.7, WID + 1.9), new THREE.MeshStandardMaterial({ map: check }));
  banner.position.set(finishX, deckY + 3.2, 0); S.scene.add(banner);
  // a tall pillar holding the tower
  const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.8, Math.abs(deckY) + 30, 0.8), K.mat(0x9aa6b8, 0.9)); pillar.position.set(0, deckY / 2 - 14, -6); S.scene.add(pillar);
  // start gate + marbles behind it
  const R0 = ramps[0], gx = R0.xh + R0.dir * 2.6;
  gate = K.staticBox(S, gx, surf(R0, gx) + 0.4, 0, 0.25, 0.8, WID, 0xff4d6d, { kinematic: true, cast: true });
  await K.font();
  const names = Object.values(K.NAMES).sort(() => S.rng() - 0.5).slice(0, 8);
  names.forEach((name, i) => {
    const x = R0.xh + R0.dir * (0.6 + (i >> 2) * 0.9), z = -1.0 + (i % 4) * 0.66 + (S.rng() - 0.5) * 0.08;
    const tex = K.canvasTex(128, 64, (c, w, h) => { c.fillStyle = K.COLORS[i]; c.fillRect(0, 0, w, h); c.fillStyle = "rgba(255,255,255,0.9)";
      c.beginPath(); c.moveTo(0, h * 0.3); c.bezierCurveTo(w * 0.3, h * 0.1, w * 0.6, h * 0.6, w, h * 0.35); c.lineTo(w, h * 0.5); c.bezierCurveTo(w * 0.6, h * 0.75, w * 0.3, h * 0.25, 0, h * 0.45); c.fill(); });
    const m = new THREE.Mesh(new THREE.SphereGeometry(MR, 28, 20), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.15, metalness: 0.15 }));
    m.castShadow = true; S.scene.add(m);
    const b = new CANNON.Body({ mass: 1, shape: new CANNON.Sphere(MR), position: new CANNON.Vec3(x, surf(R0, x) + MR + 0.02, z), linearDamping: 0.01, angularDamping: 0.01 });
    b.addEventListener("collide", (e) => { if (S.t - lastClick > 0.07 && S.t > GO) { lastClick = S.t; S.ev(e.body.isObstacle ? "bump" : "tick", e.body.isObstacle ? 0.35 : 0.12); } });
    S.world.addBody(b);
    marbles.push({ i, name, color: K.COLORS[i], m, b, fin: null });
  });
  Y0 = marbles[0].b.position.y;
  S.events.push({ t: 0, s: "start", g: 0 });
}

const onDeck = (p) => p.y < deckY + 0.6 && (p.x - ramps[N - 1].xl) * lastDir > -0.5;
const prog = (mb) => (mb.fin !== null ? 1e4 - mb.fin : (Y0 - mb.b.position.y) + (onDeck(mb.b.position) ? (mb.b.position.x - ramps[N - 1].xl) * lastDir : 0));

export function frame(i) {
  S.t = i * K.DT; const t = S.t;
  K.countdownSounds(S, GO);
  for (let s = 0; s < 4; s++) {
    const dt = K.DT / 4;
    if (t >= GO) { const gb = gate.body; const y = Math.max(-3, gb.position.y - 8 * dt); gb.velocity.set(0, (y - gb.position.y) / dt, 0); gb.position.y = y; }
    for (const sp of spinners) { sp.a += sp.w * dt; const q = new CANNON.Quaternion(); q.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), sp.a);
      sp.o.body.quaternion.copy(q); sp.o.body.angularVelocity.set(0, sp.w, 0); }
    S.world.step(dt);
  }
  gate.mesh.position.copy(gate.body.position);
  for (const sp of spinners) sp.o.mesh.quaternion.copy(sp.o.body.quaternion);
  for (const mb of marbles) {
    const p = mb.b.position;
    mb.m.position.set(p.x, p.y, p.z); mb.m.quaternion.set(mb.b.quaternion.x, mb.b.quaternion.y, mb.b.quaternion.z, mb.b.quaternion.w);
    if (mb.fin === null && onDeck(p) && (p.x - finishX) * lastDir > 0) {
      mb.fin = t; const place = marbles.filter((m) => m.fin !== null).length;
      if (place === 1) { winner = mb; winT = t; S.ev("win", 0.9); } else S.ev("chip", 0.5);
    }
    for (const r of ramps) if (Math.abs(p.z) < WID / 2 + 0.2 && Math.abs(p.x) < LEN / 2 + 0.4 && Math.abs(p.y - MR - surf(r, p.x)) < 0.5) mb.lastRamp = r.k;
    if (p.y < deckY - 20 && mb.fin === null) {   // flew off the track: back to the start of the ramp it fell from
      const r = ramps[mb.lastRamp || 0], x = r.xh + r.dir * 1.2; mb.b.position.set(x, surf(r, x) + 0.8, 0); mb.b.velocity.set(0, 0, 0); mb.b.angularVelocity.set(0, 0, 0); S.ev("down", 0.4);
    }
    mb.still = mb.fin === null && t > GO + 1 && mb.b.velocity.length() < 0.3 ? (mb.still || 0) + K.DT : 0;
    if (mb.still > 1.0) {   // the track shakes a stuck marble loose (jams between bumpers / at a gate)
      const d = ramps[mb.lastRamp || 0].dir; mb.b.velocity.set(d * (1.2 + S.rng()), 1.4, (S.rng() - 0.5) * 4); mb.still = 0;
    }
  }
  const order = [...marbles].sort((a, b) => prog(b) - prog(a));
  const lead = winner && t - winT > 0.4 ? winner : order.find((m) => m.fin === null) || order[0];
  const L = lead.b.position;
  const pos = winner && t - winT > 0.4 ? new THREE.Vector3(finishX + lastDir * 0.5, deckY + 2.8, 7.8) : new THREE.Vector3(L.x * 0.6, L.y + 6.0, 11.5);
  const look = winner && t - winT > 0.4 ? new THREE.Vector3(finishX + lastDir * 2.2, deckY + 0.6, 0) : new THREE.Vector3(L.x * 0.6, L.y - 0.8, -0.5);
  K.camera(S, pos, look, 0.09, i === 0);
  if (window.SIM) { done = winner !== null && t - winT > 4.2; return { jpg: "", done }; }
  const jpg = K.render(S, () => hud(order));
  if (!winner && t > GO + 3 && i % 3 === 0) {  // thumbnail: the top two side by side, late in the race
    const a = prog(order[0]), b = prog(order[1]), total = Y0 - deckY + 2.4, f = Math.min(1, a / total);
    K.moment(S, f * f * f / (Math.abs(a - b) + 0.4), "PHOTO FINISH?", new THREE.Vector3(order[0].b.position.x, order[0].b.position.y + 0.3, 0));
  }
  done = winner !== null && t - winT > 4.2;
  return { jpg, done };
}

function hud(order) {
  K.title(S, "MARBLE RACE");
  K.pill(S, 24, 180, 330, 5 * 62 + 28, "rgba(15,10,40,0.6)");
  order.slice(0, 5).forEach((m, k) => {
    S.hctx.fillStyle = m.color; S.hctx.beginPath(); S.hctx.arc(92, 225 + k * 62, 14, 0, 7); S.hctx.fill();
    K.txt(S, `${k + 1}`, 52, 226 + k * 62, 40, k === 0 ? "#ffd23c" : "#fff", "center", "#1d1530", 6);
    K.txt(S, m.name, 120, 226 + k * 62, 36, m.fin !== null ? "#9dffb0" : "#fff", "left", "#1d1530", 6);
  });
  for (const m of marbles) {
    const p = K.screen(S, new THREE.Vector3(m.m.position.x, m.m.position.y + 0.7, m.m.position.z));
    if (p.on) K.txt(S, m.name, p.x, p.y, 28, m.color, "center", "#1d1530", 6);
  }
  K.hook(S, "PICK YOUR MARBLE!");
  K.countdown(S, GO);
  if (winner) K.winnerCard(S, winner.name, winner.color, winT);
}

export function info() { return K.info(S, { winner: winner ? winner.name : null, game: "Marble Race" }); }
